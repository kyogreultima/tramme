// Titles and bands of one click (plan F5): 12 name bands, 10 opening titles, 8 chapter heads, 6
// credits, 6 quotes, 6 key figures, 6 lists, 4 before and after comparisons and 4 price tables. Each
// is a description (rows of text, a plate, a bar, a box, where it sits) that one builder lays out:
// every text fitted to its room (fitText, plan C1) in the safe area of the frame, whatever its format
// and however long the words, as a group of ordinary layers in the project's colours and font, its
// parts entering one after the other with the animations of plan F2 and leaving with a fade.

import { applyOps, motionOps, motionSettings, motionTarget, pointer, readableColor, readableSize, safeArea, type Layer, type MotionKind, type Op, type Registry, type ToolType, type TrammeDoc } from '@tramme/core';
import { fit } from './fit.ts';
import { m, t } from './i18n/index.ts';
import { freshId } from './model.ts';
import { look } from './templates.ts';

export type CardKind = 'lower-third' | 'opening' | 'chapter' | 'credits' | 'quote' | 'stat' | 'list' | 'compare' | 'price';
/** what a card is filled with: one text per field, lists as lines */
export type CardFields = Partial<Record<'text' | 'subtitle' | 'kicker' | 'author' | 'value' | 'items' | 'before' | 'after', string>>;

type Colour = 'ink' | 'soft' | 'accent' | 'onAccent' | 'plateInk';
/** one row of text: the field it shows, its share of the frame's shorter side at most, its weight, its look */
interface Row { field: keyof CardFields; size: number; weight: number; lines?: number; upper?: boolean; tracking?: number; colour?: Colour; italic?: boolean; box?: 'accent' | 'plate' | 'outline'; prefix?: string; suffix?: string }
interface Card {
  id: string; kind: CardKind; title: string;
  /** where the block sits in the safe area, its alignment, its width (share of the safe area) */
  place: 'bottom-left' | 'bottom-center' | 'bottom-right' | 'center' | 'top-left' | 'left' | 'top-center';
  align: 'left' | 'center' | 'right';
  width: number;
  rows: Row[];
  /** behind the block: nothing, a dark plate, the accent, the project's plate, an outline, a pill */
  plate?: 'dark' | 'accent' | 'brand' | 'outline' | 'pill' | 'glass';
  /** an accent bar: left of the block, above it, under the first row */
  bar?: 'left' | 'top' | 'under';
  /** lists, credits, comparisons and prices: how their items are set */
  items?: 'list' | 'numbers' | 'ticks' | 'pairs' | 'columns' | 'plans';
  enter: MotionKind;
  stagger?: number;
  duration?: number;
}

const L = (id: string, title: string, o: Omit<Card, 'id' | 'title' | 'kind' | 'rows'> & { rows?: Row[] }): Card => ({ id, kind: 'lower-third', title, rows: o.rows ?? [{ field: 'text', size: 0.05, weight: 700 }, { field: 'subtitle', size: 0.032, weight: 500, colour: 'soft' }], ...o });
const NAME: Row = { field: 'text', size: 0.05, weight: 700 }, ROLE: Row = { field: 'subtitle', size: 0.032, weight: 500, colour: 'soft' };
const BIG: Row = { field: 'text', size: 0.1, weight: 800, lines: 2, tracking: -0.01 }, SUB: Row = { field: 'subtitle', size: 0.04, weight: 500, lines: 2, colour: 'soft' };

/** the 62 cards */
export const CARDS: Card[] = [
  // ── name bands (12)
  L('band-bar', 'Band with a bar', { place: 'bottom-left', align: 'left', width: 0.7, plate: 'dark', bar: 'left', enter: 'slide' }),
  L('band-underline', 'Underlined name', { place: 'bottom-left', align: 'left', width: 0.7, bar: 'under', enter: 'rise' }),
  L('band-boxed', 'Boxed name', { place: 'bottom-left', align: 'left', width: 0.7, rows: [{ ...NAME, box: 'accent', colour: 'onAccent' }, { ...ROLE, box: 'plate', colour: 'plateInk' }], enter: 'wipe' }),
  L('band-pill', 'Pill', { place: 'bottom-left', align: 'left', width: 0.66, plate: 'pill', enter: 'zoomIn' }),
  L('band-outline', 'Outlined band', { place: 'bottom-left', align: 'left', width: 0.7, plate: 'outline', enter: 'fade' }),
  L('band-center', 'Centred name', { place: 'bottom-center', align: 'center', width: 0.8, bar: 'top', enter: 'rise' }),
  L('band-right', 'Name on the right', { place: 'bottom-right', align: 'right', width: 0.7, plate: 'dark', enter: 'slide' }),
  L('band-caps', 'Name in capitals', { place: 'bottom-left', align: 'left', width: 0.7, rows: [{ ...NAME, upper: true, tracking: 0.08, weight: 800 }, { ...ROLE, colour: 'accent' }], enter: 'typewriter' }),
  L('band-accent', 'Accent band', { place: 'bottom-left', align: 'left', width: 0.7, plate: 'accent', rows: [{ ...NAME, colour: 'onAccent' }, { ...ROLE, colour: 'onAccent' }], enter: 'wipe' }),
  L('band-glass', 'Frosted band', { place: 'bottom-left', align: 'left', width: 0.7, plate: 'glass', bar: 'left', enter: 'blur' }),
  L('band-role-first', 'Role above the name', { place: 'bottom-left', align: 'left', width: 0.7, rows: [{ ...ROLE, upper: true, tracking: 0.1, size: 0.026, colour: 'accent' }, NAME], enter: 'rise' }),
  L('band-stacked', 'Stacked name', { place: 'bottom-left', align: 'left', width: 0.7, rows: [{ ...NAME, size: 0.06, weight: 900, lines: 2 }, ROLE], bar: 'left', enter: 'slide' }),
  // ── opening titles (10)
  { id: 'open-classic', kind: 'opening', title: 'Classic opening', place: 'center', align: 'center', width: 1, rows: [BIG, SUB], bar: 'under', enter: 'rise' },
  { id: 'open-kicker', kind: 'opening', title: 'Opening with a kicker', place: 'center', align: 'center', width: 1, rows: [{ field: 'kicker', size: 0.03, weight: 700, upper: true, tracking: 0.12, colour: 'accent' }, BIG, SUB], enter: 'fade' },
  { id: 'open-left', kind: 'opening', title: 'Opening on the left', place: 'left', align: 'left', width: 0.85, rows: [BIG, SUB], bar: 'left', enter: 'slide' },
  { id: 'open-giant', kind: 'opening', title: 'Giant title', place: 'center', align: 'center', width: 1, rows: [{ ...BIG, size: 0.16, weight: 900, upper: true, tracking: -0.02 }], enter: 'slam' },
  { id: 'open-cinema', kind: 'opening', title: 'Cinema title', place: 'center', align: 'center', width: 1, rows: [{ ...BIG, size: 0.07, weight: 500, upper: true, tracking: 0.3 }, { ...SUB, size: 0.03, tracking: 0.12 }], enter: 'blur', duration: 4 },
  { id: 'open-boxed', kind: 'opening', title: 'Boxed title', place: 'center', align: 'center', width: 0.95, rows: [{ ...BIG, box: 'accent', colour: 'onAccent' }, SUB], enter: 'wipe' },
  { id: 'open-plate', kind: 'opening', title: 'Title on a plate', place: 'center', align: 'center', width: 0.9, plate: 'brand', rows: [{ ...BIG, colour: 'plateInk' }, { ...SUB, colour: 'plateInk' }], enter: 'iris' },
  { id: 'open-outline', kind: 'opening', title: 'Framed title', place: 'center', align: 'center', width: 0.9, plate: 'outline', rows: [BIG, SUB], enter: 'zoomOut' },
  { id: 'open-type', kind: 'opening', title: 'Typed title', place: 'top-left', align: 'left', width: 0.9, rows: [{ ...BIG, weight: 700 }, SUB], enter: 'typewriter' },
  { id: 'open-glitch', kind: 'opening', title: 'Glitch title', place: 'center', align: 'center', width: 1, rows: [{ ...BIG, upper: true, weight: 900 }, { ...SUB, colour: 'accent' }], enter: 'glitch' },
  // ── chapter heads (8)
  { id: 'chapter-number', kind: 'chapter', title: 'Numbered chapter', place: 'center', align: 'center', width: 1, rows: [{ field: 'kicker', size: 0.14, weight: 900, colour: 'accent' }, { ...BIG, size: 0.07 }], enter: 'rise' },
  { id: 'chapter-left', kind: 'chapter', title: 'Chapter on the left', place: 'left', align: 'left', width: 0.85, rows: [{ field: 'kicker', size: 0.03, weight: 700, upper: true, tracking: 0.12, colour: 'accent' }, { ...BIG, size: 0.08 }], bar: 'left', enter: 'slide' },
  { id: 'chapter-plate', kind: 'chapter', title: 'Chapter card', place: 'center', align: 'center', width: 0.9, plate: 'brand', rows: [{ field: 'kicker', size: 0.035, weight: 700, upper: true, tracking: 0.1, colour: 'plateInk' }, { ...BIG, size: 0.08, colour: 'plateInk' }], enter: 'iris' },
  { id: 'chapter-underline', kind: 'chapter', title: 'Underlined chapter', place: 'center', align: 'center', width: 1, rows: [{ ...BIG, size: 0.08 }, { field: 'kicker', size: 0.03, weight: 500, colour: 'soft' }], bar: 'under', enter: 'fade' },
  { id: 'chapter-box', kind: 'chapter', title: 'Chapter in a box', place: 'top-left', align: 'left', width: 0.8, rows: [{ field: 'kicker', size: 0.03, weight: 800, box: 'accent', colour: 'onAccent', upper: true }, { ...BIG, size: 0.075 }], enter: 'wipe' },
  { id: 'chapter-caps', kind: 'chapter', title: 'Spaced chapter', place: 'center', align: 'center', width: 1, rows: [{ ...BIG, size: 0.06, upper: true, tracking: 0.25, weight: 600 }], bar: 'top', enter: 'blur' },
  { id: 'chapter-outline', kind: 'chapter', title: 'Framed chapter', place: 'center', align: 'center', width: 0.85, plate: 'outline', rows: [{ field: 'kicker', size: 0.03, weight: 700, colour: 'accent' }, { ...BIG, size: 0.07 }], enter: 'zoomIn' },
  { id: 'chapter-pop', kind: 'chapter', title: 'Popping chapter', place: 'center', align: 'center', width: 1, rows: [{ field: 'kicker', size: 0.12, weight: 900 }, { ...BIG, size: 0.06, colour: 'accent' }], enter: 'bounce' },
  // ── credits (6)
  { id: 'credits-pairs', kind: 'credits', title: 'Credits in pairs', place: 'center', align: 'center', width: 0.9, rows: [{ field: 'text', size: 0.05, weight: 800 }], items: 'pairs', enter: 'rise', stagger: 0.12, duration: 5 },
  { id: 'credits-list', kind: 'credits', title: 'Credits list', place: 'center', align: 'center', width: 0.9, rows: [{ field: 'text', size: 0.045, weight: 700, upper: true, tracking: 0.1 }], items: 'list', enter: 'fade', stagger: 0.15, duration: 5 },
  { id: 'credits-left', kind: 'credits', title: 'Credits on the left', place: 'left', align: 'left', width: 0.8, rows: [{ field: 'text', size: 0.05, weight: 800 }], items: 'pairs', bar: 'left', enter: 'slide', stagger: 0.1, duration: 5 },
  { id: 'credits-plate', kind: 'credits', title: 'Credits card', place: 'center', align: 'center', width: 0.85, plate: 'brand', rows: [{ field: 'text', size: 0.045, weight: 800, colour: 'plateInk' }], items: 'pairs', enter: 'iris', stagger: 0.1, duration: 5 },
  { id: 'credits-thanks', kind: 'credits', title: 'Thanks', place: 'center', align: 'center', width: 0.9, rows: [{ field: 'text', size: 0.08, weight: 900 }, { field: 'subtitle', size: 0.035, weight: 500, colour: 'soft' }], items: 'list', enter: 'blur', stagger: 0.12, duration: 5 },
  { id: 'credits-cinema', kind: 'credits', title: 'Cinema credits', place: 'center', align: 'center', width: 0.9, rows: [{ field: 'text', size: 0.04, weight: 500, upper: true, tracking: 0.25 }], items: 'pairs', enter: 'fade', stagger: 0.2, duration: 6 },
  // ── quotes (6)
  { id: 'quote-classic', kind: 'quote', title: 'Classic quote', place: 'center', align: 'center', width: 0.95, rows: [{ field: 'text', size: 0.06, weight: 600, lines: 4, prefix: '“', suffix: '”' }, { field: 'author', size: 0.032, weight: 500, colour: 'accent', prefix: '— ' }], enter: 'fade', duration: 5 },
  { id: 'quote-left', kind: 'quote', title: 'Quote with a bar', place: 'left', align: 'left', width: 0.85, rows: [{ field: 'text', size: 0.055, weight: 500, lines: 4, italic: true }, { field: 'author', size: 0.03, weight: 700, colour: 'soft' }], bar: 'left', enter: 'slide', duration: 5 },
  { id: 'quote-plate', kind: 'quote', title: 'Quote card', place: 'center', align: 'center', width: 0.9, plate: 'brand', rows: [{ field: 'text', size: 0.055, weight: 700, lines: 4, colour: 'plateInk' }, { field: 'author', size: 0.03, weight: 500, colour: 'plateInk' }], enter: 'iris', duration: 5 },
  { id: 'quote-big', kind: 'quote', title: 'Big quote', place: 'center', align: 'center', width: 1, rows: [{ field: 'text', size: 0.08, weight: 900, lines: 3, upper: true }, { field: 'author', size: 0.03, weight: 600, colour: 'accent' }], enter: 'zoomIn', duration: 5 },
  { id: 'quote-typed', kind: 'quote', title: 'Typed quote', place: 'top-left', align: 'left', width: 0.9, rows: [{ field: 'text', size: 0.055, weight: 500, lines: 4 }, { field: 'author', size: 0.03, weight: 700, colour: 'accent' }], enter: 'typewriter', duration: 6 },
  { id: 'quote-outline', kind: 'quote', title: 'Framed quote', place: 'center', align: 'center', width: 0.85, plate: 'outline', rows: [{ field: 'text', size: 0.05, weight: 600, lines: 4 }, { field: 'author', size: 0.03, weight: 500, colour: 'soft' }], enter: 'blur', duration: 5 },
  // ── key figures (6)
  { id: 'stat-big', kind: 'stat', title: 'Big figure', place: 'center', align: 'center', width: 1, rows: [{ field: 'value', size: 0.2, weight: 900, lines: 1, colour: 'accent' }, { field: 'text', size: 0.04, weight: 600, lines: 2 }], enter: 'bounce' },
  { id: 'stat-left', kind: 'stat', title: 'Figure on the left', place: 'left', align: 'left', width: 0.8, rows: [{ field: 'value', size: 0.18, weight: 900, lines: 1 }, { field: 'text', size: 0.04, weight: 500, lines: 2, colour: 'soft' }], bar: 'left', enter: 'slide' },
  { id: 'stat-plate', kind: 'stat', title: 'Figure card', place: 'center', align: 'center', width: 0.85, plate: 'brand', rows: [{ field: 'value', size: 0.18, weight: 900, lines: 1, colour: 'plateInk' }, { field: 'text', size: 0.038, weight: 600, lines: 2, colour: 'plateInk' }], enter: 'zoomIn' },
  { id: 'stat-boxed', kind: 'stat', title: 'Boxed figure', place: 'center', align: 'center', width: 0.9, rows: [{ field: 'value', size: 0.15, weight: 900, lines: 1, box: 'accent', colour: 'onAccent' }, { field: 'text', size: 0.04, weight: 600, lines: 2 }], enter: 'wipe' },
  { id: 'stat-kicker', kind: 'stat', title: 'Figure with a kicker', place: 'center', align: 'center', width: 1, rows: [{ field: 'kicker', size: 0.03, weight: 700, upper: true, tracking: 0.12, colour: 'soft' }, { field: 'value', size: 0.18, weight: 900, lines: 1, colour: 'accent' }, { field: 'text', size: 0.04, weight: 600, lines: 2 }], enter: 'rise' },
  { id: 'stat-slam', kind: 'stat', title: 'Slammed figure', place: 'center', align: 'center', width: 1, rows: [{ field: 'value', size: 0.22, weight: 900, lines: 1 }, { field: 'text', size: 0.04, weight: 700, lines: 2, colour: 'accent', upper: true }], enter: 'slam' },
  // ── lists (6)
  { id: 'list-ticks', kind: 'list', title: 'Ticked list', place: 'left', align: 'left', width: 0.85, rows: [{ field: 'text', size: 0.06, weight: 800, lines: 2 }], items: 'ticks', enter: 'slide', stagger: 0.15, duration: 5 },
  { id: 'list-numbers', kind: 'list', title: 'Numbered list', place: 'left', align: 'left', width: 0.85, rows: [{ field: 'text', size: 0.06, weight: 800, lines: 2 }], items: 'numbers', enter: 'rise', stagger: 0.15, duration: 5 },
  { id: 'list-dashes', kind: 'list', title: 'Simple list', place: 'left', align: 'left', width: 0.85, rows: [{ field: 'text', size: 0.055, weight: 700, lines: 2 }], items: 'list', bar: 'left', enter: 'fade', stagger: 0.15, duration: 5 },
  { id: 'list-plate', kind: 'list', title: 'List card', place: 'center', align: 'left', width: 0.85, plate: 'brand', rows: [{ field: 'text', size: 0.055, weight: 800, lines: 2, colour: 'plateInk' }], items: 'ticks', enter: 'iris', stagger: 0.12, duration: 5 },
  { id: 'list-center', kind: 'list', title: 'Centred list', place: 'center', align: 'center', width: 0.9, rows: [{ field: 'text', size: 0.06, weight: 800, lines: 2, colour: 'accent' }], items: 'list', enter: 'zoomIn', stagger: 0.15, duration: 5 },
  { id: 'list-typed', kind: 'list', title: 'Typed list', place: 'top-left', align: 'left', width: 0.9, rows: [{ field: 'text', size: 0.055, weight: 700, lines: 2 }], items: 'numbers', enter: 'typewriter', stagger: 0.4, duration: 6 },
  // ── before and after (4)
  { id: 'compare-columns', kind: 'compare', title: 'Before and after', place: 'center', align: 'center', width: 1, rows: [{ field: 'text', size: 0.055, weight: 800, lines: 2 }], items: 'columns', enter: 'rise', stagger: 0.2, duration: 5 },
  { id: 'compare-plate', kind: 'compare', title: 'Before and after cards', place: 'center', align: 'center', width: 1, plate: 'dark', rows: [{ field: 'text', size: 0.05, weight: 800, lines: 2 }], items: 'columns', enter: 'zoomIn', stagger: 0.2, duration: 5 },
  { id: 'compare-arrow', kind: 'compare', title: 'From and to', place: 'center', align: 'center', width: 1, rows: [{ field: 'text', size: 0.05, weight: 700, lines: 2, colour: 'soft' }], items: 'columns', bar: 'under', enter: 'slide', stagger: 0.25, duration: 5 },
  { id: 'compare-boxed', kind: 'compare', title: 'Before and after boxed', place: 'center', align: 'center', width: 1, plate: 'outline', rows: [{ field: 'text', size: 0.05, weight: 800, lines: 2 }], items: 'columns', enter: 'wipe', stagger: 0.2, duration: 5 },
  // ── price tables (4)
  { id: 'price-columns', kind: 'price', title: 'Price table', place: 'center', align: 'center', width: 1, rows: [{ field: 'text', size: 0.05, weight: 800, lines: 2 }], items: 'plans', enter: 'rise', stagger: 0.15, duration: 6 },
  { id: 'price-plate', kind: 'price', title: 'Price cards', place: 'center', align: 'center', width: 1, plate: 'dark', rows: [{ field: 'text', size: 0.05, weight: 800, lines: 2 }], items: 'plans', enter: 'zoomIn', stagger: 0.15, duration: 6 },
  { id: 'price-accent', kind: 'price', title: 'Price table with an accent', place: 'center', align: 'center', width: 1, rows: [{ field: 'text', size: 0.05, weight: 800, lines: 2, colour: 'accent' }], items: 'plans', bar: 'top', enter: 'slide', stagger: 0.15, duration: 6 },
  { id: 'price-outline', kind: 'price', title: 'Framed prices', place: 'center', align: 'center', width: 1, plate: 'outline', rows: [{ field: 'text', size: 0.05, weight: 800, lines: 2 }], items: 'plans', enter: 'fade', stagger: 0.15, duration: 6 },
];

/** the names of the cards (keys written whole, so the catalogs' check finds them) */
export const CARD_NAMES: Record<string, string> = {
  'band-bar': m('cards.name.band-bar'),
  'band-underline': m('cards.name.band-underline'),
  'band-boxed': m('cards.name.band-boxed'),
  'band-pill': m('cards.name.band-pill'),
  'band-outline': m('cards.name.band-outline'),
  'band-center': m('cards.name.band-center'),
  'band-right': m('cards.name.band-right'),
  'band-caps': m('cards.name.band-caps'),
  'band-accent': m('cards.name.band-accent'),
  'band-glass': m('cards.name.band-glass'),
  'band-role-first': m('cards.name.band-role-first'),
  'band-stacked': m('cards.name.band-stacked'),
  'open-classic': m('cards.name.open-classic'),
  'open-kicker': m('cards.name.open-kicker'),
  'open-left': m('cards.name.open-left'),
  'open-giant': m('cards.name.open-giant'),
  'open-cinema': m('cards.name.open-cinema'),
  'open-boxed': m('cards.name.open-boxed'),
  'open-plate': m('cards.name.open-plate'),
  'open-outline': m('cards.name.open-outline'),
  'open-type': m('cards.name.open-type'),
  'open-glitch': m('cards.name.open-glitch'),
  'chapter-number': m('cards.name.chapter-number'),
  'chapter-left': m('cards.name.chapter-left'),
  'chapter-plate': m('cards.name.chapter-plate'),
  'chapter-underline': m('cards.name.chapter-underline'),
  'chapter-box': m('cards.name.chapter-box'),
  'chapter-caps': m('cards.name.chapter-caps'),
  'chapter-outline': m('cards.name.chapter-outline'),
  'chapter-pop': m('cards.name.chapter-pop'),
  'credits-pairs': m('cards.name.credits-pairs'),
  'credits-list': m('cards.name.credits-list'),
  'credits-left': m('cards.name.credits-left'),
  'credits-plate': m('cards.name.credits-plate'),
  'credits-thanks': m('cards.name.credits-thanks'),
  'credits-cinema': m('cards.name.credits-cinema'),
  'quote-classic': m('cards.name.quote-classic'),
  'quote-left': m('cards.name.quote-left'),
  'quote-plate': m('cards.name.quote-plate'),
  'quote-big': m('cards.name.quote-big'),
  'quote-typed': m('cards.name.quote-typed'),
  'quote-outline': m('cards.name.quote-outline'),
  'stat-big': m('cards.name.stat-big'),
  'stat-left': m('cards.name.stat-left'),
  'stat-plate': m('cards.name.stat-plate'),
  'stat-boxed': m('cards.name.stat-boxed'),
  'stat-kicker': m('cards.name.stat-kicker'),
  'stat-slam': m('cards.name.stat-slam'),
  'list-ticks': m('cards.name.list-ticks'),
  'list-numbers': m('cards.name.list-numbers'),
  'list-dashes': m('cards.name.list-dashes'),
  'list-plate': m('cards.name.list-plate'),
  'list-center': m('cards.name.list-center'),
  'list-typed': m('cards.name.list-typed'),
  'compare-columns': m('cards.name.compare-columns'),
  'compare-plate': m('cards.name.compare-plate'),
  'compare-arrow': m('cards.name.compare-arrow'),
  'compare-boxed': m('cards.name.compare-boxed'),
  'price-columns': m('cards.name.price-columns'),
  'price-plate': m('cards.name.price-plate'),
  'price-accent': m('cards.name.price-accent'),
  'price-outline': m('cards.name.price-outline'),
};
/** the fields each kind asks for */
export const CARD_FIELDS: Record<CardKind, (keyof CardFields)[]> = {
  'lower-third': ['text', 'subtitle'], opening: ['text', 'subtitle'], chapter: ['kicker', 'text'], credits: ['text', 'items'], quote: ['text', 'author'],
  stat: ['value', 'text'], list: ['text', 'items'], compare: ['text', 'before', 'after'], price: ['text', 'items'],
};
/** what a card shows until it is given its own words */
export const CARD_SAMPLES: Record<CardKind, CardFields> = {
  'lower-third': { text: 'Ada Lovelace', subtitle: 'Mathematician' },
  opening: { text: 'The long way home', subtitle: 'A film in three parts', kicker: 'Episode one' },
  chapter: { kicker: '01', text: 'Where it began' },
  credits: { text: 'Credits', subtitle: 'Thank you for watching', items: 'Direction: Ada Lovelace\nCamera: Grace Hopper\nSound: Alan Turing\nEdit: Katherine Johnson' },
  quote: { text: 'Simplicity is the ultimate sophistication.', author: 'Leonardo da Vinci' },
  stat: { value: '87 %', text: 'of viewers stay to the end', kicker: 'Since launch' },
  list: { text: 'Three things to know', items: 'It starts small\nIt grows every week\nIt never stops learning' },
  compare: { text: 'What changed', before: 'Three days of edits\nTen tools', after: 'One afternoon\nOne place' },
  price: { text: 'Choose your plan', items: 'Starter | Free | 1 project; Studio | 12 / month | Unlimited projects; Team | 30 / month | Shared library' },
};

const COLOURS = (doc: TrammeDoc) => {
  const token = (name: string, fallback: string) => (doc.tokens?.[name]?.type === 'color' ? `@${name}` : fallback);
  const { accent, font } = look(doc);
  // with the brand's tokens, every colour follows them (a light plate's dark ink, the plate's colour on the accent), so one change of them restyles the card
  return { accent, font, ink: token('ink', '#FFFFFF'), plate: token('plate', '#0B0F12'), soft: token('ink', 'rgba(255,255,255,0.78)'), onAccent: token('plate', '#0B0F12'), plateInk: token('ink', '#FFFFFF') };
};

const LH = 1.2;
/** the entrances that move or scale the parts, and the time they all land within (s) */
const GEOMETRIC = new Set<MotionKind>(['rise', 'fall', 'slide', 'zoomIn', 'zoomOut', 'bounce', 'elastic', 'drop', 'spin', 'flipX', 'flipY', 'stretch', 'slam']);
const SETTLE = 0.46;
/** the entrances that reveal a part without fading it in */
const UNFADED = new Set<MotionKind>(['blur', 'wipe', 'iris', 'typewriter', 'glitch']);

/** lays a card out on a composition, filled with these words: the group's layers, its parts' animations */
/** samples false: a field left out stays out (a template's card shows only the words it was given), never filled with the card's sample words */
export function cardOps(doc: TrammeDoc, compId: string, reg: Registry, id: string, fields: CardFields, at: number, duration?: number, opts: { samples?: boolean } = {}): { group: string; ops: Op[]; box: { x: number; y: number; w: number; h: number } } {
  const card = CARDS.find((x) => x.id === id);
  if (!card) throw new Error(`${id}: no such card (${CARDS.map((x) => x.id).join(', ')})`);
  const c = doc.compositions[compId];
  if (!c) throw new Error(`no composition "${compId}"`);
  const col = COLOURS(doc), font = col.font;
  const u = Math.min(c.width, c.height), area = safeArea(c.width, c.height), readable = readableSize(c.width, c.height) + 1;
  const end = at + (duration ?? card.duration ?? 4);
  const words = { ...(opts.samples === false ? {} : CARD_SAMPLES[card.kind]), ...Object.fromEntries(Object.entries(fields).filter(([, v]) => typeof v === 'string' && v.trim())) } as CardFields;
  const pad = card.plate ? Math.round(u * 0.035) : 0, barW = card.bar === 'left' ? Math.round(u * 0.012) : 0, barGap = barW ? Math.round(u * 0.03) : 0;
  const W = Math.round(area.w * card.width), inner = W - pad * 2 - barW - barGap;
  // words in the accent read on the frame: an accent too pale for it (a sage on sand) gives way to the next colour of the brand that reads (3:1, the ratio of large type; plan S1.2)
  const accentText = card.plate ? col.accent : readableColor(doc, compId, ['accent', 'accent2', 'ink'], 3, col.accent);
  // and words on the accent (a boxed title, a boxed figure) read on it: the plate's colour when it does, the ink or white otherwise
  const onAccent = readableColor(doc, compId, ['plate', 'ink'], 3, col.onAccent, col.accent);
  const colour = (cl: Colour | undefined) => (cl === 'accent' ? accentText : cl === 'soft' ? col.soft : cl === 'onAccent' ? onAccent : cl === 'plateInk' ? col.plateInk : col.ink);
  /** the parts, in the block's own space (origin: its top left), each a layer and its place in the order of entrance */
  /** col: the column a part belongs to, counted from 1 (a before and after, a price table), none for the rest */
  const parts: { base: string; layer: Layer; col?: number }[] = [];
  // the block's own space: its top left at the origin, the text from cx0 across and from pad (and the top bar) down
  const cx0 = pad + barW + barGap, topBar = card.bar === 'top' ? Math.max(3, Math.round(u * 0.007)) : 0, topGap = topBar ? Math.round(u * 0.03) : 0;
  let y = pad + topBar + topGap, gapAfter = 0;
  const xOf = (w: number) => cx0 + (card.align === 'left' ? 0 : card.align === 'right' ? inner - w : (inner - w) / 2);
  const textAt = (text: string, size: number, weight: number, o: { colour?: Colour; italic?: boolean; tracking?: number; x?: number; width?: number; align?: 'left' | 'center' | 'right' }) => {
    const align = o.align ?? card.align, width = o.width ?? inner;
    const x = cx0 + (o.x ?? 0) + (align === 'left' ? 0 : align === 'right' ? width : width / 2);
    return { type: 'text', name: text.split('\n')[0].slice(0, 40), transform: { position: [Math.round(x), Math.round(y)] }, props: { text, size, weight, align, baseline: 'top', color: colour(o.colour), ...(o.italic ? { italic: true } : {}), ...(o.tracking ? { tracking: o.tracking } : {}), ...(font ? { font } : {}) } } as unknown as Layer;
  };
  const fitted = (text: string, r: { size: number; weight: number; lines?: number; tracking?: number }, width = inner) => fit(doc, text, { width, lines: r.lines ?? 2, max: Math.max(readable, Math.round(u * r.size)), min: Math.min(Math.max(readable, Math.round(u * r.size)), Math.max(readable, Math.round(u * r.size * 0.45))), weight: r.weight, font, tracking: r.tracking });

  for (const [i, r] of card.rows.entries()) {
    const raw = words[r.field];
    if (!raw) continue;
    let text = (r.prefix ?? '') + raw.replace(/\s*\n\s*/g, ' ').trim() + (r.suffix ?? '');
    if (r.upper) text = text.toLocaleUpperCase();
    const boxPad = r.box ? Math.round(u * 0.014) : 0;
    const f = fitted(text, r, inner - boxPad * 2), size = Math.round(f.size), h = Math.round(size * (1 + (f.lines.length - 1) * LH));
    if (r.box) {
      const bw = Math.round(f.width + boxPad * 2), bh = h + boxPad * 2;
      parts.push({ base: 'box', layer: { type: 'shape.rect', name: t('cards.box'), transform: { anchor: [-bw / 2, -bh / 2], position: [Math.round(xOf(bw)), Math.round(y)] }, props: { size: [bw, bh], radius: Math.round(size * 0.12), ...(r.box === 'outline' ? { fill: null, stroke: col.accent, strokeWidth: Math.max(2, Math.round(u * 0.003)) } : { fill: r.box === 'accent' ? col.accent : col.plate }) } } as unknown as Layer });
      y += boxPad;
      parts.push({ base: r.field, layer: textAt(f.text, size, r.weight, { ...r, x: card.align === 'left' ? boxPad : card.align === 'right' ? -boxPad : 0 }) });
      y += h + boxPad;
    } else {
      parts.push({ base: r.field, layer: textAt(f.text, size, r.weight, r) });
      y += h;
    }
    gapAfter = Math.round(size * 0.35);
    y += gapAfter;
    if (i === 0 && card.bar === 'under') {
      const bw = Math.round(Math.min(inner, u * 0.16)), bh = Math.max(3, Math.round(u * 0.007));
      parts.push({ base: 'bar', layer: { type: 'shape.rect', name: t('cards.bar'), transform: { anchor: [-bw / 2, -bh / 2], position: [Math.round(xOf(bw)), y] }, props: { size: [bw, bh], fill: col.accent } } as unknown as Layer });
      gapAfter = Math.round(u * 0.025);
      y += bh + gapAfter;
    }
  }
  // the items: lines, numbered or ticked; credits in pairs; columns; plans
  const lines = (words.items ?? '').split(/\n|;\s*/).map((x) => x.trim()).filter(Boolean).slice(0, 8);
  const itemSize = (n: number) => ({ size: Math.max(0.03, Math.min(0.045, 0.24 / Math.max(3, n))), weight: 500, lines: 2 });
  if (card.items === 'list' || card.items === 'numbers' || card.items === 'ticks') {
    const r = itemSize(lines.length);
    for (const [k, line] of lines.entries()) {
      const mark = card.items === 'numbers' ? `${k + 1}.  ` : card.items === 'ticks' ? '✓  ' : card.align === 'center' ? '' : '–  ';
      const f = fitted(mark + line, r), size = Math.round(f.size);
      parts.push({ base: 'item', layer: textAt(f.text, size, r.weight, {}) });
      gapAfter = Math.round(size * 0.5);
      y += Math.round(size * (1 + (f.lines.length - 1) * LH)) + gapAfter;
    }
  } else if (card.items === 'pairs') {
    const r = itemSize(lines.length);
    for (const line of lines) {
      const [role, name] = line.includes(':') ? [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()] : ['', line];
      if (role) {
        const fr = fitted(role.toLocaleUpperCase(), { ...r, size: r.size * 0.7, weight: 600, lines: 1, tracking: 0.08 }), rs = Math.round(fr.size);
        parts.push({ base: 'role', layer: textAt(fr.text, rs, 600, { colour: 'soft', tracking: 0.08 }) });
        y += Math.round(rs * 1.25);
      }
      const fn = fitted(name, { ...r, weight: 700 }), ns = Math.round(fn.size);
      parts.push({ base: 'name', layer: textAt(fn.text, ns, 700, {}) });
      gapAfter = Math.round(ns * 0.7);
      y += Math.round(ns * (1 + (fn.lines.length - 1) * LH)) + gapAfter;
    }
  } else if (card.items === 'columns' || card.items === 'plans') {
    const cols = card.items === 'columns'
      ? [{ head: t('cards.before'), body: words.before ?? '' }, { head: t('cards.after'), body: words.after ?? '' }]
      : lines.slice(0, 3).map((l) => { const [name, price, ...rest] = l.split('|').map((x) => x.trim()); return { head: name ?? '', price: price ?? '', body: rest.join('\n') }; });
    const n = Math.max(1, cols.length), gap = Math.round(u * 0.03), cw = Math.floor((inner - gap * (n - 1)) / n), cpad = card.plate || card.items === 'plans' ? Math.round(u * 0.02) : 0;
    const top = y;
    let tallest = 0;
    const sizes = { head: { size: 0.035, weight: 800, lines: 2 }, price: { size: 0.06, weight: 900, lines: 1 }, body: { size: 0.03, weight: 500, lines: 3 } };
    const laid = cols.map((cl, k) => {
      const x = k * (cw + gap) + cpad, w = cw - cpad * 2;
      y = top + cpad;
      const out: { base: string; layer: Layer; col: number }[] = [];
      for (const [field, value] of [['head', cl.head], ['price', (cl as { price?: string }).price ?? ''], ['body', cl.body]] as const) {
        if (!value) continue;
        const r = sizes[field], f = fitted(field === 'body' ? value.replace(/\s*\n\s*/g, ' · ') : value, r, w), size = Math.round(f.size);
        out.push({ base: field, col: k + 1, layer: textAt(f.text, size, r.weight, { x, width: w, align: 'center', colour: field === 'head' ? (k === n - 1 && card.items === 'columns' ? 'accent' : 'soft') : field === 'price' ? 'accent' : 'ink' }) });
        y += Math.round(size * (1 + (f.lines.length - 1) * LH) + size * 0.5);
      }
      tallest = Math.max(tallest, y - top + cpad);
      return { x: k * (cw + gap), out, col: k + 1 };
    });
    for (const { x, out, col: k } of laid) {
      if (cpad) parts.push({ base: 'column', col: k, layer: { type: 'shape.rect', name: t('cards.column'), transform: { anchor: [-cw / 2, -tallest / 2], position: [cx0 + x, top] }, props: { size: [cw, tallest], radius: Math.round(u * 0.015), ...(card.plate === 'outline' ? { fill: null, stroke: col.accent, strokeWidth: Math.max(2, Math.round(u * 0.003)) } : { fill: 'rgba(255,255,255,0.08)' }) } } as unknown as Layer });
      parts.push(...out);
    }
    gapAfter = 0;
    y = top + tallest;
  }
  const H = Math.round(y - gapAfter + pad);
  // where the block goes in the safe area
  const bw = W, bh = H;
  const gx = card.place === 'bottom-left' || card.place === 'left' || card.place === 'top-left' ? area.x : card.place === 'bottom-right' ? area.x + area.w - bw : area.x + (area.w - bw) / 2;
  const gy = card.place.startsWith('bottom') ? area.y + area.h - bh : card.place.startsWith('top') ? area.y : area.y + Math.max(0, (area.h - bh) / 2);
  // the plate, the left bar and the top bar, behind and beside the text
  const behind: { base: string; layer: Layer }[] = [];
  if (card.plate) {
    const pill = card.plate === 'pill';
    behind.push({ base: 'plate', layer: { type: 'shape.rect', name: t('cards.plate'), transform: { anchor: [-bw / 2, -bh / 2], position: [0, 0] }, props: { size: [bw, bh], radius: pill ? Math.round(bh / 2) : Math.round(u * 0.012), ...(card.plate === 'outline' ? { fill: null, stroke: col.accent, strokeWidth: Math.max(2, Math.round(u * 0.003)) } : { fill: card.plate === 'accent' ? col.accent : card.plate === 'brand' ? col.plate : card.plate === 'glass' ? 'rgba(255,255,255,0.14)' : 'rgba(11,15,18,0.78)' }) }, ...(card.plate === 'glass' ? { effects: [{ id: 'blur-1', type: 'fx.shadow', props: { color: 'rgba(0,0,0,0.35)', blur: Math.round(u * 0.02), offset: [0, Math.round(u * 0.006)] } }] } : {}) } as unknown as Layer });
  }
  if (card.bar === 'left') behind.push({ base: 'bar', layer: { type: 'shape.rect', name: t('cards.bar'), transform: { anchor: [-barW / 2, -(bh - pad * 2) / 2], position: [pad, pad] }, props: { size: [barW, Math.max(1, bh - pad * 2)], fill: col.accent } } as unknown as Layer });
  if (topBar) { const tw = Math.round(Math.min(inner, u * 0.12)); behind.push({ base: 'bar', layer: { type: 'shape.rect', name: t('cards.bar'), transform: { anchor: [-tw / 2, -topBar / 2], position: [Math.round(xOf(tw)), pad] }, props: { size: [tw, topBar], fill: col.accent } } as unknown as Layer }); }

  // the group at the text's top left; the parts inside it; all from `at` to `end`
  const taken: Record<string, unknown> = { ...c.layers };
  const fresh = (base: string) => { const k = freshId(taken, `${id}-${base}`); taken[k] = 1; return k; };
  const group = fresh('card');
  const ox = Math.round(gx), oy = Math.round(gy);
  const children: string[] = [], columnOf: (number | undefined)[] = [];
  let ops: Op[] = [];
  let staged = doc;
  const all = [...behind, ...parts];
  for (const p of all) {
    const k = fresh(p.base);
    children.push(k);
    columnOf.push((p as { col?: number }).col);
    ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', k), value: { ...p.layer, in: at, out: end } });
  }
  ops.push({ op: 'add', path: pointer('compositions', compId, 'layers', group), value: { type: 'group', name: t('cards.named', { name: t(CARD_NAMES[id]) }), in: at, out: end, transform: { position: [ox, oy] }, children } as unknown as Layer });
  ops.push({ op: 'add', path: pointer('compositions', compId, 'order', '-'), value: group });
  // the parts enter one after the other, the plate first; all leave together
  staged = applyLocal(staged, ops);
  // what moves or grows is done within half a second, the last part included, so the card is read where it lands; what only appears (a fade, a wipe, letters typed) keeps its own pace
  const moves = GEOMETRIC.has(card.enter), n = children.length;
  const d = moves ? Math.min(motionSettings(card.enter).duration, 0.32) : motionSettings(card.enter).duration;
  // a list or credits are read item by item: their items come in turn, 0.3 s apart at least, whatever the entrance (plan S1.1)
  const inTurn = (card.kind === 'list' || card.kind === 'credits') && n > 2;
  const stagger = inTurn ? Math.max(card.stagger ?? 0.08, 0.3) : moves && n > 1 ? Math.min(card.stagger ?? 0.08, (SETTLE - d) / (n - 1)) : card.stagger ?? 0.08;
  // a slide comes from inside the frame: a card set against the left of the safe area slides in from its right, and the other way round;
  // a column's parts rise a little within their column (sideways, or from far, they would cross the next one or their own plate)
  const inward = card.enter === 'slide' ? { direction: card.align === 'right' ? 'left' as const : 'right' as const } : {};
  const motion: Op[] = [];
  // columns side by side (a before and after, a price table) that appear in place (a fade, a wipe) are read one by one, after the title:
  // each column after the one before, its own parts 0.15 s apart; never all the parts at once, nor two of them alike (plan S1.2)
  const lead = columnOf.filter((x) => x === undefined).length, inColumn = new Map<number, number>(), ahead = Math.max(stagger, 0.2);
  // where each column starts: after the parts of the ones before it and a pause of 0.25 s
  const starts: number[] = [];
  for (let col = 1, at = lead * ahead + 0.2; columnOf.includes(col); col++) { starts[col] = at; at += columnOf.filter((x) => x === col).length * 0.15 + 0.25; }
  // items read in turn come at slightly uneven gaps (an even beat reads as mechanical)
  const JITTER = [0, 0.04, -0.03, 0.05, -0.02, 0.03];
  // and parts that appear in place at the card's own quick pace, by a share of it (never past the next one)
  const SWAY = [0, 0.35, -0.25, 0.4, -0.15, 0.3];
  const delayOf = (i: number) => {
    const col = columnOf[i];
    // what moves or grows keeps landing within half a second (the rule above): the column order, at the card's own pace
    if (lead === children.length || moves) return inTurn && i > 0 ? i * stagger + JITTER[i % JITTER.length] : !moves && i > 0 ? i * stagger * (1 + SWAY[i % SWAY.length] / i) : i * stagger;
    if (col === undefined) return i * ahead;
    const nth = inColumn.get(col) ?? 0;
    inColumn.set(col, nth + 1);
    return starts[col] + nth * 0.15;
  };
  children.forEach((k, i) => {
    let delay = Math.round(delayOf(i) * 1000) / 1000;
    // a part revealed in place without fading (a blur, a wipe, an iris, letters typed) is there from its own entrance on, not waiting unseen from
    // the card's start (blurred or masked, it would count as shown all along); a column's parts too (plan S1.2, S1.5)
    if ((columnOf[i] !== undefined || UNFADED.has(card.enter)) && !moves && delay > 0) {
      const from = +(at + delay).toFixed(3), add = ops.find((o) => o.op === 'add' && o.path === pointer('compositions', compId, 'layers', k)) as { value: Layer } | undefined;
      if (add) add.value = { ...add.value, in: from };
      staged = applyLocal(staged, [{ op: 'replace', path: pointer('compositions', compId, 'layers', k, 'in'), value: from }]);
      delay = 0;
    }
    const layer = staged.compositions[compId].layers[k];
    const one = motionOps(staged, compId, k, 'in', { kind: card.enter, settings: { delay, ...(moves && card.enter !== 'slam' ? { duration: d } : {}), ...(columnOf[i] !== undefined && card.enter === 'slide' ? { direction: 'down' as const, distance: Math.round(u * 0.03) } : inward) } }, motionTarget(reg, layer), c.fps);
    staged = applyLocal(staged, one);
    const out = motionOps(staged, compId, k, 'out', { kind: 'fade', settings: { duration: 0.35 } }, motionTarget(reg, staged.compositions[compId].layers[k]), c.fps);
    staged = applyLocal(staged, out);
    motion.push(...one, ...out);
  });
  ops = [...ops, ...motion];
  return { group, ops, box: { x: ox, y: oy, w: W, h: H } };
}

const applyLocal = (doc: TrammeDoc, ops: Op[]) => applyOps(doc, ops).doc;

interface Input extends CardFields { card?: string; at?: number; duration?: number }

const titleCard: ToolType<Input> = {
  name: 'title-card', title: 'Title card',
  description: 'one of 62 ready titles and bands (name bands, opening titles, chapter heads, credits, quotes, key figures, lists, before and after, price tables), its words fitted to the frame whatever its format, its parts entering one after the other',
  input: {
    type: 'object',
    properties: {
      card: { enum: CARDS.map((x) => x.id), title: 'Card', description: 'none lists them all' },
      text: { type: 'string', title: 'Text', description: 'the name, the title, the quotation or the line under a figure' },
      subtitle: { type: 'string', title: 'Second line', description: 'a role, a subtitle' },
      kicker: { type: 'string', title: 'Kicker', description: 'the small line above, a chapter\'s number' },
      author: { type: 'string', title: 'Author', description: 'a quotation\'s' },
      value: { type: 'string', title: 'Figure', description: 'a key figure (87 %, 2.4 M)' },
      items: { type: 'string', title: 'Items', description: 'one per line: a list\'s items, credits as "Role: Name", prices as "Plan | Price | What it gives"' },
      before: { type: 'string', title: 'Before' },
      after: { type: 'string', title: 'After' },
      at: { type: 'number', minimum: 0, title: 'Start (s)', description: 'the editor\'s time by default' },
      duration: { type: 'number', minimum: 0.5, title: 'Length (s)' },
    },
  },
  ai: {
    when: 'a name band when a person speaks for the first time, an opening title, a chapter head between parts, credits at the end, a quotation, a key figure, a short list, a comparison or prices: in one call, in the project\'s colours and font',
    avoid: 'two cards of different families in one film; more than about 6 items in a list; a card over a face',
    example: { card: 'band-bar', text: 'Ada Lovelace', subtitle: 'Mathematician' },
  },
  async run(a, ctx) {
    if (!a.card) return { text: `Cards:\n${CARDS.map((x) => `- ${x.id} (${x.kind}): ${x.title}, asks ${CARD_FIELDS[x.kind].join(', ')}`).join('\n')}\nCall title-card again with a card and its words.`, label: t('cards.listed') };
    const { card, at, duration, ...fields } = a;
    const r = cardOps(ctx.doc, ctx.compId, ctx.registry, card, fields, at ?? ctx.time, duration);
    return { ops: r.ops, label: t('cards.made', { name: t(CARD_NAMES[card]) }), text: `Card "${card}" laid as the group ${r.group}, in the safe area, from ${at ?? ctx.time} s. Its words were fitted to the frame; look at a still at the end of its entrance.` };
  },
};

export const CARD_TOOLS: ToolType[] = [titleCard as unknown as ToolType];
