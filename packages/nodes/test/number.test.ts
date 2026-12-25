import { describe, expect, it } from 'vitest';
import { numberNode, numberNow } from '../src/index.ts';

const defaults = Object.fromEntries(Object.entries(numberNode.props).map(([k, d]) => [k, d.default])) as any;
/** a canvas that writes down what it is asked to write */
const recorder = () => {
  const said: string[] = [];
  const ctx: any = new Proxy({ said }, {
    get: (t: any, k) => (k in t ? t[k] : k === 'fillText' ? (s: string) => said.push(s) : k === 'measureText' ? (s: string) => ({ width: s.length * 10 }) : () => {}),
    set: (t: any, k, v) => { t[k] = v; return true; },
  });
  return { ctx, said };
};
const host = (t: number, lang = 'fr') => ({ t, layerIn: 0, lang, asset: () => 'sans-serif' }) as any;

describe('the number layer (plan I12)', () => {
  it('writes 1 234,50 € in French and €1,234.50 in English', () => {
    const p = { ...defaults, from: '0', to: '1234,5', format: 'currency', currency: 'EUR', decimals: 2 };
    const fr = recorder(); numberNode.render.canvas2d!(fr.ctx, p, host(0, 'fr'));
    expect(fr.said.map((s) => s.replace(/[\u00A0\u202F]/g, ' '))).toEqual(['1 234,50 €']);
    // the same value typed the English way, in an English project
    const en = recorder(); numberNode.render.canvas2d!(en.ctx, { ...p, to: '1,234.5' }, host(0, 'en'));
    expect(en.said).toEqual(['€1,234.50']);
  });
  it('counts down from 1:00 to 0:00 on its own, and rests at zero', () => {
    const p = { ...defaults, from: '1:00', to: '0:00', mode: 'timer', rate: -1, format: 'duration' };
    const at = (t: number) => { const r = recorder(); numberNode.render.canvas2d!(r.ctx, p, host(t, 'en')); return r.said.join(''); };
    expect([at(0), at(0.4), at(1), at(30), at(59.5), at(60), at(90)]).toEqual(['1:00', '1:00', '0:59', '0:30', '0:01', '0:00', '0:00']);
  });
  it('rolls: from its last step to this one, running; resting once arrived', () => {
    const p = { ...defaults, from: '1:00', to: '0:00', mode: 'timer', rate: -1, format: 'duration', style: 'roll' };
    expect(numberNow(p, host(1.1, 'en')).phase).toBeCloseTo(0.1, 5);
    const mid = recorder(); numberNode.render.canvas2d!(mid.ctx, p, host(1.1, 'en'));
    // in the middle of its roll, the colon holds and figures of both steps show
    expect(mid.said).toContain(':');
    const rest = recorder(); numberNode.render.canvas2d!(rest.ctx, p, host(90, 'en'));
    expect(rest.said.join('')).toBe('0:00');
    const start = recorder(); numberNode.render.canvas2d!(start.ctx, p, host(0, 'en'));
    expect(start.said.join('')).toBe('1:00');
  });
});
