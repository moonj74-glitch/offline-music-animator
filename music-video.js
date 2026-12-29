#!/usr/bin/env node
'use strict';
// One local entry point for the app's offline tools.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const tools = Object.freeze({
  plan: 'make-project.js',
  render: 'animator.js',
  captions: 'captions.js',
  mouth: 'mouth-animator.js',
  sing: 'sing.js',
  scene: 'scene.js',
  'mouth-guide': 'make-mouth-plan.js',
  'rhubarb-guide': 'rhubarb-guide.js',
  'rhubarb-cues': 'rhubarb-cues.js',
  gpu: 'gpu-check.js',
  'gpu-face': 'gpu-face.js',
  'shot-preview': 'shot-preview.js',
  'video-inspect': 'video-inspect.js',
  direction: 'direction.js',
  shotlist: 'shotlist-offline-adapter.js',
  'rough-cut': 'rough-cut.js',
  studio: 'studio/studio.js',
  'depth-focus': 'depth-focus-export/focus-sequence.js'
});
function main(argv) {
  if (!argv.length || ['-h','--help','help'].includes(argv[0])) {
    console.log('Offline Music Animator — local video tools, with optional paid text direction\n\nCommands:\n  plan           Make an editable timeline from approved song and images\n  render         Render a timeline to MP4\n  gpu            Check NVIDIA hardware; --test runs a synthetic encode\n  gpu-face       Preview or run local GPU talking-face animation\n  scene          Render depth layers, object actions and atmosphere\n  shot-preview   Try a motion shot in a short copy of a video\n  video-inspect  Map approximate scene changes in an existing video\n  direction      Optional paid text direction; preview by default\n  captions       Add manually timed SRT lyrics to a video\n  mouth-guide    Approximate mouth movement from audio volume\n  rhubarb-cues   Suggest local mouth cues without artwork\n  rhubarb-guide  Suggest speech-based mouth shapes using local Rhubarb\n  sing           Animate a traced smile on a still or matching moving shot\n  mouth          Make a mouth-shape video clip from a plan\n  rough-cut      Shot list + stills folder + song -> preview video with camera moves\n  shotlist       Convert a Shot List Maker JSON with approved media\n  studio         Bound lip-sync, vowel dynamics, paired frames and written graphic direction\n  depth-focus    Export verified cinematic depth-focus PNG sequences\n  studio-home    Print the path to the unified local video studio\n  creators       Print the path to the 29 installed creative editors\n  animation-pairs Print the path to the general paired animation review player\n\nUse: node music-video.js COMMAND --help\nSee README.md for examples.');
    return 0;
  }
  const command = argv[0];
  const localPages = Object.freeze({
    'studio-home': 'Moon Video Studio.html',
    creators: 'creator-suite/index.html',
    'animation-pairs': 'animation-pair-player/index.html'
  });
  if (Object.hasOwn(localPages, command)) {
    if (argv.length > 2 || (argv.length === 2 && !['--help','-h','help'].includes(argv[1]))) throw Error('Use: music-video.js ' + command);
    console.log(path.join(__dirname, localPages[command]));
    return 0;
  }
  if (command === 'depth-focus' && argv.length === 2 && ['--help','-h','help'].includes(argv[1])) {
    console.log('Use: node music-video.js depth-focus SOURCE.json CAMERA_PLAN.json FOCUS_PLAN.json --first N --last M --out EXISTING_LOCAL_FOLDER\nWrites a fresh verified PNG sequence. No video encoding, GPU, network or automatic approval.');
    return 0;
  }
  if (!Object.hasOwn(tools, command)) throw Error(`Unknown command: ${command}`);
  // Keep the safety pipe in the actual CLI process, including when invoked via the dispatcher.
  if(command==='gpu-face') return require('./gpu-face').main(argv.slice(1));
  if(command==='scene'||(['render','mouth'].includes(command)&&argv.includes('--expect')))
    return require('./'+tools[command]).main(argv.slice(1));
  const result = spawnSync(process.execPath, [path.join(__dirname,tools[command]),...argv.slice(1)], {stdio:'inherit',windowsHide:true});
  if (result.error) throw Error(`Could not start ${command}: ${result.error.message}`);
  return result.status === null ? 1 : result.status;
}
if (require.main === module) { Promise.resolve().then(()=>main(process.argv.slice(2))).then(code=>{process.exitCode=code;}).catch(e=>{ console.error(`Error: ${e.message}`); process.exitCode = 1; }); }
module.exports = { main };
