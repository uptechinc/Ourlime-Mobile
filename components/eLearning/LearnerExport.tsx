import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { cacheDirectory, deleteAsync, EncodingType, makeDirectoryAsync, writeAsStringAsync } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { app, auth } from '@/lib/firebaseConfig';
import { LEARNING_EXPORT_LABELS, type LearningExportKind, type LearningExportPage, type LearningExportRequest } from '@/lib/types/learnerExport';
import { useLearningFeatures } from '@/lib/services/LearningFeatureService';

/** Record correction requests are exported only while their Round 3 flag (recordCorrections) is on. */
type ExportKind = LearningExportKind | 'corrections';

export default function LearnerExport() {
  const { colors } = useAppTheme();
  const running = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const features = useLearningFeatures();
  const [kind, setKind] = useState<ExportKind>('progress');
  const [part, setPart] = useState<{ cursor: string | null; nextCursor?: string; number: number }>({ cursor: null, number: 1 });
  const [state, setState] = useState<{ busy: boolean; error?: string; message?: string }>({ busy: false });

  async function handleShare() {
    const uid = auth.currentUser?.uid;
    if (!uid || running.current) return;
    running.current = true;
    setState({ busy: true });
    let directory: string | undefined;
    try {
      if (!cacheDirectory || !await Sharing.isAvailableAsync()) throw new Error('File sharing is unavailable.');
      const response = await httpsCallable<Omit<LearningExportRequest, 'kind'> & { kind: ExportKind }, Omit<LearningExportPage, 'kind'> & { kind: ExportKind }>(getFunctions(app), 'manageLearning', { timeout: 20_000 })({
        action: 'learner_export', kind, ...(part.cursor ? { cursor: part.cursor } : {}),
      });
      if (auth.currentUser?.uid !== uid) return;
      const { cursor, ...payload } = response.data;
      directory = `${cacheDirectory}learner-export-${Date.now()}-${Math.random().toString(36).slice(2)}/`;
      await makeDirectoryAsync(directory);
      const uri = `${directory}my-learning-${kind}-part-${part.number}.json`;
      await writeAsStringAsync(uri, JSON.stringify({ ...payload, part: part.number, hasMore: Boolean(cursor) }, null, 2), { encoding: EncodingType.UTF8 });
      if (auth.currentUser?.uid !== uid) return;
      await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Export my learning records' });
      setPart({ ...part, nextCursor: cursor ?? undefined });
      setState({ busy: false, message: cursor ? 'More records are available.' : undefined });
    } catch {
      setState({ busy: false, error: 'Your records could not be shared. Try again.' });
    } finally {
      if (directory) await deleteAsync(directory, { idempotent: true }).catch(() => undefined);
      running.current = false;
      setState((value) => value.busy ? { busy: false } : value);
    }
  }

  return <View style={{ gap: 8, padding: 12, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={{ justifyContent: 'center', minHeight: 44 }}>
      <Text style={{ fontWeight: '800', color: colors.text }}>Export my learning records</Text>
    </Pressable>
    {expanded ? <>
      <Text style={{ color: colors.secondaryText }}>Export a copy of your own records as JSON.</Text>
      <Picker accessibilityLabel="Records to export" enabled={!state.busy} selectedValue={kind}
        style={{ color: colors.text }} dropdownIconColor={colors.text} onValueChange={(selection: ExportKind) => {
          setKind(selection);
          setPart({ cursor: null, number: 1 });
          setState({ busy: false });
        }}>
        {Object.entries(LEARNING_EXPORT_LABELS).map(([value, label]) => <Picker.Item key={value} value={value} label={label} color={colors.text} />)}
        {features.recordCorrections ? <Picker.Item value="corrections" label="Record correction requests" color={colors.text} /> : null}
      </Picker>
      <ELearningButton label={part.number > 1 ? `Share part ${part.number}` : 'Share JSON'} variant="secondary" onPress={() => void handleShare()} isBusy={state.busy} busyLabel="Preparing…" />
      {part.nextCursor ? <ELearningButton label="Next part" variant="secondary" isDisabled={state.busy} onPress={() => {
        setPart({ cursor: part.nextCursor ?? null, number: part.number + 1 });
        setState({ busy: false });
      }} /> : null}
      {state.message ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>{state.message}</Text> : null}
      {state.error ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{state.error}</Text> : null}
    </> : null}
  </View>;
}
