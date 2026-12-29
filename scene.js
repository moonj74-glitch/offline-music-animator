'use strict';
const path = require('node:path');
const fs = require('node:fs');
const {staged,checkedJob}=require('./checked-job');
const root = String.raw`C:\Users\jason`;
const interpreter = path.join(root, 'api-programs', 'gpu-animation-lab', 'python',
  'cpython-3.10-windows-x86_64-none', 'python.exe');
function file(name, required) {
  const actual = required ? fs.realpathSync(name) :
    path.join(fs.realpathSync(path.dirname(name)), path.basename(name));
  const rel = path.relative(root, actual);
  if (rel.startsWith('..') || path.isAbsolute(rel) ||
      actual.split(/[\\/]/).some(p => /^onedrive/i.test(p))) throw Error('Use an approved local path outside OneDrive');
  return actual;
}
function run(project, output, range, launch) {
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([k])=>['SYSTEMROOT','PATH','WINDIR','LOCALAPPDATA','TEMP','TMP'].includes(k.toUpperCase())));
  env.PYTHONPATH = path.join(root,'api-programs','gpu-animation-lab','env','Lib','site-packages');
  return launch(interpreter,['-u','-B',path.join(__dirname,'scene_stage.py'),project,output,...range],{env});
}
async function main(args) {
  if (args.includes('--help') || !args.length) {
    console.log('Usage: music-video.js scene PROJECT.json NEW.mp4 [--start FRAME --frames COUNT] [--run --expect APPROVED_SHA256]');
    return;
  }
  const [input,out,...opts] = args;
  if (!input || !out || !/\.mp4$/i.test(out)) throw Error('Expected project and new .mp4 name');
  const project = file(input,true), output=file(out,false);
  const range=[];
  let execute=false;
  const options=new Set();
  for(let i=0;i<opts.length;i++) {
    const option=opts[i];
    if(options.has(option))throw Error('Duplicate option');
    options.add(option);
    if(option==='--run') execute=true;
    else if(option==='--expect'&&/^[0-9a-f]{64}$/.test(opts[i+1]||''))range.push(option,opts[++i]);
    else if(['--start','--frames'].includes(option)&&/^\d+$/.test(opts[i+1]||''))range.push(option,opts[++i]);
    else throw Error('Unknown scene option');
  }
  if (fs.existsSync(output)) throw Error('Output already exists');
  if (execute) await staged(output,(part,launch)=>run(project,part,range,launch));
  else await checkedJob(launch=>run(project,output,[...range,'--dry-run'],launch));
}
module.exports={main};
if(require.main===module)main(process.argv.slice(2)).catch(error => {console.error(error.message);process.exitCode=1;});
