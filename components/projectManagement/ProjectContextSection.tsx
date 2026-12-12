import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Building2, Globe2, User } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ProjectButton, ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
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

  const nameMissing = context === 'organization' && !organizationName.trim();
  const changed = context !== project.context || (context === 'organization' && organizationName.trim() !== project.organizationName);

  const handleSave = async (): Promise<void> => {
    if (nameMissing || saving) return;
    setSaving(true);
    try {
      await projectConnectionService.updateContext(project.id, context, organizationName);
      toast.success(context === 'public' ? 'The project is now public' : 'Saved');
      onChanged();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'The change could not be saved.');
    } finally { setSaving(false); }
  };

  return (
    <View style={{ padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 8 }}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>Who is this project for?</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Who is this project for?">
        {CHOICES.map(({ value, label, detail, Icon }) => (
          <ProjectSheetRow key={value} label={label} detail={detail} isSelected={context === value} onPress={() => setContext(value)}
            icon={<Icon size={18} color={context === value ? colors.accentText : colors.icon} />} />
        ))}
      </View>
      {context === 'organization' ? (
        <View style={{ gap: 4 }}>
          <TextInput value={organizationName} onChangeText={setOrganizationName} maxLength={ORGANIZATION_NAME_LIMIT} placeholder="Organization name" placeholderTextColor={colors.mutedText}
            accessibilityLabel="Organization name" style={{ minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 }} />
          <Text style={{ color: colors.mutedText, fontSize: 12, textAlign: 'right' }}>{organizationName.length}/{ORGANIZATION_NAME_LIMIT}</Text>
        </View>
      ) : null}
      <ProjectButton label="Save" busyLabel="Saving…" isBusy={saving} isDisabled={!changed || nameMissing} onPress={() => void handleSave()} />
    </View>
  );
}
