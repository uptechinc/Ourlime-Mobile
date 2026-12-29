import type { ChatLocalFile, ChatOutbox } from '@/lib/hooks/useChatSender';

type AlbumItem<TMessage, TContent> = { pending: TMessage & { id: string }; content: TContent; localFile: ChatLocalFile };
type AlbumMessage = { id?: string; localState?: 'pending' | 'failed' };

/** The upload of an album stopped. Its photos that did not go yet wait to be tried again when the chat was left (`isKept`), and are gone when the person cancelled. */
export function stopAlbum<TMessage extends AlbumMessage, TContent extends object>(rest: readonly AlbumItem<TMessage, TContent>[], isKept: boolean, outbox: Pick<ChatOutbox<TMessage, TContent>, 'keep'>, discard: (messageId: string) => void): void {
  rest.forEach(({ pending, content, localFile }) => {
    if (isKept) outbox.keep({ ...pending, localState: 'failed' }, content, localFile);
    else discard(pending.id);
  });
}
