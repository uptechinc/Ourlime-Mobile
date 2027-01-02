import { Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { pollSettingsService } from '@/lib/services/PollSettingsService';
import type { PollKind, PollTemplate } from '@/lib/types/polls';

type PollTemplateChipsProps = {
  /** Feed polls leave out the multi-question templates, which live in Communities. */
  kind: PollKind;
  selectedId: string;
  onSelect: (template: PollTemplate) => void;
};

/** "Start from" choices of both poll creators. A template only fills in the form; everything stays editable. */
export default function PollTemplateChips({ kind, selectedId, onSelect }: PollTemplateChipsProps) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Poll templates">
      {pollSettingsService.templatesFor(kind).map((template) => {
        const selected = template.id === selectedId;
        return (
          <TouchableOpacity
            key={template.id}
            onPress={() => onSelect(template)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityHint={template.description}
            style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: selected ? colors.accent : colors.border, backgroundColor: selected ? colors.successSurface : colors.surface }}
          >
            <Text style={{ color: selected ? colors.accentText : colors.secondaryText, fontWeight: '800', fontSize: 12 }}>{template.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
