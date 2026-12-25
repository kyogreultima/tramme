import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { angleFor, CHROME, chromeArgs, chromeCandidates, chromeRequired, findChrome, launch, OFFLINE_ARGS } from '../src/browser.ts';

describe('Chromium launch options', () => {
  it('allows Chromium to start as root in the renderer container', () => {
    expect(chromeArgs(true)).toContain('--no-sandbox');
    expect(chromeArgs(false)).not.toContain('--no-sandbox');
  });

  it('cuts the render page off the network only when asked (the renderer of the exports in the cloud)', () => {
    expect(chromeArgs(false, true)).toEqual(expect.arrayContaining(OFFLINE_ARGS));
    expect(chromeArgs(false, false).some((a) => a.startsWith('--proxy-server'))).toBe(false);
  });

  it.skipIf(!CHROME)('offline, a page reaches the local render server and nothing else', async () => {
    const local = http.createServer((_req, res) => res.writeHead(200, { 'access-control-allow-origin': '*' }).end('local'));
    await new Promise<void>((r) => local.listen(0, '127.0.0.1', r));
    const port = (local.address() as AddressInfo).port;
    const before = process.env.TRAMME_OFFLINE;
    process.env.TRAMME_OFFLINE = '1';
    const { browser, page } = await launch();
    try {
      await page.goto(`http://127.0.0.1:${port}/`);
      const reach = (url: string) => page.evaluate((u) => fetch(u).then((r) => r.text()).catch(() => 'blocked'), url);
      expect(await reach(`http://127.0.0.1:${port}/`)).toBe('local');
      expect(await reach('https://example.com/')).toBe('blocked');
      expect(await reach('http://169.254.169.254/latest/meta-data/')).toBe('blocked');
      expect(await reach('http://metadata/')).toBe('blocked');
    } finally {
      await browser.close();
      local.close();
      if (before === undefined) delete process.env.TRAMME_OFFLINE; else process.env.TRAMME_OFFLINE = before;
    }
  }, 60_000);
});

describe('finding Chrome (plan E6)', () => {
  it('looks for Chrome, Chromium and Edge, then the browsers of Puppeteer and Playwright', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-home-'));
    try {
      const linux = chromeCandidates({}, 'linux', home);
      expect(linux).toEqual(expect.arrayContaining(['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge']));
      expect(chromeCandidates({}, 'darwin', home)).toEqual(expect.arrayContaining(['/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']));
      expect(chromeCandidates({ LOCALAPPDATA: 'C:/Users/x/AppData/Local' }, 'win32', home)).toEqual(expect.arrayContaining(['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', path.join('C:/Users/x/AppData/Local', 'Chromium/Application/chrome.exe')]));
      // a Chrome downloaded by Puppeteer, the newest first, and one by Playwright
      const old = path.join(home, '.cache/puppeteer/chrome/linux-120.0.0/chrome-linux64/chrome'), recent = path.join(home, '.cache/puppeteer/chrome/linux-131.0.0/chrome-linux64/chrome');
      const pw = path.join(home, '.cache/ms-playwright/chromium-1140/chrome-linux/chrome');
      for (const f of [old, recent, pw]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); }
      const found = chromeCandidates({}, 'linux', home);
      expect(found.indexOf(recent)).toBeLessThan(found.indexOf(old));
      expect(found).toContain(pw);
      expect(findChrome([path.join(home, 'none'), recent, pw])).toBe(recent);
      // CHROME_PATH first
      expect(chromeCandidates({ CHROME_PATH: '/x/chrome' }, 'linux', home)[0]).toBe('/x/chrome');
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
  });

  it('draws with the graphics of each system, in software on a Linux machine without a graphics device', () => {
    expect(angleFor('win32')).toBe('d3d11');
    expect(angleFor('darwin')).toBe('metal');
    expect(angleFor('linux', true)).toBe('vulkan');
    expect(angleFor('linux', false)).toBe('swiftshader');
    expect(chromeArgs()).toContain(`--use-angle=${angleFor()}`);
  });

  it('fails a run that requires Chrome when none is found, with what to do', () => {
    expect(chromeRequired(null, { TRAMME_REQUIRE_CHROME: '1' })).toMatch(/no Chrome was found.*install Chrome or set CHROME_PATH/);
    expect(chromeRequired('/usr/bin/google-chrome', { TRAMME_REQUIRE_CHROME: '1' })).toBeNull();
    expect(chromeRequired(null, {})).toBeNull();
  });
});

