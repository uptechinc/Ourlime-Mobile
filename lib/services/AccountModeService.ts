import { Platform } from 'react-native';
import type { AccountMode } from '@/lib/helpers/accountMode';
import { appServerService, AppServerError } from './AppServerService';
import { AuthService } from './AuthService';
import { profileResourceService } from './ProfileResourceService';

/** Switches the signed-in member's account between Student and Regular, or changes a Student's study level (server: switchAccountMode). */
export class AccountModeService {
  private static instance: AccountModeService;
  private readonly authService = AuthService.getInstance();

  private constructor() {}

  public static getInstance(): AccountModeService {
    if (!AccountModeService.instance) AccountModeService.instance = new AccountModeService();
    return AccountModeService.instance;
  }

  public async switchMode(userId: string, accountType: AccountMode, studentLevel?: string): Promise<AccountMode> {
    const result = await appServerService.call<{ accountType: AccountMode }>('switchAccountMode', { accountType, platform: Platform.OS, ...(studentLevel ? { studentLevel } : {}) });
    // The tag follows PageAccessContext's live profile; this updates the saved copy the profile screen opens with.
    this.authService.invalidateUserProfile(userId);
    await profileResourceService.patchOwnProfile(userId, { accountType: result.accountType, ...(studentLevel ? { studentLevel } : {}) })
      .catch((error: unknown) => console.warn('[AccountModeService.switchMode] Error:', error instanceof Error ? error.message : 'Cache not updated.'));
    return result.accountType;
  }

  /** Why the server refused, e.g. 'STUDENT_LEVEL_REQUIRED'; empty for a connection problem. */
  public refusalReason(error: unknown): string {
    const details = error instanceof AppServerError ? error.details : null;
    return details && typeof details === 'object' && 'reason' in details && typeof details.reason === 'string' ? details.reason : '';
  }
}

export const accountModeService = AccountModeService.getInstance();
