/**
 * Requests and results of the manageCommunityWorkspace Cloud Function (functions/src/CommunityWorkspaceService.ts).
 * Identical copies: shared/types/communityWorkspace.ts (website), functions/src/web/shared/types/communityWorkspace.ts and
 * Ourlime-Mobile/lib/types/communityWorkspace.ts (checked by functions/tests/community-permissions.test.cjs).
 * Dates travel as ISO strings. Lists are bounded and paged with an opaque cursor.
 */
import type {
  CommunityAction,
  CommunityModuleConfig,
  CommunityModuleId,
  CommunityModuleLabels,
  CommunityRole,
  CommunityRolePermissions,
  CommunityVisibility,
} from '../communityPermissions';

export const COMMUNITY_REACTIONS = ['love', 'celebrate', 'support', 'insightful', 'funny'] as const;
export type CommunityReaction = typeof COMMUNITY_REACTIONS[number];
export const COMMUNITY_REACTION_EMOJI: { [reaction in CommunityReaction]: string } = {
  love: '❤️', celebrate: '🎉', support: '🤝', insightful: '💡', funny: '😂',
};
export const COMMUNITY_REACTION_LABELS: { [reaction in CommunityReaction]: string } = {
  love: 'Love', celebrate: 'Celebrate', support: 'Support', insightful: 'Insightful', funny: 'Funny',
};

export const COMMUNITY_NOTICE_CATEGORIES = ['announcement', 'urgent', 'deadline', 'meeting', 'opportunity', 'achievement', 'volunteer'] as const;
export type CommunityNoticeCategory = typeof COMMUNITY_NOTICE_CATEGORIES[number];
export const COMMUNITY_NOTICE_CATEGORY_LABELS: { [category in CommunityNoticeCategory]: string } = {
  announcement: 'Announcement', urgent: 'Urgent', deadline: 'Deadline', meeting: 'Meeting', opportunity: 'Opportunity',
  achievement: 'Achievement', volunteer: 'Volunteers needed',
};

export const COMMUNITY_FORM_FIELD_TYPES = ['short_text', 'long_text', 'choice', 'multi_choice', 'number', 'date', 'checkbox'] as const;
export type CommunityFormFieldType = typeof COMMUNITY_FORM_FIELD_TYPES[number];
export const COMMUNITY_FORM_FIELD_LABELS: { [type in CommunityFormFieldType]: string } = {
  short_text: 'Short answer', long_text: 'Paragraph', choice: 'One choice', multi_choice: 'Several choices', number: 'Number',
  date: 'Date', checkbox: 'Yes / no',
};

export const COMMUNITY_RESOURCE_CATEGORIES = ['general', 'document', 'guide', 'form', 'media', 'learning', 'policy'] as const;
export type CommunityResourceCategory = typeof COMMUNITY_RESOURCE_CATEGORIES[number];
export const COMMUNITY_RESOURCE_CATEGORY_LABELS: { [category in CommunityResourceCategory]: string } = {
  general: 'General', document: 'Document', guide: 'Guide', form: 'Form', media: 'Media', learning: 'Learning', policy: 'Policy',
};

export const COMMUNITY_DIRECTORY_FIELDS = ['headline', 'location', 'profession', 'organization', 'skills', 'interests'] as const;
export type CommunityDirectoryField = typeof COMMUNITY_DIRECTORY_FIELDS[number];
export const COMMUNITY_DIRECTORY_FIELD_LABELS: { [field in CommunityDirectoryField]: string } = {
  headline: 'Headline', location: 'Location', profession: 'Profession', organization: 'Organization', skills: 'Skills', interests: 'Interests',
};
/** Who sees a directory field: every member, the Community's staff, or nobody (kept for yourself). */
export type CommunityDirectoryFieldVisibility = 'members' | 'staff' | 'hidden';

export type CommunityCalendarKind = 'event' | 'notice' | 'form';
export type CommunitySearchKind = 'posts' | 'members' | 'events' | 'discussions' | 'resources';
export const COMMUNITY_SEARCH_KINDS: readonly CommunitySearchKind[] = ['posts', 'members', 'events', 'discussions', 'resources'];

export type CommunityPage<TItem> = { items: TItem[]; nextCursor: string | null };

export type CommunityWorkspaceOverview = {
  communityId: string;
  viewerRole: CommunityRole;
  permissions: { [action in CommunityAction]: boolean };
  modules: CommunityModuleConfig;
  moduleLabels: CommunityModuleLabels;
  visibility: CommunityVisibility;
  rules: string[];
  muted: boolean;
  /** Per-role overrides; sent only to viewers who may manage settings (empty otherwise). */
  rolePermissions: CommunityRolePermissions;
};

export type CommunityNotice = {
  id: string;
  title: string;
  body: string;
  category: CommunityNoticeCategory;
  pinned: boolean;
  requiresAck: boolean;
  acknowledged: boolean;
  ackCount: number;
  authorId: string;
  authorName: string;
  createdAt: string | null;
  expiresAt: string | null;
};

export type CommunityAcknowledgement = { userId: string; name: string; acknowledgedAt: string | null };

export type CommunityThread = {
  id: string;
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  replyCount: number;
  pinned: boolean;
  locked: boolean;
  createdAt: string | null;
  lastActivityAt: string | null;
};

export type CommunityThreadReply = { id: string; body: string; authorId: string; authorName: string; createdAt: string | null };
export type CommunityThreadDetail = { thread: CommunityThread; replies: CommunityPage<CommunityThreadReply> };

export type CommunityCalendarEntry = {
  id: string;
  kind: CommunityCalendarKind;
  title: string;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  /** The record this entry points to: entries are computed from events, notices and forms, never stored twice. */
  sourceId: string;
};

export type CommunityFormField = {
  id: string;
  label: string;
  type: CommunityFormFieldType;
  required: boolean;
  options: string[];
};

export type CommunityForm = {
  id: string;
  title: string;
  description: string;
  fields: CommunityFormField[];
  opensAt: string | null;
  closesAt: string | null;
  isClosed: boolean;
  isOpen: boolean;
  responseCount: number;
  createdBy: string;
  createdAt: string | null;
  hasResponded: boolean;
};

export type CommunityFormAnswer = string | number | boolean | string[];
export type CommunityFormAnswers = { [fieldId: string]: CommunityFormAnswer };
export type CommunityFormResponse = { userId: string; name: string; answers: CommunityFormAnswers; submittedAt: string | null };
export type CommunityFormDetail = { form: CommunityForm; myAnswers: CommunityFormAnswers | null };

export type CommunityResource = {
  id: string;
  title: string;
  description: string;
  /** For a link: the https address. For an uploaded file: empty; openResource returns a short-lived link. */
  url: string;
  kind: 'link' | 'file';
  fileName: string;
  contentType: string;
  size: number;
  category: CommunityResourceCategory;
  featured: boolean;
  createdBy: string;
  authorName: string;
  createdAt: string | null;
};

export type CommunityCommitteeMember = { userId: string; name: string; isLead: boolean };
export type CommunityCommittee = {
  id: string;
  name: string;
  description: string;
  members: CommunityCommitteeMember[];
  isMember: boolean;
  createdAt: string | null;
};

export type CommunityDirectoryProfile = {
  listed: boolean;
  fields: { [field in CommunityDirectoryField]: string };
  visibility: { [field in CommunityDirectoryField]: CommunityDirectoryFieldVisibility };
};

export type CommunityDirectoryEntry = {
  userId: string;
  name: string;
  userName: string;
  profileImage: string;
  role: CommunityRole;
  /** Only the fields this viewer may see. */
  fields: { [field in CommunityDirectoryField]?: string };
};

export type CommunitySearchResult = {
  kind: CommunitySearchKind;
  id: string;
  title: string;
  snippet: string;
  createdAt: string | null;
  /** Members only: the profile handle, for opening the profile. */
  userName?: string;
};

export type CommunityReactionSummary = { counts: { [reaction in CommunityReaction]?: number }; mine: CommunityReaction | null };

/** Media, totals and the viewer's like for Community posts, read on the server so private Communities stay private. */
export type CommunityPostExtras = {
  media: {
    id: string;
    type: string;
    typeUrl: string;
    fileName: string;
    displayOrder: number | null;
    thumbnailUrl: string | null;
    trimStartSeconds: number | null;
    trimEndSeconds: number | null;
    durationSeconds: number | null;
  }[];
  likeCount: number;
  commentCount: number | null;
  shareCount: number | null;
  likedByViewer: boolean;
};

export type CommunityNoticeInput = {
  title: string;
  body: string;
  category: CommunityNoticeCategory;
  pinned: boolean;
  requiresAck: boolean;
  notifyMembers: boolean;
  expiresAt: string | null;
};

export type CommunityFormInput = {
  title: string;
  description: string;
  fields: { label: string; type: CommunityFormFieldType; required: boolean; options: string[] }[];
  opensAt: string | null;
  closesAt: string | null;
};

/** A link (url) or a file uploaded with startResourceUpload (uploadId); exactly one of them. */
export type CommunityResourceInput = { title: string; description: string; url?: string; uploadId?: string; category: CommunityResourceCategory };

/** Uploaded resource files: documents and images only, at most COMMUNITY_RESOURCE_FILE_MAX_BYTES. Mirrored in storage.rules. */
export const COMMUNITY_RESOURCE_FILE_TYPES: { [contentType: string]: string } = {
  'application/pdf': 'PDF',
  'application/msword': 'Word',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/vnd.ms-excel': 'Excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
  'application/vnd.ms-powerpoint': 'PowerPoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint',
  'text/plain': 'Text',
  'text/csv': 'CSV',
  'image/jpeg': 'Image',
  'image/png': 'Image',
  'image/webp': 'Image',
  'image/gif': 'Image',
};
export const COMMUNITY_RESOURCE_FILE_MAX_BYTES = 20 * 1024 * 1024;

export function isCommunityResourceFileType(contentType: string): boolean {
  return Object.prototype.hasOwnProperty.call(COMMUNITY_RESOURCE_FILE_TYPES, contentType);
}

/** Readable file size, e.g. "2.4 MB". */
export function formatCommunityFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

type WithCommunity<TInput> = TInput & { communityId: string };

export type CommunityWorkspaceInput =
  | { action: 'postExtras'; postIds: string[] }
  | WithCommunity<{ action: 'overview' }>
  | WithCommunity<{ action: 'updateSettings'; modules?: Partial<CommunityModuleConfig>; moduleLabels?: CommunityModuleLabels; visibility?: CommunityVisibility; rolePermissions?: CommunityRolePermissions }>
  | WithCommunity<{ action: 'updateRules'; rules: string[] }>
  | WithCommunity<{ action: 'setMuted'; muted: boolean }>
  | WithCommunity<{ action: 'listOwnerCandidates' }>
  | WithCommunity<{ action: 'transfer_ownership'; userId: string }>
  | WithCommunity<{ action: 'listNotices'; cursor?: string | null }>
  | WithCommunity<{ action: 'createNotice'; notice: CommunityNoticeInput }>
  | WithCommunity<{ action: 'acknowledgeNotice'; noticeId: string }>
  | WithCommunity<{ action: 'listAcknowledgements'; noticeId: string; cursor?: string | null }>
  | WithCommunity<{ action: 'deleteNotice'; noticeId: string }>
  | WithCommunity<{ action: 'search'; query: string; kinds?: CommunitySearchKind[] }>
  | WithCommunity<{ action: 'react'; postId: string; reaction: CommunityReaction | null }>
  | WithCommunity<{ action: 'reactionSummary'; postIds: string[] }>
  | WithCommunity<{ action: 'listThreads'; cursor?: string | null }>
  | WithCommunity<{ action: 'createThread'; title: string; body: string }>
  | WithCommunity<{ action: 'getThread'; threadId: string; cursor?: string | null }>
  | WithCommunity<{ action: 'replyThread'; threadId: string; body: string }>
  | WithCommunity<{ action: 'moderateThread'; threadId: string; operation: 'pin' | 'unpin' | 'lock' | 'unlock' | 'delete' }>
  | WithCommunity<{ action: 'calendar'; from: string; to: string }>
  | WithCommunity<{ action: 'listForms' }>
  | WithCommunity<{ action: 'getForm'; formId: string }>
  | WithCommunity<{ action: 'createForm'; form: CommunityFormInput }>
  | WithCommunity<{ action: 'submitForm'; formId: string; answers: CommunityFormAnswers }>
  | WithCommunity<{ action: 'listResponses'; formId: string; cursor?: string | null }>
  | WithCommunity<{ action: 'closeForm'; formId: string }>
  | WithCommunity<{ action: 'deleteForm'; formId: string }>
  | WithCommunity<{ action: 'listResources'; category?: CommunityResourceCategory | null }>
  | WithCommunity<{ action: 'startResourceUpload'; fileName: string; contentType: string; size: number }>
  | WithCommunity<{ action: 'createResource'; resource: CommunityResourceInput }>
  | WithCommunity<{ action: 'openResource'; resourceId: string }>
  | WithCommunity<{ action: 'featureResource'; resourceId: string; featured: boolean }>
  | WithCommunity<{ action: 'deleteResource'; resourceId: string }>
  | WithCommunity<{ action: 'listCommittees' }>
  | WithCommunity<{ action: 'createCommittee'; name: string; description: string }>
  | WithCommunity<{ action: 'updateCommitteeMember'; committeeId: string; userId: string; operation: 'add' | 'remove' | 'lead' }>
  | WithCommunity<{ action: 'deleteCommittee'; committeeId: string }>
  | WithCommunity<{ action: 'getDirectoryProfile' }>
  | WithCommunity<{ action: 'saveDirectoryProfile'; profile: CommunityDirectoryProfile }>
  | WithCommunity<{ action: 'listDirectory'; query?: string; cursor?: string | null }>;

/** An admin the owner can give the Community to. */
export type CommunityOwnerCandidate = { userId: string; name: string; userName: string; profileImage: string };

export type CommunityWorkspaceAction = CommunityWorkspaceInput['action'];

/** The result each action returns. */
export type CommunityWorkspaceResult = {
  postExtras: { [postId: string]: CommunityPostExtras };
  overview: CommunityWorkspaceOverview;
  updateSettings: CommunityWorkspaceOverview;
  updateRules: { rules: string[] };
  setMuted: { muted: boolean };
  listOwnerCandidates: { candidates: CommunityOwnerCandidate[] };
  /** The caller, no longer the owner, stays an admin. */
  transfer_ownership: CommunityWorkspaceOverview;
  listNotices: CommunityPage<CommunityNotice>;
  createNotice: CommunityNotice;
  acknowledgeNotice: { acknowledged: true; ackCount: number };
  listAcknowledgements: CommunityPage<CommunityAcknowledgement>;
  deleteNotice: { deleted: true };
  search: { results: CommunitySearchResult[] };
  react: CommunityReactionSummary;
  reactionSummary: { [postId: string]: CommunityReactionSummary };
  listThreads: CommunityPage<CommunityThread>;
  createThread: CommunityThread;
  getThread: CommunityThreadDetail;
  replyThread: CommunityThreadReply;
  moderateThread: { threadId: string; deleted: boolean };
  calendar: { entries: CommunityCalendarEntry[] };
  listForms: { forms: CommunityForm[] };
  getForm: CommunityFormDetail;
  createForm: CommunityForm;
  submitForm: { submitted: true };
  listResponses: CommunityPage<CommunityFormResponse>;
  closeForm: CommunityForm;
  deleteForm: { deleted: true };
  listResources: { resources: CommunityResource[] };
  startResourceUpload: { uploadId: string; path: string };
  createResource: CommunityResource;
  openResource: { url: string };
  featureResource: CommunityResource;
  deleteResource: { deleted: true };
  listCommittees: { committees: CommunityCommittee[] };
  createCommittee: CommunityCommittee;
  updateCommitteeMember: CommunityCommittee;
  deleteCommittee: { deleted: true };
  getDirectoryProfile: CommunityDirectoryProfile;
  saveDirectoryProfile: CommunityDirectoryProfile;
  listDirectory: CommunityPage<CommunityDirectoryEntry>;
};

export type { CommunityModuleId };
