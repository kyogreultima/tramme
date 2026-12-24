// One table of the files a project takes (plan C17): the project's rules, its archive, the local
// server, the desktop app and the editor all read it, and none lists a format the others refuse.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { acceptOf, ASSET_FORMATS, extensionOf, extensionsOf, formatOf, isMedia, mimeOf, pathIssue } from '../src/index.ts';
import { MIME as SERVER_MIME } from '../../cli/src/server.ts';

const root = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));

describe('the one table of formats', () => {
  it('is what a project takes under assets/, with the type it is served with', () => {
    for (const [ext, f] of Object.entries(ASSET_FORMATS)) {
      expect(pathIssue(`assets/a.${ext}`), ext).toBeNull();
      expect(mimeOf(`assets/a.${ext}`)).toBe(f.mime);
      expect(isMedia(`assets/a.${ext}`), ext).toBe(f.kind === 'audio' || f.kind === 'video' || ext === 'glb');
    }
    expect(pathIssue('assets/a.avi')).not.toBeNull();
  });

  it('takes the Matroska and M4V videos the editor\u2019s player reads', () => {
    expect(['mkv', 'm4v'].map((e) => formatOf(`clip.${e}`)?.kind)).toEqual(['video', 'video']);
    expect(extensionOf('C:\\films\\take.final.MKV')).toBe('mkv');
  });

  it('gives a file input the types and extensions of the kinds asked', () => {
    const accept = acceptOf('video').split(',');
    expect(accept).toContain('video/*');
    for (const e of extensionsOf('video')) expect(accept).toContain(`.${e}`);
    expect(accept).not.toContain('.png');
  });

  it('is served by the local server with the same types', () => {
    for (const [ext, f] of Object.entries(ASSET_FORMATS)) expect(SERVER_MIME[`.${ext}`], ext).toBe(f.mime);
  });

  // the desktop app's list of assets itself: apps/editor/test/desktop-format.test.ts
  it('is served by the desktop app with a type for each, its media sent in parts', () => {
    const rs = readFileSync(root('apps/desktop/src-tauri/src/format.rs'), 'utf8');
    const mime = rs.slice(rs.indexOf('pub fn mime_of'));
    for (const ext of Object.keys(ASSET_FORMATS)) expect(mime, ext).toMatch(new RegExp(`"${ext}"[^=]*=>`));
    const media = /fn is_media[\s\S]*?matches!\(ext\.as_str\(\),([^)]*)\)/.exec(rs)![1];
    expect([...media.matchAll(/"([a-z0-9]+)"/g)].map((m) => m[1]).sort()).toEqual(extensionsOf('audio', 'video').sort());
  });
});
