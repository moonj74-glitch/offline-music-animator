'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { convert } = require('./shotlist-offline-adapter.js');
const animator = require('./animator.js');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'animator-adapter-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries:5, retryDelay:200 }));
  for (const name of ['one.png', 'two.jpg', 'audio.wav', 'mouth.mp4']) fs.writeFileSync(path.join(dir, name), 'synthetic test bytes');
  const shot = (n, start, end, kind) => ({ shot: n, start, end, kind, framing: '', description: '', lyric_line: '', image_prompt: '', end_frame_prompt: '', motion_prompt: '', notes: '' });
  const input = { meta: { duration_text: '0:06' }, warnings: [], shot_list: { song_title: 'Synthetic', concept: '', visual_style: '', palette: [], timing_basis: '', characters: [], locations: [], sections: [
    { section: 'A', start: '0:00', end: '0:02', lyrics: '', shots: [shot(1, '0:00', '0:02', 'still_with_moves')] },
    { section: 'B', start: '0:02', end: '0:06', lyrics: '', shots: [shot(2, '0:02', '0:06', 'title_card')] }
  ], production_notes: [], risk_flags: [] } };
  const mapping = { width: 640, height: 360, fps: 30, audio: 'audio.wav', output: 'video.mp4', images: [{ shot: 1, image: 'one.png' }, { shot: 2, image: 'two.jpg' }] };
  const mappingPath = path.join(dir, 'mapping.json'), sourcePath = path.join(dir, 'source.json'), destination = path.join(dir, 'manifest.json');
  const run = () => convert(input, mapping, mappingPath, destination);
  return { dir, input, mapping, mappingPath, sourcePath, destination, run };
}
test('wrapped export converts in order and passes the animator validator', t => {
  const f = fixture(t), manifest = f.run();
  assert.deepEqual(manifest.segments.map(s => s.duration), [2, 4]);
  assert.deepEqual(manifest.segments.map(s => path.basename(s.image)), ['one.png', 'two.jpg']);
  assert.deepEqual(manifest.segments[0].zoom, { from: 1, to: 1 });
  assert.equal(animator.validate(manifest, f.destination).totalFrames, 180);
});
test('missing, duplicate, unknown and invalid image mappings fail', t => {
  const f = fixture(t);
  f.mapping.images.pop(); assert.throws(f.run, /Missing approved image/);
  f.mapping.images.push({ shot: 1, image: 'one.png' }); assert.throws(f.run, /Duplicate mapping/);
  f.mapping.images[1] = { shot: 3, image: 'two.jpg' }; assert.throws(f.run, /Missing approved image/);
  f.mapping.images.push({ shot: 2, image: 'two.jpg' }); assert.throws(f.run, /unknown shot/);
  f.mapping.images[0].image = 'missing.png'; assert.throws(f.run, /image for shot 1/);
  f.mapping.images[0].image = 'https://example.invalid/image.png'; assert.throws(f.run, /local path/);
  f.mapping.images[0].image = 'C:\\Users\\jason\\OneDrive\\one.png'; assert.throws(f.run, /OneDrive/);
});
test('timeline and section boundaries reject invalid, missing, gapped, and overlapping shots', t => {
  const f = fixture(t), sections = f.input.shot_list.sections, a = sections[0].shots[0], b = sections[1].shots[0];
  a.start = '0:01'; assert.throws(f.run, /boundary/); a.start = '0:00';
  a.end = '0:00'; assert.throws(f.run, /boundary/); a.end = '0:00.5'; assert.throws(f.run, /m:ss/); a.end = '0:60'; assert.throws(f.run, /m:ss/); a.end = '0:02';
  b.start = '0:03'; assert.throws(f.run, /boundary/); b.start = '0:01'; assert.throws(f.run, /boundary/); b.start = '0:02';
  sections[1].start = '0:03'; assert.throws(f.run, /boundary/); sections[1].start = '0:02';
  b.end = '0:05'; assert.throws(f.run, /fill the section/); b.end = '0:07'; assert.throws(f.run, /boundary/); b.end = '0:06';
  b.shot = 1; assert.throws(f.run, /Duplicate shot/);
});
test('unsupported shot types and invalid animator parameters fail', t => {
  const f = fixture(t), shot = f.input.shot_list.sections[1].shots[0];
  for (const kind of ['hero_motion', 'lip_sync']) { shot.kind = kind; assert.throws(f.run, /requires a supplied video/); }
  shot.kind = 'unknown'; assert.throws(f.run, /unsupported kind/);
  shot.kind = 'still'; f.mapping.fps = 0; assert.throws(f.run, /fps/); f.mapping.fps = 30;
  fs.writeFileSync(path.join(f.dir, 'video.mp4'), 'existing'); assert.throws(f.run, /Output already exists/);
});
test('uses explicitly approved video for motion or lip-sync shots', t => {
  const f = fixture(t);
  f.input.shot_list.sections[1].shots[0].kind = 'lip_sync';
  f.mapping.images[1] = {shot:2, video:'mouth.mp4', end:'freeze'};
  const converted = f.run();
  assert.equal(path.basename(converted.segments[1].video), 'mouth.mp4');
  assert.equal(converted.segments[1].end, 'freeze');
  assert.equal(animator.validate(converted, f.destination).totalFrames, 180);
  f.mapping.images[1].end = 'guess'; assert.throws(f.run, /loop\/freeze/);
});
test('CLI creates an animator-compatible manifest exclusively and preserves inputs', t => {
  const f = fixture(t);
  const source = JSON.stringify(f.input), mapping = JSON.stringify(f.mapping);
  fs.writeFileSync(f.sourcePath, source); fs.writeFileSync(f.mappingPath, mapping);
  const adapter = path.join(__dirname, 'shotlist-offline-adapter.js');
  const invoke = dest => spawnSync(process.execPath, [adapter, f.sourcePath, f.mappingPath, dest], { encoding: 'utf8', cwd: f.dir, windowsHide: true });
  const first = invoke(f.destination); assert.equal(first.status, 0, first.stderr);
  const saved = fs.readFileSync(f.destination, 'utf8');
  const dry = spawnSync(process.execPath, [path.join(__dirname, 'animator.js'), f.destination, '--dry-run'], { encoding: 'utf8', windowsHide: true });
  assert.equal(dry.status, 0, dry.stderr); assert.equal(JSON.parse(dry.stdout).durationSeconds, 6);
  const second = invoke(f.destination); assert.notEqual(second.status, 0); assert.equal(fs.readFileSync(f.destination, 'utf8'), saved);
  const sameAsInput = invoke(f.sourcePath); assert.notEqual(sameAsInput.status, 0);
  assert.equal(fs.readFileSync(f.sourcePath, 'utf8'), source); assert.equal(fs.readFileSync(f.mappingPath, 'utf8'), mapping);
  f.mapping.images.pop(); fs.writeFileSync(f.mappingPath, JSON.stringify(f.mapping));
  const incomplete = path.join(f.dir, 'incomplete.json'); assert.notEqual(invoke(incomplete).status, 0); assert.equal(fs.existsSync(incomplete), false);
});
