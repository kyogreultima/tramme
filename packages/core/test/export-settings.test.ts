// The settings an export carries to the online render (plan D20), read the same by the editor, the
// Worker, the renderer and the command line.
import { describe, expect, it } from 'vitest';
import { cloudArgs, cloudFile, cloudFromQuery, cloudQuery, readCloudSettings, transparentDoc } from '../src/export-settings.ts';

describe('cloud settings', () => {
  it('keeps what is valid and leaves out the rest', () => {
    expect(readCloudSettings({ format: 'webm', level: 'high', size: '720p', fps: 25, from: 1, to: 4, transparent: true })).toEqual({ format: 'webm', level: 'high', size: '720p', fps: 25, from: 1, to: 4, transparent: true });
    expect(readCloudSettings({ format: 'avi', level: 'huge', size: 'big', fps: 0, from: 3, to: 2, transparent: true })).toEqual({});
    // an MP4 keeps no transparency
    expect(readCloudSettings({ transparent: true })).toEqual({});
    expect(readCloudSettings(null)).toEqual({});
  });

  it('goes through a query and comes back the same', () => {
    const s = readCloudSettings({ format: 'gif', size: '50%', fps: 12, from: 0.5, transparent: true });
    expect(cloudFromQuery(new URLSearchParams(cloudQuery(s)))).toEqual(s);
  });

  it("gives the command line's flags", () => {
    expect(cloudArgs({ format: 'mov', level: 'max', size: '4k', fps: 60, from: 2, to: 5, transparent: true })).toEqual(['--format', 'mov', '--quality', 'max', '--size', '4k', '--fps', '60', '--from', '2', '--to', '5', '--transparent']);
    expect(cloudArgs({})).toEqual(['--format', 'mp4']);
  });

  it('names the file of each format', () => {
    expect([cloudFile('webm').ext, cloudFile('png').ext, cloudFile('mov').mime, cloudFile().mime]).toEqual(['webm', 'png.zip', 'video/quicktime', 'video/mp4']);
  });

  it('leaves the background out of a copy', () => {
    const doc = { compositions: { a: { background: '#123' } } };
    expect(transparentDoc(doc, 'a').compositions.a.background).toBeNull();
    expect(doc.compositions.a.background).toBe('#123');
  });
});
