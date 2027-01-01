import { useMemo } from 'react';
import { Image, Pressable, Share, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { ImageIcon, MapPin, Plus, Share2, ShoppingBag, Star, Truck } from 'lucide-react-native';
import { deepLinkService } from '@/lib/services/DeepLinkService';
import SaveButton from '@/components/ui/SaveButton';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import type { MarketProduct } from '@/lib/types/reliability';
import { formatMarketPrice } from '@/lib/utils/formatMarketPrice';
import { useContentWidth } from '@/lib/hooks/useContentWidth';
import { getMarketColumns, MARKET_CARD_SIZES } from '@/lib/helpers/responsiveLayout';

type MarketProductCardProps = {
  product: MarketProduct;
  onOpen: (product: MarketProduct) => void;
  onQuickAdd: (product: MarketProduct) => void;
  /** Web viewMode: 'grid' tiles two per row, 'list' is a full-width row. */
  layout?: 'grid' | 'list';
  /** Units already in the cart: the quick-add button shows "+" with the count, since tapping again adds one more. */
  quantityInCart?: number;
};

function priceLabel(product: MarketProduct): string {
  const available = product.variants.filter((variant) => variant.available);
  if (!available.length) return 'Price unavailable';
  const currencies = [...new Set(available.map((variant) => variant.currency))];
  if (currencies.length !== 1) return 'Multiple currencies';
  const minimum = Math.min(...available.map((variant) => variant.price));
  const prefix = available.some((variant) => variant.price !== minimum) ? 'From ' : '';
  return `${prefix}${formatMarketPrice(currencies[0], minimum)}`;
}

export default function MarketProductCard({ product, onOpen, onQuickAdd, layout = 'grid', quantityInCart = 0 }: MarketProductCardProps) {
  const { colors } = useAppTheme();
  const columns = getMarketColumns(useContentWidth());
  const styles = useMemo(() => createStyles(colors, columns), [colors, columns]);
  const handleQuickAdd = (event: GestureResponderEvent) => { event.stopPropagation(); onQuickAdd(product); };
  // Web MarketProductCard share button: the listing's ourlime.com link.
  const handleShare = (event: GestureResponderEvent) => {
    event.stopPropagation();
    void Share.share({ message: `${product.title}
${deepLinkService.getMarketProductShareUrl(product.id)}` }).catch((error: unknown) => {
      console.warn('[MarketProductCard.handleShare] Error:', error instanceof Error ? error.message : error);
    });
  };
  const condition = product.condition?.replace('_', ' ');
  const isList = layout === 'list';
  return <Pressable accessibilityRole="button" accessibilityLabel={`View ${product.title}`} onPress={() => onOpen(product)} style={isList ? styles.listCard : styles.card} android_ripple={{ color: colors.control }}>
    <View style={isList ? styles.listImageFrame : styles.imageFrame}>
      {product.images[0] ? <Image source={{ uri: product.images[0] }} resizeMode="cover" style={styles.image} /> : <View style={styles.imageFallback}><ImageIcon color={colors.mutedText} size={28} /><Text style={styles.fallbackText}>Image unavailable</Text></View>}
      <SaveButton target={{ type: 'market_product', itemId: product.id, snapshot: { title: product.title, thumbnail: product.images[0] ?? null, authorId: product.sellerId || null, subtitle: product.sellerName || null } }} variant="overlay" iconSize={19} style={styles.favoriteButton} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Share ${product.title}`} onPress={handleShare} hitSlop={8} style={[styles.favoriteButton, styles.shareButton]}>
        <Share2 size={17} color={colors.text} />
      </Pressable>
      {product.isOnSale ? <View style={styles.saleBadge}><Text style={styles.saleText}>SALE</Text></View> : null}
      {!product.available ? <View style={styles.unavailableBadge}><Text style={styles.unavailableText}>Unavailable</Text></View> : null}
    </View>
    <View style={isList ? styles.listBody : styles.body}>
      <Text numberOfLines={1} style={styles.category}>{product.category || 'Marketplace'}</Text>
      <Text numberOfLines={2} style={styles.title}>{product.title}</Text>
      {product.rating !== null ? <View style={styles.metadataRow}><Star size={13} color="#f59e0b" fill="#f59e0b" /><Text style={styles.metadataText}>{product.rating.toFixed(1)}{product.ratingCount ? ` (${product.ratingCount})` : ''}</Text></View> : <Text style={styles.metadataText}>No ratings yet</Text>}
      <Text numberOfLines={1} style={styles.seller}>{product.sellerName}</Text>
      <View style={styles.fulfilmentRow}>
        {product.deliveryAvailable ? <Truck size={14} color={colors.accentText} /> : null}
        {product.pickupAvailable ? <MapPin size={14} color={colors.accentText} /> : null}
        {condition ? <Text numberOfLines={1} style={styles.condition}>{condition}</Text> : null}
      </View>
      <View style={styles.footer}>
        <View style={{ flex: 1 }}><Text style={styles.price}>{priceLabel(product)}</Text>{product.isOnSale && product.originalPrice !== null ? <Text style={styles.originalPrice}>{product.originalPrice.toFixed(2)}</Text> : null}</View>
        <Pressable accessibilityRole="button" accessibilityLabel={quantityInCart ? `${quantityInCart} ${product.title} in your cart. Add one more` : `Add ${product.title} to cart`} accessibilityState={{ disabled: !product.available }} disabled={!product.available} onPress={handleQuickAdd} hitSlop={4} style={[styles.cartButton, !product.available && styles.disabled]}>
          {quantityInCart > 0 ? <><Plus size={20} color="#ffffff" strokeWidth={2.6} /><View style={styles.inCartCount}><Text style={styles.inCartCountText}>{quantityInCart > 99 ? '99+' : quantityInCart}</Text></View></> : <ShoppingBag size={18} color="#ffffff" />}
        </Pressable>
      </View>
    </View>
  </Pressable>;
}

const createStyles = (colors: AppThemeColors, columns: 2 | 3 | 4) => StyleSheet.create({
  card: { ...MARKET_CARD_SIZES[columns], flexGrow: 1, minWidth: 130, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  pressed: { opacity: 0.82 },
  imageFrame: { height: 158, backgroundColor: colors.control },
  listCard: { width: '100%', flexDirection: 'row', borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  listImageFrame: { width: 132, minHeight: 150, backgroundColor: colors.control },
  listBody: { flex: 1, padding: 11, gap: 5 },
  image: { width: '100%', height: '100%' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  fallbackText: { color: colors.mutedText, fontSize: 11 },
  shareButton: { top: 55 },
  favoriteButton: { position: 'absolute', right: 9, top: 9, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border },
  saleBadge: { position: 'absolute', left: 9, top: 9, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: '#dc2626' },
  saleText: { color: '#ffffff', fontSize: 10, fontWeight: '900' },
  unavailableBadge: { position: 'absolute', left: 9, bottom: 9, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.elevated },
  unavailableText: { color: colors.mutedText, fontSize: 10, fontWeight: '800' },
  body: { padding: 11, gap: 5 },
  category: { color: colors.accentText, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  title: { minHeight: 38, color: colors.text, fontSize: 14, fontWeight: '800', lineHeight: 19 },
  metadataRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metadataText: { color: colors.mutedText, fontSize: 11 },
  seller: { color: colors.secondaryText, fontSize: 11 },
  fulfilmentRow: { minHeight: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  condition: { flex: 1, color: colors.mutedText, fontSize: 10, textTransform: 'capitalize' },
  footer: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 8 },
  price: { color: colors.text, fontSize: 13, fontWeight: '900' },
  originalPrice: { color: colors.mutedText, fontSize: 10, textDecorationLine: 'line-through' },
  cartButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.accent },
  inCartCount: { position: 'absolute', right: -6, top: -6, minWidth: 18, height: 18, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 9, borderWidth: 1.5, borderColor: colors.surface, backgroundColor: colors.accentText },
  inCartCountText: { color: colors.surface, fontSize: 10, fontWeight: '900' },
  disabled: { backgroundColor: colors.disabled },
});
