import { useState } from 'react';
import { ActivityIndicator, Switch, Text, View } from 'react-native';
import { toast } from 'sonner-native';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ProjectButton, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import { useProjectAutomations } from '@/lib/hooks/useProjectAutomations';
import { PROJECT_AUTOMATION_COPY, PROJECT_AUTOMATION_RULE_IDS } from '@/lib/services/ProjectAutomationService';
import type { ProjectAutomationRuleId } from '@/lib/types/project';

type ProjectAutomationsPanelProps = { projectId: string };

/**
 * Server-run automations in project settings (website ProjectAutomationsPanel, EPROJECTS_AUTOMATIONS). While the server
 * has them switched off nothing is shown, exactly as before. Owners and admins of an active project switch each fixed
 * rule on or off; everyone else sees whether it is on.
 */
export default function ProjectAutomationsPanel({ projectId }: ProjectAutomationsPanelProps) {
  const { colors } = useAppTheme();
  const { state, error, pending, reload, setRule } = useProjectAutomations(projectId);
  const [confirmOff, setConfirmOff] = useState<ProjectAutomationRuleId | null>(null);

  if (state?.state === 'off') return null;
  const ready = state?.state === 'ready' ? state : null;
  const editable = Boolean(ready?.canManage && ready.view.projectActive);

  const save = async (rule: ProjectAutomationRuleId, enabled: boolean): Promise<void> => {
    try {
      await setRule(rule, enabled);
      toast.success(`${PROJECT_AUTOMATION_COPY[rule].label} ${enabled ? 'switched on' : 'switched off'}`);
    } catch (failure: unknown) {
      console.error('[ProjectAutomationsPanel.save] Error:', failure);
      toast.error(failure instanceof Error ? failure.message : 'The automation could not be changed.');
    }
  };

  return (
    <ProjectSection title="Automations">
      <Text style={{ color: colors.mutedText, fontSize: 12, lineHeight: 17 }}>
        Ourlime runs these for the project and records each one in the activity history. They only remind people and tidy task status.
      </Text>
      {error ? (
        <View accessibilityRole="alert" style={{ gap: 8 }}>
          <Text style={{ color: colors.destructiveText, fontSize: 13 }}>{error}</Text>
          <ProjectButton label="Try again" variant="secondary" isCompact onPress={() => void reload()} />
        </View>
      ) : state === null ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
          <ActivityIndicator color={colors.accent} />
          <Text style={{ color: colors.mutedText, fontSize: 13 }}>Loading automations…</Text>
        </View>
      ) : ready ? (
        <View style={{ gap: 4 }}>
          {!ready.view.projectActive ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>Automations run only while the project is active.</Text> : null}
          {!ready.canManage ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>Only the project owner or an admin can change automations.</Text> : null}
          {PROJECT_AUTOMATION_RULE_IDS.map((rule) => {
            const copy = PROJECT_AUTOMATION_COPY[rule];
            const paused = ready.view.paused[rule];
            return (
              <View key={rule} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: '800' }}>{copy.label}</Text>
                  <Text style={{ color: colors.mutedText, fontSize: 12, lineHeight: 17 }}>{copy.description}</Text>
                  {paused ? <Text style={{ color: colors.destructiveText, fontSize: 12, lineHeight: 17 }}>Paused: the person who switched this on is no longer an owner or admin. Switch it off and on again to resume.</Text> : null}
                </View>
                {pending === rule ? <ActivityIndicator color={colors.accent} /> : (
                  <Switch
                    value={ready.view.rules[rule]}
                    disabled={!editable || pending !== null}
                    onValueChange={(enabled) => { if (enabled) void save(rule, true); else setConfirmOff(rule); }}
                    accessibilityLabel={copy.label}
                    accessibilityHint={paused ? 'Paused' : undefined}
                  />
                )}
              </View>
            );
          })}
        </View>
      ) : null}
      <CustomModal
        visible={confirmOff !== null}
        type="warning"
        title={`Switch off ${confirmOff ? PROJECT_AUTOMATION_COPY[confirmOff].label.toLowerCase() : ''}?`}
        message="It stops for everyone on this project. Nothing it already did is undone."
        confirmText="Switch off"
        cancelText="Keep on"
        onConfirm={() => { const rule = confirmOff; setConfirmOff(null); if (rule) void save(rule, false); }}
        onCancel={() => setConfirmOff(null)}
        onClose={() => setConfirmOff(null)}
      />
    </ProjectSection>
  );
}
