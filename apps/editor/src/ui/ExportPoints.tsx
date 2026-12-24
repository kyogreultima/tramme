// The points to look at before an export (plan D13), read when the panel opens and
// again after each change: one line, "2 points to look at", that opens on the points,
// each with its moment to go to. The export button is never held back by them.

import { useEffect, useState } from 'preact/hooks';
import { comp, S, setTime } from '../state.ts';
import { t } from '../i18n/index.ts';
import type { ExportPoint } from '../export-checks.ts';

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
  const points = usePoints();
  if (points === null) return <div class="faint export-points">{t('export.points.reading')}</div>;
  if (!points.length) return <div class="faint export-points">{t('export.points.none')}</div>;
  const go = (p: ExportPoint) => {
    if (p.t !== undefined) setTime(p.t);
    const id = p.layers?.find((x) => comp.peek().layers[x]);
    if (id) S.selection.value = [id];
  };
  return (
    <details class="export-points">
      <summary>{points.length === 1 ? t('export.points.one') : t('export.points.count', { n: points.length })}</summary>
      <ul>
        {points.map((p, i) => (
          <li key={i}>
            <span>{p.text}</span>
            {p.t !== undefined && <button class="btn ghost sm" onClick={() => go(p)}>{t('export.points.at', { time: p.t.toFixed(2) })}</button>}
          </li>
        ))}
      </ul>
    </details>
  );
}
