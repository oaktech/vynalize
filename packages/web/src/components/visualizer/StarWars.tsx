import { useRef, useEffect, useCallback } from 'react';
import { useStore } from '../../store';
import { getVisDpr, applyGlow, clearGlow, getLowPowerCount, useVisualizerLoop, audioRef } from '../../utils/perfConfig';

// ── Constants ─────────────────────────────────────────────────

const CRAWL_YELLOW = '#FFE81F';
const CRAWL_YELLOW_RGB = '255, 232, 31';

// Perspective focal length in world units — higher = flatter convergence
// (also tightens vertical gaps between lines, since less of the crawl's
// height range is spent on the steep near-camera falloff)
const FOCAL = 460;

// Where the vanishing point sits as a fraction of canvas height
const VANISH_FRAC = 0.18;
// Crawl text enters from slightly below the canvas bottom
const BOTTOM_FRAC = 1.04;

// Max text block width (logical) as fraction of canvas width, at scale = 1
const MAX_WIDTH_FRAC = 0.62;

// Logical font size at full scale (scale = 1, bottom of crawl)
const BASE_FONT_SIZE = 54;
const CRAWL_FONT = '"Oswald", "Arial Narrow", Arial, sans-serif';

// Converts ms elapsed since a lyric fired into world-Z units.
// 1000ms ago → worldZ ≈ 55 → line is well up the crawl.
const WORLD_SCALE = 0.055;

// Clamp range (world units) for the gap between a line and its neighbor,
// derived from their real lyric-timestamp gap. Real LRC timing is driven
// by vocal phrasing, not by how far apart Star Wars crawl lines should
// look — without this, two lines 300ms apart would collide, and an
// instrumental break would leave one line stranded with a huge empty gap
// before the next. Only the *current* (bottom, bright) line ever tracks
// real elapsed time exactly; neighbors are chained off it with this clamp.
const MIN_GAP_WORLD = 45;
const MAX_GAP_WORLD = 200;

// How long the static title card holds before the idle (no-lyrics-yet)
// crawl starts scrolling — gives it the film's "fade in, hold, then
// scroll" beat instead of cutting straight into motion. Only applies to
// the idle title/artist crawl: the real lyric-synced crawl always tracks
// true audio position and can't be delayed without desyncing.
const INTRO_HOLD_MS = 2600;
const INTRO_FADE_MS = 500;

const STAR_COUNT_FULL = 200;
const STAR_COUNT_LOW = 80;

interface Star {
  originX: number;
  originY: number;
  r: number;
  baseAlpha: number;
  phase: number;
  speed: number;
  driftX: number;
  driftY: number;
}

// ── Perspective projection ────────────────────────────────────
//
// Maps a lyric's elapsed-time distance to screen coordinates.
// worldZ = how long ago (in world units) this lyric became active —
// small = just arrived at the bottom, large = receding toward the horizon.
//
// Tune FOCAL to change drama: lower = more aggressive convergence.
function projectCrawlLine(
  worldZ: number,
  vanishY: number,
  bottomY: number,
): { screenY: number; scale: number } | null {
  if (worldZ < 0) return null;
  const scale = FOCAL / (worldZ + FOCAL);
  // scale=1 (worldZ≈0) → screenY=bottomY (just entered from bottom)
  // scale→0 (worldZ large) → screenY→vanishY (receding toward horizon)
  const screenY = vanishY + scale * (bottomY - vanishY);
  return { screenY, scale };
}

// ── Component ─────────────────────────────────────────────────

export default function StarWars({ accentColor: _accentColor }: { accentColor: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stars = useRef<Star[]>([]);
  const starsReady = useRef(false);
  const beatPulse = useRef(0);
  const prevBeat = useRef(false);
  // Self-driven clock for the idle crawl (title/artist), used when there
  // are no timed lyrics to follow — keeps the crawl moving instead of
  // sitting frozen on the title.
  const idleClockStart = useRef<number | null>(null);

  // Resize canvas to physical pixels
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      canvas.width = canvas.clientWidth * getVisDpr();
      canvas.height = canvas.clientHeight * getVisDpr();
      starsReady.current = false;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  const draw = useCallback((ctx: CanvasRenderingContext2D, width: number, height: number) => {
    const dpr = getVisDpr();
    const features = audioRef.features;
    const timeSec = performance.now() / 1000;

    // Beat detection — one-frame pulse decaying at ~87% per frame
    if (audioRef.isBeat && !prevBeat.current) beatPulse.current = 1;
    prevBeat.current = audioRef.isBeat;
    beatPulse.current *= 0.87;

    const vanishY = height * VANISH_FRAC;
    const bottomY = height * BOTTOM_FRAC;
    const cx = width / 2;

    // ── Lazy-init star field ────────────────────────────────
    const starCount = getLowPowerCount(STAR_COUNT_FULL, STAR_COUNT_LOW);
    if (!starsReady.current) {
      stars.current = Array.from({ length: starCount }, () => {
        const angle = Math.random() * Math.PI * 2;
        // Bigger (nearer) stars drift faster — cheap parallax.
        const driftSpeed = (Math.random() * 8 + 4) * dpr;
        return {
          originX: Math.random() * width,
          originY: Math.random() * height,
          r: (Math.random() * 1.5 + 0.3) * dpr,
          baseAlpha: Math.random() * 0.55 + 0.2,
          phase: Math.random() * Math.PI * 2,
          speed: Math.random() * 1.8 + 0.5,
          driftX: Math.cos(angle) * driftSpeed,
          driftY: Math.sin(angle) * driftSpeed,
        };
      });
      starsReady.current = true;
    }

    // ── Background ──────────────────────────────────────────
    ctx.fillStyle = '#00000A';
    ctx.fillRect(0, 0, width, height);

    // ── Stars ───────────────────────────────────────────────
    // Position is a pure function of absolute time (origin + drift·t, wrapped)
    // rather than mutated state — frame-rate independent, no accumulation drift.
    for (const star of stars.current) {
      const twinkle = 0.5 + 0.5 * Math.sin(timeSec * star.speed + star.phase);
      const alpha = Math.min(1, star.baseAlpha + twinkle * 0.22 + beatPulse.current * 0.3);
      const r = star.r * (1 + beatPulse.current * 0.45);
      const x = ((star.originX + star.driftX * timeSec) % width + width) % width;
      const y = ((star.originY + star.driftY * timeSec) % height + height) % height;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 245, ${alpha})`;
      ctx.fill();
    }

    // ── Fetch live position ─────────────────────────────────
    const state = useStore.getState();
    const { lyrics, position, currentSong } = state;
    const hasLyrics = lyrics.length > 0;

    // When there are no timed lyrics yet, still crawl — loop the title
    // (and artist) through the same perspective scroll on a self-driven
    // clock, so the screen never just sits on a frozen title.
    let crawlLines: { timeMs: number; text: string }[];
    let posMs: number;
    let introAlpha = 0; // >0 while the static title card is holding/fading

    if (hasLyrics) {
      crawlLines = lyrics;
      posMs = position.startedAt
        ? performance.now() - position.startedAt + position.offsetMs
        : 0;
      idleClockStart.current = null;
    } else if (currentSong) {
      crawlLines = currentSong.artist
        ? [
            { timeMs: 0, text: currentSong.title },
            { timeMs: 4000, text: `BY ${currentSong.artist}` },
          ]
        : [{ timeMs: 0, text: currentSong.title }];
      // Pause after the last line fully recedes (worldZ cap ≈ 54.5s past
      // its timeMs) before looping back to the start.
      const loopPeriodMs = crawlLines[crawlLines.length - 1].timeMs + 60000;
      if (idleClockStart.current === null) idleClockStart.current = performance.now();
      const idleElapsed = performance.now() - idleClockStart.current;

      if (idleElapsed < INTRO_HOLD_MS) {
        // Fade in, hold, fade out — then hand off to the crawl at posMs=0
        // so the first line is just arriving as the card disappears.
        introAlpha = idleElapsed < INTRO_FADE_MS
          ? idleElapsed / INTRO_FADE_MS
          : Math.min(1, (INTRO_HOLD_MS - idleElapsed) / INTRO_FADE_MS);
      }
      posMs = Math.max(0, idleElapsed - INTRO_HOLD_MS) % loopPeriodMs;
    } else {
      crawlLines = [];
      posMs = 0;
    }

    // ── Intro title card ─────────────────────────────────────
    // Held before the idle crawl starts moving — see INTRO_HOLD_MS.
    if (introAlpha > 0 && currentSong) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const titleY = height * 0.46;

      const titleSize = BASE_FONT_SIZE * 0.72 * dpr;
      ctx.font = `700 ${titleSize}px ${CRAWL_FONT}`;
      applyGlow(ctx, 14 * dpr, CRAWL_YELLOW);
      ctx.fillStyle = `rgba(255, 248, 200, ${introAlpha})`;
      ctx.fillText(currentSong.title.toUpperCase(), cx, titleY, width * 0.8);

      if (currentSong.artist) {
        const artistSize = BASE_FONT_SIZE * 0.34 * dpr;
        ctx.font = `600 ${artistSize}px ${CRAWL_FONT}`;
        clearGlow(ctx);
        ctx.fillStyle = `rgba(${CRAWL_YELLOW_RGB}, ${introAlpha * 0.8})`;
        ctx.fillText(currentSong.artist.toUpperCase(), cx, titleY + titleSize * 1.1, width * 0.7);
      }
      clearGlow(ctx);
      ctx.restore();
    } else {
      // ── Crawl text ──────────────────────────────────────────
      ctx.save();
      // Clip to crawl area — text disappears above vanishing point
      ctx.beginPath();
      ctx.rect(0, vanishY, width, height - vanishY);
      ctx.clip();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Current line: last one whose timeMs has passed
      let currentIdx = -1;
      for (let i = 0; i < crawlLines.length; i++) {
        if (crawlLines[i].timeMs <= posMs) currentIdx = i;
        else break;
      }

      // worldZ for every other line is chained off the current line using
      // its real timestamp gap to its neighbor, clamped — see
      // MIN_GAP_WORLD/MAX_GAP_WORLD. The current line alone tracks real
      // elapsed time exactly, so sync is never affected.
      const renderLines: { idx: number; worldZ: number }[] = [];
      if (currentIdx >= 0) {
        const worldZCurrent = (posMs - crawlLines[currentIdx].timeMs) * WORLD_SCALE;
        renderLines.push({ idx: currentIdx, worldZ: worldZCurrent });

        let accWorldZ = worldZCurrent;
        for (let i = currentIdx - 1; i >= 0; i--) {
          const gapMs = crawlLines[i + 1].timeMs - crawlLines[i].timeMs;
          const gapWorld = Math.min(MAX_GAP_WORLD, Math.max(MIN_GAP_WORLD, gapMs * WORLD_SCALE));
          accWorldZ += gapWorld;
          if (accWorldZ > 3000) break;
          renderLines.push({ idx: i, worldZ: accWorldZ });
        }

        accWorldZ = worldZCurrent;
        for (let i = currentIdx + 1; i < crawlLines.length; i++) {
          const gapMs = crawlLines[i].timeMs - crawlLines[i - 1].timeMs;
          const gapWorld = Math.min(MAX_GAP_WORLD, Math.max(MIN_GAP_WORLD, gapMs * WORLD_SCALE));
          accWorldZ -= gapWorld;
          if (accWorldZ < -100) break; // only gets more negative from here
          renderLines.push({ idx: i, worldZ: accWorldZ });
        }
      }

      // Draw far-to-near so a nearer (larger) line never gets occluded.
      renderLines.sort((a, b) => b.worldZ - a.worldZ);

      for (const { idx, worldZ } of renderLines) {
        if (worldZ < 0) continue;    // not yet arrived
        if (worldZ > 3000) continue; // too far past, nearly invisible

        const proj = projectCrawlLine(worldZ, vanishY, bottomY);
        if (!proj) continue;

        const { screenY, scale } = proj;
        if (screenY < vanishY || screenY > bottomY + 10) continue;

        const fontSize = Math.max(3 * dpr, BASE_FONT_SIZE * scale * dpr);
        ctx.font = `bold ${fontSize}px ${CRAWL_FONT}`;

        // Fade distant lines — full brightness when scale ≥ 0.45
        const distanceFade = Math.min(1, scale / 0.45);
        const isCurrent = idx === currentIdx;
        const maxLineWidth = width * MAX_WIDTH_FRAC * scale;

        if (isCurrent) {
          applyGlow(ctx, (10 + beatPulse.current * 8) * scale * dpr, CRAWL_YELLOW);
          ctx.fillStyle = `rgba(255, 248, 200, ${Math.min(1, distanceFade * 1.05)})`;
        } else {
          clearGlow(ctx);
          ctx.fillStyle = `rgba(${CRAWL_YELLOW_RGB}, ${distanceFade * 0.85})`;
        }

        ctx.fillText(crawlLines[idx].text.toUpperCase(), cx, screenY, maxLineWidth);
      }

      clearGlow(ctx);
      ctx.restore();
    }

    // ── Horizon fade — softens the vanishing point edge ─────
    const fadeGrad = ctx.createLinearGradient(0, vanishY - 2 * dpr, 0, vanishY + 40 * dpr);
    fadeGrad.addColorStop(0, '#00000A');
    fadeGrad.addColorStop(1, 'rgba(0,0,10,0)');
    ctx.fillStyle = fadeGrad;
    ctx.fillRect(0, vanishY - 2 * dpr, width, 42 * dpr);

    // Suppress unused-var warning — accentColor reserved for future theming
    void features;
  }, []);

  useVisualizerLoop(canvasRef, draw, [draw]);

  return <canvas ref={canvasRef} className="w-full h-full" />;
}
