export interface WrappedData {
  generatedAt: string;
  totals: { plays: number; songs: number; artists: number; countries: number; since: string };
  first: { title: string; artist: string; albumArtUrl: string | null; playedAt: string };
  topSongs: { title: string; artist: string; albumArtUrl: string | null; plays: number; countries: number }[];
  topArtists: { artist: string; albumArtUrl: string | null; plays: number; songs: number }[];
  topGenres: { genre: string; plays: number }[];
  topCountries: { country: string; plays: number; topTitle: string; topArtist: string }[];
  /** every country with a play (older cached responses don't have it) */
  countries?: { country: string; plays: number }[];
  months: { month: string; plays: number }[];
  heat: { dow: number; hour: number; plays: number }[];
  peak: { day: string; plays: number; topTitle: string; topArtist: string };
  traveled: { title: string; artist: string; albumArtUrl: string | null; countries: number; plays: number }[];
  album: { album: string; artist: string; albumArtUrl: string | null; plays: number };
  oneSpinWonders: number;
}
