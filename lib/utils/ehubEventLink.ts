/** An Ourlime event id from a pasted event link (…/events/{id}) or the id itself; empty when it is neither. */
export function readEHubEventId(value: string): string {
  const trimmed = value.trim();
  const match = /\/events\/([A-Za-z0-9_-]+)/.exec(trimmed);
  return match ? match[1] : /^[A-Za-z0-9_-]{1,150}$/.test(trimmed) ? trimmed : '';
}
