import { create } from 'zustand';
import { INITIAL_APP_UPDATE_STATE, type AppUpdateState } from '@/lib/services/AppUpdateStateMachine';

export type AppUpdateSheetMode = 'update' | 'whats_new';

/** A question the update flow is waiting on before it can continue. */
export type AppUpdatePrompt = 'none' | 'install_permission' | 'metered_download' | 'busy';

type AppUpdateStoreState = AppUpdateState & {
  isSheetVisible: boolean;
  sheetMode: AppUpdateSheetMode;
  /** Release notes for the one-time "What's new" after an update. */
  whatsNewVersion: string;
  whatsNewNotes: string[];
  /** Notes of the announced quick update (siteConfig/mobileApp.latestOta), shown on "An update is ready". */
  otaNotes: string[];
  /** Why the critical quick update can't wait; empty when there is none. */
  criticalReason: string;
  prompt: AppUpdatePrompt;
  installedVersion: string;
  installedVersionCode: number | null;
  /** True on sideload builds with the native installer present (otherwise "Update now" opens the store). */
  canInstallInApp: boolean;
  /** A critical quick update this phone can install now (AppUpdatePolicy): the sheet can't be closed. Every other update is optional. */
  isMandatory: boolean;
};

// Presentation only: AppUpdateService owns every transition and writes here.
export const useAppUpdateStore = create<AppUpdateStoreState>(() => ({
  ...INITIAL_APP_UPDATE_STATE,
  isSheetVisible: false,
  sheetMode: 'update',
  whatsNewVersion: '',
  whatsNewNotes: [],
  otaNotes: [],
  criticalReason: '',
  prompt: 'none',
  installedVersion: '',
  installedVersionCode: null,
  canInstallInApp: false,
  isMandatory: false,
}));
