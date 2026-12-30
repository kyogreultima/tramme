// Three versions of a thumbnail compared at the size they are seen at (plan S14.3): 168 px wide, beside the
// film's name as a platform lists it, on a light page and on a dark one; under each, the words too small to read
// there. The film's covers come first; designs tried on the current cover fill the rest and can be kept.

import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { SEEN_WIDTH, smallText } from '../cover.ts';
import { coverVersions, type CoverVersion } from '../cover-designs.ts';
import { Stills } from '../frames.ts';
import { t } from '../i18n/index.ts';
import { commit, S, select, toast } from '../state.ts';
import { Modal } from './controls.tsx';
import { coverOpen } from './CoverDialog.tsx';
import { openExport } from './TopBar.tsx';

export const compareOpen = signal(false);
let stills: Stills | null = null;

/** the comparison, or the thumbnail's making when the film has no cover yet */
export function openCompare() {
  const doc = S.doc.peek(), id = S.compId.peek(), c = doc.compositions[id];
  const film = c.cover ?? id, cover = c.cover ? id : Object.keys(doc.compositions).find((k) => doc.compositions[k].cover === film);
  if (!cover) { coverOpen.value = true; return; }
  if (cover !== id) { S.compId.value = cover; select([]); }
  compareOpen.value = true;
}

export function CoverCompare() {
  if (!compareOpen.value) return null;
  return <Compare />;
}

function Compare() {
  const [versions] = useState<CoverVersion[]>(() => coverVersions(S.doc.peek(), S.compId.peek()));
  const [pictures, setPictures] = useState<string[]>([]);
  const film = S.doc.peek().compositions[S.doc.peek().compositions[S.compId.peek()].cover ?? S.compId.peek()];
  useEffect(() => {
    let live = true;
    void (async () => {
      stills ??= new Stills();
      const got: string[] = [];
      // drawn at twice the width seen, for a sharp picture on a dense screen
      for (const v of versions) { got.push(await stills.still(v.doc, 0, v.compId, SEEN_WIDTH * 2, 0.86)); if (live) setPictures([...got]); }
    })().catch((e) => toast((e as Error).message, 'error'));
    return () => { live = false; };
  }, []);
  const keep = (v: CoverVersion) => {
    if (v.ops && commit(t('coverc.kept'), v.ops)) compareOpen.value = false;
    else if (!v.ops) { S.compId.value = v.compId; select([]); compareOpen.value = false; }
  };
  return (
    <Modal title={t('coverc.title')} onClose={() => { compareOpen.value = false; }}>
      <div class="modal-body cover-compare" data-cover-compare>
        <p class="faint">{t('coverc.lead', { px: SEEN_WIDTH })}</p>
        {(['light', 'dark'] as const).map((page) => (
          <div key={page} class={`cover-page ${page}`} data-cover-page={page} aria-label={page === 'light' ? t('coverc.light') : t('coverc.dark')}>
            {versions.map((v, i) => (
              <div key={i} class="cover-seen">
                {pictures[i] ? <img src={pictures[i]} width={SEEN_WIDTH} alt={v.name} /> : <div class="cover-wait" style={{ width: `${SEEN_WIDTH}px`, aspectRatio: `${v.doc.compositions[v.compId].width} / ${v.doc.compositions[v.compId].height}` }} />}
                <span class="cover-seen-title">{film?.name}</span>
              </div>
            ))}
          </div>
        ))}
        <div class="cover-versions">
          {versions.map((v, i) => {
            const small = smallText(v.doc, v.compId);
            return (
              <div key={i} class="cover-version" data-cover-version={i}>
                <strong>{v.name}</strong>
                {small.length ? <ul class="cover-small" data-cover-small={small.length}>{small.map((x) => <li key={x.layer}>{x.why === 'small' ? t('coverc.small', { name: x.name, px: x.seen }) : t('coverc.long', { name: x.name, n: x.words })}</li>)}</ul>
                  : <span class="faint" data-cover-small="0">{t('coverc.readable', { px: SEEN_WIDTH })}</span>}
                {i > 0 && <button class="btn sm" data-cover-keep={i} onClick={() => keep(v)}>{v.ops ? t('coverc.use') : t('coverc.open')}</button>}
              </div>
            );
          })}
        </div>
        <div class="modal-foot">
          <button class="btn ghost" onClick={() => { compareOpen.value = false; }}>{t('common.close')}</button>
          <button class="btn solid" data-cover-export-open onClick={() => { compareOpen.value = false; openExport('image'); }}>{t('coverc.export')}</button>
        </div>
      </div>
    </Modal>
  );
}
