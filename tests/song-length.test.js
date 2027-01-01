'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, windowsHide: true });
  assert.equal(r.status, 0, String(r.error || r.stderr));
  return r;
}
function fixture(seconds) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'song-length-'));
  const ff = (...args) => run('ffmpeg', ['-v', 'error', '-nostdin', ...args], dir).stdout;
  ff('-f', 'lavfi', '-i', 'color=blue:s=64x64', '-frames:v', '1', 'S01.png');
  ff('-f', 'lavfi', '-i', 'sine=f=443:r=48000:d=' + seconds, 'tone.wav');
  const cli = (file, ...args) => {
    const r = run(process.execPath, [path.resolve(__dirname, '..', file), ...args], dir);
    return String(r.stdout) + String(r.stderr);
  };
  return { dir, ff, cli };
}

for (const [name, seconds, notice] of [
  ['shots shorter', 1.4, 'The shots end at 0:01.0, the song at 0:01.4: the last 0.4 seconds of the song are not in this cut.'],
  ['shots longer', 0.6, 'The shots end at 0:01.0, the song at 0:00.6: this cut adds 0.4 seconds of silence after the song.'],
  ['equal', 1, null],
  ['song longer by exactly one frame', 1.04, null],
  ['song shorter by half a frame', 0.98, null],
]) {
  test('rough cut console and report: ' + name, () => {
    const { dir, cli } = fixture(seconds);
    const shot = { shot: 1, start: '0:00', end: '0:01', kind: 'still', framing: '', description: '',
      lyric_line: '', image_prompt: '', end_frame_prompt: '', motion_prompt: '', notes: '' };
    const section = { name: 'Verse', start: shot.start, end: shot.end, shots: [shot] };
    fs.writeFileSync(path.join(dir, 'list.json'), JSON.stringify({ meta: {}, warnings: [], shot_list: { sections: [section] } }));
    const log = cli('rough-cut.js', '--shotlist', 'list.json', '--media', '.', '--audio', 'tone.wav',
      '--output', 'cut.mp4', '--size', '64x64', '--fps', '25');
    const report = fs.readFileSync(path.join(dir, 'cut - report.txt'), 'utf8');
    assert.ok(fs.statSync(path.join(dir, 'cut.mp4')).size > 32);
    const notices = s => s.split(/\r?\n/).filter(line => /The shots end|could not check/i.test(line));
    const expected = notice ? [notice] : [];
    assert.deepEqual([notices(log), notices(report)], [expected, expected], log + report);
  });
}

function render(seconds, preserve = true, floating = false) {
  const { dir, ff } = fixture(seconds);
  if (floating) ff('-f', 'lavfi', '-i', 'aevalsrc=0.2*sin(2*PI*443*t):s=48000:d=1',
    '-c:a', 'pcm_f32le', 'float.wav');
  const center = { x: 0.5, y: 0.5 };
  const segment = { image: 'S01.png', duration: 1, zoom: { from: 1, to: 1 }, pan: { from: center, to: center } };
  fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify({ width: 64, height: 64, fps: 25,
    ...(preserve && { timing: 'preserve' }), audio: floating ? 'float.wav' : 'tone.wav',
    output: 'cut.mp4', segments: [segment] }));
  const result = spawnSync(process.execPath, [path.resolve(__dirname, '../animator.js'), 'plan.json'],
    { cwd: dir, encoding: 'utf8', windowsHide: true });
  assert.ifError(result.error);
  const log = result.stdout + result.stderr;
  const exists = fs.existsSync(path.join(dir, 'cut.mp4'));
  if (result.status !== 0) return { status: result.status, log, exists };
  const pcm = file => ff('-i', file, '-map', '0:a:0', '-f', 's16le', '-');
  const codec = run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries',
    'stream=codec_name', '-of', 'csv=p=0', 'cut.mp4'], dir).stdout.toString().trim();
  return { status: 0, log, exists, codec, source: pcm('tone.wav'), output: pcm('cut.mp4') };
}
for (const seconds of [1.4, 0.6]) {
  test('preserve refuses to ' + (seconds > 1 ? 'trim' : 'pad') + ' the master', () => {
    const r = render(seconds);
    assert.notEqual(r.status, 0);
    assert.match(r.log, /Sound length differs from picture clock/);
    assert.equal(r.exists, false);
  });
}
test('preserve: matched ALAC retains every source sample', () => {
  const r = render(1);
  assert.equal(r.status, 0, r.log);
  assert.equal(r.codec, 'alac');
  assert.equal(r.output.length, 48000 * 2);
  assert.ok(r.output.equals(r.source));
});
test('preserve: refuse lossy ALAC conversion instead of falling back to floating PCM', () => {
  const r = render(1, true, true);
  assert.notEqual(r.status, 0);
  assert.match(r.log, /ALAC cannot preserve the master exactly/);
  assert.equal(r.exists, false);
});
test('standalone animator console warns just over one frame', () => {
  const r = render(1.041, false);
  assert.equal(r.status, 0, r.log);
  assert.equal(r.codec, 'aac');
  assert.match(r.log, /The shots end at 0:01\.000, the song at 0:01\.041: the last 0\.041 seconds/);
});
