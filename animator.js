#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const IMAGE_TYPES = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp']);
const VIDEO_TYPES = new Set(['.mp4', '.mov', '.mkv', '.webm']);
const AUDIO_TYPES = new Set(['.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus']);

function fail(message) { throw new Error(message); }
const EASES = ['linear', 'smoothstep', 'ease-in', 'ease-out'];
// Motion curves for camera moves: wrap the raw 0..1 progress u in the chosen curve.
function easeExpr(ease, u) {
  switch (ease) {
    case 'smoothstep': return `((3*(${u})*(${u}))-(2*(${u})*(${u})*(${u})))`;
    case 'ease-in': return `((${u})*(${u}))`;
    case 'ease-out': return `(1-((1-(${u}))*(1-(${u}))))`;
    default: return `(${u})`;
  }
}
function approvedPath(actual, where) {
  if (/^(?:\\\\|\/\/)/.test(actual) || /onedrive/i.test(actual)) fail(`${where} resolves to a prohibited location`);
  if (process.platform === 'win32') {
    const root = fs.realpathSync('C:\\Users\\jason');
    const relative = path.relative(root.toLowerCase(), actual.toLowerCase());
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) fail(`${where} must be inside C:\\Users\\jason`);
  }
  return actual;
}
function object(value, where, allowed, required) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${where} must be an object`);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`Unknown field ${where}.${key}`);
  for (const key of required) if (!Object.hasOwn(value, key)) fail(`Missing field ${where}.${key}`);
}
function number(value, where, min, max, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    fail(`${where} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}`);
  }
  return value;
}
function localPath(value, base, where, mustExist, extensions) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) fail(`${where} must be a local file path`);
  // UNC/network paths and URL/protocol inputs must never reach FFmpeg.
  if (/^(?:[a-z][a-z0-9+.-]*:)/i.test(value) && !/^[a-z]:[\\/]/i.test(value)) fail(`${where} must not be a URL or protocol`);
  if (/^(?:\\\\|\/\/)/.test(value)) fail(`${where} must not be a network path`);
  const resolved = path.resolve(base, value);
  if (/onedrive/i.test(resolved)) fail(`${where} must not be in OneDrive`);
  if (!extensions.has(path.extname(resolved).toLowerCase())) fail(`${where} has an unsupported file extension`);
  let actual;
  try {
    actual = mustExist ? fs.realpathSync(resolved) : path.join(fs.realpathSync(path.dirname(resolved)), path.basename(resolved));
    if (mustExist && !fs.statSync(actual).isFile()) fail(`${where} must be a regular file`);
  } catch (err) { fail(`${where}: ${err.message}`); }
  return approvedPath(actual, where);
}
function point(value, where) {
  object(value, where, ['x', 'y'], ['x', 'y']);
  return { x: number(value.x, `${where}.x`, 0, 1), y: number(value.y, `${where}.y`, 0, 1) };
}
function validate(manifest, manifestPath) {
  object(manifest, 'manifest', ['width', 'height', 'fps', 'audio', 'output', 'segments', 'encoder', 'timing'], ['width', 'height', 'fps', 'audio', 'output', 'segments']);
  const encoder = Object.hasOwn(manifest, 'encoder') ? manifest.encoder : 'libx264';
  if (!['libx264', 'h264_nvenc'].includes(encoder)) fail('encoder must be libx264 or h264_nvenc');
  const width = number(manifest.width, 'width', 16, 3840, true);
  const height = number(manifest.height, 'height', 16, 2160, true);
  if (width % 2 || height % 2) fail('width and height must be even');
  if ('timing' in manifest && manifest.timing !== 'preserve') fail('Use timing: preserve');
  const preserve = manifest.timing === 'preserve';
  const fps = [29.97,'30000/1001'].includes(manifest.fps) ? 30000/1001 : number(manifest.fps, 'fps', 1, 60, true);
  const base = path.dirname(manifestPath);
  const audio = localPath(manifest.audio, base, 'audio', true, AUDIO_TYPES);
  const output = localPath(manifest.output, base, 'output', false, new Set(['.mp4']));
  if (fs.existsSync(output)) fail(`Output already exists: ${output}`);
  if (!Array.isArray(manifest.segments) || !manifest.segments.length || manifest.segments.length > 200) fail('segments must contain 1 to 200 entries');
  let totalFrames = 0, transitionFrames = 0, prevFrames = 0;
  const segments = manifest.segments.map((s, i) => {
    const at = `segments[${i}]`;
    object(s, at, ['image', 'video', 'duration', 'zoom', 'pan', 'end', 'ease', 'transition'], ['duration', 'zoom', 'pan']);
    const isImage = Object.hasOwn(s, 'image');
    const isVideo = Object.hasOwn(s, 'video');
    if (isImage === isVideo) fail(`${at} must specify exactly one of image or video`);
    if (isImage && Object.hasOwn(s, 'end')) fail(`${at}.end is only supported for video`);
    if (isVideo && !['loop', 'freeze'].includes(s.end)) fail(`${at}.end must be loop or freeze for video`);
    const media = localPath(isImage ? s.image : s.video, base, `${at}.${isImage ? 'image' : 'video'}`, true, isImage ? IMAGE_TYPES : VIDEO_TYPES);
    const duration = number(s.duration, `${at}.duration`, 1 / fps, 3600);
    const frames = Math.round(duration * fps);
    // Reject ambiguous timing rather than silently changing the edit.
    if (Math.abs(frames / fps - duration) > 1e-7) fail(`${at}.duration must align to a whole frame at ${fps} fps`);
    totalFrames += frames;
    object(s.zoom, `${at}.zoom`, ['from', 'to'], ['from', 'to']);
    object(s.pan, `${at}.pan`, ['from', 'to'], ['from', 'to']);
    const ease = Object.hasOwn(s, 'ease') ? s.ease : 'linear';
    if (!EASES.includes(ease)) fail(`${at}.ease must be one of: ${EASES.join(', ')}`);
    // Optional crossfade into this segment from the previous one.
    const transition = Object.hasOwn(s, 'transition') ? number(s.transition, `${at}.transition`, 0, duration) : 0;
    let transitionFramesSeg = 0;
    if (transition > 0) {
      if (i === 0) fail('segments[0].transition must be 0; a transition needs a previous segment');
      transitionFramesSeg = Math.round(transition * fps);
      if (Math.abs(transitionFramesSeg / fps - transition) > 1e-7) fail(`${at}.transition must align to a whole frame at ${fps} fps`);
      if (transitionFramesSeg >= frames || transitionFramesSeg >= prevFrames) fail(`${at}.transition must be shorter than both adjoining segments`);
      transitionFrames += transitionFramesSeg;
    }
    prevFrames = frames;
    return { ...(isImage ? { image: media } : { video: media, end: s.end }), frames, ease, transitionFrames: transitionFramesSeg, zoom: { from: number(s.zoom.from, `${at}.zoom.from`, 1, 3), to: number(s.zoom.to, `${at}.zoom.to`, 1, 3) }, pan: { from: point(s.pan.from, `${at}.pan.from`), to: point(s.pan.to, `${at}.pan.to`) } };
  });
  if (totalFrames / fps > 7200) fail('Total duration must not exceed two hours');
  const outputFrames = preserve ? totalFrames : totalFrames - transitionFrames;
  if (outputFrames < 1) fail('Transitions consume the whole timeline');
  return { width, height, fps, audio, output, segments, totalFrames, outputFrames, encoder, preserve };
}
function command(plan, output = plan.output) {
  const rate = plan.fps===30000/1001 ? '30000/1001' : String(plan.fps);
  const args = ['-hide_banner', '-loglevel', 'error', '-xerror', '-nostdin', '-n', '-filter_complex_threads', '1'];
  for (const s of plan.segments) {
    args.push('-protocol_whitelist', 'file,pipe');
    if (s.image) args.push('-f', 'image2', '-pattern_type', 'none', '-loop', '1', '-framerate', rate, '-i', s.image);
    else {
      if (s.end === 'loop') args.push('-stream_loop', '-1');
      args.push('-i', s.video);
    }
  }
  args.push('-protocol_whitelist', 'file,pipe', '-i', plan.audio);
  const filters = plan.segments.map((s, i) => {
    // Sub-pixel camera: perspective samples the moving crop with cubic interpolation. zoompan rounds to whole pixels, which made slow pushes judder.
    const u = s.frames === 1 ? '0' : `min(in/${s.frames - 1},1)`;
    const t = easeExpr(s.ease || 'linear', u);
    const lerp = (a, b) => `(${a}+(${b - a})*${t})`;
    const z = lerp(s.zoom.from, s.zoom.to), w = `(W/${z})`, h = `(H/${z})`;
    const x = `((W-${w})*${lerp(s.pan.from.x, s.pan.to.x)})`, y = `((H-${h})*${lerp(s.pan.from.y, s.pan.to.y)})`;
    const camera = s.zoom.from === 1 && s.zoom.to === 1 ? '' // zoom 1 has no room to pan: skip the transform
      : `perspective=x0='${x}':y0='${y}':x1='${x}+${w}':y1='${y}':x2='${x}':y2='${y}+${h}':x3='${x}+${w}':y3='${y}+${h}':interpolation=cubic:eval=frame,`;
    // Hold the source's final frame before downsampling can discard it.
    const timing = s.video ? `setpts=PTS-STARTPTS,${s.end === 'freeze' ? 'tpad=stop_mode=clone:stop=-1,' : ''}fps=${rate},` : '';
    return `[${i}:v:0]${timing}scale=${plan.width}:${plan.height}:force_original_aspect_ratio=increase,crop=${plan.width}:${plan.height}:(iw-ow)/2:(ih-oh)/2,setsar=1,${camera}trim=end_frame=${s.frames},setpts=PTS-STARTPTS[v${i}]`;
  });
  if (plan.segments.some(s => s.transitionFrames > 0)) {
    // Crossfade chain: each transition overlaps the tail of the accumulated stream with the head of the next segment.
    const chain = [];
    let acc = '[v0]', framesBefore = plan.segments[0].frames, spent = 0;
    for (let i = 1; i < plan.segments.length; i++) {
      const d = plan.segments[i].transitionFrames;
      const label = `x${i}`;
      if (d > 0) {
        const offset = (plan.preserve ? framesBefore : framesBefore - spent - d) / plan.fps;
        if (plan.preserve) {
          chain.push(`${acc}tpad=stop_mode=clone:stop=${d}[tail${i}]`);
          acc = `[tail${i}]`;
        }
        chain.push(`${acc}[v${i}]xfade=transition=fade:duration=${d / plan.fps}:offset=${offset}[${label}]`);
        spent += d;
      } else {
        // concat counts time in millionths of a second; xfade refuses to join that to a shot counted in frames.
        chain.push(`${acc}[v${i}]concat=n=2:v=1:a=0,settb=expr=1/(${rate}),setpts=N,fps=${rate}[${label}]`);
      }
      acc = `[${label}]`;
      framesBefore += plan.segments[i].frames;
    }
    filters.push(...chain, `${acc}format=yuv420p[v]`);
  } else {
    filters.push(`${plan.segments.map((_, i) => `[v${i}]`).join('')}concat=n=${plan.segments.length}:v=1:a=0,settb=expr=1/(${rate}),setpts=N[v]`);
  }
  const duration = (plan.outputFrames ?? plan.totalFrames) / plan.fps;
  const sound = plan.preserve ? 'asettb=1/sr,asetpts=N'
    : `atrim=duration=${duration},asetpts=PTS-STARTPTS,apad=whole_dur=${duration},atrim=duration=${duration}`;
  filters.push(`[${plan.segments.length}:a:0]${sound}[a]`);
  args.push('-filter_complex', filters.join(';'), '-map', '[v]', '-map', '[a]', '-map_metadata', '-1', '-c:v', plan.encoder || 'libx264', '-pix_fmt', 'yuv420p', '-r', rate, '-c:a', plan.preserve ? 'alac' : 'aac', '-movie_timescale','240000', '-movflags', '+faststart', output);
  return args;
}
function probePath(ffmpeg) {
  const name=process.platform==='win32'?'ffprobe.exe':'ffprobe',beside=path.join(path.dirname(ffmpeg),name);
  return fs.existsSync(beside)?beside:name;
}
function songNotice(plan, ffmpeg = 'ffmpeg') {
  // Count decoded samples on the same audio stream as the render. Container
  // duration can include other tracks, codec delay or padding.
  const unknown = 'Could not check the song length. Listen to the end of the cut.';
  const result = spawnSync(probePath(ffmpeg), [
    '-v', 'error', '-protocol_whitelist', 'file,pipe', '-select_streams', 'a:0',
    '-show_entries', 'frame=nb_samples:stream=sample_rate', '-of', 'compact=p=0:nk=0', plan.audio
  ], { encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0 || result.stderr.trim()) return unknown;
  const rate = Number(result.stdout.match(/^sample_rate=(\d+)/m)?.[1]);
  let samples = 0;
  for (const match of result.stdout.matchAll(/^nb_samples=(\d+)/gm)) samples += Number(match[1]);
  if (!rate || !samples) return unknown;

  const picture = plan.outputFrames / plan.fps;
  const song = samples / rate;
  const gap = Math.abs(song - picture);
  // Compare before formatting, allowing for floating-point noise at one frame.
  if (gap <= 1 / plan.fps + 1e-9) return null;
  const digits = gap < 0.1 ? 3 : 1;
  function clock(seconds) {
    const ticks = Math.round(seconds * 10 ** digits);
    const minute = 60 * 10 ** digits;
    const rest = ((ticks % minute) / 10 ** digits).toFixed(digits);
    return Math.floor(ticks / minute) + ':' + rest.padStart(3 + digits, '0');
  }
  const amount = gap.toFixed(digits);
  const lengths = 'The shots end at ' + clock(picture) + ', the song at ' + clock(song) + ': ';
  return lengths + (song > picture
    ? 'the last ' + amount + ' seconds of the song are not in this cut.'
    : 'this cut adds ' + amount + ' seconds of silence after the song.');
}
function verifyMovie(file,ffmpeg,frames,fps,width,height,silent=false){
  const probe=probePath(ffmpeg);
  const rate=fps===30000/1001?'30000/1001':String(fps);
  const r=spawnSync(process.platform==='win32'?'py':'python3',
    ['-B',path.join(__dirname,'movie_check.py'),file,probe,String(frames),rate,String(width),String(height),...(silent?['silent']:[])],
    {encoding:'utf8',windowsHide:true});
  if(r.error||r.status===3){
    const reason=r.error?.message||'ffprobe was not found';
    if(silent)return console.warn('Silent preview not checked: '+reason);
    fail('Cannot verify picture and song lengths; no output published: '+reason);
  }
  if(r.status!==0)fail('Movie verification failed: '+(r.stderr||r.signal));
}
function pcmHash(ffmpeg, file) {
  // Float64 only feeds the hash pipe, never the movie.
  const r = spawnSync(ffmpeg, ['-v', 'error', '-xerror', '-nostdin', '-protocol_whitelist', 'file,pipe',
    '-i', file, '-map', '0:a:0', '-c:a', 'pcm_f64le', '-f', 'hash', '-hash', 'sha256', 'pipe:1'],
    { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0 || !/^SHA256=[a-f0-9]{64}$/.test(r.stdout.trim())) fail('Could not verify lossless audio: ' + (r.error?.message || r.stderr));
  return r.stdout.trim();
}
function saveProblem(err, destination) {
  const folder = path.dirname(destination);
  const plain = {
    EEXIST: `A file with that name was made in the meantime, and it was kept: ${destination}. Choose another name.`,
    ENOENT: `The folder for the new file does not exist: ${folder}`,
    ENOTDIR: `The folder for the new file does not exist: ${folder}`,
    EPERM: `Windows does not let this program save in ${folder}. Choose another folder.`,
    EACCES: `Windows does not let this program save in ${folder}. Choose another folder.`,
    ENOSPC: `The disk is full, so nothing can be saved in ${folder}. Make some room, then try again.`,
  }[err.code];
  return Error(`${plain || 'The new file could not be saved.'} (${err.message})`);
}
function workFolder(destination, prefix) {
  try { return fs.mkdtempSync(path.join(path.dirname(destination), prefix)); }
  catch (err) { throw saveProblem(err, destination); }
}
function publish(tempFile, destination) {
  // A hard link appears whole or not at all, and never replaces an existing file.
  try { fs.linkSync(tempFile, destination); }
  catch (err) { throw saveProblem(err, destination); }
}
function loadManifest(filename) {
  if (/^(?:\\\\|\/\/)/.test(filename)) fail('Manifest must not be on a network path');
  const actual = fs.realpathSync(filename);
  approvedPath(actual, 'Manifest');
  return validate(JSON.parse(fs.readFileSync(actual, 'utf8')), actual);
}
function main(argv, { songAlreadyReported = false } = {}) {
  if (argv.length === 1 && ['--help', '-h'].includes(argv[0])) {
    console.log('Usage: node animator.js <manifest.json> [--dry-run] [--ffmpeg <executable>]');
    console.log('Set "timing":"preserve" to keep every frame through crossfades. Legacy overlap shortens the film.');
    console.log('Optional manifest encoder: libx264 (default) or h264_nvenc (requires supported NVIDIA hardware and FFmpeg).');
    return 0;
  }
  if (!argv.length || argv[0].startsWith('-')) fail('Provide a manifest JSON file; use --help for usage');
  const filename = argv[0];
  let dryRun = false, ffmpeg = 'ffmpeg';
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--dry-run' && !dryRun) dryRun = true;
    else if (argv[i] === '--ffmpeg' && i + 1 < argv.length && ffmpeg === 'ffmpeg') ffmpeg = argv[++i];
    else fail(`Unknown or incomplete option: ${argv[i]}`);
  }
  const plan = loadManifest(filename);
  const args = command(plan);
  if (dryRun) {
    const notice = songNotice(plan, ffmpeg);
    console.log(JSON.stringify({ mode: 'dry-run', durationSeconds: plan.outputFrames / plan.fps, totalFrames: plan.outputFrames, ffmpeg, ...(notice && { songNotice: notice }), note: 'Actual rendering substitutes a temporary output path and exclusively creates the requested output afterward.', args }, null, 2));
    return 0;
  }
  const tempDir = workFolder(plan.output, '.animator-');
  const tempFile = path.join(tempDir, 'render.mp4');
  try {
    const result = spawnSync(ffmpeg, command(plan, tempFile), { stdio: 'inherit', windowsHide: true });
    if (result.error) fail(`Could not start FFmpeg: ${result.error.message}`);
    if (result.status !== 0) fail(`FFmpeg failed (${result.signal || result.status})${plan.encoder === 'h264_nvenc' ? '; h264_nvenc encoding failed or is unavailable' : ''}; no output was published`);
    if (!fs.existsSync(tempFile) || fs.statSync(tempFile).size<32) fail('FFmpeg did not produce a video');
    if (plan.preserve && pcmHash(ffmpeg, plan.audio) !== pcmHash(ffmpeg, tempFile))
      fail('ALAC cannot preserve the master exactly; no output published');
    verifyMovie(tempFile,ffmpeg,plan.outputFrames,plan.fps,plan.width,plan.height);
    publish(tempFile, plan.output);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  if (!songAlreadyReported) {
    const notice = songNotice(plan, ffmpeg);
    if (notice) console.warn(notice);
  }
  console.log(`Created ${plan.output} (${plan.outputFrames} frames, ${plan.outputFrames / plan.fps} seconds)`);
  if (plan.outputFrames < plan.totalFrames) console.log(`Crossfades overlap the shots, so this is ${(plan.totalFrames - plan.outputFrames) / plan.fps} seconds shorter than the plan, and shots after a fade come earlier in the song. To stay on the beat, make the shot before each fade longer by the length of the fade.`);
  return 0;
}
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (err) { console.error(`Error: ${err.message}`); process.exitCode = 1; }
}
module.exports = { validate, command, loadManifest, publish, workFolder, main, verifyMovie, songNotice };
