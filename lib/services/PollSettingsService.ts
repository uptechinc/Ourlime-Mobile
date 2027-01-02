import type { FeedPollSettings, PollDurationUnit, PollLifecycle, PollSettingsDraft, PollTemplate, ResultsVisibility } from '@/lib/types/polls';

/**
 * Poll settings, lifecycle and templates for the app's poll creators and cards. The server (castPollVote, managePoll)
 * is authoritative; this mirrors functions/src/PollRules.ts for display and early validation.
 */
export class PollSettingsService {
  private static instance: PollSettingsService;

  public static readonly DEFAULTS: PollSettingsDraft = { opensAt: null, durationHours: 24, resultsVisibility: 'always', anonymous: false, allowMultiple: false };
  public static readonly DURATIONS: { hours: number; label: string }[] = [
    { hours: 1, label: '1 hour' }, { hours: 24, label: '1 day' }, { hours: 72, label: '3 days' }, { hours: 168, label: '1 week' }, { hours: 336, label: '2 weeks' },
  ];
  public static readonly DURATION_UNITS: { value: PollDurationUnit; label: string; hours: number }[] = [
    { value: 'minutes', label: 'Minutes', hours: 1 / 60 }, { value: 'hours', label: 'Hours', hours: 1 }, { value: 'days', label: 'Days', hours: 24 },
  ];
  public static readonly RESULT_POLICIES: { value: ResultsVisibility; label: string; description: string }[] = [
    { value: 'always', label: 'Always', description: 'Everyone sees results as votes come in.' },
    { value: 'after_vote', label: 'After voting', description: 'People see results once they have voted.' },
    { value: 'after_close', label: 'At close', description: 'Results stay hidden until the poll closes. You can always see them.' },
  ];
  public static readonly TEMPLATES: PollTemplate[] = [
    { id: 'quick_poll', label: 'Quick poll', description: 'One question, a few answers.', communityOnly: false, pollType: 'single', question: '', options: ['', ''], questions: [], settings: {} },
    {
      id: 'community_feedback', label: 'Community feedback', description: 'How members feel about the Community.', communityOnly: true, pollType: 'consultation', question: 'Community feedback', options: [],
      questions: [
        { text: 'How satisfied are you with this Community?', allowMultiple: false, options: ['Very satisfied', 'Satisfied', 'Neutral', 'Dissatisfied', 'Prefer not to say'] },
        { text: 'What would you like more of?', allowMultiple: true, options: ['Events', 'Discussions', 'Learning', 'Projects'] },
      ],
      settings: { durationHours: 168, resultsVisibility: 'after_close', anonymous: true },
    },
    {
      id: 'event_scheduling', label: 'Event scheduling', description: 'Find a time that suits most people.', communityOnly: false, pollType: 'single',
      question: 'Which time works best for our next meet-up?', options: ['Weekday evening', 'Saturday morning', 'Saturday afternoon', 'Sunday afternoon'], questions: [],
      settings: { durationHours: 72, allowMultiple: true },
    },
    {
      id: 'course_feedback', label: 'Course feedback', description: 'Feedback after a course or session.', communityOnly: true, pollType: 'consultation', question: 'Course feedback', options: [],
      questions: [
        { text: 'How clear was the material?', allowMultiple: false, options: ['Very clear', 'Mostly clear', 'Sometimes unclear', 'Unclear'] },
        { text: 'Was the pace right?', allowMultiple: false, options: ['Too slow', 'About right', 'Too fast'] },
        { text: 'Which parts helped most?', allowMultiple: true, options: ['Lessons', 'Exercises', 'Discussion', 'Resources'] },
      ],
      settings: { durationHours: 168, resultsVisibility: 'after_close', anonymous: true },
    },
    {
      id: 'project_prioritization', label: 'Project priorities', description: 'Let members choose what to work on next.', communityOnly: false, pollType: 'single',
      question: 'Which project should we take on next?', options: ['', '', ''], questions: [], settings: { durationHours: 168, allowMultiple: true, resultsVisibility: 'after_vote' },
    },
  ];

  private constructor() {}

  public static getInstance(): PollSettingsService {
    if (!PollSettingsService.instance) PollSettingsService.instance = new PollSettingsService();
    return PollSettingsService.instance;
  }

  public templatesFor(kind: 'feed' | 'community'): PollTemplate[] {
    return PollSettingsService.TEMPLATES.filter((template) => kind === 'community' || !template.communityOnly);
  }

  /** The running time a person typed, in hours; 0 while it is not a number, which validate refuses. */
  public durationFrom(amount: string, unit: PollDurationUnit): number {
    const parsed = Number(amount.trim().replace(',', '.'));
    const hours = PollSettingsService.DURATION_UNITS.find((entry) => entry.value === unit)?.hours ?? 1;
    return Number.isFinite(parsed) && parsed > 0 ? parsed * hours : 0;
  }

  /** A running time as a number and the largest unit that fits it evenly, for a saved draft. */
  public splitDuration(durationHours: number): { amount: string; unit: PollDurationUnit } {
    if (!Number.isFinite(durationHours) || durationHours <= 0) return { amount: '', unit: 'hours' };
    const minutes = Math.round(durationHours * 60);
    if (minutes % (24 * 60) === 0) return { amount: String(minutes / (24 * 60)), unit: 'days' };
    return minutes % 60 === 0 ? { amount: String(minutes / 60), unit: 'hours' } : { amount: String(minutes), unit: 'minutes' };
  }

  public isPresetDuration(durationHours: number): boolean {
    return PollSettingsService.DURATIONS.some((choice) => Math.abs(choice.hours - durationHours) < 1e-6);
  }

  /** A readable problem with a single-question poll's answer options, or null when they can be published. */
  public validateOptions(options: string[]): string | null {
    const labels = options.map((option) => option.trim()).filter(Boolean);
    if (labels.length < 2) return 'Add at least two options.';
    return new Set(labels.map((label) => label.toLowerCase())).size === labels.length ? null : 'Each option must be different.';
  }

  /**
   * The question after a feed template is picked. A template without a question keeps what the person wrote, and only
   * clears a question that came from another template.
   */
  public questionAfterTemplate(template: PollTemplate, current: string): string {
    if (template.question) return template.question;
    return PollSettingsService.TEMPLATES.some((item) => item.question !== '' && item.question === current.trim()) ? '' : current;
  }

  /** A readable problem with the settings, or null when they can be published. */
  public validate(settings: PollSettingsDraft, now = Date.now()): string | null {
    if (!Number.isFinite(settings.durationHours) || settings.durationHours < 1 / 60 || settings.durationHours > 24 * 30) return 'A poll runs between one minute and 30 days.';
    if (settings.opensAt) {
      if (settings.opensAt.getTime() <= now) return 'The opening time must be in the future.';
      if (settings.opensAt.getTime() > now + 90 * 24 * 60 * 60 * 1000) return 'A poll can be scheduled up to 90 days ahead.';
    }
    return null;
  }

  /** Opening and closing epochs for a new poll (closes durationHours after it opens). */
  public schedule(settings: PollSettingsDraft, now = Date.now()): { opensAt: number | null; closesAt: number } {
    const opensAt = settings.opensAt && settings.opensAt.getTime() > now ? settings.opensAt.getTime() : null;
    return { opensAt, closesAt: (opensAt ?? now) + Math.round(settings.durationHours * 60 * 60 * 1000) };
  }

  /** The settings as createCommunityPoll takes them. */
  public payload(settings: PollSettingsDraft): { opensAt: number | null; durationHours: number; resultsVisibility: ResultsVisibility; anonymous: boolean; allowMultiple: boolean } {
    return { opensAt: this.schedule(settings).opensAt, durationHours: settings.durationHours, resultsVisibility: settings.resultsVisibility, anonymous: settings.anonymous, allowMultiple: settings.allowMultiple };
  }

  public lifecycle(window: { opensAt: number | null; closesAt: number | null; closedAt?: number | null; archivedAt?: number | null }, now = Date.now()): PollLifecycle {
    if (window.archivedAt) return 'archived';
    if (window.closedAt || (window.closesAt !== null && window.closesAt <= now)) return 'closed';
    if (window.opensAt !== null && window.opensAt > now) return 'scheduled';
    return 'open';
  }

  public feedLifecycle(settings: FeedPollSettings | undefined, fallbackClosesAt: number | null, now = Date.now()): PollLifecycle {
    const millis = (value: string | null | undefined) => (value ? Date.parse(value) || null : null);
    return this.lifecycle({
      opensAt: millis(settings?.opensAt), closesAt: millis(settings?.closesAt) ?? fallbackClosesAt,
      closedAt: millis(settings?.closedAt), archivedAt: millis(settings?.archivedAt),
    }, now);
  }

  public canSeeResults(policy: ResultsVisibility, viewer: { isCreator: boolean; hasVoted: boolean }, state: PollLifecycle): boolean {
    if (policy === 'always' || viewer.isCreator) return true;
    if (state === 'closed' || state === 'archived') return true;
    return policy === 'after_vote' && viewer.hasVoted;
  }

  public hiddenMessage(policy: ResultsVisibility): string {
    return policy === 'after_close' ? 'Results when the poll closes' : 'Results after you vote';
  }

  public describe(settings: { resultsVisibility: ResultsVisibility; anonymous: boolean; allowMultiple: boolean }): string {
    return [
      settings.allowMultiple ? 'Multiple choice' : 'Single choice',
      settings.resultsVisibility === 'always' ? 'Live results' : settings.resultsVisibility === 'after_vote' ? 'Results after voting' : 'Results at close',
      ...(settings.anonymous ? ['Anonymous'] : []),
    ].join(' · ');
  }

  public lifecycleLabel(state: PollLifecycle): string {
    return state === 'scheduled' ? 'Scheduled' : state === 'open' ? 'Open' : state === 'closed' ? 'Closed' : 'Archived';
  }

  public formatMoment(millis: number | null): string {
    if (millis === null) return '';
    return new Date(millis).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
}

export const pollSettingsService = PollSettingsService.getInstance();
