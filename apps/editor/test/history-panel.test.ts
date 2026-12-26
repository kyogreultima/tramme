// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

const { historyRows } = await import('../src/ui/HistoryPanel.tsx');

describe('the history rows (plan L15)', () => {
  it('groups the gestures of one assistant message under one heading', () => {
    const rows = historyRows([
      { label: 'Move', source: 'user', done: true },
      { label: 'Title', source: 'ai:a', done: true },
      { label: 'Colour', source: 'ai:a', done: true },
      { label: 'Fade', source: 'ai:b', done: true },
      { label: 'Scale', done: false },
    ]);
    expect(rows.map((r) => r.kind === 'group' ? `[${r.id}]` : `${r.label}${r.ai ? '*' : ''}`)).toEqual(['Move', '[ai:a]', 'Title*', 'Colour*', '[ai:b]', 'Fade*', 'Scale']);
  });
});
