// The editor's colour labels (plans L8, L9): one palette for markers, layers and tracks, with the names the menus show.

import { m } from './i18n/index.ts';

export const LABEL_COLOURS = ['#FF4F79', '#F59E0B', '#FACC15', '#22C55E', '#2EC4B6', '#3B82F6', '#8B5CF6', '#A1A1AA'] as const;
/** the names of the colours, in the order of LABEL_COLOURS */
export const LABEL_COLOUR_NAMES = [m('colours.pink'), m('colours.orange'), m('colours.yellow'), m('colours.green'), m('colours.teal'), m('colours.blue'), m('colours.violet'), m('colours.grey')];
