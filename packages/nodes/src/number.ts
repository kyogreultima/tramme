// A number layer (plan I12): a value written as the project's language writes it (separators, currency, percent,
// "1.2M", a duration, a date, a time of day), counting from one value to another by its progress, or running on its
// own in time (a countdown, a clock). Shown plainly as it counts, rolled like the counter's wheels, on mechanical
// wheels (each one turned by the one before it), or on split flaps.

import { countValue, VALUE_FORMATS, writeValue, type Host, type NodeType, type Paint, type ValueFormat } from '@tramme/core';
import { canvasPaint } from './paint.ts';
import { alignX, cells, counter, measureCtx, runWidth, setType, TYPE, type TypeProps } from './text.ts';

export type NumberStyle = 'count' | 'roll' | 'mechanical' | 'flap';

export interface NumberProps extends TypeProps {
  from: string; to: string; progress: number; mode: 'progress' | 'timer'; rate: number;
  format: ValueFormat; decimals: number; currency: string; unit: string; sign: boolean; grouping: boolean;
  style: NumberStyle; plate: Paint | null; ascent: number; lineHeight: number;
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

const optionsOf = (p: NumberProps, host: Pick<Host, 'lang'>) => ({ format: p.format, decimals: p.decimals, currency: p.currency, unit: p.unit, sign: p.sign, grouping: p.grouping, lang: host.lang });
const DIGIT = /\p{Nd}/u;
/** a digit as the language writes it */
const digitOf = (n: number, lang?: string) => writeValue(((n % 10) + 10) % 10, { lang, grouping: false });

/**
 * The turn of each wheel of an odometer at a value counted in units of its last digit: the last wheel turns with
 * the value; each other one only while the wheels after it all pass from 9 to 0 (plan I12). k counts the places
 * from the last digit; the turn is 0..1 from its digit to the next.
 */
export function wheelTurn(units: number, k: number): { digit: number; turn: number } {
  const v = Math.max(0, units), unit = 10 ** k, digit = Math.floor(v / unit + 1e-9) % 10;
  if (k === 0) return { digit, turn: v - Math.floor(v + 1e-9) };
  return { digit, turn: Math.max(0, Math.min(1, (v % unit) - (unit - 1))) };
}

/** the figures on wheels by place value, each turned by the one before it */
function drawMechanical(ctx: CanvasRenderingContext2D, p: NumberProps, host: Host) {
  const now = numberNow(p, host), d = Math.max(0, Math.round(p.decimals));
  const units = Math.abs(now.value) * 10 ** d, whole = Math.floor(units + 1e-7);
  // the layout (its separators, its currency, its unit) from the value the wheels rest on
  const text = writeValue(Math.sign(now.value || 1) * whole / 10 ** d, optionsOf(p, host));
  setType(ctx, p, host);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const chars = [...text], widths = cells(ctx, text, 0);
  let cw = 0;
  for (const g of '0123456789') cw = Math.max(cw, ctx.measureText(g).width);
  const top = -p.size * p.ascent, h = p.size * p.lineHeight;
  let x = alignX(p.align, widths.reduce((a, b) => a + b, 0)), k = chars.filter((c) => DIGIT.test(c)).length;
  chars.forEach((ch, i) => {
    const cx = x + widths[i] / 2;
    x += widths[i];
    if (!DIGIT.test(ch)) { ctx.fillText(ch, cx, 0); return; }
    k--;
    const { digit, turn } = wheelTurn(units, k);
    if (turn <= 0) { ctx.fillText(digitOf(digit, host.lang), cx, 0); return; }
    ctx.save();
    ctx.beginPath(); ctx.rect(cx - cw, top, cw * 2, h); ctx.clip();
    ctx.fillText(digitOf(digit, host.lang), cx, -turn * h);
    ctx.fillText(digitOf(digit + 1, host.lang), cx, (1 - turn) * h);
    ctx.restore();
  });
}

/** the cells of split flaps: a figure's card as wide as the widest digit and its margins, a sign at its own width */
function flapCells(ctx: CanvasRenderingContext2D, p: NumberProps, chars: string[]) {
  let cw = 0;
  for (const g of '0123456789') cw = Math.max(cw, ctx.measureText(g).width);
  const pad = p.size * 0.08, cell = cw + pad * 2, gap = p.size * 0.06;
  const widths = chars.map((c) => (DIGIT.test(c) ? cell : Math.max(cw * 0.5, ctx.measureText(c).width)));
  return { cw, cell, gap, widths, total: widths.reduce((s, w) => s + w, 0) + gap * Math.max(0, chars.length - 1) };
}

/** the figures on split flaps: each one that changes falls in two halves, the old top folding onto the new bottom */
function drawFlaps(ctx: CanvasRenderingContext2D, p: NumberProps, host: Host) {
  const now = numberNow(p, host);
  const prev = now.still ? now.text : writeValue(now.shown + (now.falling ? now.step : -now.step), optionsOf(p, host));
  const a = [...prev], b = [...now.text], n = Math.max(a.length, b.length);
  // paired from the right, so the units fall onto the units
  const pairs = Array.from({ length: n }, (_, i) => ({ from: a[a.length - n + i] ?? '', to: b[b.length - n + i] ?? '' }));
  setType(ctx, p, host);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const top = -p.size * p.ascent, h = p.size * p.lineHeight, mid = top + h / 2;
  const { cell, gap, widths, total } = flapCells(ctx, p, pairs.map((q) => (DIGIT.test(q.from) && !DIGIT.test(q.to) ? q.from : q.to || q.from)));
  const ink = ctx.fillStyle, card = p.plate ? canvasPaint(ctx, p.plate) : null;
  // each fall takes the first 40 % of its step
  const u = now.still ? 1 : Math.min(1, now.phase / 0.4);
  const half = (ch: string, cx: number, w: number, upper: boolean, squash = 1) => {
    ctx.save();
    ctx.beginPath(); ctx.rect(cx - w / 2, upper ? top : mid, w, h / 2); ctx.clip();
    if (squash !== 1) { ctx.translate(0, mid); ctx.scale(1, Math.max(0.001, squash)); ctx.translate(0, -mid); }
    if (card) { ctx.fillStyle = card; ctx.beginPath(); ctx.roundRect(cx - w / 2, top, w, h, p.size * 0.08); ctx.fill(); }
    ctx.fillStyle = ink;
    if (ch) ctx.fillText(ch, cx, 0);
    ctx.restore();
  };
  let x = alignX(p.align, total);
  pairs.forEach((q, i) => {
    const w = widths[i], cx = x + w / 2, isCell = w === cell;
    x += w + gap;
    if (!isCell) { if (q.to) ctx.fillText(q.to, cx, 0); return; }
    if (q.from === q.to || u >= 1) { half(q.to, cx, w, true); half(q.to, cx, w, false); return; }
    // behind: the new top above, the old bottom below; then the flap: the old top folding down, the new bottom opening
    half(q.to, cx, w, true);
    half(q.from, cx, w, false);
    if (u < 0.5) half(q.from, cx, w, true, 1 - u * 2); else half(q.to, cx, w, false, u * 2 - 1);
  });
  // the line between the halves
  if (card) { ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(alignX(p.align, total), mid - Math.max(1, p.size * 0.012) / 2, total, Math.max(1, p.size * 0.012)); ctx.restore(); }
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
    style: { type: 'enum', default: 'count', options: ['count', 'roll', 'mechanical', 'flap'], label: 'Style', description: 'count: the figures change in place; roll: they roll like a counter\'s wheels; mechanical: each wheel turned by the one before it, as an odometer; flap: split flaps that fall' },
    plate: { type: 'paint', default: '#1C1F24', nullable: true, label: 'Flap colour', description: 'the cards of the split flaps' },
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
    const w = Math.max(...texts.map((s) => (p.style === 'flap' ? flapCells(ctx, p, [...s]).total : runWidth(ctx, s, p))));
    return { x: alignX(p.align, w), y: -p.size * p.ascent, w, h: p.size * p.lineHeight };
  },
  render: {
    canvas2d(ctx, p, host) {
      // wheels by place value need figures that count in tens: a duration, a date or an hour rolls instead
      const decimal = p.format === 'number' || p.format === 'currency' || p.format === 'percent';
      if (p.style === 'mechanical' && decimal) { drawMechanical(ctx, p, host); return; }
      if (p.style === 'flap') { drawFlaps(ctx, p, host); return; }
      if (p.style === 'roll' || p.style === 'mechanical') { counter.render.canvas2d!(ctx, { ...p, ...rolled(p, host), turns: 0 }, host); return; }
      setType(ctx, p, host);
      const s = numberNow(p, host).text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(s, alignX(p.align, runWidth(ctx, s, p)), 0);
    },
  },
};
