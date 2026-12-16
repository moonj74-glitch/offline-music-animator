# Moon 3D Graphic Director — private TEST
Open index.html. This is a local constrained 3D graphics direction compiler using the actual Moon 3D Asset Foundry design and existing CPU Scene Forge renderer; not unrestricted text-to-video AI. It compiles an editable original mesh scene, displays a near-live approximate preview of actual geometry and motion, and creates review-gated unapproved TEST intent, editable design and numeric renderer JSON. No private source leaves the machine.

## Speak in explicit scene clauses
The first clause is required:
```
assets 3 lanterns, 2 crystals, 1 arch; layout grove; palette winter; seed 32; detail 3; motion bob; seconds 3; fps 30; camera orbit; arc 75; asset 1 color #ffc08a; asset 1 glow .6; asset 6 motion still
```
Eight procedural nouns: crystal(s), lantern(s), pine(s), flower(s), rock(s), arch(es), twisted spire(s), shell(s). Use grammatical singular/plural and one group per type; sum 1–12. Groups remain contiguous in the order written, so asset 1–3 are lanterns, 4–5 crystals, 6 arch. All remaining semicolon clauses optional in any order, one per setting. 
- layout row/ring/grove/cluster; palette night/forest/winter/sunset/neon; seed unsigned 32-bit; detail integer1–4; motion still/spin/bob/rock/orbit; seconds 1–8; fps 24/25/30; resolution 640x360/960x540/1280x720.
- background lagoon/dusk/#RRGGBB; camera static/orbit/dolly/crane; yaw -180..180°; arc -360..360° (only orbit; defaults 45 for orbit, zero otherwise); distance 3–12; pitch -20..60°; ground on/off. Existing camera interpolation and framing inherited.
- Asset controls: asset N at X Y Z (-3.2..3.2); asset N color #RRGGBB; asset N size X Y Z (.12..1.15); asset N rotation X Y Z (-180..180°); asset N motion same five options; asset N glow 0..1; asset N shine 0..1. Ground on requires nonnegative y base; collision physics not simulated.
Unknown verbs, duplicate clauses/fields, unsupported choices, out-of-range values, malformed or Unicode-confusable input fail rather than producing a substitute. Multiple lines are whitespace, semicolons delimit clauses. No freeform narrative interpretation. Review gate resets with edits or any compile attempt. Invalid text/JSON keeps last valid preview but blocks export until recompiled and reviewed.

## Explicit assistant interface
Data-only JSON exact schema (no arbitrary code or approval):
```json
{
  "version":1,
  "groups":[{"type":"lantern","count":3},{"type":"crystal","count":2},{"type":"arch","count":1}],
  "settings":{"layout":"grove","palette":"winter","seed":32,"detail":3,"motion":"bob","seconds":3,"fps":30,"resolution":"640x360","background":"lagoon","camera":"orbit","yaw":-28,"arc":75,"distance":7.6,"pitch":12,"ground":true},
  "edits":[{"index":1,"color":"#FFC08A","glow":0.6},{"index":6,"motion":"still"}]
}
```
Edits are sorted unique 1-based indexes, at least one field each. 'at' is pos vector and 'rotation' is rot vector; types include camelCase twistedSpire. Only listed fields; no duplicates, getters, sparse vectors, unknown keys or non-finite values. Duplicate JSON member names (including escaped equivalent spelling) fail. Exported intent can be pasted in the assistant section. Editable design opens in the prior 3D Asset Foundry. The UI review is TEST review only and the design remains approved:false.

## Headless operation
Run from an approved local folder:
```powershell
node "<local suite>\Moon 3D Graphic Director - TEST\director-run.js" --direction "assets 2 lanterns, 1 arch; layout ring; motion spin" --prepare
node "<local suite>\Moon 3D Graphic Director - TEST\director-run.js" --intent "<absolute approved local Intent TEST.json>" --prepare
```
A fresh Prepared Director TEST subfolder receives Intent TEST.json, Editable Design TEST.json, Renderer Plan TEST.json and Preparation Receipt TEST.json. The JSON path is restricted to C:\Users\jason outside OneDrive with no file or directory symbolic links/junctions on the source path; input remains unchanged. This prepares, does not render. Actual existing CPU renderer preflight:
```powershell
node "<local suite>\Owner Batch 06 - Moonbell Mesh TEST\Animator\music-video.js" mesh "<absolute Renderer Plan TEST.json>" "<fresh TEST.mp4>"
```
The preview is approximate face-ordering and base placement only, not exact CPU depth/shading, object collision or physical animation. The prior renderer documentation governs --run if an actual movie is requested.

## Actual contributors and validation
Claude API returned the complete parser (displayed estimate $0.07). Vibe returned the exact grouping/edit compiler; local integration corrected the Forge validator's throw-on-invalid contract and reset type-specific height/glow when reassigning meshes. Perplexity returned the data validation module; local hardening added own-key checks, bounded array descriptors, duplicate JSON-member check and explicit camera/arc conflict. GPT connected the real pinned renderer, edit/export/preview interface and test harnesses. No Z.ai output. All provider tasks used anonymous technical specifications.
24 invalid written cases, 17 invalid intent objects, four duplicate/malformed JSON cases; valid exact 8-instance 105-frame scene and ground-off/nonorbit case. Headless browser exported all 3 JSONs for six actual meshes at 90 frames/30fps, checked invalid text retention, duplicate JSON rejection, assistant recompilation/reset, actual prior Foundry opening the downloaded design, zero browser errors. Both browser and headless JSON plans accepted by pinned renderer: rendered:false, 90 frames, 30fps, 2456 renderer triangles, cpu:true, external_calls:0. Headless written preparation also succeeded. No movie, real project, source write or original files edited. See QA Receipt.md.