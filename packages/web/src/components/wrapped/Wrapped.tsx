import { useCallback, useEffect, useRef, useState } from 'react';
import { SLIDES } from './slides';
import { DEMO_DATA } from './demoData';
import { wrappedActive } from './config';
import type { WrappedData } from './types';
import { cardSpec } from './shareSpec';
import { shareCard } from './shareCard';
import Backdrop from './Backdrop';
import { createMusic, type Music } from './music';
import { INTRO_SKIP_BARS, SLOT_BARS, SLOT_MS } from './score';
import { Vinyl } from './parts';

// one slide = exactly four bars of the soundtrack, so slides and music stay locked together
const SLIDE_MS = SLOT_MS;
const FIRST_MS = Math.round(SLIDE_MS * (SLOT_BARS - INTRO_SKIP_BARS) / SLOT_BARS); // the title slide starts mid-slot

function useWrappedData() {
  const [data, setData] = useState<WrappedData | null>(null);
  useEffect(() => {
    let live = true;
    const demo = new URLSearchParams(window.location.search).has('demo');
    if (demo) { setData(DEMO_DATA); return; }
    fetch('/api/wrapped')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: WrappedData) => live && setData(j))
      .catch(() => live && setData(DEMO_DATA)); // no DB (local dev): show seeded numbers
    return () => { live = false; };
  }, []);
  return data;
}

function Gate({ onStart, scale }: { onStart: (sound: boolean) => void; scale: number }) {
  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center text-center px-8 font-display"
      style={{ zoom: scale, background: 'radial-gradient(ellipse at 50% 30%, #4a1d33 0%, #1a0b10 55%, #0d0806 100%)' }}>
      <Vinyl art={null} size={230} accent="#ff3df2" />
      <div className="uppercase tracking-[0.3em] text-[11px] text-[#ff3df2] mt-8 mb-3">The first spin · 2026</div>
      <h1 className="font-black leading-[0.95] text-[#f7ecd9]" style={{ fontSize: 'clamp(2.2rem, 9vw, 3.4rem)' }}>Vynalize<br />Wrapped</h1>
      <p className="text-[#f7ecd9]/60 mt-4 max-w-xs text-sm">A year of spins, from all over the world. Best with sound on.</p>
      <button onClick={() => onStart(true)}
        className="mt-8 px-7 py-3.5 rounded-full bg-[#ff3df2] text-black font-bold text-sm tracking-wide hover:brightness-110 transition">
        ▶&nbsp; Drop the needle
      </button>
      <button onClick={() => onStart(false)} className="mt-4 text-xs text-[#f7ecd9]/45 hover:text-[#f7ecd9]/80 transition-colors underline underline-offset-4">
        Continue without sound
      </button>
    </div>
  );
}

function Farewell() {
  return (
    <div className="w-screen h-dvh flex items-center justify-center px-8 text-center" style={{ background: 'radial-gradient(ellipse at 50% 30%, #4a1d33 0%, #0d0806 70%)' }}>
      <div>
        <div className="uppercase tracking-[0.3em] text-[11px] text-[#ff3df2] mb-3">Vynalize Wrapped · 2026</div>
        <h1 className="text-4xl font-black text-[#f7ecd9] mb-4">The record has<br />left the building.</h1>
        <p className="text-[#f7ecd9]/60 mb-8">Thanks for spinning with us. See you in year two.</p>
        <a href="/" className="px-6 py-3 rounded-full bg-[#ff3df2] text-black font-bold text-sm">Back to Vynalize</a>
      </div>
    </div>
  );
}

/** 1 on phones; up to 1.6 on large windows so type and artwork grow with the screen. */
function stageScale(): number {
  if (window.innerWidth < 768) return 1;
  return Math.min(1.6, Math.max(1, window.innerHeight / 800, Math.min(window.innerWidth / 1000, 1.25)));
}

export default function Wrapped() {
  const data = useWrappedData();
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tick, setTick] = useState(0); // restarts the progress animation
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);
  const [live, setLive] = useState(false);
  const [muted, setMuted] = useState(false);
  const music = useRef<Music | null>(null);
  const [sharing, setSharing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // on laptops and desktops the story column is scaled up so it isn't a small phone floating in the window
  const [scale, setScale] = useState(() => stageScale());
  useEffect(() => {
    const on = () => setScale(stageScale());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  const lastNav = useRef(0);
  const go = useCallback((n: number) => {
    lastNav.current = performance.now();
    setIdx(Math.min(Math.max(n, 0), SLIDES.length - 1));
    setTick((t) => t + 1);
  }, []);

  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  const halted = paused || sharing || hidden;

  // With music, the music is the clock: the story advances the moment the soundtrack crosses into
  // the next slide's four bars. (A wall-clock timer drifts ~70ms per slide, which would put the
  // big drop a second ahead of its slide.) Pausing the context pauses both together. Right after a
  // manual jump we wait for the music to follow before listening again.
  useEffect(() => {
    const m = music.current;
    if (!live || !m || halted || !data || idx >= SLIDES.length - 1) return;
    const id = window.setInterval(() => {
      if (performance.now() - lastNav.current < 1200) return;
      if (Math.floor(m.playingBar() / SLOT_BARS) === idx + 1) go(idx + 1);
    }, 25);
    return () => window.clearInterval(id);
  }, [live, idx, halted, data, go]);

  // Without sound there is no music clock: a pausable timer banks the time left when paused.
  // first pass over the title slide is short (the music starts two bars in)
  const [intro, setIntro] = useState(true);
  useEffect(() => { if (idx !== 0) setIntro(false); }, [idx]);
  const slideMs = idx === 0 && intro ? FIRST_MS : SLIDE_MS;
  const clock = useRef({ startedAt: 0, remaining: FIRST_MS });
  useEffect(() => { clock.current = { startedAt: 0, remaining: slideMs }; }, [idx, tick]);
  useEffect(() => {
    if (!live || music.current || halted || !data || idx >= SLIDES.length - 1) return;
    clock.current.startedAt = performance.now();
    const t = window.setTimeout(() => go(idx + 1), clock.current.remaining);
    return () => {
      window.clearTimeout(t);
      clock.current.remaining = Math.max(0, clock.current.remaining - (performance.now() - clock.current.startedAt));
    };
  }, [live, idx, halted, data, tick, go]);

  // the soundtrack follows the story: each slide owns four bars of the arrangement
  useEffect(() => {
    if (live) music.current?.setSlide(idx);
  }, [live, idx]);

  // hold-to-pause / sharing / hidden tab all pause the music too
  useEffect(() => {
    if (halted) music.current?.pause(); else music.current?.resume();
  }, [halted]);

  useEffect(() => () => { music.current?.stop(); music.current = null; }, []);

  const begin = async (sound: boolean) => {
    const m = createMusic();
    let wait = 0;
    if (m) {
      try {
        wait = await m.start(!sound); // ms until bar 0 — start the story on the downbeat
        music.current = m;
        if (new URLSearchParams(window.location.search).has('debug')) (window as unknown as { __wm: Music }).__wm = m;
      } catch { m.stop(); }
    }
    if (wait > 0) await new Promise((r) => window.setTimeout(r, wait));
    setMuted(!sound);
    setTick((t) => t + 1);
    setLive(true);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    music.current?.setMuted(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') go(idx + 1);
      if (e.key === 'ArrowLeft') go(idx - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [idx, go]);

  if (!wrappedActive() && !new URLSearchParams(window.location.search).has('preview')) return <Farewell />;
  if (!data) return <div className="w-screen h-dvh" style={{ background: '#0d0806' }} />;

  const slide = SLIDES[idx];

  const share = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const r = await shareCard(cardSpec(slide.id, data, slide.accent), slide.id);
      if (r === 'downloaded') setToast('Image saved');
    } catch {
      setToast("Couldn't make the image");
    } finally {
      setSharing(false);
      window.setTimeout(() => setToast(null), 2200);
    }
  };

  const down = () => {
    held.current = false;
    holdTimer.current = window.setTimeout(() => { held.current = true; setPaused(true); }, 220);
  };
  const up = (e: React.PointerEvent) => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    setPaused(false);
    if (held.current) return;
    const x = e.clientX / window.innerWidth;
    go(x < 0.33 ? idx - 1 : idx + 1);
  };

  return (
    <div className="relative w-screen h-dvh flex justify-center bg-[#0d0806] overflow-hidden select-none"
      style={{ background: slide.bg, transition: 'background 600ms' }}>
      {/* the colour wash and visualizer fill the whole window; the story itself is a phone-width column, scaled up on big screens */}
      {live && <Backdrop mode={slide.viz} accent={slide.accent} opacity={slide.vizOpacity} synthetic={!music.current} shiftY={slide.vizShift} />}

      {/* tap layer: anywhere on the screen (left third goes back, the rest forward) */}
      <div className="absolute inset-0 z-10" onPointerDown={down} onPointerUp={up}
        onPointerLeave={() => { if (holdTimer.current) window.clearTimeout(holdTimer.current); setPaused(false); }} />

      <div className="relative z-20 w-full max-w-[460px] overflow-hidden font-display pointer-events-none [&_a]:pointer-events-auto [&_button]:pointer-events-auto"
        style={{ zoom: scale, height: `calc(100dvh / ${scale})` }}>

        {/* progress segments */}
        <div className="absolute top-3 left-3 right-3 z-20 flex gap-1">
          {SLIDES.map((s, i) => (
            <div key={s.id} className="h-[3px] flex-1 rounded-full bg-[#f7ecd9]/20 overflow-hidden">
              <div
                key={i === idx ? `a${tick}` : `s${i}`}
                className={i === idx ? 'wr-progress' : ''}
                style={{
                  height: '100%', background: slide.accent,
                  width: i < idx ? '100%' : i === idx ? undefined : '0%',
                  animationDuration: `${i === idx ? slideMs : SLIDE_MS}ms`,
                  animationPlayState: halted ? 'paused' : 'running',
                }}
              />
            </div>
          ))}
        </div>
        <div className="absolute top-7 right-4 z-30 flex items-center gap-4 text-[#f7ecd9]/60">
          {music.current && (
            <button onClick={toggleMute} aria-label={muted ? 'Turn sound on' : 'Mute'} className="hover:text-[#f7ecd9] transition-colors">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                {muted ? <path d="M23 9l-6 6M17 9l6 6" /> : <path d="M15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14" />}
              </svg>
            </button>
          )}
          <button onClick={share} disabled={sharing} aria-label="Share this slide" className="hover:text-[#f7ecd9] disabled:opacity-40 transition-colors">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v7a1 1 0 001 1h14a1 1 0 001-1v-7" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" /></svg>
          </button>
          <a href="/" aria-label="Close" className="hover:text-[#f7ecd9] text-xl leading-none">✕</a>
        </div>
        {toast && (
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-full bg-[#f7ecd9] text-black text-sm font-semibold wr-rise">{toast}</div>
        )}

        {/* content */}
        <div key={slide.id} data-slide={idx} className={`absolute inset-0 z-20 pointer-events-none flex flex-col ${slide.align === 'end' ? 'justify-end pb-14' : 'justify-center pb-10'} px-7 pt-12 overflow-y-auto wr-slide [text-shadow:0_1px_14px_rgba(0,0,0,.55)] [&_a]:pointer-events-auto [&_button]:pointer-events-auto`}
          onClick={(e) => { if ((e.target as HTMLElement).closest('[data-replay]')) go(0); }}>
          {slide.render(data)}
        </div>
      </div>

      {!live && <Gate onStart={begin} scale={scale} />}
    </div>
  );
}
