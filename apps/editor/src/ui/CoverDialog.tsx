// « Create the thumbnail » (plan S14.1): three frames of the film offered, the best by sharpness, a face and the light,
// far enough apart; the one chosen opens in a cover composition of the shape picked, the frame filling it.

import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { api } from '../api.ts';
import { applyOps, pointer, type Op } from '@tramme/core';
import { COVER_DESIGN_NAMES, COVER_DESIGNS, coverDesignOps, type CoverDesign } from '../cover-designs.ts';
import { cutoutBlob } from '../removebg.ts';
import { candidateTimes, COVER_SHAPES, coverOps, faceAt, lighting, pickThree, scoreCandidates, sharpness, type Candidate, type CoverShape } from '../cover.ts';
import { Stills } from '../frames.ts';
import { t } from '../i18n/index.ts';
import { openReadings } from '../readings.ts';
import { commit, S, select, toast } from '../state.ts';
import { Modal, Seg, TextInput } from './controls.tsx';

export const coverOpen = signal(false);
let stills: Stills | null = null;

/** the film a composition stands for: itself, or the film it is a cover or a format of */
export const filmOf = (compId: string) => { const c = S.doc.peek().compositions[compId]; return c?.cover ?? c?.linked ?? compId; };

/** a picture's pixels, from the data URL a still is drawn as */
async function pixels(url: string): Promise<ImageData> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, c.width, c.height);
}

export function CoverDialog() {
  if (!coverOpen.value) return null;
  return <Cover />;
}

function Cover() {
  const film = filmOf(S.compId.peek()), doc = S.doc.peek(), c = doc.compositions[film];
  const [looked, setLooked] = useState(0);
  const [three, setThree] = useState<{ c: Candidate; url: string }[] | null>(null);
  const [chosen, setChosen] = useState(0);
  const [shape, setShape] = useState<CoverShape>(c.height > c.width ? '9:16' : '16:9');
  const [busy, setBusy] = useState<string | null>(null);
  const [design, setDesign] = useState<CoverDesign | 'none'>('big-title');
  const [words, setWords] = useState({ text: c.name, subtitle: '', number: '' });
  useEffect(() => {
    let live = true;
    void (async () => {
      stills ??= new Stills();
      const data = await openReadings(film).catch(() => () => undefined);
      const read: { t: number; sharp: number; light: number; face: number | null }[] = [];
      for (const at of candidateTimes(c.duration)) {
        if (!live) return;
        const img = await pixels(await stills.still(doc, at, film, 160, 0.82));
        read.push({ t: at, sharp: sharpness(img), light: lighting(img), face: (() => { try { return faceAt(doc, S.registry.peek(), film, at, data); } catch { return null; } })() });
        setLooked(read.length);
      }
      const best = pickThree(scoreCandidates(read), c.duration);
      const shown = [];
      for (const b of best) shown.push({ c: b, url: await stills.still(doc, b.t, film, 480, 0.85) });
      if (live) setThree(shown);
    })().catch((e) => { if (live) { toast((e as Error).message, 'error'); coverOpen.value = false; } });
    return () => { live = false; };
  }, []);

  const use = async () => {
    const pick = three?.[chosen];
    if (!pick || !stills) return;
    setBusy(t('cover.making'));
    try {
      const at = pick.c.t, id = `cover-${film}-${Math.round(at * 1000)}`.slice(0, 60), src = `assets/stills/${id}.jpg`, pid = S.project.peek().id;
      const url = await stills.still(S.doc.peek(), at, film, Math.min(1920, c.width), 0.92);
      const still = await (await fetch(url)).blob();
      await api.writeAny(pid, src, still);
      const made = coverOps(S.doc.peek(), film, shape, { id, src, name: t('cover.frameName', { at: at.toFixed(1) }) });
      const ops: Op[] = [...made.ops];
      let staged = applyOps(S.doc.peek(), ops).doc, subject: string | undefined;
      if (design === 'cut-out') {
        // the person cut out of the frame, a layer over it sharing its place and size: the title then passes behind
        setBusy(t('coverd.cutting'));
        try {
          const cut = await cutoutBlob(still, 'person'), csrc = `assets/stills/${id}-cut.png`;
          await api.writeAny(pid, csrc, cut.blob);
          const frame = staged.compositions[made.id].layers.frame;
          const more: Op[] = [
            { op: 'add', path: pointer('assets', `${id}-cut`), value: { type: 'image', src: csrc, name: t('coverd.part.person') } },
            { op: 'add', path: pointer('compositions', made.id, 'layers', 'person'), value: { ...frame, name: t('coverd.part.person'), props: { ...frame.props, image: `${id}-cut` } } },
            { op: 'add', path: `${pointer('compositions', made.id, 'order')}/-`, value: 'person' },
          ];
          ops.push(...more); staged = applyOps(staged, more).doc; subject = 'person';
        } catch (e) { toast((e as Error).message, 'error'); }
      }
      if (design !== 'none') ops.push(...coverDesignOps(staged, made.id, design, { ...words, subject }).ops);
      if (commit(t('cover.made'), ops)) { S.compId.value = made.id; select([]); coverOpen.value = false; }
    } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(null);
  };

  return (
    <Modal title={t('cover.title')} onClose={() => { coverOpen.value = false; }}>
      <div class="modal-body cover" data-cover>
        <p class="faint">{t('cover.lead', { name: c.name })}</p>
        {!three ? <p class="faint" data-cover-looking>{t('cover.looking', { n: looked, of: candidateTimes(c.duration).length })}</p> : (
          <div class="cover-frames">
            {three.map((x, i) => (
              <button key={x.c.t} class={`cover-frame${i === chosen ? ' on' : ''}`} data-cover-frame={i} aria-pressed={i === chosen} onClick={() => setChosen(i)}>
                <img src={x.url} alt={t('cover.frameAt', { at: x.c.t.toFixed(1) })} />
                <span class="mono faint">{t('cover.frameAt', { at: x.c.t.toFixed(1) })}</span>
              </button>
            ))}
          </div>
        )}
        <div class="row cover-designs-row"><span class="muted">{t('coverd.design')}</span>
          <div class="cover-designs" role="radiogroup" aria-label={t('coverd.design')}>
            {(['none', ...COVER_DESIGNS] as const).map((d) => (
              <button key={d} class={`chip${d === design ? ' on' : ''}`} role="radio" aria-checked={d === design} data-cover-design={d} onClick={() => setDesign(d)}>{d === 'none' ? t('coverd.none') : t(COVER_DESIGN_NAMES[d])}</button>
            ))}
          </div>
        </div>
        {design !== 'none' && <div class="row"><span class="muted">{t('coverd.titleField')}</span><TextInput value={words.text} onCommit={(v) => setWords({ ...words, text: v })} onDraft={(v) => setWords({ ...words, text: v })} /></div>}
        {design === 'number' && <div class="row"><span class="muted">{t('coverd.numberField')}</span><TextInput value={words.number} placeholder="5" onCommit={(v) => setWords({ ...words, number: v })} onDraft={(v) => setWords({ ...words, number: v })} /></div>}
        {design === 'versus' && <div class="row"><span class="muted">{t('coverd.otherField')}</span><TextInput value={words.subtitle} onCommit={(v) => setWords({ ...words, subtitle: v })} onDraft={(v) => setWords({ ...words, subtitle: v })} /></div>}
        <div class="row"><span class="muted">{t('cover.shape')}</span><Seg value={shape} options={COVER_SHAPES.map((s) => [s.id, s.id])} onChange={(v) => setShape(v as CoverShape)} /></div>
        <div class="modal-foot">
          <button class="btn ghost" onClick={() => { coverOpen.value = false; }}>{t('common.cancel')}</button>
          <button class="btn solid" data-cover-use disabled={!three?.length || !!busy} onClick={() => void use()}>{busy ?? t('cover.use')}</button>
        </div>
      </div>
    </Modal>
  );
}
