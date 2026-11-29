import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import CustomModal from '@/components/ui/CustomModal';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { FieldMessage, FormField, ToggleRow } from '@/components/eLearning/instructor/InstructorForm';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { learningCollaborationService } from '@/lib/services/LearningCollaborationService';
import {
  CAPSTONE_DESCRIPTION_MAX,
  CAPSTONE_TITLE_MAX,
  capstoneCriterionChanged,
  capstoneCriterionDraft,
  capstoneCriterionProblem,
  ownerToolMessage,
  type CapstoneCriterionDraft,
} from '@/lib/services/LearningOwnerToolRules';
import type { CourseCapstoneCriterion } from '@/lib/types/learningCollaboration';

type CapstoneCriterionEditorProps = {
  courseId: string;
  criterion: CourseCapstoneCriterion | null;
  /** Called after a save with the message to show; the screen reloads the capstone. */
  onSaved: (message: string) => void;
};

/**
 * The course owner's (or an administrator's) capstone criterion in the app, as on the website: require a verified
 * project outcome for certificates issued from now on, with a title and what learners should link. Turning it off
 * asks first, because new certificates then stop needing a capstone; certificates already issued never change.
 */
export default function CapstoneCriterionEditor({ courseId, criterion, onSaved }: CapstoneCriterionEditorProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [draft, setDraft] = useState<CapstoneCriterionDraft>(() => capstoneCriterionDraft(criterion));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isConfirmingRemoval, setIsConfirmingRemoval] = useState(false);
  const problem = capstoneCriterionProblem(draft);
  const hasChanges = capstoneCriterionChanged(draft, criterion);
  const removesRequirement = criterion?.required === true && !draft.required;

  const save = async (): Promise<void> => {
    setIsConfirmingRemoval(false);
    if (problem) { setError(problem); return; }
    setIsSaving(true);
    setError(null);
    try {
      await learningCollaborationService.setCapstone(courseId, { required: draft.required, title: draft.title.trim(), description: draft.description.trim() });
      onSaved(draft.required ? 'Capstone saved. New certificates need a verified capstone.' : 'Capstone saved as not required. Certificates already issued are unchanged.');
    } catch (saveError: unknown) {
      console.error('[CapstoneCriterionEditor.save] Error:', saveError instanceof Error ? saveError.message : 'Unknown error');
      setError(ownerToolMessage(saveError, 'The capstone could not be saved. Please try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = () => {
    if (removesRequirement) setIsConfirmingRemoval(true);
    else void save();
  };

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>Capstone criterion</Text>
      <Text style={styles.muted}>Ask learners for a completed eProjects project in which they are credited, with their consent. You verify each one before the certificate is issued.</Text>
      <ToggleRow label="Require a verified project outcome" description="Applies to certificates issued from now on." value={draft.required}
        onChange={(required) => { setDraft((current) => ({ ...current, required })); setError(null); }} />
      <FormField label="Title" value={draft.title} onChange={(title) => { setDraft((current) => ({ ...current, title })); setError(null); }} maxLength={CAPSTONE_TITLE_MAX} required
        error={draft.title.trim() ? undefined : 'Give the capstone a title.'} />
      <FormField label="What learners should link" value={draft.description} onChange={(description) => { setDraft((current) => ({ ...current, description })); setError(null); }}
        multiline maxLength={CAPSTONE_DESCRIPTION_MAX} hint="Up to 1000 characters." />
      {error ? <FieldMessage error={error} /> : null}
      <View style={styles.row}>
        <ELearningButton label="Save" busyLabel="Saving…" isBusy={isSaving} isDisabled={!hasChanges || problem !== null} accessibilityLabel="Save the capstone criterion" onPress={handleSave} style={styles.flex} />
        <ELearningButton label="Undo changes" variant="secondary" isDisabled={!hasChanges || isSaving} onPress={() => { setDraft(capstoneCriterionDraft(criterion)); setError(null); }} style={styles.flex} />
      </View>
      <CustomModal
        visible={isConfirmingRemoval}
        type="warning"
        title="Stop requiring a capstone?"
        message="Certificates issued from now on will not need a verified capstone. Certificates already issued, and capstones learners already linked, stay as they are."
        confirmText="Stop requiring"
        cancelText="Cancel"
        isLoading={isSaving}
        onConfirm={() => void save()}
        onCancel={() => setIsConfirmingRemoval(false)}
        onClose={() => setIsConfirmingRemoval(false)}
      />
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { gap: 10, padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  heading: { color: colors.text, fontSize: 17, fontWeight: '800' },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
});
