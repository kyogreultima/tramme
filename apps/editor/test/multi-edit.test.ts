// Setting several layers at once (plan K14): relative edits, the settings layers share, one value or mixed.

import { describe, expect, it } from 'vitest';
import { applyEdit, common, parseEdit, sharedSchema } from '../src/multi-edit.ts';
import { editorRegistry } from '../src/vocabulary.ts';

describe('several layers at once (plan K14)', () => {
  it('reads a value for all, or a change to each', () => {
    expect(parseEdit('120')).toEqual({ kind: 'set', v: 120 });
    expect(parseEdit('1920/2+40')).toEqual({ kind: 'set', v: 1000 });
    expect(parseEdit('-5')).toEqual({ kind: 'set', v: -5 });
    expect(parseEdit('+10')).toEqual({ kind: 'add', v: 10 });
    expect(parseEdit('+= 10')).toEqual({ kind: 'add', v: 10 });
    expect(parseEdit('-=5')).toEqual({ kind: 'add', v: -5 });
    expect(parseEdit('*1,2')).toEqual({ kind: 'mul', v: 1.2 });
    expect(parseEdit('/2')).toEqual({ kind: 'mul', v: 0.5 });
    expect(parseEdit('/0')).toBeNull();
    expect(parseEdit('abc')).toBeNull();
    expect([applyEdit({ kind: 'add', v: 10 }, 5), applyEdit({ kind: 'mul', v: 2 }, 5), applyEdit({ kind: 'set', v: 1 }, 5)]).toEqual([15, 10, 1]);
  });
  it('finds the settings every kind shares, of the same type', () => {
    const reg = editorRegistry();
    const rects = sharedSchema(reg, ['shape.rect', 'shape.rect']);
    expect(Object.keys(rects)).toEqual(expect.arrayContaining(['size', 'fill', 'strokeWidth']));
    const mixed = sharedSchema(reg, ['shape.rect', 'shape.ellipse']);
    expect(Object.keys(mixed)).toEqual(expect.arrayContaining(['size', 'strokeWidth']));
    expect(Object.keys(sharedSchema(reg, ['shape.rect', 'text']))).not.toContain('size');
    expect(sharedSchema(reg, ['nope'])).toEqual({});
  });
  it('tells one value from several', () => {
    expect(common([1, 1, 1])).toEqual({ mixed: false, value: 1 });
    expect(common([[1, 2], [1, 2]])).toEqual({ mixed: false, value: [1, 2] });
    expect(common([1, 2])).toEqual({ mixed: true });
  });
});
