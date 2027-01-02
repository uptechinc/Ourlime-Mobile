import { describe, expect, test } from 'bun:test';

const { matchesBlogCategory, rankRelatedBlogs } = await import('./BlogRelatedRules.ts');
const post = (id, createdAtMs) => ({ id, createdAtMs, title: id, coverImage: '', coverImageAlt: '', categoryId: '', readTime: 1 });

describe('related reading', () => {
  test('same category first, newest first, without the post itself or repeats, at most three', () => {
    const ranked = rankRelatedBlogs('me', [post('old', 1), post('me', 9), post('new', 5)], [post('tagged', 20), post('new', 5), post('extra', 2)]);
    expect(ranked.map((entry) => entry.id)).toEqual(['new', 'old', 'tagged']);
  });
});

describe('category filter', () => {
  const managed = [{ id: 'health', label: 'Health & Body' }];
  test('matches a stored id or an older stored name', () => {
    expect(matchesBlogCategory('technology', 'Technology', [])).toBe(true);
    expect(matchesBlogCategory('remote-work', 'Remote Work', [])).toBe(true);
    expect(matchesBlogCategory('Remote Work', 'Remote Work', [])).toBe(true);
  });
  test('matches a renamed category by its id, and nothing else', () => {
    expect(matchesBlogCategory('health', 'Health & Body', managed)).toBe(true);
    expect(matchesBlogCategory('travel', 'Health & Body', managed)).toBe(false);
    expect(matchesBlogCategory('', 'Technology', managed)).toBe(false);
  });
});
