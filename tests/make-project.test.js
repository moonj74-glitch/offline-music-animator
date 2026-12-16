'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'animator-project-test-'));
const app = path.join(root, 'make-project.js');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const ffprobe = process.env.FFPROBE || 'ffprobe';
function run(program, args) { return spawnSync(program, args, { encoding:'utf8', windowsHide:true }); }
function image(name, value) {
  const b = Buffer.alloc(54 + 64 * 64 * 3);
  b.write('BM'); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14);
  b.writeInt32LE(64, 18); b.writeInt32LE(64, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28);
  b.fill(value, 54); fs.writeFileSync(path.join(temp, name), b);
}
test.before(() => {
  image('one.bmp', 20); image('two.bmp', 190);
  const p = run(ffmpeg, ['-v','error','-f','lavfi','-i','sine=frequency=440:duration=2.1','-n',path.join(temp,'song.wav')]);
  assert.equal(p.status, 0, p.stderr);
});
test.after(() => fs.rmSync(temp, {recursive:true, force:true, maxRetries:5, retryDelay:200}));
function args() { return [app,'--audio',path.join(temp,'song.wav'),'--image',path.join(temp,'one.bmp'),'--image',path.join(temp,'two.bmp'),'--output',path.join(temp,'video.mp4'),'--manifest',path.join(temp,'plan.json'),'--width','64','--height','64','--fps','10','--ffprobe',ffprobe]; }
test('previews a no-cost timing plan without creating files', () => {
  const p = run(process.execPath, [...args(), '--dry-run']);
  assert.equal(p.status, 0, p.stderr);
  const result = JSON.parse(p.stdout);
  assert.equal(result.images, 2); assert.equal(result.apiCalls, 0);
  assert.ok(result.videoSeconds >= result.songSeconds);
  assert.ok(result.videoSeconds - result.songSeconds < 0.101);
  assert.equal(fs.existsSync(path.join(temp,'plan.json')), false);
});
test('makes a plan from only approved paths and refuses overwrite', () => {
  const song = fs.readFileSync(path.join(temp,'song.wav'));
  const p = run(process.execPath, args()); assert.equal(p.status, 0, p.stderr);
  const plan = JSON.parse(fs.readFileSync(path.join(temp,'plan.json'),'utf8'));
  assert.equal(plan.segments.length, 2);
  assert.ok(Math.abs(plan.segments.reduce((s, v) => s + v.duration, 0) - 2.1) < 0.001);
  assert.equal(plan.segments[0].image, path.join(temp,'one.bmp'));
  assert.deepEqual(fs.readFileSync(path.join(temp,'song.wav')), song);
  const saved = fs.readFileSync(path.join(temp,'plan.json'));
  const again = run(process.execPath, args()); assert.notEqual(again.status, 0);
  assert.deepEqual(fs.readFileSync(path.join(temp,'plan.json')), saved);
  assert.equal(fs.existsSync(path.join(temp,'video.mp4')), false);
});
test('rejects a missing image before creating a plan', () => {
  const a = args(); a[a.indexOf('--manifest') + 1] = path.join(temp,'missing-plan.json');
  a[a.indexOf('--image') + 1] = path.join(temp,'missing.bmp');
  const p = run(process.execPath, a); assert.notEqual(p.status, 0);
  assert.equal(fs.existsSync(path.join(temp,'missing-plan.json')), false);
});
test('explicit GPU encoder option is stored in a new plan', () => {
  const a = args();
  a[a.indexOf('--manifest') + 1] = path.join(temp,'gpu-plan.json');
  a[a.indexOf('--output') + 1] = path.join(temp,'gpu-video.mp4');
  const p = run(process.execPath, [...a, '--encoder', 'h264_nvenc']);
  assert.equal(p.status, 0, p.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(temp,'gpu-plan.json'),'utf8')).encoder, 'h264_nvenc');
});
