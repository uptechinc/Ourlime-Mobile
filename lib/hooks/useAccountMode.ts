import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner-native';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { ACCOUNT_MODE_LABELS, isTooYoungForRegular, readAccountMode, type AccountMode } from '@/lib/helpers/accountMode';
import { accountModeService } from '@/lib/services/AccountModeService';
import { birthDatePromptService } from '@/lib/services/BirthDatePromptService';
import { privateProfileService } from '@/lib/services/PrivateProfileService';

/** iOS cannot open a dialog while the menu it came from is still closing. */
const MENU_CLOSE_MS = 500;

type AccountModeNotice = { kind: 'success' | 'error'; text: string } | null;

type AccountModeState = {
  /** Null while loading and for staff accounts without a mode. */
  mode: AccountMode | null;
  switchingTo: AccountMode | null;
  /** The member is a Student under 16, so Regular is shown locked. The server checks this too. */
  isRegularLocked: boolean;
  /** The saved study level, for a Student to see and change. */
  studentLevel: string;
  isStudentLevelOpen: boolean;
  notice: AccountModeNotice;
  openStudentLevel: () => void;
  closeStudentLevel: () => void;
  /** Switches the mode; for a Student, 'student' with another level changes only the level. */
  switchTo: (target: AccountMode, studentLevel?: string) => Promise<void>;
};

/** The signed-in member's mode, kept live by PageAccessContext so a switch on the website shows here too. */
export function useAccountMode(onCloseMenu?: () => void): AccountModeState {
  const { profile, showAccountType } = usePageAccess();
  const userId = profile?.uid ?? '';
  const mode = profile ? readAccountMode(profile.accountType) : null;
  const studentLevel = profile?.studentLevel ?? '';
  const [switchingTo, setSwitchingTo] = useState<AccountMode | null>(null);
  const [isRegularLocked, setIsRegularLocked] = useState(false);
  const [isStudentLevelOpen, setIsStudentLevelOpen] = useState(false);
  const [notice, setNotice] = useState<AccountModeNotice>(null);

  // The switch sits in a menu or sheet that can close before the server answers.
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  useEffect(() => {
    setIsRegularLocked(false);
    if (!userId || mode !== 'student') return;
    let isCurrent = true;
    privateProfileService.getOwn(userId)
      .then((own) => { if (isCurrent) setIsRegularLocked(isTooYoungForRegular(own.dateOfBirth)); })
      // Without the birth date the choice stays open and the server gives the answer.
      .catch(() => undefined);
    return () => { isCurrent = false; };
  }, [mode, userId]);

  const openStudentLevel = useCallback(() => {
    setNotice(null);
    setIsStudentLevelOpen(true);
  }, []);
  const closeStudentLevel = useCallback(() => setIsStudentLevelOpen(false), []);

  const switchTo = useCallback(async (target: AccountMode, requestedLevel?: string): Promise<void> => {
    if (!userId || switchingTo || (target === mode && !requestedLevel)) return;
    setSwitchingTo(target);
    setNotice(null);
    try {
      const saved = await accountModeService.switchMode(userId, target, requestedLevel);
      showAccountType(userId, saved, requestedLevel);
      setIsStudentLevelOpen(false);
      setNotice({ kind: 'success', text: target === mode ? 'Study level updated.' : `You're now using your ${ACCOUNT_MODE_LABELS[saved]} account.` });
    } catch (error: unknown) {
      const reason = accountModeService.refusalReason(error);
      if (reason === 'STUDENT_LEVEL_REQUIRED') {
        if (isMountedRef.current) setIsStudentLevelOpen(true);
        else toast.error('Choose your study level to finish switching to Student. Open the menu and tap Student again.');
      } else if (reason === 'BIRTH_DATE_REQUIRED') {
        onCloseMenu?.();
        setTimeout(() => birthDatePromptService.ask(), MENU_CLOSE_MS);
      } else {
        if (reason === 'UNDER_16') setIsRegularLocked(true);
        setIsStudentLevelOpen(false);
        const text = reason && error instanceof Error ? error.message : 'Could not switch your account. Check your connection and try again.';
        if (isMountedRef.current) setNotice({ kind: 'error', text });
        else toast.error(text);
      }
    } finally {
      setSwitchingTo(null);
    }
  }, [mode, onCloseMenu, showAccountType, switchingTo, userId]);

  return { mode, switchingTo, isRegularLocked, studentLevel, isStudentLevelOpen, notice, openStudentLevel, closeStudentLevel, switchTo };
}
