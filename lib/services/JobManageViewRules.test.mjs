import { describe, expect, test } from 'bun:test';
import { jobEditChangeRules } from '../job/JobEditChangeRules.ts';
import { getJobManageTab, selectManagedJob } from '../job/JobRules.ts';

const input = (overrides = {}) => ({
  title: 'Cook', description: 'Cook lunch', category: 'Food Service', priceRange: { from: 100, to: 200 },
  location: { type: 'onsite', address: '1 Main St', city: 'Arima', country: 'TT' }, skills: ['Grill'], requirements: [], qualifications: [], deliverables: [],
  categoryDetails: { name: 'Cafe', industry: '', size: '1-10', urgency: '', duration: '', complexity: '' },
  listingDetails: { employmentType: 'full-time', experienceLevel: '', currency: 'TTD', paymentPeriod: 'hourly', contactPreference: '', closingDateMs: null },
  questions: [], ...overrides,
});

describe('changes of an edited listing', () => {
  test('only the changed fields are listed, in words', () => {
    const before = input();
    const after = input({
      title: 'Cook ', priceRange: { from: 150, to: 200 }, listingDetails: { ...before.listingDetails, paymentPeriod: 'daily' },
      questions: [{ id: '', question: 'Weekends?', answerType: 'dropdown', options: ['Yes', 'No', ''] }, { id: '', question: ' ', answerType: 'input', options: [] }],
    });
    expect(jobEditChangeRules.list(before, after, false)).toEqual([
      { label: 'Pay', before: '100 to 200 TTD', after: '150 to 200 TTD' },
      { label: 'Paid', before: 'Per Hour', after: 'Per Day' },
      { label: 'Screening questions', before: '', after: 'Weekends? (Dropdown: Yes, No)' },
    ]);
    expect(jobEditChangeRules.list(before, before, false)).toEqual([]);
  });
});

describe('groups of own listings', () => {
  const jobs = [{ id: 'd', status: 'draft' }, { id: 'a', status: 'published' }, { id: 'c', status: 'closed' }];
  test('statuses fall in the same groups as on the website', () => {
    expect(['draft', 'pending_review', 'published', 'active', '', 'paused', 'closed', 'archived', 'rejected', 'removed'].map(getJobManageTab))
      .toEqual(['drafts', 'drafts', 'active', 'active', 'active', 'closed', 'closed', 'closed', 'closed', 'closed']);
  });
  test('the first group with listings opens, and the group follows the chosen listing', () => {
    expect(selectManagedJob(jobs, { tab: null, jobId: '' })).toEqual({ tab: 'active', jobId: 'a' });
    expect(selectManagedJob([jobs[2]], { tab: null, jobId: '' })).toEqual({ tab: 'closed', jobId: 'c' });
    expect(selectManagedJob(jobs, { tab: 'active', jobId: 'c' })).toEqual({ tab: 'closed', jobId: 'c' });
    expect(selectManagedJob(jobs, { tab: 'drafts', jobId: 'gone' })).toEqual({ tab: 'drafts', jobId: 'd' });
    expect(selectManagedJob([jobs[1]], { tab: 'drafts', jobId: 'd' })).toEqual({ tab: 'drafts', jobId: '' });
    expect(selectManagedJob([], { tab: null, jobId: '' })).toEqual({ tab: null, jobId: '' });
  });
});
