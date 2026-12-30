import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Manifest } from '@tramme/project';
import { forgetProjects, noteOpened, recentProjects } from '../src/project-list.ts';

const p = (id: string, modified: string) => ({ id, name: id, modified } as Manifest);
const list = [p('a', '2026-01-01T00:00:00Z'), p('b', '2026-03-01T00:00:00Z'), p('c', '2026-02-01T00:00:00Z'), p('d', '2026-04-01T00:00:00Z')];
const ids = (l: Manifest[]) => l.map((m) => m.id);

describe('the projects last opened (plan S3.3)', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  });

  it('offers the last opened first, then the last changed, never the one open', () => {
    noteOpened('a'); noteOpened('c'); noteOpened('d');
    expect(ids(recentProjects(list, 'd'))).toEqual(['c', 'a', 'b']);
  });
  it('lists a project once, however often it was opened', () => {
    noteOpened('a'); noteOpened('b'); noteOpened('a');
    expect(ids(recentProjects(list, 'x'))).toEqual(['a', 'b', 'd', 'c']);
  });
  it('leaves out what is gone and keeps to the count asked', () => {
    noteOpened('gone'); noteOpened('c');
    expect(ids(recentProjects(list, 'a', 2))).toEqual(['c', 'd']);
  });
  it('forgets the order with the list, on another person\'s sign-in', () => {
    noteOpened('a');
    forgetProjects();
    expect(ids(recentProjects(list, 'x'))).toEqual(['d', 'b', 'c', 'a']);
  });
});
