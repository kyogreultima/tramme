// Diagrams: flows, architectures, cycles and trees, written as text and laid
// out by this pack. The text is a flowchart subset of Mermaid's syntax (or
// the same as JSON): the parser reads it, a layout — layered, ring or hub,
// pure and deterministic — places the boxes, and the diagram tool expands the
// whole into ordinary layers: boxes, labels, edges with their arrowheads that
// draw themselves with the trim, revealed in reading order. The
// diagram-legibility check says when a label does not fit, when an edge
// crosses a label, and when a diagram holds more boxes than the format can
// read at once.

// ── the text parser ──────────────────────────────────────────

/** capitals sit this fraction of the size above the baseline's middle (the text node's CAP), and a label's lines this far apart (em) */
const CAP = 0.36, LINE = 1.2;
const ARROW = /-{3,}>?|-\.+->|={2,}>|-->/;

/**
 * The diagram text: `flowchart`, or `flowchart LR` / `TB` / `RL` / `BT` to
 * fix the direction (left out, the format chooses it), node defs with their
 * labels (`A[label]`, `B(round)`), edges `A --> B`, `A --- B`, `A -.-> B`,
 * `A -->|label| B`, chains `A --> B --> C`, and subgraphs. Or the same as
 * JSON ({ direction?, nodes, edges, groups }). Errors name their line.
 *
 * @returns {{ direction: string | null, nodes: { id: string, label: string, shape: string }[], edges: { from: string, to: string, kind: string, label: string | null, line: number }[], groups: { id: string, title: string, nodeIds: string[] }[] }}
 */
export function parseDiagram(text) {
  if (typeof text === 'object' && text !== null) return parseJson(text);
  if (isIndented(text)) return parseIndented(text);
  if (/^\s*timeline\b/i.test(String(text ?? ''))) return parseTimeline(text);
  if (/^\s*sequenceDiagram\b/.test(String(text ?? ''))) return parseSequence(text);
  const out = { direction: null, nodes: [], edges: [], groups: [] };
  const ids = new Set();
  const node = (id, rest, line) => {
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error(`line ${line}: "${id}" is not an id (letters, digits, _, -)`);
    const found = out.nodes.find((n) => n.id === id);
    const shaped = rest ? shapeOf(rest) : null;
    const { label, icon } = shaped ? iconOf(shaped.label.replace(/^"([\s\S]*)"$/, '$1')) : { label: null, icon: null };
    if (found) { if (label !== null) { found.label = label; found.shape = shaped.shape; if (icon) found.icon = icon; } }
    else { ids.add(id); out.nodes.push({ id, label: label ?? id, shape: shaped?.shape ?? 'rect', ...(icon ? { icon } : {}) }); }
    return id;
  };
  let group = null;
  String(text ?? '').split('\n').forEach((rawLine, k) => {
    const line = k + 1;
    let s = rawLine.trim();
    if (!s || s.startsWith('%%')) return;
    if (k === 0 && /^(flowchart|graph)\b/i.test(s)) {
      const m = s.match(/^(?:flowchart|graph)\s+(LR|RL|TB|BT)\s*$/i);
      if (m) out.direction = m[1].toUpperCase();
      else if (!/^(?:flowchart|graph)\s*$/i.test(s)) throw new Error(`line 1: the direction is LR, RL, TB or BT (got "${s}")`);
      return;
    }
    if (/^subgraph\b/i.test(s)) {
      const m = s.match(/^subgraph\s+([\w-]+)\s*(?:\[\s*([\s\S]*?)\s*\]|\(\s*([\s\S]*?)\s*\))?$/i);
      if (!m) throw new Error(`line ${line}: subgraph <id> [title]`);
      group = { id: m[1], title: m[2] ?? m[3] ?? m[1], nodeIds: [] };
      out.groups.push(group);
      return;
    }
    if (/^end$/i.test(s)) { group = null; return; }
    // walk the line: a node, then (arrow, node) pairs
    // an id takes hyphens only between word characters, so A-->B reads as A, -->, B
    const token = new RegExp(`(\\w+(?:-\\w+)*${SHAPE_TOKEN}?)`, 'g');
    const at = (re, from) => { re.lastIndex = from; return re.exec(s); };
    let first = at(token, 0);
    if (!first) throw new Error(`line ${line}: a node (A[label]), an edge (A --> B), subgraph or end`);
    let from = node(...splitNode(first[1]), line);
    if (group) group.nodeIds.push(from);
    let cursor = first.index + first[0].length;
    for (;;) {
      const gap = s.slice(cursor);
      const gm = gap.match(/^\s*(-{3,}>?|-\.+->|={2,}>|-->)(?:\|([^|]*)\|)?\s*/);
      if (!gm) break;
      const kind = gm[1].includes('.') ? 'dashed' : gm[1].endsWith('>') ? 'arrow' : 'line';
      const next = at(token, cursor + gm[0].length);
      if (!next) throw new Error(`line ${line}: the edge needs a node after "${gm[1].trim()}"`);
      const to = node(...splitNode(next[1]), line);
      if (group) group.nodeIds.push(to);
      out.edges.push({ from, to, kind, label: gm[2]?.trim() || null, line });
      from = to;
      cursor = next.index + next[0].length;
    }
    const rest = s.slice(cursor).trim();
    if (rest) throw new Error(`line ${line}: "${rest}" is not part of a node or an edge`);
  });
  for (const e of out.edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) throw new Error(`line ${e.line}: "${!ids.has(e.from) ? e.from : e.to}" is not a node`);
  }
  if (!out.nodes.length) throw new Error('the diagram has no nodes');
  return out;
}

function parseJson(j) {
  const dir = j.direction == null || j.direction === '' ? null : String(j.direction).toUpperCase();
  if (dir !== null && !['LR', 'RL', 'TB', 'BT'].includes(dir)) throw new Error(`json: the direction is LR, RL, TB or BT (got "${j.direction}")`);
  const out = { direction: dir, nodes: [], edges: [], groups: [] };
  const ids = new Set();
  for (const n of j.nodes ?? []) {
    if (!n?.id) throw new Error('json: every node needs an id');
    if (ids.has(n.id)) throw new Error(`json: two nodes are named "${n.id}"`);
    ids.add(n.id);
    out.nodes.push({ id: String(n.id), label: String(n.label ?? n.id), shape: NODE_SHAPES.includes(n.shape) ? n.shape : 'rect', ...(n.icon && ICONS[n.icon] ? { icon: n.icon } : {}) });
  }
  for (const e of j.edges ?? []) {
    if (!ids.has(e.from) || !ids.has(e.to)) throw new Error(`json: the edge ${JSON.stringify(e)} names a node that does not exist`);
    out.edges.push({ from: String(e.from), to: String(e.to), kind: e.kind === 'dashed' ? 'dashed' : e.kind === 'line' ? 'line' : 'arrow', label: e.label ? String(e.label) : null, line: 0 });
  }
  for (const g of j.groups ?? []) out.groups.push({ id: String(g.id), title: String(g.title ?? g.id), nodeIds: (g.nodes ?? []).map(String) });
  if (!out.nodes.length) throw new Error('the diagram has no nodes');
  return out;
}

const splitNode = (a) => {
  const m = String(a).match(/^(\w+(?:-\w+)*)([\[{\(][\s\S]*[\]}\)])?$/);
  return m ? [m[1], m[2]] : [a, null];
};

/** a node's brackets, as Mermaid writes its shapes (plan P9.1): the longest pairs first, the label inside */
const SHAPES = [
  ['circle', /^\(\(\s*([\s\S]*?)\s*\)\)$/], ['stadium', /^\(\[\s*([\s\S]*?)\s*\]\)$/], ['cylinder', /^\[\(\s*([\s\S]*?)\s*\)\]$/],
  ['hexagon', /^\{\{\s*([\s\S]*?)\s*\}\}$/], ['diamond', /^\{\s*([\s\S]*?)\s*\}$/], ['round', /^\(\s*([\s\S]*?)\s*\)$/], ['rect', /^\[\s*([\s\S]*?)\s*\]$/],
];
const SHAPE_TOKEN = '(?:\\(\\([^)]*\\)\\)|\\(\\[[^\\]]*\\]\\)|\\[\\([^)]*\\)\\]|\\{\\{[^}]*\\}\\}|\\[[^\\]]*\\]|\\([^)]*\\)|\\{[^}]*\\})';
export const NODE_SHAPES = SHAPES.map(([name]) => name);
export function shapeOf(rest) {
  for (const [shape, re] of SHAPES) { const m = String(rest).match(re); if (m) return { shape, label: m[1] }; }
  return null;
}
/** an icon written before the label (`icon:database Orders`, or Mermaid's `fa:fa-user`), when the pack draws it */
export function iconOf(label) {
  const m = String(label).match(/^(?:icon:|fa:fa-)([a-z0-9-]+)\s*([\s\S]*)$/i);
  if (!m || !ICONS[m[1].toLowerCase()]) return { label, icon: null };
  return { label: m[2] || m[1], icon: m[1].toLowerCase() };
}

/**
 * An indented list as a tree (plan P9.1): each line a node, a line further in a child of the one above it; bullets
 * (-, *, •, 1.) and blank lines left out. The edges are lines, from parent to child; the direction the format's.
 */
export function parseIndented(text) {
  const out = { direction: null, nodes: [], edges: [], groups: [], kind: 'tree' };
  const stack = [];
  String(text).split('\n').forEach((raw, k) => {
    if (!raw.trim()) return;
    const depth = raw.match(/^[ \t]*/)[0].replace(/\t/g, '  ').length;
    const label = raw.trim().replace(/^([-*•+]|\d+[.)])\s+/, '');
    const id = `n${out.nodes.length + 1}`;
    const { label: text2, icon } = iconOf(label);
    out.nodes.push({ id, label: text2, shape: 'rect', ...(icon ? { icon } : {}) });
    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
    if (stack.length) out.edges.push({ from: stack[stack.length - 1].id, to: id, kind: 'line', label: null, line: k + 1 });
    stack.push({ id, depth });
  });
  if (!out.nodes.length) throw new Error('the diagram has no nodes');
  return out;
}
/**
 * Mermaid's timeline (plan P9.2): `timeline`, `title …`, `section …`, and periods with their events, `2004 : Facebook :
 * Google` (an event on a line of its own, `: Gmail`, belongs to the period above). Each period a stadium on the axis,
 * each event a box joined to its period; the sections group their periods.
 */
export function parseTimeline(text) {
  const out = { direction: 'LR', nodes: [], edges: [], groups: [], kind: 'timeline', title: null };
  let period = null, section = null;
  String(text).split('\n').forEach((raw, k) => {
    const s2 = raw.trim();
    if (!s2 || s2.startsWith('%%') || (k === 0 && /^timeline\b/i.test(s2))) return;
    const t = s2.match(/^title\s+(.+)$/i);
    if (t) { out.title = t[1].trim(); return; }
    const sec = s2.match(/^section\s+(.+)$/i);
    if (sec) { section = { id: `s${out.groups.length + 1}`, title: sec[1].trim(), nodeIds: [] }; out.groups.push(section); return; }
    const parts = s2.split(/\s*:\s*/);
    if (parts[0] !== '') {
      period = { id: `p${out.nodes.filter((n) => n.role === 'period').length + 1}`, label: parts[0], shape: 'stadium', role: 'period' };
      out.nodes.push(period);
      if (section) section.nodeIds.push(period.id);
    } else if (!period) throw new Error(`line ${k + 1}: an event needs its period first ("2004 : Facebook")`);
    for (const ev of parts.slice(1).filter(Boolean)) {
      const id = `${period.id}e${out.nodes.filter((n) => n.of === period.id).length + 1}`;
      out.nodes.push({ id, label: ev, shape: 'rect', role: 'event', of: period.id });
      if (section) section.nodeIds.push(id);
      out.edges.push({ from: period.id, to: id, kind: 'line', label: null, line: k + 1 });
    }
  });
  if (!out.nodes.some((n) => n.role === 'period')) throw new Error('the timeline has no period');
  return out;
}

// a sequence's message arrows, longest first: solid or dotted, with an arrowhead (>>), a cross (x), an open head ()) or none
const SEQ_ARROW = /^\s*([^\s:+-][^:]*?)\s*(-->>|->>|--x|-x|--\)|-\)|-->|->)\s*([+-]?)\s*([^:]+?)\s*:\s*(.*)$/;
const SEQ_BLOCKS = ['loop', 'alt', 'opt', 'par', 'critical', 'break', 'rect'];

/**
 * Mermaid's sequenceDiagram (plan P9.3): `participant A as Alice`, `actor B`, messages `A->>B: Hi` (solid),
 * `B-->>A: Hello` (dotted, a reply), `-x`, `-)` and the headless `->`, notes (`Note right of A: …`, `Note over A,B: …`),
 * `autonumber`, `title`, and the blocks loop, alt (with else), opt, par (with and), critical, break and rect, which frame
 * their messages. A participant named only in a message joins in the order it first appears.
 */
export function parseSequence(text) {
  const out = { direction: 'LR', nodes: [], edges: [], groups: [], kind: 'sequence', messages: [], notes: [], blocks: [], title: null, autonumber: false };
  const known = new Map();
  const who = (id, label = id, actor = false) => {
    const key = id.trim();
    if (!known.has(key)) { const n = { id: key, label: label.trim() || key, shape: actor ? 'stadium' : 'rect', role: actor ? 'actor' : 'participant' }; known.set(key, n); out.nodes.push(n); }
    return known.get(key);
  };
  const open = [];
  String(text).split('\n').forEach((raw, k) => {
    const line = raw.trim();
    if (!line || line.startsWith('%%') || (k === 0 && /^sequenceDiagram\b/.test(line))) return;
    let m;
    if ((m = line.match(/^title\s*:?\s*(.+)$/i))) { out.title = m[1].trim(); return; }
    if (/^autonumber\b/i.test(line)) { out.autonumber = true; return; }
    if ((m = line.match(/^(participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/i))) { who(m[2], m[3] ?? m[2], m[1].toLowerCase() === 'actor'); return; }
    if (/^(activate|deactivate|create|destroy|box)\b/i.test(line)) return;
    if ((m = line.match(/^note\s+(left of|right of|over)\s+([^:]+?)\s*:\s*(.*)$/i))) {
      const ids = m[2].split(',').map((x) => who(x).id);
      out.notes.push({ at: out.messages.length, side: m[1].toLowerCase().split(' ')[0], ids, label: m[3], line: k + 1 });
      return;
    }
    if ((m = line.match(new RegExp(`^(${SEQ_BLOCKS.join('|')})\\b\\s*(.*)$`, 'i')))) { open.push({ kind: m[1].toLowerCase(), label: m[2].trim(), from: out.messages.length, notes: out.notes.length, splits: [], line: k + 1 }); return; }
    if ((m = line.match(/^(else|and)\b\s*(.*)$/i))) {
      if (!open.length) throw new Error(`line ${k + 1}: "${m[1]}" outside alt or par`);
      open[open.length - 1].splits.push({ at: out.messages.length, label: m[2].trim() });
      return;
    }
    if (/^end$/i.test(line)) {
      const b = open.pop();
      if (!b) throw new Error(`line ${k + 1}: "end" closes no block`);
      out.blocks.push({ ...b, to: out.messages.length, depth: open.length });
      return;
    }
    if ((m = line.match(SEQ_ARROW))) {
      const [, from, arrow, , to, label] = m;
      out.messages.push({
        from: who(from).id, to: who(to).id, label: label.trim(), line: k + 1,
        dotted: arrow.startsWith('--'), head: arrow.endsWith('>>') ? 'triangle' : arrow.endsWith('x') ? 'cross' : arrow.endsWith(')') ? 'open' : 'none',
      });
      return;
    }
    throw new Error(`line ${k + 1}: "${line}" is not a sequence line (A->>B: message)`);
  });
  if (open.length) throw new Error(`the block "${open[open.length - 1].kind}" from line ${open[open.length - 1].line} has no "end"`);
  if (!out.nodes.length) throw new Error('the sequence has no participant');
  return out;
}

/**
 * A sequence placed (plan P9.3): the participants side by side along the top, each one's lifeline down from it, the
 * messages one row each in the text's order, a message to oneself as a loop; notes and blocks take rows of their own.
 */
export function layoutSequence(dia, of, typeSize) {
  const ids = dia.nodes.map((n) => n.id);
  const charW = typeSize * 0.6;
  // the gap between two neighbours: room for the longest message between them
  const xOf = {};
  let x = of[ids[0]].w / 2;
  ids.forEach((id, i) => {
    if (i) {
      const prev = ids[i - 1];
      const between = dia.messages.filter((m) => { const a = ids.indexOf(m.from), b = ids.indexOf(m.to); return Math.min(a, b) <= i - 1 && Math.max(a, b) >= i; });
      const need = Math.max(0, ...between.map((m) => (m.label.length * charW * 0.85 + typeSize * 2) / Math.max(1, Math.abs(ids.indexOf(m.from) - ids.indexOf(m.to)))));
      x += Math.max((of[prev].w + of[id].w) / 2 + typeSize * 2, need);
    }
    xOf[id] = x;
  });
  const headH = Math.max(...ids.map((id) => of[id].h));
  const row = typeSize * 2.6, noteH = typeSize * 2.2;
  let y = headH + typeSize * 1.4;
  const placed = {};
  for (const id of ids) placed[id] = { ...of[id], x: Math.round(xOf[id] - of[id].w / 2), y: 0, cx: Math.round(xOf[id]), cy: Math.round(headH / 2), h: headH };
  const messages = [], notes = [];
  const rowOfMsg = [];
  const blockStarts = (i) => dia.blocks.filter((b) => b.from === i).length + dia.blocks.filter((b) => b.splits.some((sp) => sp.at === i)).length;
  dia.messages.forEach((m, i) => {
    // the notes before this message, then the block headers that open here
    for (const n of dia.notes.filter((n) => n.at === i)) { notes.push(noteBox(n, y)); y += noteH + typeSize * 0.6; }
    y += blockStarts(i) * typeSize * 1.8;
    const self = m.from === m.to;
    const x0 = xOf[m.from], x1 = xOf[m.to];
    messages.push({ ...m, n: i + 1, y: Math.round(y + row * (self ? 0.35 : 0.55)), x0: Math.round(x0), x1: Math.round(self ? x0 : x1), self });
    rowOfMsg[i] = y;
    y += row + (self ? typeSize * 1.2 : 0);
  });
  for (const n of dia.notes.filter((n) => n.at >= dia.messages.length)) { notes.push(noteBox(n, y)); y += noteH + typeSize * 0.6; }
  function noteBox(n, top) {
    const xs = n.ids.map((id) => xOf[id]);
    const w = Math.max(n.label.length * charW + typeSize * 1.6, n.side === 'over' ? Math.max(...xs) - Math.min(...xs) + typeSize * 3 : 0);
    const cx = n.side === 'over' ? (Math.min(...xs) + Math.max(...xs)) / 2 : n.side === 'left' ? xs[0] - typeSize * 0.6 - w / 2 : xs[0] + typeSize * 0.6 + w / 2;
    return { ...n, x: Math.round(cx - w / 2), y: Math.round(top), w: Math.round(w), h: Math.round(noteH), cx: Math.round(cx), cy: Math.round(top + noteH / 2) };
  }
  const bottom = y + typeSize * 0.8;
  // each block framed round its messages, across the participants they reach, a nested one inset
  const blocks = dia.blocks.map((b) => {
    const ms = messages.slice(b.from, b.to);
    // what its messages reach: their lifelines, and a message to oneself its loop and its label
    const reach = ms.flatMap((m) => (m.self ? [m.x0, m.x0 + typeSize * 2.4 + m.label.length * charW] : [m.x0, m.x1]));
    const xs = reach.length ? reach : [xOf[ids[0]], xOf[ids[ids.length - 1]]];
    const pad = typeSize * (1.6 - b.depth * 0.4);
    const top = (b.from < dia.messages.length ? rowOfMsg[b.from] : bottom) - typeSize * 1.8;
    const end = ms.length ? Math.max(...ms.map((m) => m.y + (m.self ? typeSize * 1.2 : 0))) + typeSize * 0.9 : bottom;
    return {
      kind: b.kind, label: b.label, x: Math.round(Math.min(...xs) - pad), y: Math.round(top), w: Math.round(Math.max(...xs) - Math.min(...xs) + pad * 2), h: Math.round(end - top),
      splits: b.splits.map((sp) => ({ label: sp.label, y: Math.round((sp.at < dia.messages.length ? rowOfMsg[sp.at] : bottom) - typeSize * 0.9) })),
    };
  });
  const lifelines = ids.map((id) => ({ id, x: Math.round(xOf[id]), y0: headH, y1: Math.round(bottom) }));
  // the bounds round everything, from (0, 0)
  const xs0 = [0, ...notes.map((n) => n.x), ...blocks.map((b) => b.x), ...messages.filter((m) => m.self).map(() => 0)];
  const xs1 = [...ids.map((id) => placed[id].x + placed[id].w), ...notes.map((n) => n.x + n.w), ...blocks.map((b) => b.x + b.w), ...messages.filter((m) => m.self).map((m) => m.x0 + typeSize * 3 + m.label.length * charW)];
  const minX = Math.min(...xs0), minY = Math.min(0, ...blocks.map((b) => b.y));
  const sx = (o) => ({ ...o, x: o.x - minX, ...(o.cx !== undefined ? { cx: o.cx - minX } : {}) });
  for (const id of ids) { placed[id] = sx(placed[id]); placed[id].y -= minY; placed[id].cy -= minY; }
  return {
    placed, routes: [], groups: [], order: ids, w: Math.round(Math.max(...xs1) - minX), h: Math.round(bottom - minY), direction: 'LR', kind: 'sequence',
    lifelines: lifelines.map((l) => ({ ...l, x: l.x - minX, y0: l.y0 - minY, y1: l.y1 - minY })),
    messages: messages.map((m) => ({ ...m, x0: m.x0 - minX, x1: m.x1 - minX, y: m.y - minY })),
    notes: notes.map((n) => ({ ...sx(n), y: n.y - minY, cy: n.cy - minY })),
    blocks: blocks.map((b) => ({ ...b, x: b.x - minX, y: b.y - minY, splits: b.splits.map((sp) => ({ ...sp, y: sp.y - minY })) })),
    autonumber: dia.autonumber, ...(dia.title ? { title: dia.title } : {}),
  };
}

/** a text that is an indented list, not flowchart text: several lines, no arrow, and indents or bullets */
export const isIndented = (text) => {
  const lines = String(text ?? '').split('\n').filter((l) => l.trim());
  if (lines.length < 2 || /^(flowchart|graph|sequenceDiagram|timeline)\b/i.test(lines[0].trim()) || lines.some((l) => ARROW.test(l))) return false;
  return lines.some((l) => /^[ \t]+\S/.test(l)) || lines.every((l) => /^\s*([-*•+]|\d+[.)])\s+/.test(l));
};

/** a few of Lucide's icons (ISC, from plugins/icons/lucide.json): path contours on its 24-unit grid, drawn in a node's box */
export const ICONS = {"user":[{"v":[[19,21],[19,19],[15,15],[9,15],[5,19],[5,21]],"i":[[0,0],[0,0],[2.21,0],[0,0],[0,-2.21],[0,0]],"o":[[0,0],[0,-2.21],[0,0],[-2.21,0],[0,0],[0,0]],"closed":false},{"v":[[16,7],[12,11],[8,7],[12,3]],"i":[[0,-2.21],[2.21,0],[0,2.21],[-2.21,0]],"o":[[0,2.21],[-2.21,0],[0,-2.21],[2.21,0]],"closed":true}],"users":[{"v":[[16,21],[16,19],[12,15],[6,15],[2,19],[2,21]],"i":[[0,0],[0,0],[2.21,0],[0,0],[0,-2.21],[0,0]],"o":[[0,0],[0,-2.21],[0,0],[-2.21,0],[0,0],[0,0]],"closed":false},{"v":[[16,3.13],[19,7],[16,10.87]],"i":[[0,0],[0,-1.82],[1.76,-0.46]],"o":[[1.76,0.46],[0,1.82],[0,0]],"closed":false},{"v":[[22,21],[22,19],[19,15.13]],"i":[[0,0],[0,0],[1.77,0.46]],"o":[[0,0],[0,-1.82],[0,0]],"closed":false},{"v":[[13,7],[9,11],[5,7],[9,3]],"i":[[0,-2.21],[2.21,0],[0,2.21],[-2.21,0]],"o":[[0,2.21],[-2.21,0],[0,-2.21],[2.21,0]],"closed":true}],"database":[{"v":[[21,5],[12,8],[3,5],[12,2]],"i":[[0,-1.66],[4.97,0],[0,1.66],[-4.97,0]],"o":[[0,1.66],[-4.97,0],[0,-1.66],[4.97,0]],"closed":true},{"v":[[3,5],[3,19],[12,22],[21,19],[21,5]],"i":[[0,0],[0,0],[-4.97,0],[0,1.66],[0,0]],"o":[[0,0],[0,1.66],[4.97,0],[0,0],[0,0]],"closed":false},{"v":[[3,12],[12,15],[21,12]],"i":[[0,0],[-4.97,0],[0,1.66]],"o":[[0,1.66],[4.97,0],[0,0]],"closed":false}],"server":[{"v":[[4,2],[20,2],[22,4],[22,8],[20,10],[4,10],[2,8],[2,4]],"i":[[-1.1,0],[0,0],[0,-1.1],[0,0],[1.1,0],[0,0],[0,1.1],[0,0]],"o":[[0,0],[1.1,0],[0,0],[0,1.1],[0,0],[-1.1,0],[0,0],[0,-1.1]],"closed":true},{"v":[[4,14],[20,14],[22,16],[22,20],[20,22],[4,22],[2,20],[2,16]],"i":[[-1.1,0],[0,0],[0,-1.1],[0,0],[1.1,0],[0,0],[0,1.1],[0,0]],"o":[[0,0],[1.1,0],[0,0],[0,1.1],[0,0],[-1.1,0],[0,0],[0,-1.1]],"closed":true},{"v":[[6,6],[6.01,6]],"closed":false},{"v":[[6,18],[6.01,18]],"closed":false}],"cloud":[{"v":[[17.5,19],[9,19],[2.03,12.67],[7.66,5.13],[15.71,10],[17.5,10],[22,14.5],[17.5,19]],"i":[[0,0],[0,0],[0.35,3.59],[-3.54,0.69],[-1.03,-3.45],[0,0],[0,-2.48],[2.49,0]],"o":[[0,0],[-3.6,0],[-0.35,-3.59],[3.54,-0.69],[0,0],[2.49,0],[0,2.49],[0,0]],"closed":true}],"mail":[{"v":[[22,7],[13.01,12.73],[11,12.73],[2,7]],"i":[[0,0],[0,0],[0.62,0.36],[0,0]],"o":[[0,0],[-0.62,0.36],[0,0],[0,0]],"closed":false},{"v":[[4,4],[20,4],[22,6],[22,18],[20,20],[4,20],[2,18],[2,6]],"i":[[-1.1,0],[0,0],[0,-1.1],[0,0],[1.1,0],[0,0],[0,1.1],[0,0]],"o":[[0,0],[1.1,0],[0,0],[0,1.1],[0,0],[-1.1,0],[0,0],[0,-1.1]],"closed":true}],"smartphone":[{"v":[[7,2],[17,2],[19,4],[19,20],[17,22],[7,22],[5,20],[5,4]],"i":[[-1.1,0],[0,0],[0,-1.1],[0,0],[1.1,0],[0,0],[0,1.1],[0,0]],"o":[[0,0],[1.1,0],[0,0],[0,1.1],[0,0],[-1.1,0],[0,0],[0,-1.1]],"closed":true},{"v":[[12,18],[12.01,18]],"closed":false}],"lock":[{"v":[[5,11],[19,11],[21,13],[21,20],[19,22],[5,22],[3,20],[3,13]],"i":[[-1.1,0],[0,0],[0,-1.1],[0,0],[1.1,0],[0,0],[0,1.1],[0,0]],"o":[[0,0],[1.1,0],[0,0],[0,1.1],[0,0],[-1.1,0],[0,0],[0,-1.1]],"closed":true},{"v":[[7,11],[7,7],[12,2],[17,7],[17,11]],"i":[[0,0],[0,0],[-2.76,0],[0,-2.76],[0,0]],"o":[[0,0],[0,-2.76],[2.76,0],[0,0],[0,0]],"closed":false}],"settings":[{"v":[[9.67,4.14],[12,2.02],[14.33,4.14],[15.49,5.96],[17.65,6.05],[20.64,7.01],[19.98,10.08],[18.98,12],[19.98,13.92],[20.64,16.99],[17.65,17.95],[15.49,18.04],[14.33,19.86],[12,21.98],[9.67,19.86],[8.51,18.04],[6.35,17.95],[3.36,16.99],[4.02,13.92],[5.02,12],[4.02,10.08],[3.36,7.01],[6.35,6.05],[8.51,5.96],[9.67,4.14]],"i":[[0,0],[-1.21,0],[-0.11,-1.2],[-0.66,-0.38],[-0.69,0.32],[-0.6,-1.04],[0.98,-0.7],[0,-0.76],[-0.62,-0.44],[0.6,-1.04],[1.1,0.5],[0.66,-0.38],[0.07,-0.76],[1.21,0],[0.11,1.2],[0.66,0.38],[0.69,-0.32],[0.6,1.04],[-0.98,0.7],[0,0.76],[0.62,0.44],[-0.6,1.04],[-1.1,-0.5],[-0.66,0.38],[-0.07,0.76]],"o":[[0.11,-1.2],[1.21,0],[0.07,0.76],[0.66,0.38],[1.1,-0.5],[0.6,1.04],[-0.62,0.44],[0,0.76],[0.98,0.7],[-0.6,1.04],[-0.69,-0.32],[-0.66,0.38],[-0.11,1.2],[-1.21,0],[-0.07,-0.76],[-0.66,-0.38],[-1.1,0.5],[-0.6,-1.04],[0.62,-0.44],[0,-0.76],[-0.98,-0.7],[0.6,-1.04],[0.69,0.32],[0.66,-0.38],[0,0]],"closed":false},{"v":[[15,12],[12,15],[9,12],[12,9]],"i":[[0,-1.66],[1.66,0],[0,1.66],[-1.66,0]],"o":[[0,1.66],[-1.66,0],[0,-1.66],[1.66,0]],"closed":true}],"chart-line":[{"v":[[3,3],[3,19],[5,21],[21,21]],"i":[[0,0],[0,0],[-1.1,0],[0,0]],"o":[[0,0],[0,1.11],[0,0],[0,0]],"closed":false},{"v":[[19,9],[14,14],[10,10],[7,13]],"closed":false}],"file":[{"v":[[6,22],[4,20],[4,4],[6,2],[14,2],[15.7,2.71],[19.29,6.29],[20,8],[20,20],[18,22]],"i":[[0,0],[0,1.11],[0,0],[-1.1,0],[0,0],[-0.45,-0.45],[0,0],[0,-0.64],[0,0],[1.11,0]],"o":[[-1.1,0],[0,0],[0,-1.1],[0,0],[0.64,0],[0,0],[0.45,0.45],[0,0],[0,1.11],[0,0]],"closed":true},{"v":[[14,2],[14,7],[15,8],[20,8]],"i":[[0,0],[0,0],[-0.55,0],[0,0]],"o":[[0,0],[0,0.55],[0,0],[0,0]],"closed":false}],"check":[{"v":[[20,6],[9,17],[4,12]],"closed":false}],"star":[{"v":[[11.53,2.3],[12,2],[12.48,2.3],[14.79,6.97],[16.38,8.13],[21.55,8.89],[21.97,9.25],[21.84,9.79],[18.1,13.43],[17.49,15.31],[18.38,20.45],[18.17,20.97],[17.6,21.01],[12.99,18.58],[11.01,18.58],[6.4,21.01],[5.84,20.97],[5.63,20.45],[6.51,15.31],[5.9,13.43],[2.16,9.8],[2.02,9.25],[2.45,8.89],[7.62,8.13],[9.22,6.97]],"i":[[0,0],[-0.2,0],[-0.09,-0.18],[0,0],[-0.69,-0.1],[0,0],[-0.06,-0.19],[0.14,-0.14],[0,0],[-0.12,-0.69],[0,0],[0.16,-0.12],[0.18,0.1],[0,0],[0.62,-0.32],[0,0],[0.16,0.12],[-0.04,0.2],[0,0],[0.5,0.49],[0,0],[-0.06,0.19],[-0.2,0.03],[0,0],[-0.31,0.63]],"o":[[0.09,-0.18],[0.2,0],[0,0],[0.31,0.63],[0,0],[0.2,0.03],[0.06,0.19],[0,0],[-0.5,0.49],[0,0],[0.04,0.2],[-0.16,0.12],[0,0],[-0.62,-0.32],[0,0],[-0.18,0.1],[-0.16,-0.12],[0,0],[0.12,-0.69],[0,0],[-0.15,-0.14],[0.06,-0.19],[0,0],[0.69,-0.1],[0,0]],"closed":true}],"globe":[{"v":[[22,12],[12,22],[2,12],[12,2]],"i":[[0,-5.52],[5.52,0],[0,5.52],[-5.52,0]],"o":[[0,5.52],[-5.52,0],[0,-5.52],[5.52,0]],"closed":true},{"v":[[12,2],[12,22],[12,2]],"i":[[0,0],[-5.33,-5.6],[5.33,5.6]],"o":[[-5.33,5.6],[5.33,-5.6],[0,0]],"closed":false},{"v":[[2,12],[22,12]],"closed":false}],"shopping-cart":[{"v":[[2.05,2.05],[3.15,2.02],[4.16,2.84],[6.85,17.18],[7.83,18],[18,18]],"i":[[0,0],[0,0],[-0.09,-0.48],[0,0],[-0.48,0],[0,0]],"o":[[0,0],[0.49,-0.01],[0,0],[0.09,0.47],[0,0],[0,0]],"closed":false},{"v":[[4.56,5],[21,5],[21.78,5.37],[21.98,6.2],[20.95,12.43],[18.96,14],[6.25,14]],"i":[[0,0],[0,0],[-0.19,-0.23],[0.06,-0.29],[0,0],[0.95,0.02],[0,0]],"o":[[0,0],[0.3,0],[0.19,0.23],[0,0],[-0.2,0.93],[0,0],[0,0]],"closed":false},{"v":[[20,20],[18,22],[16,20],[18,18]],"i":[[0,-1.1],[1.1,0],[0,1.1],[-1.1,0]],"o":[[0,1.1],[-1.1,0],[0,-1.1],[1.1,0]],"closed":true},{"v":[[10,20],[8,22],[6,20],[8,18]],"i":[[0,-1.1],[1.1,0],[0,1.1],[-1.1,0]],"o":[[0,1.1],[-1.1,0],[0,-1.1],[1.1,0]],"closed":true}],"credit-card":[{"v":[[4,5],[20,5],[22,7],[22,17],[20,19],[4,19],[2,17],[2,7]],"i":[[-1.1,0],[0,0],[0,-1.1],[0,0],[1.1,0],[0,0],[0,1.1],[0,0]],"o":[[0,0],[1.1,0],[0,0],[0,1.1],[0,0],[-1.1,0],[0,0],[0,-1.1]],"closed":true},{"v":[[2,10],[22,10]],"closed":false},{"v":[[6,14],[8,14]],"closed":false}],"bell":[{"v":[[10.27,21],[12,22],[13.73,21]],"i":[[0,0],[-0.71,0],[-0.36,0.62]],"o":[[0.36,0.62],[0.71,0],[0,0]],"closed":false},{"v":[[3.26,15.33],[3.09,16.4],[4,17],[20,17],[20.92,16.41],[20.74,15.33],[18,8],[12,2],[6,8],[3.26,15.33]],"i":[[0,0],[-0.16,-0.36],[-0.4,0],[0,0],[-0.16,0.36],[0.27,0.29],[0,4.5],[3.31,0],[0,-3.31],[1.33,-1.37]],"o":[[-0.27,0.29],[0.16,0.36],[0,0],[0.4,0],[0.16,-0.36],[-1.33,-1.37],[0,-3.31],[-3.31,0],[0,4.5],[0,0]],"closed":false}],"house":[{"v":[[15,21],[15,13],[14,12],[10,12],[9,13],[9,21]],"i":[[0,0],[0,0],[0.55,0],[0,0],[0,-0.55],[0,0]],"o":[[0,0],[0,-0.55],[0,0],[-0.55,0],[0,0],[0,0]],"closed":false},{"v":[[3,10],[3.71,8.47],[10.71,2.47],[13.29,2.47],[20.29,8.47],[21,10],[21,19],[19,21],[5,21],[3,19]],"i":[[0,0],[-0.45,0.38],[0,0],[-0.74,-0.63],[0,0],[0,-0.59],[0,0],[1.11,0],[0,0],[0,1.11]],"o":[[0,-0.59],[0,0],[0.75,-0.63],[0,0],[0.45,0.38],[0,0],[0,1.11],[0,0],[-1.1,0],[0,0]],"closed":true}],"search":[{"v":[[21,21],[16.66,16.66]],"closed":false},{"v":[[19,11],[11,19],[3,11],[11,3]],"i":[[0,-4.42],[4.42,0],[0,4.42],[-4.42,0]],"o":[[0,4.42],[-4.42,0],[0,-4.42],[4.42,0]],"closed":true}],"code":[{"v":[[16,18],[22,12],[16,6]],"closed":false},{"v":[[8,6],[2,12],[8,18]],"closed":false}],"bot":[{"v":[[12,8],[12,4],[8,4]],"closed":false},{"v":[[6,8],[18,8],[20,10],[20,18],[18,20],[6,20],[4,18],[4,10]],"i":[[-1.1,0],[0,0],[0,-1.1],[0,0],[1.1,0],[0,0],[0,1.1],[0,0]],"o":[[0,0],[1.1,0],[0,0],[0,1.1],[0,0],[-1.1,0],[0,0],[0,-1.1]],"closed":true},{"v":[[2,14],[4,14]],"closed":false},{"v":[[20,14],[22,14]],"closed":false},{"v":[[15,13],[15,15]],"closed":false},{"v":[[9,13],[9,15]],"closed":false}],"truck":[{"v":[[14,18],[14,6],[12,4],[4,4],[2,6],[2,17],[3,18],[5,18]],"i":[[0,0],[0,0],[1.11,0],[0,0],[0,-1.1],[0,0],[-0.55,0],[0,0]],"o":[[0,0],[0,-1.1],[0,0],[-1.1,0],[0,0],[0,0.55],[0,0],[0,0]],"closed":false},{"v":[[15,18],[9,18]],"closed":false},{"v":[[19,18],[21,18],[22,17],[22,13.35],[21.78,12.73],[18.3,8.38],[17.52,8],[14,8]],"i":[[0,0],[0,0],[0,0.55],[0,0],[0.14,0.18],[0,0],[0.3,0],[0,0]],"o":[[0,0],[0.55,0],[0,0],[0,-0.23],[0,0],[-0.19,-0.24],[0,0],[0,0]],"closed":false},{"v":[[19,18],[17,20],[15,18],[17,16]],"i":[[0,-1.1],[1.1,0],[0,1.1],[-1.1,0]],"o":[[0,1.1],[-1.1,0],[0,-1.1],[1.1,0]],"closed":true},{"v":[[9,18],[7,20],[5,18],[7,16]],"i":[[0,-1.1],[1.1,0],[0,1.1],[-1.1,0]],"o":[[0,1.1],[-1.1,0],[0,-1.1],[1.1,0]],"closed":true}],"clock":[{"v":[[22,12],[12,22],[2,12],[12,2]],"i":[[0,-5.52],[5.52,0],[0,5.52],[-5.52,0]],"o":[[0,5.52],[-5.52,0],[0,-5.52],[5.52,0]],"closed":true},{"v":[[12,6],[12,12],[16,14]],"closed":false}],"heart":[{"v":[[2,9.5],[5.53,4.36],[11.59,5.82],[12,6],[12.41,5.82],[18.48,4.35],[22,9.5],[19,15],[13.51,20.31],[12.01,21],[10.51,20.33],[5,15],[2,9.5]],"i":[[0,0],[-2.13,0.82],[-1.52,-1.69],[-0.15,0],[-0.11,0.11],[-2.13,-0.82],[0.01,-2.28],[1.5,-1.5],[0,0],[0.57,0],[0.38,0.43],[0,0],[0,2.3]],"o":[[0,-2.28],[2.13,-0.81],[0.11,0.11],[0.16,0],[1.52,-1.71],[2.13,0.82],[0,2.29],[0,0],[-0.38,0.43],[-0.57,0],[0,0],[-1.5,-1.5],[0,0]],"closed":false}]};

// ── the layouts ──────────────────────────────────────────────

/** a label wraps to three lines at most; longer is the check's business */
export function wrapLabel(label, maxChars) {
  const words = String(label ?? '').split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length > maxChars && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

/** the kinds of diagram a text can be laid out as (plan P9.2); 'auto' reads it from the graph */
export const DIAGRAM_KINDS = ['auto', 'flow', 'org', 'tree', 'cycle', 'matrix', 'pyramid', 'timeline'];

/**
 * The diagram placed: every node's box (its label wrapped), every edge's
 * route, the groups' bounds — in a space from (0, 0) to (w, h). Pure and
 * deterministic. `wide` says the format: 16:9 lays left to right, 9:16 top
 * to bottom, unless the text's direction says otherwise.
 *
 * @returns {{ placed: Record<string, { id: string, label: string, shape: string, lines: string[], x: number, y: number, w: number, h: number, cx: number, cy: number }>, routes: { from: string, to: string, kind: string, pts: { x: number, y: number }[], mid: { x: number, y: number } }[], groups: { id: string, title: string, nodeIds: string[], x: number, y: number, w: number, h: number }[], order: string[], w: number, h: number, direction: string, kind: string, axis?: { y: number, x0: number, x1: number }, title?: string }}
 */
export function layoutDiagram(dia, { wide = true, typeSize = 22, fitLabel = null, edges = 'elbow', kind: asked = 'auto' } = {}) {
  const dirs = { LR: 'h', RL: 'h', TB: 'v', BT: 'v' };
  // the text's direction when it says one; otherwise the format's
  const dirKey = dirs[dia.direction] ? dia.direction : wide ? 'LR' : 'TB';
  const horizontal = (dirs[dirKey] ?? 'h') === 'h';
  const forward = dirKey === 'LR' || dirKey === 'TB';
  const charW = typeSize * 0.6, lineH = typeSize * 1.25;
  const of = Object.fromEntries(dia.nodes.map((n) => {
    // measured and broken by the host's fitText where it offers one (balanced lines, the type's own widths), else by letter counts
    const fitted = fitLabel ? fitLabel(n.label) : null;
    const lines = fitted ? fitted.lines : wrapLabel(n.label, 24);
    const longest = fitted ? Math.max(fitted.width, 4 * charW) : Math.max(...lines.map((l) => l.length), 4) * charW;
    let w = Math.round(longest + typeSize * 1.8 + (n.icon ? typeSize * 1.6 : 0));
    let h = Math.round(lines.length * lineH + typeSize * 0.9);
    // a shape that holds less than its box: the box grown so the label stays inside it
    if (n.shape === 'diamond') { w = Math.round(w * 1.45); h = Math.round(h * 1.7); }
    else if (n.shape === 'circle') { w = h = Math.round(Math.max(w, h) * 1.05); }
    else if (n.shape === 'hexagon') w = Math.round(w + h * 0.6);
    else if (n.shape === 'cylinder') h = Math.round(h + typeSize * 0.8);
    return [n.id, { ...n, lines, w, h }];
  }));
  if (dia.kind === 'sequence') return layoutSequence(dia, of, typeSize);
  const outs = {}, ins = {};
  for (const n of dia.nodes) { outs[n.id] = []; ins[n.id] = []; }
  const seen = new Set();
  for (const e of dia.edges) {
    if (seen.has(`${e.from}>${e.to}`)) continue;
    seen.add(`${e.from}>${e.to}`);
    outs[e.from]?.push(e.to);
    ins[e.to]?.push(e.from);
  }
  const ids = dia.nodes.map((n) => n.id);
  // the kind asked, or the text's own (a list is a tree, a timeline a timeline), or what the graph's shape says
  const kind = asked === 'cycle' ? 'ring' : asked && asked !== 'auto' && asked !== 'flow' ? asked : dia.kind && asked !== 'flow' ? dia.kind : layoutKind(ids, outs, ins, dia.edges.length);
  const order = kind === 'pyramid' || kind === 'matrix' || kind === 'ring' && asked === 'cycle' ? ids.slice() : topoOrder(ids, outs);
  const placed = {};
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const put = (id, x, y) => {
    const n = of[id];
    placed[id] = { ...n, x: Math.round(x - n.w / 2), y: Math.round(y - n.h / 2), cx: Math.round(x), cy: Math.round(y) };
    x0 = Math.min(x0, placed[id].x); y0 = Math.min(y0, placed[id].y);
    x1 = Math.max(x1, placed[id].x + n.w); y1 = Math.max(y1, placed[id].y + n.h);
  };

  if (kind === 'org' || kind === 'tree') {
    // a tree (plan P9.2): each parent centred over its children, the leaves side by side in the text's order
    const vertical = kind === 'org' || !horizontal;
    const acrossOf = (id) => (vertical ? of[id].w : of[id].h), alongOf = (id) => (vertical ? of[id].h : of[id].w);
    const gap = typeSize * (vertical ? 1.2 : 0.8), step = Math.max(...ids.map(alongOf)) + typeSize * (vertical ? 2.4 : 3);
    let next = 0;
    const at = {};
    const seen = new Set();
    const place = (id, depth) => {
      seen.add(id);
      const kids = outs[id].filter((c) => !seen.has(c));
      kids.forEach((c) => seen.add(c));
      if (!kids.length) { at[id] = { across: next + acrossOf(id) / 2, depth }; next += acrossOf(id) + gap; return; }
      kids.forEach((c) => { seen.delete(c); place(c, depth + 1); });
      at[id] = { across: (at[kids[0]].across + at[kids[kids.length - 1]].across) / 2, depth };
    };
    for (const id of ids) if (!ins[id].length && !seen.has(id)) place(id, 0);
    for (const id of ids) if (!seen.has(id)) place(id, 0);
    for (const id of ids) put(id, vertical ? at[id].across : at[id].depth * step, vertical ? at[id].depth * step : at[id].across);
  } else if (kind === 'matrix') {
    // a grid of equal cells in the text's order: two by two for four, three by three for nine
    const cols = Math.ceil(Math.sqrt(ids.length)), cw = Math.max(...ids.map((id) => of[id].w)), ch = Math.max(...ids.map((id) => of[id].h));
    for (const id of ids) { of[id].w = cw; of[id].h = ch; }
    ids.forEach((id, i) => put(id, (i % cols) * (cw + typeSize * 0.6), Math.floor(i / cols) * (ch + typeSize * 0.6)));
  } else if (kind === 'pyramid') {
    // levels from the top down, each wider than the one above, the first a triangle's tip; each label sits low in its
    // level (DROP of the way down), and the pyramid is as wide as that needs, its width at the label wider than the label
    const n = ids.length, DROP = 0.72;
    const widest = Math.max(Math.max(...ids.map((id) => of[id].w)) * 1.6, ...ids.map((id, i) => ((of[id].w + typeSize) * n) / (i + DROP)));
    // tall enough that its sides rise steeply, never lower than a label's box
    const lh = Math.max(Math.max(...ids.map((id) => of[id].h)) * 1.3, (widest * 0.8) / n);
    ids.forEach((id, i) => {
      const top = (widest * i) / n, bottom = (widest * (i + 1)) / n;
      Object.assign(of[id], { shape: 'level', w: Math.round(bottom), h: Math.round(lh), top: Math.round(top), bottom: Math.round(bottom), labelDy: Math.round(lh * (DROP - 0.5)) });
      put(id, 0, i * (lh + typeSize * 0.25));
    });
  } else if (kind === 'timeline') {
    // the periods along the axis, each one's events stacked above it
    const periods = ids.filter((id) => of[id].role === 'period');
    const colW = Math.max(...ids.map((id) => of[id].w)) + typeSize * 1.2;
    periods.forEach((pid, i) => {
      put(pid, i * colW, 0);
      let y = -of[pid].h / 2 - typeSize * 1.4;
      for (const ev of ids.filter((id) => of[id].of === pid)) { put(ev, i * colW, y - of[ev].h / 2); y -= of[ev].h + typeSize * 0.7; }
    });
  } else if (kind === 'ring' || kind === 'hub') {
    const centreId = kind === 'hub' ? ids.find((id) => outs[id].length + ins[id].length === dia.edges.length) : null;
    const ring = ids.filter((id) => id !== centreId);
    const maxW = Math.max(...ring.concat(centreId ? [centreId] : []).map((id) => of[id].w));
    const radius = Math.max(140, (maxW * ring.length) / (2 * Math.PI) + maxW * 0.7);
    if (centreId) put(centreId, 0, 0);
    ring.forEach((id, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / ring.length;
      put(id, Math.cos(a) * radius, Math.sin(a) * radius);
    });
  } else {
    // layered: ranks by the longest path, the order in each rank the one that crosses fewest edges (plan P9.4),
    // the columns along the direction
    const rank = {};
    const rankOf = (id, path) => {
      if (rank[id] !== undefined) return rank[id];
      if (path.has(id)) return 0;
      path.add(id);
      const parents = ins[id];
      rank[id] = parents.length ? Math.max(...parents.map((p) => rankOf(p, path) + 1)) : 0;
      path.delete(id);
      return rank[id];
    };
    for (const id of ids) rankOf(id, new Set());
    const firstRanks = [];
    for (const id of ids) (firstRanks[rank[id]] ??= []).push(id);
    const ranks = orderLayers(firstRanks.map((l) => l ?? []), dia.edges.map((e) => [e.from, e.to]), rank).ranks;
    const colGap = Math.max(...ids.map((id) => of[id].w)) * 0.7 + typeSize * 3;
    const rowGap = Math.max(...ids.map((id) => of[id].h)) * 0.45 + typeSize * 1.6;
    ranks.forEach((list, r) => {
      if (!list?.length) return;
      list.forEach((id, i) => {
        // RL and BT run the ranks the other way, so the edges leave by the side they face
        const along = (forward ? r : -r) * colGap, across = (i - (list.length - 1) / 2) * rowGap;
        put(id, horizontal ? along : across, horizontal ? across : along);
      });
    });
  }
  // normalise from (0, 0)
  for (const p of Object.values(placed)) {
    p.x -= x0; p.y -= y0; p.cx -= x0; p.cy -= y0;
  }
  const w = Math.max(1, Math.round(x1 - x0)), h = Math.max(1, Math.round(y1 - y0));
  // a ring or a hub has no reading direction: each edge leaves by the side facing its target
  // a ring or a hub has no reading direction; a tree's edges run along it; a timeline's from each period up to its events
  const along = kind === 'org' ? 'TB' : kind === 'tree' ? (horizontal ? 'LR' : 'TB') : kind === 'timeline' ? 'BT' : dirKey;
  const routes = dia.edges.map((e) => routeEdge(placed[e.from], placed[e.to], kind === 'ring' || kind === 'hub' || kind === 'matrix' ? 'free' : along, e.kind, edges));
  // a timeline's axis: through its periods, from before the first to after the last
  const periods = kind === 'timeline' ? ids.filter((id) => placed[id].role === 'period') : [];
  const axis = periods.length ? { y: placed[periods[0]].cy, x0: placed[periods[0]].x - typeSize, x1: placed[periods[periods.length - 1]].x + placed[periods[periods.length - 1]].w + typeSize } : null;
  const groups = (dia.groups ?? []).map((g) => {
    const members = (g.nodeIds ?? []).filter((id) => placed[id]);
    if (!members.length) return null;
    const bx0 = Math.min(...members.map((id) => placed[id].x)), bx1 = Math.max(...members.map((id) => placed[id].x + placed[id].w));
    const by0 = Math.min(...members.map((id) => placed[id].y)), by1 = Math.max(...members.map((id) => placed[id].y + placed[id].h));
    const pad = typeSize * 0.8, head = g.title ? typeSize * 1.6 : 0;
    return { id: g.id, title: g.title, nodeIds: members, x: Math.round(bx0 - pad), y: Math.round(by0 - pad - head), w: Math.round(bx1 - bx0 + pad * 2), h: Math.round(by1 - by0 + pad * 2 + head) };
  }).filter(Boolean);
  return { placed, routes, groups, order, w, h, direction: kind === 'org' ? 'TB' : dirKey, kind, ...(axis ? { axis } : {}), ...(dia.title ? { title: dia.title } : {}) };
}

/**
 * The edges between two neighbouring ranks that cross, for every pair of neighbouring ranks (plan P9.4). `ranks` lists
 * each rank's ids in their order; `links` the edges as [from, to] between ids of neighbouring ranks.
 */
export function layerCrossings(ranks, links) {
  const pos = {}, rankOf = {};
  ranks.forEach((list, r) => list.forEach((id, i) => { pos[id] = i; rankOf[id] = r; }));
  let n = 0;
  const pairs = links.map(([a, b]) => (rankOf[a] < rankOf[b] ? [a, b] : [b, a])).filter(([a, b]) => rankOf[b] - rankOf[a] === 1);
  for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) {
    const [a, b] = pairs[i], [c, d] = pairs[j];
    if (rankOf[a] !== rankOf[c]) continue;
    if ((pos[a] - pos[c]) * (pos[b] - pos[d]) < 0) n++;
  }
  return n;
}

/**
 * Each rank's order with few crossings (plan P9.4), the way layered drawings do it: an edge that spans ranks gets a
 * stand-in in each rank it passes, then sweeps down and up order each rank by the median of its neighbours' places,
 * neighbours swapped where that crosses fewer, over several passes, the best order kept. Returns the real ids only.
 *
 * @param {string[][]} ranks
 * @param {string[][]} edges
 * @param {Record<string, number>} rank
 * @returns {{ ranks: string[][], crossings: number }}
 */
export function orderLayers(ranks, edges, rank) {
  // from the text's order, then from each rank read backwards, then from a walk along the edges; the fewest kept
  const starts = [ranks.map((l) => l.slice()), ranks.map((l) => l.slice().reverse()), walkOrder(ranks, edges, rank)];
  let best = null;
  for (const start of starts) {
    const got = orderFrom(start, edges, rank);
    if (!best || got.crossings < best.crossings) best = got;
    if (!best.crossings) break;
  }
  return best;
}

/** each rank in the order a walk from the first rank's nodes along the edges meets them */
function walkOrder(ranks, edges, rank) {
  const next = {};
  for (const [u, v] of edges) (next[u] ??= []).push(v), (next[v] ??= []).push(u);
  const seen = new Set(), met = [];
  const walk = (id) => { if (seen.has(id)) return; seen.add(id); met.push(id); for (const x of next[id] ?? []) walk(x); };
  for (const id of ranks.flat()) walk(id);
  return ranks.map((l, r) => met.filter((id) => rank[id] === r && l.includes(id)));
}

function orderFrom(ranks, edges, rank) {
  const layers = ranks.map((l) => l.slice());
  const links = [];
  const seen = new Set();
  edges.forEach(([u, v], k) => {
    if (u === v || rank[u] === undefined || rank[v] === undefined || rank[u] === rank[v] || seen.has(`${u}>${v}`)) return;
    seen.add(`${u}>${v}`);
    const [a, b] = rank[u] < rank[v] ? [u, v] : [v, u];
    let prev = a;
    for (let r = rank[a] + 1; r < rank[b]; r++) { const d = `\u0000${k}:${r}`; layers[r].push(d); links.push([prev, d]); prev = d; }
    links.push([prev, b]);
  });
  const up = {}, down = {};
  for (const list of layers) for (const id of list) { up[id] = []; down[id] = []; }
  for (const [a, b] of links) { down[a].push(b); up[b].push(a); }
  const count = () => layerCrossings(layers, links);
  const median = (ns, place) => {
    const xs = ns.map((x) => place[x]).sort((p, q) => p - q);
    if (!xs.length) return -1;
    const m = xs.length >> 1;
    return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
  };
  const placeOf = () => { const p = {}; layers.forEach((l) => l.forEach((id, i) => { p[id] = i; })); return p; };
  // a rank sorted by its neighbours' medians, the ones with no neighbours there left where they are
  const sortBy = (r, nsOf) => {
    const place = placeOf(), list = layers[r];
    const keys = list.map((id) => median(nsOf[id], place));
    const movable = list.map((id, i) => [id, keys[i], i]).filter(([, key]) => key >= 0).sort((p, q) => p[1] - q[1] || p[2] - q[2]);
    let j = 0;
    layers[r] = list.map((id, i) => (keys[i] < 0 ? id : movable[j++][0]));
  };
  // how many edges u's and v's cross when u comes before v, with the ranks either side
  const pairCross = (u, v, place) => {
    let n = 0;
    for (const ns of [up, down]) for (const a of ns[u]) for (const b of ns[v]) if (place[a] > place[b]) n++;
    return n;
  };
  // swaps that cross fewer; on every other pass a swap that crosses as many too, once, to step off a plateau
  const transpose = (ties) => {
    let better = true, guard = 0;
    while (better && guard++ < 12) {
      better = false;
      for (let r = 0; r < layers.length; r++) {
        for (let i = 0; i + 1 < layers[r].length; i++) {
          const place = placeOf(), u = layers[r][i], v = layers[r][i + 1], was = pairCross(u, v, place), now = pairCross(v, u, place);
          if (now < was || (ties && guard === 1 && now === was && was > 0)) { layers[r][i] = v; layers[r][i + 1] = u; better ||= now < was; }
        }
      }
    }
  };
  let best = layers.map((l) => l.slice()), bestN = count();
  for (let pass = 0; pass < 24 && bestN > 0; pass++) {
    if (pass % 2 === 0) for (let r = 1; r < layers.length; r++) sortBy(r, up);
    else for (let r = layers.length - 2; r >= 0; r--) sortBy(r, down);
    transpose(pass % 4 === 3);
    const n = count();
    if (n < bestN) { bestN = n; best = layers.map((l) => l.slice()); }
  }
  return { ranks: best.map((l) => l.filter((id) => !id.startsWith('\u0000'))), crossings: bestN };
}

/** the shape a graph asks for: a cycle is a ring, a star is a hub, the rest is layered */
export function layoutKind(ids, outs, ins, edgeCount) {
  if (ids.length >= 3 && ids.every((id) => outs[id].length === 1 && ins[id].length >= 1)) {
    let at = ids[0];
    for (let k = 0; k < ids.length; k++) { at = outs[at]?.[0]; if (!at) return 'layered'; }
    if (at === ids[0]) return 'ring';
  }
  const centre = ids.find((id) => outs[id].length + ins[id].length === edgeCount && edgeCount >= 3 && ins[id].length === 0);
  return centre ? 'hub' : 'layered';
}

/** the topological order (a cycle follows the text's order): the reading order of the reveal */
export function topoOrder(ids, outs) {
  const out = [], state = new Map();
  const visit = (id) => {
    const st = state.get(id);
    if (st) return;
    state.set(id, 1);
    for (const to of outs[id] ?? []) visit(to);
    state.set(id, 2);
    out.push(id);
  };
  for (const id of ids) visit(id);
  out.reverse(); // the post-order lists the ends first: the sources lead the reading
  return out;
}

/**
 * An edge's path between two boxes, out of one side and into the other, with
 * its arrowhead. 'free' (rings and hubs) picks the sides facing each other
 * from where the boxes sit, and goes straight.
 */
export function routeEdge(a, b, dirKey, kind, style = 'elbow') {
  const free = dirKey === 'free';
  const dx = (b.x + b.w / 2) - (a.x + a.w / 2), dy = (b.y + b.h / 2) - (a.y + a.h / 2);
  // free: across the wider gap, measured against the boxes' sizes
  const horizontal = free ? Math.abs(dx) / Math.max(1, a.w + b.w) >= Math.abs(dy) / Math.max(1, a.h + b.h) : dirKey === 'LR' || dirKey === 'RL';
  const forward = free ? (horizontal ? dx >= 0 : dy >= 0) : dirKey === 'LR' || dirKey === 'TB';
  const sideA = horizontal ? (forward ? 'r' : 'l') : forward ? 'b' : 't';
  const sideB = horizontal ? (forward ? 'l' : 'r') : forward ? 't' : 'b';
  const at = (n, side) => ({ x: n.x + (side === 'l' ? 0 : side === 'r' ? n.w : n.w / 2), y: n.y + (side === 't' ? 0 : side === 'b' ? n.h : n.h / 2) });
  const p0 = at(a, sideA), p3 = at(b, sideB);
  const pts = [p0];
  // a curve (plan P9.1): out of each side along its direction, the tangents a third of the way across
  let curve = null;
  if (style === 'curved' && !free) {
    const k = horizontal ? (p3.x - p0.x) / 2 : (p3.y - p0.y) / 2;
    curve = horizontal ? { o: { x: k, y: 0 }, i: { x: -k, y: 0 } } : { o: { x: 0, y: k }, i: { x: 0, y: -k } };
  }
  if (free || style !== 'elbow') {
    // straight from side to side, or one curve
  } else if (horizontal) {
    if (Math.abs(p0.y - p3.y) > 2) { const midx = (p0.x + p3.x) / 2; pts.push({ x: midx, y: p0.y }, { x: midx, y: p3.y }); }
  } else {
    if (Math.abs(p0.x - p3.x) > 2) { const midy = (p0.y + p3.y) / 2; pts.push({ x: p0.x, y: midy }, { x: p3.x, y: midy }); }
  }
  pts.push(p3);
  if (kind === 'arrow' || kind === 'dashed') {
    const last = pts[pts.length - 1], prev = pts[pts.length - 2];
    const ang = curve ? Math.atan2(-curve.i.y, -curve.i.x) : Math.atan2(last.y - prev.y, last.x - prev.x);
    const head = 10, spread = 0.5;
    pts.push({ x: last.x - head * Math.cos(ang - spread), y: last.y - head * Math.sin(ang - spread) });
    pts.push({ x: last.x, y: last.y });
    pts.push({ x: last.x - head * Math.cos(ang + spread), y: last.y - head * Math.sin(ang + spread) });
  }
  const mid = curve ? { x: (p0.x + p3.x) / 2, y: (p0.y + p3.y) / 2 } : pts[Math.max(0, Math.floor((pts.length - 1) / 2))];
  return { from: a.id, to: b.id, kind, pts, mid, ...(curve ? { curve } : {}) };
}

// ── the shapes (plan P9.1) ───────────────────────────────────
/** an icon contour on the 24 grid scaled to a size */
const scaledPath = (c, f) => ({ v: c.v.map(([x, y]) => [r2(x * f), r2(y * f)]), ...(c.i ? { i: c.i.map(([x, y]) => [r2(x * f), r2(y * f)]) } : {}), ...(c.o ? { o: c.o.map(([x, y]) => [r2(x * f), r2(y * f)]) } : {}), closed: !!c.closed });

/** a node's box as a layer, by its shape: a rectangle (square, round or stadium), a circle, or a path (diamond, hexagon, cylinder) */
export function boxLayer(n, k, ts, fill, stroke) {
  const w = r2(n.w * k), h = r2(n.h * k), common = { fill, stroke, strokeWidth: 2 };
  if (n.shape === 'level') return levelLayer(n, k, h, common);
  if (n.shape === 'circle') return { type: 'shape.ellipse', props: { size: [w, h], ...common } };
  if (n.shape === 'rect' || n.shape === 'round' || n.shape === 'stadium' || !n.shape) {
    const radius = n.shape === 'rect' || !n.shape ? Math.round(ts * 0.5) : n.shape === 'stadium' ? r2(h / 2) : r2(Math.min(w, h) / 2);
    return { type: 'shape.rect', props: { size: [w, h], radius, ...common } };
  }
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2;
  if (n.shape === 'diamond') return { type: 'shape.path', props: { path: { v: [[0, y0], [x1, 0], [0, y1], [x0, 0]].map(([x, y]) => [r2(x), r2(y)]), closed: true }, ...common } };
  if (n.shape === 'hexagon') { const d = Math.min(h / 2, w / 4); return { type: 'shape.path', props: { path: { v: [[x0 + d, y0], [x1 - d, y0], [x1, 0], [x1 - d, y1], [x0 + d, y1], [x0, 0]].map(([x, y]) => [r2(x), r2(y)]), closed: true }, ...common } }; }
  // a cylinder: its outline, the top and the bottom half ellipses (0.552: a quarter circle's handle)
  const ry = Math.min(h * 0.18, ts * 0.55), rx = w / 2, c = 0.552;
  return { type: 'shape.path', props: { path: {
    v: [[x0, y0 + ry], [0, y0], [x1, y0 + ry], [x1, y1 - ry], [0, y1], [x0, y1 - ry]].map(([x, y]) => [r2(x), r2(y)]),
    i: [[0, 0], [r2(-rx * c), 0], [0, r2(-ry * c)], [0, 0], [r2(rx * c), 0], [0, r2(ry * c)]],
    o: [[0, r2(-ry * c)], [r2(rx * c), 0], [0, 0], [0, r2(ry * c)], [r2(-rx * c), 0], [0, 0]],
    closed: true,
  }, ...common } };
}
/** a pyramid's level (plan P9.2): its top as wide as the bottom of the level above, the first a tip */
function levelLayer(n, k, h, common) {
  const tw = ((n.top ?? 0) * k) / 2, bw = ((n.bottom ?? n.w) * k) / 2;
  const v = (tw > 0.5 ? [[-tw, -h / 2], [tw, -h / 2]] : [[0, -h / 2]]).concat([[bw, h / 2], [-bw, h / 2]]);
  return { type: 'shape.path', props: { path: { v: v.map(([x, y]) => [r2(x), r2(y)]), closed: true }, ...common } };
}

/** the front rim of a cylinder's top, the line that makes it read as a drum */
function cylinderRim(n, k, ts, stroke) {
  const w = r2(n.w * k), h = r2(n.h * k), ry = Math.min(h * 0.18, ts * 0.55), rx = w / 2, c = 0.552, y = -h / 2 + ry;
  return { type: 'shape.path', props: { path: { v: [[r2(-rx), r2(y)], [0, r2(y + ry)], [r2(rx), r2(y)]], i: [[0, 0], [r2(-rx * c), 0], [0, r2(ry * c)]], o: [[0, r2(ry * c)], [r2(rx * c), 0], [0, 0]], closed: false }, fill: null, stroke, strokeWidth: 2 } };
}

// ── the tool ─────────────────────────────────────────────────
const r2 = (x) => Math.round(x * 100) / 100;
const low = (s) => String(s ?? '').trim().toLowerCase();
const JITTER = [1, 1.3, 0.85, 1.15, 0.9];
const easeOf = (tokens) => (tokens?.enter?.type === 'ease' ? '@enter' : [0.16, 1, 0.3, 1]);

const diagramTool = {
  name: 'diagram', title: 'Diagram',
  description: 'a flow, architecture, cycle, tree, timeline or sequence written as flowchart text (a Mermaid subset) or JSON, laid out layered, ring or hub, and built as editable boxes, labels and edges that draw themselves in reading order; one route can be highlighted',
  input: {
    type: 'object',
    properties: {
      text: { type: 'string', title: 'Text', description: 'an indented list (a tree), a Mermaid timeline or sequenceDiagram, or "flowchart\\nA[Build] --> B(Test)\\nB -->|ok| C[Ship]" with Mermaid\'s shapes (A((circle)), B{diamond}, C[(database)], D([stadium]), E{{hexagon}}) and icons (F[icon:server API]), or the same as JSON { nodes, edges, groups }; leave the direction out and the format picks it (left to right in 16:9, top to bottom in 9:16), write LR, TB, RL or BT only to force one' },
      highlight: { type: 'string', title: 'Highlight', description: 'a node id: the rest dims and one route through the graph lifts in the accent' },
      at: { type: 'number', minimum: 0, title: 'Start (s)' },
      fit: { type: 'number', minimum: 0.1, maximum: 1, title: 'Fit', description: 'the fraction of the frame the diagram spans (0.8 by default)' },
      typeSize: { type: 'number', minimum: 10, title: 'Type size (px)' },
      edges: { enum: ['elbow', 'curved', 'straight'], title: 'Edges', description: 'elbow (by default), curved or straight' },
      kind: { enum: DIAGRAM_KINDS, title: 'Kind', description: 'auto (read from the text and its graph), flow, org (an organisation chart), tree, cycle, matrix (a grid), pyramid (levels from the top) or timeline (Mermaid timeline text)' },
      xAxis: { type: 'string', title: 'Across', description: 'a matrix: what its columns go from and to ("Effort: low → high")' },
      yAxis: { type: 'string', title: 'Down', description: 'a matrix: what its rows go from and to' },
    },
    required: ['text'],
  },
  ai: {
    when: 'a pipeline, an architecture, a lifecycle, a decision flow: the text is quick to write, the layout and the drawing are the tool\'s; six to twelve boxes stay readable',
    avoid: 'more than about 12 boxes in 16:9 or 8 in 9:16 (the check says so); labels longer than a line or two; crossing flows that a highlight could untangle',
    example: { text: 'flowchart\nA[Pull] --> B[Build] --> C{Tests}\nC -->|ok| D[Ship]\nC -->|fail| B', highlight: 'D' },
  },
  run(a, ctx) {
    const doc = ctx.doc, c = doc.compositions?.[ctx.compId] ?? { width: 1920, height: 1080 };
    const wide = c.width >= c.height;
    const dia = parseDiagram(a.text);
    const typeSize = a.typeSize > 0 ? a.typeSize : Math.round(Math.min(c.width, c.height) * 0.026);
    // labels on three balanced lines at most within 24 letters' width, measured with the host's fitText (plan C1)
    const fitLabel = ctx.fitText ? (label) => ctx.fitText(String(label ?? ''), { width: typeSize * 0.6 * 24, lines: 3, max: typeSize, min: typeSize, weight: 600 }) : null;
    const layout = layoutDiagram(dia, { wide, typeSize, fitLabel, edges: ['curved', 'straight'].includes(a.edges) ? a.edges : 'elbow', kind: DIAGRAM_KINDS.includes(a.kind) ? a.kind : 'auto' });
    // a title, a timeline's axis or a matrix's axes take room round the boxes: the layout's bounds grown for them
    const extra = { top: layout.title ? typeSize * 2.4 : 0, left: layout.kind === 'matrix' && a.yAxis ? typeSize * 2 : 0, bottom: layout.kind === 'matrix' && a.xAxis ? typeSize * 2 : 0 };
    layout.w += extra.left; layout.h += extra.top + extra.bottom;
    const at = a.at ?? ctx.time ?? 0;
    const fit = a.fit > 0 && a.fit <= 1 ? a.fit : 0.8;
    // within the frame's safe area where the host says it, inside `fit` of the frame either way
    const sa = ctx.safeArea ? ctx.safeArea() : null;
    const area = sa ? { x: Math.max(sa.x, c.width * (1 - fit) / 2), y: Math.max(sa.y, c.height * (1 - fit) / 2) } : { x: c.width * (1 - fit) / 2, y: c.height * (1 - fit) / 2 };
    area.w = sa ? Math.min(sa.x + sa.w, c.width * (1 + fit) / 2) - area.x : c.width * fit;
    area.h = sa ? Math.min(sa.y + sa.h, c.height * (1 + fit) / 2) - area.y : c.height * fit;
    const k = Math.min(area.w / Math.max(1, layout.w), area.h / Math.max(1, layout.h));
    // the type on screen: the layout was measured at typeSize, then scaled by k with the boxes
    const ts = typeSize * k;
    const tokens = doc.tokens ?? {};
    const colorOf = (name, fallback) => (tokens[name]?.type === 'color' ? `@${name}` : fallback);
    // lines and type that read on the background (`ink`, else `text`, else a colour that stands out), and
    // boxes the type reads on (`plate`, else the same search against the ink), where the host says it (plan C4)
    const ink = ctx.readableColor ? ctx.readableColor(['ink', 'text'], 4.5, '#1c1917') : colorOf('ink', '#1c1917');
    const plate = ctx.readableColor ? ctx.readableColor(['plate'], 4.5, '#f4f1ea', ink) : colorOf('plate', '#f4f1ea');
    const accent = colorOf('accent', '#2EC4B6');
    const enter = easeOf(tokens);
    // the route the highlight lifts: the chain of edges from a source into the node
    let lift = new Set();
    if (a.highlight) {
      // the highlighted node: by id or by its label
      const want = low(a.highlight);
      const hit = dia.nodes.find((n) => n.id === a.highlight) ?? dia.nodes.find((n) => low(n.label) === want);
      if (!hit) throw new Error(`highlight: "${a.highlight}" names no node (${dia.nodes.map((n) => n.id).join(', ')})`);
      a = { ...a, highlight: hit.id };
      const into = new Map(); // node → the edge that reaches it on the way to the highlight
      const seen = new Set([a.highlight]);
      const queue = [a.highlight];
      while (queue.length) {
        const y = queue.shift();
        for (const e of dia.edges) {
          if (e.to !== y) continue;
          if (!into.has(y)) into.set(y, e);
          if (!seen.has(e.from)) { seen.add(e.from); queue.push(e.from); }
        }
      }
      const isSource = (id) => !dia.edges.some((e) => e.to === id);
      const chain = [];
      const walk = (id) => {
        const e = into.get(id);
        if (!e || chain.includes(e)) return;
        chain.push(e);
        if (!isSource(e.from)) walk(e.from);
      };
      walk(a.highlight);
      lift = new Set(chain.map((e) => `${e.from}>${e.to}`));
    }
    const dim = a.highlight && lift.size ? 0.35 : 1;
    const taken = new Set(Object.keys(doc.compositions?.[ctx.compId]?.layers ?? {}));
    const take = (base) => { let id = base, n = 1; while (taken.has(id)) { n++; id = `${base}-${n}`; } taken.add(id); return id; };
    const ox = area.x + (area.w - layout.w * k) / 2 + extra.left * k, oy = area.y + (area.h - layout.h * k) / 2 + extra.top * k;
    const world = (x, y) => [r2(ox + x * k), r2(oy + y * k)];
    const ops = [];
    const children = [];
    const layer = (id, value) => { ops.push({ op: 'add', path: `/compositions/${ctx.compId}/layers/${id}`, value }); children.push(id); return id; };
    // the groups behind, drawn on first
    for (const g of layout.groups) {
      layer(take(`dg-${g.id}`), {
        type: 'shape.rect', name: `group ${g.title}`, in: at,
        transform: { position: world(g.x + g.w / 2, g.y + g.h / 2), opacity: dim },
        props: { size: [r2(g.w * k), r2(g.h * k)], radius: Math.round(ts * 0.8), fill: plate, stroke: ink, strokeWidth: 1.5 },
      });
      if (g.title) layer(take(`dg-${g.id}-t`), {
        type: 'text', name: `group ${g.id} title`, in: at,
        transform: { position: world(g.x + typeSize * 0.8, g.y + typeSize * 0.5), opacity: dim },
        props: { text: g.title, size: Math.round(ts * 0.85), weight: 700, color: ink, baseline: 'top' },
      });
    }
    // a timeline's axis, drawn on first; a title above all; a matrix's axes along its grid (plan P9.2)
    if (layout.axis) layer(take('dx-axis'), {
      type: 'shape.path', name: 'timeline axis', in: at, transform: { position: [0, 0] },
      props: { path: { v: [world(layout.axis.x0, layout.axis.y), world(layout.axis.x1, layout.axis.y)], closed: false }, fill: null, stroke: ink, strokeWidth: r2(Math.max(2, ts * 0.12)), lineCap: 'round', trimStart: 0, trimEnd: { $k: [{ t: r2(at), v: 0, ease: enter }, { t: r2(at + 0.8), v: 1 }] } },
    });
    if (layout.title) layer(take('dx-title'), {
      type: 'text', name: 'diagram title', in: at,
      transform: { position: world((layout.w - extra.left) / 2, -extra.top / 2), opacity: { $k: [{ t: r2(at), v: 0 }, { t: r2(at + 0.3), v: 1 }] } },
      props: { text: layout.title, size: Math.round(ts * 1.25), weight: 700, align: 'center', color: ink, baseline: 'middle' },
    });
    if (layout.kind === 'matrix') {
      const gw = layout.w - extra.left, gh = layout.h - extra.top - extra.bottom;
      if (a.xAxis) layer(take('dx-across'), { type: 'text', name: 'matrix across', in: at, transform: { position: world(gw / 2, gh + extra.bottom * 0.6) }, props: { text: String(a.xAxis), size: Math.round(ts * 0.85), align: 'center', color: ink, baseline: 'middle' } });
      if (a.yAxis) layer(take('dx-down'), { type: 'text', name: 'matrix down', in: at, transform: { position: world(-extra.left * 0.6, gh / 2), rotation: -90 }, props: { text: String(a.yAxis), size: Math.round(ts * 0.85), align: 'center', color: ink, baseline: 'middle' } });
    }
    if (layout.kind === 'sequence') drawSequence(layout, { layer, take, world, k, ts, at, ink, plate, enter });
    // the edges under the boxes, drawn on between their ends' arrivals
    const rankOf = Object.fromEntries(layout.order.map((id, i) => [id, i]));
    const nodeAt = (id) => 0.35 + (rankOf[id] ?? 0) * 0.3;
    dia.edges.forEach((e, i) => {
      const route = layout.routes[i];
      const lifted = lift.has(`${e.from}>${e.to}`);
      const v = route.pts.map((p) => world(p.x, p.y));
      // a curved edge's tangents (plan P9.1): out of its start and into its end, the arrowhead straight
      const curved = route.curve ? { i: v.map((_, j) => (j === 1 ? [r2(route.curve.i.x * k), r2(route.curve.i.y * k)] : [0, 0])), o: v.map((_, j) => (j === 0 ? [r2(route.curve.o.x * k), r2(route.curve.o.y * k)] : [0, 0])) } : {};
      const t0 = at + nodeAt(e.from) + 0.12, t1 = Math.max(t0 + 0.25, at + nodeAt(e.to));
      layer(take(`de-${i}`), {
        type: 'shape.path', name: `edge ${e.from} to ${e.to}${e.label ? ` (${e.label})` : ''}`, in: at,
        transform: { position: [0, 0], opacity: lifted || !lift.size ? 1 : dim },
        props: {
          path: { v, ...curved, closed: false }, fill: null, stroke: lifted ? accent : ink,
          strokeWidth: r2(lifted ? Math.max(3, ts * 0.14) : e.kind === 'dashed' ? Math.max(1.5, ts * 0.06) : Math.max(2, ts * 0.09)),
          lineCap: 'round', lineJoin: 'round',
          trimStart: 0, trimEnd: { $k: [{ t: r2(t0), v: 0, ease: enter }, { t: r2(t1), v: 1 }] },
        },
      });
      if (e.label) layer(take(`dl-${i}`), {
        type: 'text', name: `edge ${e.from} to ${e.to} label`, in: at,
        transform: { position: world(route.mid.x, route.mid.y - typeSize * 0.75), opacity: lifted || !lift.size ? 1 : dim },
        props: { text: e.label, size: Math.round(ts * 0.8), align: 'center', color: ink },
      });
    });
    // the boxes and their labels, in reading order with an uneven stagger
    layout.order.forEach((id, i) => {
      const n = layout.placed[id];
      const t = at + 0.15 + JITTER[i % JITTER.length] * 0.09 * i;
      const onRoute = !lift.size || [...lift].some((key) => key.split('>')[0] === id || key.split('>')[1] === id);
      const appear = { position: world(n.cx, n.cy), scale: { $k: [{ t: r2(t), v: [0.85, 0.85], ease: enter }, { t: r2(t + 0.3), v: [1, 1] }] }, opacity: onRoute ? 1 : dim };
      layer(take(`dn-${id}`), { ...boxLayer(n, k, ts, plate, ink), name: `box ${n.label}`, in: at, transform: appear });
      // a cylinder's front rim, drawn over its body
      if (n.shape === 'cylinder') layer(take(`dn-${id}-rim`), { ...cylinderRim(n, k, ts, ink), name: `box ${n.label} rim`, in: at, transform: appear });
      // its icon beside the label, the label moved over to make room (plan P9.1)
      const room = n.icon ? typeSize * 1.6 : 0;
      if (n.icon) {
        const iconSize = ts * 1.15, [ix, iy] = world(n.cx - (n.w - room) / 2 + typeSize * 0.3, n.cy);
        ICONS[n.icon].forEach((c, j) => layer(take(`dn-${id}-i${j}`), {
          type: 'shape.path', name: `icon ${n.icon} ${n.label}`, in: at,
          transform: { position: [r2(ix - iconSize / 2), r2(iy - iconSize / 2)], opacity: { $k: [{ t: r2(t + 0.05), v: 0 }, { t: r2(t + 0.25), v: onRoute ? 1 : dim }] } },
          props: { path: scaledPath(c, iconSize / 24), fill: null, stroke: ink, strokeWidth: r2(Math.max(1.2, iconSize / 12)), lineCap: 'round', lineJoin: 'round' },
        }));
      }
      // the block of lines centred in its box: the capitals of the first line to the baseline of the last (plan C4)
      // a cylinder's label sits in its body, under the rim of its top
      const size = Math.round(ts), [lx, ly] = world(n.cx + room / 2, n.cy + (n.shape === 'cylinder' ? typeSize * 0.35 : n.labelDy ?? 0));
      const first = r2(ly + CAP * size - (n.lines.length - 1) * LINE * size / 2);
      layer(take(`dt-${id}`), {
        type: 'text', name: `label ${n.label}`, in: at,
        transform: { position: [lx, first], opacity: { $k: [{ t: r2(t + 0.05), v: 0 }, { t: r2(t + 0.25), v: onRoute ? 1 : dim }] } },
        props: { text: n.lines.join('\n'), size, lineHeight: LINE, weight: 600, align: 'center', color: ink },
      });
    });
    const gid = take('diagram');
    ops.push({ op: 'add', path: `/compositions/${ctx.compId}/layers/${gid}`, value: { type: 'group', name: a.highlight ? `diagram (${a.highlight})` : 'diagram', transform: { position: [0, 0] }, children } });
    ops.push({ op: 'add', path: `/compositions/${ctx.compId}/order/-`, value: gid });
    return {
      ops, label: 'Diagram',
      text: layout.kind === 'sequence' ? `A sequence of ${dia.messages.length} messages between ${dia.nodes.length} participants at ${Math.round(k * 100)} %, each message drawn on in turn from ${r2(at + SEQ_START)} s, ${SEQ_STEP} s apart; every box, lifeline, message and label is its own layer of the group "${gid}".` : `A ${layout.kind} diagram of ${dia.nodes.length} boxes and ${dia.edges.length} edges, laid ${layout.direction} at ${Math.round(k * 100)} %${a.highlight && lift.size ? `, the route into "${a.highlight}" lifted in the accent` : ''}. It reveals in reading order from ${r2(at)} s; every box, label and edge is its own layer of the group "${gid}" — move one, rewrite a label, retime a trim.`,
    };
  },
};

// a sequence's messages start once its participants are up, one every SEQ_STEP seconds
const SEQ_START = 0.9, SEQ_STEP = 0.45;
const SEQ_HEADS = { triangle: 'triangle', open: 'open', cross: 'bar', none: 'none' };

/** a sequence drawn (plan P9.3): lifelines down from the participants, then each message in turn, its label with it */
function drawSequence(layout, { layer, take, world, k, ts, at, ink, plate, enter }) {
  const line = r2(Math.max(1.5, ts * 0.08)), fade = (t, v = 1) => ({ $k: [{ t: r2(t), v: 0 }, { t: r2(t + 0.25), v }] });
  const msgAt = (i) => at + SEQ_START + i * SEQ_STEP;
  // the frames behind everything, each up when its first message comes; its kind and label in its corner
  for (const b of layout.blocks) {
    const first = layout.messages.findIndex((m) => m.y >= b.y);
    const t = msgAt(Math.max(0, first)) - 0.15;
    layer(take(`dq-block-${b.kind}`), { type: 'shape.rect', name: `${b.kind} ${b.label}`.trim(), in: at, transform: { position: world(b.x + b.w / 2, b.y + b.h / 2), opacity: fade(t) }, props: { size: [r2(b.w * k), r2(b.h * k)], radius: Math.round(ts * 0.3), fill: null, stroke: ink, strokeWidth: line } });
    layer(take(`dq-block-${b.kind}-t`), { type: 'text', name: `${b.kind} title`, in: at, transform: { position: world(b.x + ts / k * 0.5, b.y + ts / k * 0.45), opacity: fade(t) }, props: { text: b.label ? `${b.kind} · ${b.label}` : b.kind, size: Math.round(ts * 0.75), weight: 700, color: ink, baseline: 'top' } });
    for (const sp of b.splits) {
      layer(take(`dq-split`), { type: 'shape.path', name: `${b.kind} split`, in: at, transform: { position: [0, 0], opacity: fade(t) }, props: { path: { v: [world(b.x, sp.y), world(b.x + b.w, sp.y)], closed: false }, fill: null, stroke: ink, strokeWidth: line, dash: r2(ts * 0.4), dashGap: r2(ts * 0.3) } });
      if (sp.label) layer(take(`dq-split-t`), { type: 'text', name: `${b.kind} split title`, in: at, transform: { position: world(b.x + ts / k * 0.5, sp.y + ts / k * 0.3), opacity: fade(t) }, props: { text: `[${sp.label}]`, size: Math.round(ts * 0.75), color: ink, baseline: 'top' } });
    }
  }
  // each participant's lifeline, dashed, drawn down once the boxes are up
  for (const l of layout.lifelines) layer(take(`dq-life-${l.id}`), {
    type: 'shape.path', name: `lifeline ${l.id}`, in: at, transform: { position: [0, 0] },
    props: { path: { v: [world(l.x, l.y0), world(l.x, l.y1)], closed: false }, fill: null, stroke: ink, strokeWidth: line, dash: r2(ts * 0.35), dashGap: r2(ts * 0.25), trimStart: 0, trimEnd: { $k: [{ t: r2(at + 0.3), v: 0, ease: enter }, { t: r2(at + SEQ_START), v: 1 }] } },
  });
  // the messages in the text's order: the arrow drawn from its sender to its receiver, the label with it
  layout.messages.forEach((m, i) => {
    const t = msgAt(i), loopW = ts / k * 2, loopH = ts / k * 1.2;
    const v = m.self ? [world(m.x0, m.y), world(m.x0 + loopW, m.y), world(m.x0 + loopW, m.y + loopH), world(m.x0, m.y + loopH)] : [world(m.x0, m.y), world(m.x1, m.y)];
    layer(take(`dq-msg-${i + 1}`), {
      type: 'shape.path', name: `message ${m.n} ${m.from} to ${m.to}`, in: at, transform: { position: [0, 0] },
      props: {
        path: { v, closed: false }, fill: null, stroke: ink, strokeWidth: r2(Math.max(2, ts * 0.09)), lineCap: 'round', lineJoin: 'round',
        endHead: m.dotted ? 'none' : SEQ_HEADS[m.head] ?? 'none', headSize: r2(ts * 0.6), ...(m.dotted ? { dash: r2(ts * 0.3), dashGap: r2(ts * 0.25) } : {}),
        trimStart: 0, trimEnd: { $k: [{ t: r2(t), v: 0, ease: enter }, { t: r2(t + SEQ_STEP * 0.8), v: 1 }] },
      },
    });
    // a dotted message's head drawn whole on its own, so the dashes leave it be; it lands as the line arrives
    if (m.dotted && m.head !== 'none') {
      const [ex, ey] = v[v.length - 1], [px, py] = v[v.length - 2], d = Math.hypot(ex - px, ey - py) || 1;
      layer(take(`dq-msg-${i + 1}-head`), {
        type: 'shape.path', name: `message ${m.n} head`, in: at,
        transform: { position: [0, 0], opacity: { $k: [{ t: r2(t + SEQ_STEP * 0.5), v: 0 }, { t: r2(t + SEQ_STEP * 0.7), v: 1 }] } },
        props: { path: { v: [[r2(ex - (ex - px) / d), r2(ey - (ey - py) / d)], [ex, ey]], closed: false }, fill: null, stroke: ink, strokeWidth: r2(Math.max(2, ts * 0.09)), lineCap: 'round', lineJoin: 'round', endHead: SEQ_HEADS[m.head], headSize: r2(ts * 0.6) },
      });
    }
    const text = layout.autonumber ? `${m.n}. ${m.label}` : m.label;
    if (text) layer(take(`dq-msg-${i + 1}-t`), {
      type: 'text', name: `message ${m.n} label`, in: at,
      transform: { position: m.self ? world(m.x0 + loopW + ts / k * 0.4, m.y + loopH / 2) : world((m.x0 + m.x1) / 2, m.y - ts / k * 0.45), opacity: fade(t + 0.1) },
      props: { text, size: Math.round(ts * 0.8), align: m.self ? 'left' : 'center', color: ink, baseline: m.self ? 'middle' : 'bottom' },
    });
  });
  // the notes, each when the message before it is in
  for (const n of layout.notes) {
    const t = msgAt(n.at) - 0.1;
    layer(take('dq-note'), { type: 'shape.rect', name: `note ${n.label}`, in: at, transform: { position: world(n.cx, n.cy), opacity: fade(t) }, props: { size: [r2(n.w * k), r2(n.h * k)], radius: Math.round(ts * 0.2), fill: plate, stroke: ink, strokeWidth: line } });
    layer(take('dq-note-t'), { type: 'text', name: `note ${n.label} label`, in: at, transform: { position: world(n.cx, n.cy), opacity: fade(t) }, props: { text: n.label, size: Math.round(ts * 0.8), align: 'center', color: ink, baseline: 'middle' } });
  }
}

// ── the check ────────────────────────────────────────────────
const diagramCheck = {
  name: 'diagram-legibility', title: 'Diagram legibility',
  description: 'a label overflowing its box or under its type size, an edge crossing a label, and more boxes than the format holds at once are a diagram nobody reads',
  texts: ['{name}: {n} boxes is a lot for this format'],
  run(ctx) {
    const out = [];
    const seen = new Set();
    const crosses = (pts, rect) => {
      for (let k = 1; k < pts.length; k++) {
        const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
        for (let s = 0; s <= 8; s++) {
          const x = x0 + ((x1 - x0) * s) / 8, y = y0 + ((y1 - y0) * s) / 8;
          if (x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1) return true;
        }
      }
      return false;
    };
    for (const sample of ctx.samples) {
      const byId = new Map(sample.layers.map((l) => [l.id, l]));
      for (const dia of sample.layers) {
        if (dia.node.type !== 'group' || !dia.layer.name?.startsWith('diagram') || seen.has(dia.id)) continue;
        seen.add(dia.id);
        const children = (dia.layer.children ?? []).map((id) => byId.get(id)).filter(Boolean);
        const boxes = children.filter((l) => l.layer.name?.startsWith('box ') && !l.layer.name.endsWith(' rim'));
        const texts = children.filter((l) => l.node.type === 'text' && l.layer.name?.startsWith('label '));
        const edges = children.filter((l) => l.node.type === 'shape.path' && l.layer.name?.startsWith('edge '));
        const cap = ctx.comp.width >= ctx.comp.height ? 12 : 8;
        if (boxes.length > cap) out.push({ check: 'diagram-legibility', severity: 'warning', message: `${dia.layer.name}: ${boxes.length} boxes is a lot for this format — split the diagram or highlight one route at a time`, layers: [dia.id] });
        const minType = ctx.comp.height * 0.02;
        for (const t of texts) {
          const size = t.props.size ?? 0;
          if (size > 0 && size < minType) out.push({ check: 'diagram-legibility', severity: 'warning', message: `${dia.layer.name}: "${String(t.props.text).slice(0, 24)}" is set at ${Math.round(size)} px — under ${Math.round(minType)} px nobody reads it on a phone`, layers: [t.id] });
          // the label against its own box, found by its name (the label's lines are centred on the box, not its origin)
          const box = boxes.find((b) => b.layer.name === `box ${t.layer.name.slice(6)}`) ?? boxes.find((b) => Math.abs((b.transform?.position?.[0] ?? 0) - (t.transform?.position?.[0] ?? 0)) < 2 && Math.abs((b.transform?.position?.[1] ?? 0) - (t.transform?.position?.[1] ?? 0)) < (b.props.size?.[1] ?? 0) / 2);
          if (box) {
            const text = String(t.props.text ?? '');
            const w = Math.max(...text.split('\n').map((l) => l.length), 4) * size * 0.62;
            if (w > box.props.size[0] * 1.02) out.push({ check: 'diagram-legibility', severity: 'warning', message: `${dia.layer.name}: the label "${text.slice(0, 24)}" overflows its box — shorten it or widen the box`, layers: [t.id] });
          }
        }
        for (const e of edges) {
          if ((e.transform?.opacity ?? 1) < 0.5) continue;
          const pts = (e.props.path?.v ?? []).map((q) => q);
          for (const t of texts) {
            const size = t.props.size ?? 22, text = String(t.props.text ?? '');
            const w = Math.max(...text.split('\n').map((l) => l.length), 4) * size * 0.62;
            const lines = text.split('\n').length;
            const rect = { x0: t.transform.position[0] - w / 2, x1: t.transform.position[0] + w / 2, y0: t.transform.position[1] - (lines * size * 1.25) / 2, y1: t.transform.position[1] + (lines * size * 1.25) / 2 };
            if (crosses(pts, rect)) { out.push({ check: 'diagram-legibility', severity: 'info', message: `${dia.layer.name}: an edge crosses the label "${text.slice(0, 24)}" — route it off the boxes or move the label`, layers: [e.id, t.id] }); break; }
          }
        }
      }
    }
    return out;
  },
};

export const meta = { id: 'tramme/diagram', name: 'diagram', version: '1.1.0', description: 'Flows, architectures, cycles and trees from flowchart text, laid out layered, ring or hub, drawn as editable boxes and self-drawing edges', api: 1 };
export const tools = [diagramTool];
export const checks = [diagramCheck];
export const messages = {
  fr: {
    "Kind": "Type", "Across": "En largeur", "Down": "En hauteur",
    "auto (read from the text and its graph), flow, org (an organisation chart), tree, cycle, matrix (a grid), pyramid (levels from the top) or timeline (Mermaid timeline text)": "auto (lu dans le texte et son graphe), flux, organigramme, arbre, cycle, matrice (une grille), pyramide (des niveaux depuis le sommet) ou frise (texte timeline de Mermaid)",
    "a matrix: what its columns go from and to (\"Effort: low → high\")": "une matrice : ce que ses colonnes vont de et à (« Effort : faible → fort »)",
    "a matrix: what its rows go from and to": "une matrice : ce que ses lignes vont de et à",
    "Edges": "Liens", "elbow (by default), curved or straight": "coudés (par défaut), courbes ou droits",
    "Text": "Texte",
    "an indented list (a tree), a Mermaid timeline or sequenceDiagram, or \"flowchart\\nA[Build] --> B(Test)\\nB -->|ok| C[Ship]\" with Mermaid's shapes (A((circle)), B{diamond}, C[(database)], D([stadium]), E{{hexagon}}) and icons (F[icon:server API]), or the same as JSON { nodes, edges, groups }; leave the direction out and the format picks it (left to right in 16:9, top to bottom in 9:16), write LR, TB, RL or BT only to force one": "une liste indentée (un arbre), une frise (timeline) ou une séquence (sequenceDiagram) de Mermaid, ou « flowchart\\nA[Build] --> B(Test)\\nB -->|ok| C[Ship] » avec les formes de Mermaid (A((cercle)), B{losange}, C[(base)], D([stade]), E{{hexagone}}) et des icônes (F[icon:server API]), ou la même chose en JSON { nodes, edges, groups } ; sans direction, le format la choisit (de gauche à droite en 16:9, de haut en bas en 9:16), écrivez LR, TB, RL ou BT seulement pour en imposer une",
    "Highlight": "Mettre en avant",
    "a node id: the rest dims and one route through the graph lifts in the accent": "l’id d’un nœud : le reste s’estompe et un chemin du graphe ressort à l’accent",
    "Start (s)": "Début (s)",
    "Fit": "Emprise",
    "the fraction of the frame the diagram spans (0.8 by default)": "la part du cadre que le diagramme occupe (0,8 par défaut)",
    "Type size (px)": "Corps (px)",
    'Diagram': 'Diagramme',
    'a flow, architecture, cycle, tree, timeline or sequence written as flowchart text (a Mermaid subset) or JSON, laid out layered, ring or hub, and built as editable boxes, labels and edges that draw themselves in reading order; one route can be highlighted': 'un flux, une architecture, un cycle, un arbre, une frise ou une séquence écrit en texte flowchart (un sous-ensemble de Mermaid) ou JSON, disposé en couches, anneau ou étoile, et construit en boîtes, libellés et arêtes éditables qui se tracent dans l\'ordre de lecture ; une route peut être mise en avant',
    'Diagram legibility': 'Lisibilité d\'un diagramme',
    'a label overflowing its box or under its type size, an edge crossing a label, and more boxes than the format holds at once are a diagram nobody reads': 'un libellé qui déborde de sa boîte ou trop petit, une arête qui coupe un libellé, et plus de boîtes que le format n\'en tient font un diagramme que personne ne lit',
  },
};
