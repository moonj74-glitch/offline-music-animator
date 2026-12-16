#!/usr/bin/env node
'use strict';

// Turn explicitly supplied images and an audio file into a reviewable edit plan.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { validate } = require('./animator');

function main(args) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    console.log('Usage: node make-project.js --audio SONG --image IMAGE [--image IMAGE ...] --output VIDEO.mp4 --manifest PLAN.json [--width 1920 --height 1080 --fps 30] [--encoder libx264|h264_nvenc] [--dry-run]');
    return 0;
  }
  const options = { images: [], width: 1920, height: 1080, fps: 30, ffprobe: 'ffprobe', dryRun: false };
  const names = new Set(['audio','output','manifest','width','height','fps','ffprobe','encoder']);
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dry-run' && !options.dryRun) { options.dryRun = true; continue; }
    if (args[i] === '--image' && i + 1 < args.length) { options.images.push(args[++i]); continue; }
    const key = args[i].startsWith('--') ? args[i].slice(2) : '';
    if (!names.has(key) || seen.has(key) || i + 1 >= args.length || args[i + 1].startsWith('--')) throw Error(`Unknown, repeated, or incomplete option: ${args[i]}`);
    seen.add(key); options[key] = args[++i];
  }
  if (!options.audio || !options.output || !options.manifest || !options.images.length) throw Error('Supply one song, one or more images, a new output path, and a new manifest path.');
  for (const key of ['width','height','fps']) options[key] = Number(options[key]);
  const manifest = path.resolve(options.manifest);
  if (/onedrive/i.test(manifest) || /^(?:\\\\|\/\/)/.test(manifest) || path.extname(manifest).toLowerCase() !== '.json') throw Error('Manifest must be a local JSON file outside OneDrive.');
  const parent = fs.realpathSync(path.dirname(manifest));
  if (/onedrive/i.test(parent) || /^(?:\\\\|\/\/)/.test(parent)) throw Error('Manifest parent resolves to a prohibited location.');
  if (fs.existsSync(manifest)) throw Error('Manifest already exists; choose a new name.');
  // Validate paths and dimensions before asking FFprobe to read anything.
  const initial = { width: options.width, height: options.height, fps: options.fps,
    audio: path.resolve(options.audio), output: path.resolve(options.output),
    segments: options.images.map(image => ({ image: path.resolve(image), duration: 1,
      zoom: { from: 1.03, to: 1.12 }, pan: { from: {x: 0.5, y: 0.5}, to: {x: 0.5, y: 0.5} } })) };
  if (options.encoder) initial.encoder = options.encoder;
  validate(initial, manifest);
  const probe = spawnSync(options.ffprobe, ['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration','-of','json', initial.audio], { encoding: 'utf8', windowsHide: true });
  if (probe.error || probe.status !== 0) throw Error(`Could not read song duration with FFprobe: ${probe.error?.message || probe.stderr.trim()}`);
  let duration;
  try { duration = Number(JSON.parse(probe.stdout).format.duration); } catch { throw Error('FFprobe returned an unreadable duration.'); }
  if (!Number.isFinite(duration) || duration <= 0 || duration > 7200) throw Error('Song duration is unavailable or longer than two hours.');
  const frames = Math.ceil(duration * options.fps - 1e-8);
  if (frames < initial.segments.length) throw Error('Song is too short for the number of images.');
  const base = Math.floor(frames / initial.segments.length), extra = frames % initial.segments.length;
  initial.segments.forEach((segment, index) => {
    segment.duration = (base + (index < extra ? 1 : 0)) / options.fps;
    if (index % 2) segment.zoom = { from: 1.12, to: 1.03 };
  });
  const plan = validate(initial, manifest);
  const json = JSON.stringify(initial, null, 2) + '\n';
  if (!options.dryRun) fs.writeFileSync(manifest, json, { encoding: 'utf8', flag: 'wx' });
  console.log(JSON.stringify({ mode: options.dryRun ? 'dry-run' : 'created', manifest, output: plan.output, songSeconds: duration, videoSeconds: plan.totalFrames / plan.fps, images: plan.segments.length, apiCalls: 0, note: 'Images are evenly timed for a first draft; review the plan before rendering.' }, null, 2));
  return 0;
}
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(`Error: ${error.message}`); process.exitCode = 1; }
}
module.exports = { main };
