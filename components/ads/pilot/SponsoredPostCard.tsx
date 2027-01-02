import { useState, type ReactNode } from 'react';
import { Pressable, Text, TouchableOpacity, View } from 'react-native';
import Modal from '@/components/ui/AppModal';
import { Image } from 'expo-image';
import { useRouter, type Href } from 'expo-router';
import { EyeOff, Flag, Info, Megaphone, MoreHorizontal } from 'lucide-react-native';
import ReportPostModal from '@/components/home/MiddleSection/MiddleSectionComponent/PostCardSection/ReportPostModal';
import { adPilotService, type SponsoredPost } from '@/lib/services/AdPilotService';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { SHEET_COLUMN } from '@/lib/helpers/responsiveLayout';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type SponsoredPostCardProps = {
  post: SponsoredPost;
  onHidden?: (campaignId: string) => void;
};

/**
 * A paid placement in the home feed (website: components/ads/pilot/SponsoredPostCard.tsx). Always labelled Sponsored
 * with the business name; members can hide it, report it or see why it was shown. Impressions are recorded by the
 * feed's viewability tracking (half on screen for a second), clicks here.
 */
export default function SponsoredPostCard({ post, onHidden }: SponsoredPostCardProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isWhyOpen, setIsWhyOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isHidden, setIsHidden] = useState(false);
  const [hideError, setHideError] = useState('');

  const handleOpen = (): void => {
    void adPilotService.recordEvent('click', post);
    router.push(post.destination as Href);
  };

  const handleHide = async (): Promise<void> => {
    setIsMenuOpen(false);
    setHideError('');
    try {
      await adPilotService.hide(post.campaignId);
      setIsHidden(true);
      onHidden?.(post.campaignId);
    } catch (error) {
      console.warn('[SponsoredPostCard.handleHide] Error:', error instanceof Error ? error.message : 'unavailable');
      setHideError('Could not hide this ad. Try again.');
    }
  };

  if (isHidden) {
    return (
      <View style={{ marginHorizontal: 16, marginBottom: 14, padding: 16, borderRadius: 20, backgroundColor: colors.control, borderWidth: 1, borderColor: colors.border }}>
        <Text style={{ fontSize: 14, color: colors.secondaryText }}>Ad hidden. You won&apos;t see this ad again.</Text>
      </View>
    );
  }

  const menuItem = (label: string, icon: ReactNode, onPress: () => void) => (
    <TouchableOpacity accessibilityRole="menuitem" onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 18 }}>
      {icon}
      <Text style={{ fontSize: 15, color: colors.text }}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View
      accessibilityLabel={`Sponsored post by ${post.businessName}`}
      style={{ marginHorizontal: 16, marginBottom: 14, padding: 16, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.warningBorder }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.warningSurface }}>
          <Megaphone size={20} color={colors.warningText} />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{post.businessName}</Text>
          <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: colors.warningText }}>SPONSORED</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Ad options" onPress={() => setIsMenuOpen(true)} hitSlop={10} style={{ padding: 6 }}>
          <MoreHorizontal size={20} color={colors.icon} />
        </TouchableOpacity>
      </View>

      {isWhyOpen ? (
        <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: colors.control }}>
          <Text style={{ fontSize: 13, lineHeight: 19, color: colors.secondaryText }}>
            {post.businessName} paid to show this post in Ourlime&apos;s home feed. It is shown to adult members in general, not chosen from your posts, groups or Communities.
          </Text>
          <TouchableOpacity onPress={() => setIsWhyOpen(false)} style={{ marginTop: 6 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.accentText }}>Got it</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {hideError ? <Text accessibilityRole="alert" style={{ marginTop: 10, fontSize: 13, color: colors.destructiveText }}>{hideError}</Text> : null}

      <Text style={{ marginTop: 14, fontSize: 17, fontWeight: '800', color: colors.text }}>{post.headline}</Text>
      {post.body ? <Text style={{ marginTop: 4, fontSize: 14, lineHeight: 20, color: colors.secondaryText }}>{post.body}</Text> : null}
      {post.imageUrl ? (
        <Pressable onPress={handleOpen} accessibilityRole="link" accessibilityLabel={post.imageAlt}>
          <Image source={{ uri: post.imageUrl }} accessibilityLabel={post.imageAlt} contentFit="cover" style={{ marginTop: 12, width: '100%', aspectRatio: 4 / 3, borderRadius: 14, backgroundColor: colors.control }} />
        </Pressable>
      ) : null}
      <View style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 12, color: colors.mutedText }}>Paid placement</Text>
        <TouchableOpacity accessibilityRole="link" onPress={handleOpen} style={{ borderRadius: 12, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: colors.accent }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.onAccent }}>{post.callToAction}</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={isMenuOpen} transparent animationType="fade" onRequestClose={() => setIsMenuOpen(false)}>
        <Pressable style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.modalScrim }} onPress={() => setIsMenuOpen(false)}>
          <Pressable style={{ backgroundColor: colors.surface, ...SHEET_COLUMN, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 8, paddingBottom: 32 }}>
            <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 8 }} />
            {menuItem('Hide ad', <EyeOff size={20} color={colors.icon} />, () => void handleHide())}
            {menuItem('Report ad', <Flag size={20} color={colors.icon} />, () => { setIsMenuOpen(false); afterModalClose(() => setIsReportOpen(true)); })}
            {menuItem('Why am I seeing this?', <Info size={20} color={colors.icon} />, () => { setIsMenuOpen(false); setIsWhyOpen(true); })}
          </Pressable>
        </Pressable>
      </Modal>

      {isReportOpen ? (
        <ReportPostModal
          visible={isReportOpen}
          onClose={() => setIsReportOpen(false)}
          target={{ contentType: 'advertisement', targetId: post.campaignId, routePath: '/', previewText: `${post.businessName}: ${post.headline}`, label: 'Ad' }}
        />
      ) : null}
    </View>
  );
}
