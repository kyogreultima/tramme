// The versions the editor keeps on its own (plan S8.1): which changes are big enough to keep the film before them,
// the hour of work counted without the pauses, and the two caps that never push a named version out for an automatic one.

import { describe, expect, it } from 'vitest';
import type { Op } from '@tramme/core';
import { AUTO_VERSIONS, bigChange, keepVersions, NAMED_VERSIONS, versionFiles, WORK_HOUR, WORK_PAUSE, workTime, type Snap } from '../src/versions.ts';

const remove = (path: string): Op => ({ op: 'remove', path });

describe('a big change', () => {
  it("is the assistant's, or several layers or a composition taken out at once", () => {
    expect(bigChange([{ op: 'replace', path: '/compositions/main/layers/a/in', value: 1 }], 'ai:m1')).toBe('assistant');
    expect(bigChange([remove('/compositions/main/layers/a'), remove('/compositions/main/layers/b')], 'user')).toBeNull();
    expect(bigChange([remove('/compositions/main/layers/a'), remove('/compositions/main/layers/b'), remove('/compositions/main/layers/c')], 'user')).toBe('removed');
    expect(bigChange([remove('/compositions/intro')], 'user')).toBe('removed');
    // a property taken off three layers takes no layer out
    expect(bigChange(['a', 'b', 'c'].map((id) => remove(`/compositions/main/layers/${id}/props/blur`)), 'user')).toBeNull();
    expect(bigChange([remove('/assets/a'), remove('/assets/b'), remove('/assets/c')], 'user')).toBeNull();
  });
});

describe('the hour of work', () => {
  it('counts the time between changes up to a pause, and is due after an hour of it', () => {
    let clock: { seconds: number; last: number | null } = { seconds: 0, last: null }, due = 0;
    // a change every 30 s for 90 minutes, with a two-hour lunch in the middle
    for (let k = 0, at = 0; k < 180; k++, at += k === 90 ? 7200 : 30) {
      const r = workTime(clock, at);
      clock = r.clock;
      if (r.due) due++;
    }
    expect(due).toBe(1);
    // the lunch counted as a pause, not as two hours of work
    expect(clock.seconds).toBeLessThan(WORK_HOUR);
    expect(workTime({ seconds: 10, last: 0 }, 3 * WORK_PAUSE).clock.seconds).toBe(10 + WORK_PAUSE);
  });
});

describe('the versions kept', () => {
  const snap = (k: number, auto = false): Snap => ({ file: `versions/v${k}${auto ? '-auto' : ''}.json`, label: `v${k}`, at: `2026-12-${String(1 + (k % 28)).padStart(2, '0')}`, ...(auto ? { auto: true, thumb: `versions/v${k}-auto.webp` } : {}) });
  it('bounds the automatic ones apart: they never push out a named one', () => {
    const named = Array.from({ length: NAMED_VERSIONS }, (_, k) => snap(k));
    const autos = Array.from({ length: AUTO_VERSIONS + 3 }, (_, k) => snap(100 + k, true));
    const { kept, dropped } = keepVersions([...autos, ...named]);
    expect(kept.filter((v) => !v.auto)).toEqual(named);
    expect(kept.filter((v) => v.auto)).toEqual(autos.slice(0, AUTO_VERSIONS));
    expect(dropped).toEqual(autos.slice(AUTO_VERSIONS));
    // a version dropped takes its picture with it
    expect(dropped.flatMap(versionFiles)).toContain(`versions/v${100 + AUTO_VERSIONS}-auto.webp`);
    // a new named version pushes out the oldest named one
    expect(keepVersions([snap(999), ...named]).dropped).toEqual([named[NAMED_VERSIONS - 1]]);
  });
});
