// The command line's exports read back (plan E8): the known film of the browser's test (a square
// crossing the frame, a beep from 1 s exactly) rendered by `tramme render` in each film format,
// then read as a player reads it: size, frames and length (verifyMedia), the beep at 1 s within
// 5 ms, a GIF's length, PNG pictures' count and transparency. Contributors without Chrome skip it.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import { FFMPEG } from '../src/media.ts';
import { mediaReport, verifyMedia } from '../src/verify-media.ts';
import { beepWav, knownFilm } from '../../../apps/editor/test/known-film.ts';

const MAIN = path.resolve(import.meta.dirname, '../src/main.ts');
/** the first instant a film's sound passes a tenth of its loudest, in seconds */
function onset(film: string): number | null {
  const pcm = spawnSync(FFMPEG, ['-v', 'error', '-i', film, '-vn', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 64e6 }).stdout;
  const n = pcm.length / 2;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i * 2)));
  for (let i = 0; i < n; i++) if (Math.abs(pcm.readInt16LE(i * 2)) > peak * 0.1) return i / 48_000;
  return null;
}

it.skipIf(!CHROME)('every film format of the command line, read back', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-cli-readback-'));
  try {
    fs.writeFileSync(path.join(dir, 'beep.wav'), beepWav());
    const doc = path.join(dir, 'document.tramme.json'), clear = path.join(dir, 'clear.tramme.json');
    fs.writeFileSync(doc, JSON.stringify(knownFilm()));
    fs.writeFileSync(clear, JSON.stringify(knownFilm(null)));
    const render = (file: string, format: string, out: string) => {
      const r = spawnSync(process.execPath, [MAIN, 'render', file, '--format', format, '--out', out, '--pages', '1'], { encoding: 'utf8' });
      expect(r.status, r.stderr).toBe(0);
      return out;
    };
    const bad: string[] = [];
    for (const format of ['mp4', 'webm', 'mov']) {
      const film = render(doc, format, path.join(dir, `film.${format}`));
      const check = await verifyMedia(film, { width: 320, height: 180, fps: 30, frames: 60, duration: 2 });
      if (!check.ok) bad.push(`${format}: ${mediaReport(check)}`);
      const at = onset(film);
      if (at === null || Math.abs(at - 1) > 0.005) bad.push(`${format}: the beep at ${at} s (1 ± 0.005 expected)`);
    }
    // a camera's 29.97 written as 30000/1001, read back at that rate and in step with its sound (plan N3)
    const ntsc = path.join(dir, 'ntsc.tramme.json');
    fs.writeFileSync(ntsc, JSON.stringify(knownFilm('#203040', 30000 / 1001)));
    for (const format of ['mp4', 'mov']) {
      const film = render(ntsc, format, path.join(dir, `ntsc.${format}`));
      const check = await verifyMedia(film, { width: 320, height: 180, fps: 30000 / 1001, frames: 60 });
      if (!check.ok) bad.push(`${format} at 29.97: ${mediaReport(check)}`);
      const at = onset(film);
      if (at === null || Math.abs(at - 1) > 0.005) bad.push(`${format} at 29.97: the beep at ${at} s (1 ± 0.005 expected)`);
    }
    const gif = render(doc, 'gif', path.join(dir, 'film.gif'));
    const length = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', gif], { encoding: 'utf8' }).stdout);
    if (Math.abs(length - 2) > 0.05) bad.push(`gif: ${length} s long (2 expected)`);
    const pictures = render(clear, 'png', path.join(dir, 'pictures'));
    const names = fs.readdirSync(pictures).filter((f) => f.endsWith('.png'));
    if (names.length !== 60) bad.push(`png: ${names.length} pictures (60 expected)`);
    const corner = spawnSync(FFMPEG, ['-v', 'error', '-i', path.join(pictures, names.sort()[0]), '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'], { encoding: 'buffer' }).stdout;
    if (corner[3] !== 0) bad.push(`png: the corner's alpha is ${corner[3]} (0 expected: no background)`);
    expect(bad).toEqual([]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}, 300_000);
