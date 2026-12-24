// Text cut where a reader sees letters (plan C11).
import { describe, expect, it } from 'vitest';
import { graphemes, isRtl, textUnits } from '../src/graphemes.ts';

describe('letters as a reader counts them', () => {
  it('keeps an emoji family, a flag, a skin tone and a decomposed accent whole', () => {
    expect(graphemes('👩‍👩‍👧')).toEqual(['👩‍👩‍👧']);
    expect(graphemes('🇧🇯🇫🇷')).toEqual(['🇧🇯', '🇫🇷']);
    expect(graphemes('👍🏾!')).toEqual(['👍🏾', '!']);
    expect(graphemes('e\u0301t\u00E9')).toEqual(['e\u0301', 't', '\u00E9']);
  });

  it('moves joined scripts by word, in their reading direction', () => {
    expect(textUnits('مرحبا بكم')).toEqual({ units: ['مرحبا ', 'بكم'], rtl: true });
    expect(textUnits('नमस्ते दुनिया').units).toEqual(['नमस्ते ', 'दुनिया']);
    expect(textUnits('Hello').units).toEqual(['H', 'e', 'l', 'l', 'o']);
    expect(isRtl('שלום')).toBe(true);
    expect(isRtl('123 abc')).toBe(false);
  });

  it('gives the line back when the pieces are joined', () => {
    for (const line of ['Make it move', 'مرحبا بكم في', 'नमस्ते दुनिया', 'สวัสดีครับ', '👩‍👩‍👧 et é']) expect(textUnits(line).units.join('')).toBe(line);
  });
});
