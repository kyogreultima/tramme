import { describe, expect, it } from 'vitest';
import { NEWCOMER_VIEW, VIEWS, viewOf } from '../src/theme/pref.ts';

describe('the view a project opens in (plan S6.1)', () => {
  it('is the simple one for someone who has never been here, the one chosen otherwise, the studio for those who never chose', () => {
    expect(NEWCOMER_VIEW).toBe('simple');
    expect(VIEWS).toEqual(['simple', 'studio', 'atelier']);
    expect(viewOf(null, {})).toBe('simple');
    expect(viewOf('{"view":"atelier"}', { view: 'atelier' })).toBe('atelier');
    expect(viewOf('{"view":"simple"}', { view: 'simple' })).toBe('simple');
    expect(viewOf('{"theme":"paper"}', { theme: 'paper' } as never)).toBe('studio');
    expect(viewOf('{"view":"cinema"}', { view: 'cinema' })).toBe('studio');
  });
});
