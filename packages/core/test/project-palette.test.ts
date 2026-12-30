import { describe, expect, it } from 'vitest';
import { projectPalette } from '../src/props.ts';

describe('projectPalette (plan P5.4)', () => {
  it('lists the project colour tokens in order, aliases followed, once each', () => {
    const tokens: any = { ink: { type: 'color', value: '#112233' }, accent: { type: 'color', value: '#FF6B6B' }, alias: { type: 'color', value: '@ink' }, gap: { type: 'number', value: 12 }, broken: { type: 'color', value: '@nowhere' } };
    expect(projectPalette(tokens)).toEqual(['#112233', '#FF6B6B']);
    expect(projectPalette(undefined)).toEqual([]);
  });
});
