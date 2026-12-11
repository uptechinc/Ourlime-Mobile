import { apiService } from './ApiService';

export type HomeSuggestionKind = 'community' | 'event' | 'job';

/** Same shape as the website's lib/home/RightSection/homeSuggestionRules.ts HomeSuggestion. */
export type HomeSuggestion = {
  kind: HomeSuggestionKind;
  id: string;
  title: string;
  detail: string;
  startsAt: string | null;
  reason: string | null;
  image: string | null;
};

/**
 * "Suggested for you" on Home, picked by the website server for this member: Communities their friends are in,
 * upcoming events and jobs matching their skills, each with a short reason. Never throws: an empty list hides the card.
 */
class HomeSuggestionsService {
  public async load(limit = 6): Promise<HomeSuggestion[]> {
    try {
      const response = await apiService.request<{ success: boolean; data?: HomeSuggestion[] }>(
        `/api/home/suggestions?limit=${limit}`,
        { authenticated: true, priority: 'background', availabilityImpact: 'request-only', timeoutMs: 15_000 },
      );
      return response.success && Array.isArray(response.data) ? response.data : [];
    } catch (error: unknown) {
      console.warn('[HomeSuggestionsService.load] Error:', error instanceof Error ? error.message : 'suggestions unavailable');
      return [];
    }
  }
}

export const homeSuggestionsService = new HomeSuggestionsService();
