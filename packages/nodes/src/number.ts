// A number layer (plan I12): a value written as the project's language writes it (separators, currency, percent,
// "1.2M", a duration, a date, a time of day), counting from one value to another by its progress, or running on its
// own in time (a countdown, a clock). Shown plainly as it counts, or rolled like the counter's wheels.

import { countValue, VALUE_FORMATS, writeValue, type Host, type NodeType, type ValueFormat } from '@tramme/core';
import { alignX, counter, measureCtx, runWidth, setType, TYPE, type TypeProps } from './text.ts';

export type NumberStyle = 'count' | 'roll';

export interface NumberProps extends TypeProps {
  from: string; to: string; progress: number; mode: 'progress' | 'timer'; rate: number;
  format: ValueFormat; decimals: number; currency: string; unit: string; sign: boolean; grouping: boolean;
  style: NumberStyle; ascent: number; lineHeight: number;
}

/** what the layer shows now, in its language: its value at its progress, or at its time since it began */
export function numberNow(p: NumberProps, host: Pick<Host, 't' | 'layerIn' | 'lang'>, progress = p.progress) {
  return countValue({
    from: p.from, to: p.to, progress, mode: p.mode, rate: p.rate, elapsed: host.t - (host.layerIn ?? 0),
    format: p.format, decimals: p.decimals, currency: p.currency, unit: p.unit, sign: p.sign, grouping: p.grouping, lang: host.lang,
  });
}

/** the props of the counter that rolls what the layer shows: from its start to its end, or (running) from its last step to this one */
function rolled(p: NumberProps, host: Host) {
  const now = numberNow(p, host);
  if (p.mode !== 'timer') return { from: numberNow(p, host, 0).text, to: numberNow(p, host, 1).text, progress: p.progress, direction: now.falling ? 'down' as const : 'up' as const };
  // the step before, written as this one is
  const prev = writeValue(now.shown + (now.falling ? now.step : -now.step), { format: p.format, decimals: p.decimals, currency: p.currency, unit: p.unit, sign: p.sign, grouping: p.grouping, lang: host.lang });
  // each step rolls in over its first third, then rests; not yet begun or arrived, it rests
  const u = now.still ? 1 : Math.min(1, now.phase / 0.35), eased = 1 - (1 - u) ** 3;
  return { from: prev, to: now.text, progress: eased, direction: now.falling ? 'down' as const : 'up' as const };
}

export const numberNode: NodeType<NumberProps> = {
  type: 'text.number', title: 'Number', category: 'Text',
  props: {
    from: { type: 'string', default: '0', label: 'Start value', description: 'a number, a duration (1:30), a time of day (14:05) or a date (2024-05-01)' },
    to: { type: 'string', default: '100', label: 'End value', description: 'where it counts to; running in time, where it stops (empty: never)' },
    progress: { type: 'number', default: 1, label: 'Progress', min: 0, max: 1, step: 0.01, description: 'how far from the start value to the end value; key it from 0 to 1 to count' },
    mode: { type: 'enum', default: 'progress', options: ['progress', 'timer'], label: 'Counting', description: 'by its progress, or on its own in time from the start value at its rate (a countdown, a clock)' },
    rate: { type: 'number', default: 1, step: 0.1, label: 'Rate', description: 'running in time: how much it changes each second (-1 for a countdown)' },
    format: { type: 'enum', default: 'number', options: VALUE_FORMATS, label: 'Format' },
    decimals: { type: 'number', default: 0, min: 0, max: 6, step: 1, label: 'Decimals' },
    currency: { type: 'string', default: 'USD', label: 'Currency', description: 'its three-letter code (EUR, XOF, USD...), for the currency format' },
    unit: { type: 'string', default: '', label: 'Unit', description: 'written after the number: km, kg, °C...' },
    sign: { type: 'bool', default: false, label: 'Plus sign', description: 'a + before a value above zero' },
    grouping: { type: 'bool', default: true, label: 'Thousands separators' },
    style: { type: 'enum', default: 'count', options: ['count', 'roll'], label: 'Style', description: 'count: the figures change in place; roll: they roll like a counter\'s wheels' },
    ...TYPE,
    tracking: { ...TYPE.tracking, default: -0.02 },
    ascent: { ...counter.props.ascent },
    lineHeight: { ...counter.props.lineHeight },
  },
  bounds(p, host) {
    const ctx = measureCtx();
    setType(ctx, p, host);
    // a box that holds still as it counts: the wider of its two ends; running, what it shows
    const texts = p.mode === 'timer' ? [numberNow(p, host).text] : [numberNow(p, host, 0).text, numberNow(p, host, 1).text];
    const w = Math.max(...texts.map((s) => runWidth(ctx, s, p)));
    return { x: alignX(p.align, w), y: -p.size * p.ascent, w, h: p.size * p.lineHeight };
  },
  render: {
    canvas2d(ctx, p, host) {
      if (p.style === 'roll') { counter.render.canvas2d!(ctx, { ...p, ...rolled(p, host), turns: 0 }, host); return; }
      setType(ctx, p, host);
      const s = numberNow(p, host).text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(s, alignX(p.align, runWidth(ctx, s, p)), 0);
    },
  },
};
