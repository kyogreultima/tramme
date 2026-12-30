// Plain-language commands, without a model (plan R12): "titre au centre", "coupe les 2 premières secondes", "fond
// bleu nuit", "ajoute un fondu", in French and in English, read by rules and done at once, offline and free. What
// the rules do not read goes to the assistant as before.

import { applyOps, carriedStart, pointer, removeLayersOps, shiftLayerOps, staticValue, type Layer, type Op, type TrammeDoc } from '@tramme/core';

export interface Plain { label: string; ops: Op[]; select?: string[] }

/** the colours named in a command, French and English: what each reads as */
export const COLOURS: [RegExp, string][] = [
  [/\b(bleu nuit|midnight blue|navy(?: blue)?|bleu marine)\b/, '#0b1a3a'],
  [/\b(bleu ciel|sky blue|light blue)\b/, '#7cc4f5'],
  [/\b(bleu|blue)\b/, '#2f6bff'],
  [/\b(rouge|red)\b/, '#e5383b'],
  [/\b(vert|green)\b/, '#2bb673'],
  [/\b(jaune|yellow)\b/, '#ffd23f'],
  [/\b(orange)\b/, '#ff8c1a'],
  [/\b(violet|purple)\b/, '#8a4fff'],
  [/\b(rose|pink)\b/, '#ff5fa2'],
  [/\b(noir|black)\b/, '#000000'],
  [/\b(blanc|white)\b/, '#ffffff'],
  [/\b(gris|gr[ae]y)\b/, '#808080'],
  [/\b(beige|cr[eè]me|cream)\b/, '#f3ead8'],
];
const colourIn = (s: string) => COLOURS.find(([re]) => re.test(s))?.[1] ?? null;

/** a number written in figures or in words, up to twenty */
const WORDS: Record<string, number> = { un: 1, une: 1, one: 1, a: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5, six: 6, sept: 7, seven: 7, huit: 8, eight: 8, neuf: 9, nine: 9, dix: 10, ten: 10, quinze: 15, fifteen: 15, vingt: 20, twenty: 20 };
const num = (s: string) => (s in WORDS ? WORDS[s] : Number(s.replace(',', '.')));
const N = String.raw`(\d+(?:[.,]\d+)?|un|une|one|a|deux|two|trois|three|quatre|four|cinq|five|six|sept|seven|huit|eight|neuf|nine|dix|ten|quinze|fifteen|vingt|twenty)`;

/** the words of a command, lower case, without the courtesy around them and the final stop */
export function plainText(text: string): string {
  return text.toLowerCase().normalize('NFC').replace(/[’]/g, "'").replace(/\s+/g, ' ').trim()
    .replace(/^(?:s'il te pla[iî]t|s'il vous pla[iî]t|please|peux-tu|pourrais-tu|can you|could you)[, ]*/, '')
    .replace(/[, ]*(?:s'il te pla[iî]t|s'il vous pla[iî]t|please)$/, '').replace(/[.!?]+$/, '').trim();
}

/** the layer a command is about: the one chosen, else the title (named so, else the largest text) */
function target(doc: TrammeDoc, compId: string, selection: string[], titleOnly = false): string | null {
  const c = doc.compositions[compId];
  const chosen = selection.filter((id) => c.layers[id]);
  if (chosen.length && !titleOnly) return chosen[0];
  const texts = Object.entries(c.layers).filter(([, l]) => l.type.startsWith('text'));
  const named = texts.find(([id, l]) => /titre|title/i.test(l.name ?? id));
  if (named) return named[0];
  const size = (l: Layer) => Number(staticValue((l.props ?? {}).size)) || 0;
  return texts.sort((a, b) => size(b[1]) - size(a[1]))[0]?.[0] ?? (chosen[0] ?? null);
}
const layerPath = (compId: string, id: string, ...rest: (string | number)[]) => pointer('compositions', compId, 'layers', id, ...rest);
const setOp = (doc: TrammeDoc, compId: string, id: string, at: 'transform' | 'props', key: string, value: unknown): Op => {
  const l = doc.compositions[compId].layers[id];
  if (!l[at]) return { op: 'add', path: layerPath(compId, id, at), value: { [key]: value } };
  return { op: (l[at] as Record<string, unknown>)[key] === undefined ? 'add' : 'replace', path: layerPath(compId, id, at, key), value };
};
const posOf = (doc: TrammeDoc, compId: string, id: string): [number, number] => {
  const c = doc.compositions[compId], p = staticValue((doc.compositions[compId].layers[id].transform ?? {}).position);
  return Array.isArray(p) && p.length >= 2 ? [Number(p[0]), Number(p[1])] : [c.width / 2, c.height / 2];
};

/** the first seconds cut: what ends before goes, what crosses starts there, the rest moves earlier */
export function cutStartOps(doc: TrammeDoc, compId: string, s: number): Op[] {
  const c = doc.compositions[compId];
  if (!(s > 0) || s >= c.duration) return [];
  const out: Op[] = [];
  let d = doc;
  const step = (ops: Op[]) => { if (ops.length) { d = applyOps(d, ops).doc; out.push(...ops); } };
  const top = () => d.compositions[compId].order.filter((id) => d.compositions[compId].layers[id]);
  step(removeLayersOps(d, compId, top().filter((id) => (d.compositions[compId].layers[id].out ?? c.duration) <= s)));
  for (const id of top()) {
    const l = d.compositions[compId].layers[id], from = l.in ?? 0;
    if (from >= s) continue;
    // a clip that crosses the cut starts at it, what it plays kept where it was
    const start = carriedStart(l, s - from);
    step([{ op: 'add', path: layerPath(compId, id, 'in'), value: s }, ...(start !== null ? [{ op: 'add' as const, path: layerPath(compId, id, 'props', 'start'), value: start }] : [])]);
  }
  for (const id of top()) step(shiftLayerOps(d, compId, id, -s));
  step([{ op: 'replace', path: pointer('compositions', compId, 'duration'), value: Math.round((c.duration - s) * 1000) / 1000 }]);
  return out;
}

type Rule = { re: RegExp; make: (m: RegExpMatchArray, doc: TrammeDoc, compId: string, selection: string[], raw: string) => Plain | null };
/** the words between quotes, as written (the rules read the text in lower case) */
const quoted = (raw: string) => /[«"“'] ?(.+?) ?[»"”']\s*[.!]?\s*$/.exec(raw.trim())?.[1] ?? null;
const RULES: Rule[] = [
  // the title, or the chosen layer, in the middle or against an edge
  { re: /^(?:(?:mets|place|centre|recentre|center|centre|put|move) )?(?:le |la |the )?(titre|title|texte|text|calque|layer|it|le|la)? ?(?:au |in the |at the |to the )?(centre|center|milieu|middle|en haut|top|en bas|bottom|à gauche|left|à droite|right)(?: de l'image| of the (?:frame|picture|screen))?$/, make: (m, doc, compId, sel) => {
    const which = m[1] ?? '';
    const id = target(doc, compId, sel, /titre|title/.test(which));
    if (!id) return null;
    const c = doc.compositions[compId], [x, y] = posOf(doc, compId, id), w = m[2];
    const to: [number, number] = /centre|center|milieu|middle/.test(w) ? [c.width / 2, c.height / 2] : /haut|top/.test(w) ? [x, c.height * 0.18] : /bas|bottom/.test(w) ? [x, c.height * 0.82] : /gauche|left/.test(w) ? [c.width * 0.2, y] : [c.width * 0.8, y];
    return { label: `${which || 'layer'} ${w}`, ops: [setOp(doc, compId, id, 'transform', 'position', to.map((v) => Math.round(v)))], select: [id] };
  } },
  { re: /^(?:centre|center|centrer?) (?:le titre|the title)$/, make: (_m, doc, compId, sel) => RULES[0].make(['', 'titre', 'centre'] as unknown as RegExpMatchArray, doc, compId, sel, '') },
  // the first or last seconds cut
  { re: new RegExp(String.raw`^(?:coupe|enlève|supprime|retire|cut|trim|remove|delete) (?:les |the )?${N} premi[eè]res? secondes?$|^(?:coupe|enlève|retire|cut|trim|remove) (la |the )(?:premi[eè]re seconde|first second)$|^(?:cut|trim|remove) (?:the )?first ${N} seconds?$|^(?:trim|cut) ${N} ?s(?:econds?)? (?:from|off) the (?:start|beginning)$`), make: (m, doc, compId) => {
    const s = m[2] !== undefined && m[1] === undefined && !m[3] && !m[4] ? 1 : num(m[1] ?? m[3] ?? m[4]);
    const ops = cutStartOps(doc, compId, s);
    return ops.length ? { label: `cut ${s} s`, ops } : null;
  } },
  { re: new RegExp(String.raw`^(?:coupe|enlève|retire|cut|trim|remove) (?:les |the )?${N} derni[eè]res? secondes?$|^(?:cut|trim|remove) (?:the )?last ${N} seconds?$`), make: (m, doc, compId) => {
    const s = num(m[1] ?? m[2]), c = doc.compositions[compId];
    return s > 0 && s < c.duration ? { label: `cut the last ${s} s`, ops: [{ op: 'replace', path: pointer('compositions', compId, 'duration'), value: Math.round((c.duration - s) * 1000) / 1000 }] } : null;
  } },
  // the length of the film
  { re: new RegExp(String.raw`^(?:(?:fais |make )?(?:durer )?(?:le film |the film |the video |it )?(?:durer |last |be )?${N} ?(?:s|secondes?|seconds?)(?: long)?|(?:durée|duration|length) (?:de |of |à |to )?${N} ?(?:s|secondes?|seconds?))$`), make: (m, doc, compId) => {
    const s = num(m[1] ?? m[2]);
    return s > 0 && s <= 3600 ? { label: `${s} s`, ops: [{ op: 'replace', path: pointer('compositions', compId, 'duration'), value: s }] } : null;
  } },
  // the background's colour
  { re: /^(?:(?:mets |change |make |set |paint )?(?:le |the )?(?:fond|background|arrière-plan)(?: en| to| in)?|(?:fond|background)) (.+)$/, make: (m, doc, compId) => {
    const hex = colourIn(m[1]);
    if (!hex) return null;
    const c = doc.compositions[compId];
    return { label: `background ${m[1]}`, ops: [{ op: c.background === undefined ? 'add' : 'replace', path: pointer('compositions', compId, 'background'), value: hex }] };
  } },
  // a fade: on the chosen layer, or in and out of the whole film
  { re: /^(?:ajoute|mets|add|put)(?: un| une| a)? (?:fondu|fade)(?: (?:au début|à l'entrée|in|at the start)| (?:à la fin|out|at the end)| (?:au début et à la fin|in and out))?$|^(?:fade it in|fade in|fondu d'entrée|fondu)$/, make: (m, doc, compId, sel) => {
    const whole = m[0], c = doc.compositions[compId];
    const ids = sel.filter((id) => c.layers[id]).length ? sel.filter((id) => c.layers[id]) : c.order.filter((id) => c.layers[id]);
    const atIn = /début|entrée|\bin\b|\bstart\b/.test(whole), atOut = /\bfin\b|\bout\b|\bend\b/.test(whole);
    const inOnly = atIn && !atOut, outOnly = atOut && !atIn;
    const ops: Op[] = [];
    for (const id of ids) {
      const l = c.layers[id], from = l.in ?? 0, to = l.out ?? c.duration, len = Math.min(0.5, (to - from) / 3);
      const base = Number(staticValue((l.transform ?? {}).opacity) ?? 1);
      const keysIn = [{ t: from, v: 0, ease: 'out' }, { t: from + len, v: base }], keysOut = [{ t: to - len, v: base, ease: 'in' }, { t: to, v: 0 }];
      ops.push(setOp(doc, compId, id, 'transform', 'opacity', { $k: inOnly ? keysIn : outOnly ? keysOut : [...keysIn, ...keysOut] }));
    }
    return ops.length ? { label: 'fade', ops } : null;
  } },
  // a title, with its words
  { re: /^(?:ajoute|mets|écris|add|write|put)(?: un| a)? (?:titre|title|texte|text)(?: qui dit| saying| that says)? ?[«"“'] ?(.+?) ?[»"”']$/, make: (m, doc, compId, _sel, raw) => {
    const c = doc.compositions[compId], words = quoted(raw) ?? m[1];
    let id = 'title', n = 1;
    while (c.layers[id]) id = `title${++n}`;
    return { label: `title ${words}`, select: [id], ops: [
      { op: 'add', path: layerPath(compId, id), value: { type: 'text', name: words.slice(0, 40), transform: { position: [Math.round(c.width / 2), Math.round(c.height / 2)] }, props: { text: words, size: Math.round(Math.min(c.width, c.height) / 9), color: '#ffffff', align: 'center' } } },
      { op: 'add', path: pointer('compositions', compId, 'order', '-'), value: id },
    ] };
  } },
  // the words of the title changed
  { re: /^(?:change|remplace|mets) (?:le texte du titre|le titre|the title(?:'s text)?|the text) (?:en|par|to|with) [«"“'] ?(.+?) ?[»"”']$/, make: (m, doc, compId, sel, raw) => {
    const id = target(doc, compId, sel, true), words = quoted(raw) ?? m[1];
    return id ? { label: `text ${words}`, ops: [setOp(doc, compId, id, 'props', 'text', words)], select: [id] } : null;
  } },
  // the chosen layer, or the title, coloured
  { re: /^(?:mets |make |colou?r |paint |passe )?(?:le titre|the title|le texte|the text|it|le|la|ça)? ?(?:en|in|to)? ?(bleu nuit|bleu ciel|bleu marine|bleu|rouge|vert|jaune|orange|violet|rose|noir|blanc|gris|blue|red|green|yellow|purple|pink|black|white|gr[ae]y|navy)$/, make: (m, doc, compId, sel) => {
    const id = target(doc, compId, sel, /titre|title/.test(m[0]));
    if (!id) return null;
    const l = doc.compositions[compId].layers[id], key = l.type.startsWith('text') ? 'color' : l.type.startsWith('shape.') ? 'fill' : null;
    const hex = colourIn(m[1]);
    return key && hex ? { label: `${key} ${m[1]}`, ops: [setOp(doc, compId, id, 'props', key, hex)], select: [id] } : null;
  } },
  // bigger, smaller
  { re: /^(?:(?:rends|make|fais) )?(?:le titre |the title |le texte |the text |it |le |la )?(?:plus grand|bigger|larger|plus gros|plus petit|smaller|moins grand)$|^(agrandis|grossis|enlarge|réduis|rapetisse|shrink)(?: le titre| the title| le texte| the text| it|-le|-la)?$/, make: (m, doc, compId, sel) => {
    const id = target(doc, compId, sel, /titre|title/.test(m[0]));
    if (!id) return null;
    const up = /grand|big|larg|gros|agrandis|grossis|enlarge/.test(m[0]) && !/moins/.test(m[0]);
    const l = doc.compositions[compId].layers[id];
    if (l.type.startsWith('text')) {
      const size = Number(staticValue((l.props ?? {}).size)) || 64;
      return { label: up ? 'bigger' : 'smaller', ops: [setOp(doc, compId, id, 'props', 'size', Math.round(size * (up ? 1.25 : 0.8)))], select: [id] };
    }
    const s = staticValue((l.transform ?? {}).scale);
    const k = up ? 1.25 : 0.8, now = Array.isArray(s) ? s.map(Number) : [Number(s ?? 1), Number(s ?? 1)];
    return { label: up ? 'bigger' : 'smaller', ops: [setOp(doc, compId, id, 'transform', 'scale', now.map((v) => Math.round(v * k * 1000) / 1000))], select: [id] };
  } },
  // half transparent, opaque
  { re: /^(?:(?:rends|make|mets) )?(?:le |la |it |the title |le titre )?(?:à moitié transparente?|semi-transparente?|half transparent|semi-transparent|transparente? à moitié)$/, make: (_m, doc, compId, sel) => {
    const id = target(doc, compId, sel);
    return id ? { label: 'half transparent', ops: [setOp(doc, compId, id, 'transform', 'opacity', 0.5)], select: [id] } : null;
  } },
  // the chosen layer removed
  { re: /^(?:supprime|efface|enlève|retire|delete|remove)(?:-le|-la| le calque| the layer| it| ça| this)?$/, make: (_m, doc, compId, sel) => {
    const ids = sel.filter((id) => doc.compositions[compId].layers[id]);
    return ids.length ? { label: 'delete', ops: removeLayersOps(doc, compId, ids), select: [] } : null;
  } },
];

/** the command read from these words, with the changes it makes; null when no rule reads it (it goes to the assistant) */
export function plainCommand(text: string, doc: TrammeDoc, compId: string, selection: string[] = []): Plain | null {
  const s = plainText(text);
  if (!s || s.length > 80 || !doc.compositions[compId]) return null;
  for (const rule of RULES) {
    const m = s.match(rule.re);
    if (!m) continue;
    try {
      const made = rule.make(m, doc, compId, selection, text);
      if (made?.ops.length) { applyOps(doc, made.ops); return made; }
    } catch { /* this rule does not apply here: the next may */ }
  }
  return null;
}
