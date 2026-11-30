// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { ChatItem } from '../src/api.ts';

const { sceneBoard } = await import('../src/studio.ts');

const said = (scene: string, n: number): ChatItem => ({ id: `${scene}-${n}`, role: 'assistant', building: scene, text: `working on ${scene}` });
const end = (scene: string, built: boolean): ChatItem => ({ id: `${scene}-end`, role: 'assistant', building: scene, sceneEnd: { built } });
const board: ChatItem = { id: 'board', role: 'assistant', scenes: ['Opening', 'Price', 'Proof'] };

describe('the scenes built apart, side by side', () => {
  it('shows every scene from the start: waiting, being built, built or not finished', () => {
    expect(sceneBoard([board], true)!.map((s) => s.state)).toEqual(['waiting', 'waiting', 'waiting']);
    expect(sceneBoard([board, said('Opening', 1)], true)!.map((s) => s.state)).toEqual(['building', 'waiting', 'waiting']);
    const all = [board, said('Opening', 1), end('Opening', true), said('Price', 1), end('Price', false), said('Proof', 1), end('Proof', true)];
    expect(sceneBoard(all, false)!.map((s) => s.state)).toEqual(['built', 'failed', 'built']);
    expect(sceneBoard(all, false)![0].items.map((i) => i.id)).toEqual(['Opening-1', 'Opening-end']);
  });

  it('says a scene was stopped when the turn ended before it did', () => {
    expect(sceneBoard([board, said('Opening', 1)], false)!.map((s) => s.state)).toEqual(['stopped', 'stopped', 'stopped']);
  });

  it('is no board when nothing was built apart', () => {
    expect(sceneBoard([said('Opening', 1)], false)).toBeNull();
  });
});
