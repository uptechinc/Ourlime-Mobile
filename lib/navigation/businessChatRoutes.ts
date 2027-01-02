import type { Href } from 'expo-router';

/** Chats about market listings, between a buyer and a seller. */
export const BUSINESS_CHATS_ROUTE = '/chat/business' as Href;
export const businessChatRoute = (peerId: string, chatId = ''): Href =>
  `/chat/business/${encodeURIComponent(peerId)}${chatId ? `?chatId=${encodeURIComponent(chatId)}` : ''}` as Href;
