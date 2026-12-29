// Marks to line the exported sounds up elsewhere (plan M14): a beep two
// seconds before the film starts (the « 2-pop » of the cutting rooms), one
// frame long, the same in every file; or the composition's markers written in
// each WAV file as cue points, which sound editors show as markers.

/** the silence before the film that holds the beep */
export const POP_LEAD = 2;

/** the channels with two seconds before them, a 1 kHz beep at −20 dBFS for one frame at their very start */
export function withPop(channels: Float32Array[], rate: number, fps: number): Float32Array[] {
  const lead = Math.round(POP_LEAD * rate), beep = Math.max(1, Math.round(rate / fps)), a = 10 ** (-20 / 20);
  return channels.map((ch) => {
    const out = new Float32Array(lead + ch.length);
    for (let i = 0; i < beep; i++) out[i] = a * Math.sin((2 * Math.PI * 1000 * i) / rate);
    out.set(ch, lead);
    return out;
  });
}

/** the markers that fall in the exported span, as cue points: their sample from its start, their label */
export function cuesOf(markers: { t: number; label?: string }[] | undefined, from: number, to: number, rate: number, lead = 0): { sample: number; label: string }[] {
  return (markers ?? []).filter((m) => m.t >= from - 1e-6 && m.t <= to + 1e-6).sort((a, b) => a.t - b.t)
    .map((m, i) => ({ sample: Math.round((m.t - from + lead) * rate), label: m.label?.trim() || `Marker ${i + 1}` }));
}

const ascii = (s: string) => new TextEncoder().encode(s);

/**
 * A WAV file with cue points: a « cue » chunk with one point a marker and a
 * « LIST adtl » chunk with their labels, after its data; the RIFF size
 * written again. A WAV with no cue given comes back as it was.
 */
export function wavWithCues(wav: Uint8Array, cues: { sample: number; label: string }[]): Uint8Array {
  if (!cues.length) return wav;
  const pad = (n: number) => n + (n & 1);
  const cue = new DataView(new ArrayBuffer(8 + 4 + cues.length * 24));
  cue.setUint32(0, 0x20657563, true); // 'cue '
  cue.setUint32(4, 4 + cues.length * 24, true);
  cue.setUint32(8, cues.length, true);
  cues.forEach((c, i) => {
    const o = 12 + i * 24;
    cue.setUint32(o, i + 1, true); // its id
    cue.setUint32(o + 4, c.sample, true); // its position
    cue.setUint32(o + 8, 0x61746164, true); // 'data'
    cue.setUint32(o + 12, 0, true); cue.setUint32(o + 16, 0, true);
    cue.setUint32(o + 20, c.sample, true); // its sample offset
  });
  const labels = cues.map((c, i) => { const text = ascii(`${c.label.replace(/[^\x20-\x7e]/g, '?')}\0`), size = 4 + text.length, b = new Uint8Array(8 + pad(size)), v = new DataView(b.buffer); b.set(ascii('labl')); v.setUint32(4, size, true); v.setUint32(8, i + 1, true); b.set(text, 12); return b; });
  const listSize = 4 + labels.reduce((n, b) => n + b.length, 0), list = new Uint8Array(8 + listSize), lv = new DataView(list.buffer);
  list.set(ascii('LIST')); lv.setUint32(4, listSize, true); list.set(ascii('adtl'), 8);
  let o = 12;
  for (const b of labels) { list.set(b, o); o += b.length; }
  const body = pad(wav.length), out = new Uint8Array(body + cue.byteLength + list.length);
  out.set(wav); out.set(new Uint8Array(cue.buffer), body); out.set(list, body + cue.byteLength);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return out;
}
