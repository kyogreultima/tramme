// Two versions compared frame by frame (plan S8.2): side by side or under a curtain, at the same instant, a frame at a
// time; and the layers of the older one that the film lacks or holds otherwise, each taken back with one press.

import { useEffect, useMemo, useState } from 'preact/hooks';
import { upgradeDoc, type TrammeDoc } from '@tramme/core';
import { api } from '../api.ts';
import { requireFileProject, sameFileProject, type FileProject } from '../files.ts';
import { Stills } from '../frames.ts';
import { t } from '../i18n/index.ts';
import { fmtSeconds } from '../model.ts';
import { commit, S, toast } from '../state.ts';
import { changedLayers, takeLayer } from '../version-compare.ts';
import type { Snap } from '../versions.ts';
import { Modal, Seg, Select } from './controls.tsx';
import { Icon } from './icons.tsx';

/** what stands on one side: the film now, or a version by its file */
const NOW = '';
let stills: Stills | null = null;

export function VersionCompare({ project, versions, first, onClose }: { project: FileProject; versions: Snap[]; first: Snap; onClose: () => void }) {
  const [left, setLeft] = useState(first.file), [right, setRight] = useState(NOW);
  const [docs, setDocs] = useState<Record<string, TrammeDoc>>({});
  const [mode, setMode] = useState<'side' | 'curtain'>('side');
  const [time, setTime] = useState(() => S.time.peek());
  const [curtain, setCurtain] = useState(50);
  const [pics, setPics] = useState<[string, string] | null>(null);
  const now = S.doc.value;
  const docOf = (file: string) => (file === NOW ? now : docs[file]);
  // a version's document, read once
  useEffect(() => {
    for (const file of [left, right]) {
      if (file === NOW || docs[file]) continue;
      void api.readText(project.id, file).then((r) => {
        requireFileProject(project);
        if (r) setDocs((d) => ({ ...d, [file]: upgradeDoc(JSON.parse(r.text)) as TrammeDoc }));
      }).catch((e) => toast((e as Error).message, 'error'));
    }
  }, [left, right]);
  const a = docOf(left), b = docOf(right);
  // the instant both show: within the shorter of the two main compositions, on a frame of the film now
  const fps = now.compositions[now.root].fps;
  const length = a && b ? Math.min(a.compositions[a.root].duration, b.compositions[b.root].duration) : 0;
  const last = Math.max(0, (Math.ceil(length * fps) - 1) / fps);
  const at = Math.min(time, last);
  useEffect(() => {
    if (!a || !b) return;
    let live = true;
    stills ??= new Stills();
    void (async () => {
      try {
        const pa = await stills!.still(a, at, a.root, 480, 0.85);
        const pb = await stills!.still(b, at, b.root, 480, 0.85);
        if (live) setPics([pa, pb]);
      } catch { if (live) setPics(null); }
    })();
    return () => { live = false; };
  }, [a, b, at]);
  const options = useMemo(() => [[NOW, t('versionCompare.now')] as [string, string], ...versions.map((v) => [v.file, v.label] as [string, string])], [versions]);
  const label = (file: string) => options.find(([f]) => f === file)?.[1] ?? '';
  // the layers to take back: from a version into the film now
  const older = right === NOW && left !== NOW ? a : right !== NOW && left === NOW ? b : undefined;
  const diffs = older ? changedLayers(now, older) : [];
  const take = (id: string, name: string) => {
    if (!older || !sameFileProject(project)) return;
    if (commit(t('versionCompare.taken', { name }), takeLayer(now, older, older.root, id))) toast(t('versionCompare.taken', { name }), 'info', 2500);
  };
  const step = (n: number) => setTime(Math.max(0, Math.min(last, (Math.round(at * fps) + n) / fps)));
  return (
    <Modal title={t('versionCompare.title')} onClose={onClose} wide>
      <div class="modal-body version-compare" data-version-compare>
        <div class="version-compare-sides">
          <Select value={left} options={options} onChange={setLeft} title={t('versionCompare.left')} />
          <Select value={right} options={options} onChange={setRight} title={t('versionCompare.right')} />
        </div>
        <Seg value={mode} onChange={(v) => setMode(v as 'side' | 'curtain')} options={[['side', t('versionCompare.side')], ['curtain', t('versionCompare.curtain')]]} ariaLabel={t('versionCompare.mode')} />
        {mode === 'side'
          ? <div class="version-compare-pics">
              <figure><figcaption>{label(left)}</figcaption>{pics ? <img src={pics[0]} alt="" data-compare-left /> : <div class="muted">…</div>}</figure>
              <figure><figcaption>{label(right)}</figcaption>{pics ? <img src={pics[1]} alt="" data-compare-right /> : <div class="muted">…</div>}</figure>
            </div>
          : <div class="version-curtain">
              {pics ? <><img src={pics[1]} alt="" data-compare-right /><img src={pics[0]} alt="" data-compare-left style={{ clipPath: `inset(0 ${100 - curtain}% 0 0)` }} /><i style={{ left: `${curtain}%` }} /></> : <div class="muted">…</div>}
              <input type="range" min={0} max={100} value={curtain} aria-label={t('versionCompare.curtainAt')} onInput={(e) => setCurtain(+(e.target as HTMLInputElement).value)} />
            </div>}
        <div class="version-compare-time">
          <button class="icon-btn" title={t('versionCompare.frameBack')} aria-label={t('versionCompare.frameBack')} data-compare-step="-1" onClick={() => step(-1)}><Icon name="prev" /></button>
          <input type="range" min={0} max={last} step={1 / fps} value={at} aria-label={t('timeline.time')} onInput={(e) => setTime(+(e.target as HTMLInputElement).value)} />
          <button class="icon-btn" title={t('versionCompare.frameNext')} aria-label={t('versionCompare.frameNext')} data-compare-step="1" onClick={() => step(1)}><Icon name="next" /></button>
          <span class="mono" data-compare-time>{fmtSeconds(at)}</span>
        </div>
        {older && <div class="version-compare-layers">
          <div class="muted">{t('versionCompare.layers')}</div>
          {!diffs.length && <div class="faint">{t('versionCompare.noDiff')}</div>}
          {diffs.map((d) => (
            <div key={d.id} class="version-compare-layer" data-diff-layer={d.id}>
              <span class="grow">{d.name}</span>
              <span class="faint">{d.state === 'gone' ? t('versionCompare.gone') : t('versionCompare.changed')}</span>
              <button class="btn sm" data-take-layer={d.id} onClick={() => take(d.id, d.name)}>{t('versionCompare.take')}</button>
            </div>
          ))}
        </div>}
      </div>
    </Modal>
  );
}
