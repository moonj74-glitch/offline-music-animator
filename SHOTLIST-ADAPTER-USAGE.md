# Optional offline Shot List Maker adapter

This separate command converts the JSON export produced by the installed Shot List Maker into an Offline Music Animator manifest. It uses Node.js and the existing `animator.js`; no packages, API calls, browser, or GUI are needed. It never edits the shot list or media. The manifest is created only at a new filename, and existing video output names are rejected too.

## 1. Make a mapping JSON

Create a JSON file in an approved local, Dropbox, or iCloud folder outside OneDrive. Supply an entry for **every** shot number, using only images you have approved. This illustrative mapping uses fictional filenames; substitute existing files and the actual shot numbers. Relative media and video paths are relative to the mapping file, not the shot-list file or the manifest. The video output's parent folder must already exist.

```json
{
  "width": 1920,
  "height": 1080,
  "fps": 30,
  "audio": "media/song.wav",
  "output": "finished-video.mp4",
  "images": [
    { "shot": 1, "image": "media/approved-image-1.png" },
    { "shot": 2, "video": "media/approved-mouth-clip.mp4", "end": "freeze" }
  ]
}
```

The adapter verifies files exist, enforces supported file extensions and the animator's dimensions, FPS and duration limits, and rejects unknown or duplicate shot mappings. It writes absolute paths into the manifest. URLs, network paths, and paths in or resolving to OneDrive are rejected. No image approval is inferred: the explicit mapping is your selection.

## 2. Convert and check

From the Offline Music Animator folder in PowerShell:

```powershell
node .\shotlist-offline-adapter.js "C:\path\to\Shot List.json" "C:\path\to\mapping.json" "C:\path\to\new-manifest.json"
node .\animator.js "C:\path\to\new-manifest.json" --dry-run
```

All paths above are placeholders. The first command only creates the manifest; the second validates the resulting plan without rendering. See the existing animator README for rendering and FFmpeg requirements. For an additional conversion, choose an unused manifest filename and, for a new video, an unused video output filename.

## Timing and limits

The actual export is `{ "meta": ..., "warnings": ..., "shot_list": { "sections": [...] } }`. Section and shot `start`/`end` values must use whole-second `m:ss`, with seconds `00`–`59`; sections and shots must start at zero, be contiguous in listed order, have positive lengths, and each section must be exactly filled by its shots. Each shot number must be a unique positive integer. Gaps, overlaps, malformed times, missing mappings, and unsupported shot types cause failure without creating a manifest. The adapter does not consume the export's warnings or timing-basis text; review those in the original. It does not inspect audio duration, so check that the last shot matches the audio: the animator trims longer audio and pads shorter audio with silence.

Still, still-with-moves and title-card shots can use selected images. Every hero-motion or lip-sync shot needs a pre-existing, explicitly selected video clip; the adapter does not generate one. Video mappings specify `end: "freeze"` or `end: "loop"` to state what happens if the clip is short. The app's manually timed mouth tool can create a clip, but it does not automatically sync a singing face.

The adapter converts stills to centered static images with hard cuts. Motion descriptions and other creative prompts, lyrics, notes, and risk flags are not transferred. In particular, `still_with_moves` is static until you choose valid zoom and pan values yourself in a separate edited manifest. The adapter does not create images, infer mappings, extract animation instructions, or check media content or permissions. Files are checked for existence and extension, not whether their bytes decode.

Run the synthetic, offline tests from this folder:

```powershell
node --test .\shotlist-adapter.test.js
```

The tests create and remove temporary folders; their placeholder media is synthetic and is not rendered.
