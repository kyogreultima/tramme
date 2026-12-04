// Starting points for a film's directions. A model given the same brief twice
// writes the same film twice: its most likely idea, its most likely palette.
// Each project draws a few angles on its subject from this pool (the draw is
// the project's, so it holds across its turns and stays in the cache), and the
// directions start from them. They are ways in, never a look or a format: the
// assistant replaces one that does not suit the subject.

/** angles on a subject, each a way in that any brief can take or leave */
export const STARTS: readonly string[] = [
  'one object followed from scene to scene, changing its role as the story moves',
  'the subject at the scale of a hand: its material, its texture, up close',
  'a world of paper, card and cut-outs',
  'the figures made physical: stacks, weights, distances, volumes',
  'one continuous camera move through a single space',
  'the words are the picture: type that does what it says',
  'seen from above: a map, a plan, a floor',
  'the same frame twice, before and after',
  'a day of the person it serves, hour by hour',
  'light and shadow carry the story',
  'a handwritten note, a letter, a margin',
  'an archive: specimens labelled and compared',
  'weather and seasons as the figure of change',
  'a recipe: what goes in, the steps, what comes out',
  'a machine at work: what it takes in, what it turns out',
  'a dialogue between the thing and the one who uses it',
  'the problem first, enlarged until it is absurd',
  'one colour against everything else: the subject alone has it',
  'growth: a seed, roots, a branch, a canopy',
  'built floor by floor, like a building going up',
  'a miniature world, a model on a table',
  'the rhythm made visible: beats, waves, an instrument',
  'a journey: the departure, the road, the arrival',
  'a collection of many alike, one of them different',
  'a manual: flat, exact diagrams of how it works',
  'each scene a poster of a single idea',
  'an experiment: the question, the test, the result',
  'a stage: a light, a performer, an audience',
  'liquids: pouring, filling, levels rising',
  'a board game: the pieces, the moves, the winning move',
  'the contrast of slow and fast',
  'the inside of the thing: a cross-section, an exploded view',
  'one sentence written across the whole film, a few words a scene',
  'hands and faces: the people it is for',
  'pure geometry: circles, lines and grids that rearrange',
  'everyday objects on one table, rearranged',
  'the street: signs, windows, the public space',
  'the years that led here, then today',
  'a workshop: tools, made by hand',
  'a puzzle coming together piece by piece',
  'the absence: the world without it, then with it',
  'one number that grows through the film',
  'a reflection: the viewer sees themselves in it',
  'a race: who gets there first',
  'threads and fabric: woven, folded, knotted',
  'snapshots: an album of moments',
  'a chart drawn by hand as it is told',
  'one small thing in a large empty frame',
];

/** a 32-bit hash of the seed (FNV-1a) */
function hash(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** n distinct starting points drawn for a seed (the project's id): the same seed, the same draw */
export function startingPoints(seed: string, n = 3): string[] {
  let s = hash(seed) || 1;
  const pool = [...STARTS], out: string[] = [];
  while (out.length < Math.min(n, pool.length)) {
    // xorshift32: a small, even generator, enough for a draw
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    out.push(pool.splice(s % pool.length, 1)[0]);
  }
  return out;
}
