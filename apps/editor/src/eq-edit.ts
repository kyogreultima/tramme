// The ops of the graphic equaliser's panel (plan M3): its bands written in
// the layer's `eq`, the three former sliders folded into them and taken away,
// and what a band alone sounds like, played while its listen button is on.

import { bandsOf, EQ_MAX_FREQ, EQ_MAX_GAIN, EQ_MIN_FREQ, EQ_MIN_GAIN, flatBands, listenBands, pointer, staticValue, type EqBand, type Layer, type Op } from '@tramme/core';

const FORMER = ['eqLow', 'eqMid', 'eqMidFreq', 'eqHigh'] as const;

/** the layer's bands as the panel shows them */
export const layerBands = (layer: Layer | undefined): EqBand[] => bandsOf(layer?.props, staticValue);

/** the bands written over the layer's equaliser, the former sliders taken away (folded into them already) */
export function setBandsOps(compId: string, id: string, layer: Layer, bands: EqBand[]): Op[] {
  const base = pointer('compositions', compId, 'layers', id, 'props');
  return [
    { op: 'add', path: `${base}/eq`, value: bands.map((b) => ({ type: b.type, frequency: +b.frequency.toFixed(1), gain: +b.gain.toFixed(2), q: +b.q.toFixed(3), on: b.on })) },
    ...FORMER.filter((k) => layer.props && k in layer.props).map((k): Op => ({ op: 'remove', path: `${base}/${k}` })),
  ];
}

/** one band changed, kept within what the mixer takes */
export function bandChanged(bands: EqBand[], i: number, change: Partial<EqBand>): EqBand[] {
  return bands.map((b, j) => {
    if (j !== i) return b;
    const n = { ...b, ...change };
    return {
      ...n,
      frequency: Math.min(EQ_MAX_FREQ, Math.max(EQ_MIN_FREQ, n.frequency)),
      gain: Math.min(EQ_MAX_GAIN, Math.max(EQ_MIN_GAIN, n.gain)),
      q: Math.min(18, Math.max(0.1, n.q)),
    };
  });
}

/** the equaliser taken off: the sound as recorded */
export const flatOps = (compId: string, id: string, layer: Layer): Op[] => setBandsOps(compId, id, layer, flatBands());

/** the layer playing only what band i acts on (a draft, while the listen button is on) */
export function listenOps(compId: string, id: string, layer: Layer, band: EqBand): Op[] {
  const base = pointer('compositions', compId, 'layers', id, 'props');
  return [
    { op: 'add', path: `${base}/eq`, value: listenBands(band) },
    ...FORMER.filter((k) => layer.props && k in layer.props).map((k): Op => ({ op: 'remove', path: `${base}/${k}` })),
  ];
}
