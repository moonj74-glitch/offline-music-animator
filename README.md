# Offline Music Animator

## Moon Video Studio — December 13, 2026 installed expansion

The local Moon Video Studio is now included with this actual installed app. Open [Moon Video Studio](Moon%20Video%20Studio.html) manually or run:

    node music-video.js studio-home
    node music-video.js creators
    node music-video.js studio --help
    node music-video.js animation-pairs
    node music-video.js depth-focus --help

The new Studio includes 29 executable local creation/review pages (graphics, still-image cutouts, 2D/3D, written directions, parallax, cinematic focus, beat timing and overlays), plus a general paired-still player and native Claude-built bound TextGrid/WAV lip-sync pipeline. The depth-focus sequence exporter creates new numbered PNGs with a verified manifest. Studio subcommands compile written camera/focus plans, build source-bound alignment reviews, shape vowel openings, produce sing plans and paired PNG exports, and verify/play vocal pairs against their exact audio. Different editors have specific supported schemas and review limits; they are not unlimited AI video models.

All these tools operate locally; no API key, network, browser takeover, automatic publication or original-media overwrite is required. Existing commands below are preserved. The older description refers to the original renderer and does not describe all of the new Studio functions. See installed studio README-STUDIO.md and each linked tool's instructions. Only new local outputs, not changes to original assets or acceptance of final films, are authorized.



For Claude, GPT and other assistants with authorized headless access to this PC, see [AGENT-HANDOFF.md](AGENT-HANDOFF.md). A focused request for another coding assistant is in [REVIEW-REQUEST.md](REVIEW-REQUEST.md).

Create a music video from approved still images, existing video clips and a song, entirely on your computer. Animate stills with pans and zooms, add timed lyric captions, and make simple manually timed mouth-shape clips. The main renderer writes an H.264 MP4 with AAC by default or sample-checked ALAC in preserve mode. These local video tools use **zero API calls**. Optional paid text direction is a separate, explicitly requested command described below.

This is an early local version, not a fully automatic AI animation studio. Its `gpu-face` option now uses a local neural portrait model to animate a face from a short audio excerpt. A 1.2-second synthetic spoken test succeeded on this PC; singing, likeness preservation, and production quality remain unverified. It does not generate new artwork, automatically create full-body animation, analyze beats, or add cross-fade transitions. The CPU `sing` test can animate a manually traced smile on matching artwork. The separate mouth-shape option uses images you provide; its audio-volume guide only suggests opening or closing the mouth. Character likeness, rights and release decisions stay with Jason.

## A simpler way to begin

**Fastest route, from a Shot List Maker export:** put your stills and clips in one folder, named by shot number (`S01.png`, `Shot 2.jpg`, `003 forest.png`, `S12 clip.mp4`), then:

```powershell
node .\music-video.js rough-cut --shotlist "C:\...\Shot List.json" --media "C:\...\Stills" --audio "C:\...\Song.wav" --output "C:\...\Rough Cut 1.mp4" --encoder h264_nvenc
```

Camera moves come from each shot's motion_prompt (push in, pull back, pan or tilt). Shots without media hold the nearest still, and lip-sync or hero shots without a clip show their still; all of it is listed in `Rough Cut 1 - report.txt`. The editable `Rough Cut 1 - plan.json` re-renders with `render`. Add `--dry-run` to see the report without rendering. Default size is 1280x720; use `--size 1920x1080` for full HD.

Give the assistant the song and approved image paths and ask it to make a local plan. Or use the one command-line entry point:

```powershell
node .\music-video.js help
node .\music-video.js plan --help
node .\music-video.js render --help
node .\music-video.js gpu --help
node .\music-video.js gpu-face --help
node .\music-video.js shot-preview --help
node .\music-video.js video-inspect --help
node .\music-video.js direction --help
node .\music-video.js captions --help
node .\music-video.js mouth-guide --help
node .\music-video.js rhubarb-guide --help
node .\music-video.js rhubarb-cues --help
node .\music-video.js mouth --help
node .\music-video.js sing --help
node .\music-video.js shotlist --help
```

`plan` uses FFprobe to read the song's length and evenly spaces approved images for a first draft. It writes a new, editable JSON plan, never a video or an API request. Example (replace all fictional paths with your approved files; the output folder must already exist):

```powershell
node .\music-video.js plan --audio "C:\Example\Song.wav" --image "C:\Example\First.png" --image "C:\Example\Second.png" --output "C:\Example\New Video.mp4" --manifest "C:\Example\Plan.json"
node .\music-video.js render "C:\Example\Plan.json" --dry-run
node .\music-video.js render "C:\Example\Plan.json"
```

The generated timings are an even-spacing suggestion, not beat detection or a finished storyboard. Review and edit the plan before rendering. The `--dry-run` flag on `plan` previews without creating the plan.

### Try a proposed motion shot locally

`shot-preview` makes a short test showing a selected motion clip inside an existing video's timing, with a short dissolve at each edge. It retains a stream-copied excerpt of the original soundtrack. The video itself is re-encoded; check framing, picture changes, transitions and audio sync before using the result. It is a comparison clip, not an automatic edit of the full master. Preview is the default and `--run` is required to render. All paths below are examples; the output must be new, and input media remain intact.

```powershell
node .\music-video.js shot-preview --video "C:\Example\Existing.mp4" --motion "C:\Example\Motion.mp4" --at 37.83 --duration 2.95 --output "C:\Example\Test.mp4" --encoder h264_nvenc
node .\music-video.js shot-preview --video "C:\Example\Existing.mp4" --motion "C:\Example\Motion.mp4" --at 37.83 --duration 2.95 --output "C:\Example\Test.mp4" --encoder h264_nvenc --run
```

`--at` is the position in the existing video in seconds. The default is two seconds of context on each side; `--before` and `--after` adjust that. Motion can last at most 10 seconds and the preview at most 30. GPU encoding is optional; CPU encoding is the default. The motion clip is center-cropped if needed to fit, and the motion clip's own audio is discarded. The selected source picture, source audio and motion stream must cover the requested interval; if stream durations are unavailable or the soundtrack ends early, the tool stops rather than treating an incomplete preview as finished. Use `--motion-start 1.5` to begin 1.5 seconds into the inserted shot. Use `--fade 0` for hard cuts, or set a fade length in seconds up to half the shot. Default fades are the smaller of 0.25 seconds and one quarter of the shot. The preview reports both settings. Check copied audio near packet boundaries.

`video-inspect` creates a local JSON map of approximate scene changes to help locate existing footage. It analyzes at most 120 seconds per run; use `--start` to inspect a later section. See [VIDEO-INSPECT.md](VIDEO-INSPECT.md). Scene detection is approximate, not an automatic editorial decision.

`rhubarb-cues` makes approximate local mouth-timing suggestions from a WAV or OGG excerpt of up to 15 seconds without needing character artwork yet. Use `--audio INPUT.wav --output NEW.json` to preview, then add `--run` to create the cue file. It does not create a video; singing, sustained vowels and audio mixed with instruments need human review. The Foggy Winter Morning test returned cues but did not establish accurate lip sync.

### Singing test on a traced smile

Run `node music-video.js sing PLAN.json` for a read-only preflight. Add `--run` for a new short TEST MP4. This uses the local lab's Python, NumPy and OpenCV on CPU, with local FFmpeg and FFprobe. The tool makes no API calls. Use only authorized files. Paths resolve relative to the plan. Example with fictional filenames and coordinates for a one-second shot at 24 fps

```json
{
  "image": "closed-smile.png", "audio": "excerpt.wav",
  "output": "TEST - voice.mp4", "frames": 24, "fps": 24,
  "line": [[130,105],[180,115],[230,118],[280,115],[330,105]],
  "drop": 22, "keys": [[0,0,0],[5,0.8,0.1],[13,0.5,0.8],[21,0,0],[23,0,0]]
}
```

- Trace the closed lip line left to right in source pixels on an even-sized PNG up to 3840×2160. Leave room below the chin. `drop` is maximum jaw travel in pixels. This model assumes a single mouth with a separable lower jaw. It adds a shaded mouth interior and tongue. It cannot infer anatomy or make accurate teeth and consonants.
- Each key is [zero-based frame, opening, roundness]. Opening and roundness range from 0 to 1. Include frame zero and the final frame. Place consecutive zero openings on closures such as M and B. Optional `strands` is a list of [topX, topY, bottomX, bottomY] lines for fine light whiskers crossing the smile.
- For a first guess, replace `keys` with `"cues": "rhubarb.json"`. The controls are smoothed, with extra time for closures. Accompaniment can make these guesses wrong. Listen and compare frames before accepting any timing.
- Optional `video` and `at` specify a matching MP4 and its start in seconds. The WAV always starts at zero. The moving shot must match the reference dimensions, angle and surrounding detail. Optical flow estimates a small scale, translation and rotation per frame. The render stops if tracking becomes unreliable. Preflight checks metadata only, so inspect footage for drift, lighting changes, edges, whiskers and occlusion.
- Use 12–60 integer fps and at most 10 seconds. Supply mono or stereo 16-bit PCM WAV matching the frame duration within one sample. AAC is the default preview audio. `"lossless": true` selects ALAC, which may need a compatible player. Keep the accepted soundtrack for assembly. The FWM 16 test uses reviewed-by-ear frame keys on S008. Its timing and visual quality still need Jason's judgment.

### Timed sounds and side-by-side review

For a short singing shot, supply one timing source in the JSON plan. Choose `keys` for direct control, `cues` for approximate Rhubarb suggestions or `phrases` for timed speech sounds. An example for 24 frames is

```json
"phrases": [[0,"M"],[2,"AH",0.9],[10,"S"],[12,"M"],[14,"AY"],[21,"L"],[23,"REST"]]
```

Each row contains the first frame, a sound code and an optional opening multiplier from 0.1 to 1.5. The last row continues through the end. Begin at frame zero. The program pins every M, B, P and REST frame closed. It blends neighboring shapes, slightly anticipates rounding, tapers sustained openings and uses a glide for AY, EY and OW. All timings are set by the editor. No lyrics or words are inferred from the mix.

```powershell
node music-video.js sing --sounds
node music-video.js sing "shot.json" --keys
node music-video.js sing "shot.json" --compare "TEST - comparison.mp4"
node music-video.js sing "shot.json" --compare "TEST - comparison.mp4" --run
```

`--keys` expands a phrase plan on stdout for manual editing. Replace the phrases field with the returned keys if editing individual frames. `--compare` makes a separate 1920 × 1080 close-up with the original shot on the left, test on the right, audio waveform, jaw position and zero-based frame number. It works even if the plan's clean clip already exists. Use the ordinary `--run` alone to make a clean clip from a plan with a new output name.

With a video, set `trackRegion` to [left,top,width,height] on the reference PNG to prefer details on the character over background objects. Keep enough textured face area above the mouth. Bidirectional optical flow and an inlier-spread check reject many unreliable matches. A capped color adjustment uses the perimeter of the mouth patch to match exposure. Large turns, occlusions, rapid motion and unrelated faces can still fail. Check for slipping and seams. The reported acceleration includes real camera motion, so it is not a pure measure of jitter.

Renders now check every picture timestamp. ALAC must decode to the same PCM samples. For AAC the app compares the strongest channel with the source, allowing end padding, and reports the correlation peak within 250 ms. A repeating sound can yield several peak positions. A quiet signal can make the offset indeterminate. This measures audio placement only. Human judgment of mouth shapes and lyric timing is still required. Comparison graphics use the lab's Pillow installation and Windows Segoe UI Semibold.

### Optional paid text direction

The separate `direction` command can send a short text brief you select to OpenAI for written ideas. It does not generate video and is off by default: preview makes no API request, while `--run` requires a separate `BACKGROUND_OPENAI_API_KEY` and may incur charges. It uses a conservative $2-per-month local reservation budget; this is not a guaranteed provider spending cap. No API key has been configured by this setup and no live paid request has been tested. See [DIRECTION.md](DIRECTION.md) for exact privacy, cost, limitations, and examples.

### Optional NVIDIA GPU encoding

Run `node .\music-video.js gpu --test` to check the NVIDIA GPU and encode one second of synthetic video to a null sink; it uses no personal media or API credits. To encode a draft using NVIDIA hardware, add `--encoder h264_nvenc` to the `plan` command, or add `"encoder": "h264_nvenc"` to an existing JSON plan. The default remains `libx264` on the CPU for compatibility. If the requested GPU encoder cannot run, the render stops rather than silently switching or overwriting output. NVENC accelerates **video encoding**; current image/timeline filters may still use the CPU, and this does not itself create AI facial motion or lip sync.

### Local GPU talking-face animation (experimental)

`gpu-face` uses the separately installed SadTalker model at `C:\Users\jason\api-programs\gpu-animation-lab`. It takes one selected JPG/PNG face and a **1–10 second WAV excerpt**, and creates a new 256-pixel MP4 with mouth and facial movement driven by the audio. The first tested example used synthetic speech and a demo robot face. Singing quality, held vowels, real-person likeness, and final music-video quality are **not yet verified**. It is best regarded as an experimental short-shot tool; use an isolated vocal when possible and check the result manually.

The preview is the default; it checks the local files and reports what it would use. It does not render or call an API. Add `--run` only to start the local GPU render:

```powershell
node .\music-video.js gpu-face --image "C:\Example\Approved Face.png" --audio "C:\Example\Vocal Excerpt.wav" --output "C:\Example\New Face Clip.mp4" --dry-run
node .\music-video.js gpu-face --image "C:\Example\Approved Face.png" --audio "C:\Example\Vocal Excerpt.wav" --output "C:\Example\New Face Clip.mp4" --run
```

Replace the example paths with explicitly approved files. The output's parent folder must already exist; an existing output is never replaced. The finished clip can be used as a video segment in the main timeline, whose song replaces the clip's audio. The model uses the NVIDIA GPU, a one-item batch and low-priority CPU threads; it refuses to start if the GPU is busy/hot, less than 3 GB GPU memory or 5 GB disk is free, or the model is incomplete. It checks temperature during the job and limits runtime to 10 minutes. Intermediate files remain in the lab's `runs` folder for inspection and may occupy disk space; they contain copies derived from the selected media. The job stops on model errors and never falls back silently to a paid service. **Windows supervision.** Both the CUDA check and model run through `win_job.py` in separate kill-on-close jobs with exclusive locks. Job membership is set during process creation. If unavailable, the command fails closed. The dispatcher runs the monitor in the top-level Node process. A private pipe carries temperature-verified signals every ten seconds. Disconnect, a 16-second lapse, an invalid reading, the existing thermal limit, cancellation or timeout aborts the job. The supervisor checks active process count before accepting an exit. It rejects a lingering process tree after a short monitored drain. Each stage has its own log in the run folder. The new lock is deleted by Windows on handle close. An old lock blocks startup. Never infer a stale process from a PID alone or delete a legacy lock automatically. Inspect the lab processes, lock and logs before a retry. No automatic restart.

Windows tests forced exits using synthetic CPU descendants. A live model run under this supervisor and recovery from OS or driver failure have not been verified. See [Windows job objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects) and [process creation attributes](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute).

The `gpu-face`, `sing` and `shot-preview` commands verify a staged video before creating the final name via an exclusive hard link. Use a local filesystem with hard-link support. An interruption can leave a hidden-by-name `.animator-TEST-*` folder containing incomplete work. A competing output is never replaced.

SadTalker is an upstream third-party project: <https://github.com/OpenTalker/SadTalker>. Review the exact model, checkpoint, training-data and dependency licenses before commercial release; inclusion here is not a determination that every component is cleared. No user image, audio or result is sent to an AI API.

To add already-timed lyrics in standard SRT format to a finished draft, using a fresh output name:

```powershell
node .\music-video.js captions "C:\Example\New Video.mp4" "C:\Example\Lyrics.srt" "C:\Example\New Video With Lyrics.mp4" --dry-run
```

Remove `--dry-run` to render. The lyric timings are supplied by the user; the program does not guess or transcribe them.

For manually timed mouth animation, make a JSON plan like the example below. The background and mouth images are user-selected; transparent PNGs work well for mouth shapes. Coordinates are pixels in the output frame. Cues must be ordered, non-overlapping, and within the duration. This creates a **silent** clip; add that clip to the main timeline, which supplies the song.

```json
{
  "background": "face.png", "output": "mouth-clip.mp4",
  "width": 1920, "height": 1080, "fps": 30, "duration": 2,
  "mouth": {"x": 850, "y": 600, "width": 220, "height": 120},
  "cues": [
    {"start": 0, "end": 0.5, "image": "mouth-open.png"},
    {"start": 0.5, "end": 1, "image": "mouth-closed.png"}
  ]
}
```

Then `node .\music-video.js mouth "C:\Example\Mouth Plan.json" --dry-run`, followed by the same command without `--dry-run` when ready. This does not listen to the vocal or decide which mouth shape fits; gaps in the cues show the background face as supplied. Limit: 300 cues and 50 different pictures per clip.

### Optional automatic mouth guide (local, approximate)

`mouth-guide` reads a short segment of audio and creates an editable mouth plan using only the audio volume: louder means open, quieter means closed. It uses FFmpeg on this PC and makes no API calls. A vocal-only track is much better than a full mix, where drums and instruments also open the mouth. It does not understand lyrics, phonemes, consonants or singing, and needs human review. It is not a face-animation model.

For example (all paths and coordinates are placeholders, replace them with approved local files):

```powershell
node .\music-video.js mouth-guide --audio "C:\Example\Vocal.wav" --background "C:\Example\Face.png" --open "C:\Example\Mouth Open.png" --closed "C:\Example\Mouth Closed.png" --duration 5 --offset 10 --x 850 --y 600 --mouth-width 220 --mouth-height 120 --manifest "C:\Example\Mouth Guide.json" --output "C:\Example\Mouth Clip.mp4" --dry-run
```

Remove `--dry-run` to create the plan, review it, then run the `mouth` command on that plan. `--offset 10` reads starting 10 seconds into the audio; the new clip starts at its own time zero and must be placed at the intended point in the main timeline. Each guide covers at most 15 seconds and uses 0.3-second volume windows. `--threshold` is an optional value between 0 and 1, default 0.05; raise it to make opening less frequent. It rejects audio shorter than the requested excerpt and refuses to replace an existing plan or clip.

### Optional speech-based mouth guide (Rhubarb, local)

Rhubarb Lip Sync 1.14.0 is **not** in this repository (it is 85 MB). To use this guide, download the 1.14.0 release for your system from the source page below and unpack it, with its license, so that its files sit in `third-party\rhubarb-1.14.0`. It runs locally on the CPU; it does not use API credits. It analyzes a voice recording and suggests different mouth shapes, rather than just open or closed. It is designed for **speech**: singing and long held vowels have not been validated and will need review. Use an isolated vocal if available. Source: <https://github.com/DanielSWolf/rhubarb-lip-sync>.

Provide a WAV or OGG vocal excerpt no longer than 15 seconds, a background face, and a JSON file that maps Rhubarb shape letters A–F and X to your approved mouth images. An image can be used for more than one letter if explicitly mapped that way. Example `shapes.json` (replace fictional paths with your approved files):

```json
{"A":"mouth-a.png", "B":"mouth-b.png", "C":"mouth-c.png", "D":"mouth-d.png", "E":"mouth-e.png", "F":"mouth-f.png", "X":"mouth-rest.png"}
```

Paths in the mapping are relative to the mapping file. Example:

```powershell
node .\music-video.js rhubarb-guide --audio "C:\Example\Vocal Excerpt.wav" --background "C:\Example\Face.png" --shapes "C:\Example\shapes.json" --manifest "C:\Example\Speech Guide.json" --output "C:\Example\Speech Clip.mp4" --x 850 --y 600 --mouth-width 220 --mouth-height 120 --dry-run
```

Even in a dry run the local recognizer processes the audio into a temporary file; no plan is saved and no API is called. Remove `--dry-run` to save the plan, review it, and render with `node .\music-video.js mouth "C:\Example\Speech Guide.json"`. PocketSphinx is the default for English; `--recognizer phonetic` is the language-independent alternative. An optional `--dialog "C:\Example\Lyrics.txt"` supplies recognized words as guidance. The program stops if it encounters a shape without a mapping or more than 300 cues. The clip is silent and must be placed in the main edit with the song.

The `shotlist` command can turn a Shot List Maker JSON into an edit plan using a mapping you supply for every shot. You may map a motion or lip-sync shot to an already-made clip, including a mouth clip. It never chooses media or fabricates motion. See [SHOTLIST-ADAPTER-USAGE.md](SHOTLIST-ADAPTER-USAGE.md).

## Requirements

- Node.js, FFmpeg and FFprobe installed locally; FFmpeg must include `libx264`, `aac` and the `ass` filter for captions. No package installation or internet connection is needed.
- `ffmpeg` on your PATH, or the full path to its executable supplied with `--ffmpeg`.
- Output is first rendered in a temporary directory beside the destination, then copied to the requested name using exclusive creation, which refuses an existing name. Temporary render files are removed afterward. The output's parent directory must already exist, and enough space is needed for both the temporary render and the final copy.

FFmpeg runs headlessly; on Windows Node launches it with `windowsHide`, which uses the no-window process creation behavior. It does not open a browser or application window.

## Use

1. Make a copy of `example.manifest.json` in an approved local or iCloud folder, outside OneDrive. Edit the copy and provide your approved file paths. The example is only a template; it includes no media.
2. In PowerShell, from the animator folder, preview the validated plan:

   ```powershell
   node .\animator.js "C:\path\to\project.json" --dry-run
   ```

3. Render with the same command, removing `--dry-run`:

   ```powershell
   node .\animator.js "C:\path\to\project.json"
   ```

   If FFmpeg is not on PATH, add `--ffmpeg "C:\path\to\ffmpeg.exe"` to either command.

Dry-run validates the manifest and paths and prints the FFmpeg argument array, but does not render, create directories, or check whether the executable or codecs work. The displayed final argument is the desired destination; the actual render uses a temporary filename before the no-overwrite handoff. The tool invokes FFmpeg directly without a shell, and restricts FFmpeg's input protocols to local files and pipes.

Existing output files are refused, including if one appears during rendering. Source files are read only. To render again, change `output` to an unused name. If rendering or final publication fails, the program reports the error; the temporary files are normally removed. A process interruption or computer crash can leave an `.animator-*` directory or a partially copied output beside the destination for manual cleanup.

## Manifest reference

The manifest is strict JSON: no comments, trailing commas, or extra fields. Paths may be absolute or relative to the manifest's directory. Use local paths outside OneDrive; URLs and network paths are rejected. Images must be PNG, JPEG, WebP, or BMP; audio must be WAV, MP3, M4A, AAC, FLAC, OGG, or Opus. Output must end in `.mp4`.

- `width`, `height`: even pixel dimensions, from 16 through 3840 wide and 16 through 2160 high.
- `fps`: integer frame rate, 1–60.
- `audio`: path to the song. The first audio stream starts with the picture. Default cuts trim longer songs or add silence after shorter ones. A difference over one frame appears on the console and in the rough-cut report. With `"timing": "preserve"`, the song must match the picture to within half a sample. The renderer stops without publishing if ALAC cannot reproduce the master exactly. Python and FFprobe must be available to check the finished movie before publication.
- `output`: path for the new video. Its parent folder must exist.
- `segments`: ordered list of 1–200 entries. Their durations add up to the video length, up to two hours.
- Each segment has `image` OR `video`, `duration` in seconds, `zoom`, and `pan`. A video segment additionally requires `end` set to `loop` or `freeze` if it is shorter than the segment. Its audio is ignored: the song is the soundtrack. Supported clips are MP4, MOV, MKV and WebM. Duration must be an exact whole number of frames: for example, at 30 fps use 1 second or 1.5 seconds, not 1.01 seconds.
- `zoom.from` and `zoom.to` range from 1 to 3. Values change linearly over the segment. At 1, the image fills the frame after aspect-ratio cropping; larger values magnify it.
- `pan.from` and `pan.to` each contain `x` and `y`, between 0 and 1. These select a position within the extra area made available by zoom: 0 is left/top, 0.5 is center, and 1 is right/bottom. Panning has no visible effect along an axis without extra zoomed area. Wide or tall images are center-cropped to fill the frame before zoom and pan.

Use sufficiently large source images for the chosen resolution and zoom; magnification can soften the result. Motion and cuts are determined by the manifest rather than automatically synced to the music.

## Verify the installation

From this folder, run:

```powershell
node --test --test-concurrency=1 'tests/*.test.js' shotlist-adapter.test.js
```

The tests create synthetic images, video and tones in temporary folders, render sample MP4s, check them with `ffprobe`, and remove the temporary files. They do not use personal images or songs. `ffprobe` must be on PATH. If necessary, set `FFMPEG` and `FFPROBE` environment variables to the respective local executable paths before running the tests.


### Local scene animation experiment

Use `node music-video.js scene PLAN.json NEW.mp4` to check a scene plan. Add `--run` to render. `--start FRAME --frames COUNT` requests a silent short preview, which is useful for checking a moving mask or shot boundary. A full render stream-copies the first audio stream from the plan's source.

The plan uses absolute approved paths, an integer frame rate, editable scene boundaries and a list of scenes. Each scene supplies exactly one image or video. Choice of motion is explicit. Effects include projected snow, particles, fog, steam, moving drops, fire and light. A still can have separately projected texture layers. Specify a normalized polygon, its rotation pivot, an action and a strength. Set `camera` to zero for a fixed camera. A matching RGBA overlay can keep titles fixed, and protected rectangles preserve selected parts of a still against atmosphere effects. Boundaries use [start, end] overlap frames. When the numbers are equal, the cut is immediate.

Examples and measurements are in the FWM 20 local test handoff. This is a layer compositor. Bodies and props turn as textured planes, and the background hidden by a moving object is reconstructed by inpainting. Check edges and occlusion on every exposed object. Action timing is authored per shot. The separate `sing` command handles lip sync, and existing clips can carry previously rendered lip sync. No new dependency installation or external service is required. It uses the GPU lab's existing Python, NumPy and OpenCV on CPU and the existing FFmpeg backend.

The scene output is staged and refuses an existing filename. Its render log includes independent layer displacement, measured pixel changes and scene provenance. Motion statistics check that the frames change. Review playback to judge whether the intended action reads.
