// A table of the project's data edited in the grid (plan P2): its file read, opened in TableGrid, written again
// after each change, and what shows it drawn again.

import { tableRows } from '@tramme/core';
import { api } from './api.ts';
import { fileProject } from './files.ts';
import { reloadMedia } from './media-use-run.ts';
import { readProjectText } from './plugins/read-project-text.ts';
import { S, toast } from './state.ts';
import { columnsFromRows, type GridTable } from './table-grid.ts';
import { t } from './i18n/index.ts';
import { openGrid } from './ui/TableGrid.tsx';

/**
 * A table of the project's data opened in the grid (plan P2): its file written again after each change (its
 * columns and its original kept when it came in as a table), and what shows it drawn again.
 */
export async function openDataGrid(id: string): Promise<void> {
  const project = fileProject(), asset = S.doc.peek().assets[id];
  if (!asset || asset.type !== 'json') return;
  const text = await readProjectText(project.id, asset.src);
  let file: unknown;
  try { file = JSON.parse(text ?? 'null'); } catch { throw new Error(t('grid.notATable', { name: asset.name ?? id })); }
  const rows = tableRows(file);
  if (!rows || !rows.every((r) => r && typeof r === 'object' && !Array.isArray(r))) throw new Error(t('grid.notATable', { name: asset.name ?? id }));
  const declared = file && typeof file === 'object' && !Array.isArray(file) && Array.isArray((file as { columns?: unknown }).columns) ? (file as { columns: { key: string; type?: string }[] }).columns : [];
  const table: GridTable = { rows: rows as GridTable['rows'], columns: columnsFromRows(rows as GridTable['rows'], declared) };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = (next: GridTable) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!S.project.peek() || S.project.peek().id !== project.id) return;
      const out = Array.isArray(file) ? next.rows : { ...(file as object), format: 'tramme/table', columns: next.columns, rows: next.rows };
      void api.write(project.id, asset.src, new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }))
        .then(() => reloadMedia([id])).catch((e: Error) => toast(e.message, 'error'));
    }, 300);
  };
  openGrid.value = { title: t('grid.title', { name: asset.name ?? id }), table, save };
}
