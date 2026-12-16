# Offline video inspection

`video-inspect.js` inspects one explicitly selected local video and writes one new JSON report. It uses local Node.js, FFprobe and FFmpeg; it does not call an API, read API credentials, open a browser or send media anywhere. FFmpeg input protocols are restricted to local files, and its accepted container demuxers are restricted. The report contains the selected source's full path, so keep it where that path is appropriate to disclose.

## Preview and run

Run these commands from the Offline Music Animator directory. Replace both example paths with your selected video and a **new** report name in an existing approved folder:

```powershell
node .\video-inspect.js --video "C:\Users\jason\iCloudDrive\Projects\selected.mp4" --report "C:\Users\jason\iCloudDrive\Projects\inspection.json"
node .\video-inspect.js --video "C:\Users\jason\iCloudDrive\Projects\selected.mp4" --report "C:\Users\jason\iCloudDrive\Projects\inspection.json" --run
```

The default is a preview: it validates the source and report paths and file size, but does not invoke FFmpeg/FFprobe, decode the video, or create the report. `--run` probes and scans the selected video locally, then exclusively creates the report. It will not replace an existing report or alter the source. A failed probe or scan creates no report. An operating-system or disk failure during the final write could leave a partial new report; choose another new filename after inspecting it.

On Windows, resolved source and report paths must be inside `C:\Users\jason`. The program rejects OneDrive in both supplied and resolved paths, UNC/network paths, URLs, alternate data streams, and unsupported file extensions. The report parent must already exist. The program resolves links before use, but does not protect against another process maliciously changing a directory junction during an inspection; use a stable local folder. The same restrictions apply to preview. The command uses the installed local FFmpeg and FFprobe under `C:\Users\jason\scoop\apps\ffmpeg-shared\current\bin`. They are started directly without a shell or visible Windows console, with a reduced environment that does not include credentials.

## What the report means

The report gives duration, file size, container, video codec, dimensions, average frame rate, whether audio is present, and approximate scene-change timecodes. Consecutive timecodes form segments with start, end and duration. Review those segments to identify existing footage that might be reused or trimmed before paying for new generations. The report does not decide if footage is usable, identify people or objects, evaluate quality or rights, transcribe audio, detect music beats, or recommend specific generation purchases.

Each scan covers **at most 120 seconds**. By default it starts at the beginning; `--start 120` selects a later window. Reports use absolute video time and `scan.truncated` means part of the video was outside the selected window. It samples at 2 frames per second after decoding, scales to 320 pixels wide, and uses FFmpeg's scene-change threshold of 0.30. Cuts are approximate, may miss short or subtle changes, and may mistake flashes, movement or fades for cuts. They do not guarantee frame-accurate edit points. Manually review the footage, including any unscanned remainder.

Accepted extensions are MP4, M4V, MOV, MKV, WebM and AVI, using the MOV/MP4, Matroska/WebM or AVI demuxers. Unsupported codecs, unusual containers and corrupt files may fail. Sources must be nonempty regular files at most 10 GiB with a known duration and video dimensions no larger than 7680×4320. Each child process has a 60-second timeout and a 1 MiB output cap. FFprobe has a 5 MB probe limit and 5-second analysis limit; FFmpeg is limited to one decoder thread and one filter thread, and its input scan duration is capped. These are work limits, not guarantees about memory usage or completion time for every codec; a slow or complex file may time out. No report is written if the process fails or exceeds a limit.

## Offline tests

```powershell
node --test .\tests\video-inspect.test.js
```

The tests generate synthetic color videos in a fresh local scratch folder, check real scene detection and the two-minute boundary, and remove only that test-created folder. They also check preview, no-overwrite, path rejection, bounded process options and failure behavior. They require local Node.js, FFmpeg and FFprobe; no personal media or API credits are used.
