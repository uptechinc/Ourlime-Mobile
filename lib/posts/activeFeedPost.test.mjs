import { describe, expect, test } from 'bun:test';
const { pickActivePostId, resolveActivePostId, pickOnScreenPostId } = await import('./activeFeedPost.ts');

const photo = { id: 'photo', media: [{ type: 'image' }] };
const video = { id: 'video', media: [{ type: 'video' }] };
const text = { id: 'text' };

describe('pickActivePostId', () => {
  test('prefers a visible post with a video', () => {
    expect(pickActivePostId([photo, video])).toBe('video');
    expect(pickActivePostId([text, photo])).toBe('text');
    expect(pickActivePostId([])).toBeNull();
  });
});

describe('resolveActivePostId', () => {
  test('keeps a choice that is still in the feed', () => {
    expect(resolveActivePostId('photo', ['video'], [photo, video])).toBe('photo');
  });
  test('chooses again when there is none or it left the feed', () => {
    expect(resolveActivePostId(null, ['photo', 'video'], [photo, video])).toBe('video');
    expect(resolveActivePostId('gone', ['gone', 'photo'], [photo, video])).toBe('photo');
  });
  test('stays empty when nothing seen last is in the feed', () => {
    expect(resolveActivePostId('gone', ['gone'], [photo])).toBeNull();
    expect(resolveActivePostId(null, [], [photo])).toBeNull();
  });
});

describe('pickOnScreenPostId', () => {
  const frame = (postId, top, height = 300) => ({ postId, top, height });
  test('needs 60 percent on screen', () => {
    expect(pickOnScreenPostId([frame('a', -119)], 0, 800, null)).toBe('a');
    expect(pickOnScreenPostId([frame('a', -121)], 0, 800, null)).toBeNull();
    expect(pickOnScreenPostId([frame('a', 900)], 0, 800, 'a')).toBeNull();
    expect(pickOnScreenPostId([frame('a', 0, 0)], 0, 800, null)).toBeNull();
  });
  test('plays one at a time: the most visible, or the one already playing', () => {
    const frames = [frame('a', -60), frame('b', 300)];
    expect(pickOnScreenPostId(frames, 0, 800, null)).toBe('b');
    expect(pickOnScreenPostId(frames, 0, 800, 'a')).toBe('a');
    expect(pickOnScreenPostId([frame('b', 400), frame('a', 50)], 0, 800, null)).toBe('a');
  });
});
