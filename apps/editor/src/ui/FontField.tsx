// Choosing a font (plan I4): the current one shown in its own face; a list that searches the project's fonts and the
// catalogue of open families by name, or by the letters typed (a family that covers them), each family shown in its
// own face and script; favourites, the recent ones, and the families that go well with the current one. A family of
// the catalogue is brought into the project when chosen.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { TrammeDoc } from '@tramme/core';
import { api } from '../api.ts';
import { t } from '../i18n/index.ts';
import { readProjectText } from '../plugins/read-project-text.ts';
import { prefs, setPrefs } from '../settings.ts';
import { commit, S } from '../state.ts';
import { loadCatalogue, type Catalogue, type Typeface } from '../typefaces/catalogue.ts';
import { fontFiles } from '../typefaces/files.ts';
import { mainScript, scriptSample } from '../typefaces/samples.ts';
import { findFamilies, projectFamilies, type Family } from '../typefaces/pick.ts';
import { bringTypeface } from '../typefaces/tools.ts';
import { Popover } from './controls.tsx';

/** a catalogue family's preview face, fetched once (its regular weight, in its own script) */
const previews = new Map<string, Promise<void>>();
function preview(font: Typeface) {
  if (previews.has(font.family) || typeof FontFace === 'undefined') return;
  const file = fontFiles(font, { weights: [400], subset: mainScript(font.subsets) })[0];
  if (!file) return;
  const face = new FontFace(font.family, `url(${file.url})`, { weight: file.weight, style: file.style });
  previews.set(font.family, face.load().then((f) => { document.fonts.add(f); }, () => {}));
}

export function FontField({ value, doc, onCommit, nullable }: { value: string | null; doc: TrammeDoc; onCommit: (id: string | null) => void; nullable?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const project = useMemo(() => projectFamilies(doc), [doc.assets]);
  const current = value ? doc.assets[value] : undefined, family = current?.family || value || '';
  useEffect(() => { if (anchor) { void loadCatalogue().then(setCatalogue, () => setCatalogue({ pin: '', fonts: [] })); search.current?.focus(); } }, [anchor]);
  const byName = (f: string): Family => ({ family: f, asset: project.find((p) => p.family === f)?.asset, font: catalogue?.fonts.find((x) => x.family === f) });
  const favourites = prefs.value.fontFavourites.map(byName), recent = prefs.value.fontRecent.filter((f) => f !== family).map(byName);
  const pairs = (catalogue?.fonts.find((x) => x.family === family)?.pairs ?? []).map((id) => catalogue!.fonts.find((x) => x.id === id)).filter((x): x is Typeface => !!x).map((font) => byName(font.family));
  const found = findFamilies(catalogue, project, query);

  const remember = (f: string) => setPrefs({ fontRecent: [f, ...prefs.peek().fontRecent.filter((x) => x !== f)].slice(0, 8) });
  const choose = async (f: Family) => {
    setError(null);
    if (f.asset) { onCommit(f.asset); remember(f.family); setAnchor(null); return; }
    if (!f.font) return;
    const projectId = S.project.peek()?.id;
    if (!projectId) return;
    setBusy(f.family);
    try {
      const r = await bringTypeface(f.font, 'text', {
        doc: S.doc.peek(),
        writeFile: async (path, data) => { await api.write(projectId, path, typeof data === 'string' ? new Blob([data], { type: 'application/json' }) : data); return path; },
        readText: (path) => readProjectText(projectId, path),
      });
      if (!r.ops.length && !r.ids.length) { setError(r.text); return; }
      if (r.ops.length) commit(t('fontPicker.brought', { name: f.family }), r.ops);
      onCommit(r.ids[0]); remember(f.family); setAnchor(null);
    } finally { setBusy(null); }
  };
  const star = (f: string) => { const fav = prefs.peek().fontFavourites; setPrefs({ fontFavourites: fav.includes(f) ? fav.filter((x) => x !== f) : [f, ...fav].slice(0, 24) }); };

  const row = (f: Family, key: string) => {
    if (f.font) preview(f.font);
    const fav = prefs.value.fontFavourites.includes(f.family);
    return (
      <div class={`font-row${f.family === family ? ' on' : ''}`} key={key}>
        <button class="font-pick" disabled={!!busy} onClick={() => void choose(f)} style={{ fontFamily: `"${f.family}", sans-serif` }}>
          <span class="font-name">{f.family}</span>
          <span class="font-sample">{busy === f.family ? t('fontPicker.bringing') : scriptSample(f.font?.subsets ?? ['latin'])}</span>
        </button>
        <button class={`font-star${fav ? ' on' : ''}`} aria-pressed={fav} title={fav ? t('fontPicker.unstar') : t('fontPicker.star')} onClick={() => star(f.family)}>{fav ? '★' : '☆'}</button>
      </div>
    );
  };
  const section = (title: string, list: Family[], key: string) => (list.length ? <div class="font-section" key={key}><div class="font-head">{title}</div>{list.map((f, i) => row(f, `${key}${i}`))}</div> : null);

  return (
    <div class="font-field">
      <button class="field font-current" onClick={(e) => setAnchor(anchor ? null : e.currentTarget as HTMLElement)} style={family ? { fontFamily: `"${family}", sans-serif` } : {}}>
        {current?.name || family || t('fontPicker.none')}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} class="font-picker">
          <input ref={search} class="font-search" type="search" value={query} placeholder={t('fontPicker.search')} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
          {error && <div class="font-error">{error}</div>}
          {query.trim()
            ? (found.length ? section(t('fontPicker.found'), found, 'q') : <div class="font-empty">{catalogue ? t('fontPicker.nothing') : t('fontPicker.loading')}</div>)
            : <>
              {nullable && <div class="font-section"><button class="font-pick plain" onClick={() => { onCommit(null); setAnchor(null); }}>{t('fontPicker.none')}</button></div>}
              {section(t('fontPicker.inProject'), project, 'p')}
              {section(t('fontPicker.favourites'), favourites, 'f')}
              {section(t('fontPicker.recent'), recent, 'r')}
              {family && section(t('fontPicker.pairs', { name: family }), pairs, 'w')}
            </>}
        </Popover>
      )}
    </div>
  );
}
