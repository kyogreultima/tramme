// @vitest-environment happy-dom
// What a closing tab never loses (plan S13.2): a change kept at once with the server's version it builds on, read back,
// dropped once the server has it; a document too big for local storage is not kept there.

import { describe, expect, it } from 'vitest';
import { dropUnsaved, keepUnsaved, LOCAL_MOST, unsavedOf } from '../src/recovery.ts';

describe('a change kept in the browser', () => {
  it('is there at once, with its version, until the server has it', async () => {
    void keepUnsaved('p1', '{"a":1}', 'v7');
    // written in the same moment as the change
    expect(localStorage.getItem('tramme.unsaved.p1')).toContain('v7');
    expect(await unsavedOf('p1')).toMatchObject({ text: '{"a":1}', base: 'v7' });
    void keepUnsaved('p1', '{"a":2}', 'v7');
    expect((await unsavedOf('p1'))?.text).toBe('{"a":2}');
    await dropUnsaved('p1');
    expect(await unsavedOf('p1')).toBeNull();
  });

  it('keeps a document too big for local storage out of it', () => {
    void keepUnsaved('p2', 'x'.repeat(LOCAL_MOST + 1), 'v1');
    expect(localStorage.getItem('tramme.unsaved.p2')).toBeNull();
  });
});
