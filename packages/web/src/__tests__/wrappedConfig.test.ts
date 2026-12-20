import { describe, it, expect } from 'vitest';
import { wrappedActive } from '../components/wrapped/config';

describe('wrappedActive', () => {
  it('is off before launch', () => expect(wrappedActive(new Date('2026-12-19T23:59:00Z'))).toBe(false));
  it('is on at launch and through Jan 15', () => {
    expect(wrappedActive(new Date('2026-12-20T00:00:00Z'))).toBe(true);
    expect(wrappedActive(new Date('2027-01-15T23:59:00Z'))).toBe(true);
  });
  it('is off from Jan 16', () => expect(wrappedActive(new Date('2027-01-16T00:00:00Z'))).toBe(false));
});
