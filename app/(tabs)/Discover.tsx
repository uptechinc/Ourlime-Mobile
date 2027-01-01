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
import { useFriendshipDirections } from '@/lib/hooks/useFriendshipDirections';
import { friendButton } from '@/lib/relationships/friendButton';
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
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import { linkPresentationService } from '@/lib/services/LinkPresentationService';
import ShareContentSheet from '@/components/sharing/ShareContentSheet';
import ContactSyncCard from '@/components/discover/ContactSyncCard';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useContentWidth } from '@/lib/hooks/useContentWidth';
import { getDiscoverCardWidth } from '@/lib/helpers/responsiveLayout';

const authService = AuthService.getInstance();
const relationshipService = RelationshipService.getInstance();
const searchService = SearchService.getInstance();
const SEE_ALL = { minHeight: 44, justifyContent: 'center' } as const;
/** The reason most suggestions have; the heading already says it. */
const USUAL_REASON = 'Suggested for you';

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
  const communityCardWidth = getDiscoverCardWidth(useContentWidth());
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
  const { getDirection, setDirection, reload: reloadFriendships, hasError: hasFriendshipError } = useFriendshipDirections(activeUserId ?? '');
  const [busyFriendId, setBusyFriendId] = useState<string | null>(null);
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
    void reloadFriendships();
  }, [refresh, reloadFriendships]);

  const normalizedQuery = discoverQuery.trim().toLowerCase();

  const filteredPeople = useMemo(() => {
    // Saved suggestions can include someone who became a friend since; a search still finds friends.
    if (!normalizedQuery) return suggestedPeople.filter((person) => getDirection(person.id) !== 'accepted');
    const matchingSuggestions = suggestedPeople.filter((p) => {
      const name = `${p.firstName} ${p.lastName} ${p.userName}`.toLowerCase();
      return name.includes(normalizedQuery);
    });
    return [...new Map([...matchingSuggestions, ...userSearchResults].map((person) => [person.id, person])).values()];
  }, [getDirection, normalizedQuery, suggestedPeople, userSearchResults]);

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

  // While searching, a section without a match is left out; one that is loading or failed still says so.
  const isShown = (state: SectionDisplayState, count: number): boolean => !normalizedQuery || count > 0 || state !== 'ready';
  const showPeople = !normalizedQuery || filteredPeople.length > 0 || isSearchingQuery || hasSearchError;
  const showCommunities = isShown(communitiesState, filteredCommunities.length);
  const showEvents = isShown(eventsState, filteredEvents.length);
  const showJobs = isShown(jobsState, filteredJobs.length);

  const [cancelModalUser, setCancelModalUser] = useState<RelationshipSuggestion | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [friendError, setFriendError] = useState<string | null>(null);

  const openPersonProfile = (person: RelationshipSuggestion): void => {
    router.push({ pathname: '/profile/[username]', params: { username: person.userName || person.id } });
  };

  const handleToggleFriend = async (person: RelationshipSuggestion) => {
    const currentUserId = authService.getCurrentUser()?.uid;
    if (!currentUserId || busyFriendId) return;
    const direction = getDirection(person.id);
    if (direction === null || direction === 'accepted') {
      openPersonProfile(person);
      return;
    }
    if (direction === 'outgoing') {
      setCancelModalUser(person);
      return;
    }
    setBusyFriendId(person.id);
    try {
      if (direction === 'incoming') {
        await relationshipService.respondToFriendRequest(person.id, currentUserId, 'accept');
        setDirection(person.id, 'accepted');
      } else {
        await relationshipService.sendFriendRequest(currentUserId, person.id);
        setDirection(person.id, 'outgoing');
      }
    } catch (error: unknown) {
      console.error('[DiscoverScreen.handleToggleFriend] Error:', error);
      const message = error instanceof Error ? error.message : 'The friend request could not be sent.';
      // The suggestion list is cached; drop people you are already connected with.
      if (message.startsWith('You are already friends') || message.startsWith('This person already sent you')) void removeSuggestion(person.id);
      void reloadFriendships();
      setFriendError(message);
    } finally {
      setBusyFriendId(null);
    }
  };

  const handleConfirmCancel = async () => {
    const currentUserId = authService.getCurrentUser()?.uid;
    if (!currentUserId || !cancelModalUser) return;
    const targetUid = cancelModalUser.id;
    setCancelLoading(true);
    try {
      await relationshipService.cancelOrRemoveFriend(currentUserId, targetUid, 'pending');
      setDirection(targetUid, 'none');
      setCancelModalUser(null);
    } catch (error: unknown) {
      console.error('[DiscoverScreen.handleConfirmCancel] Error:', error);
      // The request may have been accepted in the meantime.
      void reloadFriendships();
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
        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text, marginBottom: 10 }}>Discover</Text>
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.control,
          borderRadius: 12,
          paddingHorizontal: 12,
          minHeight: 44,
        }}>
          <Icon name="search" size={18} color={colors.icon} style={{ marginRight: 8 }} />
          <TextInput
            style={{ flex: 1, paddingVertical: 0, fontSize: 16, color: colors.text }}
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
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={resource.status === 'refreshing'} onRefresh={onRefresh} tintColor="#10b981" />}
      >
        <View style={{ paddingVertical: 16 }}>
            {!showPeople && !showCommunities && !showEvents && !showJobs ? (
              <Text accessibilityLiveRegion="polite" style={{ paddingHorizontal: 16, paddingVertical: 24, color: colors.mutedText, fontSize: 15, textAlign: 'center' }}>Nothing matches &quot;{discoverQuery.trim()}&quot;.</Text>
            ) : null}

            {/* 1. Suggested Friends Section */}
            {showPeople ? <View style={{ marginBottom: 24 }}>
              {!normalizedQuery && <ContactSyncCard onMatchesChanged={() => void refresh()} />}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12 }}>
                <View>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{normalizedQuery ? 'People' : 'Suggested Friends'}</Text>
                  {normalizedQuery ? null : <Text style={{ fontSize: 12, color: colors.mutedText, marginTop: 2 }}>People you may know & mutual connections</Text>}
                </View>
                <TouchableOpacity onPress={() => router.push('/profile/friends?tab=suggestions' as Href)} style={SEE_ALL} accessibilityRole="button" accessibilityLabel="See all friend suggestions">
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.accentText }}>See all</Text>
                </TouchableOpacity>
              </View>

              {normalizedQuery && hasSearchError && filteredPeople.length > 0 ? (
                <View style={{ marginBottom: 10 }}>
                  <SectionLoadError message="Couldn't search people" onRetry={handleRetrySearch} textColor={colors.destructiveText} inset />
                </View>
              ) : null}
              {peopleState === 'loading' || (isSearchingQuery && filteredPeople.length === 0) ? (
                <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {[0, 1, 2].map((item) => <SkeletonUserCard key={`person-skeleton-${item}`} />)}
                </ScrollView>
              ) : filteredPeople.length > 0 ? (
                <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {filteredPeople.map((person) => {
                  const direction = getDirection(person.id);
                  const isBusy = busyFriendId === person.id;
                  const button = friendButton(direction, hasFriendshipError, person.firstName || person.userName);
                  const buttonColors = {
                    primary: { background: PROJECT_ACTION_GREEN, border: PROJECT_ACTION_GREEN, text: '#ffffff' },
                    waiting: { background: colors.warningSurface, border: colors.warningText, text: colors.warningText },
                    friend: { background: colors.successSurface, border: colors.successSurface, text: colors.successText },
                    neutral: { background: colors.control, border: colors.control, text: colors.text },
                  }[button.tone];
                  return (
                    <TouchableOpacity
                      key={person.id}
                      onPress={() => openPersonProfile(person)}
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
                      {person.reason && person.reason !== USUAL_REASON ? (
                        <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: person.reason === 'In your contacts' ? '700' : '500', color: person.reason === 'In your contacts' ? colors.accentText : colors.mutedText, marginTop: 4, textAlign: 'center' }}>
                          {person.reason}
                        </Text>
                      ) : null}
                      <TouchableOpacity
                        onPress={() => void handleToggleFriend(person)}
                        disabled={isBusy || !button.label}
                        hitSlop={4}
                        style={{
                          marginTop: 12,
                          paddingHorizontal: 8,
                          height: 36,
                          borderRadius: 12,
                          backgroundColor: buttonColors.background,
                          borderWidth: 1,
                          borderColor: buttonColors.border,
                          opacity: isBusy ? 0.6 : 1,
                          width: '100%',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={button.accessibilityLabel}
                      >
                        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ fontSize: 12, fontWeight: '700', color: buttonColors.text }}>
                          {button.label}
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
                  No friend suggestions are available yet.
                </Text>
              )}
            </View> : null}

            {/* 2. Featured Communities Section */}
            {showCommunities ? <View style={{ marginBottom: 24 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12 }}>
                <View>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{normalizedQuery ? 'Communities' : 'Featured Communities'}</Text>
                  {normalizedQuery ? null : <Text style={{ fontSize: 12, color: colors.mutedText, marginTop: 2 }}>Join groups sharing your passions</Text>}
                </View>
                <TouchableOpacity onPress={() => router.push('/communities')} style={SEE_ALL} accessibilityRole="button" accessibilityLabel="See all communities">
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.accentText }}>See all</Text>
                </TouchableOpacity>
              </View>

              {communitiesState === 'loading' ? (
                <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {[0, 1].map((item) => <SkeletonCommunityCard key={`community-skeleton-${item}`} />)}
                </ScrollView>
              ) : filteredCommunities.length > 0 ? (
                <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
                  {filteredCommunities.map((community) => (
                  <TouchableOpacity
                    key={community.id}
                    onPress={() => router.push({ pathname: '/communities/[id]', params: { id: community.id } })}
                    style={{
                      width: communityCardWidth,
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
                  No featured communities are available yet.
                </Text>
              )}
            </View> : null}

            {/* 3. Featured Events Section */}
            {showEvents ? <View style={{ marginBottom: 24, paddingHorizontal: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <View>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{normalizedQuery ? 'Events' : 'Upcoming Events'}</Text>
                  {normalizedQuery ? null : <Text style={{ fontSize: 12, color: colors.mutedText, marginTop: 2 }}>Discover what is happening near you</Text>}
                </View>
                <TouchableOpacity onPress={() => router.push('/events')} style={SEE_ALL} accessibilityRole="button" accessibilityLabel="See all events">
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.accentText }}>See all</Text>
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
                  No upcoming events are available yet.
                </Text>
              )}
            </View> : null}

            {/* 4. Featured Jobs Section */}
            {showJobs ? <View style={{ paddingHorizontal: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <View>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{normalizedQuery ? 'Jobs' : 'Featured Jobs'}</Text>
                  {normalizedQuery ? null : <Text style={{ fontSize: 12, color: colors.mutedText, marginTop: 2 }}>Take the next step in your career</Text>}
                </View>
                <TouchableOpacity onPress={() => router.push('/jobs')} style={SEE_ALL} accessibilityRole="button" accessibilityLabel="See all jobs">
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.accentText }}>See all</Text>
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
                  No featured jobs are available yet.
                </Text>
              )}
            </View> : null}
        </View>
        <CopyrightFooter />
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
