import { getFunctions, httpsCallable } from 'firebase/functions';
import { requireOptionalNativeModule } from 'expo';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';
import { app } from '@/lib/firebaseConfig';
import type { RelationshipSuggestion } from './RelationshipService';

/**
 * Contact sync for "People you may know" (server: functions/src/ContactSyncService.ts in the website repo).
 *
 * Privacy: contacts are read only after the explanation screen and the system permission prompt. Each phone number is
 * normalised to E.164 and each email trimmed and lower-cased, then hashed on the device with SHA-256. Only those
 * digests leave the phone; names and raw numbers never do. The server peppers the digests, keeps only the ids of
 * members it matched, and discards the rest.
 */

export type ContactSyncStatus = {
  enabled: boolean;
  lastSyncedAt: number | null;
  matchCount: number;
  discoverable: boolean;
  suggestions: RelationshipSuggestion[];
};

export type ContactPermission = 'granted' | 'denied' | 'undetermined' | 'unavailable';

type ContactSyncRequest =
  | { action: 'sync'; hashes: string[] }
  | { action: 'status' }
  | { action: 'remove' }
  | { action: 'turnOff' }
  | { action: 'setDiscoverable'; discoverable: boolean };

type ContactsModule = typeof import('expo-contacts/legacy');
type CryptoModule = typeof import('expo-crypto');

const MAX_DIGESTS = 5000;
const PAGE_SIZE = 500;
const STATUS_TTL_MS = 30_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class ContactSyncService {
  private static instance: ContactSyncService;
  private statusCache: { at: number; promise: Promise<ContactSyncStatus> } | null = null;

  private constructor() {}

  public static getInstance(): ContactSyncService {
    if (!ContactSyncService.instance) ContactSyncService.instance = new ContactSyncService();
    return ContactSyncService.instance;
  }

  /** False on builds made before expo-contacts was added: an over-the-air update cannot add the native module. */
  public isSupported(): boolean {
    return requireOptionalNativeModule('ExpoContacts') !== null && requireOptionalNativeModule('ExpoCrypto') !== null;
  }

  private async contacts(): Promise<ContactsModule> {
    if (!this.isSupported()) throw new Error('Update Ourlime from the store to sync your contacts.');
    return import('expo-contacts/legacy');
  }

  private async crypto(): Promise<CryptoModule> {
    return import('expo-crypto');
  }

  private call(request: ContactSyncRequest): Promise<ContactSyncStatus> {
    return httpsCallable<ContactSyncRequest, ContactSyncStatus>(getFunctions(app, 'us-central1'), 'syncContacts')(request)
      .then((result) => result.data);
  }

  private remember(promise: Promise<ContactSyncStatus>): Promise<ContactSyncStatus> {
    this.statusCache = { at: Date.now(), promise };
    promise.catch(() => { if (this.statusCache?.promise === promise) this.statusCache = null; });
    return promise;
  }

  public async getPermission(): Promise<ContactPermission> {
    if (!this.isSupported()) return 'unavailable';
    const { status } = await (await this.contacts()).getPermissionsAsync();
    return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
  }

  /** Shows the system prompt. Call only after the in-app explanation. */
  public async requestPermission(): Promise<ContactPermission> {
    if (!this.isSupported()) return 'unavailable';
    const { status } = await (await this.contacts()).requestPermissionsAsync();
    return status === 'granted' ? 'granted' : 'denied';
  }

  /** The device region from the system locale (e.g. "en-TT" -> TT), used for numbers saved without a country code. */
  public deviceRegion(): CountryCode | undefined {
    try {
      const locale = Intl.DateTimeFormat().resolvedOptions().locale;
      const region = /[-_]([A-Z]{2})(?:$|[-_])/.exec(locale)?.[1];
      return region as CountryCode | undefined;
    } catch {
      return undefined;
    }
  }

  public normalizePhone(value: string, region: CountryCode | undefined): string | null {
    const parsed = parsePhoneNumberFromString(value, region);
    return parsed?.isValid() ? parsed.number : null;
  }

  public normalizeEmail(value: string): string | null {
    const email = value.trim().toLowerCase();
    return EMAIL_PATTERN.test(email) && email.length <= 254 ? email : null;
  }

  /** Reads phone numbers and emails only (no names, photos or notes) and returns their SHA-256 digests. */
  public async readContactDigests(): Promise<string[]> {
    const contacts = await this.contacts();
    const { digestStringAsync, CryptoDigestAlgorithm, CryptoEncoding } = await this.crypto();
    const region = this.deviceRegion();
    const normalized = new Set<string>();
    let pageOffset = 0;
    let hasNextPage = true;
    while (hasNextPage && normalized.size < MAX_DIGESTS) {
      const page = await contacts.getContactsAsync({
        fields: [contacts.Fields.PhoneNumbers, contacts.Fields.Emails],
        pageSize: PAGE_SIZE,
        pageOffset,
      });
      page.data.forEach((contact) => {
        contact.phoneNumbers?.forEach((phone) => {
          const number = this.normalizePhone(phone.number ?? phone.digits ?? '', region);
          if (number) normalized.add(number);
        });
        contact.emails?.forEach((entry) => {
          const email = entry.email ? this.normalizeEmail(entry.email) : null;
          if (email) normalized.add(email);
        });
      });
      hasNextPage = page.hasNextPage;
      pageOffset += PAGE_SIZE;
    }
    const values = [...normalized].slice(0, MAX_DIGESTS);
    return Promise.all(values.map((value) => digestStringAsync(CryptoDigestAlgorithm.SHA256, value, { encoding: CryptoEncoding.HEX })));
  }

  /** Reads, hashes and sends the contacts. Permission must already be granted. */
  public async sync(): Promise<ContactSyncStatus> {
    const hashes = await this.readContactDigests();
    return this.remember(this.call({ action: 'sync', hashes }));
  }

  public getStatus(force = false): Promise<ContactSyncStatus> {
    if (!force && this.statusCache && Date.now() - this.statusCache.at < STATUS_TTL_MS) return this.statusCache.promise;
    return this.remember(this.call({ action: 'status' }));
  }

  public remove(): Promise<ContactSyncStatus> {
    return this.remember(this.call({ action: 'remove' }));
  }

  public turnOff(): Promise<ContactSyncStatus> {
    return this.remember(this.call({ action: 'turnOff' }));
  }

  public setDiscoverable(discoverable: boolean): Promise<ContactSyncStatus> {
    return this.remember(this.call({ action: 'setDiscoverable', discoverable }));
  }

  /** "In your contacts" suggestions for People you may know; empty when sync is off or unreachable. */
  public async getContactSuggestions(): Promise<RelationshipSuggestion[]> {
    try {
      return (await this.getStatus()).suggestions;
    } catch (error) {
      console.error('[ContactSyncService.getContactSuggestions] Error:', error);
      return [];
    }
  }
}

export const contactSyncService = ContactSyncService.getInstance();
