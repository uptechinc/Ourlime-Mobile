import { describe, expect, test } from 'bun:test';

const { certificateEventText, decodeCertificateEvent, decodeCourseCertificate, normalizeCertificateCode, readCourseReference } = await import('./LearningDepthRules.ts');

describe('issued certificates', () => {
  test('a certificate without an id is refused and a missing holder reads "Learner"', () => {
    expect(decodeCourseCertificate(null)).toBeNull();
    const certificate = decodeCourseCertificate({ id: 'c1', code: 'OLC-ABCD-EFGH-JKMN', courseId: 'x', courseTitle: 'Basics', status: 'valid' });
    expect(certificate?.id).toBe('c1');
    expect(certificate?.holderName).toBe('Learner');
  });
  test('history entries read as one line, without the status change', () => {
    const event = decodeCertificateEvent({ id: 'e', event: 'corrected', reason: 'Wrong name', actorRole: 'instructor', createdAt: null, changes: [{ field: 'instructorName', from: 'A', to: 'B' }, { field: 'status', from: 'valid', to: 'revoked' }] });
    expect(certificateEventText(event)).toBe('Corrected by instructor: Wrong name (instructor name: "A" to "B")');
    expect(decodeCertificateEvent({ event: 'other' })).toBeNull();
  });
});

test('certificate codes are cleaned up, also from a pasted link', () => {
  expect(normalizeCertificateCode(' olc-abcd-efgh-jkmn ')).toBe('OLC-ABCD-EFGH-JKMN');
  expect(normalizeCertificateCode('https://ourlime.com/eLearning/certificates/OLC-ABCD-EFGH-JKMN')).toBe('OLC-ABCD-EFGH-JKMN');
});

test('course references: a link, an id, or nothing', () => {
  expect(readCourseReference('https://ourlime.com/eLearning/courses/abc_1?tab=x')).toBe('abc_1');
  expect(readCourseReference(' abc ')).toBe('abc');
  expect(readCourseReference('not a course')).toBe('');
});
