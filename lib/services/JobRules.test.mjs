import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';

mock.module('react-native', () => ({
  Platform: { OS: 'android' }, NativeModules: {}, TurboModuleRegistry: { get: () => null }, Share: { share: async () => ({}), sharedAction: 'sharedAction' },
}));
mock.module('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));

// Trinidad and Tobago (UTC-4): most members are there.
const originalTimeZone = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Port_of_Spain'; });
afterAll(() => { process.env.TZ = originalTimeZone; });

const {
  canApplicantWithdraw, canEmployerChangeApplicationStatus, endOfLocalDay, getDraftProblems, getJobAvailability, getJobsBlockMessage, getModerationNotice,
  hasUnansweredQuestion, keepCurrentAnswers, pickLatestInterviews, resolveJobAction,
} = await import('../job/JobRules.ts');
const { deepLinkService } = await import('./DeepLinkService.ts');
const { jobListFilterService } = await import('../job/JobListFilterService.ts');

const EMPTY_FILTERS = { employmentType: '', experienceLevel: '', locationType: '', category: '', salaryMin: '', salaryMax: '', postingDate: '', closingDate: '' };

const job = (id, overrides = {}) => ({
  id,
  basic_info: {
    type: 'professional', title: `Job ${id}`, description: '', userId: 'poster', status: 'published', category: 'Technology',
    location: { type: 'remote' }, priceRange: { from: 100, to: 200 }, createdAt: { seconds: 1000 },
    ...overrides.basic_info,
  },
  details: { skills: [], ...overrides.details },
  category_specific: { ...overrides.category_specific },
});

const listQuery = (overrides = {}) => ({ category: '', search: '', location: '', filters: EMPTY_FILTERS, sort: 'relevance', ...overrides });
const ids = (jobs) => jobs.map((entry) => entry.id);

describe('application status rules', () => {
  test('employers move applications forward, including to Offer', () => {
    expect(canEmployerChangeApplicationStatus('pending', 'reviewing')).toBe(true);
    expect(canEmployerChangeApplicationStatus('reviewing', 'offer')).toBe(true);
    expect(canEmployerChangeApplicationStatus('interviewing', 'offer')).toBe(true);
    expect(canEmployerChangeApplicationStatus('offer', 'accepted')).toBe(true);
    expect(canEmployerChangeApplicationStatus('pending', 'accepted')).toBe(false);
  });

  test('withdrawn and final applications stay as they are; the employer never withdraws', () => {
    for (const status of ['accepted', 'rejected', 'withdrawn', 'job_withdrawn']) {
      for (const next of ['pending', 'reviewing', 'interviewing', 'offer', 'accepted', 'rejected']) {
        expect(canEmployerChangeApplicationStatus(status, next)).toBe(false);
      }
    }
    expect(canEmployerChangeApplicationStatus('pending', 'withdrawn')).toBe(false);
    expect(canEmployerChangeApplicationStatus('reviewing', 'withdrawn')).toBe(false);
  });

  test('unknown or malformed statuses never transition', () => {
    expect(canEmployerChangeApplicationStatus('', 'reviewing')).toBe(false);
    expect(canEmployerChangeApplicationStatus(undefined, 'reviewing')).toBe(false);
    expect(canEmployerChangeApplicationStatus('toString', 'reviewing')).toBe(false);
    expect(canEmployerChangeApplicationStatus('pending', null)).toBe(false);
  });

  test('applicants withdraw only pending or reviewing applications', () => {
    expect(canApplicantWithdraw('pending')).toBe(true);
    expect(canApplicantWithdraw('reviewing')).toBe(true);
    expect(canApplicantWithdraw('interviewing')).toBe(false);
    expect(canApplicantWithdraw('withdrawn')).toBe(false);
    expect(canApplicantWithdraw('')).toBe(false);
  });
});

describe('closing dates', () => {
  test('a picked day closes at the end of that local day, whatever time it was picked at', () => {
    const pickedAtThreePm = new Date(2026, 10, 23, 15, 17, 42);
    const closing = endOfLocalDay(pickedAtThreePm);
    expect([closing.getFullYear(), closing.getMonth(), closing.getDate(), closing.getHours(), closing.getMinutes(), closing.getSeconds()])
      .toEqual([2026, 10, 23, 23, 59, 59]);
    expect(closing.toISOString()).toBe('2026-11-24T03:59:59.000Z');
  });

  test('closing today is still in the future, so today can be picked', () => {
    const now = new Date(2026, 10, 23, 21, 0, 0);
    expect(endOfLocalDay(now) > now).toBe(true);
  });

  test('month and year ends do not roll over', () => {
    expect(endOfLocalDay(new Date(2026, 11, 31, 0, 0, 0)).getDate()).toBe(31);
    expect(endOfLocalDay(new Date(2028, 1, 29, 8)).getMonth()).toBe(1);
  });
});

describe('Jobs list filters and sort', () => {
  test('hides unpublished listings', () => {
    const jobs = [job('open'), ...['draft', 'pending_review', 'rejected', 'paused', 'closed', 'expired', 'archived', 'deleted'].map((status) => job(status, { basic_info: { status } }))];
    expect(ids(jobListFilterService.apply(jobs, listQuery()))).toEqual(['open']);
  });

  test('search matches title, skills and company, ignoring case and surrounding spaces', () => {
    const jobs = [
      job('a', { basic_info: { title: 'Senior React Developer' } }),
      job('b', { details: { skills: ['TypeScript'] } }),
      job('c', { category_specific: { name: 'Ourlime Ltd' } }),
      job('d', { basic_info: { title: 'Café barista ☕' } }),
    ];
    expect(ids(jobListFilterService.apply(jobs, listQuery({ search: '  react ' })))).toEqual(['a']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ search: 'typescript' })))).toEqual(['b']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ search: 'OURLIME' })))).toEqual(['c']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ search: 'café' })))).toEqual(['d']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ search: '   ' })))).toEqual(['a', 'b', 'c', 'd']);
  });

  test('pay filters compare against the right end of the range and ignore junk', () => {
    const jobs = [job('low', { basic_info: { priceRange: { from: 10, to: 50 } } }), job('high', { basic_info: { priceRange: { from: 500, to: 900 } } })];
    expect(ids(jobListFilterService.apply(jobs, listQuery({ filters: { ...EMPTY_FILTERS, salaryMin: '100' } })))).toEqual(['high']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ filters: { ...EMPTY_FILTERS, salaryMax: '100' } })))).toEqual(['low']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ filters: { ...EMPTY_FILTERS, salaryMin: 'abc' } })))).toEqual(['low', 'high']);
  });

  test('employment type and location type compare loosely', () => {
    const jobs = [job('ft', { basic_info: { employmentType: 'full-time', location: { type: 'onsite' } } }), job('pt', { basic_info: { employmentType: 'part-time' } })];
    expect(ids(jobListFilterService.apply(jobs, listQuery({ filters: { ...EMPTY_FILTERS, employmentType: 'Full-time' } })))).toEqual(['ft']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ filters: { ...EMPTY_FILTERS, locationType: 'On-site' } })))).toEqual(['ft']);
  });

  test('date filters use whole local days', () => {
    const closesNov30Evening = endOfLocalDay(new Date(2026, 10, 30)).getTime() / 1000;
    const postedNov19Evening = new Date(2026, 10, 19, 21).getTime() / 1000;
    const jobs = [job('a', { basic_info: { closingDate: { seconds: closesNov30Evening }, createdAt: { seconds: postedNov19Evening } } })];
    expect(ids(jobListFilterService.apply(jobs, listQuery({ filters: { ...EMPTY_FILTERS, closingDate: '2026-11-30' } })))).toEqual(['a']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ filters: { ...EMPTY_FILTERS, closingDate: '2026-11-29' } })))).toEqual([]);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ filters: { ...EMPTY_FILTERS, postingDate: '2026-11-19' } })))).toEqual(['a']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ filters: { ...EMPTY_FILTERS, postingDate: '2026-11-20' } })))).toEqual([]);
  });

  test('sorts by pay, deadline (no deadline last) and newest without mutating the input', () => {
    const jobs = [
      job('a', { basic_info: { priceRange: { from: 1, to: 100 }, createdAt: { seconds: 3 } } }),
      job('b', { basic_info: { priceRange: { from: 90, to: 95 }, closingDate: { seconds: 50 }, createdAt: { seconds: 1 } } }),
      job('c', { basic_info: { priceRange: { from: 5, to: 500 }, closingDate: { seconds: 10 }, createdAt: { seconds: 2 } } }),
    ];
    const original = ids(jobs);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ sort: 'compensation' })))).toEqual(['c', 'a', 'b']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ sort: 'deadline' })))).toEqual(['c', 'b', 'a']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ sort: 'newest' })))).toEqual(['a', 'c', 'b']);
    expect(ids(jobListFilterService.apply(jobs, listQuery({ sort: 'relevance' })))).toEqual(original);
    expect(ids(jobs)).toEqual(original);
  });

  test('category filter falls back to Uncategorized', () => {
    const jobs = [job('none', { basic_info: { category: '' } }), job('tech')];
    expect(ids(jobListFilterService.apply(jobs, listQuery({ category: 'Uncategorized' })))).toEqual(['none']);
    expect(jobListFilterService.hasNarrowing(listQuery())).toBe(false);
    expect(jobListFilterService.hasNarrowing(listQuery({ search: '  ' }))).toBe(false);
    expect(jobListFilterService.hasNarrowing(listQuery({ filters: { ...EMPTY_FILTERS, salaryMin: '1' } }))).toBe(true);
  });
});

const NOW = Date.parse('2026-12-29T12:00:00Z');
const seconds = (iso) => ({ seconds: Date.parse(iso) / 1000 });

describe('administrator blocks', () => {
  test('a block names the activity and its end date, and stops by itself', () => {
    const user = { isJobPostingDisabled: true, jobPostingDisabledUntil: seconds('2027-01-05T12:00:00Z') };
    expect(getJobsBlockMessage(user, 'posting', NOW)).toContain('stopped you from posting jobs until');
    expect(getJobsBlockMessage(user, 'applying', NOW)).toBe('');
    expect(getJobsBlockMessage(user, 'posting', Date.parse('2027-01-06T12:00:00Z'))).toBe('');
  });
  test('a block without an end date has no date', () => {
    expect(getJobsBlockMessage({ isJobApplyingDisabled: true }, 'applying', NOW)).toBe('An administrator has stopped you from applying for jobs.');
  });
});

describe('poster actions', () => {
  test('a professional draft goes to review and a quick task goes live', () => {
    expect(resolveJobAction({ type: 'professional', status: 'draft' }, 'publish')).toBe('pending_review');
    expect(resolveJobAction({ type: 'quickTask', status: 'draft' }, 'publish')).toBe('published');
  });
  test('a draft has no way round the review', () => {
    for (const action of ['close', 'archive', 'pause', 'resume', 'reopen']) expect(resolveJobAction({ type: 'professional', status: 'draft' }, action)).toBeNull();
  });
  test('jobs with an administrator decision can not be changed', () => {
    for (const status of ['pending_review', 'removed']) {
      for (const action of ['publish', 'close', 'archive', 'pause', 'resume', 'reopen']) expect(resolveJobAction({ type: 'professional', status }, action)).toBeNull();
    }
  });
  test('a rejected job, quick task or not, can only be sent for review again', () => {
    for (const type of ['professional', 'quickTask']) {
      expect(resolveJobAction({ type, status: 'rejected', approvedAt: 5000 }, 'publish')).toBe('pending_review');
      for (const action of ['close', 'archive', 'pause', 'resume', 'reopen']) expect(resolveJobAction({ type, status: 'rejected' }, action)).toBeNull();
    }
  });
  test('a professional job no administrator has approved goes to review instead of back up', () => {
    for (const status of ['closed', 'archived', 'active']) expect(resolveJobAction({ type: 'professional', status, approvedAt: null }, 'reopen')).toBe('pending_review');
    expect(resolveJobAction({ type: 'professional', status: 'paused' }, 'resume')).toBe('pending_review');
    expect(resolveJobAction({ type: 'quickTask', status: 'paused' }, 'resume')).toBe('published');
  });
  test('live and closed jobs keep their actions', () => {
    expect(resolveJobAction({ type: 'professional', status: 'published' }, 'pause')).toBe('paused');
    expect(resolveJobAction({ type: 'professional', status: 'paused', approvedAt: { seconds: 5 } }, 'resume')).toBe('published');
    expect(resolveJobAction({ type: 'professional', status: 'closed', approvedAt: 5000 }, 'reopen')).toBe('published');
    expect(resolveJobAction({ type: 'professional' }, 'close')).toBe('closed');
  });
});

describe('draft checks', () => {
  const complete = {
    basic_info: { type: 'professional', title: 'Clerk', description: 'Files', category: 'Business', priceRange: { from: 10, to: 20 }, location: { type: 'remote' } },
    details: { deliverables: ['File papers'], requirements: ['Neat'], skills: ['Typing'] },
    category_specific: { companyDetails: { name: 'Acme' } },
  };
  test('a complete draft has no problems', () => expect(getDraftProblems(complete, NOW)).toEqual([]));
  test('a title-only draft lists everything missing', () => {
    expect(getDraftProblems({ basic_info: { type: 'professional', title: 'Clerk', priceRange: { from: 0, to: 0 } } }, NOW)).toHaveLength(7);
  });
  test('an on-site job needs its address and a future closing date', () => {
    const basic_info = { ...complete.basic_info, location: { type: 'onsite', city: 'Arima' }, closingDate: seconds('2026-12-01T00:00:00Z') };
    expect(getDraftProblems({ ...complete, basic_info }, NOW)).toEqual(['Pick a closing date in the future.', 'Add the address, city and country.']);
  });
  test('a quick task needs no company, skills or requirements', () => {
    expect(getDraftProblems({ basic_info: { ...complete.basic_info, type: 'quickTask' } }, NOW)).toEqual([]);
  });
});

describe('what people are shown', () => {
  test('rejected and removed listings give the reason', () => {
    expect(getModerationNotice('rejected', ' Add the address ')).toBe('An administrator did not approve this listing. Reason: Add the address');
    expect(getModerationNotice('removed', '')).toBe('An administrator removed this listing.');
    expect(getModerationNotice('published', 'old reason')).toBe('');
  });
  test('a job link is open, closed or gone', () => {
    expect(getJobAvailability({ userId: 'poster', status: 'published' }, 'me', NOW)).toBe('open');
    expect(getJobAvailability({ userId: 'poster', status: 'published', closingDate: seconds('2026-12-01T00:00:00Z') }, 'me', NOW)).toBe('closed');
    expect(getJobAvailability({ userId: 'poster', status: 'paused' }, 'me', NOW)).toBe('closed');
    for (const status of ['draft', 'pending_review', 'rejected', 'removed']) {
      expect(getJobAvailability({ userId: 'poster', status }, 'me', NOW)).toBe('gone');
      expect(getJobAvailability({ userId: 'poster', status }, 'poster', NOW)).toBe('closed');
    }
  });
  test('every screening question needs an answer', () => {
    expect(hasUnansweredQuestion(['a', 'b'], { a: 'Yes', b: ['Mon'] })).toBe(false);
    expect(hasUnansweredQuestion(['a', 'b'], { a: ' ', b: ['Mon'] })).toBe(true);
    expect(hasUnansweredQuestion(['a'], { a: [] })).toBe(true);
    expect(hasUnansweredQuestion(['a'], undefined)).toBe(true);
    expect(hasUnansweredQuestion([], undefined)).toBe(false);
  });
  test('a restored draft keeps only answers the form can still show', () => {
    const questions = [{ id: 'a', options: [] }, { id: 'b', options: ['Yes', 'No'] }, { id: 'c', options: ['Mon', 'Tue'] }];
    expect(keepCurrentAnswers(questions, { a: 'Text', b: 'Maybe', c: ['Mon', 'Sun'], gone: 'x' })).toEqual({ a: 'Text', c: ['Mon'] });
  });
  test('the most recently created scheduled interview is shown', () => {
    const interview = (overrides) => ({ applicationId: 'x', status: 'scheduled', scheduledAt: seconds('2027-01-02T15:00:00Z'), createdAt: seconds('2026-12-01T00:00:00Z'), duration: 45, type: 'phone', ...overrides });
    const shown = pickLatestInterviews([
      interview({ createdAt: seconds('2026-12-20T00:00:00Z'), notes: 'newest' }),
      interview({ notes: 'older' }),
      interview({ createdAt: seconds('2026-12-25T00:00:00Z'), status: 'cancelled' }),
      interview({ applicationId: 'y', scheduledAt: null }),
    ]);
    expect([...shown.keys()]).toEqual(['x']);
    expect(shown.get('x')).toEqual({ scheduledAtMs: Date.parse('2027-01-02T15:00:00Z'), duration: 45, type: 'phone', location: '', notes: 'newest' });
  });
});

describe('job links', () => {
  const route = (path) => deepLinkService.resolve(path).route;
  test('website job pages open the app screens', () => {
    expect(route('/profile/jobs/my-applications')).toBe('/jobs/applications');
    expect(route('/profile/jobs/manage')).toBe('/jobs/manage');
    expect(route('/profile/jobs/add')).toBe('/jobs');
  });
  test('shared and saved links open the details', () => {
    for (const path of ['/jobs/abc', '/jobs?job=abc', '/jobs?apply=abc']) expect(route(path)).toBe('/jobs/abc');
    expect(route('/jobs')).toBe('/jobs');
  });
});
