/**
 * Renders the film to an MP4, frame by frame. Needs playwright and ffmpeg.
 *
 *   python3 scripts/wrapped/soundtrack.py film film.wav     # soundtrack with a proper ending
 *   npx vite                                                # or point --url at any running copy
 *   node scripts/wrapped/render-film.cjs --out wrapped.mp4 --audio film.wav [--size 390x693] [--scale 2.7693]
 *        [--fps 30] [--jobs 4] [--data wrapped.json] [--zone "New York" --tz America/New_York]
 */
const { chromium } = require('playwright');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const [w, h] = arg('size', '390x693').split('x').map(Number);
const fps = +arg('fps', 30), jobs = +arg('jobs', Math.max(1, os.cpus().length - 1)), scale = +arg('scale', 1080 / 390);
const audio = arg('audio'), out = arg('out', 'wrapped.mp4'), data = arg('data');
const from = +arg('from', 0), to = +arg('to', audio ? execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audio]).toString() : 120);

(async () => {
  const dir = fs.mkdtempSync(path.join(path.dirname(path.resolve(out)), 'frames-')), first = Math.round(from * fps), total = Math.floor(to * fps) - first;
  let next = 0; const t0 = Date.now();
  await Promise.all(Array.from({ length: jobs }, async () => {
    const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale, timezoneId: arg('tz', 'America/New_York') });
    if (data) await page.route('**/api/wrapped', (r) => r.fulfill({ contentType: 'application/json', body: fs.readFileSync(data) }));
    await page.goto(`${arg('url', 'http://localhost:5173')}/wrapped?film&zone=${encodeURIComponent(arg('zone', 'New York'))}`);
    await page.waitForSelector('html[data-ready]'); await page.waitForLoadState('networkidle');
    const cdp = await page.context().newCDPSession(page);
    for (;;) { // each worker takes short runs of consecutive frames
      const a = next; next += 30; if (a >= total) break;
      for (let i = a; i < Math.min(a + 30, total); i++) {
        await page.evaluate((t) => { window.__frame(t); return Promise.all([...document.images].map((im) => im.decode().catch(() => {}))).then(() => new Promise((r) => requestAnimationFrame(() => r()))); }, (first + i) / fps);
        const { data: png } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true });
        fs.writeFileSync(path.join(dir, `${String(i).padStart(5, '0')}.jpg`), Buffer.from(png, 'base64'));
      }
    }
    await browser.close();
  }));
  console.log(`${total} frames in ${Math.round((Date.now() - t0) / 1000)} s`);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-i', path.join(dir, '%05d.jpg'), ...(audio ? ['-ss', String(from), '-i', audio, '-c:a', 'aac', '-b:a', '256k', '-shortest'] : []),
    '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2,scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'medium', '-crf', arg('crf', '19'), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
  fs.rmSync(dir, { recursive: true, force: true }); process.exit(r.status ?? 1);
})();
