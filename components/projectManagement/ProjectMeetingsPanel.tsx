import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { CalendarClock, ChevronDown, ChevronUp, Plus, X } from 'lucide-react-native';
import { toast } from 'sonner-native';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { PROJECT_RIPPLE, ProjectButton, ProjectChip, ProjectPill, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import { ProjectDayField, ProjectEditSheet, ProjectOptionChips, ProjectTextField, projectListStyle } from '@/components/projectManagement/ProjectFormParts';
import { formatCalendarDate } from '@/components/projectManagement/projectFormat';
import { contentDraftService } from '@/lib/services/ContentDraftService';
import { useProjectMeetings } from '@/lib/hooks/useProjectMeetings';
import { PROJECT_MEETING_LIMITS as LIMITS, type ProjectMeeting, type ProjectMeetingActionItem, type ProjectMeetingFieldsInput } from '@/lib/types/projectMeetings';
import type { TeamMember } from '@/lib/types/project';
import { withCleanup } from '@/lib/utils/withCleanup';

type ProjectMeetingsPanelProps = {
  projectId: string;
  /** Accepted members (owner included). */
  members: TeamMember[];
  currentUserId: string;
  /** Opens a loaded task; false when it is not loaded (yet). */
  onOpenTask?: (taskId: string) => boolean;
  /** Goes up by one each time "Add to this project" asks for this card's form. */
  startCount: number;
  /** True while there is nothing to show and this person can add something. */
  onCanAddChange: (canAdd: boolean) => void;
};

type ItemDraft = { id: string; text: string; ownerUid: string; dueDate: string; done: boolean; converted: boolean };
type Draft = { title: string; heldAt: string; attendees: string[]; notes: string; decisions: string; items: ItemDraft[] };

const todayKey = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const draftOf = (meeting: ProjectMeeting | null, currentUserId: string): Draft => (meeting ? {
  title: meeting.title, heldAt: meeting.heldAt, attendees: meeting.attendees, notes: meeting.notes, decisions: meeting.decisions.join('\n'),
  items: meeting.actionItems.map((item) => ({ id: item.id, text: item.text, ownerUid: item.ownerUid, dueDate: item.dueDate, done: item.status === 'done', converted: item.status === 'converted' })),
} : { title: '', heldAt: todayKey(), attendees: currentUserId ? [currentUserId] : [], notes: '', decisions: '', items: [] });

/** Fields for the server: everything on create; only what changed on an edit (website ProjectMeetingsPanel). */
const fieldsOf = (draft: Draft, meeting: ProjectMeeting | null): ProjectMeetingFieldsInput => {
  const next: Required<ProjectMeetingFieldsInput> = {
    title: draft.title.trim(), heldAt: draft.heldAt, attendees: draft.attendees, notes: draft.notes.trim(),
    decisions: draft.decisions.split('\n').map((line) => line.trim()).filter(Boolean),
    actionItems: draft.items.map((item) => ({ id: item.id, text: item.text.trim(), ownerUid: item.ownerUid, dueDate: item.dueDate, status: item.converted ? 'converted' : item.done ? 'done' : 'open' })),
  };
  if (!meeting) return next;
  const before: Required<ProjectMeetingFieldsInput> = {
    title: meeting.title, heldAt: meeting.heldAt, attendees: meeting.attendees, notes: meeting.notes, decisions: meeting.decisions,
    actionItems: meeting.actionItems.map((item) => ({ id: item.id, text: item.text, ownerUid: item.ownerUid, dueDate: item.dueDate, status: item.status })),
  };
  const changed: ProjectMeetingFieldsInput = {};
  for (const key of Object.keys(next) as (keyof ProjectMeetingFieldsInput)[]) {
    if (JSON.stringify(next[key]) !== JSON.stringify(before[key])) Object.assign(changed, { [key]: next[key] });
  }
  return changed;
};

/**
 * Meeting records (minutes) with decisions and action items, on the project overview (website ProjectMeetingsPanel).
 * Renders nothing while the server flag EPROJECTS_MEETINGS is off. Accepted members read; contributors record and
 * edit while the project is active and turn an open action item into a project task.
 */
export default function ProjectMeetingsPanel({ projectId, members, currentUserId, onOpenTask, startCount, onCanAddChange }: ProjectMeetingsPanelProps) {
  const { colors } = useAppTheme();
  const meetings = useProjectMeetings(projectId);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ProjectMeeting | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(draftOf(null, currentUserId));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [converting, setConverting] = useState<{ meeting: ProjectMeeting; item: ProjectMeetingActionItem } | null>(null);
  const [convertBusy, setConvertBusy] = useState(false);
  const [deleting, setDeleting] = useState<ProjectMeeting | null>(null);
  const nameOf = useMemo(() => { const names = new Map(members.map((member) => [member.id, member.name])); return (uid: string): string => (!uid ? 'Nobody yet' : uid === currentUserId ? 'You' : names.get(uid) ?? 'A former member'); }, [currentUserId, members]);
  const ownerOptions = useMemo(() => [{ value: '', label: 'Nobody yet' }, ...members.map((member) => ({ value: member.id, label: member.id === currentUserId ? 'Me' : member.name }))], [currentUserId, members]);

  const openForm = (meeting: ProjectMeeting | 'new'): void => {
    setFormError('');
    setDraft(draftOf(meeting === 'new' ? null : meeting, currentUserId));
    setEditing(meeting);
  };
  const isEmpty = meetings.meetings.length === 0 && !meetings.error;
  const isAddable = meetings.enabled === true && !meetings.loading && isEmpty && meetings.canCreate;
  useEffect(() => { onCanAddChange(isAddable); }, [isAddable, onCanAddChange]);
  const handledStartRef = useRef(startCount);
  useEffect(() => {
    if (startCount === handledStartRef.current) return;
    handledStartRef.current = startCount;
    setFormError('');
    setDraft(draftOf(null, currentUserId));
    setEditing('new');
  }, [currentUserId, startCount]);
  if (meetings.enabled === false || (isEmpty && editing === null)) return null;

  const change = (next: Partial<Draft>): void => { setDraft((previous) => ({ ...previous, ...next })); setFormError(''); };
  const changeItem = (itemId: string, next: Partial<ItemDraft>): void => setDraft((previous) => ({ ...previous, items: previous.items.map((item) => (item.id === itemId ? { ...item, ...next } : item)) }));

  const handleSave = async (): Promise<void> => {
    if (!editing || saving) return;
    if (!draft.title.trim()) { setFormError('Add a meeting title.'); return; }
    if (!draft.heldAt) { setFormError('Choose the day the meeting was held.'); return; }
    const decisions = draft.decisions.split('\n').map((line) => line.trim()).filter(Boolean);
    if (decisions.length > LIMITS.decisions) { setFormError(`Keep to ${LIMITS.decisions} decisions.`); return; }
    if (decisions.some((line) => line.length > LIMITS.decisionLength)) { setFormError(`Keep each decision to ${LIMITS.decisionLength} characters.`); return; }
    if (draft.items.some((item) => !item.text.trim())) { setFormError('Every action item needs text, or remove the empty one.'); return; }
    const meeting = editing === 'new' ? null : editing;
    const fields = fieldsOf(draft, meeting);
    if (meeting && Object.keys(fields).length === 0) { setEditing(null); return; }
    setSaving(true);
    setFormError('');
    try {
      if (meeting) await meetings.update(meeting, fields);
      else await meetings.create(fields);
      toast.success(meeting ? 'Meeting saved' : 'Meeting recorded');
      setEditing(null);
    } catch (error: unknown) {
      console.error('[ProjectMeetingsPanel.handleSave] Error:', error);
      if (meetings.isConflict(error)) {
        await meetings.reload();
        setFormError('Someone else changed this meeting meanwhile. Close this, check the latest version and edit again.');
      } else setFormError(error instanceof Error ? error.message : 'This meeting could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const addItem = async (): Promise<void> => {
    if (draft.items.length >= LIMITS.actionItems) return;
    const id = await contentDraftService.newId();
    setDraft((previous) => ({ ...previous, items: [...previous.items, { id, text: '', ownerUid: '', dueDate: '', done: false, converted: false }] }));
  };

  const confirmConvert = (): void => {
    const target = converting;
    if (!target || convertBusy) return;
    setConvertBusy(true);
    void withCleanup(meetings.convert(target.meeting, target.item.id)
      .then(() => { toast.success('Task created'); setConverting(null); })
      .catch((error: unknown) => { console.error('[ProjectMeetingsPanel.confirmConvert] Error:', error); toast.error(error instanceof Error ? error.message : 'The task could not be created.'); setConverting(null); }), () => setConvertBusy(false));
  };

  const text = { color: colors.secondaryText, fontSize: 13, lineHeight: 19 };
  const heading = { color: colors.text, fontSize: 13, fontWeight: '800' as const };

  return (
    <ProjectSection title="Meetings" icon={<CalendarClock size={18} color={colors.accentText} />}
      action={meetings.canCreate ? <ProjectButton label="Add" accessibilityLabel="Record a meeting" variant="secondary" isCompact onPress={() => openForm('new')} /> : undefined}>
      {meetings.error ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 13 }}>{meetings.error}</Text>
          <ProjectButton variant="secondary" label="Try again" onPress={() => void meetings.reload()} />
        </View>
      ) : null}
      {meetings.meetings.length > 0 ? (
        <View style={projectListStyle(colors)}>
          {meetings.meetings.map((meeting, index) => {
            const open = expandedId === meeting.id;
            const openItems = meeting.actionItems.filter((item) => item.status === 'open').length;
            const deletable = meetings.canCreate && (meeting.createdBy === currentUserId || meetings.canManage);
            const summary = [meeting.heldAt ? formatCalendarDate(meeting.heldAt) : 'No date', `${meeting.attendees.length} ${meeting.attendees.length === 1 ? 'attendee' : 'attendees'}`].join(' · ');
            return (
              <View key={meeting.id} style={{ borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.border }}>
                <Pressable onPress={() => setExpandedId(open ? null : meeting.id)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${meeting.title}. ${summary}. ${openItems} open action items`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, minHeight: 56, overflow: 'hidden' }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text numberOfLines={2} style={{ color: colors.text, fontSize: 14, fontWeight: '800' }}>{meeting.title}</Text>
                    <Text style={{ color: colors.mutedText, fontSize: 12 }}>{summary}</Text>
                    {meeting.actionItems.length ? <View style={{ flexDirection: 'row' }}><ProjectPill label={openItems ? `${openItems} open ${openItems === 1 ? 'action' : 'actions'}` : 'All actions handled'} tone={openItems ? 'warning' : 'success'} /></View> : null}
                  </View>
                  {open ? <ChevronUp size={18} color={colors.mutedText} /> : <ChevronDown size={18} color={colors.mutedText} />}
                </Pressable>
                {open ? (
                  <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
                    {meeting.attendees.length ? <Text style={text}>Attended: {meeting.attendees.map(nameOf).join(', ')}</Text> : null}
                    {meeting.notes ? <View style={{ gap: 2 }}><Text style={heading}>Notes</Text><Text style={text}>{meeting.notes}</Text></View> : null}
                    {meeting.decisions.length ? (
                      <View style={{ gap: 2 }}>
                        <Text style={heading}>Decisions</Text>
                        {meeting.decisions.map((decision, decisionIndex) => <Text key={`${decisionIndex}-${decision}`} style={text}>• {decision}</Text>)}
                      </View>
                    ) : null}
                    <View style={{ gap: 8 }}>
                      <Text style={heading}>Action items</Text>
                      {meeting.actionItems.length === 0 ? <Text style={text}>No action items.</Text> : meeting.actionItems.map((item) => (
                        <View key={item.id} style={{ gap: 6, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
                          <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700', textDecorationLine: item.status === 'done' ? 'line-through' : 'none' }}>{item.text}</Text>
                          <Text style={{ color: colors.mutedText, fontSize: 12 }}>Owner: {nameOf(item.ownerUid)}{item.dueDate ? ` · Due ${formatCalendarDate(item.dueDate)}` : ''}</Text>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                            <ProjectPill label={item.status === 'converted' ? 'Task created' : item.status === 'done' ? 'Done' : 'Open'} tone={item.status === 'converted' ? 'success' : item.status === 'done' ? 'neutral' : 'warning'} />
                            {item.status === 'converted' && onOpenTask ? <ProjectButton isCompact variant="secondary" label="Open task" onPress={() => { if (!onOpenTask(item.taskId)) toast('That task is archived or still loading.'); }} /> : null}
                            {item.status === 'open' && meetings.canCreate ? <ProjectButton isCompact variant="secondary" label="Make it a task" onPress={() => setConverting({ meeting, item })} /> : null}
                          </View>
                        </View>
                      ))}
                    </View>
                    <Text style={{ color: colors.mutedText, fontSize: 12 }}>Recorded by {nameOf(meeting.createdBy)}</Text>
                    {meetings.canCreate ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        <ProjectButton isCompact variant="secondary" label="Edit" onPress={() => openForm(meeting)} />
                        {deletable ? <ProjectButton isCompact variant="danger" label="Delete" onPress={() => setDeleting(meeting)} /> : null}
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      {meetings.loading || meetings.loadingMore ? <ActivityIndicator color={colors.accent} accessibilityLabel="Loading meetings" /> : null}
      {meetings.hasMore && !meetings.loading && !meetings.loadingMore ? <ProjectButton variant="secondary" label="Load more meetings" onPress={() => void meetings.loadMore()} /> : null}

      <ProjectEditSheet visible={editing !== null} title={editing === 'new' ? 'Record a meeting' : 'Edit meeting'} saveLabel={editing === 'new' ? 'Record' : 'Save'} isSaving={saving} error={formError} onSave={() => void handleSave()} onClose={() => setEditing(null)}>
        <ProjectTextField label="Title" value={draft.title} onChangeText={(title) => change({ title })} isRequired maxLength={LIMITS.title} />
        <ProjectDayField label="Held on" value={draft.heldAt} placeholder="Choose a day" onChange={(heldAt) => change({ heldAt })} />
        <View style={{ gap: 6 }}>
          <Text style={heading}>Attendees</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {members.map((member) => {
              const selected = draft.attendees.includes(member.id);
              return <ProjectChip key={member.id} label={member.id === currentUserId ? 'Me' : member.name} isSelected={selected} accessibilityLabel={`${member.name} attended`} onPress={() => change({ attendees: selected ? draft.attendees.filter((uid) => uid !== member.id) : [...draft.attendees, member.id].slice(0, LIMITS.attendees) })} />;
            })}
          </View>
        </View>
        <ProjectTextField label="Notes" value={draft.notes} onChangeText={(notes) => change({ notes })} multiline maxLength={LIMITS.notes} />
        <ProjectTextField label="Decisions (one per line)" value={draft.decisions} onChangeText={(decisions) => change({ decisions })} multiline />
        <View style={{ gap: 10 }}>
          <Text style={heading}>Action items ({draft.items.length}/{LIMITS.actionItems})</Text>
          {draft.items.map((item, index) => (
            <View key={item.id} style={{ gap: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
              {item.converted ? (
                <Text style={text}>{item.text} (now a task; change it there)</Text>
              ) : (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                    <View style={{ flex: 1 }}><ProjectTextField label={`Action item ${index + 1}`} value={item.text} onChangeText={(value) => changeItem(item.id, { text: value })} isRequired maxLength={LIMITS.actionText} /></View>
                    <Pressable onPress={() => change({ items: draft.items.filter((entry) => entry.id !== item.id) })} accessibilityRole="button" accessibilityLabel={`Remove action item ${index + 1}`} hitSlop={8} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: 22 }}>
                      <X size={18} color={colors.mutedText} />
                    </Pressable>
                  </View>
                  <ProjectOptionChips label="Owner" value={item.ownerUid} options={ownerOptions} onChange={(ownerUid) => changeItem(item.id, { ownerUid })} />
                  <ProjectDayField label="Due" value={item.dueDate} onChange={(dueDate) => changeItem(item.id, { dueDate })} />
                  <View style={{ flexDirection: 'row' }}><ProjectChip label="Done" isSelected={item.done} accessibilityLabel={`Action item ${index + 1} done`} onPress={() => changeItem(item.id, { done: !item.done })} /></View>
                </>
              )}
            </View>
          ))}
          {draft.items.length < LIMITS.actionItems ? <ProjectButton variant="secondary" label="Add an action item" icon={<Plus size={18} color={colors.text} />} onPress={() => void addItem()} /> : null}
        </View>
      </ProjectEditSheet>

      <CustomModal
        visible={converting !== null}
        type="warning"
        title="Make this action item a task?"
        message={converting ? `"${converting.item.text}" becomes a project task${converting.item.ownerUid ? ` assigned to ${nameOf(converting.item.ownerUid)}` : ''}${converting.item.dueDate ? `, due ${formatCalendarDate(converting.item.dueDate)}` : ''}. The meeting keeps a link to it.` : ''}
        confirmText="Create task"
        cancelText="Not now"
        isLoading={convertBusy}
        onConfirm={confirmConvert}
        onCancel={() => { if (!convertBusy) setConverting(null); }}
        onClose={() => { if (!convertBusy) setConverting(null); }}
      />
      <CustomModal
        visible={deleting !== null}
        type="danger"
        title="Delete this meeting record?"
        message={`"${deleting?.title ?? ''}" and its notes are removed. Tasks made from its action items stay. The project activity keeps a record that it was deleted.`}
        confirmText="Delete"
        cancelText="Keep"
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (!target) return;
          void meetings.remove(target).then(() => { toast.success('Deleted'); }).catch((error: unknown) => { console.error('[ProjectMeetingsPanel.delete] Error:', error); toast.error(error instanceof Error ? error.message : 'It could not be deleted.'); });
        }}
        onCancel={() => setDeleting(null)}
        onClose={() => setDeleting(null)}
      />
    </ProjectSection>
  );
}
