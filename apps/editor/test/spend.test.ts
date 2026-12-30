// The journal of what the assistant and the paid generations spend (plan R5.1): noted by project, summed by day and
// provider, and the range of the next one taken from the project's own past (nothing before there are two).
import { describe, expect, it } from 'vitest';
import { byDay, ceilings, estimate, journal, MOST, note, spent, shortLength, shortTokens, type SpendEntry } from '../src/spend.ts';

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
const day = (d: number, h = 10) => new Date(2026, 11, d, h).getTime();

describe('the journal of spending', () => {
  it('notes by project, keeps the last ones', () => {
    const s = store();
    note('a', { at: day(1), kind: 'turn', provider: 'claude', tokens: 1000, ms: 5000 }, s);
    note('b', { at: day(1), kind: 'voice', provider: 'elevenlabs', count: 1, ms: 8000 }, s);
    expect(journal('a', s)).toHaveLength(1);
    expect(journal('b', s)[0].kind).toBe('voice');
    for (let i = 0; i < MOST + 5; i++) note('c', { at: i, kind: 'turn', provider: 'x', tokens: 1 }, s);
    expect(journal('c', s)).toHaveLength(MOST);
    expect(journal('c', s)[0].at).toBe(5);
  });

  it('says nothing before two of a kind, then the middle half of the last ones', () => {
    const list: SpendEntry[] = [{ at: day(1), kind: 'turn', provider: 'm', tokens: 10_000, ms: 20_000 }];
    expect(estimate(list, 'turn')).toBeNull();
    for (const [tokens, ms] of [[20_000, 40_000], [30_000, 60_000], [40_000, 80_000], [200_000, 600_000]]) list.push({ at: day(2), kind: 'turn', provider: 'm', tokens, ms });
    const e = estimate(list, 'turn')!;
    expect(e.n).toBe(5);
    expect(e.tokens).toEqual([20_000, 40_000]);
    expect(e.ms).toEqual([40_000, 80_000]);
    expect(estimate(list, 'clip')).toBeNull();
  });

  it('sums by day, provider and kind, newest first, and in all', () => {
    const list: SpendEntry[] = [
      { at: day(1), kind: 'turn', provider: 'claude', tokens: 1000 }, { at: day(1, 15), kind: 'turn', provider: 'claude', tokens: 500 },
      { at: day(2), kind: 'image', provider: 'openai', count: 3, ms: 9000 }, { at: day(2), kind: 'clip', provider: 'hydracept', count: 5 },
    ];
    expect(byDay(list).map((r) => `${r.day} ${r.provider} ${r.kind} ${r.tokens} ${r.count}`)).toEqual([
      '2026-12-02 hydracept clip 0 5', '2026-12-02 openai image 0 3', '2026-12-01 claude turn 1500 2',
    ]);
    expect(spent(list)).toEqual({ tokens: 1500, paid: 8 });
  });

  it('writes amounts short', () => {
    expect([shortTokens(850), shortTokens(12_400), shortTokens(1_400_000)]).toEqual(['850', '12 k', '1.4 M']);
    expect([shortLength(40_000), shortLength(130_000)]).toEqual(['40 s', '2 min']);
  });

  it('warns at 80 % of a ceiling and stops at 100 %, nothing without a ceiling', () => {
    const p = { capTurnTokens: 100_000, capProjectTokens: 1_000_000 };
    expect(ceilings(50_000, 0, p)).toEqual([]);
    expect(ceilings(85_000, 0, p)).toEqual([{ key: 'turn', level: 'near', used: 85_000, cap: 100_000 }]);
    expect(ceilings(100_000, 900_000, p).map((c) => `${c.key}:${c.level}`)).toEqual(['turn:over', 'project:over']);
    expect(ceilings(10_000_000, 10_000_000, { capTurnTokens: 0, capProjectTokens: 0 })).toEqual([]);
  });
});
