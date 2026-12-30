// The points to look at before an export (plan D13), read when the panel opens and
// again after each change: one line, "2 points to look at", that opens on the points.
// Since plan R2.3 they are the problems panel's list: its problems (the quality checks,
// read in the background) and the points only an export asks about (a missing file, a
// frozen end, a sound too loud or a silence), with the same Go there, Fix and Ignore here.
// The export button is never held back by them.

import { useEffect, useState } from 'preact/hooks';
import { S } from '../state.ts';
import { t } from '../i18n/index.ts';
import type { ExportPoint } from '../export-checks.ts';
import { exportList, ignoredOf, problems } from '../problems.ts';
import { ProblemRows } from './ProblemsPanel.tsx';

/** the points of the composition shown, for the document as it stands; null while they are read */
function usePoints(): ExportPoint[] | null {
  const [points, setPoints] = useState<ExportPoint[] | null>(null);
  const version = S.version.value, compId = S.compId.value, projectId = S.project.value.id;
  useEffect(() => {
    let live = true;
    const abort = new AbortController();
    setPoints(null);
    // a pause after a change: a run of edits reads once
    const timer = setTimeout(async () => {
      try {
        const [{ exportPoints, checkContext }, { qualityChecksOf }, { soundReport }] = await Promise.all([import('../export-checks.ts'), import('../isolated-checks.ts'), import('../mixing.ts')]);
        const doc = S.doc.peek(), registry = S.registry.peek(), base = new URL(S.docUrl.peek(), location.href);
        const url = (src: string) => new URL(src, base).href;
        const ctx = checkContext(doc, registry, compId, url, abort.signal);
        const found = await exportPoints(doc, registry, compId, { url, picture: () => qualityChecksOf(ctx, compId), sound: () => soundReport(ctx).then((r) => r.issues) });
        if (live) setPoints(found);
      } catch { if (live) setPoints([]); }
    }, 400);
    return () => { live = false; abort.abort(); clearTimeout(timer); };
  }, [version, compId, projectId]);
  return points;
}

export function ExportPoints() {
  const points = usePoints(), found = problems.value;
  if (points === null || found === null) return <div class="faint export-points">{t('export.points.reading')}</div>;
  const list = exportList(found, points, ignoredOf(S.doc.value));
  if (!list.length) return <div class="faint export-points">{t('export.points.none')}</div>;
  return (
    <details class="export-points">
      <summary>{list.length === 1 ? t('export.points.one') : t('export.points.count', { n: list.length })}</summary>
      <ProblemRows list={list} />
    </details>
  );
}
