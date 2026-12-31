import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import './wrapped.css';
import type { WrappedData } from './types';
import { DEMO_DATA } from './demoData';
import { wrappedActive } from './config';
import { BAR, FILM_SEC, INK, PAPER, SCENES, SONG_PAPER, pulse, sceneAt, start } from './timeline';
import { Dots, type Formation } from './dots';
import { KEYS, buildFormations, keyAt, landFormation, layoutFor } from './formations';
import { Player, preloadTrack } from './player';
import { SCENE_VIEW } from './scenes';
import { FrameContext, fitLines } from './type';
import { loadImage, renderCard, share } from './share';

const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
/** ?film renders frames on request (scripts/wrapped/render-film.cjs) instead of playing. */
const FILMING = params.has('film');
const calm = () => !FILMING && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

type Load = { data: WrappedData } | { error: true } | null;
function useWrappedData(): [Load, () => void] {
  const [state, set] = useState<Load>(null), [n, retry] = useState(0);
  useEffect(() => {
    let live = true; set(null);
    if (params.has('demo')) { set({ data: DEMO_DATA }); return; }
    fetch('/api/wrapped').then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: WrappedData) => live && set({ data }))
      // seeded numbers are for local development only; the real site never shows made-up stats
      .catch(() => live && set(import.meta.env.DEV ? { data: DEMO_DATA } : { error: true }));
    return () => { live = false; };
  }, [n]);
  return [state, () => retry((x) => x + 1)];
}

/** Every change of paper colour, in order. The countdown changes sleeve each bar. */
const PAPERS = SCENES.flatMap((s) => (s.id === 'songs' ? SONG_PAPER.map((p, i) => ({ at: (s.bar + i) * BAR, bg: p.bg, fg: p.fg })) : [{ at: s.bar * BAR, bg: s.bg, fg: s.fg }]));
const TITLE = { at: -99, bg: PAPER.tomato, fg: PAPER.cream };

function Message({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="wf w-screen h-dvh flex items-center justify-center px-8 text-center" style={{ background: PAPER.tomato, color: PAPER.cream }}>
      <div><h1 className="wf-fat text-5xl">{title}</h1><p className="mt-4 mb-8 font-medium">{text}</p>{children}</div>
    </div>
  );
}
const pill = 'inline-block px-6 py-3 rounded-full font-bold';

export default function Wrapped() {
  const [load, retry] = useWrappedData();
  if (!wrappedActive() && !params.has('preview') && !FILMING) return <Message title="That's a wrap." text="Vynalize Wrapped has left the turntable until next year."><a href="/" className={pill} style={{ background: INK }}>Back to Vynalize</a></Message>;
  if (!load) return <div className="w-screen h-dvh" style={{ background: PAPER.tomato }} />;
  if ('error' in load) return <Message title="The needle skipped." text="We couldn't load this year's numbers."><button type="button" onClick={retry} className={pill} style={{ background: INK }}>Try again</button></Message>;
  return <Film d={load.data} />;
}

function Film({ d }: { d: WrappedData }) {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [fonts, setFonts] = useState(false);
  const [art, setArt] = useState<{ top: HTMLImageElement | null; logo: HTMLImageElement | null }>({ top: null, logo: null });
  const [scene, setScene] = useState(-1); // -1: title card
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // the viewer's own clock; the video export names its zone instead
  const { offset, zone, place } = useMemo(() => {
    const label = params.get('zone'), tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '', city = tz.split('/').pop()!.replace(/_/g, ' ');
    return { offset: Math.round(-new Date().getTimezoneOffset() / 60), zone: label ? `${label} time` : 'your time', place: !tz.includes('/') || tz.startsWith('Etc') ? 'UTC' : `${city} time` };
  }, []);

  const L = useMemo(() => layoutFor(size.w, size.h), [size]);
  const forms = useMemo(() => (fonts ? buildFormations(d, L, art, offset) : null), [d, L, art, offset, fonts]);

  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), wipe = useRef<HTMLDivElement>(null), bars = useRef<HTMLDivElement>(null);
  const dots = useRef<Dots | null>(null), player = useRef<Player | null>(null), ticks = useRef(new Set<(t: number) => void>());
  const land = useRef<{ on: Formation; off: Formation } | null>(null);
  const jumped = useRef<{ key: number; from: string } | null>(null);
  const shown = useRef(-1), filmT = useRef(-1);
  const started = scene >= 0;

  useEffect(() => {
    void preloadTrack();
    void Promise.race([Promise.all([document.fonts.load('40px "Bagel Fat One"', 'Vynalize 5432'), document.fonts.load('500 16px Inter')]), new Promise((r) => setTimeout(r, 2500))]).catch(() => {}).then(() => setFonts(true));
    void Promise.all([loadImage(d.topSongs[0]?.albumArtUrl), loadImage('/vynalize-logo.png')]).then(([top, logo]) => setArt({ top, logo }));
    // covers shown later in the film
    for (const s of [d.first, ...d.topSongs]) if (s.albumArtUrl) new Image().src = s.albumArtUrl;
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on); return () => window.removeEventListener('resize', on);
  }, [d]);

  // A visitor who's been here before first gets the previous build from the service worker, then the new
  // one takes over in the background. While the title card is still up, swap to it.
  useEffect(() => {
    const sw = navigator.serviceWorker; if (!sw?.controller || started) return;
    const on = () => window.location.reload();
    sw.addEventListener('controllerchange', on, { once: true }); return () => sw.removeEventListener('controllerchange', on);
  }, [started]);

  useEffect(() => {
    try { dots.current = new Dots(canvas.current!, FILMING); } catch { dots.current = null; } // no WebGL: the type still tells the story
    return () => { dots.current?.dispose(); dots.current = null; };
  }, []);
  useEffect(() => () => { player.current?.dispose(); player.current = null; }, []);

  /** Draw the film at time t. t < 0 is the title card. */
  const paint = useCallback((t: number, clock: number) => {
    const el = root.current; if (!el) return;
    filmT.current = t;
    const idx = t < 0 ? -1 : sceneAt(t);
    if (idx !== shown.current) { shown.current = idx; if (FILMING) flushSync(() => setScene(idx)); else setScene(idx); }
    const local = idx < 0 ? 0 : t - SCENES[idx].bar * BAR;
    el.style.setProperty('--t', local.toFixed(4));
    for (const f of ticks.current) f(local);

    // paper: the new colour opens out from the middle of the picture on the downbeat
    let k = -1; PAPERS.forEach((p, i) => { if (t >= p.at - 1e-4) k = i; });
    const now = k < 0 ? TITLE : PAPERS[k], was = k <= 0 ? TITLE : PAPERS[k - 1], p = k < 0 ? 1 : Math.min(1, (t - now.at) / 0.42), e = 1 - Math.pow(1 - Math.max(0, p), 3);
    el.style.backgroundColor = p >= 1 ? now.bg : was.bg; el.style.color = now.fg;
    if (wipe.current) { wipe.current.style.display = p >= 1 ? 'none' : 'block'; wipe.current.style.backgroundColor = now.bg; wipe.current.style.clipPath = `circle(${(e * Math.hypot(L.w, L.h)).toFixed(1)}px at ${L.w / 2 + L.cx}px ${L.h / 2 + L.cy}px)`; }
    if (bars.current) [...bars.current.children].forEach((c, i) => { const s = SCENES[i], u = Math.min(1, Math.max(0, (t / BAR - s.bar) / s.bars)); (c.firstElementChild as HTMLElement).style.transform = `scaleX(${u.toFixed(4)})`; });

    const g = dots.current; if (!g || !forms) return;
    const ki = t < 0 ? 0 : keyAt(t), key = KEYS[ki], prev = jumped.current?.key === ki ? jumped.current.from : KEYS[Math.max(0, ki - 1)].form;
    if (jumped.current && jumped.current.key !== ki) jumped.current = null;
    const quiet = calm(), motion = { elapsed: t < 0 ? 9 : t - key.at, flight: quiet ? 0.35 : key.flight, spread: quiet && key.form !== 'artists' && key.form !== 'year' ? 0 : key.spread, arc: quiet ? 0 : key.arc };
    const time = quiet && key.form !== 'world' ? 0 : clock, beat = quiet ? 0 : idx < 0 ? 0 : pulse(t);
    g.clear();
    if (key.form === 'world' || prev === 'world') {
      if (!land.current) { const on = landFormation(L, forms.get('world')), pos = on.pos.slice(); for (let i = 3; i < pos.length; i += 4) pos[i] = 0; land.current = { on, off: { ...on, pos } }; }
      const { on, off } = land.current; g.draw(key.form === 'world' ? { from: off, to: on, ...motion, spread: 0 } : { from: on, to: off, ...motion, flight: 0.3, spread: 0 }, time, 0);
    }
    g.draw({ from: forms.get(prev), to: forms.get(key.form), ...motion }, time, beat);
  }, [L, forms]);

  // size the canvas, then prepare every formation while the title card is up so no scene has to wait
  useEffect(() => {
    const g = dots.current; if (!g || !forms) return;
    g.resize(L.w, L.h, Math.min(window.devicePixelRatio || 1, FILMING ? 3 : 2.5)); g.forget(); land.current = null;
    if (FILMING) return;
    let i = 0, id = 0; const next = () => { if (i < forms.names.length) { g.warm(forms.get(forms.names[i++])); id = window.setTimeout(next, 16); } };
    id = window.setTimeout(next, 60); return () => window.clearTimeout(id);
  }, [L, forms]);

  useEffect(() => {
    if (FILMING) return;
    let raf = 0; const loop = () => { const c = player.current; paint(c ? c.time() : -1, c ? c.time() : performance.now() / 1000); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [paint]);

  // frame-by-frame export
  useEffect(() => {
    if (!FILMING || !forms || !art.logo) return;
    (window as unknown as { __frame: (t: number) => void }).__frame = (t) => { paint(t, t < 0 ? t + 100 : t); };
    queueMicrotask(() => paint(filmT.current, Math.max(0, filmT.current))); document.documentElement.dataset.ready = '1';
  }, [paint, forms, art]);

  const begin = async (sound: boolean) => {
    if (player.current) return;
    const p = new Player(!sound); setMuted(!sound);
    await Promise.race([p.load(), new Promise((r) => setTimeout(r, 1800))]); // slow connection: roll picture, sound joins in
    player.current = p; p.play(0);
  };
  const seek = useCallback((t: number) => {
    const p = player.current; if (!p) return;
    const target = Math.max(0, Math.min(t, FILM_SEC - 0.01)), k = keyAt(target);
    jumped.current = { key: k, from: KEYS[keyAt(filmT.current)].form }; // fly from wherever the dots are now
    filmT.current = target; p.play(target); setPaused(false);
  }, []);
  const step = useCallback((dir: 1 | -1) => {
    const t = filmT.current, i = sceneAt(t);
    if (dir > 0) { if (i < SCENES.length - 1) seek(SCENES[i + 1].bar * BAR); }
    else seek(SCENES[t - SCENES[i].bar * BAR > 1.6 ? i : Math.max(0, i - 1)].bar * BAR);
  }, [seek]);
  const hold = useCallback((on: boolean) => { const p = player.current; if (!p) return; setPaused(on); if (on) p.pause(); else p.play(p.time()); }, []);

  useEffect(() => {
    if (!started) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === ' ' && !(e.target as HTMLElement).closest?.('button,a')) { e.preventDefault(); hold(!paused); }
    };
    const onVis = () => { if (document.hidden) hold(true); };
    window.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onVis);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); };
  }, [started, step, hold, paused]);

  // tap to step, press and hold to pause
  const press = useRef<{ timer: number; held: boolean; was: boolean } | null>(null);
  const down = () => { press.current = { held: false, was: paused, timer: window.setTimeout(() => { if (press.current) { press.current.held = true; hold(true); } }, 240) }; };
  const up = (e: React.PointerEvent) => {
    const p = press.current; press.current = null; if (!p) return; window.clearTimeout(p.timer);
    if (p.held) { hold(false); return; }
    if (p.was) { hold(false); return; }
    step(e.clientX < window.innerWidth * 0.3 ? -1 : 1);
  };
  const cancel = () => { const p = press.current; press.current = null; if (p) { window.clearTimeout(p.timer); if (p.held) hold(false); } };

  const doShare = async () => {
    if (busy) return; const was = paused, id = SCENES[Math.max(0, shown.current)].id; setBusy(true); hold(true);
    try { if ((await share(await renderCard(id, d, offset, place /* "your time" means nothing to whoever gets the card */, art), id)) === 'downloaded') setToast('Image saved'); }
    catch { setToast("Couldn't make the image"); }
    finally { setBusy(false); if (!was) hold(false); window.setTimeout(() => setToast(null), 2200); }
  };

  const s = scene >= 0 ? SCENES[scene] : null, view = s && SCENE_VIEW[s.id];
  const ctx = { d, L, offset, zone, filming: FILMING, actions: { share: doShare, replay: () => seek(start('one')) } };
  const titleFs = fitLines(['Vynalize', 'Wrapped'], L.wide ? L.w * 0.42 : L.w * 0.88, L.wide ? L.h * 0.2 : L.h * 0.13);
  const icon = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const tool = 'w-11 h-11 flex items-center justify-center pointer-events-auto';

  return (
    <FrameContext.Provider value={ticks.current}>
      <div ref={root} className="wf relative w-screen h-dvh overflow-hidden select-none" style={{ backgroundColor: PAPER.tomato, color: PAPER.cream, fontFamily: 'Inter, system-ui, sans-serif', touchAction: 'manipulation', WebkitTouchCallout: 'none' }} data-scene={s?.id ?? 'title'}>
        <div ref={wipe} className="absolute inset-0" style={{ display: 'none' }} />
        <div key={`u${scene}`} className="absolute inset-0" aria-hidden>{view?.under?.(ctx)}</div>
        <canvas ref={canvas} className="absolute inset-0 w-full h-full" aria-hidden />
        {started && <div className="absolute inset-0" onPointerDown={down} onPointerUp={up} onPointerLeave={cancel} onPointerCancel={cancel} onContextMenu={(e) => e.preventDefault()} />}
        {fonts && <div key={`o${scene}`} className="absolute inset-0 pointer-events-none">{view?.over(ctx)}</div>}

        {!started && fonts && (
          <div className="absolute inset-0" style={L.wide ? { left: L.type.left, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start' } : { left: L.type.left, right: L.type.left, top: L.h * 0.075, bottom: L.h * 0.06, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
            <h1 className="wf-fat" style={{ fontSize: titleFs, lineHeight: 0.9 }}>Vynalize<br />Wrapped</h1>
            <p style={{ fontSize: Math.max(17, L.fs * 0.36), fontWeight: 600, marginTop: titleFs * 0.2 }}>Our first year, played back.</p>
            {!FILMING && (
              <div style={L.wide ? { marginTop: L.fs * 0.6 } : { marginTop: 'auto', width: '100%' }}>
                <button type="button" onClick={() => void begin(true)} className="wf-fat rounded-full block active:scale-95 transition-transform" style={{ background: PAPER.cream, color: INK, fontSize: Math.max(22, L.fs * 0.5), padding: '.62em 1.2em .68em', width: L.wide ? undefined : '100%' }}>Drop the needle</button>
                <button type="button" onClick={() => void begin(false)} className="block font-semibold underline underline-offset-4 py-3" style={{ fontSize: 15, margin: L.wide ? '6px 0 0 6px' : '6px auto 0' }}>Play without sound</button>
              </div>
            )}
          </div>
        )}

        {started && !FILMING && (
          <>
            <div ref={bars} className="absolute flex gap-1 pointer-events-none" style={{ left: 14, right: 14, top: 'max(12px, env(safe-area-inset-top))' }} aria-hidden>
              {SCENES.map((x) => <div key={x.id} className="h-1 rounded-full overflow-hidden relative" style={{ flex: x.bars }}><div className="absolute inset-0 bg-current origin-left" style={{ transform: 'scaleX(0)' }} /><div className="absolute inset-0 bg-current opacity-30" /></div>)}
            </div>
            <div className="absolute flex" onMouseDown={(e) => e.preventDefault() /* a clicked button shouldn't take over the space bar */} style={{ right: 6, top: 'calc(max(12px, env(safe-area-inset-top)) + 8px)' }}>
              <button type="button" className={tool} onClick={() => hold(!paused)} aria-label={paused ? 'Play' : 'Pause'}><svg {...icon}>{paused ? <path d="M7 4.5v15l12-7.5z" fill="currentColor" /> : <path d="M8 5v14M16 5v14" />}</svg></button>
              <button type="button" className={tool} onClick={() => { player.current?.setMuted(!muted); setMuted(!muted); }} aria-label={muted ? 'Turn sound on' : 'Mute'}><svg {...icon}><path d="M11 5 6.5 9H3v6h3.5L11 19z" />{muted ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8.5 8.5 0 0 1 0 11" />}</svg></button>
              <button type="button" className={tool} onClick={() => void doShare()} disabled={busy} aria-label="Share this scene"><svg {...icon}><path d="M12 15V3.5M7.5 7.5 12 3l4.5 4.5M5 12.5V20h14v-7.5" /></svg></button>
              <a href="/" className={tool} aria-label="Close"><svg {...icon}><path d="M6 6l12 12M18 6 6 18" /></svg></a>
            </div>
          </>
        )}
        {toast && <div role="status" className="absolute left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-full font-semibold" style={{ bottom: L.h * 0.05, background: INK, color: PAPER.cream }}>{toast}</div>}
      </div>
    </FrameContext.Provider>
  );
}
