import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  StatusBar,
  Image,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import Icon from 'react-native-vector-icons/Feather';
import { useRouter, type Href } from 'expo-router';
import UserAvatar from '@/components/ui/UserAvatar';
import { AuthService } from '@/lib/services/AuthService';
import { RelationshipService, type RelationshipSuggestion } from '@/lib/services/RelationshipService';
import { SearchService } from '@/lib/services/SearchService';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { useDiscoverResource } from '@/lib/hooks/useDiscoverResource';
import type { DiscoverEvent, DiscoverResourceData } from '@/lib/types/discoverResources';
import {
  SkeletonUserCard,
  SkeletonCommunityCard,
  SkeletonDiscoverEventCard,
  SkeletonDiscoverJobCard,
} from '@/components/home/SkeletonLoaders';
import PostLocationMap from '@/components/home/MiddleSection/MiddleSectionComponent/PostCardSection/PostLocationMap';
import { deepLinkService } from '@/lib/services/DeepLinkService';
import CustomModal from '@/components/ui/CustomModal';
import { linkPresentationService } from '@/lib/services/LinkPresentationService';
import ShareContentSheet from '@/components/sharing/ShareContentSheet';
import ContactSyncCard from '@/components/discover/ContactSyncCard';

const authService = AuthService.getInstance();
const relationshipService = RelationshipService.getInstance();
const searchService = SearchService.getInstance();
const SCREEN_WIDTH = Dimensions.get('window').width;

type DiscoverSection = keyof DiscoverResourceData['sectionStatus'];
type SectionDisplayState = 'loading' | 'error' | 'ready';
type SectionLoadErrorProps = { message: string; onRetry: () => void; textColor: string; inset?: boolean };

function SectionLoadError({ message, onRetry, textColor, inset = false }: SectionLoadErrorProps) {
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: inset ? 16 : 0 }}>
      <Text style={{ color: textColor, fontSize: 13 }}>{message} · </Text>
      <TouchableOpacity onPress={onRetry} hitSlop={10} accessibilityRole="button" accessibilityLabel="Retry">
        <Text style={{ color: '#10b981', fontSize: 13, fontWeight: '700' }}>Retry</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function DiscoverScreen() {
  const { isDark, colors } = useAppTheme();
  const router = useRouter();
  const { activeUserId } = useAppData();
  const { resource, refresh, removeSuggestion } = useDiscoverResource(activeUserId ?? '');
  const suggestedPeople = useMemo(() => resource.data?.suggestedPeople ?? [], [resource.data?.suggestedPeople]);
  const communities = useMemo(() => resource.data?.communities ?? [], [resource.data?.communities]);
  const events = useMemo(() => resource.data?.events ?? [], [resource.data?.events]);
  const jobs = useMemo(() => resource.data?.jobs ?? [], [resource.data?.jobs]);
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<RelationshipSuggestion[]>([]);
  const [isSearchingQuery, setIsSearchingQuery] = useState(false);
  const [hasSearchError, setHasSearchError] = useState(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [friendSentIds, setFriendSentIds] = useState<Set<string>>(new Set());
  const [eventToShare, setEventToShare] = useState<DiscoverEvent | null>(null);
  // Cards on hand are always shown; otherwise a section is loading or failed, including when the whole load failed with nothing cached.
  const sectionDisplayState = (section: DiscoverSection, itemCount: number): SectionDisplayState => {
    if (itemCount > 0) return 'ready';
    if (!resource.data) return resource.status === 'error' ? 'error' : 'loading';
    const status = resource.data.sectionStatus[section];
    return status === 'loading' ? 'loading' : status === 'error' ? 'error' : 'ready';
  };
  const peopleState = sectionDisplayState('people', suggestedPeople.length);
  const communitiesState = sectionDisplayState('communities', communities.length);
  const eventsState = sectionDisplayState('events', events.length);
  const jobsState = sectionDisplayState('jobs', jobs.length);

  const handleQueryChange = (text: string) => {
    setDiscoverQuery(text);
  };

  useEffect(() => {
    const query = discoverQuery.trim();
    if (!query) {
      setUserSearchResults([]);
      setIsSearchingQuery(false);
      setHasSearchError(false);
      return;
    }
    let isCurrent = true;
    setIsSearchingQuery(true);
    setHasSearchError(false);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const profiles = await searchService.searchUsers(query, 20);
          if (!isCurrent) return;
          setUserSearchResults(profiles.map((profile) => ({
            id: profile.uid,
            firstName: profile.firstName,
            lastName: profile.lastName,
            userName: profile.userName,
            profileImage: profile.profilePicture ?? undefined,
            reason: 'Search result',
          })));
        } catch (error: unknown) {
          console.error('[DiscoverScreen.searchUsers] Error:', error);
          if (isCurrent) {
            setUserSearchResults([]);
            setHasSearchError(true);
          }
        } finally {
          if (isCurrent) setIsSearchingQuery(false);
        }
      })();
    }, 300);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [discoverQuery, searchAttempt]);

  const handleRetrySearch = useCallback(() => setSearchAttempt((attempt) => attempt + 1), []);

  const onRefresh = useCallback(() => {
    void refresh();
  }, [refresh]);

  const normalizedQuery = discoverQuery.trim().toLowerCase();

  const filteredPeople = useMemo(() => {
    const matchingSuggestions = !normalizedQuery ? suggestedPeople : suggestedPeople.filter((p) => {
      const name = `${p.firstName} ${p.lastName} ${p.userName}`.toLowerCase();
      return name.includes(normalizedQuery);
    });
    return [...new Map([...matchingSuggestions, ...userSearchResults].map((person) => [person.id, person])).values()];
  }, [normalizedQuery, suggestedPeople, userSearchResults]);

  const filteredCommunities = useMemo(() => {
    // Website shows every community it has loaded in a scrollable carousel.
    if (!normalizedQuery) return communities;
    return communities.filter((c) => c.title.toLowerCase().includes(normalizedQuery));
  }, [communities, normalizedQuery]);

  const filteredEvents = useMemo(() => {
    if (!normalizedQuery) return events.slice(0, 6);
    return events.filter((e) => `${e.title} ${e.location}`.toLowerCase().includes(normalizedQuery));
  }, [events, normalizedQuery]);

  const filteredJobs = useMemo(() => {
    if (!normalizedQuery) return jobs.slice(0, 6);
    return jobs.filter((j) => `${j.role} ${j.company} ${j.type}`.toLowerCase().includes(normalizedQuery));
  }, [jobs, normalizedQuery]);

  const [cancelModalUser, setCancelModalUser] = useState<RelationshipSuggestion | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [friendError, setFriendError] = useState<string | null>(null);

  const handleToggleFriend = async (person: RelationshipSuggestion) => {
    const currentUserId = authService.getCurrentUser()?.uid;
    if (!currentUserId) return;
    if (friendSentIds.has(person.id)) {
      setCancelModalUser(person);
      return;
    }
    try {
      await relationshipService.sendFriendRequest(currentUserId, person.id);
      setFriendSentIds((previous) => new Set(previous).add(person.id));
    } catch (error: unknown) {
      console.error('[DiscoverScreen.handleToggleFriend] Error:', error);
      const message = error instanceof Error ? error.message : 'The friend request could not be sent.';
      // The suggestion list is cached; drop people you are already connected with.
      if (message.startsWith('You are already friends') || message.startsWith('This person already sent you')) void removeSuggestion(person.id);
      setFriendError(message);
    }
  };

  const handleConfirmCancel = async () => {
    const currentUserId = authService.getCurrentUser()?.uid;
    if (!currentUserId || !cancelModalUser) return;
    const targetUid = cancelModalUser.id;
    setCancelLoading(true);
    try {
      await relationshipService.cancelOrRemoveFriend(currentUserId, targetUid, 'pending');
      setFriendSentIds((prev) => {
        const next = new Set(prev);
        next.delete(targetUid);
        return next;
      });
      setCancelModalUser(null);
    } catch (error: unknown) {
      console.error('[DiscoverScreen.handleConfirmCancel] Error:', error);
      setFriendError(error instanceof Error ? error.message : 'The friend request could not be cancelled.');
    } finally {
      setCancelLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />

      {/* Header & Search Bar */}
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text, marginBottom: 10 }}>Discover</Text>
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.control,
          borderRadius: 14,
          paddingHorizontal: 14,
          paddingVertical: 9,
        }}>
          <Icon name="search" size={18} color={colors.icon} style={{ marginRight: 8 }} />
          <TextInput
            style={{ flex: 1, fontSize: 15, color: colors.text }}
            placeholder="Search communities, events, jobs, or people..."
            placeholderTextColor={colors.mutedText}
            value={discoverQuery}
            onChangeText={handleQueryChange}
            autoCapitalize="none"
          />
          {discoverQuery.length > 0 && (
            <TouchableOpacity onPress={() => handleQueryChange('')} hitSlop={12} accessibilityRole="button" accessibilityLabel="Clear search">
              <Icon name="x-circle" size={18} color={colors.mutedText} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView
        style={{ flex: 1, backgroundColor: colors.canvas }}
        contentContainerStyle={{ paddingBottom: 60 }}
        refreshControl={<RefreshControl refreshing={resource.status === 'refreshing'} onRefresh={onRefresh} tintColor="#10b981" />}
      >
        <View style={{ paddingVertical: 16 }}>
            {/* 1. Suggested Friends Section */}
            <View style={{ marginBottom: 24 }}>
              {!normalizedQuery && <ContactSyncCard onMatchesChanged={() => void refresh()} />}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12 }}>
                <View>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>Suggested Friends</Text>
                  <Text style={{ fontSize: 12, color: colors.mutedText, marginTop: 2 }}>People you may know & mutual connections</Text>
                </View>
                <TouchableOpacity onPress={() => router.push('/profile/friends?tab=suggestions' as Href)} accessibilityRole="button" accessibilityLabel="See all friends">
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#10b981' }}>See All</Text>
                </TouchableOpacity>
              </View>

              {normalizedQuery && hasSearchError && filteredPeople.length > 0 ? (
                <View style={{ marginBottom: 10 }}>
                  <SectionLoadError message="Couldn't search people" onRetry={handleRetrySearch} textColor={colors.destructiveText} inset />
                </View>
              ) : null}
              {peopleState === 'loading' || (isSearchingQuery && filteredPeople.length === 0) ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {[0, 1, 2].map((item) => <SkeletonUserCard key={`person-skeleton-${item}`} />)}
                </ScrollView>
              ) : filteredPeople.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {filteredPeople.map((person) => {
                  const isSent = friendSentIds.has(person.id);
                  return (
                    <TouchableOpacity
                      key={person.id}
                      onPress={() => router.push({ pathname: '/profile/[username]', params: { username: person.userName || person.id } })}
                      style={{
                        width: 150,
                        padding: 14,
                        borderRadius: 20,
                        backgroundColor: colors.surface,
                        borderWidth: 1,
                        borderColor: colors.border,
                        alignItems: 'center',
                        marginRight: 12,
                        shadowColor: '#000',
                        shadowOffset: { width: 0, height: 2 },
                        shadowOpacity: 0.04,
                        shadowRadius: 6,
                        elevation: 2,
                      }}
                    >
                      <UserAvatar userId={person.id} profileImage={person.profileImage} firstName={person.firstName || person.userName} size={60} />
                      <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginTop: 10, textAlign: 'center' }}>
                        {person.firstName} {person.lastName}
                      </Text>
                      <Text numberOfLines={1} style={{ fontSize: 12, color: colors.mutedText, marginTop: 2, textAlign: 'center' }}>
                        @{person.userName}
                      </Text>
                      {person.reason ? (
                        <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: person.reason === 'In your contacts' ? '700' : '500', color: person.reason === 'In your contacts' ? colors.accentText : colors.mutedText, marginTop: 4, textAlign: 'center' }}>
                          {person.reason}
                        </Text>
                      ) : null}
                      <TouchableOpacity
                        onPress={() => void handleToggleFriend(person)}
                        style={{
                          marginTop: 12,
                          paddingHorizontal: 8,
                          height: 32,
                          borderRadius: 14,
                          backgroundColor: isSent ? colors.warningSurface : '#10b981',
                          borderWidth: 1,
                          borderColor: isSent ? colors.warningText : '#10b981',
                          width: '100%',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={isSent ? `Cancel friend request to ${person.firstName}` : `Add ${person.firstName} as a friend`}
                      >
                        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ fontSize: 12, fontWeight: '700', color: isSent ? colors.warningText : '#ffffff' }}>
                          {isSent ? 'Requested' : 'Add Friend'}
                        </Text>
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                })}
                </ScrollView>
              ) : normalizedQuery && hasSearchError ? (
                <SectionLoadError message="Couldn't search people" onRetry={handleRetrySearch} textColor={colors.destructiveText} inset />
              ) : peopleState === 'error' && !normalizedQuery ? (
                <SectionLoadError message="Couldn't load suggestions" onRetry={onRefresh} textColor={colors.destructiveText} inset />
              ) : (
                <Text style={{ paddingHorizontal: 16, color: colors.mutedText, fontSize: 13 }}>
                  {normalizedQuery ? 'No people match your search.' : 'No friend suggestions are available yet.'}
                </Text>
              )}
            </View>

            {/* 2. Featured Communities Section */}
            <View style={{ marginBottom: 24 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12 }}>
                <View>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>Featured Communities</Text>
                  <Text style={{ fontSize: 12, color: colors.mutedText, marginTop: 2 }}>Join groups sharing your passions</Text>
                </View>
                <TouchableOpacity onPress={() => router.push('/communities')}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#10b981' }}>See All</Text>
                </TouchableOpacity>
              </View>

              {communitiesState === 'loading' ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {[0, 1].map((item) => <SkeletonCommunityCard key={`community-skeleton-${item}`} />)}
                </ScrollView>
              ) : filteredCommunities.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {filteredCommunities.map((community) => (
                  <TouchableOpacity
                    key={community.id}
                    onPress={() => router.push({ pathname: '/communities/[id]', params: { id: community.id } })}
                    style={{
                      width: SCREEN_WIDTH * 0.72,
                      borderRadius: 20,
                      backgroundColor: colors.surface,
                      borderWidth: 1,
                      borderColor: colors.border,
                      overflow: 'hidden',
                      marginRight: 14,
                    }}
                  >
                    {community.imageUrl ? <Image source={{ uri: community.imageUrl }} style={{ width: '100%', height: 110 }} /> : <View style={{ width: '100%', height: 110, backgroundColor: colors.successSurface,alignItems: 'center', justifyContent: 'center' }}><Icon name="users" size={30} color="#10b981" /></View>}
                    <View style={{ padding: 14 }}>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{community.title}</Text>
                      <Text style={{ fontSize: 12, color: colors.mutedText, marginTop: 4 }}>{community.membershipCount.toLocaleString()} {community.membershipCount === 1 ? 'member' : 'members'}</Text>
                      <Text style={{ marginTop: 12, fontSize: 12, fontWeight: '700', color: colors.accentText }}>View community</Text>
                    </View>
                  </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : communitiesState === 'error' ? (
                <SectionLoadError message="Couldn't load communities" onRetry={onRefresh} textColor={colors.destructiveText} inset />
              ) : (
                <Text style={{ paddingHorizontal: 16, color: colors.mutedText, fontSize: 13 }}>
                  {normalizedQuery ? 'No communities match your search.' : 'No featured communities are available yet.'}
                </Text>
              )}
            </View>

            {/* 3. Featured Events Section */}
            <View style={{ marginBottom: 24, paddingHorizontal: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <View>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>Upcoming Events</Text>
                  <Text style={{ fontSize: 12, color: colors.mutedText, marginTop: 2 }}>Discover what is happening near you</Text>
                </View>
                <TouchableOpacity onPress={() => router.push('/events')}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#10b981' }}>View All</Text>
                </TouchableOpacity>
              </View>

              {eventsState === 'loading' ? (
                <>
                  <SkeletonDiscoverEventCard />
                  <SkeletonDiscoverEventCard />
                </>
              ) : filteredEvents.length > 0 ? filteredEvents.map((evt) => {
                const locationPresentation = linkPresentationService.presentLocation(evt.location);
                const locationLabel = locationPresentation.detail
                  ? `${locationPresentation.title} · ${locationPresentation.detail}`
                  : locationPresentation.title;
                return <View
                  key={evt.id}
                  style={{
                    backgroundColor: colors.surface,
                    borderRadius: 20,
                    padding: 14,
                    marginBottom: 12,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {evt.image ? <Image source={{ uri: evt.image }} style={{ width: 64, height: 64, borderRadius: 16 }} /> : <View style={{ width: 64, height: 64, borderRadius: 16, backgroundColor: colors.successSurface,alignItems: 'center', justifyContent: 'center' }}><Icon name="calendar" size={24} color="#10b981" /></View>}
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#10b981', textTransform: 'uppercase' }}>{evt.date}</Text>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginTop: 2 }}>{evt.title}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                        <Icon name="map-pin" size={12} color={colors.icon} />
                        <Text numberOfLines={1} ellipsizeMode="tail" style={{ flex: 1, fontSize: 12, color: colors.mutedText, marginLeft: 4 }}>{locationLabel}</Text>
                      </View>
                    </View>
                    <TouchableOpacity onPress={() => setEventToShare(evt)} style={{ padding: 8 }} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Share ${evt.title}`}>
                      <Icon name="share-2" size={18} color={colors.icon} />
                    </TouchableOpacity>
                  </View>

                  {/* Actual Map Preview */}
                  {evt.location && evt.location !== 'Online' ? (
                    <PostLocationMap location={{ name: evt.title, address: evt.location }} />
                  ) : null}
                </View>;
              }) : eventsState === 'error' ? (
                <SectionLoadError message="Couldn't load events" onRetry={onRefresh} textColor={colors.destructiveText} />
              ) : (
                <Text style={{ color: colors.mutedText, fontSize: 13 }}>
                  {normalizedQuery ? 'No events match your search.' : 'No upcoming events are available yet.'}
                </Text>
              )}
            </View>

            {/* 4. Featured Jobs Section */}
            <View style={{ paddingHorizontal: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <View>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>Featured Jobs</Text>
                  <Text style={{ fontSize: 12, color: colors.mutedText, marginTop: 2 }}>Take the next step in your career</Text>
                </View>
                <TouchableOpacity onPress={() => router.push('/jobs')}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#10b981' }}>Browse All</Text>
                </TouchableOpacity>
              </View>

              {jobsState === 'loading' ? (
                <>
                  <SkeletonDiscoverJobCard />
                  <SkeletonDiscoverJobCard />
                </>
              ) : filteredJobs.length > 0 ? filteredJobs.map((job) => (
                <TouchableOpacity
                  key={job.id}
                  onPress={() => router.push({ pathname: '/jobs/[id]', params: { id: job.id } })}
                  style={{
                    flexDirection: 'row',
                    backgroundColor: colors.surface,
                    borderRadius: 20,
                    padding: 14,
                    marginBottom: 12,
                    borderWidth: 1,
                    borderColor: colors.border,
                    alignItems: 'center',
                  }}
                >
                  {job.image ? <Image source={{ uri: job.image }} style={{ width: 44, height: 44, borderRadius: 14 }} /> : <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.successSurface,alignItems: 'center', justifyContent: 'center' }}><Icon name="briefcase" size={20} color="#10b981" /></View>}
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{job.role}</Text>
                    <Text style={{ fontSize: 12, color: colors.mutedText, marginTop: 2 }}>{job.company} · <Text style={{ color: '#10b981', fontWeight: '600' }}>{job.type === 'quickTask' ? 'Quick task' : 'Professional'}</Text></Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>{job.salary}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#10b981', marginRight: 4 }}>Apply</Text>
                      <Icon name="arrow-right" size={12} color="#10b981" />
                    </View>
                  </View>
                </TouchableOpacity>
              )) : jobsState === 'error' ? (
                <SectionLoadError message="Couldn't load jobs" onRetry={onRefresh} textColor={colors.destructiveText} />
              ) : (
                <Text style={{ color: colors.mutedText, fontSize: 13 }}>
                  {normalizedQuery ? 'No jobs match your search.' : 'No featured jobs are available yet.'}
                </Text>
              )}
            </View>
        </View>
      </ScrollView>
      {cancelModalUser ? (
        <CustomModal
          visible={Boolean(cancelModalUser)}
          type="warning"
          title="Cancel Friend Request?"
          message={`Are you sure you want to cancel your friend request to ${cancelModalUser.firstName || cancelModalUser.userName} (@${cancelModalUser.userName})?`}
          confirmText="Cancel Request"
          cancelText="Keep Request"
          isLoading={cancelLoading}
          onConfirm={() => void handleConfirmCancel()}
          onClose={() => setCancelModalUser(null)}
        />
      ) : null}
      {friendError ? (
        <CustomModal
          visible={Boolean(friendError)}
          type="error"
          title="Friend request"
          message={friendError}
          onClose={() => setFriendError(null)}
        />
      ) : null}
      {eventToShare ? (
        <ShareContentSheet
          visible={Boolean(eventToShare)}
          currentUserId={activeUserId ?? ''}
          contentLabel="event"
          title={eventToShare.title}
          message={`Check out ${eventToShare.title}${eventToShare.location ? ` at ${eventToShare.location}` : ''} on Ourlime!\n\n${deepLinkService.getEventShareUrl(eventToShare.id)}`}
          url={deepLinkService.getEventShareUrl(eventToShare.id)}
          onClose={() => setEventToShare(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}
