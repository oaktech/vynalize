import { describe, it, expect } from 'vitest';
import { BARS, LEVELS, LOOP_FROM, SLOT_BARS, SLOT_MS, STEP_SEC, STEPS_PER_BAR, levelOf } from '../components/wrapped/score';
import { SLIDES } from '../components/wrapped/slides';

describe('soundtrack timeline', () => {
  it('gives every slide exactly one four-bar slot', () => {
    expect(BARS).toBe(SLIDES.length * SLOT_BARS);
    expect(LEVELS.length).toBe(SLIDES.length);
    expect(SLOT_MS).toBe(Math.round(SLOT_BARS * STEPS_PER_BAR * STEP_SEC * 1000));
  });
  it('peaks on the big moments', () => {
    const top = Math.max(...LEVELS);
    expect(levelOf(SLIDES.findIndex((s) => s.id === 'peak') * SLOT_BARS)).toBe(top);
  });
  it('never drops below a groove (kick and bass from the first bar)', () => {
    expect(Math.min(...LEVELS)).toBeGreaterThanOrEqual(2);
  });
  it('loops inside the last slide', () => {
    expect(LOOP_FROM).toBe(BARS - SLOT_BARS);
  });
});
