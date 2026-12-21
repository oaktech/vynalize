import { describe, it, expect } from 'vitest';
import { cardSpec } from '../components/wrapped/shareSpec';
import { SLIDES } from '../components/wrapped/slides';
import { DEMO_DATA } from '../components/wrapped/demoData';

describe('share card specs', () => {
  it('every slide has a card with a headline', () => {
    for (const s of SLIDES) {
      const c = cardSpec(s.id, DEMO_DATA, s.accent);
      expect(c.headline.length, s.id).toBeGreaterThan(0);
      expect(c.kicker.length, s.id).toBeGreaterThan(0);
    }
  });
  it('top songs card lists five ranked rows', () => {
    const c = cardSpec('top-songs', DEMO_DATA, '#fff');
    expect(c.rows).toHaveLength(5);
    expect(c.rows![0].rank).toBe('1');
  });
});
