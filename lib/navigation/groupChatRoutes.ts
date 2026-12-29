import type { Href } from 'expo-router';

/** App addresses of community chats. The generated route types learn a new screen only when Metro next starts, hence the casts. */
export const groupChatRoute = (chatId: string): Href => `/communities/chat/${encodeURIComponent(chatId)}` as Href;
export const groupChatInfoRoute = (chatId: string): Href => `/communities/chat/${encodeURIComponent(chatId)}/info` as Href;
/** A chat at one message. The time makes opening the same message again go there again. */
export const groupChatMessageRoute = (chatId: string, messageId: string): Href => `/communities/chat/${encodeURIComponent(chatId)}?message=${encodeURIComponent(messageId)}&at=${Date.now()}` as Href;
export const groupChatStarredRoute = (chatId: string): Href => `/communities/chat/${encodeURIComponent(chatId)}/starred` as Href;
/** A Community's own list of chats. */
export const communityChatsRoute = (communityId: string): Href => `/communities/chats/${encodeURIComponent(communityId)}` as Href;
