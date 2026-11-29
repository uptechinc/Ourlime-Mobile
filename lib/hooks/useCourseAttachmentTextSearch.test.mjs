import { describe, expect, mock, test } from 'bun:test';

mock.module('@/lib/firebaseConfig', () => ({ app: { options: { storageBucket: 'demo.appspot.com' } }, auth: {}, db: {}, storage: {} }));
// The same mocks as the service tests, so the files can run together (the real service module is loaded).
mock.module('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => async () => ({ data: {} }) }));
mock.module('@/lib/services/NativeSessionService', () => ({ nativeSessionService: { assertOwner: () => undefined, ensure: async () => undefined } }));

const { listManagedTextAttachments } = await import('./useCourseAttachmentTextSearch.ts');

const bucket = 'demo.appspot.com';
const url = (path, inBucket = bucket) => `https://firebasestorage.googleapis.com/v0/b/${inBucket}/o/${encodeURIComponent(path)}?alt=media&token=t`;

describe('listManagedTextAttachments (native)', () => {
  test('uses the stored attachment index and skips unmanaged, unpublished and non-text files', () => {
    const rows = listManagedTextAttachments('c1', [
      {
        title: 'Week 1',
        resources: [
          { id: 'r1', title: 'Guide.txt', url: url('courseFiles/c1/t/guide.txt') },
          { id: 'r2', title: 'Slides.pdf', url: url('courseFiles/c1/t/slides.pdf') },
          { id: 'r3', title: 'Legacy.txt', url: url('course-files/legacy.txt') },
          { id: 'r4', title: 'Elsewhere.txt', url: url('courseFiles/c1/t/x.txt', 'other.appspot.com') },
        ],
        lessons: [
          { id: 'l1', title: 'Project', attachments: [{ name: 'brief.txt', url: url('courseFiles/c1/t/brief.txt'), sourceIndex: 2 }] },
          { id: 'l2', title: 'Draft', isPublished: false, attachments: [{ name: 'a.txt', url: url('courseFiles/c1/t/a.txt'), sourceIndex: 0 }] },
        ],
      },
      { title: 'Hidden', isPublished: false, resources: [{ id: 'r5', title: 'h.txt', url: url('courseFiles/c1/t/h.txt') }] },
    ], bucket);
    expect(rows.map((row) => row.target)).toEqual([{ kind: 'resource', resourceId: 'r1' }, { kind: 'lesson_attachment', lessonId: 'l1', index: 2 }]);
  });

  test('PDF and Word files only when documents are enabled, labelled by format', () => {
    const modules = [{
      title: 'Week 1',
      resources: [
        { id: 'r1', title: 'Guide.txt', url: url('courseFiles/c1/t/guide.txt') },
        { id: 'r2', title: 'Slides.pdf', url: url('courseFiles/c1/t/slides.pdf') },
        { id: 'r3', title: 'Pack', format: 'docx', url: url('courseFiles/c1/t/pack') },
        { id: 'r4', title: 'Old.doc', url: url('courseFiles/c1/t/old.doc') },
      ],
      lessons: [{ id: 'l1', title: 'Project', attachments: [{ name: 'Rubric.PDF', url: url('courseFiles/c1/t/rubric.pdf'), sourceIndex: 0 }] }],
    }];
    expect(listManagedTextAttachments('c1', modules, bucket).map((row) => row.key)).toEqual(['resource:r1']);
    expect(listManagedTextAttachments('c1', modules, bucket, true).map((row) => [row.key, row.format])).toEqual([
      ['resource:r1', 'txt'], ['resource:r2', 'pdf'], ['resource:r3', 'docx'], ['lesson:l1:0', 'pdf'],
    ]);
  });
});
