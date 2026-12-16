#!/usr/bin/env node
'use strict';

// Offline converter for the JSON wrapper written by shotlist-maker's cli.py.
const fs = require('node:fs');
const path = require('node:path');
const animator = require('./animator.js');

function fail(message) { throw new Error(message); }
function record(x, label) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) fail(`${label} must be an object`);
}
function safePath(value, base, label, exists = true) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) fail(`${label} must be a local path`);
  if (/^(?:\\\\|\/\/)/.test(value) || (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[a-z]:[\\/]/i.test(value))) fail(`${label} must be a local path, not a URL or network path`);
  const resolved = path.resolve(base, value);
  if (/onedrive/i.test(resolved)) fail(`${label} must not be in OneDrive`);
  let actual;
  try {
    actual = exists ? fs.realpathSync(resolved) : path.join(fs.realpathSync(path.dirname(resolved)), path.basename(resolved));
    if (exists && !fs.statSync(actual).isFile()) fail(`${label} must be a regular file`);
  } catch (err) { fail(`${label}: ${err.message}`); }
  if (/^(?:\\\\|\/\/)/.test(actual) || /onedrive/i.test(actual)) fail(`${label} resolves to a prohibited location`);
  return actual;
}
function time(value, label) {
  if (typeof value !== 'string') fail(`${label} must be in m:ss format`);
  const match = /^(\d+):([0-5]\d)$/.exec(value);
  if (!match) fail(`${label} must be in m:ss format with seconds 00–59`);
  const seconds = Number(match[1]) * 60 + Number(match[2]);
  if (!Number.isSafeInteger(seconds) || seconds > 7200) fail(`${label} exceeds the two-hour limit`);
  return seconds;
}
function jsonFile(file, label) {
  const actual = safePath(file, process.cwd(), label);
  try { return { actual, data: JSON.parse(fs.readFileSync(actual, 'utf8')) }; }
  catch (err) { fail(`${label}: ${err.message}`); }
}
function convert(exported, config, configPath, destination) {
  record(exported, 'Shot List Maker export');
  record(exported.shot_list, 'shot_list');
  record(config, 'mapping');
  const keys = ['width', 'height', 'fps', 'audio', 'output', 'images'];
  for (const key of Object.keys(config)) if (!keys.includes(key)) fail(`Unknown mapping field: ${key}`);
  for (const key of keys) if (!Object.hasOwn(config, key)) fail(`Missing mapping field: ${key}`);
  if (!Array.isArray(config.images) || !config.images.length) fail('mapping.images must be a nonempty array');
  const base = path.dirname(configPath);
  const images = new Map();
  for (const [i, entry] of config.images.entries()) {
    record(entry, `images[${i}]`);
    const image = Object.hasOwn(entry, 'image'), video = Object.hasOwn(entry, 'video');
    if (Object.keys(entry).some(k => !['shot', 'image', 'video', 'end'].includes(k)) || !Object.hasOwn(entry, 'shot') || image === video || (image && Object.hasOwn(entry,'end')) || (video && !['loop','freeze'].includes(entry.end))) fail(`images[${i}] must map a shot to an image OR a video with end: loop/freeze`);
    if (!Number.isSafeInteger(entry.shot) || entry.shot < 1) fail(`images[${i}].shot must be a positive integer`);
    if (images.has(entry.shot)) fail(`Duplicate mapping for shot ${entry.shot}`);
    images.set(entry.shot, image ? {image:safePath(entry.image, base, `image for shot ${entry.shot}`)} : {video:safePath(entry.video, base, `video for shot ${entry.shot}`),end:entry.end});
  }
  const sections = exported.shot_list.sections;
  if (!Array.isArray(sections) || !sections.length) fail('shot_list.sections must be a nonempty array');
  let previousEnd = 0;
  const segments = [], used = new Set();
  for (const [i, section] of sections.entries()) {
    const label = `sections[${i}]`;
    record(section, label);
    const start = time(section.start, `${label}.start`), end = time(section.end, `${label}.end`);
    if (start !== previousEnd || end <= start) fail(`${label} has an invalid, gapped, or overlapping boundary`);
    if (!Array.isArray(section.shots) || !section.shots.length) fail(`${label}.shots must be a nonempty array`);
    for (const [j, shot] of section.shots.entries()) {
      const at = `${label}.shots[${j}]`;
      record(shot, at);
      if (!Number.isSafeInteger(shot.shot) || shot.shot < 1) fail(`${at}.shot must be a positive integer`);
      if (used.has(shot.shot)) fail(`Duplicate shot number ${shot.shot}`);
      used.add(shot.shot);
      if (!['still', 'still_with_moves', 'title_card', 'hero_motion', 'lip_sync'].includes(shot.kind)) fail(`Shot ${shot.shot}: unsupported kind ${JSON.stringify(shot.kind)}`);
      const shotStart = time(shot.start, `${at}.start`), shotEnd = time(shot.end, `${at}.end`);
      if (shotStart !== previousEnd || shotEnd <= shotStart || shotEnd > end) fail(`Shot ${shot.shot} has an invalid, gapped, overlapping, or out-of-section boundary`);
      if (!images.has(shot.shot)) fail(`Missing approved image mapping for shot ${shot.shot}`);
      const selected = images.get(shot.shot);
      if (['hero_motion','lip_sync'].includes(shot.kind) && !selected.video) fail(`Shot ${shot.shot} requires a supplied video; this adapter does not generate motion or lip sync`);
      segments.push({ ...selected, duration: shotEnd - shotStart, zoom: { from: 1, to: 1 }, pan: { from: { x: 0.5, y: 0.5 }, to: { x: 0.5, y: 0.5 } } });
      previousEnd = shotEnd;
    }
    if (previousEnd !== end) fail(`${label} shots do not fill the section`);
  }
  for (const shot of images.keys()) if (!used.has(shot)) fail(`Mapping references unknown shot ${shot}`);
  const audio = safePath(config.audio, base, 'audio');
  const output = safePath(config.output, base, 'video output', false);
  const manifest = { width: config.width, height: config.height, fps: config.fps, audio, output, segments };
  // Reuse the animator's own constraints, including media extensions and output existence.
  animator.validate(manifest, destination);
  return manifest;
}
function main(args) {
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) {
    console.log('Usage: node shotlist-offline-adapter.js <shot-list.json> <mapping.json> <new-manifest.json>');
    return;
  }
  if (args.length !== 3) fail('Provide shot-list JSON, mapping JSON, and a new manifest path; use --help for usage');
  const source = jsonFile(args[0], 'shot list');
  const mapping = jsonFile(args[1], 'mapping');
  const destination = safePath(args[2], process.cwd(), 'manifest destination', false);
  if (path.extname(destination).toLowerCase() !== '.json') fail('Manifest destination must end in .json');
  const manifest = convert(source.data, mapping.data, mapping.actual, destination);
  // Exclusive creation prevents replacement even if a destination appears after validation.
  fs.writeFileSync(destination, JSON.stringify(manifest, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  console.log(`Created ${destination}: ${manifest.segments.length} segments, ${manifest.segments.reduce((n, s) => n + s.duration, 0)} seconds`);
}
if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (err) { console.error(`Error: ${err.message}`); process.exitCode = 1; }
}
module.exports = { convert, main };
