import { describe, expect, test } from 'bun:test';
import { loadMemberChanges, memberChangeOf } from './groupMemberChanges.ts';

const kindOf = (message, type = 'system') => memberChangeOf({ id: 'a', type, message, timestamp: 5 })?.kind ?? null;

describe('memberChangeOf', () => {
  test('people who come in', () => {
    ['Ann joined', 'Ann added Ben', 'Ann added Ben, Cy and 3 others', 'Ann added everyone in the Community', 'Ann created this group'].forEach((line) => expect(kindOf(line)).toBe('in'));
  });
  test('people who go out', () => {
    ['Ann left', 'Ann removed Ben'].forEach((line) => expect(kindOf(line)).toBe('out'));
  });
  test('other lines are left out', () => {
    ['Ann removed the photo', 'Ann removed Ben as an admin', 'Ann made Ben an admin', 'Ann changed the name to "Ann added Ben"', 'Ann pinned a message', 'Ann changed the description', 'Ann added this group to Uptech', 'Ann showed Ben the last 25 messages from before they joined']
      .forEach((line) => expect(kindOf(line)).toBe(null));
    expect(kindOf('Ann joined', 'text')).toBe(null);
  });
});

describe('loadMemberChanges', () => {
  /** A chat's grey lines, newest first, as the two services read them. */
  const chatOf = (messages, pageSize = 50) => {
    const lines = messages.map((message, index) => ({ id: `l${index}`, type: 'system', message, timestamp: messages.length - index }));
    const reads = [];
    const readLines = async (cursor) => {
      reads.push(cursor);
      const end = (cursor ?? 0) + pageSize;
      return { lines: lines.slice(cursor ?? 0, end), cursor: end < lines.length ? end : null };
    };
    return { reads, readLines };
  };

  test('a very busy chat shows its newest change after one read, and the oldest in the end', async () => {
    const { reads, readLines } = chatOf(Array.from({ length: 3200 }, (_, index) => `Person ${index} joined`));
    const first = await loadMemberChanges(readLines, null);
    expect(first.changes[0].text).toBe('Person 0 joined');
    expect(reads).toEqual([null]);
    const seen = [...first.changes];
    let cursor = first.cursor;
    while (cursor !== null) {
      const next = await loadMemberChanges(readLines, cursor);
      seen.push(...next.changes);
      cursor = next.cursor;
    }
    expect(new Set(seen.map((change) => change.id)).size).toBe(3200);
    expect(seen.length).toBe(3200);
    expect(seen.every((change, index) => index === 0 || change.at < seen[index - 1].at)).toBe(true);
  });
  test('reads on past other lines, but not without an end', async () => {
    const near = chatOf([...Array.from({ length: 60 }, () => 'Ann pinned a message'), 'Ben left']);
    expect(await loadMemberChanges(near.readLines, null)).toMatchObject({ changes: [{ text: 'Ben left', kind: 'out' }], cursor: null });
    const far = chatOf([...Array.from({ length: 400 }, () => 'Ann pinned a message'), 'Ben left']);
    expect(await loadMemberChanges(far.readLines, null)).toEqual({ changes: [], cursor: 250 });
    expect(far.reads.length).toBe(5);
    expect((await loadMemberChanges(far.readLines, 250)).changes.map((change) => change.text)).toEqual(['Ben left']);
  });
  test('a chat without lines has nothing older', async () => {
    expect(await loadMemberChanges(chatOf([]).readLines, null)).toEqual({ changes: [], cursor: null });
  });
});
