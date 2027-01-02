import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { getDocumentAsync } from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { FileText, ImagePlus, Images, Pencil, Plus, Trash2 } from 'lucide-react-native';
import CachedImage from '@/components/ui/CachedImage';
import CustomModal from '@/components/ui/CustomModal';
import { EHubNotice } from '@/components/ehub/EHubParts';
import { SellerButton, SellerTextField } from '@/components/ehub/EHubSellerFormParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { EHUB_PORTFOLIO_DESCRIPTION_MAX, EHUB_PORTFOLIO_MAX_ITEMS, EHUB_PORTFOLIO_TITLE_MAX, eHubPortfolioService, type EHubPortfolioFile } from '@/lib/services/EHubPortfolioService';
import type { EHubPortfolioItem } from '@/lib/types/ehubDiscovery';

type Notice = { tone: 'success' | 'error'; text: string };
/** The open form: a new item, or the item whose wording is being changed. */
type Editor = { item: EHubPortfolioItem | null; title: string; description: string; file: EHubPortfolioFile | null };

function readError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Seller Center: pictures and PDF files of the seller's work, shown as "Portfolio" on their provider page. */
export function EHubPortfolioPanel({ storeId }: { storeId: string }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [items, setItems] = useState<EHubPortfolioItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [removeTarget, setRemoveTarget] = useState<EHubPortfolioItem | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setLoadError(null);
    try {
      setItems(await eHubPortfolioService.list(storeId));
    } catch (error: unknown) {
      console.error('[EHubPortfolioPanel.load] Error:', readError(error, 'Unknown error'));
      setLoadError(readError(error, 'Your portfolio did not load.'));
    } finally {
      setIsLoading(false);
    }
  }, [storeId]);

  useEffect(() => { void load(); }, [load]);

  const openEditor = (item: EHubPortfolioItem | null): void => {
    setNotice(null);
    setEditor({ item, title: item?.title ?? '', description: item?.description ?? '', file: null });
  };
  const setFile = (file: EHubPortfolioFile) => setEditor((current) => (current ? { ...current, file } : current));

  const pickPicture = async (): Promise<void> => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setNotice({ tone: 'error', text: 'Allow photo access to choose a picture.' }); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      const asset = result.canceled ? null : result.assets[0];
      if (asset) setFile({ uri: asset.uri, name: asset.fileName || 'Picture', kind: 'image', width: asset.width });
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'That picture could not be opened.') });
    }
  };

  const pickPdf = async (): Promise<void> => {
    try {
      const result = await getDocumentAsync({ copyToCacheDirectory: true, multiple: false, type: 'application/pdf' });
      if (!result.canceled) setFile({ uri: result.assets[0].uri, name: result.assets[0].name, kind: 'pdf' });
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'That file could not be opened.') });
    }
  };

  const save = async (): Promise<void> => {
    if (!editor || isWorking) return;
    setIsWorking(true);
    setNotice(null);
    try {
      const text = { title: editor.title.trim(), description: editor.description.trim() };
      if (editor.item) setItems(await eHubPortfolioService.manage({ action: 'update', storeId, itemId: editor.item.id, ...text }));
      else if (editor.file) {
        const uploadPath = await eHubPortfolioService.upload(editor.file);
        setItems(await eHubPortfolioService.manage({ action: 'add', storeId, uploadPath, ...text }));
      }
      setNotice({ tone: 'success', text: editor.item ? 'Changes saved.' : 'Added to your portfolio.' });
      setEditor(null);
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'Your portfolio did not save. Please try again.') });
    } finally {
      setIsWorking(false);
    }
  };

  const remove = async (): Promise<void> => {
    if (!removeTarget || isWorking) return;
    setIsWorking(true);
    setNotice(null);
    try {
      setItems(await eHubPortfolioService.manage({ action: 'remove', storeId, itemId: removeTarget.id }));
      setNotice({ tone: 'success', text: 'Removed from your portfolio.' });
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'The item was not removed. Please try again.') });
    } finally {
      setIsWorking(false);
      setRemoveTarget(null);
    }
  };

  const isFull = items.length >= EHUB_PORTFOLIO_MAX_ITEMS;
  return <View style={styles.card}>
    <View style={styles.titleRow}><Images size={20} color={colors.accentText} /><Text accessibilityRole="header" style={styles.cardTitle}>Portfolio</Text></View>
    <Text style={styles.muted}>Show your past work with pictures or PDF files. Everyone can see them on your provider page. Up to {EHUB_PORTFOLIO_MAX_ITEMS} items.</Text>
    {editor ? <View style={styles.editor}>
      <Text accessibilityRole="header" style={styles.name}>{editor.item ? 'Edit work' : 'Add work'}</Text>
      {!editor.item ? <>
        <View style={styles.row}>
          <SellerButton compact variant="secondary" label="Choose picture" icon={<ImagePlus size={16} color={colors.text} />} disabled={isWorking} onPress={() => void pickPicture()} />
          <SellerButton compact variant="secondary" label="Choose PDF" icon={<FileText size={16} color={colors.text} />} disabled={isWorking} onPress={() => void pickPdf()} />
        </View>
        {editor.file?.kind === 'image' ? <CachedImage uri={editor.file.uri} style={styles.preview} contentFit="contain" accessibilityLabel="Chosen picture" /> : null}
        <Text numberOfLines={1} style={styles.small}>{editor.file ? editor.file.name : 'No file chosen. Files can be up to 10 MB.'}</Text>
      </> : null}
      <SellerTextField label="Title" required value={editor.title} maxLength={EHUB_PORTFOLIO_TITLE_MAX} onChangeText={(title) => setEditor({ ...editor, title })} />
      <SellerTextField label="Description" multiline value={editor.description} maxLength={EHUB_PORTFOLIO_DESCRIPTION_MAX} onChangeText={(description) => setEditor({ ...editor, description })} />
      <View style={styles.row}>
        <SellerButton compact label={isWorking ? 'Saving…' : 'Save'} isLoading={isWorking} disabled={isWorking || !editor.title.trim() || (!editor.item && !editor.file)} onPress={() => void save()} />
        <SellerButton compact variant="secondary" label="Cancel" disabled={isWorking} onPress={() => { setEditor(null); setNotice(null); }} />
      </View>
    </View> : <SellerButton label="Add work" icon={<Plus size={17} color="#ffffff" />} disabled={isLoading || loadError !== null || isWorking || isFull} onPress={() => openEditor(null)} />}
    {isFull && !editor ? <Text style={styles.small}>Your portfolio is full. Remove an item to add another.</Text> : null}
    {notice ? <EHubNotice tone={notice.tone} text={notice.text} actionLabel="Dismiss" onAction={() => setNotice(null)} /> : null}
    {isLoading ? <View style={styles.loading} accessibilityLabel="Loading your portfolio"><ActivityIndicator color={colors.accent} /></View>
      : loadError ? <EHubNotice tone="error" text={loadError} actionLabel="Try again" onAction={() => void load()} />
        : items.length === 0 ? <View style={styles.empty}><Text style={styles.muted}>No work added yet.</Text></View>
          : <View style={styles.list}>{items.map((item) => <View key={item.id} style={styles.listRow}>
            <View style={styles.thumbnail}>{item.kind === 'image' ? <CachedImage uri={item.url} style={styles.fill} contentFit="cover" /> : <FileText size={26} color={colors.mutedText} />}</View>
            <View style={styles.flex}>
              <Text numberOfLines={2} style={styles.name}>{item.title}</Text>
              {item.description ? <Text numberOfLines={2} style={styles.small}>{item.description}</Text> : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${item.title}`} disabled={isWorking} onPress={() => openEditor(item)} style={styles.iconButton}><Pencil size={18} color={colors.text} /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.title}`} disabled={isWorking} onPress={() => setRemoveTarget(item)} style={styles.iconButton}><Trash2 size={18} color={colors.destructiveText} /></Pressable>
          </View>)}</View>}
    <CustomModal visible={removeTarget !== null} type="danger" title="Remove this item?" message={`"${removeTarget?.title ?? ''}" and its file are deleted. This cannot be undone.`}
      confirmText="Remove" cancelText="Keep" isLoading={isWorking} onConfirm={() => void remove()} onCancel={() => setRemoveTarget(null)} onClose={() => { if (!isWorking) setRemoveTarget(null); }} />
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 16, gap: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: colors.text, fontSize: 20, fontWeight: '900' },
  muted: { color: colors.mutedText, fontSize: 14, lineHeight: 20 },
  small: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
  name: { color: colors.text, fontSize: 15, fontWeight: '900' },
  editor: { padding: 14, gap: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control },
  preview: { width: '100%', height: 180, borderRadius: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  fill: { width: '100%', height: '100%' },
  loading: { paddingVertical: 20, alignItems: 'center' },
  empty: { padding: 16, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  list: { gap: 8 },
  listRow: { flexDirection: 'row', alignItems: 'center', padding: 10, gap: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  thumbnail: { width: 64, height: 64, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.control },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
});
