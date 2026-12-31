import type { ReactNode } from 'react';
import type { WrappedData } from './types';
import { BAR, INK, PAPER, SONG_PAPER, type SceneId } from './timeline';
import { GENRE_INK, STOP_AT, STOP_BARS, lanes, yearGrid, type Layout } from './formations';
import { DAYS, cleanTitle, clockFacts, countryName, fmt, hourName, longDate, loudestMonth, monthName, race, worldStops } from './facts';
import { Art, Beat, Count, Fade, Lines, Pop, fitLines, fitText } from './type';

export interface Ctx { d: WrappedData; L: Layout; offset: number; zone: string; filming: boolean; actions: { share: () => void; replay: () => void } }

const songs = (n: number) => `${fmt(n)} ${n === 1 ? 'song' : 'songs'}`;
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${fmt(n)} times`);
const body = (L: Layout) => ({ fontSize: Math.max(16, L.fs * (L.wide ? 0.27 : 0.335)), lineHeight: 1.35, marginTop: L.fs * 0.32, fontWeight: 500, maxWidth: '30em', textWrap: 'pretty' as const });

/** A headline from free text: song titles and names wrap and shrink to fit. */
function Head({ L, text, at, size = 1, max = 3 }: { L: Layout; text: string; at: number; size?: number; max?: number }) {
  const f = fitText(text, L.type.width, L.fs * size, max);
  return <Lines lines={f.lines} size={f.size} at={at} />;
}
/** A headline with hand-set line breaks. */
function Set({ L, lines, at, size = 1 }: { L: Layout; lines: string[]; at: number; size?: number }) {
  return <Lines lines={lines} size={fitLines(lines, L.type.width, L.fs * size)} at={at} />;
}
/** Something centred on the picture (px from the screen centre). */
function At({ L, x, y, children, z = 0 }: { L: Layout; x: number; y: number; children: ReactNode; z?: number }) {
  return <div className="absolute" style={{ left: L.w / 2 + x, top: L.h / 2 + y, transform: 'translate(-50%,-50%)', zIndex: z }}>{children}</div>;
}

export const SCENE_VIEW: Record<SceneId, { under?: (c: Ctx) => ReactNode; over: (c: Ctx) => ReactNode }> = {
  one: {
    // the first song's cover grows out of the dot, which turns out to be its spindle
    under: ({ d, L }) => <At L={L} x={L.cx} y={L.cy}><Pop at={BAR * 2}><div className="wf-turn" style={{ borderRadius: '50%', overflow: 'hidden' }}>{/* cropped off-centre, so the spindle doesn't land on anyone's nose */}<Art src={d.first.albumArtUrl} size={L.R * 1.55} style={{ transform: 'scale(1.4)', transformOrigin: '0 15%' }} /></div></Pop></At>,
    over: ({ d, L }) => (
      <>
        <Beat L={L} off={BAR * 2 - 0.25}><Set L={L} lines={['It started', 'with one.']} at={0.55} size={1.12} /></Beat>
        <Beat L={L}>
          <Head L={L} text={cleanTitle(d.first.title)} at={BAR * 2} />
          <Fade at={BAR * 2 + 0.25} style={body(L)}>{d.first.artist}. The first song Vynalize ever heard, on {longDate(d.first.playedAt)}.</Fade>
        </Beat>
      </>
    ),
  },
  count: {
    over: ({ d, L }) => {
      const n = fmt(d.totals.plays), wide = L.wide ? Math.min(L.w * 0.5, L.h * 0.86) : L.w * 0.9, big = fitLines([n], wide, L.wide ? L.h * 0.36 : L.h * 0.2);
      const rows = [`${songs(d.totals.songs).replace(' song', ' different song')}`, `${fmt(d.totals.artists)} artists`, `${fmt(d.totals.countries)} countries`], rs = fitLines(rows, wide * 0.96, L.fs * 1.1);
      return (
        <div className="absolute inset-0 text-center">
          <div className="absolute inset-0 flex flex-col items-center justify-center wf-out" style={{ '--off': BAR * 2 - 0.2 } as React.CSSProperties}>
            <Pop at={0} className="wf-fat" style={{ fontSize: big, lineHeight: 0.9 }}><Count to={d.totals.plays} at={0} dur={1.5} /></Pop>
            <Fade at={0.5} style={{ ...body(L), fontSize: Math.max(17, L.fs * 0.38), marginTop: big * 0.2 }}>songs played this year.<br />Every dot is one of them.</Fade>
          </div>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {rows.map((r, i) => <Lines key={r} lines={[r]} size={rs} at={BAR * 2 + i * (BAR / 4)} style={{ margin: `${rs * 0.09}px 0` }} />)}
          </div>
        </div>
      );
    },
  },
  year: {
    over: ({ d, L }) => {
      const g = yearGrid(d, L), m = loudestMonth(d), fs = Math.max(10, Math.min(15, g.pitch * 0.42));
      return (
        <>
          <Beat L={L} off={BAR * 1.75 - 0.2}><Set L={L} lines={['Then the year', 'filled in.']} at={0.1} /></Beat>
          <Beat L={L} off={BAR * 4 - 0.3}>
            <Set L={L} lines={[monthName(m.month), 'was the', 'loudest.']} at={BAR * 1.75} size={L.wide ? 1 : 0.92} />
            <Fade at={BAR * 1.75 + 0.3} style={body(L)}>{songs(m.plays)}{m.index === 1 ? ', in our first full month.' : ' in one month.'}</Fade>
          </Beat>
          <Beat L={L}>
            <Head L={L} text={`Then came ${longDate(d.peak.day).replace(' ', '\u00a0')}.`} at={BAR * 4} />
            <Fade at={BAR * 4 + 0.35} style={body(L)}>{songs(d.peak.plays)} in one day, more than any other. The favorite that day was {cleanTitle(d.peak.topTitle)} by {d.peak.topArtist}.</Fade>
          </Beat>
          {d.months.map((x, k) => (
            <div key={x.month} className="absolute" style={{ left: L.w / 2 + g.x0 + k * g.pitch + g.cw / 2, top: L.h / 2 + g.base + fs * 0.6, transform: 'translateX(-50%)', fontSize: fs, fontWeight: 600 }}>
              <Fade at={(k * 60) / 112 / 2}>{monthName(x.month, 'short').slice(0, L.wide ? 3 : 1)}</Fade>
            </div>
          ))}
        </>
      );
    },
  },
  clock: {
    over: ({ d, L, offset, zone }) => {
      const { best } = clockFacts(d, offset), s = { fontSize: Math.max(12, L.fs * 0.24), fontWeight: 600 };
      return (
        <>
          <Beat L={L}>
            <Set L={L} lines={['It gets loudest', `${DAYS[best.dow]},`, `${hourName(best.hour)}.`]} at={0.25} size={L.wide ? 1 : 0.95} />
            <Fade at={0.75} style={body(L)}>{zone}</Fade>
          </Beat>
          <At L={L} x={L.cx} y={L.cy - L.R * 1.0 - s.fontSize}><Fade at={0.9} style={s}>midnight</Fade></At>
          <At L={L} x={L.cx} y={L.cy + L.R * 1.0 + s.fontSize}><Fade at={0.9} style={s}>noon</Fade></At>
        </>
      );
    },
  },
  world: {
    under: ({ L }) => <At L={L} x={L.cx} y={L.cy}><Pop at={0} style={{ width: L.R * 1.94, height: L.R * 1.94, borderRadius: '50%', background: '#2338c4' }} /></At>,
    over: ({ d, L }) => (
      <>
        <Beat L={L} off={BAR * STOP_AT - 0.2}><Set L={L} lines={['Heard in', `${fmt(d.totals.countries)} countries.`]} at={0.1} /></Beat>
        {worldStops(d).map((c, i, all) => {
          const at = BAR * (STOP_AT + i * STOP_BARS);
          return (
            <Beat key={c.country} L={L} off={i < all.length - 1 ? at + BAR * STOP_BARS - 0.2 : undefined}>
              <Head L={L} text={countryName(c.country)} at={at} max={2} />
              <Fade at={at + 0.2} style={body(L)}>{songs(c.plays)}. Most played: {cleanTitle(c.topTitle)} by {c.topArtist}.</Fade>
            </Beat>
          );
        })}
      </>
    ),
  },
  genres: {
    over: ({ d, L }) => {
      const g = d.topGenres.slice(0, L.wide ? 6 : 5), fs = Math.max(L.wide ? 15 : 13.5, L.fs * (L.wide ? 0.24 : 0.27));
      return (
        <Beat L={L}>
          <Head L={L} text={`${d.topGenres[0]?.genre ?? 'Everything'} led the way.`} at={0.15} max={3} />
          <div style={{ marginTop: L.fs * 0.38, fontSize: fs, fontWeight: 600, display: 'grid', gridTemplateColumns: L.wide ? '1fr' : 'auto auto', justifyContent: 'start', gap: `${fs * 0.42}px ${fs * 1.6}px` }}>
            {g.map((x, i) => (
              <Fade key={x.genre} at={0.6 + i * 0.12} className="flex items-center" style={{ gap: fs * 0.5 }}>
                <span style={{ width: fs * 0.85, height: fs * 0.85, borderRadius: '50%', background: GENRE_INK[i], flex: 'none' }} />{x.genre}<span style={{ opacity: 0.62, fontVariantNumeric: 'tabular-nums' }}>{fmt(x.plays)}</span>
              </Fade>
            ))}
          </div>
        </Beat>
      );
    },
  },
  artists: {
    over: ({ d, L }) => {
      const g = lanes(d, L), r = race(d), fs = Math.max(14, Math.min(L.fs * 0.36, g.gap * 0.27));
      return (
        <>
          <Beat L={L} off={BAR * 4 - 0.15}><Set L={L} lines={['Who got played', 'the most?']} at={0.1} /></Beat>
          <Beat L={L}><Set L={L} lines={r.close ? [`${r.winner.artist},`, `by ${songs(r.gap)}.`] : [r.winner.artist, 'took the crown.']} at={BAR * 4} /></Beat>
          {d.topArtists.slice(0, g.n).map((a, k) => (
            <div key={a.artist} className="absolute whitespace-nowrap" style={{ left: L.w / 2 + g.x0, top: L.h / 2 + g.top + k * g.gap + g.gap * 0.36 - fs * 1.35, fontSize: fs, fontWeight: 700 }}>
              <Fade at={0.3 + k * 0.08} className="flex items-baseline" style={{ gap: fs * 0.6 }}><span>{a.artist}</span><Fade at={BAR * 4 + 0.1 + k * 0.06} style={{ fontWeight: 600, opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>{fmt(a.plays)}</Fade></Fade>
            </div>
          ))}
        </>
      );
    },
  },
  songs: {
    over: ({ d, L }) => (
      <>
        {[5, 4, 3, 2].map((rank, i) => {
          const s = d.topSongs[rank - 1]; if (!s) return null;
          const at = BAR * i, size = L.wide ? L.h * 0.30 : Math.min(L.w * 0.42, L.h * 0.21), f = fitText(cleanTitle(s.title), L.type.width, L.fs * (L.wide ? 1 : 0.9), 3);
          // long titles push the block up rather than off the bottom
          const tall = size + L.fs * 0.5 + f.lines.length * f.size + L.fs * 0.22 + body(L).fontSize * 1.35;
          return (
            <div key={rank} className={`absolute ${i < 3 ? 'wf-out' : ''}`} style={{ '--off': at + BAR - 0.16, color: SONG_PAPER[i].fg, left: L.type.left, width: L.type.width, ...(L.wide ? { top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' } : { top: Math.min(L.h * 0.5, L.h * 0.94 - tall) }) } as unknown as React.CSSProperties}>
              <Pop at={at} style={{ width: size, transformOrigin: '20% 80%' }}><Art src={s.albumArtUrl} size={size} style={{ transform: `rotate(${i % 2 ? 4 : -4}deg)`, boxShadow: `0 ${size * 0.05}px ${size * 0.14}px rgba(26,12,10,.35)` }} /></Pop>
              <Lines lines={f.lines} size={f.size} at={at + 0.12} style={{ marginTop: L.fs * 0.5 }} />
              <Fade at={at + 0.3} style={{ ...body(L), marginTop: L.fs * 0.22 }}>{s.artist}, played {times(s.plays)}</Fade>
            </div>
          );
        })}
      </>
    ),
  },
  top: {
    over: ({ d, L }) => {
      const s = d.topSongs[0]; if (!s) return null;
      const end = s.countries > 1 ? [`Played ${times(s.plays)}`, `in ${s.countries} countries.`] : [`Played`, `${times(s.plays)}.`];
      return (
        <>
          <Beat L={L} off={BAR * 1.75 - 0.2}><Set L={L} lines={['And the song', 'of the year?']} at={0.1} /></Beat>
          <Beat L={L} off={BAR * 4 - 0.25}><Head L={L} text={cleanTitle(s.title)} at={BAR * 1.75} size={1.15} max={2} /><Fade at={BAR * 1.75 + 0.25} style={{ ...body(L), marginTop: L.fs * 0.2 }}>{s.artist}</Fade></Beat>
          <Beat L={L}><Set L={L} lines={end} at={BAR * 4} /></Beat>
          <At L={L} x={L.cx} y={L.cy}><Pop at={BAR * 4 + 0.1}><div className="wf-turn"><Art src={s.albumArtUrl} size={L.R * 0.74} round /></div></Pop></At>
          <At L={L} x={L.cx} y={L.cy}><Pop at={BAR * 4 + 0.2} style={{ width: L.R * 0.07, height: L.R * 0.07, borderRadius: '50%', background: INK }} /></At>
        </>
      );
    },
  },
  once: {
    over: ({ d, L }) => (
      <>
        <Beat L={L} off={BAR * 2 - 0.2}><Head L={L} text={`${songs(d.oneSpinWonders)} were played exactly once.`} at={0.2} max={4} /></Beat>
        <Beat L={L}><Set L={L} lines={['If one of them', 'was yours,', 'it’s up here.']} at={BAR * 2} /></Beat>
      </>
    ),
  },
  face: {
    over: ({ L, actions, filming }) => {
      const btn = 'rounded-full pointer-events-auto whitespace-nowrap', fs = Math.max(16, L.fs * 0.3), pad = `${fs * 0.8}px ${fs * 1.35}px`;
      return (
        <>
          <Beat L={L} off={L.wide ? undefined : BAR * 3 - 0.2}>
            <div className="relative">
              <div className="wf-out" style={{ '--off': BAR * 3 - 0.2 } as React.CSSProperties}><Set L={L} lines={['That was', 'Side A.']} at={0.4} size={1.12} /></div>
              {L.wide && <div className="absolute inset-0"><Set L={L} lines={['Now for', 'Side B.']} at={BAR * 3} size={1.12} /></div>}
            </div>
            {L.wide && <Buttons />}
          </Beat>
          {!L.wide && <Beat L={L}><Set L={L} lines={['Now for', 'Side B.']} at={BAR * 3} size={1.12} /></Beat>}
          {!L.wide && <div className="absolute left-0 right-0 flex justify-center" style={{ bottom: L.h * 0.075 }}><Buttons /></div>}
        </>
      );
      function Buttons() {
        // nothing to press in the exported video
        return filming ? <Lines lines={['vynalize.com']} size={L.fs * 0.72} at={BAR * 3 + 0.3} style={{ marginTop: L.wide ? L.fs * 0.4 : 0 }} /> : (
          <Fade at={BAR * 3 + 0.3} className="flex flex-wrap" style={{ gap: fs * 0.6, marginTop: L.wide ? L.fs * 0.5 : 0, fontSize: fs, fontWeight: 700, justifyContent: L.wide ? 'flex-start' : 'center' }}>
            <a href="/" className={btn} style={{ background: INK, color: PAPER.cream, padding: pad }}>Start listening</a>
            <button type="button" onClick={actions.replay} className={btn} style={{ border: `2px solid ${INK}`, padding: pad }}>Watch again</button>
          </Fade>
        );
      }
    },
  },
};
