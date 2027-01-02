import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { CheckCircle2, ChevronDown, ChevronUp, ExternalLink, EyeOff } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { isOpenReport, type CommunityReportGroup } from '@/lib/helpers/communityReports';
import type { CommunityReportAction } from '@/lib/services/CommunityDashboardService';
import type { CommunityReportItem } from '@/lib/types/community';

type CommunityReportGroupCardProps = {
  group: CommunityReportGroup;
  /** Not every report of the Community is loaded, so this item may have open reports that are not listed. */
  mayHaveMore?: boolean;
  /** The running action, as the key given to onAction; '' when nothing runs. */
  busyId: string;
  onView: (group: CommunityReportGroup) => void;
  onAction: (reports: CommunityReportItem[], action: CommunityReportAction, busyKey: string) => void;
};

const TYPE_LABEL: { [type in CommunityReportGroup['targetType']]: string } = { post: 'Post', event: 'Event', poll: 'Poll' };

/** One reported post, event or poll with every report about it: answer one report, or all open ones together. */
export default function CommunityReportGroupCard({ group, mayHaveMore = false, busyId, onView, onAction }: CommunityReportGroupCardProps) {
  const { colors } = useAppTheme();
  const [isOpen, setIsOpen] = useState(group.reports.length === 1);
  const openReports = group.reports.filter(isOpenReport);
  const isBusy = busyId !== '';
  // With one open report the buttons at the bottom already answer it.
  const answersEach = openReports.length > 1;

  const button = (key: string, label: string, colorsOf: { background: string; text: string }, onPress: () => void, icon?: ReactNode) => {
    const isRunning = busyId === key;
    return (
      <TouchableOpacity key={key} disabled={isBusy} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: isBusy, busy: isRunning }}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 40, minWidth: 76, paddingHorizontal: 11, borderRadius: 10, backgroundColor: colorsOf.background, opacity: isBusy && !isRunning ? 0.6 : 1 }}>
        {isRunning ? <ActivityIndicator size="small" color={colorsOf.text} /> : <>{icon}<Text style={{ color: colorsOf.text, fontWeight: '800', fontSize: 12 }}>{label}</Text></>}
      </TouchableOpacity>
    );
  };
  const actionButton = (key: string, label: string, colorsOf: { background: string; text: string }, reports: CommunityReportItem[], action: CommunityReportAction, icon?: ReactNode) =>
    button(key, label, colorsOf, () => onAction(reports, action, key), icon);
  const neutral = { background: colors.control, text: colors.secondaryText };
  const positive = { background: colors.successSurface, text: colors.successText };
  const danger = { background: colors.destructiveSurface, text: colors.destructiveText };

  return (
    <View style={{ marginBottom: 10, padding: 14, borderRadius: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
      <TouchableOpacity onPress={() => setIsOpen((current) => !current)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}
        accessibilityLabel={`${TYPE_LABEL[group.targetType]} ${group.title}, ${group.reports.length} ${group.reports.length === 1 ? 'report' : 'reports'}, ${openReports.length} open`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={{ color: colors.text, fontWeight: '900' }}>{group.title}</Text>
          <Text style={{ marginTop: 3, color: colors.mutedText, fontSize: 12 }}>
            {TYPE_LABEL[group.targetType]} · {group.reports.length} {group.reports.length === 1 ? 'report' : 'reports'}{openReports.length ? ` · ${openReports.length} open` : mayHaveMore ? '' : ' · Reviewed'}
          </Text>
        </View>
        {isOpen ? <ChevronUp size={18} color={colors.icon} /> : <ChevronDown size={18} color={colors.icon} />}
      </TouchableOpacity>
      {isOpen ? group.reports.map((report) => (
        <View key={report.id} style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Text style={{ color: colors.secondaryText }}>{report.reason.replace(/_/g, ' ')}</Text>
          {report.details ? <Text style={{ marginTop: 4, color: colors.mutedText, fontSize: 12 }}>{report.details}</Text> : null}
          <Text style={{ marginTop: 5, color: colors.mutedText, fontSize: 11 }}>Reported by {report.reporterName} · {report.status.replace('_', ' ')}</Text>
          {isOpenReport(report) && (answersEach || report.status === 'pending') ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 9 }}>
              {report.status === 'pending' ? actionButton(`${report.id}:assign`, 'Assign to me', neutral, [report], 'assign') : null}
              {answersEach ? actionButton(`${report.id}:dismiss`, 'Dismiss', neutral, [report], 'dismiss') : null}
              {answersEach ? actionButton(`${report.id}:resolve`, 'Resolve', positive, [report], 'resolve', <CheckCircle2 size={13} color={colors.successText} />) : null}
            </View>
          ) : null}
        </View>
      )) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 11 }}>
        {group.targetId ? button('view', `View ${TYPE_LABEL[group.targetType].toLowerCase()}`, { background: colors.accent, text: colors.onAccent }, () => onView(group), <ExternalLink size={13} color={colors.onAccent} />) : null}
        {isOpen && openReports.length ? <>
          {actionButton(`${group.key}:dismiss`, openReports.length > 1 ? (mayHaveMore ? `Dismiss these ${openReports.length}` : 'Dismiss all') : 'Dismiss', neutral, openReports, 'dismiss')}
          {actionButton(`${group.key}:resolve`, openReports.length > 1 ? (mayHaveMore ? `Resolve these ${openReports.length}` : 'Resolve all') : 'Resolve', positive, openReports, 'resolve', <CheckCircle2 size={13} color={colors.successText} />)}
          {group.targetId ? actionButton(`${group.key}:hide`, 'Hide content', danger, openReports, 'hide', <EyeOff size={13} color={colors.destructive} />) : null}
        </> : null}
      </View>
    </View>
  );
}
