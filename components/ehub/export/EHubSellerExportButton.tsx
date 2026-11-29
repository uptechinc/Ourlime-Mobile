import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Download, FileSpreadsheet } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import { eHubGrowService } from '@/lib/services/EHubGrowService';
import { EHubNotice } from '@/components/ehub/EHubParts';
import { SellerButton } from '@/components/ehub/EHubSellerFormParts';
import { EHUB_SELLER_EXPORT_INTERVAL_MINUTES, EHUB_SELLER_EXPORT_ROW_CAP, type EHubSellerExport } from '@/lib/types/ehubGrow';

/**
 * The website's EHubSellerExportButton (EHUB_RETENTION): fetches the owner's own eHub seller data once, then hands the
 * JSON file and the products CSV to the share sheet from a private temporary folder (removed afterwards). One export
 * every 10 minutes. Renders nothing while the feature is off.
 */
export default function EHubSellerExportButton() {
  const { colors } = useAppTheme();
  const { features, ready } = useEHubFeatures();
  const [isWorking, setIsWorking] = useState(false);
  const [exported, setExported] = useState<EHubSellerExport | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (!ready || !features.retention) return null;

  const share = async (data: EHubSellerExport, kind: 'json' | 'csv'): Promise<void> => {
    const stamp = data.exportedAt.slice(0, 10);
    const { productsCsv, ...json } = data;
    const outcome = kind === 'json'
      ? await eHubGrowService.shareExportFile(`ehub-seller-data-${stamp}.json`, JSON.stringify(json, null, 2), 'json', () => mounted.current)
      : await eHubGrowService.shareExportFile(`ehub-products-${stamp}.csv`, String.fromCharCode(0xfeff) + productsCsv, 'csv', () => mounted.current);
    if (outcome === 'shared') {
      const truncated = (['storefronts', 'products', 'drafts', 'enquiriesReceived', 'quotesReceived', 'managers', 'auditLog', 'ratingsReceived'] as const).some((name) => data[name].truncated);
      setNotice({ tone: 'success', text: truncated ? `Shared. Some sections kept only the first ${EHUB_SELLER_EXPORT_ROW_CAP} rows.` : kind === 'json' ? 'Seller data shared. You can also share the products CSV.' : 'Products CSV shared.' });
    }
  };

  const run = async (kind: 'json' | 'csv'): Promise<void> => {
    setIsWorking(true);
    setNotice(null);
    try {
      const data = exported ?? await eHubGrowService.exportSellerData();
      setExported(data);
      await share(data, kind);
    } catch (exportError: unknown) {
      console.error('[EHubSellerExportButton.run] Error:', exportError instanceof Error ? exportError.message : 'Unknown error');
      setNotice({ tone: 'error', text: exportError instanceof Error && exportError.message ? exportError.message : 'Unable to prepare your export.' });
    } finally {
      setIsWorking(false);
    }
  };

  return <View style={{ gap: 8 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <SellerButton compact variant="secondary" label="Share my seller data" icon={<Download size={16} color={colors.text} />} isLoading={isWorking} disabled={isWorking} onPress={() => void run('json')} />
      {exported ? <SellerButton compact variant="secondary" label="Share products CSV" icon={<FileSpreadsheet size={16} color={colors.text} />} disabled={isWorking} onPress={() => void run('csv')} /> : null}
    </View>
    <Text style={{ color: colors.mutedText, fontSize: 12, lineHeight: 17 }}>Your storefronts, products, drafts, enquiries, quote summaries, managers, activity and published ratings. One export every {EHUB_SELLER_EXPORT_INTERVAL_MINUTES} minutes.</Text>
    {notice ? <EHubNotice tone={notice.tone} text={notice.text} actionLabel="Dismiss" onAction={() => setNotice(null)} /> : null}
  </View>;
}
