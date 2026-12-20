import type { CardSpec } from './shareSpec';

const W = 1080, H = 1920, PAD = 90;
const CREAM = '#f7ecd9';
const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const PIE = ['#ff3df2', '#f2a65a', '#36f1ff', '#e4572e', '#b6ff3d', '#a78bfa', '#ffd23d', '#ff7a90'];

function loadImage(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // keep the canvas exportable
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

function gradientDisc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, '#f2a65a'); g.addColorStop(0.55, '#e4572e'); g.addColorStop(1, '#7a1f3d');
  ctx.fillStyle = g;
}

function drawArt(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, s: number, round: boolean) {
  ctx.save();
  ctx.beginPath();
  if (round) ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2);
  else ctx.roundRect(x, y, s, s, s * 0.12);
  ctx.clip();
  if (img) ctx.drawImage(img, x, y, s, s);
  else { gradientDisc(ctx, x + s / 2, y + s / 2, s / 2); ctx.fillRect(x, y, s, s); }
  ctx.restore();
}

function drawVinyl(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, cx: number, cy: number, r: number, accent: string) {
  ctx.save();
  ctx.shadowColor = accent; ctx.shadowBlur = 80;
  ctx.fillStyle = '#0b0706';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 2;
  for (let rr = r * 0.4; rr < r - 6; rr += 9) { ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke(); }
  ctx.strokeStyle = accent + '55'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  const lr = r * 0.36;
  drawArt(ctx, img, cx - lr, cy - lr, lr * 2, true);
  ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2); ctx.fill();
}

function drawPie(ctx: CanvasRenderingContext2D, slices: { label: string; plays: number }[], cx: number, cy: number, r: number) {
  const total = slices.reduce((s, x) => s + x.plays, 0) || 1;
  let a = -Math.PI / 2;
  slices.forEach((s, i) => {
    const next = a + (s.plays / total) * Math.PI * 2;
    ctx.fillStyle = PIE[i % PIE.length];
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, a, next); ctx.closePath(); ctx.fill();
    a = next;
  });
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2;
  for (let rr = r * 0.3; rr < r; rr += 8) { ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = '#0d0806';
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2); ctx.fill();
  // legend
  ctx.font = `600 34px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  slices.slice(0, 6).forEach((s, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = PAD + col * 440, y = cy + r + 70 + row * 56;
    ctx.fillStyle = PIE[i % PIE.length]; ctx.beginPath(); ctx.arc(x + 14, y, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(247,236,217,0.8)'; ctx.fillText(fit(ctx, s.label, 360), x + 44, y);
  });
}

export async function renderCard(spec: CardSpec): Promise<Blob> {
  try { await document.fonts?.ready; } catch { /* fine */ }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // background
  const bg = ctx.createLinearGradient(0, 0, W * 0.3, H);
  bg.addColorStop(0, spec.bg[0]); bg.addColorStop(0.7, spec.bg[1]);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, 800);
  glow.addColorStop(0, spec.accent + '33'); glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  const heroArt = spec.hero?.type === 'vinyl' ? await loadImage(spec.hero.art) : null;
  const rowArts = await Promise.all((spec.rows ?? []).map((r) => loadImage(r.art)));

  // measure layout first so the block can be centered
  ctx.font = `900 112px ${FONT}`;
  const headLines = wrap(ctx, spec.headline, W - PAD * 2).slice(0, 4);
  const HEAD_LH = 118;
  const rowH = (spec.rows?.length ?? 0) > 3 ? 200 : 240;
  const heroH = spec.hero?.type === 'vinyl' ? 640 : spec.hero?.type === 'pie' ? 640 + 230 : 0;
  const bigIsNum = !!spec.big && /^[\d,.\s]+$/.test(spec.big);
  const bigH = spec.big ? (bigIsNum ? (spec.bigCaption ? 260 : 220) : 120) : 0;
  const total = 50 + 30 + headLines.length * HEAD_LH + (heroH ? heroH + 50 : 0) + (bigH ? bigH + 30 : 0)
    + (spec.rows ? spec.rows.length * rowH + 40 : 0) + (spec.note ? 100 : 0);
  let y = Math.max(160, (H - 160 - total) / 2 + 40);

  // kicker
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = spec.accent; ctx.font = `700 34px ${FONT}`;
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '8px';
  ctx.fillText(spec.kicker.toUpperCase(), PAD, y + 34);
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
  y += 50 + 30;

  // headline
  ctx.fillStyle = CREAM; ctx.font = `900 112px ${FONT}`;
  headLines.forEach((l, i) => ctx.fillText(l, PAD, y + 100 + i * HEAD_LH));
  y += headLines.length * HEAD_LH;

  if (spec.hero?.type === 'vinyl') {
    y += 50; drawVinyl(ctx, heroArt, W / 2, y + 300, 300, spec.accent); y += heroH;
  } else if (spec.hero?.type === 'pie') {
    y += 50; drawPie(ctx, spec.hero.slices, W / 2, y + 300, 300); y += heroH;
  }

  if (spec.big) {
    y += 30;
    const isNumber = /^[\d,.\s]+$/.test(spec.big);
    ctx.fillStyle = spec.accent; ctx.font = `900 ${isNumber ? 200 : 72}px ${FONT}`;
    ctx.shadowColor = spec.accent; ctx.shadowBlur = isNumber ? 50 : 0;
    ctx.fillText(fit(ctx, spec.big, W - PAD * 2), PAD, y + (isNumber ? 170 : 70));
    ctx.shadowBlur = 0;
    if (spec.bigCaption) { ctx.fillStyle = 'rgba(247,236,217,0.6)'; ctx.font = `500 44px ${FONT}`; ctx.fillText(spec.bigCaption, PAD, y + 235); }
    y += bigH;
  }

  if (spec.rows) {
    y += 40;
    spec.rows.forEach((r, i) => {
      const ry = y + i * rowH;
      const hasArt = r.art !== undefined;
      const artS = rowH - 40;
      let x = PAD;
      ctx.fillStyle = 'rgba(247,236,217,0.05)';
      ctx.beginPath(); ctx.roundRect(PAD - 20, ry, W - PAD * 2 + 40, rowH - 20, 32); ctx.fill();
      x += 4;
      if (r.rank) { ctx.fillStyle = spec.accent; ctx.font = `900 64px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(r.rank, x + 32, ry + rowH / 2 + 22); ctx.textAlign = 'left'; x += 84; }
      if (hasArt) { drawArt(ctx, rowArts[i], x, ry + 20, artS - 40, !!r.round); x += artS - 40 + 32; }
      ctx.font = `500 38px ${FONT}`;
      const rightW = r.right ? ctx.measureText(r.right).width + 20 : 0;
      const textW = W - PAD - x - rightW - 10;
      ctx.fillStyle = CREAM; ctx.font = `700 ${r.sub ? 52 : 58}px ${FONT}`;
      ctx.fillText(fit(ctx, r.title, textW), x, ry + (r.sub ? rowH / 2 - 8 : rowH / 2 + 14));
      if (r.sub) { ctx.fillStyle = 'rgba(247,236,217,0.6)'; ctx.font = `500 40px ${FONT}`; ctx.fillText(fit(ctx, r.sub, textW), x, ry + rowH / 2 + 46); }
      if (r.right) { ctx.fillStyle = 'rgba(247,236,217,0.55)'; ctx.font = `500 38px ${FONT}`; ctx.textAlign = 'right'; ctx.fillText(r.right, W - PAD, ry + rowH / 2 + 12); ctx.textAlign = 'left'; }
    });
    y += spec.rows.length * rowH;
  }

  if (spec.note) {
    ctx.fillStyle = 'rgba(247,236,217,0.75)'; ctx.font = `500 42px ${FONT}`;
    wrap(ctx, spec.note, W - PAD * 2).slice(0, 2).forEach((l, i) => ctx.fillText(l, PAD, y + 70 + i * 54));
  }

  // footer / brand
  ctx.fillStyle = spec.accent; ctx.font = `800 40px ${FONT}`; ctx.textAlign = 'left';
  ctx.fillText('VYNALIZE WRAPPED', PAD, H - 110);
  ctx.fillStyle = 'rgba(247,236,217,0.5)'; ctx.font = `500 34px ${FONT}`;
  ctx.fillText('Year one · 2026 · vynalize.com/wrapped', PAD, H - 62);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}

/** Share via the native sheet when it supports files; otherwise download the PNG. */
export async function shareCard(spec: CardSpec, name: string): Promise<'shared' | 'downloaded'> {
  const blob = await renderCard(spec);
  const file = new File([blob], `vynalize-wrapped-${name}.png`, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: 'Vynalize Wrapped', text: 'Vynalize Wrapped — year one 🎶 vynalize.com/wrapped' });
      return 'shared';
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'shared'; // user closed the sheet
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}
