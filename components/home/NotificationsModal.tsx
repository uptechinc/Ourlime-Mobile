import { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  StatusBar,
  ActivityIndicator,
  FlatList,
  type ListRenderItemInfo,
} from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useRouter, type Href } from 'expo-router';
import NotificationMediaBadge from '@/components/ui/NotificationMediaBadge';
import CustomModal, { type CustomModalType } from '@/components/ui/CustomModal';
import { useNotifications } from '@/lib/contexts/NotificationContext';
import { notificationHelpers } from '@/lib/helpers/notificationHelpers';
import { RelationshipService } from '@/lib/services/RelationshipService';
import { AuthService } from '@/lib/services/AuthService';
import { SkeletonNotificationRow, SkeletonNotificationSectionHeader } from './SkeletonLoaders';
import type { NotificationData, NotificationType } from '@/lib/types/notification';
import type { DeletableContentType } from '@/lib/types/adminContent';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import ContentAppealModal from '@/components/moderation/ContentAppealModal';
import { NotificationService } from '@/lib/services/NotificationService';
import { notificationDestinationRegistry } from '@/lib/navigation/NotificationDestinationRegistry';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import SwipeDismissHandle from '@/components/ui/SwipeDismissHandle';
import { useSwipeDismiss } from '@/lib/hooks/useSwipeDismiss';
import ReadableColumn from '@/components/ui/ReadableColumn';
const notificationService = NotificationService.getInstance();

type NotificationsModalProps = {
  visible?: boolean;
  onClose: () => void;
  mode?: 'modal' | 'screen';
  initialNotificationId?: string;
  /** Website parity for /notifications?removalId=: opens the appeal form for that removed content. */
  initialRemovalId?: string;
};

const DELETABLE_CONTENT_TYPES: readonly DeletableContentType[] = ['post', 'comment', 'product', 'blog', 'project', 'community', 'lime'];
const toDeletableContentType = (value: string | undefined): DeletableContentType =>
  DELETABLE_CONTENT_TYPES.find((type) => type === value) ?? 'post';
const isAppealableRemoval = (notification: NotificationData): boolean =>
  notification.type === 'content_deleted_by_admin'
  && Boolean(notification.metadata?.contentId)
  && notification.metadata?.canAppeal !== false;

const relationshipService = RelationshipService.getInstance();
const authService = AuthService.getInstance();

type SortMode = 'unread_first' | 'newest_first';
type FilterCategory = 'all' | 'unread' | NotificationType;

// Same type filters as the website's notification panel (plus Unread).
const FILTER_OPTIONS: { id: FilterCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'friend_request', label: 'Friend Requests' },
  { id: 'friend_accepted', label: 'Friend Accepted' },
  { id: 'friend_declined', label: 'Friend Declined' },
  { id: 'follow', label: 'Follows' },
  { id: 'like', label: 'Likes' },
  { id: 'comment', label: 'Comments' },
  { id: 'repost', label: 'Reposts' },
  { id: 'mention', label: 'Mentions' },
  { id: 'community_invite', label: 'Community Invites' },
  { id: 'community_join_request', label: 'Community Join Requests' },
  { id: 'community_accepted', label: 'Community Accepted' },
  { id: 'community_rejected', label: 'Community Rejected' },
  { id: 'community_removed', label: 'Community Removed' },
  { id: 'community_report', label: 'Community Reports' },
  { id: 'report_action', label: 'Report Updates' },
  { id: 'event_cancelled', label: 'Cancelled Events' },
  { id: 'group_event', label: 'Group Events' },
  { id: 'group_announcement_reply', label: 'Announcement Replies' },
  { id: 'project_invite', label: 'E-Project Invites' },
  { id: 'community_project_link', label: 'Project Link Requests' },
  { id: 'job_application_update', label: 'Job Applications' },
  { id: 'job_interview', label: 'Job Interviews' },
  { id: 'job_review', label: 'Job Reviews' },
];
type NotificationSection = 'unread' | 'read';
type NotificationListRow =
  | { kind: 'notification'; notification: NotificationData }
  | { kind: 'section'; section: NotificationSection; count: number; expanded: boolean };

type DialogState = {
  visible: boolean;
  type: CustomModalType;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm?: () => void;
};

const getNotificationTime = (createdAt: NotificationData['createdAt']): number => {
  if (!createdAt) return 0;
  if (typeof createdAt === 'object' && 'seconds' in createdAt) return createdAt.seconds * 1000;
  return new Date(createdAt).getTime();
};

export default function NotificationsModal({ visible = true, onClose, mode = 'modal', initialNotificationId, initialRemovalId }: NotificationsModalProps) {
  const router = useRouter();
  const { isDark, colors } = useAppTheme();
  const swipeDismiss = useSwipeDismiss({ visible: visible && mode === 'modal', onDismiss: onClose });
  const { notifications, unreadCount, readCount, isLoading, loadError, hasMore, loadMore, markAsRead, markManyAsRead, markManyAsUnread, markAllAsRead, deleteNotifications, refreshNotifications } = useNotifications();

  const [sortMode, setSortMode] = useState<SortMode>('unread_first');
  const [activeFilter, setActiveFilter] = useState<FilterCategory>('all');
  // Type filters and "Newest first" work on the complete history (the default view pages through it).
  const needsCompleteList = (activeFilter !== 'all' && activeFilter !== 'unread') || sortMode === 'newest_first';
  const [completeList, setCompleteList] = useState<NotificationData[] | null>(null);
  const [loadingCompleteList, setLoadingCompleteList] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [readSectionChoice, setReadSectionChoice] = useState<boolean | null>(null);
  const [isUnreadExpanded, setIsUnreadExpanded] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [bulkLoadingAction, setBulkLoadingAction] = useState<'read' | 'unread' | 'delete' | null>(null);
  const loadGenerationRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const paginationArmedRef = useRef(false);
  const lastPaginationKeyRef = useRef<string | null>(null);

  // Removed-content notification whose appeal form is open (website ContentAppealModal).
  const [appealNotification, setAppealNotification] = useState<NotificationData | null>(null);
  const handledRemovalIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialRemovalId || handledRemovalIdRef.current === initialRemovalId) return;
    const removal = notifications.find((notification) => notification.type === 'content_deleted_by_admin' && notification.metadata?.contentId === initialRemovalId);
    if (!removal) return;
    handledRemovalIdRef.current = initialRemovalId;
    setAppealNotification(removal);
  }, [initialRemovalId, notifications]);

  // Track resolved friend request notifications (Web Parity)
  const [resolvedRequestIds, setResolvedRequestIds] = useState<Set<string>>(new Set());

  // Modern Dialog State
  const [dialogState, setDialogState] = useState<DialogState>({
    visible: false,
    type: 'info',
    title: '',
    message: '',
  });

  const currentUserId = authService.getCurrentUser()?.uid;

  // Success message shown inside the sheet: app-wide toasts render behind this sheet (a separate window on Android).
  const [feedback, setFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showFeedback = (message: string): void => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setFeedback(message);
    feedbackTimerRef.current = setTimeout(() => setFeedback(null), 2600);
  };

  const onRefresh = async () => {
    const generation = ++loadGenerationRef.current;
    paginationArmedRef.current = false;
    lastPaginationKeyRef.current = null;
    setRefreshing(true);
    try {
      await refreshNotifications();
    } finally {
      if (generation === loadGenerationRef.current) setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!needsCompleteList || !currentUserId) {
      setCompleteList(null);
      return;
    }
    let cancelled = false;
    setLoadingCompleteList(true);
    notificationService.fetchAll(currentUserId)
      .then((all) => { if (!cancelled) setCompleteList(all); })
      .catch((error: unknown) => console.warn('[NotificationsModal.loadCompleteList] Error:', error instanceof Error ? error.message : String(error)))
      .then(() => { if (!cancelled) setLoadingCompleteList(false); });
    return () => { cancelled = true; };
  }, [needsCompleteList, currentUserId, notifications]);

  const handleLoadMore = async (requiresUserGesture = true) => {
    if (needsCompleteList) return; // the complete list is already loaded
    const paginationKey = `${activeFilter}:${notifications.length}`;
    if (
      !hasMore
      || loadingMoreRef.current
      || (requiresUserGesture && !paginationArmedRef.current)
      || lastPaginationKeyRef.current === paginationKey
    ) return;
    paginationArmedRef.current = false;
    lastPaginationKeyRef.current = paginationKey;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      await loadMore();
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const handleToggleRead = async () => {
    if (!showReadNotifs && readItems.length === 0 && hasMore) {
      await handleLoadMore(false);
    }
    setReadSectionChoice(!showReadNotifs);
  };

  const closeDialog = () => setDialogState((prev) => ({ ...prev, visible: false }));

  // Strict normalization helper
  const isItemRead = (notification: NotificationData) => notification.isRead;

  // Filter list
  const filteredNotifications = useMemo(() => {
    let list = needsCompleteList && completeList ? completeList : notifications;
    if (activeFilter === 'unread') {
      list = list.filter((n) => !isItemRead(n));
    } else if (activeFilter !== 'all') {
      list = list.filter((n) => n.type === activeFilter);
    }
    return list;
  }, [notifications, activeFilter, needsCompleteList, completeList]);

  // Sort list
  const sortedNotifications = useMemo(() => {
    const copy = [...filteredNotifications];
    copy.sort((a, b) => {
      const aRead = isItemRead(a);
      const bRead = isItemRead(b);
      if (sortMode === 'unread_first' && aRead !== bRead) {
        return aRead ? 1 : -1;
      }
      const aTime = getNotificationTime(a.createdAt);
      const bTime = getNotificationTime(b.createdAt);
      return bTime - aTime;
    });
    return copy;
  }, [filteredNotifications, sortMode]);

  // Unread vs Read items
  const unreadItems = useMemo(() => sortedNotifications.filter((n) => !isItemRead(n)), [sortedNotifications]);
  const readItems = useMemo(() => sortedNotifications.filter((n) => isItemRead(n)), [sortedNotifications]);
  const showReadNotifs = readSectionChoice ?? unreadItems.length === 0;

  const displayReadCount = useMemo(() => {
    if (activeFilter === 'all' || activeFilter === 'unread') {
      return readCount;
    }
    return readItems.length;
  }, [activeFilter, readCount, readItems.length]);

  const displayUnreadCount = useMemo(() => {
    if (activeFilter === 'all' || activeFilter === 'unread') {
      return unreadCount;
    }
    return unreadItems.length;
  }, [activeFilter, unreadCount, unreadItems.length]);

  // Visible notifications currently shown in the list
  const visibleNotifications = useMemo(() => {
    if (sortMode === 'newest_first') return sortedNotifications;
    const items: NotificationData[] = [];
    if (isUnreadExpanded) items.push(...unreadItems);
    if (showReadNotifs) items.push(...readItems);
    return items;
  }, [sortMode, sortedNotifications, isUnreadExpanded, unreadItems, showReadNotifs, readItems]);

  const notificationRows = useMemo<NotificationListRow[]>(() => {
    if (sortMode === 'newest_first') {
      return sortedNotifications.map((notification) => ({ kind: 'notification', notification }));
    }
    const rows: NotificationListRow[] = [];
    if (unreadItems.length > 0) {
      rows.push({ kind: 'section', section: 'unread', count: displayUnreadCount, expanded: isUnreadExpanded });
      if (isUnreadExpanded) rows.push(...unreadItems.map((notification) => ({ kind: 'notification' as const, notification })));
    }
    if (displayReadCount > 0 || readItems.length > 0) {
      rows.push({ kind: 'section', section: 'read', count: displayReadCount, expanded: showReadNotifs });
      if (showReadNotifs) rows.push(...readItems.map((notification) => ({ kind: 'notification' as const, notification })));
    }
    return rows;
  }, [displayReadCount, displayUnreadCount, isUnreadExpanded, readItems, showReadNotifs, sortMode, sortedNotifications, unreadItems]);

  // Count unread vs read items among current selection
  const selectedUnreadCount = useMemo(() => {
    return Array.from(selectedIds).filter((id) => {
      const item = sortedNotifications.find((n) => n.id === id);
      return item && !isItemRead(item);
    }).length;
  }, [selectedIds, sortedNotifications]);

  const selectedReadCount = useMemo(() => {
    return Array.from(selectedIds).filter((id) => {
      const item = sortedNotifications.find((n) => n.id === id);
      return item && isItemRead(item);
    }).length;
  }, [selectedIds, sortedNotifications]);

  const toggleSelectAll = () => {
    const targetItems = visibleNotifications;
    if (selectedIds.size > 0 && selectedIds.size >= targetItems.length && targetItems.length > 0) {
      setSelectedIds(new Set());
      setSelectionMode(false);
    } else {
      const validIds = targetItems.map((n) => n.id).filter((id): id is string => typeof id === 'string' && id.length > 0);
      setSelectedIds(new Set(validIds));
      setSelectionMode(validIds.length > 0);
    }
  };

  const toggleSelectItem = (id?: string) => {
    if (!id) return;
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
    setSelectionMode(next.size > 0);
  };

  const handleLongPressCard = (id?: string) => {
    if (!id) return;
    setSelectionMode(true);
    toggleSelectItem(id);
  };

  const handlePromptBulkDelete = () => {
    if (selectedIds.size === 0 || bulkLoadingAction !== null) return;
    setDialogState({
      visible: true,
      type: 'danger',
      title: 'Delete Notifications?',
      message: `Are you sure you want to delete ${selectedIds.size} selected notification${selectedIds.size > 1 ? 's' : ''}? This action cannot be undone.`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      onConfirm: async () => {
        if (!currentUserId) return;
        setBulkLoadingAction('delete');
        try {
          const count = selectedIds.size;
          await deleteNotifications(Array.from(selectedIds));
          setSelectedIds(new Set());
          setSelectionMode(false);
          closeDialog();
          showFeedback(`Deleted ${count} notification${count === 1 ? '' : 's'}`);
        } catch (error: unknown) {
          console.error('[NotificationsModal.bulkDelete] Error:', error);
          closeDialog();
          setDialogState({ visible: true, type: 'error', title: 'Notifications not deleted', message: error instanceof Error ? error.message : 'The selected notifications could not be deleted.', confirmText: 'OK' });
        } finally {
          setBulkLoadingAction(null);
        }
      },
    });
  };

  const handlePromptSingleDelete = (id?: string) => {
    if (!id) return;
    setDialogState({
      visible: true,
      type: 'danger',
      title: 'Delete Notification?',
      message: 'Are you sure you want to delete this notification?',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      onConfirm: async () => {
        closeDialog();
        if (!currentUserId) return;
        try {
          await deleteNotifications([id]);
          showFeedback('Notification deleted');
        } catch (error: unknown) {
          console.error('[NotificationsModal.singleDelete] Error:', error);
          setDialogState({ visible: true, type: 'error', title: 'Notification not deleted', message: error instanceof Error ? error.message : 'The notification could not be deleted.', confirmText: 'OK' });
        }
      },
    });
  };

  const handleBulkMarkRead = async () => {
    if (!currentUserId || selectedIds.size === 0 || bulkLoadingAction !== null) return;
    const unreadIds = Array.from(selectedIds).filter((id) => sortedNotifications.some((notification) => notification.id === id && !isItemRead(notification)));
    if (unreadIds.length === 0) return;
    setBulkLoadingAction('read');
    try {
      await markManyAsRead(unreadIds);
      setSelectedIds(new Set());
      setSelectionMode(false);
      showFeedback(`Marked ${unreadIds.length} as read`);
    } catch (error: unknown) {
      setDialogState({ visible: true, type: 'error', title: 'Notifications not updated', message: error instanceof Error ? error.message : 'The selected notifications could not be marked as read.', confirmText: 'OK' });
    } finally {
      setBulkLoadingAction(null);
    }
  };

  const handleBulkMarkUnread = async () => {
    if (!currentUserId || selectedIds.size === 0 || bulkLoadingAction !== null) return;
    const readIds = Array.from(selectedIds).filter((id) => sortedNotifications.some((notification) => notification.id === id && isItemRead(notification)));
    if (readIds.length === 0) return;
    setBulkLoadingAction('unread');
    try {
      await markManyAsUnread(readIds);
      setSelectedIds(new Set());
      setSelectionMode(false);
      showFeedback(`Marked ${readIds.length} as unread`);
    } catch (error: unknown) {
      setDialogState({ visible: true, type: 'error', title: 'Notifications not updated', message: error instanceof Error ? error.message : 'The selected notifications could not be marked as unread.', confirmText: 'OK' });
    } finally {
      setBulkLoadingAction(null);
    }
  };

  const handleItemPress = async (item: NotificationData) => {
    if (selectionMode) {
      toggleSelectItem(item.id);
      return;
    }
    if (item.id && !isItemRead(item)) {
      // Opening the notification shouldn't wait on (or be blocked by) marking it read.
      void markAsRead(item.id).catch((error: unknown) => console.warn('[NotificationsModal.handleItemPress] Error:', error instanceof Error ? error.message : String(error)));
    }
    if (isAppealableRemoval(item)) {
      setAppealNotification(item);
      return;
    }
    const username = item.userDetails?.userName || item.metadata?.sourceUserName;
    const destinationData = {
      ...item.metadata,
      type: item.type,
      notificationId: item.id,
      userName: username,
      // E-Hub enquiry notices keep their link in metadata.path (they reuse the support_ticket type); dropping it sent
      // them to the support ticket screen ("TICKET_NOT_FOUND").
      path: item.metadata?.actionUrl || item.metadata?.path,
    };
    const destination = notificationDestinationRegistry.resolve(notificationDestinationRegistry.normalize(destinationData));
    const destinationPathname = typeof destination.route === 'string'
      ? destination.route.split(/[?#]/)[0]
      : typeof destination.route === 'object' && 'pathname' in destination.route
        ? destination.route.pathname
        : '';
    if (mode === 'screen' && destinationPathname === '/notifications') return;
    if (mode === 'modal') onClose();
    router.push(destination.route);
  };

  const handleViewAll = () => {
    onClose();
    router.push('/notifications' as Href);
  };

  const handleMarkAllRead = async (): Promise<void> => {
    if (unreadCount === 0 || markingAllRead) return;
    setMarkingAllRead(true);
    try {
      await markAllAsRead();
      showFeedback('All notifications marked as read');
    } catch (error: unknown) {
      setDialogState({
        visible: true,
        type: 'error',
        title: 'Notifications not updated',
        message: error instanceof Error ? error.message : 'Notifications could not be marked as read.',
        confirmText: 'OK',
      });
    } finally {
      setMarkingAllRead(false);
    }
  };

  const handleAcceptFriendRequest = async (item: NotificationData) => {
    const senderId = item.metadata?.sourceUserId || item.metadata?.sourceId || item.metadata?.senderId;
    const senderName = item.userDetails?.firstName || item.userDetails?.userName || 'Friend';
    if (!currentUserId || !senderId) {
      setDialogState({
        visible: true,
        type: 'warning',
        title: 'Unable to Process',
        message: 'Invalid friend request data.',
        confirmText: 'OK',
      });
      return;
    }

    try {
      await relationshipService.respondToFriendRequest(senderId, currentUserId, 'accept');

      if (item.id) {
        const nid = item.id;
        await markAsRead(nid);
        setResolvedRequestIds((prev) => new Set(prev).add(nid));
      }
      await refreshNotifications();

      setDialogState({
        visible: true,
        type: 'success',
        title: 'Friend Request Accepted',
        message: `You and ${senderName} are now friends!`,
        confirmText: 'Great!',
      });
    } catch (e) {
      console.error('[handleAcceptFriendRequest]', e);
      const message = e instanceof Error ? e.message : '';
      const requestGone = message === 'This friend request was cancelled.';
      // A cancelled request can't be accepted again: hide its buttons instead of offering a retry that fails.
      if (requestGone && item.id) {
        const nid = item.id;
        setResolvedRequestIds((prev) => new Set(prev).add(nid));
        void markAsRead(nid);
      }
      setDialogState({
        visible: true,
        type: 'warning',
        title: requestGone ? 'Request no longer available' : 'Action Failed',
        message: requestGone ? `${senderName} cancelled this friend request.` : message || 'Failed to accept friend request. Please try again.',
        confirmText: 'OK',
      });
    }
  };

  const handleDeclineFriendRequest = async (item: NotificationData) => {
    const senderId = item.metadata?.sourceUserId || item.metadata?.sourceId || item.metadata?.senderId;
    if (!currentUserId || !senderId) return;

    try {
      await relationshipService.respondToFriendRequest(senderId, currentUserId, 'decline');
      if (item.id) {
        const nid = item.id;
        await markAsRead(nid);
        setResolvedRequestIds((prev) => new Set(prev).add(nid));
      }
      await refreshNotifications();
    } catch (e) {
      console.error('[handleDeclineFriendRequest]', e);
    }
  };

  const renderNotificationCard = (item: NotificationData) => {
    const isSelected = item.id ? selectedIds.has(item.id) : false;
    const itemRead = isItemRead(item);
    const isFriendRequest = item.type === 'friend_request';
    const isResolved = item.id ? resolvedRequestIds.has(item.id) : false;
    const timeAgoStr = notificationHelpers.getTimeAgo(item.createdAt);

    return (
      <TouchableOpacity
        key={item.id}
        onPress={() => void handleItemPress(item)}
        onLongPress={() => handleLongPressCard(item.id)}
        activeOpacity={0.8}
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          padding: 14,
          borderRadius: 16,
          marginBottom: 10,
          backgroundColor: itemRead ? colors.surface : colors.successSurface,
          borderWidth: 1,
          borderColor: item.id === initialNotificationId ? colors.accent : itemRead ? colors.border : colors.successText,
        }}
      >
        {/* Checkbox (Shows when in Selection Mode or when item is selected) */}
        {(selectionMode || selectedIds.size > 0) && (
          <TouchableOpacity onPress={() => toggleSelectItem(item.id)} style={{ paddingRight: 10, paddingTop: 10 }}>
            <Icon name={isSelected ? 'check-square' : 'square'} size={18} color={isSelected ? '#10b981' : '#cbd5e1'} />
          </TouchableOpacity>
        )}

        {/* Notification Media & Action Badge */}
        <NotificationMediaBadge
          notification={item}
          size={46}
        />

        {/* Card Content */}
        <View style={{ flex: 1, marginLeft: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
              {item.title || notificationHelpers.formatNotificationTitle(item.type)}
            </Text>
            <TouchableOpacity onPress={() => handlePromptSingleDelete(item.id)} style={{ padding: 4 }} hitSlop={12} accessibilityRole="button" accessibilityLabel="Delete notification">
              <Icon name="trash-2" size={14} color={colors.mutedText} />
            </TouchableOpacity>
          </View>

          <Text style={{ fontSize: 13, color: colors.secondaryText, marginTop: 4, lineHeight: 18 }}>
            {item.message || notificationHelpers.formatNotificationMessage(item.type, item.userDetails?.userName || 'Someone')}
          </Text>

          <Text style={{ fontSize: 11, color: colors.mutedText, marginTop: 6, fontWeight: '500' }}>
            {timeAgoStr}
          </Text>

          {/* ── Friend Request Action Buttons / Resolved State (Web Parity) ── */}
          {isFriendRequest && (
            <View style={{ marginTop: 10 }}>
              {isResolved ? (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="check-circle" size={15} color="#10b981" style={{ marginRight: 6 }} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#10b981' }}>
                    Request handled
                  </Text>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    onPress={() => void handleAcceptFriendRequest(item)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: '#10b981',
                      paddingHorizontal: 16,
                      paddingVertical: 8,
                      borderRadius: 20,
                    }}
                  >
                    <Icon name="check" size={15} color="#ffffff" style={{ marginRight: 4 }} />
                    <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>Accept</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => void handleDeclineFriendRequest(item)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: colors.control,
                      paddingHorizontal: 16,
                      paddingVertical: 8,
                      borderRadius: 20,
                      borderWidth: 1,
                      borderColor: colors.border,
                    }}
                  >
                    <Icon name="x" size={15} color={colors.icon} style={{ marginRight: 4 }} />
                    <Text style={{ color: colors.secondaryText, fontSize: 13, fontWeight: '700' }}>Decline</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        </View>

        {!itemRead && (
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#10b981', marginLeft: 8, marginTop: 4 }} />
        )}
      </TouchableOpacity>
    );
  };

  const renderNotificationListRow = ({ item: row }: ListRenderItemInfo<NotificationListRow>) => {
    if (row.kind === 'notification') return renderNotificationCard(row.notification);
    const isUnreadSection = row.section === 'unread';
    const accentColor = isUnreadSection ? '#10b981' : colors.secondaryText;
    const handleSectionPress = () => {
      if (isUnreadSection) setIsUnreadExpanded((expanded) => !expanded);
      else void handleToggleRead();
    };
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${row.expanded ? 'Collapse' : 'Expand'} ${row.section} notifications`}
        onPress={handleSectionPress}
        activeOpacity={0.7}
        style={{
          minHeight: 44,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: isUnreadSection ? (isDark ? 'rgba(16, 185, 129, 0.1)' : '#ecfdf5') : colors.surface,
          paddingVertical: 10,
          paddingHorizontal: 14,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: isUnreadSection ? (isDark ? 'rgba(16, 185, 129, 0.25)' : '#a7f3d0') : colors.border,
          marginBottom: 10,
          marginTop: isUnreadSection ? 0 : 8,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: isUnreadSection ? '#10b981' : '#94a3b8', marginRight: 8 }} />
          <Text style={{ fontSize: 12, fontWeight: '800', color: accentColor, letterSpacing: 0.5 }}>{row.section.toUpperCase()}</Text>
          <View style={{ marginLeft: 8, backgroundColor: isUnreadSection ? (isDark ? 'rgba(16, 185, 129, 0.25)' : '#d1fae5') : (isDark ? 'rgba(148, 163, 184, 0.15)' : '#e2e8f0'), borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: accentColor }}>{row.count}</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {loadingMore && !isUnreadSection && !row.expanded && readItems.length === 0 ? <ActivityIndicator size="small" color={accentColor} /> : null}
          <Text style={{ fontSize: 12, fontWeight: '600', color: accentColor, marginHorizontal: 4 }}>{row.expanded ? 'Collapse' : 'Expand'}</Text>
          <Icon name={row.expanded ? 'chevron-up' : 'chevron-down'} size={15} color={accentColor} />
        </View>
      </TouchableOpacity>
    );
  };

  const workspace = (
      <Animated.View style={[{ flex: 1 }, mode === 'modal' ? swipeDismiss.animatedStyle : undefined]}><ReadableColumn>
      <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.canvas }}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />
        {mode === 'modal' ? <SwipeDismissHandle gesture={swipeDismiss.gesture} color={colors.border} animatedStyle={swipeDismiss.handleAnimatedStyle} accessibilityLabel="Swipe down to close notifications" /> : null}

        {/* Modern Confirmation Dialog */}
        <CustomModal
          visible={dialogState.visible}
          type={dialogState.type}
          title={dialogState.title}
          message={dialogState.message}
          confirmText={dialogState.confirmText}
          cancelText={dialogState.cancelText}
          onConfirm={dialogState.onConfirm}
          onClose={closeDialog}
        />

        {/* Modal Header */}
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 20,
          paddingVertical: 14,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          backgroundColor: colors.surface,
        }}>
          <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' }}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={mode === 'screen' ? 'Go back' : 'Close notifications'} onPress={onClose} hitSlop={8} style={{ minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center', marginRight: 4 }}>
              <Icon name={mode === 'screen' ? 'arrow-left' : 'x'} size={24} color={colors.icon} />
            </TouchableOpacity>
            <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 20, fontWeight: '800', color: colors.text }}>Notifications</Text>
          </View>

          <View style={{ flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {mode === 'modal' ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="View all notifications"
                onPress={handleViewAll}
                hitSlop={6}
                style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: colors.accentText }}>View all</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
              accessibilityState={{ disabled: unreadCount === 0 || markingAllRead, busy: markingAllRead }}
              disabled={unreadCount === 0 || markingAllRead}
              onPress={() => void handleMarkAllRead()}
              hitSlop={6}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, opacity: unreadCount === 0 ? 0.45 : 1 }}
            >
              {markingAllRead ? <ActivityIndicator size="small" color="#10b981" /> : <Icon name="check-circle" size={21} color="#10b981" />}
            </TouchableOpacity>
          </View>
        </View>

        {/* Filter Categories Pill Bar */}
        <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10 }}>
            {FILTER_OPTIONS.map((tab) => {
              const isActive = activeFilter === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => {
                    paginationArmedRef.current = false;
                    lastPaginationKeyRef.current = null;
                    setActiveFilter(tab.id);
                  }}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 6,
                    borderRadius: 20,
                    marginRight: 8,
                    backgroundColor: isActive ? colors.selectedControl : colors.control,
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '700', color: isActive ? colors.selectedText : colors.secondaryText }}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Selection & Controls Bar */}
        <View style={{
          paddingHorizontal: 16,
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          backgroundColor: colors.canvas,
        }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            {/* Select All / Deselect All */}
            <TouchableOpacity onPress={toggleSelectAll} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4 }}>
              <Icon
                name={selectedIds.size > 0 && selectedIds.size === visibleNotifications.length ? 'check-square' : 'square'}
                size={18}
                color={selectedIds.size > 0 ? '#10b981' : '#64748b'}
                style={{ marginRight: 6 }}
              />
              <Text style={{ fontSize: 13, color: colors.secondaryText, fontWeight: '700' }}>
                {selectedIds.size === visibleNotifications.length && visibleNotifications.length > 0 ? 'Deselect all' : 'Select all'}
              </Text>
            </TouchableOpacity>

            {/* Bulk Action Buttons */}
            {selectedIds.size > 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {selectedUnreadCount > 0 && (
                  <TouchableOpacity
                    disabled={bulkLoadingAction !== null}
                    onPress={() => void handleBulkMarkRead()}
                    style={{
                      backgroundColor: '#10b981',
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 10,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      opacity: bulkLoadingAction !== null ? 0.6 : 1,
                    }}
                  >
                    {bulkLoadingAction === 'read' ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : null}
                    <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>
                      Mark Read ({selectedUnreadCount})
                    </Text>
                  </TouchableOpacity>
                )}

                {selectedReadCount > 0 && (
                  <TouchableOpacity
                    disabled={bulkLoadingAction !== null}
                    onPress={() => void handleBulkMarkUnread()}
                    style={{
                      backgroundColor: '#3b82f6',
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 10,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      opacity: bulkLoadingAction !== null ? 0.6 : 1,
                    }}
                  >
                    {bulkLoadingAction === 'unread' ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : null}
                    <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>
                      Mark Unread ({selectedReadCount})
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  disabled={bulkLoadingAction !== null}
                  onPress={handlePromptBulkDelete}
                  style={{
                    backgroundColor: '#ef4444',
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    opacity: bulkLoadingAction !== null ? 0.6 : 1,
                  }}
                >
                  {bulkLoadingAction === 'delete' ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : null}
                  <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>
                    Delete ({selectedIds.size})
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                onPress={() => setSortMode((s) => (s === 'unread_first' ? 'newest_first' : 'unread_first'))}
                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4 }}
              >
                <Icon name="sliders" size={14} color="#64748b" style={{ marginRight: 4 }} />
                <Text style={{ fontSize: 13, color: colors.mutedText, fontWeight: '600' }}>
                  {sortMode === 'unread_first' ? 'Unread first' : 'Newest first'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <FlatList
          data={isLoading ? [] : notificationRows}
          keyExtractor={(row, index) => row.kind === 'notification' ? `notification-${row.notification.id ?? index}` : `section-${row.section}`}
          renderItem={renderNotificationListRow}
          style={{ flex: 1, backgroundColor: colors.canvas }}
          contentContainerStyle={{ padding: 16, paddingBottom: 60, flexGrow: notificationRows.length === 0 ? 1 : undefined }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor="#10b981" />}
          onScrollBeginDrag={() => {
            paginationArmedRef.current = true;
          }}
          onEndReached={() => void handleLoadMore()}
          onEndReachedThreshold={0.35}
          initialNumToRender={8}
          maxToRenderPerBatch={6}
          windowSize={7}
          removeClippedSubviews
          ListEmptyComponent={isLoading ? (
            <View>
              <SkeletonNotificationSectionHeader />
              <SkeletonNotificationRow />
              <SkeletonNotificationRow />
              <SkeletonNotificationRow />
              <SkeletonNotificationRow />
            </View>
          ) : loadError ? (
            <View style={{ flex: 1, paddingVertical: 80, alignItems: 'center' }}>
              <Icon name="wifi-off" size={44} color={colors.mutedText} />
              <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 14 }}>Couldn’t load notifications</Text>
              <Text style={{ fontSize: 14, color: colors.mutedText, marginTop: 4, textAlign: 'center', paddingHorizontal: 30 }}>Check your connection and try again.</Text>
              <TouchableOpacity onPress={() => { void refreshNotifications(); }} accessibilityRole="button" style={{ marginTop: 16, minHeight: 44, paddingHorizontal: 20, borderRadius: 22, justifyContent: 'center', backgroundColor: colors.successSurface }}>
                <Text style={{ color: colors.successText, fontWeight: '700' }}>Try again</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ flex: 1, paddingVertical: 80, alignItems: 'center' }}>
              <Icon name="bell-off" size={48} color="#cbd5e1" />
              <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 14 }}>No Notifications</Text>
              <Text style={{ fontSize: 14, color: colors.mutedText, marginTop: 4, textAlign: 'center', paddingHorizontal: 30 }}>
                When someone likes your posts, comments, or sends friend requests, you will see them here.
              </Text>
            </View>
          )}
          ListFooterComponent={loadingMore || (loadingCompleteList && !completeList) ? <ActivityIndicator color="#10b981" style={{ marginVertical: 16 }} /> : mode === 'screen' ? <CopyrightFooter /> : null}
        />
        {feedback ? (
          <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, bottom: 28, alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 22, backgroundColor: '#0f172a', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, elevation: 8 }}>
              <Icon name="check-circle" size={16} color="#10b981" />
              <Text style={{ color: '#ffffff', fontWeight: '700' }}>{feedback}</Text>
            </View>
          </View>
        ) : null}
        {appealNotification?.metadata?.contentId ? (
          <ContentAppealModal
            visible
            onClose={() => setAppealNotification(null)}
            contentId={appealNotification.metadata.contentId}
            contentType={toDeletableContentType(appealNotification.metadata.contentType)}
            contentTitle={appealNotification.metadata.contentTitle}
            deletionReason={appealNotification.metadata.reason}
          />
        ) : null}
      </SafeAreaView>
      </ReadableColumn></Animated.View>
  );

  if (mode === 'screen') return workspace;

  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent presentationStyle="overFullScreen" animationType="none" onRequestClose={swipeDismiss.dismissWithAnimation}>
      {workspace}
    </Modal>
  );
}
