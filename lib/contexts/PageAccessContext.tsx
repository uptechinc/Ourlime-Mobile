import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AuthService, type UserProfile } from '@/lib/services/AuthService';
import { authorizationService, type AuthorizationState } from '@/lib/services/AuthorizationService';
import { pageAccessService, type PageAccessDecision } from '@/lib/services/PageAccessService';
import type { PageAccessSetting } from '@/lib/types/pageAccess';
import { nativeSessionService } from '@/lib/services/NativeSessionService';
import { usePremiumTrial } from '@/lib/hooks/usePremiumTrial';

type PageAccessContextValue = {
  premiumTrialExpiresAt: number | null;
  settings: PageAccessSetting[];
  loading: boolean;
  error: string | null;
  profile: UserProfile | null;
  /** Shows a Student/Regular switch the server just confirmed, before the live profile catches up. */
  showAccountType: (uid: string, accountType: string, studentLevel?: string) => void;
  authorization: AuthorizationState;
  getDecision: (route: string) => PageAccessDecision;
  activeOverlayRoute: string | null;
  triggerOverlay: (route: string) => void;
  clearOverlay: () => void;
  enterPreview: (route: string) => void;
  exitPreview: () => void;
  retry: () => void;
};

type PageAccessProviderProps = {
  children: ReactNode;
};

const authService = AuthService.getInstance();
const EMPTY_AUTHORIZATION = authorizationService.resolve(null);
const PageAccessContext = createContext<PageAccessContextValue | null>(null);
// How long an offline start with no saved profile waits before checking again.
const OFFLINE_RETRY_MS = 15_000;

export function PageAccessProvider({ children }: PageAccessProviderProps) {
  const [settings, setSettings] = useState<PageAccessSetting[]>(pageAccessService.getDefaultSettings());
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeOverlayRoute, setActiveOverlayRoute] = useState<string | null>(null);
  const [previewRoute, setPreviewRoute] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [profileError, setProfileError] = useState<string | null>(null);
  const exitPreview = useCallback(() => setPreviewRoute(null), []);
  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  const triggerOverlay = useCallback((route: string) => setActiveOverlayRoute(route), []);
  const clearOverlay = useCallback(() => setActiveOverlayRoute(null), []);

  useEffect(() => {
    nativeSessionService.start();
    let generation = 0;
    setSettingsLoading(true);
    setProfileLoading(true);
    setError(null);
    setProfileError(null);
    let unsubscribeAccessProfile: (() => void) | undefined;
    let offlineRetryTimer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribeAuth = authService.subscribeToVerifiedAuthState((user) => {
      const requestGeneration = ++generation;
      setPreviewRoute(null);
      setProfile(null);
      setProfileError(null);
      unsubscribeAccessProfile?.();
      unsubscribeAccessProfile = undefined;
      if (!user) {
        setProfile(null);
        setProfileLoading(false);
        return;
      }
      setProfileLoading(true);
      let latestProfile: UserProfile | null = null;
      // Role and account changes apply as soon as they reach the phone (this also catches up after an offline start).
      const listenForAccessChanges = () => authService.subscribeToUserAccessProfile(
        user.uid,
        (accessProfile) => {
          if (requestGeneration !== generation) return;
          setPreviewRoute(null);
          setProfile((currentProfile) => currentProfile
            ? { ...currentProfile, ...accessProfile }
            : currentProfile);
          // A Student/Regular switch, made here or on the website, must also show after an offline start.
          if (latestProfile && (latestProfile.accountType !== accessProfile.accountType || latestProfile.studentLevel !== accessProfile.studentLevel)) {
            latestProfile = { ...latestProfile, ...accessProfile };
            void authService.keepOfflineProfile(latestProfile).catch(() => undefined);
          }
        },
        () => { if (requestGeneration === generation) { setProfileError('Your access could not be verified.'); setPreviewRoute(null); } },
      );
      void (async () => {
        try {
          const nextProfile = await authService.getUserProfile(user.uid);
          if (requestGeneration !== generation) return;
          if (!nextProfile) throw new Error('Access profile unavailable.');
          setProfile(nextProfile);
          latestProfile = nextProfile;
          void authService.keepOfflineProfile(nextProfile).catch(() => undefined);
          unsubscribeAccessProfile = listenForAccessChanges();
        } catch (profileLoadError: unknown) {
          if (requestGeneration !== generation) return;
          // No connection: open with the profile from the last time it loaded on this phone, like WhatsApp does.
          // The server and database rules still check every write, so this only lets the app open and show what it has.
          const offlineProfile = authService.isOfflineError(profileLoadError)
            ? await authService.getOfflineProfile(user.uid).catch(() => null)
            : null;
          if (requestGeneration !== generation) return;
          if (offlineProfile) {
            setProfile(offlineProfile);
            latestProfile = offlineProfile;
            unsubscribeAccessProfile = listenForAccessChanges();
            return;
          }
          setProfile(null);
          setProfileError('Your access could not be verified.');
          // Offline with nothing saved yet: try again by itself, so the app unlocks once the connection is back.
          if (authService.isOfflineError(profileLoadError)) {
            offlineRetryTimer = setTimeout(() => setAttempt((current) => current + 1), OFFLINE_RETRY_MS);
          }
        } finally {
          if (requestGeneration === generation) setProfileLoading(false);
        }
      })();
    });
    const unsubscribeSettings = pageAccessService.subscribeToSettings((nextSettings) => {
      setSettings(nextSettings);
      setPreviewRoute(null);
      setError(null);
      setSettingsLoading(false);
    }, (subscriptionError) => {
      setError(subscriptionError.message);
      setSettingsLoading(false);
    });
    return () => {
      ++generation;
      if (offlineRetryTimer) clearTimeout(offlineRetryTimer);
      unsubscribeAuth();
      unsubscribeAccessProfile?.();
      unsubscribeSettings();
    };
  }, [attempt]);

  useEffect(() => { nativeSessionService.setPreview(previewRoute); }, [previewRoute]);

  const premiumTrialExpiresAt = usePremiumTrial(profile?.uid);
  const authorization = useMemo(
    () => profile ? authorizationService.resolve(profile, premiumTrialExpiresAt !== null) : EMPTY_AUTHORIZATION,
    [profile, premiumTrialExpiresAt],
  );

  const getDecision = useCallback(
    (route: string) => pageAccessService.getDecision(settings, route, authorization, previewRoute, !settingsLoading && !profileLoading && !error && !profileError),
    [authorization, settings, previewRoute, settingsLoading, profileLoading, error, profileError],
  );
  const showAccountType = useCallback((uid: string, accountType: string, studentLevel?: string) => {
    setProfile((current) => (current?.uid === uid ? { ...current, accountType, ...(studentLevel ? { studentLevel } : {}) } : current));
  }, []);
  const enterPreview = useCallback((route: string) => {
    if (!getDecision(route).canEnterPreview) return;
    nativeSessionService.setPreview(pageAccessService.normalizeRoute(route));
    setPreviewRoute(pageAccessService.normalizeRoute(route));
    setActiveOverlayRoute(null);
  }, [getDecision]);
  useEffect(() => {
    pageAccessService.bindDecision(getDecision);
    return () => pageAccessService.bindDecision(null);
  }, [getDecision]);

  const value = useMemo<PageAccessContextValue>(() => ({
    premiumTrialExpiresAt,
    settings,
    loading: settingsLoading || profileLoading,
    error: error ?? profileError,
    profile,
    showAccountType,
    authorization,
    getDecision,
    activeOverlayRoute,
    triggerOverlay,
    clearOverlay,
    enterPreview, exitPreview, retry,
  }), [activeOverlayRoute, authorization, clearOverlay, enterPreview, error, exitPreview, getDecision, premiumTrialExpiresAt, profile, profileError, profileLoading, retry, settings, settingsLoading, showAccountType, triggerOverlay]);

  return <PageAccessContext.Provider value={value}>{children}</PageAccessContext.Provider>;
}

export function usePageAccess(): PageAccessContextValue {
  const context = useContext(PageAccessContext);
  if (!context) throw new Error('PageAccessProvider is required');
  return context;
}
