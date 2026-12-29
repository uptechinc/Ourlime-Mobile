import type { ImagePickerAsset } from 'expo-image-picker';
import type { GroupChatPerson } from '@/lib/types/groupChat';
import type { UserProfile } from './AuthService';
import { communityMediaService } from './CommunityMediaService';
import { mentionService } from './MentionService';
import { searchService } from './SearchService';

const SEARCH_LIMIT = 15;

const toPerson = (profile: UserProfile): GroupChatPerson => ({
  userId: profile.uid,
  name: `${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() || profile.userName || 'Member',
  userName: profile.userName ?? '',
  profileImage: profile.profilePicture ?? '',
});

/** Who can be picked for a community chat, and the photo a chat or Community gets. */
export class GroupChatPeopleService {
  private static instance: GroupChatPeopleService;

  private constructor() {}

  public static getInstance(): GroupChatPeopleService {
    if (!GroupChatPeopleService.instance) GroupChatPeopleService.instance = new GroupChatPeopleService();
    return GroupChatPeopleService.instance;
  }

  /** The person's friends by name; empty when they cannot be loaded. */
  public async friends(): Promise<GroupChatPerson[]> {
    const friends = await mentionService.getFriends();
    return friends
      .map((friend) => ({ userId: friend.id, name: `${friend.firstName} ${friend.lastName}`.trim() || friend.userName, userName: friend.userName, profileImage: friend.profileImage ?? '' }))
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  /** Anyone on Ourlime whose name or username starts with the text. */
  public async search(query: string): Promise<GroupChatPerson[]> {
    return (await searchService.searchUsers(query, SEARCH_LIMIT)).map(toPerson);
  }

  /** Uploads a chosen photo and answers with its address. */
  public async uploadPhoto(photo: ImagePickerAsset): Promise<string> {
    return (await communityMediaService.uploadBanner(photo, () => undefined)).downloadUrl;
  }
}

export const groupChatPeopleService = GroupChatPeopleService.getInstance();
