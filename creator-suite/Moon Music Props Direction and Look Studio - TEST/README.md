# Music Props Direction and Look Studio — private TEST

Use explicit Music Motif Extension motion recipes (the 24 original shapes) or legacy motion containing old types. This connects two earlier tools that used to be old-v2-only.

## Written rhythm
Open rhythm.html. Select the exact source recipe; direct visible motifs by ID or unambiguous type/ordinal using the existing strict written rhythm syntax.

```
event 5 frame beat strength 1
event 11 frame accent strength 0.75
event 15 frame shot strength 1
cue type:microphone x +22 px attack 2 frames release 4 frames on beat
cue type:vinylRecord rotation +20 deg attack 1 frames release 3 frames on accent
cue type:headphones opacity -20 percent attack 0 frames release 3 frames on shot
```
Compile, inspect actual original/candidate frames and canonical exact-ID direction, and download the unapproved Beat2D request. Reopen it with same source recipe in **Moon Music Props Animation Studio** (not the old-v2-only Beat editor).

## Reusable visual look
Open look.html. Capture a visible motif palette and explicitly chosen existing environment components from the source. Reopen only a template verified against that exact source. Select a separate target recipe, scope selected visible IDs or all visible, and choose environment none/palette/style. Preserves all unselected fields, IDs/order, geometry, target seeds/dimensions/motion/fps/background, with no add/remove components. Actual before/after frames come from the prior real frame engine. Download an explicit **Music Motif Extension motion recipe** containing editable project data, not an ordinary old-v2 recipe. Exact apply request and template downloads are also available.
 
## Direct commands
`node rhythm-direct.js ABS_MOTION.json --direction "..." --prepare`
validates exact source and cue and invokes the existing Music Props Beat preflight. No movie.
 
`node look-direct.js capture ABS_SOURCE.json ABS_OPTIONS.json`
then
`node look-direct.js apply ABS_SOURCE.json ABS_TEMPLATE.json ABS_TARGET.json ABS_REQUEST.json --prepare`
verifies and derives a fresh extension project/motion recipe plus actual target/derived sample pairs in memory, then the existing Music Motif Extension prepare.js validates the derived motion recipe separately. No movie. Options and apply request schemas are the same prior exact Look Templates data; actual output is the explicitly versioned music extension.

Earlier actual Claude/Vibe written parser/resolver and look capture/derive algorithms, prior UI and frame engine reused unchanged. Local compatibility wiring only; side browser remained unavailable, no new outside code/spend claimed. See QA Receipt.md.
