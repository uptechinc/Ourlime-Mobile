import { diffLabels, readProfileAddresses, type ProfileAddress, type ProfileAddressInput } from '@/lib/helpers/profileAddress';
import { apiService, ApiServiceError, type ApiRequestOptions } from './ApiService';

const ADDRESS_PATH = '/api/profile/address';

type AddressResponse = { success?: boolean; error?: string; data?: unknown };

/** The member's own addresses, through the website's address API. Nobody else can read them. */
export class ProfileAddressService {
  private static instance: ProfileAddressService;

  private constructor() {}

  public static getInstance(): ProfileAddressService {
    if (!ProfileAddressService.instance) ProfileAddressService.instance = new ProfileAddressService();
    return ProfileAddressService.instance;
  }

  public async list(userId: string): Promise<ProfileAddress[]> {
    return readProfileAddresses(await this.send(`?${new URLSearchParams({ userId }).toString()}`));
  }

  /** Returns false when the address was saved but not everything it is used as. */
  public async add(userId: string, address: ProfileAddressInput): Promise<boolean> {
    const [type = '', ...otherLabels] = address.labels;
    const data = await this.send('', { method: 'POST', body: { userId, addressData: { ...this.toFields(address), type } } });
    const addressId = typeof data === 'object' && data !== null ? (data as { addressId?: unknown }).addressId : undefined;
    try {
      for (const label of otherLabels) {
        if (typeof addressId !== 'string') return false;
        await this.addLabel(addressId, label);
      }
      return true;
    } catch (error: unknown) {
      // The address is there: failing now would make the member add it twice.
      console.error('[ProfileAddressService.add] Error:', error);
      return false;
    }
  }

  public async update(saved: ProfileAddress, address: ProfileAddressInput): Promise<void> {
    await this.send('', { method: 'PUT', body: { addressId: saved.id, data: this.toFields(address) } });
    const { added, removed } = diffLabels(saved.labels, address.labels);
    // One after another: each change rewrites the same address.
    for (const label of added) await this.addLabel(saved.id, label);
    for (const label of removed) await this.send(`?${new URLSearchParams({ typeId: `${saved.id}:${label}` }).toString()}`, { method: 'DELETE' });
  }

  public async remove(addressId: string): Promise<void> {
    await this.send(`?${new URLSearchParams({ addressId }).toString()}`, { method: 'DELETE' });
  }

  private async addLabel(addressId: string, label: string): Promise<void> {
    await this.send('', { method: 'POST', body: { addressId, setAs: label } });
  }

  private toFields(address: ProfileAddressInput): { Address: string; city: string; postalCode: string; zipCode: string } {
    return { Address: address.street.trim(), city: address.city.trim(), postalCode: address.postalCode.trim(), zipCode: address.zipCode };
  }

  /** The API answers some problems with 200 and `success: false`, which throw here too. */
  private async send(search: string, options: Pick<ApiRequestOptions, 'method' | 'body'> = {}): Promise<unknown> {
    const response = await apiService.request<AddressResponse>(`${ADDRESS_PATH}${search}`, { ...options, authenticated: true, availabilityImpact: 'request-only', timeoutMs: 15_000 });
    if (response.success !== true) throw new ApiServiceError(response.error || 'Your addresses could not be reached.', 400);
    return response.data;
  }
}

export const profileAddressService = ProfileAddressService.getInstance();
