import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Layout } from './formations';

const FAT = '"Bagel Fat One", Inter, sans-serif';
let pen: CanvasRenderingContext2D | null = null;
/** Width of `s` in ems of the display face. */
export function ems(s: string): number {
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return s.length * 0.56;
  pen.font = `100px ${FAT}`; return pen.measureText(s).width / 100 - s.length * 0.012;
}
/** Break text into at most `max` lines at the largest size up to `fs` that fits `width`. */
export function fitText(text: string, width: number, fs: number, max = 3): { lines: string[]; size: number } {
  const words = text.split(/[ \n]+/).filter(Boolean);
  const wrap = (limit: number) => {
    const lines: string[] = []; let cur = '';
    for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (cur && ems(t) > limit) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur); return lines;
  };
  for (let size = fs; size > 8; size *= 0.95) {
    let lines = wrap(width / size);
    if (lines.length > max || lines.some((l) => ems(l) * size > width)) continue;
    // even the lines out, so no word is left alone at the end
    for (let k = 0.96; k > 0.5; k -= 0.04) { const t = wrap((width / size) * k); if (t.length > lines.length || t.some((l) => ems(l) * size > width)) break; lines = t; }
    return { lines, size };
  }
  return { lines: [text], size: 8 };
}
/** Size at which all the given lines fit. */
export const fitLines = (lines: string[], width: number, fs: number) => Math.min(fs, ...lines.map((l) => width / Math.max(0.1, ems(l))));

const v = (o: Record<string, number>) => o as unknown as CSSProperties;

/** Headline lines that slide up from behind their own baseline, one after another. */
export function Lines({ lines, size, at = 0, step = 0.09, className = '', style }: { lines: string[]; size: number; at?: number; step?: number; className?: string; style?: CSSProperties }) {
  return (
    <div className={`wf-fat ${className}`} style={{ fontSize: size, ...style }}>
      {lines.map((l, i) => <span key={l + i} className="wf-line" style={v({ '--in': at + i * step })}><span>{l}</span></span>)}
    </div>
  );
}
export function Fade({ at = 0, children, className = '', style }: { at?: number; children: ReactNode; className?: string; style?: CSSProperties }) {
  return <div className={`wf-fade ${className}`} style={{ ...v({ '--in': at }), ...style }}>{children}</div>;
}
export function Pop({ at = 0, children, className = '', style }: { at?: number; children?: ReactNode; className?: string; style?: CSSProperties }) {
  return <div className={`wf-pop ${className}`} style={{ ...v({ '--in': at }), ...style }}>{children}</div>;
}

/** A beat of the scene: its children leave at `off`. Blocks share one spot, so type replaces type. */
export function Beat({ off, L, children, className = '', at: _at }: { off?: number; at?: number; L: Layout; children: ReactNode; className?: string }) {
  const pos: CSSProperties = L.wide
    ? { left: L.type.left, width: L.type.width, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }
    : { left: L.type.left, width: L.type.width, top: L.type.top };
  return <div className={`absolute ${off !== undefined ? 'wf-out' : ''} ${className}`} style={{ ...(off !== undefined ? v({ '--off': off }) : {}), ...pos }}>{children}</div>;
}

export const FrameContext = createContext<Set<(t: number) => void>>(new Set());
/** Run on every painted frame with the scene-local time. */
export function useFrame(fn: (t: number) => void) {
  const set = useContext(FrameContext), ref = useRef(fn); ref.current = fn;
  useEffect(() => { const f = (t: number) => ref.current(t); set.add(f); return () => { set.delete(f); }; }, [set]);
}
/** A number that spins up like a mileage counter. */
export function Count({ to, at, dur = 1.1 }: { to: number; at: number; dur?: number }) {
  const el = useRef<HTMLSpanElement>(null);
  useFrame((t) => {
    const p = Math.min(Math.max((t - at) / dur, 0), 1), n = p >= 1 ? to : Math.round(to * (1 - Math.pow(1 - p, 4)));
    if (el.current) el.current.textContent = n.toLocaleString('en-US');
  });
  return <span ref={el} style={{ fontVariantNumeric: 'tabular-nums' }}>{to.toLocaleString('en-US')}</span>;
}

/** Album art, or a warm stand-in when there's none. */
export function Art({ src, size, round = false, style }: { src: string | null; size: number; round?: boolean; style?: CSSProperties }) {
  const [bad, setBad] = useState(false);
  const base: CSSProperties = { width: size, height: size, borderRadius: round ? '50%' : size * 0.04, display: 'block', maxWidth: 'none', ...style };
  const blank = 'conic-gradient(from 20deg,#ffb21a 0 12.5%,#f0431f 0 25%,#ffb21a 0 37.5%,#ff4d8d 0 50%,#ffb21a 0 62.5%,#f0431f 0 75%,#ffb21a 0 87.5%,#ff4d8d 0)';
  if (!src || bad) return <div style={{ ...base, background: blank }} />;
  return <img src={src} alt="" draggable={false} onError={() => setBad(true)} style={{ ...base, objectFit: 'cover', background: blank }} />;
}
