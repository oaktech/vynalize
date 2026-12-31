/** Share cards are frames of the film: the same dots, laid out for a 9:16 story, with the scene's headline. */
import type { WrappedData } from './types';
import { BAR, CREAM, INK, PAPER, SCENES, SONG_PAPER, start, type SceneId } from './timeline';
import { Dots } from './dots';
import { GENRE_INK, buildFormations, landFormation, lanes, layoutFor, yearGrid, type Layout } from './formations';
import { DAYS, cleanTitle, clockFacts, fmt, hourName, longDate, loudestMonth, monthName, race } from './facts';
import { ems, fitLines, fitText } from './type';

export interface Card { form: string; at: number; bg: string; fg: string; headline: string; sub: string; center?: boolean }

export function cardFor(id: SceneId, d: WrappedData, offset: number, zone: string): Card {
  const s = SCENES.find((x) => x.id === id)!, base = { bg: s.bg, fg: s.fg }, t = start(id);
  switch (id) {
    case 'one': return { ...base, form: 'one', at: t + 3, headline: 'It started\nwith one.', sub: `${cleanTitle(d.first.title)} by ${d.first.artist}, the first song Vynalize ever heard, on ${longDate(d.first.playedAt)}.` };
    case 'count': return { ...base, form: 'count', at: t + 3, center: true, headline: fmt(d.totals.plays), sub: 'songs played this year. Every dot is one of them.' };
    case 'year': { const m = loudestMonth(d); return { ...base, form: 'year', at: t + 5, headline: `${monthName(m.month)}\nwas the loudest.`, sub: `${fmt(m.plays)} songs. The biggest day was ${longDate(d.peak.day)}, with ${fmt(d.peak.plays)}.` }; }
    case 'clock': { const { best } = clockFacts(d, offset); return { ...base, form: 'clock', at: t + 5, headline: `It gets loudest\n${DAYS[best.dow]},\n${hourName(best.hour)}.`, sub: zone }; }
    case 'world': return { ...base, form: 'world', at: t + BAR * 2.4, headline: `Heard in\n${fmt(d.totals.countries)} countries.`, sub: '' };
    case 'genres': return { ...base, form: 'genres', at: t + 6, headline: `${d.topGenres[0]?.genre ?? 'Everything'} led the way.`, sub: '' };
    case 'artists': { const r = race(d); return { ...base, form: 'win', at: t + BAR * 5, headline: r.close ? `${r.winner.artist},\nby ${fmt(r.gap)} songs.` : `${r.winner.artist}\ntook the crown.`, sub: '' }; }
    case 'songs': return { bg: SONG_PAPER[0].bg, fg: SONG_PAPER[0].fg, form: 'song5', at: t + 1, headline: 'The top five.', sub: '' };
    case 'top': { const x = d.topSongs[0]; return { ...base, form: 'top', at: t + 5, headline: cleanTitle(x?.title ?? ''), sub: `${x?.artist}. The song of the year, played ${fmt(x?.plays ?? 0)} times.` }; }
    case 'once': return { ...base, form: 'once', at: t + 5, headline: `${fmt(d.oneSpinWonders)} songs were played exactly once.`, sub: '' };
    default: return { ...base, form: 'face', at: t + BAR * 2 - 0.3, headline: 'That was\nSide A.', sub: `${fmt(d.totals.plays)} songs, ${fmt(d.totals.countries)} countries, one year.` };
  }
}

export function loadImage(src: string | null | undefined, cors = true): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = src; });
}

const SANS = 'Inter, system-ui, sans-serif', FAT = '"Bagel Fat One", Inter, sans-serif';
export async function renderCard(id: SceneId, d: WrappedData, offset: number, zone: string, art: { top: HTMLImageElement | null; logo: HTMLImageElement | null }): Promise<Blob> {
  const W = 360, H = 640, S = 3, L: Layout = layoutFor(W, H), card = cardFor(id, d, offset, zone), forms = buildFormations(d, L, art, offset);
  const c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const g = c.getContext('2d')!; g.scale(S, S);
  g.fillStyle = card.bg; g.fillRect(0, 0, W, H); g.fillStyle = card.fg; g.textBaseline = 'alphabetic';
  if (id === 'world') { g.fillStyle = '#2338c4'; g.beginPath(); g.arc(W / 2 + L.cx, H / 2 + L.cy, L.R * 0.97, 0, 7); g.fill(); g.fillStyle = card.fg; }

  const disc = async (src: string | null, r: number) => { // same off-centre crop as the film
    const img = await loadImage(src); g.save(); g.beginPath(); g.arc(W / 2 + L.cx, H / 2 + L.cy, r, 0, 7); g.clip();
    if (img) g.drawImage(img, W / 2 + L.cx - r, H / 2 + L.cy - r * 1.12, r * 2.8, r * 2.8); else { g.fillStyle = PAPER.tomato; g.fillRect(0, 0, W, H); } g.restore();
  };
  if (id === 'one') await disc(d.first.albumArtUrl, L.R * 0.8);

  if (id !== 'songs') {
    const gc = document.createElement('canvas'), dots = new Dots(gc, true); dots.resize(W, H, S); dots.clear();
    const f = forms.get(card.form), still = { flight: 0.01, spread: 0, arc: 0, elapsed: 1 };
    if (id === 'world') { const land = landFormation(L, f); dots.draw({ from: land, to: land, ...still }, card.at, 0); }
    dots.draw({ from: f, to: f, ...still }, card.at, 0.15); g.drawImage(gc, 0, 0, W, H); dots.dispose();
  }

  const x = L.type.left, sub = (y: number, center = false) => {
    g.font = `500 17px ${SANS}`; const words = card.sub.split(' '); let line = '', yy = y; const flush = () => { g.textAlign = center ? 'center' : 'left'; g.fillText(line, center ? W / 2 : x, yy); yy += 23; };
    for (const w of words) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > (center ? 260 : L.type.width)) { flush(); line = w; } else line = t; } if (line) flush(); return yy;
  };
  if (card.center) {
    const size = Math.min(130, (W * 0.88) / ems(card.headline)); g.font = `${size}px ${FAT}`; g.textAlign = 'center'; g.fillText(card.headline, W / 2, H / 2 + size * 0.2); sub(H / 2 + size * 0.62, true);
  } else {
    const set = card.headline.split('\n'), f = set.length > 1 ? { lines: set, size: fitLines(set, L.type.width, L.fs) } : fitText(card.headline, L.type.width, L.fs, 4); g.font = `${f.size}px ${FAT}`; g.textAlign = 'left';
    f.lines.forEach((l, i) => g.fillText(l, x, 62 + f.size * (0.8 + i * 0.96))); let y = 62 + f.size * (0.8 + (f.lines.length - 1) * 0.96) + 34;
    if (card.sub) y = sub(y);
    if (id === 'genres') d.topGenres.slice(0, 4).forEach((q, i) => { const gx = x + (i % 2) * 160, gy = y + Math.floor(i / 2) * 21; g.fillStyle = GENRE_INK[i]; g.beginPath(); g.arc(gx + 6, gy - 5, 6, 0, 7); g.fill(); g.fillStyle = card.fg; g.font = `600 14px ${SANS}`; g.fillText(q.genre, gx + 18, gy); });
    if (id === 'year') { const yg = yearGrid(d, L); g.font = `600 10px ${SANS}`; g.textAlign = 'center'; d.months.forEach((m, k) => g.fillText(monthName(m.month, 'short')[0], W / 2 + yg.x0 + k * yg.pitch + yg.cw / 2, H / 2 + yg.base + 14)); }
    if (id === 'artists') { const q = lanes(d, L); g.textAlign = 'left'; d.topArtists.slice(0, q.n).forEach((a, k) => { g.font = `700 14px ${SANS}`; const ay = H / 2 + q.top + k * q.gap + q.gap * 0.36 - 5; g.fillText(a.artist, W / 2 + q.x0, ay); const aw = g.measureText(a.artist).width; g.font = `600 13px ${SANS}`; g.globalAlpha = 0.7; g.fillText(fmt(a.plays), W / 2 + q.x0 + aw + 8, ay); g.globalAlpha = 1; }); }
    if (id === 'songs') {
      const arts = await Promise.all(d.topSongs.map((s) => loadImage(s.albumArtUrl)));
      d.topSongs.slice(0, 5).forEach((s, i) => {
        const sy = 150 + i * 84; g.fillStyle = PAPER.marigold; g.font = `40px ${FAT}`; g.textAlign = 'left'; g.fillText(String(i + 1), x, sy + 47);
        const a = arts[i]; if (a) g.drawImage(a, x + 36, sy, 66, 66); else { g.fillStyle = PAPER.tomato; g.fillRect(x + 36, sy, 66, 66); }
        g.fillStyle = card.fg; const t = fitText(cleanTitle(s.title), 200, 21, 2); g.font = `${t.size}px ${FAT}`; const y0 = sy + (t.lines.length > 1 ? 20 : 30); t.lines.forEach((l, k) => g.fillText(l, x + 114, y0 + k * t.size));
        g.font = `500 13px ${SANS}`; g.fillText(`${s.artist}, ${fmt(s.plays)} plays`, x + 114, y0 + t.lines.length * t.size);
      });
    }
  }
  // sign-off, on a tab of paper so it reads over any scene
  g.font = `15px ${FAT}`; const tag = 'Vynalize Wrapped 2026', url = 'vynalize.com/wrapped', tw = g.measureText(tag).width; g.font = `600 11px ${SANS}`; const uw = g.measureText(url).width, pw = tw + uw + 44;
  const dark = card.bg === INK || card.bg === PAPER.night || card.bg === PAPER.teal; g.fillStyle = dark ? CREAM : INK; g.beginPath(); g.roundRect((W - pw) / 2, H - 50, pw, 32, 16); g.fill();
  g.fillStyle = dark ? INK : CREAM; g.textAlign = 'left'; g.font = `15px ${FAT}`; g.fillText(tag, (W - pw) / 2 + 16, H - 29); g.font = `600 11px ${SANS}`; g.fillText(url, (W - pw) / 2 + 28 + tw, H - 30);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('toBlob failed'))), 'image/png'));
}

/** Share via the native sheet when it takes files; otherwise download the PNG. */
export async function share(blob: Blob, name: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], `vynalize-wrapped-${name}.png`, { type: 'image/png' }), nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title: 'Vynalize Wrapped', text: 'vynalize.com/wrapped' }); return 'shared'; } catch (e) { if ((e as DOMException).name === 'AbortError') return 'shared'; }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}
