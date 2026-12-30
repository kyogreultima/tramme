// What the project's analyses say (where the people are in its pictures, the free space of a frame), for the open
// project: the placing of formats, the covers and the publishing read them the same way.

import { checkContext } from './export-checks.ts';
import { checkData } from './picture-reading.ts';
import { S } from './state.ts';

/** the analyses of the open project, read for a composition (the open one by default) */
export function openReadings(compId = S.compId.peek()): Promise<(id: string) => unknown> {
  const doc = S.doc.peek(), base = new URL(S.docUrl.peek(), location.href).href;
  return checkData(checkContext(doc, S.registry.peek(), compId, (src) => new URL(src, base).href));
}
