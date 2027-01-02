import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner-native';
import { directForwardText, toForwardDraft } from '@/components/chat/group/conversation/conversationRules';
import { useGroupChatRows } from '@/lib/hooks/useGroupChat';
import { messagingService, type ConversationEntry } from '@/lib/messaging/MessagingService';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import { messagingEligibilityService } from '@/lib/services/MessagingEligibilityService';
import { useResourceStore } from '@/lib/store/useResourceStore';
import type { GroupChatKind, GroupMessage } from '@/lib/types/groupChat';

export type ForwardTarget = {
  key: string;
  id: string;
  name: string;
  detail: string;
  image: string;
  /** null for a 1:1 chat. */
  group: { kind: GroupChatKind; communityImageUrl: string } | null;
  lastActivityAt: number;
};
export type ForwardState = 'sending' | 'sent';

const personName = (person: ConversationEntry): string => [person.firstName, person.lastName].filter(Boolean).join(' ') || person.userName || 'Member';

/** The chats messages can be sent on to (latest first), and sending it. */
export function useForwardTargets(userId: string, fromChatId: string, messages: readonly GroupMessage[], search: string) {
  const { rows } = useGroupChatRows();
  const savedPeople = useResourceStore((state) => state.conversations.data);
  const [loadedPeople, setLoadedPeople] = useState<ConversationEntry[] | null>(null);
  const [states, setStates] = useState<{ [key: string]: ForwardState }>({});
  // The same id when a send is tried again, so it can't arrive twice.
  const messageIdsRef = useRef(new Map<string, string>());
  /** One new album id per album and chat, so its photos stay one album there. */
  const albumIdsRef = useRef(new Map<string, string>());
  /** What each chat already has, so trying again after a failure goes on where it stopped. */
  const sentRef = useRef(new Set<string>());
  const needsPeople = savedPeople === null;

  useEffect(() => {
    if (!needsPeople) return;
    let isCurrent = true;
    void messagingService.fetchConversations(userId).then((people) => { if (isCurrent) setLoadedPeople(people); }, (error: unknown) => {
      console.error('[useForwardTargets.loadPeople] Error:', error);
      if (isCurrent) setLoadedPeople([]);
    });
    return () => { isCurrent = false; };
  }, [needsPeople, userId]);

  const people = savedPeople ?? loadedPeople;
  /** The place of each chat when the sheet opened: sending to a chat makes it the latest, and the rows must not jump then. */
  const [placeOf, setPlaceOf] = useState<ReadonlyMap<string, number> | null>(null);
  const targets = useMemo((): ForwardTarget[] => {
    const groups = rows.filter((row) => row.chatId !== fromChatId && (row.kind !== 'announcements' || row.role === 'admin')).map((row): ForwardTarget => ({
      key: `group:${row.chatId}`, id: row.chatId, name: row.name, detail: row.communityTitle, image: row.imageUrl, group: { kind: row.kind, communityImageUrl: row.communityImageUrl }, lastActivityAt: row.lastActivityAt,
    }));
    const direct = (people ?? []).map((person): ForwardTarget => ({
      key: `person:${person.uid}`, id: person.uid, name: personName(person), detail: person.userName ? `@${person.userName}` : '', image: person.profilePicture ?? '', group: null, lastActivityAt: person.lastMessageTime?.toMillis() ?? 0,
    }));
    const place = (target: ForwardTarget): number => placeOf?.get(target.key) ?? Number.MAX_SAFE_INTEGER;
    return [...groups, ...direct].sort((left, right) => place(left) - place(right) || right.lastActivityAt - left.lastActivityAt || left.name.localeCompare(right.name));
  }, [fromChatId, people, placeOf, rows]);
  if (placeOf === null && people !== null && targets.length > 0) setPlaceOf(new Map(targets.map((target, index) => [target.key, index])));

  const wanted = search.trim().toLocaleLowerCase();
  const shown = useMemo(() => (wanted ? targets.filter((target) => `${target.name} ${target.detail}`.toLocaleLowerCase().includes(wanted)) : targets), [targets, wanted]);

  const send = async (target: ForwardTarget): Promise<void> => {
    if (states[target.key]) return;
    setStates((current) => ({ ...current, [target.key]: 'sending' }));
    try {
      // One after the other, so they arrive in order.
      for (const message of messages) {
        const sendKey = `${target.key}:${message.id}`;
        if (sentRef.current.has(sendKey)) continue;
        const albumKey = `${target.key}:${message.albumId ?? ''}`;
        if (message.albumId && !albumIdsRef.current.has(albumKey)) albumIdsRef.current.set(albumKey, groupChatService.newId());
        const draft = toForwardDraft(message, albumIdsRef.current.get(albumKey));
        if (target.group) {
          const messageId = messageIdsRef.current.get(sendKey) ?? groupChatService.newId();
          messageIdsRef.current.set(sendKey, messageId);
          await groupChatService.send(target.id, messageId, draft);
        } else await messagingService.sendMessage(target.id, directForwardText(message), userId, undefined, draft.attachment, draft.sticker ? { type: 'sticker', ...draft.sticker } : undefined, draft.voiceNote ? { type: 'voiceNote', ...draft.voiceNote } : undefined, true, { albumId: draft.albumId, location: message.location, contact: message.contact });
        sentRef.current.add(sendKey);
      }
      setStates((current) => ({ ...current, [target.key]: 'sent' }));
    } catch (error: unknown) {
      console.error('[useForwardTargets.send] Error:', error);
      setStates(({ [target.key]: _failed, ...rest }) => rest);
      const refusal = target.group ? null : await messagingEligibilityService.refusalReason(error, target.id);
      toast.error(refusal ?? groupChatErrorMessage(error, `${messages.length === 1 ? 'The message' : 'Some messages'} could not be forwarded to ${target.name}.`));
    }
  };

  return { targets: shown, isLoading: people === null, states, send };
}
