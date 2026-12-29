import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ProjectChip } from '@/components/projectManagement/ProjectUiParts';
import MonthGrid from '@/components/projectManagement/work/pickers/MonthGrid';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectQuickDateRules } from '@/lib/services/ProjectQuickDateRules';

type DateSheetProps = {
  visible: boolean;
  /** "Due date" (the default) or "Start date". */
  title?: string;
  /** 'YYYY-MM-DD', with or without a time after it, or ''. */
  value: string | null | undefined;
  /** Days before this one cannot be chosen, such as the start date. */
  minimum?: string;
  /** 'YYYY-MM-DD', or '' for no date. */
  onSelect: (value: string) => void;
  onClose: () => void;
};

/** Today, Tomorrow, Next week, No date, and a month to choose from. A tap chooses and closes. */
export default function DateSheet({ visible, title = 'Due date', value, minimum = '', onSelect, onClose }: DateSheetProps) {
  const { colors } = useAppTheme();
  const current = (value ?? '').slice(0, 10);
  const lowest = minimum.slice(0, 10);
  const choices = useMemo(() => (visible ? projectQuickDateRules.dates() : []), [visible]);
  const handleSelect = (date: string): void => {
    onClose();
    if (date !== current) onSelect(date);
  };
  return (
    <PickerSheet visible={visible} title={title} onClose={onClose}>
      <ScrollView>
        <View style={styles.choices}>
          {choices.filter((choice) => choice.value >= lowest).map((choice) => <ProjectChip key={choice.id} label={choice.label} isSelected={choice.value === current} onPress={() => handleSelect(choice.value)} />)}
          <ProjectChip label="No date" isSelected={!current} onPress={() => handleSelect('')} />
        </View>
        {lowest ? <Text style={{ paddingHorizontal: 16, paddingBottom: 8, color: colors.mutedText, fontSize: 13 }}>Starts {projectInsightRules.shortDate(lowest)}</Text> : null}
        <MonthGrid value={current} minimum={lowest} onSelect={handleSelect} />
      </ScrollView>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({ choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 8 } });
