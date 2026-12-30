import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { BarChart3, CalendarClock, ChevronLeft, Eye, FileEdit, Heart, MessageCircle, Trash2 } from 'lucide-react-native';
import CustomModal, { type CustomModalType } from '@/components/ui/CustomModal';
import CreateBlogModal from '@/components/blogs/CreateBlogModal';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { BlogsAndArticlesService } from '@/lib/blogs&articles/BlogsAndArticlesService';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { stripHtml } from '@/lib/utils/htmlUtils';
import type { BlogAppDraft, BlogMyPost, BlogPostDetail } from '@/lib/types/blog';

const blogService = BlogsAndArticlesService.getInstance();

type Tab = 'drafts' | 'scheduled' | 'published';
type DeleteStage = 'idle' | 'deleting' | 'done';
type Dialog = { type: CustomModalType; title: string; message: string } | null;

const TABS: { id: Tab; label: string }[] = [
  { id: 'drafts', label: 'Drafts' },
  { id: 'scheduled', label: 'Scheduled' },
  // Short enough to fit a third of a phone width; the Published tab still shows each post's analytics.
  { id: 'published', label: 'Published' },
];

const formatDate = (milliseconds: number | null): string => (milliseconds
  ? new Date(milliseconds).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  : '');

/** The author's drafts, scheduled posts and published posts with their numbers (web: /blogs/my-posts). */
export default function MyBlogPostsScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { activeUserId } = useAppData();
  const [tab, setTab] = useState<Tab>('drafts');
  const [posts, setPosts] = useState<BlogMyPost[]>([]);
  const [appDrafts, setAppDrafts] = useState<BlogAppDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<BlogPostDetail | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BlogMyPost | null>(null);
  const [deleteStage, setDeleteStage] = useState<DeleteStage>('idle');
  const [dialog, setDialog] = useState<Dialog>(null);

  const load = useCallback(async () => {
    if (!activeUserId) { setLoading(false); return; }
    try {
      const [mine, legacy] = await Promise.all([blogService.listMyPosts(), blogService.listAppDrafts().catch(() => [] as BlogAppDraft[])]);
      setPosts(mine);
      setAppDrafts(legacy);
      setLoadError('');
    } catch (error: unknown) {
      console.error('[MyBlogPostsScreen.load] Error:', error instanceof Error ? error.message : error);
      setLoadError('Your posts could not be loaded. Pull to retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeUserId]);

  useEffect(() => { void load(); }, [load]);

  const drafts = useMemo(() => posts.filter((post) => post.status === 'draft'), [posts]);
  const scheduled = useMemo(() => posts.filter((post) => post.status === 'scheduled').sort((first, second) => (first.scheduledAtMs ?? 0) - (second.scheduledAtMs ?? 0)), [posts]);
  const published = useMemo(() => posts.filter((post) => post.status === 'published'), [posts]);
  const totals = useMemo(() => published.reduce((sum, post) => ({
    views: sum.views + post.viewsCount, likes: sum.likes + post.likesCount, comments: sum.comments + post.commentsCount,
  }), { views: 0, likes: 0, comments: 0 }), [published]);

  const openEditor = async (postId: string) => {
    setBusyId(postId);
    try {
      setEditing(await blogService.getPostDetail(postId));
    } catch (error: unknown) {
      setDialog({ type: 'error', title: 'Could not open the post', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setBusyId(null);
    }
  };

  const resumeAppDraft = async (draft: BlogAppDraft) => {
    setBusyId(draft.id);
    try {
      const postId = await blogService.adoptAppDraft(draft.id);
      setEditing(await blogService.getPostDetail(postId));
      void load();
    } catch (error: unknown) {
      setDialog({ type: 'error', title: 'Draft not moved', message: error instanceof Error ? error.message : 'Your draft is unchanged. Please try again.' });
    } finally {
      setBusyId(null);
    }
  };

  const cancelSchedule = async (post: BlogMyPost) => {
    setBusyId(post.id);
    try {
      await blogService.cancelSchedule(post.id);
      await load();
      setDialog({ type: 'success', title: 'Schedule cancelled', message: 'The post is back in your drafts.' });
    } catch (error: unknown) {
      setDialog({ type: 'error', title: 'Schedule not cancelled', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteStage('deleting');
    try {
      await blogService.deletePost(deleteTarget.id);
      setPosts((current) => current.filter((post) => post.id !== deleteTarget.id));
      setDeleteStage('done');
    } catch (error: unknown) {
      setDeleteTarget(null);
      setDeleteStage('idle');
      setDialog({ type: 'error', title: 'Post not deleted', message: error instanceof Error ? error.message : 'Please try again.' });
    }
  };

  const closeDelete = () => {
    if (deleteStage === 'deleting') return;
    setDeleteTarget(null);
    setDeleteStage('idle');
  };

  const renderActions = (post: BlogMyPost) => (
    <View style={styles.actions}>
      {post.status === 'published' ? (
        <Pressable onPress={() => router.push({ pathname: '/blogs/[id]', params: { id: post.id } })} style={[styles.actionButton, { backgroundColor: colors.control }]} accessibilityRole="button">
          <Eye size={14} color={colors.text} /><Text style={[styles.actionText, { color: colors.text }]}>View</Text>
        </Pressable>
      ) : null}
      <Pressable disabled={busyId === post.id} onPress={() => void openEditor(post.id)} style={[styles.actionButton, { backgroundColor: '#ecfdf5' }]} accessibilityRole="button">
        {busyId === post.id ? <ActivityIndicator size="small" color="#047857" /> : <FileEdit size={14} color="#047857" />}
        <Text style={[styles.actionText, { color: '#047857' }]}>{post.status === 'draft' ? 'Resume' : 'Edit'}</Text>
      </Pressable>
      {post.status === 'scheduled' ? (
        <Pressable disabled={busyId === post.id} onPress={() => void cancelSchedule(post)} style={[styles.actionButton, { backgroundColor: colors.warningSurface }]} accessibilityRole="button">
          <CalendarClock size={14} color={colors.warningText} /><Text style={[styles.actionText, { color: colors.warningText }]}>Cancel schedule</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={() => { setDeleteTarget(post); setDeleteStage('idle'); }} style={[styles.actionButton, { backgroundColor: colors.destructiveSurface }]} accessibilityRole="button" accessibilityLabel={`Delete ${post.title}`}>
        <Trash2 size={14} color={colors.destructiveText} /><Text style={[styles.actionText, { color: colors.destructiveText }]}>Delete</Text>
      </Pressable>
    </View>
  );

  const renderPost = (post: BlogMyPost) => (
    <View key={post.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>{stripHtml(post.title)}</Text>
      <Text style={[styles.cardMeta, { color: colors.mutedText }]}>
        {post.status === 'scheduled' ? `Goes live ${formatDate(post.scheduledAtMs)}` : `Updated ${formatDate(post.updatedAtMs ?? post.createdAtMs)}`}
      </Text>
      {post.status === 'published' ? (
        <View style={styles.statsRow}>
          <View style={styles.stat}><Eye size={13} color={colors.mutedText} /><Text style={[styles.statText, { color: colors.text }]}>{post.viewsCount}</Text></View>
          <View style={styles.stat}><Heart size={13} color={colors.mutedText} /><Text style={[styles.statText, { color: colors.text }]}>{post.likesCount}</Text></View>
          <View style={styles.stat}><MessageCircle size={13} color={colors.mutedText} /><Text style={[styles.statText, { color: colors.text }]}>{post.commentsCount}</Text></View>
        </View>
      ) : null}
      {renderActions(post)}
    </View>
  );

  const renderEmpty = (message: string) => <Text style={[styles.empty, { color: colors.mutedText }]}>{message}</Text>;

  const renderBody = () => {
    if (tab === 'drafts') {
      return (
        <>
          {drafts.length === 0 && appDrafts.length === 0 ? renderEmpty('No drafts. Save a post as a draft to finish it later, here or on the website.') : null}
          {drafts.map(renderPost)}
          {appDrafts.length > 0 ? (
            <View style={{ gap: 10 }}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Older app drafts</Text>
              <Text style={[styles.cardMeta, { color: colors.mutedText }]}>These were saved before drafts were shared with the website. Resuming one moves it into your drafts above.</Text>
              {appDrafts.map((draft) => (
                <View key={draft.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>{draft.title}</Text>
                  {draft.lastSavedAt ? <Text style={[styles.cardMeta, { color: colors.mutedText }]}>Saved {formatDate(Date.parse(draft.lastSavedAt) || null)}</Text> : null}
                  <View style={styles.actions}>
                    <Pressable disabled={busyId === draft.id} onPress={() => void resumeAppDraft(draft)} style={[styles.actionButton, { backgroundColor: '#ecfdf5' }]} accessibilityRole="button">
                      {busyId === draft.id ? <ActivityIndicator size="small" color="#047857" /> : <FileEdit size={14} color="#047857" />}
                      <Text style={[styles.actionText, { color: '#047857' }]}>Resume</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </>
      );
    }
    if (tab === 'scheduled') return scheduled.length === 0 ? renderEmpty('No scheduled posts. Choose "Schedule" in the editor\'s Review step.') : scheduled.map(renderPost);
    return (
      <>
        <View style={styles.totalsRow}>
          {[{ label: 'Views', value: totals.views }, { label: 'Likes', value: totals.likes }, { label: 'Comments', value: totals.comments }, { label: 'Posts', value: published.length }].map((total) => (
            <View key={total.label} style={[styles.totalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.totalValue, { color: colors.text }]}>{total.value}</Text>
              <Text style={[styles.totalLabel, { color: colors.mutedText }]}>{total.label}</Text>
            </View>
          ))}
        </View>
        <Text style={[styles.cardMeta, { color: colors.mutedText }]}>Views count signed-in readers once per visit. Numbers update as readers engage.</Text>
        {published.length === 0 ? renderEmpty('Nothing published yet.') : published.map(renderPost)}
      </>
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safeArea, { backgroundColor: colors.canvas }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.navigate('/blogs'))} style={styles.headerBtn} accessibilityRole="button" accessibilityLabel="Go back" hitSlop={10}>
          <ChevronLeft size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>My posts</Text>
        <BarChart3 size={20} color={colors.mutedText} />
      </View>
      <View style={[styles.tabs, { borderBottomColor: colors.border }]} accessibilityRole="tablist">
        {TABS.map((entry) => {
          const isActive = entry.id === tab;
          const amount = entry.id === 'drafts' ? drafts.length + appDrafts.length : entry.id === 'scheduled' ? scheduled.length : published.length;
          return (
            <Pressable key={entry.id} onPress={() => setTab(entry.id)} accessibilityRole="tab" accessibilityState={{ selected: isActive }} style={[styles.tab, isActive && { borderBottomColor: '#10b981' }]}>
              <Text style={[styles.tabText, { color: isActive ? colors.text : colors.mutedText }]} numberOfLines={1}>{entry.label} ({amount})</Text>
            </Pressable>
          );
        })}
      </View>
      {!activeUserId ? (
        renderEmpty('Sign in to see your posts.')
      ) : loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color="#10b981" />
      ) : (
        <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} />}>
          {loadError ? <Text style={{ color: colors.destructive }}>{loadError}</Text> : null}
          {renderBody()}
          <CopyrightFooter />
        </ScrollView>
      )}

      {editing ? (
        <CreateBlogModal
          isOpen
          onClose={() => setEditing(null)}
          userId={activeUserId ?? ''}
          editBlogId={editing.id}
          initialData={editing}
          onSuccess={() => void load()}
        />
      ) : null}

      <CustomModal
        visible={deleteTarget !== null}
        type={deleteStage === 'done' ? 'success' : 'danger'}
        title={deleteStage === 'done' ? 'Done, post deleted!' : deleteStage === 'deleting' ? 'Deleting post…' : 'Delete this post?'}
        message={deleteStage === 'done' ? 'Readers can no longer open it.' : deleteStage === 'deleting' ? 'Please wait while we remove your post.' : `"${stripHtml(deleteTarget?.title ?? '')}" will be removed for readers. This can't be undone.`}
        confirmText={deleteStage === 'done' ? 'Great!' : 'Delete'}
        cancelText={deleteStage === 'done' ? undefined : 'Cancel'}
        isLoading={deleteStage === 'deleting'}
        onConfirm={deleteStage === 'done' ? closeDelete : () => void confirmDelete()}
        onCancel={closeDelete}
        onClose={closeDelete}
      />
      <CustomModal
        visible={dialog !== null}
        type={dialog?.type ?? 'info'}
        title={dialog?.title ?? ''}
        message={dialog?.message ?? ''}
        confirmText="OK"
        onConfirm={() => setDialog(null)}
        onClose={() => setDialog(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1 },
  headerBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
  headerTitle: { fontSize: 17, fontWeight: '800', flex: 1, textAlign: 'center', marginHorizontal: 8 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1 },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabText: { fontSize: 12, fontWeight: '700' },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  cardMeta: { fontSize: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '800', marginTop: 8 },
  statsRow: { flexDirection: 'row', gap: 16, marginTop: 4 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statText: { fontSize: 13, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  actionButton: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  actionText: { fontSize: 13, fontWeight: '700' },
  empty: { fontSize: 14, textAlign: 'center', marginTop: 32, paddingHorizontal: 24 },
  totalsRow: { flexDirection: 'row', gap: 8 },
  totalCard: { flex: 1, borderWidth: 1, borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  totalValue: { fontSize: 18, fontWeight: '800' },
  totalLabel: { fontSize: 11, fontWeight: '600', marginTop: 2 },
});
