import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check, X } from 'lucide-react-native';
import { BlogsAndArticlesService } from '@/lib/blogs&articles/BlogsAndArticlesService';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { BlogPendingComment } from '@/lib/types/blog';

const blogService = BlogsAndArticlesService.getInstance();

type BlogPendingCommentsProps = { postId: string; onApproved: () => void };

/** The author's queue of comments waiting for approval (web: PendingCommentsPanel). */
export default function BlogPendingComments({ postId, onApproved }: BlogPendingCommentsProps) {
  const { colors } = useAppTheme();
  const [pending, setPending] = useState<BlogPendingComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setPending(await blogService.getPendingComments(postId));
      setError('');
    } catch (loadError: unknown) {
      console.error('[BlogPendingComments.load] Error:', loadError instanceof Error ? loadError.message : loadError);
      setError('Comments awaiting approval could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => { void load(); }, [load]);

  const decide = async (pendingId: string, decision: 'approve' | 'reject') => {
    setBusyId(pendingId);
    try {
      await blogService.decidePendingComment(postId, pendingId, decision);
      setPending((current) => current.filter((entry) => entry.id !== pendingId));
      if (decision === 'approve') onApproved();
    } catch (decideError: unknown) {
      setError(decideError instanceof Error ? decideError.message : 'Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <ActivityIndicator style={styles.loader} color="#10b981" />;
  if (!error && pending.length === 0) return null;

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text }]}>Awaiting your approval ({pending.length})</Text>
      {error ? <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text> : null}
      {pending.map((entry) => (
        <View key={entry.id} style={[styles.row, { borderTopColor: colors.border }]}>
          <Text style={[styles.author, { color: colors.text }]}>{entry.authorName}{entry.parentId ? ' · reply' : ''}</Text>
          <Text style={[styles.text, { color: colors.secondaryText }]}>{entry.text}</Text>
          <View style={styles.actions}>
            <TouchableOpacity disabled={busyId === entry.id} onPress={() => void decide(entry.id, 'approve')} style={[styles.button, { backgroundColor: '#ecfdf5' }]} accessibilityRole="button" accessibilityLabel="Approve comment">
              <Check size={14} color="#047857" /><Text style={[styles.buttonText, { color: '#047857' }]}>Approve</Text>
            </TouchableOpacity>
            <TouchableOpacity disabled={busyId === entry.id} onPress={() => void decide(entry.id, 'reject')} style={[styles.button, { backgroundColor: colors.destructiveSurface }]} accessibilityRole="button" accessibilityLabel="Reject comment">
              <X size={14} color={colors.destructiveText} /><Text style={[styles.buttonText, { color: colors.destructiveText }]}>Reject</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  loader: { marginVertical: 12 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 16 },
  title: { fontSize: 15, fontWeight: '700', marginBottom: 6 },
  error: { fontSize: 13, marginBottom: 6 },
  row: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  author: { fontSize: 13, fontWeight: '700' },
  text: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  buttonText: { fontSize: 13, fontWeight: '700' },
});
