import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Download } from 'lucide-react-native';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { openCourseFile } from '@/components/eLearning/course/workspaceHelpers';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useCourseAttachmentTextSearch } from '@/lib/hooks/useCourseAttachmentTextSearch';
import { useLearningFeatures } from '@/lib/services/LearningFeatureService';
import type { CourseModule } from '@/lib/types/course';
import type { CourseAttachmentTextFormat } from '@/lib/types/courseAttachmentTextSearch';

type CourseAttachmentTextResultsProps = {
  courseId: string;
  query: string;
  modules: readonly CourseModule[];
  onOpenError: () => void;
};

const FORMAT_LABELS: { [format in CourseAttachmentTextFormat]: string } = { txt: 'Text', pdf: 'PDF', docx: 'Word' };

export function CourseAttachmentTextResults({ courseId, query, modules, onOpenError }: CourseAttachmentTextResultsProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // PDF and Word files are offered only when the server's documentAttachmentSearch flag is on (off while loading).
  const { documentAttachmentSearch: documents } = useLearningFeatures();
  const search = useCourseAttachmentTextSearch(courseId, query, modules, documents);
  if (search.total === 0) return null;
  const started = search.pending < search.total;
  const count = search.matches.length;
  const noun = documents ? 'attachments' : 'text attachments';

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>{documents ? 'Attachment contents' : 'Text attachment contents'}</Text>
      {started ? <Text accessibilityLiveRegion="polite" style={styles.meta}>
        {count === 0 ? 'No matches in the files searched' : count + (count === 1 ? ' matching attachment' : ' matching attachments')}
        {' · '}{search.total - search.pending} of {search.total} checked
      </Text> : <Text style={styles.meta}>
        {documents ? 'Search the contents of plain-text, PDF and Word course files.' : 'Search the contents of plain-text course files.'}
      </Text>}
      {search.skipped ? <Text style={styles.meta}>
        {search.skipped} {search.skipped === 1 ? 'file could' : 'files could'} not be searched.
        {documents ? ' Large, protected or scanned documents are skipped.' : ''}
      </Text> : null}
      {search.error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{search.error}</Text> : null}
      {search.matches.map((row) => <Pressable key={row.key} accessibilityRole="link"
        accessibilityLabel={'Open ' + row.title + (documents ? ', ' + FORMAT_LABELS[row.format] + ' file' : '')}
        style={styles.row} android_ripple={{ color: colors.control }} onPress={() => {
          void openCourseFile(row.target, row.url).then((opened) => { if (!opened) onOpenError(); });
        }}>
        <Download size={16} color={colors.accentText} />
        <View style={styles.description}>
          <Text style={styles.name}>{row.title}</Text>
          <Text style={styles.meta}>{row.location}</Text>
        </View>
        {documents ? <Text style={styles.format} importantForAccessibility="no">{FORMAT_LABELS[row.format]}</Text> : null}
      </Pressable>)}
      {search.pending > 0 ? <ELearningButton variant="secondary" isBusy={search.busy} busyLabel="Searching attachments…"
        label={started ? 'Search more ' + noun : 'Search ' + noun} onPress={() => void search.handleSearch()} /> : null}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  section: { gap: 8, paddingTop: 12, marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  heading: { color: colors.text, fontSize: 15, fontWeight: '800' },
  meta: { color: colors.mutedText, fontSize: 13 },
  error: { color: colors.destructiveText, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  description: { flex: 1, gap: 4 },
  name: { color: colors.text, fontSize: 14, fontWeight: '600' },
  format: { color: colors.secondaryText, fontSize: 12, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2,
    borderRadius: 999, overflow: 'hidden', backgroundColor: colors.control },
});
