import { ANSWER_TYPES, COMPANY_SIZES, COMPLEXITY_OPTIONS, CONTACT_OPTIONS, EMPLOYMENT_TYPES, EXPERIENCE_LEVELS, LOCATION_TYPES, PAYMENT_PERIODS, URGENCY_OPTIONS } from '@/lib/job/JobFormOptions';
import type { UpdateManagedJobInput } from '@/lib/services/JobManagementService';

export type JobEditChange = { label: string; before: string; after: string };
type Choices = readonly { value: string; label: string }[];

/** What an edit of a listing changes, field by field, in words the poster can check before saving. */
export class JobEditChangeRules {
  private choice(options: Choices, value: string): string {
    return options.find((option) => option.value === value)?.label ?? value;
  }

  private day(timestampMs: number | null): string {
    return timestampMs ? new Date(timestampMs).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  }

  private questions(input: UpdateManagedJobInput): string {
    return input.questions.filter((question) => question.question.trim()).map((question) => {
      const type = question.answerType === 'single' ? 'Single Choice' : question.answerType === 'multiple' ? 'Multiple Choice' : this.choice(ANSWER_TYPES, question.answerType);
      const choices = question.options.map((option) => option.trim()).filter(Boolean).join(', ');
      return `${question.question.trim()} (${type}${choices ? `: ${choices}` : ''})`;
    }).join('\n');
  }

  private fields(input: UpdateManagedJobInput, isQuickTask: boolean): [string, string][] {
    const { categoryDetails: category, listingDetails: listing, location } = input;
    const workPlace = location.type === 'on-site' ? 'onsite' : location.type;
    return [
      ['Title', input.title],
      ['Description', input.description],
      ['Category', input.category],
      ['Pay', `${input.priceRange.from} to ${input.priceRange.to} ${listing.currency}`],
      ['Paid', this.choice(PAYMENT_PERIODS, listing.paymentPeriod)],
      ['Work location', this.choice(LOCATION_TYPES, workPlace)],
      ['Address', [location.address, location.city, location.country].map((part) => part.trim()).filter(Boolean).join(', ')],
      ['Skills', input.skills.join(', ')],
      ['Responsibilities', (input.deliverables ?? []).join('\n')],
      ['Requirements', input.requirements.join('\n')],
      ['Qualifications', input.qualifications.join('\n')],
      ['Company name', category.name],
      ['Industry', category.industry],
      ['Company size', this.choice(COMPANY_SIZES, category.size)],
      ['Expected duration', category.duration],
      ['Urgency', this.choice(URGENCY_OPTIONS, category.urgency)],
      ['Complexity', this.choice(COMPLEXITY_OPTIONS, category.complexity)],
      ['Employment type', this.choice(EMPLOYMENT_TYPES, listing.employmentType)],
      ['Experience level', this.choice(EXPERIENCE_LEVELS, listing.experienceLevel)],
      ['Contact preference', this.choice(CONTACT_OPTIONS, listing.contactPreference)],
      [isQuickTask ? 'Completion deadline' : 'Closing date', this.day(listing.closingDateMs)],
      ['Screening questions', this.questions(input)],
    ];
  }

  public list(before: UpdateManagedJobInput, after: UpdateManagedJobInput, isQuickTask: boolean): JobEditChange[] {
    const saved = this.fields(before, isQuickTask);
    return this.fields(after, isQuickTask).flatMap(([label, value], index) => {
      const change = { label, before: saved[index][1].trim(), after: value.trim() };
      return change.before === change.after ? [] : [change];
    });
  }
}

export const jobEditChangeRules = new JobEditChangeRules();
