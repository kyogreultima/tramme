import { expect, it } from 'vitest';
import { text } from '../src/text.ts';

it('gives a circle or an arc a handle for its radius, at its top (plan I6)', () => {
  const h = text.handles!({ onPath: 'circle', pathRadius: 200, size: 40 } as never);
  expect(h).toEqual([{ prop: 'pathRadius', kind: 'distance', axis: 'y', at: [0, -200], from: [0, 0], min: 1 }]);
});
