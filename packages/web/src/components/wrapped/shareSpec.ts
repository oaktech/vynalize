import type { WrappedData } from './types';
import { countryName, flag, fmt, longDate } from './parts';

export interface CardRow { art?: string | null; round?: boolean; title: string; sub?: string; right?: string; rank?: string }
export interface CardSpec {
  accent: string;
  bg: [string, string];
  kicker: string;
  headline: string;
  hero?: { type: 'vinyl'; art: string | null } | { type: 'pie'; slices: { label: string; plays: number }[] };
  big?: string;
  bigCaption?: string;
  rows?: CardRow[];
  note?: string;
}

const monthLong = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });

/** What each slide looks like as a 1080x1920 share card. */
export function cardSpec(id: string, d: WrappedData, accent: string): CardSpec {
  const base = { accent };
  switch (id) {
    case 'numbers':
      return { ...base, bg: ['#2b1608', '#0d0806'], kicker: 'The needle dropped', headline: 'songs spun around the world',
        big: fmt(d.totals.plays),
        rows: [
          { title: `${fmt(d.totals.songs)} different songs` },
          { title: `${fmt(d.totals.artists)} artists` },
          { title: `${fmt(d.totals.countries)} countries` },
        ] };
    case 'first':
      return { ...base, bg: ['#3b2412', '#0d0806'], kicker: 'Where it began', headline: 'The very first song Vynalize ever heard',
        rows: [{ art: d.first.albumArtUrl, title: d.first.title, sub: d.first.artist, right: longDate(d.first.playedAt) }] };
    case 'top-songs':
      return { ...base, bg: ['#3a1228', '#0d0806'], kicker: 'Top songs of the year', headline: "The world's heavy rotation",
        rows: d.topSongs.map((s, i) => ({ rank: String(i + 1), art: s.albumArtUrl, title: s.title, sub: s.artist, right: `${fmt(s.plays)} spins` })) };
    case 'number-one': {
      const s = d.topSongs[0];
      return { ...base, bg: ['#5a2a10', '#0d0806'], kicker: 'Song of the year', headline: s.title,
        hero: { type: 'vinyl', art: s.albumArtUrl }, big: s.artist,
        note: `Spun ${fmt(s.plays)} times${s.countries > 1 ? ` across ${s.countries} countries` : ''}` };
    }
    case 'artists':
      return { ...base, bg: ['#123036', '#0d0806'], kicker: 'Top artists of the year', headline: d.topArtists[0].artist + ' took the crown',
        rows: d.topArtists.map((a, i) => ({ rank: String(i + 1), art: a.albumArtUrl, round: true, title: a.artist, right: `${fmt(a.plays)} spins` })) };
    case 'genres':
      return { ...base, bg: ['#1f2a0c', '#0d0806'], kicker: 'The genre mix', headline: `${d.topGenres[0]?.genre} led the way`,
        hero: { type: 'pie', slices: d.topGenres.map((g) => ({ label: g.genre, plays: g.plays })) } };
    case 'world':
      return { ...base, bg: ['#3a1520', '#0d0806'], kicker: 'Around the world', headline: `${d.totals.countries} countries, one needle`,
        rows: d.topCountries.slice(0, 5).map((c, i) => ({ rank: String(i + 1), title: `${flag(c.country)}  ${countryName(c.country)}`, sub: `${c.topTitle} — ${c.topArtist}`, right: fmt(c.plays) })) };
    case 'traveled':
      return { ...base, bg: ['#0f2a33', '#0d0806'], kicker: 'Frequent flyers', headline: 'Songs that went global',
        rows: d.traveled.map((s) => ({ art: s.albumArtUrl, title: s.title, sub: s.artist, right: `${s.countries} countries` })) };
    case 'rhythm': {
      const b = d.months.reduce((a, m) => (m.plays > a.plays ? m : a), d.months[0]);
      return { ...base, bg: ['#34200e', '#0d0806'], kicker: 'The rhythm of the year', headline: `${monthLong(b.month)} was the loudest month`,
        big: fmt(b.plays), bigCaption: 'spins' };
    }
    case 'peak':
      return { ...base, bg: ['#4d2a0a', '#0d0806'], kicker: 'Biggest day ever', headline: longDate(d.peak.day),
        big: fmt(d.peak.plays), bigCaption: 'spins in one day', note: `Song of the day: ${d.peak.topTitle} — ${d.peak.topArtist}` };
    case 'weird':
      return { ...base, bg: ['#1f2a0c', '#0d0806'], kicker: 'The deep cuts', headline: 'Fun facts from the crate',
        rows: [
          { art: d.album.albumArtUrl, title: d.album.album, sub: `Most-played album · ${d.album.artist}`, right: `${fmt(d.album.plays)} spins` },
          { title: `${fmt(d.oneSpinWonders)} one-spin wonders`, sub: 'Songs played exactly once' },
        ] };
    default: // intro, outro
      return { ...base, bg: ['#4a1d33', '#0d0806'], kicker: 'The first spin · 2026', headline: 'Vynalize Wrapped',
        hero: { type: 'vinyl', art: d.topSongs[0]?.albumArtUrl ?? null },
        note: `${fmt(d.totals.plays)} spins · ${d.totals.countries} countries · one year` };
  }
}
