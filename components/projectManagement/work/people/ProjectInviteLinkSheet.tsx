import { useState } from 'react';
import { ActivityIndicator, Clipboard, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { Copy, RotateCcw, Share2, UserRound } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import RoleSheet from '@/components/projectManagement/work/people/RoleSheet';
import CustomModal from '@/components/ui/CustomModal';
import { Skeleton } from '@/components/ui/Skeleton';
import { OURLIME_SITE_URL } from '@/lib/constants/site';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectInviteLink } from '@/lib/hooks/useProjectInviteLink';
import { PROJECT_ROLE_COPY } from '@/lib/services/ProjectPermissionMatrix';

type ProjectInviteLinkSheetProps = { visible: boolean; projectId: string; projectName: string; onClose: () => void };

const LINK_ROLES = ['member', 'contributor', 'viewer'] as const;

/** Mounted only while open. */
export default function ProjectInviteLinkSheet(props: ProjectInviteLinkSheetProps) {
  return props.visible ? <InviteLinkContent {...props} /> : null;
}

/** One link anyone on Ourlime can join with: on or off, its role, share, copy and reset. */
function InviteLinkContent({ projectId, projectName, onClose }: ProjectInviteLinkSheetProps) {
  const { colors } = useAppTheme();
  const { link, error, isSaving, retry, change, reset } = useProjectInviteLink(projectId);
  const [isChoosingRole, setIsChoosingRole] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const url = link?.enabled && link.path ? `${OURLIME_SITE_URL}${link.path}` : '';

  return (
    <PickerSheet visible title="Invite link" onClose={onClose}>
      {link ? <>
        <View style={styles.switchRow}>
          <View style={styles.copy}>
            <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>Join with a link</Text>
            <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>Anyone on Ourlime who has the link can join {projectName}.</Text>
          </View>
          {isSaving ? <ActivityIndicator size="small" color={colors.accent} /> : null}
          <Switch value={link.enabled} disabled={isSaving} onValueChange={(enabled) => void change({ enabled })} accessibilityLabel="Join with a link" trackColor={{ true: colors.accent, false: colors.border }} />
        </View>
        {link.enabled ? <>
          <PickerRow role="button" label="They join as" leading={<UserRound size={20} color={colors.icon} />} trailing={<Text style={{ color: colors.accentText, fontSize: 15, fontWeight: '700' }}>{PROJECT_ROLE_COPY[link.role].label}</Text>} accessibilityLabel={`They join as ${PROJECT_ROLE_COPY[link.role].label}. Change`} isDisabled={isSaving} onPress={() => setIsChoosingRole(true)} />
          <PickerRow role="button" label="Copy link" detail={url || undefined} leading={<Copy size={20} color={colors.icon} />} isDisabled={!url} onPress={() => { Clipboard.setString(url); toast.success('Link copied'); }} />
          <PickerRow role="button" label="Reset link" detail="The current link stops working" leading={<RotateCcw size={20} color={colors.icon} />} isDisabled={isSaving || !url} onPress={() => setIsAsking(true)} />
          <View style={styles.footer}><ProjectButton label="Share link" icon={<Share2 size={18} color="#ffffff" />} isDisabled={!url} onPress={() => void Share.share({ message: `Join ${projectName} on Ourlime: ${url}` }).catch(() => undefined)} /></View>
        </> : null}
      </> : error ? (
        <View style={styles.error}>
          <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 14, lineHeight: 20 }}>{error}</Text>
          <ProjectButton label="Try again" variant="secondary" onPress={retry} />
        </View>
      ) : <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading the invite link" style={styles.loading}><Skeleton width="44%" height={16} /><Skeleton width="80%" height={12} /></View>}

      <RoleSheet visible={isChoosingRole} title="They join as" roles={LINK_ROLES} value={link?.role ?? null} onSelect={(role) => void change({ role })} onClose={() => setIsChoosingRole(false)} />
      <CustomModal
        visible={isAsking}
        type="warning"
        title="Reset the invite link?"
        message="The link you shared before stops working. People who already joined stay."
        confirmText="Reset"
        cancelText="Cancel"
        onConfirm={() => { setIsAsking(false); void reset(); }}
        onCancel={() => setIsAsking(false)}
        onClose={() => setIsAsking(false)}
      />
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  switchRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  footer: { paddingHorizontal: 16, paddingTop: 12 },
  error: { gap: 12, padding: 16 },
  loading: { minHeight: 64, justifyContent: 'center', gap: 12, paddingHorizontal: 16 },
});
