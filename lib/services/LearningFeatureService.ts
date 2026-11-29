import { useEffect, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth } from '@/lib/firebaseConfig';

/** Round 3 eLearning features behind server flags (functions/src/LearningFeatureFlags.ts). All off until the owner enables them. */
export type LearningFeatureStates = {
  resourceReleaseHold: boolean;
  documentAttachmentSearch: boolean;
  organizations: boolean;
  capstones: boolean;
  groupAssignmentProjects: boolean;
  mediaLicences: boolean;
  retireDirectAssistantAdd: boolean;
  smallGroupSuppression: boolean;
  recordCorrections: boolean;
};

export const LEARNING_FEATURES_OFF: LearningFeatureStates = {
  resourceReleaseHold: false, documentAttachmentSearch: false, organizations: false, capstones: false, groupAssignmentProjects: false,
  mediaLicences: false, retireDirectAssistantAdd: false, smallGroupSuppression: false, recordCorrections: false,
};

/** Unknown or missing values read as off, so an older server (without the action) hides every Round 3 feature. */
export function decodeLearningFeatures(value: unknown): LearningFeatureStates {
  const source = value && typeof value === 'object' ? value as { [key: string]: unknown } : {};
  const states = { ...LEARNING_FEATURES_OFF };
  for (const key of Object.keys(states) as (keyof LearningFeatureStates)[]) states[key] = source[key] === true;
  return states;
}

class LearningFeatureService {
  private static instance: LearningFeatureService;
  private cached: { userId: string; states: Promise<LearningFeatureStates> } | null = null;

  public static getInstance(): LearningFeatureService {
    return this.instance ??= new LearningFeatureService();
  }

  public get(): Promise<LearningFeatureStates> {
    const userId = auth.currentUser?.uid;
    if (!userId) return Promise.resolve(LEARNING_FEATURES_OFF);
    if (this.cached?.userId === userId) return this.cached.states;
    const states = httpsCallable<{ action: string }, { features?: unknown }>(getFunctions(app), 'manageLearning')({ action: 'learning_features' })
      .then((result) => decodeLearningFeatures(result.data.features))
      .catch((error: unknown) => {
        console.error('[LearningFeatureService.get] Error:', error instanceof Error ? error.message : 'Unknown error');
        this.cached = null;
        return LEARNING_FEATURES_OFF;
      });
    this.cached = { userId, states };
    return states;
  }
}

export const learningFeatureService = LearningFeatureService.getInstance();

/** The feature states, off until loaded (features stay hidden while loading or after a failure). */
export function useLearningFeatures(): LearningFeatureStates {
  const [states, setStates] = useState<LearningFeatureStates>(LEARNING_FEATURES_OFF);
  useEffect(() => {
    let active = true;
    void learningFeatureService.get().then((loaded) => { if (active) setStates(loaded); });
    return () => { active = false; };
  }, []);
  return states;
}
