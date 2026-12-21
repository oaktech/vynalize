import { describe, it, expect } from 'vitest';
import { BARS, DROP_BARS, LOOP_FROM, SLOT_BARS, SLOT_MS, STEP_SEC, STEPS_PER_BAR, sectionOf } from '../components/wrapped/score';
import { SLIDES } from '../components/wrapped/slides';

describe('soundtrack timeline', () => {
  it('gives every slide exactly one four-bar slot', () => {
    expect(BARS).toBe(SLIDES.length * SLOT_BARS);
    expect(SLOT_MS).toBe(Math.round(SLOT_BARS * STEPS_PER_BAR * STEP_SEC * 1000));
  });
  it('lands the drops on the right slides', () => {
    expect(SLIDES[DROP_BARS[0] / SLOT_BARS].id).toBe('number-one');
    expect(SLIDES[DROP_BARS[1] / SLOT_BARS].id).toBe('peak');
  });
  it('builds into each drop and breaks down in between', () => {
    expect(sectionOf(DROP_BARS[0] - 1)).toBe('build');
    expect(sectionOf(DROP_BARS[0])).toBe('drop');
    expect(sectionOf(32)).toBe('break');
    expect(sectionOf(DROP_BARS[1] - 1)).toBe('build');
    expect(sectionOf(DROP_BARS[1])).toBe('drop');
  });
  it('loops inside the last slide', () => {
    expect(LOOP_FROM).toBe(BARS - SLOT_BARS);
  });
});
