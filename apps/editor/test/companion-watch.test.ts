// @vitest-environment happy-dom
// The local assistant, missing, is looked for less and less often, not at all while the tab is hidden,
// and at once when the window comes back or the assistant opens (plan C15).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ai = await import('../src/ai/index.ts');

describe('looking for the companion', () => {
  it('waits longer after each miss, up to 5 minutes; 15 s once it answers', () => {
    expect([0, 1, 2, 3, 10].map((n) => ai.companionWait(false, n))).toEqual([4000, 8000, 16000, 32000, 300000]);
    expect(ai.companionWait(true, 7)).toBe(15000);
  });

  describe('the watch', () => {
    let stop: () => void, looks: number;
    beforeEach(() => {
      vi.useFakeTimers();
      looks = 0;
      vi.stubGlobal('fetch', vi.fn(async () => { looks++; throw new Error('nobody there'); }));
    });
    afterEach(() => { stop?.(); vi.useRealTimers(); vi.unstubAllGlobals(); Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); });

    it('stops while the tab is hidden and looks at once when it comes back', async () => {
      stop = ai.watchCompanion();
      await vi.advanceTimersByTimeAsync(4000 + 8000 + 16000 + 100);
      const after3 = looks;
      expect(after3).toBeGreaterThan(0);
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(600_000);
      expect(looks).toBe(after3);
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(10);
      expect(looks).toBeGreaterThan(after3);
    });

    it('looks again at once when the assistant opens', async () => {
      stop = ai.watchCompanion();
      await vi.advanceTimersByTimeAsync(4100);
      const before = looks;
      ai.lookForCompanion();
      await vi.advanceTimersByTimeAsync(10);
      expect(looks).toBeGreaterThan(before);
    });
  });
});
