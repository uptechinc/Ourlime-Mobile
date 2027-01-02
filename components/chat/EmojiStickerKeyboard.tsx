import { useState, useCallback, useMemo, useEffect, useRef, useSyncExternalStore } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
  type ImageSourcePropType,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Modal from '@/components/ui/AppModal';
import Icon from 'react-native-vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStickers } from '@/lib/hooks/useStickers';
import type { Sticker } from '@/lib/types/sticker';
import { getLocalStickerSource, getRandomLocalStickerSource } from '@/assets/images/stickers/stickerMap';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import SwipeDismissSurface from '@/components/ui/SwipeDismissSurface';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type KeyboardTab = 'emojis' | 'stickers';

type EmojiStickerKeyboardProps = {
  visible: boolean;
  /** The tab to open on. Left out: the one used last, emojis at first. */
  initialTab?: KeyboardTab;
  onClose: () => void;
  onEmojiSelect: (emoji: string) => void;
  onStickerSelect: (sticker: Sticker) => void;
  /** Adds a GIFs button. The GIF list is a window of its own, so this picker closes first. */
  onOpenGifs?: () => void;
  onBackspace?: () => void;
  /**
   * The message being written. The picker covers the screen's text box, so it shows the draft (and a send button)
   * above the sheet; tapping the draft closes the picker to go back to typing.
   */
  draft?: EmojiKeyboardDraft;
};

/** A live source of the draft text: the draft row follows it without the caller redrawing. */
export type EmojiKeyboardTextSource = {
  get: () => string;
  subscribe: (listener: () => void) => () => void;
};

export type EmojiKeyboardDraft = {
  /** The draft text, for callers that redraw on each change. Use textSource instead where the caller is heavy. */
  text?: string;
  textSource?: EmojiKeyboardTextSource;
  placeholder: string;
  onSend?: () => void;
  canSend?: boolean;
};

const NO_TEXT_SOURCE: EmojiKeyboardTextSource = { get: () => '', subscribe: () => () => undefined };

/**
 * The draft shown above the picker. With a textSource it alone redraws as emojis are added, not the picker's
 * hundreds of emoji buttons or the screen behind it (in a chat that redraw took seconds on each tap).
 */
function EmojiDraftText({ draft, textColor, placeholderColor }: { draft: EmojiKeyboardDraft; textColor: string; placeholderColor: string }) {
  const source = draft.textSource ?? NO_TEXT_SOURCE;
  const liveText = useSyncExternalStore(source.subscribe, source.get, source.get);
  const text = draft.textSource ? liveText : draft.text ?? '';
  return (
    <Text numberOfLines={3} style={{ fontSize: 15, color: text ? textColor : placeholderColor }}>
      {text || draft.placeholder}
    </Text>
  );
}

// ─── WhatsApp Emoji Catalog ──────────────────────────────────────────────────

export const EMOJI_CATEGORIES: { id: string; name: string; icon: string; emojis: string[] }[] = [
  {
    id: 'frequent',
    name: 'Frequent',
    icon: 'clock',
    emojis: ['😀', '😂', '❤️', '🔥', '👍', '🎉', '😍', '🤔', '😭', '😡', '🙏', '💯', '✨', '🚀', '💪', '😎', '🥳', '🙌', '👀', '🤣', '🤩'],
  },
  {
    id: 'smileys',
    name: 'Smileys',
    icon: 'smile',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '🥹', '😊', '😇', '🙂', '🙃', '😉', '😌', '😍',
      '🥰', '😘', '😗', '😙', '😚', '😋', '😛', '😝', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥸', '🤩',
      '🥳', '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '☹️', '😣', '😖', '😫', '😩', '🥺', '😢', '😭',
      '😤', '😠', '😡', '🤬', '🤯', '😳', '🥵', '🥶', '😱', '😨', '😰', '😥', '😓', '🫣', '🤗', '🫡',
      '🤔', '🫢', '🤭', '🤫', '🤥', '😶', '😶‍🌫️', '😐', '😑', '😬', '🫨', '🫠', '🙄', '😯', '😦', '😧',
      '😮', '😲', '🥱', '😴', '🤤', '😪', '😵', '😵‍💫', '🤐', '🥴', '🤢', '🤮', '🤧', '😷', '🤒', '🤕',
      '🤑', '🤠', '😈', '👿', '👹', '👺', '🤡', '💩', '👻', '💀', '☠️', '👽', '👾', '🤖', '🎃',
    ],
  },
  {
    id: 'people',
    name: 'People',
    icon: 'user',
    emojis: [
      '👋', '🤚', '🖐️', '✋', '🖖', '🫱', '🫲', '🫴', '🫳', '🫵', '👌', '🤌', '🤏', '✌️', '🤞', '🫰',
      '🤟', '🤘', '🤙', '👈', '👉', '👆', '🖕', '👇', '☝️', '👍', '👎', '✊', '👊', '🤛', '🤜', '👏',
      '🙌', '🫶', '👐', '🤲', '🤝', '🙏', '✍️', '💅', '🤳', '💪', '🦾', '🦵', '🦿', '🦶', '👂', '🦻',
      '👃', '🧠', '🫀', '🫁', '🦷', '🦴', '👀', '👁️', '👅', '👄', '🫦',
    ],
  },
  {
    id: 'nature',
    name: 'Nature',
    icon: 'sun',
    emojis: [
      '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐻‍❄️', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵',
      '🙈', '🙉', '🙊', '🐔', '🐧', '🐦', '🐤', '🐣', '🐥', '🦆', '🦅', '🦉', '🦇', '🐺', '🐗', '🐴',
      '🦄', '🐝', '🐛', '🦋', '🐌', '🐞', '🐜', '🪰', '🪲', '🪳', '🦟', '🦗', '🕷️', '🦂', '🐢', '🐍',
      '🦎', '🐙', '🦑', '🦐', '🦞', '🦀', '🐡', '🐠', '🐟', '🐬', '🐳', '🐋', '🦈', '🐊', '🐅', '🐆',
      '🌲', '🌳', '🌴', '🌱', '🌿', '☘️', '🍀', '🎋', '🍃', '🍂', '🍁', '🍄', '🐚', '🪨', '🌾', '💐',
      '🌷', '🌹', '🥀', '🌺', '🌸', '🌼', '🌻',
    ],
  },
  {
    id: 'food',
    name: 'Food',
    icon: 'coffee',
    emojis: [
      '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', '🍈', '🍒', '🍑', '🥭', '🍍', '🥥', '🥝',
      '🍅', '🍆', '🥑', '🥦', '🥬', '🥒', '🌶️', '🫑', '🌽', '🥕', '🧄', '🧅', '🥔', '🍠', '🥐', '🥯',
      '🍞', '🥖', '🥨', '🧀', '🥚', '🍳', '🥞', '🧇', '🥓', '🥩', '🍗', '🍖', '🌭', '🍔', '🍟', '🍕',
      '🥪', '🥙', '🌮', '🌯', '🥗', '🥘', '🍝', '🍜', '🍲', '🍛', '🍣', '🍱', '🥟', '🍤', '🍙', '🍚',
      '🍦', '🍧', '🍨', '🍩', '🍪', '🎂', '🍰', '🧁', '🥧', '🍫', '🍬', '🍭', '🍮', '🍯', '☕', '🍵',
      '🧃', '🥤', '🧋', '🍺', '🍻', '🥂', '🍷', '🥃', '🍸', '🍹', '🍾', '🧊',
    ],
  },
  {
    id: 'activities',
    name: 'Activities',
    icon: 'activity',
    emojis: [
      '⚽', '🏀', '🏈', '⚾', '🥎', '🎾', '🏐', '🏉', '🥏', '🎱', '🏓', '🏸', '🏒', '🏑', '🏏', '🎯',
      '⛳', '🪁', '🏹', '🎣', '🤿', '🥊', '🥋', '🛹', '🛼', '🎿', '🏂', '🏋️', '🚴', '🏆', '🥇', '🥈',
      '🥉', '🏅', '🎖️', '🎫', '🎟️', '🎪', '🎭', '🎨', '🎬', '🎤', '🎧', '🎼', '🎹', '🥁', '🎷', '🎺',
      '🎸', '🎻', '🎲', '♟️', '🎳', '🎮', '🎰', '🧩',
    ],
  },
  {
    id: 'objects',
    name: 'Objects',
    icon: 'package',
    emojis: [
      '📱', '📲', '💻', '⌨️', '🖥️', '🖨️', '🖱️', '🕹️', '🎥', '📸', '📹', '📻', '📺', '⌛', '⏳', '⏰',
      '⏱️', '⏲️', '🕰️', '💡', '🔦', '🕯️', '💸', '💵', '💴', '💶', '💳', '💎', '⚖️', '🛠️', '🔨', '💣',
      '🔪', '🗡️', '⚔️', '🛡️', '🚬', '📦', '📫', '🎁', '🎈', '🎉', '🎊', '🎀', '🏷️', '🔑', '🗝️',
    ],
  },
  {
    id: 'symbols',
    name: 'Symbols',
    icon: 'heart',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❣️', '💕', '💞', '💓', '💗', '💖',
      '💘', '💝', '💟', '❤️‍🔥', '❤️‍🩹', '💯', '💢', '💥', '💫', '💦', '💨', '🕳️', '💬', '👁️‍🗨️', '🗨️', '🗯️',
      '💭', '💤', '🛑', '🚫', '❌', '⭕', '✅', '☑️', '✔️', '➕', '➖', '➗', '🔴', '🟠', '🟡', '🟢',
      '🔵', '🟣', '⬛', '⬜', '🟥', '🟧', '🟨', '🟩', '🟦', '🟪',
    ],
  },
];

export function EmojiStickerKeyboard({
  visible,
  initialTab,
  onClose,
  onEmojiSelect,
  onStickerSelect,
  onOpenGifs,
  onBackspace,
  draft,
}: EmojiStickerKeyboardProps) {
  const insets = useSafeAreaInsets();
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const { colors, isDark } = useAppTheme();
  const [activeTab, setActiveTab] = useState<KeyboardTab>(initialTab ?? 'emojis');
  const [searchQuery, setSearchQuery] = useState('');
  const [stickerIconSource, setStickerIconSource] = useState<ImageSourcePropType>(() => getRandomLocalStickerSource());

  useEffect(() => {
    if (visible) {
      setStickerIconSource((previous) => getRandomLocalStickerSource(previous));
      // Open on the tab the caller asked for (the sticker button asks for Stickers); useState only read it once.
      if (initialTab) setActiveTab(initialTab);
    }
  }, [visible, initialTab]);

  // Sticker pack state
  const [activePackId, setActivePackId] = useState('all');
  const { packs, stickers, recentStickers, loading: stickersLoading, addRecentlyUsed } = useStickers(
    activeTab === 'stickers' ? searchQuery : '',
    activePackId
  );

  // Active Emoji Category
  const [activeEmojiCategory, setActiveEmojiCategory] = useState('frequent');
  // The grid lists every category; a tab scrolls to its section and scrolling highlights the section in view.
  const emojiScrollRef = useRef<ScrollView>(null);
  const sectionOffsetsRef = useRef<{ [categoryId: string]: number }>({});
  const scrollingToCategoryRef = useRef(false);

  const handleSelectEmojiCategory = useCallback((categoryId: string) => {
    setActiveEmojiCategory(categoryId);
    const offset = sectionOffsetsRef.current[categoryId];
    if (offset === undefined) return;
    scrollingToCategoryRef.current = true;
    emojiScrollRef.current?.scrollTo({ y: Math.max(0, offset - 4), animated: true });
    setTimeout(() => { scrollingToCategoryRef.current = false; }, 450);
  }, []);

  const handleEmojiGridScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (scrollingToCategoryRef.current) return;
    const y = event.nativeEvent.contentOffset.y + 24;
    let current = EMOJI_CATEGORIES[0].id;
    for (const category of EMOJI_CATEGORIES) {
      const offset = sectionOffsetsRef.current[category.id];
      if (offset !== undefined && offset <= y) current = category.id;
    }
    setActiveEmojiCategory((previous) => (previous === current ? previous : current));
  }, []);

  const filteredEmojiCategories = useMemo(() => {
    if (!searchQuery.trim() || activeTab !== 'emojis') {
      return EMOJI_CATEGORIES;
    }
    const q = searchQuery.toLowerCase().trim();
    return EMOJI_CATEGORIES.map((cat) => ({
      ...cat,
      emojis: cat.emojis.filter((e) => e.includes(q)),
    })).filter((cat) => cat.emojis.length > 0);
  }, [searchQuery, activeTab]);

  const handleSelectSticker = useCallback(
    (sticker: Sticker) => {
      void addRecentlyUsed(sticker.id);
      onStickerSelect(sticker);
      onClose();
    },
    [addRecentlyUsed, onStickerSelect, onClose]
  );

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="none"
      transparent
      presentationStyle="overFullScreen"
      onRequestClose={onClose}
    >
      {/* Lifts the sheet above the software keyboard while the search box is focused (Modals don't resize on Android). */}
      <KeyboardSafeView
        onKeyboardChange={setIsKeyboardOpen}
        style={{ flex: 1, paddingTop: isKeyboardOpen ? insets.top : 0, backgroundColor: colors.modalScrim }}
      >
      {/* Backdrop (the scrim colour is on the wrapper, so it also covers the status bar area while lifted) */}
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close emoji and sticker picker" />

      {draft ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: 10,
            paddingHorizontal: 14,
            paddingVertical: 10,
            backgroundColor: colors.surface,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}
        >
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Edit your message with the keyboard"
            style={{
              flex: 1,
              minHeight: 40,
              justifyContent: 'center',
              borderRadius: 20,
              paddingHorizontal: 14,
              paddingVertical: 8,
              backgroundColor: isDark ? colors.control : '#f1f5f9',
            }}
          >
            <EmojiDraftText draft={draft} textColor={colors.text} placeholderColor={colors.mutedText} />
          </Pressable>
          {draft.onSend ? (
            <TouchableOpacity
              onPress={() => {
                draft.onSend?.();
                onClose();
              }}
              disabled={!draft.canSend}
              accessibilityRole="button"
              accessibilityLabel="Send"
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: draft.canSend ? '#10b981' : colors.border,
              }}
            >
              <Icon name="send" size={17} color="#ffffff" />
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {/* WhatsApp Keyboard Sheet Container */}
      <SwipeDismissSurface
        visible={visible}
        onDismiss={onClose}
        handleColor={isDark ? '#475569' : '#cbd5e1'}
        accessibilityLabel="Swipe down to close emoji and sticker picker"
        style={{
          backgroundColor: colors.surface,
          // Squared off under the draft bar, which then forms the top of the panel.
          borderTopLeftRadius: draft ? 0 : 20,
          borderTopRightRadius: draft ? 0 : 20,
          // Explicit values in both states (Reanimated doesn't reset a removed prop). Keyboard open: the bottom inset
          // is under the keyboard, and the sheet may shrink to fit the space above it.
          height: isKeyboardOpen ? 380 : 380 + insets.bottom,
          minHeight: 0,
          flexShrink: isKeyboardOpen ? 1 : 0,
          paddingBottom: isKeyboardOpen ? 0 : insets.bottom,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: isDark ? 0.35 : 0.12,
          shadowRadius: 16,
          elevation: 12,
        }}
      >
        {/* Top Header & Search Bar */}
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 14,
          paddingTop: 10,
          paddingBottom: 8,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          gap: 10,
        }}>
          {/* Search Box */}
          <View style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: isDark ? colors.control : '#f1f5f9',
            borderRadius: 20,
            paddingHorizontal: 12,
            paddingVertical: 6,
          }}>
            <Icon name="search" size={15} color={colors.mutedText} style={{ marginRight: 8 }} />
            <TextInput
              style={{ flex: 1, fontSize: 14, color: colors.text, padding: 0 }}
              placeholder={activeTab === 'emojis' ? 'Search emojis...' : 'Search stickers...'}
              placeholderTextColor={colors.mutedText}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearchQuery('')}>
                <Icon name="x-circle" size={15} color={colors.mutedText} />
              </TouchableOpacity>
            )}
          </View>

          {/* Close button */}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close emoji and sticker picker" onPress={onClose} style={{ padding: 4 }}>
            <Icon name="chevron-down" size={22} color={colors.icon} />
          </TouchableOpacity>
        </View>

        {/* EMOJIS TAB CONTENT */}
        {activeTab === 'emojis' && (
          <View style={{ flex: 1 }}>
            {/* Category Pill Bar */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ maxHeight: 42, borderBottomWidth: 1, borderBottomColor: colors.border }}
              contentContainerStyle={{ paddingHorizontal: 10, alignItems: 'center', gap: 4 }}
            >
              {EMOJI_CATEGORIES.map((cat) => {
                const isActive = activeEmojiCategory === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    onPress={() => handleSelectEmojiCategory(cat.id)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={cat.name}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 14,
                      backgroundColor: isActive ? (isDark ? colors.successSurface : '#dcfce7') : 'transparent',
                    }}
                  >
                    <Icon name={cat.icon} size={16} color={isActive ? colors.accent : colors.mutedText} />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Emoji Grid Stream */}
            <ScrollView
              ref={emojiScrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 8, paddingBottom: 16 }}
              showsVerticalScrollIndicator={false}
              onScroll={handleEmojiGridScroll}
              scrollEventThrottle={32}
            >
              {filteredEmojiCategories
                .map((cat) => (
                  <View
                    key={cat.id}
                    style={{ marginBottom: 12 }}
                    onLayout={(event) => { sectionOffsetsRef.current[cat.id] = event.nativeEvent.layout.y; }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: colors.mutedText, letterSpacing: 0.8, marginBottom: 6, paddingHorizontal: 4 }}>
                      {cat.name.toUpperCase()}
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                      {cat.emojis.map((emoji, index) => (
                        <TouchableOpacity
                          key={`${cat.id}-${index}-${emoji}`}
                          onPress={() => onEmojiSelect(emoji)}
                          style={{
                            width: '14.28%',
                            aspectRatio: 1,
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 8,
                          }}
                          activeOpacity={0.6}
                        >
                          <Text style={{ fontSize: 26 }}>{emoji}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                ))}
            </ScrollView>
          </View>
        )}

        {/* STICKERS TAB CONTENT */}
        {activeTab === 'stickers' && (
          <View style={{ flex: 1 }}>
            {/* Pack Tabs Bar */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ maxHeight: 42, borderBottomWidth: 1, borderBottomColor: colors.border }}
              contentContainerStyle={{ paddingHorizontal: 10, alignItems: 'center', gap: 6 }}
            >
              <TouchableOpacity
                onPress={() => setActivePackId('all')}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 5,
                  borderRadius: 14,
                  backgroundColor: activePackId === 'all' ? colors.accent : (isDark ? colors.control : '#f1f5f9'),
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: activePackId === 'all' ? colors.onAccent : colors.secondaryText }}>
                  All
                </Text>
              </TouchableOpacity>

              {packs.map((pack) => {
                const packIconSource = getLocalStickerSource(pack.icon) ?? (pack.icon ? { uri: pack.icon } : null);
                const isActive = activePackId === pack.id;
                return (
                  <TouchableOpacity
                    key={pack.id}
                    onPress={() => setActivePackId(pack.id)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 5,
                      borderRadius: 14,
                      backgroundColor: isActive ? colors.accent : (isDark ? colors.control : '#f1f5f9'),
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    {packIconSource ? (
                      <Image source={packIconSource} style={{ width: 16, height: 16, borderRadius: 3 }} resizeMode="contain" />
                    ) : null}
                    <Text style={{ fontSize: 12, fontWeight: '700', color: isActive ? colors.onAccent : colors.secondaryText }}>
                      {pack.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Sticker Grid */}
            {stickersLoading ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="small" color={colors.accent} />
              </View>
            ) : (
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 8, paddingBottom: 16 }}
                showsVerticalScrollIndicator={false}
              >
                {recentStickers.length > 0 && !searchQuery && activePackId === 'all' && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: colors.mutedText, letterSpacing: 0.8, marginBottom: 6, paddingHorizontal: 4 }}>
                      RECENT STICKERS
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                      {recentStickers.map((stk) => (
                        <KeyboardStickerTile
                          key={`recent-${stk.id}`}
                          sticker={stk}
                          onSelect={handleSelectSticker}
                          tileBackground={isDark ? colors.control : '#f8fafc'}
                          borderColor={isDark ? colors.border : undefined}
                        />
                      ))}
                    </View>
                  </View>
                )}

                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  {stickers.map((stk) => (
                    <KeyboardStickerTile
                      key={stk.id}
                      sticker={stk}
                      onSelect={handleSelectSticker}
                      tileBackground={isDark ? colors.control : '#f8fafc'}
                      borderColor={isDark ? colors.border : undefined}
                    />
                  ))}
                </View>
              </ScrollView>
            )}
          </View>
        )}

        {/* Bottom WhatsApp Mode Switcher Bar (Emojis | Stickers | Backspace) */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-around',
            backgroundColor: colors.surface,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            paddingVertical: 8,
            paddingHorizontal: 16,
          }}
        >
          {/* Emojis Mode Button */}
          <TouchableOpacity
            onPress={() => setActiveTab('emojis')}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 20,
              paddingVertical: 6,
              borderRadius: 18,
              backgroundColor: activeTab === 'emojis' ? (isDark ? colors.successSurface : '#dcfce7') : 'transparent',
              gap: 6,
            }}
          >
            <Icon name="smile" size={20} color={activeTab === 'emojis' ? colors.accent : colors.mutedText} />
            <Text style={{ fontSize: 13, fontWeight: activeTab === 'emojis' ? '700' : '500', color: activeTab === 'emojis' ? colors.accent : colors.mutedText }}>
              Emojis
            </Text>
          </TouchableOpacity>

          {/* Stickers Mode Button with Random Sticker Icon */}
          <TouchableOpacity
            onPress={() => setActiveTab('stickers')}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 18,
              paddingVertical: 5,
              borderRadius: 18,
              backgroundColor: activeTab === 'stickers' ? (isDark ? colors.successSurface : '#dcfce7') : 'transparent',
              gap: 6,
            }}
          >
            <Image
              source={stickerIconSource}
              style={{ width: 22, height: 22, borderRadius: 4 }}
              resizeMode="contain"
            />
            <Text style={{ fontSize: 13, fontWeight: activeTab === 'stickers' ? '700' : '500', color: activeTab === 'stickers' ? colors.accent : colors.mutedText }}>
              Stickers
            </Text>
          </TouchableOpacity>

          {onOpenGifs ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Send a GIF"
              onPress={() => { onClose(); afterModalClose(onOpenGifs); }}
              style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 18, gap: 6 }}
            >
              <Icon name="film" size={20} color={colors.mutedText} />
              <Text style={{ fontSize: 13, fontWeight: '500', color: colors.mutedText }}>GIFs</Text>
            </TouchableOpacity>
          ) : null}

          {/* Backspace Button */}
          {onBackspace && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete last character" onPress={onBackspace} style={{ padding: 8 }}>
              <Icon name="delete" size={20} color={colors.icon} />
            </TouchableOpacity>
          )}
        </View>
      </SwipeDismissSurface>
      </KeyboardSafeView>
    </Modal>
  );
}

function KeyboardStickerTile({
  sticker,
  onSelect,
  tileBackground,
  borderColor,
}: {
  sticker: Sticker;
  onSelect: (stk: Sticker) => void;
  tileBackground: string;
  borderColor?: string;
}) {
  const [errored, setErrored] = useState(false);
  const localSource = getLocalStickerSource(sticker.imageUrl);
  const imageSource = localSource ?? { uri: sticker.imageUrl };

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`Send sticker ${sticker.name}`}
      onPress={() => onSelect(sticker)}
      style={{
        width: '23%',
        aspectRatio: 1,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 12,
        backgroundColor: tileBackground,
        borderWidth: borderColor ? 1 : 0,
        borderColor: borderColor ?? 'transparent',
        margin: '1%',
        padding: 4,
      }}
      activeOpacity={0.7}
    >
      {errored ? (
        <Text style={{ fontSize: 26 }}>🎨</Text>
      ) : (
        <Image
          source={imageSource}
          style={{ width: '100%', height: '100%' }}
          resizeMode="contain"
          onError={() => setErrored(true)}
        />
      )}
    </TouchableOpacity>
  );
}
