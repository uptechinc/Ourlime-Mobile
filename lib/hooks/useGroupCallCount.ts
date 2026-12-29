import { useEffect, useState } from 'react';
import { groupChatLiveService } from '@/lib/services/GroupChatLiveService';

/** How many people are in the call of a chat, live; 0 until it is known. */
export function useGroupCallCount(chatId: string): number {
  const [counted, setCounted] = useState({ chatId, count: 0 });
  useEffect(() => groupChatLiveService.subscribeCall(chatId, (call) => {
    setCounted({ chatId, count: Object.keys(call?.participants ?? {}).length });
  }, () => setCounted({ chatId, count: 0 })), [chatId]);
  return counted.chatId === chatId ? counted.count : 0;
}
