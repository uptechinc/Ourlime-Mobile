/** What a buyer and a seller talk about: the listing, and the options that were chosen. Same fields as the website. */
export type BusinessProduct = {
  productId: string;
  productTitle: string;
  productImage: string;
  colorVariant: string | null;
  sizeVariant: string | null;
  price: string | null;
};

export type BusinessPeer = { firstName: string; lastName: string; userName: string };

/** One chat between a buyer and a seller (tempChats/{chatId}), as the signed-in member sees it. */
export type BusinessChat = {
  chatId: string;
  peerId: string;
  /** Null in older chats: the server saves the names with every message sent since. */
  peer: BusinessPeer | null;
  product: BusinessProduct | null;
  /** Milliseconds. */
  lastMessageAt: number;
  unreadCount: number;
  /** When this member last deleted the chat, in milliseconds; 0 when never. */
  clearedAt: number;
  /** Messages old chats keep in the chat document itself. */
  legacyMessages: BusinessMessageFields[];
};

export type ChatTime = { seconds: number; nanoseconds: number };
export type BusinessMessageFields = {
  id: string;
  senderId: string;
  receiverId: string;
  message: string;
  status: 'sent' | 'delivered' | 'read';
  timestamp: ChatTime;
  attachment?: { url: string; fileName: string; fileType: string; fileSize: number };
  deletedFor?: string[];
};

const isRecord = (value: unknown): value is { [key: string]: unknown } => typeof value === 'object' && value !== null && !Array.isArray(value);
const readText = (value: unknown): string => (typeof value === 'string' ? value : '');
const readTextOrNull = (value: unknown): string | null => readText(value).trim() || null;
const readTime = (value: unknown): ChatTime | null => (isRecord(value) && typeof value.seconds === 'number' ? { seconds: value.seconds, nanoseconds: typeof value.nanoseconds === 'number' ? value.nanoseconds : 0 } : null);

/** Milliseconds, the way the website compares chat times. */
export const timeInMs = (time: ChatTime | null): number => (time ? time.seconds * 1000 + Math.floor(time.nanoseconds / 1_000_000) : 0);

/** The id of the chat two members share. */
export const businessChatId = (firstUserId: string, secondUserId: string): string => [firstUserId, secondUserId].sort().join('_');

export function readBusinessMessage(id: string, value: unknown): BusinessMessageFields | null {
  if (!isRecord(value)) return null;
  const timestamp = readTime(value.timestamp);
  const senderId = readText(value.senderId);
  if (!timestamp || !senderId) return null;
  const attachment = isRecord(value.attachment) && readText(value.attachment.url) ? {
    url: readText(value.attachment.url),
    fileName: readText(value.attachment.fileName) || 'File',
    fileType: readText(value.attachment.fileType),
    fileSize: typeof value.attachment.fileSize === 'number' ? value.attachment.fileSize : 0,
  } : undefined;
  return {
    id: id || readText(value.id) || `${senderId}:${timestamp.seconds}:${timestamp.nanoseconds}`,
    senderId,
    receiverId: readText(value.receiverId),
    message: readText(value.message),
    status: value.status === 'read' || value.status === 'delivered' ? value.status : 'sent',
    timestamp,
    ...(attachment ? { attachment } : {}),
    ...(Array.isArray(value.deletedFor) ? { deletedFor: value.deletedFor.filter((userId): userId is string => typeof userId === 'string') } : {}),
  };
}

function readProduct(value: unknown): BusinessProduct | null {
  if (!isRecord(value) || !readText(value.productTitle)) return null;
  return {
    productId: readText(value.productId) || 'general',
    productTitle: readText(value.productTitle),
    productImage: readText(value.productImage),
    colorVariant: readTextOrNull(value.colorVariant),
    sizeVariant: readTextOrNull(value.sizeVariant),
    price: typeof value.price === 'number' ? value.price.toFixed(2) : readTextOrNull(value.price),
  };
}

/** Null when the document is not a chat of this member. */
export function readBusinessChat(chatId: string, value: unknown, viewerId: string): BusinessChat | null {
  if (!isRecord(value) || !Array.isArray(value.participants) || !value.participants.includes(viewerId)) return null;
  const peerId = readText(value.participants.find((participant) => participant !== viewerId));
  if (!peerId) return null;
  const info = isRecord(value.participantInfo) ? value.participantInfo[peerId] : null;
  const legacyMessages = (Array.isArray(value.messages) ? value.messages : []).flatMap((message) => readBusinessMessage('', message) ?? []);
  const unread = isRecord(value.unreadBy) ? value.unreadBy[viewerId] : undefined;
  return {
    chatId,
    peerId,
    peer: isRecord(info) && (readText(info.firstName) || readText(info.userName)) ? { firstName: readText(info.firstName), lastName: readText(info.lastName), userName: readText(info.userName) } : null,
    product: readProduct(value.productContext),
    lastMessageAt: timeInMs(readTime(value.lastMessageTime)),
    unreadCount: typeof unread === 'number' ? Math.max(0, unread) : legacyMessages.filter((message) => message.receiverId === viewerId && message.status === 'sent').length,
    clearedAt: timeInMs(readTime(isRecord(value.clearedAt) ? value.clearedAt[viewerId] : null)),
    legacyMessages,
  };
}

/** The chats to list, newest first. One this member deleted comes back with its next message. */
export const listedBusinessChats = (chats: BusinessChat[]): BusinessChat[] =>
  chats.filter((chat) => chat.clearedAt === 0 || chat.lastMessageAt > chat.clearedAt).sort((left, right) => right.lastMessageAt - left.lastMessageAt);

/** Chats with something new, for the Chat tab's badge (one chat counts once, as on the website). */
export const countUnreadBusinessChats = (chats: BusinessChat[]): number => listedBusinessChats(chats).filter((chat) => chat.unreadCount > 0).length;

/** How long to wait before listening again after the live list stopped: 5 seconds, then twice as long each time, up to a minute. */
export const listenAgainDelay = (failures: number): number => Math.min(60_000, 5_000 * 2 ** Math.max(0, failures - 1));

type TimelineMessage = { id?: string; timestamp: ChatTime; deletedFor?: string[]; localState?: 'pending' | 'failed' };

/**
 * Oldest first: the saved messages this member has not deleted, with the ones still being sent from this phone. The
 * saved copy takes the place of its "sending" one.
 */
export function businessTimeline<TMessage extends TimelineMessage>(saved: TMessage[], local: TMessage[], viewerId: string, clearedAt: number): TMessage[] {
  const byId = new Map<string, TMessage>();
  [...local, ...saved].forEach((message) => { if (message.id) byId.set(message.id, message); });
  return [...byId.values()]
    .filter((message) => message.localState || (timeInMs(message.timestamp) > clearedAt && !message.deletedFor?.includes(viewerId)))
    .sort((left, right) => left.timestamp.seconds - right.timestamp.seconds || left.timestamp.nanoseconds - right.timestamp.nanoseconds);
}

/** "Blue, Large, $120.00" under the listing's name. */
export const describeBusinessProduct = (product: BusinessProduct): string =>
  [product.colorVariant, product.sizeVariant, product.price ? `$${product.price}` : null].filter(Boolean).join(' · ');

/** The name to show for the other person. */
export function businessPeerName(peer: BusinessPeer | null): string {
  if (!peer) return 'Ourlime member';
  return `${peer.firstName} ${peer.lastName}`.trim() || (peer.userName ? `@${peer.userName}` : 'Ourlime member');
}

const waitingProducts = new Map<string, { product: BusinessProduct; sellerName: string }>();

/** "Message seller": the chat with this seller takes the listing when it opens. */
export function startBusinessChat(sellerId: string, product: BusinessProduct, sellerName: string): void {
  waitingProducts.set(sellerId, { product, sellerName });
}

/** The listing "Message seller" was tapped on, once. */
export function takeBusinessChatStart(peerId: string): { product: BusinessProduct; sellerName: string } | null {
  const start = waitingProducts.get(peerId) ?? null;
  waitingProducts.delete(peerId);
  return start;
}
