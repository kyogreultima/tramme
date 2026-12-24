// The sound library: what each sound is (kind, tags, length, the moment it
// lands on) wherever it comes from: files shipped with Tramme, sounds written
// as code (synthesis), the user's own library shared by the projects, sounds
// made by a provider. The assistant searches it by words, the way it would
// ask a sound designer.

export type SoundSource = 'built-in' | 'preset' | 'library';

export interface SoundEntry {
  /** unique in the library: lower case words and digits joined by - */
  id: string;
  title: string;
  /** what it is: impact, whoosh, riser, fall, click, glitch, chime, sting, boom, zap, pop, ui, ambience, music, voice… */
  kind: string;
  /** words it is found by: material, weight, mood, use */
  tags: string[];
  /** variants of one sound share it, so a sound placed many times does not repeat itself */
  family?: string;
  source: SoundSource;
  /** built-in: path under the library (impact/impactMetal_heavy_000.ogg); library: its file name */
  file?: string;
  /** preset: the code of the sound (the body of an async function (ctx, kit)) */
  code?: string;
  /** seconds */
  duration: number;
  /** the moment it lands on, seconds from its start (placed on the moment asked for) */
  peakAt: number;
  peakDb?: number;
  /** how loud it sounds (loudest 400 ms, dBFS) */
  loudDb?: number;
  license?: string;
  author?: string;
  /** where it comes from (its page), for the credits */
  url?: string;
  /** a sound made by a provider: what it was asked */
  prompt?: string;
  provider?: string;
  /** packed 512-dimensional CLAP audio vector, when the local model was available */
  clap?: string;
}

const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(Boolean);

/** words that mean the same kind of sound, so a request finds it in its own terms */
const ALIASES: Record<string, string[]> = {
  impact: ['hit', 'thud', 'bang', 'knock', 'punch', 'slam'],
  whoosh: ['swoosh', 'swish', 'swipe', 'pass', 'transition', 'woosh'],
  riser: ['rise', 'build', 'buildup', 'tension', 'up', 'ascend', 'uplifter'],
  fall: ['down', 'drop', 'descend', 'downlifter'],
  boom: ['explosion', 'sub', 'bass', 'drop'],
  click: ['tap', 'tick', 'button', 'switch', 'toggle', 'select'],
  chime: ['ding', 'bell', 'notification', 'glass', 'sparkle'],
  sting: ['jingle', 'logo', 'outro', 'ending', 'fanfare'],
  glitch: ['digital', 'error', 'noise', 'data', 'stutter'],
  zap: ['laser', 'electric', 'shot', 'beam'],
  pop: ['bubble', 'blip', 'appear'],
};

/**
 * French words of a request and the library's English words for them (plan C14): the tags are in
 * English, a request in French finds them all the same. Without accents, as the search reads them.
 */
const FRENCH: Record<string, string[]> = {
  coup: ['hit', 'impact'], frappe: ['hit', 'impact'], choc: ['impact', 'hit'], percussion: ['impact', 'drums'], claque: ['slam', 'hit'], cogner: ['knock'], toc: ['knock', 'tap'],
  souffle: ['whoosh'], passage: ['whoosh', 'pass'], balayage: ['swoosh', 'swipe'], glisse: ['swish'], vent: ['air', 'whoosh'], air: ['air'],
  montee: ['riser', 'rise', 'build', 'up'], monte: ['riser', 'up'], tension: ['tension'], suspense: ['tension', 'riser'], descente: ['fall', 'down'], chute: ['fall', 'drop'], tomber: ['fall', 'drop'], tombe: ['fall'],
  explosion: ['explosion', 'boom'], grondement: ['boom', 'low'], basse: ['bass', 'sub', 'low'], grave: ['low', 'deep'], profond: ['deep'],
  clic: ['click'], clics: ['click'], cliquer: ['click'], bouton: ['button'], interrupteur: ['switch'], bascule: ['toggle'], touche: ['keys', 'button'], tic: ['tick'],
  carillon: ['chime'], clochette: ['chime', 'bell'], cloche: ['bell'], sonnette: ['bell'], notification: ['notification', 'alert'], alerte: ['alert'], verre: ['glass'], scintillement: ['sparkle'],
  generique: ['sting', 'logo'], fin: ['outro', 'ending'], logo: ['logo'], fanfare: ['fanfare', 'jingle'],
  numerique: ['digital'], erreur: ['error'], echec: ['fail'], faux: ['wrong'], bruit: ['noise'], parasite: ['glitch', 'noise'], bug: ['glitch'],
  laser: ['laser'], electrique: ['electric', 'zap'], tir: ['shot', 'laser'], rayon: ['beam', 'laser'],
  bulle: ['bubble', 'pop'], apparition: ['appear', 'pop'], apparait: ['appear'], disparition: ['disappear'], disparait: ['disappear'],
  interface: ['ui', 'interface'], jeu: ['game'], retro: ['retro'], espace: ['space'], spatial: ['space'], science: ['sci'], fiction: ['fi'], technologie: ['tech'], tech: ['tech'], synthe: ['synth'], bruitage: ['foley'],
  lourd: ['heavy'], leger: ['light'], doux: ['soft'], dur: ['hard'], fort: ['loud', 'heavy'], petit: ['small'], grand: ['large', 'big'], gros: ['big'], moyen: ['medium'], intense: ['intense'], cinematique: ['cinematic'],
  positif: ['positive', 'success'], negatif: ['negative'], succes: ['success'], reussi: ['success'], termine: ['done'], confirmation: ['confirmation'], question: ['question'],
  metal: ['metal', 'metallic'], metallique: ['metal', 'metallic'], acier: ['steel'], bois: ['wood'], planche: ['plank'], papier: ['paper'], papiers: ['papers', 'paper'], tissu: ['fabric', 'cloth'], vetement: ['clothing', 'clothes'], vetements: ['clothing', 'clothes'], veste: ['jacket'], beton: ['concrete'], pierre: ['stone'], eau: ['water'],
  porte: ['door'], ouvrir: ['open'], ouverture: ['open'], fermer: ['close'], fermeture: ['close'], casse: ['break'], cassure: ['break'], fracas: ['crash'], craquement: ['crunch'], dechirure: ['tear'], dechirer: ['tear'], froissement: ['rustle', 'rustling'], bruissement: ['rustle'],
  pas: ['footstep', 'steps', 'footsteps'], marche: ['walk', 'steps'], escalier: ['stairs'], escaliers: ['stairs'], saut: ['jump'], sauter: ['jump'], corbeille: ['trash'], poubelle: ['trash'],
  clavier: ['keyboard', 'typing'], taper: ['typing'], frappe_clavier: ['typing'], souris: ['mouse'], ordinateur: ['computer'], defiler: ['scroll'], survol: ['hover', 'rollover'], agrandir: ['maximize'], reduire: ['minimize'], choisir: ['select'], selection: ['select'],
  poing: ['punch'], combat: ['fight'], bagarre: ['fight'], corps: ['body'], coussin: ['cushion'], echo: ['echo'], aigu: ['high'], pince: ['pluck', 'pizzicato'], cordes: ['strings'], orchestre: ['orchestra'], batterie: ['drums'], tambour: ['drums'],
  effrayant: ['scary', 'horror'], peur: ['scary'], horreur: ['horror'], mecanique: ['mechanical'], energie: ['energy'], champ: ['field'], force: ['force'], visqueux: ['slime'], gluant: ['slime'], avion: ['plane'], billet: ['ticket'], battement: ['flapping'], aleatoire: ['random'],
  ambiance: ['ambience'], musique: ['music'], voix: ['voice'],
};

/** the words of a request with the library's English words for its French ones */
const withEnglish = (q: string[]) => [...new Set(q.flatMap((w) => [w, ...(FRENCH[w] ?? [])]))];

export const banKey = (e: SoundEntry): string => e.family ?? e.id;
const SOURCE_ORDER: Record<SoundSource, number> = { library: 0, 'built-in': 1, preset: 2 };
export const MEANING_WEIGHT = 4;
export const MEANING_MIN = 0.35;
export const MEANING_ONLY_MIN = 0.5;

/**
 * Sounds matching the words of a request, best first: kind, tags, title and
 * family count, the aliases of a kind too. With no words, the first of each kind.
 */
export function searchSounds(entries: SoundEntry[], query = '', opts: { kind?: string; limit?: number; banned?: ReadonlySet<string>; meaning?: (e: SoundEntry) => number | null } = {}): SoundEntry[] {
  const q = withEnglish(words(query)), limit = opts.limit ?? 12;
  const pool = entries.filter((e) => (!opts.kind || e.kind === opts.kind) && !opts.banned?.has(banKey(e)));
  if (!q.length) {
    const seen = new Set<string>();
    return [...pool].sort((a, b) => SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source] || a.id.localeCompare(b.id)).filter((e) => { const key = e.family ?? e.id; if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, limit);
  }
  const scored = pool.map((e) => {
    const tags = new Set(e.tags.flatMap(words)), title = words(e.title), kindWords = [e.kind, ...(ALIASES[e.kind] ?? [])];
    let score = 0;
    for (const w of q) {
      if (w === e.kind) score += 6;
      else if (kindWords.includes(w)) score += 4;
      if (tags.has(w)) score += 3;
      if (title.includes(w)) score += 2;
      else if (title.some((x) => x.startsWith(w) && w.length > 2)) score += 1;
    }
    const similarity = opts.meaning?.(e);
    if (similarity !== null && similarity !== undefined && similarity >= (score > 0 ? MEANING_MIN : MEANING_ONLY_MIN)) score += MEANING_WEIGHT * (similarity - MEANING_MIN) / (1 - MEANING_MIN);
    return { e, score };
  }).filter((x) => x.score > 0);
  // one sound per family: its variants come with it when it is placed
  const seen = new Set<string>();
  return scored.sort((a, b) => b.score - a.score || SOURCE_ORDER[a.e.source] - SOURCE_ORDER[b.e.source] || a.e.id.localeCompare(b.e.id))
    .map((x) => x.e)
    .filter((e) => { const key = e.family ?? e.id; if (seen.has(key)) return false; seen.add(key); return true; })
    .slice(0, limit);
}

/** the variants of a sound (itself included), in a stable order */
export const variantsOf = (entries: SoundEntry[], e: SoundEntry) =>
  (e.family ? entries.filter((x) => x.family === e.family && x.source === e.source) : [e]).sort((a, b) => a.id.localeCompare(b.id));
