/** Wrapped is a limited-run celebration. After this moment, entry points disappear. */
export const WRAPPED_UNTIL = new Date('2027-01-16T00:00:00Z'); // through Jan 15
export const WRAPPED_FROM = new Date('2026-12-20T00:00:00Z');

export function wrappedActive(now = new Date()): boolean {
  return now >= WRAPPED_FROM && now < WRAPPED_UNTIL;
}
