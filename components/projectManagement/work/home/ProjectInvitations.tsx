import { StyleSheet, Text, View } from 'react-native';
import { ROLE_LABELS } from '@/components/projectManagement/ProjectCard';
import { ProjectButton, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectRecord } from '@/lib/types/project';

type ProjectInvitationsProps = {
  invitations: ProjectRecord[];
  workingProjectId: string | null;
  isDisabled: boolean;
  onAccept: (project: ProjectRecord) => void;
  onDecline: (project: ProjectRecord) => void;
};

/** Projects this person was invited to, to accept or decline. */
export default function ProjectInvitations({ invitations, workingProjectId, isDisabled, onAccept, onDecline }: ProjectInvitationsProps) {
  const { colors } = useAppTheme();
  if (invitations.length === 0) return null;
  const isBlocked = isDisabled || workingProjectId !== null;
  return (
    <ProjectSection title={invitations.length === 1 ? 'Invitation' : `Invitations (${invitations.length})`}>
      {invitations.map((project, index) => (
        <View key={project.id} style={[styles.invitation, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 12 }]}>
          <View style={styles.copy}>
            <Text numberOfLines={2} style={{ color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: '700' }}>{project.name}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>{project.invitedByName || 'The project owner'} invited you as {/^[aeiou]/i.test(ROLE_LABELS[project.role]) ? 'an' : 'a'} {ROLE_LABELS[project.role].toLowerCase()}</Text>
            {project.description ? <Text numberOfLines={3} style={{ color: colors.secondaryText, fontSize: 14, lineHeight: 20 }}>{project.description}</Text> : null}
          </View>
          <View style={styles.actions}>
            <ProjectButton label="Accept" isCompact isBusy={workingProjectId === project.id} isDisabled={isBlocked} onPress={() => onAccept(project)} accessibilityLabel={`Accept invitation to ${project.name}`} style={styles.action} />
            <ProjectButton label="Decline" variant="secondary" isCompact isDisabled={isBlocked} onPress={() => onDecline(project)} accessibilityLabel={`Decline invitation to ${project.name}`} style={styles.action} />
          </View>
        </View>
      ))}
    </ProjectSection>
  );
}

const styles = StyleSheet.create({
  invitation: { gap: 12 },
  copy: { gap: 4 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
});
