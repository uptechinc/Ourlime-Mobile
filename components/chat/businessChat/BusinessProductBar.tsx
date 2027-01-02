import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { ChevronRight, Package } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { describeBusinessProduct, type BusinessProduct } from '@/lib/messaging/businessChats';

/** The listing this chat is about. Tap to open it. */
export default function BusinessProductBar({ product }: { product: BusinessProduct }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [failedImage, setFailedImage] = useState('');
  const details = describeBusinessProduct(product);
  const canOpen = product.productId !== 'general';
  return (
    <Pressable
      accessibilityRole={canOpen ? 'button' : 'text'}
      accessibilityLabel={[product.productTitle, details].filter(Boolean).join(', ')}
      accessibilityHint={canOpen ? 'Opens the listing' : undefined}
      disabled={!canOpen}
      onPress={() => router.push(`/market/${encodeURIComponent(product.productId)}` as Href)}
      style={[styles.bar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}
    >
      <View style={[styles.image, { backgroundColor: colors.control }]}>
        {/* The listing's picture can be missing or deleted. */}
        {product.productImage && failedImage !== product.productImage
          ? <Image source={{ uri: product.productImage }} onError={() => setFailedImage(product.productImage)} style={styles.image} resizeMode="cover" />
          : <Package size={22} color={colors.mutedText} />}
      </View>
      <View style={styles.copy}>
        <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>{product.productTitle}</Text>
        {details ? <Text numberOfLines={1} style={[styles.details, { color: colors.secondaryText }]}>{details}</Text> : null}
      </View>
      {canOpen ? <ChevronRight size={18} color={colors.mutedText} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1 },
  image: { width: 48, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 15, fontWeight: '700' },
  details: { fontSize: 13 },
});
