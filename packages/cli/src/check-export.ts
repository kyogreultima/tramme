// tramme check-export <doc> --format lottie|svg --t 0.5,1.5: how faithful an
// export is. Lottie is played back by lottie-web (the reference player), SVG
// is drawn by Chrome (an animated SVG stopped at each instant); both are
// compared with Tramme's own frames at the same instants. The export is made
// by the render page, as `tramme export` makes it (its layers drawn by code
// recorded or drawn as pictures; a project with code converted in the page's
// sandbox). Both sides drop what a vector file cannot carry (motion blur,
// finishing effects) so the comparison is like for like.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { upgradeDoc, type TrammeDoc } from '@tramme/core';
import { launch, openDoc } from './browser.ts';
import { compareFiles } from './compare.ts';
import { vectorOnPage } from './jobs.ts';
import { readConfig, Server, serveFile } from './server.ts';

const require = createRequire(import.meta.url);

export interface CheckExportOptions { compId?: string; outlineText?: boolean; animated?: boolean }

/** the lowest PSNR over the instants checked (Infinity when every picture matched exactly) */
export async function checkExport(file: string, format: 'lottie' | 'svg', times: number[], outDir: string, opts: CheckExportOptions = {}): Promise<number> {
  const { compId } = opts;
  const doc: TrammeDoc = upgradeDoc(JSON.parse(fs.readFileSync(file, 'utf8')));
  const cfg = readConfig(path.resolve(file));
  const server = new Server(cfg);
  const plain: TrammeDoc = structuredClone(doc);
  for (const c of Object.values(plain.compositions)) {
    c.effects = [];
    if (c.motionBlur) c.motionBlur = { samples: 1, shutter: 0 };
  }
  const comp = doc.compositions[compId ?? doc.root];
  const vector = { ...(opts.outlineText ? { text: 'outline' as const } : {}), ...(opts.animated && format === 'svg' ? { animated: true } : {}) };
  const lottieJs = path.join(path.dirname(require.resolve('lottie-web/package.json')), 'build/player/lottie.min.js');
  let svgNow = '', lottieNow = '';
  server.use((req, res, url) => {
    if (url.pathname === '/__tramme/lib/lottie.js') { serveFile(req, res, lottieJs); return true; }
    if (url.pathname === '/__tramme/check.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body style="margin:0;background:#000"><div id="c" style="width:${comp.width}px;height:${comp.height}px"></div><script src="/__tramme/lib/lottie.js"></script></body></html>`);
      return true;
    }
    if (url.pathname === '/__tramme/check.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end(svgNow); return true; }
    // the Lottie file read by the player from here: a file with pictures can be larger than a message to the page may carry
    if (url.pathname === '/__tramme/check.json') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(lottieNow); return true; }
    return false;
  });
  const port = await server.start();
  const { browser, page } = await launch();
  fs.mkdirSync(outDir, { recursive: true });
  const stem = path.basename(file).replace(/(\.tramme)?\.json$/, '');
  const warnings = new Set<string>();
  let worst = Infinity;
  try {
    await openDoc(page, port, '/project/' + encodeURIComponent(path.basename(file)), compId);
    await page.evaluate((a) => (window as any).TRAMME.load(a.d, a.c), { d: plain as any, c: compId });
    // like for like: the other player draws no watermark
    await page.evaluate(() => (window as any).TRAMME.watermark(false));
    const other = await browser.newPage();
    await other.setViewport({ width: comp.width, height: comp.height });
    // a Lottie file, or an animated SVG, made once and stopped at each instant; an SVG still made at each instant
    const once = format === 'lottie' || vector.animated ? await vectorOnPage(page, format, 0, compId, vector) : null;
    once?.warnings.forEach((w) => warnings.add(w));
    let lottie: { fr: number } | null = null;
    if (format === 'lottie') {
      lottieNow = once!.text;
      lottie = { fr: Number(/"fr":\s*([\d.]+)/.exec(lottieNow)?.[1] ?? comp.fps) };
      fs.writeFileSync(path.join(outDir, `${stem}.lottie.json`), lottieNow);
      console.log(`Lottie ${(lottieNow.length / 1024 / 1024).toFixed(1)} MB`);
      await other.goto(`http://127.0.0.1:${port}/__tramme/check.html`);
      await other.evaluate(() => new Promise<void>((done, fail) => {
        const anim = (window as any).lottie.loadAnimation({ container: document.getElementById('c'), renderer: 'svg', loop: false, autoplay: false, path: '/__tramme/check.json' });
        (window as any).anim = anim;
        anim.addEventListener('DOMLoaded', () => done());
        anim.addEventListener('data_failed', () => fail(new Error('the Lottie file could not be read')));
      }));
    } else if (once) {
      svgNow = once.text;
      fs.writeFileSync(path.join(outDir, `${stem}_animated.svg`), once.text);
      await other.goto(`http://127.0.0.1:${port}/__tramme/check.svg`);
    }
    console.log(`${'image'.padEnd(10)} ${'PSNR'.padStart(7)} ${'moy.'.padStart(6)} ${'max'.padStart(4)} ${'>16'.padStart(8)}`);
    for (const t of times) {
      const a = path.join(outDir, `${stem}_tramme_${t.toFixed(3)}.png`), b = path.join(outDir, `${stem}_${format}_${t.toFixed(3)}.png`);
      const e: string = await page.evaluate((x) => (window as any).TRAMME.still(x, { samples: 1 }), t);
      fs.writeFileSync(a, Buffer.from(e.split(',')[1], 'base64'));
      if (lottie) await other.evaluate((frame) => (window as any).anim.goToAndStop(frame, true), t * lottie.fr);
      else if (once) await other.evaluate((ms) => { for (const an of document.getAnimations()) { an.pause(); an.currentTime = ms; } }, t * 1000);
      else {
        const r = await vectorOnPage(page, 'svg', t, compId, vector);
        r.warnings.forEach((w) => warnings.add(w));
        svgNow = r.text;
        fs.writeFileSync(b.replace(/\.png$/, '.svg'), r.text);
        await other.goto(`http://127.0.0.1:${port}/__tramme/check.svg`);
      }
      await other.screenshot({ path: b as `${string}.png`, clip: { x: 0, y: 0, width: comp.width, height: comp.height } });
      const d = compareFiles(a, b, { diffOut: path.join(outDir, `${stem}_${format}_diff_${t.toFixed(3)}.png`) });
      worst = Math.min(worst, d.psnr);
      console.log(`${t.toFixed(3).padEnd(10)} ${(Number.isFinite(d.psnr) ? d.psnr.toFixed(1) : 'inf').padStart(7)} ${d.mean.toFixed(2).padStart(6)} ${String(d.max).padStart(4)} ${(d.over * 100).toFixed(3).padStart(7)}%`);
    }
    for (const w of warnings) console.log(`  attention : ${w}`);
  } finally {
    await browser.close();
    server.close();
  }
  return worst;
}
