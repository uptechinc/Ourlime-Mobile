import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ChevronDown, ChevronUp, HandHelping, Link2, Plus } from 'lucide-react-native';
import { toast } from 'sonner-native';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { EmptyPanel, PanelHeader } from '@/components/projectManagement/ProjectPanelParts';
import { PROJECT_RIPPLE, ProjectButton, ProjectPill } from '@/components/projectManagement/ProjectUiParts';
import { ProjectDayField, ProjectEditSheet, ProjectTextField, projectListStyle } from '@/components/projectManagement/ProjectFormParts';
import { formatCalendarDate } from '@/components/projectManagement/projectFormat';
import { ContributionRequestsSkeleton, contributionOfferLabel, contributionStateLabel } from '@/components/projectManagement/projectContributionFormat';
import { contentDraftService } from '@/lib/services/ContentDraftService';
import { projectContributionRequestService } from '@/lib/services/ProjectContributionRequestService';
import { useProjectContributionOffers, useProjectContributionRequests } from '@/lib/hooks/useProjectContributionRequests';
import {
  PROJECT_CONTRIBUTION_LIMITS as LIMITS, contributionToday,
  type ProjectContributionFieldsInput, type ProjectContributionOffer, type ProjectContributionRequest,
} from '@/lib/types/projectContributionRequests';
import { withCleanup } from '@/lib/utils/withCleanup';

type ProjectContributionRequestsPanelProps = {
  projectId: string;
};

type Draft = { title: string; description: string; skills: string; estimatedHours: string; closesOn: string; maxContributors: string };

const addDays = (day: string, days: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const skillsOf = (text: string): string[] => {
  const seen = new Set<string>();
  return text.split(',').map((skill) => skill.trim()).filter((skill) => {
    const key = skill.toLowerCase();
    if (!skill || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const draftOf = (request: ProjectContributionRequest | null): Draft => (request ? {
  title: request.title, description: request.description, skills: request.skills.join(', '),
  estimatedHours: request.estimatedHours === null ? '' : String(request.estimatedHours), closesOn: request.closesOn, maxContributors: String(request.maxContributors),
} : { title: '', description: '', skills: '', estimatedHours: '', closesOn: addDays(contributionToday(), 14), maxContributors: '1' });

/** The draft checked against PROJECT_CONTRIBUTION_LIMITS: the server's fields, or the first problem in words. */
const readDraft = (draft: Draft): { fields: Required<ProjectContributionFieldsInput> } | { error: string } => {
  const title = draft.title.trim();
  if (!title) return { error: 'Add a title.' };
  const skills = skillsOf(draft.skills);
  if (skills.length > LIMITS.skills) return { error: `Keep to ${LIMITS.skills} skills.` };
  if (skills.some((skill) => skill.length > LIMITS.skillLength)) return { error: `Keep each skill to ${LIMITS.skillLength} characters.` };
  const hoursText = draft.estimatedHours.trim();
  const hours = hoursText ? Number(hoursText) : null;
  if (hours !== null && (!Number.isSafeInteger(hours) || hours < 1 || hours > LIMITS.maxHours)) return { error: `Estimated hours must be a whole number from 1 to ${LIMITS.maxHours}, or left empty.` };
  const today = contributionToday();
  if (!draft.closesOn) return { error: 'Choose the last day you take offers.' };
  if (draft.closesOn < today) return { error: 'The close date cannot be in the past.' };
  if (draft.closesOn > addDays(today, LIMITS.maxOpenDays)) return { error: `The close date can be at most ${LIMITS.maxOpenDays} days from today.` };
  const cap = Number(draft.maxContributors.trim());
  if (!Number.isSafeInteger(cap) || cap < 1 || cap > LIMITS.maxContributors) return { error: `People needed must be a whole number from 1 to ${LIMITS.maxContributors}.` };
  return { fields: { title, description: draft.description.trim(), skills, estimatedHours: hours, closesOn: draft.closesOn, maxContributors: cap } };
};

/** Only the keys that changed, for contribution_update. */
const changedFields = (next: Required<ProjectContributionFieldsInput>, request: ProjectContributionRequest): ProjectContributionFieldsInput => {
  const before: Required<ProjectContributionFieldsInput> = { title: request.title, description: request.description, skills: request.skills, estimatedHours: request.estimatedHours, closesOn: request.closesOn, maxContributors: request.maxContributors };
  const changed: ProjectContributionFieldsInput = {};
  for (const key of Object.keys(next) as (keyof ProjectContributionFieldsInput)[]) {
    if (JSON.stringify(next[key]) !== JSON.stringify(before[key])) Object.assign(changed, { [key]: next[key] });
  }
  return changed;
};

type OffersListProps = { projectId: string; request: ProjectContributionRequest; onChanged: () => void };

/** Offers on one request for its managers, with accept / decline behind confirm sheets. */
function ContributionOffersList({ projectId, request, onChanged }: OffersListProps) {
  const { colors } = useAppTheme();
  const offers = useProjectContributionOffers(projectId, request.id, true);
  const [deciding, setDeciding] = useState<{ offer: ProjectContributionOffer; decision: 'accept' | 'decline' } | null>(null);
  const [busy, setBusy] = useState(false);
  const isOpen = request.status === 'open';
  const isFull = request.acceptedCount >= request.maxContributors;

  if (offers.enabled === false) return null;

  const confirm = (): void => {
    const target = deciding;
    if (!target || busy) return;
    setBusy(true);
    void withCleanup(offers.decide(target.offer, target.decision)
      .then(() => { toast.success(target.decision === 'accept' ? `${target.offer.displayName} was invited to the project` : 'Offer declined'); onChanged(); })
      .catch((error: unknown) => {
        console.error('[ContributionOffersList.confirm] Error:', error);
        toast.error(projectContributionRequestService.messageOf(error, 'The offer could not be answered.'));
        if (projectContributionRequestService.isConflict(error) || projectContributionRequestService.isFeatureOff(error)) onChanged();
      }), () => { setBusy(false); setDeciding(null); });
  };

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }}>Offers</Text>
      {offers.error ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 13 }}>{offers.error}</Text>
          <ProjectButton isCompact variant="secondary" label="Try again" onPress={() => void offers.reload()} />
        </View>
      ) : null}
      {offers.loading && offers.offers.length === 0 ? <ActivityIndicator color={colors.accent} accessibilityLabel="Loading offers" /> : null}
      {!offers.loading && !offers.error && offers.offers.length === 0 ? <Text style={{ color: colors.secondaryText, fontSize: 13 }}>No offers yet. Community members see this request on the Community&apos;s Projects tab.</Text> : null}
      {offers.offers.map((offer) => {
        const status = contributionOfferLabel(offer.status, false);
        return (
          <View key={offer.uid} style={{ gap: 6, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700', flexShrink: 1 }}>{offer.displayName}</Text>
              <ProjectPill label={status.label} tone={status.tone} />
            </View>
            {offer.message ? <Text style={{ color: colors.secondaryText, fontSize: 13, lineHeight: 19 }}>{offer.message}</Text> : null}
            {offer.status === 'pending' && isOpen ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <ProjectButton isCompact label="Accept" isDisabled={isFull} accessibilityLabel={`Accept ${offer.displayName}'s offer`} accessibilityHint={isFull ? 'This request already has everyone it needs' : undefined} onPress={() => setDeciding({ offer, decision: 'accept' })} />
                <ProjectButton isCompact variant="secondary" label="Decline" accessibilityLabel={`Decline ${offer.displayName}'s offer`} onPress={() => setDeciding({ offer, decision: 'decline' })} />
              </View>
            ) : null}
          </View>
        );
      })}
      {offers.loadingMore ? <ActivityIndicator color={colors.accent} accessibilityLabel="Loading more offers" /> : null}
      {offers.hasMore && !offers.loading && !offers.loadingMore ? <ProjectButton isCompact variant="secondary" label="Load more offers" onPress={() => void offers.loadMore()} /> : null}

      <CustomModal
        visible={deciding !== null}
        type={deciding?.decision === 'decline' ? 'warning' : 'info'}
        title={deciding?.decision === 'accept' ? `Accept ${deciding.offer.displayName}?` : `Decline ${deciding?.offer.displayName ?? 'this offer'}?`}
        message={deciding?.decision === 'accept'
          ? `${deciding.offer.displayName} is sent a normal project invitation with the member role. They join once they accept it from their project invitations.`
          : 'They see that their offer was declined.'}
        confirmText={deciding?.decision === 'accept' ? 'Accept and invite' : 'Decline'}
        cancelText="Not now"
        isLoading={busy}
        onConfirm={confirm}
        onCancel={() => { if (!busy) setDeciding(null); }}
        onClose={() => { if (!busy) setDeciding(null); }}
      />
    </View>
  );
}

/**
 * Contribution requests on the project overview (website ProjectContributionRequestsPanel). Renders nothing while the
 * server flag EPROJECTS_CONTRIBUTION_REQUESTS is off. Owners and admins of a project linked to a Community ask that
 * Community's members for help, edit or close a request and answer offers; other accepted members read the list.
 */
export default function ProjectContributionRequestsPanel({ projectId }: ProjectContributionRequestsPanelProps) {
  const { colors } = useAppTheme();
  const contributions = useProjectContributionRequests(projectId);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ProjectContributionRequest | 'new' | null>(null);
  const [newRequestId, setNewRequestId] = useState('');
  const [draft, setDraft] = useState<Draft>(draftOf(null));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [closing, setClosing] = useState<ProjectContributionRequest | null>(null);
  const [closeBusy, setCloseBusy] = useState(false);

  if (contributions.enabled === false) return null;
  if (contributions.enabled === null && !contributions.error) return <ContributionRequestsSkeleton />;
  // Without a Community link there is nobody to ask: managers learn how to start; everyone else sees nothing.
  if (contributions.enabled && !contributions.linked) {
    if (!contributions.canManage) return null;
    return (
      <View style={{ gap: 12 }}>
        <PanelHeader icon={<HandHelping size={18} color={colors.accent} />} title="Help wanted" description="Ask a Community's members to help with this project." />
        <EmptyPanel icon={<Link2 size={26} color={colors.mutedText} />} title="Link this project to a Community first" message="Contribution requests are shown to the members of the Community this project is linked to. Ask to link it from the Community card on this overview." />
      </View>
    );
  }

  const canManage = contributions.canManage;
  const openCount = contributions.requests.filter((request) => request.status === 'open').length;
  const atOpenLimit = openCount >= LIMITS.openRequestsPerProject;

  const openForm = async (request: ProjectContributionRequest | 'new'): Promise<void> => {
    setFormError('');
    setDraft(draftOf(request === 'new' ? null : request));
    if (request === 'new' && !newRequestId) setNewRequestId(await contentDraftService.newId());
    setEditing(request);
  };
  const change = (next: Partial<Draft>): void => { setDraft((previous) => ({ ...previous, ...next })); setFormError(''); };

  const handleSave = async (): Promise<void> => {
    if (!editing || saving) return;
    const read = readDraft(draft);
    if ('error' in read) { setFormError(read.error); return; }
    const request = editing === 'new' ? null : editing;
    const fields = request ? changedFields(read.fields, request) : read.fields;
    if (request && Object.keys(fields).length === 0) { setEditing(null); return; }
    setSaving(true);
    setFormError('');
    try {
      if (request) await contributions.update(request, fields);
      else {
        const requestId = newRequestId || await contentDraftService.newId();
        await contributions.create(requestId, read.fields);
        setNewRequestId('');
      }
      toast.success(request ? 'Request saved' : 'Request posted');
      setEditing(null);
    } catch (error: unknown) {
      console.error('[ProjectContributionRequestsPanel.handleSave] Error:', error);
      if (projectContributionRequestService.isFeatureOff(error)) { setEditing(null); toast.error(projectContributionRequestService.messageOf(error, '')); await contributions.reload(); return; }
      if (projectContributionRequestService.isConflict(error)) {
        await contributions.reload();
        setFormError('Someone else changed this request meanwhile. Close this, check the latest version and edit again.');
      } else {
        // A definite refusal of a new request frees its ID; the next attempt is a new intended request.
        if (!request) setNewRequestId('');
        setFormError(projectContributionRequestService.messageOf(error, 'This request could not be saved. Try again.'));
      }
    } finally {
      setSaving(false);
    }
  };

  const confirmClose = (): void => {
    const target = closing;
    if (!target || closeBusy) return;
    setCloseBusy(true);
    void withCleanup(contributions.close(target)
      .then(() => { toast.success('Request closed'); })
      .catch((error: unknown) => { console.error('[ProjectContributionRequestsPanel.confirmClose] Error:', error); toast.error(projectContributionRequestService.messageOf(error, 'The request could not be closed.')); void contributions.reload(); }), () => { setCloseBusy(false); setClosing(null); });
  };

  const text = { color: colors.secondaryText, fontSize: 13, lineHeight: 19 };
  const draftSkills = skillsOf(draft.skills);

  return (
    <View style={{ gap: 12 }}>
      <PanelHeader
        icon={<HandHelping size={18} color={colors.accent} />}
        title="Help wanted"
        description={`Requests for help shown to members of ${contributions.communityName || 'the linked Community'}. People you accept get a project invitation.`}
        action={canManage ? <ProjectButton label="Ask for help" icon={<Plus size={18} color="#ffffff" />} isDisabled={atOpenLimit} accessibilityHint={atOpenLimit ? `Close a request first; up to ${LIMITS.openRequestsPerProject} can be open` : undefined} onPress={() => void openForm('new')} /> : null}
      />
      {canManage && atOpenLimit ? <Text style={text}>Up to {LIMITS.openRequestsPerProject} requests can be open at once. Close one to post another.</Text> : null}
      {contributions.error ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 13 }}>{contributions.error}</Text>
          <ProjectButton variant="secondary" label="Try again" onPress={() => void contributions.reload()} />
        </View>
      ) : null}
      {contributions.loading && contributions.requests.length === 0 && !contributions.error ? <ContributionRequestsSkeleton /> : null}
      {!contributions.loading && contributions.requests.length === 0 && !contributions.error ? (
        <EmptyPanel icon={<HandHelping size={26} color={colors.mutedText} />} title="No requests yet" message={canManage ? 'Ask the Community for help with a piece of work: say what you need, which skills help and by when.' : 'Requests for help that the project managers post appear here.'} />
      ) : null}

      {contributions.requests.length > 0 ? (
        <View style={projectListStyle(colors)}>
          {contributions.requests.map((request, index) => {
            const open = expandedId === request.id;
            const state = contributionStateLabel(request.state);
            const counts = `${request.acceptedCount} of ${request.maxContributors} accepted${request.pendingCount ? ` · ${request.pendingCount} pending` : ''}`;
            const summary = `Closes ${formatCalendarDate(request.closesOn, 'on no set day')}`;
            return (
              <View key={request.id} style={{ borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.border }}>
                <Pressable onPress={() => setExpandedId(open ? null : request.id)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${request.title}. ${state.label}. ${counts}. ${summary}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, minHeight: 56, overflow: 'hidden' }}>
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text numberOfLines={2} style={{ color: colors.text, fontSize: 14, fontWeight: '800' }}>{request.title}</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      <ProjectPill label={state.label} tone={state.tone} />
                      <ProjectPill label={counts} tone="neutral" />
                    </View>
                    <Text style={{ color: colors.mutedText, fontSize: 12 }}>{summary}</Text>
                  </View>
                  {open ? <ChevronUp size={18} color={colors.mutedText} /> : <ChevronDown size={18} color={colors.mutedText} />}
                </Pressable>
                {open ? (
                  <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
                    {request.description ? <Text style={text}>{request.description}</Text> : null}
                    {request.skills.length ? <Text style={text}>Skills: {request.skills.join(', ')}</Text> : null}
                    <Text style={text}>{request.estimatedHours === null ? 'No time estimate' : `About ${request.estimatedHours} ${request.estimatedHours === 1 ? 'hour' : 'hours'}`}</Text>
                    {canManage && request.status === 'open' ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        <ProjectButton isCompact variant="secondary" label="Edit" accessibilityLabel={`Edit ${request.title}`} onPress={() => void openForm(request)} />
                        <ProjectButton isCompact variant="danger" label="Close request" accessibilityLabel={`Close ${request.title}`} onPress={() => setClosing(request)} />
                      </View>
                    ) : null}
                    {canManage ? <ContributionOffersList projectId={projectId} request={request} onChanged={() => void contributions.reload()} /> : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      {contributions.loadingMore ? <ActivityIndicator color={colors.accent} accessibilityLabel="Loading more requests" /> : null}
      {contributions.hasMore && !contributions.loading && !contributions.loadingMore ? <ProjectButton variant="secondary" label="Load more requests" onPress={() => void contributions.loadMore()} /> : null}

      <ProjectEditSheet visible={editing !== null} title={editing === 'new' ? 'Ask for help' : 'Edit request'} subtitle={editing === 'new' ? `Shown to members of ${contributions.communityName || 'the linked Community'}.` : undefined} saveLabel={editing === 'new' ? 'Post request' : 'Save'} isSaving={saving} error={formError} onSave={() => void handleSave()} onClose={() => setEditing(null)}>
        <ProjectTextField label="Title" value={draft.title} onChangeText={(title) => change({ title })} isRequired maxLength={LIMITS.title} placeholder="e.g. Design the volunteer sign-up flyer" />
        <ProjectTextField label="What you need" value={draft.description} onChangeText={(description) => change({ description })} multiline maxLength={LIMITS.description} />
        <View style={{ gap: 6 }}>
          <ProjectTextField label="Skills (separate with commas)" value={draft.skills} onChangeText={(skills) => change({ skills })} placeholder="e.g. Design, Canva" hint={`Up to ${LIMITS.skills} skills.`} />
          {draftSkills.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityLabel={`Skills: ${draftSkills.join(', ')}`}>
              {draftSkills.map((skill) => <ProjectPill key={skill} label={skill} tone={skill.length > LIMITS.skillLength ? 'danger' : 'neutral'} />)}
            </View>
          ) : null}
        </View>
        <ProjectTextField label="Estimated hours (optional)" value={draft.estimatedHours} onChangeText={(estimatedHours) => change({ estimatedHours: estimatedHours.replace(/[^0-9]/g, '') })} keyboardType="number-pad" maxLength={4} />
        <ProjectDayField label="Take offers until" value={draft.closesOn} placeholder="Choose a day" minimumToday onChange={(closesOn) => change({ closesOn })} />
        <ProjectTextField label="People needed" value={draft.maxContributors} onChangeText={(maxContributors) => change({ maxContributors: maxContributors.replace(/[^0-9]/g, '') })} keyboardType="number-pad" maxLength={2} isRequired hint={`From 1 to ${LIMITS.maxContributors}.`} />
      </ProjectEditSheet>

      <CustomModal
        visible={closing !== null}
        type="danger"
        title="Close this request?"
        message={`"${closing?.title ?? ''}" stops taking offers and cannot be reopened. Pending offers are closed. People already accepted keep their invitations.`}
        confirmText="Close request"
        cancelText="Keep open"
        isLoading={closeBusy}
        onConfirm={confirmClose}
        onCancel={() => { if (!closeBusy) setClosing(null); }}
        onClose={() => { if (!closeBusy) setClosing(null); }}
      />
    </View>
  );
}
