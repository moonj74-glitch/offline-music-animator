# Moon 3D Asset Foundry — private TEST

Open index.html from the local Video Lab page. Choose a collection, one of four layouts (row, ring, grove, cluster), a deterministic seed, geometry detail, motion and palette. Eight original procedural meshes: crystal, lantern, pine, flower, rock, arch, twisted spire, shell. Edit any instance's geometry variant, material, size, three-axis rotation, base position and motion; add, duplicate, remove, undo and adjust the camera and timeline. Up to twelve mesh assets plus the optional floor. Review the preview before downloading the editable design or numeric renderer plan. These are local TEST exports, not production approvals.

## Rendering (already existing CPU engine)

Use the downloaded renderer JSON, not the editable-design JSON, for the existing Owner Batch 06 Moonbell Mesh engine:
```powershell
node "$root\Owner Batch 06 - Moonbell Mesh TEST\Animator\music-video.js" mesh "<absolute local Renderer Plan TEST.json>" "<fresh unused local TEST.mp4>"
```
The command above validates and does not render. When a render is wanted, use the existing renderer's documented --run option; no additional movie was made in this development batch. The same Foundry can be invoked without operating the browser:
```powershell
node "$root\Moon 3D Asset Foundry - TEST\asset-forge-run.js" --design "<absolute local editable design JSON>" --prepare
```
It creates a fresh private TEST directory with compact renderer plan and hash receipt. Here $root means the absolute local suite folder (not an environment variable preconfigured on your system). No source write or upload. Keep original design files and renderer in place.

## Provenance and test evidence
Claude API supplied the eight procedural mesh generators, locally adapted for the 512-face cap. Vibe supplied seeded arrangement logic, locally corrected for exact XYZ transforms, bounded local placement and strict validation. Perplexity supplied the independent mesh topology audit. GPT performed exact existing renderer integration, UI and headless glue and meaningful tests. All requests were anonymous synthetic engineering specs, no private media or paths sent. API estimated ~$0.11 this batch (not a billing audit). No Z.ai code returned; its earlier slider remains blocked.

136 mesh cases (all 128 type/variant/detail combinations, plus eight second-seed high-detail cases); 128 unique initial mesh results, 512 maximum faces. Four 12-asset high-detail layouts compiled at 240 frames, 4,980–5,004 design triangles, compact renderer plans under 281 KB. Invalid topology/options and malformed/duplicate/negative-floor/approved designs rejected. Browser QA covered actual generate/edit, invalid edit retention, stage, scrub, review/export, remove/undo and valid/invalid import. Cross-runtime mesh geometry agrees within 1e-10, not necessarily bit-identical between Chromium and Node. Browser QA exported 90 frames, 13 objects and 3,820 mesh-plus-floor design triangles, no browser errors. Existing actual engine dry-run reported 4,384 renderer triangles (its own built geometry count), 90 frames at 30 fps and zero external calls for both browser export and headless-prepared plan. See QA Receipt.md. No actual new movie. No tests involving personal art, real projects or original saves.

Mesh Audit checks indexed closed, connected, consistently oriented topology, nondegenerate faces, singular vertex links, positive signed volume and bounds. It does not check geometric self-intersection, visual art quality or collision-free arrangements. Floor compensation only at authored keys; interpolation is not physically constrained. Preview is approximate face-order 3D, not exact depth/shadow renderer. Original procedural geometry is not derived from photographs. No release or install.