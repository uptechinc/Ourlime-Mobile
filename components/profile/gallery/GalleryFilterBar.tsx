import { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Search, SlidersHorizontal, X } from 'lucide-react-native';
import DateTimeField from '@/components/ui/DateTimeField';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GalleryFilters } from '@/lib/types/profileGallery';

export const NO_GALLERY_FILTERS: GalleryFilters = { search: '', from: null, to: null };

type GalleryFilterBarProps = { filters: GalleryFilters; onChange: (filters: GalleryFilters) => void };

/** Searches the gallery by name and narrows it to a range of days. */
export default function GalleryFilterBar({ filters, onChange }: GalleryFilterBarProps) {
  const { colors } = useAppTheme();
  const [datesOpen, setDatesOpen] = useState(false);
  const hasDates = Boolean(filters.from || filters.to);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input }}>
          <Search size={17} color={colors.mutedText} />
          <TextInput value={filters.search} onChangeText={(search) => onChange({ ...filters, search })} placeholder="Search by name" placeholderTextColor={colors.mutedText} accessibilityLabel="Search photos and videos by name" autoCorrect={false} returnKeyType="search" style={{ flex: 1, color: colors.text, fontSize: 14, paddingVertical: 8 }} />
          {filters.search ? <TouchableOpacity onPress={() => onChange({ ...filters, search: '' })} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10}><X size={16} color={colors.mutedText} /></TouchableOpacity> : null}
        </View>
        <TouchableOpacity onPress={() => setDatesOpen((open) => !open)} accessibilityRole="button" accessibilityLabel="Filter by date" accessibilityState={{ expanded: datesOpen, selected: hasDates }} style={{ width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: hasDates ? colors.accent : colors.border, backgroundColor: hasDates ? colors.selectedControl : colors.control, alignItems: 'center', justifyContent: 'center' }}>
          <SlidersHorizontal size={18} color={hasDates ? colors.selectedText : colors.icon} />
        </TouchableOpacity>
      </View>
      {datesOpen ? (
        <View style={{ gap: 10 }}>
          <DateTimeField label="From" mode="date" placeholder="Any date" value={filters.from} maximumDate={filters.to ?? undefined} onChange={(from) => onChange({ ...filters, from })} onClear={() => onChange({ ...filters, from: null })} />
          <DateTimeField label="To" mode="date" placeholder="Any date" value={filters.to} minimumDate={filters.from ?? undefined} onChange={(to) => onChange({ ...filters, to })} onClear={() => onChange({ ...filters, to: null })} />
          {hasDates ? <TouchableOpacity onPress={() => onChange({ ...filters, from: null, to: null })} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' }}><Text style={{ color: colors.accentText, fontWeight: '700' }}>Clear dates</Text></TouchableOpacity> : null}
        </View>
      ) : null}
    </View>
  );
}
