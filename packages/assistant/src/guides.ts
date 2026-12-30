// The guides: the parts of the assistant's knowledge only some work needs (a
// video where someone speaks, writing a node plugin, shorts, stock libraries…).
// They leave the system prompt, which every request of every turn reads again,
// and are read once, when the work needs them (the read_guide tool). The prompt
// keeps a line per guide saying when to read it. The texts stay where they are
// written (docs/document.md, the instructions): a guide is one of their parts.

export interface Guide {
  name: string;
  /** when to read it, as the prompt's index says */
  line: string;
  text: string;
}

interface Part { name: string; line: string }

/** the sections of the reference (docs/document.md, by their "## " heading) read on demand */
const REFERENCE_GUIDES: Record<string, Part> = {
  'Node plugins': { name: 'node-plugins', line: 'before writing a node plugin (write_file in plugins/): its module, schema, drawing, tools and what a tool\'s context offers' },
  'Typefaces': { name: 'typefaces', line: 'the font assets the typefaces tools bring in, and their records' },
  'Film plan and style frames': { name: 'film-plan', line: 'the film plan\'s file, its kinds of picture and the style frames, before writing a plan' },
  'Surfaces': { name: 'surfaces', line: 'the surfaces under and over a scene (paper, gradients, grain, glows): their presets' },
  'The charter and the moments': { name: 'speaking', line: '' },
  'Stock': { name: 'stock', line: 'free libraries and credits; music and sound tools; pieces kept for other projects' },
  'Tilts, the corner pin and the push-in': { name: 'tilts', line: 'layers turned in perspective, a picture pinned on four corners, the push-in' },
  'Interface pieces, finance charts and the comparison': { name: 'interface', line: 'interface pieces (device frames, cards, tables), finance charts, covers, titles, marks, the style-frame comparison' },
  'The critic and the takes': { name: 'critic', line: 'the review by the critic and the takes of a scene' },
  'Watching as a viewer': { name: 'critic', line: '' },
  'Scene by scene': { name: 'scenes', line: 'a long film built scene by scene, each apart' },
  'Scene builders': { name: 'builders', line: 'before the first scene builder (assets/builds/*.js, build_scene): the kit, what it owns, an example' },
  'The library of references': { name: 'references', line: 'the library of the craft\'s references and the films kept' },
  'Start from a reference': { name: 'remake', line: 'a video made the same way as a reference the user gives (/remake): its reading, the outline, the plan that follows it and the checks' },
  'Moodboard and creative exploration': { name: 'moodboard', line: 'before directing a new film or reading visual references: extract-moodboard (from images/videos) and moodboard (explore 2-3 directions and validate with the user before building)' },
  'Dressing a speaker, tool by tool': { name: 'speaking', line: '' },
  'Sound and music tools': { name: 'stock', line: '' },
  'Covers, titles and marks': { name: 'interface', line: '' },
  'Kept pieces and pictures': { name: 'stock', line: '' },
  'Web scenes': { name: 'webscene', line: 'before writing a web scene (write_scene, edit_scene, check_scene): Canvas2D/WebGL2/GLSL scenes, Studio Kit helpers from /vendor/scene-runtime.js, and editable parameters' },
};

/** the subsections of the reference (by their "### " heading) read on demand; one whose name a guide has already joins it */
const SUBSECTION_GUIDES: Record<string, Part> = {
  'Event lists': { name: 'events', line: '' },
  'Sequences': { name: 'sequences', line: 'a film put together from clips: a sequence composition, its tracks, clips and edits' },
  'Editing a sequence': { name: 'sequences', line: '' },
  'Tracks': { name: 'tracking', line: 'where something filmed is over time: the track tool\'s file and what reads it' },
};

/** the chapters of the instructions (by the start of their first line) read on demand */
const INSTRUCTION_GUIDES: Record<string, Part> = {
  'Dressing a video where someone speaks:': { name: 'speaking', line: 'a video where someone speaks: cuts, fillers, captions, the charter, the moments, inserts on the words, titles, cut-outs, tracking' },
  'A story that keeps score': { name: 'events', line: 'a story that keeps score (money, points): the event list, its file, counters, tags, receipts and events() in expressions' },
  'Clips:': { name: 'clips', line: 'a clip made from words or from a still (generate-video)' },
  'Hydracept:': { name: 'hydracept', line: 'pictures, clips, sounds and voices made through Hydracept' },
  'Sources:': { name: 'sources', line: 'a project holding the video\'s material (documents, pictures, footage, sounds): read it all, the brief, the directions' },
  'Shorts:': { name: 'shorts', line: 'a long video cut into shorts' },
};

/** the guide the editor writes itself from its table of commands (plan K18): each command with its key, in the user's language */
export const EDITOR_KEYS: Guide = { name: 'editor-keys', line: 'the editor\'s commands and their keys, to tell the user where a command is or which key does it', text: '' };

/**
 * The instructions and the reference cut in two: what every request reads,
 * with an index of the guides at its end, and the guides themselves.
 */
export function splitGuides(instructions: string, reference: string): { core: string; guides: Guide[] } {
  const guides: Guide[] = [];
  const kept = instructions.split('\n\n').filter((block) => {
    const part = Object.entries(INSTRUCTION_GUIDES).find(([start]) => block.startsWith(start))?.[1];
    if (part) guides.push({ ...part, text: block });
    return !part;
  });
  /** a part taken out: a guide of its own, or added to the one of its name */
  const take = (part: Part, text: string) => {
    const same = guides.find((g) => g.name === part.name);
    if (same) same.text = `${same.text}\n\n${text}`;
    else guides.push({ ...part, text });
  };
  const sections = reference.split(/\n(?=## )/);
  const refKept = sections.filter((section) => {
    const heading = /^## (.+)/.exec(section)?.[1]?.trim();
    const part = heading ? REFERENCE_GUIDES[heading] : undefined;
    if (part) take(part, section.trim());
    return !part;
  }).map((section) => section.split(/\n(?=### )/).filter((sub) => {
    const heading = /^### (.+)/.exec(sub)?.[1]?.trim();
    const part = heading ? SUBSECTION_GUIDES[heading] : undefined;
    if (part) take(part, sub.trim());
    return !part;
  }).join('\n'));
  guides.push({ ...EDITOR_KEYS });
  const index = `Guides: read one (read_guide with its name) before the work it covers, once in a conversation; the rules above stand without them.\n${guides.map((g) => `- ${g.name}: ${g.line}`).join('\n')}`;
  return { core: `${kept.join('\n\n')}\n\n${refKept.join('\n').trim()}\n\n${index}`, guides };
}
