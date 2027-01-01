import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, FlatList, Keyboard, Linking, Pressable, StatusBar, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent, type ViewToken } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import SwipeDismissSurface from '@/components/ui/SwipeDismissSurface';
import { callStatus, gridColumns, tileHeight } from '@/lib/calls/groupCallRules';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { groupCallService } from '@/lib/services/GroupCallService';
import { useCallStore } from '@/lib/store/useCallStore';
import { useGroupCallStore } from '@/lib/store/useGroupCallStore';
import type { GroupCallPerson, GroupCallRequest, GroupCallSnapshot } from '@/lib/types/groupCall';
import { CALL_PANEL, CALL_SUBTLE_TEXT, CallDuration, RoundButton } from './CallControls';
import GroupCallTile from './GroupCallTile';

const GAP = 8;
const LOWEST_TILE = 132;
const NOTICE_MS = 7_000;
const VIEWABILITY = { itemVisiblePercentThreshold: 10 } as const;

const minimize = (): void => groupCallService.setMinimized(true);
const leave = (): void => void groupCallService.leave();
const openSettings = (): void => void Linking.openSettings().catch(() => undefined);

/** The group call this phone is in, over every screen: full, or a small button while the person uses the app. */
export default function GroupCallOverlay() {
  const { call, snapshot, isMinimized } = useGroupCallStore();
  // A call between two people rings over it, and has the screen to itself until it is answered or declined.
  const isOtherCallOpen = useCallStore((state) => state.session !== null);
  if (!call) return null;
  if (isMinimized || isOtherCallOpen) return <MinimizedCall call={call} snapshot={snapshot} />;
  return <CallScreen call={call} snapshot={snapshot} />;
}

type CallViewProps = { call: GroupCallRequest; snapshot: GroupCallSnapshot };

function MinimizedCall({ call, snapshot }: CallViewProps) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open the call in ${call.name}, ${callStatus(snapshot)}`} onPress={() => groupCallService.setMinimized(false)} style={[styles.minimized, { backgroundColor: colors.accent }]}>
      <Ionicons name={call.isVideo ? 'videocam' : 'call'} size={18} color={colors.onAccent} />
      <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.onAccent, fontWeight: '800' }}>{call.name}</Text>
      {snapshot.isMuted ? <Ionicons name="mic-off" size={16} color={colors.onAccent} /> : null}
    </Pressable>
  );
}

function CallScreen({ call, snapshot }: CallViewProps) {
  const { phase, people, startedAt, notice, isMuted, isCameraOn, isSpeakerOn, isBusy } = snapshot;
  const hasFailed = phase === 'failed';
  const isReady = phase === 'in_call' || phase === 'reconnecting';
  // Someone who joined without a microphone is as silent as someone who muted it.
  const isSilent = isMuted || people.some((person) => person.isMe && person.isMuted);

  useEffect(() => { Keyboard.dismiss(); }, []);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (hasFailed) leave();
      else minimize();
      return true;
    });
    return () => subscription.remove();
  }, [hasFailed]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => groupCallService.closeNotice(), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <View accessibilityViewIsModal style={StyleSheet.absoluteFill}>
      <StatusBar barStyle="light-content" backgroundColor="#0b141a" />
      <SwipeDismissSurface visible isFullBleed disabled={hasFailed} onDismiss={minimize} handleColor="rgba(255,255,255,0.35)" accessibilityLabel="Swipe down to make the call small" style={styles.surface}>
        <SafeAreaView /* discipline-exempt safe-area-edges: the swipe surface applies the top inset */ edges={['left', 'right', 'bottom']} style={styles.screen}>
          <View style={styles.header}>
            {hasFailed ? <View style={styles.headerSide} /> : <RoundButton icon="contract" accessibilityLabel="Make the call small" size={44} onPress={minimize} />}
            <View style={styles.title}>
              <Text accessibilityRole="header" numberOfLines={1} style={styles.name}>{call.name}</Text>
              <View style={styles.statusLine}>
                <Text accessibilityLiveRegion="polite" numberOfLines={1} style={styles.status}>{callStatus(snapshot)}</Text>
                {isReady && startedAt > 0 ? <><Text style={styles.status}>·</Text><CallDuration connectedAt={startedAt} /></> : null}
              </View>
            </View>
            {isReady && isCameraOn ? <RoundButton icon="camera-reverse" accessibilityLabel="Switch camera" size={44} onPress={() => groupCallService.switchCamera()} /> : <View style={styles.headerSide} />}
          </View>

          {hasFailed ? <FailedCall call={call} snapshot={snapshot} /> : <PeopleGrid people={people} />}

          {notice ? (
            <View accessibilityLiveRegion="polite" style={styles.notice}>
              <Text style={styles.noticeText}>{notice.text}</Text>
              {notice.canOpenSettings ? <TextButton label="Settings" onPress={openSettings} /> : null}
            </View>
          ) : null}
          {hasFailed ? null : (
            <View style={styles.controls}>
              <RoundButton icon={isCameraOn ? 'videocam' : 'videocam-off'} accessibilityLabel={isCameraOn ? 'Turn camera off' : 'Turn camera on'} tone={isCameraOn ? 'default' : 'active'} isDisabled={!isReady || isBusy} onPress={() => groupCallService.toggleCamera()} />
              <RoundButton icon="volume-high" accessibilityLabel={isSpeakerOn ? 'Turn speaker off' : 'Turn speaker on'} tone={isSpeakerOn ? 'active' : 'default'} isDisabled={!isReady} onPress={() => groupCallService.toggleSpeaker()} />
              <RoundButton icon={isSilent ? 'mic-off' : 'mic'} accessibilityLabel={isSilent ? 'Unmute' : 'Mute'} tone={isSilent ? 'active' : 'default'} isDisabled={!isReady || isBusy} onPress={() => groupCallService.toggleMute()} />
              <RoundButton icon="call" accessibilityLabel="Leave call" tone="danger" isHangUp onPress={leave} />
            </View>
          )}
        </SafeAreaView>
      </SwipeDismissSurface>
    </View>
  );
}

/** Everyone in boxes that fill the screen, or scroll when there are many. Only pictures of boxes on the screen are fetched. */
function PeopleGrid({ people }: { people: GroupCallPerson[] }) {
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const columns = gridColumns(people.length, window.height >= window.width);
  const width = Math.floor((size.width - GAP * (columns - 1)) / columns);
  const height = tileHeight(people.length, columns, size.height, GAP, LOWEST_TILE);
  const handleLayout = useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => setSize({ width: layout.width, height: layout.height }), []);
  // The list refuses another function later on.
  const handleViewable = useRef(({ viewableItems }: { viewableItems: ViewToken<GroupCallPerson>[] }) => groupCallService.setOnScreen(viewableItems.map(({ item }) => item.userId))).current;
  return (
    <View style={styles.grid} onLayout={handleLayout}>
      {size.width > 0 && people.length > 0 ? (
        <FlatList
          // A list cannot change its number of columns.
          key={columns}
          accessibilityLabel="People in the call"
          data={people}
          numColumns={columns}
          keyExtractor={(person) => person.userId}
          renderItem={({ item }) => <GroupCallTile person={item} width={width} height={height} />}
          extraData={`${width}:${height}`}
          columnWrapperStyle={columns > 1 ? styles.row : undefined}
          contentContainerStyle={styles.rows}
          viewabilityConfig={VIEWABILITY}
          onViewableItemsChanged={handleViewable}
          // Taking boxes out of the window while scrolling leaves a camera's picture black.
          removeClippedSubviews={false}
          showsVerticalScrollIndicator={false}
        />
      ) : <View style={styles.waiting}><View style={styles.waitingMark}><Ionicons name="people" size={44} color={CALL_SUBTLE_TEXT} /></View></View>}
    </View>
  );
}

function FailedCall({ call, snapshot: { message, canJoinWithoutMicrophone, canOpenSettings } }: CallViewProps) {
  return (
    <View style={styles.failed}>
      <Text accessibilityRole="alert" style={styles.failedText}>{message}</Text>
      {canOpenSettings ? <TextButton label="Open settings" isMain onPress={openSettings} /> : null}
      <TextButton label="Try again" isMain={!canOpenSettings} onPress={() => groupCallService.retry()} />
      {canJoinWithoutMicrophone ? <TextButton label={`${call.action === 'start_call' ? 'Start' : 'Join'} without a microphone`} onPress={() => groupCallService.retry(true)} /> : null}
      <TextButton label="Close" onPress={leave} />
    </View>
  );
}

function TextButton({ label, isMain = false, onPress }: { label: string; isMain?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.textButton, isMain && styles.textButtonMain]}>
      <Text style={{ color: isMain ? '#111b21' : '#ffffff', fontSize: 15, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  surface: { flex: 1, backgroundColor: '#0b141a' },
  screen: { flex: 1, paddingHorizontal: 12, paddingBottom: 12, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerSide: { width: 44, height: 44 },
  title: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2, paddingHorizontal: 8 },
  name: { color: '#ffffff', fontSize: 18, fontWeight: '700' },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  status: { flexShrink: 1, color: CALL_SUBTLE_TEXT, fontSize: 15, fontWeight: '500' },
  grid: { flex: 1 },
  rows: { gap: GAP },
  row: { gap: GAP },
  waiting: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  waitingMark: { width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 8, paddingVertical: 8, borderRadius: 14, backgroundColor: '#1f2c34' },
  noticeText: { flex: 1, color: '#ffffff', fontSize: 14 },
  controls: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: CALL_PANEL, borderRadius: 40, paddingHorizontal: 14, paddingVertical: 10 },
  failed: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  failedText: { marginBottom: 12, color: '#ffffff', fontSize: 16, textAlign: 'center' },
  textButton: { minHeight: 44, minWidth: 120, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)' },
  textButtonMain: { backgroundColor: '#ffffff' },
  minimized: { position: 'absolute', right: 16, top: 72, zIndex: 1000, maxWidth: '70%', minHeight: 44, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 8, elevation: 8, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 6 },
});
