// tramme check: the picture checks of a document, read the way the assistant
// reads them in the editor (issues folded by cause, ranked, capped), with the
// analyses the project holds (who is filmed, the free space of a frame). The
// sound checks, new analyses and the contact sheet need the editor; this is
// what a project says about itself without opening it.

import { groupIssues, reportHead, reportLines, runChecks, type Registry, type TrammeDoc } from '@tramme/core';

/** data: a JSON asset of the project by its id (the analyses the checks read), undefined when it is not there */
export async function checkReport(doc: TrammeDoc, registry: Registry, compId = doc.root, data: (id: string) => unknown = () => undefined): Promise<string> {
  if (!doc.compositions[compId]) throw new Error(`unknown composition: ${compId}`);
  const issues = await runChecks(doc, registry, compId, { data });
  const { lines } = reportLines(groupIssues(issues), { doc, compId });
  return [reportHead(issues), ...lines, 'The picture checks, with the analyses the project holds: the sound checks and new analyses of the media need the editor.'].join('\n');
}
