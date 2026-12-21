import type { ReactNode } from 'react';
import type { WrappedData } from './types';
import type { VisualizerMode } from '../../types';
import { Art, Big, Kicker, Rise, Vinyl, countryName, flag, fmt, longDate, useCountUp } from './parts';

export interface Slide {
  id: string;
  bg: string;       // CSS background
  accent: string;   // neon accent
  viz: VisualizerMode; // real visualizer playing behind the slide
  vizOpacity?: number; // dim it where text is dense (default 0.6)
  energy: number;      // soundtrack layers 0-4 (see score.ts)
  vizShift?: number;   // nudge the backdrop up (% of height) to make room for text
  align?: 'end';       // bottom-align the text so a centered visual (the logo) stays clear
  crash?: boolean;     // cymbal crash as the slide lands
  render: (d: WrappedData) => ReactNode;
}

const CREAM = '#f7ecd9';
const dim = 'text-[#f7ecd9]/60';

function Stat({ value, label, accent, i }: { value: number; label: string; accent: string; i: number }) {
  const v = useCountUp(value, 1500, 400 + i * 250);
  return (
    <Rise i={i + 2} className="flex items-baseline gap-3">
      <span className="font-black tabular-nums text-4xl sm:text-5xl" style={{ color: accent }}>{fmt(v)}</span>
      <span className={`${dim} text-sm uppercase tracking-widest`}>{label}</span>
    </Rise>
  );
}

function BigNumber({ d, accent }: { d: WrappedData; accent: string }) {
  const plays = useCountUp(d.totals.plays, 2200, 400);
  return (
    <>
      <Rise><Kicker color={accent}>The needle dropped</Kicker></Rise>
      <Rise i={1}>
        <div className="font-black tabular-nums leading-none" style={{ fontSize: 'clamp(3.5rem, 18vw, 7rem)', color: CREAM, textShadow: `0 0 40px ${accent}88` }}>
          {fmt(plays)}
        </div>
      </Rise>
      <Rise i={2}><p className="text-xl mt-2 mb-8 text-[#f7ecd9]/80">songs spun around the world.</p></Rise>
      <div className="space-y-3">
        <Stat i={1} value={d.totals.songs} label="different songs" accent={accent} />
        <Stat i={2} value={d.totals.artists} label="artists" accent={accent} />
        <Stat i={3} value={d.totals.countries} label="countries" accent={accent} />
      </div>
    </>
  );
}

function Heat({ d, accent }: { d: WrappedData; accent: string }) {
  const max = Math.max(1, ...d.heat.map((h) => h.plays));
  const grid = new Map(d.heat.map((h) => [`${h.dow}-${h.hour}`, h.plays]));
  const days = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  return (
    <div className="grid gap-[2px]" style={{ gridTemplateColumns: 'auto repeat(24, 1fr)' }}>
      {days.map((day, dow) => (
        <div key={dow} className="contents">
          <span className={`${dim} text-[9px] pr-1.5 self-center`}>{day}</span>
          {Array.from({ length: 24 }, (_, h) => {
            const p = (grid.get(`${dow}-${h}`) ?? 0) / max;
            return (
              <div key={h} className="aspect-square rounded-[2px] wr-pop" style={{
                background: accent, opacity: 0.08 + p * 0.92, animationDelay: `${(dow * 24 + h) * 6}ms`,
              }} />
            );
          })}
        </div>
      ))}
    </div>
  );
}

function genreConic(d: WrappedData, colors: string[]) {
  const total = d.topGenres.reduce((s, g) => s + g.plays, 0) || 1;
  let acc = 0;
  return d.topGenres.map((g, i) => {
    const from = (acc / total) * 100; acc += g.plays;
    return `${colors[i % colors.length]} ${from}% ${(acc / total) * 100}%`;
  }).join(', ');
}

const GENRE_COLORS = ['#ff3df2', '#f2a65a', '#36f1ff', '#e4572e', '#b6ff3d', '#a78bfa', '#ffd23d', '#ff7a90'];

export const SLIDES: Slide[] = [
  {
    id: 'intro', accent: '#ff3df2', viz: 'radial', energy: 0,
    bg: 'radial-gradient(ellipse at 50% 30%, #4a1d33 0%, #1a0b10 55%, #0d0806 100%)',
    render: (d) => (
      <div className="flex flex-col items-center text-center">
        <Rise><Vinyl art={d.topSongs[0]?.albumArtUrl ?? null} size={250} accent="#ff3df2" /></Rise>
        <Rise i={2}><Kicker color="#ff3df2">The first spin · 2026</Kicker></Rise>
        <Rise i={3}><Big>Vynalize<br />Wrapped</Big></Rise>
        <Rise i={5}><p className={`${dim} mt-5 max-w-xs`}>One year. Every needle drop. Here's what the world played.</p></Rise>
        <Rise i={7}><p className="mt-8 text-xs uppercase tracking-[0.3em] text-[#f7ecd9]/40 wr-blink">Tap to continue →</p></Rise>
      </div>
    ),
  },
  {
    id: 'numbers', accent: '#36f1ff', viz: 'radial', vizOpacity: 0.4, energy: 1,
    bg: 'linear-gradient(160deg, #2b1608 0%, #120a06 70%)',
    render: (d) => <BigNumber d={d} accent="#36f1ff" />,
  },
  {
    id: 'first', accent: '#f2a65a', viz: 'starrynight', energy: 1,
    bg: 'linear-gradient(170deg, #3b2412 0%, #150d08 75%)',
    render: (d) => (
      <>
        <Rise><Kicker color="#f2a65a">Track 01 · Where it began</Kicker></Rise>
        <Rise i={1}><Big>The very first song Vynalize ever heard was…</Big></Rise>
        <Rise i={4} className="mt-8 flex items-center gap-4 p-4 rounded-2xl bg-[#f7ecd9]/5 border border-[#f7ecd9]/10">
          <Art src={d.first.albumArtUrl} size={84} />
          <div>
            <div className="text-xl font-bold text-[#f7ecd9]">{d.first.title}</div>
            <div className={dim}>{d.first.artist}</div>
            <div className="text-xs mt-1 text-[#f2a65a]">{longDate(d.first.playedAt)}</div>
          </div>
        </Rise>
        <Rise i={6}><p className={`${dim} mt-6 text-sm`}>Every record since started right here.</p></Rise>
      </>
    ),
  },
  {
    id: 'top-songs', accent: '#ff3df2', viz: 'spectrum', vizOpacity: 0.28, energy: 2,
    bg: 'linear-gradient(165deg, #3a1228 0%, #130a0d 75%)',
    render: (d) => {
      const rest = d.topSongs.slice(1, 5);
      return (
        <>
          <Rise><Kicker color="#ff3df2">Top songs · the countdown</Kicker></Rise>
          <Rise i={1}><Big>The world's<br />heavy rotation</Big></Rise>
          <div className="mt-6 space-y-2.5">
            {[...rest].reverse().map((s, k) => {
              const rank = rest.length + 1 - k;
              return (
                <Rise key={s.title + s.artist} i={3 + k} className="flex items-center gap-3">
                  <span className="w-6 text-right font-black text-lg text-[#ff3df2]">{rank}</span>
                  <Art src={s.albumArtUrl} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[#f7ecd9] truncate">{s.title}</div>
                    <div className={`${dim} text-sm truncate`}>{s.artist}</div>
                  </div>
                  <span className="text-xs text-[#f7ecd9]/50 tabular-nums">{fmt(s.plays)} spins</span>
                </Rise>
              );
            })}
          </div>
          <Rise i={8}><p className="mt-6 text-xs uppercase tracking-[0.3em] text-[#f7ecd9]/40 wr-blink">…and number one →</p></Rise>
        </>
      );
    },
  },
  {
    id: 'number-one', accent: '#ffd23d', viz: 'radical', energy: 4, crash: true,
    bg: 'radial-gradient(ellipse at 50% 35%, #5a2a10 0%, #1b0e08 60%, #0d0806 100%)',
    render: (d) => {
      const s = d.topSongs[0];
      return (
        <div className="flex flex-col items-center text-center">
          <Rise><Kicker color="#ffd23d">Song of the year</Kicker></Rise>
          <Rise i={1}><Vinyl art={s.albumArtUrl} size={230} accent="#ffd23d" /></Rise>
          <Rise i={3}><Big className="mt-6">{s.title}</Big></Rise>
          <Rise i={4}><p className="text-xl mt-2 text-[#ffd23d]">{s.artist}</p></Rise>
          <Rise i={5}><p className={`${dim} mt-4`}>
            Spun <b className="text-[#f7ecd9]">{fmt(s.plays)}</b> times{s.countries > 1 ? <> across <b className="text-[#f7ecd9]">{s.countries}</b> countries</> : null}.
          </p></Rise>
        </div>
      );
    },
  },
  {
    id: 'artists', accent: '#36f1ff', viz: 'synthwave', energy: 3,
    bg: 'linear-gradient(160deg, #123036 0%, #0a1114 40%, #0d0806 100%)',
    render: (d) => {
      const [top, ...rest] = d.topArtists;
      return (
        <>
          <Rise><Kicker color="#36f1ff">Top artists</Kicker></Rise>
          <Rise i={1} className="flex items-center gap-4">
            <Art src={top.albumArtUrl} size={96} round />
            <div>
              <Big>{top.artist}</Big>
              <p className={`${dim} mt-2 text-sm`}>{fmt(top.plays)} spins · {top.songs} different songs</p>
            </div>
          </Rise>
          <div className="mt-7 space-y-3">
            {rest.map((a, k) => (
              <Rise key={a.artist} i={3 + k} className="flex items-center gap-3">
                <span className="w-6 text-right font-black text-[#36f1ff]">{k + 2}</span>
                <Art src={a.albumArtUrl} size={40} round />
                <span className="flex-1 font-semibold truncate text-[#f7ecd9]">{a.artist}</span>
                <span className="text-xs text-[#f7ecd9]/50 tabular-nums">{fmt(a.plays)}</span>
              </Rise>
            ))}
          </div>
        </>
      );
    },
  },
  {
    id: 'genres', accent: '#b6ff3d', viz: 'mycelium', energy: 3,
    bg: 'linear-gradient(170deg, #1f2a0c 0%, #0f1008 55%, #0d0806 100%)',
    render: (d) => {
      const g = d.topGenres;
      return (
        <div className="flex flex-col items-center text-center">
          <Rise><Kicker color="#b6ff3d">The genre mix</Kicker></Rise>
          <Rise i={1}>
            <div className="relative rounded-full wr-spin-slow" style={{
              width: 220, height: 220, background: `conic-gradient(${genreConic(d, GENRE_COLORS)})`,
              boxShadow: '0 0 40px #b6ff3d33',
            }}>
              <div className="absolute inset-0 rounded-full" style={{ background: 'repeating-radial-gradient(circle at center, rgba(0,0,0,.35) 0 1px, transparent 1px 4px)' }} />
              <div className="absolute rounded-full bg-[#0d0806] border-4 border-[#1b1410]" style={{ inset: 78 }} />
            </div>
          </Rise>
          <Rise i={3}><Big className="mt-6">{g[0]?.genre} led<br />the way</Big></Rise>
          <div className="mt-5 flex flex-wrap justify-center gap-x-4 gap-y-1.5 max-w-sm">
            {g.slice(0, 6).map((x, i) => (
              <Rise key={x.genre} i={4 + i} className="flex items-center gap-1.5 text-xs text-[#f7ecd9]/70">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: GENRE_COLORS[i % GENRE_COLORS.length] }} />
                {x.genre}
              </Rise>
            ))}
          </div>
        </div>
      );
    },
  },
  {
    id: 'world', accent: '#ff7a90', viz: 'starrynight', vizOpacity: 0.45, energy: 3,
    bg: 'linear-gradient(165deg, #3a1520 0%, #140a0c 70%)',
    render: (d) => {
      const max = d.topCountries[0]?.plays || 1;
      return (
        <>
          <Rise><Kicker color="#ff7a90">Around the world</Kicker></Rise>
          <Rise i={1}><Big>{d.totals.countries} countries,<br />one needle.</Big></Rise>
          <div className="mt-6 space-y-3.5">
            {d.topCountries.slice(0, 5).map((c, i) => (
              <Rise key={c.country} i={3 + i}>
                <div className="flex items-center gap-2 text-[#f7ecd9]">
                  <span className="text-xl">{flag(c.country)}</span>
                  <span className="font-semibold text-sm">{countryName(c.country)}</span>
                  <span className="ml-auto text-xs text-[#f7ecd9]/50 tabular-nums">{fmt(c.plays)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-[#f7ecd9]/10 mt-1 overflow-hidden">
                  <div className="h-full rounded-full wr-grow" style={{ width: `${Math.sqrt(c.plays / max) * 100}%`, background: '#ff7a90', animationDelay: `${(3 + i) * 140}ms` }} />
                </div>
                <div className="text-[11px] text-[#f7ecd9]/45 mt-1 truncate">favorite: {c.topTitle} — {c.topArtist}</div>
              </Rise>
            ))}
          </div>
        </>
      );
    },
  },
  {
    id: 'traveled', accent: '#36f1ff', viz: 'synthwave', vizOpacity: 0.4, energy: 3,
    bg: 'linear-gradient(160deg, #0f2a33 0%, #0a1114 55%, #0d0806 100%)',
    render: (d) => (
      <>
        <Rise><Kicker color="#36f1ff">Frequent flyers</Kicker></Rise>
        <Rise i={1}><Big>Songs that<br />went global</Big></Rise>
        <div className="mt-6 space-y-3">
          {d.traveled.map((s, i) => (
            <Rise key={s.title + s.artist} i={3 + i} className="flex items-center gap-3 p-3 rounded-2xl bg-[#f7ecd9]/5 border border-[#f7ecd9]/10">
              <Art src={s.albumArtUrl} size={52} />
              <div className="min-w-0 flex-1">
                <div className="font-semibold truncate text-[#f7ecd9]">{s.title}</div>
                <div className={`${dim} text-sm truncate`}>{s.artist}</div>
              </div>
              <div className="text-right">
                <div className="font-black text-2xl text-[#36f1ff] leading-none">{s.countries}</div>
                <div className="text-[10px] uppercase tracking-widest text-[#f7ecd9]/45">countries</div>
              </div>
            </Rise>
          ))}
        </div>
      </>
    ),
  },
  {
    id: 'rhythm', accent: '#f2a65a', viz: 'spectrum', vizOpacity: 0.22, energy: 2,
    bg: 'linear-gradient(170deg, #34200e 0%, #140d07 70%)',
    render: (d) => {
      const max = Math.max(1, ...d.months.map((m) => m.plays));
      const busiest = d.months.reduce((a, b) => (b.plays > a.plays ? b : a), d.months[0]);
      const monthLong = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
      const label = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
      return (
        <>
          <Rise><Kicker color="#f2a65a">The rhythm of the year</Kicker></Rise>
          <Rise i={1}><Big>{monthLong(busiest.month)} was<br />the loudest month</Big></Rise>
          <Rise i={2} className="mt-6 flex items-end gap-1.5 h-32">
            {d.months.map((m, i) => (
              <div key={m.month} className="flex-1 flex flex-col items-center justify-end h-full">
                <div className="w-full rounded-t-md wr-grow-y" style={{ height: `${(m.plays / max) * 100}%`, background: 'linear-gradient(#f2a65a,#e4572e)', animationDelay: `${300 + i * 70}ms` }} />
                <span className="text-[9px] mt-1 text-[#f7ecd9]/50">{label(m.month)}</span>
              </div>
            ))}
          </Rise>
          <Rise i={4}><p className={`${dim} text-xs mt-7 mb-2 uppercase tracking-widest`}>When the world presses play (UTC)</p></Rise>
          <Heat d={d} accent="#f2a65a" />
        </>
      );
    },
  },
  {
    id: 'peak', accent: '#ffd23d', viz: 'radial', energy: 4, crash: true,
    bg: 'radial-gradient(ellipse at 50% 40%, #4d2a0a 0%, #170d06 65%)',
    render: (d) => (
      <div className="text-center">
        <Rise><Kicker color="#ffd23d">Biggest day ever</Kicker></Rise>
        <Rise i={1}>
          {(() => {
            // month over day, so even "September 30" fits a phone-width slide
            const [month, day] = longDate(d.peak.day).split(' ');
            return (
              <div className="text-[#ffd23d]" style={{ textShadow: '0 0 40px #ffd23d66' }}>
                <div className="font-black uppercase tracking-[0.12em] leading-none" style={{ fontSize: 'clamp(1.6rem, 8vw, 2.4rem)' }}>{month}</div>
                <div className="font-black leading-[0.9]" style={{ fontSize: 'clamp(5rem, 28vw, 9rem)' }}>{day}</div>
              </div>
            );
          })()}
        </Rise>
        <Rise i={2}><p className="text-xl mt-4 text-[#f7ecd9]"><b>{fmt(d.peak.plays)}</b> spins in a single day.</p></Rise>
        <Rise i={4}><p className={`${dim} mt-6`}>The song of the day was</p></Rise>
        <Rise i={5}><p className="text-2xl font-bold text-[#f7ecd9] mt-1">{d.peak.topTitle}</p><p className="text-[#ffd23d]">{d.peak.topArtist}</p></Rise>
      </div>
    ),
  },
  {
    id: 'weird', accent: '#b6ff3d', viz: 'starrynight', vizOpacity: 0.4, energy: 2,
    bg: 'linear-gradient(165deg, #1f2a0c 0%, #0e1008 60%, #0d0806 100%)',
    render: (d) => (
      <>
        <Rise><Kicker color="#b6ff3d">The deep cuts</Kicker></Rise>
        <Rise i={1}><Big>Fun facts from<br />the crate</Big></Rise>
        <Rise i={3} className="mt-6 flex items-center gap-4 p-4 rounded-2xl bg-[#f7ecd9]/5 border border-[#f7ecd9]/10">
          <Art src={d.album.albumArtUrl} size={72} />
          <div>
            <div className="text-[10px] uppercase tracking-widest text-[#b6ff3d]">Most-played album</div>
            <div className="font-bold text-[#f7ecd9]">{d.album.album}</div>
            <div className={`${dim} text-sm`}>{d.album.artist} · {fmt(d.album.plays)} spins</div>
          </div>
        </Rise>
        <Rise i={5} className="mt-4 p-4 rounded-2xl bg-[#f7ecd9]/5 border border-[#f7ecd9]/10">
          <div className="text-[10px] uppercase tracking-widest text-[#b6ff3d]">One-spin wonders</div>
          <div className="text-[#f7ecd9] mt-1"><b className="text-2xl">{fmt(d.oneSpinWonders)}</b> songs were played exactly once. A whole crate of one-of-a-kind moments.</div>
        </Rise>
      </>
    ),
  },
  {
    id: 'outro', accent: '#ff3df2', viz: 'vynalize', vizShift: -15, align: 'end', energy: 3,
    bg: 'radial-gradient(ellipse at 50% 30%, #4a1d33 0%, #1a0b10 55%, #0d0806 100%)',
    render: (d) => (
      <div className="flex flex-col items-center text-center">
        <Rise i={2}><Big>Here's to<br />year two.</Big></Rise>
        <Rise i={3}><p className={`${dim} mt-4 max-w-xs`}>Thanks for spinning with us, from {d.totals.countries} countries and counting.</p></Rise>
        <Rise i={5} className="mt-8 flex flex-wrap justify-center gap-3">
          <a href="/" className="px-5 py-2.5 rounded-full bg-[#ff3df2] text-black font-bold text-sm">Start listening</a>
          <a href="/leaderboard" className="px-5 py-2.5 rounded-full border border-[#f7ecd9]/30 text-[#f7ecd9] text-sm">Leaderboard</a>
          <button data-replay className="px-5 py-2.5 rounded-full border border-[#f7ecd9]/30 text-[#f7ecd9] text-sm">Replay ↺</button>
        </Rise>
      </div>
    ),
  },
];
