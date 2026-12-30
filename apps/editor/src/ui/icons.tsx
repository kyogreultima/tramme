// Line icons on a 16 px grid, 1.6 stroke: one family for the whole editor.

import { MARK_BOX, MARK_PATHS } from './Logo.tsx';

const P: Record<string, string> = {
  play: 'M5 3.5v9l7.5-4.5z',
  attach: 'M10.6 4.6 5.9 9.3a1.4 1.4 0 0 0 2 2l5-5a2.9 2.9 0 0 0-4.1-4.1l-5 5a4.4 4.4 0 0 0 6.2 6.2l4.1-4.1',
  help: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM6.2 6.3a1.9 1.9 0 0 1 3.7.5c0 1.3-1.9 1.6-1.9 2.8M8 11.3h.01',
  gear: 'M12.35 6.50 L14.50 6.85 L14.50 9.15 L12.35 9.50 L12.13 10.02 L13.41 11.79 L11.79 13.41 L10.02 12.13 L9.50 12.35 L9.15 14.50 L6.85 14.50 L6.50 12.35 L5.98 12.13 L4.21 13.41 L2.59 11.79 L3.87 10.02 L3.65 9.50 L1.50 9.15 L1.50 6.85 L3.65 6.50 L3.87 5.98 L2.59 4.21 L4.21 2.59 L5.98 3.87 L6.50 3.65 L6.85 1.50 L9.15 1.50 L9.50 3.65 L10.02 3.87 L11.79 2.59 L13.41 4.21 L12.13 5.98Z M10.2 8a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0z',
  home: 'M2.5 7.5 8 3l5.5 4.5M4 6.5V13h3V9.5h2V13h3V6.5',
  upload: 'M8 10.5V3M5 6l3-3 3 3M3 10.5v2.5h10v-2.5',
  keyboard: 'M1.5 4.5h13v7h-13zM4 7h.01M6.5 7h.01M9 7h.01M11.5 7h.01M5 9.5h6',
  cloud: 'M4.6 12.5h7a2.9 2.9 0 0 0 .4-5.8 4.1 4.1 0 0 0-7.9-.7A3.3 3.3 0 0 0 4.6 12.5z',
  edit: 'M10.5 3 13 5.5 6 12.5H3.5V10zM9 4.5 11.5 7',
  grid4: 'M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z',
  onion: 'M4.5 5.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM9.5 2.5h4a1 1 0 0 1 1 1v4',
  pause: 'M5 3.5h1.7v9H5zM9.3 3.5H11v9H9.3z',
  start: 'M4 3.5v9M12.5 3.5 6.5 8l6 4.5z',
  end: 'M12 3.5v9M3.5 3.5 9.5 8l-6 4.5z',
  prev: 'M10 4 6 8l4 4',
  next: 'M6 4l4 4-4 4',
  loop: 'M3 7V6a2 2 0 0 1 2-2h7l-2-2M13 9v1a2 2 0 0 1-2 2H4l2 2',
  undo: 'M4 6h6a3 3 0 0 1 0 6H7M6.5 3.5 4 6l2.5 2.5',
  redo: 'M12 6H6a3 3 0 0 0 0 6h3M9.5 3.5 12 6 9.5 8.5',
  eye: 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  eyeOff: 'M2 2l12 12M6.6 6.6A2 2 0 0 0 9.4 9.4M4.2 4.7C2.6 5.8 1.5 8 1.5 8S4 12.5 8 12.5c1.3 0 2.4-.4 3.4-1M7 3.6c.3 0 .7-.1 1-.1 4 0 6.5 4.5 6.5 4.5s-.5.9-1.4 1.9',
  lock: 'M4.5 7.5h7v5.5h-7zM6 7.5V5.5a2 2 0 0 1 4 0v2',
  // the layer menu (plan C23): cut, paste, a preset kept
  cut: 'M5 12.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM11 12.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM6 9.8 11.5 2.5M10 9.8 4.5 2.5',
  paste: 'M5.5 3h-2v10.5h9V3h-2M6 2h4v2H6z',
  star: 'M8 2.2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4l-3.6 1.9.7-4L2.2 6.5l4-.6z',
  // a label on a string: the tags of a project (plan S3.2)
  tag: 'M2.5 2.5h5.2l5.8 5.8-5.2 5.2-5.8-5.8zM5.2 5.2h.1',
  magnet: 'M3.5 3v5a4.5 4.5 0 0 0 9 0V3h-3v5a1.5 1.5 0 0 1-3 0V3zM3.5 5.5h3M9.5 5.5h3',
  key: 'M5.5 13a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM7.3 8.7 13 3M11 5l1.5 1.5M9.5 6.5l1 1',
  unlock: 'M4.5 7.5h7v5.5h-7zM6 7.5V5.5a2 2 0 0 1 3.9-.6',
  user: 'M8 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3 13.5a5 5 0 0 1 10 0',
  chevron: 'M6 4l4 4-4 4',
  chevronLeft: 'M10 4l-4 4 4 4',
  chevronDown: 'M4 6l4 4 4-4',
  chevronUp: 'M4 10l4-4 4 4',
  foldAll: 'M5 2.5l3 3 3-3M5 13.5l3-3 3 3M3 8h10',
  unfoldAll: 'M5 5.5l3-3 3 3M5 10.5l3 3 3-3M3 8h10',
  plus: 'M8 3.5v9M3.5 8h9',
  minus: 'M3.5 8h9',
  trash: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5',
  layers: 'M8 2.5 14 5.5 8 8.5 2 5.5zM2 8.5l6 3 6-3M2 11l6 3 6-3',
  image: 'M2.5 3.5h11v9h-11zM2.5 10.5l3-3 3 3 2-2 3 3M10.5 6.5h.01',
  text: 'M3.5 4V3h9v1M8 3v10M6 13h4',
  rect: 'M3 4h10v8H3z',
  cursor: 'M4 2.5l8.5 5-3.8.9L6.8 12z',
  line: 'M3.5 12.5l9-9',
  pencil: 'M10.5 2.5l3 3-7.5 7.5H3v-3zM9 4l3 3',
  dropper: 'M10 2.5l3.5 3.5-1.5 1.5-3.5-3.5zM9.5 5.5l-6 6V13h1.5l6-6',
  hand: 'M5.5 8V3.5a1 1 0 012 0V7.5M7.5 7V2.8a1 1 0 012 0V7.5M9.5 7.5V4a1 1 0 012 0v5.5a4 4 0 01-4 4H7a4 4 0 01-3.2-1.6L2.5 9.5a1 1 0 011.6-1.2L5.5 10',
  ellipse: 'M8 3.5c3 0 5.5 2 5.5 4.5S11 12.5 8 12.5 2.5 10.5 2.5 8 5 3.5 8 3.5z',
  path: 'M3 12c2-7 7-1 10-8M3 12h.01M13 4h.01',
  group: 'M2.5 4.5h4l1.5 1.5h5.5v6.5h-11z',
  code: 'M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9 3 7 13',
  audio: 'M6 11.5V3.5l7-1.5v8M6 11.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM13 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  counter: 'M3 3.5h10v9H3zM6.5 6v4M9.5 6v4M3 8h10',
  chat: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z',
  frame: 'M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3M6 8h4',
  send: 'M8 13V3.5M3.8 7.5 8 3.3l4.2 4.2',
  stop: 'M4.5 4.5h7v7h-7z',
  mic: 'M8 2.5a2 2 0 0 0-2 2V8a2 2 0 0 0 4 0V4.5a2 2 0 0 0-2-2zM3.8 7.5a4.2 4.2 0 0 0 8.4 0M8 11.7v2',
  expand: 'M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9',
  collapse: 'M13 6.5H9.5V3M3 9.5h3.5V13M9.5 6.5 14 2M6.5 9.5 2 14',
  grid: 'M2.5 2.5h11v11h-11zM6.2 2.5v11M9.8 2.5v11M2.5 6.2h11M2.5 9.8h11',
  safe: 'M2.5 3.5h11v9h-11zM4.5 5.5h7v5h-7z',
  alignLeft: 'M2.5 2v12M4.5 4.5h8v2.5h-8zM4.5 9h5v2.5h-5z',
  alignCenter: 'M8 2v12M3.5 4.5h9v2.5h-9zM5 9h6v2.5H5z',
  alignRight: 'M13.5 2v12M3.5 4.5h8v2.5h-8zM6.5 9h5v2.5h-5z',
  alignTop: 'M2 2.5h12M4.5 4.5h2.5v8H4.5zM9 4.5h2.5v5H9z',
  alignMiddle: 'M2 8h12M4.5 3.5h2.5v9H4.5zM9 5h2.5v6H9z',
  alignBottom: 'M2 13.5h12M4.5 3.5h2.5v8H4.5zM9 6.5h2.5v5H9z',
  distributeH: 'M2.5 2v12M13.5 2v12M6.5 5h3v6h-3z',
  distributeV: 'M2 2.5h12M2 13.5h12M5 6.5h6v3H5z',
  sameWidth: 'M2.5 4h11M2.5 2.5V5.5M13.5 2.5V5.5M4 8h8v5H4z',
  sameHeight: 'M4 2.5v11M2.5 2.5h3M2.5 13.5h3M8 4h5v8H8z',
  ruler: 'M2 10.5 10.5 2l3.5 3.5L5.5 14zM5 7.5l1.5 1.5M7 5.5l1 1M9 3.5l1.5 1.5',
  diamond: 'M5 1 9 5 5 9 1 5z',
  fx: 'M4 13c1.5 0 2-1 2.3-3l1-6C7.6 2.5 8.3 2 9.5 2M4.5 6.5h5M9.5 8.5l3.5 4M13 8.5l-3.5 4',
  link: 'M6.5 9.5l3-3M7.5 4.5 9 3a2.5 2.5 0 0 1 3.5 3.5L11 8M8.5 11.5 7 13a2.5 2.5 0 0 1-3.5-3.5L5 8',
  x: 'M4 4l8 8M12 4l-8 8',
  check: 'M3.5 8.5 6.5 11.5 12.5 4.5',
  search: 'M7 12a5 5 0 1 1 0-10 5 5 0 0 1 0 10zM10.6 10.6l3.4 3.4',
  download: 'M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10',
  palette: 'M8 2a6 6 0 1 0 0 12c1 0 1.5-.6 1.5-1.4 0-.9-.7-1.2-.7-2s.6-1.3 1.5-1.3H12a2 2 0 0 0 2-2C14 4.4 11.3 2 8 2zM5 7.5h.01M6.5 5h.01M9.5 5h.01',
  more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  folder: 'M2 4.5h4.5L8 6h6v7H2z',
  doc: 'M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3M5.5 8h5M5.5 10.5h5',
  film: 'M2.5 2.5h11v11h-11zM5 2.5v11M11 2.5v11M2.5 5.5H5M2.5 8H5M2.5 10.5H5M11 5.5h2.5M11 8h2.5M11 10.5h2.5',
  marker: 'M8 2 12 6v8H4V6z',
  wand: 'M3 13 11 5M10 2v2M13 4h-2M13 8h-1M6 2v1',
  spinner: 'M8 2a6 6 0 1 0 6 6',
  curve: 'M2.5 13.5c4 0 4-11 11-11M2.5 13.5h.01M13.5 2.5h.01',
  timeline: 'M2.5 4h7M5.5 8h8M2.5 12h5',
  sliders: 'M3 4h6M12 4h1M3 8h1M7 8h6M3 12h7M13 12h0M10.5 2.5v3M5.5 6.5v3M11.5 10.5v3',
  copy: 'M5.5 5.5h7v7h-7zM3.5 10.5v-7h7',
  target: 'M8 2.5v3M8 10.5v3M2.5 8h3M10.5 8h3M8 8h.01',
  keyframe: 'M8 3l5 5-5 5-5-5z',
  bezier: 'M2.5 13.5 13.5 2.5M2.5 13.5c0-6 5-11 11-11',
  box: 'M8 1.5 14 4.5v7L8 14.5 2 11.5v-7zM2 4.5l6 3 6-3M8 7.5v7',
  zoomFit: 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10',
  clock: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 4.5V8l2.5 1.5',
  alert: 'M8 2 14.5 13.5h-13zM8 6.5v3M8 11.5h.01',
  info: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 7.5V11M8 5h.01',
  move: 'M8 2v12M2 8h12M8 2 6.5 3.5M8 2l1.5 1.5M8 14l-1.5-1.5M8 14l1.5-1.5M2 8l1.5-1.5M2 8l1.5 1.5M14 8l-1.5-1.5M14 8l-1.5 1.5',
  particles: 'M4 4h.01M8 3h.01M12 5h.01M5 9h.01M10 8.5h.01M13 11h.01M7 12.5h.01M3 13h.01',
  shader: 'M2.5 2.5h11v11h-11zM2.5 13.5 13.5 2.5M2.5 8 8 2.5M8 13.5 13.5 8',
  effects: 'M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4M8 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  comp: 'M2.5 2.5h7v7h-7zM6.5 6.5h7v7h-7z',
  pin: 'M8 14.5s4.5-4.2 4.5-7.7a4.5 4.5 0 0 0-9 0c0 3.5 4.5 7.7 4.5 7.7zM8 8.5a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2z',
  compass: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM10.6 5.4 9.1 9.1l-3.7 1.5 1.5-3.7z',
  shuffle: 'M2.5 4.5H5c3.2 0 3.3 7 6.5 7h2M11.5 9.5l2 2-2 2M2.5 11.5H5c1.1 0 1.8-.8 2.4-1.9M8.6 6.4c.6-1.1 1.3-1.9 2.4-1.9h2.5M11.5 2.5l2 2-2 2',
  compare: 'M2.5 3.5h11v9h-11zM8 2v12',
  arrow: 'M3 8h10M9 4l4 4-4 4',
  clap: 'M2.5 6.5h11v7h-11zM2.5 6.5 3.3 3l10 .1-.5 3.4M6.3 3.1 5.4 6.5M10 3.1l-.9 3.4',
  split: 'M8 1.5v13M2.5 5h3.5v6H2.5M13.5 5H10v6h3.5',
  cutHead: 'M6 2v12M8.5 5h5v6h-5zM2.5 8h1.5',
  cutTail: 'M10 2v12M2.5 5h5v6h-5zM12 8h1.5',
};

export type IconName = keyof typeof P | string;

export function Icon({ name, class: cls = '', size }: { name: IconName; class?: string; size?: number }) {
  // the Tramme mark, where a line icon would not do (the view switch, the assistant)
  if (name === 'mark') {
    return <svg class={`i ${cls}`} viewBox={MARK_BOX} width={size} height={size} aria-hidden="true" style={{ fill: 'currentColor', stroke: 'none' }} dangerouslySetInnerHTML={{ __html: MARK_PATHS }} />;
  }
  const d = P[name] ?? P.box;
  const filled = name === 'play' || name === 'diamond' || name === 'stop' || name === 'keyframe';
  return (
    <svg class={`i ${cls}`} viewBox="0 0 16 16" aria-hidden="true" style={size ? { width: size, height: size } : undefined}>
      <path d={d} style={filled ? { fill: 'currentColor' } : undefined} />
    </svg>
  );
}

/** icon of a node type */
export function kindIcon(type: string): IconName {
  if (type.startsWith('shape.rect')) return 'rect';
  if (type.startsWith('shape.ellipse')) return 'ellipse';
  if (type.startsWith('shape')) return 'path';
  if (type === 'text.counter' || type === 'text.number') return 'counter';
  if (type.startsWith('text') || type === 'captions') return 'text';
  if (type === 'image') return 'image';
  if (type === 'sequence' || type === 'video') return 'film';
  if (type === 'group') return 'group';
  if (type === 'comp' || type === 'adjust' || type === 'time.shift') return 'comp';
  if (type === 'code') return 'code';
  if (type === 'audio') return 'audio';
  if (type.startsWith('particles')) return 'particles';
  if (type.startsWith('shader')) return 'shader';
  return 'box';
}

/** colour token of a node type (layer chips and clips) */
export function kindColor(type: string): string {
  if (type.startsWith('shape')) return 'var(--t-shape)';
  if (type.startsWith('text')) return 'var(--t-text)';
  if (type === 'image' || type === 'video' || type === 'sequence') return 'var(--t-image)';
  if (type === 'group' || type === 'comp' || type === 'adjust' || type === 'time.shift') return 'var(--t-group)';
  if (type === 'audio') return 'var(--t-audio)';
  return 'var(--t-code)';
}
