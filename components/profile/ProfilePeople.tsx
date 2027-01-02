import { useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import { FriendRowsSkeleton } from '@/components/profile/ProfileTabSkeletons';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useMyRelationships } from '@/lib/hooks/useMyRelationships';
import { useProfileConnections } from '@/lib/hooks/useProfileConnections';

type Person = { id: string; name: string; userName: string; profileImage?: string | null };
type Relationships = ReturnType<typeof useMyRelationships>;

function RowButton({ label, personName, isPrimary = false, disabled, onPress }: { label: string; personName: string; isPrimary?: boolean; disabled: boolean; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label}: ${personName}`} accessibilityState={{ disabled }} style={{ minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', backgroundColor: isPrimary ? colors.accent : colors.control, opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ color: isPrimary ? colors.onAccent : colors.text, fontWeight: '800', fontSize: 12 }}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Add Friend and Follow for one person, as the signed-in member stands with them now. */
function PersonActions({ person, relationships }: { person: Person; relationships: Relationships }) {
  const { colors } = useAppTheme();
  const direction = relationships.getDirection(person.id);
  const isFollowing = relationships.isFollowing(person.id);
  const disabled = relationships.isBusy(person.id);
  const act = (action: 'add' | 'cancel' | 'accept' | 'decline'): void => { void relationships.changeFriendship(person.id, action); };
  if (direction === null && isFollowing === null) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
      {direction === 'accepted' ? <View style={{ minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 18, backgroundColor: colors.successSurface }}><Ionicons name="checkmark" size={14} color={colors.successText} /><Text style={{ color: colors.successText, fontWeight: '800', fontSize: 12 }}>Friends</Text></View> : null}
      {direction === 'none' ? <RowButton label="Add Friend" personName={person.name} isPrimary disabled={disabled} onPress={() => act('add')} /> : null}
      {direction === 'outgoing' ? <RowButton label="Cancel Request" personName={person.name} disabled={disabled} onPress={() => act('cancel')} /> : null}
      {direction === 'incoming' ? <><RowButton label="Accept" personName={person.name} isPrimary disabled={disabled} onPress={() => act('accept')} /><RowButton label="Decline" personName={person.name} disabled={disabled} onPress={() => act('decline')} /></> : null}
      {isFollowing === null ? null : <RowButton label={isFollowing ? 'Unfollow' : 'Follow'} personName={person.name} disabled={disabled} onPress={() => void relationships.changeFollowing(person.id, !isFollowing)} />}
    </View>
  );
}

type PeopleCardProps = {
  title: string;
  viewerId: string;
  people: Person[];
  search: string;
  onSearchChange: (search: string) => void;
  emptyText: string;
  isLoading?: boolean;
  /** Under the rows: an error or a "load more" button. */
  footer?: ReactNode;
};

function PeopleCard({ title, viewerId, people, search, onSearchChange, emptyText, isLoading = false, footer }: PeopleCardProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const relationships = useMyRelationships(viewerId);
  const isSearching = Boolean(search.trim());
  // Once used, the search box stays, so clearing a search without matches does not close the keyboard.
  const [hasSearched, setHasSearched] = useState(false);
  const handleSearchChange = (next: string): void => {
    setHasSearched(true);
    onSearchChange(next);
  };
  return (
    <View style={{ padding: 16, backgroundColor: colors.surface, borderRadius: 16, marginHorizontal: 16 }}>
      <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 12 }}>{title}</Text>
      {people.length > 0 || hasSearched || isLoading ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: colors.input, paddingHorizontal: 12, marginBottom: 6 }}>
          <Ionicons name="search-outline" size={17} color={colors.mutedText} />
          <TextInput value={search} onChangeText={handleSearchChange} placeholder="Search by name or username" placeholderTextColor={colors.mutedText} accessibilityLabel={`Search ${title.toLowerCase()}`} autoCapitalize="none" autoCorrect={false} style={{ flex: 1, color: colors.text, paddingVertical: 10 }} />
          {search ? <TouchableOpacity onPress={() => handleSearchChange('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search"><Ionicons name="close" size={17} color={colors.mutedText} /></TouchableOpacity> : null}
        </View>
      ) : null}
      {relationships.hasError ? <TouchableOpacity onPress={() => void relationships.reload()} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center' }}><Text style={{ color: colors.accentText, fontSize: 12, fontWeight: '700' }}>Friend buttons could not be loaded. Tap to retry.</Text></TouchableOpacity> : null}
      {isLoading ? <FriendRowsSkeleton count={4} /> : people.length === 0 && !footer ? <Text style={{ fontSize: 13, color: colors.mutedText, paddingVertical: 6 }}>{isSearching ? `No matches for "${search.trim()}"` : emptyText}</Text> : people.map((person) => (
        <View key={person.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <TouchableOpacity onPress={() => router.push({ pathname: '/profile/[username]', params: { username: person.userName || person.id } })} accessibilityRole="button" accessibilityLabel={`View ${person.name}'s profile`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <UserAvatar userId={person.id} profileImage={person.profileImage} firstName={person.name} size={42} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontWeight: '700', color: colors.text }}>{person.name}</Text>
              {person.userName ? <Text numberOfLines={1} style={{ color: colors.mutedText, marginTop: 2 }}>@{person.userName}</Text> : null}
            </View>
          </TouchableOpacity>
          {viewerId && person.id !== viewerId ? <View style={{ paddingLeft: 54 }}><PersonActions person={person} relationships={relationships} /></View> : null}
        </View>
      ))}
      {isLoading ? null : footer}
    </View>
  );
}

/** Another member's friends, with search and a friend and follow button for each. */
export function ProfileFriendsList({ viewerId, friends }: { viewerId: string; friends: Person[] }) {
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const people = term ? friends.filter((friend) => `${friend.name} ${friend.userName}`.toLowerCase().includes(term)) : friends;
  return <PeopleCard title="Friends" viewerId={viewerId} people={people} search={search} onSearchChange={setSearch} emptyText="No visible friends." />;
}

type ProfileConnectionsListProps = { ownerId: string; viewerId: string; section: 'followers' | 'following'; refreshKey: number };

/** Another member's followers, or the people they follow. */
export function ProfileConnectionsList({ ownerId, viewerId, section, refreshKey }: ProfileConnectionsListProps) {
  const { colors } = useAppTheme();
  const [search, setSearch] = useState('');
  const connections = useProfileConnections(ownerId, section, search, refreshKey);
  const people = connections.items.map((item): Person => ({ id: item.id, name: `${item.firstName} ${item.lastName}`.trim() || item.userName || 'Ourlime user', userName: item.userName, profileImage: item.profileImage }));

  const handleLoadMore = async (): Promise<void> => {
    try {
      await connections.loadMore();
    } catch (error: unknown) {
      console.error('[ProfileConnectionsList.handleLoadMore] Error:', error);
      toast.error('More people could not be loaded. Please try again.');
    }
  };

  const footer = connections.status === 'error' ? (
    <TouchableOpacity onPress={() => void connections.load()} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.destructiveText, fontWeight: '700' }}>This list could not be loaded. Tap to retry.</Text>
    </TouchableOpacity>
  ) : connections.hasMore ? (
    <TouchableOpacity onPress={() => void handleLoadMore()} disabled={connections.isLoadingMore} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      {connections.isLoadingMore ? <ActivityIndicator color={colors.accent} /> : <Text style={{ color: colors.accentText, fontWeight: '800' }}>Load more</Text>}
    </TouchableOpacity>
  ) : undefined;

  return <PeopleCard title={section === 'followers' ? 'Followers' : 'Following'} viewerId={viewerId} people={people} search={search} onSearchChange={setSearch} emptyText={section === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'} isLoading={connections.status === 'loading'} footer={footer} />;
}
