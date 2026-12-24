// The encoder's answers kept for the session (plan D2): its first answer can take seconds, the same
// question asked again does not go back to the browser.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let calls: string[] = [];
beforeEach(() => {
  calls = [];
  vi.resetModules();
  vi.stubGlobal('VideoEncoder', class {
    static async isConfigSupported(config: { codec: string; width: number; height: number }) {
      calls.push(`${config.codec}@${config.width}x${config.height}`);
      return { supported: config.codec.startsWith('avc') || config.codec.startsWith('vp09'), config };
    }
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('the encoder asked once a session', () => {
  it('a second check of the same configuration does not ask the browser again', async () => {
    const { encodableVideo, encoderKnown, videoCodecsOf } = await import('../src/encoders.ts');
    expect(encoderKnown('mp4', 1920, 1080)).toBe(false);
    const first = await encodableVideo(videoCodecsOf('mp4'), { width: 1920, height: 1080 });
    const asked = calls.length;
    expect(first).toBe('avc');
    expect(asked).toBeGreaterThan(0);
    expect(encoderKnown('mp4', 1920, 1080)).toBe(true);
    expect(await encodableVideo(videoCodecsOf('mp4'), { width: 1920, height: 1080 })).toBe('avc');
    expect(calls.length).toBe(asked);
    // another size is another question
    await encodableVideo(videoCodecsOf('mp4'), { width: 1280, height: 720 });
    expect(calls.length).toBeGreaterThan(asked);
  });

  it('the panel asks ahead, and the export then finds the answer kept', async () => {
    const { encodableVideo, encoderKnown, videoCodecsOf, warmEncoder } = await import('../src/encoders.ts');
    warmEncoder('webm', 1080, 1920);
    // asked at once, before the answer is waited for
    expect(calls.length).toBeGreaterThan(0);
    const asked = calls.length;
    await encodableVideo(videoCodecsOf('webm'), { width: 1080, height: 1920 });
    expect(calls.length).toBe(asked);
    expect(encoderKnown('webm', 1080, 1920)).toBe(true);
    // a GIF has no video encoder to warm
    warmEncoder('gif', 640, 360);
    expect(calls.length).toBe(asked);
  });

});
