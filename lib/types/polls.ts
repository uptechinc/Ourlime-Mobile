/**
 * Poll settings, lifecycle and the Community poll view (same contract as the website and the Cloud Functions in
 * functions/src/PollRules.ts and PollLifecycleService.ts on the website repo).
 */
export type ResultsVisibility = 'always' | 'after_vote' | 'after_close';
export type PollLifecycle = 'scheduled' | 'open' | 'closed' | 'archived';
export type PollAudience = 'members' | 'staff' | 'event';
export type PollKind = 'feed' | 'community';
export type PollAction = 'close' | 'archive' | 'unarchive';

/** What a custom running time is counted in. */
export type PollDurationUnit = 'minutes' | 'hours' | 'days';

/** What a creator picks in PollSettingsForm. */
export type PollSettingsDraft = {
  opensAt: Date | null;
  durationHours: number;
  resultsVisibility: ResultsVisibility;
  anonymous: boolean;
  allowMultiple: boolean;
};

/** A feed poll's settings as stored on the post. */
export type FeedPollSettings = {
  opensAt: string | null;
  closesAt: string | null;
  closedAt: string | null;
  archivedAt: string | null;
  resultsVisibility: ResultsVisibility;
  anonymous: boolean;
  allowMultiple: boolean;
};

export type CommunityPollOptionView = { id: string; text: string; voteCount: number | null; selectedByViewer: boolean };

export type CommunityPollView = {
  id: string;
  communityId: string;
  creatorId: string;
  question: string;
  pollType: 'single' | 'consultation';
  options: CommunityPollOptionView[];
  questions: { id: string; text: string; allowMultiple: boolean; options: CommunityPollOptionView[] }[];
  createdAt: string;
  opensAt: string | null;
  closesAt: string | null;
  lifecycle: PollLifecycle;
  isExpired: boolean;
  totalVotes: number;
  voterCount: number;
  allowMultiple: boolean;
  resultsVisibility: ResultsVisibility;
  resultsVisible: boolean;
  resultsHiddenReason: ResultsVisibility | null;
  anonymous: boolean;
  audience: PollAudience;
  audienceLabel: string;
  eligible: boolean;
  ineligibleReason: string | null;
  research: { enabled: boolean; consentText: string };
  template: string | null;
  hasResponded: boolean;
  breakdown: {
    questionId: string;
    questionText: string;
    groups: { label: string; respondents: number; questions: { id: string; votes: number[] }[] }[];
    suppressedGroups: number;
  } | null;
  responses: { userId: string; userName: string; optionIndexes: number[] }[];
  permissions: { canVote: boolean; canDelete: boolean; canManage: boolean; canExport: boolean };
};

export type CommunityPollList = { items: CommunityPollView[]; canCreate: boolean; eventChoices: { id: string; title: string }[] };

export type PollDraftQuestion = { text: string; allowMultiple: boolean; options: string[] };

export type PollTemplate = {
  id: string;
  label: string;
  description: string;
  communityOnly: boolean;
  pollType: 'single' | 'consultation';
  question: string;
  options: string[];
  questions: PollDraftQuestion[];
  settings: Partial<PollSettingsDraft>;
};

/** Everything a Community poll creator sends to createCommunityPoll (communityId added by the caller). */
export type CommunityPollDraft = {
  question: string;
  pollType: 'single' | 'consultation';
  options: string[];
  questions: PollDraftQuestion[];
  settings: PollSettingsDraft;
  audience: PollAudience;
  audienceEventId: string | null;
  research: { enabled: boolean; consentText: string; breakdownQuestionId: string | null };
  template: string | null;
};

/** An unpublished poll in users/{uid}/pollDrafts, shared with the website (lib/polls/pollDrafts.ts there). */
export type PollDraft = {
  id: string;
  kind: PollKind;
  communityId: string;
  question: string;
  options: string[];
  settings: PollSettingsDraft;
  pollType: 'single' | 'consultation';
  questions: PollDraftQuestion[];
  research: { enabled: boolean; consentText: string; breakdownQuestionIndex: number | null };
  audience: PollAudience;
  audienceEventId: string;
  template: string;
  updatedAt: number;
};
