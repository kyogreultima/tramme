# The Tramme document (`tramme/1`)

A project is a JSON file `*.tramme.json`. It is the source of truth: the editor, the AI and the renderer read and change this file, nothing else. The JSON schema is in `schema/tramme-1.schema.json`.

## Structure

```jsonc
{
  "schema": "tramme/1",
  "meta": { "title": "Title", "description": "…" },
  "tokens": { "ink": { "type": "color", "value": "#1C1917" }, "swift": { "type": "ease", "value": [0.16, 1, 0.3, 1] } },
  "assets": { "photo": { "type": "image", "src": "img/photo.png", "box": [40, 225, 990, 960] } },
  "plugins": ["myNodes"],
  "root": "main",
  "compositions": {
    "main": {
      "name": "Film", "width": 1080, "height": 1920, "fps": 30, "duration": 12,
      "background": "@ink",
      "motionBlur": { "samples": 8, "shutter": 0.5 },
      "markers": [{ "id": "m1", "t": 3, "label": "Title", "kind": "scene" }],
      "effects": [{ "id": "grain", "type": "look.grain", "props": { "amount": 0.02 } }],
      "layers": { "title": { "type": "text", "props": { "text": "Hello" } } },
      "order": ["title"]
    }
  }
}
```

- Editable collections (`tokens`, `assets`, `compositions`, `layers`) are maps keyed by id (letters, digits, `_`, `-`). A patch path therefore stays valid when other items are added or removed.
- A video or sound asset may be a sub-clip: `of` names the media (another asset of the same kind, that is not a sub-clip itself) and `range` is `[in, out]` in seconds of its file. It is a name for a range, not a file: it is never loaded, and a layer made from it plays the media from `in`, as long as the range.
- An asset may be kept in a `bin` (a name) and carry `tags` (lower case, no spaces) to find it by in the media panel; the engine ignores both.
- An asset may keep `hash`, the hash of its file's content written by the editor at import: importing the same file again (from the assets panel, as an attachment of the assistant, among the sources of a new project) gives back the asset that has it, and nothing is written twice.
- An asset a model made (a cut-out's mask, a depth map, a transcript, a track, an analysis) keeps `madeBy`, the models and versions that made it (`["u2net-human-seg@e6d4c49…", "yolos-tiny@main"]`). Choosing another model in the settings never changes it; its tool, run again, writes it anew.
- A composition's `markers` are `{ id, t, label?, kind?, duration?, color?, note? }`: `color` (`#RRGGBB`) and `note` are the editor's, the engine ignores them. A layer may keep its own `markers`, the same, their `t` counted from the layer's `in`, so they follow the clip.
- A layer may keep the editor's `color` (`#RRGGBB`, a band in the layer list and the timeline), `note` (text) and `shy` (a discreet layer the editor can hide from its lists); a track may keep a `color` too, and a `folder` (a name: tracks side by side with the same folder fold under one header in the editor). A render ignores them.
- A composition may keep `fitContent: true`: the editor then keeps its `duration` where its last layer ends (the latest `out`) after each change. A render ignores it.
- A composition may keep the editor's `guides` (`x` and `y`: the lines' places in pixels, `locked`) and `layoutGrid` (`columns`, `gutter`, `margin`, `step` in pixels); a render never draws them.
- Order lives in arrays: `order` (root stack) and `children` (groups), **from bottom to top**: the last id is drawn on top.
- Each layer appears exactly once in the tree.
- Time is in seconds (composition time), space in composition pixels, rotations in degrees (clockwise), scale as a factor (1 = 100%), opacity from 0 to 1.

## Layers

```jsonc
{
  "type": "shape.rect",          // node type from the registry
  "name": "Background",
  "in": 2, "out": 6,             // visible from in (included) to out (excluded); default: the whole composition
  "visible": false,              // hidden; can still be used as a clip
  "clip": "mask",                // id of a layer with an outline that clips this one (same parent)
  "blend": "multiply",           // normal multiply screen overlay darken lighten add
  "transform": { "anchor": [0, 0], "position": [540, 960], "scale": [1, 1], "rotation": 0, "opacity": 1 },
  "props": { "size": [1080, 1920], "fill": "@ink" },
  "children": []                 // groups only
}
```

Local matrix: `translate(position) · rotate(rotation) · scale(scale) · translate(-anchor)`. A group's children are drawn in the group's local space. Rectangles, ellipses and image frames are **centered on the layer's origin**; text has its origin on the baseline.

### Masks

A layer's `masks` cut what it draws, in order, before its effects: each is `{ id, enabled?, props }`, its props `path` (in the layer's own space, as a `shape.path` writes it, animatable), `mode` (`add`: shown inside; `subtract`: hidden inside; `intersect`: kept where the masks before it and this one meet), `feather` and `expansion` (px), `opacity` and `invert`.

```json
"masks": [{ "id": "window", "props": { "path": { "v": [[-300, -200], [300, -200], [300, 200], [-300, 200]], "closed": true }, "feather": 12 } }]
```

### Components

A composition that lists `params` is a component: each parameter has a `type` (a property type: `number`, `vec2`, `color`, `text`, `asset`…), the `targets` it lands on (addresses in the composition: `card.fill`, `title.transform.position`, `glow.effects.blur.radius`, `$comp.background`), and an optional `default`, `label`, `description` (`options` for an enum). A `comp` layer holding it is an instance: its `params` give a value per parameter (any form: fixed, keyframed, an expression, a link, read in the composition holding the instance), its `overrides` set any property of the component by its address, for this instance alone. A parameter the instance leaves out takes its default; without a default its targets keep their own values. Changing the component changes every instance, except what an instance sets.

```jsonc
"card": {
  "params": {
    "color": { "type": "color", "targets": ["plate.fill"], "default": "@paper" },
    "title": { "type": "text", "targets": ["label.text"] }
  }, …
},
// in another composition
"first": { "type": "comp", "props": { "comp": "card" }, "params": { "title": "Hello", "color": "@accent" }, "overrides": { "plate.radius": 32 } }
```

An instance's parameter reads as `first.params.title` (a link, an expression's `prop()`). A composition must not hold itself, through instances or not. Detaching an instance (`detachPlan` in `@tramme/core`) turns it into a group of plain layers drawing the same: the parameters and overrides written in, the keyframes moved to the holding composition's time. It is refused when the copy could not draw the same: a nested time that does not run one to one (a speed other than 1, a loop, a remap), an expression or a modifier reading the time while the copy is moved, an expression reading the component's own size or markers, a camera or finishing effects in the component.

### Distributions

A comp layer's `distribute` makes N instances of its component at once. `layout` places them in the layer's own space, centred on its origin: `grid` (`columns`, `spacing` [x, y]), `list` (`direction`, `spacing`), `circle` (`radius`, `start` and `sweep` in degrees, `rotate`), `path` (a `path` as a `shape.path` writes it, `rotate` along it) or `points` (the vertices of another layer's path, in the same parent). The count is `count`, else one per row of `rows` (a JSON asset holding an array), else one per point. `params` gives each parameter by a rule: a value, an expression (`index`, `count`, `row`, `random(index)`, `noise(index * 0.3)`, `t`…), or `{ "$palette": "order" | "random", "seed"?, "colors"? }` (the colours given, else the document's colour tokens). The comp layer's own `params` and `overrides` apply to every instance first. `time` plays each instance later by a time field over the instances (`mode`, `amount` and the rest as in `timeField`; `center` in the layer's space, its origin by default): a wave across a grid, a ripple from its centre, a liquid desynchronisation; an instance waiting holds the component's first pose, one past its end its last, or goes round with `loop`. Inside, each instance has its rank: `stagger`, `noise` and the expressions read the instance's `index` and `count`, and its modifiers' noise is its own.

```json
"cards": { "type": "comp", "props": { "comp": "card" }, "transform": { "position": [540, 960] },
  "distribute": { "count": 12, "layout": { "type": "grid", "columns": 3, "spacing": [320, 220] },
    "params": { "color": { "$palette": "order" }, "title": { "$expr": "'Card ' + (index + 1)" } } } }
```

### Styles and animations

`styles` at the document's top level are sets of properties defined once, by their name on a layer (`fill`, `radius`, `transform.opacity`). A layer applies them in order with `styles: [{ "style": "ink" }, { "style": "pop", "at": 2 }]`: each sets its properties over the layer's own, the later over the earlier. Keyframed, a style is an animation: written from 0, moved by `at`. `map` applies a style's property to another one of the layer (`{ "transform.scale": "size" }`).

```json
"styles": {
  "pop": { "props": { "transform.scale": { "$k": [{ "t": 0, "v": [0, 0], "ease": "@swift" }, { "t": 0.4, "v": [1, 1] }] } } },
  "ink": { "props": { "fill": "@ink", "radius": 8 } }
}
```

## Properties: four forms

| Form | Example | Meaning |
|---|---|---|
| static | `12`, `[540, 960]`, `"#1C1917"` | the JSON value itself |
| keyframes | `{ "$k": [{ "t": 0, "v": 0, "ease": "@swift" }, { "t": 1, "v": 100 }] }` | interpolation; `ease` applies to the segment starting at the keyframe |
| expression | `{ "$expr": "value + Math.sin(t * 2) * 10" }` | pure JavaScript, evaluated at each time |
| link | `{ "$link": "title.size" }` or `{ "$link": "@ink" }` | the value of another property or of a token |
| split axes | `{ "$xy": [{ "$k": [...] }, 540] }` | a point (vec2) whose two axes move on their own: each one a number property (static, keyframes, an expression, a link) with its own keys and curves |

- Curves (`ease`): `"linear"` (default), `"hold"` (step), a CSS Bézier `[x1, y1, x2, y2]` (x between 0 and 1, y free to overshoot), a curve token `"@swift"`, a spring `{ "spring": { "bounce": 0.3, "duration": 1 } }` (bounce 0 to 1; duration: the share of the segment it takes to settle), steps `{ "steps": 4, "jump": "end" }` (as CSS `steps()`: `start`, `end`, `both`, `none`), or a curve by its points `{ "points": [0, 1.1, 1] }` (2 to 256 values evenly spaced over the segment, as CSS `linear()`). A curve of a later version opens the document read-only. Named curves (back, anticipate, expo, circ, bounce, elastic, each in, out and inOut) are in `EASE_PRESETS`. Four Béziers cover most moves; define them once as tokens and reference them: out `[0.16, 1, 0.3, 1]` for entrances, in `[0.7, 0, 0.84, 0]` for exits, standard `[0.4, 0, 0.2, 1]` for moves within the scene, emphasized `[0.2, 0, 0, 1]` for the expressive ones.
- Keyframes are sorted by time. Outside the keyframe range, the value is that of the nearest keyframe.
- An expression can sit on top of keyframes: `{ "$k": [...], "$expr": "value * 2" }` (`value` is the interpolated value).
- Property address: `layerId.propName`, `layerId.transform.position`, `$comp.background`, `$comp.motionBlur.samples`, `$comp.effects.<effectId>.<prop>`.
- Keys starting with `$` are reserved.

### Colors and tokens

Wherever a color is expected (gradient stops included), `"@name"` refers to the color token `name`. Use tokens rather than hard-coded values: changing a token changes the whole film. A fill (`paint`) is a color, `null`, or a gradient in local coordinates:

```json
{ "type": "linear", "from": [-540, -960], "to": [-162, 960], "stops": [[0, "@goldA"], [1, "@goldB"]] }
{ "type": "radial", "center": [0, 0], "radius": 300, "stops": [[0, "#FFFFFF"], [1, "#00000000"]] }
```

A gradient's `space` says where its colours are mixed between stops: `srgb` (the default, as documents made before had it; blue to yellow goes through grey), `oklab` (the lightness even; what the editor sets on a new gradient) or `oklch` (the colour kept too, the hue around the shorter way). A colour keyframe takes `space` the same way for the segment it starts (`{ "t": 0, "v": "#0000FF", "space": "oklch" }`), as `ease` does.

### Expressions

A single expression (`value + 10`) or a body with `return`. Available names: `t` (= `time`), `frame`, `fps`, `value`, `comp` (`width`, `height`, `duration`, `fps`), `prop('layer.prop')`, `token('name')`, `marker('id|kind|label')` (`{ t, frame }`), `ease(spec, x)`, `clamp`, `lerp`, `prog(t, a, b)`, `smoothstep`, `linear(t, t0, t1, v0, v1)`, `random(seed)`, `noise(x, y, z)`, `add`, `sub`, `mul`, `Math` (without `Math.random`), `audio(source)`, `events(source)` and `track(layer, name?, at?)` (below), `index` and `count` (the layer's rank among its siblings, bottom first, and their number; inside an instance of a distribution, the instance's), `row` (inside an instance of a distribution over data, its row), and the modifiers below. An expression must stay a pure function of `t`: no state, no unseeded randomness, no access to the browser.

In the editor, the expression of a property is written with help: its words coloured, the names above and the addresses of the composition (`prop('…')`) offered under the cursor (Ctrl+Space), its error said in a sentence, its value at the playhead, 25 ready-made expressions (wiggle, inertia, bounce, counters, distance between two layers, typed text, clock…) and « Convert to keys », which samples the motion frame by frame and keeps only the keys a straight line does not give. A wire drawn from a property (its menu, « Draw a wire to another property ») to another one, in the inspector or the timeline, links it (`$link`).

### Camera (2.5D)

A composition may have a `camera`: `{ "pan": [x, y], "zoom": 1, "perspective": 1000, "focus": 0, "blur": 0 }`, all animatable. Each root layer then sits at its `transform.depth` (px behind the screen, negative in front): it is scaled by `zoom · perspective / (perspective + depth)` around the centre of the frame, so far layers move less when the camera pans (parallax), and blurred by `blur · |depth − focus| / 1000` px. A far layer looks smaller: scale it up to keep its size. Children follow their parent. Without a camera, depth does nothing.

### Modifiers

An animated property (keyframes, expression or link) can get a stack of modifiers, applied in order: `"$mod": [{ "type": "wiggle", "freq": 2, "amp": 12 }]`. A modified fixed value is written `{ "$v": value, "$mod": [...] }`.

| Type | Parameters | Effect |
|---|---|---|
| `wiggle` | `freq` (Hz), `amp`, `seed`, `octaves` | adds smooth noise, different per component |
| `loop` | `mode`: `cycle`, `pingpong`, `offset` (each turn adds to the last), `continue` (goes on at the speed it ends with); `start`, `end`; `where`: `after` (default), `before`, `both` | repeats the keyframe animation beyond the last keyframe, before the first, or both |
| `spring` | `freq` (Hz), `damping` (0 to 1) | each keyframe change becomes a spring's response (bounces when `damping` < 1) |
| `stagger` | `delay` (s), `from`: `first` or `last` | offsets the animation by the layer's rank among its siblings (the `rank` case of `timeField`) |
| `noise` | `amp`, `scale`, `seed` | fractal noise fixed in time (value texture) |
| `smooth` | `window` (s) | smooths the curve with a moving average |
| `react` | `source` (sound or video layer id, or asset), `signal` (`beat`, `bar`, `hit`, `rms`, `low`, `mid`, `high`, `band`), `amount`, `decay` (s), `low` and `high` (Hz: the band `band` reads, from the analysis' 32 bands), `threshold` (0 to 1: what is quieter is left out and the rest stretched back to 0..1), `attack` and `release` (s: how long the signal takes to rise and to fall back) | adds `amount` times the music's signal: a pulse on each beat, bar or hit, or the loudness of a band, shaped as a compressor's meter (worked out from a few seconds before each frame, so each frame stays a function of time) |
| `near` | `source` (a layer, the pointer), `radius` (px), `amount` (in the property's unit), `axis` (`both`, `x`, `y`), `mode` (`lift`, `push`), `freq` (Hz), `damping` (0 to 1) | answers a moving layer: the value moves by `amount` as the pointer comes within `radius` (a smooth falloff), and springs back when it leaves. The layer and its pointer must sit in the same space (siblings, or a group at the origin); the layer's own rest position is the value the pointer moves |
| `timeField` | `mode` (`rank`, `angle`, `distance`, `noise`), `amount` (s), `from`, `angle` (deg), `center` (px) or `source` (a layer), `scale` (px), `speed`, `seed`, `loop` | reads the property at `t − amount · d`: `d` the rank (`amount` per element), the place along the direction `angle` across the frame, the distance to `center` or to `source` out to the farthest corner, or gradient noise over the position (`scale` 0: a fixed random delay per element; `speed` drifts the field). Before or after its keyframes the property holds its ends; `loop` repeats it instead. Put the same field on every animated property of an element |
| `path` | `along` (a layer with a path, in the same parent), `progress` (0 to 1, or −1) | the position (`transform.position`) follows that layer's path by length, from its start to its end: at the pace of `progress` (keyframe it for the rhythm), or evenly from the layer's in point to its out point when `progress` is −1. With `transform.orient` the layer turns along it |

A modifier's number parameter may be keyframed (`"amount": { "$k": [...] }`): it slides from one value to the next, so an animated seed or amount never jumps.

### Following the music

Once a sound has an analysis (the `beats` tool saves it as the asset `analysis-<sound>`), expressions read it with `audio(source)`: `source` is the sound or video layer (times follow its in point and `start`), or the asset id. `audio('music').pulse(0.2)` is 1 on each beat and fades in 0.2 s; also `.barPulse(decay)`, `.hit(decay)`, `.energy('rms' | 'low' | 'mid' | 'high')` (0..1), `.bands(low, high)` (0..1, between two frequencies in Hz), `.beat`, `.bar` (ranks), `.phase` (0..1 inside the beat), `.section`. Without the analysis, every value is 0. The library's music presets (Pulse on the kick, Glow on the highs, Shake on impact) put such modifiers on the selected layers, reading the composition's first sound or video layer; a plugin's preset does the same with a `music` list (`prop`: `scale`, `rotation`, `opacity` or `position`, or with `effect` that effect's setting; `react`: the modifier's settings). The inspector draws what the modifier gives two seconds either side of now under its settings. For example a logo that kicks on each beat: `"scale": { "$v": [1, 1], "$mod": [{ "type": "react", "source": "music", "signal": "beat", "amount": 0.06, "decay": 0.18 }] }`.

### Event lists

A story that keeps score (money in any currency, laughs, points, kilometres, a weight, a time) keeps its events in one JSON asset, an event list, that several layers read: change the list and everything that tells the story follows. The `events` tool writes it (`assets/events/<name>.json`, asset `events-<name>`):

```json
{
  "version": 1, "kind": "events",
  "totals": { "cash": { "label": "Cash", "start": 23.67, "format": "£0.00" }, "weight": { "start": 75, "format": "0.0 kg" } },
  "events": [
    { "id": "petrol", "t": 3.1, "label": "Petrol", "detail": "Full tank", "values": { "cash": -18 } },
    { "id": "laugh", "t": 4.5, "label": "Laugh", "values": { "laughs": 1 } },
    { "id": "weigh-in", "t": 9, "label": "Weigh-in", "set": { "weight": 73.5 } }
  ]
}
```

- `t` is in seconds, in the time of the composition that reads the list. `values` add up: a running total is its `start` (0 by default) plus every change so far. `set` gives a total a value, whatever it was (a weight, a temperature); the change is the difference. A total that `totals` does not declare starts at 0.
- `format` writes a total: `0` is a digit always written, `#` one written when needed, the last `.` or `,` before digits is the decimal mark (a single `,` before three digits groups thousands): `£0.00`, `00`, `#,##0 pts`, `0,00 €`, `1 250 000 FCFA` from `# ##0 FCFA`. `0 day|0 days` gives the first form for one. `0:00` and `0:00:00` write seconds as a duration (`2:46`, `1:02:46`). Without a format, as many decimals as the values have. A loss gets a minus sign: `−£18.00`. Dates are not totals: put them in a label or a detail.

Expressions read it with `events(source)`, the asset id or the list's name: `.total('cash')`, `.text('cash', digits)` (written with its format, at least `digits` digits before the decimal mark), `.previous('cash')` (before its latest change), `.change('cash')` (that change), `.gains('cash')` and `.losses('cash')` (what it gained and lost so far), `.since(key?)` (seconds since the latest event, `Infinity` before the first), `.pulse(decay, key?)` (1 at each event, fading), `.last(key?)` and `.next(key?)` (the event, or null), `.find(id)`, `.count`, `.list`, `.keys`, `.format(value, key, { signed, digits })`, `.changes(event, key?)` (what an event of the list changed: `"−£18.00  +1"`), `.after(event, key?)` (the totals it left: `"£5.67"`), `.label(key)`. With a key, only the events that change that total count. Without the list, every value is neutral (0, `Infinity`, `"0"`). For example a logo that kicks at each event: `"scale": { "$expr": "add(value, mul([1, 1], 0.08 * events('events-main').pulse(0.25)))" }`; a title that names the latest event, a place or a mood rather than a number: `"text": { "$expr": "events('events-main').last()?.label ?? ''" }`.

Three tools show a list, each with layers that read it as they render: `event-counter` (the running totals in a corner: `text.counter` layers whose `from`, `to`, `progress` and `direction` are `events()` expressions), `event-tags` (an `events.tag` layer: a tag at each event, above the counters) and `event-receipt` (an `events.receipt` layer: every event, line by line, then the totals).

### Sequences

A film put together from clips is a composition with `"kind": "sequence"` and a list of `tracks`, bottom to top. The engine reads it like any composition (it can be nested, animated, exported); the track fields only say how the timeline lays it out and how the edit operations (`packages/core/src/montage.ts`) keep it whole. Not to be confused with the object tracks below, which follow something filmed.

```jsonc
"main": {
  "kind": "sequence",
  "tracks": [{ "id": "V1", "kind": "video", "magnetic": true }, { "id": "A1", "kind": "audio", "muted": false }],
  "layers": {
    "shot1": { "type": "video", "track": "V1", "link": "k1", "in": 0, "out": 4, "props": { "video": "take1" } },
    "shot1-sound": { "type": "audio", "track": "A1", "link": "k1", "in": 0, "out": 4, "props": { "audio": "take1" } }
  },
  "order": ["shot1-sound", "shot1"]
}
```

- A track is `{ id, kind: "video" | "audio", name?, locked?, hidden?, muted?, magnetic?, height? }`. A locked track cannot be edited by the operations; a magnetic one closes its gaps by itself; a layer on a `hidden` track is neither drawn nor heard, on a `muted` track it is drawn but silent (the exported film follows both). Soloing a track is a view of the editor's preview only, it is not written in the document.
- The mixer of a sound track: `volume` (dB, added to the gain of each sound on it; keyframed, its keys are the fader's automation), `pan` (-1 left to 1 right) and `to`, the bus it feeds. `volumeBlocks` keeps editable dips, each with an ID and four relative dB keys (down ramp, hold, up ramp) added to the fader. Arm **D** on the timeline track and drag a range to make one; click its block to edit the range, depth and slopes. `duckUnder` names another sound track whose audible clips trigger a -12 dB dip automatically, even as clips move; choose it with **D** in the mixer, without a transcript. For a sound on a track, the `duck` tool writes the same editable four-keyframe blocks as the drawn range; untracked sounds keep their layer gain keys. A bus is a sound track with `bus: true` that holds no sound: its `volume`, `pan` and `muted` apply to the tracks that feed it. The preview and the export read them through the same `audioClips`, so they sound alike.
- A sound track or bus may store an ordered `effects` list. Each entry has a `kind`, explicit parameters and an optional `bypass` flag (absent means active). The source audio stays unchanged. The preview, scrubbing and all exports use the same chain engine; the mixer shows the ordered slots and their controls, and the `chain` tool exposes the same edits to the assistant. A track's chain follows the sum of its processed clips and their shared room; a bus chain processes the combined outputs of its tracks. Existing clip effects, gain automation and pan keep their behavior.

  | `kind` | Required parameters | Bounds |
  |---|---|---|
  | `eq` | `low`, `mid`, `high` (dB), `midFreq` (Hz), `midQ` | gains -24 to +12; mid frequency 200 to 8000; Q 0.1 to 20 |
  | `compressor` | `amount` | 0 to 1, using the clip compressor's settings |
  | `reverb` | `wet` | 0 to 1, using the existing room |
  | `lowCut`, `highCut` | `frequency` (Hz) | 0 to 24000; zero disables the filter |
  | `delay` | `time` (ms or note), `feedback`, `wet` | 3 to 16000 ms, or `1/1`, `1/2`, `1/4`, `1/8`, `1/16`, `1/32`; feedback 0 to 0.95; wet 0 to 1 |
  | `distortion` | `drive`, `tone` (Hz), `wet` | drive 0.1 to 20; tone 0 to 24000 (zero leaves the full band); wet 0 to 1 |

  A delay keeps the dry signal and adds the delayed share; its first reflection is at `time`, with native Web Audio feedback timing for repeats (including the render quantum around the feedback cycle). A distortion crossfades dry and shaped signals, with an optional low-pass tone filter. Both bypass without processing. The telephone, radio, megaphone and echo voice looks use these same processors and retain their historical sound. A note delay requires an explicit composition `sound.tempo` (20 to 300 BPM, nullable, no default); a quarter note is one beat. Bypassed note delays can be stored without a tempo. Changing the tempo rebuilds playback and the loudness measurement.

  For example: `"effects": [{ "kind": "compressor", "amount": 0.5 }, { "kind": "eq", "low": 0, "mid": -3, "midFreq": 2400, "midQ": 0.9, "high": 0, "bypass": false }]`. Effects on a video track, unknown kinds/parameters and non-finite or out-of-range values are rejected. Removing the last effect removes the field; documents without it keep their existing format.
- A layer's `track` puts it on a track of its composition (an unknown track is an error). Clips of one track follow one another; where a transition makes two overlap, the cut is the middle of the overlap.
- Clips sharing a `link` move, split and are deleted together (a video and its sound detached onto an audio layer). A link joining a single clip is noted by the `sequence` check.
- The draw order of `order` follows the tracks (a higher track above a lower one, a later clip above an earlier one); layers with no track keep their place.
- An audio layer may point at a video asset: it plays that file's sound, which is how a video's sound is detached.

### Tracks

Where something filmed is over time. The `track` tool follows an object through a video once, framed by a rectangle drawn over it at the current time, a region of the picture, or its name for what the detector knows (person, car, dog, bicycle…), and saves a JSON asset `track-<video asset>-<name>` (`assets/tracks/…`):

```json
{ "version": 1, "kind": "track", "source": "clip", "name": "car", "width": 1920, "height": 1080,
  "frames": [{ "t": 3.2, "box": [0.479, 0.393, 0.068, 0.245] }, { "t": 3.3, "box": null }] }
```

Times are those of the file and boxes `[x, y, width, height]` fractions of its picture, `null` where the object was lost; a cut ends the track. Read through a video layer, a track follows that layer: moved, scaled or cut otherwise, the object stays under its callout. Expressions read it with `track(layer, name?, at?)`, the video layer and the track's name (its first track without one), at the current time or at composition time `at`: `.found` (0 to 1: 0 when lost, out of the track or out of the layer's frame), `.box` `[x, y, width, height]`, `.center` and `.size`, in the space the video layer sits in (the composition for a layer at the root). For example a dot that rides on the car: `"position": { "$expr": "track('video', 'car').center" }`. The `callout` tool adds a `callout` layer that reads the track: brackets around the object, a label beside them.

## Built-in nodes

Each layer type declares its property schema; the inspector and the validator use it. Full list with defaults: the assistant's `list_nodes` tool, or `tramme nodes`.

| Type | Main properties |
|---|---|
| `shape.rect` | `size`, `radius`, `fill`, `stroke`, `strokeWidth` |
| `shape.ellipse` | `size`, `fill`, `stroke`, `strokeWidth` |
| `shape.path` | `path` `{ v, i?, o?, closed? }` (vertices, relative tangents), `fill`, `stroke`, `strokeWidth`, `lineCap`, `lineJoin` |
| `shape.polygon`, `shape.star`, `shape.line`, `shape.arrow`, `shape.ring`, `shape.arc`, `shape.pie` | shapes given as a path (plan J1): `polygon` `size`, `sides`, `roundness` (corner radius, px); `star` `size`, `points`, `inner` (inner radius, a fraction), `roundness`; `line` `start`, `end`; `arrow` `start`, `end`, `kind` (`straight`, `curved` by `bend` px, `elbow`), `startHead` and `endHead` (`none`, `open`, `triangle`, `circle`, `bar`), `headSize`; `ring` `size`, `thickness`, `startAngle`, `endAngle`, `roundEnds`; `arc` `size`, `startAngle`, `endAngle`; `pie` `size`, `startAngle`, `endAngle`, `inner`. Angles in degrees, clockwise from the top. All take `fill`, `stroke`, `strokeWidth`, `lineCap`, `lineJoin` and the trim (`trimStart`, `trimEnd`, `trimOffset`). Their drawing is one path (the node's `outline`): drawn, framed, trimmed, written as an SVG path and as native Lottie paths (held on each frame where a setting moves), and read by a text on a path or by code as the `path` of a `shape.path` |
| `image` | `image` (asset), `size` (frame), `fit` (`cover`, `contain`, `fill`, `none`), `focus`, `zoom`, `offset`, `crop`, `box` |
| `sequence` | `frames` (list of image assets: the drawings in order), `hold` (frames per drawing, 2 = "on twos"), `sheet` (exposure sheet, e.g. `"1-4/2, 5/6, 4-1/2, x/3"`: drawings 1 to 4 held 2 frames, 5 held 6, then 4 to 1, then 3 blank frames; empty = every drawing held `hold`), `loop` (`loop`, `once`, `pingpong`), `offset` (frames of offset), `drawing` (0, or a forced drawing number: animate it with `hold` keyframes for a mouth), `size`, `fit`: frame by frame drawn animation, counted from the layer's in point |
| `text` | `text`, `font` (asset), `size`, `weight` (animatable), `italic`, `tracking` (em), `color`, `align`, `lineHeight`, `baseline`, `reveal`; in a column (plan I1, all optional, a text without a `width` is set as it always was): `width`, `height`, `wrap` (`words`, `letters`, `balance`, `pretty`), `verticalAlign`, `justify`, `fit` (`none`, `shrink` down to `minSize`, `grow` to fill the box), `maxLines` (past them an ellipsis), `padding`, `box` (a paint), `boxRadius`, `boxMode` (`block`, `line`, `word`). The origin stays the first baseline; the column runs right of it, around it or left of it by `align`. Lines break where core's `wrapText` says (never at a no-break space nor before « ! ? : ; », between Chinese and Japanese signs, between Thai words, at hyphens and typed soft hyphens), the same function for the preview, the exports and the checks. The SVG sets the same lines (each word of a justified line on its own) and draws the backgrounds as rectangles; the Lottie keeps the lines and the size as typed lines, and says when it leaves out a background, justification or vertical alignment. On the picture, a column's side handle sets its width (both sides when centred), its bottom handle its height, and its corners its type size; a node handle may measure along one axis (`axis`, `min`). Outlines and lines (plan I2): `stroke`, `strokeWidth`, `strokePosition` (`behind`, the default, keeps the letters whole; `front` draws over them), `strokeJoin`, a second outline `stroke2` with `stroke2Width` around the first, `underline` (`underlineWidth`, `underlineOffset` in em, `underlineColor`, the text's colour when empty), `strike` and a `highlight` band behind the lower half of each line; the SVG draws them (paint-order for an outline behind), the Lottie keeps the first outline and says what it leaves out. Several styles in one text (plan I3): `text` also takes a list of runs, `[{ "text": "Big " }, { "text": "news", "style": { "weight": 800, "color": "#E5402A" } }]`; a run's `style` changes `font`, `size` (relative to the layer's: 1.5 is half again as large), `weight`, `italic`, `color`, `stroke`, `strokeWidth`, `tracking`, `shift` (em, up) and `box`. Only a prop marked `rich` takes runs (the text layer's `text`); everything that reads a text for its words reads it through core's `plainText`. The lines break by where the runs fall (`wrapText`'s `measureRange`, each line's `from` and `to`), each piece measured and drawn in its run's type; the layer's outline and lines go round them all; a run's `box` is drawn behind its own letters. The SVG sets each word in a `tspan` of its run's type, colour and outline, raised by its shift (as text, even when asked for outlines); the Lottie, with one style per text, keeps the words and lines and says so. In the editor, the inspector's text field types plain words; a chosen passage is set in bold, italic, a colour or a highlight, or made plain, by the buttons above it (core's `styleRuns`, `styleOf`), and what is typed keeps the runs around it (`editRuns`); with the setting “Styles typed with marks”, `**bold**`, `_italic_` and `==highlight==` typed in a text become runs (`quickStyle`). Fonts (plan I4): a variable font (a TrueType or OpenType file with an fvar table) is registered for its range of weights, so `weight` drives its wght axis rather than a faked bold; `wdth`, `slnt`, `opsz` (animatable) and `axes` (`{ "GRAD": 50 }`) set its other axes, `features` its OpenType features by tag (`tnum onum smcp frac ss01`, `-liga` to turn one off), drawn by a variant of the family made with the browser's FontFace `variationSettings` and `featureSettings` (core's `fontVariant`); the SVG writes them as `font-variation-settings` and `font-feature-settings`, the Lottie says it leaves them out. In the editor, a font is chosen in a picker (the current one in its own face): the project's families, favourites, the recent ones and those that go well with the current one (the catalogue's pairings); a search finds families by name, or by the letters typed when they are not Latin (the families that cover them), each shown in its own script; a catalogue family is brought into the project when chosen, as the typeface-use tool brings it (`bringTypeface`). A font file dropped on the picker or on the media panel comes in under its own family name (its name table, core's `fontNames`); the picker lists the fonts installed on the computer, with the person's permission (Local Font Access), and a font only comes into the project when its licence lets it (OS/2 `fsType`, `embeddable`), as for a dropped one. A text's `fallback` font draws the letters its font lacks (another script), named after it in the canvas and in the SVG. A font whose file is missing says so under the picker. Animators (plan I5): `animators` is a list, each `{ unit, start, end, offset, shape, order, seed, amount, time, values }`: `unit` `letter` (letters as a reader counts them, words where letters join), `word` or `line`, spaces not counted; a range from `start` to `end` (0 the first piece, 1 past the last) slid by `offset` (a number or keyframes), or swept across the text over `time: { at, duration, ease }` from the layer's in point; `shape` `square`, `ramp` (0 before the range, 1 after it), `triangle`, `smooth`; `order` `normal`, `reverse`, `center`, `edges`, `random` (by `seed`); `values` what a piece fully covered gets: `position` [dx, dy] px, `scale`, `rotation` deg, `opacity`, `blur` px, `color`, `tracking` em (space after it), `skew` deg. Core's `animatorStates` adds them up piece by piece; the layer draws each piece where the whole line puts it, and the pieces at rest next to each other as one stroke, so a text whose animators are at rest is the text as it always was; it then may draw anywhere (its ink box is the frame) |
| `text.counter` | `from`, `to`, `progress` (0 to 1), `turns`, `direction` (`up`, or `down` to roll back for a value that goes down) + typography: a rolling counter |
| `events.tag` | `events` (event list asset), `key` (only the events that change this total), `show` (`change`, `total`: the total the event leaves, `label`), `hold` (s), `animation` (`pop`, `snap`, `rise`, `fade`), `uppercase`, `fill`, `padding`, `radius`, `gap` + typography: a tag at each event of the list, with what it changes |
| `callout` | `source` (the video layer), `track` (asset), `label`, `detail`, `side` (`auto`, `right`, `left`, `above`, `below`), `line`, `brackets` (`corners`, `box`, `none`), `padding`, `smooth` (s), `uppercase`, `fill`, `stroke`, `strokeWidth` + typography: brackets and a label that follow a tracked object, fading where it is lost; drawn in the space its video layer sits in (keep it beside the video, its transform at rest) |
| `events.receipt` | `events`, `title`, `subtitle`, `column` (`auto`, `detail`, `change`, `total`, `none`), `numbered`, `totals` (`"Spent: -cash; Change: cash"`: `-key` adds up the decreases, `+key` the increases), `interval` (s between lines), `typing`, `uppercase`, `lineHeight`, `paper`, `rule`, `highlight` (the last total), `width` (0: as wide as needed), `padding` + typography: every event on a receipt, typed line by line from the in point, then the totals; its origin is the middle, left or right of its top edge (`align`) |
| `group` | container: `children`; `isolate` (blend as one: its layers are put together first, then the group takes its opacity and blend mode as one picture; off by default, on for the groups that recipes, the assistant's build kit, detaching a component and decomposing a composition make) |
| `comp` | `comp` (id of another composition), `time` (local time, animatable), `size`: nested composition |
| `particles` | deterministic emitter: `rate`, `life`, `speed`, `spread`, `gravity`, `size`, `color`, `seed` |
| `shader` | `shader` (fragment GLSL), `size`, `params`: an image made by a shader |
| `gen.gradient` | `kind` (`linear`, `radial`, `conic`, `mesh`), `colorA` to `colorD` (C and D: the mesh's other corners), `angle`, `center` (box fractions), `scale`, `shift`, `speed` (the mesh's drift), `size`, `resolution` |
| `gen.noise` | `kind` (`perlin`, `simplex`, `cells`, `fractal`), `colorA` (low), `colorB` (high), `scale` px, `stretch`, `evolution`, `drift` px a second, `octaves` (fractal), `contrast`, `seed`, `size` |
| `gen.stripes`, `gen.dots`, `gen.grid`, `gen.checker`, `gen.waves` | two colours, the step in px (`width`, `spacing`, `square`, `count` bands), `angle`, `speed`; dots: `radius`, `stagger`; grid: `thickness`, `major`; stripes: `ratio`; waves: `amplitude`, `frequency`. Every generator is a full layer, so it can be the `source` of `fx.matte` or `fx.displace` |
| `gen.rays`, `gen.clouds`, `gen.stars`, `gen.water`, `gen.fire`, `gen.electric`, `gen.plasma` | their colours (fire: `colorA` tips, `colorB` flame, `colorC` core; clouds: `shade` the undersides), `scale` px where they have one, `speed` (clouds: wind px a second; stars: `drift`; electricity: crackles a second); rays: `count`, `center`, `softness`, `fade`; clouds: `cover`, `softness`, `seed`; stars: `density`, `starSize`, `twinkle`, `seed`; water: `sharpness`; fire: `height`, `turbulence`; electricity: `count`, `thickness`, `glow`, `jitter`, `angle`. Fire and electricity are transparent around them |
| `model.3d` | `source` (.glb asset), `height` (px), `spin` (deg/s), `yaw`, `pitch`, `explode` (animatable), `light` (`studio`, `sun`, `flat`), `env` (an environment image that lights it by reflection instead): a glTF 2.0 model drawn in 3D on its own WebGL2 service, its parts rigidly animated, framed square by `height` (the `model` tool places it) |
| `solid.3d` | `shape` (`box`, `slab`, `sphere`, `torus`, `capsule`, `cylinder`), `size` ([w, h, d] px), `radius` (rounding), `material` (`matte`, `glossy`, `glass`, `metal`), `color`, `roughness`, `env` (an equirectangular image asset; empty: a studio gradient between `envTop` and `envBottom`), `yaw`, `pitch`, `spin`, `height` (px): a simple solid shaded by GGX specular with Fresnel and the environment, glass refracting it, on the same WebGL2 service as `model.3d` |
| `lipsync` (tool) | `sequence` (the drawn character), `transcript`, `mouths` (json: which drawing shows each of the nine shapes — closed, M/B/P, F/V, A/I, E, O, U/W/Q, L, other): writes keys on the sequence's `drawing` so the mouth speaks with the voice |
| `follow` | `target` (a layer), `frequency` (Hz), `damping`, `size`, `color`, `trail` (frames): a dot following another layer on a spring, drawn in composition space |
| `rope` | `target` (a layer, the far end), `segments`, `length` (0: as it starts), `gravity`, `wind`, `damping`, `thickness`, `color`: a Verlet rope tied to the layer origin, swinging (drawn in composition space, keep its transform at rest) |
| `cloth` | `columns`, `rows`, `width`, `height`, `gravity`, `wind`, `sway`, `stiffness`, `color`, `wireframe`: a cloth pinned along its top edge, centred on the origin, that falls and catches a breathing wind |
| `flock` | `count`, `speed`, `cohesion`, `separation`, `alignment`, `margin`, `size`, `color`, `seed`: boids that steer together across the whole frame, deterministic on the seed (drawn in composition space) |
| `time.shift` | `comp` (a composition), `depth` (s), `slices`, `map` (`left`, `right`, `top`, `bottom`, `centre`, `edges`, `noise`), `scale`, `smooth`: the composition read later in some places than in others, `t + d(uv)` (slit-scan, a time ripple, a liquid time). It keeps a ring of the composition's past frames as a 3D texture, reduced in size to stay within 192 MB, and stays a pure function of time: each slice is the composition at a time fixed by the frame number |
| `code` | `module` (JS asset), `entry`, `params`: free drawing by existing code |
| `audio` | `audio` (asset), `start`, `gain` (dB, animatable), `fadeIn`, `fadeOut` (s), `lowCut` (Hz, animatable), `highCut` (Hz, 0 for none), `eqLow`/`eqMid`/`eqHigh` (dB, the equaliser: a shelf at 120 Hz, a bell at `eqMidFreq` Hz, a shelf at 8 kHz), `compress` (0 to 1, the loud moments brought down), `reverb` (0 to 1), `rate` (speed and pitch, 1 as recorded), `role` (`effect`, `music`, `voice`, `ambience`), `weight` (`support`, `hero`), `visual` (what it underlines: `cut`, `move`, `land`, `appear`): a sound placed at the layer's in point |

The sound of a layer (an `audio` layer, or a `video` layer not `muted`) has the same properties but `rate`, `role`, `weight` and `visual`. `gain` moves (keyframes make fades and ducking: lower under a voice, back between sentences), and so does `lowCut` (a build: the music thinned out before a hit). A layer plays its file from `start` between its in and out points, inside those of its groups, the file going by `rate` seconds a second; filters, the equaliser, the compressor, gain and fades apply in that order, the reverb beside them. `role` puts it on a bus: effects share the composition's room, music and ambience are the bed; unsaid, a video's sound is a voice, a sound named for music, an ambience or a voice is one, and any other an effect. `weight` and `visual` are read by the sound checks (a hero stands out more; an effect underlining a `move` should sit on one).

A composition's `sound` finishes its mix: `loudness` (LUFS, -14 by default: the master is brought to it, its true peak held under -1 dBTP; `null` leaves the mix as it is), `room` (0 to 1, 0.15 by default: the share of one short room the effects have in common) and optional `tempo` (20–300 BPM, no default, for note delays). The preview, browser exports and command line mix through one engine (`@tramme/render`, `audio.ts`). Sounds are files: the editor's sound tools save what they make under `assets/sounds/`, with what made it beside it (`<name>.sound.json`). Before generating music, `music-plan` reads the film's duration, cuts, markers and hero cues, then shows a candidate tempo and the number of cuts within one frame of its beats. Generating music reads this plan before paid consent and sends film-shaped sections with exact lengths and the proposed tempo to ElevenLabs Music v2.5; the received audio is checked against actual beats before placement, with a pitch-preserving speed correction up to 2% only when it improves alignment. The tool reports the number of cuts within one frame of a beat before and after. The adjacent `.sound.json` also records the prompt, proposed tempo, section plan, provider request mode and measured alignment; providers without structured music use a prompt bed followed by the same check.

Composition finishing effects (`effects`): `look.vignette` (`amount`, `over`: `background`, the colour plate only, the default for documents made before; `picture`, the whole frame, what one added from the editor's menu sets), `look.grain` (`amount`, `seed`), `look.bloom` (`amount`, `threshold`), `look.exposure` (`value`), `look.chromatic` (`amount` px), `look.whip` (`amount` px, `angle` deg), `look.grade` (`lift`, `gain`, `saturation`, `temperature`). Layer effects (`layer.effects`): `fx.blur` (`radius`), `fx.shadow` (`color`, `blur`, `offset`), `fx.glow` (`color`, `radius`, `strength`), `fx.color` (`brightness`, `contrast`, `saturation`, `hue`), `fx.tint` (`color`, `amount`), `fx.matte` (`source`: a layer, `mode`: `alpha`, `alpha-inverted`, `luma`, `luma-inverted`), `fx.displace` (`source`: a layer whose red and green push x and y, `amount` px), `fx.parallax` (`source`: a grey depth layer, bright where near; `plane`, `range` px, `amount`, and `perspective`, `zoom`, `at` to link to the composition camera and the layer's own depth), `fx.depthBlur` (`source`: a grey depth layer, `amount` px, `focus` 0..1). The blurs (category Blur): `fx.blurDirectional` (`angle` deg, `length` px), `fx.blurRadial` (`center` in the layer's box, 0, 0 its top left; `angle` deg, how far it turns), `fx.blurZoom` (`center`, `strength` 0..1), `fx.tiltShift` (`position` 0..1 down the layer, `angle`, `width` and `fade` in shares of its height, `radius` px), `fx.blurVariable` (`map`: a grey layer, white the most blurred; without it the gradient from `from` to `to` in the layer's box; `radius` px), `fx.bokeh` (`radius` px, `blades` 0 round or 5 to 9, `highlights`), `fx.surfaceBlur` (`radius` px, `threshold`: how far a colour may differ and still be smoothed). The layer styles (category Styles), read from the layer's distance field (jump flooding, its GLSL shared as `#include <jfa>`): `fx.outline` (`width` px, `position`: `outside`, `inside`, `center`; `color`, or a `gradient` to `color2` down the layer; a second line `width2` px in `color3`), `fx.innerGlow` (`color`, `size` px, `strength`), `fx.innerShadow` (`color`, `angle` of the light, `distance` and `size` px), `fx.bevel` (`size` px, `angle`, `depth`, `highlight`, `shadow`), `fx.sticker` (`width` of its border px, `color`, `shadow`, `fold`: how much of the bottom right corner peels). Without the field: `fx.gradientOverlay` (`kind` `linear` or `radial`, `from`, `to`, `angle` deg, `opacity`, `mode` `normal`, `multiply`, `screen`, `overlay`), `fx.longShadow` (`angle`: 0 to the right, 90 down; `length` px, `color`, `fade`), `fx.extrude` (`depth` px, `angle`, side `color` to far `color2`), `fx.reflection` (`height` of the layer's, `opacity`, `gap` px). Detail: `fx.sharpen` (`amount`, `radius` px, `threshold`), `fx.denoise` (`radius` px, `threshold`: the strength; the same smoothing as `fx.surfaceBlur`), `fx.edges` (`strength`, `mode` `lines`, `colour`, `ink`), `fx.emboss` (`angle` of the light, `height` px, `mode` `grey` or `colour`). Stylisation: `fx.pixelate` (`size` px, `shape` `square`, `hexagon`, `triangle`), `fx.posterize` (`levels`), `fx.threshold` (`level`, `softness`, `dark`, `light`), `fx.gradientMap` (`count` 2 to 5 of `color1` to `color5`, `amount`), `fx.dither` (`method` `bayer` or `blueNoise`, `levels` per channel, `palette` `colour`, `mono` or `twoColours` with `dark` and `light`, dot `size` px). Print looks on one layer: `fx.halftone` (`cell` px, `angle`, `mode` `dots`, `lines` or `cmyk`, `ink`, `paper`, `amount`; the ink each point carries mixed as light mixes, read at 4 × 4 points so a smaller render holds the same ink), `fx.crosshatch` (`spacing` px, `width` px, `ink`, `paper`), `fx.ascii` (`size` px, `charset` `classic`, `blocks`, `binary`, `colour` `layerColours` or `ink`, `background`), `fx.comic` (`levels`, `outline`, `dots` px, `ink`). Painterly: `fx.kuwahara` (`radius` px: the brush), `fx.oil` (`radius`, `relief`, light `angle`), `fx.watercolor` (`bleed` px, `edges`, `paper`), `fx.pencil` (`radius` px of the line, `strength`, `mode` `grey` or `colour`). Cells: `fx.mosaic` (`size` px of a tile, `grout` px, `groutColor`, `jitter`), `fx.stainedGlass` (`size` px of a piece, `lead` px, `leadColor`, `glow`), `fx.lowPoly` (`size` px of a facet, `jitter`). The print pack's grain is now seen at its default amount (pack 1.0.2). Retro: `fx.rgbSplit` (`amount` px, `angle`, `edges`), `fx.scanlines` (`spacing` px, `strength`, `speed` px a second), `fx.interlace` (`lines` px, `offset` px, `darken`), `fx.crt` (`curvature`, `scanlines`, `mask`, `glow`, `vignette`). `fx.glitch` (`blocks`, `lines`, `rate` bursts a second, `length` s, `colour`: in bursts only, the same at the same instant; a burst as long as its window or longer never stops), `fx.vhs` (`smear` px, `chroma` px, `jitter` px, `noise`), `fx.oldTv` (`snow`, `jump` a second, `mono`, `flicker`), `fx.film8` (`scratches`, `dust`, `jitter` px, `edges`, `warmth`). The VHS effect stack is now `fx.vhs`, scanlines and a colour touch. `fx.datamosh` (`start` s into the layer, `motion` px a second, `zoom`, `decay`, `block` px): the layer as it was at its start, dragged along the movement, the present coming back block by block; the editor measures the movement from the shot's pictures when the effect is added. A layer prop with `reads: 'before'` is filled by the renderer with the layer drawn at the effect's `start`, without its effects. Distortions: `fx.wave` (`amplitude` px, `wavelength` px, `speed` waves a second, `angle`), `fx.ripple` (`center` in the layer's box, `amplitude`, `wavelength`, `speed`, `radius`: 1 the box), `fx.twirl` (`center`, `angle`, `radius`), `fx.bulge` (`center`, `amount` above 0 a dome, below a dimple, `radius`), `fx.pinch` (`center`, `amount`, `radius`). `fx.lens` (`amount` above 0 a barrel, below a pincushion, `mode` `distort` or `correct`), `fx.fisheye` (`amount`, `circle`), `fx.polar` (`mode` `toPolar` or `toRect`), `fx.kaleidoscope` (`center`, `segments`, `angle`, `zoom`; the same fold as `fx.mirror`'s kaleidoscope mode), `fx.tile` (`size` of the box, `mirror`, `shift` of a row). `fx.turbulence` (`amount` px at most, `size` px, `speed`, `detail`), `fx.heatHaze` (`amount` px, `size` px, `speed` px a second up, `height` of the layer), `fx.bend` (`amount` above 0 the ends go down, `axis`), `fx.perspective` (`tilt`, `turn`, `fov`, all in degrees: the picture seen at an angle inside its box). `fx.liquify` (`points`: pairs in the layer's box, where each push starts then ends; `radius`; Alt+drag on the picture adds a push, its end a handle), `fx.mesh` (`cols` and `rows` up to 8, `points`: where each grid point is in the box, row by row, a missing one on the grid; each point a handle on the picture). An effect may declare `handles(props)` (points in the layer's box the editor shows and drags) and `drags: 'push'`; a json prop with `glPoints` reaches GLSL as `vec2 u_<name>[n]` and `u_<name>_count`. Light: `fx.lightRays` (`center` in the box, `strength`, `length`, `threshold`, `tint`), `fx.lightSweep` (`angle`, `width` of the box, `duration` s, `repeat` s, `delay` s, `color`, `strength`), `fx.shimmer` (`angle`, `width`, `speed` passes a second, `strength`), `fx.spotlight` (`center`, `radius`, `softness`, `darkness`, `color`), `fx.neon` (`color`, `glow` px, `intensity`, `flicker`). `fx.lensFlare` (`source` in the box, `intensity`, `size`, `ghosts`, `streak`, `color`), `fx.anamorphic` (`threshold`, `length` px, `strength`, `tint`), `fx.halation` (`threshold`, `radius` px, `strength`, `color`), `fx.volumetric` (`center`, `length`, `strength`, `color`: light through the layer's gaps). Colour (plan H12): `fx.levels` (`inBlack`, `inWhite`, `gamma`, `outBlack`, `outWhite`, and the same prefixed `red`, `green`, `blue`, as `redGamma`), `fx.channelMixer` (`redFromRed` to `blueFromBlue`, `monochrome`, `amount`), `fx.colorBalance` (`shadowsRed`, `shadowsGreen`, `shadowsBlue` and the same for `midtones` and `highlights`, each -1 to 1: cyan to red, magenta to green, yellow to blue; `preserve`, `amount`), `fx.temperature` (`temperature`, `tint`, `amount`), `fx.invert` (`channel` `rgb`, `luminance`, `red`, `green`, `blue`; `amount`), `fx.replaceColor` (`color`, `to`, `range`, `softness`, `amount`), `fx.selectiveColor` (`redsCyan` to `blacksBlack`: the families `reds`, `yellows`, `greens`, `cyans`, `blues`, `magentas`, `whites`, `neutrals`, `blacks` and the inks `Cyan`, `Magenta`, `Yellow`, `Black`, -1 to 1; `relative`, `amount`), `fx.bleach` (`amount`), `fx.crossProcess` (`amount`) and `fx.skinTone` (`hue` the skin line in OKLab degrees, about 60; `range`, `amount`, `smooth`). Any of them on an adjustment layer grades what is under it, and through a mask only there. What an effect costs (plan H16): core's `effectCost(type, props)` counts it in simple passes, from its GLSL passes, how far it spreads the picture (`canvas2d.reach`), how many other moments of the layer it draws (`frames`) and whether it reads what is under the layer; from `HEAVY_EFFECT` (6) on it is heavy. The inspector marks a heavy effect, and says when it is heavy for nothing (a wide spread on a plain colour that fills the frame, moments read from a layer that does not move). While the preview plays, the setting “Heavy effects lighter while playing” works out the effects of a layer with a heavy one at half size (`lightEffects` on the renderer); a still picture and an export are always in full. An effect of your own (plan H15): `fx.code`, whose `code` defines `vec4 effect(vec2 uv)` as the built-in effects do (reading `uImage`, `uSource`, `uRes`, `uScale`, `uTime`, `uLayerTime`, `uBox`, and the shared library by `#include <blur>`, `<noise>`, `<color>`, `<frames>`), and declares up to eight settings in comments, `// @param force 0..1 = 0.5` (the range and the value may be left out): the code reads each by its name, the inspector shows each by its name in its range, and its value is kept in the slot of its rank, `p1` to `p8`; a slot given no value reads the declared one. A name GLSL already uses (`mix`, `step`) is not taken. A compile error names the line of the code as written. The editor shows the code in colour, marks the line of a compile error with its words, and offers examples to start from; a `shader` layer's code is edited the same way and numbered the same way. Code of the Shadertoy kind (`void mainImage(out vec4, in vec2)`) is offered converted: `iTime` reads the layer's clock, `iResolution` its size, `iChannel0` the layer itself (an effect then keeps the layer's shape), `iMouse` stays at rest, and the first line notes its licence (the one its comments state, else CC BY-NC-SA 3.0 unless its author says otherwise), which the editor keeps in view. An effect can be exported as a plugin module: its declared settings become real settings by their names. Mattes and keys (plan H13): `fx.matteChoke` (`choke` px, below 0 spreads; `feather` px; `smooth` 0 to 1 blends the matte with the three frames before, so it reads the layer at those moments; `view`), `fx.edgeFeather` (`feather` px, inward), `fx.lightWrap` (`width` px, `strength`: what is under the layer spills over its edge), `fx.keyLuma` (`keep` `keepBright` or `keepDark`, `threshold`, `softness`, `view`), `fx.keyDifference` (`source` a clean plate, `tolerance`, `softness`, `view`), `fx.colorKeyMulti` (`color1` to `color4`, a transparent one unused; `tolerance`, `softness`, `view`), `fx.gradientMask` (`kind` `linear` or `radial`, `from` where it is fully shown and `to` where it is gone, in the layer's box, dragged on the picture; `invert`) and `fx.depthMask` (`source` a depth map, bright near; `near`, `far`, `softness`, `invert`). A mask by another layer or by an image is `fx.matte` with that layer as its source. Time (plan H11): `fx.echo` (`count`, `gap` s, below 0 copies from later, `decay`, `mode` `behind`, `front`, `add`), `fx.trail` (`length` s, `copies`, `strength`), `fx.posterizeTime` (`fps`), `fx.freeze` (`at` s of the layer, `mode` `holdAfter` or `holdBefore`), `fx.timeDisplace` (`source` the map: black now, white `depth` s back; `slices`, `invert`, `smooth`) and `fx.slitScan` (`direction` the side that shows now: `left`, `right`, `top`, `bottom`, `centre`, `edges`; `depth`, `slices`, `smooth`) draw the layer at the moments they need, with its masks and the effects before them (an effect type's `frames()` and a layer prop that `reads: 'frames'`): a key before `fx.matteChoke`, a grade before `fx.echo` are in every copy. `fx.backdrop`, glass (`fill`: how much of the layer shows over it, `blur` px, `lighten`, `saturation`, `refraction` px at the rim, `noise`, `rim`): what is already drawn under the layer, in its group, seen through its shape. A layer prop with `reads: 'under'` is filled by the renderer with that picture. A GLSL effect's `uBox` is the box of the layer's own shape (a group's, its layers'), not grown for its ink. `fx.blur` reads a radius over 24 px at half size, over 96 px at a quarter (a pass's `scale` may be a function of the settings). Each of these four takes `follow`: `frame` (default), the source stays where it is in the frame, also under a tilted layer; `layer`, it moves, turns, scales and tilts with the treated layer, as if placed inside it (its position then counts from that layer's). A plugin effect with layer props gets the same by declaring a `follow` prop. A layer's `effectsMix` (0 to 1, 1 when absent) sets how much of its effects shows: the picture they make, their shadows and glows included, mixed with the layer's own. An effect type may set `added` (what the editor's menu sets so that it shows at once: a vignette over the picture, an S curve, a warmer grade), `addedAt(box)` (what depends on where the layer is: a corner pin's corners on its own) and `needs` (the setting it cannot do without, a layer or a file, which the inspector asks for).

Colour grading (layer effects, category Colour; each a GLSL pass in floats, a layer's effects in a row passed between in half floats, the last 8-bit result dithered): `fx.grade` develops a clip: `source` (`rec709` by default, or a camera's log: `slog3`, `vlog`, `logc3`, `applelog`, `clog3`, `hlg`, read into scene light with its gamut and mapped back to the screen by a display transform that keeps the hues: a colour outside Rec.709 pulled toward its grey, the brightness through a shoulder, bright colours leaning toward white), `temperature` and `tint` (a white balance by Bradford adaptation, the brightness kept), `exposure` (stops), `contrast`, `highlights`, `shadows`, `whites`, `blacks` (tones in stops, masked by the brightness around the pixel, edge-aware), `texture`, `clarity`, `dehaze`, `vibrance`, `saturation`, the colour wheels `shadowsColor`, `midtonesColor`, `highlightsColor`, `globalColor` (`[x, y]`: the angle the hue, the length the amount) with `shadowsLevel`, `midtonesLevel`, `highlightsLevel`, `balance` and `blending`, then `fade` and `strength`; all at rest leave the clip as it is. `fx.hsl`: for each of `red`, `orange`, `yellow`, `green`, `aqua`, `blue`, `purple`, `magenta`, `<colour>Hue`, `<colour>Saturation`, `<colour>Luminance` (-1..1, in OKLCh, the greys untouched). `fx.huecurves`: `hueHue`, `hueSaturation`, `hueLuminance` (paths of format `hue-curve`: x the hue around the circle), `luminanceSaturation`, `saturationSaturation` (format `curve`), all flat at 0.5 at rest. `fx.secondary`: a colour isolated (`color`, `hueRange` deg, `saturationRange`, `luminanceRange`, `softness`, `refine` px, `invert`, `view`: `result`, `matte`, `isolated`) and corrected alone (`hue` deg, `saturation`, `exposure`, `temperature`, `tint`). `fx.film` (`halation`, `bloom`, `radius` px, `threshold`, `grain`, `grainSize` px) and `fx.vignette` (`amount`, `midpoint`, `roundness`, `feather`) finish a clip.

A track matte: the layer shows only where `source` is. The matte layer is usually hidden (`visible: false`): it is still drawn for the effect, at the same instant, with its own animation. For example footage seen through a big title: the title hidden, the video with `{ "id": "m", "type": "fx.matte", "props": { "source": "title", "mode": "alpha" } }`.

Text behind a person works the other way round: the `cutout` tool saves the person's matte as a mask video (white where they are, timed like the file, under `assets/cutout/`), then adds two layers right above the video: the mask, hidden, and the same footage through it (`fx.matte` in `luma` mode). Both follow the video's frame and transform through links. Whatever sits between the video and these two in the stack passes behind the person. On a still picture, the `remove-bg` tool runs the same matte once and writes it as the picture's alpha: a PNG with transparency under `assets/cutout/`, added as an image asset and placed as its own layer — titles under it pass behind the subject.

Depth works the same way: the `depth` tool reads the depth of a photo or a video (Depth Anything v2, at authoring time) and saves it as a grey file (bright where near) under `assets/depth/`, timed like the file for footage, a PNG for a photo; a hidden layer plays it and `fx.parallax` on the source moves its pixels the way the composition camera would place them at that depth (its `perspective`, `zoom` and `at` linked to the camera and the layer's own `transform.depth`). At rest the picture is the source itself; a pan moves the near more than the far, a push in (zoom above 1) grows the near by as much as it zooms, and the far is never shrunk (the layer is drawn in the frame's size: nothing past its edge to read). Nothing moves until the composition has a `camera`. The `photo-2.5d` tool does the whole pass on a still photo: depth, camera (a slow drift) and a scale up past the relief's widest stretch.

## Node plugins

A plugin is a JavaScript module (asset `type: "module"`, listed in `plugins`) that exports `nodes`, `effects`, `modifiers`, `tools`, `prompts`, `checks` and/or `kits` (and, if it wants, `tours`: guided tours of its nodes in the editor, see [tours.md](tours.md)):

```js
export const nodes = [{
  type: 'demo.star', title: 'Star', category: 'Shapes',
  props: {
    points: { type: 'number', default: 5, min: 3, step: 1, label: 'Points' },
    radius: { type: 'number', default: 200, unit: 'px', label: 'Radius' },
    fill: { type: 'paint', default: '#FFFFFF', label: 'Fill' },
  },
  // local outline: makes the layer selectable and usable as a clip
  path(p) { const s = new Path2D(); /* ... */ return s; },
  bounds(p) { return { x: -p.radius, y: -p.radius, w: 2 * p.radius, h: 2 * p.radius }; },
  render: {
    canvas2d(ctx, p, host) {
      // host.t (time), host.frame, host.width, host.height, host.asset(id), host.assetInfo(id)
      ctx.fillStyle = p.fill;
      ctx.fill(this.path(p));
    },
  },
}];
```

Property types: `number`, `vec2`, `bool`, `color`, `paint`, `enum` (`options`), `string`, `text`, `ease`, `path`, `asset` (`assetType`), `layer` (another layer of the composition, drawn alone for an effect: mattes, maps), `json`. A plugin whose setting has another type is refused when it loads, with the node, effect or modifier and the setting named (a whole number is a `number` with `step: 1`; `integer` and `array`, written by older packs, are still read as `number` and `json`). Options: `default`, `label`, `group`, `min`, `max`, `step`, `unit` (`px`, `deg`, `%`, `em`, `s`, `x`, `dB`), `animatable: false`, `nullable`. Rendering receives the properties already evaluated at time `host.t`, in the layer's local space; it must stay a pure function of these values and of time.

A node that lays a single coat of paint (a picture, a fill alone, a stroke alone) says so with `flat: true`, or `flat(props)` when it depends on its props: at a partial opacity it is drawn straight onto the frame. Any other node is drawn whole first, then laid down at its opacity and blend mode, so a fill and its stroke do not show through each other during a fade.

A node that lays out text at draw time can call `host.fitText(text, { width, lines, max, min, measure })` (the same as the tools' `fitText`; give `measure` from the canvas being drawn on) to size, break and shorten it as the recipes do. To animate or type text letter by letter, cut it with `host.graphemes(text)` (an emoji family or an accented letter stays one letter) or `host.textUnits(line)`, which answers words where letters join (Arabic, Devanagari, Thai) and whether the line reads right to left.

A node that draws past its `bounds` (a thick stroke, a mitred corner, particles flying off) gives the box of everything it draws with `inkBounds(props, host)`, in its local space, or null when it may draw anywhere: effects run over that box. Without it, the renderer takes `bounds` grown by half of a `strokeWidth` prop and a margin for glyphs and antialiasing.

A node that cannot draw says why by what it throws: `FileLoading` (its file is on its way), `FileMissing` (the file could not be read) or `NothingChosen` (no file or folder is set yet), from `@tramme/core`; a plugin, which cannot import them, sets `failure` on its error to `'loading'`, `'missing'` or `'choose'` (with `file`, or `what: 'file' | 'folder'`). The preview shows each in its own way: a discreet outline while the file comes, the file's name when it is missing, a hint to choose one, and the red hatched frame only for any other error. Only a missing file and a real error are listed as errors. An export draws none of these: a layer with nothing chosen is left empty, anything else stops it with the layer named. `NothingChosen(what, prop)` (or `prop` on a plugin's error) names the setting the layer waits for: the hint reads « Choose: Transcript », and the viewport shows a button that selects the layer and brings that setting into view in the inspector.

A node whose defaults draw nothing gives an example with `added` (props set when the layer is added from the menu, like an effect's `added`), and an asset setting of a shipped pack's node can name `packFile`: the data file beside the pack (`plugins/<pack>/<file>`) the menu copies into the project as `assets/<pack>/<file>`, the asset already there reused. A node can also declare `sized: { at, props }`: those lengths (numbers, or sizes as [w, h]) are right for a frame whose shorter side is `at` pixels, and a layer added from the menu has them scaled to its frame. At add, an ink setting (`color`, `stroke`, `ink`) that would not show on the background takes the project's text colour, and a `theme` enum with `light` and `dark` follows the background.

A `json` setting is edited in the inspector as what it holds: rows under columns for a list of plain records (cells typed, rows pasted from a spreadsheet, a CSV imported), a list for other elements, swatches for colours, a field per key for an object, a few numbers side by side for a size or a box; the raw JSON stays in an Advanced fold, its error shown at the line. When the value cannot say it (an empty list), the setting declares it: `shape` (`'table' | 'list' | 'colors' | 'keyvalue' | 'point' | 'size3' | 'box'`) and `items`, the setting of each element or the columns of a row (`{ name: { type: 'string', default: '' }, lon: { type: 'number', default: 0 } }`).

A node may also simulate: `simulate: { init(props, host), step(state, props, dt, host) }` carries a state from frame to frame (springs, ropes, flocks, trails). The engine steps it in order from the layer's in point at the composition's frame rate and keeps checkpoints, so any frame renders in any order and always gives the same picture; `step` returns a new state and never changes the one it is given. Rendering reads it with `host.state()`. `host.layer(id)` gives another layer's evaluated props and transform at the same instant (connectors, followers). `host.valueAt(prop, t)` gives one of the layer's own props at another composition time (the particle emitter reads its rate and its particles' settings at their birth). The built-in `follow` node is an example: a dot following another layer on a spring.

A plugin should say who it is: `export const meta = { name, version, description, api: 1 }`. `api` is the plugin API it was written for; a Tramme with an older API refuses the plugin with a message rather than failing halfway. In TypeScript or with JSDoc, `@tramme/plugin` gives every type and `definePlugin()` for autocompletion.

A plugin can be installed on the user's device (Settings, Plugins: a `.js` module, or a `.trammeplugin` package, a zip of `plugin.js` and its own files such as fonts, LUTs and pictures), or kept there from a project with `library-add`. It is then offered in every project. Its tools, checks, workflows, kits and presets run in each project's sandbox. Its nodes, effects and modifiers are copied into the project's `plugins/` (with its own files) when a layer first uses one, so the project and its archive stay self-contained. `library-use` copies one by hand. An installed plugin says more about itself in `meta`: a stable `id` (`author/name`), a `version` (semver), a `licence`, an `author`, a `homepage`, and its `permissions`. Without them, an id is made from its name and its version is `0.0.0`.

```js
export const meta = {
  id: 'me/weather', name: 'Weather', version: '1.2.0', api: 1, licence: 'MIT',
  // what it may reach at authoring time; nothing when it declares nothing
  permissions: {
    network: ['https://api.weather.example'], // origins its tools may request, with ctx.fetch
    providers: ['generate'],                    // provider routes (/api/generate/…) called with the user's keys, which it never sees
    files: ['data/weather'],                    // project paths it may write beyond assets/
  },
};
```

The user is asked before a plugin is installed, and again when an update asks for more. An installed plugin's code never runs on the page: a project that holds a copy of one draws through the sandbox. A plugin whose tools or checks fail three times in a row is stopped until the editor opens again.

A node may declare `handles(props)`: points the viewport lets the user drag, in local space, each editing one property (`{ prop, at, kind: 'point' }` sets a vec2 to the point; `{ prop, at, kind: 'distance', from }` sets a number to the distance from `from`). Vector exports cannot run code: `export: { svg(props), lottie(props) }` gives SVG markup in local space and static Lottie shape items; without them the layer is left out with a warning.

A plugin may also export `presets`, ready-made layers offered in the add menu: `{ name, title, category, layer }` where `layer` is an ordinary layer (type, props, transform, effects), centred when it has no position. With `relative: true` its numbers are shares of the composition, so it fits any size and shape: the position (and its keys) in fractions of the width and the height (`[0.5, 0.5]` is the middle), every length (a prop or an effect setting in px, a gradient's centre and radius, a position wiggle's amplitude) in fractions of the shorter side (1 is 1080 px of a 1920 × 1080 film). Every built-in and shipped preset is written so. A preset may instead be an effect stack: `{ name, title, category, effects: [{ type, props }] }` — applying it pushes those effects onto every selected layer at once (ids made at apply time).

Nodes, effects, modifiers and tools may carry notes for the assistant, returned by `list_nodes`: `ai: { when, avoid, example }` (when to use it, what looks bad, an example of props or input).

### Tools

A plugin may also export `tools`: actions the assistant runs with `use_tool`, at authoring time (never during a render). A tool may analyse the media, compute data and lay out whole dressings. It saves what it computes as files under `assets/`, and changes the document only by returning operations, which join the assistant's proposal (validated, previewed, undoable).

```js
export const tools = [{
  name: 'demo.stars', title: 'Star field', description: 'scatters stars over the composition',
  input: { type: 'object', properties: { count: { type: 'integer', minimum: 1, maximum: 200 } }, required: ['count'] },
  ai: { when: 'a night sky or a festive background', avoid: 'more than 60 stars on a small format' },
  async run({ count }, ctx) {
    // ctx, all of it:
    //   doc: the document with the pending proposal applied (read only); compId: the composition the user is on;
    //   time: the editor's current time (s); selection: ids of the selected layers; registry: the document's vocabulary
    //   assetUrl(id): absolute URL of an asset's file; fileUrl(path): the same for any project file
    //   readText(path): a text file of the project (assets/, or a web scene's under scenes/<id>/), or null; files(): every file of the project (path, size)
    //   readFile(path): a file under assets/ as a Blob (a picture, a sound, a font), or null: the way a tool reads the project's media
    //     (its sandbox fetches nothing outside its own origin, so fetch(assetUrl(id)) fails); absent in the command line
    //   folderFiles?(folder): the files of a web scene's folder (scenes/<id>), whatever their type; absent in the command line
    //   writeFile(path, data): under assets/ (computed data), a plugin under plugins/ (.js, .mjs), or a web scene's text file under scenes/<id>/; returns the path
    //   renderStill(t, compId?): a JPEG data URL of a frame, pending proposal included
    //   transcript(assetId, { ask }?): the transcript of a sound or video asset (the user is asked to make it when missing)
    //   signal: aborted when the user stops the turn; progress(done, total, step?): how far a long tool is
    //   packFile(path): a data file beside a shipped pack (plugins/<pack>/), for the packs only
    //   fitText?(text, { width, lines?, max, min, weight?, tracking?, font? }): the text sized and broken to the width as the recipes do it: balanced lines, then smaller down to min, then an ellipsis ({ size, lines, text, width, cut })
    //   readableColor?(names, ratio, fallback, against?): a colour that stands out from against (a colour or @token, the composition's background by default) by ratio (3 shapes, 4.5 type): the first named colour token that does, another, fallback, or white or near-black
    //   readNumber?(text, { decimalComma? }?): a number as people write it (« 12,5 », « 1 200 », « −3 », « 12 % », « 3,2 M ») with its unit, or null
    //   safeArea?(width?, height?): where text is safe in the composition (or a frame of that size): title safe, or clear of the platforms' interface in a vertical frame
    //   fetch(url, init): an installed plugin's declared requests (meta.permissions), a Response
    const ops = [/* JSON Patch operations on ctx.doc */];
    return { text: `${count} stars`, ops, label: 'Star field' };
  },
}];
```

Effects can be written in GLSL: `gl: { code }` defines `vec4 effect(vec2 uv)`, reading `uImage` (premultiplied), `uRes` (pixels), `uScale` (pixels per composition pixel), `uTime`, `uLayerTime` (since the layer's in point), `uFrame` (the frame's index), `uDuration` (the layer's duration; the composition's for a finishing effect), `uAspect` (the composition's width over height), `uSeed` (in [0, 1), the same for a layer from frame to frame), `uBox` (the layer's box in the picture, in uv: x0, y0, x1, y1, y up as uv runs; the whole frame for a finishing effect, so a sweep or a gleam keys to the layer), and `u_<prop>` for each property (`float` for number, bool and enum (its rank), `vec2`, `vec4` for a colour, `sampler2D` for a `layer` prop). On a layer (`stage: 'layer'`) it runs on the layer drawn alone; as a finishing effect (`stage: 'finish'`), on the composed frame in linear light, before the glow and the grain.

An effect may run in several passes: `gl: { passes: [{ code, scale }] }`. Each pass reads `uImage` (the previous pass's result; the effect's input for the first) and `uSource` (the effect's input), and may run at half or a quarter of the size (`scale: 0.5` or `0.25`; `uRes` is then its own size and `uScale` follows it): a large blur, a thresholded glow, a trail. A pass may include the shared GLSL library by name, on a line of its own: `#include <blur>` (`blur1d(img, uv, dir, sigma, res)`, a gaussian along one direction), `<noise>` (`hash12`, `valueNoise`), `<color>` (`srgbToLinear`, `linearToSrgb`, `linearToOklab`, `oklabToLinear`), `<sdf>` (`sdCircle`, `sdBox`, `sdRoundBox`). Passes work for layer and finishing effects, on the page and in the plugin sandbox. An effect may give both `canvas2d.filter` and `gl` (as blur, shadow and glow do): the canvas filter draws it where the browser's canvas has filters (faster on a machine without a graphics card), the GLSL where it has none (Safari), to the same picture.

```js
export const effects = [{
  type: 'demo.scanlines', title: 'Scanlines', category: 'Finishing', stage: 'finish',
  props: { amount: { type: 'number', default: 0.3, min: 0, max: 1 } },
  gl: { code: `vec4 effect(vec2 uv) { vec4 c = texture(uImage, uv); return c * (1.0 - u_amount * step(0.5, fract(uv.y * uRes.y / (3.0 * uScale)))); }` },
}];
```

An effect may be a transition between two shots: `transition: true`, with a `from` setting of type `layer` (the outgoing shot, which the layer overlaps) and a `duration` in seconds counted from the layer's in point; `uLayerTime / u_duration` is its progress, `u_from` the outgoing picture. Tramme then treats it as its own `fx.transition`: the editor puts it on a cut (the overlap taken from the files' handles), the timeline shows its band and stretches it, the shots' sounds cross over it (unless a `sound` setting is false), and a shot taken away takes away the transitions that come from it. A type that declares `transition` without both settings is refused when the plugin loads. Every transition also has four settings the engine adds and applies itself, so a type does not declare them (one that names them is refused): `curve` (`linear`, `easeIn`, `easeOut`, `easeInOut`: the progress the shader reads is already eased), `mirror` (`none`, `horizontal`, `vertical`: the pattern mirrored, the pictures given to the shader flipped and its result flipped back), `reversed` (played backwards: the shader gets the two pictures swapped and its progress from 1 to 0, so each shot keeps its place) and `cutAt` (0 to 1, where the cut falls in the window; the editor places and moves the transition by it). Three more make any transition a layer's entrance or exit alone: `edge` (`start`: from the layer's in point; `end`: up to its out point) and `other`, what it runs with (`shot`: the outgoing shot at a cut, the default; `over`: the layer named by `from`, this one laid over it; `colour`: the plain `colour`; `empty`: nothing). Only a transition at the start with a shot is a cut: the timeline's overlap, the sounds that cross and the cut tools go by those alone. Its sound has three more: `soundCurve` (`equalPower`, the default, `linear`, `sCurve`, `cut`: how the two shots' sounds cross over the window), `soundShift` (seconds, -2 to 2: before 0 the incoming sound starts that much before its picture, earlier in its file; after 0 the outgoing sound runs on after its picture) and `sfx`, the sound layer laid with the transition: it goes when the transition goes, and taken away alone it leaves the transition. Whatever they are, the first frame of the window is the outgoing shot's and the last the incoming one's, as long as the shader returns `u_from` at progress 0 and its own picture at 1.

The built-in `fx.transition` of kind `luma` opens along a grey picture, dark first: its `map`, a layer (usually hidden: an image or a video of your own, which the inspector brings in from the field), or, without one, its `pattern`, one of 24 the shader draws itself: `ink`, `pour`, `smoke`, `brush`, `tear`, `fabric`, `shards`, `iris`, `clock`, `diamond`, `blinds`, `checker`, `dissolve`, `clouds`, `ripples`, `spiral`, `dots`, `diagonal`, `doors`, `cross`, `waves`, `honeycomb`, `cracks`, `bubbles`. `softness` is the width of its edge. Its moves (`push`, `slide`, `whip`, `zoom`) are blurred as a camera would blur them, the shutter open half of each frame (`blur` multiplies it). Given the shots' own movement at the cut, `motion` (pixels a second) and `motionZoom` (how many times their size a second), which the editor measures, `push`, `slide` and `whip` go its way, `push` and `slide` leave and arrive at its speed, and `zoom` at its pace of growing.

The built-in `fx.morph` is a transition between two scenes, two `comp` layers one after the other: over its window the layers at the top of the two compositions are paired by their name (or by `links`, written "logo = mark, title = heading": a layer of the scene before = one of this scene), and each pair goes from its state in the first scene to its state in the second, its transformation, numbers, colours and paths of as many points interpolated; what does not interpolate (a text, another kind of layer, other effects) dissolves at the moving place, and a layer without a pair fades out or in. The renderer draws it from both scenes; at its first frame it is the first scene, at its last the second.

```js
export const effects = [{
  type: 'demo.iris', title: 'Iris', category: 'Transitions', stage: 'layer', transition: true,
  props: { from: { type: 'layer', default: null, nullable: true }, duration: { type: 'number', default: 0.6, min: 0.04 } },
  gl: { code: `vec4 effect(vec2 uv) { float p = clamp(uLayerTime / max(u_duration, 0.001), 0.0, 1.0); float r = distance(uv, vec2(0.5)) / 0.75; return r < p ? texture(uImage, uv) : texture(u_from, uv); }` },
}];
```

In the editor's preview, a node or effect that fails is drawn as a red frame and named in the error bar; the rest of the frame renders. Exports and stills keep failing, so a broken film is never delivered.

`input` is a JSON Schema of an object; the input is checked against it before `run` (required keys, types, enums, bounds). `run` returns a string, or `{ text, images: [{ url, caption }], ops, label, reload }`: `images` are data URLs shown to the assistant and the user, `reload` lists assets whose files the tool rewrote.

Tools also appear in the chat's `/` menu, with a form generated from `input` (`title` as the label; `format: 'asset'` with `assetType` picks an asset, `format: 'layer'` a layer). Once the required fields are filled, the tool runs at once without a model; words written after the command send it to the assistant instead.

In the editor, a project plugin's authoring code runs in a sandbox of its own: one worker per project, with no page rights: no DOM, no `window`, Canvas2D or WebGL2 on an `OffscreenCanvas` for drawing, and a network that reaches the project's own origin only, plus what `ctx.fetch` allows of the origins and provider routes the plugin declared in `meta.permissions` (a plugin that declares none has no `ctx.fetch`). The tools and checks cross a message bridge for what they need — the document, the project's files, stills, transcripts — and the nodes are drawn there too: each frame the engine sends a layer's evaluated props, the frame's numbers and the other layers' data, and one picture comes back, drawn over the layer's bounds, with its outline as SVG path data and its viewport handles as plain data (a first pass defers, so exports and stills wait for the exact picture while the preview keeps the last one). A node's vector export (`svg`, `lottie`) is computed in the sandbox and primed before a conversion reads it. The assistant's surface does not change: `use_tool` and `list_nodes` speak in names and schemas as before. What still runs on the page, said plainly: the module's load, the modifiers, the Canvas2D effects, and the stepping of simulations — the tail of the isolation plan ([plugin-isolation.md](plugin-isolation.md)). The command line keeps its own rule: it loads plugins in Node, with a local tool's rights.

A plugin may also export `checks`: quality checks run by the `check` tool (assistant and `/check`) next to the built-in ones (text size, reading time, safe zone, overlapping text, text crossing an element, text over a person or on a busy area, low contrast behind text, crowded entrances, still stretches, transitions on most cuts, of more than two families or too long for the music's beat). A check reads the composition sampled four times a second, each layer placed in composition space as it is drawn (through its groups, its nested compositions and the composition camera's zoom and pan; a nested composition with a background carries its frame as `plate`), and returns issues:

```js
export const checks = [{
  name: 'brand.logo', description: 'the logo stays on screen',
  run({ samples, comp }) {
    const missing = samples.filter((s) => !s.layers.some((p) => p.id === 'logo' && p.opacity > 0.5));
    return missing.length ? [{ check: 'brand.logo', severity: 'warning', t: missing[0].t, message: `the logo is missing at ${missing[0].t} s` }] : [];
  },
}];
```

Each sample is `{ t, layers }`; a placed layer has `id`, `layer`, `node`, `props`, `opacity` (with its parents'), `box` (composition pixels) and, for text, `text` and `textSize` (the height of the type on screen).

A plugin may also export `kits`: style kits applied by the `kit` tool, as design tokens. The recipes (`kinetic-title`, `bar-chart`, `stat`, `transition`, `quote`, `logo-reveal`, `list`, `timeline`, `split-screen`, `map-journey`) and the dressings read these token names: `plate`, `ink`, `accent`, `accent2` (colours), `enter`, `exit` (curves), `pace` (seconds of an entrance), `stagger` (seconds between siblings). A kit may also name a `font` (`family`, `url` of a woff2, optional `weight` range): applying it fetches the file once and keeps it in the project as a font asset, so the film holds its voice offline too.

A kit has two versions: its `scheme` says which its own tokens make (`light`, the default, or `dark`), and `other` holds the tokens that change for the other one (usually `plate`, `ink` and the accents); the `kit` tool's `scheme` input picks one. A kit may also say what goes with it in `with`: the `transition` the recipes cut with (`wipe`, `circle`, `bars` or `flash`), the `background` surface it can lay under the film (a kind of the `surface` tool), and two sounds of the library by id, the `cut` a transition takes and a music `bed`. Applying the kit keeps them as string tokens (`kitTransition`, `kitBackground`, `kitCut`, `kitBed`) that the tools read as their defaults.

```js
export const kits = [{
  name: 'brand', title: 'Our brand', description: 'navy and coral, brisk',
  tokens: { plate: { type: 'color', value: '#0B1B3F' }, ink: { type: 'color', value: '#FFFFFF' }, accent: { type: 'color', value: '#FF6F59' },
    enter: { type: 'ease', value: [0.16, 1, 0.3, 1] }, pace: { type: 'number', value: 0.5 }, stagger: { type: 'number', value: 0.05 } },
  scheme: 'dark', other: { plate: { type: 'color', value: '#F5F1EA' }, ink: { type: 'color', value: '#0B1B3F' } },
  with: { transition: 'wipe', background: 'mesh', cut: 'synth-swoosh', bed: 'synth-bed-corporate' },
}];
```

A plugin may also export `prompts`: workflows the user picks in the `/` menu, whose instructions guide the assistant for one kind of result. The editor's own ones cover the usual passes (a film from a brief, the sources read, a talking video dressed, a review, the motion polished, a sound design, shorts, a transcript, the silences cut, the edit on the beats, a still saved).

```js
export const prompts = [{
  name: 'night', title: 'Night sky', description: 'a whole night scene',
  prompt: 'Build a night sky: a gradient background, a star field (demo.stars), a moon that rises slowly. Check the result at 0 s and at the end.',
}];
```

## Typefaces

The editor ships no typeface. Two tools of its vocabulary (the assistant runs them with `use_tool`, you from the `/` menu) bring open ones into a project:

- `typefaces` looks for families by character ("condensed grotesque, heavy, for titles") in a catalogue of about 2,000 open families (Fontsource, under the OFL, Apache, MIT, CC0, Unlicense or UFL licences). It lists them with their weights, axes, scripts, licence and the families they pair with, and draws a specimen sheet in their own letters with the same text path as the render. Given the `text`, it keeps to the families whose letters cover it (accents, Cyrillic, Greek, Arabic, Hebrew, Japanese…).
- `typeface-use` fetches the chosen family's files at a pinned version of Fontsource (5.3.0, from jsDelivr), writes them under `assets/fonts/` with a record `assets/fonts/<family>.json` (family, licence, source, version, files, roles) and adds `font` assets. A variable family comes as one file for its whole weight range, a static one as one file per weight. The asset id is `font-<family>`, with the script, the weight (a static one other than 400) and `-italic` added when they differ. Role `display` names the asset "Family (display)" and `text` "Family (text)": the recipes write headlines in the display face and everything else in the text face, and a film with a single font uses it for both. Nothing is written unless every file was downloaded.

The catalogue is the static file `apps/editor/data/typefaces.json`, generated by `pnpm typefaces:catalogue` from the Fontsource list, the axes of its variable families, the tags their data gives and the character written by hand in `scripts/typefaces/character.json`. Run it again to refresh the list or after editing that file; it needs the network and writes nothing if anything fails.

## Film plan and style frames

Before building a film or dressing a video, the assistant writes a plan and has the look drawn. Both are tools of the vocabulary (`use_tool` for the assistant, the `/` menu for you); the document changes only through the operations they return.

- `film-plan` writes `assets/film-plan.json` (also a `json` asset, `film-plan`). Its fields: `idea` (the story in a few sentences); `kinds` (2 to 5 of `interface`, `type`, `object`, `data`, `diagram`, `photo`, `3d`, `character`, `map`: kinds of picture, never layouts); `scenes` (`id` made from the name, `name`, `kind`, `idea`, and optionally `hero`, `comp`, `seconds`); `directions` (one to three, each with `name`, `type`, `palette`, `light`, `materials`, `framing`, written precisely); `example` (a kind and what it stands for, when you gave an example to match: its kind takes a third of the scenes at most). The tool puts what is wrong with the variety under `To fix:` and still writes the plan: no kind twice in a row, at least three kinds in a film of four scenes or more, none on more than half the scenes. A call again keeps the `frames` and the `target` set by `style-frames`.
- `style-frames` has an image model draw a finished frame of the film for each direction (up to the **Style frames** setting: Off, 2 or 3, 2 by default; each frame is a paid generation and counts against the turn's allowance), for the hero scene or the scene it is given. With one direction, the setting is the number of takes of it. `over: "frame"` draws over a still of the video, which OpenAI or Gemini restyle: the case of dressing a video. When you are there you pick the frame; when the assistant is alone the frames are held for the session and it keeps the strongest with `keep: "takes-…:<n>"`. A kept frame is written to `assets/frames/<scene>-<direction>.<ext>` with a record beside it (`.json`: prompt, provider, model, direction, scene). It is the film's **target**: the plan's `target` and `frames` name it, its direction comes first, and its palette becomes the colour tokens `picture1…`, `plate`, `ink` and `accent` (the ink always reads on the plate). A frame is never an asset of the document and never a layer: the film is built in layers to match it, the words read in it are retyped as text layers, its lettering is matched with `typefaces` (`compare` takes the frame, which fills the first cell of the sheet), and its plates and objects are made again without words with `generate-image` (`reference: "assets/frames/…"`).
- The `check` tool adds a line when consecutive scenes are built in one form (read from what each scene's composition is made of: `ui.*` layers, charts, text set large, pictures, solids, maps) and when a scene is built in another kind than the plan gave it. The form is a heuristic: it points, it does not judge.
- Until a project has a plan, the assistant gets three starting points drawn for it from a pool of angles on a subject (one object followed, the figures made physical, seen from above…), the same for every turn of the project and different in another: its directions start from them, so the same brief in two projects gives two films. An angle that does not suit the subject is replaced by one just as far from the obvious.
- The assistant reads the plan (the idea, the kinds, one line per scene, the kept direction and the target) beside the brief in its instructions. The Studio's **Direction** panel shows the target, the idea and each scene with its kind, and a button to ask for other frames.

## Surfaces

`surface` lays a texture or a light drawn by the engine: a `shader` layer covering the composition, centred, with the preset's blend, free and the same on every render (each preset is a pure function of the layer's time, its size and its settings: no clock, no random state, nothing assumes a format). Nine presets: `grain` (a film grain redrawn 24 times a second, over), `paper` (fibres and tooth, under), `halftone` (a dot screen at 45 degrees, under, `p3` is the cell in px), `gradient` (soft blobs drifting between the two colours, under), `glow` (soft lights in the second colour, over, additive), `ribbons` (thin bands of light bent by sine fields, over), `grid` (a perspective floor fading to the horizon, under), `bokeh` (out-of-focus discs drifting up, over) and `caustics` (the light of water, under). The colours are the tokens `plate` and `accent` when the project has them (`@plate`, `@accent`), else the ones given (`colors`), else the preset's own; `amount` is `p1` and `speed` is `p2`. A surface under the content goes first in the order, one over it last. `at` and `duration` limit it to a span. The layer also records `names`, the names of `p1` to `p4` (`Amount`, `Speed` or, for a looping one, `Cycles`, the halftone's `Cell`, the stripes' `Width`, a loop's `Loop (s)`; null for one the preset does not read), which the inspector shows in place of p1 to p4, hiding the nulls.

## The charter and the moments

`charter` ("Graphic charter") sets the one graphic world of a dressed video before its first insert: the colour tokens `plate`, `ink`, `accent` and `accent2`, and the composition `charter-backdrop`. The colours come from a frame of the footage (`video`, the one the composition plays longest by default; `at`, 1 s by default): the accent is its most vivid colour made vivid enough to carry a word, the plate the hue of the room taken deep (`tone` `dark`, the default) or pale (`light`), the ink reads on it; `plate`, `ink` and `accent` set them by hand. The backdrop is the surface `under` (`gradient` by default) between the plate and the accent and the passes `over` (`grain` by default). `backdrop: [{ at, duration }]` lays a `comp` layer of it on top of the stack over each span, for a full-frame insert's content to go above it; run with `backdrop` alone, the charter stays as it is.

`moments` ("Moments for inserts") reads what the composition says: the transcripts of the media it plays (the edit's first), a file's words mapped through each layer playing it (its `start` in the file, its `rate`, its span). It lists the moments worth an insert, each with its beats (the words it turns on and when each is said): `figure`, `comparison` (two figures in a sentence, a word such as "contre", "plutôt que", "than", two opposites such as "gagner" and "perdre", or a "mais" inside the sentence), `cause` ("si … alors", "if … then", "parce que", "because"), `list` (three items or more between commas), `name` (the capitals inside a sentence, or two names joined by "et" at its start), `question` (a question mark, or a word that asks near the start: "comment", "pourquoi", "how") and `part` (a word that opens one, an ordinal near the start, a pause of 1.2 s before), then the stretches of 10 s with none. `kinetic-title` with `spoken` enters each word as it is said, the title found near its `at` (up to six words said between two of its words: a title says it shorter than the voice).

`coverage` reads the face's time over a talking video: a stretch of 12 s or more with only the speaker on screen (a warning past 20 s), the speaker hidden under the inserts for 15 s or more (a warning from 25 s), and the face seen less than 40 % of the time. Once the speaker's file has its subjects analysis, a moment the footage shows nobody (an edited video at one of its own inserts) counts neither way, and a face under a plate drawn between it and a text is not covered by the text.

Three checks read the same words over a talking video (the media that fills the frame in most samples is the speaker): `word-sync`, a text of eight words at most appearing more than 0.5 s after its words are said (a warning), or more than 2 s before (a note); `insert-still`, an insert (the dressing, words alone left out, covering a quarter of the frame or more for 1 s) where nothing but a texture or particles changes for 2.5 s; `insert-form`, two inserts in a row whose largest layer is the same kind of picture in the same place. Their warnings block `critique`, and over a talking video its measured stillness is a defect from 3 s instead of 4.

## Stock

`stock` searches the free libraries and keeps the chosen file under `assets/stock/` with a record `assets/stock/<name>.json` (`source`, `id`, `kind`, `title`, `author`, `license`, `landing`, `url`). Kinds and libraries, the best first: `texture` (Poly Haven, then ambientCG: the colour map), `hdri` (Poly Haven: the tonemapped picture, kept as an image asset that is not placed, its record marked `env`), `model` (Poly Haven: the glTF and its buffers packed into one `.glb`, textures left out, kept as a `model` asset and a `model.3d` layer), `photo` (Pexels, then Openverse) and `clip` (Pexels). Pexels needs its key, connected in the settings and held by the server; ambientCG is asked through the server too (it sends no CORS headers); the others are asked from the editor. Each search gives every library 8 seconds, shows at most 8 results on a contact sheet, and says which library did not answer. Only what may be used, shown and changed is shown: CC0, public domain, CC BY (the credit is kept) and the Pexels licence; never share-alike, no-derivatives or non-commercial. Keeping the same result twice adds nothing: the record's `source` and `id` decide. The `real` kind (a real brand's logo, a person, a product, searched on Wikimedia Commons) asks you first; in a turn left alone nothing is fetched, and the end of the turn lists what was wanted. The `credits` tool writes `assets/CREDITS.md` (the sounds, then every picture, clip, texture and model kept with a licence or made by a provider) and `assets/sounds/CREDITS.md` for the sounds.

An object a noun of the script stands for is made with `generate-image` and `object: true`: one subject on a flat ground, cut out with the matte of `remove-bg`, a transparent PNG (record `object: true, kept`: the share of the picture kept) placed whole at 60 % of the frame's shorter side, in the style of the kept style frame when the film plan has one. A cutout that kept under 3 % or over 92 % of the picture is kept for you to judge and reported as looking wrong.

## Tilts, the corner pin and the push-in

A point's keyframes (a `vec2`, like a position) may take `bend`: the curve's handles, relative to the key's value, `out` towards the next key and `in` from the one before (`{ "t": 0, "v": [50, 150], "bend": { "out": [0, -120] } }`). The point then follows that curve at an even speed along it, its pace set by the ease; without them it goes straight, as before. A transform's `orient` (`true`) turns the layer with the way it moves: its `rotation` is added to its position's direction at each instant (read a little further on while it stands still; nothing added when it never moves). Lottie keeps both (`to`, `ti`, `ao`); the animated SVG samples them.

A layer's transform has two more properties, `rotationX` and `rotationY` (degrees, 0 by default: a document written before them renders exactly as before). They turn the layer around its horizontal or vertical axis through its anchor, seen from the composition camera's perspective (its `perspective`, 1000 px without a camera): a positive `rotationX` brings the bottom toward the viewer, a positive `rotationY` sends the right side away. A tilted layer, or a layer carrying `fx.pin`, is drawn alone as it would be flat, then carried onto its quad by one WebGL pass; a group is flattened into its picture first, so its children are warped together. At 90 degrees a layer is edge on and nothing shows; a layer with a corner at or behind the eye is not drawn. The checks read a tilted layer through its projected quad (its box, and its type as high as the quad's left edge), the viewport outlines it with its quad, and the Lottie and SVG exports draw it flat and say so.

`skewX` and `skewY` (degrees, 0 by default, between −85 and 85) slant a layer in its own plane: with `skewX` its points lean right as they go down (its top goes left of its bottom), with `skewY` they go down as they go right. The slant comes after the turn and before the scale, about the anchor; the SVG export keeps it, the Lottie export draws the layer without it and says so.

`fx.pin` (the corner pin) carries the layer's box onto four corners in composition pixels (`tl`, `tr`, `br`, `bl`; all four equal means not set). The `pin` tool adds it: with `corners`, or with `onto`, another layer whose projected quad is sampled every tenth of a second and keyed on the four corners. The pin ignores the composition camera.

`push-in` keys the composition camera onto a layer: the zoom that makes it fill 0.6 of the frame (1.1 to 3), raised until its smallest text reads when it can be, the pan that centres it without the frame leaving the composition, held 1.2 s and, by default, back. A composition without a camera gets one at the defaults. A layer that is off the frame, hidden at that time or larger than the frame gets a text and no operation.

## Scene builders

A scene builder is a short script that makes the layers of one composition: `assets/builds/<name>.js`, run by `build_scene` in the project's sandbox. The same call writes it (`content`) or changes it (`edits`: `{ find, content }` pairs, in order) before it builds, so a round of changes is one call. Its default export receives the kit `k`; every layer it adds goes into the composition, bottom first, and replaces the layers the same script built last time (its record, `assets/builds/<name>.json`, keeps their ids and hashes). The composition's other layers — a sound a tool placed, a layer the user added — stay where they are. A layer the script built and someone changed since stops the build, with its id: bring the change into the script, then build with `overwrite: true`. To change the scene, change the script and build again in one call; the script is the scene.

- `k.width`, `k.height`, `k.cx`, `k.cy`, `k.fps`, `k.duration`, `k.tokens` (names), `k.assets` (`{ id: { type, family?, name? } }`).
- `k.add(type, o)` adds a layer of any type. `o` is one object: `id` or `name` (the id is made from it, unique), the transform's keys (`position`, `anchor`, `scale` — a number is both axes —, `rotation`, `opacity`, `depth`, `rotationX`, `rotationY`, `skewX`, `skewY`), the layer's keys (`in`, `out`, `visible`, `clip`, `blend`, `masks`, `styles`, `params`, `overrides`, `distribute`), `effects` and `fx` (lists of `{ type, props }`, ids made), and everything else is the layer's props. Shorthands: `k.text(text, o)` (baseline `middle` unless given), `k.rect(o)`, `k.ellipse(o)`, `k.path(o)`, `k.image(asset, o)`, `k.video(asset, o)`, `k.comp(compId, o)`, `k.sound(asset, at, o)`. Each returns the id.
- `k.group(ids, o)` puts layers in a group (they leave the root); its children are drawn in its space.
- `k.key([t, v, ease?], …)` writes keyframes. A `"hold"` anywhere puts every key between two frames, so the motion blur never blends two values (typed text, a caret's jumps, a colour switch).
- `k.ease(name)` is the document's token `"@name"` when it has one, else the house curve (`out`, `in`, `std`, `back`).
- `k.enter(t, { at, dx, dy, from, blur, dur, ease, opacity, drift: { until, dx, dy, scale }, exit: { t, dx, dy, to, blur, dur } })` gives `opacity`, `position`, `scale` and an entrance blur to spread in a layer's options: a fade out of a blur from an offset and a scale, landing at `at`, drifting slowly after it lands until `until` when `drift` is given (a few pixels, a scale to 1.03: a hold is never frozen, and the check counts frozen frames), and leaving from there when `exit` is given.
- `k.typing(text, t, cps)` gives `{ text, times, end }`: the text's keyframes typed from `t`, the time each prefix appears, the end. `k.measure(text, { font, size, weight, tracking, italic })` is the width in pixels of the widest line, measured with the project's font asset as the engine draws it: place a caret, centre a line made of words, fit a box.
- `k.blur(radius)`, `k.shadow({ color, blur, offset })` are effects. `k.set({ duration, background, markers, camera, motionBlur })` sets the composition's own fields.

```js
export default function (k) {
  const line = 'One prompt away', font = 'display', size = 84;
  const w = k.measure(line, { font, size, weight: 600 });
  k.rect({ name: 'Paper', size: [k.width, k.height], position: [k.cx, k.cy], fill: '@paper' });
  const typed = k.typing(line, 0.4, 24);
  k.text(typed.text, { name: 'Line', font, size, weight: 600, color: '@ink', position: [k.cx - w / 2, k.cy] });
  // the caret after each letter typed
  k.rect({ name: 'Caret', size: [3, 96], fill: '@accent',
    position: k.key(...typed.times.map((t, i) => [t, [k.cx - w / 2 + k.measure(line.slice(0, i), { font, size, weight: 600 }) + 6, k.cy], 'hold'])) });
  k.image('logo', { size: [220, 220], ...k.enter(typed.end + 0.2, { at: [k.cx, k.cy - 200], dy: 30, from: 0.9, drift: { until: typed.end + 2, scale: 1.03 } }) });
  k.set({ duration: typed.end + 2 });
}
```

## Operations

Every change is a list of JSON Patch operations (RFC 6902) on JSON Pointer paths: `add`, `remove`, `replace`, `move`, `test`. For example, animating a layer's opacity:

```json
[{ "op": "add", "path": "/compositions/main/layers/title/transform/opacity",
   "value": { "$k": [{ "t": 0, "v": 0 }, { "t": 0.4, "v": 1, "ease": "@swift" }] } }]
```

`add` on an existing object key replaces it; on an array, it inserts at the index (`-` for the end). To add a layer: add `/compositions/<c>/layers/<id>`, then insert the id in `order` or in its group's `children`. To delete it: remove it from its array, then delete the entry (and its descendants). A batch is applied all or nothing, then validated; each batch is undone in one step.

## Interface pieces, finance charts and the comparison

The **interface** pack (`plugins/interface.js`) has ten nodes in a light and a dark palette, sized from their `width` on an 8 pt grid (`scale` 0.5 to 2): `ui.row`, `ui.plan`, `ui.cart`, `ui.ring`, `ui.bar`, `ui.badge`, `ui.toast`, `ui.toggle`, `ui.button`, `ui.table`. Each node's box hangs from its top edge, so a stack of them does not overlap. The `screen` tool reads the size of the screen that `device-screen` made (from its clip, never a copy of its code), stacks the pieces from the top with their entrances, sets the screen's colour for the theme and leaves out what does not fit, saying how many and the height they needed. `ui.cart` formats its amounts for its `locale` (the document holds no language); `ui.toast` carries ten Lucide glyphs of its own.

The **charts** pack (1.2) adds `chart.candles` (open, high, low, close, appearing left to right, the last close tagged) and `chart.price` (a line with a gradient under it, markers at named moments, the last value tagged), both on a scale that holds the lowest low and the highest high, never from zero. `chart.line` and `chart.price` now read plain numbers.

`compare` draws the render of a moment, a target (the kept style frame, an image asset or a project path) and their difference on one sheet, and scores the likeness 0 to 100 in palette (the main colours' distance in Lab), layout (the correlation of where each is busy, 16 × 9) and light (the overlap of the luma histograms), with up to three sentences on what differs most. A target of other proportions is fitted to cover and the text says so. The measure is in `@tramme/core` (`pictureDiff`, `likeness`), the one `tramme compare` uses.

## The critic and the takes

`critique` ("Review the film") has the film reviewed by a model that did not make it, in a fresh context: one request with no tools and no history, on the turn's own route (the strongest Claude listed now, the one recommended or else the newest Opus, on the server and with the companion's Claude, the turn's model elsewhere; a local model without vision gets only the measures). It first measures what done means (`apps/editor/src/critic/done.ts`): material in every scene, a type hierarchy, no bare stretch over 20 s in a talking video, a hero, an ending, transitions, sound, nothing provisional, text readable. These are never overruled: the verdict is `done` only when none is missing and the critic says done. The critic sees the facts, the plan, the kept style frame and strips of four frames over 0.6 s around every cut, entrance, hero marker and coverage gap (12 at most, three to a picture), and answers strict JSON: a verdict, a score and at most three fixes. The setting *Critic rounds* (0 to 4, 2 by default, 0 turns it off) bounds the consults of one turn; the consults' tokens are counted apart in the turn's usage (`consults`) and `bench/usage.ts` prints them as a `critic` column.

`scene-takes` copies a scene that the critic named twice into `<comp>~take2` (and `~take3`), to be rebuilt differently; `critique { takes }` compares them in one consult, and `scene-takes { keep }` points the root at the kept composition and removes the others and the original.

## Scene by scene

The film plan's scenes carry `comp` (the composition the scene is built in, which the root plays), `brief` (what its builder needs beyond the plan: words, figures, sources, length) and `status` (`todo`, `built`, `failed`). The `scene-done` tool marks a scene built. When the director's turn writes a plan with three scenes or more to build and the setting *Scenes built apart* is on (the default), the turn stops at the root and each scene is built in its own turn: no history, the same system prompt (so its cached part is shared), a prompt with the brief, the plan and the neighbours' names only, and a scope that keeps its proposals to its composition and its takes (another composition, the root, and an existing asset or token are refused, the whole call with them). A scene that does not call `scene-done` is `failed` and the next one starts; a stop keeps what is built. A last turn, in the director's conversation, assembles: transitions, sound, `critique`, the summary. Each scene's turn ends with its own usage line (`scene`), shown under the scene's name in the Studio's notes and priced apart by `node bench/usage.ts`.

## The library of references

`references` reads, in words, what makes a frame or a cut work and the faults to avoid: 58 principles and 22 faults in `apps/editor/data/references.json` (closed tags, no media, at most 900 characters each, copied by the build to `dist/references/catalogue.json` and loaded on first use). It searches by words (the same normalisation as the typeface search, `apps/editor/src/words.ts`) and, when nothing matches, gives the entries of the nearest tag and says so. It also reads the films the user kept and warns when the last five converge on one look (palette, typefaces, kinds of picture), ranking them lower. `reference-keep` writes the film of the project to the library shared by the projects as `reference-<project>.js`, with the reasons it works in words (at least 80 characters) and the facts read from the document; keeping it again replaces it. The critic's instructions carry the titles of the faults. The references stay out of the cached prompt: the assistant reads them through the tool, a few entries at a time.

## Start from a reference

The user gives a reference (a video, a gif or a Lottie) and adds their own assets (a logo, screens, footage, pictures, words). The film is the same video made around those assets: the reference's scenes, pace, cuts on the music, layouts, moves, transitions, palette and type, with the user's assets wherever the reference showed its own content. The reference's words, logos, footage and pictures never enter the film. `/remake` starts it.

- An asset marked `reference: true` is a video, a gif (an `image` asset whose file ends in `.gif`) or a Lottie (a `json` asset). It is read, never shown: a layer that shows it fails validation, and the inspector's pickers leave it out.
- `read-reference` reads it (an asset, or `url`: a link to the file itself, kept under `assets/references/` as the reference; the page of a streaming site is not read) once and saves the reading as `assets/references/<name>.reference.json` (a `json` asset, `reading-<reference>`). A video is cut on its shots (the shots tool's detection), its music read (tempo, beats, bars), its camera measured on its pixels (push-in, pull-out, pan, tilt), its colours taken from its middle frames, and a model that sees reads a strip of three frames of each shot; a Lottie is read exactly from its layers and keyframes, without a model. The reading holds `scenes` (each with `start`, `end`, `onBeat` (`bar`, `beat` from 0, for a cut on a beat), `kind` (a kind of the film plan), `what`, `ground`, `slots`, `moves`, `transition`, `text`), `palette`, `type` (`description`, `serif`, `weight`, `case`, `nearest`: the nearest typefaces of the catalogue), `tempo`, `beats`, `bars`, and `texts`: the words seen in the reference, kept only to check the film never shows them.
- A slot is a place where content sits: `role` (`logo`, `headline`, `text`, `screenshot`, `photo`, `video`, `product`, `person`, `figure`, `shape`), `box` (x, y, width, height in 0..1 of the frame), `enter` (`none`, `fade`, `rise`, `fall`, `slide`, `scale`, `pop`, `mask`, `type-on`, `blur`) at `at` seconds from the scene's start, `words` for a text. The user's assets are proposed by role: the logo in every logo slot, a screen in a screen, a portrait for a person, each other picture once while an unused one fits. Text slots take the user's words (`fill: "words"`), figures and shapes are built (`build`); a slot nothing fits is `missing`, filled in this order: an asset the user adds, a picture made by `generate-image` behind its gate, or a plain type treatment.
- Before anything is made, the reading is shown as an outline (in the conversation, or a dialog): a still of each scene, its length and its cut, what it does, and an asset picker for each slot. The user corrects a scene, removes it or merges it with the next, then accepts. The setting *Make videos from a reference without showing its reading first* (Assistant) skips it, and a turn left alone never stops on it.
- `film-plan` with `reference` (the reading's asset id) writes one scene per scene of the reading, each with `follows` (the reading's scene) and `reference` (that scene in lines: its slots with the assets named, its moves, its transition), timed on the user's music when the project holds an analysis of a sound that is no reference (each cut on a beat lands at the same place of the bar), on the reference's timing otherwise. Without directions, the reference's: its palette and type (the nearest typeface named), its grounds, its framing. The plan's variety checks do not apply: the reference decides how its scenes alternate. A reading not accepted yet is refused.
- `critique` measures a film made from a reference against its reading: a scene missing, a length off by more than a tenth, a cut off its beat, an empty slot and a word or name of the reference in the film are measured defects; a slot far from its place, a move or a transition not made are suggestions (read from the layers' keyframes). It shows the critic the reference's frame beside the film's at the middle of a few scenes, and asks what keeps them from reading as the same video, never for the reference's content.

## Web scenes

A `webscene` layer renders a self-contained folder `scenes/<id>/` (with `scene.json` and an HTML entry) deterministically frame by frame. Use `webscene` whenever custom pixel-level rendering beats assembling built-in primitives: procedural WebGL2/GLSL 3D raymarching, generative bento or geometric grids, bespoke data-viz/UI choreography, expressive character-by-character kinetic typography, or custom optical shaders.

- Import `{ sceneController, clamp, lerp, invLerp, remap, smoothstep, cubicBezier, ease, spring, beatGrid, seededRandom, fitCanvas, createShaderPass }` from `/vendor/scene-runtime.js`.
- Always draw purely from `(t, params)` inside `controller.register((t, params) => { ... })`. Never call `Date.now`, `Math.random`, `fetch`, `requestAnimationFrame`, or remote imports — use `seededRandom(seed)` for deterministic randomness.
- Declare editable and animatable inputs (`number`, `string`, `boolean`, `color`) in `scene.json`'s `parameters` so the user can tweak or keyframe titles, colours, BPM, speeds, or camera angles directly in Tramme's inspector.
- Example pattern (WebGL2 shader + Canvas2D overlay):
  ```js
  import { sceneController, ease, spring, beatGrid, fitCanvas, createShaderPass } from '/vendor/scene-runtime.js';
  const controller = sceneController(3.0);
  const glCanvas = fitCanvas(document.getElementById('gl'), 1920, 1080);
  const pass = createShaderPass(glCanvas, `#version 300 es ...`);
  controller.register((t, params) => {
    const g = beatGrid(t, Number(params.bpm ?? 128));
    pass.render({ uTime: t, uBeatPulse: g.pulse, uAccent: 1.0 });
    // draw crisp Canvas2D typography over glCanvas using ease.out / spring(t)
  });
  controller.install(window);
  ```
- Inspect with `check_scene` before placing in `main`, and make revisions as takes (`<id>-v2`) or targeted edits (`edit_scene`).

## Moodboard and creative exploration

Before building a film, explore distinct visual universes with the user rather than jumping straight into a single default look:

- **From references (`extract-moodboard`)**: pass 1–6 reference image or video asset IDs (or project paths like `assets/frames/...` or `assets/chat/...`). Tramme samples representative frames, extracts their dominant colour roles (`plate`, `ink`, `accent` + dominant hexes), and returns preview images directly to you so you can read the user's aesthetic DNA (lighting, contrast, typography feel, pacing, texture).
- **Interactive moodboard validation (`moodboard`)**: synthesize 2–3 genuinely distinct directions (`name`, `mood`, `palette` swatches, `typography`, `materials`, `motion`, optional `references`) and call `use_tool "moodboard"`. When the user is present, Tramme shows an interactive Moodboard card in the chat where they can inspect swatches and specs, add feedback notes, validate one direction (which saves `assets/moodboard.json` and writes `@plate`, `@ink`, `@accent`, and swatch tokens), or ask to explore other directions. When running unattended (`alone()`), Tramme saves the recommended direction automatically so headless runs never stall.
