#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const IMAGE_TYPES = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp']);
const VIDEO_TYPES = new Set(['.mp4', '.mov', '.mkv', '.webm']);
const AUDIO_TYPES = new Set(['.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus']);

function fail(message) { throw new Error(message); }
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
  object(manifest, 'manifest', ['width', 'height', 'fps', 'audio', 'output', 'segments', 'encoder'], ['width', 'height', 'fps', 'audio', 'output', 'segments']);
  const encoder = Object.hasOwn(manifest, 'encoder') ? manifest.encoder : 'libx264';
  if (!['libx264', 'h264_nvenc'].includes(encoder)) fail('encoder must be libx264 or h264_nvenc');
  const width = number(manifest.width, 'width', 16, 3840, true);
  const height = number(manifest.height, 'height', 16, 2160, true);
  if (width % 2 || height % 2) fail('width and height must be even');
  const fps = number(manifest.fps, 'fps', 1, 60, true);
  const base = path.dirname(manifestPath);
  const audio = localPath(manifest.audio, base, 'audio', true, AUDIO_TYPES);
  const output = localPath(manifest.output, base, 'output', false, new Set(['.mp4']));
  if (fs.existsSync(output)) fail(`Output already exists: ${output}`);
  if (!Array.isArray(manifest.segments) || !manifest.segments.length || manifest.segments.length > 200) fail('segments must contain 1 to 200 entries');
  let totalFrames = 0;
  const segments = manifest.segments.map((s, i) => {
    const at = `segments[${i}]`;
    object(s, at, ['image', 'video', 'duration', 'zoom', 'pan', 'end'], ['duration', 'zoom', 'pan']);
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
    return { ...(isImage ? { image: media } : { video: media, end: s.end }), frames, zoom: { from: number(s.zoom.from, `${at}.zoom.from`, 1, 3), to: number(s.zoom.to, `${at}.zoom.to`, 1, 3) }, pan: { from: point(s.pan.from, `${at}.pan.from`), to: point(s.pan.to, `${at}.pan.to`) } };
  });
  if (totalFrames / fps > 7200) fail('Total duration must not exceed two hours');
  return { width, height, fps, audio, output, segments, totalFrames, encoder };
}
function command(plan, output = plan.output) {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-filter_complex_threads', '1'];
  for (const s of plan.segments) {
    args.push('-protocol_whitelist', 'file,pipe');
    if (s.image) args.push('-loop', '1', '-framerate', String(plan.fps), '-i', s.image);
    else {
      if (s.end === 'loop') args.push('-stream_loop', '-1');
      args.push('-i', s.video);
    }
  }
  args.push('-protocol_whitelist', 'file,pipe', '-i', plan.audio);
  const filters = plan.segments.map((s, i) => {
    const t = s.frames === 1 ? '0' : `min(on/${s.frames - 1},1)`;
    const lerp = (a, b) => `(${a}+(${b - a})*${t})`;
    const z = lerp(s.zoom.from, s.zoom.to);
    const x = `(iw-iw/zoom)*${lerp(s.pan.from.x, s.pan.to.x)}`;
    const y = `(ih-ih/zoom)*${lerp(s.pan.from.y, s.pan.to.y)}`;
    const timing = s.video ? `setpts=PTS-STARTPTS,fps=${plan.fps},${s.end === 'freeze' ? `tpad=stop_mode=clone:stop_duration=${s.frames / plan.fps},` : ''}` : '';
    return `[${i}:v:0]${timing}scale=${plan.width}:${plan.height}:force_original_aspect_ratio=increase,crop=${plan.width}:${plan.height}:(iw-ow)/2:(ih-oh)/2,setsar=1,zoompan=z='${z}':x='${x}':y='${y}':d=1:s=${plan.width}x${plan.height}:fps=${plan.fps},trim=end_frame=${s.frames},setpts=PTS-STARTPTS[v${i}]`;
  });
  filters.push(`${plan.segments.map((_, i) => `[v${i}]`).join('')}concat=n=${plan.segments.length}:v=1:a=0[v]`);
  const duration = plan.totalFrames / plan.fps;
  filters.push(`[${plan.segments.length}:a:0]atrim=duration=${duration},asetpts=PTS-STARTPTS,apad=whole_dur=${duration},atrim=duration=${duration}[a]`);
  args.push('-filter_complex', filters.join(';'), '-map', '[v]', '-map', '[a]', '-map_metadata', '-1', '-c:v', plan.encoder || 'libx264', '-pix_fmt', 'yuv420p', '-r', String(plan.fps), '-c:a', 'aac', '-movflags', '+faststart', output);
  return args;
}
function publish(tempFile, destination) {
  // COPYFILE_EXCL creates the destination only if it does not already exist.
  fs.copyFileSync(tempFile, destination, fs.constants.COPYFILE_EXCL);
}
function loadManifest(filename) {
  if (/^(?:\\\\|\/\/)/.test(filename)) fail('Manifest must not be on a network path');
  const actual = fs.realpathSync(filename);
  approvedPath(actual, 'Manifest');
  return validate(JSON.parse(fs.readFileSync(actual, 'utf8')), actual);
}
function main(argv) {
  if (argv.length === 1 && ['--help', '-h'].includes(argv[0])) {
    console.log('Usage: node animator.js <manifest.json> [--dry-run] [--ffmpeg <executable>]');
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
    console.log(JSON.stringify({ mode: 'dry-run', durationSeconds: plan.totalFrames / plan.fps, totalFrames: plan.totalFrames, ffmpeg, note: 'Actual rendering substitutes a temporary output path and exclusively creates the requested output afterward.', args }, null, 2));
    return 0;
  }
  const tempDir = fs.mkdtempSync(path.join(path.dirname(plan.output), '.animator-'));
  const tempFile = path.join(tempDir, 'render.mp4');
  try {
    const result = spawnSync(ffmpeg, command(plan, tempFile), { stdio: 'inherit', windowsHide: true });
    if (result.error) fail(`Could not start FFmpeg: ${result.error.message}`);
    if (result.status !== 0) fail(`FFmpeg failed (${result.signal || result.status})${plan.encoder === 'h264_nvenc' ? '; h264_nvenc encoding failed or is unavailable' : ''}; no output was published`);
    if (!fs.existsSync(tempFile) || !fs.statSync(tempFile).size) fail('FFmpeg did not produce a video');
    try { publish(tempFile, plan.output); }
    catch (err) { fail(`Could not create output without overwriting: ${err.message}`); }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  console.log(`Created ${plan.output} (${plan.totalFrames} frames, ${plan.totalFrames / plan.fps} seconds)`);
  return 0;
}
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (err) { console.error(`Error: ${err.message}`); process.exitCode = 1; }
}
module.exports = { validate, command, loadManifest, publish, main };
