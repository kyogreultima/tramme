// The Fill panel (plan S2.2): a template's fields in the order of the film, each with its moment; touching one brings the
// film's picture to it. A text shows how long it may be and says at once when it runs past; a picture, the logo and the
// music are replaced by another of the project or a file, a picture framed to fill its place or whole within it; the
// brand colours and the film's length below. "Full mode" opens the atelier at any time.

import { useMemo, useRef } from 'preact/hooks';
import { pointer, type Op } from '@tramme/core';
import { api } from '../api.ts';
import { filmTexts, setTextOps } from '../film-texts.ts';
import { t } from '../i18n/index.ts';
import { timecode } from '../model.ts';
import { setPrefs } from '../settings.ts';
import { commit, S } from '../state.ts';
import { fieldsOf, fitOf, fitOps, lengthBounds, lengthOps, swapAssetOps, type ResolvedField } from '../template-fields.ts';
import { ColorField } from './controls.tsx';
import { Icon } from './icons.tsx';
import { importFiles } from './LeftPanel.tsx';

/** a moment where the field reads well: a little after it comes in, once its entrance has settled */
const SETTLED = 0.9;

/** an asset's picture or sound address: inline, or a file of the project */
const urlOf = (src: string | undefined) => (!src ? '' : /^(data|blob|https?):/.test(src) ? src : api.fileUrl(S.project.peek().id, src));

export function FillPanel() {
  const doc = S.doc.value, reg = S.registry.value;
  const fields = useMemo(() => fieldsOf(doc, reg), [doc, reg]);
  const fps = doc.compositions[doc.root]?.fps ?? 30;
  const go = (x: ResolvedField) => {
    if (S.compId.peek() !== doc.root) S.compId.value = doc.root;
    const end = doc.compositions[doc.root].duration;
    S.playing.value = false;
    S.time.value = Math.min(end, x.at >= end ? 0 : x.at + SETTLED);
  };
  const labelOf = (x: ResolvedField, n: number) => x.field.label ?? (x.field.kind === 'text' ? t('fill.textN', { n })
    : x.field.kind === 'image' ? t('fill.pictureN', { n }) : x.field.kind === 'logo' ? t('fill.logo') : x.field.kind === 'music' ? t('fill.music')
      : x.field.kind === 'color' ? colourName(x.field.token) : t('fill.length'));
  const counts = { text: 0, image: 0 } as Record<string, number>;
  return (
    <div class="fill-panel" data-fill>
      <div class="fill-head">
        <span class="faint">{t('fill.hint')}</span>
        <button class="btn sm ghost" data-fill-full onClick={() => setPrefs({ view: 'atelier' })}><Icon name="sliders" />{t('fill.full')}</button>
      </div>
      <div class="fill-list">
        {fields.map((x, i) => {
          const n = (counts[x.field.kind] = (counts[x.field.kind] ?? 0) + 1);
          return (
            <div key={`${x.field.kind}-${i}`} class={`fill-row${x.long ? ' long' : ''}`} data-fill-kind={x.field.kind} onFocusCapture={() => go(x)}>
              <div class="fill-label">
                <span>{labelOf(x, n)}</span>
                {x.field.kind !== 'color' && x.field.kind !== 'duration' && x.field.kind !== 'music' && <button class="fill-time mono faint" title={t('fill.goTo')} onClick={() => go(x)}>{timecode(x.at, fps)}</button>}
              </div>
              <FieldInput x={x} name={labelOf(x, n)} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function colourName(token: string) {
  return token === 'accent' ? t('fill.accent') : token === 'plate' ? t('fill.background') : token === 'ink' ? t('fill.ink') : token === 'accent2' ? t('fill.accent2') : token;
}

function FieldInput({ x, name }: { x: ResolvedField; name: string }) {
  const f = x.field;
  if (f.kind === 'text') return <TextField x={x} max={f.max} name={name} />;
  if (f.kind === 'image' || f.kind === 'logo' || f.kind === 'music') return <AssetField asset={f.asset} kind={f.kind} />;
  if (f.kind === 'color') {
    return <span class="fill-colour row"><ColorField label={name} value={String(S.doc.value.tokens[f.token]?.value ?? '#000000')} tokens={{}} onCommit={(v) => commit(t('fill.colourChanged'), [{ op: 'replace', path: pointer('tokens', f.token, 'value'), value: v }])} /></span>;
  }
  const { min, max, now } = lengthBounds(S.doc.value);
  return (
    <span class="fill-length">
      <input type="number" class="fill-seconds" min={min} max={max} step={0.5} value={+now.toFixed(2)} aria-label={t('fill.length')}
        // written when the box is left or Enter pressed, not at each key (a first digit would clamp the film to its shortest)
        onBlur={(e) => { const ops = lengthOps(S.doc.peek(), Number((e.target as HTMLInputElement).value)); if (ops.length) commit(t('fill.lengthChanged'), ops); }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      <span class="faint">{t('fill.seconds', { min, max })}</span>
    </span>
  );
}

function TextField({ x, max, name }: { x: ResolvedField; max?: number; name: string }) {
  const text = x.text ?? '';
  const save = (next: string) => {
    if (next === text) return;
    const doc = S.doc.peek(), it = filmTexts(doc, S.registry.peek()).find((y) => y.path === x.path);
    const ops: Op[] = it ? setTextOps(doc, it, next).ops : [{ op: 'replace', path: x.path!, value: next }];
    if (ops.length) commit(t('fill.textChanged'), ops);
  };
  return (
    <>
      <textarea class="fill-text" aria-label={name} spellcheck rows={Math.min(4, Math.max(1, Math.ceil(text.length / 32)))} value={text} data-fill-text
        onInput={(e) => { const el = e.target as HTMLTextAreaElement; el.closest('.fill-row')?.classList.toggle('long', max !== undefined && el.value.length > max); const c = el.parentElement?.querySelector('.fill-count'); if (c) c.textContent = max ? `${el.value.length} / ${max}` : ''; }}
        onBlur={(e) => save((e.target as HTMLTextAreaElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }} />
      {max !== undefined && <span class="fill-count mono faint">{text.length} / {max}</span>}
      <span class="fill-warn"><Icon name="alert" />{t('fill.tooLong', { n: max ?? 0 })}</span>
    </>
  );
}

function AssetField({ asset, kind }: { asset: string; kind: 'image' | 'logo' | 'music' }) {
  const doc = S.doc.value, a = doc.assets[asset], file = useRef<HTMLInputElement>(null);
  const want = kind === 'music' ? 'audio' : 'image';
  const others = Object.entries(doc.assets).filter(([id, b]) => id !== asset && (b.type === want || (kind === 'image' && b.type === 'video')));
  const swap = (to: string) => { const ops = swapAssetOps(S.doc.peek(), asset, to); if (ops.length) commit(t('fill.replaced'), ops); };
  const fromFile = async (f: File) => { const [id] = await importFiles([f]); if (id) swap(id); };
  return (
    <div class="fill-asset">
      {kind === 'music' ? <audio class="fill-audio" controls preload="none" src={urlOf(a?.src)} /> : <img class="fill-thumb" src={urlOf(a?.src)} alt="" />}
      <div class="fill-asset-tools">
        <button class="btn sm" data-fill-file onClick={() => file.current?.click()}><Icon name="upload" />{t('fill.replace')}</button>
        {others.length > 0 && (
          <select class="fill-pick" value="" aria-label={t('fill.fromProject')} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v) swap(v); }}>
            <option value="">{t('fill.fromProject')}</option>
            {others.map(([id, b]) => <option key={id} value={id}>{b.name ?? id}</option>)}
          </select>
        )}
        {kind === 'image' && (
          <select class="fill-fit" value={fitOf(doc, asset)} aria-label={t('fill.framing')} onChange={(e) => { const ops = fitOps(S.doc.peek(), asset, (e.target as HTMLSelectElement).value as 'cover' | 'contain'); if (ops.length) commit(t('fill.framed'), ops); }}>
            <option value="cover">{t('fill.cover')}</option>
            <option value="contain">{t('fill.contain')}</option>
          </select>
        )}
        <input ref={file} type="file" hidden accept={kind === 'music' ? 'audio/*' : 'image/*'} onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void fromFile(f); (e.target as HTMLInputElement).value = ''; }} />
      </div>
    </div>
  );
}
