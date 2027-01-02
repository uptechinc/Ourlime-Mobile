import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Clock, FileText } from 'lucide-react-native';
import { blogsAndArticlesService } from '@/lib/blogs&articles/BlogsAndArticlesService';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { stripHtml } from '@/lib/utils/htmlUtils';
import type { BlogRelatedPost } from '@/lib/types/blog';

type RelatedReadingProps = { blogId: string; categoryId: string; tags: string[] };

const RIPPLE = { color: 'rgba(15,23,42,0.12)' };

/** "Related reading" under a post: up to three published posts from the same category or sharing a tag. Hidden when there are none. */
export default function RelatedReading({ blogId, categoryId, tags }: RelatedReadingProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [related, setRelated] = useState<BlogRelatedPost[]>([]);
  const tagKey = tags.join('\n');

  useEffect(() => {
    let isCurrent = true;
    blogsAndArticlesService.getRelatedPosts(blogId, categoryId, tagKey ? tagKey.split('\n') : [])
      .then((posts) => { if (isCurrent) setRelated(posts); })
      .catch((error: unknown) => console.error('[RelatedReading] Error:', error instanceof Error ? error.message : 'Unknown error'));
    return () => { isCurrent = false; };
  }, [blogId, categoryId, tagKey]);

  if (related.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Related reading</Text>
      {related.map((post) => (
        <Pressable
          key={post.id}
          accessibilityRole="link"
          accessibilityLabel={`${stripHtml(post.title)}, ${post.readTime || 1} min read`}
          android_ripple={RIPPLE}
          onPress={() => router.push({ pathname: '/blogs/[id]', params: { id: post.id } })}
          style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          {post.coverImage ? (
            <Image source={{ uri: post.coverImage }} style={styles.cover} contentFit="cover" accessibilityLabel={post.coverImageAlt || undefined} />
          ) : (
            <View style={[styles.cover, styles.coverFallback, { backgroundColor: colors.control }]}><FileText size={22} color={colors.mutedText} /></View>
          )}
          <View style={styles.copy}>
            <Text style={[styles.category, { color: colors.accentText }]} numberOfLines={1}>{(post.categoryId || 'Blog').toUpperCase()}</Text>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{stripHtml(post.title)}</Text>
            <View style={styles.meta}>
              <Clock size={12} color={colors.mutedText} />
              <Text style={[styles.metaText, { color: colors.mutedText }]}>{post.readTime || 1} min read</Text>
            </View>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 20, gap: 10 },
  heading: { fontSize: 20, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  cover: { width: 104, aspectRatio: 1200 / 630, borderRadius: 10 },
  coverFallback: { alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  category: { fontSize: 11, fontWeight: '700' },
  title: { fontSize: 15, fontWeight: '700', lineHeight: 20 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12 },
});
