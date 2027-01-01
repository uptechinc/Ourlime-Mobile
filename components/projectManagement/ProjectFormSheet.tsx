import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, X } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import DateTimeField from '@/components/ui/DateTimeField';
import AppToastHost from '@/components/ui/AppToastHost';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import ProjectColorPicker from '@/components/projectManagement/ProjectColorPicker';
import { DEFAULT_PROJECT_COLOR } from '@/components/projectManagement/projectColors';
import type { ProjectRecord } from '@/lib/types/project';
import ReadableColumn from '@/components/ui/ReadableColumn';

/**
 * Status is not here: it changes from the project's status menu (a recorded server transition). Visibility is not
 * here either: "Public" has no behaviour yet (no read path uses it), so the app no longer offers it (audit D8). The
 * stored value is left untouched.
 */
export type ProjectFormValues = {
  name: string;
  description: string;
  color: string;
  dueDate: string | null;
  tags: string[];
};

type ProjectFormSheetProps = {
  visible: boolean;
  /** Edit this project; null creates a new one. */
  project: ProjectRecord | null;
  onClose: () => void;
  onSubmit: (values: ProjectFormValues) => Promise<void>;
  /** Header title override (the project page's settings use "Project settings"). */
  title?: string;
  /** Members without settings rights see the form read-only (website ProjectSettingsModal). */
  readOnly?: boolean;
  /** Extra sections under the form (team & roles, danger zone). */
  footer?: ReactNode;
};

// Same limits as the website's CreateProjectModal.
const NAME_LIMIT = 50;
const DESCRIPTION_LIMIT = 300;
const MAX_TAGS = 8;
const MAX_TAG_LENGTH = 25;

/** Local calendar date as 'YYYY-MM-DD' (what the website's project form saves). */
function toDateString(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseDateString(value: string | null): Date | null {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

/** Create / edit project form with the same fields as the website's project modal. */
export default function ProjectFormSheet({ visible, project, onClose, onSubmit, title, readOnly = false, footer }: ProjectFormSheetProps) {
  const { colors } = useAppTheme();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<string>(DEFAULT_PROJECT_COLOR);
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!visible) return;
    setName(project?.name ?? '');
    setDescription(project?.description ?? '');
    setColor(project?.color || DEFAULT_PROJECT_COLOR);
    setDueDate(parseDateString(project?.dueDate ?? null));
    setTags(project?.tags ?? []);
    setTagInput('');
    setError('');
  }, [project, visible]);

  const handleAddTag = (): void => {
    const tag = tagInput.trim().replace(/^#/, '');
    if (!tag) return;
    if (tag.length > MAX_TAG_LENGTH) { setError(`Tags must be ${MAX_TAG_LENGTH} characters or fewer.`); return; }
    if (tags.length >= MAX_TAGS) { setError(`Up to ${MAX_TAGS} tags.`); return; }
    if (!tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) setTags((current) => [...current, tag]);
    setTagInput('');
  };

  const handleSubmit = async (): Promise<void> => {
    if (savingRef.current) return;
    if (!name.trim()) { setError('Project name is required.'); return; }
    savingRef.current = true;
    setIsSaving(true);
    setError('');
    try {
      await onSubmit({ name: name.trim(), description: description.trim(), color, dueDate: dueDate ? toDateString(dueDate) : null, tags });
    } catch (submitError: unknown) {
      console.error('[ProjectFormSheet.handleSubmit] Error:', submitError);
      setError(submitError instanceof Error ? submitError.message : 'The project could not be saved.');
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const label = { color: colors.secondaryText, fontSize: 14, fontWeight: '700' as const };
  const counter = { color: colors.mutedText, fontSize: 13 };
  const input = { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 16 };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => { if (!savingRef.current) onClose(); }}><ReadableColumn>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.canvas }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
            <TouchableOpacity onPress={onClose} disabled={isSaving} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><X size={22} color={colors.text} /></TouchableOpacity>
            <Text style={{ flex: 1, textAlign: 'center', color: colors.text, fontSize: 17, fontWeight: '900' }}>{title ?? (project ? 'Edit project' : 'New project')}</Text>
            {readOnly ? <View style={{ minWidth: 72 }} /> : (
              <TouchableOpacity onPress={() => void handleSubmit()} disabled={isSaving} accessibilityRole="button" style={{ minWidth: 72, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, backgroundColor: '#047857', opacity: isSaving ? 0.7 : 1 }}>
                {isSaving ? <ActivityIndicator size="small" color="#ffffff" /> : <Text style={{ color: '#ffffff', fontWeight: '900' }}>{project ? 'Save' : 'Create'}</Text>}
              </TouchableOpacity>
            )}
          </View>
          <KeyboardSafeView style={{ flex: 1 }}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
              {error ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontWeight: '700' }}>{error}</Text> : null}
              {readOnly ? <Text style={{ color: colors.mutedText, fontSize: 14 }}>Only the project owner or an admin can edit project settings.</Text> : null}
              <View pointerEvents={readOnly ? 'none' : 'auto'} style={{ gap: 16, opacity: readOnly ? 0.75 : 1 }}>
              <View style={{ gap: 8 }}>
                <Text style={label}>Project name</Text>
                <TextInput value={name} onChangeText={setName} maxLength={NAME_LIMIT} editable={!isSaving} placeholder="Name this project" placeholderTextColor={colors.mutedText} style={input} />
              </View>
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={label}>Purpose (optional)</Text>
                  <Text style={counter}>{description.length}/{DESCRIPTION_LIMIT}</Text>
                </View>
                <TextInput value={description} onChangeText={(value) => setDescription(value.slice(0, DESCRIPTION_LIMIT))} editable={!isSaving} multiline placeholder="What should it achieve?" placeholderTextColor={colors.mutedText} style={[input, { minHeight: 96, paddingVertical: 12, textAlignVertical: 'top' }]} />
              </View>
              <View style={{ gap: 8 }}>
                <Text style={label}>Colour</Text>
                <ProjectColorPicker value={color} onChange={setColor} disabled={isSaving} />
              </View>
              <DateTimeField label="Target date" labelStyle={label} mode="date" placeholder="No target date" value={dueDate} minimumDate={project ? undefined : new Date()} onChange={setDueDate} onClear={() => setDueDate(null)} />
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={label}>Tags</Text>
                  <Text style={counter}>{tags.length}/{MAX_TAGS}</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput value={tagInput} onChangeText={setTagInput} onSubmitEditing={handleAddTag} editable={!isSaving} placeholder="Add a tag" placeholderTextColor={colors.mutedText} style={[input, { flex: 1 }]} />
                  <TouchableOpacity onPress={handleAddTag} accessibilityLabel="Add tag" style={{ width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#047857' }}><Plus size={18} color="#ffffff" /></TouchableOpacity>
                </View>
                {tags.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {tags.map((tag) => (
                      <TouchableOpacity key={tag} onPress={() => setTags((current) => current.filter((existing) => existing !== tag))} accessibilityLabel={`Remove tag ${tag}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.successSurface }}>
                        <Text style={{ color: colors.successText, fontWeight: '800', fontSize: 12 }}>#{tag}</Text>
                        <X size={12} color={colors.successText} />
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
              </View>
              </View>
              {footer}
            </ScrollView>
          </KeyboardSafeView>
          <AppToastHost isInSheet />
        </SafeAreaView>
      </GestureHandlerRootView>
    </ReadableColumn></Modal>
  );
}
