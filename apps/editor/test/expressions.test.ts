// Help for the expressions (plan L16): colours, completion, errors said plainly, ready-made expressions, keys.

import { describe, expect, it } from 'vitest';
import { applyOps, compileExpr, Evaluator, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { bakeOps, EXPR_PRESETS, exprCompletions, exprTokens, explainExpr, linkAddresses, nearestName, presetsFor, presetSource } from '../src/expressions.ts';

const doc = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'e' }, root: 'm', tokens: { brand: { type: 'color', value: '#ff0000' } }, assets: {},
  compositions: { m: { name: 'M', width: 200, height: 100, fps: 10, duration: 2, order: ['a', 'b'], layers: {
    a: { type: 'shape.rect', props: { size: [10, 10] }, transform: { position: { $expr: '[t * 50, 20]' } } },
    b: { type: 'text', props: { text: 'Hello' } },
  } } },
} as unknown as TrammeDoc);
const reg = builtinRegistry();

describe('expressions (plan L16)', () => {
  it('colours the words of an expression', () => {
    const kinds = exprTokens("const k = prop('a.x') + Math.sin(t * 2); // ok").filter((x) => x.kind !== 'space').map((x) => `${x.text}:${x.kind}`);
    expect(kinds).toEqual(['const:keyword', 'k:word', '=:punct', 'prop:name', '(:punct', "'a.x':string", '):punct', '+:punct', 'Math:name', '.:punct', 'sin:math', '(:punct', 't:name', '*:punct', '2:number', '):punct', ';:punct', '// ok:comment']);
    expect(exprTokens('a.b.c').map((x) => x.text).join('')).toBe('a.b.c');
  });
  it('offers what can be typed where the cursor is', () => {
    const addresses = linkAddresses(doc(), 'm', reg);
    expect(addresses).toContain('a.transform.position');
    expect(addresses).toContain('b.text');
    const inProp = exprCompletions("prop('a.trans", 13, addresses);
    expect(inProp.from).toBe(6);
    expect(inProp.items.map((c) => c.label)).toContain('a.transform.position');
    const math = exprCompletions('Math.si', 7, addresses);
    expect(math.items.map((c) => c.label)).toEqual(['sign', 'sin', 'sinh']);
    expect(math.from).toBe(5);
    expect(exprCompletions('val', 3, addresses).items.map((c) => c.label)).toContain('value');
    expect(exprCompletions('Math.random', 11, addresses).items.map((c) => c.label)).not.toContain('random');
    // a link of a colour may follow a token
    expect(linkAddresses(doc(), 'm', reg, 'color')).toContain('@brand');
  });
  it('says what went wrong in plain words', () => {
    expect(explainExpr('a.transform.position: expression : vaue is not defined')).toEqual({ kind: 'unknown', name: 'vaue', near: 'value' });
    expect(explainExpr('x: expression : Math.random is not allowed in an expression: use random(seed)').kind).toBe('random');
    expect(explainExpr("x: expression : invalid expression (Unexpected token ')'): (t").kind).toBe('syntax');
    expect(explainExpr('x: the expression returns "a": expected a number')).toEqual({ kind: 'shape', value: '"a"', why: 'expected a number' });
    expect(explainExpr("x: expression : Cannot read properties of undefined (reading 'x')")).toEqual({ kind: 'undefinedRead', what: 'x' });
    expect(nearestName('lienar')).toBe('linear');
    expect(nearestName('zzzzzz')).toBeNull();
  });
  it('has 25 ready-made expressions, each a valid expression for its kind', () => {
    expect(EXPR_PRESETS).toHaveLength(25);
    expect(new Set(EXPR_PRESETS.map((p) => p.id)).size).toBe(25);
    for (const p of EXPR_PRESETS) for (const src of Object.values(p.src)) expect(() => compileExpr(src!), `${p.id}: ${src}`).not.toThrow();
    expect(presetsFor('vec2').map((p) => p.id)).toContain('circle');
    expect(presetsFor('string').map((p) => p.id)).toContain('clock');
    expect(presetsFor('color')).toEqual([]);
  });
  it('writes a ready-made expression for a layer, and it runs', () => {
    const d = doc();
    const src = presetSource(EXPR_PRESETS.find((p) => p.id === 'distance')!, 'number', d, 'm', 'b')!;
    expect(src).toContain("prop('a.transform.position')");
    expect(src).toContain("prop('b.transform.position')");
    const clock = presetSource(EXPR_PRESETS.find((p) => p.id === 'clock')!, 'string', d, 'm', 'b')!;
    const withClock = applyOps(d, [{ op: 'replace', path: '/compositions/m/layers/b/props/text', value: { $expr: clock } }]).doc;
    expect(new Evaluator(withClock, reg).value('b.text', 1.5, 'm')).toBe('00:00:01');
  });
  it('turns an expression into keys, leaving out those a straight line gives', () => {
    const d = doc();
    const ops = bakeOps(d, reg, 'm', 'a', 'transform.position');
    const p = (applyOps(d, ops).doc.compositions.m.layers.a.transform as any).position;
    expect(p.$expr).toBeUndefined();
    // a straight line: its two ends are enough
    expect(p.$k.map((k: { t: number }) => k.t)).toEqual([0, 2]);
    expect(p.$k[1].v).toEqual([100, 20]);
    // a text keeps its steps
    const typed = applyOps(d, [{ op: 'replace', path: '/compositions/m/layers/b/props/text', value: { $expr: "'Hello'.slice(0, Math.floor(t * 2))" } }]).doc;
    const t = (applyOps(typed, bakeOps(typed, reg, 'm', 'b', 'text')).doc.compositions.m.layers.b.props as any).text;
    expect(t.$k.map((k: { v: string; ease: string }) => `${k.v}/${k.ease}`)).toEqual(['/hold', 'H/hold', 'He/hold', 'Hel/hold', 'Hell/hold']);
  });
});
