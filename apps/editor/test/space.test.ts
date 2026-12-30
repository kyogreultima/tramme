// @vitest-environment happy-dom
// Room left (plan S13.4): what a project can let go of, the largest first and the trash last; a file goes when it fits
// with the margin kept free, or when the room is not known here; otherwise the question waits for an answer.

import { describe, expect, it } from 'vitest';
import type { TrammeDoc } from '@tramme/core';
import { fits, freeable, ROOM_MARGIN, roomAsk, roomFor, setRoomSource } from '../src/space.ts';

const file = (path: string, size: number) => ({ path, size, etag: '', modified: '' });

describe('what a project can let go of', () => {
  it('counts automatic versions, light copies and exports, never named versions', () => {
    const doc = { assets: { clip: { type: 'video', src: 'assets/clip.mp4', proxy: 'proxy-clip' }, 'proxy-clip': { type: 'video', src: 'assets/proxy/clip.mp4' } } } as unknown as TrammeDoc;
    const files = [file('assets/clip.mp4', 900), file('assets/proxy/clip.mp4', 300), file('renders/a.mp4', 500), file('versions/1.json', 40), file('versions/1.webp', 10), file('versions/2.json', 60)];
    const versions = [{ file: 'versions/1.json', thumb: 'versions/1.webp', label: 'auto', at: '', auto: true }, { file: 'versions/2.json', label: 'Mine', at: '' }];
    const out = freeable(files, doc, versions);
    expect(out.map((f) => [f.kind, f.bytes])).toEqual([['renders', 500], ['proxies', 300], ['versions', 50], ['trash', null]]);
    expect(out.find((f) => f.kind === 'versions')!.files).not.toContain('versions/2.json');
  });
});

describe('a file and the room', () => {
  it('fits with the margin kept free, or when the room is not known', () => {
    expect(fits(10, null)).toBe(true);
    expect(fits(10, ROOM_MARGIN + 10)).toBe(true);
    expect(fits(11, ROOM_MARGIN + 10)).toBe(false);
  });

  it('asks when it does not fit, and goes as answered', async () => {
    setRoomSource(async () => null);
    expect(await roomFor(1e9)).toBe(true);
    setRoomSource(async () => 1000);
    const asked = roomFor(5000);
    await new Promise((r) => setTimeout(r, 0));
    expect(roomAsk.value?.need).toBe(5000);
    roomAsk.value!.answer(false);
    expect(await asked).toBe(false);
    expect(roomAsk.value).toBeNull();
  });
});
