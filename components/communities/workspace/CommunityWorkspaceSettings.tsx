import { useState } from 'react';
import { Text, View } from 'react-native';
import { CheckCircle2 } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityWorkspaceErrorMessage, communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import {
  COMMUNITY_MODULE_DESCRIPTIONS,
  COMMUNITY_MODULE_IDS,
  COMMUNITY_MODULE_LABEL_MAX,
  COMMUNITY_MODULE_LABELS,
  COMMUNITY_OVERRIDE_LABELS,
  OVERRIDABLE_ACTIONS,
  OVERRIDABLE_ROLES,
  communityRoleDefault,
  type CommunityModuleConfig,
  type CommunityOverridableRole,
  type CommunityRolePermissions,
  type CommunityModuleLabels,
  type CommunityVisibility,
} from '@/lib/communityPermissions';
import type { CommunityWorkspaceOverview } from '@/lib/types/communityWorkspace';
import { WorkspaceBadge, WorkspaceButton, WorkspaceCard, WorkspaceChoice, WorkspaceInput, WorkspaceSheet, WorkspaceToggle } from './WorkspaceParts';

type Props = { communityId: string; overview: CommunityWorkspaceOverview; onOverviewChange: (overview: CommunityWorkspaceOverview) => void };

type SettingsDraft = { modules: CommunityModuleConfig; moduleLabels: CommunityModuleLabels; visibility: CommunityVisibility; rolePermissions: CommunityRolePermissions };
type OverrideChoice = 'default' | 'allow' | 'deny';
const ROLE_TITLE: { [role in CommunityOverridableRole]: string } = { member: 'Members', moderator: 'Moderators' };

const VISIBILITY_OPTIONS: { value: CommunityVisibility; label: string; description: string }[] = [
  { value: 'public', label: 'Public', description: 'Listed and searchable. Anyone can join.' },
  { value: 'private', label: 'Private', description: 'Listed. Members need approval; content is for members.' },
  { value: 'hidden', label: 'Hidden', description: 'Not listed or searchable. Reachable by invite or link; members need approval.' },
];

/**
 * Shown under About: rules (everyone reads them, admins edit them), muting the Community's notifications, and the
 * admins' features (modules), tab names and visibility.
 */
export default function CommunityWorkspaceSettings({ communityId, overview, onOverviewChange }: Props) {
  const { colors } = useAppTheme();
  const [rules, setRules] = useState<string[] | null>(null);
  const [settings, setSettings] = useState<SettingsDraft | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSettings = overview.permissions['modules.manage'] || overview.permissions['settings.manage'];

  const save = async (change: () => Promise<void>) => {
    setIsWorking(true);
    setError(null);
    try { await change(); } catch (failure: unknown) { setError(communityWorkspaceErrorMessage(failure)); } finally { setIsWorking(false); }
  };
  const saveRules = () => rules && save(async () => {
    const result = await communityWorkspaceService.call({ action: 'updateRules', communityId, rules: rules.map((rule) => rule.trim()).filter(Boolean) });
    onOverviewChange({ ...overview, rules: result.rules });
    setRules(null);
  });
  const saveSettings = () => settings && save(async () => {
    const next = await communityWorkspaceService.call({
      action: 'updateSettings',
      communityId,
      ...(overview.permissions['modules.manage'] ? { modules: settings.modules, moduleLabels: settings.moduleLabels } : {}),
      ...(overview.permissions['settings.manage'] && settings.visibility !== overview.visibility ? { visibility: settings.visibility } : {}),
      ...(overview.permissions['settings.manage'] ? { rolePermissions: settings.rolePermissions } : {}),
    });
    onOverviewChange(next);
    setSettings(null);
  });
  const toggleMute = () => save(async () => {
    const result = await communityWorkspaceService.call({ action: 'setMuted', communityId, muted: !overview.muted });
    onOverviewChange({ ...overview, muted: result.muted });
  });

  return (
    <WorkspaceCard title="Community rules" description="Everyone who takes part agrees to these."
      action={<>
        {overview.permissions['rules.manage'] ? <WorkspaceButton label="Edit rules" onPress={() => setRules(overview.rules.length ? [...overview.rules] : [''])} /> : null}
        {overview.viewerRole !== 'none' ? <WorkspaceButton label={overview.muted ? 'Unmute notifications' : 'Mute notifications'} disabled={isWorking} onPress={() => void toggleMute()} /> : null}
        {canSettings ? <WorkspaceButton variant="primary" label="Features and visibility" onPress={() => setSettings({
          modules: { ...overview.modules }, moduleLabels: { ...overview.moduleLabels }, visibility: overview.visibility,
          rolePermissions: { member: { ...overview.rolePermissions.member }, moderator: { ...overview.rolePermissions.moderator } },
        })} /> : null}
      </>}>
      {error && !rules && !settings ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text> : null}
      <WorkspaceBadge label={VISIBILITY_OPTIONS.find((option) => option.value === overview.visibility)?.label ?? 'Public'} tone={overview.visibility === 'public' ? 'green' : 'amber'} />
      {overview.rules.length ? overview.rules.map((rule, index) => (
        <View key={`${index}-${rule}`} style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <CheckCircle2 size={17} color={colors.accent} />
          <Text style={{ flex: 1, marginLeft: 8, color: colors.secondaryText, lineHeight: 20 }}>{index + 1}. {rule}</Text>
        </View>
      )) : <Text style={{ color: colors.mutedText }}>No rules have been published.</Text>}

      <WorkspaceSheet visible={Boolean(rules)} title="Edit Community rules" onClose={() => setRules(null)} primaryLabel="Save" onPrimary={() => void saveRules()} isWorking={isWorking} error={rules ? error : null}>
        {rules?.map((rule, index) => (
          <View key={index} style={{ gap: 6 }}>
            <WorkspaceInput label={`Rule ${index + 1}`} value={rule} maxLength={300} multiline onChangeText={(value) => setRules(rules.map((entry, position) => position === index ? value : entry))} />
            <WorkspaceButton variant="danger" label="Remove rule" accessibilityLabel={`Remove rule ${index + 1}`} onPress={() => setRules(rules.filter((_, position) => position !== index))} />
          </View>
        ))}
        {rules && rules.length < 20 ? <WorkspaceButton label="Add a rule" onPress={() => setRules([...rules, ''])} /> : null}
      </WorkspaceSheet>

      <WorkspaceSheet visible={Boolean(settings)} title="Features and visibility" onClose={() => setSettings(null)} primaryLabel="Save" onPrimary={() => void saveSettings()} isWorking={isWorking} error={settings ? error : null}>
        {settings ? <>
          {overview.permissions['settings.manage'] ? <>
            <WorkspaceChoice label="Who can find it" value={settings.visibility} options={VISIBILITY_OPTIONS} onChange={(visibility) => setSettings({ ...settings, visibility })} />
            <Text style={{ color: colors.mutedText }}>{VISIBILITY_OPTIONS.find((option) => option.value === settings.visibility)?.description}</Text>
          </> : null}
          {overview.permissions['modules.manage'] ? COMMUNITY_MODULE_IDS.map((moduleId) => (
            <View key={moduleId} style={{ gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}>
              {moduleId === 'feed'
                ? <Text style={{ color: colors.text, fontWeight: '700' }}>Posts (always on)</Text>
                : <WorkspaceToggle label={COMMUNITY_MODULE_LABELS[moduleId]} description={COMMUNITY_MODULE_DESCRIPTIONS[moduleId]} value={settings.modules[moduleId]}
                  onValueChange={(enabled) => setSettings({ ...settings, modules: { ...settings.modules, [moduleId]: enabled } })} />}
              {settings.modules[moduleId] ? (
                <WorkspaceInput label="Tab name (optional)" value={settings.moduleLabels[moduleId] ?? ''} maxLength={COMMUNITY_MODULE_LABEL_MAX} placeholder={COMMUNITY_MODULE_LABELS[moduleId]}
                  onChangeText={(value) => setSettings({ ...settings, moduleLabels: { ...settings.moduleLabels, [moduleId]: value } })} />
              ) : null}
            </View>
          )) : null}
          {overview.permissions['settings.manage'] ? <>
            <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>What each role can do</Text>
            <Text style={{ color: colors.mutedText }}>Admins and the owner can always do all of these. A feature that is turned off stays off for everyone.</Text>
            {OVERRIDABLE_ACTIONS.map((action) => (
              <View key={action} style={{ gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{COMMUNITY_OVERRIDE_LABELS[action] ?? action}</Text>
                {OVERRIDABLE_ROLES.map((role) => {
                  const stored = settings.rolePermissions[role][action];
                  const value: OverrideChoice = stored === true ? 'allow' : stored === false ? 'deny' : 'default';
                  return (
                    <WorkspaceChoice key={role} label={ROLE_TITLE[role]} value={value}
                      options={[
                        { value: 'default', label: `Default (${communityRoleDefault(role, action) ? 'yes' : 'no'})` },
                        { value: 'allow', label: 'Allowed' },
                        { value: 'deny', label: 'Not allowed' },
                      ]}
                      onChange={(choice) => {
                        const next = { ...settings.rolePermissions[role] };
                        if (choice === 'default') delete next[action];
                        else next[action] = choice === 'allow';
                        setSettings({ ...settings, rolePermissions: { ...settings.rolePermissions, [role]: next } });
                      }} />
                  );
                })}
              </View>
            ))}
          </> : null}
        </> : null}
      </WorkspaceSheet>
    </WorkspaceCard>
  );
}
