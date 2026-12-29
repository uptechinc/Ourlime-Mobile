import { isSameSet, isStillIn, peopleOf, pictureSize, readCallError, speakingUids } from '@/lib/calls/groupCallRules';
import { GROUP_CALL_HEARTBEAT_MS, type GroupCall, type GroupCallCredentials } from '@/lib/types/groupChat';
import type { DeviceAccess, GroupCallEngineEvents, GroupCallPorts, GroupCallRequest, GroupCallSnapshot, PictureSize } from '@/lib/types/groupCall';

type SessionHandlers = {
  onChange: (snapshot: GroupCallSnapshot) => void;
  /** This phone is out of the call, not by its own button. */
  onOver: (message: string) => void;
};

export const CALL_START: GroupCallSnapshot = {
  phase: 'connecting', message: '', canJoinWithoutMicrophone: false, canOpenSettings: false, notice: null, startedAt: 0, people: [], isMuted: false, isCameraOn: false, isSpeakerOn: false, isBusy: false,
};

/** Tokens last five minutes and every heartbeat brings one. */
const RENEW_AFTER_MS = 2 * 60_000;
/** While the channel is lost, a new way in is asked for this often. */
const LOST_BEAT_MS = 5_000;
/** A request without an answer for this long no longer holds back the next: timers may stand still in the background. */
const BEAT_STUCK_MS = 45_000;
/** Someone in the channel who is not in the list: how long to wait before asking for the list again, and how often. */
const STRANGER_WAIT_MS = 4_000;
const STRANGER_PAUSE_MS = 15_000;
const STRANGER_TRIES = 3;

type Stranger = { since: number; tries: number };

/**
 * This phone in one group call: the channel with the others, and the heartbeat that keeps its place. Lives outside React,
 * and gets the server, the channel and the clock from outside, so its rules can be tested without a phone.
 */
export class GroupCallSession {
  private snapshot = CALL_START;
  private sessionId = '';
  private call: GroupCall | null = null;
  private hasMicrophone = false;
  /** The person wants it on. It pauses while another app is open. */
  private wantsCamera = false;
  private isInBackground = false;
  /** The call's screen shows the people, not only its small button. */
  private isWatching = true;
  private onScreen: ReadonlySet<string> = new Set();
  private readonly present = new Set<number>();
  private readonly withSound = new Set<number>();
  private readonly withPicture = new Set<number>();
  private speaking = new Set<number>();
  private isMeSpeaking = false;
  private readonly strangers = new Map<number, Stranger>();
  private strangersAskedAt = 0;
  /** What the channel was last told to play and show, so it is told only of changes. */
  private readonly followed = new Map<number, { isHeard: boolean; size: PictureSize }>();
  private stopWatching: (() => void) | null = null;
  private isEntered = false;
  private isLost = false;
  private isTokenEnding = false;
  private tokenAt = 0;
  private beatAt = 0;
  private beatId = 0;
  private isBeating = false;
  /** Goes up when this phone leaves or tries again, so what an earlier try still waits for is dropped. */
  private run = 0;

  public constructor(private readonly request: GroupCallRequest, private readonly ports: GroupCallPorts, private readonly handlers: SessionHandlers) {}

  // ── In and out ──

  public async enter(isListeningOnly = false): Promise<void> {
    void this.release();
    const { run, ports } = this;
    const { action, chatId, isVideo } = this.request;
    this.hasMicrophone = false;
    this.wantsCamera = false;
    this.patch({ ...CALL_START, isSpeakerOn: isVideo });
    if (!isListeningOnly) {
      const access = await this.ask(ports.askMicrophone);
      if (run !== this.run) return;
      if (access !== 'granted') {
        this.fail('Ourlime needs your microphone for a call.', { canJoinWithoutMicrophone: true, canOpenSettings: access === 'blocked' });
        return;
      }
      this.hasMicrophone = true;
    }
    if (isVideo) {
      const access = await this.ask(ports.askCamera);
      if (run !== this.run) return;
      this.wantsCamera = access === 'granted';
      // A call goes on without a camera.
      this.patch({ isCameraOn: this.wantsCamera, notice: this.wantsCamera ? null : { text: 'You joined without a camera, because Ourlime may not use it.', canOpenSettings: access === 'blocked' } });
    }
    const sessionId = ports.newSessionId();
    this.sessionId = sessionId;
    try {
      const { call, credentials } = action === 'start_call' ? await ports.start(chatId, sessionId, isVideo) : await ports.join(chatId, sessionId);
      if (run !== this.run) { void ports.leave(chatId, sessionId); return; }
      this.isEntered = true;
      this.call = call;
      this.beatAt = ports.now();
      this.patch({ startedAt: call.startedAt });
      this.watch();
      this.keepAlive();
      await this.connect(credentials);
    } catch (error: unknown) {
      const { message, isRefused } = readCallError(error);
      if (run !== this.run) {
        // Without an answer the server may have let this phone in all the same.
        if (!isRefused) void ports.leave(chatId, sessionId);
        return;
      }
      console.warn('[GroupCallSession.enter] Error:', error instanceof Error ? error.message : 'Unknown error');
      this.isEntered ||= !isRefused;
      this.fail(message);
    }
  }

  /** Gives back the microphone and camera and tells the server. Safe to call twice. */
  public leave(): Promise<void> {
    return this.release();
  }

  private release(): Promise<void> {
    this.run += 1;
    this.beatId += 1;
    this.stopWatching?.();
    this.stopWatching = null;
    this.ports.engine.close();
    this.ports.stopKeepAlive();
    this.forgetChannel();
    this.call = null;
    this.isLost = false;
    this.isBeating = false;
    this.isTokenEnding = false;
    const wasEntered = this.isEntered;
    this.isEntered = false;
    return wasEntered ? this.ports.leave(this.request.chatId, this.sessionId) : Promise.resolve();
  }

  /** The server no longer has this phone in the call, so there is nothing to tell it. */
  private over(message: string): void {
    this.isEntered = false;
    void this.release();
    this.handlers.onOver(message);
  }

  private fail(message: string, change: Partial<GroupCallSnapshot> = {}): void {
    void this.release();
    this.patch({ ...CALL_START, phase: 'failed', message, ...change });
  }

  private async ask(question: () => Promise<DeviceAccess>): Promise<DeviceAccess> {
    try {
      return await question();
    } catch (error: unknown) {
      console.warn('[GroupCallSession.ask] Error:', error instanceof Error ? error.message : 'Unknown error');
      return 'denied';
    }
  }

  // ── Keeping the place ──

  private watch(): void {
    this.stopWatching = this.ports.watch(this.request.chatId, this.handleCall, () => {
      // A listener that failed is over; the next good heartbeat opens another.
      this.stopWatching = null;
      void this.beat();
    });
  }

  private readonly handleCall = (call: GroupCall | null): void => {
    if (this.call && isStillIn(call, this.call.callId, this.ports.viewerId, this.sessionId)) {
      this.call = call;
      this.follow();
    } else void this.beat();
  };

  /** Called every few seconds, by a timer and by the channel: on Android timers stand still while another app is open. */
  public tick(): void {
    if (!this.isEntered) return;
    const waited = this.ports.now() - this.beatAt;
    if (waited >= GROUP_CALL_HEARTBEAT_MS || (this.isLost && waited >= LOST_BEAT_MS)) void this.beat();
    void this.askForStrangers();
  }

  /** Keeps this phone's place and its token fresh, and finds out when it lost the place. */
  private async beat(): Promise<void> {
    const { run, ports } = this;
    const now = ports.now();
    if (!this.isEntered || (this.isBeating && now - this.beatAt < BEAT_STUCK_MS)) return;
    this.isBeating = true;
    this.beatAt = now;
    this.beatId += 1;
    const id = this.beatId;
    const isCurrent = (): boolean => run === this.run && id === this.beatId;
    try {
      const { status, credentials } = await ports.heartbeat(this.request.chatId, this.sessionId);
      if (!isCurrent()) return;
      if (status === 'ended') this.over('The call has ended.');
      else if (status === 'elsewhere') this.over('You joined this call on another device.');
      else if (status === 'left') await this.comeBack();
      else {
        if (!this.stopWatching) this.watch();
        if (credentials) await this.useCredentials(credentials);
      }
    } catch (error: unknown) {
      if (!isCurrent()) return;
      const { message, isFinal } = readCallError(error);
      // Without an answer the call goes on; the next beat tries again.
      if (isFinal) this.over(message);
      else console.warn('[GroupCallSession.beat] Error:', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      if (isCurrent()) this.isBeating = false;
    }
  }

  /** Asks to be in the call again. Null when the person left meanwhile, which must win. */
  private async reenter(): Promise<GroupCallCredentials | null> {
    const { run, sessionId, ports } = this;
    const { chatId } = this.request;
    const { call, credentials } = await ports.join(chatId, sessionId);
    if (run !== this.run) { void ports.leave(chatId, sessionId); return null; }
    this.call = call;
    this.patch({ startedAt: call.startedAt });
    return credentials;
  }

  /** The phone was offline or asleep so long that the server let it go. */
  private async comeBack(): Promise<void> {
    const callId = this.call?.callId;
    const credentials = await this.reenter();
    if (!credentials) return;
    // Everyone else left too, and this is a new call with a channel of its own.
    if (this.call?.callId !== callId) await this.connect(credentials);
    else await this.useCredentials(credentials);
    this.follow();
  }

  private async useCredentials(credentials: GroupCallCredentials): Promise<void> {
    if (this.isLost) await this.connect(credentials);
    else if (this.isTokenEnding || this.ports.now() - this.tokenAt >= RENEW_AFTER_MS) {
      this.ports.engine.renewToken(credentials.token);
      this.isTokenEnding = false;
      this.tokenAt = this.ports.now();
    }
  }

  /** The list of people can stand still while another app is open. Entering again, with the same session, brings the newest one. */
  private async askForStrangers(): Promise<void> {
    const now = this.ports.now();
    const waiting = [...this.strangers.values()].filter(({ since, tries }) => now - since >= STRANGER_WAIT_MS && tries < STRANGER_TRIES);
    if (waiting.length === 0 || this.isBeating || this.isLost || now - this.strangersAskedAt < STRANGER_PAUSE_MS) return;
    this.strangersAskedAt = now;
    waiting.forEach((stranger) => { stranger.tries += 1; });
    const { run } = this;
    const callId = this.call?.callId;
    try {
      const credentials = await this.reenter();
      if (!credentials) return;
      if (this.call?.callId !== callId) await this.connect(credentials);
      this.follow();
    } catch (error: unknown) {
      // The next heartbeat finds out whether this phone is still in the call.
      if (run === this.run) console.warn('[GroupCallSession.askForStrangers] Error:', error instanceof Error ? error.message : 'Unknown error');
    }
  }

  // ── The channel ──

  private async connect(credentials: GroupCallCredentials): Promise<void> {
    const { run } = this;
    this.forgetChannel();
    this.isLost = false;
    this.isTokenEnding = false;
    this.tokenAt = this.ports.now();
    if (this.snapshot.phase === 'in_call') this.patch({ phase: 'reconnecting' });
    const { isMuted, isSpeakerOn } = this.snapshot;
    const isCameraOn = this.isCameraRunning();
    try {
      await this.ports.engine.join(credentials, { hasMicrophone: this.hasMicrophone, isMuted, isCameraOn, isSpeakerOn }, this.eventsOf(run));
    } catch (error: unknown) {
      if (run === this.run) this.isLost = true;
      throw error;
    }
    if (run !== this.run) return;
    // Another app was opened, or this one came back, while the channel was being entered.
    if (isCameraOn !== this.isCameraRunning()) this.ports.engine.setCamera(this.isCameraRunning());
    this.follow();
  }

  private eventsOf(run: number): GroupCallEngineEvents {
    const ifCurrent = <TArgs extends unknown[]>(handle: (...args: TArgs) => void) => (...args: TArgs): void => { if (run === this.run) handle(...args); };
    return {
      onConnection: ifCurrent((state) => {
        this.isLost = state === 'lost';
        if (state === 'connected') this.patch({ phase: 'in_call' });
        // Before the first connection it is still "Connecting…".
        else if (this.snapshot.phase === 'in_call') this.patch({ phase: 'reconnecting' });
        if (state === 'lost') this.tick();
      }),
      onJoined: ifCurrent((uid) => { this.present.add(uid); this.follow(); }),
      onLeft: ifCurrent((uid) => {
        [this.present, this.withSound, this.withPicture, this.speaking].forEach((uids) => uids.delete(uid));
        this.followed.delete(uid);
        this.strangers.delete(uid);
        this.showPeople();
      }),
      onSound: ifCurrent((uid, isOn) => this.mark(this.withSound, uid, isOn)),
      onPicture: ifCurrent((uid, isOn) => this.mark(this.withPicture, uid, isOn)),
      onSpeaking: ifCurrent((who, levels) => {
        const uids = speakingUids(levels);
        if (who === 'me') {
          if (this.isMeSpeaking === uids.length > 0) return;
          this.isMeSpeaking = uids.length > 0;
        } else {
          if (isSameSet(this.speaking, uids)) return;
          this.speaking = new Set(uids);
        }
        this.showPeople();
      }),
      onTokenEnding: ifCurrent(() => { this.isTokenEnding = true; void this.beat(); }),
      onSpeakerRoute: ifCurrent((isSpeakerOn) => { if (isSpeakerOn !== this.snapshot.isSpeakerOn) this.patch({ isSpeakerOn }); }),
      onCameraFailed: ifCurrent(() => {
        if (!this.isCameraRunning()) return;
        this.wantsCamera = false;
        this.ports.engine.setCamera(false);
        this.patch({ isCameraOn: false, notice: { text: 'Your camera stopped. Another app may be using it.', canOpenSettings: false } });
        this.showPeople();
      }),
      onTick: ifCurrent(() => this.tick()),
    };
  }

  private forgetChannel(): void {
    [this.present, this.withSound, this.withPicture, this.speaking].forEach((uids) => uids.clear());
    this.isMeSpeaking = false;
    this.followed.clear();
    this.strangers.clear();
  }

  private mark(uids: Set<number>, uid: number, isOn: boolean): void {
    if (uids.has(uid) === isOn) return;
    if (isOn) uids.add(uid);
    else uids.delete(uid);
    this.showPeople();
  }

  /** Plays the people the server has in the call. Anyone else in the channel, such as someone just taken out of the group, is not heard. */
  private follow(): void {
    const participants = Object.values(this.call?.participants ?? {});
    const isShown = this.isWatching && !this.isInBackground;
    this.present.forEach((uid) => {
      const person = participants.find((participant) => participant.uid === uid);
      if (person) this.strangers.delete(uid);
      else if (!this.strangers.has(uid)) this.strangers.set(uid, { since: this.ports.now(), tries: 0 });
      const isHeard = person !== undefined;
      const size = pictureSize(isShown && person !== undefined && this.onScreen.has(person.userId), participants.length);
      const before = this.followed.get(uid) ?? { isHeard: false, size: 'none' };
      if (before.isHeard !== isHeard) this.ports.engine.setSound(uid, isHeard);
      if (before.size !== size) this.ports.engine.setPicture(uid, size);
      this.followed.set(uid, { isHeard, size });
    });
    this.showPeople();
  }

  private showPeople(): void {
    const { present, withSound, withPicture, speaking, isMeSpeaking } = this;
    this.patch({
      people: peopleOf(this.call, this.ports.viewerId, {
        present, withSound, withPicture, speaking, isMeSpeaking, isMeMuted: this.snapshot.isMuted || !this.hasMicrophone, isMyCameraOn: this.snapshot.isCameraOn,
      }),
    });
  }

  // ── The screen and the phone ──

  /** Whose boxes are on the screen: only their pictures are fetched. */
  public setOnScreen(userIds: readonly string[]): void {
    this.onScreen = new Set(userIds);
    this.follow();
  }

  public setWatching(isWatching: boolean): void {
    if (isWatching === this.isWatching) return;
    this.isWatching = isWatching;
    this.follow();
  }

  /** Another app is open: sound goes on, the camera pauses so nobody is filmed without knowing. */
  public setInBackground(isInBackground: boolean): void {
    if (isInBackground === this.isInBackground) return;
    this.isInBackground = isInBackground;
    if (this.wantsCamera && this.isEntered) this.ports.engine.setCamera(this.isCameraRunning());
    this.follow();
    if (isInBackground || !this.isEntered) return;
    this.keepAlive();
    void this.beat();
  }

  /** Android allows this only with the microphone allowed and the app on the screen; coming back tries again. */
  private keepAlive(): void {
    if (this.hasMicrophone && this.call && !this.isInBackground) this.ports.keepAlive(this.request.name, this.call.isVideo);
  }

  private isCameraRunning(): boolean {
    return this.wantsCamera && !this.isInBackground;
  }

  // ── Buttons ──

  public toggleMute(): Promise<void> {
    return this.switchDevice(async (run) => {
      if (this.hasMicrophone) {
        const isMuted = !this.snapshot.isMuted;
        this.ports.engine.setMuted(isMuted);
        this.patch({ isMuted });
        return;
      }
      const access = await this.ask(this.ports.askMicrophone);
      if (run !== this.run) return;
      if (access !== 'granted') {
        this.patch({ notice: { text: 'Ourlime may not use your microphone.', canOpenSettings: access === 'blocked' } });
        return;
      }
      this.hasMicrophone = true;
      this.ports.engine.setMicrophone(true);
      this.ports.engine.setMuted(false);
      this.keepAlive();
      this.patch({ isMuted: false });
    });
  }

  /** Works in a voice call too. */
  public toggleCamera(): Promise<void> {
    return this.switchDevice(async (run) => {
      if (!this.wantsCamera) {
        const access = await this.ask(this.ports.askCamera);
        if (run !== this.run) return;
        if (access !== 'granted') {
          this.patch({ notice: { text: 'Ourlime may not use your camera.', canOpenSettings: access === 'blocked' } });
          return;
        }
      }
      this.wantsCamera = !this.wantsCamera;
      this.ports.engine.setCamera(this.isCameraRunning());
      this.patch({ isCameraOn: this.wantsCamera });
    });
  }

  public switchCamera(): void {
    if (this.isCameraRunning()) this.ports.engine.switchCamera();
  }

  public toggleSpeaker(): void {
    const isSpeakerOn = !this.snapshot.isSpeakerOn;
    this.ports.engine.setSpeaker(isSpeakerOn);
    this.patch({ isSpeakerOn });
  }

  public closeNotice(): void {
    this.patch({ notice: null });
  }

  private async switchDevice(change: (run: number) => Promise<void>): Promise<void> {
    const { run } = this;
    if (this.snapshot.isBusy || !this.isEntered) return;
    this.patch({ isBusy: true, notice: null });
    try {
      await change(run);
    } finally {
      if (run === this.run) {
        this.patch({ isBusy: false });
        this.showPeople();
      }
    }
  }

  private patch(change: Partial<GroupCallSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    this.handlers.onChange(this.snapshot);
  }
}
