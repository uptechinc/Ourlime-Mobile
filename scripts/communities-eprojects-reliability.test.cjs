const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const mobileRoot = path.resolve(__dirname, '..');
const webRoot = path.resolve(mobileRoot, '..');
const readMobile = (relativePath) => fs.readFileSync(path.join(mobileRoot, relativePath), 'utf8');
const readWeb = (relativePath) => fs.readFileSync(path.join(webRoot, relativePath), 'utf8');

test('community creation stays actionable and reports the first invalid field', () => {
  const modal = readMobile('components/communities/CreateCommunityModal.tsx');
  const service = readMobile('lib/services/CommunityService.ts');
  assert.match(modal, /disabled=\{submitting\}/);
  assert.match(modal, /Select a category/);
  assert.match(modal, /scrollRef\.current\?\.scrollTo/);
  assert.match(modal, /InteractionManager\.runAfterInteractions/);
  assert.match(modal, /result\.field === 'title' \? 0/);
  assert.match(modal, /titleInputRef\.current\?\.focus\(\)/);
  assert.match(service, /validateCreateInput\(/);
  for (const field of ['title', 'slug', 'availability', 'category', 'terms']) assert.match(service, new RegExp(`field: '${field}'`));
});

test('community creation and membership have direct Firebase paths and duplicate guards', () => {
  // CommunityService delegates the Firestore work to CommunityDataService.
  const service = readMobile('lib/services/CommunityService.ts');
  const data = readMobile('lib/services/CommunityDataService.ts');
  assert.match(service, /private readonly data = communityDataService;/);
  assert.match(service, /this\.data\.updateMembership\(communityId, action\)/);
  const create = data.slice(data.indexOf('public async createCommunity'), data.indexOf('public async updateCommunity'));
  // Duplicate URL or name is refused before anything is written.
  assert.match(create, /if \(!slugMatch\.empty\) throw new Error/);
  assert.match(create, /if \(!titleMatch\.empty\) throw new Error/);
  // The community, the owner's canonical membership and the count document are written in one batch.
  assert.match(create, /const batch = writeBatch\(db\);/);
  assert.match(create, /batch\.set\(doc\(db, 'communityVariantMembership', `\$\{communityRef\.id\}_\$\{viewerId\}`\)/);
  assert.match(create, /batch\.set\(doc\(db, 'communityVariantMembershipAndLikeCount', communityRef\.id\), \{[^}]*membershipCount: 1/);
  assert.match(create, /await batch\.commit\(\);/);
  const membership = data.slice(data.indexOf('public async updateMembership'), data.indexOf('public async fetchJoinRequests'));
  // An active member asking to join a private community is already joined, not re-requested.
  assert.match(membership, /if \(!activeMembership\.empty\) return 'joined';/);
  // Joining runs in a transaction on the canonical membership and only counts a member who was not already active.
  assert.match(membership, /await runTransaction\(db, async \(transaction\) => \{\s*const current = await transaction\.get\(canonicalRef\);\s*if \(current\.exists\(\) && current\.data\(\)\.isMember === true\) return;[\s\S]*?membershipCount: increment\(1\)/);
  const directory = data.slice(data.indexOf('private async buildDirectoryCards'), data.indexOf('public async getCommunityDetail'));
  // Count documents load in one batched read, not one getDoc per community.
  assert.match(directory, /firestoreBatchReadService\.getDocumentsByIds\('communityVariantMembershipAndLikeCount', communityIds\)/);
  // Member counts come from unique active members; a missing or 0 stored count falls back to that canonical count.
  assert.match(directory, /const activeMemberIds = \[\.\.\.new Set\(activeMemberships\.map\(\(membership\) => readString\(membership\.userId\)\)\.filter\(Boolean\)\)\];/);
  assert.match(directory, /const memberCount = storedMemberCount === null \|\| \(storedMemberCount === 0 && derivedMemberCount > 0\) \? derivedMemberCount : storedMemberCount;/);
  // A missing post count is re-counted from the posts themselves.
  assert.match(directory, /getCountFromServer\(query\(collection\(db, 'communityVariantDetails'\), where\('communityVariantId', '==', communityId\)\)\)/);
});

test('featured community also stays in the browse collection, like the website grid', () => {
  // Changed on purpose in e83a8b1: excluding it hid it under Joined or Mine and broke the "x of y" count.
  const screen = readMobile('components/communities/CommunitiesScreen.tsx');
  assert.match(screen, /const visibleCommunities = useMemo\(\(\) => resource\.data\?\.items \?\? \[\], \[resource\.data\?\.items\]\);/);
  assert.doesNotMatch(screen, /community\.id !== cachedHeroCommunity\?\.id/);
  assert.match(screen, /cachedHeroCommunity \? \(/);
  assert.match(screen, /data=\{[\s\S]*?visibleCommunities/);
});

test('community permissions come from community roles, never site-admin inheritance', () => {
  const mobile = readMobile('lib/services/CommunityService.ts');
  const access = readWeb('app/api/lib/services/communities/serverAccess.ts');
  const directory = readWeb('app/api/lib/services/communities/communityDirectoryServer.ts');
  assert.match(mobile, /getCapabilities\(/);
  assert.doesNotMatch(access, /canManageMembers = [^\n]*isSiteAdmin/);
  assert.doesNotMatch(access, /hasAccess = [^\n]*isSiteAdmin/);
  assert.doesNotMatch(directory, /canDelete: [^\n]*isSiteAdmin/);
});

test('child safety validation identifies the exact step and field', () => {
  const service = readMobile('lib/services/ChildSafetyReportService.ts');
  const wizard = readMobile('components/safety/ChildSafetyReportWizard.tsx');
  assert.match(service, /step: 1, field: 'category'/);
  assert.match(service, /step: 3, field: 'description'/);
  assert.match(service, /step: 4, field: 'evidence'/);
  assert.match(service, /step: 4, field: 'good_faith'/);
  assert.match(wizard, /setStep\(validation\.step\)/);
  assert.match(wizard, /descriptionRef\.current\?\.focus/);
});

test('community feed preloading hydrates all and seeds derived filters', () => {
  const preload = readMobile('lib/services/AppPreloadService.ts');
  assert.match(preload, /scope: 'communities'/);
  assert.match(preload, /hydrate\(communityQuery\)/);
  assert.match(preload, /seedDerivedFilters\(userId, 'communities'\)/);
});

test('project controls explain denied actions and task publication has direct fallback', () => {
  const service = readMobile('lib/services/ProjectService.ts');
  const board = readMobile('app/projectManagement/[id]/index.tsx');
  const drafts = readMobile('lib/services/ContentDraftService.ts');
  assert.match(service, /getMutationCapability\(/);
  for (const reason of ['secure session', 'read-only', 'owners and admins', 'Viewers']) assert.match(service, new RegExp(reason));
  // Since e83a8b1 each board handler explains its own denied capability (handleCapabilityAction was removed).
  assert.match(board, /if \(!writeCapability\.allowed\) \{ setFeedback\(\{ title: 'New task unavailable', message: writeCapability\.reason/);
  assert.match(board, /if \(!writeCapability\.allowed\) \{ setFeedback\(\{ title: 'Task update unavailable', message: writeCapability\.reason/);
  assert.match(board, /if \(!inviteCapability\.allowed\) \{ setFeedback\(\{ title: 'Invitations unavailable', message: inviteCapability\.reason/);
  assert.match(board, /writeBlockedReason=\{writeCapability\.allowed \? '' : writeCapability\.reason\}/);
  // The task sheet is split in components/projectManagement/work/task: a denied write shows the reason, and an empty
  // checklist item or comment cannot be sent.
  const checklist = readMobile('components/projectManagement/work/task/TaskChecklist.tsx');
  assert.match(checklist, /if \(!canWrite\) \{ toast\.error\(writeBlockedReason\); return; \}\s*const title = newSubtask\.trim\(\);\s*if \(!title\) return;/);
  assert.match(checklist, /isDisabled=\{!newSubtask\.trim\(\)\}/);
  assert.match(readMobile('components/projectManagement/work/task/TaskDetails.tsx'), /!canWrite && writeBlockedReason \?/);
  const composer = readMobile('components/projectManagement/work/task/TaskComposer.tsx');
  assert.match(composer, /const content = newComment\.trim\(\);\s*if \(!content\) return;/);
  assert.match(composer, /disabled=\{busy !== null \|\| !newComment\.trim\(\)\}/);
  // The direct task fallback was removed on purpose in 0214adf (the rules deny direct task writes): tasks publish
  // only through the publishContentDraft callable, and an unconfirmed publication keeps the draft.
  assert.doesNotMatch(drafts, /publishTaskDirect/);
  assert.doesNotMatch(drafts, /transaction\.set\(taskReference/);
  assert.match(drafts, /httpsCallable\(getFunctions\(\), 'publishContentDraft'\)\(\{ draftId: draft\.id, operationId: stored\.value\.operationId, revision: stored\.value\.revision/);
  assert.match(drafts, /if \(!receipt\) throw new Error\('Publication was not confirmed\. Your draft was retained\.'\);/);
});

test('project directory keeps cached content visible while refreshing', () => {
  const screen = readMobile('app/projectManagement/index.tsx');
  const resource = readMobile('lib/services/ProjectResourceService.ts');
  const preload = readMobile('lib/services/AppPreloadService.ts');
  assert.match(screen, /useProjectsResource/);
  assert.doesNotMatch(screen, /setProjects\(\[\]\)/);
  assert.match(resource, /status: current\?\.data \? 'refreshing' : 'hydrating'/);
  assert.match(resource, /PROJECT_DIRECTORY_RETENTION_MS/);
  assert.match(resource, /LocalCacheService/);
  assert.match(preload, /project-directory:complete/);
  assert.match(screen, /useFocusEffect\(useCallback\(\(\) => \{\s*setOpeningProjectId\(null\)/);
});

test('project reads do not wait for the native mutation session', () => {
  const service = readMobile('lib/services/ProjectService.ts');
  const listMethod = service.slice(service.indexOf('public async listForCurrentUser'), service.indexOf('public getCachedProject'));
  const getMethod = service.slice(service.indexOf('public async getProject'), service.indexOf('public async claimEmailInvites'));
  assert.doesNotMatch(listMethod, /nativeSessionService\.(ensure|assertOwner)/);
  assert.doesNotMatch(getMethod, /nativeSessionService\.(ensure|assertOwner)/);
});

test('submission success remains keyed to the four-second reconciliation expiry', () => {
  const service = readMobile('lib/services/PostSubmissionService.ts');
  const testSource = readMobile('lib/services/PostSubmissionService.test.mjs');
  assert.match(service, /4_000/);
  assert.match(testSource, /validateCreateInput: \(\) => \{\}/);
  assert.match(testSource, /completed submission clears only after reconciliation/);
});
