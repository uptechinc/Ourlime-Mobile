import { describe, expect, test } from 'bun:test';

const {
  adminCourseCategoryOptions, filterAdminCourseReviews, filterAdminInstructorReviews, oldestPendingMs, searchAdminPendingQueues,
  sortAdminCourseReviews, sortAdminInstructorReviews, sortAdminPendingQueues,
} = await import('./adminLearningSort.ts');

const ids = (list) => list.map((item) => item.id).join('');
const noBounds = { startDate: null, endDate: null };
const instructor = (id, fields) => ({
  id, name: '', email: '', avatar: '', bio: '', applicationType: 'individual', jobTitle: '', highestQualification: '', fieldsOfExpertise: [],
  yearsOfExperience: 0, previousTeachingExperience: '', languagesTaught: [], subjectCategories: [], intendedCoursesDescription: '', resumeUrl: '',
  certificateUrls: [], sampleLessonUrl: '', organizationName: '', organizationWebsite: '', proofOfAuthorizationUrl: '', submittedAt: null, ...fields,
});
const course = (id, fields) => ({
  id, title: '', shortDescription: '', category: '', level: 'beginner', price: 0, image: '', instructorId: '', instructorName: '', instructorVerified: false,
  moduleCount: 0, lessonCount: 0, submittedAt: null, ...fields,
});

describe('instructor applications', () => {
  const instructors = [
    instructor('b', { name: 'Bea', submittedAt: '2026-03-01T00:00:00Z', yearsOfExperience: 2, applicationType: 'school', fieldsOfExpertise: ['Chemistry'] }),
    instructor('a', { name: 'al', submittedAt: '2026-01-01T00:00:00Z', yearsOfExperience: 10 }),
    instructor('c', { name: 'Cy', yearsOfExperience: 5 }),
  ];
  test('oldest first by default, undated last; newest; name; experience', () => {
    expect(ids(sortAdminInstructorReviews(instructors, 'oldest'))).toBe('abc');
    expect(ids(sortAdminInstructorReviews(instructors, 'newest'))).toBe('bac');
    expect(ids(sortAdminInstructorReviews(instructors, 'name_desc'))).toBe('cba');
    expect(ids(sortAdminInstructorReviews(instructors, 'experience_desc'))).toBe('acb');
  });
  test('search, type and date bounds', () => {
    expect(ids(filterAdminInstructorReviews(instructors, { query: 'chem', applicationType: 'all', bounds: noBounds }))).toBe('b');
    expect(ids(filterAdminInstructorReviews(instructors, { query: '', applicationType: 'individual', bounds: noBounds }))).toBe('ac');
    expect(ids(filterAdminInstructorReviews(instructors, { query: '', applicationType: 'all', bounds: { startDate: new Date('2026-02-01T00:00:00Z'), endDate: null } }))).toBe('b');
  });
});

describe('courses', () => {
  const courses = [
    course('x', { title: 'Zoology', submittedAt: '2026-02-01T00:00:00Z', price: 20, lessonCount: 4, category: 'Science', instructorName: 'Bea', instructorVerified: true }),
    course('y', { title: 'algebra', submittedAt: '2026-01-15T00:00:00Z', lessonCount: 9, category: 'math', instructorName: 'Al' }),
    course('z', { title: 'Botany', submittedAt: 'not a date', price: 5, lessonCount: 1, category: 'science', instructorName: 'Cy', instructorVerified: true }),
  ];
  test('sorts', () => {
    expect(ids(sortAdminCourseReviews(courses, 'oldest'))).toBe('yxz');
    expect(ids(sortAdminCourseReviews(courses, 'title_asc'))).toBe('yzx');
    expect(ids(sortAdminCourseReviews(courses, 'instructor_asc'))).toBe('yxz');
    expect(ids(sortAdminCourseReviews(courses, 'lessons_desc'))).toBe('yxz');
    expect(ids(sortAdminCourseReviews(courses, 'price_desc'))).toBe('xzy');
  });
  test('filters', () => {
    const base = { query: '', category: 'all', instructor: 'all', price: 'all', bounds: noBounds };
    expect(ids(filterAdminCourseReviews(courses, { ...base, category: 'SCIENCE' }))).toBe('xz');
    expect(ids(filterAdminCourseReviews(courses, { ...base, instructor: 'unverified' }))).toBe('y');
    expect(ids(filterAdminCourseReviews(courses, { ...base, price: 'paid', query: 'bot' }))).toBe('z');
    expect(adminCourseCategoryOptions(courses).map((option) => option.value)).toEqual(['math', 'Science']);
  });
});

describe('pending approval queues', () => {
  const item = (id, title, submittedAtMs) => ({ id, title, subtitle: '', submittedAtMs, route: null });
  const queues = [
    { key: 'sellers', status: 'ready', count: 1, countIsLowerBound: false, items: [item('s1', 'Fresh Farm', 3000)] },
    { key: 'jobs', status: 'ready', count: 2, countIsLowerBound: false, items: [item('j1', 'Barista', 1000), item('j2', 'Chef', 2000)] },
    { key: 'pets', status: 'ready', count: 0, countIsLowerBound: false, items: [] },
    { key: 'reports', status: 'error', message: 'Denied' },
    { key: 'beta', status: 'ready', count: 1, countIsLowerBound: false, items: [item('b1', 'Ann', null)] },
  ];
  const labels = { sellers: 'Sellers', jobs: 'Jobs', pets: 'Pets', reports: 'Reports', beta: 'Beta testers' };
  const labelOf = (queue) => labels[queue.key];
  const keys = (list) => list.map((queue) => queue.key).join(',');

  test('oldestPendingMs', () => {
    expect(oldestPendingMs(queues[1])).toBe(1000);
    expect(oldestPendingMs(queues[3])).toBeNull();
    expect(oldestPendingMs(queues[4])).toBeNull();
  });
  test('waiting longest first; others keep section order', () => {
    expect(keys(sortAdminPendingQueues(queues, 'oldest', labelOf))).toBe('jobs,sellers,pets,reports,beta');
  });
  test('most waiting, name and section order', () => {
    expect(keys(sortAdminPendingQueues(queues, 'most', labelOf))).toBe('jobs,sellers,beta,pets,reports');
    expect(keys(sortAdminPendingQueues(queues, 'name_asc', labelOf))).toBe('beta,jobs,pets,reports,sellers');
    expect(keys(sortAdminPendingQueues(queues, 'section', labelOf))).toBe('sellers,jobs,pets,reports,beta');
  });
  test('search keeps a whole queue on a name match, otherwise only matching items', () => {
    expect(keys(searchAdminPendingQueues(queues, 'report', labelOf))).toBe('reports');
    const result = searchAdminPendingQueues(queues, 'chef', labelOf);
    expect(keys(result)).toBe('jobs');
    expect(result[0].items.map((entry) => entry.id)).toEqual(['j2']);
  });
});
