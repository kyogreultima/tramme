import { describe, expect, it } from 'vitest';
import { guidesOf, joinSystem, STARTS, startingPoints, systemParts, systemPrompt } from '../src/index.ts';

const REF = '# Reference\n\nThe document format.\n\nMore of the reference.';

describe('the system prompt in cache order', () => {
  it('the fixed part holds no project', () => {
    const { fixed, variable } = systemParts(REF, 'BRIEF', ['plug: x']);
    expect(fixed).toContain(REF);
    expect(fixed).not.toContain('BRIEF');
    expect(fixed).not.toContain('plug: x');
    expect(variable).toContain('BRIEF');
    expect(variable).toContain('plug: x');
  });

  it('the fixed part is the same for every project', () => {
    expect(systemParts(REF).fixed).toBe(systemParts(REF, 'BRIEF', ['plug: x']).fixed);
    expect(systemParts(REF).variable).toBe('');
  });

  it('keeps the guides split out and the reference before project context', () => {
    const p = systemPrompt(REF, 'BRIEF', ['plug: x']);
    // the guides left the prompt for read_guide, and an index of them came in
    expect(guidesOf(REF).length).toBeGreaterThan(0);
    expect(p).toContain('Guides:');
    expect(p).toContain('Rules:');
    expect(p.indexOf(REF)).toBeLessThan(p.indexOf('BRIEF'));
    expect(p.indexOf(REF)).toBeLessThan(p.indexOf('plug: x'));
  });

  it('joins the two parts, and is the fixed part alone without a project', () => {
    const parts = systemParts(REF, 'BRIEF');
    expect(joinSystem(parts)).toBe(`${parts.fixed}\n\n${parts.variable}`);
    expect(systemPrompt(REF)).toBe(systemParts(REF).fixed);
    expect(systemPrompt(REF, 'BRIEF')).toBe(joinSystem(parts));
  });
});

it('has the assistant measure and correct footage before applying a look', () => {
  const { fixed } = systemParts(REF);
  const grading = fixed.slice(fixed.indexOf('When grading footage,'), fixed.indexOf('Material:'));
  expect(grading).toMatch(/"grade-scopes"[\s\S]+Correct temperature and tint before adjusting exposure[\s\S]+"grade-look"[\s\S]+after/);
  expect(grading).toContain('When refining an existing grade, start with its active effects');
});

describe('the film plan in the prompt', () => {
  it('rides in the variable part, and leaves the fixed part to the cache', () => {
    const { fixed, variable } = systemParts(REF, undefined, [], [], 'PLAN TEXT');
    expect(variable).toContain('The film plan of the project (assets/film-plan.json)');
    expect(variable).toContain('PLAN TEXT');
    expect(fixed).not.toContain('PLAN TEXT');
    expect(fixed).toBe(systemParts(REF).fixed);
  });

  it('follows the brief, and is absent without a plan', () => {
    const { variable } = systemParts(REF, 'BRIEF', [], [], 'PLAN TEXT');
    expect(variable.indexOf('BRIEF')).toBeLessThan(variable.indexOf('PLAN TEXT'));
    expect(systemParts(REF, 'BRIEF').variable).not.toContain('film plan');
    expect(systemPrompt(REF, 'BRIEF', [], [], 'PLAN TEXT')).toBe(joinSystem(systemParts(REF, 'BRIEF', [], [], 'PLAN TEXT')));
  });
});

describe('the direction rules', () => {
  const { fixed } = systemParts(REF);
  const direction = fixed.slice(fixed.indexOf('Direction:'), fixed.indexOf('Whole films:'));

  it('sit before the rules of whole films and name moodboard exploration, reference extraction, plan, and target', () => {
    expect(fixed.indexOf('Direction:')).toBeGreaterThan(-1);
    expect(fixed.indexOf('Direction:')).toBeLessThan(fixed.indexOf('Whole films:'));
    for (const word of ['extract-moodboard', 'moodboard', 'film-plan', 'style-frames', 'target', 'use_tool "compare"']) expect(direction, word).toContain(word);
  });

  it('removes artificial kind-repetition and example caps, while keeping references and variety', () => {
    expect(direction).not.toContain('No kind twice in a row');
    expect(direction).not.toContain('third of the scenes at most');
    expect(guidesOf(REF).find((g) => g.name === 'sources')?.text).toContain('style-frames');
  });
});

describe('the depth and camera rules', () => {
  const { fixed } = systemParts(REF);
  const depth = fixed.slice(fixed.indexOf('Depth and camera:'), fixed.indexOf('Repetition:'));

  it('sit after the motion rules and empower bespoke webscene/shader UI and 3D over pre-built widget packs', () => {
    expect(fixed.indexOf('Depth and camera:')).toBeGreaterThan(fixed.indexOf('Motion:'));
    for (const word of ['rotationX', 'rotationY', 'pin', 'push-in', 'webscene', 'solid.3d', 'moodboard']) expect(depth, word).toContain(word);
    expect(depth).not.toContain('Never rectangles and texts drawn by hand');
  });
});

describe('the material rules', () => {
  const { fixed } = systemParts(REF);
  const material = fixed.slice(fixed.indexOf('Material:'), fixed.indexOf('Sound:') > fixed.indexOf('Material:') ? fixed.indexOf('Sound:') : fixed.indexOf('# Reference'));

  it('come after the pictures and name the object, the surface, the libraries, the credits and the yes', () => {
    expect(fixed.indexOf('Material:')).toBeGreaterThan(fixed.indexOf('Pictures:'));
    for (const word of ['object', 'surface', 'stock', 'credits', 'wordmark', "the user's yes", 'solid.3d']) expect(material, word).toContain(word);
  });

  it('leave the pictures to what is drawn from words', () => {
    const pictures = fixed.slice(fixed.indexOf('Pictures:'), fixed.indexOf('Material:'));
    expect(pictures).not.toContain('a texture, an illustration, a prop');
  });
});

describe('the packs\' entries in the prompt', () => {
  const LINE = 'ui.device (UI walkthrough): a phone, browser or window frame around an interface';

  it('ride in the fixed part, after the reference, and not in the variable one', () => {
    const { fixed, variable } = systemParts(REF, 'BRIEF', undefined, [LINE]);
    expect(fixed).toContain(LINE);
    expect(fixed).toContain("Entries of the editor's packs, by need");
    expect(fixed.indexOf(LINE)).toBeGreaterThan(fixed.indexOf(REF));
    expect(variable).not.toContain(LINE);
  });

  it('keep the fixed part the same for every project', () => {
    expect(systemParts(REF, 'ONE', ['plug: x'], [LINE]).fixed).toBe(systemParts(REF, 'TWO', undefined, [LINE]).fixed);
  });

  it('change nothing without packs', () => {
    expect(systemParts(REF, 'BRIEF', ['plug: x'], []).fixed).toBe(systemParts(REF, 'BRIEF', ['plug: x']).fixed);
    expect(systemParts(REF).fixed).not.toContain('Entries of the editor');
  });
});

describe('the finish rules', () => {
  const { fixed } = systemParts(REF);
  const finish = fixed.slice(fixed.indexOf('Finish:'), fixed.indexOf('Motion:'));

  it('empowers bespoke webscenes, shaders, and node plugins without discouraging walls', () => {
    expect(finish).toContain('list_nodes');
    expect(finish).toContain('webscenes');
    expect(finish).not.toContain('Write a plugin only when nothing fits');
  });

  it('say a warning is fixed or raised, never dismissed', () => {
    expect(finish).toContain('never dismissed');
    expect(finish).toContain('fix the cause once');
  });

  it('say how long the speaker may be alone on screen', () => {
    expect(finish).toContain('20 s');
  });

  it('say the plugins written are listed to the user for the library', () => {
    expect(finish).toContain('library');
  });
});

describe('the type rules', () => {
  const { fixed } = systemParts(REF);
  const type = fixed.slice(fixed.indexOf('Type:'), fixed.indexOf('Motion:'));

  it('sit before the motion rules and say never to leave the system font', () => {
    expect(fixed.indexOf('Type:')).toBeGreaterThan(fixed.indexOf('Finish:'));
    expect(fixed.indexOf('Type:')).toBeLessThan(fixed.indexOf('Motion:'));
    expect(type).toContain('never the system font');
  });

  it('say to look for a typeface, look at the specimen, and bring it in', () => {
    for (const word of ['typefaces', 'specimen', 'typeface-use']) expect(type, word).toContain(word);
  });

  it('say to pair a display face with a text face, and allow purposeful multi-type editorial roles', () => {
    expect(type).toContain('display face');
    expect(type).toContain('text face');
    expect(type).toContain('editorial role');
  });

  it('empowers full creative arsenal, webscene, synth, 60 fps, and look.whip', () => {
    const { fixed } = systemParts(REF);
    for (const word of ['webscene', 'look.whip', '60 fps', 'OfflineAudioContext', 'seededRandom']) expect(fixed, word).toContain(word);
    expect(fixed).not.toContain('never write a hit, a click or a whoosh as code');
  });
});

describe('the finish rules', () => {
  it('hold the critic, the takes, the rounds and the three things', () => {
    const { fixed } = systemParts(REF);
    const finish = fixed.slice(fixed.indexOf('Finish:'), fixed.indexOf('Type:'));
    for (const word of ['critique', 'three things', 'scene-takes', 'rounds']) expect(finish, word).toContain(word);
  });
});

describe('the scene-by-scene rules', () => {
  it('sit in the whole films and name the end of a scene builder, the scenes built apart, the brief of each scene and the assembly', () => {
    const { fixed } = systemParts(REF);
    const films = fixed.slice(fixed.indexOf('Whole films:'), fixed.indexOf('Dressing a video'));
    for (const word of ['scene-done', 'built apart', 'brief of each scene', 'assemble']) expect(films, word).toContain(word);
  });
});

describe('the references in the direction rules', () => {
  it('say to read the craft before directing, never to copy an entry, and to keep a liked film with its reasons', () => {
    const { fixed } = systemParts(REF);
    const direction = fixed.slice(fixed.indexOf('Direction:'), fixed.indexOf('Whole films:'));
    for (const word of ['references', 'never copy', 'reference-keep']) expect(direction, word).toContain(word);
  });
});

describe('the starting points of a film', () => {
  it('are drawn by the project: the same project the same draw, three distinct angles of the pool', () => {
    const a = startingPoints('project-a');
    expect(a).toEqual(startingPoints('project-a'));
    expect(new Set(a).size).toBe(3);
    for (const x of a) expect(STARTS).toContain(x);
  });

  it('differ from one project to the next', () => {
    const draws = Array.from({ length: 40 }, (_, i) => startingPoints(`bench-fintech-launch-${i}`).join('|'));
    expect(new Set(draws).size).toBeGreaterThan(35);
    // every angle of the pool can come up
    const seen = new Set(Array.from({ length: 400 }, (_, i) => startingPoints(`p${i}`)).flat());
    expect(seen.size).toBe(STARTS.length);
  });

  it('ride in the variable part until the project has a plan', () => {
    const starts = startingPoints('project-a');
    const before = systemParts(REF, 'BRIEF', [], [], undefined, [], starts);
    expect(before.variable).toContain('Starting points drawn for this project');
    for (const x of starts) expect(before.variable).toContain(x);
    expect(before.fixed).toBe(systemParts(REF).fixed);
    expect(systemParts(REF, 'BRIEF', [], [], 'PLAN TEXT', [], starts).variable).not.toContain('Starting points');
  });

  it('rides moodboard in the variable part without changing fixed cache', () => {
    const { fixed, variable } = systemParts(REF, 'BRIEF', [], [], 'PLAN', [], [], 'MOODBOARD TEXT');
    expect(variable).toContain('assets/moodboard.json');
    expect(variable).toContain('MOODBOARD TEXT');
    expect(fixed).not.toContain('MOODBOARD TEXT');
    expect(fixed).toBe(systemParts(REF).fixed);
  });
});
