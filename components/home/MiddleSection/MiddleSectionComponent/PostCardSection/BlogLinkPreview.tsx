import { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BookOpen } from 'lucide-react-native';
import { BlogsAndArticlesService } from '@/lib/blogs&articles/BlogsAndArticlesService';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import WholeImage from '@/components/ui/WholeImage';
import { stripHtml } from '@/lib/utils/htmlUtils';
import type { BlogLinkCard } from '@/lib/types/blog';

const blogService = BlogsAndArticlesService.getInstance();

type BlogLinkPreviewProps = { blogKey: string; onMissing: () => void };

/** A feed post that links an Ourlime blog shows the article as a card (web: BlogLinkPreview). */
export default function BlogLinkPreview({ blogKey, onMissing }: BlogLinkPreviewProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [card, setCard] = useState<BlogLinkCard | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    let active = true;
    setState('loading');
    void blogService.getPreview(blogKey).then((result) => {
      if (!active) return;
      setCard(result);
      setState(result ? 'ready' : 'missing');
      // Not a public post (draft, removed, private): the post shows the ordinary link card instead.
      if (!result) onMissing();
    });
    return () => { active = false; };
  }, [blogKey, onMissing]);

  if (state === 'missing') return null;
  if (state === 'loading' || !card) return <View style={{ marginTop: 14, height: 84, borderRadius: 12, backgroundColor: colors.control }} />;

  return (
    <TouchableOpacity
      accessibilityRole="link"
      accessibilityLabel={`Read ${stripHtml(card.title)}`}
      activeOpacity={0.86}
      onPress={() => router.push({ pathname: '/blogs/[id]', params: { id: card.id } })}
      style={{ marginTop: 14, overflow: 'hidden', borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control }}
    >
      {card.coverImage ? <WholeImage uri={card.coverImage} accessibilityLabel={card.coverImageAlt || undefined} backgroundColor={colors.control} /> : null}
      <View style={{ padding: 11 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <BookOpen size={14} color="#059669" />
          <Text style={{ marginLeft: 6, color: '#059669', fontSize: 11, fontWeight: '800' }}>Ourlime Blogs{card.readTime ? ` · ${card.readTime} min read` : ''}</Text>
        </View>
        <Text numberOfLines={2} style={{ marginTop: 5, color: colors.text, fontSize: 14, lineHeight: 19, fontWeight: '800' }}>{stripHtml(card.title)}</Text>
        {card.excerpt ? <Text numberOfLines={2} style={{ marginTop: 3, color: colors.mutedText, fontSize: 12, lineHeight: 17 }}>{stripHtml(card.excerpt)}</Text> : null}
        <Text style={{ marginTop: 5, color: colors.mutedText, fontSize: 11, fontWeight: '600' }}>By {card.authorName}</Text>
      </View>
    </TouchableOpacity>
  );
}
