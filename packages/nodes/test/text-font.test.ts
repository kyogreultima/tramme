import { describe, expect, it } from 'vitest';
import { setType } from '../src/text.ts';

const host = { asset: (id: string) => ({ main: 'Inter', jp: 'Noto Sans JP' } as Record<string, string>)[id] } as never;
const ctx = () => ({ font: '', letterSpacing: '', fillStyle: '' }) as unknown as CanvasRenderingContext2D;

describe('a text layer\'s font (plan I4)', () => {
  it('names the fallback font after its own, for the letters it lacks', () => {
    const c = ctx();
    setType(c, { font: 'main', fallback: 'jp', size: 40, weight: 400, italic: false, tracking: 0, color: '#FFFFFF' }, host);
    expect(c.font).toBe('400 40.00px "Inter", "Noto Sans JP", sans-serif');
    const plain = ctx();
    setType(plain, { font: 'main', size: 40, weight: 700, italic: true, tracking: 0, color: '#FFFFFF' }, host);
    expect(plain.font).toBe('italic 700 40.00px "Inter", sans-serif');
  });
});
