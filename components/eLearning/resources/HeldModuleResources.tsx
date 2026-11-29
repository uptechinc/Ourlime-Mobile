import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ExternalLink, Lock } from 'lucide-react-native';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { courseService } from '@/lib/services/CourseService';
import { heldResourceDisplay, heldResourceLabel } from '@/lib/services/LessonStaffViewRules';
import { openExternalLink } from '@/components/eLearning/course/workspaceHelpers';
import type { CourseResource } from '@/lib/types/course';

type HeldModuleResourcesProps = {
  /** Resources whose link is held until their lesson opens (releaseHeld). */
  resources: CourseResource[];
  /** The course's staff (instructor, administrators, assistants) open them before the opening. */
  staff: boolean;
  nowMs: number;
  moduleTitles?: ReadonlyMap<string, string>;
  /** Called when a link cannot be opened on this device. */
  onOpenError?: () => void;
};

/**
 * Module resources held until their lesson opens (server flag resourceReleaseHold): learners see "Opens <time>" with no
 * link; staff, and anyone once the time has passed, open them through media_link (the server signs the held link).
 */
export default function HeldModuleResources({ resources, staff, nowMs, moduleTitles, onOpenError }: HeldModuleResourcesProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (resources.length === 0) return null;

  const handleOpen = async (resource: CourseResource) => {
    try {
      const url = await courseService.getHeldResourceLink(resource.id);
      if (!await openExternalLink(url)) onOpenError?.();
    } catch (error: unknown) {
      console.error('[HeldModuleResources] Error:', error instanceof Error ? error.message : 'Unknown error');
      onOpenError?.();
    }
  };

  return (
    <View style={styles.wrapper}>
      {resources.map((resource) => {
        const display = heldResourceDisplay(resource, staff, nowMs);
        const label = heldResourceLabel(resource);
        const meta = [moduleTitles?.get(resource.id), staff && display === 'server' && resource.heldUntil && Date.parse(resource.heldUntil) > nowMs ? `Staff only until it ${label.charAt(0).toLowerCase()}${label.slice(1)}` : null].filter(Boolean).join(' · ');
        if (display === 'held') {
          return (
            <View key={resource.id} accessible accessibilityLabel={`${resource.title}, not open yet. ${label}.`} style={[styles.row, styles.heldRow]}>
              <Lock size={16} color={colors.mutedText} />
              <View style={styles.copy}>
                <Text style={styles.title} numberOfLines={2}>{resource.title}</Text>
                <Text style={styles.meta}>{[moduleTitles?.get(resource.id), label].filter(Boolean).join(' · ')}</Text>
              </View>
            </View>
          );
        }
        return (
          <Pressable key={resource.id} accessibilityRole="link" accessibilityLabel={`Open ${resource.title}`} onPress={() => void handleOpen(resource)} android_ripple={{ color: colors.control }} style={styles.row}>
            <Lock size={16} color={colors.warningText} />
            <View style={styles.copy}>
              <Text style={styles.title} numberOfLines={2}>{resource.title}</Text>
              {meta ? <Text style={styles.meta}>{meta}</Text> : null}
            </View>
            <ExternalLink size={15} color={colors.mutedText} />
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  wrapper: { gap: 6, paddingBottom: 8 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.canvas, overflow: 'hidden' },
  heldRow: { opacity: 0.85 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: colors.text, fontSize: 14, fontWeight: '700' },
  meta: { color: colors.mutedText, fontSize: 12 },
});
