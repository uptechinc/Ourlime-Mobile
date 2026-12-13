import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Switch, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Check } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import {
  DEFAULT_PROFILE_THEME,
  PROFILE_THEME_PRESETS,
  getProfileThemePreset,
  isProfileThemeInSeason,
  themeForPreset,
  type ProfileTheme,
  type ProfileThemeKind,
  type ProfileThemePreset,
} from '@/lib/profile/profileThemes';
import { profileThemeService } from '@/lib/services/ProfileThemeService';
import { FloatingElementsLayer, presetGradientColors } from './ProfileThemeBackdrop';

type ProfileBackgroundSectionProps = {
  userId: string;
  currentTheme: ProfileTheme | undefined;
  displayName: string;
  onSaved: () => void;
};

const GROUPS: { kind: Exclude<ProfileThemeKind, 'default'>; label: string }[] = [
  { kind: 'seasonal', label: 'Seasonal' },
  { kind: 'gradient', label: 'Gradients' },
  { kind: 'color', label: 'Colours' },
];

const sameTheme = (first: ProfileTheme, second: ProfileTheme): boolean =>
  first.kind === second.kind && first.value === second.value && first.effects === second.effects;

/** Background picker (website: Profile background): swatches with a live preview, an Effects switch and Reset. */
export default function ProfileBackgroundSection({ userId, currentTheme, displayName, onSaved }: ProfileBackgroundSectionProps) {
  const { colors } = useAppTheme();
  const saved = currentTheme ?? DEFAULT_PROFILE_THEME;
  const [draft, setDraft] = useState<ProfileTheme>(saved);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const draftPreset = getProfileThemePreset(draft);
  const hasEffects = Boolean(draftPreset?.shapes.length);
  const now = new Date();

  useEffect(() => {
    setDraft(currentTheme ?? DEFAULT_PROFILE_THEME);
  }, [currentTheme]);

  const choose = (preset: ProfileThemePreset) => {
    const keepEffects = draftPreset?.shapes.length ? draft.effects : true;
    setDraft(themeForPreset(preset, keepEffects));
  };

  const save = async (): Promise<void> => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await profileThemeService.saveTheme(userId, draft);
      toast.success('Background saved');
      onSaved();
    } catch (error: unknown) {
      console.error('[ProfileBackgroundSection.save] Error:', error);
      toast.error("We couldn't save your background. Check your connection and try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: colors.text, fontWeight: '900', fontSize: 16 }}>Background</Text>
      <View testID="profile-theme-preview" style={{ height: 120, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control }}>
        {draftPreset ? <LinearGradient colors={presetGradientColors(draftPreset)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
        {draftPreset && draft.effects ? <FloatingElementsLayer preset={draftPreset} count={5} /> : null}
        <View style={{ flex: 1, justifyContent: 'flex-end', padding: 14 }}>
          <Text style={{ color: draftPreset?.text ?? colors.text, fontSize: 17, fontWeight: '800' }}>{displayName}</Text>
          <Text style={{ color: draftPreset?.mutedText ?? colors.mutedText, fontSize: 13 }}>{draftPreset ? draftPreset.label : 'Default background'}</Text>
        </View>
      </View>

      {GROUPS.map((group) => (
        <View key={group.kind} style={{ gap: 8 }}>
          <Text style={{ color: colors.secondaryText, fontWeight: '800', fontSize: 13 }}>{group.label}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PROFILE_THEME_PRESETS.filter((preset) => preset.kind === group.kind).map((preset) => {
              const selected = draft.kind === preset.kind && draft.value === preset.id;
              return (
                <TouchableOpacity
                  key={preset.id}
                  onPress={() => choose(preset)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${preset.label} background`}
                  activeOpacity={0.85}
                  style={{ width: 100, height: 68, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: selected ? colors.accent : 'transparent' }}
                >
                  <LinearGradient colors={presetGradientColors(preset)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, justifyContent: 'flex-end', padding: 7 }}>
                    {isProfileThemeInSeason(preset, now) ? (
                      <View style={{ position: 'absolute', top: 5, left: 5, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1 }}>
                        <Text style={{ color: '#111827', fontSize: 9, fontWeight: '800' }}>Seasonal</Text>
                      </View>
                    ) : null}
                    {selected ? (
                      <View style={{ position: 'absolute', top: 5, right: 5, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                        <Check size={12} color={colors.onAccent} />
                      </View>
                    ) : null}
                    <Text style={{ color: preset.text, fontSize: 12, fontWeight: '800' }}>{preset.label}</Text>
                  </LinearGradient>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>Effects</Text>
          <Text style={{ color: colors.mutedText, fontSize: 12, marginTop: 2 }}>
            {hasEffects ? 'Small floating elements drift behind your profile. They stay still when Reduce motion is on.' : 'Pick a seasonal theme to add floating elements.'}
          </Text>
        </View>
        <Switch
          value={hasEffects && draft.effects}
          disabled={!hasEffects}
          onValueChange={(value) => setDraft({ ...draft, effects: value })}
          accessibilityLabel="Effects"
          trackColor={{ true: colors.accent, false: colors.border }}
        />
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TouchableOpacity
          onPress={() => setDraft(DEFAULT_PROFILE_THEME)}
          disabled={saving || draft.kind === 'default'}
          accessibilityRole="button"
          style={{ flex: 1, minHeight: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, opacity: draft.kind === 'default' ? 0.5 : 1 }}
        >
          <Text style={{ color: colors.text, fontWeight: '800' }}>Reset to default</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => void save()}
          disabled={saving || sameTheme(draft, saved)}
          accessibilityRole="button"
          style={{ flex: 1, minHeight: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, opacity: saving || sameTheme(draft, saved) ? 0.6 : 1 }}
        >
          {saving ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontWeight: '900' }}>Save background</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}
