import { describe, expect, it } from 'vitest';
import { keyName, keyShift, parseKey } from '../src/index.ts';

describe('a music brought into the key of another (plan M7)', () => {
  it('moves onto the same tonic by the smallest step', () => {
    expect(keyShift({ tonic: 0, mode: 'major' }, { tonic: 2, mode: 'major' })).toBe(2);
    expect(keyShift({ tonic: 0, mode: 'major' }, { tonic: 10, mode: 'major' })).toBe(-2);
    expect(keyShift({ tonic: 0, mode: 'major' }, { tonic: 6, mode: 'major' })).toBe(-6);
    expect(keyShift({ tonic: 9, mode: 'minor' }, { tonic: 9, mode: 'minor' })).toBe(0);
  });

  it('meets a key of the other mode on its relative', () => {
    // A minor and C major share their notes: nothing to move
    expect(keyShift({ tonic: 9, mode: 'minor' }, { tonic: 0, mode: 'major' })).toBe(0);
    expect(keyShift({ tonic: 0, mode: 'major' }, { tonic: 9, mode: 'minor' })).toBe(0);
    // E minor into D major: B minor is D major's relative, so up 7, taken as down 5
    expect(keyShift({ tonic: 4, mode: 'minor' }, { tonic: 2, mode: 'major' })).toBe(-5);
  });

  it('reads and writes key names', () => {
    expect(parseKey('F# minor')).toEqual({ tonic: 6, mode: 'minor' });
    expect(parseKey('bb')).toEqual({ tonic: 10, mode: 'major' });
    expect(parseKey('Am')).toEqual({ tonic: 9, mode: 'minor' });
    expect(parseKey('H')).toBeNull();
    expect(keyName({ tonic: 9, mode: 'minor' })).toBe('A minor');
  });
});
