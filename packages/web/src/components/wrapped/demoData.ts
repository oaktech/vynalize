import type { WrappedData } from './types';

/** Used when the API has no database (local dev). Seeded from real leaderboard numbers. */
export const DEMO_DATA: WrappedData = {
  generatedAt: '2026-12-20T00:00:00Z',
  totals: { plays: 16820, songs: 9139, artists: 4147, countries: 40, since: '2026-02-19T18:00:00Z' },
  first: { title: 'Time', artist: 'Pink Floyd', albumArtUrl: null, playedAt: '2026-02-19T18:42:00Z' },
  topSongs: [
    { title: 'Let It Happen', artist: 'Tame Impala', albumArtUrl: null, plays: 56, countries: 9 },
    { title: "Don't Stop 'Til You Get Enough", artist: 'Michael Jackson', albumArtUrl: null, plays: 48, countries: 8 },
    { title: 'Eventually', artist: 'Tame Impala', albumArtUrl: null, plays: 44, countries: 7 },
    { title: 'Black Hole Sun', artist: 'Soundgarden', albumArtUrl: null, plays: 41, countries: 6 },
    { title: 'Billie Jean', artist: 'Michael Jackson', albumArtUrl: null, plays: 39, countries: 10 },
  ],
  topArtists: [
    { artist: 'Michael Jackson', albumArtUrl: null, plays: 505, songs: 70 },
    { artist: 'Tame Impala', albumArtUrl: null, plays: 479, songs: 49 },
    { artist: 'Alice In Chains', albumArtUrl: null, plays: 403, songs: 60 },
    { artist: 'Pink Floyd', albumArtUrl: null, plays: 380, songs: 52 },
    { artist: 'Fleetwood Mac', albumArtUrl: null, plays: 341, songs: 40 },
  ],
  topGenres: [
    { genre: 'Alternative', plays: 3434 }, { genre: 'Hip-Hop/Rap', plays: 2690 },
    { genre: 'Pop', plays: 2388 }, { genre: 'Rock', plays: 2161 }, { genre: 'Hard Rock', plays: 891 },
    { genre: 'R&B/Soul', plays: 760 }, { genre: 'Country', plays: 540 }, { genre: 'Electronic', plays: 410 },
  ],
  topCountries: [
    { country: 'US', plays: 11278, topTitle: 'Let It Happen', topArtist: 'Tame Impala' },
    { country: 'NL', plays: 2758, topTitle: "Don't Stop 'Til You Get Enough", topArtist: 'Michael Jackson' },
    { country: 'CA', plays: 466, topTitle: 'Time', topArtist: 'Pink Floyd' },
    { country: 'GB', plays: 427, topTitle: 'Karma Police', topArtist: 'Radiohead' },
    { country: 'DE', plays: 380, topTitle: 'Diamond Eyes', topArtist: 'Deftones' },
  ],
  months: ['02','03','04','05','06','07','08','09','10','11','12'].map((m, i) => ({
    month: `2026-${m}`, plays: [420, 760, 980, 1210, 1450, 1620, 1780, 1990, 2310, 2500, 1800][i],
  })),
  heat: Array.from({ length: 7 * 24 }, (_, i) => {
    const dow = Math.floor(i / 24), hour = i % 24;
    const evening = Math.exp(-Math.pow((hour - 21) / 3, 2));
    const weekend = dow === 0 || dow === 6 ? 1.5 : 1;
    return { dow, hour, plays: Math.round(10 + 90 * evening * weekend) };
  }),
  peak: { day: '2026-11-08', plays: 241, topTitle: 'Let It Happen', topArtist: 'Tame Impala' },
  traveled: [
    { title: 'Billie Jean', artist: 'Michael Jackson', albumArtUrl: null, countries: 10, plays: 39 },
    { title: 'Let It Happen', artist: 'Tame Impala', albumArtUrl: null, countries: 9, plays: 56 },
    { title: 'Time', artist: 'Pink Floyd', albumArtUrl: null, countries: 9, plays: 31 },
  ],
  album: { album: 'Currents', artist: 'Tame Impala', albumArtUrl: null, plays: 301 },
  oneSpinWonders: 7240,
};
