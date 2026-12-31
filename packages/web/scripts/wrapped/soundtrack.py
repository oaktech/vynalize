"""
"Side A" - the Vynalize Wrapped 2026 soundtrack. Original composition, fully synthesised
(no samples, no licensing). Swung funk, 112 BPM.

    pip install numpy scipy numba
    python soundtrack.py web  out.wav   # 56 bars of film + a 4-bar seamless loop for the last scene
    python soundtrack.py film out.wav   # 56 bars + a proper ending, for the video file

Scene starts (bars) must match SCENES in src/components/wrapped/timeline.ts.
"""
import sys
import numpy as np
from numba import njit
from scipy.signal import lfilter, butter, sosfilt, fftconvolve
from scipy.io import wavfile

SR = 44100
BPM = 112
STEP = 60 / BPM / 4
BAR = STEP * 16
SWING = 0.17 * STEP
PRE = 0.0
MODE = sys.argv[1] if len(sys.argv) > 1 else 'web'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'out.wav'
BARS = 60 if MODE == 'web' else 57
N = int((BARS * BAR + 4) * SR)
rng = np.random.default_rng(7)

SC = dict(one=0, count=4, year=8, clock=14, world=18, genres=26, artists=30, songs=36, top=40, once=46, face=50, loop=56)
def scene(b):
    cur = 'one'
    for k, v in SC.items():
        if b >= v: cur = k
    return cur

mtof = lambda m: 440 * 2 ** ((m - 69) / 12)
def T(bar, s, human=0.0):
    t = PRE + bar * BAR + s * STEP + (SWING if int(s) % 2 == 1 else 0)
    return t + (rng.normal(0, human) if human else 0)

class Bus:
    def __init__(self): self.d = np.zeros((N, 2), np.float32)
    def add(self, t, x, vol=1.0, pan=0.0):
        i = max(0, int(t * SR)); n = min(len(x), N - i)
        if n <= 0: return
        if x.ndim == 1:
            a = (pan + 1) * np.pi / 4
            self.d[i:i+n, 0] += x[:n] * vol * np.cos(a) * 1.414
            self.d[i:i+n, 1] += x[:n] * vol * np.sin(a) * 1.414
        else: self.d[i:i+n] += x[:n] * vol

B = {k: Bus() for k in 'kick snare hats perc bass gtr keys strings brass lead fx crackle'.split()}
tt = lambda d: np.arange(int(d * SR)) / SR
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x, axis=0)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x, axis=0)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x, axis=0)
def noise(n): return rng.standard_normal(n)
def fade(x, a=0.002, r=0.01):
    n = len(x); na, nr = int(a*SR), int(r*SR); x = x.copy()
    if na: x[:na] *= np.linspace(0, 1, na)
    if nr and n > nr: x[-nr:] *= np.linspace(1, 0, nr)
    return x

@njit(cache=True)
def ladder(x, fc, res, sr):
    """4-pole Moog-style low-pass with a saturating input and time-varying cutoff."""
    y = np.zeros(len(x)); a = b = c = d = 0.0
    for i in range(len(x)):
        g = 1 - np.exp(-2 * np.pi * min(fc[i], sr * 0.42) / sr)
        u = np.tanh(x[i] - res * d)
        a += g * (u - a); b += g * (a - b); c += g * (b - c); d += g * (c - d)
        y[i] = d
    return y

def saw(f, n, ph=0.0):
    """Band-limited-ish saw (polyBLEP). f may be scalar or per-sample array."""
    dt = np.broadcast_to(np.asarray(f, float) / SR, (n,))
    p = (ph + np.cumsum(dt)) % 1.0
    y = 2 * p - 1
    m = p < dt; q = p[m] / dt[m]; y[m] -= q + q - q*q - 1
    m = p > 1 - dt; q = (p[m] - 1) / dt[m]; y[m] -= q*q + q + q + 1
    return y

# -- drums ------------------------------------------------------------------
def mk_kick():
    t = tt(0.42); f = 47 + 95 * np.exp(-t * 34) + 260 * np.exp(-t * 260)
    x = np.sin(2*np.pi*np.cumsum(f)/SR) * np.exp(-t * 8.5)
    x += 0.35 * bp(noise(len(t)), 1800, 6000) * np.exp(-t * 260)
    return fade(np.tanh(x * 2.1) * 0.85)
def mk_snare(v=0):
    t = tt(0.34)
    body = np.sin(2*np.pi*(188*t + 1.2*(1-np.exp(-t*60)))) * np.exp(-t*26) + 0.6*np.sin(2*np.pi*331*t) * np.exp(-t*38)
    wires = bp(noise(len(t)), 1500, 9500) * (np.exp(-t*19)*0.85 + 0.5*np.exp(-t*90))
    return fade(np.tanh((body*0.8 + wires*0.75) * 1.7) * 0.7)
def mk_clap():
    t = tt(0.4); x = np.zeros(len(t))
    for d, g in [(0, .7), (.010, .8), (.021, .9), (.033, 1)]:
        i = int(d*SR); u = t[:len(t)-i]
        x[i:] += g * noise(len(u)) * (np.exp(-u*170) if d < .03 else np.exp(-u*17))
    return fade(np.tanh(bp(x, 850, 5200) * 1.6) * .6)
def metal(d, dec, lo=7000):
    t = tt(d); x = sum(np.sign(np.sin(2*np.pi*f*t + i)) for i, f in enumerate([2050, 3071, 3689, 4207, 5411, 6333]))
    x = hp(x*0.16 + noise(len(t))*0.42, lo, 4)
    return fade(x * np.exp(-t*dec), 0.0008)
def mk_conga(f, slap=False):
    t = tt(.32); x = np.sin(2*np.pi*np.cumsum(f*(1+.10*np.exp(-t*45)))/SR)*np.exp(-t*(30 if slap else 14)) + .28*np.sin(2*np.pi*f*2.31*t)*np.exp(-t*42)
    return fade(x + bp(noise(len(t)), 1500, 5000)*np.exp(-t*(120 if slap else 320))*(.9 if slap else .3))
def mk_crash(d=2.6):
    t = tt(d); x = sum(np.sin(2*np.pi*f*t + 9*np.sin(2*np.pi*f*1.37*t)) for f in (611, 853, 1129, 1777, 2411))*.07 + noise(len(t))*.5
    l, r = hp(x, 3800), hp(np.roll(x, 337)*.7 + noise(len(t))*.2, 3800)
    return np.stack([l, r], 1) * (np.exp(-t*2.1)[:, None])
KICK, SNARE, CLAP = mk_kick(), mk_snare(), mk_clap()
HATC = [metal(.09, 62) for _ in range(4)]; HATO = [metal(.42, 11) for _ in range(2)]; PEDAL = metal(.14, 34)
SHK = [fade(bp(noise(int(.075*SR)), 5200, 12500)*np.hanning(int(.075*SR))**.7, .001) for _ in range(5)]
TAMB = [fade(metal(.16, 25, 8200)) for _ in range(3)]
CNG = {'lo': mk_conga(196), 'hi': mk_conga(294), 'sl': mk_conga(330, True)}
BLOCK = {f: fade(np.sin(2*np.pi*f*tt(.09))*np.exp(-tt(.09)*70)+.4*np.sin(2*np.pi*f*2.7*tt(.09))*np.exp(-tt(.09)*120)) for f in (880, 1175)}
CRASH = mk_crash()
TOM = {f: fade(np.tanh(1.6*np.sin(2*np.pi*np.cumsum(f*(1+.5*np.exp(-tt(.45)*28)))/SR)*np.exp(-tt(.45)*8.5)+.12*bp(noise(len(tt(.45))), 900, 4000)*np.exp(-tt(.45)*60))) for f in (92, 118, 150, 190)}

# -- pitched instruments ----------------------------------------------------
_c = {}
def cached(fn):
    def w(*a):
        k = (fn.__name__,) + a
        if k not in _c: _c[k] = fn(*a)
        return _c[k]
    return w

@cached
def bass(m, dur, pop, slide):
    n = int((dur + .06) * SR); t = np.arange(n)/SR; f = mtof(m)
    fr = f * 2 ** (-(slide/12) * np.exp(-t*42)) if slide else np.full(n, f)
    x = .62*saw(fr, n) + .38*np.sign(np.sin(2*np.pi*np.cumsum(fr)/SR + .3))
    env = np.exp(-t * (22 if pop else 10))
    y = ladder(x*1.5, 170 + f*1.4 + (4200 if pop else 2100)*env, 1.7 if pop else 1.35, SR)
    y = y*1.5 + .55*np.sin(2*np.pi*np.cumsum(fr)/SR)*(0.3 if pop else 1)
    y += (.35 if pop else .10) * bp(noise(n), 1800, 5200) * np.exp(-t*190)
    y = np.tanh(y*1.5)*.7
    g = np.ones(n); r = int(.05*SR); g[-r:] = np.linspace(1, 0, r)
    return fade(y * g * np.exp(-t*(3.2 if pop else 1.1)), .002, 0)

@cached
def pluck(m, dur, mute, var):
    """Karplus-Strong string (rhythm guitar)."""
    f = mtof(m); P = SR/f; D = int(P - .5); n = int(dur*SR)
    r = np.random.default_rng(m*31 + var)
    ex = np.zeros(n); ex[:D] = r.uniform(-1, 1, D); ex[:D] -= np.roll(ex[:D], max(1, D//6))*.8
    g = .90 if mute else .994
    fr = P - .5 - D                      # fractional string length keeps it in tune
    a = np.zeros(D + 3); a[0] = 1; a[D] = -.5*g*(1-fr); a[D+1] = -.5*g; a[D+2] = -.5*g*fr
    return fade(hp(lfilter([1.0], a, ex), 180), .0006, .012)

@cached
def rhodes(m, dur, vel):
    n = int((dur + .5)*SR); t = np.arange(n)/SR; f = mtof(m)
    amp = np.exp(-t*(1.5 + (m-55)*.022))
    mod = (1.0*vel)*np.exp(-t*5.5)*np.sin(2*np.pi*f*t)
    y = np.sin(2*np.pi*f*t + mod) + .18*vel*np.sin(2*np.pi*f*14.0*t)*np.exp(-t*26) + .16*np.sin(4*np.pi*f*t)*np.exp(-t*3)
    g = np.ones(n); r = int(.45*SR); g[-r:] = np.linspace(1, 0, r)**2
    y = np.tanh(y*amp*g*1.1)
    tr = .28*np.sin(2*np.pi*5.1*t)
    return fade(np.stack([y*(1-tr), y*(1+tr)], 1)[:, :], 0, 0) if False else np.stack([y*(1-tr), y*(1+tr)], 1)

@cached
def string(m, dur, atk):
    n = int((dur + .5)*SR); t = np.arange(n)/SR; f = mtof(m); o = np.zeros((n, 2))
    r = np.random.default_rng(m)
    for k in range(7):
        c = (k-3)/3*11; vib = 1 + .0032*np.sin(2*np.pi*(5+.23*k)*t + r.uniform(0, 6))*np.clip(t*2.5, 0, 1)
        s = saw(f*2**(c/1200)*vib, n, r.uniform())
        p = .5 + .45*(k-3)/3; o[:, 0] += s*np.sqrt(1-p); o[:, 1] += s*np.sqrt(p)
    o = hp(lp(o, min(7500, f*6 + 1500)), 240)*.17
    g = np.clip(t/atk, 0, 1)**1.3; k = int(.45*SR); g[-k:] *= np.linspace(1, 0, k)**1.6
    return o*g[:, None]

@cached
def brass(m, dur, fall):
    n = int((dur + .12)*SR); t = np.arange(n)/SR; f = mtof(m); o = np.zeros((n, 2)); r = np.random.default_rng(m+5)
    for k in range(4):
        pitch = f*2**((-.9*np.exp(-t*55) + (k-1.5)*.055 - (fall*np.clip(t-dur*.55, 0, 9)**1.4*14))/12)
        s = saw(pitch, n, r.uniform()); env = np.clip(t/.022, 0, 1)*(.55+.45*np.exp(-t*7))
        s = ladder(s*1.1, 380 + (900+f*4.2)*env, .5, SR)
        p = .25 + .5*k/3; o[:, 0] += s*np.sqrt(1-p); o[:, 1] += s*np.sqrt(p)
    g = np.ones(n); k = int(.10*SR); g[-k:] = np.linspace(1, 0, k)
    return np.tanh(o*g[:, None]*1.2)*.6

def lead_line(notes, vol=1.0, octave=False):
    """Mono synth lead with glide, vibrato and a vowel-ish filter: [(bar, step, midi, len_steps)]"""
    if not notes: return
    t0 = T(notes[0][0], notes[0][1]); t1 = T(notes[-1][0], notes[-1][1]) + notes[-1][3]*STEP + .35
    n = int((t1-t0)*SR); f = np.zeros(n); g = np.zeros(n); fe = np.zeros(n)
    for b, s, m, L in notes:
        i = int((T(b, s)-t0)*SR); j = min(n, i + int(L*STEP*SR*.94)); f[i:] = mtof(m)
        u = np.arange(j-i)/SR; g[i:j] = np.maximum(.72, np.exp(-u*3)); fe[i:] = np.exp(-np.arange(n-i)/SR*6)
    al = 1-np.exp(-1/(.014*SR)); f = np.exp(lfilter([al], [1, al-1], np.log(f), zi=[np.log(f[0])*(1-al)])[0])
    g = lfilter([1-np.exp(-1/(.006*SR))], [1, -np.exp(-1/(.006*SR))], g)
    t = np.arange(n)/SR; f = f*2**(.16*np.sin(2*np.pi*5.6*t)/12)
    x = .5*saw(f, n) + .5*saw(f*1.0058, n, .3) + (.4*saw(f*2, n, .6) if octave else .3*np.sign(np.sin(np.pi*np.cumsum(f)/SR)))
    y = ladder(x, 700 + f*1.3 + 3300*fe, 1.5, SR)
    y = y + .55*bp(y, 900, 1500)
    B['lead'].add(t0, np.tanh(y*g*1.5)*.5, vol, 0.05)

# -- harmony ----------------------------------------------------------------
CH = {  # name: (bass root, keys voicing, upper structure for strings/brass)
 'Am9': (33, [55, 60, 64, 71], [69, 72, 76]), 'D9': (38, [54, 60, 64, 69], [66, 72, 76]), 'D13': (38, [54, 60, 64, 71], [66, 71, 76]),
 'Fmaj9': (29, [57, 60, 64, 67], [69, 72, 76]), 'G6': (31, [55, 59, 62, 64], [67, 71, 74]), 'Em7': (28, [55, 59, 62, 66], [67, 71, 76]),
 'Dm9': (26, [53, 57, 60, 64], [65, 69, 76]), 'E7#9': (28, [56, 62, 67, 71], [68, 74, 79]), 'E7sus': (28, [57, 62, 64, 71], [69, 74, 76]),
 'Cmaj9': (36, [55, 59, 62, 64], [67, 71, 76]), 'Gd7': (32, [56, 59, 62, 65], [68, 71, 77]),
}
PROG = ['Am9','D9','Am9','E7#9',  'Am9','D9','Fmaj9','E7#9',  'Am9','D13','Am9','D9','Fmaj9','E7#9',  'Am9','D9','Am9','E7sus',
        'Fmaj9','G6','Em7','Am9','Fmaj9','G6','Cmaj9','E7#9',  'Am9','D13','Am9','D9',  'Dm9','Em7','Fmaj9','G6','Am9','D9',
        'Dm9','Fmaj9','G6','E7#9',  'Fmaj9','G6','Em7','Am9','Dm9','E7#9',  'Fmaj9','Em7','Dm9','E7sus',
        'Am9','D9','Fmaj9','G6','Fmaj9','E7#9',  'Am9','D9','Fmaj9','E7#9', 'Am9']
if MODE == 'film': PROG[56] = 'Am9'
END = 56 if MODE == 'film' else 60

# energy: how much of the band is playing (0-1)
EN = dict(one=.35, count=.9, year=.75, clock=.6, world=.9, genres=.7, artists=.8, songs=.95, top=1., once=.45, face=1., loop=.9)
IMPACT = {4, 12, 18, 34, 40, 50}         # bars that open with a crash and a brass hit
PHRASE_END = {3, 7, 11, 17, 25, 29, 33, 45, 49, 55}  # bars that end with a drum fill

for b in range(END):
    sc, e = scene(b), EN[scene(b)]; root, keys, up = CH[PROG[b]]; nxt = CH[PROG[b+1]][0] if b+1 < len(PROG) else 33
    j = b - SC[sc]; fill = b in PHRASE_END or b == 59
    soft = sc in ('one', 'once'); v = lambda x: x*rng.uniform(.88, 1.06)
    if sc == 'one' and j >= 2: e = .6
    # kick: four on the floor in the big scenes, syncopated in the pocket ones
    if sc in ('count', 'world', 'top', 'face', 'loop', 'songs') : ks = [0, 4, 8, 12] + ([14] if b % 2 else [7])
    elif sc == 'once': ks = [0, 8]
    elif sc == 'artists' and j < 4: ks = [0, 4, 8, 12]
    else: ks = [0, 7, 10] if b % 2 == 0 else [0, 6, 10, 13]
    for s in ks: B['kick'].add(T(b, s), KICK, (1 if s % 4 == 0 else .72)*(.8 if soft else 1))
    # backbeat
    if not (sc == 'one' and j < 1):
        for s in (4, 12):
            if fill and s == 12 and not soft: continue
            if sc == 'once': B['perc'].add(T(b, s), PEDAL, .5, .1); B['snare'].add(T(b, s), CLAP, .30); continue
            B['snare'].add(T(b, s, .001), SNARE, v(.82 if not soft else .5), -.03)
            if e > .7: B['snare'].add(T(b, s)+.004, CLAP, v(.62), .08)
    if e >= .6 and sc != 'once':
        for s in ([7, 9, 15] if b % 2 else [2, 7, 15]): B['snare'].add(T(b, s, .002), SNARE[:int(.09*SR)]*np.linspace(1, 0, int(.09*SR)), v(.13), .05)
    # hats: accents on the off-beats, soft swung 16ths between
    for s in range(16):
        if fill and s >= 12 and not soft: continue
        if s % 4 == 2 and e > .55: B['hats'].add(T(b, s), HATO[s//4 % 2][:int((.20 if sc != 'top' else .3)*SR)], v(.34), .22)
        elif s % 2 == 0: B['hats'].add(T(b, s, .001), HATC[rng.integers(4)], v(.34 if s % 4 else .22), .22)
        elif e > .5: B['hats'].add(T(b, s, .0015), HATC[rng.integers(4)], v(.15), .22)
        if e > .65 or sc == 'once': B['perc'].add(T(b, s, .002), SHK[rng.integers(5)], v(.26 if s % 2 == 0 else .15), -.45)
        if sc in ('world', 'top', 'face', 'loop') and s % 4 == 2: B['perc'].add(T(b, s), TAMB[rng.integers(3)], v(.22), -.3)
    # congas
    if sc in ('year', 'world', 'genres', 'top', 'face', 'loop'):
        for s, c, g in [(3, 'hi', .28), (6, 'sl', .25), (7, 'lo', .34), (10, 'hi', .22), (11, 'hi', .3), (14, 'lo', .36), (15, 'sl', .2)]:
            B['perc'].add(T(b, s, .002), CNG[c], v(g), .4 if c != 'lo' else .25)
    if sc == 'clock':   # tick, tock
        for s in range(0, 16, 2): B['perc'].add(T(b, s), BLOCK[1175 if s % 4 == 0 else 880], .30 if s % 4 == 0 else .20, -.55 if s % 4 == 0 else .55)
    # fills run into the next scene instead of stopping
    if fill and not soft:
        for s, d, g in ([(10, 190, .4), (12, 190, .6), (13, 150, .6), (14, 118, .7), (15, 92, .8)] if b % 2 else [(12, None, .5), (13, None, .45), (14, None, .65), (14.5, None, .55), (15, None, .85)]):
            if d: B['perc'].add(T(b, s), TOM[d], g*.75, (150-d)/110)
            else: B['snare'].add(T(b, s), SNARE, g)
    if b in IMPACT or b == 56 and MODE == 'web': B['fx'].add(T(b, 0), CRASH, .5 if b != 56 else .25)
    if b in (8, 14, 26, 30, 36, 46): B['fx'].add(T(b, 0), CRASH[:int(1.2*SR)]*np.linspace(1, 0, int(1.2*SR))[:, None], .22)

    # bass
    o = 12 if root < 31 else 0; R = root + (12 if root < 28 else 0)
    if sc == 'once': pat = [(0, 0, 6, 0, 0, .8), (8, 7, 3, 0, 0, .55), (12, 12, 3, 0, 0, .5)]
    elif sc == 'one' and j < 2: pat = [(0, 0, 2.6, 0, 0, .9), (6, 7, 1, 0, 0, .6), (8, 0, 1.6, 0, 0, .8), (14, 10, 1, 0, 2, .6)]
    elif sc in ('world', 'top') or (sc == 'face' and j in (2, 3, 4)): # octave disco engine
        pat = [(0, 0, 1.6, 0, 0, 1), (2, 12, .8, 1, 0, .7), (4, 0, 1.6, 0, 0, .9), (6, 12, .8, 1, 0, .7), (8, 0, 1.6, 0, 0, .95), (10, 12, .8, 1, 0, .7), (11, 7, .8, 0, 0, .6), (12, 0, 1.4, 0, 0, .9), (14, 12, .8, 1, 0, .75), (15, 7 if b % 2 else 10, .8, 0, 0, .6)]
    elif sc == 'artists' and j < 4: pat = [(s, 0 if s % 4 else 0, 1.2, 0, 0, .95 if s % 4 == 0 else .7) for s in range(0, 14, 2)] + [(14, 12, .7, 1, 0, .8), (15, 11, .7, 0, 0, .6)]
    else:              # slap pocket
        pat = [(0, 0, 2.3, 0, 0, 1), (3, 12, .55, 1, 0, .75), (5, 0, .6, 0, 0, .5), (6, 7, 1, 0, 0, .75), (8, 0, 1.3, 0, 0, .95), (10, 12, .55, 1, 0, .85), (11, 10, .8, 0, 0, .65), (13, 7, .8, 0, 0, .6), (14, 10, .9, 0, 2, .75)]
    for s, off, L, pop, sl, g in pat:
        if fill and s >= 13 and nxt: m = nxt + (12 if nxt < 28 else 0) + (-1 if s >= 14 else 2)
        else: m = R + off
        B['bass'].add(T(b, s, .0012), bass(m, round(L*STEP, 4), pop, sl), g)

    # chicken-scratch guitar with an auto-wah applied on the bus
    if e > .55 and sc not in ('one',):
        scr = {2: 0, 3: 1, 6: 0, 7: 1, 9: 1, 10: 0, 11: 1, 13: 1, 14: 0, 15: 1} if b % 2 == 0 else {1: 1, 2: 0, 5: 1, 6: 0, 7: 1, 10: 0, 11: 1, 12: 1, 14: 0, 15: 1}
        for s, mute in scr.items():
            for q, m in enumerate(up[:3]):
                B['gtr'].add(T(b, s, .0015)+q*.0035*(1 if s % 2 == 0 else -1)+.004, pluck(m, .055 if mute else .15, mute, s % 3), v(.42 if mute else .62), -.5)

    # rhodes: a held chord with a syncopated answer
    kv = .9 if soft or sc == 'clock' else .62
    for q, m in enumerate(keys):
        B['keys'].add(T(b, 0)+q*.004, rhodes(m, round((6.5 if not soft else 14)*STEP, 4), .9 if soft else 1.1), kv*.30)
        if not soft:
            for s, L in ((7, 2.2), (10, 3.2)) if b % 2 == 0 else ((6, 1.2), (11, 3)): B['keys'].add(T(b, s)+q*.003, rhodes(m, round(L*STEP, 4), 1.4), kv*.24)
    if sc in ('one', 'once', 'clock'):  # little bells
        for s, k in ((3, 2), (6, 1), (11, 2)) if b % 2 == 0 else ((2, 0), (7, 2), (10, 1), (14, 2)):
            B['keys'].add(T(b, s), rhodes(up[k]+12, .25, 1.7), .15)

    # strings: pads underneath, a soaring line on the choruses
    if sc in ('world', 'top', 'once', 'face', 'loop', 'artists'):
        for m in up: B['strings'].add(T(b, 0)-.02, string(m if sc != 'once' else m-0, round(BAR*.98, 4), .16 if sc != 'once' else .5), .26 if sc != 'once' else .34)
    if sc in ('world', 'top'):
        line = [[(0, 81, 6), (6, 84, 6), (12, 83, 4)], [(0, 86, 6), (6, 83, 6), (12, 79, 4)], [(0, 83, 6), (6, 79, 6), (12, 78, 4)], [(0, 76, 4), (4, 81, 4), (8, 84, 8)],
                [(0, 81, 6), (6, 84, 6), (12, 86, 4)], [(0, 86, 6), (6, 83, 6), (12, 86, 4)], [(0, 88, 8), (8, 86, 4), (12, 84, 4)], [(0, 83, 8), (8, 80, 8)]]
        L = line[j] if sc == 'world' else [line[0], line[1], line[2], line[3], [(0, 81, 6), (6, 84, 6), (12, 88, 4)], [(0, 86, 6), (6, 83, 4), (10, 80, 6)]][j]
        for s, m, d in L: B['strings'].add(T(b, s)-.02, string(m, round(d*STEP*1.02, 4), .06), .40); B['strings'].add(T(b, s)-.02, string(m-12, round(d*STEP*1.02, 4), .06), .24)
    if sc == 'artists' and j < 4:  # rising tension
        for q, s in enumerate(range(0, 16, 4)): B['strings'].add(T(b, s), string([69, 72, 76, 77][q]+[0, 2, 3, 5][j], round(STEP*3.4, 4), .03), .34)

    # brass
    hits = {'count': {0: [(0, 1.4), (3, 1), (6, 3)], 2: [(0, 1.2), (6, 1), (8, 1), (11, 3.5)]}, 'year': {4: [(0, 5)], 5: [(6, 1), (8, 1), (10, 1), (12, 3)]},
            'songs': {k: [(0, 2.4), (3, 1), (6, 1), (10, 1), (12, 2.6)] for k in range(4)}, 'artists': {4: [(0, 6), (10, 1), (12, 1), (14, 1.6)], 5: [(0, 1), (3, 1), (6, 4)]},
            'top': {0: [(0, 3)], 1: [(10, 1), (12, 1), (14, 1.5)], 3: [(6, 1), (8, 1), (10, 1), (12, 3)], 4: [(0, 2)], 5: [(0, 1), (4, 1), (8, 1), (10, 1), (12, 3)]},
            'world': {0: [(0, 3)], 3: [(12, 1), (14, 1.5)], 7: [(8, 1), (10, 1), (12, 3)]}, 'face': {0: [(0, 1.4), (3, 1), (6, 3)], 3: [(12, 1), (14, 1.5)], 5: [(6, 1), (8, 1), (11, 3)]},
            'genres': {1: [(12, 1), (14, 1.5)], 3: [(6, 1), (8, 1), (10, 1), (12, 3)]}, 'loop': {1: [(12, 1), (14, 1.5)], 3: [(6, 1), (8, 1), (11, 3)]}}.get(sc, {}).get(j, [])
    for s, L in hits:
        for m in (up[0], up[1], up[2], up[0]+12): B['brass'].add(T(b, s), brass(m, round(L*STEP*.9, 4), 1 if L >= 3 else 0), .40 if L < 3 else .46)

    # the year scene plays the eleven months as a rising scale, one per swung 8th
    if sc == 'year' and j < 2:
        for k in range(11):
            if k // 8 == j:
                m = [69, 72, 74, 76, 79, 81, 84, 86, 88, 91, 93][k]
                B['keys'].add(T(b, (k % 8)*2), rhodes(m, .3, 2.2), .42); B['keys'].add(T(b, (k % 8)*2), rhodes(m-12, .3, 1.8), .26)

HOOK = [(0, 0, 76, 2.6), (0, 3, 79, 2.6), (0, 6, 81, 3.6), (0, 10, 79, 1.6), (0, 12, 76, 1.6), (0, 14, 74, 1.6), (1, 0, 76, 5), (1, 6, 72, 1.6), (1, 8, 74, 1.6), (1, 10, 76, 4.5)]
ANS  = [(2, 0, 76, 2.6), (2, 3, 79, 2.6), (2, 6, 81, 3.6), (2, 10, 84, 3.4), (2, 14, 83, 1.6), (3, 0, 80, 3), (3, 4, 83, 1.6), (3, 6, 80, 1.6), (3, 8, 76, 5)]
at = lambda b0, ns: [(b0+b, s, m, L) for b, s, m, L in ns]
lead_line(at(SC['count'], HOOK), .8); lead_line(at(SC['count'], ANS), .8)
lead_line(at(SC['year']+2, HOOK), .55)
lead_line(at(SC['genres'], [(0, 2, 69, 1), (0, 3, 72, 1.6), (0, 6, 74, 1), (0, 7, 75, 1), (0, 8, 76, 3), (0, 12, 74, 1.6), (0, 14, 72, 1.6), (1, 0, 74, 3), (1, 4, 72, 1.4), (1, 6, 69, 4),
                             (2, 2, 69, 1), (2, 3, 72, 1.6), (2, 6, 76, 1.6), (2, 8, 79, 2.6), (2, 11, 81, 4), (3, 0, 78, 3), (3, 4, 76, 1.4), (3, 6, 74, 4)]), .7)
lead_line(at(SC['artists']+4, HOOK), .75, True)
lead_line(at(SC['top'], [(3, 0, 76, 2.6), (3, 3, 79, 2.6), (3, 6, 81, 6)]), .5, True)
FACE_ANS = [(2, 0, 76, 2.6), (2, 3, 79, 2.6), (2, 6, 81, 3.6), (2, 10, 84, 5), (3, 0, 83, 3), (3, 4, 86, 1.6), (3, 6, 83, 1.6), (3, 8, 79, 5)]
lead_line(at(SC['face'], HOOK), .8, True); lead_line(at(SC['face'], FACE_ANS), .8, True)
lead_line(at(SC['face']+2, [ANS[i] for i in range(len(ANS))]), .7, True)
if MODE == 'web': lead_line(at(SC['loop'], HOOK), .5)

# needle, risers and reverse cymbals into the big moments
def riser(b_end, bars, g=.5):
    n = int(bars*BAR*SR); t = np.linspace(0, 1, n); x = noise(n); y = np.zeros(n); k = 2048
    f = 350*(9000/350)**t
    y = ladder(x*.5, f*1.2, 2.2, SR); y = y - ladder(x*.5, f*.5, .3, SR)
    tone = saw(110*8**t, n)*.10*t**2
    B['fx'].add(T(b_end, 0) - bars*BAR, np.stack([y*(1-.3*np.sin(t*40)), y*(1+.3*np.sin(t*40))], 1)*(t**2.2)[:, None] + tone[:, None], g)
for be, bars, g in ((4, 1, .5), (12, 1, .45), (18, 1, .5), (34, 2, .55), (40, 2, .7), (50, 1, .6)): riser(be, bars, g)
rev = CRASH[:int(1.05*SR)][::-1]*np.linspace(0, 1, int(1.05*SR))[:, None]**1.5
for be in (4, 18, 40, 50): B['fx'].add(T(be, 0)-1.05, rev, .4)
for be in (4, 40, 50):    # sub boom
    t = tt(1.4); B['fx'].add(T(be, 0), fade(np.sin(2*np.pi*np.cumsum(38+55*np.exp(-t*9))/SR)*np.exp(-t*3)), .55)
if MODE == 'film':       # last chord
    for q, m in enumerate(CH['Am9'][1]+[76, 83]): B['keys'].add(T(56, 0)+q*.02, rhodes(m, 2.6, 1.2), .34)
    for m in CH['Am9'][2]: B['strings'].add(T(56, 0), string(m, 1.8, .03), .34); B['brass'].add(T(56, 0), brass(m, .5, 0), .5)
    B['kick'].add(T(56, 0), KICK, 1); B['snare'].add(T(56, 0), CLAP, .7); B['fx'].add(T(56, 0), CRASH, .6); B['bass'].add(T(56, 0), bass(33, 1.4, 0, 0), 1)

# vinyl surface
c = lp(noise(N), 5000)*.0045; pops = rng.random(N) < 3.2/SR
c2 = np.zeros(N); c2[pops] = rng.normal(0, .5, pops.sum()); c += bp(c2, 900, 7000)*.55
B['crackle'].add(0, np.stack([c, np.roll(c, 911)], 1))
t = tt(.5); B['fx'].add(0, fade(np.sin(2*np.pi*np.cumsum(42+50*np.exp(-t*20))/SR)*np.exp(-t*11)), .5)

# -- mix --------------------------------------------------------------------
def ir(d, lo, hi, dec, seed):
    r = np.random.default_rng(seed); n = int(d*SR); t = np.arange(n)/SR
    x = r.standard_normal((n, 2))*np.exp(-t*dec)[:, None]; x = lp(hp(x, lo), hi); x[:int(.012*SR)] *= .15
    return x/np.sqrt((x**2).sum(0))
def wet(x, i): return np.stack([fftconvolve(x[:, k], i[:, k])[:N] for k in (0, 1)], 1)
PLATE, ROOM = ir(2.4, 350, 6500, 2.9, 1), ir(.5, 250, 8000, 13, 2)

# auto-wah on the guitar bus: the filter opens on every beat
g = B['gtr'].d; tn = np.arange(N)/SR; beat = (tn % (STEP*4))/(STEP*4)
fc = 900 + 2100*np.exp(-beat*3.2)*(.75+.25*np.sin(2*np.pi*tn/(BAR*2)))
B['gtr'].d = np.stack([ladder(g[:, k].astype(float)*1.2, fc, 2.6, SR) for k in (0, 1)], 1)*2.0 + hp(g, 2200)*.35
# ensemble widening
def chorus(x, depth=.0022, rate=.6, base=.009):
    o = x.copy(); idx = np.arange(N)
    for k, ph in ((0, 0), (1, 1.6)):
        d = (base + depth*np.sin(2*np.pi*rate*tn + ph))*SR; o[:, k] += .7*np.interp(idx-d, idx, x[:, k])
    return o*.72
B['strings'].d = chorus(B['strings'].d); B['keys'].d = chorus(B['keys'].d, .0014, .9)
# dotted-8th echo on the lead
L = B['lead'].d; d8 = int(STEP*3*SR); e = np.zeros_like(L)
for k in range(1, 5): e[d8*k:] += lp(L[:-d8*k], 3800/k**.4)[:, ::(-1 if k % 2 else 1)]*np.array([1.2, .7])*.36**k
B['lead'].d = L + e*1.1

env = np.zeros(N); k = np.abs(B['kick'].d[:, 0]); a = np.exp(-1/(.085*SR)); env = lfilter([1-a], [1, -a], k); env /= env.max()
duck = lambda amt: (1-amt*np.clip(env*1.6, 0, 1))[:, None]
# mix by target level: RMS (dBFS) of each stem while it is actually playing
LEVEL = dict(kick=-19.5, snare=-24.5, hats=-35, perc=-32, bass=-20, gtr=-30, keys=-26, strings=-26.5, brass=-25.5, lead=-23.5, fx=-27, crackle=-52)
def active_rms(x):
    k = int(.4*SR); e = np.sqrt((x[:len(x)//k*k]**2).mean(1).reshape(-1, k).mean(1)); e = e[e > e.max()*.12]
    return np.sqrt((e**2).mean())
SEND = dict(snare=(.10, .25), perc=(.05, .2), hats=(0, .06), gtr=(.08, .12), keys=(.16, .05), strings=(.30, 0), brass=(.20, .12), lead=(.17, 0), fx=(.2, 0))
B['bass'].d = B['bass'].d*duck(.45); B['strings'].d = hp(B['strings'].d, 260)*duck(.35); B['keys'].d = hp(B['keys'].d, 170)*duck(.22)
B['lead'].d = hp(B['lead'].d, 300); B['brass'].d = hp(B['brass'].d, 260); B['hats'].d = hp(B['hats'].d, 5000)
mix = np.zeros((N, 2)); sp = np.zeros((N, 2)); sr_ = np.zeros((N, 2)); stems = {}
for n_, b_ in B.items():
    x = b_.d*(10**(LEVEL[n_]/20)/active_rms(b_.d)); mix += x; stems[n_] = x
    p, r = SEND.get(n_, (0, 0)); sp += x*p; sr_ += x*r
mix += wet(sp, PLATE)*1.0 + wet(sr_, ROOM)*1.0

def master(x):
    x = hp(x, 32); x = x - .18*bp(x, 45, 85, 1)
    x = x + .22*hp(x, 5200, 1) - .16*bp(x, 220, 420, 1)       # air, less mud
    # harmonics so the bass line reads on laptop and phone speakers
    lowb = bp(x, 55, 240); x = x + .30*bp(np.tanh(lowb*5)/2.2, 280, 1100)
    pk = np.maximum(np.abs(x[:, 0]), np.abs(x[:, 1])); at_, re = np.exp(-1/(.012*SR)), np.exp(-1/(.16*SR))
    g = comp(pk, at_, re, .34, .30); x = x*g[:, None]
    x = x*.95/np.percentile(np.abs(x), 99.7)
    return limit(np.tanh(x*.9)/np.tanh(.9)*.93, .93)
@njit(cache=True)
def comp(pk, a, r, th, slope):
    e = 0.0; g = np.ones(len(pk))
    for i in range(len(pk)):
        c_ = a if pk[i] > e else r; e = c_*e + (1-c_)*pk[i]
        if e > th: g[i] = (th/e)**slope
    return g
@njit(cache=True)
def _lim(x, ceil, look, rel):
    n = len(x); g = 1.0; out = np.zeros_like(x)
    need = np.ones(n)
    for i in range(n):
        m = max(abs(x[i, 0]), abs(x[i, 1])); need[i] = ceil/m if m > ceil else 1.0
    mn = 1.0
    for i in range(n):
        mn = 1.0
        for q in range(0, look, 4):
            if i+q < n and need[i+q] < mn: mn = need[i+q]
        g = mn if mn < g else min(1.0, g + (1-g)*rel)
        out[i, 0] = min(ceil, max(-ceil, x[i, 0]*g)); out[i, 1] = min(ceil, max(-ceil, x[i, 1]*g))
    return out
def limit(x, c): return _lim(np.ascontiguousarray(x), c, 128, .0006)

ride = np.ones(N)
for k_, db in dict(one=-3.5, count=0, year=-1.6, clock=-2.6, world=-.4, genres=-1.4, artists=-1.2, songs=-.4, top=.6, once=-4, face=.6, loop=-.6).items():
    ride[int(SC[k_]*BAR*SR):] = 10**(db/20)
ride = lp(np.concatenate([np.full(SR, ride[0]), ride]), 6, 1)[SR:]
m = master(mix)*ride[:, None]*.74
L_ = int((60*BAR if MODE == 'web' else 57*BAR+1.6)*SR); m = m[:L_]
if MODE == 'film': k = int(2.2*SR); m[-k:] *= np.linspace(1, 0, k)[:, None]**1.5
wavfile.write(OUT, SR, (m*32767).astype(np.int16))
if '--stems' in sys.argv:
    for n_, x in stems.items(): print(f'{n_:8s} rms {20*np.log10(np.sqrt((x[int(4*BAR*SR):int(46*BAR*SR)]**2).mean())+1e-9):6.1f} dB')
