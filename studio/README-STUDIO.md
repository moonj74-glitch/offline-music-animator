# Moon Video Lab Studio (offline extension)

Version 0.1.0. An add-on folder for the Offline Music Animator. It runs locally from the command line: no internet, API, GPU, movie encoding or windows.

You reach it through the app's own entry point:

```
node music-video.js studio help
node music-video.js studio COMMAND --help
```

`node studio\studio.js ...` works the same way.

## What it does

### Lip-sync: one short shot, from timing to reviewable frames

1. **intake**: bind a phone-level Praat TextGrid and its WAV into a per-frame mouth preview (`Bound Preview.json`).
   ```
   node music-video.js studio intake --grid "C:\Users\jason\...\shot.TextGrid" --wav "C:\Users\jason\...\shot.wav" --tier phones --fps 24 --frames 72 --out "C:\Users\jason\...\work"
   ```
   - `--frames` must match the WAV length at that fps.
   - Review the receipt's warnings and diagnostics before going on. `sing-plan` and `pair-frames` refuse previews that have warnings.
2. **dynamics**: shape vowel openings from the WAV's loudness inside a frame range. This is the audio-guided vowel dynamics feature.
   ```
   node music-video.js studio dynamics --grid ... --wav ... --preview "...\Bound Preview.json" --start 0 --end 71 --amount 0.8 --mode contrast --out ...
   ```
   - `--mode` is `accent` (open more), `restrain` (open less) or `contrast` (both).
   - Closures (M/B/P/rest), consonants and closed vowels are never touched.
   - The result is an unapproved `Vowel Dynamics Patch.json`. If the energy is flat or nothing changes, you get a report and no patch.
3. **sing-plan**: write the baseline and candidate plans in the app's own `sing` format, then render them with the app as usual.
   ```
   node music-video.js studio sing-plan --grid ... --wav ... --preview ... --patch ... --geometry geometry.json --image still.png --out ...
   node music-video.js sing "...\candidate-sing-plan.json"          (preflight)
   node music-video.js sing "...\candidate-sing-plan.json" --run    (render, as before)
   ```
   - `geometry.json` is `{"image":"still.png","audio":"shot.wav","line":[[x,y],...],"drop":N}`: the traced closed lip line plus the jaw travel. `image` and `audio` must be the selected files' names.
   - The plans' `output` names end in `TEST - baseline.mp4` / `TEST - candidate.mp4` inside the new folder. Nothing is rendered by this command.
4. **pair-frames**: paired original/candidate PNG frames without making a movie. They come from the app's own CPU mouth rig (`sing_render.py`, a byte-identical copy).
   ```
   node music-video.js studio pair-frames --grid ... --wav ... --preview ... --patch ... --geometry ... --image ... --first 0 --last 71 --out ...
   ```
   - The output is `original\frame-000000.png`..., `candidate\frame-000000.png`..., the plans, the per-pair rows and `Pair Sequence Manifest.json`.
   - The manifest is written only after every PNG has been re-read, re-hashed, decoded and checked: only the mouth area may change, and only on patched frames.
   - Caps: 600 pairs, 600 million pixels, 1.5 GB worst-case PNG size, 30 minutes.
   - A failure leaves `INCOMPLETE - NOT FOR USE.json` beside the partial frames. Nothing is deleted.
5. **pair-verify**: read-only check of any pair folder, from the studio or the earlier frame-sequence TEST exports.
   ```
   node music-video.js studio pair-verify --folder "...\Studio Vocal Pair Frames - XXXXXX" [--expect MANIFEST_SHA256]
   ```
   - Checks the exact file set, every byte and hash, the decoded pixels, recomputed differences and the outside-mouth rule.
   - Forged or inconsistent manifests are refused before any PNG is read.
   - It prints the manifest SHA-256. Keep that value: `--expect` (or the player's field) then accepts only that exact export.
6. **Lip-Sync Player**: open `studio\player\index.html` in your browser.
   - `node music-video.js studio player` prints the path; it does not open anything.
   - Pick a full-length pair folder, then its WAV. The WAV is accepted only if its SHA-256 is the one bound in the manifest.
   - The audio is the clock. Frame seeking uses the frame-centre seek fix.
   - Picture differences are not a quality score: watch and listen yourself.

### Graphics: written directions for Foundry motion recipes

- **camera-direction**: compile plain-text camera directions into the Parallax Studio's canonical camera plan. The plan is validated frame by frame. Example directions:
  ```
  pivot x 320 y 180 px; before neutral; after hold
  layer prop-0 depth 1
  at frame 4 pan x 0 y 0 px zoom 1 roll 0 deg ease smoothstep
  at 0.5 seconds pan x -10 y 6 px zoom 0.85 roll 8 deg ease linear
  ```
  ```
  node music-video.js studio camera-direction --source motion.json --directions camera.txt --out ...
  ```
- **focus-direction**: compile depth-of-field directions against that exact camera plan:
  ```
  node music-video.js studio focus-direction --source motion.json --camera "...\Canonical Camera Plan.json" --directions focus.txt --out ...
  ```
- **gpt-camera** (paid, OpenAI): write the mood in a short .txt brief (up to 1000 bytes) and GPT writes the camera directions. They are compiled and every frame is checked, exactly like `camera-direction`. If the first try fails the check, GPT gets the error and one more try.
  ```
  node music-video.js studio gpt-camera --source motion.json --brief mood.txt --out ...
  ```
  - Uses `direction.js` (key `BACKGROUND_OPENAI_API_KEY`, $0.05 per try on the $2/month local ledger). Prompts, replies and directions are saved in the new `Studio GPT Camera - XXXXXX` folder.
  - Scenes whose props already touch the stage edges leave almost no room for camera motion; give props some margin.
- All three produce plans only. Drawing the frames still happens in the Parallax / Depth Focus TEST studios.

## Rules every command follows

- **Inputs:**
  - Exact existing files inside `C:\Users\jason`, opened read-only.
  - Refused: OneDrive, AppData, hidden (dot) folders, other drives, network paths, `..`, reserved names, short 8.3 names, and junctions or links.
  - The path text is checked before the disk is touched.
  - Inputs are hashed when read and re-checked before anything is written.
- **Outputs:**
  - Always a NEW subfolder (`<kind> - XXXXXX`) of the existing `--out` folder. Every file is created new; nothing is overwritten or deleted.
  - `--out` may not be inside `C:\Users\jason\api-programs`.
- **Safety:**
  - Nothing is approved automatically: every receipt says `approved: false` and `requiresReview: true`.
  - No singing recognition is claimed: timing comes from the TextGrid you supply.
- **Code integrity:**
  - Before running, the studio checks every one of its own files against `BUILD-MANIFEST.json` and refuses to run if a file was changed or unlisted code was added.
  - After an edit, rebuild the manifest with the build kit (`build\manifest.js`) and re-run the tests.

## Feature status

`node music-video.js studio features` prints this list from `registry.js`. The page `studio\index.html` shows it too.

| Status | Feature | Notes |
|---|---|---|
| usable | vocal-intake, vowel-dynamics, sing-plan, vocal-pair-frames, pair-verify, lip-sync-player, frame-centre-seek | Proven on a new synthetic project (480×272, 25 fps, 22.05 kHz), not only on the samples |
| usable | camera-direction, focus-direction | Plan only. Proven on a new motion recipe (30 fps, 36 frames, hidden layer) |
| example-only | `examples\synthetic-vocal`, `examples\synthetic-graphics` | Generated test material: a tone (not singing), drawn props. For learning and regression checks only |
| not-integrated | depth-focus-frames | The plans are here. Drawing needs the Motion Renderer frame engine and a headless browser render page from 6 more TEST folders |
| not-integrated | still-pair-player (GPT's 120-pair player) | Its source pins one sample manifest. A general version has not been written |

## Known limits

- **Still images only:**
  - `pair-frames`, `pair-verify` and the player handle still-image shots.
  - Moving-video shots (`sing` with `video`/`trackRegion`) are not covered.
  - The still must have even width and height, up to 3840×2160, with no transparent pixels.
- **WAV:**
  - `dynamics` needs a mono 16-bit PCM WAV at 8–48 kHz and at most 720 frames. Stereo is refused rather than silently mixed down.
  - intake accepts 24/25/30 fps.
- **Player:** it needs a full-length export (frame 0 to the last frame), up to 720 pairs and 2 GB.
- **Python:** `pair-frames` uses the same isolated Python and OpenCV as the app's `sing` command (`api-programs\gpu-animation-lab`, `-I -S -B`, CPU, network proxied to nowhere).
- **Graphics:** camera and focus directions use the Parallax Studio's own margin rule unchanged. They make plans, not pictures.

## Tests

The test suite is synthetic, CPU-only, headless and muted, and makes its own disposable files.

```
set STUDIO_QA_OUT=C:\Users\jason\<an existing scratch folder>
node --test --test-concurrency=1 studio\tests\studio.test.js
```

- Player checks run when Playwright and Edge are available: `STUDIO_PLAYWRIGHT=<path to a playwright module>`, optional `STUDIO_EDGE=<msedge.exe>`. Otherwise they are reported as skipped.
- The suite does not touch the app's own `tests\` folder.
