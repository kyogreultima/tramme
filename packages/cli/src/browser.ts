// Headless Chrome with the GPU (ANGLE on the system's own graphics: D3D11 under Windows, Metal on a
// Mac, Vulkan under Linux when the machine has a graphics device, the software renderer otherwise),
// sRGB forced, LCD text off: renders are identical from one machine to the next.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';

/** the folders under `dir`, the newest name first (versions of a browser downloaded by a test tool) */
const versions = (dir: string): string[] => { try { return fs.readdirSync(dir).sort().reverse().map((d) => path.join(dir, d)); } catch { return []; } };

/**
 * Where a Chrome may be on this system, in the order it is taken (plan E6): CHROME_PATH, the
 * installed Chrome, Chromium and Edge, then the browsers Puppeteer and Playwright download for tests.
 */
export function chromeCandidates(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, home = os.homedir()): string[] {
  const local = env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local');
  const cache = platform === 'darwin' ? path.join(home, 'Library', 'Caches') : platform === 'win32' ? local : env.XDG_CACHE_HOME ?? path.join(home, '.cache');
  const installed = platform === 'win32' ? [
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', path.join(local, 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files/Chromium/Application/chrome.exe', path.join(local, 'Chromium/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ] : platform === 'darwin' ? [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', path.join(home, 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
  ] : [
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
    '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable',
  ];
  // Puppeteer's cache (~/.cache/puppeteer/chrome/<platform>-<version>/chrome-<platform>/…) and Playwright's (ms-playwright/chromium-<n>/chrome-<platform>/…)
  const inside = platform === 'win32' ? ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe'] : platform === 'darwin'
    ? ['chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']
    : ['chrome-linux64/chrome', 'chrome-linux/chrome'];
  const downloaded = [
    ...versions(path.join(env.PUPPETEER_CACHE_DIR ?? path.join(home, '.cache', 'puppeteer'), 'chrome')),
    ...versions(path.join(env.PLAYWRIGHT_BROWSERS_PATH ?? path.join(cache, 'ms-playwright'))).filter((d) => /chromium-\d/.test(path.basename(d))),
  ].flatMap((d) => inside.map((p) => path.join(d, p)));
  return [env.CHROME_PATH, ...installed, ...downloaded].filter((p): p is string => !!p);
}

/** the first Chrome found on this system (chromeCandidates), undefined when there is none */
export const findChrome = (candidates = chromeCandidates()) => candidates.find((p) => fs.existsSync(p));

export const CHROME = findChrome();

/** what ANGLE draws with: the system's own graphics, the software renderer on a Linux machine without a graphics device */
export function angleFor(platform: NodeJS.Platform = process.platform, gpu = fs.existsSync('/dev/dri')): string {
  return platform === 'win32' ? 'd3d11' : platform === 'darwin' ? 'metal' : gpu ? 'vulkan' : 'swiftshader';
}

/** the message of a run that requires Chrome (TRAMME_REQUIRE_CHROME=1, the CI) and has none: the tests that draw would be skipped, and the run green */
export const chromeRequired = (found: string | null | undefined = CHROME, env: NodeJS.ProcessEnv = process.env): string | null =>
  env.TRAMME_REQUIRE_CHROME === '1' && !found ? `TRAMME_REQUIRE_CHROME is set and no Chrome was found (looked in: ${chromeCandidates(env).slice(0, 6).join(', ')}…). The tests that draw would be skipped: install Chrome or set CHROME_PATH.` : null;

/**
 * Offline: every request but the local render server's fails (a proxy that is not there: Chrome sends only loopback past a proxy, and
 * WebRTC kept off UDP). The renderer of the exports in the cloud sets TRAMME_OFFLINE: a project's code runs on the
 * render page at full speed, as a host application runs its plugins, and reaches nothing beyond the project.
 */
export const OFFLINE_ARGS = ['--proxy-server=http://127.0.0.1:9', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'];

/** The renderer image runs as root; Chromium refuses to start there with its sandbox enabled. */
export function chromeArgs(root = process.getuid?.() === 0, offline = process.env.TRAMME_OFFLINE === '1'): string[] {
  return [
    ...(root ? ['--no-sandbox'] : []),
    ...(offline ? OFFLINE_ARGS : []),
    `--use-angle=${angleFor()}`, '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required', '--force-color-profile=srgb', '--disable-lcd-text',
    '--window-size=1920,1080',
  ];
}

/** args: more for Chrome (the memory tests' --js-flags=--expose-gc) */
export async function launch({ quiet = true, args = [] as string[] } = {}): Promise<{ browser: Browser; page: Page }> {
  if (!CHROME) throw new Error('Chrome not found (set CHROME_PATH to point to it)');
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    protocolTimeout: 0,
    args: [...chromeArgs(), ...args],
    defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 },
  });
  const page = await browser.newPage();
  page.on('console', (m) => { if (!quiet || m.type() === 'error' || m.type() === 'warn') console.log('[page]', m.text()); });
  page.on('pageerror', (e) => console.error('[page error]', (e as Error).message));
  return { browser, page };
}

export interface DocInfo {
  title: string; comp: string; width: number; height: number; fps: number; duration: number; frames: number;
  markers: { id: string; t: number; kind?: string; label?: string }[];
}

/** the project's code drawn in its sandbox rather than on the render page (tramme render --isolate) */
let isolation = false;
export function isolateProjects(on: boolean) { isolation = on; }

/** open the runtime page on a document and wait until it is ready */
export async function openDoc(page: Page, port: number, docUrlPath: string, comp?: string, { deep = false, hdr, scale, fps }: { deep?: boolean; hdr?: 'pq' | 'hlg'; scale?: number; fps?: number } = {}): Promise<DocInfo> {
  const q = new URLSearchParams({ doc: docUrlPath });
  if (comp) q.set('comp', comp);
  // an export at more than 8 bits: the layers drawn at half floats (RendererOptions.deep)
  if (deep) q.set('deep', '1');
  // the frames read as an HDR signal
  if (hdr) q.set('hdr', hdr);
  // the film at another size or rate than the composition's (--size, --fps), the document unchanged
  if (scale && scale !== 1) q.set('scale', String(scale));
  if (fps) q.set('fps', String(fps));
  if (isolation) q.set('isolate', '1');
  await page.goto(`http://127.0.0.1:${port}/__tramme/?${q}`);
  await page.evaluate(() => (window as any).TRAMME.ready);
  return page.evaluate(() => (window as any).TRAMME.info());
}
