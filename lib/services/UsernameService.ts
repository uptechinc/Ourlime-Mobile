import { collection, getDocs, limit, query, where, type DocumentSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebaseConfig';
import { apiService, ApiServiceError } from '@/lib/services/ApiService';

export const USERNAME_TAKEN_MESSAGE = 'Username is already taken.';

/** A username that can't be saved. Its message is written for the member, so screens show it as it is. */
export class UsernameError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'UsernameError';
  }
}

/**
 * Usernames are unique by their exact spelling, like the website: "ron", "Ron" and "RON" are three different names,
 * but two accounts can never both be "Ron". Sign-up (startRegistration) and renames (the website) check that in the
 * transaction that saves the name; the app never writes a changed name itself.
 */
export class UsernameService {
  private static instance: UsernameService;

  private constructor() {}

  public static getInstance(): UsernameService {
    if (!UsernameService.instance) UsernameService.instance = new UsernameService();
    return UsernameService.instance;
  }

  /** The name as typed, without a leading "@" or surrounding spaces. Case is kept: it is part of the name. */
  public clean(userName: string): string {
    return userName.trim().replace(/^@/, '').trim();
  }

  /**
   * The profile a typed @mention or profile link points to. The exact spelling always wins. Only when nobody has that
   * exact name: the one profile that has it in another letter case (none when several do, rather than guessing).
   */
  public async findUserDocument(userName: string): Promise<DocumentSnapshot | null> {
    const name = this.clean(userName);
    if (!name) return null;
    const exact = await getDocs(query(collection(db, 'users'), where('userName', '==', name), limit(1)));
    if (!exact.empty) return exact.docs[0];
    const byLower = await getDocs(query(collection(db, 'users'), where('userNameLower', '==', name.toLowerCase()), limit(2)));
    return byLower.size === 1 ? byLower.docs[0] : null;
  }

  public async findUserId(userName: string): Promise<string | null> {
    return (await this.findUserDocument(userName))?.id ?? null;
  }

  /** True when no other profile has this exact name. currentUserId may keep its own name. */
  public async isAvailable(userName: string, currentUserId?: string): Promise<boolean> {
    const name = this.clean(userName);
    if (!name) return false;
    const holders = await getDocs(query(collection(db, 'users'), where('userName', '==', name), limit(2)));
    return holders.docs.every((user) => user.id === currentUserId);
  }

  /**
   * Renames this member through the website (PUT /api/profile/username), which checks the exact name and saves it in
   * one transaction, so two members can't take the same name at the same moment. Returns the name as saved. Throws a
   * UsernameError: USERNAME_TAKEN_MESSAGE when another member has the name, or the server's reason for refusing it.
   */
  public async claim(userId: string, userName: string): Promise<string> {
    const name = this.clean(userName);
    if (!name) throw new UsernameError('Username is required.');
    if (auth.currentUser?.uid !== userId) throw new UsernameError('Sign in again to change your username.');
    try {
      const saved = await apiService.request<{ success: boolean; userName?: string }>('/api/profile/username', {
        method: 'PUT',
        authenticated: true,
        body: { userName: name },
        availabilityImpact: 'request-only',
        timeoutMs: 15_000,
      });
      return saved.userName || name;
    } catch (error) {
      if (error instanceof ApiServiceError && error.status === 409) throw new UsernameError(USERNAME_TAKEN_MESSAGE);
      // A 4xx answer says what is wrong with the name, except 408 (ApiService's own timeout); anything else is a connection or server problem.
      const isRefused = error instanceof ApiServiceError && error.status >= 400 && error.status < 500 && error.status !== 408;
      throw new UsernameError(isRefused ? error.message : 'Couldn\'t change the username. Check your connection and try again.');
    }
  }
}

export const usernameService = UsernameService.getInstance();
