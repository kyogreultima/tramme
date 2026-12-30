// The assistant on a small model (plan R11): a model of 7 to 30 billion parameters, often local, reads a fraction
// of the instructions a large one does, does better with a few tools than with all of them, and writes tool calls
// that need mending. Short instructions, a reduced set of tools, and the mending of its calls.

/** the tools a small model is given: read the document, find a node, propose a change, look at one frame */
export const SMALL_TOOLS = ['get_document', 'list_nodes', 'propose_changes', 'discard_proposal', 'render_still', 'evaluate'];

/** the instructions a small model reads instead of the whole prompt (a few thousand characters) */
export const SMALL_INSTRUCTIONS = `You edit a Tramme video project for the user. The project is a JSON document (schema tramme/1): compositions, each with width, height, fps, duration (s), a background, layers (by id) and an order (bottom to top).
A layer has a type (a node: text, shape.rect, shape.ellipse, image, video, audio, group, comp…), optional in and out (s), a transform (position [x, y] in pixels from the top left, scale, rotation in degrees, opacity 0 to 1, anchor) and props (a text's text, size, color; a shape's size [w, h] and fill).
A value can be animated with keyframes: { "$k": [{ "t": 0, "v": 0 }, { "t": 1, "v": 1, "ease": "out" }] }.

How to work:
1. Call get_document first to see the project as it is.
2. If you need a node you do not know, call list_nodes with a word ({ "query": "chart" }) and read its props.
3. Change the project with ONE call of propose_changes: { "label": "short sentence", "ops": [JSON Patch operations] }. Paths are JSON Pointers like "/compositions/main/layers/title/props/text". Add a layer with two ops: add it under /compositions/<id>/layers/<newId>, then add its id at the end of /compositions/<id>/order/-.
4. Keep ids short and new ones unique. Do not invent props: use the ones list_nodes gives.
5. When the user asks a question, answer it in one or two sentences; change nothing unless asked.
6. Answer in the user's language. Say in one sentence what you changed.

Every tool call must be valid JSON with double quotes. If a call is refused, read why and call again, fixed.`;

/** whether a model reads as small: its name says 30 billion parameters or fewer (7b, 14b, 32b is not), or the user says so */
export function smallModel(model: string, setting: 'auto' | 'on' | 'off' = 'auto'): boolean {
  if (setting !== 'auto') return setting === 'on';
  const m = /(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)b(?:[^a-z]|$)/i.exec(model.toLowerCase());
  return !!m && Number(m[1]) <= 30;
}
