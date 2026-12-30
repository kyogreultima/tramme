// The system's clipboard (plan K13.2): the browser's copy and cut events put the layers copied there as text, its
// paste event reads layers copied in another tab or project (their files brought in), and otherwise pastes the copy of
// this session. What is pasted from elsewhere (a picture, a text, a link) is plan K13.3's; a drawing written as SVG
// comes in as its shapes (plan J12.4).

import { askPastedCells, looksLikeCells } from '../table-import.ts';
import { applyOps, pointer, type Asset, type Op } from '@tramme/core';
import { t } from '../i18n/index.ts';
import { comp, commit, S, select, toast } from '../state.ts';
import { pasteFragmentOps } from '../layer-clipboard.ts';
import { adoptEnvelope, envelopeOf, pastedName, pastedOf, readEnvelope } from '../system-clipboard.ts';
import { dropOnPicture } from './file-drop.tsx';
import { insertOps, newLayer, snap } from '../model.ts';
import { effect } from '@preact/signals';
import { editorRegistry } from '../vocabulary.ts';
import { clipboard, lastKeyCopy, runEdit, takePendingPaste } from './timeline/edit-keys.ts';
import { importFiles } from './LeftPanel.tsx';

const EXT: Record<string, string> = { 'image/svg+xml': 'svg', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'font/woff2': 'woff2', 'font/woff': 'woff', 'font/ttf': 'ttf', 'font/otf': 'otf', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'video/mp4': 'mp4', 'video/webm': 'webm', 'application/json': 'json', 'text/javascript': 'js' };
const typing = (el: EventTarget | null) => { const x = el as HTMLElement | null; return !!x && (x.tagName === 'INPUT' || x.tagName === 'TEXTAREA' || x.tagName === 'SELECT' || x.isContentEditable); };
const textChosen = () => (window.getSelection()?.toString() ?? '').length > 0;
const base = new Set(editorRegistry().listNodes().map((n) => n.type));

/** the layers copied, as the system's clipboard takes them */
function putOnClipboard(e: ClipboardEvent) {
  const f = clipboard.peek()?.fragment;
  if (!f || !e.clipboardData) return false;
  const env = envelopeOf(S.doc.peek(), f, S.registry.peek(), S.docUrl.peek(), (type) => base.has(type));
  e.clipboardData.setData('text/plain', JSON.stringify(env));
  e.preventDefault();
  return true;
}

/** a file another project names, brought into this one: the asset that already holds it, else imported from its address */
async function bring(a: Asset & { url: string }): Promise<string | null> {
  const doc = S.doc.peek();
  const same = Object.entries(doc.assets).find(([, x]) => (a.hash && x.hash === a.hash) || (x.src === a.src && x.type === a.type && new URL(x.src, new URL(S.docUrl.peek(), location.href)).href === a.url));
  if (same) return same[0];
  try {
    const r = await fetch(a.url);
    if (!r.ok) return null;
    const blob = await r.blob(), mime = (blob.type || r.headers.get('content-type') || '').split(';')[0];
    // its name from its path; a file written in its address (data:) is named by its kind
    const name = !a.src.startsWith('data:') && a.src.split('/').pop() ? a.src.split('/').pop()! : `${(a.name ?? a.type).replace(/[^\w-]+/g, '-')}.${EXT[mime] ?? mime.split('/').pop()?.replace(/\W.*$/, '') ?? 'bin'}`;
    const [id] = await importFiles([new File([blob], name, { type: mime })]);
    return id ?? null;
  } catch { return null; }
}

/** layers from the system's clipboard pasted here, with what they use; one change once the files are in */
export async function pasteEnvelopeText(text: string, inPlace: boolean, at?: [number, number]): Promise<boolean> {
  const env = readEnvelope(text);
  if (!env) return false;
  const reg = S.registry.peek(), compId = S.compId.peek();
  const missing: string[] = [];
  const got = await adoptEnvelope(S.doc.peek(), env, reg, S.docUrl.peek(), async (a) => { const id = await bring(a); if (!id) missing.push(a.name ?? a.src.split('/').pop() ?? a.type); return id; });
  if (missing.length) { toast(t('panel.pasteFilesMissing', { list: missing.slice(0, 3).join(', ') }), 'error'); return true; }
  const doc = S.doc.peek(), ops: Op[] = [];
  for (const [k, v] of Object.entries(got.tokens)) ops.push({ op: 'add', path: pointer('tokens', k), value: v });
  if (Object.keys(got.styles).length) ops.push({ op: 'add', path: '/styles', value: { ...(doc.styles ?? {}), ...got.styles } });
  if (got.plugins.length) ops.push({ op: 'add', path: '/plugins', value: [...(doc.plugins ?? []), ...got.plugins] });
  const d1 = ops.length ? applyOps(doc, ops).doc : doc;
  const r = pasteFragmentOps(d1, compId, got.fragment, reg, { ...(inPlace ? {} : { time: snap(S.time.peek(), comp.peek().fps) }), ...(at ? { at } : {}) });
  if (commit(inPlace ? t('timeline.pasteInPlace') : t('timeline.pasteClips'), [...ops, ...r.ops])) select(r.copies);
  return true;
}

/**
 * A drawing copied as SVG (from a drawing program, plan J12.4): its file kept as an asset, its shapes, texts and
 * pictures made into layers by SVG to paths, the group chosen; a drawing it cannot read comes in as a picture.
 */
export async function pasteSvg(svg: string, at: [number, number]): Promise<void> {
  const asPicture = () => { const d2 = new DataTransfer(); d2.items.add(new File([svg], 'pasted.svg', { type: 'image/svg+xml' })); return dropOnPicture(d2, at); };
  const [asset] = await importFiles([new File([svg], 'pasted.svg', { type: 'image/svg+xml' })]);
  if (!asset) return;
  const { callTool, decided } = await import('../ai/index.ts');
  // drawn as it was copied: no stroke drawing itself
  const run = callTool('use_tool', { name: 'svg-paths', input: { asset, drawOn: false } });
  let made = false;
  for (let r = await run.next(); ; r = await run.next()) {
    if (r.done) { if (r.value.isError && !made) await asPicture(); break; }
    const ev = r.value;
    if (ev.type !== 'proposal') continue;
    made = true;
    const order = [...ev.ops].reverse().find((o) => o.op === 'replace' && o.path.endsWith('/order'));
    const top = order && 'value' in order && Array.isArray(order.value) ? (order.value as string[]).at(-1) : undefined;
    // the change made at once (the user pasted it), not left as a proposal
    decided(ev.id);
    if (commit(t('viewport.pasteSvg'), ev.ops) && top) select([top]);
  }
}

/** when the session's copy was last made, and when the page was last left (another window, another tab) */
let copiedAt = 0, leftAt = 0;
effect(() => { if (clipboard.value) copiedAt = performance.now(); });

/** words pasted as a text layer in the middle of the picture */
export function pasteTextLayer(text: string, name?: string): void {
  const doc = S.doc.peek(), compId = S.compId.peek(), reg = S.registry.peek(), c = comp.peek(), base = newLayer(doc, compId, reg.node('text'));
  const layer = { ...base, name: name ?? pastedName({ kind: 'text', text }), transform: { ...(base.transform ?? {}), position: [c.width / 2, c.height / 2] as [number, number] }, props: { ...(base.props ?? {}), text } };
  const { id, ops } = insertOps(doc, compId, [], reg, layer);
  if (commit(t('viewport.pasteText'), ops)) select([id]);
}

export function installClipboardEvents(): () => void {
  const onCopy = (e: ClipboardEvent) => {
    if (typing(e.target) || textChosen()) return;
    // a copy by its key was just made; a copy from the browser's menu makes one now
    if (performance.now() - lastKeyCopy.at > 400 && !runEdit('copy')) return;
    putOnClipboard(e);
  };
  const onCut = (e: ClipboardEvent) => {
    if (typing(e.target) || textChosen()) return;
    if (performance.now() - lastKeyCopy.at > 400) return;
    putOnClipboard(e);
  };
  const onPaste = (e: ClipboardEvent) => {
    if (typing(e.target)) return;
    const asked = takePendingPaste(), inPlace = asked === 'pasteInPlace';
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (readEnvelope(text)) {
      e.preventDefault();
      pasteEnvelopeText(text, inPlace).catch((x) => toast((x as Error).message, 'error'));
      return;
    }
    e.preventDefault();
    // layers copied here since the page was last left: they are what is meant (the menu's copy may not reach the system's clipboard)
    if (clipboard.peek() && copiedAt > leftAt) { runEdit(inPlace ? 'pasteInPlace' : 'paste'); return; }
    // from elsewhere (plan K13.3): a picture or a file, a drawing written as SVG, a link, words
    const dt = e.clipboardData, what = pastedOf({ files: dt?.files.length ?? 0, text });
    const c = comp.peek(), mid: [number, number] = [c.width / 2, c.height / 2];
    if (what.kind === 'files' && dt) { void dropOnPicture(dt, mid); return; }
    if (what.kind === 'svg') { pasteSvg(what.svg, mid).catch((x) => toast((x as Error).message, 'error')); return; }
    // cells copied from a spreadsheet: a table to bring in, shown first in its preview (plan P1)
    if (what.kind === 'text' && looksLikeCells(what.text)) { askPastedCells(what.text); return; }
    if (what.kind === 'link' || what.kind === 'text') { pasteTextLayer(what.kind === 'link' ? what.url : what.text, pastedName(what)); return; }
    runEdit(inPlace ? 'pasteInPlace' : 'paste');
  };
  const onLeave = () => { leftAt = performance.now(); };
  const onVisible = () => { if (document.hidden) onLeave(); };
  addEventListener('blur', onLeave);
  document.addEventListener('visibilitychange', onVisible);
  document.addEventListener('copy', onCopy);
  document.addEventListener('cut', onCut);
  document.addEventListener('paste', onPaste);
  return () => { removeEventListener('blur', onLeave); document.removeEventListener('visibilitychange', onVisible); document.removeEventListener('copy', onCopy); document.removeEventListener('cut', onCut); document.removeEventListener('paste', onPaste); };
}
