import { Text, View } from 'react-native';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { useProjectAllocation } from '@/lib/hooks/useProjectAllocation';

type ProjectAllocationConsentCardProps = {
  allocation: ReturnType<typeof useProjectAllocation>;
  active: boolean;
};

/** EPROJECTS_CROSS_PROJECT_AVAILABILITY: the member's own opt-in for this project's managers. Default off. */
export default function ProjectAllocationConsentCard({ allocation, active }: ProjectAllocationConsentCardProps) {
  const { colors } = useAppTheme();
  const { consent, view, busy, error } = allocation;
  return (
    <View style={{ gap: 8, backgroundColor: colors.surface, borderRadius: 16, borderColor: colors.border, borderWidth: 1, padding: 14 }}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Hours in my other projects</Text>
      {busy && !consent ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading your sharing choice…</Text> : null}
      {error ? <View style={{ gap: 8 }}>
        <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text>
        <ProjectButton label="Reload sharing choice" variant="secondary" isDisabled={busy} onPress={() => void allocation.reload()} />
      </View> : null}
      {consent ? <>
        <Text style={{ color: colors.secondaryText }}>
          {consent.shared
            ? 'This project\'s owner and admins can see one number: the total weekly hours you share in your other projects. They never see those projects\' names.'
            : 'Off. If you turn this on, this project\'s owner and admins see only the total weekly hours you share in your other projects, without their names.'}
        </Text>
        {consent.canChange && (consent.shared || active) ? (
          <ProjectButton variant={consent.shared ? 'secondary' : 'primary'} isDisabled={busy}
            label={consent.shared ? 'Stop sharing my total hours' : 'Share my total hours with this project\'s managers'}
            onPress={() => void allocation.setShared(!consent.shared)} />
        ) : null}
        {consent.canView && view?.truncated ? <Text style={{ color: colors.secondaryText }}>Totals are shown for the first 10 members who agreed.</Text> : null}
      </> : null}
    </View>
  );
}
