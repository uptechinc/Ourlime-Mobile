import { AppState } from 'react-native';
import { onAuthStateChanged } from 'firebase/auth';
import { toast } from 'sonner-native';
import { CALL_START, GroupCallSession } from '@/lib/calls/GroupCallSession';
import { auth } from '@/lib/firebaseConfig';
import { groupChatLiveService } from '@/lib/services/GroupChatLiveService';
import { groupChatService } from '@/lib/services/GroupChatService';
import { GroupCallEngine } from '@/lib/services/GroupCallEngine';
import { nativeCallService } from '@/lib/services/NativeCallService';
import { platformEnvironmentService } from '@/lib/services/PlatformEnvironmentService';
import { voiceNotePlaybackService } from '@/lib/services/VoiceNotePlaybackService';
import { useCallStore } from '@/lib/store/useCallStore';
import { useGroupCallStore } from '@/lib/store/useGroupCallStore';
import type { DeviceAccess, GroupCallPorts, GroupCallRequest } from '@/lib/types/groupCall';

const TICK_MS = 5_000;
/** Signing out, or answering another call, does not wait longer than this for the server. */
const LEAVE_WAIT_MS = 2_000;
const AWAKE_TAG = 'ourlime-group-call';

const accessOf = ({ granted, canAskAgain }: { granted: boolean; canAskAgain: boolean }): DeviceAccess => (granted ? 'granted' : canAskAgain ? 'denied' : 'blocked');

function createPorts(viewerId: string): GroupCallPorts {
  let isKeptAlive = false;
  return {
    viewerId,
    engine: new GroupCallEngine(),
    newSessionId: () => groupChatService.newId(),
    now: () => Date.now(),
    askMicrophone: async () => accessOf(await (await import('expo-camera')).Camera.requestMicrophonePermissionsAsync()),
    askCamera: async () => accessOf(await (await import('expo-camera')).Camera.requestCameraPermissionsAsync()),
    start: (chatId, sessionId, isVideo) => groupChatService.call<'start_call'>({ action: 'start_call', chatId, sessionId, isVideo }),
    join: (chatId, sessionId) => groupChatService.call<'join_call'>({ action: 'join_call', chatId, sessionId }),
    heartbeat: (chatId, sessionId) => groupChatService.call<'call_heartbeat'>({ action: 'call_heartbeat', chatId, sessionId }),
    // Unheard, the server takes this phone out after a minute and a half.
    leave: async (chatId, sessionId) => { await groupChatService.call<'leave_call'>({ action: 'leave_call', chatId, sessionId }).catch(() => undefined); },
    watch: (chatId, onCall, onError) => groupChatLiveService.subscribeCall(chatId, onCall, onError),
    keepAlive: (name, isVideo) => {
      if (isKeptAlive || AppState.currentState !== 'active') return;
      isKeptAlive = true;
      void nativeCallService.startOngoingCall(name, isVideo ? 'video' : 'voice');
    },
    stopKeepAlive: () => {
      if (!isKeptAlive) return;
      isKeptAlive = false;
      void nativeCallService.stopOngoingCall();
    },
  };
}

/** The one group call this phone can be in: opens it, keeps it going on every screen, and closes it. */
export class GroupCallService {
  private static instance: GroupCallService;
  private session: GroupCallSession | null = null;
  private stops: (() => void)[] = [];

  private constructor() {}

  public static getInstance(): GroupCallService {
    if (!GroupCallService.instance) GroupCallService.instance = new GroupCallService();
    return GroupCallService.instance;
  }

  public isInCall(): boolean {
    return this.session !== null;
  }

  /** Starts or joins, one call at a time. For the call this phone is in, its screen comes back. */
  public open(request: GroupCallRequest): void {
    const { call } = useGroupCallStore.getState();
    if (call?.chatId === request.chatId) {
      this.setMinimized(false);
      return;
    }
    const other = useCallStore.getState();
    const isInOtherCall = other.session !== null || (other.connectionStatus !== 'idle' && other.connectionStatus !== 'error');
    const viewerId = auth.currentUser?.uid;
    if (this.session || isInOtherCall) toast.error('Leave the call you are in first.');
    else if (!platformEnvironmentService.isNativeCallingSupported()) toast.error('Calls need the installed Ourlime app.');
    else if (viewerId) this.begin(request, viewerId);
  }

  private begin(request: GroupCallRequest, viewerId: string): void {
    voiceNotePlaybackService.stop();
    const session: GroupCallSession = new GroupCallSession(request, createPorts(viewerId), {
      onChange: (snapshot) => {
        if (this.session !== session) return;
        // A call that could not be opened says so on its own screen.
        useGroupCallStore.setState(snapshot.phase === 'failed' ? { snapshot, isMinimized: false } : { snapshot });
      },
      onOver: (message) => {
        if (this.session !== session) return;
        this.forget();
        toast(message);
      },
    });
    this.session = session;
    useGroupCallStore.setState({ call: request, snapshot: CALL_START, isMinimized: false });
    const timer = setInterval(() => session.tick(), TICK_MS);
    // "inactive" is only the notification shade or a system question on an iPhone.
    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'inactive') session.setInBackground(state === 'background');
    });
    this.stops = [
      () => clearInterval(timer),
      () => appState.remove(),
      onAuthStateChanged(auth, (user) => { if (user?.uid !== viewerId) void this.leave(); }),
    ];
    void this.setAwake(true);
    void session.enter();
  }

  /** Safe to call when there is no call. Resolves when the microphone is free and the server knows, or soon after. */
  public async leave(): Promise<void> {
    const { session } = this;
    if (!session) return;
    this.forget();
    const told = session.leave();
    await Promise.race([told, new Promise<void>((resolve) => { setTimeout(resolve, LEAVE_WAIT_MS); })]);
  }

  private forget(): void {
    this.session = null;
    this.stops.splice(0).forEach((stop) => stop());
    void this.setAwake(false);
    useGroupCallStore.setState({ call: null, snapshot: CALL_START, isMinimized: false });
  }

  /** The screen stays on during a call. */
  private async setAwake(isAwake: boolean): Promise<void> {
    try {
      const { activateKeepAwakeAsync, deactivateKeepAwake } = await import('expo-keep-awake');
      if (isAwake && this.session) await activateKeepAwakeAsync(AWAKE_TAG);
      else if (!isAwake && !this.session) await deactivateKeepAwake(AWAKE_TAG);
    } catch (error: unknown) {
      console.warn('[GroupCallService.setAwake] Error:', error instanceof Error ? error.message : 'Unknown error');
    }
  }

  public setMinimized(isMinimized: boolean): void {
    if (!this.session) return;
    useGroupCallStore.setState({ isMinimized });
    this.session.setWatching(!isMinimized);
  }

  public retry(isListeningOnly = false): void { void this.session?.enter(isListeningOnly); }
  public setOnScreen(userIds: readonly string[]): void { this.session?.setOnScreen(userIds); }
  public toggleMute(): void { void this.session?.toggleMute(); }
  public toggleCamera(): void { void this.session?.toggleCamera(); }
  public switchCamera(): void { this.session?.switchCamera(); }
  public toggleSpeaker(): void { this.session?.toggleSpeaker(); }
  public closeNotice(): void { this.session?.closeNotice(); }
}

export const groupCallService = GroupCallService.getInstance();
