export type CommunityLearningLink = { id: string; courseId: string; title: string; cohortId: string | null; cohortName: string | null; available: boolean };
export type CommunityLearningCourse = { id: string; title: string };
/** A link to another instructor's course waiting for that instructor's approval (managers only). */
export type CommunityLearningPendingRequest = { id: string; courseId: string; title: string };
export type CommunityLearningState = { enabled: boolean; canManage: boolean; links: CommunityLearningLink[]; pendingRequests?: CommunityLearningPendingRequest[] };
/** link: pending is true when the course's instructor approves links first. */
export type CommunityLearningChange = { changed: boolean; pending?: boolean };
export type CommunityLearningInput =
  | { action: 'list' | 'courses'; communityId: string }
  | { action: 'cohorts'; communityId: string; courseId: string }
  | { action: 'set_enabled'; communityId: string; enabled: boolean }
  | { action: 'link'; communityId: string; courseId: string; cohortId?: string }
  | { action: 'unlink'; communityId: string; linkId: string };
