# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Until 1.0.0, the document format and the APIs may still change between minor versions.

## [Unreleased]

### Added

- `pnpm dev:local` runs the editor and its local server with no Cloudflare account: everything stays on your machine, and transcription by Workers AI says it is not available there.
- Audit commands for contributors (`pnpm audit:sheet`, `audit:fuzz`, `audit:rules`, `audit:tools`, `audit:list`): the whole catalogue drawn on a contact sheet, every setting tried at its ends, the editor's tools tried in the real editor.
- Reference pictures of the whole catalogue, drawn again by the test suite: a default colour, a typeface or a margin changed by accident now fails a test that names the element.
- Groups have a "Blend as one" option: their layers are put together first, then the group fades or blends as one picture. Groups made by recipes, by detaching a component or by decomposing a composition have it on.
- Plugin effects can run in several GLSL passes, some at half or quarter size, reading the effect's input as uSource, and include a shared GLSL library (blur, noise, colour spaces, signed distances) by name.
- Matte, displacement, parallax and depth blur can now take their source layer as following the treated layer (moving, turning, scaling and tilting with it) instead of staying in place; a source that stays in place is now read at the right spot under a tilted layer.
- Gradients and colour animations can mix their colours in OKLab or OKLCh, so blue to yellow stays bright and coloured in the middle instead of going through grey; new gradients use OKLab, existing documents keep their look.
- GLSL effects now know their layer's box, the frame number, the layer's duration, the composition's aspect and a stable per-layer seed, so a sweep or a gleam can follow the layer.
- Plugins can size text like the recipes do: `ctx.fitText` and `ctx.safeArea` in tools, `host.fitText` in nodes.
- Plugin tools can ask for a colour that reads on the background: `ctx.readableColor`.
- Plugin nodes can give an example for the menu (`added`), name the data file beside a pack an asset setting holds (`packFile`), and say which setting they wait for (`prop` on a `choose` error).
- Files dragged from your desktop can be dropped anywhere in the editor: on the picture they land under the pointer, on a track at the time you point at (several one after another), elsewhere into the resources, and a veil says what will happen.
- The progress bar and the end card can be added from the "/" menu, like the title and the lower third.
- A fuller layer menu, the same on the picture, in the layer list and in the timeline: cut, copy, paste, paste attributes, group and ungroup, lock, stacking order, align, reset transform, replace media, save as preset and show in the list, with their shortcuts.
- Changing a composition's size in the inspector asks whether to fit the content to the new frame or change the frame only
- The export panel has a quality (Light, Normal, High, Maximum) and a size (4K to 480p, or a percentage), with the estimated weight and length, and an Advanced part for the codec, a bitrate or a maximum weight, the frame rate, the sound's bitrate and the key frame interval; the choice is remembered for each project and the default stays the quality of before
- The command line takes --quality light|normal|high|max, --size and --fps for tramme render, and --quality for cloud-export; online renders use the quality chosen in the export panel
- The export panel can save the picture shown as PNG, JPEG, WebP or AVIF at ×1, ×2 or ×3, copy it to the clipboard, or make a contact sheet of frames across the film with their times
- Sound exports offer WAV at 16, 24 or 32-bit float and 44.1 or 48 kHz, M4A and MP3 where the browser can write them, and stems: the mix plus one file per kind of sound, all the same length, for mixing elsewhere
- More publishing destinations (YouTube 1440p and 4K, Shorts, TikTok, Instagram Reels, Story and 4:5 post, Facebook, LinkedIn, X, WhatsApp, Discord, e-mail, website loops and a transparent banner), several at once with Ctrl or Cmd, and destinations of your own
- Animated pictures in the export: animated WebP, animated AVIF (with transparency), APNG and sprite sheets (PNG and JSON). HEVC with transparency for Safari comes from `tramme render --format mov --alpha hevc` on a Mac.
- Every film exported in the browser is read back and compared with the render (frames, length, size, sound, pictures); a difference is shown, the file kept, and the export can be made again in software.
- Exports run in the queue with the panel closed: time left, a small picture of the frame under way, the percentage in the tab title, a notification at the end, pause and resume, and an export interrupted by a closed page is taken up again at its last segment.
- The export panel looks the film over first and says what to look at (text past the safe zone, contrast, empty layers, a frozen end, missing files, a sound too loud or a silence), without ever blocking the export.
- Export one file per section between markers, per scene, per composition or per language, each named from a pattern ({project}-{composition}-{size}-{n}…) that Windows accepts too.
- A Transparent background option in the export: the preview shows the checkerboard, and formats that cannot keep transparency (MP4, JPEG) say so.
- Vector exports: layers drawn by code (particles, shaders, plugin nodes, 3D) now reach SVG files as shapes or as pictures, and Lottie files as pictures, with the weight announced before the export; SVG can carry its text as outlines, and a simple film can be exported as an animated SVG.
- Export: captions can go apart from the picture or both ways, as an SRT, WebVTT, ASS or plain text file within the exported range, and MP4 and WebM films carry them as a captions track.
- Export: a Preview to send button makes a light 540p MP4 with the fast blur in moments, with the project's name and the time burned in, and the blur menu offers the fast blur for any export.
- Online render: the export panel's format, quality, size, frame rate, range and transparent background now go with the film, what it does not take is named, and the panel suggests it for a film that is long for this device.
- Tests: the basics of drawing (opacity, blend modes, masks, camera, groups, cuts, adjustments, gradients, anchors) are checked against pixel values worked out by hand.
- Tests: every simulation, the packs' included, is checked to keep nothing from one frame to the next, and every element of the catalogue to draw the same frame after others.
- Tests: the editor is now played for real in Chrome (adding, moving, turning, scaling, grouping, undoing, cutting, trimming, transitions, keyframes, text, importing, dropping, exporting and reopening, with the mouse, the keyboard and a finger).
- Tests: reference mixes check the loudness, peak, length, attacks and clicks of the sound the export makes.
- Tests: 25 difficult texts (emoji, right-to-left and Asian scripts, combining marks, markup, empty) go through every recipe, dressing and layer that shows text.
- A project saved by a newer version of Tramme opens read-only with a message, so nothing in it is lost; old projects from every published version are checked to look the same.
- Tests: the work of a frame (passes, canvases, filtered pixels, layers, decoded video frames, memory) is counted on the examples and load cases, and a rise over 10 % fails.
- Tests: turns of the assistant are played again without a model, from recordings, so a tool can change without paying for a trial.
- Library: one catalogue of everything that can be added or applied, searchable in English and French with synonyms, with favourites and recent uses.
- Library: thumbnails drawn by the engine for every entry, animated for what moves, kept between sessions.
- Library tab: every layer, title, transition, effect, look, sound and preset as an animated thumbnail, with search in English and French, favourites, recent picks and keyboard arrows; on a phone it opens as a two-column sheet.
- Library gestures: drag a tile onto the picture to place it there, onto a layer or a clip to apply it, or rest the pointer on an effect to try it on the chosen layer before taking it.
- Animation engine: 21 entrances (each also an exit) and 14 loops that play over a layer's own values, so an entrance always ends exactly on the layer as it is, even when it is already animated, turned or scaled.
- Animations in the Library and for the assistant: every entrance, exit and loop is a tile that plays on hover, and the assistant's animate tool gives them, staggering a group's items one after another.
- Animation section in the inspector: choose a layer's entrance, exit and loop from a list and adjust their duration, delay, curve and distance; the layer menu's Animate entry does the same for every chosen layer.
- Presets can now keep a group and what it holds, an effect stack, a layer's animations, a text style or a colour, each filed in a folder and applied to the chosen layers.
- Save as preset now asks for a name, a folder, what to keep (the layer, a group, its effects, its animation, its text style or its colour) and whether it is for every project or this one; My presets in the Library lists them by folder.
- Preset files: export one of My presets as a .tramme-preset file, import one (only data is accepted, never code), or share it on the marketplace; the pictures and fonts it uses come with it, with their licence.
- 62 title cards in the Library's Titles: name lower thirds, openings, chapter heads, credits, quotes, stats, lists, before/after and price tables. Each fits its words in any format and enters in one click.
- 19 animated backgrounds in the Library: mesh gradient, aurora, waves, perspective dots, contour lines, soft noise, shapes, cut paper, slow confetti, rain, snow, night bokeh, stars, tunnel, retro grid, fluid, stripes, smoke and window light. Each loops seamlessly over the layer or over the time you choose.
- 40 new colour looks in the Library's Colours tab, grouped by family: film stocks, seasons and hours, moods, black and white, retro, social media, corrections and travel.
- A Look section in the inspector: set how much of a colour look a layer shows, hold Before / after to compare, put the same look on every shot, or take it off.
- 13 new mockup frames in the Library: phones with a camera hole or a home button, tablet, laptop, monitor, watch, light browser, desktop window, bank card, poster, box, mug and T-shirt.
- Drop a picture, a video or a composition on a mockup frame and it fills the frame's screen.
- Looping overlays in the Library: dust, scratches, film grain, projector flicker, lens glints, light leaks, paper texture, haze, sparks and rain, each in screen or multiply mode.
- 12 introductions of 3 to 6 seconds in the Library's Titles: a background, your title, your logo if you have one, in your brand's colours and font.
- 10 end screens (subscribe, links, next video) with slots where the platform's end screen elements go, kept out of what vertical apps cover.
- 6 show packages: an introduction, a host lower third, a transition and an end screen laid in one go, restyled by the brand's colours and font.
- Sound tiles in the gallery show their length and kind, and play while you hover or focus them.
- A « Sounds with animations » box in the gallery: taking an animation or a transition also places its matching sound (a swoosh with a slide), undoable on its own.
- 20 ambiences and 20 music beds made by code, free of any licence, in their own folders of the Sounds tab.
- Camera moves for a shot: slow zoom in or out, punch-in, hand-held, and pans, keeping the frame covered.
- Follow a face: a wide shot in a vertical or square frame keeps the speaker's face centred, with eased moves.
- Freeze frame with a title over the still, and a « slow then fast » speed curve.
- Split screen in 8 layouts, and picture in picture in 6 places with an optional border and shadow.
- Mirror and kaleidoscope effect, and a long screenshot that scrolls inside a phone frame.
- Style kits have a light and a dark version, and bring their transition, background and sounds.
- 15 more style kits, 20 in all, for tech, wellness, sport, luxury, kids, food, finance, education, fashion, gaming, nonprofits, real estate, travel, music and news.
- Make a style kit from a logo, a picture or a website: its colours, its typeface, and both versions.
- Presets are checked before they ship: an unknown type or setting, a value out of range, a missing thumbnail, a finishing effect on a layer or a file without its licence stops the build, and stops a plugin from being published.
- A Media catalogue for the Library: free photos and clips, icons and emoji, searched in English or French and filtered by kind, orientation, colour, length and licence.
- A Media tab in the Library: browse free photos, clips, icons and emoji, preview clips on hover, find similar ones, and place them with a click, a key, a tap or by dragging onto the picture or the timeline.
- Plugins can declare an effect as a transition: Tramme crosses the sounds over it, allows its overlap and removes it with its shot, as for the built-in transitions.
- Transitions from plugins appear in the cut's menu and the Library, and are put on a cut, changed and stretched like the built-in ones; changing a transition keeps its length and sound.
- The Premiere Pro export carries transitions: each one becomes a transition of the sequence, the two clips meeting at its middle.
- 144 new transitions in ten families (wipes, 3D, matter, light, glitch…) and the rest of the gl-transitions collection, each with its author and licence.
- The transitions load only when you first open them in the Library or ask for them, and their authors and licences go into the film's credits.
- The Library plays each transition on your own cut, by family, with one at random in a family; a transition dropped on a clip goes on the nearest cut, a click on its band shows its settings, a double click lets you change it.
- A default transition, set from the Library, goes on the nearest cut with Shift+T; a track's or a selection's menu puts it on every cut, varies them within a family, or takes them all off.
- Every transition can run slow at its start or end, be mirrored or played backwards, its first and last frames still exactly the two shots.
- A transition's band stretches by either edge around the cut, and its right-click menu places it centred on the cut, before it or after it.
- When the files lack frames for a transition, you can shorten it, hold the first and last frames, or lay it anyway, instead of a refusal.
- Any transition can be a clip's, a title's or a group's entrance or exit alone, from nothing, a colour or the layer under it.
- A transition's sounds cross at equal power, straight, in an S or as a plain cut, can start before or run on after the picture, and its sound effect goes when it goes.
- A transition can join two whole scenes: the next scene starts during the one before, and what follows, the markers and the length move with it.
- A morph between two scenes carries each layer of the same name from one to the other, its place, size, turn, colour and shape, the rest dissolving.
- The morph is offered on a cut between two scenes, in the cut's menu and the Library, with its pairs set in the inspector.
- A luma wipe draws one of 24 patterns by itself (ink, smoke, brushstrokes, tear, shards…), or follows a picture or a video of your own imported from its field.
- A push, slide, whip or zoom laid on a cut takes the shots' own movement, read from their pictures; the band's menu can read it again.
- An invisible cut joins two shots filmed on the same gesture: the second slipped to where its movement goes on from the first, then a whip.
- The quality check tells when transitions sit on most cuts, come in more than two families, or last longer than the music's beat allows.
- An effect added from the menu shows at once; effects can be copied, pasted, dragged into another order, compared with the picture without them, and turned down as a stack.
- Seven blurs: directional, spin, zoom, tilt-shift, variable, lens (with iris blades) and surface; a large blur is read at a smaller size.
- Layer styles from the layer's distance field: outline (outside, inside or centred, in a colour or a gradient, with a second line), inner glow, inner shadow, bevel and sticker.
- Gradient overlay, long shadow, extrude and reflection styles; effects keyed to a group now follow its layers' box.
- Glass effect: what is under a layer seen through its shape, frosted or bent at the rim like liquid glass.
- Sharpen, denoise, find edges and emboss effects.
- Pixelate, posterize, threshold, gradient map and dither effects.
- Halftone (dots, lines, CMYK), crosshatch, ASCII and comic effects for a single layer.
- Painting (Kuwahara), oil paint, watercolour and pencil effects.
- Mosaic, stained glass and low poly effects.
- RGB split, scanlines, interlace and CRT screen effects.
- Glitch (in bursts), VHS, old TV and Super 8 film effects.
- Datamosh effect: the picture stops renewing and is dragged along the shot's movement, which the editor measures when you add it.
- Wave, ripple, twirl, bulge and pinch distortions.
- Lens distortion (with correction), fisheye, polar coordinates, kaleidoscope and tile effects.
- Turbulence, heat haze, bend and perspective distortions.
- Liquify and mesh warp, edited with handles on the picture: Alt+drag to push, drag grid points.
- Light rays, light sweep, loading shimmer, spotlight and neon effects.
- Lens flare, anamorphic streaks, halation and volumetric light effects.
- Generator layers: gradient (linear, radial, conic, mesh), noise (Perlin, simplex, cells, fractal), stripes, dots, grid, checker and waves.
- Sunburst, clouds, stars, water, fire, electricity and plasma generator layers.
- Echo, trail, frame rate, freeze frame, time displacement and slit-scan effects, drawn from the layer at other moments.
- Levels, channel mixer, colour balance, temperature, invert, replace colour, selective colour, bleach bypass, cross process and skin tone effects.
- Matte choke, edge feather, light wrap, luma, difference and multi-colour keys, gradient and depth masks.
- The react modifier follows a band of frequencies, with a threshold, an attack and a release.
- Music presets (pulse on the kick, glow on the highs, shake on impact) and the react modifier's curve in the inspector.
- The audiogram wave draws particles and can play with its layer as a spectrum, with three spectrum presets.
- A GLSL effect written by hand, its settings declared in comments and its errors told by their line.
- A GLSL code editor with syntax colours, the failing line marked with its message, and examples, for code effects and shader layers.
- Shadertoy code converted into an effect or a shader layer with its licence noted, and code effects exported as plugin modules.
- Heavy effects are marked in the inspector, with a word when they cost for nothing, and can be drawn lighter while the preview plays.
- A pure line-breaking function shared by every place that sets text to a width, with French, Chinese, Japanese and Thai rules.
- Text layers can be set in a column: width, height, line breaking modes, justification, shrink or grow to fit, a most-lines limit with an ellipsis, padding and a background per block, line or word.
- SVG and Lottie exports break a column text at the same places as the preview.
- A column text's side handles set its width and its corners its type size.
- Text layers have outlines (behind or over the letters, a second around the first), underline, strikethrough and highlight, in the SVG and Lottie exports too.
- The text layer's text can be a list of runs in several styles, read everywhere by its plain words.
- Runs of a text are measured, broken and drawn each in its own style.
- SVG exports set each run of a text in a tspan of its own style.
- The inspector sets a chosen passage of a text in bold, italic, a colour or a highlight, and can turn typed marks into styles.
- Variable fonts follow the layer's weight along their axis, and text layers set other axes and OpenType features.
- A font picker shows each family in its own face and script, with favourites, recent fonts, pairings and search by name or by letters.
- Fonts come in by drop or from the computer under their own name and only when their licence allows; text layers take a fallback font; a missing font file is shown.
- Text animators: letters, words or lines moved, scaled, turned, faded, blurred, tinted, spaced or slanted by a sliding range.
- Thirty text animations (16 entrances, 8 exits, 6 loops) built on text animators, in the Library's Animations tab; animators can now run as an exit or loop.
- Text animations show as bands on their clip in the timeline (drag to move, drag the edge to change the length), and export to Lottie as real text animators.
- Text can follow a circle, an arc or a path layer, with an animatable offset, a side, upright letters and spacing spread over the path; it exports as an SVG textPath and as Lottie text on a path.
- A path can hold several contours (a letter's holes), drawn, bounded, interpolated and exported to SVG and Lottie; text can be read as letter paths from its font file.
- "Convert to paths" on a text layer: one shape per letter in a group, or one path, read from the text's font file and placed where the preview draws each letter.
- Captions gain fill, underline, bold and one-word highlights, a colour for words said, key words (by hand or proposed), emojis per word, speaker colours, face avoidance and word entrances by text animation.
- Caption groups can be retyped keeping their words' timing, cut, joined, shifted and searched and replaced; captions can show a translation under them.
- "Correct the captions" panel: retype, cut, join, nudge, find and replace, reading speed and a translation, each change one undo.
- Project language (meta.lang) and typography as you type: French thin spaces and guillemets, curly quotes, dashes and ellipses, one undo away; the language reaches line breaks, caption capitals and voice-over voices.
- Text direction (auto, left to right, right to left) with start and end alignments, in the preview, SVG and Lottie; hosts give modules a mirrored canvas that keeps writing readable.
- Chat, interface and charts packs lay themselves out from the right in right-to-left projects (a direction prop), with readable text and unflipped pictures.
- Recipes and dressings (titles, name banners, lists, cards) lay themselves out from the right in Arabic or Hebrew projects.
- A Number layer: values written in the project's language (currency, percent, 1.2M, durations, dates, times of day), counted by progress or running in time (countdowns, clocks), plain or rolled.
- The Number layer gets mechanical odometer wheels and split-flap styles.
- Text fields: {{name}} reads a project variable (with a sample value), a component parameter, a data row or cell, the time, frame, chapter or title; unresolved fields are flagged by a check.
- Lists in the text layer: bulleted or numbered paragraphs with hanging indents and margin marks, animated item by item; exported to SVG and Lottie.
- Text in 2 or 3 balanced columns, and tab stops that align cells such as prices.
- Drop caps two to four lines tall in the text layer, in the preview and SVG.
- Every text of the film collected (layers, layer data, components, transcripts), with search and replace in one undo and CSV export and import.
- A Texts panel lists every text of the film with its moment, edits it in place, finds and replaces in one undo, flags texts too brief or off-frame, and exports and imports CSV.
- Text styles: 21 looks (neon, chrome, gold, sticker, comic book...) laid on text layers in one gesture, each with its open family, colours, effects and a matching entrance.
- Twenty more text styles, among them a picture fill seen through the letters, letters cut out of a plate, nine short-video caption looks, cinema, credits and code.
- Caption styles: 20 looks for the film's captions, previewed on a real sentence, laid on one captions layer or all of them.
- Several layers chosen in the picture share one box: its corners scale them all, its handle turns them round their centre or each round its own anchor.
- Layers snap in the picture: to the frame, the other layers, safe zones, equal gaps, the same size and 15° turns, with the lines shown; Ctrl or the magnet button sets them free.
- Rulers, guides pulled from them and kept in the composition, and a layout grid of columns, gutters, margins and steps; layers snap to both.
- Align, space evenly and give the same size from a bar above the chosen layers, the layer menu or Alt with a letter, on the selection, the frame, the safe zone or the first layer chosen.
- Choose layers in the picture with a rectangle, at the level of the group you are in (double click enters, Escape leaves), from the list under the pointer, or by kind, colour or font.
- Write in a text straight in the picture: a double click puts a field over it, in its own font, size and turn, with a style bar for the chosen words.
- Alt and the arrows nudge the chosen layers by 1 px, with Shift by 10; a held key is one undo.
- Position keys can bend through space with tangents, followed at an even speed, and a layer can turn with its path; both export to Lottie.
- The chosen layer's path shows in the picture: drag its keys, bend it through a key, pull its tangents, click it to add a key, orient the layer along it.
- A layer can follow another layer's path from start to end, at the pace of a progress you keyframe, from its menu's Follow a path.
- Lock layers from a padlock in the layer list and the timeline or with Ctrl+Shift+K, hide them with Ctrl+Shift+H, draw the chosen ones alone with S, and unlock all from the layer menu; a locked layer says why it refuses a change.
- Double-click an image or a video to crop it in the picture: handles on the frame, the picture slid under it, a free or fixed ratio, Enter to keep it.
- Drawing tools by the picture in the Atelier: select, text, rectangle, ellipse, line and arrow, pen, pencil and hand, each with its key.
- Copy and paste groups with what they hold, Paste in place (Ctrl+Shift+V) and Paste here from the picture's menu.
- Layers copied go on the system clipboard: paste them in another tab or project, with the files, fonts, tokens and styles they use.
- Paste a picture, an SVG, words or a link copied from elsewhere: each becomes a layer in the middle of the picture.
- The inspector sets several layers at once: shared settings, Mixed where they differ, and +10, -=5, *1.2 or /2 to change each layer's own value.
- Number fields take sums, a share of their value (50%), units (12px, 45°, 500ms), the wheel while typing, a drag on the setting's name, and a double click for its default.
- Deform in the picture: drag a corner pin's corners, slant layers (skewX, skewY), flip them, turn them from just outside a corner, resize from the middle with Alt, pictures keeping their proportions.
- Camera and depth: views of the layers from above and from the side, depth and focus dragged there, a camera tool to move, zoom and focus the camera in the picture, and the camera moves at hand.
- One table of the editor's commands (name, key, group): the layer menus read it everywhere, and the assistant reads the commands and their keys from it.
- Ctrl+K searches the commands (with their keys), the effects, the presets, the layers and the chosen layer's settings, in English or French, the last choices first.
- Measure and inspect in the picture: Alt shows the gaps to the hovered layer or the frame, the pointer's coordinates show in a corner, a pipette tool (D) with a loupe copies a colour (Shift gives it to the chosen layers), and a layer's position can be copied and pasted.
- Watch the film full screen (Shift+F or the transport's button): black ground, fading controls, loop, an optional TikTok, Reels or Shorts interface drawn over it, a second screen where the browser allows, and Escape back to the same picture.
- Keyframe curves can be springs (bounce, settling time), steps (as CSS steps()) or curves given by points (as CSS linear()); named curves back, anticipate, expo, circ, bounce and elastic, each in, out and both.
- A curve library in the curve editor: every named curve drawn and played on hover, favourites in the bar, copy as CSS, paste cubic-bezier(), steps() or linear(), and keep a curve in the project.
- The curve editor shows the speed of each property beside its value, keys snap to markers as well as frames, and the view can frame the chosen keys.
- Curve handles show their length and angle while dragged, and can be typed for the chosen segment.
- A box around the chosen keys in the curve editor moves them, stretches them in time and amplifies their values.
- The curve editor smooths chosen keys, removes keys the curve does without, and copies a curve from one property to another.
- Cascade… starts the chosen layers (a group's children, or a text's letters) one after another, in list, left-to-right, top-to-bottom, centre-out or shuffled order, written as times or kept live.
- Key operations: Alt-drag stretches the chosen keys; reverse, mirror, spread, align on the playhead and remove useless keys; copy keys and paste them later or onto another property; copy a layer's animation onto another; J and K jump between keys.
- A record button (A) sets a key at the playhead for every change while it is on, with a red border round the picture.
- Loops are a button on each animated property's row: cycle, there and back, adding up or going on, after the keys, before them or both, with the turns drawn in the timeline.
- A beat grid in the timeline: the music's beats (one in 1, 2 or 4) behind the tracks, keys and cuts snapping on them, and a command putting the selected clips on the nearest beat.
- Markers take a colour, a length drawn from their end, a name typed in place and a note; clips have their own markers that follow them; a marker list searches, renames and notes them, and copies, exports or imports them as text or CSV.
- Layers and tracks take a colour label shown as a band in the lists and the timeline; layers take a note and can be marked discreet, and one button hides the discreet layers.
- The layer list filters to animated, text, hidden or troubled layers; several layers can be renamed in series (Title {n}) or sorted by start time.
- Tracks can be put in folders that fold in the timeline.
- Long timelines: an overview strip with a draggable view window, Shift+S to frame the selection, a zoom slider that keeps the playhead in place, and the view following playback by page or continuously.
- The selection (or the export range) can play in a loop, and Shift+I / Shift+O go to the start and end of the range.
- Optional J K L playback: L plays forwards faster each press, J backwards, K stops; the sound follows forwards.
- The onion skin works on any animated layer: its outline frames before and after the playhead with the trace of its centre; frames, spacing and opacity are set from the button's right click.
- Nested compositions: an instance can be made unique or swapped for another composition, and a composition's duration can follow its content.
- A nested composition can be opened in place: the composition holding it stays faintly around it, and its time shows beside the timecode.
- A nested composition's time can be frozen, slowed down or sped up from the playhead, with its time curve drawn under the clip.
- A point's two axes can move on their own in the format (`$xy`), each with its own keys and curves; splitting and joining keep the motion.
- Separate X and Y: a position (or any point) can be split into two axes with their own keys and curves, and joined again, from its row in the timeline or the inspector.
- A clip's Speed menu: freeze here, reverse, 25 % to 400 % or a typed speed or length (the clip's length follows), keep the pitch, and ramps over the next second.
- History panel: every gesture of the session by name, the assistant's grouped by message; go back to any, compare it with now, keep it as a version
- Expression editor: coloured code, completion of names and layer properties, errors explained, 25 ready-made expressions, Convert to keys, and a wire drawn to link two properties
- Blade on the timeline (C): a click cuts the clip there, Shift cuts every track; choose a clip with everything after it to move them as one block
- Three-point editing from the source monitor (any three of the source and timeline in and out points), and Replace the chosen clip keeping its length and effects
- Close all gaps (or a track's), and Name the scenes of a video clip as markers on it
- Shortcuts page in the settings: change any command's key, conflicts shown, profiles close to Premiere Pro, After Effects and CapCut, save and open as a file
- Big timelines stay light: only the rows, clips and keys near the view are drawn, dense keys are thinned
- Basic shapes drawn from a path: polygon, star, line, arrow (straight, curved or elbow, with heads), ring, arc and pie slice, each with handles, a stroke that draws itself, native SVG and Lottie export, and found in the layer menu and in the command search in both languages.
- Drawn shapes: speech bubble with a placeable tail, heart, drop, cross, check mark, brackets (square, round or curly, single or paired), wave (smooth, zigzag or square, with a phase to animate), spiral, gear and seeded blob, with handles on the picture.
- A line or an arrow can hold its ends to two layers and follow them, leaving each by the side facing the other; two chosen layers are joined from the layer menu.
- Corners: a radius per corner, in px or percent, and round, smooth (squircle), inverted, bevelled or notched corners on rectangles; any path's sharp points can be rounded; all exported to SVG and Lottie.
- Dashed strokes with an animatable offset (marching ants), kept inside the trim, and strokes drawn inside or outside a shape, on every shape and in the SVG and Lottie exports.
- Arrow heads on any open path, a second stroke round the first, and gradients that run along a stroke, on every shape.
- Strokes whose width changes along the outline, strokes that keep their thickness when a layer is scaled, and a Draw by hand choice for shapes when the hand-made pack is installed.
- Operations between shapes: union, subtract, intersect, exclude and divide, live in a boolean group whose shapes stay editable, or made into one path.
- Repeater groundwork: spiral and scatter layouts for distributions, an animatable count, per-instance steps of offset, scale, rotation, opacity and colour, and turning any layer into a repetition and back into layers.
- Repeat any layer from its menu: line, grid, circle, spiral or random layouts, an animatable number of copies, per-copy steps and delays, and a button to make the copies layers.
- Path modifiers on shapes: offset, zigzag, waves, twist, bloat and pucker, simplify, round corners, roughen and cut, applied in order, every setting animatable, and kept in SVG and Lottie exports.
- The pen breaks a point's handle with Alt, lays points and handles at 45° with Shift, and can draw a mask on the chosen layer.
- Choose several path vertices with Shift and move them together, line them up or turn them smooth or into corners from their menu or a double-click, pull a corner's tangents out with Alt, and set a vertex's coordinates in the inspector.
- A path keyed between shapes of different points morphs smoothly (points added without changing the shapes, aligned, contours paired), in the preview and in Lottie, and Turn into… keys a shape into a basic shape or another shape of the composition.
- Conic gradients for fills and strokes: centre and angle animatable, drawn in the preview, written to SVG as fine wedges and to Lottie as a radial gradient.
- Mesh gradients: a grid of two to four colours each way spread over a box, mixed smoothly, animatable, written to SVG as fine squares and to Lottie as a linear gradient.
- Pattern fills and strokes: an image of the project repeated both ways, across, down or once, scaled and moved, animatable, written to SVG as a pattern.
- Edit a gradient in the picture (its ends, centre, radius or angle and its stops), forty ready gradients laid over the layer, and dithered mesh gradients.
- Put an image or a video in a shape from its menu, and fill any shape with an image framed like an image layer (cover, contain, fill or its own size, with a focal point).
- Sixteen more blend modes (23 in all): the canvas's colour dodge and burn, hard and soft light, difference, exclusion, hue, saturation, color and luminosity, and subtract, divide, linear, vivid and pin light and dissolve mixed by the renderer; kept in SVG and Lottie where they exist.
- SVG import keeps the drawing's groups, names and opacities, a filled shape's holes, the internal style sheet, use and symbol copies, units and preserveAspectRatio, dashes and scaled strokes.
- SVG import reads linear and radial gradients (stops, opacities, units, transforms, href) as the project's gradients.
- SVG import keeps clip paths, masks, texts (as text layers), embedded pictures (as image layers), blurs and drop shadows.
- Pasting an SVG (Ctrl+V) brings it in as layers, its file kept in the project; thirty free drawings are checked against the browser's own rendering.
- Image to shapes: a logo or a drawing traced into one path layer per colour (number of colours and detail to choose), previewed over the picture, from the image layer's menu or the vectorize tool.
- A new colour picker: saturation and brightness square, hue and opacity sliders, hex, RGB and OKLCH fields, a screen dropper, recent colours, and the contrast with what is under the layer.
- The colour picker offers the project's colours, colours that go together, the colours of an image, and shows and unlinks a colour linked to a token.
- Replace a colour everywhere from the colour picker: properties, keys, gradients, effects, backgrounds and tokens follow, in one change.
- Fades with the mouse: four fade shapes (linear, equal power, logarithmic, S) chosen with a right click, a double-click for a default fade, the curve drawn over the waveform, adjustable defaults, and an automatic equal-power crossfade where two sounds overlap on a sequence track.
- A graphic equaliser for sounds: six bands drawn over the live spectrum and dragged with the mouse, a band heard alone, and presets (Clear voice, Warm voice, Remove the rumble, Make room for the voice); the curve drawn is the sound the mixer plays.
- Full dynamics for sounds: a compressor with its reduction shown live and parallel mixing, a noise gate, an expander, a de-esser and a limiter, plus a limiter for each sequence track; the preview and the export run the same processor.
- Ducking music under a voice no longer needs a transcript: the voice layers are listened to in any language, the dip can start ahead of the voice, and the volume curve is drawn on the clip with keys to drag.
- Fit a music to the film: three versions (bars cut out, a part looped, intro and ending kept), each exactly as long as the film with every join on a bar, to listen to before choosing.
- Bring a music into the key of another (or a key named): the smallest move in semitones, onto the relative key when the modes differ, its length kept.
- Voice repairs before the noise is taken out (mains hum, clicks, clipped peaks, room reverberation, wind, breaths), and a Studio voice button that repairs, cleans, equalises, compresses and levels a voice, with a before/after.
- Panning per clip (animatable, or following a layer across the frame), stereo width, channel choices (mono, swapped, one microphone) and five reverb rooms (room, hall, plate, spring, outdoors).
- See and hear the sound: waveforms in decibels or as a spectrogram with clipping in red, momentary and integrated loudness in the mixer, a passage measured, and the export's loudness compared with YouTube, TikTok, podcast and television targets.
- Voice-over recording settings: choose the microphone and see its level, reduce noise, start the film a few seconds before the take, follow the script with the shots, keep several takes of a passage and pick one, and a headphones tip when the film is heard in the take.
- The sound library shows sounds by family, finds sounds like one, filters your own sounds, and proposes a sound for each move of the film, each with a box to tick, laid down together.
- Voice-over by scene: the words of each shot made sentence by sentence by the voice provider, with speed, tone, pronunciations and pauses, each sentence heard alone first, the cost told, captions following, and one sentence made again without touching the others.
- Sound export lines up elsewhere: a sync beep before the film or the markers as WAV cue points in every stem, and films can carry each stem as a sound track of its own after the mix.
- A survey of voice and music separation models with their weights' licences, written in the editing roadmap; none is integrated yet.
- Matroska, MPEG-TS (.ts, .mts, .m2ts), Opus, AAC, M4B, OGA and WebM audio files are imported, a file with no extension is read by its content, and a stream that does not start at zero plays from its first picture.
- TIFF pictures are read in the page and BMP and HEIC ones through the browser when it can, all kept as PNG; formats a browser cannot play are refused with the FFmpeg command that converts them.
- Animated GIF, WebP, APNG and AVIF pictures play as videos without sound, each frame at its own pace, looping, with their transparency.
- Frame rates of 23.976, 29.97 and 59.94 are kept exact, offered wherever a rate is chosen, and taken from a camera's video.
- Drop-frame timecode at 29.97 and 59.94, a setting, with the ruler and typed times following it.
- Exports at 29.97 and the like are written at 30000/1001 and read back in step with their sound.
- Follow the subject on any video clip: whom, how steadily, a clean cut when the subject changes, and the clip shown whole over a blur when they don't fit.
- Clips play backwards with their sound turned round and far fewer seeks, and speed up to ×100 for a silent time-lapse.
- Hide the faces of a clip, every one or all but one, pixelated or blurred, with a check for any face left showing.
- Correct the colour of a shot in one click (neutral colours, a middle exposure, highlights kept), and match every shot to one.
- A bench measures the tracker on shots whose truth is known at every frame.
- The tracker follows an object that turns and grows, and records its angle.
- A track can be corrected by drawing its frame again on one picture: it is followed again from there, the rest kept.
- Pin a picture on a screen filmed: its four corners are followed through the video.
- Cut out one person only: the biggest, the one on the left, right or in the middle.
- A cut-out's edge is held still from frame to frame and takes the subject's colour rather than the background's.
- A quick look at a cut-out, four moments on a checker, before the long pass.
- Touch up a cut-out by hand: add a part of the picture or take one out, over a span.
- Subtitles made elsewhere (.srt, .vtt, .ass, .sbv, .ttml) dropped on a video become its transcript, with captions dressed as the file says.
- Record the screen, the camera or both at once: laid on the timeline in step, the camera in a corner over the screen.
- Turned videos, non-square pixels and full-range files are checked in the preview and the export.
- Interlaced videos are recognised at import and deinterlaced with the new Deinterlace effect.
- HDR videos from phones (HLG, PQ) are shown in SDR in the preview and the export, their reference white kept white and brighter light eased in.
- Dolby Vision profile 8 files are read by their HEVC base layer, shown in SDR like any HLG video.
- A bench opens, jumps through, draws and mixes an hour of 4K and measures the browser's memory at each step.
- Files past 2 and 4 GB are checked to import and play by pieces.
- Media show where they are used, read their file again when it changed elsewhere, and Gather the project takes out what nothing uses with the space it frees.
- Split screens gain a reaction layout, a round picture in the picture, rounded corners, a chosen panel's sound, and panels swapped by dragging one onto another.
- Film repairs: enlarge 4 or 8 times in steps, denoise over time, deflicker, remove a fixed object, and remove black bars.
- Isolated projects export their web scenes: each frame is captured and saved as a picture first.
- New web scene starts from one of twelve starters (CSS, SVG, canvas, WebGL), its settings declared.
- A web scene can be brought in as a .zip.
- Web scene code is editable in the inspector: saving names each problem at its line and draws the scene again.
- Bring in tables: CSV, TSV, .xlsx and .ods files, cells pasted from a spreadsheet and published sheets, previewed first and kept as typed JSON beside the original.
- Edit tables in a grid: keyboard, paste at the cursor, sort, column types, sums and means, undo, for table settings and the project's data.
- Charts read their table: label and value columns, filter, grouping, order, and the first rows with the rest as one bar.
- Series charts: grouped, stacked and 100 % bars, horizontal bars, areas, stacked areas and several lines from one table.
- Radar, gauge, waterfall and funnel charts.
- Heat map, calendar heat map, treemap and bubble charts.
- Histogram, box plot, population pyramid and pictogram charts.
- Sankey, Gantt and bump charts.
- Map coloured by values, word cloud and animated table.
- Charts write numbers and dates in the project's language: short, money, percent, units and decimals, on round ticks.
- Chart labels keep apart: tilted or spaced under bars, outside the donut with a line to each slice.
- Chart marks: goal line, mean, coloured zone and a note hooked to a point.
- Chart looks: six styles, corners, gradients, pictures in bars, the project's colours, and label ink chosen for contrast.
- Charts in motion: move to the next data set by label, bars into a donut, put one item forward, zoom a line on a period, a live point, and a reveal order; numbers roll with the shapes.
- Maps: first-level regions (states, provinces, départements) for every country, highlighted by name, code or group and coloured by value.
- Maps: places and countries found and written in French (Natural Earth names, the browser's own country names).
- Maps: values as proportional bubbles, and routes brought in from GPX, KML or GeoJSON drawn on along their length.
- Maps: a turning globe cut cleanly at its rim, meridians and parallels, and shaded relief from NASA Blue Marble.
- Maps: street plans from OpenStreetMap exports with their credit, and insets for far places such as France's overseas départements.
- A video per row: a table's rows as versions of the film, its columns read as variables and stand-in pictures, videos or sounds, previewed row by row.
- A video per row: every row's texts checked at once (missing value, safe area, overlap, size), the failing rows listed and shown on a click.
- Export a file per row of the versions table, each named from the row's own columns.
- tramme render --data: a film per row of a table, named from a pattern and the row's columns.
- Diagrams: indented lists as trees, Mermaid's node shapes, icons in nodes, and curved or straight edges.
- Diagrams: organisation charts, trees, cycles, matrices with named axes, pyramids, and Mermaid timeline text.
- Diagrams: Mermaid sequence diagrams, with lifelines, messages drawn on in order, notes and framed blocks.
- Formulas: step through a derivation term by term, light a term with `\hl{}` or frame it with `\boxed{}`.
- Formulas: vectors (`\vec{}`, `\overrightarrow{}`), bracketed, barred and bare matrices, and a variation table node and tool.
- Geometry: a figure of points, segments, lines, circles and angles defined from each other, following a moving point.
- Function graphs: a curve drawn on its axes, a tangent that slides along it and the area under it between two bounds.
- Interface pieces: a field typed letter by letter, a drop-down list that unfolds, a search bar with its results, and success and error buttons.
- Interface pieces: tabs with a sliding mark, a menu that opens, a dialog window over a dimmed screen, and a settings list.
- Interface pieces: a calendar, a media player, a profile header, a chat message or notification, a neutral payment card and a dashboard.
- Interface pieces: hover and press states to key, a button phase from loading to success or error, and a field's shake on error.
- Live tables: a table read from a web address keeps the address and when it was read, and the media panel can read it again on your word (never during an export); renders always use the copy frozen in the project.
- Code view: 15 more languages (C, C++, Java, C#, Kotlin, Swift, PHP, Ruby, Lua, TOML, Dockerfile, diff, Markdown and more) and nine known editor themes (GitHub, Dracula, Nord, One Dark Pro, Catppuccin, Ayu, Dark+, Light+), coloured as shiki does on nine characters in ten, every colour kept readable; older documents look the same.
- Code view: a file name in a tab, several files in tabs (the marker slides and the code crossfades from one to the next) and folded blocks shown as one line that says how many it holds; the code-screen tool takes several files and folds.
- Code view: a word boxed on its line, a note with an arrow at a line's end, an error underlined with a red wave and its message, revealed together after the typing.
- Code view: a series of versions played one change after another, and the code-screen tool reads a text file of the project in place of pasted code.
- Code view: an asciinema recording (version 2 or 3) replays in the terminal at its own times, long pauses shortened, colours and progress bars as recorded.
- Film templates on the home screen (plan S1.1): whole films built from the kit, intros, title cards and end screens, sorted by use, in 16:9, 9:16 or 1:1, previewed by the engine on hover, with music synthesised in the browser from a seed; first four: product launch, quote, countdown, animated logo.
- Nine selling film templates (plan S1.2): promotion, limited-time offer, event, app, before and after, property, restaurant, fashion, portfolio, with flat drawn placeholder pictures.
- Nine information film templates (plan S1.3): key fact, news in 5 points, results in figures, annual report, infographic, animated explainer, press kit, poll, quiz.
- Nine people and know-how film templates (plan S1.4): hiring, testimonial, step-by-step tutorial, recipe, lesson, podcast with a running sound wave, song lyrics, video game, sport.
- Nine celebration and screen film templates (plan S1.5): birthday, wedding, season's greetings, slideshow, trip with a map, credits, waiting screen, end screen, trailer; 40 templates in all.
- Documents can declare template fields (meta.fields: texts with an advised length, pictures, logo, music, brand colours, length), validated against the document; the 40 templates declare theirs (plan S2.1).
- A Fill panel (plan S2.2) shows a template's fields in the order of the film: texts with their advised length, pictures replaced and framed, logo, music, brand colours and length; projects made from a template open on it.
- Any project can be made one of your templates from its menu on the home screen (plan S2.3); your templates show above the app's, and using one opens a fresh copy.
- Projects can be filed in a folder, with tags and as a favourite (plan S3.1), kept in the manifest on every storage.
- The home screen sorts projects by latest change, name, length or format with favourites first, filters them by folder and tag, shows each one's size, and lets you pick several to file, tag, star or delete together.
- A project's card plays its film on hover, and a menu beside the editor's logo opens the projects you last opened.
- Deleting from the home screen can be undone for 10 seconds, and a Trash on the home screen restores projects, erases them for good or empties itself, saying how much room was freed.
- A film can be placed in another format: each part keeps its corner, edge or centre of the safe area, what fills the frame covers the new one (kept on the person it shows when known), and what still goes past the frame or reads too small is listed.
- A film's formats are linked: a text, a colour, a picture or a layer changed in one changes in all, while each keeps its own place and size, and one undo takes it back everywhere.
- "Formats of the film" in the editor's top bar makes 16:9, 9:16, 1:1, 4:5 and 21:9 versions linked to the film in one step, shows what goes past each frame, and the export can make a file per format; a destination of other proportions offers the linked format first.
- A Simple view, where newcomers start: the film, its play and its texts and pictures to change beside it; an empty film offers a text, a shape, a picture or a video.
- First film in two minutes: a Chrome journey from the home screen to the saved file, its clicks and words counted under a ceiling; the Simple view gets a short play bar and a short export panel, and the home tour waits for a first film.
- Twelve commented examples on the home screen: nine new ones made from film templates (ad, app demo, explainer, data story, podcast clip, lesson, hiring, countdown, travel diary), each scene's marker saying how it is made, and notes on the markers of the hand-made ones.
- Versions have a picture, and Tramme keeps some on its own: before the assistant's change, before several layers or a composition are taken out, after each hour of work and before going back to a version (which no longer asks), bounded apart from the named ones.
- Compare two versions side by side or under a curtain, frame by frame, and take one layer of an older version back into the film with what it needs.
- A shortcut sheet: ? opens every command with the key you gave it, grouped, searchable and printable.
- How do I…: 61 questions answered in English and French, searched offline in either language, each naming your own keys and taking you where it is done.
- Help on hover: every property and effect has a sentence in both languages and, for most, a small animated example, shown when the pointer rests on its name.
- Common problems in the help: twelve problems, each with its cause, what to do and the way to the setting that helps.
- Settings: each setting shows its default, each section can put its defaults back, settings save to a file and read back (money and permission choices stay out), and the project's own settings have a group of their own.
- Appearance settings: a compact density and a text size from 90 to 130 %, applied before the first paint.
- Appearance settings: an accent colour checked on every theme, and a high-contrast theme (7:1 text, visible outlines, nothing see-through).
- Nothing lost when a tab closes: each change and the words being typed are kept in the browser at once and come back at the next opening.
- Two tabs on one project: the second shows it without changing it, and « Work here » has the other save and hands the project over.
- Little room left: a file that will not fit is said before it is sent, with what the project can let go of.
- Create the thumbnail: three frames of the film offered by sharpness, a face and the light, the one chosen opened in a cover composition.
- Twelve thumbnail designs made of ordinary layers, laid over the chosen frame clear of the length badge; the person can be cut out over the title.
- Thumbnail words checked at 168 px wide, and three versions compared small on a light page and a dark one.
- Thumbnail export in JPEG or PNG kept under 2 MB: written less finely, then smaller, never under 640 px wide.
- Animated marks: six arrows that draw themselves, a circle and an underline drawn by hand, brackets, in the gallery and for the assistant.
- More animated marks: a frame to aim, a magnifying glass that enlarges the picture, a spotlight, step numbers, bullets and a separator.
- Label marks: a speech bubble, a banner, a badge, a star rating and a corner « new » ribbon.
- Time marks that follow their length: a progress bar, five countdowns, a timer and a gauge.
- Tools say their errors in your language with what to do, while the assistant keeps the precise English sentence.
- A Problems counter by the picture: the quality checks are read again in the background once you stop editing, each problem said in words with a small picture of its moment, Go there and Ignore here (kept with the project).
- Fix in the Problems panel, offered only when the checks confirm it: a hard-to-read text in white or near black, a text moved inside the safe zone, a brief text kept longer, a text block shrunk to fit; a new check finds text blocks that run past their box.
- A proposal of the assistant can be read change by change: each layer it adds, changes or removes with a picture before and after, kept or left on its own; a curtain over the picture compares the film now and as proposed, and the passage it touches plays in a loop.
- A journal of what the assistant and the paid generations spend in each project, and an estimate from the project's own past before a message or a paid generation (tokens and how long; no money is guessed).
- Spending ceilings in the assistant settings (tokens per message, tokens per project, paid generations per project), a warning at 80 % and a stop at 100 %, and the project's spending journal by day and provider.
- An Ask… entry on a layer's menu: length, project colour, align and repeat at once, and ready requests sent to the assistant about that layer alone.
- Three variants of a layer proposed by the assistant shown side by side over the picture, one kept in the layer's place with one press.
- A failed turn of the assistant told in three sentences (what happened, what is kept, what to do) with a button to send again, go on or resume; a tool failing three times stops the turn.
- A Watch it as a viewer tool: the picture left empty, jumps that are no cut, text too brief to read, the voice over the music and the same entrance again, from computed figures.
- The person's taste: typefaces, colours, motions and pace learnt from the proposals kept and refused, and words never to write, kept on the device, shown and erased in Settings › Taste, given to the assistant in a few lines.
- Five checks from the ten defects the bench's films came back with: an empty frame, a flat plate, the same entrance everywhere, type and palettes that sprawl (docs/ten-defects.md).
- Short instructions and six tools for small models (30 billion parameters or fewer), their tool calls mended, and twenty simple tasks to measure them with a local model (bench/small.ts).
- Plain commands without a model: sixty French and English sentences (title in the centre, cut the first seconds, a background colour, a fade…) done at once, offline and free; the rest goes to the assistant.
- tramme mcp: an MCP server for other agents that opens, reads, changes, checks and renders a project folder with the editor's limits (docs/mcp.md).
### Changed

- A plugin whose setting has a type Tramme does not know is refused when it loads, and is not sent to the marketplace, with the setting named.
- When no voice is heard in a video, "Cut the silences" cuts by the sound level and says so, instead of asking for a transcript.
- The editor's export, the command line and the online render now share the same render profiles, so a film looks the same wherever it is made. Motion blur is exact (sub-frames) by default everywhere; the command line's and the online render's new --fast option (and render=fast) uses the fast blur.
- Glow intensity is now continuous from 0 to 8 (0 means none): soft glows such as the Dreamy glow and Readable anywhere presets, set below 1, are now as subtle as intended, where they used to be drawn at full strength.
- The camera's depth of field uses the canvas's own blur where the browser has one, over each layer's box only, so camera scenes render fast without a graphics card.
- The preview now tells apart a layer whose file is loading (a discreet outline), a missing file (its name), a layer with no file or folder chosen yet (a hint to choose one) and a real error (the red frame); a 3D model with a missing file no longer stops the whole preview, and exports draw none of these.
- The finishing vignette can now darken the whole picture, including full-frame video, not only the background colour; one added from the menu does so, and existing documents keep their look.
- The safe-zone check uses the real safe area: 10% from the edges, or clear of the platforms' interface in a vertical frame.
- Settings that held JSON are now edited as tables (paste from a spreadsheet, import a CSV), lists, colour swatches, fields or numbers side by side; the raw JSON is still there under Advanced, and a mistake in it is shown at its line instead of silently refused.
- Animated GIFs are made scene by scene in a background thread: still areas no longer flicker, files are about 40 % lighter, and you can choose the dithering, how many times it plays and a maximum weight; the export panel suggests an MP4 when a GIF is a poor choice
- A failed export says why (missing file, file the browser cannot decode, or the layer's own error), with Go to this moment, Export without this layer, and Copy the report (no project content in it).
- Export: the editor, the command line and the online render now share one frame loop, so their exports wait for pictures, read frames and stop the same way.
- CLI: Chrome is found in more places (Chromium, Edge, the browsers of Puppeteer and Playwright) and draws with each system's own graphics; a CI run without Chrome now fails instead of skipping the tests that draw.
- Colour look thumbnails in the Library show the look on your own picture: the chosen video or image layer at the playhead.
- Applying another style kit re-dresses the film: its colours, its font in place of the old one, and its backdrop, previewed before you apply it.
- Credits now list the icons and emoji placed in a film, beside the photos, clips and models.
- Push, slide, whip and zoom transitions are blurred as a camera would blur them, and follow the shots' own movement when it is known.
- The print pack's grain is visible at its default amount (pack 1.0.2).
- The VHS effect stack now smears colour, wobbles lines and adds tape noise and scanlines.
- Surface layers name their settings (amount, speed, cell, loop) in the inspector and hide the ones they do not use.
- Kinetic text's typewriter, drop and scatter now run on the text animator engine, which gains easing curves (ease out, bounce) and per-piece scatter; hosts give packs `animatorStates`.
- Diagrams: layered layouts now order each rank to cross as few edges as possible.
- Formulas: TeX's spacing round relations and binary signs, upright function names, and script, fraction, root and big-operator sizes measured against KaTeX.
- Deleting a project puts it in a trash for 30 days, on the server, in the browser, in a folder and on the desktop; it can be restored, erased for good, or the trash emptied.
- Opening a project draws its first picture before the editor's own packs and the storyboard load, several seconds sooner on a computer without a graphics card.
- Media tools (transcripts, cut-outs, depth, faces, sound...) say what they need in your language: a video, a picture, a sound.
- Every tool of the / menu, run with nothing filled in, now tells you in your language what to do (pick a clip, unlock a track, fill in a field, connect a provider) instead of the message written for the assistant; the audit sheet reads the editor in French by default.
- The export panel lists the same problems as the Problems counter, with the export's own points (missing file, frozen end, sound), and the same Go there, Fix and Ignore here buttons.
- Every tool, node and effect now tells the assistant when to use it and what to avoid, and the tools no guide named have their place in the guides read on demand; the instructions read on every request did not grow.

### Fixed

- Layers from the packs (charts, chat, code, terminal, formula, matter, sketch, audiogram, map, physics, print) no longer draw in the colour of the background when their default colour comes from the project's text or accent colour, even in a project that does not define them.
- "Bouncing balls" from the physics pack draws again, as a layer and as a preset.
- The sketchbook boil effect works: it was never drawn, its whole-number settings did not reach it. Whole-number and list settings of the packs (seeds, counts, holds) can be keyed, used as component parameters and edited as numbers instead of raw JSON.
- Kinetic text "scatter" brings the letters in from every side instead of a single corner.
- A very small donut chart no longer fails the whole frame.
- Cloth, rope and flock layers look the same in the preview and in the export: the picture no longer depended on the frames drawn before it.
- A counter whose value starts with an emoji no longer writes "NaN".
- An animated corner pin that passes through a flat state no longer fails the whole frame: the layer simply disappears for that instant.
- "Terrain", "Keys" and "Riffle" work in a project that has no pointer yet.
- The ticks of a list and the route of a map journey are drawn as lines, no longer filled in white.
- Exporting a video in the browser draws the layers on the graphics card, as the preview does: a 1080p export no longer takes minutes with the page frozen.
- A rectangle, ellipse, path or text added from the menu always shows on the background: it takes the project's accent or text colour when they read, otherwise another colour of the project or white or black, never the colour of the background.
- An effect stack can be applied to a layer that already has effects, or twice; print looks and other finishing effects go to the whole picture and say so, with no selection needed.
- "Insert a clip" places a picture or a video centred, at the size of the frame, like every other way of adding a picture or a video.
- A menu opened with the keyboard appears under its button instead of the top left corner of the screen, and Escape gives the focus back to the button.
- On Windows, a fresh clone checks text files out with LF line endings, so the packs' index check passes.
- "Cut the silences", "Cut the hesitations" and the takes chosen against a script cut the sound with the picture, and each piece keeps its own link: they no longer drift apart. The captions follow the cut, the animation of a piece moves with it, a locked track is left alone, and the gap after the piece can be closed.
- The preview comes back by itself after the computer sleeps or the graphics driver restarts, instead of staying empty until the page is reloaded; an export gives the graphics card back as soon as it ends.
- An adjustment layer now replaces the picture it treats (a blur no longer lets the sharp image show through), works under a composition camera, respects its masks, and inside a group treats only the group's layers below it.
- The camera's depth of field now blurs every layer away from the focus, including layers with effects and whole groups, once over the finished picture.
- The fast motion blur (used by the command line and online renders) now follows rotation, scaling and camera moves along their real path, and falls back to sub-frames for layers whose content changes during the shutter, so it matches the full-quality blur.
- The fast motion blur now also blurs what moves inside nested compositions, at their own speed.
- A large layer turned in perspective or pinned on four corners (a wide title, a floor, a 4K capture on a phone screen) is no longer cut to the frame, and floors seen at a grazing angle stay clean.
- Blend modes (add, screen, multiply, overlay, darken, lighten) now blend with the composition's background colour; the light leak and spotlight presets look as intended over a plain background.
- A shape with both a fill and a stroke, or any layer that draws several coats, now fades as one picture instead of showing two tints of stroke; a nested composition fades as a whole.
- A curved path no longer loses its top or sides when it has a shadow, glow or blur, and its selection box fits the curve.
- Thick strokes (wider than about 96 px) are no longer cut when the layer has an effect.
- Particles are no longer cut when the layer has an effect such as a glow.
- Particles no longer jump or vanish when their rate is animated, bursts work, and each particle keeps the speed, size and colour it was born with.
- Blur, drop shadow and glow now render in browsers whose canvas has no filters (such as Safari), on the graphics card, with the same look.
- A mask with both expansion and feather now has a smooth edge, without a bright ridge or shelf.
- A layer that fails no longer breaks the whole frame: the preview shows the rest and marks that layer, and an export stops with a message naming the layer, the time and the cause, with an option to export without that layer.
- Halftone dots and bloom now look the same in the reduced preview as in the full-size export; halftone dots no longer shimmer or form a moiré at small sizes.
- An export no longer fails when the graphics card is briefly taken back (sleep, driver reset, too many tabs): it waits for the card and redoes the frame, and stops with a clear message only if the card does not come back within 10 seconds.
- Recipes, templates and the diagram, charts, interface, chat and walkthrough packs fit long text: balanced lines, then a smaller size, then an ellipsis, always inside the safe area (clear of TikTok and Reels buttons in vertical frames).
- The lower third's band now follows the measured name and role, on two lines at most.
- The section title's bar no longer cuts through descenders (g, j, p, q, y): it sits under the last line, as deep as the font's descenders go.
- Diagram labels are centred in their boxes, and diagram lines, boxes and labels stay readable on a dark background.
- Captions never go past their width: a word too long shrinks the whole group, lines are balanced, French « ! ? : ; » never start a line, Arabic and Hebrew read right to left, Japanese and Chinese break between characters, and uppercase follows the transcript's language.
- A layer added from the menu never shows an empty picture: it waits with a « Choose: Transcript » hint and a button to that setting, brings the data file it needs (formula, map), or starts with an example.
- Layers added on a dark project no longer come in near-black: the flock, the plain stick figure and interface pieces take colours and a theme that show on the background, and badges, cursors and device frames are sized for the frame.
- Data typed as text reads numbers the French way too (« 12,5 », « 1 200 », « −3 », « 12 % », « 3,2 M€ »), says what it could not read, and negative bars hang under the axis; journey names can be separated by semicolons.
- A counter that gains or loses a digit (99 → 100) keeps its units under its units, the new digit rolling in from nothing.
- Kinetic text no longer breaks emoji, Arabic, Hindi or accented letters: joined scripts move by word in their reading direction, the landed line looks exactly like a Text layer, and a line too wide for the frame is fitted.
- Duplicating several selected layers copies all of them in one step, in order, with the links between them, and selects the copies.
- Dragging one layer of a multiple selection in the viewer moves all the selected layers together and keeps the selection.
- Searching for a sound answers at once from names and tags, in English or French; the 200 MB model that searches by meaning is only downloaded when you ask for it, with its progress, and the recordings search no longer shows a progress past its total.
- When no local assistant is running, the editor looks for it less and less often (up to every 5 minutes), not at all in a hidden tab, and again at once when you come back or open the assistant.
- Every place that takes files (resources, home screen, assistant, menus, the desktop app) accepts the same formats, MKV and M4V included; a video or sound this browser cannot decode is refused at import with what to do, and an animated GIF or WebP is offered as a video instead of silently becoming a still picture.
- Interface overflows: the inspector's word choices (like text alignment) shrink instead of being cut off, long assistant suggestions wrap, the export panel no longer shows what is behind it, opening Settings ends a running guided tour, and shortened labels and card subtitles show their full text on hover.
- Ready-made layers (light leak, spotlight, neon title, frosted card, and the presets of the shipped plugins) now fit any composition size and shape instead of assuming one format; plugin presets can do the same with `relative: true`.
- The split screen uses every picture or video you give it (up to six), picks a layout from their number and the film's shape, offers columns, bands, a grid or a picture in the picture, and says which media it left out.
- Building the editor from its own folder no longer produces a blank page; a build that misses a file now fails with what is missing.
- Fixing the size for a publishing destination no longer breaks the film: a film of the same proportions is rendered at the destination's size and frame rate without changing the project, and a film of other proportions gets its own version (filled, or whole over a blurred copy, its colour or a gradient), the original left as it is
- The first export of a session no longer waits silently for the video encoder to start: the export panel asks for it as soon as it opens, the answer is kept for the session, and the progress says the encoder is being prepared when it is not ready yet
- Long exports no longer have to fit in memory: the film is written as it is made, to the place you choose when your browser asks where to save, or to the browser's private storage otherwise, with a clear message when there is not enough room; PNG sequences are written as a streamed ZIP
- Exports put in the queue now keep every choice of the export panel (quality, size, weight, sound, GIF and image settings)
- The weight an H.264 export expects is corrected by the bytes actually written again.
- SVG export: clipped layers, compositions with a camera and its depth of field, track mattes and sound-reactive expressions now look as they do in Tramme.
- CLI: tramme cloud-export works on a project folder again.
- Recipes and dressings: labels, list items, subtitles and other secondary text no longer shrink below the size a phone can read; a text too long ends with an ellipsis instead.
- GIF export: a film at 30 frames a second kept its length (it played 10 % fast before).
- Undoing a deletion now gives back the project file exactly as it was: a removed item no longer comes back at the end of its list.
- Closing a renderer (an export, a still) now frees its decoded pictures and videos instead of keeping them in memory.
- The export panel's choices (quality, a weight not to pass) no longer run past the panel; long words shorten with a tooltip.
- A see-through shot no longer shows twice while a transition plays from it, and every transition starts exactly on the outgoing shot and ends exactly on the incoming one.
- The plugin sandbox bundle leaves out the engine modules it does not use, so it stays under the size its data: URL allows.
- A variable font was registered at weight 400 only, so other weights were faked bold.
- A text field no longer commits twice when Enter is pressed (Enter, then leaving the field), which made two undo steps.
- The springtime colour look no longer shares its French name with the spring motion.
- The picture zooms toward the pointer, Shift+1, Shift+2, Ctrl+0 and Ctrl+plus or minus work, the wheel moves the view, zoom reaches 3200 %, and Space held to move the view no longer starts playback.
- Keyboard shortcuts work on French, German and BÉPO keyboards: number keys jump to markers without Shift, . overwrites with or without Shift (F9 and F10 also insert and overwrite), and keys show as the keyboard types them.
- Lottie export samples spring, steps and points curves frame by frame, so they play as in the preview.
- The picture's toolbar and drawing bar no longer run past narrow panels (tablet, phone) and have larger touch targets; field units are easier to read
- Property rows in the timeline's names no longer drift 2 px from their tracks
- Text styles are laid on text layers only again, not on shapes, which now have a second stroke too.
- The local server's plugin sandbox is built as small as the editor's, so project plugins load again in exports.
- SVG import applied a list of transforms (translate then scale) in the wrong order.
- SVG to paths refused a draw-on of false; a group's opacity in an imported SVG now applies to the group as one, and a drawing that overflows its frame is clipped to it.
- A sound cut in the middle of its file no longer clicks: a 3 ms micro-fade at each cut (none where a cut takes nothing out), and loops wrap with a 10 ms crossfade.
- The tracker finds an object again after it was hidden and stops once it leaves the frame.
- Waveforms and spectrograms of long files are read a piece at a time instead of decoding the whole sound in memory.
- The sound of an excerpt of a long file is decoded for its own seconds only, in the export and the preview.
- Effects that read a layer at other times (echo, trail) now show a video's own frame at each of those times.
- Films exported by the editor carry the sound of their web scenes' media, as the command line does, from where the scene starts.
- A web scene's server closes even while the browser keeps its connection open.
- Projects with code start again: the plugin sandbox's worker is back under the size Chrome can start it from.
- Formulas: radicals and matrix delimiters are drawn stretched to their content.
- Code view: the SVG still of code being typed no longer fails.
- Code view: line numbers of ten and more no longer run past the panel's left edge.
- End screens and an intro's logo now play their entrance: the exit animation was computed before the entrance was written and replaced it.
- Title cards: before-and-after and price columns appear column by column, accent words switch to a readable brand colour on pale grounds; split screens of three panels or more stagger their entrances; the constant-speed check samples short entrances densely enough.
- Title cards: words set on the accent colour (a boxed title or figure) take a colour that reads on it.
- A template's title cards and intros no longer show a card's sample words in a field left empty; parts revealed without a fade exist only from their entrance.
- Desktop app: a project's thumbnail can be cleared again (a null in a project update was read as no change).
- The home screen's template previews draw again: their silent preview no longer names the music it leaves out.
- Refractive glass theme: words on floating controls and menus stay readable over a dark picture, and the glass stays frosted on computers where bending the picture slows the interface.
- Guided tours: they wait until the interface is left alone, never open over a window, stand beside what they describe (a sheet on a phone) and offer « Never again ».
- Escape in a text field gives the typed words up instead of saving them.
- The Studio screen filled the window again (a voice panel's class had squeezed it to a strip); the Simple bar, the notes' head and the settings' section head wrap on a phone; the settings' buttons keep their height; a cut property name reads in full on its help card.
- Kinetic title, quote and map journey no longer crash when run with nothing written; the menu's recipes say what to do in your language.

## [0.39.1] - 2026-12-07

### Fixed

- Aligned the isolated scene-form review check test with the relaxed film-plan rules allowing consecutive scenes of the same kind.

## [0.39.0] - 2026-12-07

### Added

- Interactive moodboard exploration before building: `extract-moodboard` samples colour DNA and preview frames from reference images and videos, and `moodboard` presents 1 to 3 distinct visual directions (swatches, typography, materials, motion) for user validation in the chat or dialog, saving `assets/moodboard.json` and updating palette tokens.
- Studio Kit helpers in `/vendor/scene-runtime.js` for deterministic seekable web scenes (`clamp`, `lerp`, `invLerp`, `remap`, `smoothstep`, `cubicBezier`, `ease`, `spring`, `beatGrid`, `seededRandom`, `fitCanvas`, `createShaderPass`) along with the Web scenes and Moodboard reference guides.
- Directional optical whip blur finishing effect (`look.whip`, with `amount` and `angle`).

### Changed

- Relaxed creative guardrails across the assistant prompt, critic, film plan, scene form checks and typeface tools: bespoke Canvas2D/WebGL2/GLSL web scenes, custom shaders, 3 to 4 editorial typefaces, consecutive scenes of the same kind, rapid beat-synced montages (0.25 to 0.5 s cuts), Web Audio procedural sound and deliberate micro-editorial framing are no longer artificially blocked.
- Short films (up to 30 s and 6 scenes) stay in one coherent assistant context instead of splitting scene by scene; long films (> 30 s or > 6 scenes) still build apart, falling back to composition durations when scene lengths are omitted from the plan.
- Kept prescriptive UI/walkthrough widget packs (`interface.js`, `walkthrough.js`) out of the assistant's default prompt so interfaces are designed originally from the validated moodboard unless explicitly searched.
- Nested web scene snapshots now use direct canvas compositing for Canvas2D/WebGL2 scenes and Blob-backed SVG decoding for DOM scenes (removing the 2 MB data URL failure), capture at preview scale during live preview (keeping full resolution for exports and stills), drain paused motion-blur sub-frames in one refine pass, keep up to 24 frames in cache and retry transient snapshot errors after 2 s.
- Reduced main-thread overhead in the web editor by reading `uiTime` in `Viewport`, isolating the timecode component from `Transport`, and enabling esbuild code splitting in development builds.

### Fixed

- Centered the Studio "At work" card within the viewport inset so it no longer overflows below the 16:9 canvas frame.
- Clamped oversized equirectangular HDRI environment maps to GPU texture limits and recovered automatically from `webglcontextlost` in the compositor and renderer.
- Accepted `webscene` layers as valid closing frames in the completion critic.

## [0.38.0] - 2026-12-04

### Added

- The same brief asked in two projects gives two films: each project draws three starting points from a pool of angles on a subject (one object followed, the figures made physical, seen from above, a day of the person it serves…), and the assistant starts its directions from them, replacing one that does not suit the subject.
- When nothing in the editor, the project or your plugins does what you ask, the assistant looks in the marketplace, tells you which plugin it found and why, and installs it once you say yes.
- The checks read every picture on screen, whatever made it: words drawn inside a picture, which translations and corrections cannot reach, and a picture shown larger than its own pixels, which looks soft or blurred. Text over a busy part of a picture, or too close to it in colour, is now found on every picture too. The words are found on your computer by PaddleOCR's small models (13 MB, downloaded the first time), listed in Settings, Models.
- Words in 3D: the extrude pack sets a word or a short title in Archivo Black, DM Serif Display or Bebas Neue, accents included, and extrudes it with a bevel into a 3D model layer under the studio light (`/extrude-text`).
- The volume of a time field: under a Time field modifier, and under a distribution that has one, Volume shows every element's animation in rows across time, so the slant of the field is seen at a glance. For a field along a direction, a dial beside it turns the angle.
- The scenes the assistant builds apart show side by side in the conversation, one card each from the start: waiting, being built with its current step, built or not finished, with its last picture and what it cost.
- Recorded sounds shipped with the editor: whooshes, risers, cinematic impacts and foley (paper, cloth, typing, keys, footsteps), 27 CC0 recordings of Freesound beside Kenney's packs, found first when a film asks for them.
- HDR exports from the command line: `tramme render --hdr pq` or `--hdr hlg` writes the film as an HDR signal at 10 bits (MP4 in H.265, MOV in ProRes, WebM in VP9), its white at HDR's reference white, so it sits at the right level beside HDR footage.

### Changed

- Over a talking video, the checks say when the inserts hide the speaker too long or the face is seen less than 40 % of the time; a moment where the footage itself shows nobody is no longer called a stretch of the speaker alone, and a text on a plate is no longer said to cover the face under the plate.
- A person's head is read from their height: a speaker gesturing with both arms no longer has every keyword at the bottom of the frame said to cover their face.
- `tramme check` reads the analyses the project holds (who is filmed, the free space of a frame).
- The checks see the picture through the composition camera: a text a zoom pushes past the edge of the frame is reported, and a text a zoom enlarges is read at its size on screen.
- `tramme check` reads a project with expressions: its checks run on the render page, where a render runs them too.
- 10-bit exports from the command line keep soft gradients smooth: the layers are drawn at more than 8 bits until the encoder.
- With "Draw every project in its sandbox" on, a plugin that cannot load no longer takes the project's other plugins with it, and a tool asked for while a plugin was still loading waits for it once.
- A change made of malformed operations is refused with a plain reason.
- A video or a sound in a format a browser cannot play (Ogg Theora, AVI, MKV, AIFF…) is refused with what to do: save it as MP4 or WebM (WAV, MP3 or M4A for a sound) and add it again.
- Stabilisation follows the scene rather than a subject crossing it, even when the subject fills a large part of the frame.
- Stabilisation reads only the part of a video its layer shows: a shot cropped in its frame is steadied on what is seen, and a split-screen source on its own half.
- The site's Before and after shows stabilisation: a road filmed by hand with a long lens (public domain, Wikimedia Commons), its shake from 7.9 px to 0.8 px for a zoom of 9 %.
- When the assistant's account reaches its limit while it builds a film scene by scene, it stops there and says how many scenes are left, instead of failing each one and assembling a film with holes; asked to go on later, it builds them.
- Importing or opening a project that carries code no longer fails on a busy computer: its sandbox gets 30 seconds to start and each plugin 30 seconds to load.
- An installed plugin asks for each thing it reaches the first time it uses it, saying what will happen: sending to an address, using your account with a provider (which may cost money), writing a place in the project. A yes is kept for that plugin and that one thing. Settings, Plugins, lists them under each plugin, to take one back or give it in advance. Plugins installed before ask at their first use too.
- An export the encoder refuses says the encoder's own reason.

## [0.37.0] - 2026-11-25

### Added

- The desktop app publishes films in the gallery, updates them, takes them off and copies the projects of others. A project of the account keeps one film, published from the web or from the desktop app.
- The export says what publishing in the gallery still needs (an account, the MP4 format, the export itself). Once the MP4 is ready, publishing is the main button.
- The site's Explore page has a search, by title, description or creator, with or without accents.
- A sound effect or a music bed that comes back with a voice talking in it is refused before it enters the project, where the server transcribes speech. The assistant does not pay for another try unless asked.
- Notifications can carry an action: open a project once it has moved, or try a failed move again.

### Changed

- Moving a project between the account and the computer runs in the background, with its progress in the top bar. If a project is opened meanwhile, the move carries on from the page that opens, without sending again the media already copied.
- A project being moved cannot be opened until it arrives. If it was edited during the move all the same, it stays where it was.
- The block of export destinations is now called "Prepare for a destination".
- Sound effects and music are asked of the providers without speech or narration.
- The site's Explore page, film pages and landing show only the films people published. The repository's examples are no longer shown there.

### Fixed

- The desktop app saves project versions. They were refused with "location not allowed by the format".
- A plugin read again after an edit is no longer announced as stopped, and the picture stays in the viewport without an error. Identical notifications show once.
- The `/` and `@` menus of the home page open beside the words, on the side that has room, and stay in the window with many files attached. The row chosen with the keyboard stays in view. Long lists of files scroll on their own.
- A move interrupted halfway is taken up instead of asking to delete the partial copy.
- When the gallery does not answer, the publishing dialog says so and offers to try again. It looked as if nothing had been published.
- On the site, an unknown film address answers with the 404 page instead of an error 500, and the beta site reads the beta gallery.
- In the desktop app on macOS and Linux, links to the site no longer point to a local address.
- The companion's published package names its repository.

## [0.36.1] - 2026-11-22

### Changed

- Back from a project, the home page shows the projects at once, as this device last listed them, then updates the list when the server answers. The list is forgotten at each sign-in and sign-out. The thumbnails stay in the browser's cache instead of being asked again on each visit.

### Fixed

- The watermark's shadow follows the shape of the logo. It was cut straight on its left and right sides, like a box.
- On a small screen or with wide side panels, the bars no longer cut their last items. The timeline's bar, the tabs of the left panel with their +, and the head of the assistant drop their least useful items first, then keep their icons alone. The viewport and the timeline keep at least 480 px, and the side panels give way.
- In a narrow inspector, pairs of values (W and H, X and Y), colours and lists show their whole value.
- A page that does not leave after being asked to, for example to open your space from a project, no longer stays hidden behind the loading screen.

## [0.36.0] - 2026-11-22

### Added

- The assistant builds a scene from a short script, a scene builder, instead of hundreds of operations. It writes `assets/builds/<name>.js` and runs it with the new `build_scene` tool, in the project's sandbox. The script receives a kit that writes keyframes, entrances, typing and unique ids, and measures text with the project's fonts. To change the scene, the assistant edits the script and builds again. A build replaces only the layers the same script made last time; sounds placed by other tools and layers the user added stay. If a layer the script made was changed by hand since, the build stops and names it. See "Scene builders" in `docs/document.md`.
- `render_sheet` shows several moments of a composition on one labelled picture, in one call.
- Scenes built apart are now built with a scene builder.

## [0.35.1] - 2026-11-20

### Fixed

- The delivery check of a video counts the audio samples as each frame is decoded, instead of reading a summary at the end that could be missing. When the codec is wrong, it now says so.
- A web scene inside a nested composition now shows in the viewport, paused and while playing, instead of a "loading" label that never went away. The viewport draws it from the scene's own pictures, the same ones the exports use. The prepared passages draw it too, and they are redrawn when a scene file changes.
- The hidden frames used to take the pictures of web scenes are released when another project opens.
- When the assistant tries to write a web scene with the general file tool, the refusal now points it to write_scene and edit_scene.

## [0.35.0] - 2026-11-20

### Added

- The editor and the desktop app export web scenes as MP4, WebM, GIF and PNG sequences. Each scene draws its own picture for every frame, and Tramme composites that picture with the rest of the film.
- The assistant sees web scenes. `check_scene` returns stills of the scene at its start, middle and end, or the error its page raises. Stills, contact sheets, the critic and the storyboard show the scene in the film instead of a placeholder.
- A web scene can use the files of another scene in the project, such as the fonts of an interface kit, through `../<scene>/...` or `/scenes/<scene>/...`. Those files are read-only. When one of them changes, the scene is captured again.

### Fixed

- `tramme still` captures web scenes, as `tramme render` does.
- When a picture is changed from a reference without naming a provider, Tramme picks OpenAI or Gemini instead of a provider that only draws from words. If neither key is set, the error says which key to add.
- The web scene preview loads pictures named in a `style` attribute whose quotes are written as `&quot;`.

## [0.34.0] - 2026-11-20

### Added

- The Assets panel imports whole folders, with an Import a folder button or by dropping a folder. A folder that holds a `scene.json` comes in as a web scene under `scenes/<name>/`, with its files and subfolders kept. A folder dropped on the home screen does the same.
- PDF and Markdown files imported in the Assets panel join the project's material: the Direction tab lists them and the assistant reads them.

### Fixed

- The assistant can read a web scene's HTML, CSS and text files before it edits them.

## [0.33.0] - 2026-11-20

### Added

- The assistant can read the waveform and vectorscope of a rendered frame, measure near-black and near-white pixels, check RGB clipping and sample a white or grey patch. It can also apply any of the eight built-in colour looks at an adjustable strength, as editable effects.

### Changed

- When grading footage, the assistant checks the source profile, corrects colour balance and exposure, then measures the result again. When refining an existing grade, it starts with the current effects and preserves the intended look.

### Fixed

- The CLI writes AAC-LC audio in MP4 exports and checks that the expected audio track decodes in the finished file.
- Video exports report an unreadable sound source by name. The editor checks that the finished soundtrack can be decoded and exports WebM with Opus if the browser cannot encode AAC for MP4.

## [0.32.1] - 2026-11-19

### Fixed

- Sandboxed video exports send each decoded picture at its rendered size. When overlapping layers or motion-blur samples exceed the transfer budget, Tramme reduces the resolution of those pictures for that frame so the export can continue.

## [0.32.0] - 2026-11-19

### Added

- A project lives in one place, this computer or your account: on desktop, each card shows where, and its menu moves it either way. A move copies the project with its exports, checks the copy file by file, and only then removes the original; an older, different copy in the account is never taken for it.
- Prepared passages: while nothing plays, the preview draws ahead the moments too heavy to play live (overlapping videos, frames that came late) and plays them back smoothly. An edit elsewhere keeps them; an edit there prepares them again. A setting turns it off.

### Changed

- Playback decodes the next frames while the current one shows, and starts the next shot 0.6 s before its cut: on a 4K edit cut end to end, 3 frames out of 118 come late instead of all of them.
- While playing, a video shown at half its size or less is made small on the graphics card: a 4K take plays at 93 frames per second instead of 56, two overlapping shots at 45 instead of 35. Still frames and exports keep the full picture.
- A video too slow to decode on this computer gets its light copy automatically, without a question; the setting is now called "Light copies for the preview".
- The timeline's thumbnails decode apart from the preview, so they no longer hold up the frame it waits for.
- Cloud projects read videos in pieces of 8 MB, and the preview keeps decoded frames as they are, instead of copying each into a canvas.
- The gallery refuses a film over 60 MB before uploading anything, and publishes a film alone when its project is too large to share.

### Fixed

- Downloading a large project from the cloud streams its videos instead of reading them whole, which cut long archives short.
- A failed export shows why in the export queue, in plain words.

## [0.31.0] - 2026-11-18

### Added

- Local CLAP sound search and candidate judgment, with precomputed vectors for the shipped catalog; sound family bans and user-library preference.
- Credited CC BY recordings and Jamendo music through anonymous Openverse, with beat analysis saved for music beds.
- Sound-specific cue timing, music-key tuning for pitched effects, mono cancellation warnings and rhythm checks against saved reference films.
- Path deformers (wave, noise, twist and bend).
- Lottie import of positions animated with X and Y apart (After Effects' Separate Dimensions), and of zero-length layers that serve as parents.
- SVG and Lottie export of projects with expressions, plugins or Free code, in the editor, the desktop app and the command line: the conversion runs in the project's sandbox.

### Changed

- Projects are trusted once, as a host application trusts its plugins: your own projects, the assistant's code and a project whose code you accepted on import play and export at full speed. The sandbox draws projects that carry a copy of an installed plugin, and every project when the setting asks for it; `tramme render --isolate` does the same on the command line.
- Exports in the cloud run a project's code at full speed, in a Chrome cut off from the network.
- A project saved in your account shows a cloud icon on its card, in place of the word.
- Exports from the command line and in the cloud encode with the quick settings by default, about three times faster for the web and social networks; `tramme render --master` keeps the slow settings for a film edited or archived further.
- A fast export encodes with the computer's video chip when it has one (NVIDIA, Intel, AMD, Apple), and in software when the chip fails; its motion blur follows each layer's movement in one pass instead of drawing every frame several times. A 15-second showreel exports in 47 s instead of 117 s for the master. Rotations and changes of size stay sharp in a fast export; the master blurs them.
- A plugin's tool saves files under `assets/` only; the document, plugin code, web scenes, versions and conversations stay out of its reach.

### Fixed

- The preview says plainly when the project's sandbox stopped, and recognizes a memory limit again.

## [0.30.1] - 2026-11-17

### Fixed

- Cloud exports can start Chromium in the renderer container when it runs as root; projects with plugins no longer fail during archive validation for that reason.

## [0.30.0] - 2026-11-17

### Added

- A project brought into an account keeps its original ID, so a second import or another window can recognize the same project.
- A transcription can be stopped while it is running; its progress shows which service is working and when a local model is downloading.

### Changed

- On desktop, a signed-in transcription can use the account's cloud service. The companion runs its local Whisper model in a separate worker thread so transcription does not block its other work.
- Projects already brought into an account are hidden from the device's local list and skipped on later imports; an incomplete copy remains visible for retry.

### Fixed

- Simultaneous imports with the same project ID no longer overwrite each other in folder-backed storage.

## [0.29.0] - 2026-11-16

### Added

- **Blocks of the script**: the prompter's Blocks tab gives each sentence of the script what to show over it (empty: the camera); `/blocks` builds them where each sentence is said, and proposes an idea for the empty ones first.
- **A film from a voice**: `/from-voice` makes a film from a voice recording alone: transcribed, cleaned, cut, planned on its words, built, given its music and effects.
- **My style**: "Keep as my style" in the direction keeps the project's palette, typefaces, tone and rules (in the account when signed in, on the device otherwise); the home screen then offers it, and the assistant follows it from the first turn.
- **The prompter**: in the studio's bar and the atelier's timeline, the script written or pasted (kept with the project), then said to the camera while it scrolls at the pace chosen, after a count-in; the recording joins the project and the assistant's box is ready to keep its takes.
- **The takes chosen against the script**: the `takes` tool (and the assistant, asked to) reads a talking video against its script, sentence by sentence: the last good take of each one is kept in the order of the script, the false starts, repeats and words off the script are cut, and the sentences never said are named. The script is kept with the project.
- **Export for Premiere Pro**: "For Premiere Pro" in the export panel (on the server, and in the cloud with an account), or `tramme premiere <project>`: a zip with the timeline (Final Cut 7 XML, File > Import in Premiere), the footage and sounds with their cuts, offsets and levels (voices, music and effects on their own tracks), what is drawn under and over the footage as clips with alpha per scene (ProRes 4444), the captions as subtitles (SRT). After Effects imports the same clips.
- **Export on the server, in local**: `pnpm renderer` starts the renderer on this machine, and the export panel of `pnpm dev` offers "Export on the server", rendered as the desktop app renders it.
- **Told when an export on the server is over**: a notification of the system (browser, desktop, phone) when the app is in the background, a message in it otherwise, followed from any page and after a reload; with an account, a mail too, with the way back to the project.
- **Several commands in one message**: a `/command` can be written anywhere in a message (at its start or after a space), as many as needed; the assistant gets each of them, in the order written. One tool alone at the start keeps its form and runs at once, as before.
- **Preferences kept with the account**: signed in, the theme, the view, the language and the other preferences are the account's, the same on the web, the desktop and the phone; an account without any takes those of the device it signs in on, and each change is sent back. What belongs to a device (its update checks, its quick launcher, its dictation's source) stays on it.
- **Export in the cloud from the apps**: signed in, the desktop and phone apps offer "Export in the cloud" and "For Premiere Pro" for the projects of the account, followed and downloaded as on the web.

### Changed

- The default theme is Liquid Glass, its surfaces bending the picture behind them; a theme already chosen stays.
- Bringing the projects of a device into the account goes on behind: the dialog closes once they are chosen, the top bar shows how far it is, the end is told, and those that could not be brought can be tried again from there.
- On a phone, the home screen's sign-in button is its icon alone, the size of the buttons beside it.
- In the message boxes (the assistant, the studio, the home screen), the commands and tags the project knows are marked where they are written: a `/command` in the accent, an `@tag` in another colour; an unknown one stays plain words.

### Fixed

- On the home screen, a file's tag replaced the letters "s" of its name instead of its spaces.
- An export in the cloud failed with "Could not resolve @tramme/interop": the renderer's container now finds every package the render page takes from the editor.

## [0.28.0] - 2026-11-16

### Added

- **Pins moved by hand**: in the studio, a pin of the note being written or of a retouch in the list is dragged by its number to another place of the picture; a path or an area moves whole and stays in the frame, and what it points at follows (the layer under a point or a path's start, the layers a selection takes in).

### Changed

- The assistant's work in progress (what it does, its stages, its last steps, pause and stop) sits at the bottom of the conversation and stays in sight while you scroll; the takes and the pictures it looked at stay above it.
- The watermark is in the top left corner of exported films, and anyone can turn it off in Settings, Behavior, until accounts are open to all.
- `app.tramme.dev` is the deployment with accounts, deployed by the platform when `main` moves; the personal environment's addresses in `apps/worker/wrangler.jsonc` are an example to replace with your own domain's.

### Fixed

- On a project with more pictures than the memory keeps, the storyboard, the preview, the home screen's picture and the exports of an isolated project drew a frame without some of its pictures, and the storyboard showed the engine's error over the film. The pictures a frame shows are loaded before it is drawn; a storyboard frame that cannot be drawn keeps its last picture.
- While the preview was loading, the picture showed "Isolated selection could not be calculated: preview is not ready": the panels that read the layers through it now wait for it, and adding a mask or drawing an area at that moment says to try again in a moment.
- The image of the export in the cloud failed to build: the build's own `node_modules` were copied into it (`.dockerignore`).

## [0.27.0] - 2026-11-15

### Added

- **Projects in your account**: on a deployment with accounts, signing in keeps your projects, libraries, conversations and provider keys in your account, the same in every browser you sign in from; signed out, they stay in the browser as before. The keys are kept sealed, and deleting the account deletes its files.
- After signing in, the projects made in this browser before can be brought into the account (offered once, and in your space); the copies in the browser stay.
- A save that cannot go through waits instead of failing: when the project was saved from another tab or device since it was opened, you choose which version stays; when your session ended, you sign in again and the changes are saved.
- Your account's button in the project's top bar; the project is saved before you leave it for your space or sign out.
- **The gallery**: a film you just exported as MP4 is published from the export's panel, with a still taken in its middle, a title and a few words, in the gallery or reachable by its link only, and the project offered for copying or not. It is signed with your public name, which you choose in your space. "Open in Tramme" on the site copies a published film's project into your projects (its code is asked about first, as any project from someone else). Visitors can report a film.
- **Export in the cloud**: signed in, "Export in the cloud" in the export's panel renders the project on a server as the desktop app renders it (`apps/renderer`, the command line with Chrome and ffmpeg, in a container); the page can be closed, and the film lands in the project's renders, to download. The jobs wait in a queue, one render at a time.
- **Export by API and command line**: API tokens of the account, made and revoked in your space (shown once, only their hash kept), let `tramme cloud-export <project>` send a project to your account, have it rendered in the cloud and bring its film back. A token reaches the projects and their exports only.
- **The plugins' marketplace**: on a deployment with accounts, the plugins settings have a "Discover" section: plugins published by their authors, installed through the same question as an import, their package checked against the catalogue's hash, newer versions offered. An installed plugin is published from its row under its author's public name; a plugin that reaches the network or keys is listed once the back-office has reviewed it. A plugin can be reported; a revoked version is turned off at the next check, and you are told which.
- **The back-office** (`/admin`), for the people who run Tramme: find an account by its address, name or public name, see its plan, end its sessions, give it a plan until a day or put it back on Basic, close it with its projects and films; read the gallery's reports, take a film down, put it back, set the reports aside.
- **The desktop and Android apps signed in**: your account's projects are listed beside the ones of the device's folder, marked "in your account", and open and save in the account, their pictures, sounds and videos read in parts. The projects of the device are brought into the account from your space, through their archive; the copies on the device stay.

### Changed

- The site hides the prices until the payment opens: no pricing page or link to it, no price or credit question in the FAQ, no paid sections in the terms, no offers given to search engines; the app's space shows no offers either. One switch brings them back, on the site and in the app (`PAYMENT_OPEN` in `packages/plans`).

### Removed

- The deployment of the server mode on Cloudflare behind Cloudflare Access (`pnpm deploy`, its bucket and its documentation): the server mode is `pnpm dev`'s, on this machine. The public deployment is the personal mode (`pnpm deploy:personal`), and the deployments with accounts take its place for the projects kept on a server.

## [0.26.1] - 2026-11-15

### Fixed

- **The companion's npm package is `@qualris/tramme`**: npm refused the name `tramme`, so the `npx tramme` that 0.26.0 shows started nothing. Start it with `npx @qualris/tramme`, or install it once with `npm install -g @qualris/tramme` and start it with `tramme`; the editor shows the new command.
- The assistant's panel said to start the companion "in the Tramme folder": it now says to start it in a terminal, with Node.js 20 or later, and the messages that ask to start it give the command.

## [0.26.0] - 2026-11-15

### Added

- **The local companion on npm**: `npx tramme` starts it on any computer with Node.js 20 or later, with no repository to clone. It pairs by itself with the Tramme app and the desktop app (`--origin` adds another address), and the assistant's panel shows the command to type. The first transcription installs the local speech recognition once (about 150 MB, in `~/.tramme/whisper`). In the repository, `pnpm tramme agent` runs the same companion.

### Fixed

- **No terminal window flashing on Windows** while the assistant works or lists its models: the Antigravity CLI started its own update in the background, at most every 15 minutes, and that update opened a window. The companion now runs Antigravity with its auto-update off.
- **The Android app is in the release again**: the stable app's build stopped on an empty configuration ("EOF while parsing"), so the release carried no `tramme-android.apk`. It builds again, and the site offers it.

## [0.25.0] - 2026-11-14

### Added

- **The Tramme watermark**: exported films (MP4, WebM, GIF, PNG, 10 bits) carry the Tramme mark, all white, in the bottom right corner; every 12 s the whole logo opens from it, stays for a few seconds and closes back. It is always there on Basic and without an account; on Plus and Pro it is on by default and a switch in Settings, Behavior turns it off. The first export that carries it says so. The command line's renders and stills carry it too.
- **Talking videos dressed on the words**: before the first insert, the assistant sets one graphic charter for the whole video (a plate, an accent and a backdrop taken from the colours of the room, the grain over it), then reads the moments of what is said (the figures, comparisons, lists, names, questions and new parts, each with the moment its words are said) and builds full-frame inserts that replace the face and tell a small story on those words. Section titles can be written with the voice, each word appearing as it is said. The check now names a keyword that appears after its word is said, an insert that holds still for 2.5 s while the voice goes on, and two inserts in a row built the same way; the review does not pass a talking video until they are fixed, and holds it to 3 s of stillness instead of 4.
- **A voice-over from words**, next to the microphone in the timeline: type what to say, pick one of five voices chosen to differ (warm, deep narrator, lively, soft, clear), each heard on a sample sentence in your language (made once, kept in the sound library), and the take lands on a new voice track at the playhead, the music ducked under it and the voice cleanup on it, in one undo. The whole library stays one click away, and the five voices offered are a list you edit in the Sound settings.
- **Smooth slow motion with RIFE**: in the Models settings, the slow motion can make its frames with RIFE, a network that learned how things move between two frames (21.6 MB, MIT), instead of the built-in block matching. It runs in the browser, on the graphics card, and goes on on the processor if the card stops. The frames are made at the film's size (a 4K clip in a 1080p film at 1080p), and in overlapping tiles above 1080p.
- Menus and panels that grow after they open (a list arriving) are placed again, so they never run off the screen.
- **Remake a reference** (`/remake`): give a video, a gif or a Lottie you like, add your logo, screens, footage and words, and the assistant makes the same video around them. It reads how the reference is made (its shots cut to the frame, its music, the places where content sits, its moves, its transitions, its colours and its type, the camera measured on its pixels), shows you that reading scene by scene to correct (an asset to choose for each place, a scene to remove or merge), then plans the film on it, timed on your own music when you give one. The review checks the film against the reference: the scenes, their lengths, the cuts on the beats, the places filled, and never a word, a logo or a picture of the reference. A setting goes on without showing the reading first.

## [0.24.0] - 2026-11-13

### Added

- Colour grading as a colourist's tools do it, in a new Colour category of effects:
  - **Colour grading** (`fx.grade`) develops a clip: a camera's log (Sony S-Log3, Panasonic V-Log, ARRI LogC3, Apple Log, Canon Log 3, HLG) read into scene light with its gamut, then brought to the screen with its hues kept: colours outside the screen's range pulled in instead of turning cyan, highlights rolling off toward white instead of clipping; white balance (temperature, tint); exposure in stops; contrast, highlights, shadows, whites and blacks, masked by the brightness around each pixel so a window does not halo the wall beside it; texture, clarity and dehaze; vibrance that spares the skin, and saturation; colour wheels over the shadows, mid tones and highlights, and a global one, with their balance and blending; a fade.
  - **HSL** (`fx.hsl`) moves each of eight colours alone (hue, saturation, luminance), the greys untouched.
  - **Hue curves** (`fx.huecurves`): hue against hue, saturation and luminance, saturation by luminance and by saturation, edited on a curve with the hues along its foot.
  - **Colour isolation** (`fx.secondary`) picks a colour with the dropper (a sky, a skin, a shirt), softens its matte, and corrects it alone, or everything but it; its matte can be viewed.
  - **Film look** (`fx.film`: halation, bloom, grain in the mid tones) and a **Vignette** for a clip (`fx.vignette`).
  - Eight **colour looks**, ready-made grades put on the selected clips in one tap (Natural pop, Teal and orange, Warm film, Golden hour, Cool night, Bleach bypass, Faded matte, Black and white); on a phone they are tiles of the Effects tab.
  - The scopes add the RGB parade and the histogram beside the waveform (the one chosen is remembered), and show for every effect of the Colour category.
- The assistant knows when to use each grading effect, and reads a camera's log through `fx.grade` instead of a conversion LUT.
- The anime example is a new film, Paper Wings: a paper plane at sunset in four shots, drawn frame by frame (clouds lit from the side, the plane banking, telephone wires, a town with its windows lit), animated with sequences, parallax and a camera push.
- A proof of the assistant's work: one message turned a NASA raw take of 60 s into a 48 s film (cuts, captions, keywords, pictures over the talk, a title, sound) in 12.7 minutes, shown first, with its sound.
- A second proof of the assistant's work: one message turned five minutes of a NASA talk into three vertical shorts (42, 21 and 33 s), each framed on the speaker, captioned word by word, opening on a hook, in 42 minutes for $1.04; the clip plays the start of each in turn.
- Seven more proofs on real footage: a label that follows a car (tracking), a 16:9 walk made vertical with the frame on the man (reframe), a leap at a quarter speed with the frames between made by Tramme (slow motion), a portrait's skin smoothed at 100 % (retouch), a 640 × 480 photo enlarged by Real-ESRGAN (upscaling), two shots of one bridge by two cameras given one look (matching), and the pauses of a live answer cut (silences, 60 s to 55.4 s).
- The landing page shows three of the proofs, each opening its comparison on the features page.
- The features page shows features on real footage, before and after (Before and after): a line dragged between the two pictures, the clip, where the tool is in the app and the footage's credit. The first are colour grading on an ungraded Apple Log clip, keying on a green-screen take, a photo in 2.5D a title passing behind a person filmed without a green screen (all from Pexels), and a voice cleaned of a street's noise, 15 dB lower, played before or after at the same instant (from Wikimedia Commons), and word-by-word captions on a NASA interview.

### Changed
- The landing shows an editor at work: in Features, an edit playing on real footage (a viewer cutting to the shot under a playhead, a title and a grade clip over it, a click moves the playhead); each Animation card shows its idea moving (a key easing along its curve, a wiggle, a loop and a spring, a layer following another, a palette the shapes follow); one selection going through the toolbox, tool after tool; Export plays a shot beside its formats, each holding its frame (the vector ones drawn, Lottie moving); the platform shows one project on a computer and a phone. Everything plays only on screen, stands still with reduced motion, and loads only as it comes near: a video's poster now waits too.
- Online (personal mode), the providers in the settings sit on the dialog's own background: the key vault's page drew a grey slab of its own over the glass themes' translucent dialog (the theme's wallpaper, then an opaque fill meant to hide it), where the editor run locally draws them itself.
- A proof's line shows one picture on each side, up to the frame's rounded edge: the before was whole under the after, and its colour bled through the smoothed edge (a thin green line around the keyed take).
- The 2.5D proof compares the photo flat and in relief at one framing (the same scale, the parallax taken off the before) from a source twice as wide, so its picture is as sharp as the photo: the after was the photo enlarged by a third beside the whole photo, and read as softer.
- A photo in 2.5D takes no depth of field by default: a blurred background read as a softer picture, not as depth (fx.depthBlur stays at hand). The depth parallax leaves the photo as it is at rest: a pan moves the near more than the far, a push in grows the near by as much as it zooms, and nothing shrinks the far. It used to grow the near around the middle even when the camera only panned (a rock at the frame's edge, pushed 120 px off the water, left its outline echoed over it), and to shrink the far past the frame's edge (a mountain mirrored into the sky).
- Matching the look of a shot matches a camera's cast whole and its brightness and contrast only so far (0.1 and ×0.8 to ×1.25), black kept within 0.05: two angles of one scene show different things, and matching their spread whole lifted and tinted the blacks of the darker one (a tree against the sky turned olive).

- A layer's GLSL effects in a row run as one chain on the GPU: the layer is uploaded once and the effects hand their result to each other in half floats, so a grade, curves and a LUT stacked lose nothing between them; the result is dithered as it goes back to 8 bits, so a pushed sky no longer bands.
- A large effect's settings are folded into groups in the inspector (a grade's light, its presence, its colour wheels…), and an effect has a button that puts it back at rest. A curve's square double-clicked goes back to rest too.
- LUT, Curves, Colour wheels and Colour correction sit in the Colour category, and the menu that adds an effect is in sections by category.
- On a phone, the colour wheels and curves are larger, for a finger.
- The chroma key reads a green or blue screen by colour difference: hair and motion blur come out half transparent, and the screen's colour is taken out of those edges, which keep the subject's own colour.

### Fixed
- The closing section of the site's pages stays centred: its title and line were styled by a bare h2 and p, which weigh as much as the global reset, and whichever loaded last won.
- Matching the look of a clip just added reads its picture once the preview has loaded it: run at once, it said "the picture cannot be read yet".
- The first frame of a render waits up to 2 minutes for its videos, the others 20 s: two render pages opening a 4K source of 170 MB at once stopped on "frame 0 never finished". A segments' folder Windows still holds no longer hides the render's own error.

- A long tool call made through the companion stays open while the editor is at work on it: transcribing a 5-minute video took more than the 15 minutes the companion waited, and the assistant got "the editor did not answer". The editor now says every minute that the tool is still running; the 15 minutes count from its last word.
- The command line's picture checks measure text closer to how it is drawn: capitals, a heavy weight and the tracking make it wider, narrow letters and spaces thinner. A keyword in black capitals running to the frame's edges passed the safe-zone check; a title in lower case was flagged when it fitted.
- A photo in 2.5D moves in depth as the camera pans: the parallax follows the camera's pan (it followed only its zoom, so a sideways drift slid the whole photo in one piece), the near shifting more than the far. A depth pushed past the picture's edge shows the picture mirrored instead of a smeared edge, the photo is framed for the drift as well as for its relief, and its depth of field keeps the near subject sharp with a light blur far away (it blurred everything but the middle depth).
- Footage holds its own frame across the motion blur's shutter: with the composition's motion blur on (the editor's default), a filmed clip blended two of its frames where the shutter straddled them, which doubled a face and showed a title through a cut-out subject.
- The French interface writes 2,5D with a decimal comma.
- Cut the silences takes the pauses out: it removed only 0.24 s from the middle of each, whatever its length; it hears where the voice is in the sound (the voice detector the hesitations use), since a transcript's word timings stretch over the pauses and hid most of them, so it no longer needs a transcription first; and it works on a clip that shows part of its file, where it made an invalid document.
- The editor no longer stops saving after one of its own saves met another: a save asked (Ctrl+S, a version, leaving for the home) while the automatic one was on its way was refused as a change made elsewhere, and the saving stopped for the rest of the session, every later change lost. The saves now go one after the other, each naming the version the last one made.
- A nested composition is heard: the sounds of the videos and sounds inside it play in the film that holds it, in the preview and the exports, at its time, speed and loop (they were silent).
- A long film renders again in the editor and from the command line: its document, a few hundred thousand values well under 64 MB, was refused by the plugins' sandbox as too large (the launch film among the examples).

## [0.23.0] - 2026-11-12

### Added

- Tramme on Android: the desktop app's crate also builds as an Android app (`.apk` offered by the site, `.aab` for the Play Store), built and signed on CI only. The editor runs in local mode with the projects and the keys on the phone (the keys under the Android Keystore), imports from the gallery, exports a long video to a file instead of memory, then saves it to the gallery or the downloads or shares it; the back button closes, goes back, then leaves. It sells nothing and shows no update notice.
- `remove-bg` cuts a whole set of pictures out in one call (`images`), each saved as its own asset.
- The assistant's `write_file` changes a passage of a file (`find`) instead of writing a long plugin whole again.
- A plugin's tool reads the project's pictures, sounds and fonts with `ctx.readFile(path)`, through the editor: in the desktop app its sandbox could not fetch them (Origyn: a plugin written five times over).
- A film plan written again takes only what changes (`change` for some scenes, by name); the rest of the plan is kept.
- `node bench/run.ts <brief>` runs a brief of the bench alone on the trial server, through the companion, and stops the turn once its cost passes a cap; three short briefs join the bench (a logo sting, a short data film, vertical kinetic type).
- The critic measures the film's rhythm on its rendered frames: a stretch of 4 s or more where nothing moves, or a film standing still more than half its time, is a defect it never lets pass; how much of the frame the subject fills and how many different pictures the film shows are given to it to weigh. The bench records the same measures for each run (`--pictures` picks the picture provider of a run), and a brief that dresses a filmed talking-head video joins it, its footage kept on the machine.
- The Windows installer has its own icon: the app's tile rising from an open box.

### Changed

- The critic is harsh: it scores idea, composition, scale, material, rhythm, motion and finish, and a film is done only when every one reaches 8. It no longer takes a small subject in an empty frame, a long hold or flat plates for a choice of style, and it judges a dressed video on what its inserts show and how often the picture changes.
- The assistant's guide holds what makes a film look made in any style (one visual idea that comes back, a dominant element that uses the frame, scale changing from shot to shot, something new every 2 to 4 s), and how a talking video is edited like the big channels (inserts that show what is said, in varied forms, the speaker's framing changing, a look taken from the room).
- Claude works at the Medium effort by default instead of High: on the bench, with the changes below, four films of different kinds cost 62 % less and came out at least as good. A level chosen for a model stays as it is.
- The assistant costs less per film, for the same work:
  - its system prompt no longer changes with the project: the brief, the film plan and the installed plugins travel with the message, again only when they changed, so writing a brief or a plan no longer throws the conversation out of the cache;
  - the guides only some work needs (a video where someone speaks, shorts, sources, clips, node plugins, stock, sequences, tracking…) are read on demand, and the system prompt that every request reads is a third shorter;
  - the inputs of the tools the instructions name ride in the cached prompt, so the model no longer fetches their schemas mid-turn;
  - the vocabulary's full entries leave out what only the interface uses (a field's panel group, its slider step, a label repeating its name);
  - a scene built apart is no longer sent to read the whole film plan, its own beats being in its message;
  - a proposal's answer carries the quality checks of its composition, so the contact sheet is asked for once a scene is built rather than after every proposal;
  - a tool's input with a plain slip (an object where a text is wanted, a single value where a list is, a number written as text, an option in another case, a number past its bound) is read and told, not refused;
  - a portrait still, contact sheet or motion strip is sized by its longest side, like a landscape one, instead of being three times heavier.
- The dependencies are on their latest stable versions, Preact 11 among them. The command boxes are plain text boxes to screen readers, as HTML allows a text area to be, no longer comboboxes.
- The repository works with pnpm instead of npm (`pnpm install`, `pnpm dev`, `pnpm test`; `corepack enable` gives the version package.json names): each package declares what it imports, only the dependencies the project needs run install scripts, and no version younger than a day is taken.

### Fixed

- Style frames and pictures made by Gemini work again: the picture model is now read from Google's list instead of a name that no longer existed, which made every style frame fail.
- The style frames and the end of a scene find a scene by its name or a word only it holds, not only by its exact id.
- A turn stopped half way keeps the line of what it spent.
- A plugin's check with the name of one of its tools runs (the stick figure's pose check said it was "a tool, called as a check" in every review).
- A film's music made by ElevenLabs is no longer refused when its prompt is long, nor for being asked as instrumental beside its plan.
- The site offers the build that has just come out: it read GitHub's list of releases, which can still show the one before for a minute.

### Security

- The desktop app writes its archives with zip 9, past four advisories of the zip crate (RUSTSEC-2026-0367, -0368, -0369, -0429).
- No dependency carries a known vulnerability: undici and Puppeteer are raised under the web scenes' engine, which stays on its pinned version.

## [0.22.0] - 2026-11-10

### Added

- Audience measurement with Google Analytics, opt-in and counted only on the production addresses. The site asks once, with a "no" as easy as the "yes", and nothing of Google's is loaded before the yes; a "Visit statistics" button in the footer changes the choice. The web app and the desktop app have it as a setting (Settings, About), off until turned on, with no banner. The desktop app sends its events itself (it needs `TRAMME_GA_API_SECRET` at build time).
- Two settings for what the assistant waits on while it edits: "Let the assistant transcribe without asking" and "Let the assistant fetch real logos and people without asking" (Settings, Behavior). Off, a turn left alone still does without; on, the licence record says the settings allowed it.
- In the desktop app, a download button lights up in the home page's top bar, with a dot, as soon as a newer version is found; it leads to the installer of the system. The look for a new version, made at the start, is now repeated every half hour while the app stays open (it still only asks the server every twelve hours).

### Changed

- Qualris is the publisher of Tramme: the footer, the About and Privacy pages, the structured data, the licence notices and the installers name it, and link to qualris.com in a new tab. The footer line is now just "© 2026 Qualris".
- The privacy page describes the audience measurement and says who to write to (hello@qualris.com).
- The setting that checks for a new version says it asks the server, not GitHub.

### Fixed

- While the assistant makes a first film, its message in the empty frame sits on a card you can read on any film, and the status pill above the film no longer touches it.

## [0.21.0] - 2026-11-09

### Added

- The isolated asset loader never imports a module into the trusted page; CLI Free code layers now load and initialize their modules inside the opaque worker.
- CLI stills and raster exports now route expression-only projects through the opaque sandbox, including nested instance expressions.
- All five web-scene prototypes now carry `scene.json`; the CLI composite produces a project that packs and unpacks with its font licence.
- `webscene` is now a built-in node; the six-frame CLI composition prototype no longer needs a project plugin.
- Isolated video assets now refuse oversized frame dimensions and release replaced decoders.
- Isolated projects now refuse an asset inventory above 4,096 entries before loading files.
- Isolated projects now cap retained decoded images at 256 MiB and release replaced image bitmaps.
- Isolated image assets now have a 32 MiB compressed-file limit before browser decoding.
- Isolated font, JSON and LUT asset loads now stop at bounded response sizes and cancel oversized streams.
- The CLI project server now confines static files to their mount and refuses project configuration that overrides `/project/`.
- Web scenes now share an absolute-time `window.__hf` runtime with browser-tested CSS, WAAPI, SVG, GSAP, Lottie and Three.js seek adapters.
- Web scenes now have a validated `scene.json` manifest, published JSON Schema, approved project paths and archive round-trip coverage.
- CLI scene checks now name nondeterministic browser APIs by file and line, and project packing refuses those scenes.
- Isolated model rendering now receives bounded, approved `.glb` bytes through the host instead of fetching from the sandbox worker.
- CLI plugin exports now load declarations before creating the renderer, keeping project modules out of the trusted browser page and removing its `sandbox=0` escape.
- The isolated renderer now refuses assets and video proxies outside the current project folder before loading them.
- Asset loading now runs at most eight requests concurrently and refuses oversized isolated images before bitmap creation.
- Sandbox messages now budget decoded bitmap surfaces separately and preserve the page's copy of document images.
- Isolation checks now exercise project code at module import and additional browser network APIs in Chrome and Edge, before any tool or drawing call.
- Failed plugin attachments can be retried after repair, and storyboard stills report sandbox attachment errors.
- Sandbox capability replies now reject oversized data before it crosses the worker bridge.
- Page-to-sandbox calls and document snapshots now have a 64 MiB plain-data budget.
- A repeatable web-scene prototype now measures iframe preview against alpha PNG capture for GSAP, CSS/SVG with a custom font, and Three.js.
- The web-scene prototype can now capture a folder and composite its transparent frames as a Tramme plugin layer in a CLI export.
- The web-scene prototype now has a seekable iframe preview with a time slider and measured parity against captured frames.
- Web-scene development will use the pinned low-level HyperFrames engine for CLI and desktop, with documented preview differences.
- The isolated renderer now keeps at most two reusable full-frame canvases after a frame, releasing excess surfaces instead of retaining them in memory.
- Sandbox renders now refuse invalid sizes or a canvas side above the editor's 8,192-pixel project limit before allocating the frame.
- Project extensions now run tools and checks in separate isolated workers per plugin. One extension cannot use another extension's active call to borrow its network grant; updating a plugin replaces its worker.
- An approved plugin network request now stops reading a response above 64 MB instead of buffering it without a limit.
- The project host now stops reading an oversized plugin module or font as soon as its byte limit is crossed, even when the server keeps sending data.
- The isolated project worker now coalesces document updates during startup and stops if more than 128 messages queue; a project host also refuses more than 64 distinct plugin modules.
- The experimental sandbox preview option now also selects isolated picture rendering for stills and raster exports of projects that contain expressions but no plugins.
- The sandbox host now stops a project extension that returns more than 8 MB of nested plain data in one result, before passing that result into the editor.
- Malformed sandbox declarations and draw results now stop the isolated worker and report an invalid response instead of breaking the editor page.
- Project tools and checks now have at most 16 simultaneous requests to the host; repeated request IDs cannot repeat a project file operation.
- Restoring an installed-plugin backup now refuses a file over 64 MB or entries declaring more than 128 MB expanded in total before decompressing them.
- The project sandbox now refuses a 65th simultaneous call and project plugin modules larger than 1 MB before transferring them to its worker.
- The plugin host now rejects unknown bridge requests, project path escapes and malformed or oversized file/network requests before calling the editor's capabilities.
- A project extension that hangs during load, checks, tools, rendering or vector export now stops after a deadline. The isolated frame is released and the next attempt starts a new one.
- Sandboxed plugin drawing now receives project font bytes from the trusted host, in document order, and waits for the face to load before drawing. A font URL outside the project is refused before any request.
- CLI archive and folder validation now obtains plugin declarations from an opaque browser worker; project modules no longer initialize inside Node. A looping module is stopped after a deadline, and Node-only plugin behavior fails closed until its browser bridge is available.
- Plugin workers now start inside an opaque-origin iframe with a network-denying policy in the web editor, desktop app and CLI; the host supplies their code and local plugin modules. The broader safe-projects gate remains open while other execution paths and desktop webviews are checked.
- The `duck` tool now creates the same editable four-keyframe track blocks as drawing a dip; sounds outside a track retain their existing layer gain automation.
- A sound track can now duck under another track's voice clips without a transcript. The mix follows clip moves and mute changes; the source is chosen from the mixer's **D** control.
- Sound tracks now have editable volume dips: arm **D** in the timeline, drag a range, then click its block to adjust the range, depth and slopes. The dip adds to the existing fader, is undoable as one edit and is heard in preview and exports.
- Generated music now keeps its proposed tempo, section plan, provider request mode and measured beat alignment beside the saved file. Providers without structured music use a prompt bed and the same beat check.
- Music generation now checks the received score's beats against the film's cuts before placing it. When a speed change of at most 2% improves alignment, playback keeps the original pitch; the tool reports the counts before and after.
- Music generation now sends film-shaped instrumental sections with an explicit tempo and exact section lengths to ElevenLabs Music v2.5. Invalid plans are rejected before the provider call.
- Music generation now reads the film's length, cuts, markers and hero moments before its paid request. `/music-plan` shows the proposed tempo and how many cuts land on its beats without making a sound.
- Mixer strips now show their ordered effect chains. You can open an insert's settings, bypass or move it, and add voice cleanup, music under voice, telephone or big room presets. The `/chain` command and assistant can propose the same edits with the full chain shown before applying it.
- Delay and distortion can be placed anywhere in a track or bus chain. Echoes use milliseconds or notes at an explicitly chosen composition tempo, with bounded feedback; distortion has drive, tone and wet controls. Existing telephone, radio, megaphone and echo voices keep their sound through the same processors.
- Ordered track and bus effects now process their combined sources in playback, scrubbing and every export, preserving source files and the existing per-clip settings. Changing a chain refreshes its live sound and loudness measurement.
- Projects can keep ordered, bypassable audio-effect settings on sound tracks and buses, with each edit undoable in one step.
- The mixer master now shows live three-second loudness, true peak and clipping before the personal listening volume, alongside the composition's target. Its stopped-film measurement remains available, and the assistant reads the same master levels.
- Live meters on mixer tracks and buses show peak, RMS and a held peak during playback, with a clipping indicator that stays lit until reset. Closing the mixer releases its analysers; the assistant can read and reset the same meters with `meters`.
- The desktop app has accounts: sign up, sign in and your space, like the web app. Its calls go to the accounts backend of the environment it was built for (the beta app to the beta, the stable one to production), the session is kept in the system keychain, and sign-in with Google or GitHub is not offered in the app yet.
- A beta build of the desktop app, "Tramme Beta": it installs beside Tramme, and the beta site offers it.

### Fixed

- Built-in pack tools now refuse data paths outside their own folder and stop reading a pack data file above 8 MiB.
- The editor now refuses a shipped pack module larger than 1 MiB before loading it.
- The editor now refuses an oversized or malformed built-in pack index before offering its tools.
- Oversized plugin files and installed-plugin backups now stop before the editor reads them into memory.
- Plugin packages and backups now stop at 2,000 archive entries; oversized packaged JavaScript stops before extraction.
- Creating an installed-plugin backup now stops before compressing too many files or bytes.
- Creating a plugin package now checks its file paths and size limits before compression.
- Installed plugins now skip oversized stored modules, and library reads stop when a file exceeds its limit.
- Plugin companion data now has file-count and byte limits, with reliable encoding for larger binary files.
- Plugin packages now refuse encoded or URL-like data paths before their files are copied into a project.
- Plugin backups now refuse unsafe installed-plugin names before creating an archive.
- The timeline bar of a captured web scene shows its pictures as thumbnails.
- Web scenes can hold videos and sound: the export extracts the pictures, follows the playhead and adds the sound to the film.
- The assistant changes a web scene as a take you can accept, reject or undo, and checks its scripts for what would break the export.
- A web scene shows live in the editor, inside a sealed frame, and follows the playhead and its animated parameters.
- Web scenes have parameters: declared in the scene, shown as rows in the inspector, animated like any property and used by the export.
- Selecting a web scene layer shows its code (read only) in the inspector.
- The assistant now takes a project's palette from its first good generated picture.
- A web scene layer without captured pictures now shows a labelled placeholder in the editor instead of breaking the preview.
- The browser editor's message about web scenes now points to the command line (`tramme render`).
- The desktop app now keeps web scene folders in its projects (scenes/), as the web editor and the command line do.
- A test now compares a web scene's seeked page with its exported frames.
- A web scene exported by the command line can use the project's fonts and pictures from its assets folder.
- A web scene now sees the project's tokens (colours, numbers, curves) as CSS variables when exported.
- The assistant can write, correct and check web scenes (`write_scene`, `edit_scene`, `check_scene`): a correction changes one file of one scene and nothing else.
- `tramme render` now exports web scenes: it captures each scene folder to transparent pictures, composes them like any layer, and re-captures only a scene whose folder changed.
- When a plugin sandbox stops (a runaway script, a crash), the editor now says what stopped and that your project and unsaved edits are untouched.
- Plugin isolation now documents its time and size limits, and says plainly that a memory cap is not one of them.
- Installed plugins can no longer follow a network redirect outside an approved origin.

- The editor's common project file URLs and multipart uploads now reject invalid format paths before requests.
- LLM provider routes now reject malformed encoded provider names with HTTP 400.
- Plugin and sound libraries now reject malformed encoded names and use decoded names for MIME types.
- Project file routes now reject malformed percent encoding with HTTP 400.
- Project storage now accepts JSON version snapshots, and the editor rejects forged version-index paths.
- Filler-cut review now validates its project asset path before reading the list.
- An open media bin or tag naming field no longer edits assets after switching projects.
- The Direction panel now discards delayed project reads and brief writes after navigation, and validates image paths.
- Media search no longer reuses transcript words across projects with the same file path.
- Media placement now discards delayed duration and sound probes after a project or composition switch.
- Timeline sound sync now discards results returned after the open project or composition changes.
- Inspector sequence thumbnails now omit media URLs outside the current project's assets.
- Timeline sound sync now validates media asset URLs before decoding clips.
- The source monitor no longer falls back to an unchecked media URL when its asset cannot be loaded.
- Video layer and timeline placement now validate project media URLs before duration and sound probes.
- Assistant media frames now refuse image and video URLs outside the current project's assets.
- Transcript reads and media transcription now refuse source paths outside the open project's assets.
- Plugin tools can now list, read and address only validated files under the current project's `assets/` folder.
- Assistant file commands now refuse encoded project paths before starting a read or write.
- Built-in tools now reject encoded cross-project asset URLs and encoded file paths before a read or write.
- Isolated plugin modules and fonts now stay inside the project folder even when their URLs contain encoded separators or dot segments.
- Project plugin file requests now reject encoded traversal and ambiguous URL or Windows path characters before reading or writing.
- Repeated project-module reloads now release temporary encoded source URLs once the isolated worker answers.
- Malformed plugin-load messages from the isolated frame now stop that worker without throwing in the editor page.
- Importing a project with plugins now stops clearly when an isolated worker is unavailable, without running the plugin in the editor page.
- Composition and critic checks for isolated projects now evaluate their quality rules inside the project worker.
- Scene-form advice in the composition check now reads isolated projects through the project worker.
- The critic now finds visible layer entrances through the isolated project worker when reviewing an isolated film.
- Camera pushes in isolated projects now frame expression-driven layers and text using the project worker, including the camera's starting zoom and pan.
- Pinning a layer to another layer now follows expression-driven corners from the isolated project worker when isolation is active.
- Motion strips now read animated-property figures from the isolated project worker when project isolation is active.
- Components made from isolated projects now take their frame from the evaluated picture in the project worker.
- The mix report now draws picture motion from the isolated project worker when project isolation is active.
- Video stabilization now follows expression-driven playback speed through the isolated project worker.
- Sound beats, tracked video frames and callouts now follow expression-driven playback speed through the isolated project worker.
- Sound cues for isolated projects now follow the picture through the project worker when placing effects, planning music and checking the mix.
- Tracking an object from a drawn rectangle now places that frame using the isolated project's evaluated geometry.
- Sound effects that stop or build a music bed now read its animated level through the isolated project worker when isolation is active.
- Live true-peak readings no longer show a spike created by the meter when screen and audio updates cross at different times.
- Playback no longer adds the live limiter's automatic gain on top of the composition's loudness target, keeping a steady mix at its expected level.
- The home page's top bar was squeezed against the top edge when the page was taller than the window; it keeps its height, now one value for every top bar.
- The icons of the phones' apps sit on a white tile, not a dark one; the desktop icons stay the mark alone.

## [0.20.0] - 2026-11-05

### Added

- **Quick button (desktop app)**: an optional small floating button, switched on in Settings > Behavior, that stays over your other apps while Tramme is behind them. It opens a panel to describe a film, start from an idea or reopen a recent project.
- **Refractive glass theme (experimental)**: floating surfaces (the direction box, menus, pills, toolbars) now bend the picture behind them at the rim, with a faint colour fringe, in Chromium-based browsers and the desktop app. Other engines keep the frosted look.

### Changed

- **The former Liquid Glass theme is no longer offered under that name**: it was a frosted glass, not Liquid Glass. Its styles remain as the base of the refractive glass theme; those who had picked it now get that one.
- The direction box on the home screen has a thinner focus ring.
- The settings search has a custom clear button and a slightly taller field.
- The home top bar groups its icons together, then its buttons.

### Fixed

- The / menu on the home screen is no longer covered by the film cards, and bends and blurs them in the glass themes instead of letting them show through its text.

## [0.19.0] - 2026-11-03

### Added

- **Timed motion direction** in `film-plan`: each scene can name its moving subjects, actions, start and end times, easing, settling and sound cues. Invalid timing is rejected before saving, and scene builders receive the complete choreography. Plans can identify a seamless loop; existing plans remain valid.
- **Motion loops pack**: `/motion-loop` adds an editable orbit, flowing ribbons or travelling grid behind the composition, with colors, density, dimensions and period in the inspector. Drawing is deterministic, including when frames are requested out of order.
- **Encoded video checks**: local MP4, MOV and WebM renders are decoded after encoding and adding chapters, including parallel exports, to verify dimensions, frame rate, frame count and duration. `tramme check-media` checks an existing file, with optional expectations and JSON output; failed checks return a nonzero exit code. GIF and PNG sequences explicitly skip this video check.
- **ARC product-loop example**: an editable six-second product study, with a timed film plan and a packaging script that produces a self-contained `.tramme` archive. The [motion production guide](docs/motion-production.md) documents the direction, review, delivery checks and native loops.

### Changed

- **The critic respects the brief**: flat graphics, long holds, silence, hard cuts and rich palettes are artistic choices rather than automatic completion failures. Craft suggestions are separated from blocking technical defects, and corrections name the observed frame or timestamp, subject and concrete change.
- **Visual review covers the whole film**: overview rows span the beginning, middle and end, followed by selected cuts, entrances and directed movement, within the existing image budget. Labels identify the actual frames and times; long films no longer spend the whole review budget on their earliest cuts.
- **A single-shot film can use one picture kind**, without being asked to introduce unrelated imagery for variety.

### Fixed

- **Local exports of projects with plugins use the current rendered image**: the sandbox drew to the preview canvas while the encoder read a different framebuffer, which could produce a frozen or empty video despite a correct preview. The capture path now writes the sandbox picture into the framebuffer read by the encoder; a browser regression verifies movement in the decoded MP4.

## [0.18.0] - 2026-11-02

### Added

- **Liquid Glass**, an optional interface theme in Appearance: neutral translucent controls, soft reflections and pointer-reactive lighting, with reduced-motion, reduced-transparency and contrast preferences respected.

### Changed

- **Safe projects are an immediate roadmap priority**: the [safe projects roadmap](docs/safe-projects-roadmap.md) defines the isolation, scoped permissions, failure handling and adversarial tests required before ordinary projects can open without a code-execution question. The public roadmap and documentation list this work as upcoming; the execution permission remains in place, and this isolation hardening is planned, not shipped.

### Fixed

- **Windows refreshes file icons after installing, updating or uninstalling Tramme**: Explorer is notified of the changed associations so `.tramme` files use the current transparent logo rather than an older icon with a white background.

## [0.17.1] - 2026-11-01

### Changed

- **The new logo everywhere in the app**: the top bars of the editor and the home screen showed the old T of frames and the name in the interface font; they now draw the logo from `brand/svg`, mark and name, the mark alone on a narrow bar. The assistant's and the view switch's marks are the new one too.
- **Going from the projects to a project and back no longer shows an empty page**: a cover in the theme's colours and the mark is on the page from its first paint and closes before the next one is asked for. The saved theme is put on the page before it paints, so a light theme never starts dark. The assets' loading shows the mark's two shapes coming in one after the other, in place of a line of text.
- **Models are called by one name everywhere**: the model button, the menu and the usage lines show the name the listing gave (Codex's, OpenRouter's), or, for a model listed by its key only, the key written out ("GPT-5.1 Codex Max" for `gpt-5.1-codex-max`). The steps of a turn open above their button, and the conversation follows its end as the steps come, unless you scrolled up to read.
- **The app's icons stand on no ground**: the favicon, the installed app's icons and the desktop icon are the mark alone, in the studio's accent, as a program's icon is, not on a white tile. The two icons the systems fill (maskable, Apple's) sit on the studio's dark ground, and the desktop app's own sizes were drawn again.

## [0.17.0] - 2026-10-31

### Added

- **The site, redesigned**: one grid, one heading style, one way to show the app. A top bar with menus (Product, Features) that work without script, a footer in columns, and a landing page of five sections: the app playing, **tabs** that switch between the studio, the atelier, the assistant, the packs and the export in one frame (radio inputs and CSS, no script), the examples, the questions (also told to search engines) and the closing call. New pages: **Features** (every section in detail, with the toolbox by category), **Examples** (the repository's films, each with a way into its folder), **Pricing**, **About** (with the facts counted from the code), **Privacy** (what is kept where), and the **changelog** as a docs page. In the editor's own theme, both themes, a phone to a wide screen, the landing page no heavier than before.

### Changed

- **A new licence, from the version after 0.16.0**: the [Functional Source License 1.1, ALv2 Future License](LICENSE) (FSL-1.1-ALv2) replaces the Apache License 2.0. The source stays available: anyone can use it, modify it and redistribute it for any purpose except offering a competing commercial product or service, and each version becomes Apache 2.0 two years after its release. Versions up to 0.16.0 stay under the Apache License ([LICENSE-APACHE](LICENSE-APACHE)), as do the contributions of the one outside contributor, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Contributors now sign off their commits (`git commit -s`) and agree that their work is under that licence and any later one the author chooses ([CONTRIBUTING.md](CONTRIBUTING.md)). The `license` field of every package, the README, the site (it no longer says "open source") and the link preview follow.
- **The new logo**: the mark and the name in `brand/`, on the site (the top bar, the footer, the docs) in the theme's accent and ink, and as the app's icon: the favicon, the installed app's PNGs, the desktop app's icons (`tauri icon`) and the link preview card, all drawn by `scripts/app-icons.ts` and `scripts/og-image.ts` from the brand files and the editor's theme tokens (`scripts/brand.ts`). The link preview shows the studio and the site's own words again; its screenshot path had gone stale.

- **The Claude models are listed, never written down**: the menu, the default model, the critic and what each model is asked (adaptive thinking, effort levels) came from lists written in the code (Opus 5.5, Sonnet 5.5, Haiku 5.5, Haiku 4.5), so a new model reached the menu only with a release. They now come from the source of each route: the companion asks the Agent SDK what the Claude Code login offers (`supportedModels()`: the name, the effort levels and the adaptive thinking of each model, the one recommended marked), and the Anthropic API lists what the key can use (`GET /v1/models` through the Claude route, the newest first, active models only, with the capabilities of each). Both are merged in the menu, the companion's first, and kept ten minutes. A model nobody chose is the one recommended (else the newest Opus); a chosen model that is gone is replaced, with a notice; a model the listing does not know is asked for no thinking and no effort. `MODELS`, `DEFAULT_MODEL`, `ADAPTIVE` and `NO_FALLBACK` are gone (a model that has no server-side fallback refuses it once, and the request goes on without).

### Fixed

- **The local companion finds Codex where its own installs put it**: Codex was offered in the model menu only when `codex` answered on the PATH, which the Codex app and the VS Code extension (`openai.chatgpt`) do not set up, so a computer with Codex signed in, but no `npm install -g @openai/codex`, did not list it. The companion now also tries the app's program (`%LOCALAPPDATA%\OpenAI\Codex\bin`, the newest build first) and the extension's, in VS Code, Insiders, Cursor and Windsurf, the newest version first, and runs the turns with the newest one that answers (the models Codex offers depend on its version). The model menu also lists Codex's own models, read from `codex debug models` (the listed ones, in Codex's order, kept ten minutes), where it offered only "its default model".

## [0.16.0] - 2026-10-30

### Added

- **Retouching in the studio**: pin several things on the picture at once, each a point, a **path** drawn with the finger (a line for the assistant to follow or lay things along) or an **area** drawn round or across layers to select them. An area only proposes layers: you drop or add some, then confirm, use it as a hint with no layer chosen, or set it aside (the setting *Selecting layers by drawing*: always, above three layers, never). Retouches, typed or spoken, are added to a list that can be reordered, taken back to change and removed, then sent all at once as one turn, each with its own pins, moment and scene.
- **A library of references** ([taste and finish](docs/taste-finish-roadmap.md), step 8): `references` reads principles and faults of the craft in words, with how to see each and how to fix a fault; `reference-keep` keeps the user's own films with their reasons and the facts read from them, and the library warns when the films kept converge on one look; the critic is told the faults. Typefaces and references share one normalisation of words.
- **Scene by scene** ([taste and finish](docs/taste-finish-roadmap.md), step 7): a film planned with three scenes or more is built one scene per fresh context (the plan's scenes gain `comp`, `brief` and `status`; `scene-done`), each kept to its own composition by a scope on its proposals, then assembled in the director's conversation; the Studio's notes show each scene under its name and `bench/usage.ts` prices each apart. The setting *Scenes built apart* turns it off.
- **The critic** ([taste and finish](docs/taste-finish-roadmap.md), step 6): `critique` has the film reviewed in a fresh context by a model that did not make it, against a measured definition of done that it cannot overrule, with strips around every cut and entrance and the style frame; `scene-takes` makes two or three takes of a scene that failed twice and keeps the best; *Critic rounds* is a setting; its cost is counted apart. Along with `@` to tag assets in the message box and the home's box.
- **The missing vocabulary** ([taste and finish](docs/taste-finish-roadmap.md), step 5, the rest): the **interface** pack (ten pieces, light and dark, and the `screen` tool that fills a `device-screen` with them), **3D solids** (`solid.3d`: box, slab, sphere, torus, capsule, cylinder in matte, glossy, glass or metal, lit by an environment image or a studio gradient; `model.3d` takes an `env` too, and the two share `gl3d.ts`), **candlesticks and price lines** in the Charts pack (1.2; plain numbers are now a series, which `chart.line`'s own default needed), and **`compare`**, a render beside a target and their difference with a likeness score and the words on what differs most (the measure moved to core, and `tramme compare` uses it). The guide names them. See [Interface pieces, finance charts and the comparison](docs/document.md#interface-pieces-finance-charts-and-the-comparison).
- **Layers in perspective, a corner pin and a push onto a detail** ([taste and finish](docs/taste-finish-roadmap.md), step 5, in part): `rotationX` and `rotationY` turn a layer around its horizontal or vertical axis in the composition camera's perspective; the `fx.pin` corner pin and the `pin` tool carry a picture onto four corners, given or followed from another layer; the `push-in` tool pushes the camera onto a detail and back with its text kept readable. The checks and the viewport read a tilted layer through its quad; the Lottie and SVG exports draw it flat and say so. See [Tilts, the corner pin and the push-in](docs/document.md#tilts-the-corner-pin-and-the-push-in).
- **Material** ([taste and finish](docs/taste-finish-roadmap.md), step 4): `generate-image` makes **objects** on a transparent ground (`object`), in the style of the film's target; the `surface` tool lays nine textures and lights drawn by the engine (grain, paper, halftone, gradient, glow, ribbons, grid, bokeh, caustics); the `stock` tool searches the free libraries (Poly Haven and ambientCG textures, environments and models; Pexels and Openverse photos; Pexels clips) and keeps the chosen file with its licence; real logos and pictures are fetched only with your yes and listed when nobody is there; the `credits` tool now covers every fetched or made file. A Pexels key can be connected in the settings. See [Surfaces](docs/document.md#surfaces) and [Stock](docs/document.md#stock).
- **A film plan and style frames** ([taste and finish](docs/taste-finish-roadmap.md), step 3): before building, the assistant writes the few kinds of picture the film alternates (interface, type, object, data, diagram, photo, 3D, character, map) assigned to scenes, and one to three directions written precisely (`film-plan`). An image model draws a style frame for each (`style-frames`, a *Style frames* setting: Off, 2 or 3); the one kept is the film's target: its palette becomes the project's colours, its lettering is matched in the typefaces catalogue (`typefaces` takes it to compare), its plates and objects are made again without words. The check says when scenes as built repeat one form, and the Direction panel of the studio shows the plan and the target. See [Film plan and style frames](docs/document.md#film-plan-and-style-frames).
- **Typefaces** ([taste and finish](docs/taste-finish-roadmap.md), step 2): the `typefaces` tool looks for open families by character ("condensed grotesque, heavy, for titles") and shows them on a specimen sheet set in their own letters; `typeface-use` brings the chosen ones into the project as font assets, their files at a pinned version under `assets/fonts/` with a record of their licence. The recipes write headlines in the display face and the rest in the text face, and the assistant's instructions tell it to pair a display face with a text face and never to leave the system font. See [Typefaces](docs/document.md#typefaces).
- **The assistant finds what already ships** ([taste and finish](docs/taste-finish-roadmap.md), step 1): the packs' entries are listed by need in its instructions, it is told to search the vocabulary before writing a plugin, and the plugins it wrote in a turn are listed to you at the end, to keep in the library.
- **A phone, browser or window frame around an interface built in layers**: the *Frame for an interface built in layers* tool of the walkthrough pack lays the frame with a content group that the screen clips; `ui.device` draws without a screenshot and in two parts.
- **`tramme check <doc>`** prints the picture checks of a project, folded by cause.
- **A coverage check** for a talking video: the stretches with only the speaker on screen (a note from 12 s, a warning from 20 s).
- **A timeline by tracks** ([montage.md](docs/montage.md)): a composition can be a *sequence*, its clips on picture and sound tracks with lock, hide, mute, solo, a magnetic mode that closes gaps, a height, and an adjustment clip for a range of tracks. The format gains optional fields only (`kind: "sequence"`, `tracks`, a clip's `track` and `link`, a track's `volume`, `pan`, `bus`, `to`); a document without them is read as before.
- **The edits of a video editor**, one function each in `@tramme/core` and the same for the keys, the mouse, the assistant: ripple delete, ripple trim, roll, slip, slide, insert, overwrite, reorder on a magnetic track, linked clips, a video's sound detached on its own track, copy and paste with the look, cut at the playhead (Ctrl+B, Q, W, Shift+Delete, L, `,` and `.`).
- **Media**: bins, tags and a search that also finds a word said in a clip; a source monitor with in and out marks and **sub-clips**; media gone missing listed offline (the preview goes on, an export names them, "Find the files…" brings them back); clips lined up **by their sound**; **multicam** (one camera per track, a panel that cuts between them); drag a media or a composition onto a lane; several compositions open in tabs.
- **Sound**: a mixer with a strip per sound track and bus (volume, pan, mute, solo, automation written by moving a fader while the film plays), a loudness target and a measure, and a **voice-over recorded** on the timeline.
- **Picture**: **match the look** of a shot to another's with editable colour wheels; **Real-ESRGAN** as a choice for enlarging pictures (the built-in Lanczos stays the default).
- **Publishing**: presets for a vertical short, a square, a landscape film, a 4K master and a GIF, with what stands in the way listed and fixed; **export the marked part** (I and O); **exports in line**, each on the film as it was asked for; **chapters** (markers of kind `chapter`) written into the files the command line renders, and copied as a list from the browser.
- **The assistant** has the editing operations as tools: `ripple_delete`, `insert_clip`, `overwrite_clip`, `ripple_trim`, `roll`, `slip`, `slide`, `detach_audio`, `link`, `sync_clips`, `add_adjustment`, `match_look`, `publish`. A guided tour of the lot.
- **The hesitations cut by the fillers tool can be reviewed and put back one by one** from the media panel.
- **Guided tours for what had none**: *Grade and match a look* (the scopes, matching a shot to another, the 10-bit export) *Make it yours* (tokens, plugins and packs, the tours plugins bring) and *The tools of the / menu* (footage, voice, the material read, whole motion pieces, following an object, pictures and clips by a provider, reuse, checks). The tricks tour gains masks and the viewport's safe zones, grid and onion skin; the home tour names the language setting. The montage tour gains several cameras, adjustment clips and chapters; the sound tour, recording a voice-over; the assistant tour, dictation and the messages that wait while it works. A test checks that every place a tour points at exists in the interface and is listed in [docs/tours.md](docs/tours.md).

### Fixed

- **The bar of a browser or window frame** (the walkthrough pack) is drawn at the top of its frame; it was drawn from the frame's centre, under the screenshot, so its dots and address never showed.
- **The numbers of the list recipe** are in the plate's colour on their accent dots, not white on yellow.
- **The check reads like a list you can act on**: issues of one cause are one line (the worst one, the span, the compositions concerned), at most twelve lines reach the assistant, the rest counted.
- **Contrast** is measured against the card the text sits on, in the composition it is played in, with the standard's ratio (3:1); a text still fading in and a pictogram are not judged, and neither is text over a layer whose colour is unknown.
- **The atelier's tour is offered when a project first goes to the atelier**, not only when one opens in it: the studio is the default view, so the tour was reached only through the help menu. The editor tour's last step now lists the tours that exist.
- **A tour step whose place is missing no longer costs the next step its preparation**: the step is skipped, but the next one still opens its tab. The mixer step of the montage tour points at the tabs until the film has a sound track, instead of vanishing.
- **The voice detector loaded the wrong onnxruntime build** (the one whose wasm files transformers.js does not configure), so it fell back on the energy of the sound; it now loads the build the other models use.
- **The editor's `time` helpers moved to `@tramme/core`** (`packages/core/src/timing.ts`), the editor re-exporting them: the montage operations and the assistant need them without the interface.

## [0.15.1] - 2026-10-28

### Fixed

- **The local companion transcribes in the language spoken too**: it ran Whisper without a language, so transformers.js took English. It now reads the language from Whisper's first step, as the browser does, and tells it back so the next chunks of a long sound keep it.
- **A video added from the assets plays whole**: its layer is as long as its file, and a composition shorter than it lengthens to hold it (one undo takes both back). A 12-minute video added to a new 5-second project was cut to 5 seconds and looped there.
- **The cut in the file reaches past the composition**: stretching a video's end past the composition's end lengthens the composition with it, so what was taken is seen and played instead of falling after the end.
- **The model chosen stays chosen**: the companion missing one of the editor's checks (busy with a turn or a transcription) no longer replaces the model picked with another connected AI's; that takeover now only happens at startup, while the chosen model has never answered.
- **A media file's length that cannot be read no longer hangs**: reading it gives up after two retries, where the media library's default tried again for ever.

## [0.15.0] - 2026-10-28

### Added

- **A queue for the messages written while the assistant works**: every message box (the conversation, the Studio's direction bar, the notes) keeps accepting messages during a turn. They wait above the box, each with a button to take it back, and leave together when the turn ends, as one turn of the assistant, each with the context of the moment it was written (the time, the selection, the scene, the pin), so "this layer" is the layer that was selected then. After a stop or a failed turn the queue stays, with a "Send now" button, and leaves with the next message; a turn that ends with a proposal waiting for a decision holds it until the proposal is applied or rejected. The queue survives a reload of the page.
- **Dictation**: a microphone in every message box (the home page, the conversation, the Studio's direction bar, the notes). Click to speak, click to stop, and what you said is written where the cursor is, for you to read and send; Escape drops the recording. It runs on the downloaded Whisper model first (Whisper base, 80 MB, is offered when none is downloaded), and a setting in Models, Sound chooses the downloaded model, the companion or the server. The desktop app asks for the microphone (`NSMicrophoneUsageDescription` on macOS).
- **Haiku 5.5** in the model list, next to Haiku 4.5, with adaptive thinking and the five effort levels (no server-side fallback is asked for it). The default model does not change.
- **The conversation's cache lifetime, as a setting**: 5 minutes (as before) or an hour, in Settings, Behavior. An hour costs more to write and less when you come back after more than five minutes.
- **The bench prices and compares the assistant's turns**: every route now reports its usage (the chat-format providers through `stream_options`, with the cached share where each gives it; cache writes split by lifetime; each turn names its route, and says when it has no usage rather than counting zero). `node bench/usage.ts` adds the dollars (a price table for Claude, "unknown" for a model without one, "at least" for Haiku 5.5), the cache share and the route per turn, per conversation and in all; `node bench/usage.ts --compare <before> <after>` compares two series of runs. Costs stay in the bench, never in the chat.
- **Clips, made by a provider**: `generate-video` has Veo 3.1 Fast, through Hydracept, make a 4, 6 or 8 second shot from words, or animate a still picture of the project as its opening frame. The clip is saved under `assets/videos/` with its record (`.video.json`), proposed as a video layer at the playhead, and answered with a frame so the assistant judges it; `again` and `change` make it again from its record. A new Videos section in the settings sets the provider and the length. Each second is billed, so the user says yes first, as for the pictures and the sounds.

### Changed

- **The system prompt is in cache order**: the same text, reordered, so that the reference (`docs/document.md`) follows the instructions and comes before what changes with the project (the installed plugins, the packs, the brief). The Messages API caches the fixed part apart for an hour, so it is served from the cache across projects; the other routes get the same order in one piece.

### Fixed

- **The local companion is found whenever it starts**: the app looks for it again every few seconds while it is missing and every fifteen once it answers, on every screen and whichever route works, and when the window regains focus. A companion started after the app, or one that stops, is noticed without a reload.
- **Speech in any language, transcribed in it**: transformers.js transcribes as English when it is not told the language, so a French dictation came back as English words. Whisper's own first step now tells the language spoken, for dictations and for the sounds transcribed in the browser.
- **Dictation, quicker the first time**: it runs Whisper on the processor in the compact weights the download offer names (77 MB), where a GPU fetched the full ones (291 MB), and shows the download as a percentage beside the microphone. A second click while the microphone opens no longer opens it twice, and the recording time never shows below zero.

## [0.14.0] - 2026-10-26

### Added

- **Shorts, framed closer and cut from any video** (steps 2 and 5 of the shorts roadmap): a speaker small in the frame gets a gentle push-in that settles over the short, and when the people detector hesitates the frame follows the cutout's mask instead. A video nobody speaks in — a match, a ride, a build-up — gets its candidates from its sound and its cuts (the build-ups into a louder section, the loudest moments, snapped to cuts and bar lines), described in words so the assistant picks the same way, and its shorts build without captions.
- **Pictures, chosen and changed**: a new Pictures section in the settings sets the provider by default, the quality and the size at most (small asks the provider's cheapest size). `generate-image` makes up to four takes of an ask — a contact sheet in the conversation, one click keeps one, the others are never saved; makes a picture again from its record changing only what is asked (`again` and `change`); changes a reference — an image asset or a frame of the video — with the project's palette sent along (OpenAI and Gemini), a mask saying where (the cutout tool makes them), or extends it past its edges to a wider format; and brings a small picture to the size of the frame before placing it.
- **Logos in 3D** (`plugins/extrude.js`): a logo that turns for an opening or an end card. The `extrude` tool (`/extrude`) takes the path layers of a logo or an icon (an SVG through svg-paths, or one path), reads its holes, extrudes it with a bevel and writes it as a `.glb` — one material per colour of the logo — that the built-in 3D model layer draws turning on its turntable under the studio light, its yaw, pitch and explode keyable. The faces are triangulated by ear clipping with the holes bridged in; the flat logo stays, hidden, to edit and extrude again. Type is extruded once it is outlined in the SVG.
- **Kinetic type, further** (`plugins/kinetic.js` 1.1.0): two new moves for a word, a name or a figure. `scramble` runs every character through others, seeded, before each settles in turn from left to right — a code breaking, a name revealed. `flap` lays the text on a split-flap board: each character flips through the drum to its own, the top half of the old flap folding down and the bottom half of the new one opening, a departures board or a counter. Both are pure functions of time, with a preset each.
- **QR codes** (`plugins/qr.js`): an end card the viewer scans. The pack encodes the code itself (ISO/IEC 18004: byte mode with UTF-8, versions 1 to 20, the four correction levels, the mask of least penalty) — its symbols are the same, module for module, as a reference encoder's. The `qr.code` node draws the modules square, rounded or as dots in ink on a plate with its quiet zone, a logo in the middle (the code goes to level H to carry it), revealed module by module as a sweep or a seeded scatter, and exports as SVG and Lottie. The `qr-scannable` check flags modules under 5 px, a quiet zone under four modules, light modules on a dark plate or ink under 4:1, and a code on screen for less than 3 s.
- **Print looks** (`plugins/print.js`): a whole film printed as a risograph. Four GLSL finishing passes, computed on the frame in linear light inside the pass: `print.halftone` (an AM screen of one ink on a grid turned by the angle — the cell sets how coarse it reads), `print.riso` (two inks, each a little off register, multiplied into paper that carries a grain), `print.grain` (film grain sized by the luma — brighter places carry bigger grains), `print.duotone` (the picture's light laid between two colours). Three stacked presets: risograph, newsprint, two-tone. Each pass compiles in the render tests' Chrome and gives its known pixels on a gradient.
- **Rigid bodies** (`plugins/physics.js` 1.1.0): a small engine in the pack — boxes, circles and convex polygons falling, colliding, stacking and coming to rest. `stepWorld` is pure (frame 90 is the same reached directly or frame by frame), solves with sequential impulses over SAT contacts (the least-overlap axis, the contact clipped to the face, a twin point when a face meets a face — a stack needs two to stand), friction in the cone, restitution fading under a walking pace, a touch of damping, the overlap eased out and a body slow for a while put to sleep. The `phys.bodies` node runs it through the engine's checkpoints with the frame's sides and floor as static bodies; the text drop's letters are bodies now, so they knock into each other and pile up the way they land.
- **Matter pack** (`plugins/matter.js`): the row the plugins roadmap left open. The `matter.morph` node walks both shapes again at equal arc length and matches their winding and their starts (the rotation of the second that meets the first with the least summed distance), so an icon becomes another without twisting, its curves followed, several contours paired by size and place and the extra ones growing from a point. The `matter.liquid` node paints seeded blobs that merge and part — a field of circles traced by marching squares, oriented so the loops chain, drifting as slow as lava, or as a flood crossing the frame from the left and draining back. The `matter.paper` node sweeps a sheet across the frame, covering it at the cut, its edge torn by seeded noise with its fibres and its shadow, the same in every render. All pure functions of t: the liquid answers any frame in any order.
- **Formulas** (`plugins/math.js`): a TeX subset laid out by the pack in STIX Two Math (OFL) — no MathJax, no network. The parser reads fractions, scripts, roots, sums and integrals with their limits, small matrices (`\begin{pmatrix}`), `\text`, `\color` and `\mathbb`, the Greek letters and the common operators (`\cdot \times \le \ge \ne \infty \to`), an unknown command throwing with its position; the layout walks the tree and places each glyph from the font's own table (`glyphs.json`, 216 glyphs extracted once from the font by `scripts/packs/math_glyphs.py` + `scripts/packs/math.ts` through the SVG reader), each symbol an id stable per occurrence so the `math.formula` node can change one formula into another — the shared symbols move to their places, the others fade and arrive, the way a proof unfolds on a board. Variables are set in the font's math italic. The `formula` tool copies the glyph table into the project once, so a formula draws the same everywhere, and refuses a symbol the font does not carry; the `formula-legibility` check flags a size under the format's floor and a formula on screen for less than its reading time (slower than text).
- **Audiogram pack** (`plugins/audiogram.js`): a podcast extract as a clip for the feeds. `analyseAudio` now computes the sound's 32 log bands (40 Hz to 16 kHz, an FFT of 2048 samples at every frame of its 50 Hz rate, saved decimated to 12.5 Hz — a 30-minute analysis stays under 6 MB), and the `audiogram.wave` node draws them as bars, a mirrored wave, a line or a ring at the moment of the extract that plays, rising with the voice and falling back like a meter, a playhead crossing; the `audiogram` tool lays the clip out, varied by a seed — cover behind, the show's name, the wave, the words said as captions when the sound has its transcript, a progress bar trimming itself across, the sound (or a video's own) playing from the moment asked. Each band is read against its own loudest moment, so a pause reads as a pause. A 1 kHz tone lights its band; the bars read the bands linearly between the frames.
- **Maps pack** (`plugins/maps.js`): "our offices in Lyon, Montreal and Dakar" becomes a map, offline. Natural Earth (public domain: countries at 1:110m and 1:50m, first-level regions, 7 000+ populated places) ships beside the pack, simplified and quantised to 1e-4° by `scripts/packs/maps.ts`; the `map` tool (`/map`) finds places by name with the accents folded and the aliases known ("NYC", "Bombay"), asks back when a name is ambiguous ("Springfield" is five), picks the projection and the framing from what is shown, and writes into the project only the shapes the map shows (a two-country atlas is about 2 % of the 50m file). The `map.view` node draws the countries from the tokens, the named ones in the accent, pins with their labels kept apart, routes as great circles drawn on; the camera (centre and zoom) animates, and with a route it flies from one place to the next on van Wijk and Nuij's smooth zoom — out in the middle, exactly on its end, never faster than the eye follows — while the route draws itself, then pulls out to the whole map. A still map exports as SVG. The `map-legibility` check flags highlighted countries too small at their zoom, labels with no room beside their pins and a zoom that doubles in under 0.6 s.
- **Charts, further** (`plugins/charts.js` 1.1.0): the `chart` tool reads a CSV (separators `,` `;` and tabs sniffed from the first line, quoted fields with doubled quotes kept whole, decimal commas read as numbers) and, with `kind: 'race'`, turns a table of periods by entries into the `chart.race` node, keyed to run over the composition — bars sliding to their new rank, values rolling, the period shown large behind, the leaders kept in view and the tail cut (12 racing at most in 9:16, 20 in 16:9, the cut named). The `chart.scatter` node draws two measures together, points travelling between periods with their trails, labels kept apart. The `chart.function` node draws a curve the tool sampled (the points come computed; the node never evaluates a string), with the pack's readable ticks, a dot travelling along it, a tangent and the area under it on demand. The `chart-readability` check flags colliding labels on a scatter and more than 12 entries racing in 9:16.
- **Chat and emoji packs** (`plugins/chat.js`, `plugins/emoji.js`): the text-message stories of short videos. The `chat` tool (`/chat`) reads a script (`A: …`, a time in `[2s]` when a line lands), times it by reading (max(0.9, words/3.3 + 0.3) a line, a reply that takes thought pausing longer), and plays it as the `chat.thread` node — bubbles entering on the kit's curves from their sender's side, a typing indicator before each incoming message, the thread scrolling to keep the last message in view — in the walkthrough pack's phone in 16:9, full frame in 9:16. The `chat.notice` node drops notifications in and stacks them for the cold open. The `chat-reading` check flags a message pushed away before its reading time and a typing indicator under 0.4 s. The `emoji` pack ships the 300 most used emoji as Fluent Emoji Flat SVG (MIT, converted by `scripts/packs/emoji.ts`), the `emoji` tool places them as picture layers by name or character — only the files used are copied into the project, and they draw the same on every machine, never the system's emoji font; given a chat thread, it draws the thread's emoji as the same pictures, inside the bubbles.
- **Handmade pack** (`plugins/handmade.js`): warmth for explainers. The `fx.boil` layer effect (GLSL) redraws the layer a little off every 2 or 3 frames, so a machine-drawn line trembles like one drawn by hand (the amount in px, held between changes); the `twos` modifier holds any value for n frames with a small seeded jitter at each change, for stop motion and cut-out paper; the `sketch.shape` node draws a rough line, arrow, rectangle, ellipse or bracket as two seeded passes that overshoot their corners (rough.js's idea, in the pack's own code), hachured fill included, revealing with `progress`; the `annotate` tool (`/annotate`) draws a circle, an underline, a box, a highlight, a strike or a bracket around a layer, on a beat after it lands, its keys riding the layer's position when it moves. The `sketchbook` kit brings the paper plate, the graphite ink and slower curves, and Caveat (OFL, latin subset) ships beside the pack as the handwritten face.
- **Screencast pack** (`plugins/screencast.js`): a screen recording played as a product film, without a key placed by hand. The `screencast` tool samples the recording (one look every half second, a 30-minute recording capped at 1 800 — one a second, and said), measures where the picture changes on a 32 px grid, tells the whole-screen change of a scroll or a page load from the local one, and saves the regions of interest over time as a JSON asset. From them it keys the video layer's zoom — in where the action is (eased at 1.5× a second at most, held while the region stays, out before each page change, never over 2.5×, never showing past the recording's edge) as ordinary scale and position keys on the composition's clock, and marks a found click (a small region after a still stretch) with the walkthrough pack's cursor ripple. The still stretches are named for the edit — a speed-up or a cut, offered, never applied. The `screencast-motion` check flags a zoom faster than 1.5× a second and a focus that leaves the picture.
- **Rhythm pack** (`plugins/rhythm.js`): checks only, what a motion designer catches in a film that is right frame by frame and wrong as a whole. `off-beat` flags a cut landing more than 2 frames from every beat of the music (the film's beats analysis) and names the beat — the bar line, at a section change — to move it to; `even-shots` flags four shots or more of nearly the same length (spread under 15 % of the mean): the film plods; `palette-drift` flags fills and strokes written outside the tokens and far from all of them (ΔE over 10, CIE76), or more than five colours on screen at once; `type-drift` flags more than two typefaces in one film and near-duplicate sizes on one frame (within 10 %). The `/review` workflow adds the pack when the film has music.
- **Code view pack** (`plugins/codeview.js`): code on screen for developer tools and product films. The `codeview.code` node colours code by a lexer written in the pack (js, ts, py, rs, go, sh, json, yaml, sql, css, html; tokens to the kit's accents, moved away from the panel until they read at 4.5:1, comments at 55 %), with line numbers, highlighted lines (the others dimmed, the view scrolled to the first), typing at a seeded human rhythm (18 characters a second, a pause at each line's end, the caret blinking), and a change between two versions — the tokens both share slide to their place, the removed fade, the new ones type in (a longest-common-subsequence diff of tokens). The `codeview.terminal` node runs a session written as a script (`$ command`, `> output`, `...` with seconds): commands typed, output arriving in chunks with its ANSI colours mapped to the tokens, a spinner and progress bars (`[###] 2`) stepping with time. The `code-screen` tool (`/code-screen`) lays code or a session in the walkthrough pack's new `window` frame (a title bar and tabs, no address bar), at the format's legibility floor (24 px on a 1080-high frame, 28 in 9:16), a long file cut to what fits with the cut named (the highlighted lines kept where they are), and the `code-legibility` check flags small type, more lines than fit, and typing faster than reading. The walkthrough pack is at 1.1.0 for the window frame.
- **A project's older copy of a pack offered its update**: the Code section lists an "Update to {version}" beside a copy of a shipped pack older than the editor's, written in place with its version recorded, the way an installed plugin's copy already is.
- **The sound heard while scrubbing**: dragging the playhead plays a short window of the sound at each step (80 ms, at most every 60 ms, never the videos' own streamed sound), enough to hear the moment a cut or a hit lands; a setting turns it off (on by default).
- **The `/` menu remembers what is used**: the commands a user actually runs open the menu first (at most six kept on this machine), and the search is unchanged once something is typed.
- **The packs' commands on the home screen**: the direction box's `/` menu lists the shipped packs' tools after the built-in ones, before a project opens — a pack command a project does not hold yet waits in the editor's box until the project's packs attach. The list comes from an index generated from the packs themselves (`npm run packs:index`: `plugins/index.json` gains each pack's commands and their French, `docs/packs.md` the site's new Packs page), which CI checks cannot go stale.
- **The desktop app asks for attention when a question waits**: while you are in another window, a question of the assistant or the editor flashes the taskbar (Windows, Linux) or bounces the Dock icon (macOS) besides its notification, until the window is focused or the question goes; in front of the window, the message alone, as before.
- **The preview's playback clock is pinned by tests**: the wrap of a loop, the end without one, and a playback overtaken by another or by a pause are each tested, out of the preview itself; nothing changes in how it plays.
- **The model chosen on the home screen**: the direction box offers the model menu beside the format, so the first turn of a new project runs on the model picked there.
- **A turn paused**: the assistant at work can be paused before its next tool and resumed, from the pill over the film or the studio; stopped while paused, the tool that waited never starts (a picture or a sound costs money).
- **The turn under way, in the studio**: what the assistant does now and for how long, the model it runs on, the stage it is at among all of them on a bar, its last three steps (all of them on demand), pause and stop.
- **What a tool did, under its line**: each call says how long it took, why it failed (the first line of its error) or the tool's own notice; a sound or a picture names the provider and the model that made it. Conversations saved before read these lines back from their history.

### Changed

- **The app is named Tramme**: the editor, the desktop app, the site, the assistant and the documentation write the name with a capital. The command line (`tramme`), the packages (`@tramme/…`), the `.tramme` archives, the project files and the stored settings keep their names.

### Removed

- **Films from a description** (`@tramme/film`): the `film`, `film-guide` and `film-review` tools, the `/film` workflow, the film kits (midnight, daylight, poster, studio, terminal, soft, luxe, paper), `tramme film` on the command line and the fonts shipped for them. Its compiler gave every brief the same few layouts. Words written on the home screen now start the assistant directly: it directs the film with the editor's own vocabulary (compositions per scene, templates, recipes, packs, kits) and checks it with `check`. A project made by the film tool still opens: its scenes are ordinary compositions, its description an ordinary file.

### Fixed

- The PNG sequence export said, in French, "une image par tramme" instead of "par trame".
- **A folder holding 3D models imports**: bringing in sources with a .glb or .gltf among them failed as a whole, the project format refusing those files under assets/ (in the browser, on the server and in the desktop app alike); they are now kept as model assets the 3D model layer draws, a large .glb sent in parts like a video. The extrude tool's .glb is written the same way.
- **The packs' forms in French**: the fields of the packs' tools in the `/` menu (charts, stick figures, walkthrough, localize, icons, diagrams) carried English titles and hints in a French editor; every field is translated, and a test now keeps them so.

## [0.13.0] - 2026-10-25

### Added

- **Diagrams pack** (`plugins/diagram.js`): flows, architectures, cycles and trees written as flowchart text (a Mermaid subset: `A[Label] --> B(Round)`, `C{Decision}`, `-->|label|`, `---`, `-.->`, `subgraph`; `LR`, `TB`, `RL` or `BT` to force a direction, left out to let the format pick it — left to right in 16:9, top to bottom in 9:16; errors name their line) or the same as JSON. The parser reads it; a layout written in the pack, pure and deterministic, places it — layered (ranks by longest path, crossings reduced by barycentres, coordinates balanced), a ring for cycles, a hub for stars — and the `diagram` tool (`/diagram`) expands it into ordinary layers: boxes (`shape.rect`, the kit's radius), labels (wrapped, sized to the format), edges (`shape.path` with their arrowheads, drawn on with the trim between their ends' arrivals), revealed in reading order with an uneven stagger, in one group; a `highlight` node dims the rest and lifts one route through the graph in the accent. The `diagram-legibility` check flags a label overflowing its box or set too small, an edge crossing a label, and more boxes than the format holds at once (about 12 in 16:9, 8 in 9:16).
- **Icons pack** (`plugins/icons.js`): Lucide 1.61.0 (ISC, 2 166 icons with their tags) shipped beside the pack as `plugins/icons/lucide.json`, converted by `scripts/packs/icons.ts` through the SVG reader into path values on the 24-unit grid. The `icon` tool (`/icon`) finds pictograms by name, tag or a few words (ranked search with synonyms of the common words: "money" finds `banknote`, `wallet`, `coins`), lays one or several in a row, a grid or beside the lines of a list, in the film's colours (@ink, @accent or a colour), each a group named `icon:<name>` of path layers with round caps and joins, its stroke riding the group's scale, its contours drawing themselves with the trim, staggered unevenly; when the words are vague, the candidates come back as a contact sheet of named icons. The `icon-stroke` check warns when an icon's stroke is under 2 px at the composition's size and when one group mixes weights.
- **Packs, step 0**: the ground the packs stand on, in Tramme itself. **Strokes that draw themselves**: `trimStart`, `trimEnd` and `trimOffset` (0 to 1, animatable) on `shape.rect`, `shape.ellipse` and `shape.path`, measured along the outline's length and drawn as a window of the stroke (a dash over it), by Lottie's rule (an end before the start swaps with it; a rectangle's outline starts on its right side under the top right corner, an ellipse's at the top, both clockwise), so a trim draws the same stretch in the preview, in Lottie and in SVG; exported to Lottie as trim paths (`tm`, the fill kept whole in its own group) and to SVG with `pathLength` and a dash; the `shape.path` note rewritten on them, and the map-journey recipe reveals its line with them instead of a matte. **SVG to paths**: an SVG reader in `packages/interop` (path data with arcs as cubic Béziers, circle, ellipse, rect, line, polyline, polygon, their transforms and their groups' presentation, one contour per shape; the viewBox mapped into the drawing's size, an unstyled shape filled in black as SVG does, arc flags read even when written against the next number) beside the export, and the built-in `svg-paths` tool (assistant and `/` menu) that turns an SVG asset into a group of path layers with their fills and strokes, its strokes drawing themselves on the kit's curves. **Packs that carry data**: a pack may hold a folder beside it (`plugins/<pack>/`), its files read at authoring time with `ctx.packFile` from the editor's own origin, offered to a plugin whose `meta.id` is a shipped pack's (`tramme/<pack>`, which the packs now declare) and to a project's own copy; the data is never copied into the project. **The assistant reaches the packs**: the shipped packs' nodes, tools and presets are found by `list_nodes { query }` even when the project holds none (counted, not listed), a proposal that draws with one adds it to the project in the same undo step (the installed plugins' path: the copy on first draw, the version recorded), and the system prompt names them in one line. **One test for every pack**: `packs.test.ts` reads `plugins/index.json` and runs the shared checks on each pack it lists — registers, every node validates with its default props, and every title, label and description carries its French.
- **Stick figures pack**: Pivot and StykAnimate-style characters in `plugins/styk.js`. The `styk.figure` node draws a rig of fixed-length segments (after StykAnimate's "Blue" and Pivot's default man, or any figure the project defines): the `pose` property gives each segment an angle relative to its parent, held key to key like Pivot animates, driven by an expression, or reaching a `{ target: [x, y] }` with two-bone IK (`bend` picks the elbow or knee side) and stretching with `{ a, l }`; keyframed poses hold, the way Pivot's frames do. The `styk-figure` tool lays a figure in the composition (the man, the plain black one, or one already walking — a 1 s walk cycle of eight held poses), and the `styk-figure` check flags a pose naming a segment the figure does not have, an IK target the limb cannot reach, two targets on one chain, and a rig with a missing parent, a cycle or a duplicate id.
- **The / menu on the home screen**: the direction box offers the tools and workflows as the message box does (the same menu, shared). A project started with `/name` sends its words with that command, as the message box would; a tool named alone waits in the editor's box with its form.
- **Native notifications in the desktop app**: a question waiting for the user's answer and the end of an assistant turn are told by the system's notifications (Tauri's notification plugin), the web view showing none of the web's.

### Fixed

- Playback could start again from where it was paused rather than where the playhead had been brought, and play every sound twice or more at once, right after Play or when a loop wrapped: until the sounds had loaded, the frames still read the last playback's clock (the audio context runs on while paused), which landed past the end, wrapped and started another playback over the first. The clock now starts at once, and a start overtaken by another or by a pause schedules nothing.

## [0.12.0] - 2026-10-21

### Added

- **Time displacement**: the `time.shift` node reads a composition later in some places than in others: slit-scan along a side, a time ripple from the centre or the edges, or a liquid time in noise patches. It keeps a ring of past frames as a 3D texture and stays a pure function of time.
- **Faster blurs, shadows and glows**: a layer's Canvas 2D filters now run over its box, grown by what they spread, instead of the whole frame. The `effects` load case renders in 6.8 s a frame instead of 27.4 s on a machine without GPU raster, with the same pixels. An effect can say how far its filter spreads (`canvas2d.reach`); without it, the whole frame is filtered as before.
- **Installed plugins in every project**: an installed plugin's tools, checks, workflows, kits and presets are offered in every project. They run in the project's sandbox, never on the page, and the project's own names win. A project can turn one off (`meta.pluginsOff`). When a layer, an effect or a modifier of one first enters a project, the plugin and its own files are copied into the project's `plugins/` in the same undo step. Its version is recorded in `meta.installedCopies`, so the project opens the same anywhere, and a newer installed version is offered per project, never applied without the user. A project holding such a copy is always drawn through the sandbox. A plugin reaches only what it declared (`meta.permissions`): its network origins and provider routes through the new `ctx.fetch`, and writes under `assets/` and its declared paths. It is stopped for the session after three failures in a row. The assistant's `list_nodes` takes a `query` that finds the installed plugins' nodes and tools, left out of its index, and the system prompt names the installed plugins.
- **Installed plugins**: a Plugins section in the settings installs a plugin once on this device, from a `.js` module or a `.trammeplugin` package (a zip of the module and its own files), picked or dropped. It asks first, before any of the plugin's code runs: what the plugin brings, what it may reach and its API version. An update asks again only when it asks for more. Each plugin can be turned off or removed, and all of them can be exported as one backup and imported back. The plugins are kept in the desktop app's folder, in a folder the user picks (Chrome and Edge, with the File System Access API), in the browser's storage (made persistent where the browser allows), or on the private deployment's server. A plugin's `meta` grows an `id`, a `licence`, an `author`, a `homepage` and its `permissions`; plugins without them stay valid.
- **10-bit exports**: `tramme render --depth 10` reads each frame at 16 bits from the compositor's half-float frame, not rounded to 8, and writes H.265 Main 10 (MP4), ProRes 4444 (MOV), VP9 profile 2 (WebM) or 16-bit PNG; the browser's export offers 10 bits for MP4 and WebM when this browser encodes them (asked to WebCodecs first: H.265 Main 10, AV1 or VP9 profile 2) and says when it cannot. Gradients made by the effects and the finish keep their levels; exports stay SDR.
- **Long jobs that resume**: the video jobs run in chunks saved as they finish, say how long is left, can be cancelled, and pick up where they stopped. Two of them: `upscale` makes a picture or a video twice its size (Lanczos, lightly sharpened), and `interpolate` makes up the frames between a video's frames (2 or 4 times as many, along their motion), saved as a copy linked to it (`interpolated`, a new optional field of an asset): a layer slowed under 1× plays the copy and slows smoothly instead of repeating frames.
- **Smoother skin, when asked**: the `skin` tool finds the faces of a video (MediaPipe's Face Landmarker, in the browser) and saves the skin of each as a mask video, eyes, brows and mouth left out; `fx.smooth`, a surface blur that keeps edges, softens the video through it, lightly by default. The landmarker joins the models of the settings (Faces).
- **Hesitations cut**: the `fillers` tool finds the "uh"s and "um"s a transcript leaves out (where a voice detector, Silero VAD, hears speech and no word is written; the ones a transcription model wrote too) and cuts them as the silences are cut, the transcript of the edit remapped and the captions reconnected. Each cut is listed with its moment, and `restore` puts any back by its number. Silero VAD joins the models of the settings (Where someone speaks).
- **A clean voice**: the `denoise` tool takes the background noise out of a voice (RNNoise, in WebAssembly, loaded when first used, faster than real time) and saves the cleaned voice beside the original, which stays (`clean`, a new optional field of an asset); the layer plays the two mixed by its Clean voice amount, 0.85 by default so the voice keeps its life. The check warns about a voice whose noise floor is high, and the assistant cleans such a voice before captions and sound design.
- **Parallel export**: `tramme render` cuts the film into segments rendered at once by several pages of the same Chrome (as many as the machine's cores and memory allow, `--pages n` to choose, `--pages 1` for one after the other), each encoding its own, then joins them without encoding again; the sound is mixed once over the whole film. The frames are the ones a single page draws, simulations included.
- **Components in the editor**: an instance shows its component's parameters in the inspector like a node's properties (animatable, linkable), its overrides marked and removable, a button to open its component and one to detach it; any property of a composition becomes a parameter from its menu (Expose as a parameter), and the composition lists its parameters and how many instances use it. Components are marked in the compositions list, and kept in the library shared by the projects (`component-keep`, `component-use`).
- **The assistant writes things once**: `define_component` turns layers into a component and an instance in their place, `instantiate` places one or a whole distribution of it, `detach` turns an instance back into layers (the / menu has them too). The assistant's guide asks for a component as soon as something repeats, and a new check, Repeated elements, points at layers written several times nearly the same. The section titles, keywords, lower thirds and end cards are placed as instances of a component of their look, their words as parameters: two keywords share one component.
- **The time field**: the `timeField` modifier reads an animation later for some elements than for others, by rank (the old Offset, which it now runs), along a direction, by distance to a point or a layer, or by noise that can drift: a wave, a ripple, a liquid time, from one animation. A distribution takes one too (`time`), so a hundred instances become one wave. A modifier's amount or seed can be keyframed and slides.
- **Distributions**: a comp layer makes N instances of its component at once (`distribute`), on a grid, a line, a circle, along a path or on another layer's points, as many as asked or one per row of a JSON asset; each parameter is given by a rule (a value, an expression of `index`, `count` and `row`, the palette in order or at random). Each instance has its rank, so the offsets and the noise of the modifiers keep working across instances. Expressions read `index` and `count` everywhere.
- **Components**: a composition that lists `params` (each with its type, the properties it lands on and a default) is a component, and every comp layer holding it an instance with its own values (`params`, fixed or animated) and its own changes to any property inside (`overrides`); changing the component changes every instance. An instance can be detached into plain layers that draw the same. **Styles** are sets of properties defined once at the document's top level and applied to any layer (`styles`); keyframed, a style is an animation played from where it is used. New optional fields of the document.
- **A Models section in the settings**: the model each local tool runs (the cut-out of a person or of any subject, detection, depth, transcription) is named with its size and licence, and another can be chosen for this computer, among models whose input and output Tramme knows; detection, depth and transcription also take any model of the hub made for their pipeline, tried on a blank input before it is kept. A model whose licence forbids commercial work says so.
- **The models in this browser, by hand**: the Models section says whether each model is downloaded and how much it weighs, downloads it ahead of its tool with its progress, deletes it, and lists the models no tool uses any more with the space they take.
- **Transcription without a server or a companion**: the desktop app and the personal deployment transcribe in the browser itself when neither the server nor the local companion can, with the model chosen in the settings; the companion runs that model too (`TRAMME_WHISPER_MODEL` still overrides it on its machine).
- **An asset made by a model says which**: the cut-out's masks, the pictures cut out, the depth maps, the people found, the tracks and the transcripts keep the models and versions that made them (`madeBy`, a new optional field of the document); another model chosen later never changes them.
- **Voice effects**: a sound or video layer's voice can be pitched (in semitones, its length kept), or sound like a robot, a telephone, a radio, a megaphone or an echo, the same in the preview and the exports; with Keep the pitch, a voice at another speed or on a speed curve keeps its pitch.
- **Proxies**: the `proxy` tool encodes a lighter copy of a video (540 lines) that the preview plays instead, so a 4K or high frame rate file plays smoothly while editing; the exports keep the original. Importing a video this computer decodes too slowly offers one (measured on a second of it). Settings → Preview → Play proxies.
- **Stabilisation**: the `stabilize` tool takes the camera's shake out of a video, smoothed or locked still, shot by shot, and the video layer zooms just enough for the whole clip to keep its edges out.
- **Scopes**: a waveform and a vectorscope of the frame show beside the picture while a layer with a grading effect (LUT, curves, wheels, colour correction, key) is selected.
- **Colour wheels**: `fx.wheels` pushes the shadows, the mid tones and the highlights toward a colour (lift, gamma, gain, each a wheel to drag in the inspector) and sets their levels.
- **Curves**: `fx.curves` tones a layer by a master curve and one each for red, green and blue, edited as points on a square in the inspector.
- **LUTs**: a `.cube` file imported into the project (a `lut` asset) grades a layer through `fx.lut`, at a strength: a look, or the conversion of log footage.
- **Masks on any layer**: drawn outlines that cut a layer, each added, subtracted or intersected with the ones before it, with its feather, expansion, opacity and invert, its path animatable like a shape's (`masks`, a new optional field of a layer); a Masks section in the inspector; their outlines are edited in the viewport with the path tools (drag a vertex or a tangent, Alt+click adds a vertex, Delete removes it), and a mask can follow a tracked object (Follow a track). Expressions read a track at another time too: `track(layer, name, at)`.
- **Chroma key**: `fx.key` makes a green or blue screen transparent, in light and in shade alike, with its tolerance, its softness, the spill taken out of the edges, a choke, and a matte view to judge it. Its colour, like every colour of the inspector, can be picked in the viewport with a dropper (the effect off while picking).
- **Transitions between shots**: `fx.transition` on the incoming shot mixes it with the outgoing one over their overlap: crossfade, dip to a colour, push, slide, zoom, whip pan (both blurred along their move), a luma wipe from a grey picture, and a glitch. Their sounds cross with the picture (equal power), unless the transition says otherwise. In the timeline, a clip's menu puts a transition on the cut before it, the two shots overlapping from their files' handles (or saying how much is missing), and its band drags its length. The assistant reaches for one kind per film, cuts by default. GL effects also read `uLayerTime`, the time since their layer's in point.
- **Speed curves**: the speed of a video or sound layer can be animated; the file plays at the integral of the speed, so a shot slows into its moment and speeds out of it, the same in the preview and the exports. 0 freezes the frame, a negative speed plays backwards. Tracks, callouts and the sounds placed on what is seen follow the ramp, and captions follow the layer whose speech they show (`follow`). The sound follows the curve too, its pitch with the speed. The curves editor has four speed presets for the selected video or sound: ramp in, ramp out, hero moment and bullet.
- **A file already in the project is not imported twice**: importing it again from the assets panel, attaching it to a message for the assistant, or finding it twice among the sources of a new project gives back the asset that has it, and nothing is written again. Each imported asset keeps a hash of its content (`hash`, a new optional field of the document).
- **An export says where a frame's time goes**: next to the `ms/frame`, `tramme render` prints the time per frame spent evaluating the document, drawing it, waiting for video frames, reading the pixels back from the GPU and waiting for the encoder, so a slow export tells whether the JavaScript, the GPU, the decoding or the transfer holds it back.
- **Load cases to measure the renderer**: `tramme load` renders documents that each push one part of a frame (400 animated layers, blurs and effects with motion blur, a 4K source video, simulations) and prints, per case, the time per frame, its parts and what holds it back; `--json` keeps the figures and `--before` compares a later run with them, figure by figure.

### Changed

- **The Models settings, regrouped**: the tasks on the picture, then those on the sound, one line each with the model chosen, its size, licence and whether it is in this browser, and a single button to download or delete it. A model hub id is entered once, for the task picked beside it.
- **Faster evaluation of many elements**: a frame of 400 instances of a component under a time field is evaluated in about 12 ms instead of 29 (the field read once rather than per instance, the modifiers' settings, the curves and where each property lives found once, the readings at other instants shared within a frame). `tramme load` has an `instances` case.
- **Two layers showing one video at different moments read it at once**: a crossfade between two shots of one take, a split screen or the clips of a cut that overlap each read forward on a decoder of their own (three per file at most) instead of making one decoder seek at every frame. On a crossfade within a 4K file, the time spent waiting for video frames drops by three quarters.

### Fixed

- In the preview, a video played at another speed kept its pitch while the exports changed it: the pitch now goes with the speed everywhere.
- An export of two layers playing the same video at different moments could draw one of them with a frame of the other: the shared decoder dropped the first layer's frame when the second one's came.
- `tramme still` and `tramme render` failed on a project with its own plugins ("unknown node type"): the sandbox was never asked to load them. A frame drawn by the sandbox also came out upside down, in the CLI and in the editor's preview and filmstrip.
- The cut-out of a person ran the small general network (U²-Netp) instead of U²-Net trained on people: the model hub repository it read held the wrong file. It now downloads rembg's human segmentation weights (176 MB), which keep the person and leave the objects they lean on. Whisper large v3 turbo, in the settings, now comes from the export that can time the words; the former one could not transcribe for the editor.

## [0.11.1] - 2026-10-19

### Fixed

- The home screen's format choice (16:9, 9:16, 1:1, 4:5) drew each format's rectangle above its ratio instead of beside it, on a computer as on a phone: since 0.11.0 the label of a segmented control is an element of its own, and the rectangle inside it broke the line.
- On a phone, a project of several shots pushed the name and the export out of the top bar: the composition picker stayed in it. It leaves the bar under 900 px with the format, and the ⋯ menu now shows from that width, so both stay at hand (between 760 and 900 px the format had no way back).
- On a phone, the home screen's brief lines up with the films under it, and its format choice spans the box's width in four equal parts; it sat indented, the formats left-aligned under the other buttons.
- On a phone, the settings' search spans the dialog's width.

## [0.11.0] - 2026-10-19

### Added

- **The editor installs as an app**: PNG icons (192 and 512, a maskable one for Android, Apple's) drawn from `icon.svg` by `scripts/app-icons.ts`, a complete manifest, and an "Install the app" button on the home screen when the browser offers it (Chrome, Edge, Android; on an iPhone, Share → Add to Home Screen).
- **The installed app opens offline** (personal mode): the service worker keeps the editor's own files of each build — the page, its bundles and fonts, the sandbox, the icons — in a cache named after the build, the previous builds' dropped. The projects are in the browser already.
- **Each settings section says what it is for**, under its title, as the Preview's did.

### Changed

- **The editor fits a phone**: the top bar keeps the name, the view, undo, redo and export (as an icon), and moves the format, the frame rate, the versions, the help and the settings to its ⋯ menu, which was never shown; the atelier's tabs are one bar across the bottom, the panels stopping above it; the transport drops the first and last frame buttons and its Timeline and Curves tabs keep their icons; the timeline's names take a share of the screen, not the width remembered on a computer.
- The settings' search shows a whole section when its title matches; its description no longer counts.

### Fixed

- **The preview could stay black, never starting**: the renderer waited for every font of the page, and Chrome sometimes leaves one of the interface's (Geist Mono) loading for good. The page's fonts are now waited for 3 s at most, once; the document's own fonts are still loaded one by one.
- **"plugin … did not load in the sandbox"** on opening a project: a second load asked while the first was under way (a turn resuming as the project opens) found the plugin already asked and failed. A load under way is now waited for, a refusal gives the sandbox's reason once and is tried again when the file changes, one broken plugin no longer keeps the others out, and a sandbox whose worker failed is made again.
- **The providers' settings in personal mode** follow the editor's theme and language: the vault's page read its preferences before the editor's were kept (the production build puts them in a chunk shared with the editor). Its background, its titles and its empty state now match the other panes.
- The labels of the segmented controls (the view switch among them) hide on narrow bars as intended: the label was bare text the rule could not reach.
- On a phone, the studio's picture fills its stage: a rule of the atelier shortened it and left an empty band.
- `npm run dev:personal` works again: `wrangler dev` gave every request the address of the deployment's routes, so the Worker could not tell the editor from the vault. The dev server runs on a copy of the config without them.

## [0.10.0] - 2026-10-18

### Added

- **The command line's renders run in the sandbox**: the runtime page the CLI drives evaluates and draws whole frames in the plugin sandbox when the project has plugins — stills, the assistant's previews and the frame capture included; `?sandbox=0` opts out. Step 4 of [docs/evaluator-sandbox.md](docs/evaluator-sandbox.md).
- **With the sandbox flag on, the plugins' modules no longer load on the page at all**: the registry takes its nodes, effects, modifiers, tours and translations from the sandbox's declarations (schemas and the same sandbox-backed wrappers), and the asset store skips the plugins' files; the flag flips at runtime and the registry is rebuilt from the other source. Step 5 of [docs/evaluator-sandbox.md](docs/evaluator-sandbox.md).
- **The stills and the web exports can run in the sandbox** (the same flag, when the project has plugins): the PNG sequence, GIF, WebM and MP4 ask the sandbox for each frame — videos decoded on the page first, one picture back, read as pixels or blitted for the capture-based MP4 encoder — and the stills (assistant, contact sheets, storyboard) do the same for their JPEGs.
- **The preview can run entirely in the sandbox** (experimental, off by default): a setting makes the viewport blit the sandbox's finished frame — modifiers, Canvas2D effects and simulations evaluated in the worker, video frames still decoded on the page, the checker behind transparency as anywhere. With the flag on, a plugin's code never runs in the page. Step 2 of [docs/evaluator-sandbox.md](docs/evaluator-sandbox.md).
- **The sandbox renders whole frames**: the per-project worker now owns an Evaluator, the built-in registry and the plugins' modules, evaluates a composition at a time — modifiers applied, Canvas2D effects stacked, simulations stepped inside — and returns one finished picture over a transferable. The frame primitive of [docs/evaluator-sandbox.md](docs/evaluator-sandbox.md) (series step 1); the preview's flag comes next.
- A **design note** on moving the evaluator into the sandbox ([docs/evaluator-sandbox.md](docs/evaluator-sandbox.md)): why the last four page-side pieces of plugin code (modifiers, Canvas2D effects, the stepping of simulations, the module's load) are one move and not four patches, the options priced, and the series that ships the whole-frame sandbox behind a flag.
- **3D models join a project like any material**: `.glb` and `.gltf` files are accepted by the home screen, the chat's attachments and the sources import — they become `model` assets, the panel lists them under their own label, "create a layer" places a `model.3d` layer bound to the file, and an attached model tells the assistant where it is and how to place it.
- **The plugins' geometry crosses the sandbox**: a node's outline is built in the sandbox with a recording Path2D and arrives with its picture as SVG path data (clips and the viewport rebuild it), its viewport handles come as plain data, and its vector export (`svg`, `lottie`) is computed in the sandbox and primed before a conversion reads it — none of the plugin's geometry code runs on the page.
- **An archive's plugins are validated in the sandbox**: the import imports them in the per-project worker and validates the document against their declarations — the page never runs their code at import time (an accepted archive used to be imported on the page just to be validated).
- **The sandbox draws the plugins' nodes**: a node that needs no synchronous geometry on the page (no `path`, `handles` or vector `export`) is drawn in the per-project worker — evaluated props, frame numbers, simulation states and the other layers' data cross as plain messages, and one transferred picture comes back per layer over its bounds; the first pass of a frame defers, so stills and exports keep waiting for the exact picture while the preview keeps the last one. Modifiers, Canvas2D effects, simulation stepping and geometry nodes stay on the page, documented (stage 2 of [docs/plugin-isolation.md](docs/plugin-isolation.md)).
- The **editor runs the plugins' tools and checks in the sandbox**: the preview, the stills and the browser exports load plugin modules with their authoring code left out, and the registry carries sandbox-backed entries instead — `use_tool`, the `/` menu and the checks call them the same way, with no page rights on the other side (stage 1 of [docs/plugin-isolation.md](docs/plugin-isolation.md)).
- A **plugin sandbox**: a per-project browser worker where plugin modules can be imported and their tools and checks run with no page rights — the protocol, the worker (its own bundle, its network narrowed to its own origin), the page-side host that bridges files, writes, stills, transcripts and aborts, and the registry wrappers, with end-to-end tests of the pair ([docs/plugin-isolation.md](docs/plugin-isolation.md), stage 1).
- The **code question names what each plugin brings**: the import's inventory reads each plugin module's text (without running it) for its declared exports — nodes, effects, modifiers, tools, workflows, checks, kits, presets, tours — and the dialog lists them per plugin file, so what is accepted is known before it runs.
- A **design note** on isolating untrusted plugins ([docs/plugin-isolation.md](docs/plugin-isolation.md)): the options (the main thread as today, a dedicated worker with OffscreenCanvas, a strict CSP with a reduced API, a Wasm/QuickJS sandbox), their costs, what each takes from the plugin API, and a staged recommendation — the code moves only once the author picks.

### Fixed

- **3D models** come in by every door: the Assets panel imports .glb and .gltf files (they were refused as an unsupported format) and lists them under 3D models, with "Create a layer" placing a `model.3d` sized to the composition; the chat's and the home screen's file pickers offer them too.

## [0.9.0] - 2026-10-18

### Added

- A **compressor** per sound (`compress`, 0 to 1): one DynamicsCompressor between the equaliser and the gain in the one mixer — the loud moments brought down (a voice kept level, a hero that never jumps out), harder as the amount grows, in the preview and every export alike.
- Four **new commands**: `/transcript` (the words of a sound or a video, read with the moments that matter), `/cut-silences` (a new `silences` tool cuts a talking video on the gaps of its transcript — hesitations shortened, the spans laid back to back), `/beats` (the edit lands on the beats and sections), and `/still` (a new `still` tool saves a picture of the composition at a moment as an image asset).
- A **low contrast** check: the free-space analysis now carries each cell's luminance, and the check weighs a text's ink (its colour, its opacity) against what sits under it — a picture through the analysis, or the composition's background — and warns when the contrast ratio falls under 2.5:1.
- **Effect-stack presets**: a preset can now be a stack of effects applied to every selected layer at once (the add menu pushes it). Built-in: cinematic tone, dreamy glow, VHS, and a dark shadow plus halo that keeps type readable over anything.
- **3D models** placed by node matrices load: a node's matrix is read as its translation, rotation and scale (glTF's own Duck, BrainStem and many exports used to be refused).

### Fixed

- A cropped video (fit cover, the default, the one an imported video takes) drew from its layer's centre instead of around it: only a quarter of the picture showed, pushed to the bottom right. The picture is centred on the layer again, around its focal point.
- One clock and one framing for a video everywhere: the tracks, the callouts that follow them, the checks and the sound moments read a video at its start, speed and loop and through its focal point, as the picture is drawn (they assumed normal speed, no loop and a centred crop).

## [0.8.0] - 2026-10-18

### Added

- **Fonts in the style kits**: each built-in kit names its typeface (Newsreader for Editorial, IBM Plex Mono for Hairline, Archivo Black for Punchy, Karla for Calm, Space Grotesk for Neon). Applying a kit fetches its woff2 once, keeps it in the project as a font asset, and the recipes write in it; the project keeps its own font if it has one.
- Six **new recipes**, laid out as ordinary editable layers like the others: a **map journey** (a line travelling stop to stop on a map, revealed in step with the riding dot), a **word-by-word quote** with its author line, a **logo reveal** (iris, wipe or rise) that holds, a **list** that ticks in (tick, number or dash markers), a **timeline** that draws itself across the frame, and a **split screen** of two or three sliding panels.
- A **background removal** tool (`remove-bg`): the U²-Net matte run once on a picture becomes the alpha of a PNG saved as a new image asset, placed as its own layer — titles and graphics pass behind the subject.
- A **free space** tool (`space`): a frame read as a small grid of how busy each cell is (edges, robustly scaled), saved as data with the clear sides and the largest clear rectangle in fractions of the frame — where a title or a caption block fits without covering what matters.

- A **lip sync** tool (`lipsync`): the words of a transcript drive a drawn character's mouth — the nine classic shapes (closed, M/B/P, F/V, A/I, E, O, U/W/Q, L, other) written as keys on a sequence's `drawing`, closed between the words, remappable with a mouths map.

- Three **simulated nodes**: a **rope** (tied to the layer's origin, pulled towards another layer, swinging in the wind), a **cloth** (pinned along its top edge, falling and catching a wind that breathes) and a **flock** (boids that steer together across the frame, deterministic on its seed). Stepped frame by frame from the layer's in point, so exports and previews agree.

- A **3D model** node (`model.3d`) and its `model` tool: a .glb (glTF 2.0) joined to the project is drawn in 3D on the node's own WebGL2 context — rigid animation of its parts, a turntable spin, an animatable explode, studio, sun or flat light — with a lean parser of the format (`packages/nodes/src/gltf.ts`, no skinning: skinned meshes draw at rest). Model files join a message or the sources like any material.

- A **WebGL2 service for node plugins** (`render.gl`): a node gets a context of its own, kept from frame to frame (its compiled programs, its uploaded meshes), sized to its bounds and drawn into the layer; a failure lands in the error bar like any node's.

- **Depth** (`depth` tool): the depth map of a photo or a video, read in the browser (Depth Anything v2 small, WebGPU or the processor), saved as a grey file (bright where near) played by a hidden layer, and wired: `fx.parallax` moves the layer the way the composition camera would, a photo also takes `fx.depthBlur`.
- **Photo in 2.5D** (`photo-2.5d` tool): one pass that reads the depth of a still photo, adds the composition camera with a slow drift and scales the photo past the relief's widest stretch, so nothing shows at its edges.
- Two layer effects behind them: **Depth parallax** (`fx.parallax`, a per-pixel relief from the map, linked to the camera) and **Depth blur** (`fx.depthBlur`, a depth of field with an animatable focus for focus pulls).

- Two light themes, **lin** and **porcelaine**, beside papier: the picker now draws eight of them with their own colours, four to a row (the dark ones above, the light ones and system below), and the window bar and the page's colour-scheme follow.
- A filmstrip along the video clips: the clip shows its film as small thumbs, decoded in the background from the preview's own decoder (one at a time, a thumb every quarter second shared by the clips of a file, nothing while the film plays, a small memory of the recent ones). The thumbs follow the cut and the speed.
- The videos' **Speed** (0.25× to 4×), the pitch of their sound with it, the sound of the exports and of the preview alike; trimming a video's head carries its start at its speed.
- The fades of a video or a sound as two handles at the clip's top corners: drag one, the fade follows, snapped to frames.
- The markers at the keyboard: **M** drops one at the playhead, **1** to **9** jump to the markers in order.
- A **crossfade** with the layer under it, from the clip's menu: opacity keys on both over the time they share. An opacity already animated is never touched.
- **Loop the section to the end**, from the clip's menu of a video or a sound: what plays past the section starts over from the start in the file (the sound loops natively in the mixes; in the preview a looped video's sound is close but not exact — the exports are).
- The **adjustment layer**: it draws nothing of its own — its effects apply to everything under it in the stack (a grade over a scene, one blur for a set). A composition without one pays nothing.
- The project's **versions**: the clock beside the save state keeps instants of the project (the document saved first, so a version says exactly what is on screen), each restorable from a list, each removable.
- The home screen's **search**: from six films on, a field at the right of "Your films" filters the cards by name.
- A **text over detail** check: once the free space tool has read a frame, the checks warn when a text sits on its busy cells (about a third of the text's area or more) and point at the clear rectangle the analysis found, so a title moves where the picture is quiet.

### Changed

- The home screen's cards keep one thumbnail ratio (16/10, the film filling its box cropped): the rows stand as tall as each other whatever the film's format, where a vertical film used to stretch its whole row.
- The lines between the atelier's panels show at rest instead of hiding in the gutters, each says what it does (the chat's: "drag: the chat grows or shrinks"), and the tours' "The tricks" has a step on them.
- The tours' "The tricks" also tells the clips' thumbs and fades, the crossfade and the loop, the videos' speed, the markers at the keyboard and the versions.
- Under the hood: the free space tool reads its video straight at the grid's size instead of decoding a full frame for a handful of cells, glTF meshes are parsed once per node (three reads before), a node's own WebGL canvas is capped at 2048 px (a zoomed node used to ask the GPU for a canvas as big as the frame) and only grows, shared by the type's layers at their own sizes instead of reallocating its buffers every frame, a photo's depth map is saved at 1024 px at most (4096 held no more depth than the model reads), the kits' fonts are pinned to one version so every film gets the same file, the transcript the tools read is picked in one shared helper, and document attachments tell the assistant their size.
- The cloth's **Sway** is a period in seconds, 1.6 by default: the rhythm the wind had before it was read as one.

### Fixed

- Clicking **Export** while an export runs no longer closes its progress, and a finished file is no longer lost by a click beside: it waits in the export popover (a small dot on the button says so) with its save buttons.
- The settings' section descriptions sat unstyled on the cards' top edge, half outside; the theme picker crushed its previews to pills and wrapped eight themes as six plus two.
- The storyboard's play button turned into a bare disc when playing: its pause icon drew nothing (a stroke path forced into a filled button).
- The examples' cards stood upright, their thumb a small centred picture: they are horizontal cards again (thumb beside the text), as designed.
- **Lip sync**: a mouth holds its shape for the word instead of snapping shut between letters (each key now holds until the next), the mouth closes again after the last word, and the transcript's language drives the phonemes, so a French line is no longer mouthed as English.
- The free space analysis measures its grid's border cells too (the frame's edges were read one cell off, held at nothing).
- The recipes' hidden pieces do their work again: the logo reveal's iris and wipe really apply their mask (it was left out of the matte), the map journey's line is revealed by its rectangle, and a kit whose typeface cannot be fetched still applies its colours. The wipes and the timeline line grow from their starting edge, and the journey reveals from where it starts, whatever way it runs.
- The **crossfade** fades the layer that ends first, whichever of the pair it is; it is not offered when one clip holds the other (either would vanish while it plays alone), and it works on a layer without a transform of its own.
- Three of the five kits' fonts (Newsreader, Karla, Space Grotesk) could never be fetched: the font CDN keeps variable fonts under another address.
- The recipes' entrances squeeze before their fade out when time is short (a slow kit, a one-second piece): their keys used to come out of order and the whole piece was refused.
- **Depth**: a depth video follows its source's trim and speed (it played the file from its start, ignoring the clip's start and rate), the layers the tool adds copy the source's playback settings, and photo 2.5D no longer grows the photo a little more every time it runs. A photo's depth of field reads the hidden map layer (it named the map's file, which the document refused, so it never drew), its parallax survives the depth of field joining it, and its framing is its own scale times the margin, once, whichever tool runs first (an inset stays an inset).
- A **looped section** sounds and previews as it should: the mixes wrap what plays past the section back into it (the raw offset used to run on into the file's remainder), and the preview seeks inside the section at the clip's speed. A section that starts past its file's end no longer fails the mix.
- The tools that pick a media by default (logo reveal, split screen, background removal, 3D model) no longer take an asset a tool made beside it (a depth map, a cut-out) in its place, and they take the selected layer's own media, a 3D model's included. The depth tools no longer skip a layer of yours whose name holds "-depth".
- The timeline's filmstrip no longer hangs the tab on a clip narrower than one thumb (it asked for thousands of canvas slots), and it reads a video layer's static start instead of breaking on it. It no longer decodes forever when the clips on screen ask for more thumbs than its memory holds, and the last thumbs of a batch show without waiting for another repaint.
- The free space's clear margins measure inward from each edge (they counted cells along it), and the text-over-subject and text-over-detail checks read a video at its speed and its loop.
- Running **background removal** again refreshes the cut-out it placed instead of adding a second one.
- The **versions**: restoring one no longer meets the "unsaved changes" guard on reload, and a version pushed out by the thirty kept is deleted from the project instead of piling up unseen.
- **3D models**: meshes without index buffers load (their vertices are read in order), the whole model's bounds follow each part's transform, so a rotated, scaled or offset part no longer falls outside the frame, the turntable spin turns the model about its own centre (one authored away from the origin used to orbit instead of spinning in place), and a replaced model file is read again.
- The **simulated nodes**: the rope reaches its target from wherever its own layer sits (the target was read in the composition while the rope lives in its layer) and `length 0` keeps the distance it starts with instead of tracking the target's every move; the cloth's wind breathes at the period the field promises (it played as a frequency, too fast at the default).
- **Background removal** places the cut-out over its source picture, with its position, scale, rotation, crop and span, instead of centred in the frame.
- The keyboard: **M** and **1** to **9** answer only when no modifier is held, so the browser's own shortcuts keep working in the atelier.
- Map-journey stops written "0.2, 0.3" (spaces after the commas) parse as pairs instead of being dropped, and the recipes no longer crash naming a layer whose asset has gone missing.

## [0.7.1] - 2026-10-18

### Changed

- The studio's notes panel is resized like the atelier's panels: a handle between the film and the panel, from 330 to 640 px, remembered from one session to the next.
- The studio's note box grows to four lines, then scrolls; the film keeps the room of the box at its tallest, so writing neither shrinks it nor covers it.

### Fixed

- The model menu in the studio's notes panel was crushed to nothing: it keeps its room, its name shortens first, and on a narrow panel the route label (Companion) gives way instead of the buttons, the new conversation's included, being pushed out of the panel.

## [0.7.0] - 2026-10-18

### Added

- The studio, the default view of a project: the film in front, directed by notes. A note is written in the box under the picture, pinned to a moment or a place of the frame if needed, and the assistant answers with a take shown on the picture, kept or set aside. The storyboard below shows the scenes with their frames, the sound and the notes at their moment; a click on a scene puts the notes on it. The Direction panel holds the brief (subject, tone, rules), the look and the material of the film. The former layout stays as the atelier, one switch away in the top bar and the settings.
- The Transcribe button: on a sound or a video joined to a message, on the material of the film, in the assets, in a new "Speech" section of the inspector of sound and video layers, and in their menus. It reads the same state everywhere: to transcribe, under way, transcribed.
- The timeline's own menus on the right click. On a clip or its name: split at the playhead, trim the start or the end to the playhead, bring it to the playhead, then the layer's menu (the same as in the layer list). On an empty place or the ruler: the playhead or a marker there, end the composition there or at its content, add a layer, select all, the whole timeline in view. On a marker: go there, delete it. On a keyframe: go there, its curve.
- Guided tours "The tricks" (atelier: timeline zoom and lasso, snapping edges, cutting a video, the right click, scrubbing and arithmetic in fields, expressions and modifiers, the keyboard, export) and "Speech and transcription" (both views: where to transcribe, what the assistant does with the words). The editor tour's timeline step tells the new menus.
- The interface is bundled with its fonts (Geist and Geist Mono, OFL-1.1): it looks the same on every machine, offline included.
- A theme of previews in the settings: each of the five themes (studio, obsidienne, carbone, crépuscule, papier) is picked on a small picture drawn with its own colours, and "système" follows the computer's light or dark setting; papier joins the site's light palette.
- The lists of choices (a project's format, the frame rate, a property's choices) open the editor's own menu: a line of detail can sit under a choice, the chosen one carries a check, and the keyboard works through them (arrows, Enter, Escape, first letter). On a touchscreen the native list stays.
- A take announces itself with a clapperboard: a `clap` icon on its pill and its card, "Prise N" in the theme's accent.

### Changed

- The landing page follows the app: the studio first ("Motion design, directed in words", a new Studio section with its notes, takes and direction), then the atelier with its timeline menus; new pictures of both views in the paper and studio themes; the site's colours are the editor's paper and studio tokens; its words are a motion designer's (keyframes, curves, wiggle and loop, a style named once; the JSON and the terminal are links for the curious, no longer the pitch); sections are surfaces on the ground with gutters instead of hairlines, the top bar a floating pill, and the glows are gone. What the page loads is unchanged but for the studio's picture, lazy.
- Nothing is transcribed on its own any more: not a project made from a video or from sources, not a file joined to a message. The user starts it with the Transcribe button; when the assistant needs the words of a media not transcribed yet, it asks first in the conversation (a turn left alone never asks, and works without them). The project's first greetings say so.
- Dragging the left edge of a sound or a composition cuts its head off like a video's: what follows stays in place (its start in the file carried, at its rate or speed).
- The browser's menu no longer opens on the timeline, the transport, the curves or the storyboard (it stays in text fields), and a right press on the ruler no longer moves the playhead.
- One art direction for the whole application, built only on the theme's tokens (the reference board is `docs/design/board.html`): Geist everywhere (13 px base, Geist Mono for timecodes and values), text buttons as pills, icon buttons as 8 px rounded squares, fields without borders that take a 2 px accent ring on focus, panels and cards as 14 px surfaces set on the background and separated by 8 px gutters instead of seams, dialogs at 20 px over a blurred scrim. No colour is written outside the theme files any more; the playhead, the selection and the focus are the accent's, never a red of their own.
- The studio is dressed like the rest: the violet of the assistant, its gradients, halos and sparks are gone. Tramme at work is its mark breathing and a 2 px accent ring around the picture; the notes' numbers, the pins and the stage tags are the theme's accent; the storyboard's sounds are drawn (music neutral, voice accented, effects as ticks, heroes warm); the playhead is the same line in the studio, the storyboard and the timeline.
- The atelier is panels on a background: the left panel, the viewport, the bottom and the inspector are rounded surfaces in gutters, and the resizers hide in the gutters (an accent line while dragged). The viewport's toolbar and banners float as pills over the picture; the transport reads its time in mono; the timeline's clips keep their layer's colour and the chosen one takes an accent ring; the curves sit on a soft surface with their presets in a floating pill. On a phone, the tabs float in a pill above the safe area.
- The assistant speaks in one thread in both views: the notes with their number, the work as stages (its steps one click away) and the takes as cards, in the studio's side panel and in the atelier's assistant alike — the bubbles are gone.
- The settings' rows are grouped in cards, one section at a time under its title; the navigation reads as rounded lines. The guided tours follow the new shapes, and every `data-tour` marker stands where it was.
- The home screen's cards show each film at its own aspect ratio on the picture's stage colour: a vertical film no longer leaves empty bands beside its preview, and the examples follow.

### Fixed

- A field focused by the keyboard showed a doubled outline: the global focus ring painted on the field's inner input as well as on the field itself. Text controls now answer with their container's ring alone, and sliders and colour swatches keep a thin one.
- The projects' thumbnails left see-through bands (a checkerboard) beside vertical films: the thumb now takes the film's aspect from its manifest.

## [0.6.0] - 2026-10-11

### Added

- Markdown documents (`.md`, `.markdown`) come in with the sources now: dropped on the home screen, chosen with "From sources (files)" or a whole repository folder, or joined to a message. The assistant reads them whole with the sources tool (a long one continues with `read_file`), the way it reads a PDF page by page; a folder's `README.md` alone is enough to open a project from its sources.

### Changed

- The local companion runs the Antigravity CLI (`agy`, a Google login) in place of the Gemini CLI, which Google retired for personal accounts on June 18, 2026. The model menu offers it as "Antigravity", with the models it lists for the login (`agy models`: Gemini 3.1 Pro, Gemini Flash, Claude…), apart from the Gemini models of an API key; its default model takes an effort level. It runs with a home of its own under `~/.tramme/engines/antigravity`, so the user's plugins, skills and MCP servers stay out; it gets Tramme's tools, and of its own only the reading of the images joined to the message. A model chosen for the Gemini CLI becomes Antigravity's default.

## [0.5.0] - 2026-10-11

### Added

- Importing a `.tramme` project that carries code — plugins, or expressions — now asks first, listing what it would run (the plugins with their file and size, the expressions with where they are). Nothing runs before the yes, and a refusal writes nothing. The shipped examples skip the question.
- With a finger, a long press opens the same menus as a right click: a keyframe's curve and delete, the layers, the compositions, the assets, the tokens and the project cards. A press held still never moves a key or a layer.
- Dragging over the timeline's tracks or the curve editor's background draws a lasso that selects the keyframes it covers, across layers and properties. Shift adds to the selection, Ctrl/Cmd flips it, and a selected group moves in one undo entry. With a finger the drag still scrolls.
- A path's vertices and tangents are manipulable in the viewport, for any node that declares a `path` property: drag a vertex (its tangents follow), drag a tangent with Shift held to keep the two mirrored, Alt+click the stroke to add a vertex, Delete to remove the selected one. An animated path gets a keyframe at the current time. The anchor cross drags too: the layer stays put on screen (the position compensates), Alt moves the anchor alone, and an animated or driven transform refuses with an explanation.
- An onion skin for drawn animation: with a sequence layer selected, the toolbar's onion button shows the previous drawing in red and the next in green over the picture, following the playhead at rest (hidden while playing or dragging). Never part of the document or the exports.
- Shorts: the title of each short lands with its first sentence (not at a fixed 0.2 s), each passage of the plan takes a strong word (keyword) that pops on screen the moment it is said — a word never said comes back in the answer — and a project with a brand (the plate and ink tokens) gets its progress bar and end card, the card lengthening the short. The build answers with a contact sheet of the shorts, a one-line check summary per short, and the export panel offers all the shorts at once, exported one by one, named after their titles and kept in renders/.
- A three-band equaliser on every sound (Sound layers and the sound of videos): `eqLow` (shelf at 120 Hz), `eqMid` (bell around `eqMidFreq`, 200 Hz to 8 kHz) and `eqHigh` (shelf at 8 kHz), in dB. A band left at 0 builds no filter, so an untouched mix sounds exactly as before.

### Changed

- The home screen's header is one door: a single New project button opens every way to start — blank project, a video, sources from files or from a folder, a `.tramme` or Lottie file. Dropping a file on the page opens it as before.

### Fixed

- The curve editor drew no curves: the path was built with a `W` where an `L` was meant, so keys and handles were there but the line between them never appeared. The background's click and lasso also stop being eaten by the grid and the curves themselves.

## [0.4.0] - 2026-10-10

### Added

- Sound that follows the picture: cues read from the animation's own timing (cuts, moves at their fastest, landings, appearances, about one hero in four seconds), placed on with `on: heroes, cuts, moves, lands, appears`; a hero stacked from several sounds (`sound: "a+b"`) with the music stopping before it and thinning out into it; `sound-find` brings CC0 recordings from Freesound (through Openverse), judged automatically, into your library with their credit; `mix` balances each effect against the music and voice band by band; `credits` writes where each sound comes from. The sounds placed go in a `Sound` group.
- Every export is mastered: a composition's `sound` settings bring it to a loudness (-14 LUFS by default, BS.1770) with its true peak under -1 dBTP, and give its effects one shared room. Audio layers say their `role` (effect, music, voice, ambience), `weight` (support, hero) and what they underline. The preview plays the same master.
- The check measures the mix: the master's loudness and peak, each effect on its cue and heard over the bed, the music under the voice, unplanned dips and silences; it shows a picture of the mix and lists moments to check by ear.
- ElevenLabs voice-overs with Eleven v4 by default, and v4 Turbo, v3, Multilingual v2 or Flash in the Sound settings; the style of a voice-over (an accent included) becomes an audio tag on v4 and v3. Music with `music_v2_5`. A voice picker in the Sound settings and a `voices` tool list the account's voices and the shared library's, filtered by language and accent.
- Fold or unfold every group at once (layers and timeline, one state for both; Alt+click folds a whole branch), and find a layer by its name.
- Several clips selected in the timeline (Ctrl+click, Shift+click, a band drawn in an empty part, Ctrl+A) move together; moved edges snap to the playhead, the markers and the other clips (Shift held: free).
- Waveforms in the sound clips of the timeline, and a solo button that plays one sound alone in the preview.

### Changed

- When the assistant applies its changes by itself, it no longer stops on a question: paid generations count against an allowance per turn (Sound settings), and it decides what a sensible choice answers instead of asking. A question asked during a turn shows in the conversation, and the user is told when away.

### Fixed

- The eye of a hidden layer and the clip badge keep their columns in the layer tree.

## [0.3.0] - 2026-10-10

### Added

- "From sources" takes a whole folder, chosen or dropped, its subfolders walked through. A kit among the files (a `brief.json` of kind `tramme-kit`, as an agent writes it from a project's repository) sets the project up: its name, its colours and curves as tokens, the fonts it names as font assets, its brief; the whole kit stays at `assets/sources/kit.json`, its paths pointing at the files as imported, and the assistant reads it first.

### Fixed

- An SVG with a viewBox and no size of its own (most logos) no longer stops the preview and the renders: it is drawn in its viewBox's proportions, 2048 px on its longest side.

## [0.2.0] - 2026-10-09

### Added

- The local companion runs Codex (a ChatGPT login) and the Gemini CLI (a Google login) besides Claude Code: it finds them on the computer, the model menu offers them ("ChatGPT (Codex)", "Gemini CLI"), and they reach Tramme's tools as an MCP server held for the turn, with no shell, files or web of their own. Each keeps its session for the next message; switching agents midway hands the conversation over as text.
- The assistant's access puts the AI accounts first: with nothing connected, its panel offers to connect Claude, ChatGPT (OpenAI) or Gemini, and the local companion folds under it (never offered on a phone). When the chosen model cannot be reached but another AI is connected, its strongest model is taken and the user is told. The settings list the providers before the model and the companion.
- Projects from sources: "From sources" on the home screen (or several files dropped on it) brings documents (PDF), pictures, videos and sounds into a new project (`assets/sources/`). The `sources` tool lists them on a contact sheet and reads each one (a document's pages as text and pictures, a video's frames with what is said); the `/analyze` workflow reads them all, writes what it learned in the brief (`about`, `sources`) and proposes directions for the video before building. PDF documents join the project format and can be attached to a message. Tool contexts gain `files()` and `fileUrl(path)`.
- Personal mode, a public deployment without accounts (`npm run deploy:personal`, docs/deploy.md section 8): projects stay in each visitor's browser (IndexedDB, served by a service worker with the same routes as the Worker), keys in a key vault of another origin that the editor and the plugins cannot read, and the browser calls the providers itself (a relay that keeps nothing for those that refuse calls from a page). The server keeps nothing.
- `@tramme/api`: the storage and provider routes shared by the Worker, the service worker and the key vault, with a storage contract every bucket passes (R2, IndexedDB, memory).
- Example projects "Launch film" (45 s on the beat, nested compositions, a 2.5D camera, sound-reactive motion, music written as code) and "Showreel" (made by the assistant). "Hello", "Night sky" and "Road trip" leave the examples; the first two stay as test fixtures.

- Plugin tools: a project plugin can export `tools` that the assistant runs with `use_tool` (analyses, layouts, generators). A tool answers with text and images and may propose changes, which join the assistant's proposal.
- Notes for the assistant (`ai: { when, avoid, example }`) on nodes, effects, modifiers and tools; `list_nodes` and `tramme nodes` now list modifiers and tools too.
- Chat commands: typing `/` lists the tools and workflows (`/captions`, `/title`, `/keyword`, `/lower-third`, `/dress`, `/review`, and those of the project's plugins). A tool with its form filled runs at once, without a model; words after the command hand it to the assistant.
- Plugin workflows: a project plugin can export `prompts`, instructions for the assistant picked from the `/` menu.
- Quality checks: text too small, too brief or past the safe zone, overlapping text, text crossing an element, crowded entrances, still stretches. The `check` tool (assistant and `/check`) runs them and shows a contact sheet of the key moments; `motion` shows a strip of frames to judge a movement. Plugins add their own `checks`.
- Recipes: `kinetic-title`, `bar-chart`, `stat` and `transition` lay out whole animated pieces as editable layers; style kits (editorial, punchy, calm, neon) set the colours, curves and pace they follow. Plugins add their own `kits`.
- Perception tools: `beats` analyses music (tempo, beats, bars, sections, loudness per band), `shots` finds the cuts of a video, `subjects` finds the people in a video or an image (a small model run in the browser), `palette` turns the colours of a picture into tokens.
- Following the music: the `react` modifier and `audio()` in expressions make any property move with the beats, bars, hits or loudness of an analysed sound.
- Check `text-over-subject`: warns when text covers a face, once the people are known.
- Text behind the subject: the `cutout` tool (assistant and `/cutout`) cuts the person, or the main subject, out of a video layer with a small model run in the browser, saves the matte as a mask video timed like the file, and adds the same footage through that mask above the video. Titles placed between the two pass behind the person, in the preview and in every export.
- GPU effects: plugins write layer and finishing effects in GLSL; new built-in effects `fx.matte` (track matte from another layer), `fx.displace` (displacement map), `look.chromatic` (chromatic aberration), `look.grade` (colour grade in linear light). New property type `layer`.
- In the preview, a layer or effect that fails is drawn as a red frame and named in the error bar instead of blanking the whole picture.
- 2.5D camera: a composition can have a camera (pan, zoom, perspective, focus, depth blur) and layers a depth, for parallax and depth of field.
- Viewport handles declared by nodes (the rectangle's corner radius, plugin nodes' own points).
- Presets in the add menu: neon title, frosted card, light leak, spotlight; plugins add their own `presets`.
- Plugin nodes can say how they export to SVG and Lottie (`export.svg`, `export.lottie`).
- Plugin manifest (`meta` with the plugin API version, checked at load) and the `@tramme/plugin` package (types, `definePlugin()`).
- Plugin library shared by the projects: keep a project's plugin there and use it in another (`/library-add`, `/library-use`).
- Simulations: a node can carry a state from frame to frame (`simulate`), stepped deterministically with checkpoints; nodes read other layers with `host.layer()`. New `follow` node: a dot following a layer on a spring, with a trail.
- The assistant knows when each built-in node, effect and modifier fits (notes in `list_nodes`).
- Example project "Night sky": a project plugin with a node, a tool and a workflow.
- Plugins roadmap: `docs/plugins-roadmap.md`.
- Sound roadmap: `docs/sound-roadmap.md` (sound effects, ambiences and music made by the assistant in the editor).
- Sound library: 421 recorded sounds (Kenney's packs, CC0: impacts, interface, digital, jingles, sci-fi) measured and described in `sounds/catalog.json`, and 13 sounds written as code (whoosh, riser, sub boom, cinematic impact, glitch, sparkle…); your own sounds in a library shared by the projects (`/api/sounds`).
- Sound tools for the assistant and the `/` menu: `sfx` searches the library and places a sound on the moments the document names (entrances, exits, markers, cuts, beats, bars), its hit on the frame, its variants alternating; `synth` makes a sound from Web Audio code and answers with its waveform and measures; `duck` lowers music under a voice; `sound-keep` keeps a sound in the library; `generate-sound` has a provider make a sound effect, a music bed (ElevenLabs) or a voice-over (ElevenLabs, OpenAI, Gemini). The `/sound-design` workflow, and the assistant's guide for sound.
- The `generate-image` tool (assistant and `/generate-image`): a provider (OpenAI, Gemini, Z.AI) draws a picture the project lacks — a background a title reads over, a texture, an illustration, a prop — from its prompt, in the proportions of the composition; the file and what made it (`assets/images/<name>.image.json`: prompt, provider, model, proportions) join the project, the picture is proposed as an image layer (filling the frame or whole, over the whole composition or from a time, in the background on demand), and the tool answers with the picture so the assistant judges what was made. The keys stay in the Worker (`/api/generate-image`, `/api/config` lists the providers that draw); nothing is sent without the user's yes (the same setting as the paid sounds). The assistant's guide says when to have a picture made and why words never go in one (text layers say them).
- Generation roadmap: pictures made by a provider, then takes, image to image, moving pictures, and what checks read in a picture.
- Motion figures: what the numbers of an animated property say (`packages/core/src/motion.ts`), sampled from the same evaluation the render uses — how far it travels, peak speed and when, evenness of the speed (1 is the linear tell), direction changes, how far it overshoots its end value, and when it settles. The `motion` tool answers with the figures of the span's biggest travels beside its strip of frames, so the assistant judges a movement with its numbers, not only the spacing. New checks that read them: `linear-travel` (a position or scale at constant speed for 0.3 s or more: ease it; a spring, a wiggle or any turn stays silent), `spring-settle` (a spring still moving when its layer leaves: more damping or more time; or overshooting its mark by more than 30%: one bounce is lively, more is nervous) and `twin-motion` (two layers whose positions follow the same series: offset, stagger or vary one).
- Motion taste: the craft's rules, distilled from the public references of the field (the Animator's Survival Kit, Disney's twelve principles, the Material, Carbon and Apple motion systems, kinetic typography) and encoded where the engine acts on them. A "Motion" section in the assistant's guide: space before time (an even speed is the missing ease), entrances of 200 to 400 ms eased out and exits faster, one moving subject at a time with an uneven stagger, anticipation, arcs on the long travels, settles instead of hard stops, springs for what lands and curves for what intends, the reading time of text, and curves defined once as ease tokens (out, in, standard, emphasized, also named in `docs/document.md`). Three checks that read the figures: `abrupt-entrance` (the first move after a layer appears runs at full speed: ease it in), `straight-travel` (a big diagonal travel that keeps to its straight line: bend the move) and `uniform-stagger` (a group entering with even offsets: vary the gaps). The `/polish` workflow runs the whole loop on a composition: check and motion tools, the fixes the guide asks for, check again. The `bar-chart` recipe's fades now ease with the kit's curve.
- Motion sense everywhere the model looks: the notes per node family carry what each thing's movement should be (text moves as a block or word by word, a counter rolls with an ease out, a bar draws along its x, a path draws itself over 0.4 to 0.8 s, a callout follows without lag, captions pop on the spoken word, a group staggers its children, footage drifts or zooms slowly and never both); the style kits expose the four curves as tokens, `standard` and `emphasized` beside `enter` and `exit`, flavored per kit; and the `motion` tool reads the pixels of its frames (optical flow by block matching between two stills): it says when the whole frame moves and how fast in px/s, and points at the blocks that move against the rest — a background that should hold, something crossing the move.
- Themes: the interface colours become a list of themes, one palette chosen in the settings and kept in the browser: Studio (the former look), Obsidian (near-black, the chrome recedes into the room), Carbon (pure graphite, no blue in it), Dusk (a warm dark for the long sessions), Paper (the former light grey), and System (follows the computer). The meaning of colours stays across themes (selection, keyframes, expressions, links); the picker shows three swatches per theme, and an old preference migrates.
- Display modes: the same interface, laid out differently (top bar's expand button, or the settings). The editor stays the default; Cinema gives the film the whole window — the panels become floating glass cards summoned from the edges (layers, properties, the transport and the timeline as a bottom drawer); Conversation makes the assistant thread the main column, with the film beside it and the layers one edge away. A display change re-measures the stage.
- The `shorts` tool (assistant and `/shorts`): a long video as shorts, in two calls. First the candidates: the transcript grouped on pauses and sentence ends into passages that stand alone (15 to 45 s by default), each with its times and what is said. Then a plan of passages built into one composition per short: the video filling the asked format (vertical 1080×1920, square, horizontal) and starting at the passage's `start`, the transcript remapped to the short, saved as its own asset and captioned (the `captions` template), the title with its bar (the `title` template). Each short is an ordinary composition: editable, checked and exported like any other. The frame follows the speaker: `focus` on the video layer (the point of the picture kept at the centre of the frame, as the image layer had; animated, it follows the subject in a cropped frame), which the build animates across each short from the subjects analysis of the video when there is one — the biggest person of each analysed frame, held when nobody is found, drifts under 4 % of the picture ignored. The `/shorts` workflow, and the assistant's guide for shorts (a short stands alone, hooks in its first sentence, ends on a point). `transcriptIdOf` moved to `@tramme/core` with the rest of the transcript domain.
- Sound layers: volume animatable (fades, ducking), `fadeIn`, `fadeOut`, `lowCut`, `highCut`, `reverb`, and `rate` (speed and pitch) on audio layers; the same but `rate` on the sound of videos.
- The `check` tool reads the mix: clipping, a mix far too loud or quiet, two sounds starting together.
- Sound settings (Settings, Sound): the preview's volume and mute (the exports keep the mix), the level of effects and music beds the tools place, how much a music drops under a voice, varying repeated sounds, asking before a paid sound (a dialog; nothing is sent to the provider without a yes), the provider and voice for voice-overs, and your sound library (listen, delete).
- Guided tour "Give the video its sound" (help menu): the library, asking the assistant, the `/` sound tools, sound layers and their properties, checking the mix, exporting with the sound.
- Assistant effort levels, chosen for each model next to the model menu and in the settings: Claude Opus and Sonnet (low to max, `high` by default, where Opus 5.5 alone would run at `medium`), and the reasoning models of the other providers (OpenAI o-series and GPT-5, Gemini 2.5 and later, OpenRouter models that reason, gpt-oss on a local server: low, medium, high, or the model's own default). A model that refuses its level runs at its own.
- The assistant tells you when it is done (Settings, Assistant): a notification from the system when the editor is in the background, a message in the editor after a long task.
- Automatic application of the assistant's changes (Settings, Assistant), turned on after a confirmation: a proposal is applied as soon as the turn is over, still checked first, shown in the conversation and undone with Ctrl+Z.
- Event lists: a JSON asset of timed events (`{ id, t, label, detail?, values, set? }`) that keep running totals: changes that add up (money in any currency, laughs, points, kilometres) or values an event sets (a weight, a temperature). Written by the `events` tool (assistant and `/events`) from lines such as `3.1 Petrol cash -18 | full tank` or `9 Weigh-in weight =72.5`, and totals written as they should look: `Cash: £23.67`, `0,00 €`, `Days: 0 day|0 days`, `Time: 0:00`. Expressions read it with `events()` (`.total()`, `.text()`, `.since()`, `.pulse()`, `.last()`…). `event-counter` puts the running totals in a corner, counters that roll at each change; `event-tags` a tag at each event (`PETROL −£18.00`, or the total it leaves; new `events.tag` node); `event-receipt` every event on a receipt typed line by line, then its totals (new `events.receipt` node). Every one of these layers reads the list as it renders: save the list again and they all follow. Example project "Road trip".
- Counters: `direction`, `down` rolls the digits back, for a value that goes down.
- Tracked callouts: the `track` tool (assistant and `/track`) follows something filmed through a video, framed by a rectangle drawn over it, a region of the picture or its name (person, car, dog… found by the detector), and saves where it is over time (`track-<video>-<name>`); a cut ends the track. The `callout` tool puts brackets and a label on it (new `callout` node) that stay on it, even when the video layer is moved or retimed. Expressions read where it is with `track(layer, name?)`.

### Changed

- The project format (still `tramme-project/1`) admits PDF documents under `assets/`. Every project of 0.1.0 opens as before; a project holding a PDF (made from sources, or with a document attached to the assistant) does not open in 0.1.0.
- Tool contexts gain `files()` and `fileUrl(path)`: plugin tools may use them; a host that builds tool contexts itself must provide them.
- Switched project license from MIT to Apache-2.0.
- Provider keys are connected in the editor, under Settings, Providers: Connect, Change key, Disconnect for Anthropic, OpenAI, Gemini, OpenRouter, Z.AI and ElevenLabs. The Worker keeps them in R2 and never sends them back; Cloudflare secrets still work, a key connected in the settings comes first.
- Custom providers: any service of the OpenAI chat format (DeepSeek, Groq, Mistral…) added by name, base URL and key; its models show in the model menu (`custom:<id>:model`).
- Settings in sections: a menu on the left (Editor: Appearance, Preview, Guided tours; Assistant: Model, Providers, Behavior, Connection) with a search that finds a setting whatever its section, the chosen section on the right; on a phone, the sections as tabs.
- The assistant's conversation with Claude is append-only: nothing already sent is rewritten, so the prompt cache stays warm and Claude's thinking stays valid. Old tool results are cleared by the API (context editing) once the conversation grows; the system prompt is cached for an hour.
- Lighter tool answers: `list_nodes` gives an index (properties as `name:type=default`, notes, tool inputs) and the full entries on demand (`types`), about 60% fewer tokens; `get_document` reads one part with `path`; `read_file` reads long files in parts (`offset`).
- Longer answers (64k tokens) on the server path; a request Claude declines goes to another model on the server (`fallbacks`), and the user is told when it is declined anyway.
- One mixer for the preview, the browser exports and the command line (`@tramme/render`): the command line mixes in its page and hands ffmpeg the finished track, instead of its own ffmpeg filter graphs.

### Fixed

- Expressions that read an analysis (`audio()`) or an event list (`events()`) now have their values in the inspector, the curves, the viewport's boxes and the assistant's `evaluate`, instead of neutral ones.
- On phones, the assistant's message box no longer slips under the tab bar when the conversation is long.
- Counters: separators and units (`,` `%` `€`) take their own width instead of a digit's.
- MP4 export: the H.264 configuration (avcC) is written from the stream itself. The one some encoders give (Media Foundation under Windows) was malformed, so Windows, QuickTime and phones refused the file ("format not supported") while Chrome and VLC played it.
- Assistant, server path: stopping during several tool calls no longer breaks the next message; a tool call whose input is invalid or cut off is no longer run with an empty input (the model is told and calls again); inputs are checked against each tool's schema on every path.
- Assistant, server path: a request part the API refuses (thinking display, context editing, effort…) is dropped on its own instead of turning off the thinking summary; retries wait as long as the server asks (`retry-after`).
- Assistant: a server that does not answer, or an answer whose stream breaks before anything was shown, is tried again by itself (twice) instead of ending the turn.
- 2.5D camera: a nested composition is drawn through its own camera (parallax and depth of field); it was ignored everywhere but in the root composition.
- Check `stillness`: a nested composition counts as playing, as a video does, instead of making its parent look frozen; its own still stretches are found when it is checked.
- Counters: digits share one cell again, as wide as the widest digit (the test looked for the letter "d", so each digit took its own width and the number shifted as it rolled); the `stat` and `bar-chart` recipes measure them the same way.
- `tramme pack` and `tramme unpack` check a project with its own plugins loaded, as the editor's import does; a project using plugin nodes (the night-sky example) was refused with "unknown node type".

## [0.1.0] - 2026-10-02

First public release.

### Engine

- JSON document as the source of truth: nested compositions, layers, groups, assets, design tokens, markers and sound. Format `tramme/1`, described in `docs/document.md`, with a JSON schema in `schema/tramme-1.schema.json`.
- Deterministic rendering: every frame is a pure function of time.
- Every property can be static, keyframed, an expression or a link, with an optional modifier stack (wiggle, loop, spring, offset, variation, smoothing).
- Open vocabulary: each layer type is a node that declares its property schema. The inspector and the validator are generated from it.
- Native nodes: shapes, path, image, text, counter, group, composition, particles, GLSL shader, code, sound, image sequence, video, captions.
- Layer effects: blur, shadow, glow, color, tint.
- Canvas2D layer renderer and WebGL2 compositor (motion blur, linear color, finishing).
- Project plugins: projects can add their own nodes, effects and modifiers as JS modules.

### Projects

- Project format `tramme-project/1` (manifest, allowed paths, checks), exchanged as `.tramme` archives. Projects created under the former names ("trame", "emotion") are still read.

### Editor

- Projects home: recent projects with thumbnails, new project (formats, frame rate, duration), project from a video, opening a `.tramme` file or a Lottie animation, examples.
- Viewport with zoom, pan, safe zones, grid, and direct manipulation (move, scale, rotate).
- Timeline (layer bars, keyframes, markers), Bézier curve editor, inspector generated from the schemas.
- Undo and redo for every change, autosave with conflict detection across tabs.
- Hand-drawn animation: image sequences held on twos or driven by an exposure sheet.
- Video layers decoded frame by frame with WebCodecs, speech transcription to timed captions.
- In-browser export: MP4 (H.264), WebM (VP9 with alpha), GIF, PNG sequence, Lottie, SVG still, WAV.
- Guided tours, settings (theme, preview quality), English and French interface.
- Mobile and touch support: tabbed panels under 760 px, a compact header with a "more" menu, pinch to zoom and two-finger pan in the viewport, larger touch targets, installable as a web app.

### Assistant

- AI assistant that edits the document through the same operations as the editor: proposals are previewed, then applied or rejected, and can be undone.
- Claude through a local companion (`tramme agent`, Claude Agent SDK) or through the server with an API key.
- Other providers: OpenAI, Gemini and OpenRouter through the server, local models (Ollama, LM Studio) from the browser.
- Image, sound and video attachments; video dressing (cuts, captions, templates).

### Command line

- `tramme` CLI: validate, still frames, offline rendering (MP4, MOV ProRes 4444, WebM with alpha, GIF, PNG, WAV) with headless Chrome and ffmpeg, Lottie and SVG export, Lottie import, pack and unpack, comparisons and benchmarks.

### Deployment

- Cloudflare Worker serving the editor and the API, projects stored in R2, access protected by Cloudflare Access.

[Unreleased]: ../../compare/v0.39.1...HEAD
[0.39.1]: ../../compare/v0.39.0...v0.39.1
[0.39.0]: ../../compare/v0.38.0...v0.39.0
[0.38.0]: ../../compare/v0.37.0...v0.38.0
[0.37.0]: ../../compare/v0.36.1...v0.37.0
[0.36.1]: ../../compare/v0.36.0...v0.36.1
[0.36.0]: ../../compare/v0.35.1...v0.36.0
[0.35.1]: ../../compare/v0.35.0...v0.35.1
[0.35.0]: ../../compare/v0.34.0...v0.35.0
[0.34.0]: ../../compare/v0.33.0...v0.34.0
[0.33.0]: ../../compare/v0.32.1...v0.33.0
[0.32.1]: ../../compare/v0.32.0...v0.32.1
[0.32.0]: ../../compare/v0.31.0...v0.32.0
[0.31.0]: ../../compare/v0.30.1...v0.31.0
[0.30.1]: ../../compare/v0.30.0...v0.30.1
[0.30.0]: ../../compare/v0.29.0...v0.30.0
[0.29.0]: ../../compare/v0.28.0...v0.29.0
[0.28.0]: ../../compare/v0.27.0...v0.28.0
[0.27.0]: ../../compare/v0.26.1...v0.27.0
[0.26.1]: ../../compare/v0.26.0...v0.26.1
[0.26.0]: ../../compare/v0.25.0...v0.26.0
[0.25.0]: ../../compare/v0.24.0...v0.25.0
[0.24.0]: ../../compare/v0.23.0...v0.24.0
[0.23.0]: ../../compare/v0.22.0...v0.23.0
[0.22.0]: ../../compare/v0.21.0...v0.22.0
[0.21.0]: ../../compare/v0.20.0...v0.21.0
[0.20.0]: ../../compare/v0.19.0...v0.20.0
[0.19.0]: ../../compare/v0.18.0...v0.19.0
[0.18.0]: ../../compare/v0.17.1...v0.18.0
[0.17.1]: ../../compare/v0.17.0...v0.17.1
[0.17.0]: ../../compare/v0.16.0...v0.17.0
[0.16.0]: ../../compare/v0.15.1...v0.16.0
[0.15.1]: ../../compare/v0.15.0...v0.15.1
[0.15.0]: ../../compare/v0.14.0...v0.15.0
[0.14.0]: ../../compare/v0.13.0...v0.14.0
[0.13.0]: ../../compare/v0.12.0...v0.13.0
[0.12.0]: ../../compare/v0.11.1...v0.12.0
[0.11.1]: ../../compare/v0.11.0...v0.11.1
[0.11.0]: ../../compare/v0.10.0...v0.11.0
[0.10.0]: ../../compare/v0.9.0...v0.10.0
[0.9.0]: ../../compare/v0.8.0...v0.9.0
[0.8.0]: ../../compare/v0.7.1...v0.8.0
[0.7.1]: ../../compare/v0.7.0...v0.7.1
[0.7.0]: ../../compare/v0.6.0...v0.7.0
[0.6.0]: ../../compare/v0.5.0...v0.6.0
[0.5.0]: ../../compare/v0.4.0...v0.5.0
[0.4.0]: ../../compare/v0.3.0...v0.4.0
[0.3.0]: ../../compare/v0.2.0...v0.3.0
[0.2.0]: ../../compare/v0.1.0...v0.2.0
[0.1.0]: ../../releases/tag/v0.1.0
