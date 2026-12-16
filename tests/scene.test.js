'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const root = String.raw`C:\Users\jason`;
const ffDir = path.join(root, 'scoop', 'apps', 'ffmpeg-shared', 'current', 'bin');
const ffmpeg = path.join(ffDir, 'ffmpeg.exe');
const ffprobe = path.join(ffDir, 'ffprobe.exe');
const cli = path.join(__dirname, '..', 'music-video.js');
function exec(bin,args) {
  return spawnSync(bin,args,{windowsHide:true,encoding:'utf8',timeout:45000});
}
function works(bin,args) {
  const r=exec(bin,args);
  assert.ifError(r.error);
  assert.equal(r.status,0,r.stderr || r.stdout);
  return r.stdout;
}
function fixtures(t){
  const dir=fs.mkdtempSync(path.join(root,'.scene-test-'));
  t.after(()=>{
    assert.equal(path.dirname(dir),root);
    assert.ok(path.basename(dir).startsWith('.scene-test-'));
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:5});
  });
  const name = f => path.join(dir,f);
  for(const [file,colour] of [['plate.png','red'],['other.png','blue']]){
    works(ffmpeg,['-v','error','-n','-f','lavfi','-i',
      'color='+colour+':s=320x180,drawbox=x=145:y=58:w=62:h=41:color=white:t=fill',
      '-frames:v','1',name(file)]);
  }
  works(ffmpeg,['-v','error','-n','-f','lavfi','-i','sine=frequency=440:duration=1:sample_rate=44100',
    '-c:a','aac',name('audio.m4a')]);
  const data={width:320,height:180,fps:24,frames:24,audio:name('audio.m4a'),boundaries:[[10,14]],
    scenes:[
      {id:'layer',image:name('plate.png'),camera:0,layers:[
        {action:'fall',pivot:[.50,.34],polygon:[[.448,.316],[.65,.316],[.65,.55],[.448,.55]],clear:4}
      ]},
      {id:'steam',image:name('other.png'),camera:0,effects:[['steam',.57,.66,1.2]]}
    ]};
  return {data,name,write:()=>fs.writeFileSync(name('plan.json'),JSON.stringify(data))};
}
test('scene command projects a cutout and dissolves into steam without changing audio packets',t=>{
  const {name,write}=fixtures(t);
  write();
  const args=[cli,'scene',name('plan.json'),name('result.mp4')];
  const dry=JSON.parse(works(process.execPath,args));
  assert.equal(dry.frames,24);
  assert.ok(!fs.existsSync(name('result.mp4')));
  const lines=works(process.execPath,[...args,'--run']).trim().split(/\r?\n/);
  const result=JSON.parse(lines.at(-1).replace('SCENE_REPORT ',''));
  assert.equal(result.frame_count,24);
  assert.ok(result.coverage.layer.max_layer_displacement_px>20);
  assert.ok(result.coverage.steam.changed>=8);
  const packets=file=>works(ffprobe,['-v','error','-select_streams','a:0','-show_packets',
    '-show_data_hash','sha256','-show_entries','packet=pts,dts,duration,data_hash','-of','compact',file]);
  assert.equal(packets(name('result.mp4')),packets(name('audio.m4a')));
  assert.notEqual(exec(process.execPath,[...args,'--run']).status,0);
});
test('scene rejects unsafe media, overlapping transitions and an out-of-bounds interval',t=>{
  const {name,write,data}=fixtures(t);
  const call=opts=>exec(process.execPath,[cli,'scene',name('plan.json'),name('blocked.mp4'),...opts]);
  write();
  assert.match(call(['--start','23','--frames','4','--run']).stderr,/outside the plan/i);
  data.boundaries=[[20,25]];
  write();
  assert.match(call(['--run']).stderr,/ordered and nonoverlapping/i);
  data.boundaries=[[10,14]];
  data.scenes[0].image=path.join(root,'OneDrive','forbidden.png');
  write();
  assert.notEqual(call(['--run']).status,0);
  assert.ok(!fs.existsSync(name('blocked.mp4')));
});
test('short motion footage fails without leaving a final video',t=>{
  const {data,name,write}=fixtures(t);
  works(ffmpeg,['-v','error','-n','-f','lavfi','-i','color=green:s=320x180:d=0.25:r=24',
    '-c:v','libx264',name('short.mp4')]);
  data.scenes=[{id:'short',video:name('short.mp4'),camera:0}];
  data.boundaries=[];
  write();
  const result=exec(process.execPath,[cli,'scene',name('plan.json'),name('failed.mp4'),'--run']);
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/ended early/i);
  assert.ok(!fs.existsSync(name('failed.mp4')));
});


test('dry run catches a clip too short for its offset and incoming dissolve',t=>{
  const {data,name,write}=fixtures(t);
  works(ffmpeg,['-v','error','-n','-f','lavfi','-i','color=green:s=320x180:d=0.75:r=24',
    '-c:v','libx264',name('motion.mp4')]);
  data.scenes[1]={id:'incoming',video:name('motion.mp4'),at:5/24,camera:0};
  const dry=[cli,'scene',name('plan.json'),name('render.mp4')];
  write();
  assert.match(exec(process.execPath,dry).stderr,/incoming input clip ended early/i);
  data.scenes[1].at=4/24;
  write();
  assert.equal(JSON.parse(works(process.execPath,dry)).frames,24);
  data.scenes[1].video=name('audio.m4a');
  write();
  assert.match(exec(process.execPath,dry).stderr,/cannot verify video duration/i);
  assert.ok(!fs.existsSync(name('render.mp4')));
});

