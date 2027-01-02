import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Vibration } from 'react-native';
import { onAuthStateChanged } from 'firebase/auth';
import { useRouter } from 'expo-router';
import { doc, updateDoc, serverTimestamp, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from '@/lib/firebaseConfig';
import { agoraCallService } from '@/lib/services/AgoraCallService';
import { callService } from '@/lib/services/CallService';
import { groupCallService } from '@/lib/services/GroupCallService';
import { nativeCallService } from '@/lib/services/NativeCallService';
import { pictureInPictureService } from '@/lib/services/PictureInPictureService';
import { AppServerError } from '@/lib/services/AppServerService';
import { DiagnosticLogService } from '@/lib/services/DiagnosticLogService';
import { useCallStore } from '@/lib/store/useCallStore';
import { toast } from 'sonner-native';
import { createPlacingSession, isPlacingCall } from '@/lib/calls/placingCall';
import { keepStoppingCall } from '@/lib/calls/stopCall';
import type { CallAction, CallParticipant, CallPushPayload, CallSession, CallType } from '@/lib/types/call';

type CallContextValue = {
  /** `callee` is who the call screen shows until the server has made the call. */
  startCall: (callee: CallParticipant, type: CallType) => Promise<void>;
  answerCall: () => Promise<void>;
  declineCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleVideo: () => void;
  toggleSpeaker: () => void;
  switchCamera: () => void;
  minimize: () => void;
  restore: () => void;
  swapVideoFocus: () => void;
};

type CallProviderProps = { children: ReactNode };

/** Ends a ringing call in the database itself: the rules allow nothing else, and only the two people in it. */
const endRingingCall = (callId: string, endReason: 'declined' | 'canceled'): Promise<void> =>
  updateDoc(doc(db, 'calls', callId), { state: 'ended', endReason, endedAt: serverTimestamp() });

const CallContext = createContext<CallContextValue | null>(null);

export function CallProvider({ children }: CallProviderProps) {
  const router = useRouter();
  const logger = useMemo(() => DiagnosticLogService.getInstance(), []);
  const callUnsubscribeRef = useRef<Unsubscribe | null>(null);
  const incomingCallUnsubscribeRef = useRef<Unsubscribe | null>(null);
  const expiryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const operationRef = useRef<Promise<void> | null>(null);
  const postCallNavigationIdsRef = useRef(new Set<string>());
  const session = useCallStore((state) => state.session);
  const connectionStatus = useCallStore((state) => state.connectionStatus);

  const scheduleAnsweredCallChat = useCallback((completedSession: CallSession) => {
    const wasAnswered = completedSession.state === 'active' || completedSession.answeredAtMs !== null;
    if (!wasAnswered || postCallNavigationIdsRef.current.has(completedSession.id)) return;
    const currentUserId = auth.currentUser?.uid;
    const peerId = completedSession.caller.userId === currentUserId ? completedSession.callee.userId : completedSession.caller.userId;
    if (!peerId) return;
    postCallNavigationIdsRef.current.add(completedSession.id);
    setTimeout(() => router.push({ pathname: '/chat/[id]', params: { id: peerId } }), 400);
  }, [router]);

  const subscribeToCall = useCallback((callId: string) => {
    callUnsubscribeRef.current?.();
    callUnsubscribeRef.current = callService.subscribe(callId, (nextSession) => {
      const currentSession = useCallStore.getState().session;
      // Once this call has ended (or the screen was already closed), later snapshots of the same call document
      // must not bring the call screen back. This was the "call screen shows twice" bug.
      if (!currentSession || currentSession.id !== nextSession.id || currentSession.state === 'ended') return;
      if (nextSession.state !== 'ringing') agoraCallService.stopRingback();
      useCallStore.getState().setSession(nextSession);
      if (nextSession.state === 'connecting') useCallStore.getState().setConnectionStatus('connecting');
      if (nextSession.state === 'active') {
        useCallStore.getState().setConnectionStatus('active');
        void nativeCallService.markConnected(nextSession.id);
      }
      if (nextSession.state === 'ended') {
        scheduleAnsweredCallChat(currentSession?.id === nextSession.id
          ? { ...nextSession, answeredAtMs: nextSession.answeredAtMs ?? currentSession.answeredAtMs ?? (currentSession.state === 'active' ? Date.now() : null) }
          : nextSession);
        callUnsubscribeRef.current?.();
        callUnsubscribeRef.current = null;
        void agoraCallService.leave();
        void nativeCallService.endNativeCall(nextSession.id, nextSession.endReason);
        useCallStore.getState().setConnectionStatus('ending');
        setTimeout(() => {
          if (useCallStore.getState().session?.id === nextSession.id) useCallStore.getState().reset();
        }, 350);
      } else if (currentSession?.state === 'ringing' && nextSession.state === 'connecting' && nextSession.answeredByDeviceId) {
        void callService.getDeviceId().then((deviceId) => {
          if (nextSession.answeredByDeviceId !== deviceId && auth.currentUser?.uid === nextSession.callee.userId) {
            void nativeCallService.endNativeCall(nextSession.id, 'answered_elsewhere');
            void agoraCallService.leave();
            useCallStore.getState().reset();
          }
        });
      }
    }, (message) => useCallStore.getState().setError(message));
  }, [scheduleAnsweredCallChat]);

  const joinRtc = useCallback(async (activeSession: CallSession) => {
    // One call at a time, and both kinds share one engine: answering this one leaves the group call.
    void groupCallService.leave();
    const credentials = await callService.getRtcCredentials(activeSession.id);
    const peer = activeSession.caller.userId === auth.currentUser?.uid ? activeSession.callee : activeSession.caller;
    await agoraCallService.join(credentials, activeSession.type, peer.displayName || peer.userName, {
      onConnected: () => {
        const current = useCallStore.getState().session;
        if (current?.state === 'connecting') {
          useCallStore.getState().setConnectionStatus('active');
          void callService.updateCall(activeSession.id, 'connected').catch((error: unknown) => logger.error('CallCoordinator', 'connected', error, { callId: activeSession.id }));
        }
        if (current?.state === 'connecting' || current?.state === 'active') void nativeCallService.markConnected(activeSession.id);
      },
      onRemoteJoined: (uid) => {
        agoraCallService.stopRingback();
        useCallStore.getState().setRemoteUid(uid);
      },
      onRemoteLeft: () => useCallStore.getState().setRemoteUid(null),
      onError: (message) => useCallStore.getState().setError(message),
      onLocalPreviewReady: () => useCallStore.getState().setLocalPreviewReady(true),
      onRemoteVideoChanged: (ready) => useCallStore.getState().setRemoteVideoReady(ready),
    });
    // Mute, camera and speaker can be tapped before there is an engine to tell.
    const { session: joined, isMuted, isVideoMuted, isSpeakerEnabled } = useCallStore.getState();
    if (joined?.id !== activeSession.id) return;
    if (isMuted) agoraCallService.setMuted(true);
    if (isVideoMuted) agoraCallService.setVideoMuted(true);
    if (isSpeakerEnabled) agoraCallService.setSpeakerEnabled(true);
  }, [logger]);

  const handleIncomingPayload = useCallback(async (payload: CallPushPayload) => {
    if (payload.type === 'call_state') {
      if (payload.state === 'ended') {
        await nativeCallService.endNativeCall(payload.callId, payload.endReason ?? null);
        const currentSession = useCallStore.getState().session;
        if (currentSession?.id === payload.callId) {
          scheduleAnsweredCallChat(currentSession);
          void agoraCallService.leave();
          useCallStore.getState().reset();
        }
      }
      return;
    }
    try {
      const incomingSession = await callService.getCall(payload.callId);
      const currentUserId = auth.currentUser?.uid;
      if (!currentUserId
        || incomingSession.callee.userId !== currentUserId
        || incomingSession.caller.userId === currentUserId
        || incomingSession.state !== 'ringing'
        || incomingSession.expiresAtMs <= Date.now()) return;
      useCallStore.getState().setSession(incomingSession);
      useCallStore.getState().setConnectionStatus('ringing');
      subscribeToCall(incomingSession.id);
    } catch (error: unknown) {
      logger.error('CallCoordinator', 'incoming', error, { callId: payload.callId });
    }
  }, [logger, scheduleAnsweredCallChat, subscribeToCall]);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (user) {
        incomingCallUnsubscribeRef.current?.();
        incomingCallUnsubscribeRef.current = callService.subscribeToIncomingCalls(user.uid, (incomingSession) => {
          if (incomingSession.callee.userId !== user.uid || incomingSession.caller.userId === user.uid) return;
          if (incomingSession.state === 'ended') {
            void agoraCallService.leave().catch(() => {});
            Vibration.cancel();
            useCallStore.getState().reset();
            return;
          }
          const current = useCallStore.getState().session;
          if (current?.id === incomingSession.id && current.state !== 'ended') return;
          useCallStore.getState().setSession(incomingSession);
          useCallStore.getState().setConnectionStatus('ringing');
          subscribeToCall(incomingSession.id);
          void nativeCallService.displayIncomingCallForSession(incomingSession);
        }, (error) => {
          logger.warn('CallCoordinator', 'incoming-listener', { message: error });
        });

        void nativeCallService.initialize({
          onIncomingCall: (payload) => { void handleIncomingPayload(payload); },
          onAnswer: (callId) => {
            void callService.getCall(callId).then((current) => {
              if (current.callee.userId !== auth.currentUser?.uid || current.caller.userId === auth.currentUser?.uid) {
                throw new Error('This call is not addressed to the current account.');
              }
              useCallStore.getState().setSession(current);
              subscribeToCall(callId);
              return callService.updateCall(callId, 'answer');
            }).then((answered) => {
              useCallStore.getState().setSession(answered);
              return joinRtc(answered);
            }).catch((error: unknown) => {
              // Answered on another device, or no longer ringing.
              if (error instanceof AppServerError && error.code === 'failed-precondition') {
                void nativeCallService.endNativeCall(callId, 'answered_elsewhere');
                void agoraCallService.leave();
                useCallStore.getState().reset();
              }
              logger.error('CallCoordinator', 'native-answer', error, { callId });
            });
          },
          onDecline: (callId) => {
            void callService.getCall(callId).then((current) => callService.updateCall(callId, current.state === 'ringing' ? (current.caller.userId === auth.currentUser?.uid ? 'cancel' : 'decline') : 'end')).catch((error: unknown) => logger.error('CallCoordinator', 'native-end', error, { callId }));
          },
          onTimeout: (callId) => {
            void callService.updateCall(callId, 'expire').catch((error: unknown) => logger.error('CallCoordinator', 'native-timeout', error, { callId }));
          },
        }).catch((error: unknown) => logger.warn('CallCoordinator', 'native-unavailable', { message: error instanceof Error ? error.message : String(error) }));
      } else {
        incomingCallUnsubscribeRef.current?.();
        incomingCallUnsubscribeRef.current = null;
        callUnsubscribeRef.current?.();
        callUnsubscribeRef.current = null;
        void agoraCallService.leave();
        nativeCallService.dispose();
        useCallStore.getState().reset();
      }
    });
    return () => {
      unsubscribeAuth();
      incomingCallUnsubscribeRef.current?.();
      incomingCallUnsubscribeRef.current = null;
      callUnsubscribeRef.current?.();
      if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current);
      void agoraCallService.leave();
      nativeCallService.dispose();
    };
  }, [handleIncomingPayload, joinRtc, logger, subscribeToCall]);

  // Picture-in-picture: pressing Home during a live video call (mine ringing out, connecting or active) shrinks the
  // app into a floating window with both videos. Not while someone else's call is still ringing for me.
  const isIncomingRinging = session?.state === 'ringing' && session.callee.userId === auth.currentUser?.uid;
  const isPictureInPictureAllowed = session?.type === 'video' && !isIncomingRinging
    && (connectionStatus === 'ringing' || connectionStatus === 'connecting' || connectionStatus === 'active');
  useEffect(() => {
    void pictureInPictureService.setEnabled(isPictureInPictureAllowed);
  }, [isPictureInPictureAllowed]);

  useEffect(() => pictureInPictureService.subscribe((isInPictureInPicture) => {
    useCallStore.getState().setPictureInPicture(isInPictureInPicture);
  }), []);

  useEffect(() => {
    if (session?.state === 'ringing' && session.callee.userId === auth.currentUser?.uid) {
      Vibration.vibrate([0, 500, 1000], true);
    } else {
      Vibration.cancel();
    }
    return () => {
      Vibration.cancel();
    };
  }, [session?.callee.userId, session?.state]);

  // Incoming video call: show my own camera while it rings. join() reuses this engine when I answer; every
  // non-answer exit (decline, cancel, expiry, answered elsewhere) calls leave(), which turns the camera off.
  const ringingVideoCallId = session?.type === 'video' && session.state === 'ringing' && session.callee.userId === auth.currentUser?.uid
    ? session.id : null;
  useEffect(() => {
    // In a group call the camera and the engine are in use.
    if (!ringingVideoCallId || groupCallService.isInCall()) return;
    const isStillRinging = () => {
      const current = useCallStore.getState().session;
      return current?.id === ringingVideoCallId && current.state === 'ringing';
    };
    void (async () => {
      try {
        // The public App ID starts the camera the moment it rings; the server round trip is only a fallback.
        const appId = callService.getPublicAgoraAppId() ?? (await callService.getRtcCredentials(ringingVideoCallId)).appId;
        if (!isStillRinging()) return;
        await agoraCallService.startPreview(appId, () => useCallStore.getState().setLocalPreviewReady(true));
        const current = useCallStore.getState().session;
        if (current?.id !== ringingVideoCallId) await agoraCallService.leave();
      } catch (error: unknown) {
        logger.warn('CallCoordinator', 'ringing-preview', { callId: ringingVideoCallId, message: error instanceof Error ? error.message : String(error) });
      }
    })();
  }, [logger, ringingVideoCallId]);

  useEffect(() => {
    if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current);
    if (!session || session.state !== 'ringing' || isPlacingCall(session)) return;
    const remainingMs = Math.max(0, session.expiresAtMs - Date.now());
    expiryTimerRef.current = setTimeout(() => {
      if (useCallStore.getState().session?.id !== session.id) return;
      void (async () => {
        try {
          const expired = await callService.updateCall(session.id, 'expire');
          nativeCallService.endNativeCall(expired.id, expired.endReason);
        } finally {
          void agoraCallService.leave();
          useCallStore.getState().reset();
        }
      })();
    }, remainingMs);
    return () => { if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current); };
  }, [session]);

  const runExclusive = useCallback(async (operation: () => Promise<void>) => {
    if (operationRef.current) return operationRef.current;
    const pending = (async () => {
      try {
        await operation();
      } finally {
        operationRef.current = null;
      }
    })();
    operationRef.current = pending;
    return pending;
  }, []);

  const placeCall = useCallback((callee: CallParticipant, type: CallType) => runExclusive(async () => {
    if (groupCallService.isInCall()) {
      toast.error('Leave the call you are in first.');
      return;
    }
    const callerId = auth.currentUser?.uid;
    const existing = useCallStore.getState().session;
    if (!callerId || (existing && existing.state !== 'ended')) return;
    // Nothing of a call that just ended (muted, its video, its error) stays on the new one.
    useCallStore.getState().reset();
    // The call screen opens on the tap; the server, the microphone and the camera get ready behind it.
    const placing = createPlacingSession(callerId, callee, type);
    useCallStore.getState().setSession(placing);
    useCallStore.getState().setConnectionStatus('connecting');
    let createdId: string | null = null;
    try {
      if (!agoraCallService.isAvailable()) throw new Error('Calls require an Ourlime development or production build.');
      const appId = callService.getPublicAgoraAppId();
      const isStillPlacing = (): boolean => useCallStore.getState().session === placing;
      void (type === 'video' && appId
        ? agoraCallService.startPreview(appId, () => { if (isStillPlacing()) useCallStore.getState().setLocalPreviewReady(true); })
        : agoraCallService.prepareVoice()
      ).catch((error: unknown) => logger.warn('CallCoordinator', 'prepare', { message: error instanceof Error ? error.message : String(error) }));
      const created = await callService.createCall(callee.userId, type);
      createdId = created.id;
      if (!isStillPlacing()) {
        // Hung up, or answered somebody else, before the server had made the call: stop it ringing over there.
        const cancel = (): Promise<CallSession> => callService.updateCall(created.id, 'cancel');
        await cancel().catch((error: unknown) => {
          logger.error('CallCoordinator', 'cancel-placed', error, { callId: created.id });
          // Goes on behind the next call, which does not have to wait for it.
          void keepStoppingCall({ askServer: cancel, writeDirectly: () => endRingingCall(created.id, 'canceled') });
        });
        return;
      }
      useCallStore.getState().setSession(created);
      useCallStore.getState().setConnectionStatus('ringing');
      subscribeToCall(created.id);
      await nativeCallService.startOutgoingCall(created);
      await joinRtc(created);
      // The caller hears the ringback tone until the other phone answers.
      const { session: current, connectionStatus: status } = useCallStore.getState();
      if (current?.id === created.id && current.state === 'ringing' && status !== 'ending') void agoraCallService.startRingback();
    } catch (error: unknown) {
      logger.error('CallCoordinator', 'start', error, { stack: error instanceof Error ? error.stack ?? null : null });
      const message = error instanceof Error ? error.message : 'The call could not be started.';
      const current = useCallStore.getState().session;
      if (current === placing) {
        // Refused before any call existed (e.g. already calling them on another device): close the screen and say why.
        await agoraCallService.leave().catch(() => {});
        useCallStore.getState().reset();
        toast.error(message);
      } else if (current && current.id === createdId) useCallStore.getState().setError(message);
    }
  }), [joinRtc, logger, runExclusive, subscribeToCall]);

  const startCall = useCallback(async (callee: CallParticipant, type: CallType) => {
    // The call hung up a moment ago is still being cancelled on the server.
    if (!useCallStore.getState().session && operationRef.current) await operationRef.current;
    return placeCall(callee, type);
  }, [placeCall]);

  const performAction = useCallback(async (action: CallAction) => runExclusive(async () => {
    const current = useCallStore.getState().session;
    if (!current) return;
    try {
      useCallStore.getState().setConnectionStatus(action === 'answer' ? 'connecting' : 'ending');
      const updated = await callService.updateCall(current.id, action).catch(() => null);
      if (action === 'answer') {
        if (updated) {
          useCallStore.getState().setSession(updated);
          await joinRtc(updated);
        } else {
          useCallStore.getState().setConnectionStatus('active');
        }
      } else {
        scheduleAnsweredCallChat(current);
        // Fallback for a ringing call only (the rules allow nothing else): the person called declines, the caller cancels.
        const endDirectly = current.state === 'ringing' && (action === 'decline' || action === 'cancel')
          ? () => endRingingCall(current.id, action === 'decline' ? 'declined' : 'canceled')
          : undefined;
        if (updated) void endDirectly?.().catch(() => undefined);
        else void keepStoppingCall({ askServer: () => callService.updateCall(current.id, action), writeDirectly: endDirectly });
        callUnsubscribeRef.current?.();
        callUnsubscribeRef.current = null;
        await agoraCallService.leave().catch(() => {});
        if (updated) await nativeCallService.endNativeCall(updated.id, updated.endReason).catch(() => {});
        useCallStore.getState().reset();
      }
    } catch (error: unknown) {
      if (action !== 'answer' && action !== 'connected') {
        await agoraCallService.leave().catch(() => {});
        useCallStore.getState().reset();
      } else {
        useCallStore.getState().setError(error instanceof Error ? error.message : 'The call action failed.');
      }
    }
  }), [joinRtc, runExclusive, scheduleAnsweredCallChat]);

  const answerCall = useCallback(() => performAction('answer'), [performAction]);
  const declineCall = useCallback(() => performAction('decline'), [performAction]);
  const endCall = useCallback(async () => {
    const current = useCallStore.getState().session;
    if (current && isPlacingCall(current)) {
      // placeCall sees that its screen is gone and cancels the call once the server has made it.
      useCallStore.getState().reset();
      await agoraCallService.leave().catch(() => {});
      return;
    }
    // Still joining: hang up right after, instead of losing the tap.
    if (current && operationRef.current) {
      useCallStore.getState().setConnectionStatus('ending');
      await operationRef.current;
      if (useCallStore.getState().session?.id !== current.id) return;
    }
    return performAction(current?.state === 'ringing' && current.caller.userId === auth.currentUser?.uid ? 'cancel' : 'end');
  }, [performAction]);
  const toggleMute = useCallback(() => { const next = !useCallStore.getState().isMuted; agoraCallService.setMuted(next); useCallStore.getState().setMuted(next); }, []);
  const toggleVideo = useCallback(() => { const next = !useCallStore.getState().isVideoMuted; agoraCallService.setVideoMuted(next); useCallStore.getState().setVideoMuted(next); }, []);
  const toggleSpeaker = useCallback(() => { const next = !useCallStore.getState().isSpeakerEnabled; agoraCallService.setSpeakerEnabled(next); useCallStore.getState().setSpeakerEnabled(next); }, []);
  const switchCamera = useCallback(() => { void agoraCallService.switchCamera(); }, []);
  const minimize = useCallback(() => useCallStore.getState().setMinimized(true), []);
  const restore = useCallback(() => useCallStore.getState().setMinimized(false), []);
  const swapVideoFocus = useCallback(() => useCallStore.getState().setLocalPrimary(!useCallStore.getState().isLocalPrimary), []);

  const value = useMemo<CallContextValue>(() => ({ startCall, answerCall, declineCall, endCall, toggleMute, toggleVideo, toggleSpeaker, switchCamera, minimize, restore, swapVideoFocus }), [answerCall, declineCall, endCall, minimize, restore, startCall, swapVideoFocus, switchCamera, toggleMute, toggleSpeaker, toggleVideo]);
  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCallCoordinator(): CallContextValue {
  const context = useContext(CallContext);
  if (!context) throw new Error('CallProvider is required');
  return context;
}
