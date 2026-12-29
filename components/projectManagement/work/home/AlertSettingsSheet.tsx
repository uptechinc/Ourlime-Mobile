import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectAlerts } from '@/lib/hooks/useProjectAlerts';

type AlertSettingsSheetProps = { visible: boolean; onClose: () => void };

const LEADS: { minutes: number; label: string }[] = [
  { minutes: 0, label: 'When it is due' }, { minutes: 60, label: '1 hour before' }, { minutes: 180, label: '3 hours before' }, { minutes: 1440, label: '1 day before' },
  { minutes: 2880, label: '2 days before' }, { minutes: 10080, label: '1 week before' }, { minutes: -1, label: 'Do not alert me' },
];
/** "1 day before", also for a time chosen on the website that is not in the list above. */
export function alertLeadLabel(minutes: number): string {
  const known = LEADS.find((lead) => lead.minutes === minutes);
  if (known) return minutes < 0 ? 'Off' : known.label;
  if (minutes % 1440 === 0) return `${minutes / 1440} days before`;
  return minutes % 60 === 0 ? `${minutes / 60} hours before` : `${minutes} minutes before`;
}

export default function AlertSettingsSheet(props: AlertSettingsSheetProps) {
  return props.visible ? <AlertSettingsContent onClose={props.onClose} /> : null;
}

/** When to hear about your own tasks. Every tap is saved. */
function AlertSettingsContent({ onClose }: Pick<AlertSettingsSheetProps, 'onClose'>) {
  const { colors } = useAppTheme();
  const { settings, error, retry, change } = useProjectAlerts();
  const known = LEADS.some((lead) => lead.minutes === settings?.dueLeadMinutes);
  const leads = settings && !known ? [{ minutes: settings.dueLeadMinutes, label: alertLeadLabel(settings.dueLeadMinutes) }, ...LEADS] : LEADS;
  const renderSwitch = (label: string, detail: string, value: boolean, onChange: (value: boolean) => void) => (
    <View style={styles.switchRow}>
      <View style={styles.copy}>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: '500' }}>{label}</Text>
        <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>{detail}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: colors.accent, false: colors.border }} />
    </View>
  );

  return (
    <PickerSheet visible title="Alerts for my tasks" onClose={onClose} actionLabel="Done">
      {settings ? (
        <ScrollView>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.secondaryText }]}>Before a due date</Text>
          <View accessibilityRole="radiogroup">
            {leads.map((lead) => <PickerRow key={lead.minutes} label={lead.label} isSelected={lead.minutes === settings.dueLeadMinutes} onPress={() => void change({ dueLeadMinutes: lead.minutes })} />)}
          </View>
          <Text style={[styles.note, { color: colors.mutedText }]}>A date without a time counts as 9:00 in the morning.</Text>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          {renderSwitch('Overdue tasks', 'Once, when a task passes its due date', settings.overdue, (overdue) => void change({ overdue }))}
          {renderSwitch('Comments and changes', 'On tasks you made or have', settings.activity, (activity) => void change({ activity }))}
        </ScrollView>
      ) : error ? (
        <View style={styles.error}>
          <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 14, lineHeight: 20 }}>{error}</Text>
          <ProjectButton label="Try again" variant="secondary" onPress={retry} />
        </View>
      ) : (
        <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading your alerts" style={styles.loading}>{LEADS.map((lead) => <Skeleton key={lead.minutes} width="48%" height={16} />)}</View>
      )}
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  heading: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4, fontSize: 13, fontWeight: '700' },
  note: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 13, lineHeight: 18 },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16, marginVertical: 8 },
  switchRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  copy: { flex: 1, minWidth: 0 },
  error: { gap: 12, padding: 16 },
  loading: { gap: 32, paddingHorizontal: 16, paddingVertical: 24 },
});
