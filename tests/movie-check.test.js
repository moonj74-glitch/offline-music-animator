'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {verifyMovie} = require('../animator');
const root = String.raw`C:\Users\jason`;
const ffmpeg = path.join(root,'scoop','apps','ffmpeg-shared','current','bin','ffmpeg.exe');
const cli = path.join(__dirname,'..','music-video.js');
const run = (bin,args,options={}) => spawnSync(bin,args,{windowsHide:true,encoding:'utf8',timeout:60000,...options});
const skip = !fs.existsSync(ffmpeg) && 'needs the local ffmpeg';
function folder(t) {
  const dir = fs.mkdtempSync(path.join(root,'.scene-test-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}));
  return name => path.join(dir,name);
}
const make = (...args) => { const r = run(ffmpeg,['-v','error','-n',...args]); assert.equal(r.status,0,r.stderr); };

test('a scene still renders when the song is longer or shorter than the picture',{skip},t => {
  const at = folder(t);
  make('-f','lavfi','-i','color=red:s=320x180','-frames:v','1',at('a.png'));
  for (const seconds of ['0.6','1.3']) {
    make('-f','lavfi','-i',`sine=duration=${seconds}`,at(seconds+'.wav'));
    fs.writeFileSync(at(seconds+'.json'),JSON.stringify({width:320,height:180,fps:24,frames:24,audio:at(seconds+'.wav'),boundaries:[],
      scenes:[{id:'one',image:at('a.png'),camera:0}]}));
    const r = run(process.execPath,[cli,'scene',at(seconds+'.json'),at(seconds+'.mp4'),'--run']);
    assert.equal(r.status,0,r.stderr);
    assert.ok(fs.existsSync(at(seconds+'.mp4')));
  }
});
test('a wrong film is refused, and a checker that cannot start does not throw a good film away',{skip},t => {
  const at = folder(t);
  make('-f','lavfi','-i','testsrc=s=320x180:r=24:d=1','-pix_fmt','yuv420p','-video_track_timescale','24000',at('film.mp4'));
  verifyMovie(at('film.mp4'),ffmpeg,24,24,320,180,true);
  assert.throws(() => verifyMovie(at('film.mp4'),ffmpeg,25,24,320,180,true),/verification failed/);
  const saved = process.env.PATH;
  t.after(() => { process.env.PATH = saved; });
  process.env.PATH = '';
  verifyMovie(at('film.mp4'),at('ffmpeg.exe'),24,24,320,180,true);
});
