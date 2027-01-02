import { deleteLastCharacter } from '@/lib/utils/deleteLastCharacter';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import {
	ActivityIndicator,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
	Text,
	TextInput,
	TouchableOpacity,
	View,
	type LayoutChangeEvent,
} from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import CustomModal, { type CustomModalType } from '@/components/ui/CustomModal';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
	SafeAreaView,
	useSafeAreaInsets,
} from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { Ionicons } from '@expo/vector-icons';
import UserAvatar from '@/components/ui/UserAvatar';
import MentionSuggestionList from '@/components/ui/MentionSuggestionList';
import { useMentionAutocomplete } from '@/lib/hooks/useMentionAutocomplete';
import {
	CommentService,
	type CommentAuthor,
	type CommentMediaAsset,
	type PostComment,
	type PostReply,
} from '@/lib/services/CommentService';
import type { PostItem } from '@/lib/services/PostService';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { Image } from 'expo-image';
import GifPickerModal from '@/components/comments/GifPickerModal';
import { EmojiStickerKeyboard } from '@/components/chat/EmojiStickerKeyboard';
import type { Sticker } from '@/lib/types/sticker';
import { getLocalStickerSource } from '@/assets/images/stickers/stickerMap';
import SwipeDismissHandle from '@/components/ui/SwipeDismissHandle';
import { useSwipeDismiss } from '@/lib/hooks/useSwipeDismiss';
import AnimatedActionButton from '@/components/ui/AnimatedActionButton';
import { SkeletonCommentRow } from '@/components/home/SkeletonLoaders';
import RichTextContent from '@/components/ui/RichTextContent';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import CommunityReportModal from '@/components/communities/CommunityReportModal';
import {
	ModerationService,
	type ReportReasonCategory,
} from '@/lib/services/ModerationService';
import type { ChildSafetyIntakeValues } from '@/lib/types/childSafety';
import ReadableColumn from '@/components/ui/ReadableColumn';
import AdminDeletionModal from '@/components/moderation/AdminDeletionModal';
import { adminAccessService } from '@/lib/services/AdminAccessService';
import { pollVoteService } from '@/lib/services/PollVoteService';

const moderationService = ModerationService.getInstance();

type CommentReportTarget = {
	id: string;
	contentType: 'comment' | 'reply';
	authorId: string;
	authorName: string;
	preview: string;
};

type ReplyThread = {
	items: PostReply[];
	expanded: boolean;
	loading: boolean;
	hasMore: boolean;
	nextCursor: number | null;
};

type ReplyTarget = {
	commentId: string;
	parentReplyId?: string;
	userName: string;
};

type EditTarget = {
	type: 'comment' | 'reply';
	id: string;
	rootCommentId: string;
};

type CommentsModalProps = {
	post: PostItem;
	userId: string;
	onClose: () => void;
	onPostUpdate: (post: PostItem) => void;
	focusRootCommentId?: string;
	focusCommentId?: string;
	focusReplyId?: string;
};

const commentService = CommentService.getInstance();

const formatTimestamp = (milliseconds: number): string => {
	const elapsed = Math.max(0, Date.now() - milliseconds);
	const minutes = Math.floor(elapsed / 60000);
	if (minutes < 1) return 'now';
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}h`;
	const days = Math.floor(hours / 24);
	if (days < 7) return `${days}d`;
	return new Date(milliseconds).toLocaleDateString();
};

export default function CommentsModal({
	post,
	userId,
	onClose,
	onPostUpdate,
	focusRootCommentId,
	focusCommentId,
	focusReplyId,
}: CommentsModalProps) {
	const router = useRouter();
	const { colors } = useAppTheme();
	const insets = useSafeAreaInsets();
	const [comments, setComments] = useState<PostComment[]>([]);
	const [replyThreads, setReplyThreads] = useState<Record<string, ReplyThread>>(
		{}
	);
	const [commentText, setCommentText] = useState('');
	const [replyText, setReplyText] = useState('');
	const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
	const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
	const [editText, setEditText] = useState('');
	// "@" picker for whichever composer is showing (new comment, reply, or edit).
	const commentMention = useMentionAutocomplete({ value: commentText, onChangeText: setCommentText, enabled: !editTarget && !replyTarget });
	const replyMention = useMentionAutocomplete({ value: replyText, onChangeText: setReplyText, enabled: Boolean(replyTarget) && !editTarget });
	const editMention = useMentionAutocomplete({ value: editText, onChangeText: setEditText, enabled: Boolean(editTarget) });
	const [loading, setLoading] = useState(true);
	const [loadingMore, setLoadingMore] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const swipeDismiss = useSwipeDismiss({
		visible: true,
		onDismiss: onClose,
		disabled: submitting,
	});
	const [hasMore, setHasMore] = useState(false);
	const [nextCursor, setNextCursor] = useState<number | null>(null);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [gifPickerOpen, setGifPickerOpen] = useState(false);
	const [enhancementPickerOpen, setEnhancementPickerOpen] = useState(false);
	const [selectedMedia, setSelectedMedia] = useState<CommentMediaAsset | null>(null);
	const [highlightedTargetId, setHighlightedTargetId] = useState<string | null>(null);
	const [resolvedFocusRootId, setResolvedFocusRootId] = useState<string | null>(null);
	const [reportTarget, setReportTarget] = useState<CommentReportTarget | null>(null);
	const [isAdmin, setIsAdmin] = useState(false);
	const [adminRemoveTarget, setAdminRemoveTarget] = useState<PostComment | null>(null);
	// Poll author only: each voter's chosen option ids.
	const [voterChoices, setVoterChoices] = useState<Map<string, string[]> | null>(null);
	const commentsScrollRef = useRef<ScrollView | null>(null);
	const hasScrolledToFocusRef = useRef(false);
	const [dialogState, setDialogState] = useState<{
		visible: boolean;
		type: CustomModalType;
		title: string;
		message: string;
		confirmText?: string;
		cancelText?: string;
		onConfirm?: () => void;
	}>({
		visible: false,
		type: 'info',
		title: '',
		message: '',
	});

	useEffect(() => {
		let active = true;
		void adminAccessService.checkAdmin().then((result) => {
			if (active) setIsAdmin(result);
		});
		return () => {
			active = false;
		};
	}, []);

	// Who voted for what is private to the poll's author, and to nobody on an anonymous poll (firestore.rules).
	const canSeeVotes = post.type === 'poll' && post.userId === userId && post.pollSettings?.anonymous !== true;
	const legacyVotes = post.pollVotes;
	useEffect(() => {
		if (!canSeeVotes) {
			setVoterChoices(null);
			return;
		}
		let active = true;
		pollVoteService
			.loadFeedChoices(post.id, legacyVotes ?? {})
			.then((choices) => {
				if (active) setVoterChoices(choices);
			})
			.catch((error: unknown) => {
				console.error('[CommentsModal.loadFeedChoices] Error:', error);
			});
		return () => {
			active = false;
		};
	}, [canSeeVotes, legacyVotes, post.id]);

	const getVotedLabel = (authorId: string): string | null => {
		const chosen = voterChoices?.get(authorId);
		if (!chosen) return null;
		return (post.pollOptions ?? []).filter((option) => chosen.includes(option.id)).map((option) => option.text).join(', ') || null;
	};

	const handleOpenProfile = (author: Pick<CommentAuthor, 'id' | 'userName'>) => {
		if (!author.userName || author.userName === 'deleted-user') return;
		onClose();
		if (author.id === userId) {
			router.push('/(tabs)/Profile');
			return;
		}
		router.push({ pathname: '/profile/[username]', params: { username: author.userName } });
	};

	const renderVotedLabel = (authorId: string) => {
		const label = getVotedLabel(authorId);
		if (!label) return null;
		return (
			<View style={{ alignSelf: 'flex-start', marginTop: 4, borderRadius: 999, backgroundColor: colors.successSurface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 8, paddingVertical: 2 }}>
				<Text style={{ color: colors.successText, fontSize: 11, fontWeight: '700' }}>Voted: {label}</Text>
			</View>
		);
	};

	const closeDialog = () => {
		setDialogState((prev) => ({ ...prev, visible: false }));
	};

	const handleDelete = async (type: 'comment' | 'reply', id: string, rootCommentId: string) => {
		closeDialog();
		try {
			if (type === 'comment') {
				const removedCount = await commentService.deleteComment(post.id, id);
				setComments((current) => current.filter((comment) => comment.id !== id));
				setReplyThreads((current) => {
					const next = { ...current };
					delete next[id];
					return next;
				});
				onPostUpdate({
					...post,
					stats: { ...post.stats, comments: Math.max(0, post.stats.comments - removedCount) },
				});
			} else {
				const removedCount = await commentService.deleteReply(rootCommentId, id);
				if (removedCount > 0) onPostUpdate({ ...post, stats: { ...post.stats, comments: Math.max(0, post.stats.comments - removedCount) } });
				setReplyThreads((current) => {
					const thread = current[rootCommentId];
					if (!thread) return current;
					return { ...current, [rootCommentId]: { ...thread, items: thread.items.filter((reply) => reply.id !== id) } };
				});
				setComments((current) =>
					current.map((comment) =>
						comment.id === rootCommentId
							? { ...comment, replyCount: Math.max(0, comment.replyCount - 1) }
							: comment
					)
				);
			}
		} catch (error: unknown) {
			console.error('[CommentsModal.handleDelete] Error:', error);
			setDialogState({
				visible: true,
				type: 'error',
				title: 'Not deleted',
				message: error instanceof Error ? error.message : 'Please try again',
			});
		}
	};

	const handleSubmitReport = useCallback(
		async (
			category: ReportReasonCategory,
			reason: string,
			details: string,
			childSafety?: ChildSafetyIntakeValues
		) => {
			if (!reportTarget) return;
			await moderationService.reportContent(reportTarget.contentType, {
				targetId: reportTarget.id,
				reportedUserId: reportTarget.authorId,
				reasonCategory: category,
				reason,
				description: details,
				parentContentId: post.id,
				...childSafety,
			});
			setReportTarget(null);
		},
		[post.id, reportTarget]
	);

	const handleEmojiSelect = (emoji: string) => {
		if (replyTarget) {
			setReplyText((current) => `${current}${emoji}`);
			return;
		}
		setCommentText((current) => `${current}${emoji}`);
	};

	const handleStickerSelect = (sticker: Sticker) => {
		setSelectedMedia({
			id: sticker.id,
			name: sticker.name,
			imageUrl: sticker.imageUrl,
			type: 'sticker',
		});
	};

	const loadComments = useCallback(
		async (cursor?: number | null, append = false) => {
			if (append) {
				setLoadingMore(true);
			} else {
				setLoading(true);
			}
			setErrorMessage(null);
			try {
				const page = await commentService.fetchComments(post.id, cursor, post.userId);
				setComments((current) =>
					append
						? [
								...current,
								...page.items.filter(
									(item) => !current.some((existing) => existing.id === item.id)
								),
							]
						: page.items
				);
				setHasMore(page.hasMore);
				setNextCursor(page.nextCursor);
			} catch (error: unknown) {
				setErrorMessage(
					error instanceof Error ? error.message : 'Could not load comments'
				);
			} finally {
				setLoading(false);
				setLoadingMore(false);
			}
		},
		[post.id, post.userId]
	);

	useEffect(() => {
		let active = true;
		const loadInitialComments = async () => {
			await loadComments();
			if (!active || (!focusRootCommentId && !focusCommentId && !focusReplyId)) return;
			try {
				const focus = await commentService.fetchCommentFocus(post.id, {
					rootCommentId: focusRootCommentId,
					commentId: focusCommentId,
					replyId: focusReplyId,
				}, post.userId);
				if (!active) return;
				setComments((current) => [
					focus.rootComment,
					...current.filter((comment) => comment.id !== focus.rootComment.id),
				]);
				setResolvedFocusRootId(focus.rootComment.id);
				setReplyThreads({
					[focus.rootComment.id]: {
						items: focus.replies,
						expanded: true,
						loading: false,
						hasMore: focus.truncated,
						nextCursor: null,
					},
				});
				setHighlightedTargetId(focus.targetId);
			} catch (focusError: unknown) {
				if (active) {
					setErrorMessage(
						focusError instanceof Error
							? `${focusError.message}. Showing the available comments instead.`
							: 'The linked comment is unavailable. Showing the available comments instead.'
					);
				}
			}
		};
		void loadInitialComments();
		return () => {
			active = false;
		};
	}, [focusCommentId, focusReplyId, focusRootCommentId, loadComments, post.id, post.userId]);

	useEffect(() => {
		if (!highlightedTargetId) return;
		const timeout = setTimeout(() => setHighlightedTargetId(null), 3200);
		return () => clearTimeout(timeout);
	}, [highlightedTargetId]);

	const handleFocusedRootLayout = (event: LayoutChangeEvent, commentId: string) => {
		const targetRootId = resolvedFocusRootId || focusRootCommentId || focusCommentId;
		if (hasScrolledToFocusRef.current || !highlightedTargetId || commentId !== targetRootId) return;
		hasScrolledToFocusRef.current = true;
		commentsScrollRef.current?.scrollTo({
			y: Math.max(0, event.nativeEvent.layout.y - 12),
			animated: true,
		});
	};

	const handleToggleReplies = async (commentId: string) => {
		const existing = replyThreads[commentId];
		if (existing) {
			setReplyThreads((current) => ({
				...current,
				[commentId]: { ...existing, expanded: !existing.expanded },
			}));
			return;
		}
		setReplyThreads((current) => ({
			...current,
			[commentId]: {
				items: [],
				expanded: true,
				loading: true,
				hasMore: false,
				nextCursor: null,
			},
		}));
		try {
			const page = await commentService.fetchReplies(commentId);
			setReplyThreads((current) => ({
				...current,
				[commentId]: {
					items: page.items,
					expanded: true,
					loading: false,
					hasMore: page.hasMore,
					nextCursor: page.nextCursor,
				},
			}));
		} catch (error: unknown) {
			setDialogState({
				visible: true,
				type: 'error',
				title: 'Replies unavailable',
				message: error instanceof Error ? error.message : 'Could not load replies',
				confirmText: 'OK',
			});
			setReplyThreads((current) => ({
				...current,
				[commentId]: {
					items: [],
					expanded: true,
					loading: false,
					hasMore: false,
					nextCursor: null,
				},
			}));
		}
	};

	const handleLoadMoreReplies = async (commentId: string) => {
		const thread = replyThreads[commentId];
		if (!thread?.nextCursor || thread.loading) return;
		setReplyThreads((current) => ({
			...current,
			[commentId]: { ...thread, loading: true },
		}));
		try {
			const page = await commentService.fetchReplies(
				commentId,
				thread.nextCursor
			);
			setReplyThreads((current) => ({
				...current,
				[commentId]: {
					items: [
						...thread.items,
						...page.items.filter(
							(item) =>
								!thread.items.some((existing) => existing.id === item.id)
						),
					],
					expanded: true,
					loading: false,
					hasMore: page.hasMore,
					nextCursor: page.nextCursor,
				},
			}));
		} catch (error: unknown) {
			setReplyThreads((current) => ({
				...current,
				[commentId]: { ...thread, loading: false },
			}));
			setDialogState({
				visible: true,
				type: 'error',
				title: 'Replies unavailable',
				message: error instanceof Error ? error.message : 'Could not load more replies',
				confirmText: 'OK',
			});
		}
	};

	const handleSubmitComment = async () => {
		if ((!commentText.trim() && !selectedMedia) || submitting) return;
		setSubmitting(true);
		try {
			const created = await commentService.createComment(
				post.id,
				commentText,
				selectedMedia ?? undefined
			);
			setComments((current) => [created, ...current]);
			setCommentText('');
			setSelectedMedia(null);
			onPostUpdate({
				...post,
				stats: { ...post.stats, comments: post.stats.comments + 1 },
			});
			void interactionFeedbackService.play('success');
		} catch (error: unknown) {
			setDialogState({
				visible: true,
				type: 'error',
				title: 'Comment not posted',
				message: error instanceof Error ? error.message : 'Please try again',
				confirmText: 'OK',
			});
		} finally {
			setSubmitting(false);
		}
	};

	const handleSubmitReply = async () => {
		if (!replyTarget || (!replyText.trim() && !selectedMedia) || submitting)
			return;
		setSubmitting(true);
		try {
			const created = await commentService.createReply({
				commentId: replyTarget.commentId,
				content: replyText,
				parentReplyId: replyTarget.parentReplyId,
				replyToUserName: replyTarget.userName,
				sticker: selectedMedia ?? undefined,
			});
			const thread = replyThreads[replyTarget.commentId];
			setReplyThreads((current) => ({
				...current,
				[replyTarget.commentId]: {
					items: [...(thread?.items ?? []), created],
					expanded: true,
					loading: false,
					hasMore: thread?.hasMore ?? false,
					nextCursor: thread?.nextCursor ?? null,
				},
			}));
			setComments((current) =>
				current.map((comment) =>
					comment.id === replyTarget.commentId
						? { ...comment, replyCount: comment.replyCount + 1 }
						: comment
				)
			);
			if (created.isCounted) onPostUpdate({ ...post, stats: { ...post.stats, comments: post.stats.comments + 1 } });
			setReplyText('');
			setSelectedMedia(null);
			setReplyTarget(null);
			void interactionFeedbackService.play('success');
		} catch (error: unknown) {
			setDialogState({
				visible: true,
				type: 'error',
				title: 'Reply not posted',
				message: error instanceof Error ? error.message : 'Please try again',
				confirmText: 'OK',
			});
		} finally {
			setSubmitting(false);
		}
	};

	const handleToggleLike = async (
		type: 'comment' | 'reply',
		targetId: string,
		rootCommentId: string
	) => {
		const updateItem = <
			TItem extends { id: string; isLiked: boolean; likeCount: number; creatorLiked?: boolean },
		>(
			item: TItem
		): TItem =>
			item.id === targetId
				? {
						...item,
						isLiked: !item.isLiked,
						likeCount: Math.max(0, item.likeCount + (item.isLiked ? -1 : 1)),
						creatorLiked: userId === post.userId ? !item.isLiked : item.creatorLiked,
					}
				: item;
		if (type === 'comment') {
			setComments((current) => current.map(updateItem));
		} else {
			setReplyThreads((current) => ({
				...current,
				[rootCommentId]: {
					...current[rootCommentId],
					items: (current[rootCommentId]?.items ?? []).map(updateItem),
				},
			}));
		}
		try {
			await commentService.toggleLike(type, targetId);
		} catch (error: unknown) {
			if (type === 'comment') {
				setComments((current) => current.map(updateItem));
			} else {
				setReplyThreads((current) => ({
					...current,
					[rootCommentId]: {
						...current[rootCommentId],
						items: (current[rootCommentId]?.items ?? []).map(updateItem),
					},
				}));
			}
			setDialogState({
				visible: true,
				type: 'error',
				title: 'Like not updated',
				message: error instanceof Error ? error.message : 'Please try again',
				confirmText: 'OK',
			});
		}
	};

	const handleSubmitEdit = async () => {
		if (!editTarget || !editText.trim() || submitting) return;
		setSubmitting(true);
		try {
			const editedAtMs =
				editTarget.type === 'comment'
					? await commentService.editComment(post.id, editTarget.id, editText)
					: await commentService.editReply(
							editTarget.rootCommentId,
							editTarget.id,
							editText
						);
			if (editTarget.type === 'comment') {
				setComments((current) =>
					current.map((item) =>
						item.id === editTarget.id
							? { ...item, content: editText.trim(), editedAtMs }
							: item
					)
				);
			} else {
				setReplyThreads((current) => ({
					...current,
					[editTarget.rootCommentId]: {
						...current[editTarget.rootCommentId],
						items: (current[editTarget.rootCommentId]?.items ?? []).map(
							(item) =>
								item.id === editTarget.id
									? { ...item, content: editText.trim(), editedAtMs }
									: item
						),
					},
				}));
			}
			setEditTarget(null);
			setEditText('');
		} catch (error: unknown) {
			setDialogState({
				visible: true,
				type: 'error',
				title: 'Edit not saved',
				message: error instanceof Error ? error.message : 'Please try again',
				confirmText: 'OK',
			});
		} finally {
			setSubmitting(false);
		}
	};

	const renderActions = (
		item: PostComment | PostReply,
		type: 'comment' | 'reply',
		rootCommentId: string
	) => (
		<View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 6, marginTop: 7 }}>
			<AnimatedActionButton
				feedback="like"
				accessibilityLabel={item.isLiked ? 'Unlike comment' : 'Like comment'}
				onPress={() => void handleToggleLike(type, item.id, rootCommentId)}
				style={{ flexDirection: 'row', alignItems: 'center', marginRight: 16 }}
			>
				<Icon
					name="heart"
					size={14}
					color={item.isLiked ? '#ef4444' : colors.mutedText}
				/>
				<Text
					style={{
						marginLeft: 4,
						color: item.isLiked ? '#ef4444' : colors.mutedText,
						fontSize: 12,
						fontWeight: '600',
					}}
				>
					{item.likeCount || 'Like'}
				</Text>
			</AnimatedActionButton>
			<TouchableOpacity
				onPress={() => {
					setReplyTarget({
						commentId: rootCommentId,
						parentReplyId: type === 'reply' ? item.id : undefined,
						userName: item.author.userName,
					});
					setReplyText('');
				}}
			>
				<Text
					style={{
						marginRight: 16,
						color: colors.mutedText,
						fontSize: 12,
						fontWeight: '600',
					}}
				>
					Reply
				</Text>
			</TouchableOpacity>
			{item.author.id === userId ? (
				<>
				<TouchableOpacity
					onPress={() => {
						setEditTarget({ type, id: item.id, rootCommentId });
						setEditText(item.content);
						setReplyTarget(null);
					}}
				>
					<Text
						style={{
							marginRight: 16,
							color: colors.mutedText,
							fontSize: 12,
							fontWeight: '600',
						}}
					>
						Edit
					</Text>
				</TouchableOpacity>
				<TouchableOpacity
					accessibilityRole="button"
					accessibilityLabel={type === 'comment' ? 'Delete comment' : 'Delete reply'}
					onPress={() =>
						setDialogState({
							visible: true,
							type: 'danger',
							title: type === 'comment' ? 'Delete comment?' : 'Delete reply?',
							message: type === 'comment' ? 'This removes your comment and its replies. It cannot be undone.' : 'This cannot be undone.',
							confirmText: 'Delete',
							cancelText: 'Cancel',
							onConfirm: () => void handleDelete(type, item.id, rootCommentId),
						})
					}
				>
					<Text
						style={{
							marginRight: 16,
							color: colors.destructiveText,
							fontSize: 12,
							fontWeight: '600',
						}}
					>
						Delete
					</Text>
				</TouchableOpacity>
				</>
			) : (
				<TouchableOpacity
					onPress={() => {
						setReportTarget({
							id: item.id,
							contentType: type,
							authorId: item.author.id,
							authorName:
								item.author.userName ||
								`${item.author.firstName} ${item.author.lastName}`.trim(),
							preview:
								item.content ||
								(item.sticker ? '[Sticker]' : 'Comment'),
						});
					}}
				>
					<Text
						style={{
							marginRight: 16,
							color: colors.mutedText,
							fontSize: 12,
							fontWeight: '600',
						}}
					>
						Report
					</Text>
				</TouchableOpacity>
			)}
			{/* As on the website: admins can take down a comment, not a reply. */}
			{isAdmin && type === 'comment' && 'replyCount' in item && item.author.id !== userId ? (
				<TouchableOpacity
					onPress={() => setAdminRemoveTarget(item)}
					accessibilityRole="button"
					accessibilityLabel={`Remove comment by @${item.author.userName} as an admin`}
					style={{ flexDirection: 'row', alignItems: 'center', marginRight: 16 }}
				>
					<Icon name="shield" size={12} color={colors.destructiveText} />
					<Text style={{ marginLeft: 4, color: colors.destructiveText, fontSize: 12, fontWeight: '600' }}>
						Remove
					</Text>
				</TouchableOpacity>
			) : null}
			<Text style={{ color: colors.disabledText, fontSize: 11 }}>
				{formatTimestamp(item.createdAtMs)}
				{item.editedAtMs ? ' · Edited' : ''}
			</Text>
		</View>
	);

	const renderReply = (reply: PostReply, rootCommentId: string) => (
		<Animated.View
			entering={FadeInDown.duration(200)}
			key={reply.id}
			style={{
				flexDirection: 'row',
				marginTop: 12,
				borderRadius: 16,
				backgroundColor: highlightedTargetId === reply.id ? colors.successSurface : 'transparent',
				padding: highlightedTargetId === reply.id ? 6 : 0,
			}}
		>
			<TouchableOpacity
				onPress={() => handleOpenProfile(reply.author)}
				accessibilityRole="button"
				accessibilityLabel={`View @${reply.author.userName}'s profile`}
				style={{ alignSelf: 'flex-start' }}
			>
				<UserAvatar userId={reply.author.id}
					profileImage={reply.author.profileImage}
					firstName={reply.author.firstName || reply.author.userName}
					size={30}
				/>
			</TouchableOpacity>
			<View style={{ flex: 1, marginLeft: 9 }}>
				<View
					style={{
						borderRadius: 16,
						borderTopLeftRadius: 5,
						backgroundColor: colors.successSurface,
						paddingHorizontal: 12,
						paddingVertical: 9,
					}}
				>
					<Text onPress={() => handleOpenProfile(reply.author)} accessibilityRole="link" style={{ alignSelf: 'flex-start', color: colors.text, fontWeight: '700', fontSize: 12 }}>
						{reply.author.firstName} {reply.author.lastName}{' '}
						<Text style={{ color: colors.mutedText, fontWeight: '400' }}>
							@{reply.author.userName}
						</Text>
					</Text>
					{renderVotedLabel(reply.author.id)}
					<RichTextContent
						content={`${reply.replyToUserName ? `@${reply.replyToUserName} ` : ''}${reply.content}`}
						style={{ marginTop: 4, color: colors.secondaryText, fontSize: 13 }}
						linkColor={colors.accentText}
						mentionColor={colors.successText}
						renderYouTubeEmbeds={false}
					/>
					{reply.sticker ? (
						<Image
							source={
								reply.sticker.type === 'sticker'
									? getLocalStickerSource(reply.sticker.imageUrl) ?? { uri: reply.sticker.imageUrl }
									: { uri: reply.sticker.imageUrl }
							}
							recyclingKey={reply.sticker.id}
							contentFit="contain"
							style={{
								width: 180,
								height: 130,
								borderRadius: 10,
								marginTop: 7,
							}}
						/>
					) : null}
				</View>
				{renderActions(reply, 'reply', rootCommentId)}
			</View>
		</Animated.View>
	);

	return (
		<Modal
			visible
			transparent
			statusBarTranslucent
			navigationBarTranslucent
			presentationStyle="overFullScreen"
			animationType="none"
			onRequestClose={swipeDismiss.dismissWithAnimation}
		>
			<Animated.View style={[{ flex: 1 }, swipeDismiss.animatedStyle]}><ReadableColumn>
				<SafeAreaView
					style={{ flex: 1, backgroundColor: colors.surface }}
					edges={['top', 'left', 'right']}
				>
					<SwipeDismissHandle
						gesture={swipeDismiss.gesture}
						color={colors.border}
						animatedStyle={swipeDismiss.handleAnimatedStyle}
						accessibilityLabel="Swipe down to close post comments"
					/>
					<View
						style={{
							flexDirection: 'row',
							alignItems: 'center',
							paddingHorizontal: 16,
							paddingVertical: 12,
							borderBottomWidth: 1,
							borderBottomColor: colors.border,
						}}
					>
						<Text
							style={{
								flex: 1,
								fontSize: 18,
								color: colors.text,
								fontWeight: '800',
							}}
						>
							Comments
						</Text>
						<TouchableOpacity
							onPress={onClose}
							accessibilityLabel="Close comments"
							style={{ padding: 8 }}
						>
							<Icon name="x" size={23} color={colors.icon} />
						</TouchableOpacity>
					</View>
					<KeyboardAvoidingView
						style={{ flex: 1 }}
						behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
					>
						<ScrollView
							ref={commentsScrollRef}
							style={{ flex: 1 }}
							contentContainerStyle={{ padding: 14, paddingBottom: 28 }}
							keyboardShouldPersistTaps="handled"
						>
							<View
								style={{
									marginBottom: 16,
									borderRadius: 18,
									borderWidth: 1,
									borderColor: colors.border,
									backgroundColor: colors.control,
									padding: 13,
								}}
							>
								<View style={{ flexDirection: 'row', alignItems: 'center' }}>
									<UserAvatar userId={post.user.id}
										profileImage={post.user.profileImage}
										firstName={post.user.firstName || post.user.userName}
										size={38}
									/>
									<View style={{ marginLeft: 10, flex: 1 }}>
										<Text style={{ color: colors.text, fontWeight: '700' }}>
											{post.user.firstName} {post.user.lastName}
										</Text>
										<Text style={{ color: colors.mutedText, fontSize: 12 }}>
											@{post.user.userName}
										</Text>
									</View>
								</View>
								{post.caption || post.description ? (
									<RichTextContent
										content={post.caption || post.description}
										style={{ marginTop: 10, color: colors.secondaryText }}
										linkColor={colors.accentText}
										mentionColor={colors.successText}
										numberOfLines={4}
										ellipsizeMode="tail"
										renderYouTubeEmbeds={false}
									/>
								) : null}
							</View>

							{loading && comments.length === 0 ? (
								<View accessibilityLabel="Loading comments">
									<SkeletonCommentRow />
									<SkeletonCommentRow />
									<SkeletonCommentRow />
									<SkeletonCommentRow />
								</View>
							) : null}
							{errorMessage && comments.length === 0 ? (
								<View style={{ alignItems: 'center', paddingVertical: 55 }}>
									<Icon name="alert-triangle" size={30} color="#c64d53" />
									<Text
										style={{
											marginTop: 10,
											color: '#991b1b',
											textAlign: 'center',
										}}
									>
										{errorMessage}
									</Text>
									<TouchableOpacity
										onPress={() => void loadComments()}
										style={{
											marginTop: 14,
											borderRadius: 16,
											backgroundColor: '#10b981',
											paddingHorizontal: 18,
											paddingVertical: 9,
										}}
									>
										<Text style={{ color: '#ffffff', fontWeight: '700' }}>
											Retry
										</Text>
									</TouchableOpacity>
								</View>
							) : null}
							{!loading && !errorMessage && comments.length === 0 ? (
								<View style={{ alignItems: 'center', paddingVertical: 60 }}>
									<View
										style={{
											width: 62,
											height: 62,
											borderRadius: 31,
											alignItems: 'center',
											justifyContent: 'center',
											backgroundColor: colors.successSurface,
										}}
									>
										<Icon name="message-circle" size={29} color="#10b981" />
									</View>
									<Text
										style={{
											marginTop: 14,
											color: colors.text,
											fontSize: 17,
											fontWeight: '800',
										}}
									>
										Start the conversation
									</Text>
									<Text style={{ marginTop: 5, color: colors.mutedText }}>
										Be the first to leave a thoughtful comment.
									</Text>
								</View>
							) : null}

							{comments.map((comment) => {
								const thread = replyThreads[comment.id];
								return (
									<Animated.View
										entering={FadeInDown.duration(220)}
										key={comment.id}
										onLayout={(event) => handleFocusedRootLayout(event, comment.id)}
										style={{
											flexDirection: 'row',
											marginBottom: 20,
											borderRadius: 18,
											backgroundColor: highlightedTargetId === comment.id ? colors.successSurface : 'transparent',
											padding: highlightedTargetId === comment.id ? 8 : 0,
										}}
									>
										<TouchableOpacity
											onPress={() => handleOpenProfile(comment.author)}
											accessibilityRole="button"
											accessibilityLabel={`View @${comment.author.userName}'s profile`}
											style={{ alignSelf: 'flex-start' }}
										>
											<UserAvatar userId={comment.author.id}
												profileImage={comment.author.profileImage}
												firstName={
													comment.author.firstName || comment.author.userName
												}
												size={38}
											/>
										</TouchableOpacity>
										<View style={{ flex: 1, marginLeft: 10 }}>
											<View
												style={{
													borderRadius: 18,
													borderTopLeftRadius: 5,
													backgroundColor: colors.control,
													paddingHorizontal: 13,
													paddingVertical: 10,
												}}
											>
												<Text
													onPress={() => handleOpenProfile(comment.author)}
													accessibilityRole="link"
													style={{
														alignSelf: 'flex-start',
														color: colors.text,
														fontWeight: '700',
														fontSize: 13,
													}}
												>
													{comment.author.firstName} {comment.author.lastName}{' '}
													<Text
														style={{
															color: colors.mutedText,
															fontWeight: '400',
														}}
													>
														@{comment.author.userName}
													</Text>
												</Text>
												{renderVotedLabel(comment.author.id)}
												<RichTextContent
													content={comment.content}
													style={{
														marginTop: 5,
														color: colors.secondaryText,
														fontSize: 14,
													}}
													linkColor={colors.accentText}
													mentionColor={colors.successText}
													renderYouTubeEmbeds={false}
												/>
												{comment.sticker ? (
													<Image
														source={
															comment.sticker.type === 'sticker'
																? getLocalStickerSource(comment.sticker.imageUrl) ?? { uri: comment.sticker.imageUrl }
																: { uri: comment.sticker.imageUrl }
														}
														recyclingKey={comment.sticker.id}
							contentFit="contain"
														style={{
															width: 210,
															height: 150,
															borderRadius: 11,
															marginTop: 7,
														}}
													/>
												) : null}
											</View>
											{renderActions(comment, 'comment', comment.id)}
											{comment.creatorLiked ? (
												<TouchableOpacity
													onPress={() => handleOpenProfile({ id: post.userId, userName: post.user.userName })}
													accessibilityRole="button"
													accessibilityLabel={`Liked by creator @${post.user.userName}`}
													style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, marginTop: 8 }}
												>
													<UserAvatar userId={post.user.id}
														profileImage={post.user.profileImage}
														firstName={post.user.firstName || post.user.userName}
														size={20}
													/>
													<Text style={{ color: colors.mutedText, fontSize: 11, fontWeight: '600' }}>
														Liked by creator
													</Text>
													<Ionicons name="heart" size={12} color="#ef4444" />
												</TouchableOpacity>
											) : null}
											{comment.replyCount > 0 ? (
												<TouchableOpacity
													onPress={() => void handleToggleReplies(comment.id)}
													style={{ marginTop: 11 }}
												>
													<Text
														style={{
															color: '#047857',
															fontSize: 12,
															fontWeight: '700',
														}}
													>
														{thread?.expanded
															? 'Hide replies'
															: `View ${comment.replyCount} ${comment.replyCount === 1 ? 'reply' : 'replies'}`}
													</Text>
												</TouchableOpacity>
											) : null}
											{thread?.expanded ? (
												<View
													style={{
														marginTop: 5,
														paddingLeft: 8,
														borderLeftWidth: 2,
														borderLeftColor: '#d1fae5',
													}}
												>
													{thread.items.map((reply) =>
														renderReply(reply, comment.id)
													)}
													{thread.loading ? (
														<ActivityIndicator
															color="#10b981"
															style={{ marginTop: 12 }}
														/>
													) : null}
													{thread.hasMore && !thread.loading ? (
														<TouchableOpacity
															onPress={() =>
																void handleLoadMoreReplies(comment.id)
															}
															style={{ marginTop: 12 }}
														>
															<Text
																style={{
																	color: '#047857',
																	fontWeight: '700',
																	fontSize: 12,
																}}
															>
																Load 20 more replies
															</Text>
														</TouchableOpacity>
													) : null}
												</View>
											) : null}
										</View>
									</Animated.View>
								);
							})}
							{hasMore ? (
								<TouchableOpacity
									disabled={loadingMore}
									onPress={() => void loadComments(nextCursor, true)}
									style={{ alignItems: 'center', paddingVertical: 14 }}
								>
									{loadingMore ? (
										<ActivityIndicator color="#10b981" />
									) : (
										<Text style={{ color: '#047857', fontWeight: '700' }}>
											Load 20 more comments
										</Text>
									)}
								</TouchableOpacity>
							) : null}
						</ScrollView>

						{editTarget ? (
							<View
								style={{
									paddingHorizontal: 12,
									paddingTop: 12,
									paddingBottom: Math.max(12, insets.bottom),
									borderTopWidth: 1,
									borderTopColor: colors.border,
									backgroundColor: colors.control,
								}}
							>
								<Text
									style={{
										marginBottom: 7,
										color: colors.mutedText,
										fontSize: 12,
										fontWeight: '700',
									}}
								>
									Editing your {editTarget.type}
								</Text>
								<MentionSuggestionList suggestions={editMention.suggestions} isSearching={editMention.isSearching} onSelect={editMention.handleSelectSuggestion} />
								<View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
									<TextInput
										value={editText}
										onChangeText={setEditText}
										onFocus={editMention.handleFocus}
										onBlur={editMention.handleBlur}
										onSelectionChange={editMention.handleSelectionChange}
										selection={editMention.selection}
										maxLength={2000}
										multiline
										placeholderTextColor={colors.mutedText}
										style={{
											flex: 1,
											maxHeight: 110,
											borderRadius: 18,
											borderWidth: 1,
											borderColor: colors.border,
											backgroundColor: colors.surface,
											color: colors.text,
											paddingHorizontal: 14,
											paddingVertical: 10,
										}}
									/>
									<TouchableOpacity
										onPress={() => {
											setEditTarget(null);
											setEditText('');
										}}
										style={{ marginLeft: 8, padding: 10 }}
									>
										<Text style={{ color: colors.mutedText }}>Cancel</Text>
									</TouchableOpacity>
									<TouchableOpacity
										disabled={!editText.trim() || submitting}
										onPress={() => void handleSubmitEdit()}
										style={{
											marginLeft: 5,
											borderRadius: 16,
											backgroundColor: '#10b981',
											paddingHorizontal: 15,
											paddingVertical: 10,
										}}
									>
										<Text style={{ color: '#ffffff', fontWeight: '700' }}>
											Save
										</Text>
									</TouchableOpacity>
								</View>
							</View>
						) : replyTarget ? (
							<View
								style={{
									paddingHorizontal: 12,
									paddingTop: 12,
									paddingBottom: Math.max(12, insets.bottom),
									borderTopWidth: 1,
									borderTopColor: colors.border,
									backgroundColor: colors.control,
								}}
							>
								<Text
									style={{ marginBottom: 7, color: '#047857', fontSize: 12 }}
								>
									Replying to{' '}
									<Text style={{ fontWeight: '800' }}>
										@{replyTarget.userName}
									</Text>
								</Text>
								{selectedMedia ? (
									<View
										style={{
											marginBottom: 8,
											flexDirection: 'row',
											alignItems: 'center',
										}}
									>
										<Image
											source={
												selectedMedia.type === 'sticker'
													? getLocalStickerSource(selectedMedia.imageUrl) ?? { uri: selectedMedia.imageUrl }
													: { uri: selectedMedia.imageUrl }
											}
							contentFit="contain"
											style={{ width: 76, height: 56, borderRadius: 8 }}
										/>
										<TouchableOpacity
											onPress={() => setSelectedMedia(null)}
											accessibilityLabel={`Remove selected ${selectedMedia.type}`}
											style={{ padding: 8 }}
										>
											<Icon name="x" size={17} color="#ef4444" />
										</TouchableOpacity>
									</View>
								) : null}
								<MentionSuggestionList suggestions={replyMention.suggestions} isSearching={replyMention.isSearching} onSelect={replyMention.handleSelectSuggestion} />
								<View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
									<TouchableOpacity
										onPress={() => setEnhancementPickerOpen(true)}
										accessibilityRole="button"
										accessibilityLabel="Open emojis and stickers"
										style={{ padding: 10 }}
									>
										<Icon name="smile" size={21} color="#047857" />
									</TouchableOpacity>
									<TouchableOpacity
										onPress={() => setGifPickerOpen(true)}
										accessibilityRole="button"
										accessibilityLabel="Choose a GIF"
										style={{ marginRight: 7, padding: 10 }}
									>
										<Text style={{ color: '#047857', fontWeight: '900' }}>
											GIF
										</Text>
									</TouchableOpacity>
									<TextInput
										value={replyText}
										onChangeText={setReplyText}
										onFocus={replyMention.handleFocus}
										onBlur={replyMention.handleBlur}
										onSelectionChange={replyMention.handleSelectionChange}
										selection={replyMention.selection}
										maxLength={2000}
										multiline
										placeholder="Write a reply..."
										placeholderTextColor={colors.mutedText}
										style={{
											flex: 1,
											maxHeight: 110,
											borderRadius: 18,
											borderWidth: 1,
											borderColor: '#a7f3d0',
											backgroundColor: colors.surface,
											color: colors.text,
											paddingHorizontal: 14,
											paddingVertical: 10,
										}}
									/>
									<TouchableOpacity
										onPress={() => {
											setReplyTarget(null);
											setReplyText('');
											setSelectedMedia(null);
										}}
										style={{ marginLeft: 8, padding: 10 }}
									>
										<Text style={{ color: colors.mutedText }}>Cancel</Text>
									</TouchableOpacity>
									<AnimatedActionButton
										feedback="comment"
										accessibilityLabel="Send reply"
										disabled={(!replyText.trim() && !selectedMedia) || submitting}
										onPress={() => void handleSubmitReply()}
										style={{
											marginLeft: 5,
											borderRadius: 16,
											backgroundColor: '#10b981',
											paddingHorizontal: 15,
											paddingVertical: 10,
										}}
									>
										<Text style={{ color: '#ffffff', fontWeight: '700' }}>
											Reply
										</Text>
									</AnimatedActionButton>
								</View>
							</View>
						) : (
							<View
								style={{
									paddingHorizontal: 12,
									paddingTop: 10,
									paddingBottom: Math.max(12, insets.bottom),
									borderTopWidth: 1,
									borderTopColor: colors.border,
									backgroundColor: colors.surface,
								}}
							>
								{selectedMedia ? (
									<View
										style={{
											marginBottom: 8,
											flexDirection: 'row',
											alignItems: 'center',
										}}
									>
										<Image
											source={
												selectedMedia.type === 'sticker'
													? getLocalStickerSource(selectedMedia.imageUrl) ?? { uri: selectedMedia.imageUrl }
													: { uri: selectedMedia.imageUrl }
											}
							contentFit="contain"
											style={{ width: 76, height: 56, borderRadius: 8 }}
										/>
										<TouchableOpacity
											onPress={() => setSelectedMedia(null)}
											accessibilityLabel={`Remove selected ${selectedMedia.type}`}
											style={{ padding: 8 }}
										>
											<Icon name="x" size={17} color="#ef4444" />
										</TouchableOpacity>
									</View>
								) : null}
								<MentionSuggestionList suggestions={commentMention.suggestions} isSearching={commentMention.isSearching} onSelect={commentMention.handleSelectSuggestion} />
								<View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
									<TouchableOpacity
										onPress={() => setEnhancementPickerOpen(true)}
										accessibilityRole="button"
										accessibilityLabel="Open emojis and stickers"
										style={{ padding: 10 }}
									>
										<Icon name="smile" size={21} color="#047857" />
									</TouchableOpacity>
									<TouchableOpacity
										onPress={() => setGifPickerOpen(true)}
										accessibilityRole="button"
										accessibilityLabel="Choose a GIF"
										style={{ marginRight: 7, padding: 10 }}
									>
										<Text style={{ color: '#047857', fontWeight: '900' }}>
											GIF
										</Text>
									</TouchableOpacity>
									<TextInput
										value={commentText}
										onChangeText={setCommentText}
										onFocus={commentMention.handleFocus}
										onBlur={commentMention.handleBlur}
										onSelectionChange={commentMention.handleSelectionChange}
										selection={commentMention.selection}
										maxLength={2000}
										multiline
										placeholder="Write a comment..."
										placeholderTextColor={colors.mutedText}
										style={{
											flex: 1,
											maxHeight: 110,
											borderRadius: 20,
											borderWidth: 1,
											borderColor: colors.border,
											backgroundColor: colors.control,
											color: colors.text,
											paddingHorizontal: 15,
											paddingVertical: 10,
										}}
									/>
									<AnimatedActionButton
										feedback="comment"
										accessibilityLabel="Send comment"
										disabled={
											(!commentText.trim() && !selectedMedia) || submitting
										}
										onPress={() => void handleSubmitComment()}
										style={{
											marginLeft: 9,
											width: 43,
											height: 43,
											borderRadius: 22,
											alignItems: 'center',
											justifyContent: 'center',
											backgroundColor:
												commentText.trim() || selectedMedia
													? '#10b981'
													: '#64748b',
										}}
									>
										{submitting ? (
											<ActivityIndicator color="#ffffff" size="small" />
										) : (
											<Icon name="send" size={19} color="#ffffff" />
										)}
									</AnimatedActionButton>
								</View>
							</View>
						)}
					</KeyboardAvoidingView>
				</SafeAreaView>
				<GifPickerModal
					visible={gifPickerOpen}
					onClose={() => setGifPickerOpen(false)}
					onSelect={(gif) => {
						setSelectedMedia(gif);
						setGifPickerOpen(false);
					}}
				/>
				{enhancementPickerOpen ? (
					<EmojiStickerKeyboard
						visible
						onClose={() => setEnhancementPickerOpen(false)}
						onEmojiSelect={handleEmojiSelect}
						onStickerSelect={handleStickerSelect}
						draft={replyTarget ? {
							text: replyText,
							placeholder: 'Write a reply...',
							onSend: () => void handleSubmitReply(),
							canSend: Boolean(replyText.trim() || selectedMedia) && !submitting,
						} : {
							text: commentText,
							placeholder: 'Write a comment...',
							onSend: () => void handleSubmitComment(),
							canSend: Boolean(commentText.trim() || selectedMedia) && !submitting,
						}}
						onBackspace={() => {
							if (replyTarget) {
								setReplyText(deleteLastCharacter);
								return;
							}
							setCommentText(deleteLastCharacter);
						}}
					/>
				) : null}
				<CommunityReportModal
					visible={Boolean(reportTarget)}
					title={
						reportTarget?.contentType === 'reply'
							? 'Report reply'
							: 'Report comment'
					}
					subjectLabel={
						reportTarget
							? `@${reportTarget.authorName}: ${reportTarget.preview}`
							: ''
					}
					childSafetyTarget={
						reportTarget
							? {
									type: reportTarget.contentType,
									id: reportTarget.id,
									ownerUserId: reportTarget.authorId,
								}
							: undefined
					}
					onClose={() => setReportTarget(null)}
					onSubmit={handleSubmitReport}
				/>
				{adminRemoveTarget ? (
					<AdminDeletionModal
						visible
						contentType="comment"
						contentId={adminRemoveTarget.id}
						contentTitle={adminRemoveTarget.content || 'Comment'}
						authorName={adminRemoveTarget.author.userName || 'Ourlime user'}
						onClose={() => setAdminRemoveTarget(null)}
						onDeleted={() => setComments((current) => current.filter((comment) => comment.id !== adminRemoveTarget.id))}
					/>
				) : null}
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
			</ReadableColumn></Animated.View>
		</Modal>
	);
}
