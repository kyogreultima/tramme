// Show packages (plan F12.3): six matching sets of an introduction, a lower third, a transition and an end
// screen, laid on a film in one go (no white flash: it would not follow the palette). All of them are drawn in the brand's plate, ink and accent tokens and the
// project's font, so changing those (the kit, or the tokens by hand, and the font file) restyles the whole set.
// A package brings its own palette to a project with no brand yet (no plate token: no kit applied); a project with
// one keeps its colours unless `colours: 'package'` asks for the package's.

import { applyOps, pointer, type Op, type Registry, type ToolContext, type ToolType, type TrammeDoc } from '@tramme/core';
import { endScreenOps } from './end-screens.ts';
import { m, t } from './i18n/index.ts';
import { INTROS, introOps } from './intros.ts';
import { cardOps } from './title-cards.ts';

export interface ShowPackage { id: string; palette: { plate: string; ink: string; accent: string; accent2: string }; intro: string; band: string; transition: 'wipe' | 'circle' | 'bars'; end: string }

export const SHOW_PACKAGES: ShowPackage[] = [
  { id: 'newsroom', palette: { plate: '#0E0E10', ink: '#FFFFFF', accent: '#FFD400', accent2: '#FF4D6D' }, intro: 'giant-slam', band: 'band-bar', transition: 'bars', end: 'two-videos' },
  { id: 'tech-review', palette: { plate: '#07060F', ink: '#F2F0FF', accent: '#22D3EE', accent2: '#F0ABFC' }, intro: 'retro-glitch', band: 'band-glass', transition: 'wipe', end: 'one-video' },
  { id: 'calm-talk', palette: { plate: '#E8EEF2', ink: '#23313B', accent: '#5B8DB8', accent2: '#8FB89A' }, intro: 'aurora-calm', band: 'band-accent', transition: 'circle', end: 'subscribe-center' },
  { id: 'editorial', palette: { plate: '#F4EFE6', ink: '#1B1A17', accent: '#C2410C', accent2: '#1E3A8A' }, intro: 'paper-cut', band: 'band-boxed', transition: 'wipe', end: 'links-list' },
  { id: 'podcast', palette: { plate: '#14110F', ink: '#F5EEE6', accent: '#E07A5F', accent2: '#F2CC8F' }, intro: 'type-on', band: 'band-role-first', transition: 'bars', end: 'social-handles' },
  { id: 'vlog', palette: { plate: '#101828', ink: '#FFFFFF', accent: '#FF6F91', accent2: '#FFC75F' }, intro: 'circle-burst', band: 'band-pill', transition: 'circle', end: 'thanks-logo' },
];

export const SHOW_NAMES: Record<string, string> = {
  newsroom: m('shows.name.newsroom'), 'tech-review': m('shows.name.tech-review'), 'calm-talk': m('shows.name.calm-talk'),
  editorial: m('shows.name.editorial'), podcast: m('shows.name.podcast'), vlog: m('shows.name.vlog'),
};

export interface ShowFields { title: string; colours?: 'package' | 'mine'; subtitle?: string; name?: string; role?: string; handle?: string; links?: string; logo?: string; cut?: number }

/** the times of a package on a film of this length: the introduction, the lower third after it, the transition, the end screen (5 to 10 s) at the end */
export function showTimes(duration: number, introLength: number, cut?: number) {
  const bandAt = +(introLength + 0.8).toFixed(3), bandLength = 4;
  const endLength = Math.max(5, Math.min(10, duration - (bandAt + bandLength + 1)));
  const length = Math.max(duration, +(bandAt + bandLength + 1 + endLength).toFixed(3));
  const endAt = +(length - endLength).toFixed(3);
  const cutAt = cut !== undefined && cut > introLength && cut < endAt ? cut : +((bandAt + bandLength + endAt) / 2).toFixed(3);
  return { bandAt, bandLength, endAt, endLength, cutAt, length };
}

/** whether the project already has a brand: a kit, or colours set by hand, gives it a plate */
export const hasBrand = (doc: TrammeDoc) => doc.tokens?.plate?.type === 'color';

/** a package laid on a composition: its palette for the tokens the project lacks, then its four parts, as one change */
export async function showOps(doc: TrammeDoc, compId: string, reg: Registry, id: string, f: ShowFields): Promise<{ ops: Op[]; times: ReturnType<typeof showTimes> }> {
  const show = SHOW_PACKAGES.find((x) => x.id === id);
  if (!show) throw new Error(`${id}: no such show package (${SHOW_PACKAGES.map((x) => x.id).join(', ')})`);
  const ops: Op[] = [];
  const step = (more: Op[]) => { ops.push(...more); doc = applyOps(doc, more).doc; };
  const theirs = (f.colours ?? (hasBrand(doc) ? 'mine' : 'package')) === 'package';
  step((Object.keys(show.palette) as (keyof ShowPackage['palette'])[]).filter((k) => theirs || doc.tokens?.[k]?.type !== 'color').map((k) => ({ op: doc.tokens?.[k] ? 'replace' : 'add', path: pointer('tokens', k), value: { type: 'color', value: show.palette[k] } }) as Op));
  // with the package's palette, the frame behind the set takes its plate too (the project's background and text tokens)
  if (theirs) step(([['background', show.palette.plate], ['text', show.palette.ink]] as const).filter(([k]) => doc.tokens?.[k]?.type === 'color').map(([k, v]) => ({ op: 'replace', path: pointer('tokens', k, 'value'), value: v }) as Op));
  const c = doc.compositions[compId], introLength = INTROS.find((x) => x.id === show.intro)!.duration;
  const times = showTimes(c.duration, introLength, f.cut);
  if (times.length > c.duration) step([{ op: 'replace', path: pointer('compositions', compId, 'duration'), value: times.length }]);
  step(introOps(doc, compId, reg, show.intro, { text: f.title, subtitle: f.subtitle, kicker: f.subtitle, logo: f.logo }, 0).ops);
  if (f.name) step(cardOps(doc, compId, reg, show.band, { text: f.name, subtitle: f.role }, times.bandAt, times.bandLength).ops);
  const tr = await reg.tool('transition').tool.run({ at: times.cutAt, style: show.transition }, { doc, compId, time: times.cutAt, selection: [], registry: reg } as unknown as ToolContext) as { ops?: Op[] };
  step(tr?.ops ?? []);
  step(endScreenOps(doc, compId, reg, show.end, { subtitle: f.handle, items: f.links, logo: f.logo }, times.endAt, times.endLength).ops);
  return { ops, times };
}

interface Input { show?: string; colours?: 'package' | 'mine'; title?: string; subtitle?: string; name?: string; role?: string; handle?: string; links?: string; logo?: string; cut?: number }

const showPackage: ToolType<Input> = {
  name: 'show-package', title: 'Show package',
  description: 'lays a matching set on the film in one go: an introduction, a lower third for the host, a transition at a cut and an end screen, all in the brand\'s colours and font (one change of the plate, ink and accent tokens or of the font restyles the whole set); none lists the six',
  input: {
    type: 'object',
    properties: {
      show: { enum: SHOW_PACKAGES.map((x) => x.id), title: 'Package', description: 'which set; none lists them' },
      title: { type: 'string', title: 'Title', description: 'the show\'s name, on the introduction' },
      subtitle: { type: 'string', title: 'Subtitle', description: 'the episode, under the title' },
      name: { type: 'string', title: 'Host', description: 'the name on the lower third (none: no lower third)' },
      role: { type: 'string', title: 'Role', description: 'under the name' },
      handle: { type: 'string', title: 'Handle', description: 'the channel\'s or the account\'s name, on the end screen' },
      links: { type: 'string', title: 'Links', description: 'one line per link, on the end screens that list them' },
      logo: { type: 'string', format: 'asset', title: 'Logo' },
      colours: { enum: ['package', 'mine'], title: 'Colours', description: 'the package\'s palette, or the project\'s brand colours; by default the brand\'s when the project has one (a kit applied)' },
      cut: { type: 'number', minimum: 0, title: 'Cut (s)', description: 'where the transition goes; between the lower third and the end by default' },
    },
  },
  ai: { when: 'a series or a recurring show: the same opening, lower thirds, transition and end every episode, restyled by the brand kit', avoid: 'a single short with no host' },
  async run(a, ctx) {
    if (!a.show) return { text: `Show packages:\n${SHOW_PACKAGES.map((x) => `- ${x.id}: introduction ${x.intro}, lower third ${x.band}, transition ${x.transition}, end ${x.end}`).join('\n')}\nCall show-package again with one and the show's title.`, label: t('shows.listed') };
    if (!a.title?.trim()) throw new Error('a show package needs the show\'s title');
    const { ops, times } = await showOps(ctx.doc, ctx.compId, ctx.registry, a.show, a as ShowFields);
    return { ops, label: t('shows.made', { name: t(SHOW_NAMES[a.show]) }), text: `Show package "${a.show}": introduction from 0 s, ${a.name ? `lower third at ${times.bandAt} s, ` : ''}transition at ${times.cutAt} s, end screen from ${times.endAt} s for ${times.endLength} s${times.length > ctx.doc.compositions[ctx.compId].duration ? ` (the composition lengthened to ${times.length} s)` : ''}. Change the plate, ink and accent tokens (or apply a kit) and the font to restyle it all.` };
  },
};

export const SHOW_TOOLS: ToolType[] = [showPackage as unknown as ToolType];
