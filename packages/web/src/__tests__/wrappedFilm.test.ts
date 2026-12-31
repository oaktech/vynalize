import { describe, it, expect } from 'vitest';
import { DEMO_DATA } from '../components/wrapped/demoData';
import { BAR, FILM_BARS, FILM_SEC, SCENES, SONG_PAPER, sceneAt, start } from '../components/wrapped/timeline';
import { KEYS, buildFormations, keyAt, layoutFor } from '../components/wrapped/formations';
import { clockFacts, longDate, race, worldStops } from '../components/wrapped/facts';
import type { WrappedData } from '../components/wrapped/types';

const PHONE = layoutFor(390, 844), LAPTOP = layoutFor(1440, 900);

describe('timeline', () => {
  it('scenes follow one another with no gaps and fill the film', () => {
    let bar = 0;
    for (const s of SCENES) { expect(s.bar).toBe(bar); bar += s.bars; }
    expect(bar).toBe(FILM_BARS);
  });
  it('finds the scene for any time, including the closing loop', () => {
    for (const [i, s] of SCENES.entries()) { expect(sceneAt(s.bar * BAR)).toBe(i); expect(sceneAt((s.bar + s.bars) * BAR - 0.01)).toBe(i); }
    expect(sceneAt(FILM_SEC + 500)).toBe(SCENES.length - 1);
  });
  it('gives each countdown song its own sleeve', () => expect(SONG_PAPER.length).toBe(4));
});

describe('choreography', () => {
  it('moves in order, and every move has somewhere to go', () => {
    const names = buildFormations(DEMO_DATA, PHONE, { top: null, logo: null }, 0).names;
    KEYS.forEach((k, i) => { expect(names).toContain(k.form); if (i) expect(k.at).toBeGreaterThan(KEYS[i - 1].at); });
    expect(KEYS[keyAt(0)].form).toBe('one');
    expect(KEYS[keyAt(start('artists') + BAR * 5)].form).toBe('win');
  });
});

describe('dots', () => {
  // formations that need no canvas
  const drawn = ['title', 'one', 'count', 'year', 'peak', 'clock', 'world', 'genres', 'crowd', 'artists', 'win', 'once'];
  it.each([['phone', PHONE], ['laptop', LAPTOP]] as const)('uses exactly one dot per play on a %s', (_n, L) => {
    const f = buildFormations(DEMO_DATA, L, { top: null, logo: null }, -5);
    expect(f.n).toBe(DEMO_DATA.totals.plays);
    for (const name of drawn) {
      const x = f.get(name);
      expect(x.pos.length, name).toBe(f.n * 4);
      expect(x.pos.every(Number.isFinite), name).toBe(true);
    }
  });
  it('keeps every column on screen', () => {
    for (const L of [PHONE, LAPTOP]) {
      const { pos } = buildFormations(DEMO_DATA, L, { top: null, logo: null }, 0).get('year');
      let far = 0; for (let i = 0; i < pos.length; i += 4) far = Math.max(far, Math.abs(pos[i]));
      expect(far).toBeLessThanOrEqual(L.w / 2);
    }
  });
});

describe('facts', () => {
  it('shifts the busiest hour into local time', () => {
    const utc = clockFacts(DEMO_DATA, 0).best, ny = clockFacts(DEMO_DATA, -5).best;
    expect([utc.dow, utc.hour]).toEqual([0, 0]);
    expect([ny.dow, ny.hour]).toEqual([6, 19]);
  });
  it('knows who won, and only calls it close when it was', () => {
    expect(race(DEMO_DATA)).toMatchObject({ gap: 31, close: true });
    const rout: WrappedData = { ...DEMO_DATA, topArtists: DEMO_DATA.topArtists.map((a, i) => (i ? { ...a, plays: 10 } : a)) };
    expect(race(rout).close).toBe(false);
  });
  it('writes dates without shifting the day', () => expect(longDate('2026-09-13')).toBe('September 13'));
  it('visits different places on the globe', () => {
    const s = worldStops(DEMO_DATA); expect(new Set(s.map((x) => x.country)).size).toBe(s.length); expect(s.length).toBe(4);
  });
});
