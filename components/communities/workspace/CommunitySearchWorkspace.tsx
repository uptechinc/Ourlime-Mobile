import { useState } from 'react';
import { Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityWorkspaceErrorMessage, communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import type { CommunitySearchKind, CommunitySearchResult } from '@/lib/types/communityWorkspace';
import { formatWorkspaceDate, WorkspaceButton, WorkspaceCard, WorkspaceInput, WorkspaceItem, WorkspaceStatus } from './WorkspaceParts';

type Props = {
  communityId: string;
  kinds: CommunitySearchKind[];
  kindLabels: { [kind in CommunitySearchKind]: string };
  onOpenResult: (result: CommunitySearchResult) => void;
};

/** Search inside one Community: posts, members, events, discussions and resources (bounded on the server). */
export default function CommunitySearchWorkspace({ communityId, kinds, kindLabels, onOpenResult }: Props) {
  const { colors } = useAppTheme();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CommunitySearchResult[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    if (query.trim().length < 2) return;
    setIsLoading(true);
    setError(null);
    try {
      const response = await communityWorkspaceService.call({ action: 'search', communityId, query: query.trim(), kinds });
      setResults(response.results);
    } catch (failure: unknown) {
      setError(communityWorkspaceErrorMessage(failure));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <WorkspaceCard title="Search this Community" description={`Search ${kinds.map((kind) => kindLabels[kind].toLowerCase()).join(', ')}.`}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <View style={{ flex: 1 }}><WorkspaceInput label="Search" value={query} maxLength={80} onChangeText={setQuery} /></View>
        {/* Wrapped so the row's flex-end alignment applies (the button itself aligns to flex-start). */}
        <View><WorkspaceButton variant="primary" label="Search" disabled={query.trim().length < 2 || isLoading} onPress={() => void search()} /></View>
      </View>
      <WorkspaceStatus isLoading={isLoading} error={error} onRetry={() => void search()} empty={results && !results.length ? 'Nothing matched your search.' : null} />
      {!isLoading && results ? kinds.map((kind) => {
        const group = results.filter((result) => result.kind === kind);
        if (!group.length) return null;
        return (
          <View key={kind} style={{ gap: 8 }}>
            <Text accessibilityRole="header" style={{ color: colors.mutedText, fontWeight: '800', fontSize: 12, textTransform: 'uppercase' }}>{kindLabels[kind]}</Text>
            {group.map((result) => (
              <WorkspaceItem key={`${kind}:${result.id}`} onPress={() => onOpenResult(result)} accessibilityLabel={`Open ${result.title}`}>
                <Text style={{ color: colors.text, fontWeight: '800' }}>{result.title}</Text>
                {result.snippet ? <Text numberOfLines={2} style={{ color: colors.secondaryText }}>{result.snippet}</Text> : null}
                {result.createdAt ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>{formatWorkspaceDate(result.createdAt)}</Text> : null}
              </WorkspaceItem>
            ))}
          </View>
        );
      }) : null}
    </WorkspaceCard>
  );
}
