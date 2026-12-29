import type { IRtcEngine, IRtcEngineEventHandler } from 'react-native-agora';
import { DiagnosticLogService } from '@/lib/services/DiagnosticLogService';
import type { GroupCallCredentials } from '@/lib/types/groupChat';
import type { GroupCallDevices, GroupCallEngineEvents, GroupCallEnginePort, PictureSize } from '@/lib/types/groupCall';

type AgoraModule = typeof import('react-native-agora');

const VOLUME_INTERVAL_MS = 500;
const VOLUME_SMOOTHING = 3;
/** Turning the camera around twice in a row leaves some phones with a black picture. */
const CAMERA_SWITCH_PAUSE_MS = 650;

/**
 * The Agora channel of a group call. The library has one engine for the whole app, which AgoraCallService uses for calls
 * between two people, so only one of the two may be open at a time (GroupCallService and CallContext see to that).
 */
export class GroupCallEngine implements GroupCallEnginePort {
  private readonly logger = DiagnosticLogService.getInstance();
  private agora: AgoraModule | null = null;
  private engine: IRtcEngine | null = null;
  private handler: IRtcEngineEventHandler | null = null;
  private isInChannel = false;
  private cameraSwitchedAt = 0;
  /** Goes up on close, so a channel that was still being entered is not. */
  private generation = 0;

  public async join({ appId, token, channelName, uid }: GroupCallCredentials, devices: GroupCallDevices, events: GroupCallEngineEvents): Promise<void> {
    const { generation } = this;
    const Agora = await import('react-native-agora');
    if (generation !== this.generation) return;
    this.agora = Agora;
    const engine = this.engine ?? this.open(Agora, appId);
    if (this.isInChannel) engine.leaveChannel();
    this.isInChannel = false;
    if (this.handler) engine.unregisterEventHandler(this.handler);
    this.handler = this.createHandler(Agora, events, channelName);
    engine.registerEventHandler(this.handler);

    engine.setDefaultAudioRouteToSpeakerphone(devices.isSpeakerOn);
    engine.enableLocalAudio(devices.hasMicrophone);
    engine.muteLocalAudioStream(devices.isMuted);
    this.setCamera(devices.isCameraOn);
    const result = engine.joinChannel(token, channelName, uid, {
      clientRoleType: Agora.ClientRoleType.ClientRoleBroadcaster,
      publishMicrophoneTrack: devices.hasMicrophone,
      publishCameraTrack: devices.isCameraOn,
      // Nobody is heard or seen before the server's list has them.
      autoSubscribeAudio: false,
      autoSubscribeVideo: false,
    });
    if (result < 0) throw new Error(`The channel could not be opened (${result}).`);
    this.isInChannel = true;
    this.logger.info('GroupCallEngine', 'join', { channel: channelName, uid });
  }

  private open(Agora: AgoraModule, appId: string): IRtcEngine {
    const engine = Agora.createAgoraRtcEngine();
    engine.initialize({ appId, channelProfile: Agora.ChannelProfileType.ChannelProfileCommunication });
    this.engine = engine;
    engine.enableAudio();
    engine.setAudioProfile(Agora.AudioProfileType.AudioProfileSpeechStandard, Agora.AudioScenarioType.AudioScenarioDefault);
    engine.enableAudioVolumeIndication(VOLUME_INTERVAL_MS, VOLUME_SMOOTHING, true);
    // Also in a voice call, where others may turn their camera on.
    engine.enableVideo();
    engine.enableLocalVideo(false);
    // Smaller than between two people: up to 32 pictures share the connection.
    engine.setVideoEncoderConfiguration({
      dimensions: { width: 480, height: 640 },
      frameRate: 15,
      bitrate: 0,
      orientationMode: Agora.OrientationMode.OrientationModeAdaptive,
      degradationPreference: Agora.DegradationPreference.MaintainBalanced,
    });
    return engine;
  }

  private createHandler(Agora: AgoraModule, events: GroupCallEngineEvents, channelName: string): IRtcEngineEventHandler {
    const { ConnectionStateType, RemoteAudioState, RemoteAudioStateReason, RemoteVideoState, RemoteVideoStateReason } = Agora;
    // The channel left a moment ago can still report.
    const isThis = ({ channelId }: { channelId?: string }): boolean => !channelId || channelId === channelName;
    return {
      onConnectionStateChanged: (connection, state) => {
        if (!isThis(connection)) return;
        if (state === ConnectionStateType.ConnectionStateConnected) events.onConnection('connected');
        else if (state === ConnectionStateType.ConnectionStateReconnecting) events.onConnection('reconnecting');
        // Disconnected comes only after leaving; Failed means the library gave up.
        else if (state === ConnectionStateType.ConnectionStateFailed) events.onConnection('lost');
      },
      onRequestToken: (connection) => { if (isThis(connection)) events.onConnection('lost'); },
      onTokenPrivilegeWillExpire: (connection) => { if (isThis(connection)) events.onTokenEnding(); },
      onUserJoined: (connection, uid) => { if (isThis(connection)) events.onJoined(uid); },
      onUserOffline: (connection, uid) => { if (isThis(connection)) events.onLeft(uid); },
      onUserMuteAudio: (connection, uid, isMuted) => { if (isThis(connection)) events.onSound(uid, !isMuted); },
      onRemoteAudioStateChanged: (connection, uid, state, reason) => {
        if (!isThis(connection)) return;
        if (state === RemoteAudioState.RemoteAudioStateStarting || state === RemoteAudioState.RemoteAudioStateDecoding) events.onSound(uid, true);
        else if (state === RemoteAudioState.RemoteAudioStateStopped && (reason === RemoteAudioStateReason.RemoteAudioReasonRemoteMuted || reason === RemoteAudioStateReason.RemoteAudioReasonRemoteOffline)) events.onSound(uid, false);
      },
      onUserMuteVideo: (connection, uid, isMuted) => { if (isThis(connection)) events.onPicture(uid, !isMuted); },
      onUserEnableLocalVideo: (connection, uid, isOn) => { if (isThis(connection)) events.onPicture(uid, isOn); },
      onRemoteVideoStateChanged: (connection, uid, state, reason) => {
        if (!isThis(connection)) return;
        const isStopped = state === RemoteVideoState.RemoteVideoStateStopped
          && (reason === RemoteVideoStateReason.RemoteVideoStateReasonRemoteMuted || reason === RemoteVideoStateReason.RemoteVideoStateReasonRemoteOffline);
        if (state === RemoteVideoState.RemoteVideoStateStarting || state === RemoteVideoState.RemoteVideoStateDecoding) events.onPicture(uid, true);
        // Without a picture their photo shows, not the last frame.
        else if (isStopped || state === RemoteVideoState.RemoteVideoStateFailed) events.onPicture(uid, false);
      },
      // My own loudness (uid 0) and that of the others come in separate calls.
      onAudioVolumeIndication: (connection, speakers) => {
        if (!isThis(connection)) return;
        const levels = speakers.map(({ uid = 0, volume = 0 }) => ({ uid, volume }));
        events.onSpeaking(levels.some(({ uid }) => uid === 0) ? 'me' : 'others', levels);
      },
      onAudioRoutingChanged: (route) => events.onSpeakerRoute(route === Agora.AudioRoute.RouteSpeakerphone || route === Agora.AudioRoute.RouteLoudspeaker),
      onLocalVideoStateChanged: (_source, state) => { if (state === Agora.LocalVideoStreamState.LocalVideoStreamStateFailed) events.onCameraFailed(); },
      onRtcStats: (connection) => { if (isThis(connection)) events.onTick(); },
      onError: (code, message) => this.logger.warn('GroupCallEngine', 'error', { code, message }),
    };
  }

  public renewToken(token: string): void {
    this.engine?.renewToken(token);
  }

  public setMicrophone(isOn: boolean): void {
    this.engine?.enableLocalAudio(isOn);
    if (this.isInChannel) this.engine?.updateChannelMediaOptions({ publishMicrophoneTrack: isOn });
  }

  public setMuted(isMuted: boolean): void {
    this.engine?.muteLocalAudioStream(isMuted);
  }

  /** Off really stops the camera, so its light goes out. */
  public setCamera(isOn: boolean): void {
    const { engine } = this;
    if (!engine) return;
    engine.enableLocalVideo(isOn);
    engine.muteLocalVideoStream(!isOn);
    if (isOn) engine.startPreview();
    else engine.stopPreview();
    if (this.isInChannel) engine.updateChannelMediaOptions({ publishCameraTrack: isOn });
  }

  public switchCamera(): void {
    if (Date.now() - this.cameraSwitchedAt < CAMERA_SWITCH_PAUSE_MS) return;
    this.cameraSwitchedAt = Date.now();
    this.engine?.switchCamera();
  }

  public setSpeaker(isOn: boolean): void {
    this.engine?.setEnableSpeakerphone(isOn);
  }

  public setSound(uid: number, isWanted: boolean): void {
    this.engine?.muteRemoteAudioStream(uid, !isWanted);
  }

  public setPicture(uid: number, size: PictureSize): void {
    const { agora, engine } = this;
    if (!agora || !engine) return;
    if (size !== 'none') engine.setRemoteVideoStreamType(uid, size === 'small' ? agora.VideoStreamType.VideoStreamLow : agora.VideoStreamType.VideoStreamHigh);
    engine.muteRemoteVideoStream(uid, size === 'none');
  }

  public close(): void {
    this.generation += 1;
    const { engine, handler } = this;
    this.engine = null;
    this.handler = null;
    this.isInChannel = false;
    if (!engine) return;
    if (handler) engine.unregisterEventHandler(handler);
    engine.stopPreview();
    engine.leaveChannel();
    engine.release();
  }
}
