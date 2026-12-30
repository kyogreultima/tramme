// An editor for the tests that play it (plan E7): the one at TRAMME_EDITOR_URL when it is given,
// else one started here as `pnpm dev:local` starts it, on a free port, its projects in a folder of
// its own, stopped at the end. Chrome drives it; its console's errors are kept.

import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../../src/browser.ts';

const ROOT = path.resolve(import.meta.dirname, '../../../..');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const freePort = () => new Promise<number>((resolve, reject) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const port = (s.address() as net.AddressInfo).port; s.close(() => resolve(port)); });
  s.on('error', reject);
});

export interface Editor { url: string; stop(): Promise<void> }

/** the editor to play: given, or started (a minute at most for its first build) */
export async function startEditor(): Promise<Editor> {
  if (process.env.TRAMME_EDITOR_URL) return { url: process.env.TRAMME_EDITOR_URL.replace(/\/+$/, ''), stop: async () => {} };
  const port = await freePort(), state = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-editor-state-'));
  const child: ChildProcess = spawn(process.execPath, ['apps/editor/build.ts', '--dev', '--local'], {
    cwd: ROOT, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), TRAMME_STATE: state, TRAMME_NO_COMPANION: '1' },
  });
  let said = '';
  child.stdout!.on('data', (d) => { said = (said + d).slice(-4000); });
  child.stderr!.on('data', (d) => { said = (said + d).slice(-4000); });
  const url = `http://127.0.0.1:${port}`;
  const stop = async () => {
    try { if (child.pid) process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGTERM'); } catch { /* already gone */ }
    await sleep(500);
    fs.rmSync(state, { recursive: true, force: true });
  };
  for (let i = 0; i < 240; i++) {
    if (child.exitCode !== null) throw new Error(`the editor did not start:\n${said}`);
    try { if ((await fetch(`${url}/api/config`)).ok) return { url, stop }; } catch { /* not yet */ }
    await sleep(500);
  }
  await stop();
  throw new Error(`the editor did not answer in two minutes:\n${said}`);
}

/** a page of the editor on a new project, its guided tours off, the errors of its console kept */
/** launchWith: more for Chrome (the memory tests' garbage collection) */
export async function openProject(url: string, size: { width: number; height: number; duration?: number } = { width: 640, height: 360 }, viewport = { width: 1400, height: 900, touch: false }, launchWith: { args?: string[] } = {}) {
  const made = await fetch(`${url}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify({ name: 'Gestures', fps: 30, duration: 4, ...size }) });
  const { id } = await made.json() as { id: string };
  const { browser, page } = await launch({ quiet: true, ...launchWith });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|net::ERR_|proxy/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push((e as Error).message));
  // leaving with changes not yet written asks first: a reopening says yes, after the saves the test waited for
  page.on('dialog', (d) => { void d.accept(); });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('tramme.tours', JSON.stringify({ seen: {}, auto: false })); } catch { /* not the editor */ } });
  // the tests were written for the studio, the view of someone who has been here: a newcomer's simple view (plan S6.1) only where a test asks for it
  await page.evaluateOnNewDocument(() => {
    try { const p = JSON.parse(localStorage.getItem('tramme.preferences') ?? '{}'); if (!p.view) localStorage.setItem('tramme.preferences', JSON.stringify({ ...p, view: 'studio' })); } catch { /* not the editor */ }
  });
  await page.setViewport({ width: viewport.width, height: viewport.height, hasTouch: viewport.touch, isMobile: viewport.touch });
  const open = async () => {
    await page.goto(`${url}/p/${id}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForFunction(() => (window as any).__tramme?.S.doc.value && document.querySelector('canvas'), { timeout: 60_000 });
    await sleep(800);
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  };
  await open();
  return {
    id, page, errors, open,
    close: async () => { await browser.close(); await fetch(`${url}/api/projects/${id}`, { method: 'DELETE', headers: { origin: url } }).catch(() => {}); },
  };
}
