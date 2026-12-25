'use strict';
// Synthetic only: generated colour stills, a test-pattern clip and a sine tone. Renders a tiny rough cut and checks it.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process');
const RC = require('../rough-cut.js');
const FF = process.env.FFMPEG || 'ffmpeg', FP = process.env.FFPROBE || 'ffprobe';
const ff = args => assert.equal(spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true }).status, 0);

test('shot numbers are read from common file names', () => {
  assert.equal(RC.shotNumber('S01.png'), 1); assert.equal(RC.shotNumber('Shot 12 forest.jpg'), 12); assert.equal(RC.shotNumber('003 sky.png'), 3);
  assert.equal(RC.shotNumber('FWM S008 plate.png'), 8); assert.equal(RC.shotNumber('notes.png'), null); assert.equal(RC.shotNumber('cover.png'), null);
});

test('directions are read by phrase: refusals, a locked camera and other percentages are not moves', () => {
  const zoom = motion_prompt => RC.move({ kind: 'still_with_moves', motion_prompt }, 0).zoom.to, at = motion_prompt => RC.move({ kind: 'still', motion_prompt }, 0).pan.to.x;
  assert.equal(zoom('Hold. No push, no zoom in.'), 1.03);
  assert.equal(zoom('Hold at 50% brightness'), 1.03);
  assert.equal(zoom('Slow push in as the light falls to 40%'), 1.15);
  assert.equal(at('Locked-off camera; snow drifts left past the window'), 0.5);
  assert.equal(zoom('Slow push in 8%'), 1.08); assert.equal(zoom('Slow push in, 8%'), 1.08); assert.equal(zoom('Slow push-in 5.5%.'), 1.055);
  assert.equal(zoom('Slow push in and up 10%'), 1.1); assert.equal(zoom('Zoom in to 120%'), 1.2);
  assert.equal(zoom('Hold, then slow push in'), 1.15); assert.equal(at('Camera drifts left'), 0.15);
});
test('moves follow motion_prompt', () => {
  assert.deepEqual(RC.move({ kind: 'still_with_moves', motion_prompt: 'Slow push-in on her eyes' }, 0).zoom, { from: 1, to: 1.15 });
  assert.deepEqual(RC.move({ kind: 'still_with_moves', motion_prompt: 'pull back to reveal the town' }, 0).zoom, { from: 1.15, to: 1 });
  assert.equal(RC.move({ kind: 'still', motion_prompt: 'pan slowly left across the field' }, 0).pan.to.x, 0.15);
  assert.equal(RC.move({ kind: 'still', motion_prompt: 'tilt up to the moon' }, 0).pan.to.y, 0.15);
  assert.deepEqual(RC.move({ kind: 'title_card', motion_prompt: 'push in' }, 0).zoom, { from: 1, to: 1 });
});

test('rough cut: auto-matched media, gaps held, stand-ins reported, renders with the song', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rough-cut-')), media = path.join(dir, 'media'); fs.mkdirSync(media);
  try {
    ff(['-f', 'lavfi', '-i', 'color=c=red:s=640x360', '-frames:v', '1', path.join(media, 'S01 red.png')]);
    ff(['-f', 'lavfi', '-i', 'color=c=blue:s=640x360', '-frames:v', '1', path.join(media, 'Shot 3a.png')]);
    ff(['-f', 'lavfi', '-i', 'color=c=green:s=640x360', '-frames:v', '1', path.join(media, 'Shot 3b.png')]);
    ff(['-f', 'lavfi', '-i', 'testsrc=s=640x360:r=30', '-t', '1', '-pix_fmt', 'yuv420p', path.join(media, '005 hero.mp4')]);
    const song = path.join(dir, 'song.wav'); ff(['-f', 'lavfi', '-i', 'sine=f=440:d=6', song]);
    const shot = (n, start, end, kind, motion_prompt = '') => ({ shot: n, start, end, kind, framing: '', description: '', lyric_line: '', image_prompt: '', end_frame_prompt: '', motion_prompt, notes: '' });
    const list = { meta: {}, warnings: [], shot_list: { sections: [
      { name: 'Verse', start: '0:00', end: '0:03', shots: [shot(1, '0:00', '0:01', 'still_with_moves', 'push in'), shot(2, '0:01', '0:02', 'still'), shot(3, '0:02', '0:03', 'still', 'pan left')] },
      { name: 'Chorus', start: '0:03', end: '0:06', shots: [shot(4, '0:03', '0:05', 'lip_sync'), shot(5, '0:05', '0:06', 'hero_motion')] }] } };
    const sl = path.join(dir, 'Shot List.json'); fs.writeFileSync(sl, JSON.stringify(list));
    const out = path.join(dir, 'Rough.mp4');
    const args = ['--shotlist', sl, '--media', media, '--audio', song, '--output', out, '--size', '320x180'];
    assert.equal(RC.main([...args, '--dry-run']), 0); assert.ok(!fs.existsSync(out));
    assert.equal(RC.main(args), 0);
    const report = fs.readFileSync(path.join(dir, 'Rough - report.txt'), 'utf8');
    assert.match(report, /3 of 5 shots/); assert.match(report, /Shot 2: no image yet; holding shot 1/); assert.match(report, /Shot 4 \(lip_sync\): no clip yet/); assert.match(report, /Shot 3: 2-image sequence/);
    const plan = JSON.parse(fs.readFileSync(path.join(dir, 'Rough - plan.json'), 'utf8'));
    assert.deepEqual(plan.segments[0].zoom, { from: 1, to: 1.15 }); assert.ok(plan.segments[5].video.endsWith('005 hero.mp4'));
    assert.deepEqual(plan.segments.slice(2, 4).map(x => [path.basename(x.image), x.duration]), [['Shot 3a.png', 0.5], ['Shot 3b.png', 0.5]]);
    const probe = spawnSync(FP, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', out], { encoding: 'utf8' });
    const j = JSON.parse(probe.stdout); assert.ok(Math.abs(Number(j.format.duration) - 6) < 0.15); assert.deepEqual(j.streams.map(s => s.codec_type).sort(), ['audio', 'video']);
    assert.throws(() => RC.main(args), /already exists/); // never overwrites
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
