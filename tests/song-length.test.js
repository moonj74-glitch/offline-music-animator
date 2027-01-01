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

function preserve(seconds) {
  const { dir, cli, ff } = fixture(seconds);
  const center = { x: 0.5, y: 0.5 };
  const segment = { image: 'S01.png', duration: 1, zoom: { from: 1, to: 1 }, pan: { from: center, to: center } };
  fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify({ width: 64, height: 64, fps: 25,
    timing: 'preserve', audio: 'tone.wav', output: 'cut.mp4', segments: [segment] }));
  const log = cli('animator.js', 'plan.json');
  const pcm = file => ff('-i', file, '-map', '0:a:0', '-f', 's16le', '-');
  return { log, source: pcm('tone.wav'), output: pcm('cut.mp4') };
}
test('lossless: all 48000 samples through the picture end match the original', () => {
  const { source, output } = preserve(1.4);
  assert.equal(output.length, 48000 * 2);
  assert.ok(output.equals(source.subarray(0, output.length)));
});
test('lossless: every source sample survives and only zeros follow', () => {
  const { source, output } = preserve(0.6);
  assert.equal(source.length, 28800 * 2);
  assert.ok(output.equals(Buffer.concat([source, Buffer.alloc(19200 * 2)])));
});
test('standalone animator console warns just over one frame', () => {
  assert.match(preserve(1.041).log, /The shots end at 0:01\.000, the song at 0:01\.041: the last 0\.041 seconds/);
});
