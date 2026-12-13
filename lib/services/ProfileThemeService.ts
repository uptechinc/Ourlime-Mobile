import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import { getProfileThemePreset, type ProfileTheme } from '@/lib/profile/profileThemes';
import { sharedDocumentReader } from './SharedDocumentReader';
import { profileResourceService } from './ProfileResourceService';

/** Saves the profile background (users/{uid}.profileTheme), a preset id from lib/profile/profileThemes.ts. */
export class ProfileThemeService {
  private static instance: ProfileThemeService;

  private constructor() {}

  public static getInstance(): ProfileThemeService {
    if (!ProfileThemeService.instance) ProfileThemeService.instance = new ProfileThemeService();
    return ProfileThemeService.instance;
  }

  public async saveTheme(userId: string, theme: ProfileTheme): Promise<void> {
    if (!userId.trim()) throw new Error('A signed-in profile is required.');
    if (theme.kind !== 'default' && !getProfileThemePreset(theme)) throw new Error('Unknown background.');
    await updateDoc(doc(db, 'users', userId), {
      profileTheme: { kind: theme.kind, value: theme.value, effects: theme.effects, updatedAt: serverTimestamp() },
    });
    sharedDocumentReader.invalidate(`users/${userId}`);
    await profileResourceService.patchOwnProfile(userId, { profileTheme: theme });
  }
}

export const profileThemeService = ProfileThemeService.getInstance();
