import type { WrappedData } from './types';

export const fmt = (n: number) => n.toLocaleString('en-US');

const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
export function countryName(code: string): string { try { return regionNames?.of(code) ?? code; } catch { return code; } }

export function longDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
}
export const monthName = (m: string, style: 'long' | 'short' = 'long') =>
  new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: style, timeZone: 'UTC' });

/** "Song (feat. A, B & C) [2011 Remaster]" -> "Song": store titles carry credits a headline doesn't need. */
export function cleanTitle(t: string): string {
  const c = t
    .replace(/\s*[([](?:feat|ft|with|prod)\b[^)\]]*[)\]]/gi, '')
    .replace(/\s*[([][^)\]]*\b(?:remaster(?:ed)?|mono|stereo|version|edit)\b[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|single version|radio edit).*$/i, '')
    .trim();
  return c || t;
}

export function loudestMonth(d: WrappedData) {
  let i = 0; d.months.forEach((m, k) => { if (m.plays > d.months[i].plays) i = k; });
  return { index: i, ...d.months[i] };
}

/** Spins per hour of the day, and the single busiest hour of the week, shifted into a UTC offset (hours). */
export function clockFacts(d: WrappedData, offset: number) {
  const hours = new Array<number>(24).fill(0);
  let best = { dow: 0, hour: 0, plays: -1 };
  for (const h of d.heat) {
    const abs = (((h.dow * 24 + h.hour + offset) % 168) + 168) % 168, dow = Math.floor(abs / 24), hour = Math.floor(abs % 24);
    hours[hour] += h.plays;
    if (h.plays > best.plays) best = { dow, hour, plays: h.plays };
  }
  return { hours, best };
}
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const hourName = (h: number) => (h === 0 ? 'midnight' : h === 12 ? 'noon' : `${h % 12} ${h < 12 ? 'AM' : 'PM'}`);

/** Four stops for the globe: the two biggest countries, then ones whose favourite isn't a global favourite. */
export function worldStops(d: WrappedData) {
  const known = new Set(d.topArtists.map((a) => a.artist));
  const [a, b, ...rest] = d.topCountries;
  const own = rest.filter((c) => !known.has(c.topArtist));
  return [a, b, ...own, ...rest.filter((c) => !own.includes(c))].filter(Boolean).slice(0, 4);
}

/** Leader, runner-up and the gap between them. */
export function race(d: WrappedData) {
  const [a, b] = d.topArtists;
  const gap = a && b ? a.plays - b.plays : 0;
  return { winner: a, second: b, gap, close: !!b && gap / a.plays < 0.15 };
}
