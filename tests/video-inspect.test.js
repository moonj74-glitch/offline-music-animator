'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const inspector = require('../video-inspect.js');
const project = path.resolve(__dirname, '..');
const cli = path.join(project, 'video-inspect.js');

function scratch(t) {
  const base = process.platform === 'win32' ? 'C:\\Users\\jason' : require('node:os').tmpdir();
  const dir = fs.mkdtempSync(path.join(base, '.video-inspect-synthetic-'));
  t.after(() => {
    // Remove only the fresh synthetic fixture directory created by this test.
    assert.equal(path.dirname(dir), base);
    assert.match(path.basename(dir), /^\.video-inspect-synthetic-/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}
function synthetic(dir) {
  const file = path.join(dir, 'two colors.mp4');
  const result = cp.spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=160x90:r=10:d=2', '-f', 'lavfi', '-i', 'color=c=blue:s=160x90:r=10:d=2', '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-c:v', 'mpeg4', '-y', file], { shell: false, windowsHide: true, timeout: 30000, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || String(result.error));
  return file;
}
function run(args) { return cp.spawnSync(process.execPath, [cli, ...args], { cwd: project, encoding: 'utf8', shell: false, windowsHide: true, timeout: 140000 }); }

test('parser accepts only one explicit video and report, with preview by default', () => {
  assert.deepEqual(inspector.parse(['--video', 'v.mp4', '--report', 'out.json']), { run: false, video: 'v.mp4', report: 'out.json' });
  for (const args of [[], ['--video', 'v', '--report', 'r', '--video', 'other'], ['--video', 'v', '--report', 'r', '--run', '--run'], ['--video', 'v', '--report', 'r', '--api']]) assert.throws(() => inspector.parse(args), /Usage/);
});
test('a later scan reports absolute cut times and refuses starts beyond the video', t => {
  const dir = scratch(t), video = synthetic(dir), report = path.join(dir, 'later.json');
  const result = run(['--video', video, '--report', report, '--start', '1', '--run']);
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(fs.readFileSync(report, 'utf8'));
  assert.equal(data.scan.start_seconds, 1);
  assert.ok(data.scan.cuts.some(c => Math.abs(c.seconds - 2) <= 0.5), JSON.stringify(data.scan));
  assert.equal(data.scan.truncated, true);
  const bad = run(['--video', video, '--report', path.join(dir, 'bad.json'), '--start', '9', '--run']);
  assert.notEqual(bad.status, 0);
});
test('preview leaves video untouched and creates no report; run finds a synthetic cut', t => {
  const dir = scratch(t), video = synthetic(dir), report = path.join(dir, 'report.json');
  const before = fs.readFileSync(video);
  const preview = run(['--video', video, '--report', report]);
  assert.equal(preview.status, 0, preview.stderr); assert.equal(JSON.parse(preview.stdout).mode, 'preview');
  assert.equal(fs.existsSync(report), false); assert.deepEqual(fs.readFileSync(video), before);
  const result = run(['--video', video, '--report', report, '--run']);
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(fs.readFileSync(report, 'utf8'));
  assert.equal(data.source.video.width, 160); assert.equal(data.source.video.height, 90);
  assert.ok(Math.abs(data.source.duration_seconds - 4) < 0.1); assert.equal(data.scan.truncated, false);
  assert.ok(data.scan.cuts.some(c => Math.abs(c.seconds - 2) <= 0.5), JSON.stringify(data.scan));
  assert.equal(data.scan.segments[0].start, '00:00:00.000');
  assert.equal(data.scan.segments.at(-1).end, '00:00:04.000');
  assert.deepEqual(fs.readFileSync(video), before);
  const old = fs.readFileSync(report); const again = run(['--video', video, '--report', report, '--run']);
  assert.notEqual(again.status, 0); assert.deepEqual(fs.readFileSync(report), old);
});
test('rejects unsafe paths, pre-existing report, invalid media, and non-video containers', t => {
  const dir = scratch(t), video = synthetic(dir), output = path.join(dir, 'new.json');
  for (const bad of ['https://example.invalid/file.mp4', '\\\\server\\share\\file.mp4', 'C:\\Users\\jason\\OneDrive\\file.mp4', path.join(dir, 'file.mp4:stream')]) assert.throws(() => inspector.validate(bad, output));
  for (const bad of ['https://example.invalid/report.json', '\\\\server\\share\\report.json', 'C:\\Users\\jason\\OneDrive\\report.json', path.join(dir, 'out.json:stream'), path.join(dir, 'bad.txt')]) assert.throws(() => inspector.validate(video, bad));
  assert.throws(() => inspector.validate(video, video));
  const notVideo = path.join(dir, 'fake.mp4'); fs.writeFileSync(notVideo, '#EXTM3U\nhttps://example.invalid/media.mp4\n');
  const badResult = run(['--video', notVideo, '--report', output, '--run']);
  assert.notEqual(badResult.status, 0); assert.equal(fs.existsSync(output), false);
  if (process.platform === 'win32') {
    const alias = path.join(dir, 'alias'); fs.symlinkSync('C:\\', alias, 'junction');
    assert.throws(() => inspector.validate(video, path.join(alias, 'bad.json')), /inside C:/);
  }
});
test('child launches are bounded, isolated from secret environment variables, and fail closed', t => {
  const dir = scratch(t), video = path.join(dir, 'input.mp4'), report = path.join(dir, 'report.json');
  fs.writeFileSync(video, 'synthetic placeholder');
  const original = cp.spawnSync; const originalSecret = process.env.VIDEO_INSPECT_TEST_SECRET;
  process.env.VIDEO_INSPECT_TEST_SECRET = 'do-not-pass-to-child';
  delete require.cache[require.resolve('../video-inspect.js')];
  const calls = [];
  cp.spawnSync = (command, args, options) => { calls.push({ command, args, options }); return { error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) }; };
  t.after(() => { cp.spawnSync = original; delete require.cache[require.resolve('../video-inspect.js')]; if (originalSecret === undefined) delete process.env.VIDEO_INSPECT_TEST_SECRET; else process.env.VIDEO_INSPECT_TEST_SECRET = originalSecret; });
  const isolated = require('../video-inspect.js');
  assert.equal(isolated.execute({ video, report }).mode, 'preview'); assert.equal(calls.length, 0);
  assert.throws(() => isolated.execute({ video, report, run: true }), /time\/output limit/);
  assert.equal(fs.existsSync(report), false); assert.equal(calls.length, 1);
  const { args, options } = calls[0];
  assert.equal(options.shell, false); assert.equal(options.windowsHide, true); assert.equal(options.timeout, 60000); assert.equal(options.maxBuffer, 1048576);
  assert.equal(options.env.VIDEO_INSPECT_TEST_SECRET, undefined);
  assert.equal(args[args.indexOf('-protocol_whitelist') + 1], 'file');
  assert.ok(args.includes('-format_whitelist'));
});

test('long synthetic video is capped at two minutes and marked truncated', t => {
  const dir = scratch(t), video = path.join(dir, 'long.mp4'), report = path.join(dir, 'long-report.json');
  const created = cp.spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=1:d=123', '-c:v', 'mpeg4', '-y', video], { shell: false, windowsHide: true, timeout: 30000, encoding: 'utf8' });
  assert.equal(created.status, 0, created.stderr || String(created.error));
  const result = run(['--video', video, '--report', report, '--run']);
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(fs.readFileSync(report, 'utf8'));
  assert.equal(data.scan.truncated, true); assert.equal(data.scan.end_seconds, 120);
  assert.equal(data.scan.segments.at(-1).end, '00:02:00.000');
});

test('rejects paths that resolve into OneDrive or UNC locations', t => {
  const dir = scratch(t), video = path.join(dir, 'input.mp4'), report = path.join(dir, 'out.json');
  fs.writeFileSync(video, 'synthetic placeholder');
  const real = fs.realpathSync.native;
  t.after(() => { fs.realpathSync.native = real; });
  for (const resolved of ['C:\\Users\\jason\\OneDrive\\input.mp4', '\\\\server\\share\\input.mp4']) {
    fs.realpathSync.native = p => p === video ? resolved : real(p);
    assert.throws(() => inspector.validate(video, report));
  }
  fs.realpathSync.native = p => p === dir ? 'C:\\Users\\jason\\OneDrive\\folder' : real(p);
  assert.throws(() => inspector.validate(video, report));
});

test('scan limits input duration before decoding, and scan failures write no report', t => {
  const dir = scratch(t), video = path.join(dir, 'input.mp4'), report = path.join(dir, 'out.json');
  fs.writeFileSync(video, 'synthetic placeholder');
  const original = cp.spawnSync, calls = [];
  delete require.cache[require.resolve('../video-inspect.js')];
  cp.spawnSync = (command, args, options) => {
    calls.push({ command, args, options });
    if (calls.length === 1) return { status: 0, stdout: JSON.stringify({ format: { duration: '300', format_name: 'mov' }, streams: [{ codec_type: 'video', width: 100, height: 100 }] }) };
    return { error: Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' }) };
  };
  t.after(() => { cp.spawnSync = original; delete require.cache[require.resolve('../video-inspect.js')]; });
  const isolated = require('../video-inspect.js');
  assert.throws(() => isolated.execute({ video, report, run: true }), /time\/output limit/);
  assert.equal(calls.length, 2); assert.equal(calls[1].args[calls[1].args.indexOf('-t') + 1], '120');
  assert.ok(calls[1].args.indexOf('-t') < calls[1].args.indexOf('-i'));
  assert.equal(calls[1].options.timeout, 60000); assert.equal(calls[1].options.windowsHide, true);
  assert.equal(fs.existsSync(report), false);
});
