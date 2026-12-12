import { Text, TouchableOpacity, View } from 'react-native';
import { BarChart3, Clock, Table2 } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { pollSettingsService } from '@/lib/services/PollSettingsService';
import type { PollLifecycle, ResultsVisibility } from '@/lib/types/polls';

export type PollResultRow = { label: string; votes: number; selected?: boolean };

const percentOf = (votes: number, total: number) => (total > 0 ? Math.round((votes / total) * 100) : 0);

/**
 * Results as a table (option, votes, percent) for screen readers and anyone who prefers numbers to bars. Each row is
 * read as one sentence; the header and total rows are labelled for VoiceOver/TalkBack.
 */
export function PollResultsTable({ caption, rows, total, denominatorLabel = 'votes' }: { caption: string; rows: PollResultRow[]; total: number; denominatorLabel?: string }) {
  const { colors } = useAppTheme();
  const cell = { color: colors.text, fontSize: 13 };
  return (
    <View accessibilityLabel={`Results table for ${caption}`} style={{ borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
      <View accessibilityRole="header" style={{ flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.control }}>
        <Text style={{ flex: 1, color: colors.secondaryText, fontWeight: '800', fontSize: 12 }}>Option</Text>
        <Text style={{ width: 56, textAlign: 'right', color: colors.secondaryText, fontWeight: '800', fontSize: 12 }}>Votes</Text>
        <Text style={{ width: 52, textAlign: 'right', color: colors.secondaryText, fontWeight: '800', fontSize: 12 }}>%</Text>
      </View>
      {rows.map((row) => {
        const percent = percentOf(row.votes, total);
        return (
          <View key={row.label} accessible accessibilityLabel={`${row.label}${row.selected ? ', your choice' : ''}: ${row.votes} ${row.votes === 1 ? 'vote' : 'votes'}, ${percent} percent`}
            style={{ flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 9, borderTopWidth: 1, borderTopColor: colors.border }}>
            <Text style={[cell, { flex: 1, fontWeight: row.selected ? '800' : '500' }]}>{row.label}{row.selected ? ' ✓' : ''}</Text>
            <Text style={[cell, { width: 56, textAlign: 'right' }]}>{row.votes}</Text>
            <Text style={[cell, { width: 52, textAlign: 'right' }]}>{percent}%</Text>
          </View>
        );
      })}
      <View accessible accessibilityLabel={`Total: ${total} ${denominatorLabel}`} style={{ flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.control }}>
        <Text style={{ flex: 1, color: colors.secondaryText, fontWeight: '800', fontSize: 12 }}>Total</Text>
        <Text style={{ color: colors.secondaryText, fontWeight: '800', fontSize: 12 }}>{total} {denominatorLabel}</Text>
      </View>
    </View>
  );
}

/** Switch between bars and the table. */
export function ResultsViewToggle({ showTable, onChange }: { showTable: boolean; onChange: (showTable: boolean) => void }) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity onPress={() => onChange(!showTable)} accessibilityRole="button" accessibilityLabel={showTable ? 'Show results as bars' : 'Show results as a table'}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4 }}>
      {showTable ? <BarChart3 size={14} color={colors.accent} /> : <Table2 size={14} color={colors.accent} />}
      <Text style={{ color: colors.accentText, fontWeight: '800', fontSize: 12 }}>{showTable ? 'Bars' : 'Table'}</Text>
    </TouchableOpacity>
  );
}

/** Scheduled / Open / Closed / Archived. */
export function PollStateBadge({ lifecycle }: { lifecycle: PollLifecycle }) {
  const { colors } = useAppTheme();
  const tone = lifecycle === 'open' ? { background: colors.successSurface, text: colors.successText }
    : lifecycle === 'scheduled' ? { background: colors.warningSurface, text: colors.warningText }
      : { background: colors.control, text: colors.mutedText };
  return (
    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: tone.background }}>
      <Text style={{ color: tone.text, fontSize: 10, fontWeight: '900' }}>{pollSettingsService.lifecycleLabel(lifecycle).toUpperCase()}</Text>
    </View>
  );
}

/** "Results after you vote" / "Results when the poll closes". */
export function HiddenResultsNote({ policy }: { policy: ResultsVisibility }) {
  const { colors } = useAppTheme();
  return (
    <View accessibilityRole="text" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: colors.control }}>
      <Clock size={14} color={colors.mutedText} />
      <Text style={{ flex: 1, color: colors.secondaryText, fontSize: 12, fontWeight: '700' }}>{pollSettingsService.hiddenMessage(policy)}</Text>
    </View>
  );
}
