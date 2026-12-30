import { describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { Evaluator, fieldNames, fillFields, runChecks, type TrammeDoc } from '../src/index.ts';

const reg = builtinRegistry();
const doc = (text: unknown, meta: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  schema: 'tramme/1', meta: { title: 'Launch', ...meta }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 640, height: 360, fps: 30, duration: 10, order: ['t'], layers: { t: { type: 'text', name: 'Price', transform: { position: [320, 180] }, props: { text, size: 40 } } }, ...extra } },
}) as unknown as TrammeDoc;
const shown = (d: TrammeDoc, t = 0, data?: (id: string) => unknown) => new Evaluator(d, reg, { data }).frame(t).layers[0].props.text;

describe('text bound to data (plan I13)', () => {
  it('reads a project variable, written through a pattern', () => {
    expect(shown(doc('Only {{price|0,00 €}} today', { variables: { price: 12.5 } }))).toBe('Only 12,50 € today');
    expect(shown(doc('{{price|$0.00}}', { variables: { price: '12.5' } }))).toBe('$12.50');
    expect(fieldNames('{{a}} and {{ b | 0 }} and {{a}}')).toEqual(['a', 'b']);
  });
  it('shows a sample while the variable has none, and its name when nothing gives it', () => {
    expect(shown(doc('{{guest}}', { variables: { guest: { sample: 'Ada Lovelace' } } }))).toBe('Ada Lovelace');
    expect(shown(doc('Hello {{guest}}'))).toBe('Hello {{guest}}');
    expect(fillFields('Hi {{who}}', {}).missing).toEqual(['who']);
  });
  it('reads the time, the frame, the chapter and the title where it is shown', () => {
    const d = doc('{{title}} · {{chapter}} · {{time}} · {{frame}}', {}, { markers: [{ id: 'a', t: 0, kind: 'chapter', label: 'Intro' }, { id: 'b', t: 5, kind: 'chapter', label: 'Demo' }] });
    expect(shown(d, 1)).toBe('Launch · Intro · 0:01 · 30');
    expect(shown(d, 6.5)).toBe('Launch · Demo · 0:06 · 195');
  });
  it('reads a cell of a data asset, and a rich text run by run', () => {
    const data = (id: string) => (id === 'sales' ? [{ region: 'North', total: 120 }, { region: 'South', total: 80 }] : undefined);
    expect(shown(doc('{{sales.region}} {{sales.2.total}}'), 0, data)).toBe('North 80');
    expect(shown(doc([{ text: '{{n}}', style: { weight: 800 } }, { text: ' points' }], { variables: { n: 7 } }))).toEqual([{ text: '7', style: { weight: 800 } }, { text: ' points' }]);
  });
  it('reads the parameter of the component it sits in, and the row a distribution draws it for', () => {
    const d = doc('{{name}} – {{city}}') as any;
    d.compositions.card = { ...d.compositions.main, params: { name: { type: 'string', targets: [], default: 'Someone' } } };
    d.compositions.main = { ...d.compositions.main, order: ['grid'], layers: { grid: { type: 'comp', props: { comp: 'card' }, params: { name: 'Ada' }, distribute: { rows: 'people', layout: 'grid', columns: 2 } } } };
    const people = [{ city: 'Cotonou' }, { city: 'Lyon' }];
    const ev = new Evaluator(d, reg, { data: (id) => (id === 'people' ? people : undefined) });
    const inst = (ev.frame(0).layers[0].props.$instances as { instance: any }[]);
    expect(inst.map((x) => ev.frame(0, 'card', x.instance).layers[0].props.text)).toEqual(['Ada – Cotonou', 'Ada – Lyon']);
    // the component opened alone: its parameter's default, the row's column missing
    expect(ev.frame(0, 'card').layers[0].props.text).toBe('Someone – {{city}}');
  });
  it('names a field nothing gives, and a sample not yet replaced', async () => {
    const issues = await runChecks(doc('{{guest}} {{city}}', { variables: { guest: { sample: 'Ada' } } }), reg, 'main', { only: ['text-fields'] });
    expect(issues.map((i) => [i.severity, i.say?.params?.field]).sort()).toEqual([['info', '{{guest}}'], ['warning', '{{city}}']]);
  });
});

describe('a cell of a table brought in (plan P3)', () => {
  it('reads a column of the first row, or of row N, of a { columns, rows } table', () => {
    const table = { format: 'tramme/table', columns: [{ key: 'ville', type: 'string' }, { key: 'habitants', type: 'number' }], rows: [{ ville: 'Cotonou', habitants: 679012 }, { ville: 'Parakou', habitants: 255478 }] };
    const data = (id: string) => (id === 'villes' ? table : undefined);
    expect(shown(doc('{{villes.ville}}'), 0, data)).toBe('Cotonou');
    expect(shown(doc('{{villes.2.habitants}}'), 0, data)).toBe('255478');
  });
});
