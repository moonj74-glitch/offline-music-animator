#!/usr/bin/env node
'use strict';
// This recipe contains one drawing, not a set of independently drawn poses.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const C=require('./choreo-core'),PNG=require('../../studio/lib/png');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function local(name){
  if(!name||/^(?:\\\\|\/\/)|onedrive/i.test(name))throw Error('Local paths only');
  const p=fs.realpathSync(name);
  if(/^(?:\\\\|\/\/)|onedrive/i.test(p))throw Error('Local paths only');
  return p;
}
function read(name,limit){
  const p=local(name),st=fs.statSync(p);
  if(!st.isFile()||st.size>limit)throw Error('Invalid or oversized input');
  return fs.readFileSync(p);
}
function prepare(recipeBytes,planBytes){
  const recipe=JSON.parse(recipeBytes),plan=JSON.parse(planBytes);
  const recipeSHA256=sha(recipeBytes),planSHA256=sha(planBytes);
  const {frames,fps}=C.compile(recipe,recipeSHA256,plan);
  const png=Buffer.from(recipe.assets.still,'base64');
  if(png.toString('base64')!==recipe.assets.still)throw Error('Invalid original PNG');
  const image=PNG.decode(png);
  if(image.width!==640||image.height!==360)throw Error('Unexpected drawing dimensions');
  const log='HOLD: no independent drawn action frames. No pose transform applied.';
  const report={approved:false,kind:'hold',log,recipeSHA256,planSHA256,stillSHA256:sha(png),
    frames,fps,directions:plan.directions};
  return {png,report};
}
function main(args){
  const [recipe,plan,dir,audio,...rest]=args;
  if(!dir||rest.length)throw Error('Usage: node prepare-choreo.js RECIPE.json PLAN.json NEW-FOLDER [LOCAL-AUDIO]');
  const {png,report}=prepare(read(recipe,12000000),read(plan,64000));
  const sound=audio?local(audio):null;
  if(sound&&(!fs.statSync(sound).isFile()||!/[.](wav|flac|m4a|mp3|opus|ogg|aac)$/i.test(sound)))throw Error('Local sound file required');
  const folder=path.join(local(path.dirname(dir)),path.basename(dir));
  const center={x:.5,y:.5};
  const edit={width:640,height:360,fps:report.fps,audio:sound,output:'hold-NOT-ANIMATION.mp4',
    segments:[{image:'original.png',duration:report.frames/report.fps,pan:{from:center,to:center},zoom:{from:1,to:1}}],
    timing:'preserve'};
  fs.mkdirSync(folder);
  try{
    fs.writeFileSync(path.join(folder,'original.png'),png,{flag:'wx'});
    fs.writeFileSync(path.join(folder,sound?'edit.json':'hold.json'),JSON.stringify(sound?edit:report,null,2),{flag:'wx'});
  }catch(e){fs.rmSync(folder,{recursive:true,force:true});throw e;}
  console.log(report.log,sound?'Review edit.json with animator.js --dry-run.':'No sound selected; hold.json is a preparation record only.','No movie or approval created.');
}
if(require.main===module)main(process.argv.slice(2));
module.exports={prepare,main};
