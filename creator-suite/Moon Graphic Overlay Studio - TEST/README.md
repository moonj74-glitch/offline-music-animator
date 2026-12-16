# Moon Graphic Overlay Studio — local TEST headless adapter

New non-destructive post-assembly graphics overlay engine. It combines an existing **opaque** constant-frame-rate MP4/MOV video (including actual Moon Sequence Studio output) with 1–8 transparent PNG or lossless-alpha QTRLE/ARGB QuickTime MOV graphics from Graphic Foundry/Motion Renderer. It does not replace either existing editor or renderer. It also accepts other explicitly selected local files meeting the same strict contract. No cloud, installed-app change, new package or personal source upload.

## Step 1 — choose sources and inspect metadata
Use existing local CPU Python:
```powershell
$py = "C:\Users\jason\api-programs\gpu-animation-lab\env\Scripts\python.exe"
$tool = "C:\Users\jason\Documents\Codex\Local Animator Improvement - 2026-12-13\Moon Graphic Overlay Studio - TEST\overlay.py"
& $py -B $tool inspect base "<absolute local opaque base MP4>" --fps 24
& $py -B $tool inspect png "<absolute local transparent PNG>" --fps 24
& $py -B $tool inspect mov "<absolute local qtrle argb MOV>" --fps 24
```
The commands report exact SHA-256, bytes, visible dimensions and frame count, plus kind on overlays. Only exact local C user paths outside OneDrive and with no symbolic links/junctions are accepted. Base prefers H.264/HEVC YUV video with optional single AAC/ALAC soundtrack. No VFR, orientation transform, hidden remapping, opaque overlay or external uploads.

## Step 2 — create plan JSON
The JSON has no file paths and remains unapproved. Use actual inspect values, not placeholder hashes below:
```json
{
  "schemaVersion": 1, "kind": "moon-graphic-overlay-test", "approved": false, "fps": 24,
  "base": {"sha256": "<64 lowercase hex>", "bytes": 100000, "width": 1280, "height": 720, "frames": 120},
  "layers": [{
    "source": {"kind": "png", "sha256": "<64 lowercase hex>", "bytes": 1000, "width": 320, "height": 320, "frames": 1},
    "start": 0, "end": 120, "offset": 0,
    "x": 0.5, "y": 0.5, "anchor": "mc", "scale": 1.0, "opacity": 0.8,
    "fadeIn": 12, "fadeOut": 12
  }]
}
```
- start inclusive, end exclusive, measured in **base** frames. A PNG persists across its interval, offset 0. MOV offset is first source frame; active length must fit exactly within MOV source, no accidental looping or resampling.
- x/y normalized base anchors, allowed -1..2 for cropping; anchor tl/tc/tr/ml/mc/mr/bl/bc/br = top/middle/bottom and left/center/right. Scale .05..4 relative to source dimensions; opacity 0..1. Fade lengths in frames, sum less than active duration. Fade endpoints reach zero. Later layers draw over earlier ones. Transparent RGB premultiplied **before** resize (no hidden RGB fringe), crop safely offscreen, composite in encoded RGB.
- At most 8 layers, 7200 frames, base area*time <=8e9 pixels, scaled total layer area*time <=3e9; static cache <=12M pixels. Max local source/output bytes 500M. Overlay MOV 2–240 frames, exact same 24/25/30 CFR. These are bounded local limits, not a claim of successful maximum-duration rendering.
- No references to personal clips or lyric/source uploads. Tools receive a plan and explicitly selected paths; no file searches. Duplicate JSON keys, invalid metadata, missing/extraneous input, unsupported media or mismatched hashes fail.

## Step 3 — prepare and render
```powershell
& $py -B $tool prepare "<absolute Plan TEST.json>" "<absolute base.mp4>" "<absolute overlay.png>" "<absolute overlay.mov>"
& $py -B $tool render "<absolute Plan TEST.json>" "<absolute base.mp4>" "<absolute overlay.png>" "<absolute overlay.mov>"
```
prepare validates plan, explicit identities, complete source CFR metadata and exact base audio fingerprint, generates a fresh private receipt, **does not claim decoded layer alpha or rendering**. render streams base RGB and active overlay RGBA frames, checks usable decoded alpha in selected frames, creates one new H.264 opaque picture, then independently stream-copies the original AAC/ALAC audio without trimming/resampling. It verifies decoded PCM s32le SHA-256, ordered audio packet hash, packet time/duration schedule hash, channel layout/sample rate and boundaries; picture packet bytes must also survive the mux. If any fails, no promoted final video/complete receipt. Silent base produces silent output. Source plan/video/overlays are hash checked before and after. Existing source audio and picture files remain untouched; the new composite picture is reencoded (not bit-identical to source). Output frame count, fps, dimensions exact; decode alpha not a guarantee of aesthetics or full HDR/color-management pipeline. Candidate remains TEST only. Local headless interface is intentional; visual placement is specified through the plan, not a new interactive timeline.

## Actual test evidence
Claude API returned the bounded exact plan/frame-state code (displayed estimate $0.07); Vibe returned the premultiplied resize/alpha-over module; Perplexity returned actual media and soundtrack checks. GPT pinned paths, media-specific corrections, stronger packet timeline/picture verification, subprocess watchdog, streaming and source-safe receipts. Anonymous synthetic specs only. 12 malformed plan cases and 7 pixel/composition checks; exact hidden RGB bleed prevention, crop, fade boundaries and ordering. Used actual previously generated transparent texture PNG and QTRLE/ARGB atmosphere MOV (no duplicate generation). Six-frame 320×180 24fps technical QA with real local ALAC and AAC sources: source and packet/time/sample hashes verified, decoded layer alpha ranges 0–26 and 0–177, active pixels changed while fade endpoints matched; exact pre-encode composited RGB hash identical across soundtrack variants. All-opaque RGBA input rejected without final/complete receipt. Actual prior Sequence Studio 162-frame 640×360 with ALAC accepted in prepare-only integration, no new full demo.
See QA Receipt.md, retained isolated tiny technical artifacts and code tests. No original edits, personal media, cloud calls, release or publication.