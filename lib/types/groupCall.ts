import type { GroupCall, GroupCallCredentials, GroupChatResult } from '@/lib/types/groupChat';

export type GroupCallRequest = {
  /** start_call joins when somebody else was quicker. */
  action: 'start_call' | 'join_call';
  chatId: string;
  /** Name of the group. */
  name: string;
  isVideo: boolean;
};

export type GroupCallPerson = {
  userId: string;
  name: string;
  profileImage: string;
  isMe: boolean;
  /** Their user id in the channel, for drawing their camera. */
  uid: number;
  /** Their device is in the sound and picture channel. */
  isConnected: boolean;
  isMuted: boolean;
  isSpeaking: boolean;
  hasVideo: boolean;
};

export type GroupCallNotice = { text: string; canOpenSettings: boolean };

export type GroupCallSnapshot = {
  phase: 'connecting' | 'in_call' | 'reconnecting' | 'failed';
  /** Why it failed. */
  message: string;
  /** The microphone was the problem: listening still works. */
  canJoinWithoutMicrophone: boolean;
  /** Only the phone's settings can allow the microphone now. */
  canOpenSettings: boolean;
  /** Something that went wrong while the call goes on. */
  notice: GroupCallNotice | null;
  startedAt: number;
  people: GroupCallPerson[];
  isMuted: boolean;
  isCameraOn: boolean;
  isSpeakerOn: boolean;
  /** The microphone or camera is switching. */
  isBusy: boolean;
};

/** blocked: the phone no longer asks; only its settings can change it. */
export type DeviceAccess = 'granted' | 'denied' | 'blocked';
export type PictureSize = 'none' | 'small' | 'sharp';
export type SpeakingLevel = { uid: number; volume: number };

export type GroupCallEngineEvents = {
  onConnection: (state: 'connected' | 'reconnecting' | 'lost') => void;
  onJoined: (uid: number) => void;
  onLeft: (uid: number) => void;
  onSound: (uid: number, isOn: boolean) => void;
  onPicture: (uid: number, isOn: boolean) => void;
  /** Loudness of this phone (uid 0), or of the loudest others. */
  onSpeaking: (who: 'me' | 'others', levels: SpeakingLevel[]) => void;
  onTokenEnding: () => void;
  onSpeakerRoute: (isSpeaker: boolean) => void;
  onCameraFailed: () => void;
  /** Every two seconds in a channel, also when the phone's screen is off. */
  onTick: () => void;
};

export type GroupCallDevices = { hasMicrophone: boolean; isMuted: boolean; isCameraOn: boolean; isSpeakerOn: boolean };

/** The sound and picture channel (Agora in the app, a fake in tests). */
export type GroupCallEnginePort = {
  /** Enters the channel, leaving the one it is in first. */
  join: (credentials: GroupCallCredentials, devices: GroupCallDevices, events: GroupCallEngineEvents) => Promise<void>;
  renewToken: (token: string) => void;
  setMicrophone: (isOn: boolean) => void;
  setMuted: (isMuted: boolean) => void;
  setCamera: (isOn: boolean) => void;
  switchCamera: () => void;
  setSpeaker: (isOn: boolean) => void;
  setSound: (uid: number, isWanted: boolean) => void;
  setPicture: (uid: number, size: PictureSize) => void;
  close: () => void;
};

/** Everything a call needs from outside. */
export type GroupCallPorts = {
  viewerId: string;
  engine: GroupCallEnginePort;
  newSessionId: () => string;
  now: () => number;
  askMicrophone: () => Promise<DeviceAccess>;
  askCamera: () => Promise<DeviceAccess>;
  start: (chatId: string, sessionId: string, isVideo: boolean) => Promise<GroupChatResult['start_call']>;
  join: (chatId: string, sessionId: string) => Promise<GroupChatResult['join_call']>;
  heartbeat: (chatId: string, sessionId: string) => Promise<GroupChatResult['call_heartbeat']>;
  /** Never rejects. */
  leave: (chatId: string, sessionId: string) => Promise<void>;
  /** The call as the server has it; null when there is none. */
  watch: (chatId: string, onCall: (call: GroupCall | null) => void, onError: () => void) => () => void;
  /** Keeps the microphone working while another app is open. */
  keepAlive: (name: string, isVideo: boolean) => void;
  stopKeepAlive: () => void;
};
