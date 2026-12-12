import { describe, expect, test } from 'bun:test';

const { decodeManagedLearningPath, pathLevelLabel, PATH_LEVELS } = await import('./LearningDepthRules.ts');
const { canLearning, learningDenialReason } = await import('../utils/learningPermissions.ts');

describe('learning path authoring', () => {
  test('decodes an author\'s own path with its state and no learner progress', () => {
    const path = decodeManagedLearningPath({
      id: 'p1', title: 'Web basics', description: 'Start here', level: 'beginner', ownerId: 'teacher', ownerName: 'Ms. T', status: 'archived',
      updatedAt: '2026-12-01T10:00:00.000Z', courses: [{ courseId: 'c1', title: 'HTML', image: '', available: true }, { courseId: 'c2', title: 'Gone', available: false }],
      progress: { steps: [], completedCount: 0, availableCount: 1, percent: 0 },
    });
    expect(path).toEqual({
      id: 'p1', title: 'Web basics', description: 'Start here', level: 'beginner', ownerName: 'Ms. T', ownerId: 'teacher', status: 'archived', updatedAt: '2026-12-01T10:00:00.000Z',
      courses: [{ courseId: 'c1', title: 'HTML', image: '', available: true }, { courseId: 'c2', title: 'Gone', image: '', available: false }],
    });
    expect(decodeManagedLearningPath({ id: 'p2' })?.status).toBe('published');
    expect(decodeManagedLearningPath({ title: 'no id' })).toBeNull();
  });

  test('levels match the server', () => {
    expect(PATH_LEVELS.map((entry) => entry.value)).toEqual(['beginner', 'intermediate', 'advanced', 'mixed']);
    expect(pathLevelLabel('unknown')).toBe('Mixed levels');
  });

  test('who may author: the shared permission path.create', () => {
    expect(canLearning('path.create', { uid: 'u', platformAdmin: false, verifiedInstructor: true })).toBe(true);
    expect(canLearning('path.create', { uid: 'u', platformAdmin: true, verifiedInstructor: false })).toBe(true);
    expect(canLearning('path.create', { uid: 'u', platformAdmin: false, verifiedInstructor: false })).toBe(false);
    expect(learningDenialReason('path.create', { uid: 'u', platformAdmin: false, verifiedInstructor: false })).toBe('Only verified instructors and administrators can create learning paths.');
  });
});
