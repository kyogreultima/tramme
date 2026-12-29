// The known film the export read-backs use (plan E8), in the browser and on the command line.

const RATE = 48_000;
/** 2 s of sound, silent, then a 1 kHz tone from 1 s exactly */
export function beepWav(at = 1, seconds = 2): Buffer {
  const n = Math.round(seconds * RATE), out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = Math.round(at * RATE); i < n; i++) out.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 1000 * i) / RATE) * 16000), 44 + i * 2);
  return out;
}
/** the known film: a square crossing the frame over a background, the beep under it */
export function knownFilm(background: string | null = '#203040', fps = 30) {
  return {
    schema: 'tramme/1', meta: { title: 'known' }, tokens: {}, root: 'main',
    assets: { beep: { type: 'audio', src: 'beep.wav' } },
    compositions: { main: { name: 'main', width: 320, height: 180, fps, duration: 2, background, motionBlur: { samples: 1, shutter: 0 },
      order: ['sound', 'sq'],
      layers: {
        sound: { type: 'audio', props: { audio: 'beep' } },
        sq: { type: 'shape.rect', transform: { position: { $k: [{ t: 0, v: [40, 90] }, { t: 2, v: [280, 90] }] } }, props: { size: [60, 60], fill: '#F59E0B' } },
      } } },
  };
}
