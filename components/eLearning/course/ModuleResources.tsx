import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ExternalLink, FileText } from 'lucide-react-native';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import type { CourseResource } from '@/lib/types/course';
import { formatFileSize, openCourseFile } from './workspaceHelpers';

type ModuleResourcesProps = {
  resources: CourseResource[];
  showHeading?: boolean;
  moduleTitles?: ReadonlyMap<string, string>;
  /** Called when a link cannot be opened on this device. */
  onOpenError?: () => void;
};

/** A module's resources (courseResources) as tappable links, like the "Resources" strip on the website's modules page. */
export default function ModuleResources({ resources, showHeading = true, moduleTitles, onOpenError }: ModuleResourcesProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (resources.length === 0) return null;

  const handleOpen = async (resource: CourseResource) => {
    const opened = await openCourseFile({ kind: 'resource', resourceId: resource.id }, resource.url);
    if (!opened) onOpenError?.();
  };

  return (
    <View style={styles.wrapper}>
      {showHeading ? <Text style={styles.label}>Resources</Text> : null}
      {resources.map((resource) => (
        <Pressable key={resource.id} accessibilityRole="link" accessibilityLabel={`Open ${resource.title}`} onPress={() => void handleOpen(resource)} android_ripple={{ color: colors.control }} style={styles.row}>
          <FileText size={16} color={colors.accentText} />
          <View style={styles.copy}>
            <Text style={styles.title} numberOfLines={2}>{resource.title}</Text>
            {moduleTitles?.get(resource.id) || resource.format || resource.size ? (
              <Text style={styles.meta}>{[moduleTitles?.get(resource.id), resource.format?.toUpperCase(), resource.size ? formatFileSize(resource.size) : undefined].filter(Boolean).join(' · ')}</Text>
            ) : null}
          </View>
          <ExternalLink size={15} color={colors.mutedText} />
        </Pressable>
      ))}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  wrapper: { gap: 6, paddingVertical: 8 },
  label: { color: colors.mutedText, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.canvas, overflow: 'hidden' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: colors.text, fontSize: 14, fontWeight: '700' },
  meta: { color: colors.mutedText, fontSize: 12 },
});
