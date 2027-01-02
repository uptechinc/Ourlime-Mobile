import { useMemo, useState } from 'react';
import type { ConversationPeople, ConversationPerson } from '@/components/chat/group/conversation/conversationTypes';
import { assignSenderColors } from '@/lib/messaging/groupChatBubble';
import type { GroupChatMember } from '@/lib/types/groupChat';

const isSame = (left: ConversationPeople, right: ConversationPeople): boolean => left.size === right.size
  && [...right].every(([id, person]) => left.get(id)?.name === person.name && left.get(id)?.image === person.image && left.get(id)?.colorIndex === person.colorIndex && left.get(id)?.tag === person.tag);

/** Names, photos, colours and tags by id. The map changes only when one of those does, not each time somebody reads a message. */
export function useConversationPeople(members: readonly GroupChatMember[]): ConversationPeople {
  const next = useMemo((): ConversationPeople => {
    const colors = assignSenderColors(members);
    return new Map(members.map((member): [string, ConversationPerson] => [member.userId, { name: member.name, image: member.profileImage, colorIndex: colors.get(member.userId) ?? 0, tag: member.tag ?? '' }]));
  }, [members]);
  const [people, setPeople] = useState(next);
  if (people !== next && !isSame(people, next)) {
    setPeople(next);
    return next;
  }
  return people;
}
