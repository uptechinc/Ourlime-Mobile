import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { LocateFixed, MapPin, Search } from 'lucide-react-native';
import SheetNote from '@/components/chat/group/info/SheetNote';
import SheetSearch from '@/components/chat/group/info/SheetSearch';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { LocationService, type LocationSearchResult } from '@/lib/services/LocationService';
import type { GroupLocation } from '@/lib/types/groupChat';

type ShareLocationSheetProps = { onSend: (location: GroupLocation) => void; /** Sends the typed text when the search does not know the place. */ onSendName: (name: string) => void; onClose: () => void };

const TYPING_PAUSE_MS = 500;
const LABEL_LENGTH = 200;
const locationService = LocationService.getInstance();

/** Sending where you are now, a place found by name, or just the name. Nothing is read from the phone before a tap. */
export default function ShareLocationSheet({ onSend, onSendName, onClose }: ShareLocationSheetProps) {
  const { colors } = useAppTheme();
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<{ query: string; places: LocationSearchResult[]; isFailed: boolean } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [problem, setProblem] = useState('');
  // Closing the sheet while the phone looks for its position means: do not send it.
  const isOpenRef = useRef(true);
  useEffect(() => { isOpenRef.current = true; return () => { isOpenRef.current = false; }; }, []);
  const query = search.trim();
  const isSearching = query.length >= 3 && found?.query !== query;

  useEffect(() => {
    if (query.length < 3) return;
    let isCurrent = true;
    const timer = setTimeout(() => {
      locationService.search(query).then((places) => { if (isCurrent) setFound({ query, places, isFailed: false }); }).catch((error: unknown) => {
        console.warn('[ShareLocationSheet.search] Error:', error instanceof Error ? error.message : 'search failed');
        if (isCurrent) setFound({ query, places: [], isFailed: true });
      });
    }, TYPING_PAUSE_MS);
    return () => { isCurrent = false; clearTimeout(timer); };
  }, [query]);

  const send = (location: GroupLocation): void => {
    onClose();
    onSend(location);
  };
  const sendCurrent = async (): Promise<void> => {
    setIsLocating(true);
    setProblem('');
    try {
      const { lat, lng, address } = await locationService.getCurrentLocation();
      if (!isOpenRef.current) return;
      if (lat === undefined || lng === undefined) throw new Error('The phone gave no position.');
      send({ latitude: lat, longitude: lng, label: (address ?? '').slice(0, LABEL_LENGTH) });
    } catch (error: unknown) {
      console.warn('[ShareLocationSheet.sendCurrent] Error:', error instanceof Error ? error.message : 'no location');
      if (!isOpenRef.current) return;
      setProblem('Your location could not be read. Turn on location and allow Ourlime to use it in your phone settings.');
      setIsLocating(false);
    }
  };

  return (
    <PickerSheet visible isTall title="Share a location" onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled">
        <PickerRow
          role="button" label={isLocating ? 'Finding where you are…' : 'Send my current location'} detail="Where you are now, once. It does not follow you."
          leading={isLocating ? <ActivityIndicator color={colors.accent} /> : <LocateFixed size={20} color={colors.accentText} />} isDisabled={isLocating} onPress={() => void sendCurrent()}
        />
        {problem ? <SheetNote text={problem} /> : null}
        <SheetSearch value={search} onChange={setSearch} placeholder="Search for a place" />
        {query ? (
          <PickerRow
            role="button" label={`Send "${query.slice(0, LABEL_LENGTH)}"`} detail="With a link that looks it up on a map" leading={<Search size={20} color={colors.accentText} />} isDisabled={isLocating}
            onPress={() => { onClose(); onSendName(query.slice(0, LABEL_LENGTH)); }}
          />
        ) : null}
        {found && found.query === query ? found.places.map((place) => (
          <PickerRow
            key={`${place.lat},${place.lng}`} role="button" label={place.displayName.split(',')[0].trim() || 'Place'} detail={place.displayName} leading={<MapPin size={20} color={colors.icon} />} isDisabled={isLocating}
            onPress={() => send({ latitude: place.lat, longitude: place.lng, label: place.displayName.slice(0, LABEL_LENGTH) })}
          />
        )) : null}
        {isSearching ? <SheetNote text="Searching…" /> : found?.query === query && query.length >= 3 && found.places.length === 0 ? <SheetNote text={found.isFailed ? 'Places could not be searched. Check your connection.' : 'No place matches in Trinidad and Tobago.'} /> : null}
      </ScrollView>
    </PickerSheet>
  );
}
