import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { cacheDirectory, deleteAsync, EncodingType, getInfoAsync, makeDirectoryAsync, readAsStringAsync, writeAsStringAsync } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { EHubNotice } from '@/components/ehub/EHubParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { auth } from '@/lib/firebaseConfig';
import { eHubQuoteClientService } from '@/lib/services/EHubQuoteClientService';
import { MAX_QUOTE_FILES, QUOTE_FILE_MAX_BYTES, QUOTE_FILE_TYPES, type EHubQuoteFile, type EHubQuoteFileInput } from '@/lib/types/ehubQuotes';

type QuoteFilePickerProps = {
  files: EHubQuoteFileInput[];
  disabled: boolean;
  onChange: (files: EHubQuoteFileInput[]) => void;
  onReading: (reading: boolean) => void;
};

function QuoteFileButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ minHeight: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, justifyContent: 'center', opacity: disabled ? 0.55 : 1 }}>
    <Text style={{ color: colors.text, fontWeight: '700' }}>{label}</Text>
  </Pressable>;
}

export function EHubQuoteFilePicker({ files, disabled, onChange, onReading }: QuoteFilePickerProps) {
  const { colors } = useAppTheme();
  const [error, setError] = useState<string | null>(null);

  const handlePick = async () => {
    onReading(true);
    setError(null);
    let cachedUri: string | undefined;
    try {
      const result = await getDocumentAsync({ copyToCacheDirectory: true, multiple: false, type: [...QUOTE_FILE_TYPES] });
      if (result.canceled) return;
      const [file] = result.assets;
      if (cacheDirectory && file.uri.startsWith(cacheDirectory)) cachedUri = file.uri;
      const contentType = QUOTE_FILE_TYPES.find((type) => type === file.mimeType);
      const info = await getInfoAsync(file.uri);
      if (!contentType || !info.exists || info.isDirectory || !info.size || info.size > QUOTE_FILE_MAX_BYTES) {
        setError('Choose a JPEG, PNG or PDF up to 384 KB.');
        return;
      }
      const base64 = await readAsStringAsync(file.uri, { encoding: EncodingType.Base64 });
      onChange([...files, { name: file.name, contentType, base64 }]);
    } catch {
      setError('Could not read this file. Try choosing it again.');
    } finally {
      if (cachedUri) await deleteAsync(cachedUri, { idempotent: true }).catch(() => undefined);
      onReading(false);
    }
  };

  return <View style={{ gap: 8 }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Attachments (optional)</Text>
    <Text style={{ color: colors.secondaryText }}>Add up to two JPEG, PNG or PDF files, 384 KB each. Every confirmed provider can download them.</Text>
    <QuoteFileButton label="Choose attachment" disabled={disabled || files.length >= MAX_QUOTE_FILES} onPress={() => void handlePick()} />
    {error ? <EHubNotice tone="error" text={error} /> : null}
    {files.map((file, index) => <QuoteFileButton key={index} label={`Remove ${file.name}`} disabled={disabled}
      onPress={() => { setError(null); onChange(files.filter((_, position) => position !== index)); }} />)}
  </View>;
}

export function EHubQuoteFiles({ quoteId, files }: { quoteId: string; files: EHubQuoteFile[] }) {
  const { colors } = useAppTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleShare = async (file: EHubQuoteFile) => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setError(null);
    setBusy(file.id);
    let directory: string | undefined;
    try {
      if (!cacheDirectory || !await Sharing.isAvailableAsync()) throw new Error('File sharing is unavailable.');
      const download = await eHubQuoteClientService.downloadAttachment(quoteId, file.id);
      if (auth.currentUser?.uid !== uid) return;
      directory = `${cacheDirectory}quote-file-${Date.now()}-${Math.random().toString(36).slice(2)}/`;
      await makeDirectoryAsync(directory);
      const uri = `${directory}${encodeURIComponent(download.name)}`;
      await writeAsStringAsync(uri, download.base64, { encoding: EncodingType.Base64 });
      if (auth.currentUser?.uid === uid) await Sharing.shareAsync(uri, { mimeType: download.contentType, dialogTitle: download.name });
    } catch {
      setError('Could not share the attachment. Try again.');
    } finally {
      if (directory) await deleteAsync(directory, { idempotent: true }).catch(() => undefined);
      setBusy(null);
    }
  };

  return <View style={{ gap: 8 }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Attachments</Text>
    {files.map((file) => <QuoteFileButton key={file.id} label={busy === file.id ? 'Opening…' : `Share ${file.name}`}
      disabled={busy !== null} onPress={() => void handleShare(file)} />)}
    {error ? <EHubNotice tone="error" text={error} /> : null}
  </View>;
}
