import { memo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import UserAvatar from '@/components/ui/UserAvatar';
import type { GroupCallPerson } from '@/lib/types/groupCall';

type GroupCallTileProps = { person: GroupCallPerson; width: number; height: number };

function PersonVideo({ uid, isMe }: Pick<GroupCallPerson, 'uid' | 'isMe'>) {
  // The library exists only in an installed build, and a call can only be open there.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Agora = require('react-native-agora') as typeof import('react-native-agora');
  // A TextureView keeps to its box while the call screen slides and the grid scrolls. It is Android-only.
  const VideoView = Platform.OS === 'android' ? Agora.RtcTextureView : Agora.RtcSurfaceView;
  const canvas = isMe ? { uid: 0, sourceType: Agora.VideoSourceType.VideoSourceCamera } : { uid, sourceType: Agora.VideoSourceType.VideoSourceRemote };
  return <VideoView canvas={canvas} style={StyleSheet.absoluteFill} />;
}

/** One person: their camera, or their picture while it is off. */
function GroupCallTile({ person, width, height }: GroupCallTileProps) {
  const { userId, name, profileImage, isMe, uid, isConnected, isMuted, isSpeaking, hasVideo } = person;
  const shownName = isMe ? 'You' : name;
  const label = [shownName, isConnected ? '' : 'joining', isMuted ? 'muted' : '', isSpeaking ? 'speaking' : '', hasVideo ? 'camera on' : ''].filter(Boolean).join(', ');
  return (
    <View accessible accessibilityLabel={label} style={[styles.tile, { width, height }]}>
      {hasVideo
        ? <PersonVideo key={uid} uid={uid} isMe={isMe} />
        : <UserAvatar userId={userId} profileImage={profileImage} firstName={name} size={Math.min(96, Math.round(Math.min(width, height) * 0.45))} />}
      {isSpeaking ? <View pointerEvents="none" style={styles.speaking} /> : null}
      <View style={styles.name}>
        {isMuted ? <Ionicons name="mic-off" size={12} color="#ffffff" /> : null}
        <Text numberOfLines={1} style={styles.nameText}>{shownName}{isConnected ? '' : ' · joining…'}</Text>
      </View>
    </View>
  );
}

const isSamePerson = (before: GroupCallPerson, next: GroupCallPerson): boolean => (Object.keys(next) as (keyof GroupCallPerson)[]).every((key) => before[key] === next[key]);

/** The list of people is made anew several times a second; a box is drawn again only for a change of its own. */
export default memo(GroupCallTile, (before, next) => before.width === next.width && before.height === next.height && isSamePerson(before.person, next.person));

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 14, backgroundColor: '#1f2c34' },
  speaking: { ...StyleSheet.absoluteFill, borderRadius: 14, borderWidth: 3, borderColor: '#10b981' },
  name: { position: 'absolute', left: 8, bottom: 8, maxWidth: '88%', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.6)' },
  nameText: { flexShrink: 1, color: '#ffffff', fontSize: 12, fontWeight: '600' },
});
