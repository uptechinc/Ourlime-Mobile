import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Briefcase, CalendarDays, Link2, Trash2 } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import CustomModal from '@/components/ui/CustomModal';
import { PROJECT_GUTTER, PROJECT_RIPPLE, ProjectButton, ProjectChip, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import { projectConnectionService } from '@/lib/services/ProjectConnectionService';
import { afterModalClose } from '@/lib/utils/afterModalClose';
import type { ProjectLinkKind, ProjectLinkView, Task } from '@/lib/types/project';

type ProjectLinksPanelProps = {
  projectId: string;
  /** The project's tasks, to name the one a link belongs to. Not needed with `task`. */
  tasks?: Task[];
  /** Inside one task: only its links, and new ones belong to it. */
  task?: Task;
  /** Owner, admin or project manager on a draft or active project (link.manage). */
  canManage: boolean;
  /** Goes up by one each time "Add to this project" asks for this card's form. */
  startCount?: number;
  /** True while there is nothing to show and this person can add something. */
  onCanAddChange?: (canAdd: boolean) => void;
  /** Closes what the panel is in before an Event or Job opens. */
  onBeforeOpen?: () => void;
};

const NO_TASKS: Task[] = [];

const KIND_LABEL: { [kind in ProjectLinkKind]: string } = { event: 'Event', job: 'Job' };

/**
 * Ourlime Events and Jobs this project (or one of its tasks) is linked to (Wave 3). Titles come from the Event or Job
 * itself; one that was removed, closed or made private shows as no longer available, with no details.
 */
export default function ProjectLinksPanel({ projectId, tasks = NO_TASKS, task: onlyTask, canManage, startCount = 0, onCanAddChange, onBeforeOpen }: ProjectLinksPanelProps) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [allLinks, setLinks] = useState<ProjectLinkView[]>([]);
  const links = onlyTask ? allLinks.filter((link) => link.taskId === onlyTask.id) : allLinks;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<ProjectLinkKind>('event');
  const [input, setInput] = useState('');
  const [taskId, setTaskId] = useState('');
  const [saving, setSaving] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<ProjectLinkView | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true); setError('');
    try { setLinks(await projectConnectionService.listLinks(projectId)); }
    catch (caught: unknown) {
      console.error('[ProjectLinksPanel.load] Error:', caught);
      setError('Linked Events and Jobs could not be loaded.');
    } finally { setLoading(false); }
  }, [projectId]);
  useEffect(() => { void load(); }, [load]);
  const isEmpty = links.length === 0 && !error && !adding;
  useEffect(() => { onCanAddChange?.(isEmpty && !loading && canManage); }, [canManage, isEmpty, loading, onCanAddChange]);
  useEffect(() => { if (startCount > 0) setAdding(true); }, [startCount]);

  const taskTitle = (id: string): string => tasks.find((task) => task.id === id)?.title ?? 'A task';
  const openTasks = tasks.filter((task) => task.archived !== true).slice(0, 30);

  const handleAdd = async (): Promise<void> => {
    const target = projectConnectionService.parseTarget(input, kind);
    if (!target) { toast.error('Paste an Ourlime Event or Job link, or its ID.'); return; }
    setSaving(true);
    try {
      const link = await projectConnectionService.addLink(projectId, target.kind, target.targetId, onlyTask?.id ?? taskId);
      if (link) setLinks((current) => [link, ...current.filter((entry) => entry.id !== link.id)]);
      toast.success(`${KIND_LABEL[target.kind]} linked`);
      setInput(''); setTaskId(''); setAdding(false);
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : 'The link could not be added.');
    } finally { setSaving(false); }
  };

  const handleRemove = async (): Promise<void> => {
    const target = removeTarget;
    setRemoveTarget(null);
    if (!target) return;
    try {
      await projectConnectionService.removeLink(projectId, target.id);
      setLinks((current) => current.filter((entry) => entry.id !== target.id));
      toast.success('Link removed');
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : 'The link could not be removed.');
    }
  };

  const open = (link: ProjectLinkView): void => {
    if (!link.available) return;
    const go = (): void => {
      if (link.kind === 'event') router.push({ pathname: '/events/[id]', params: { id: link.targetId } });
      else router.push({ pathname: '/jobs/[id]', params: { id: link.targetId } });
    };
    if (!onBeforeOpen) { go(); return; }
    onBeforeOpen();
    afterModalClose(go);
  };

  const inputStyle = { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 } as const;

  if (isEmpty && onlyTask && canManage && !loading) return <ProjectButton label="Link an Event or Job" variant="secondary" isCompact icon={<Link2 size={16} color={colors.text} />} onPress={() => setAdding(true)} style={{ alignSelf: 'flex-start', marginHorizontal: PROJECT_GUTTER, marginVertical: 8 }} />;
  if (isEmpty) return null;
  const card = (
    <ProjectSection title="Events and Jobs" icon={<Link2 size={18} color={colors.accentText} />}
      action={canManage && !adding && links.length > 0 ? <ProjectButton label="Link" variant="secondary" isCompact onPress={() => setAdding(true)} accessibilityLabel="Link an Event or Job" /> : undefined}>
      {error ? <View style={{ gap: 8 }}>
        <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 13 }}>{error}</Text>
        <ProjectButton label="Try again" variant="secondary" isCompact onPress={() => void load()} />
      </View> : null}
      {links.map((link) => {
        const Icon = link.kind === 'event' ? CalendarDays : Briefcase;
        const title = link.available ? link.title : `${KIND_LABEL[link.kind]} no longer available`;
        const scope = onlyTask ? '' : link.taskId ? `Task: ${taskTitle(link.taskId)}` : 'Whole project';
        return (
          <View key={link.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Pressable onPress={() => open(link)} disabled={!link.available} android_ripple={PROJECT_RIPPLE} accessibilityRole={link.available ? 'link' : 'text'}
              accessibilityLabel={`${KIND_LABEL[link.kind]}: ${title}${scope ? `. ${scope}` : ''}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
              <Icon size={18} color={link.available ? colors.accentText : colors.mutedText} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: link.available ? colors.text : colors.mutedText, fontSize: 14, fontWeight: '700' }}>{title}</Text>
                <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 12 }}>{KIND_LABEL[link.kind]}{link.available && link.date ? ` · ${link.date.slice(0, 10)}` : ''}{scope ? ` · ${scope}` : ''}</Text>
              </View>
            </Pressable>
            {canManage ? (
              <Pressable onPress={() => setRemoveTarget(link)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={`Remove link to ${title}`} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Trash2 size={16} color={colors.destructive} />
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {adding ? (
        <View style={{ gap: 12, paddingTop: 4 }}>
          <View accessibilityRole="radiogroup" accessibilityLabel="Link type" style={{ flexDirection: 'row', gap: 8 }}>
            {(['event', 'job'] as const).map((option) => <ProjectChip key={option} label={KIND_LABEL[option]} isSelected={kind === option} onPress={() => setKind(option)} />)}
          </View>
          <TextInput value={input} onChangeText={setInput} autoCapitalize="none" autoCorrect={false} placeholder={`Paste the ${KIND_LABEL[kind].toLowerCase()} link or ID`} placeholderTextColor={colors.mutedText}
            accessibilityLabel={`${KIND_LABEL[kind]} link or ID`} style={inputStyle} />
          {!onlyTask && openTasks.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: colors.secondaryText, fontSize: 12, fontWeight: '700' }}>Link to</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <ProjectChip label="Whole project" isSelected={taskId === ''} onPress={() => setTaskId('')} />
                {openTasks.map((task) => <ProjectChip key={task.id} label={task.title.length > 28 ? `${task.title.slice(0, 27)}…` : task.title} isSelected={taskId === task.id} onPress={() => setTaskId(task.id)} accessibilityLabel={`Task ${task.title}`} />)}
              </View>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <ProjectButton label="Cancel" variant="secondary" onPress={() => { setAdding(false); setInput(''); }} isDisabled={saving} style={{ flex: 1 }} />
            <ProjectButton label="Add link" busyLabel="Adding…" isBusy={saving} isDisabled={!input.trim()} onPress={() => void handleAdd()} style={{ flex: 1 }} />
          </View>
        </View>
      ) : null}
      <CustomModal
        visible={removeTarget !== null}
        type="danger"
        title="Remove link"
        message="The Event or Job itself is not changed. Only the link from this project is removed."
        confirmText="Remove"
        cancelText="Cancel"
        onConfirm={() => void handleRemove()}
        onCancel={() => setRemoveTarget(null)}
        onClose={() => setRemoveTarget(null)}
      />
    </ProjectSection>
  );
  return onlyTask ? <View style={{ paddingHorizontal: PROJECT_GUTTER, paddingTop: 16 }}>{card}</View> : card;
}
