import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FileCheck2 } from 'lucide-react-native';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import { eHubSellerService } from '@/lib/services/EHubSellerService';
import type { EHubPublicCredential } from '@/lib/types/ehubSeller';

function formatDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/**
 * The website's public credential checks for a provider profile: each label says exactly what Ourlime checked and
 * when, with its scope. Renders nothing without checks. Never "verified business" and never a guarantee.
 */
export function EHubCredentialBadges({ credentials }: { credentials: EHubPublicCredential[] }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (credentials.length === 0) return null;
  return <View style={styles.card} accessibilityLabel="Documents checked by Ourlime">
    <Text accessibilityRole="header" style={styles.title}>Documents checked by Ourlime</Text>
    {credentials.map((credential) => <View key={credential.type} style={styles.row}>
      <FileCheck2 size={18} color={colors.accentText} />
      <View style={styles.flex}>
        <Text style={styles.label}>{credential.label}</Text>
        <Text style={styles.scope}>{credential.scope}</Text>
        {credential.expiresAt ? <Text style={styles.scope}>Shown until {formatDate(credential.expiresAt)}</Text> : null}
      </View>
    </View>)}
  </View>;
}

/**
 * Loads one business's public checks and shows them. Renders nothing while EHUB_ORG_CREDENTIALS is off, while
 * loading, on error (a profile never fails because of this optional section) or when there are none.
 */
export function EHubCredentialBadgesForBusiness({ businessId }: { businessId: string }) {
  const { features } = useEHubFeatures();
  const [credentials, setCredentials] = useState<EHubPublicCredential[]>([]);
  useEffect(() => {
    if (!features.organisationCredentials || !businessId) return undefined;
    let active = true;
    eHubSellerService.listPublicCredentials(businessId)
      .then((result) => { if (active) setCredentials(result); })
      .catch((error: unknown) => console.error('[EHubCredentialBadgesForBusiness] Error:', error instanceof Error ? error.message : 'Unknown error'));
    return () => { active = false; };
  }, [businessId, features.organisationCredentials]);
  if (!features.organisationCredentials) return null;
  return <EHubCredentialBadges credentials={credentials} />;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 14, gap: 10, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 15, fontWeight: '900' },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  label: { color: colors.text, fontSize: 14, fontWeight: '800' },
  scope: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
});
