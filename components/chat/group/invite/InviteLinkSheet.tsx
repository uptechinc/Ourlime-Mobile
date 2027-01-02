import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Clipboard, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Copy, QrCode as QrCodeIcon, RotateCcw, Share2 } from 'lucide-react-native';
import type Svg from 'react-native-svg';
import { toast } from 'sonner-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import QrCode from '@/components/ui/QrCode';
import { OURLIME_SITE_URL } from '@/lib/constants/site';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { shareQrCode } from '@/lib/utils/shareQrCode';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';

type InviteLinkSheetProps = {
  visible: boolean;
  communityId: string;
  /** '' for the Community's own link. */
  chatId?: string;
  /** The chat's or Community's name, for the shared text. */
  name: string;
  /** Admins only: the others can share the link, not replace it. */
  canReset?: boolean;
  /** The Community's name when the link lets in only people who are in it already. */
  onlyForCommunity?: string;
  onClose: () => void;
};

export default function InviteLinkSheet(props: InviteLinkSheetProps) {
  return props.visible ? <InviteLinkContent {...props} /> : null;
}

function InviteLinkContent({ communityId, chatId = '', name, canReset = true, onlyForCommunity, onClose }: InviteLinkSheetProps) {
  const { colors } = useAppTheme();
  const [link, setLink] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAsking, setIsAsking] = useState(false);
  const [isSavingCode, setIsSavingCode] = useState(false);
  const codeRef = useRef<Svg>(null);

  const load = useCallback(async (isReset: boolean): Promise<void> => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const invite = isReset
        ? await groupChatService.call<'reset_invite'>({ action: 'reset_invite', communityId, chatId })
        : await groupChatService.call<'get_invite'>({ action: 'get_invite', communityId, chatId });
      setLink(`${OURLIME_SITE_URL}${invite.path}`);
    } catch (error: unknown) {
      setErrorMessage(groupChatErrorMessage(error, isReset ? 'Could not reset the link. The old one still works.' : 'Could not get the invite link.'));
    }
    setIsLoading(false);
  }, [chatId, communityId]);
  useEffect(() => { void load(false); }, [load]);

  const copy = (): void => {
    Clipboard.setString(link);
    toast.success('Link copied');
  };
  const share = (): void => {
    void Share.share({ message: `Join ${name} on Ourlime: ${link}` }).catch(() => undefined);
  };

  const saveCode = async (): Promise<void> => {
    if (!codeRef.current) return;
    setIsSavingCode(true);
    try {
      await shareQrCode(codeRef.current);
    } catch (error: unknown) {
      console.error('[InviteLinkSheet.saveCode] Error:', error);
      toast.error('The QR code could not be saved.');
    }
    setIsSavingCode(false);
  };

  return (
    <PickerSheet visible title="Invite link" onClose={onClose}>
      <ScrollView style={styles.scroll}>
        <Text style={[styles.note, { color: colors.mutedText }]}>
          {onlyForCommunity ? `People in ${onlyForCommunity} can join this group with this link or code.` : chatId ? `Anyone with this link or code can join this group${communityId ? ' and its Community' : ''}.` : 'Anyone with this link or code can join the Community and its groups.'}
        </Text>
        {link ? (
          <View style={[styles.code, { opacity: isLoading ? 0.4 : 1 }]}>
            <QrCode svgRef={codeRef} value={link} size={200} accessibilityLabel={`QR code to join ${name}`} />
            <Text selectable numberOfLines={2} accessibilityLabel={`Invite link, ${link}`} style={[styles.link, { color: colors.mutedText }]}>{link}</Text>
          </View>
        ) : isLoading ? <ActivityIndicator accessibilityLabel="Getting the invite link" color={colors.accent} style={styles.loading} /> : null}
        {errorMessage ? <Text accessibilityRole="alert" style={[styles.note, { color: colors.destructiveText }]}>{errorMessage}</Text> : null}
        {link ? <PickerRow role="button" label="Copy link" leading={<Copy size={20} color={colors.icon} />} isDisabled={isLoading} onPress={copy} /> : null}
        {link ? <PickerRow role="button" label="Share link" leading={<Share2 size={20} color={colors.icon} />} isDisabled={isLoading} onPress={share} /> : null}
        {link ? <PickerRow role="button" label="Save QR code" detail="As a picture, for a poster" leading={isSavingCode ? <ActivityIndicator color={colors.accent} /> : <QrCodeIcon size={20} color={colors.icon} />} isDisabled={isLoading || isSavingCode} onPress={() => void saveCode()} /> : null}
        {link && canReset ? <PickerRow role="button" label="Reset link" detail="This link and code stop working" leading={<RotateCcw size={20} color={colors.icon} />} isDisabled={isLoading} onPress={() => setIsAsking(true)} /> : null}
        {!link && errorMessage ? <PickerRow role="button" label="Try again" leading={<RotateCcw size={20} color={colors.icon} />} isDisabled={isLoading} onPress={() => void load(false)} /> : null}
      </ScrollView>
      <CustomModal
        visible={isAsking}
        type="warning"
        title="Reset the invite link?"
        message="The link and code you shared before stop working. People who already joined stay."
        confirmText="Reset"
        cancelText="Cancel"
        onConfirm={() => { setIsAsking(false); void load(true); }}
        onClose={() => setIsAsking(false)}
      />
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  note: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 14, lineHeight: 20 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  code: { alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  link: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
  loading: { paddingVertical: 24 },
});
