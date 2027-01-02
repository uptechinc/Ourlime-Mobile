import { useEffect, useState } from 'react';
import type { UserProfile } from '@/lib/services/AuthService';
import { SearchService } from '@/lib/services/SearchService';

const TYPING_PAUSE_MS = 350;
const RESULT_LIMIT = 5;

/** People on Ourlime whose name or username starts with the text, after a short pause in typing. '' searches nothing. */
export function usePeopleSearch(text: string, maxResults = RESULT_LIMIT): { people: UserProfile[]; isSearching: boolean; hasError: boolean } {
  const query = text.trim();
  const [result, setResult] = useState<{ query: string; people: UserProfile[]; hasError: boolean }>({ query: '', people: [], hasError: false });

  useEffect(() => {
    if (query.length < 2) return;
    let active = true;
    const timer = setTimeout(() => {
      SearchService.getInstance().searchUsers(query, maxResults)
        .then((people) => { if (active) setResult({ query, people, hasError: false }); })
        .catch((error: unknown) => {
          console.warn('[usePeopleSearch] Error:', error instanceof Error ? error.message : 'search failed');
          if (active) setResult({ query, people: [], hasError: true });
        });
    }, TYPING_PAUSE_MS);
    return () => { active = false; clearTimeout(timer); };
  }, [maxResults, query]);

  const isCurrent = result.query === query;
  return { people: isCurrent && query.length >= 2 ? result.people : [], isSearching: query.length >= 2 && !isCurrent, hasError: isCurrent && query.length >= 2 && result.hasError };
}
