'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseSrt, asAss } = require('../captions');

const root = path.resolve(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'animator-caption-test-'));
const app = path.join(root, 'captions.js');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
function run(program, args) { return spawnSync(program, args, { encoding: 'utf8', windowsHide: true }); }
const srt = '1\n00:00:00,200 --> 00:00:00,900\nTest line\n\n2\n00:00:01,000 --> 00:00:01,800\nSecond line\n';
test.before(() => {
  const p = run(ffmpeg, ['-v','error','-f','lavfi','-i','color=c=blue:s=320x180:r=10:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-c:a','aac','-pix_fmt','yuv420p','-shortest','-n',path.join(tmp,'input.mp4')]);
  assert.equal(p.status, 0, p.stderr);
  fs.writeFileSync(path.join(tmp,'lyrics.srt'), srt);
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
test('SRT timing is validated and ASS markup in lyrics is neutralized', () => {
  const cues = parseSrt(srt);
  assert.equal(cues.length, 2); assert.equal(cues[0].start, 200); assert.equal(cues[0].end, 900);
  assert.throws(() => parseSrt('1\n00:00:02,000 --> 00:00:01,000\nBad'), /Invalid timing/);
  assert.throws(() => parseSrt('1\n00:79:02,000 --> 00:80:03,000\nBad'), /Invalid SRT time/);
  const ass = asAss([{start: 0, end: 1000, text: '{\\pos(10,10)}hello\nworld'}]);
  assert.doesNotMatch(ass, /\{\\pos/); assert.match(ass, /hello\\Nworld/);
});
test('dry run sends nothing and does not produce a video', () => {
  const out = path.join(tmp,'dry.mp4');
  const p = run(process.execPath, [app,path.join(tmp,'input.mp4'),path.join(tmp,'lyrics.srt'),out,'--dry-run']);
  assert.equal(p.status, 0, p.stderr);
  const report = JSON.parse(p.stdout); assert.equal(report.cues, 2); assert.equal(report.apiCalls, 0);
  assert.equal(fs.existsSync(out), false);
});
test('FFmpeg can be named by a path from the folder the command is run in', () => {
  const found = path.isAbsolute(ffmpeg) ? ffmpeg : run('where.exe', [ffmpeg]).stdout.split(/\r?\n/)[0], output = path.join(tmp,'relative.mp4');
  const p = spawnSync(process.execPath, [app,path.join(tmp,'input.mp4'),path.join(tmp,'lyrics.srt'),output,'--ffmpeg','.\\' + path.basename(found)], { cwd: path.dirname(found), encoding: 'utf8', windowsHide: true });
  assert.equal(p.status, 0, p.stderr); assert.ok(fs.statSync(output).size > 0);
});
test('renders timed captions locally and preserves original files', () => {
  const input = path.join(tmp,'input.mp4'), lyrics = path.join(tmp,'lyrics.srt'), output = path.join(tmp,'captioned.mp4');
  const before = fs.readFileSync(input), beforeLyrics = fs.readFileSync(lyrics);
  const p = run(process.execPath, [app,input,lyrics,output,'--ffmpeg',ffmpeg]);
  assert.equal(p.status, 0, p.stderr); assert.ok(fs.statSync(output).size > 0);
  assert.deepEqual(fs.readFileSync(input), before); assert.deepEqual(fs.readFileSync(lyrics), beforeLyrics);
  function frame(file) {
    const frameResult = spawnSync(ffmpeg, ['-v','error','-ss','0.5','-i',file,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'], { windowsHide: true, maxBuffer: 1024 * 1024 });
    assert.equal(frameResult.status, 0, frameResult.stderr.toString());
    return frameResult.stdout;
  }
  assert.notDeepEqual(frame(output), frame(input), 'caption changes the visible frame');
  const original = fs.readFileSync(output);
  const again = run(process.execPath, [app,input,lyrics,output,'--ffmpeg',ffmpeg]);
  assert.notEqual(again.status, 0); assert.deepEqual(fs.readFileSync(output), original);
});
