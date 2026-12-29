import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Icon from 'react-native-vector-icons/Feather';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { VoiceNotePlayer } from '@/components/chat/VoiceNotePlayer';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { voiceNotePlaybackService } from '@/lib/services/VoiceNotePlaybackService';
import { MAX_VOICE_NOTE_SECONDS, MIN_VOICE_NOTE_SECONDS } from '@/lib/messaging/ChatAttachmentPolicy';

type VoiceNoteRecorderProps = {
  onCancel: () => void;
  /** Called with the recorded .m4a file and its length in seconds. */
  onSend: (uri: string, durationSeconds: number) => void;
  /** Shown when recording can't start (permission denied, mic busy) or the clip is too short. */
  onError: (message: string) => void;
};

const ICON_BUTTON = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;

function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
}

const restoreAudioMode = (): Promise<void> => setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch((error: unknown) => {
  console.warn('[VoiceNoteRecorder.restoreAudioMode] Error:', error instanceof Error ? error.message : String(error));
});

/** The recording bar: starts recording when shown, and can be paused and listened to before it is sent. Records AAC (.m4a). */
export default function VoiceNoteRecorder({ onCancel, onSend, onError }: VoiceNoteRecorderProps) {
  const { colors } = useAppTheme();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);
  const [starting, setStarting] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  /** The finished recording being listened to; nothing can be added to it any more. */
  const [recorded, setRecorded] = useState<{ uri: string; seconds: number } | null>(null);
  const finishedRef = useRef(false);
  const pulse = useSharedValue(1);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));
  const elapsedSeconds = recorderState.durationMillis / 1000;

  // Callbacks are read from a ref so the start effect only runs once.
  const callbacksRef = useRef({ onCancel, onSend, onError });
  callbacksRef.current = { onCancel, onSend, onError };

  // The red dot pulses through short timed fades started from JS. An endless Reanimated withRepeat keeps running after
  // the view unmounts on RN 0.86 and floods the UI thread with errors (the cause of earlier freezes).
  useEffect(() => {
    let dimmed = false;
    const timer = setInterval(() => {
      dimmed = !dimmed;
      pulse.value = withTiming(dimmed ? 0.25 : 1, { duration: 700 });
    }, 700);
    return () => clearInterval(timer);
  }, [pulse]);

  useEffect(() => {
    let cancelled = false;
    const start = async (): Promise<void> => {
      try {
        voiceNotePlaybackService.stop();
        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted) {
          callbacksRef.current.onError('Allow microphone access in your phone settings to record voice notes.');
          return;
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        if (cancelled) return;
        recorder.record();
      } catch (error: unknown) {
        console.error('[VoiceNoteRecorder.start] Error:', error);
        callbacksRef.current.onError('Recording could not start. Another app may be using the microphone.');
      } finally {
        if (!cancelled) setStarting(false);
      }
    };
    void start();
    return () => {
      cancelled = true;
      if (!finishedRef.current) {
        finishedRef.current = true;
        void recorder.stop().catch(() => undefined).then(() => void restoreAudioMode());
      }
    };
    // recorder is stable for the component's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const togglePause = (): void => {
    try {
      if (isPaused) recorder.record();
      else recorder.pause();
      setIsPaused(!isPaused);
    } catch (error: unknown) {
      console.error('[VoiceNoteRecorder.togglePause] Error:', error);
      callbacksRef.current.onError('The recording could not go on. Record it again.');
    }
  };

  const finish = async (next: 'send' | 'listen' | 'cancel'): Promise<void> => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setFinishing(true);
    const seconds = recorder.getStatus().durationMillis / 1000;
    try {
      await recorder.stop();
    } catch (error: unknown) {
      console.warn('[VoiceNoteRecorder.finish] Error:', error instanceof Error ? error.message : String(error));
    }
    await restoreAudioMode();
    if (next === 'cancel') { callbacksRef.current.onCancel(); return; }
    const uri = recorder.uri;
    if (!uri || seconds < MIN_VOICE_NOTE_SECONDS) {
      callbacksRef.current.onError('Voice note is too short. Hold on a little longer.');
      return;
    }
    if (next === 'listen') {
      setRecorded({ uri, seconds: Math.min(seconds, MAX_VOICE_NOTE_SECONDS) });
      setFinishing(false);
      return;
    }
    callbacksRef.current.onSend(uri, Math.min(seconds, MAX_VOICE_NOTE_SECONDS));
  };
  const closeRecorded = (isSent: boolean): void => {
    voiceNotePlaybackService.stop();
    if (isSent && recorded) callbacksRef.current.onSend(recorded.uri, recorded.seconds);
    else callbacksRef.current.onCancel();
  };

  // Auto-send at the 5-minute limit.
  useEffect(() => {
    if (recorderState.isRecording && elapsedSeconds >= MAX_VOICE_NOTE_SECONDS) void finish('send');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsedSeconds, recorderState.isRecording]);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 24, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border }}>
      <TouchableOpacity accessibilityRole="button" onPress={() => (recorded ? closeRecorded(false) : void finish('cancel'))} disabled={finishing} accessibilityLabel="Delete voice note" style={ICON_BUTTON}>
        <Icon name="trash-2" size={20} color={colors.destructiveText} />
      </TouchableOpacity>
      {recorded ? (
        <View style={{ flex: 1 }}>
          <VoiceNotePlayer audioUrl={recorded.uri} duration={recorded.seconds} isSentByMe={false} playbackId="voice-note-draft" />
        </View>
      ) : (
        <>
          <Animated.View style={[{ width: 10, height: 10, borderRadius: 5, backgroundColor: isPaused ? colors.mutedText : '#ef4444' }, isPaused ? null : pulseStyle]} />
          <Text accessibilityLabel={`${isPaused ? 'Paused' : 'Recording'}, ${formatClock(elapsedSeconds)} of ${formatClock(MAX_VOICE_NOTE_SECONDS)}`} style={{ flex: 1, color: colors.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
            {starting ? 'Starting…' : `${formatClock(elapsedSeconds)}${isPaused ? '  Paused' : ''}`}
          </Text>
          {isPaused ? (
            <TouchableOpacity accessibilityRole="button" onPress={() => void finish('listen')} disabled={finishing} accessibilityLabel="Listen before sending" style={ICON_BUTTON}>
              <Icon name="headphones" size={20} color={colors.icon} />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity accessibilityRole="button" onPress={togglePause} disabled={finishing || starting} accessibilityLabel={isPaused ? 'Go on recording' : 'Pause recording'} style={ICON_BUTTON}>
            <Icon name={isPaused ? 'mic' : 'pause'} size={20} color={isPaused ? colors.destructiveText : colors.icon} />
          </TouchableOpacity>
        </>
      )}
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => (recorded ? closeRecorded(true) : void finish('send'))}
        disabled={finishing || starting}
        accessibilityLabel="Send voice note"
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center', opacity: starting ? 0.6 : 1 }}
      >
        {finishing ? <ActivityIndicator size="small" color="#ffffff" /> : <Icon name="send" size={18} color="#ffffff" />}
      </TouchableOpacity>
    </View>
  );
}
