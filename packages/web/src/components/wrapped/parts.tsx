import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

export const fmt = (n: number) => n.toLocaleString('en-US');

const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl
  ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

export function countryName(code: string): string {
  try { return regionNames?.of(code) ?? code; } catch { return code; }
}

export function flag(code: string): string {
  if (!/^[A-Za-z]{2}$/.test(code)) return '🌐';
  return String.fromCodePoint(...code.toUpperCase().split('').map((c) => 127397 + c.charCodeAt(0)));
}

export function longDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
}

export function useCountUp(target: number, ms = 1600, delay = 300): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now: number) => {
      const p = Math.min(Math.max((now - t0) / ms, 0), 1);
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, delay]);
  return v;
}

/** Staggered rise-in wrapper. */
export function Rise({ i = 0, children, className = '', style }: {
  i?: number; children: ReactNode; className?: string; style?: CSSProperties;
}) {
  return (
    <div className={`wr-rise ${className}`} style={{ animationDelay: `${i * 140}ms`, ...style }}>
      {children}
    </div>
  );
}

/** Album art, or a warm gradient disc when there's none. */
export function Art({ src, size, round = false, className = '' }: {
  src: string | null; size: number | string; round?: boolean; className?: string;
}) {
  const [bad, setBad] = useState(false);
  const base: CSSProperties = { width: size, height: size, borderRadius: round ? '50%' : 10 };
  if (!src || bad) {
    return (
      <div className={className} style={{ ...base, background: 'linear-gradient(135deg,#f2a65a,#e4572e 55%,#7a1f3d)' }} />
    );
  }
  return <img src={src} alt="" onError={() => setBad(true)} className={`object-cover ${className}`} style={base} />;
}

/** A spinning record with the album art as its label. */
export function Vinyl({ art, size = 280, spin = true, accent = '#ff3df2' }: {
  art: string | null; size?: number; spin?: boolean; accent?: string;
}) {
  const label = size * 0.36;
  return (
    <div className="relative" style={{ width: size, height: size, filter: `drop-shadow(0 0 28px ${accent}55)` }}>
      <div
        className={`absolute inset-0 rounded-full ${spin ? 'wr-spin' : ''}`}
        style={{
          background:
            'repeating-radial-gradient(circle at center, #0b0706 0 2px, #1a100c 2px 3px),' +
            'conic-gradient(from 30deg, transparent 0 20%, rgba(255,255,255,.10) 25%, transparent 32% 70%, rgba(255,255,255,.08) 76%, transparent 82%)',
          backgroundBlendMode: 'screen',
          boxShadow: `inset 0 0 0 2px #2a1a14, 0 0 0 3px ${accent}33`,
        }}
      >
        <div className="absolute rounded-full overflow-hidden" style={{ inset: (size - label) / 2 }}>
          <Art src={art} size={label} round />
        </div>
        <div className="absolute rounded-full bg-black" style={{ width: 10, height: 10, top: size / 2 - 5, left: size / 2 - 5 }} />
      </div>
    </div>
  );
}

export function Kicker({ children, color }: { children: ReactNode; color: string }) {
  return (
    <div className="uppercase tracking-[0.3em] text-[11px] font-semibold mb-3" style={{ color }}>
      {children}
    </div>
  );
}

export function Big({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={`font-black leading-[0.95] tracking-tight text-[#f7ecd9] ${className}`} style={{ fontSize: 'clamp(2.2rem, 9vw, 3.6rem)' }}>
      {children}
    </h2>
  );
}
