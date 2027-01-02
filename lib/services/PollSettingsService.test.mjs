import { describe, expect, test } from 'bun:test';
const { PollSettingsService, pollSettingsService } = await import('./PollSettingsService.ts');

const templateOf = (id) => PollSettingsService.TEMPLATES.find((template) => template.id === id);

describe('feed poll templates', () => {
  test('feed polls only offer single-question templates', () => {
    const templates = pollSettingsService.templatesFor('feed');
    expect(templates.map((template) => template.id)).toEqual(['quick_poll', 'event_scheduling', 'project_prioritization']);
    expect(templates.every((template) => template.pollType === 'single')).toBe(true);
  });

  test('a template question replaces the text; a blank one keeps what the person wrote', () => {
    const scheduling = templateOf('event_scheduling');
    expect(pollSettingsService.questionAfterTemplate(scheduling, 'Mine')).toBe(scheduling.question);
    expect(pollSettingsService.questionAfterTemplate(templateOf('quick_poll'), 'Mine')).toBe('Mine');
    expect(pollSettingsService.questionAfterTemplate(templateOf('quick_poll'), scheduling.question)).toBe('');
  });
});

describe('validateOptions', () => {
  test('needs two different answers', () => {
    expect(pollSettingsService.validateOptions(['Yes', ' '])).toBe('Add at least two options.');
    expect(pollSettingsService.validateOptions(['Yes', ' yes '])).toBe('Each option must be different.');
    expect(pollSettingsService.validateOptions(['Yes', 'No', ''])).toBeNull();
  });
});
