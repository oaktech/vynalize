import { Router } from 'express';
import { dbAvailable, getPool } from '../services/db.js';
import { cacheGet, cacheSet } from '../services/cache.js';

/**
 * Vynalize Wrapped — community-wide recap of the year.
 * Aggregates only; computed from song_plays and cached for an hour.
 */
export const wrappedRouter = Router();

const CACHE_KEY = 'wrapped:v2';
const CACHE_TTL = 60 * 60;

async function build() {
  const pool = getPool();
  if (!pool) return null;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows;

  const [totals] = await q(`
    SELECT COUNT(*)::int AS plays,
           COUNT(DISTINCT (title, artist))::int AS songs,
           COUNT(DISTINCT artist)::int AS artists,
           COUNT(DISTINCT country)::int AS countries,
           MIN(played_at) AS since
    FROM song_plays`);

  const [first] = await q(`
    SELECT title, artist, album_art_url AS "albumArtUrl", played_at AS "playedAt"
    FROM song_plays ORDER BY played_at ASC LIMIT 1`);

  const topSongs = await q(`
    SELECT title, artist, MAX(album_art_url) AS "albumArtUrl", COUNT(*)::int AS plays,
           COUNT(DISTINCT country)::int AS countries
    FROM song_plays GROUP BY title, artist
    ORDER BY plays DESC, MAX(played_at) DESC LIMIT 5`);

  const topArtists = await q(`
    SELECT artist, MAX(album_art_url) AS "albumArtUrl", COUNT(*)::int AS plays,
           COUNT(DISTINCT title)::int AS songs
    FROM song_plays GROUP BY artist
    ORDER BY plays DESC, MAX(played_at) DESC LIMIT 5`);

  const topGenres = await q(`
    SELECT genre, COUNT(*)::int AS plays
    FROM song_plays WHERE genre IS NOT NULL
    GROUP BY genre ORDER BY plays DESC LIMIT 8`);

  const topCountries = await q(`
    WITH ranked AS (
      SELECT country, title, artist, COUNT(*) AS c,
             ROW_NUMBER() OVER (PARTITION BY country ORDER BY COUNT(*) DESC, MAX(played_at) DESC) AS rn
      FROM song_plays WHERE country IS NOT NULL
      GROUP BY country, title, artist
    ),
    totals AS (
      SELECT country, COUNT(*)::int AS plays
      FROM song_plays WHERE country IS NOT NULL GROUP BY country
    )
    SELECT t.country, t.plays, r.title AS "topTitle", r.artist AS "topArtist"
    FROM totals t JOIN ranked r ON r.country = t.country AND r.rn = 1
    ORDER BY t.plays DESC LIMIT 10`);

  // every country, for the globe
  const countries = await q(`
    SELECT country, COUNT(*)::int AS plays
    FROM song_plays WHERE country IS NOT NULL
    GROUP BY country ORDER BY plays DESC`);

  const months = await q(`
    SELECT TO_CHAR(DATE_TRUNC('month', played_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
           COUNT(*)::int AS plays
    FROM song_plays GROUP BY 1 ORDER BY 1`);

  const heat = await q(`
    SELECT EXTRACT(DOW FROM played_at AT TIME ZONE 'UTC')::int AS dow,
           EXTRACT(HOUR FROM played_at AT TIME ZONE 'UTC')::int AS hour,
           COUNT(*)::int AS plays
    FROM song_plays GROUP BY 1, 2`);

  const [peak] = await q(`
    WITH d AS (
      SELECT (played_at AT TIME ZONE 'UTC')::date AS day, COUNT(*)::int AS plays
      FROM song_plays GROUP BY 1 ORDER BY plays DESC LIMIT 1
    )
    SELECT d.day::text AS day, d.plays,
      (SELECT title FROM song_plays WHERE (played_at AT TIME ZONE 'UTC')::date = d.day
         GROUP BY title, artist ORDER BY COUNT(*) DESC LIMIT 1) AS "topTitle",
      (SELECT artist FROM song_plays WHERE (played_at AT TIME ZONE 'UTC')::date = d.day
         GROUP BY title, artist ORDER BY COUNT(*) DESC LIMIT 1) AS "topArtist"
    FROM d`);

  const traveled = await q(`
    SELECT title, artist, MAX(album_art_url) AS "albumArtUrl",
           COUNT(DISTINCT country)::int AS countries, COUNT(*)::int AS plays
    FROM song_plays WHERE country IS NOT NULL
    GROUP BY title, artist ORDER BY countries DESC, plays DESC LIMIT 3`);

  const [album] = await q(`
    SELECT album, artist, MAX(album_art_url) AS "albumArtUrl", COUNT(*)::int AS plays
    FROM song_plays WHERE album IS NOT NULL
    GROUP BY album, artist ORDER BY plays DESC LIMIT 1`);

  const [loyal] = await q(`
    SELECT COUNT(*)::int AS n FROM (
      SELECT 1 FROM song_plays GROUP BY title, artist HAVING COUNT(*) = 1
    ) x`);

  return {
    generatedAt: new Date().toISOString(),
    totals,
    first,
    topSongs,
    topArtists,
    topGenres,
    topCountries,
    countries,
    months,
    heat,
    peak,
    traveled,
    album,
    oneSpinWonders: loyal?.n ?? 0,
  };
}

wrappedRouter.get('/', async (_req, res) => {
  if (!dbAvailable) {
    res.status(503).json({ error: 'Stats unavailable' });
    return;
  }
  try {
    const cached = await cacheGet(CACHE_KEY);
    if (cached) {
      res.set('Cache-Control', 'public, max-age=300').type('json').send(cached);
      return;
    }
    const data = await build();
    if (!data) {
      res.status(503).json({ error: 'Stats unavailable' });
      return;
    }
    const body = JSON.stringify(data);
    await cacheSet(CACHE_KEY, body, CACHE_TTL);
    res.set('Cache-Control', 'public, max-age=300').type('json').send(body);
  } catch (err) {
    console.error('[wrapped] Query failed:', err);
    res.status(500).json({ error: 'Wrapped query failed' });
  }
});
