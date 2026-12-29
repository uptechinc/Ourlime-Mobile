import { useEffect, useMemo, useState } from 'react';
import { groupChatPeopleService } from '@/lib/services/GroupChatPeopleService';
import type { GroupChatPerson } from '@/lib/types/groupChat';

const TYPING_PAUSE_MS = 350;
const NOBODY: GroupChatPerson[] = [];

const matches = (person: GroupChatPerson, query: string): boolean => {
  const name = person.name.toLocaleLowerCase();
  return !query || name.startsWith(query) || name.split(/\s+/).some((word) => word.startsWith(query)) || person.userName.toLocaleLowerCase().startsWith(query) || name.includes(query);
};

type PickablePeople = { people: GroupChatPerson[]; isLoading: boolean; isSearching: boolean };

/** `first` (for example the Community's members), then the person's friends, then anyone on Ourlime who matches the text. */
export function usePickablePeople(first: readonly GroupChatPerson[], text: string): PickablePeople {
  const query = text.trim().replace(/^@/, '').toLocaleLowerCase();
  const [friends, setFriends] = useState<GroupChatPerson[] | null>(null);
  const [found, setFound] = useState<{ query: string; people: GroupChatPerson[] }>({ query: '', people: NOBODY });

  useEffect(() => {
    let active = true;
    void groupChatPeopleService.friends().then((loaded) => { if (active) setFriends(loaded); }).catch(() => { if (active) setFriends(NOBODY); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (query.length < 2) return;
    let active = true;
    const timer = setTimeout(() => {
      groupChatPeopleService.search(query).then((people) => { if (active) setFound({ query, people }); }).catch((error: unknown) => {
        console.warn('[usePickablePeople] Error:', error instanceof Error ? error.message : 'search failed');
        if (active) setFound({ query, people: NOBODY });
      });
    }, TYPING_PAUSE_MS);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);

  const people = useMemo(() => {
    const known = [...first, ...(friends ?? NOBODY)].filter((person) => matches(person, query));
    const everyone = found.query === query && query.length >= 2 ? [...known, ...found.people] : known;
    const seen = new Set<string>();
    return everyone.filter((person) => {
      if (seen.has(person.userId)) return false;
      seen.add(person.userId);
      return true;
    });
  }, [first, found, friends, query]);

  return { people, isLoading: friends === null && first.length === 0, isSearching: query.length >= 2 && found.query !== query };
}
