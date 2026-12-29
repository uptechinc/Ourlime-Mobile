import { beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { GroupCallSession } from './GroupCallSession';

spyOn(console, 'warn').mockImplementation(() => undefined);
const settle = async () => { for (let turn = 0; turn < 20; turn += 1) await Promise.resolve(); };
const refusal = (code, message) => Object.assign(new Error(message), { code: `functions/${code}` });

/** A server, a channel and a clock that do what a test tells them. */
function setUp(request = {}, viewerUid = 1) {
  const world = { now: 1_000_000, sessions: 0, log: [], microphone: 'granted', camera: 'granted', status: 'in_call', callId: 'k', others: {}, heartbeat: null, enter: null, over: [], snapshot: null, events: null, onCall: null, onWatchError: null };
  const callNow = (sessionId) => ({ callId: world.callId, chatId: 'c', isVideo: request.isVideo === true, startedBy: 'me', startedByName: 'Me', startedAt: 5, participants: { me: { userId: 'me', name: 'Me', profileImage: '', uid: viewerUid, sessionId, joinedAt: 1 }, ...world.others } });
  const credentials = () => ({ appId: 'app', token: `token-${world.now}`, channelName: world.callId, uid: viewerUid, expiresAt: 0 });
  const note = (name) => (...args) => { world.log.push([name, ...args]); };
  const enter = (name) => async (chatId, sessionId) => {
    world.log.push([name, sessionId]);
    if (world.enter) await world.enter();
    return { call: callNow(sessionId), credentials: credentials() };
  };
  const session = new GroupCallSession({ action: 'start_call', chatId: 'c', name: 'Team', isVideo: false, ...request }, {
    viewerId: 'me',
    engine: {
      join: async (given, devices, events) => { world.log.push(['channel', given.channelName, devices]); world.events = events; },
      renewToken: note('renew'), setMicrophone: note('microphone'), setMuted: note('muted'), setCamera: note('camera'), switchCamera: note('switch'), setSpeaker: note('speaker'), setSound: note('sound'), setPicture: note('picture'), close: note('close'),
    },
    newSessionId: () => { world.sessions += 1; return `s${world.sessions}`; },
    now: () => world.now,
    askMicrophone: async () => world.microphone,
    askCamera: async () => world.camera,
    start: enter('start'),
    join: enter('join'),
    heartbeat: async () => { world.log.push(['beat']); if (world.heartbeat) return world.heartbeat(); return { status: world.status, credentials: world.status === 'in_call' ? credentials() : null }; },
    leave: async (chatId, sessionId) => { world.log.push(['leave', sessionId]); },
    watch: (chatId, onCall, onError) => { world.log.push(['watch']); world.onCall = onCall; world.onWatchError = onError; return () => { world.onCall = null; }; },
    keepAlive: note('keepAlive'), stopKeepAlive: note('stopKeepAlive'),
  }, { onChange: (snapshot) => { world.snapshot = snapshot; }, onOver: (message) => world.over.push(message) });
  const of = (name) => world.log.filter(([entry]) => entry === name);
  const other = (userId, uid) => ({ [userId]: { userId, name: userId, profileImage: '', uid, sessionId: `s-${userId}`, joinedAt: uid } });
  return { world, session, of, other, callNow, wait: async (ms) => { world.now += ms; session.tick(); await settle(); } };
}

async function inCall(request) {
  const set = setUp(request);
  await set.session.enter();
  set.world.events.onConnection('connected');
  return set;
}

describe('entering', () => {
  test('microphone, server, channel; then in the call', async () => {
    const { world, session, of } = setUp();
    await session.enter();
    expect(world.snapshot).toMatchObject({ phase: 'connecting', startedAt: 5, isSpeakerOn: false });
    expect(of('channel')[0][2]).toEqual({ hasMicrophone: true, isMuted: false, isCameraOn: false, isSpeakerOn: false });
    world.events.onConnection('connected');
    expect(world.snapshot.phase).toBe('in_call');
    expect(of('keepAlive')).toEqual([['keepAlive', 'Team', false]]);
  });

  test('without the microphone nothing reaches the server; listening works, and does not claim the microphone', async () => {
    const { world, session, of } = setUp();
    world.microphone = 'blocked';
    await session.enter();
    expect(world.snapshot).toMatchObject({ phase: 'failed', canJoinWithoutMicrophone: true, canOpenSettings: true });
    expect(of('start')).toEqual([]);
    await session.enter(true);
    expect(of('channel')[0][2].hasMicrophone).toBe(false);
    expect(of('keepAlive')).toEqual([]);
    expect(world.snapshot.people[0].isMuted).toBe(true);
    world.microphone = 'granted';
    await session.toggleMute();
    expect(of('microphone')).toEqual([['microphone', true]]);
    expect(of('keepAlive')).toHaveLength(1);
    expect(world.snapshot.people[0].isMuted).toBe(false);
  });

  test('a video call goes on without a camera', async () => {
    const { world, session, of } = setUp({ isVideo: true });
    world.camera = 'denied';
    await session.enter();
    expect(of('channel')[0][2]).toMatchObject({ isCameraOn: false, isSpeakerOn: true });
    expect(world.snapshot.notice).toMatchObject({ canOpenSettings: false });
  });

  test('a refusal shows the server\'s words and tells it nothing; no answer tells it that I left', async () => {
    const refused = setUp();
    refused.world.enter = async () => { throw refusal('failed-precondition', 'This call is full. Up to 32 people can be in it.'); };
    await refused.session.enter();
    expect(refused.world.snapshot).toMatchObject({ phase: 'failed', message: 'This call is full. Up to 32 people can be in it.' });
    expect(refused.of('leave')).toEqual([]);

    const offline = setUp();
    offline.world.enter = async () => { throw refusal('internal', 'internal'); };
    await offline.session.enter();
    expect(offline.world.snapshot.message).toContain('Check your connection');
    expect(offline.of('leave')).toEqual([['leave', 's1']]);
    offline.world.enter = null;
    await offline.session.enter();
    expect(offline.of('start')).toEqual([['start', 's1'], ['start', 's2']]);
    expect(offline.of('channel')).toHaveLength(1);
  });

  test('leaving while the server still answers does not leave me in the call', async () => {
    const { world, session, of } = setUp();
    let answer;
    world.enter = () => new Promise((resolve) => { answer = resolve; });
    const entering = session.enter();
    await settle();
    await session.leave();
    answer();
    await entering;
    expect(of('leave')).toEqual([['leave', 's1']]);
    expect(of('channel')).toEqual([]);
  });
});

describe('keeping the place', () => {
  let set;
  beforeEach(async () => { set = await inCall(); });

  test('a heartbeat every 30 seconds, and a new token when it is two minutes old', async () => {
    await set.wait(29_000);
    expect(set.of('beat')).toHaveLength(0);
    for (let beat = 1; beat <= 4; beat += 1) await set.wait(30_000);
    expect(set.of('beat')).toHaveLength(4);
    expect(set.of('renew')).toHaveLength(1);
  });

  test('a token about to end is replaced at once', async () => {
    set.world.events.onTokenEnding();
    await settle();
    expect(set.of('renew')).toHaveLength(1);
  });

  test('let go after silence: joins again with the same session and stays in the channel', async () => {
    set.world.status = 'left';
    await set.wait(30_000);
    expect(set.of('join')).toEqual([['join', 's1']]);
    expect(set.of('channel')).toHaveLength(1);
    expect(set.world.over).toEqual([]);
  });

  test('let go and the call was started anew: moves to the new channel', async () => {
    set.world.status = 'left';
    set.world.callId = 'k2';
    await set.wait(30_000);
    expect(set.of('channel').map(([, channelName]) => channelName)).toEqual(['k', 'k2']);
  });

  test('ended, on another device, or taken out of the group: closes and says why', async () => {
    for (const [status, words] of [['ended', 'The call has ended.'], ['elsewhere', 'You joined this call on another device.']]) {
      const { world, of, wait } = await inCall();
      world.status = status;
      await wait(30_000);
      expect(world.over).toEqual([words]);
      expect(of('leave')).toEqual([]);
      expect(of('close').length).toBeGreaterThan(1);
    }
    set.world.heartbeat = async () => { throw refusal('permission-denied', 'You are no longer in this group.'); };
    set.world.onCall(null);
    await settle();
    expect(set.world.over).toEqual(['You are no longer in this group.']);
  });

  test('no connection: the call goes on, and a lost channel is entered again as soon as the server answers', async () => {
    set.world.heartbeat = async () => { throw refusal('internal', 'internal'); };
    set.world.events.onConnection('reconnecting');
    expect(set.world.snapshot.phase).toBe('reconnecting');
    await set.wait(30_000);
    set.world.events.onConnection('lost');
    await set.wait(6_000);
    expect(set.world.over).toEqual([]);
    set.world.heartbeat = null;
    await set.wait(6_000);
    expect(set.of('channel')).toHaveLength(2);
    set.world.events.onConnection('connected');
    expect(set.world.snapshot.phase).toBe('in_call');
  });

  test('a heartbeat that never answers does not stop the next ones', async () => {
    set.world.heartbeat = () => new Promise(() => undefined);
    await set.wait(30_000);
    await set.wait(30_000);
    await set.wait(30_000);
    expect(set.of('beat')).toHaveLength(2);
  });

  test('a listener that failed is opened again', async () => {
    set.world.onWatchError();
    await settle();
    expect(set.of('watch')).toHaveLength(2);
  });

  test('leaving tells the server and frees the microphone; later answers change nothing', async () => {
    await set.session.leave();
    expect(set.of('leave')).toEqual([['leave', 's1']]);
    const before = set.world.log.length;
    set.world.events.onConnection('lost');
    await set.wait(60_000);
    expect(set.world.log).toHaveLength(before);
  });
});

describe('the others', () => {
  test('only people the server has in the call are heard; pictures only while their box is on the screen', async () => {
    const { world, session, of, other, callNow } = await inCall();
    world.others = other('bo', 2);
    world.onCall(callNow('s1'));
    world.events.onJoined(2);
    world.events.onJoined(9);
    expect(of('sound')).toEqual([['sound', 2, true]]);
    expect(of('picture')).toEqual([]);
    session.setOnScreen(['me', 'bo']);
    expect(of('picture')).toEqual([['picture', 2, 'sharp']]);
    session.setWatching(false);
    expect(of('picture').at(-1)).toEqual(['picture', 2, 'none']);
    world.others = {};
    world.onCall(callNow('s1'));
    expect(of('sound').at(-1)).toEqual(['sound', 2, false]);
    expect(world.snapshot.people.map(({ userId }) => userId)).toEqual(['me']);
  });

  test('someone missing from a list that stands still: asks for the list, at most three times', async () => {
    const { world, of, other, wait } = await inCall();
    world.events.onJoined(2);
    await wait(2_000);
    expect(of('join')).toEqual([]);
    world.others = other('bo', 2);
    await wait(3_000);
    expect(of('join')).toEqual([['join', 's1']]);
    expect(of('sound')).toEqual([['sound', 2, true]]);
    world.events.onJoined(9);
    for (let turn = 0; turn < 10; turn += 1) await wait(16_000);
    expect(of('join')).toHaveLength(4);
  });

  test('mute, speaking and camera of the others', async () => {
    const { world, other, callNow } = await inCall();
    world.others = other('bo', 2);
    world.onCall(callNow('s1'));
    world.events.onJoined(2);
    world.events.onSound(2, true);
    world.events.onPicture(2, true);
    world.events.onSpeaking('others', [{ uid: 2, volume: 120 }]);
    expect(world.snapshot.people[1]).toMatchObject({ isMuted: false, isSpeaking: true, hasVideo: true });
    world.events.onSpeaking('me', [{ uid: 0, volume: 200 }]);
    expect(world.snapshot.people.map(({ isSpeaking }) => isSpeaking)).toEqual([true, true]);
    world.events.onSpeaking('others', []);
    world.events.onLeft(2);
    expect(world.snapshot.people[1]).toMatchObject({ isConnected: false, isMuted: true, isSpeaking: false, hasVideo: false });
  });
});

describe('the phone', () => {
  test('another app: the camera pauses, sound goes on, and coming back brings the picture and a heartbeat', async () => {
    const { world, session, of } = await inCall({ isVideo: true });
    session.setInBackground(true);
    expect(of('camera')).toEqual([['camera', false]]);
    expect(world.snapshot.isCameraOn).toBe(true);
    world.events.onCameraFailed();
    expect(world.snapshot.isCameraOn).toBe(true);
    session.setInBackground(false);
    await settle();
    expect(of('camera').at(-1)).toEqual(['camera', true]);
    expect(of('beat')).toHaveLength(1);
  });

  test('the channel\'s own clock keeps the heartbeat going while timers stand still', async () => {
    const { world, session, of } = await inCall();
    session.setInBackground(true);
    world.now += 31_000;
    world.events.onTick();
    await settle();
    expect(of('beat')).toHaveLength(1);
  });

  test('buttons', async () => {
    const { world, session, of } = await inCall();
    await session.toggleMute();
    expect(world.snapshot).toMatchObject({ isMuted: true, isBusy: false });
    expect(world.snapshot.people[0].isMuted).toBe(true);
    await session.toggleCamera();
    expect(world.snapshot.people[0].hasVideo).toBe(true);
    session.switchCamera();
    await session.toggleCamera();
    session.switchCamera();
    expect(of('switch')).toHaveLength(1);
    session.toggleSpeaker();
    expect(world.snapshot.isSpeakerOn).toBe(true);
    world.events.onSpeakerRoute(false);
    expect(world.snapshot.isSpeakerOn).toBe(false);
    world.camera = 'blocked';
    await session.toggleCamera();
    expect(world.snapshot).toMatchObject({ isCameraOn: false, notice: { canOpenSettings: true } });
  });
});
