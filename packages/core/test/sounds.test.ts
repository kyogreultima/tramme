// A request in French finds the library's sounds by their English tags (plan C14).
import { describe, expect, it } from 'vitest';
import { searchSounds, type SoundEntry } from '../src/sounds.ts';


describe('a search in French (plan C14)', () => {
  it('finds the sounds by their English tags', () => {
    const lib = [
      { id: 'metal-hit', title: 'Impact metal heavy', kind: 'impact', tags: ['metal', 'heavy'], source: 'built-in', duration: 1, peakAt: 0 },
      { id: 'paper', title: 'Paper rustle', kind: 'foley', tags: ['paper', 'rustle'], source: 'built-in', duration: 1, peakAt: 0 },
      { id: 'door', title: 'Door close', kind: 'foley', tags: ['door', 'close'], source: 'built-in', duration: 1, peakAt: 0 },
    ] as SoundEntry[];
    expect(searchSounds(lib, 'choc métallique lourd')[0].id).toBe('metal-hit');
    expect(searchSounds(lib, 'froissement de papier')[0].id).toBe('paper');
    expect(searchSounds(lib, 'fermeture de porte')[0].id).toBe('door');
  });
});
