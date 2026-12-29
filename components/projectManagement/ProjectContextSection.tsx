import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import { Building2, Check, Globe2, User } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import CustomModal from '@/components/ui/CustomModal';
import { PROJECT_CARD, ProjectButton, ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import { ORGANIZATION_NAME_LIMIT, projectConnectionService } from '@/lib/services/ProjectConnectionService';
import type { ProjectContext, ProjectRecord } from '@/lib/types/project';

type ProjectContextSectionProps = {
  project: ProjectRecord;
  /** Called after the server saved the change, so the screen reloads the project. */
  onChanged: () => void;
};

const CHOICES: { value: ProjectContext; label: string; detail: string; Icon: typeof User }[] = [
  { value: 'personal', label: 'Personal', detail: 'Your own work. Only the team sees it.', Icon: User },
  { value: 'organization', label: 'Organization', detail: 'Work for a club, school or business, shown by name to the team.', Icon: Building2 },
  { value: 'public', label: 'Public', detail: 'Anyone with the link sees a read-only summary: name, progress and milestones. Tasks, files and people stay private.', Icon: Globe2 },
];

/** Wave 3 settings: "Who is this project for?" (owner or admin only; the server checks again). */
export default function ProjectContextSection({ project, onChanged }: ProjectContextSectionProps) {
  const { colors } = useAppTheme();
  const [context, setContext] = useState<ProjectContext>(project.context);
  const [organizationName, setOrganizationName] = useState(project.organizationName);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setContext(project.context); setOrganizationName(project.organizationName); }, [project.context, project.organizationName]);

  const [isConfirming, setIsConfirming] = useState(false);
  const isNameChanged = organizationName.trim() !== project.organizationName || project.context !== 'organization';

  /** Each choice is saved as it is made, like the switches below it. */
  const save = async (next: ProjectContext): Promise<void> => {
    if (saving) return;
    setSaving(true);
    try {
      await projectConnectionService.updateContext(project.id, next, organizationName);
      toast.success(next === 'public' ? 'The project is now public' : 'Saved');
      onChanged();
    } catch (error: unknown) {
      setContext(project.context);
      toast.error(error instanceof Error ? error.message : 'The change could not be saved.');
    } finally { setSaving(false); }
  };
  const handleChoose = (next: ProjectContext): void => {
    if (saving || next === context) return;
    if (next === 'public') { setIsConfirming(true); return; }
    setContext(next);
    // An organization is saved once it has a name.
    if (next === 'personal' && project.context !== 'personal') void save(next);
  };

  return (
    <View style={[PROJECT_CARD, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>Who is this project for?</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Who is this project for?" style={{ marginHorizontal: -16 }}>
        {CHOICES.map(({ value, label, detail, Icon }) => (
          <ProjectSheetRow key={value} label={label} detail={detail} isSelected={context === value} isDisabled={saving} onPress={() => handleChoose(value)}
            right={saving && context === value ? <ActivityIndicator size="small" color={colors.accent} /> : context === value ? <Check size={20} color={colors.accentText} /> : undefined}
            icon={<Icon size={18} color={context === value ? colors.accentText : colors.icon} />} />
        ))}
      </View>
      {context === 'organization' ? (
        <View style={{ gap: 8 }}>
          <TextInput value={organizationName} onChangeText={setOrganizationName} maxLength={ORGANIZATION_NAME_LIMIT} placeholder="Organization name" placeholderTextColor={colors.mutedText}
            accessibilityLabel="Organization name" style={{ minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 }} />
          {isNameChanged ? <ProjectButton label="Use this name" variant="secondary" isCompact isBusy={saving} isDisabled={!organizationName.trim()} onPress={() => void save('organization')} /> : null}
        </View>
      ) : null}
      <CustomModal visible={isConfirming} type="warning" title="Make this project public?" message="Anyone with the link can then see its name, progress and milestones. Tasks, files and people stay private." confirmText="Make public" cancelText="Cancel"
        onConfirm={() => { setIsConfirming(false); setContext('public'); void save('public'); }} onCancel={() => setIsConfirming(false)} onClose={() => setIsConfirming(false)} />
    </View>
  );
}
