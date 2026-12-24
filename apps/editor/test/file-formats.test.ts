// @vitest-environment happy-dom
// The editor reads the one table of formats everywhere (plan C17): the resources, the home screen,
// the assistant and the menus take the same files; a video or sound this browser cannot decode is
// refused at import with what to do; an animated GIF or WebP is told and offered as a video.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASSET_FORMATS, extensionsOf } from '@tramme/project';
import { kindOf } from '../src/sources.ts';
import { ATTACHABLE } from '../src/ui/composer.tsx';
import { animationOf, verdictOf } from '../src/file-checks.ts';

const src = (p: string) => readFileSync(resolve(import.meta.dirname, '../src', p), 'utf8');

describe('one list of formats in the editor', () => {
  it('names each file of the table as the table does', () => {
    for (const [ext, f] of Object.entries(ASSET_FORMATS)) {
      const k = kindOf({ name: `a.${ext}` });
      if (['image', 'audio', 'video', 'document', 'model'].includes(f.kind)) expect(k, ext).toBe(f.kind);
      else expect(k, ext).toBe('file');
    }
  });

  it('lets the assistant take every picture, sound and video the resources take', () => {
    for (const e of extensionsOf('image', 'audio', 'video', 'document', 'model')) expect(ATTACHABLE.split(','), e).toContain(`.${e}`);
  });

  it('keeps no list of its own in the places that took files', () => {
    for (const file of ['ui/LeftPanel.tsx', 'ui/Home.tsx', 'ui/composer.tsx', 'sources.ts', 'importer.ts', 'reading/tool.ts', 'moodboard.ts']) {
      expect(src(file), file).not.toMatch(/['"]mov['"]|\|mov\||\.mov[,'"]/);
    }
  });
});

describe('a media file checked at import', () => {
  it('refuses a picture this browser cannot decode, saying in which codec and what to do', () => {
    const v = verdictOf('take.mov', 'video', { video: { codec: 'prores', decodable: false } });
    expect(v && 'refuse' in v && v.refuse).toMatch(/prores.*H\.264 MP4/i);
  });
  it('imports a video whose sound cannot be decoded, saying it plays silent', () => {
    const v = verdictOf('take.mkv', 'video', { video: { codec: 'avc', decodable: true }, audio: { codec: 'ac3', decodable: false } });
    expect(v && 'warn' in v && v.warn).toMatch(/ac3/);
  });
  it('refuses a file with no picture or a sound it cannot read', () => {
    expect(verdictOf('a.mp4', 'video', { audio: { codec: 'aac', decodable: true } })).toHaveProperty('refuse');
    expect(verdictOf('a.m4a', 'audio', { unreadable: true })).toHaveProperty('refuse');
    expect(verdictOf('a.flac', 'audio', { audio: { codec: 'flac', decodable: true } })).toBeNull();
  });
});

describe('an animated picture', () => {
  // a 1×1 GIF of two pictures, the first with a transparent colour
  const gif = (pictures: number, transparent: boolean) => {
    const b = [...'GIF89a'].map((c) => c.charCodeAt(0));
    b.push(1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255);
    for (let i = 0; i < pictures; i++) {
      b.push(0x21, 0xf9, 4, transparent && i === 0 ? 1 : 0, 10, 0, 0, 0);
      b.push(0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0);
    }
    b.push(0x3b);
    return new Uint8Array(b);
  };
  const webp = (animated: boolean, frames: number, alpha: boolean) => {
    const chunk = (tag: string, body: number[]) => [...[...tag].map((c) => c.charCodeAt(0)), body.length, 0, 0, 0, ...body, ...(body.length & 1 ? [0] : [])];
    const body = [...[...'WEBP'].map((c) => c.charCodeAt(0)), ...chunk('VP8X', [(animated ? 2 : 0) | (alpha ? 16 : 0), 0, 0, 0, 0, 0, 0, 0, 0, 0]), ...chunk('ANIM', [0, 0, 0, 0, 0, 0])];
    for (let i = 0; i < frames; i++) body.push(...chunk('ANMF', new Array(17).fill(0)));
    return new Uint8Array([...[...'RIFF'].map((c) => c.charCodeAt(0)), body.length & 255, body.length >> 8, 0, 0, ...body]);
  };
  it('is told from a still one, with its transparency', () => {
    expect(animationOf(gif(2, true))).toEqual({ frames: 2, alpha: true });
    expect(animationOf(gif(3, false))).toEqual({ frames: 3, alpha: false });
    expect(animationOf(gif(1, true))).toBeNull();
    expect(animationOf(webp(true, 4, true))).toEqual({ frames: 4, alpha: true });
    expect(animationOf(webp(false, 0, false))).toBeNull();
    expect(animationOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
  });
});
