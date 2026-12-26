import { describe, expect, it } from 'vitest';
import { History } from '../src/ops.ts';

const h = () => {
  const x = new History<{ n: number }>({ n: 0 }, () => []);
  for (let i = 1; i <= 3; i++) x.apply({ label: `set ${i}`, source: i === 3 ? 'ai:m1' : 'user', ops: [{ op: 'replace', path: '/n', value: i }] });
  return x;
};

describe('the history as a list (plan L15)', () => {
  it('lists the gestures, the undone after the done', () => {
    const x = h();
    x.undo();
    expect(x.list).toEqual([{ label: 'set 1', source: 'user', done: true }, { label: 'set 2', source: 'user', done: true }, { label: 'set 3', source: 'ai:m1', done: false }]);
    expect(x.position).toBe(2);
  });
  it('reads the document at any gesture without changing it', () => {
    const x = h();
    x.undo();
    expect(x.docAt(0)).toEqual({ n: 0 });
    expect(x.docAt(1)).toEqual({ n: 1 });
    expect(x.docAt(3)).toEqual({ n: 3 });
    expect(x.doc).toEqual({ n: 2 });
  });
  it('goes to any gesture, back or forth', () => {
    const x = h();
    expect(x.goTo(1)).toEqual({ n: 1 });
    expect(x.list.map((g) => g.done)).toEqual([true, false, false]);
    expect(x.goTo(3)).toEqual({ n: 3 });
    expect(x.goTo(0)).toEqual({ n: 0 });
    expect(x.canUndo).toBe(false);
  });
});
