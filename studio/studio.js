#!/usr/bin/env node
'use strict';
// Moon Video Lab Studio: headless, offline extension of the Offline Music Animator. No network, API, GPU, window or movie encoding.
// Installed as <app>\studio; reached through `node music-video.js studio COMMAND ...` or `node studio\studio.js COMMAND ...`.
const path = require('node:path');
const REG = require('./registry');
const need = (v, m) => { if (!v) throw Error(m); };
const NUM = /^-?(0|[1-9][0-9]{0,8})(\.[0-9]{1,6})?$/, INT = /^(0|[1-9][0-9]{0,6})$/;
const COMMANDS = {
  intake: { req: ['grid', 'wav', 'tier', 'fps', 'frames', 'out'], ints: ['fps', 'frames'],
    help: 'intake --grid A.TextGrid --wav A.wav --tier phones --fps 24 --frames N --out EXISTING_FOLDER\n  Bind a phone-level TextGrid and its PCM WAV into a per-frame mouth preview (Bound Preview.json). Writes a fresh subfolder.' },
  dynamics: { req: ['grid', 'wav', 'preview', 'start', 'end', 'amount', 'mode', 'out'], ints: ['start', 'end'], nums: ['amount'],
    help: 'dynamics --grid --wav --preview "Bound Preview.json" --start F --end F --amount 0..1 --mode accent|restrain|contrast --out EXISTING_FOLDER\n  Shape vowel openings inside the inclusive frame range from the WAV\'s relative energy (mono 16-bit PCM, 8-48 kHz, up to 720 frames).\n  Closures (M/B/P/REST), consonants and closed vowels stay untouched. Flat energy or no change writes a report and no patch.' },
  'sing-plan': { req: ['grid', 'wav', 'preview', 'patch', 'geometry', 'image', 'out'],
    help: 'sing-plan --grid --wav --preview --patch --geometry G.json --image STILL.png --out EXISTING_FOLDER\n  Write baseline and candidate plans in the installed `sing` command format (render them with `node music-video.js sing PLAN.json`).\n  geometry.json = {"image":"STILL.png","audio":"A.wav","line":[[x,y],...],"drop":N} (traced closed lip line + jaw travel).' },
  'pair-frames': { req: ['grid', 'wav', 'preview', 'patch', 'geometry', 'image', 'first', 'last', 'out'], ints: ['first', 'last'],
    help: 'pair-frames --grid --wav --preview --patch --geometry --image --first F --last F --out EXISTING_FOLDER\n  Render paired original/candidate PNG frames (CPU, installed sing_render rig, still image only) with a verified manifest.\n  Caps: 600 pairs, 600 M pixels, 1.5 GB worst-case PNG bytes, 30 minutes. A failure leaves an INCOMPLETE - NOT FOR USE record.' },
  'pair-verify': { req: ['folder'], opt: ['expect'],
    help: 'pair-verify --folder PAIR_FOLDER [--expect MANIFEST_SHA256]\n  Read-only: verify any pair-sequence folder (studio or earlier TEST exports): exact member set, every byte and hash,\n  independently decoded pixels, recomputed differences and the outside-mouth check. Prints the manifest SHA-256.' },
  'camera-direction': { req: ['source', 'directions', 'out'],
    help: 'camera-direction --source MOTION.json --directions CAMERA.txt --out EXISTING_FOLDER\n  Compile written camera directions for a Music Motif Extension motion recipe into the canonical parallax camera plan (validated frame by frame; nothing drawn).' },
  'focus-direction': { req: ['source', 'camera', 'directions', 'out'],
    help: 'focus-direction --source MOTION.json --camera "Canonical Camera Plan.json" --directions FOCUS.txt --out EXISTING_FOLDER\n  Compile written depth-of-field directions against that exact camera plan into the canonical focus plan (nothing drawn).' },
  'gpt-camera': { req: ['source', 'brief', 'out'],
    help: 'gpt-camera --source MOTION.json --brief MOOD.txt --out EXISTING_FOLDER\n  PAID (OpenAI via direction.js, max 2 tries, $2/month local budget): GPT writes camera directions from your mood brief; they are compiled and every frame checked.' },
  features: { req: [], opt: ['json'], help: 'features [--json yes]\n  List the studio feature registry with honest statuses.' },
  player: { req: [], help: 'player\n  Print the path of the local lip-sync player page (studio\\player\\index.html). It is not opened automatically.' }
};
function parse(cmd, raw) {
  const spec = COMMANDS[cmd], allowed = [...spec.req, ...(spec.opt || [])], o = {};
  need(raw.length % 2 === 0, 'Options come in --name value pairs');
  for (let i = 0; i < raw.length; i += 2) { const k = String(raw[i]); need(k.startsWith('--') && allowed.includes(k.slice(2)) && !(k.slice(2) in o), 'Unknown or repeated option ' + k); need(typeof raw[i + 1] === 'string' && !raw[i + 1].startsWith('--'), 'Missing value for ' + k); o[k.slice(2)] = raw[i + 1]; }
  for (const k of spec.req) need(k in o, 'Missing required --' + k + '  (see: studio ' + cmd + ' --help)');
  for (const k of spec.ints || []) { need(INT.test(o[k]), '--' + k + ' must be a whole number'); o[k] = Number(o[k]); }
  for (const k of spec.nums || []) { need(NUM.test(o[k]), '--' + k + ' must be a number'); o[k] = Number(o[k]); }
  return o;
}
function help() {
  return ['Moon Video Lab Studio (offline extension) — headless, local, no API, no GPU, no movie encoding', '',
    'Commands:', ...Object.entries(COMMANDS).map(([k, v]) => '  ' + k.padEnd(17) + v.help.split('\n')[1].trim()), '',
    'Use: node music-video.js studio COMMAND --help    (or node studio\\studio.js COMMAND --help)',
    'Every input must be an existing file inside C:\\Users\\jason (not OneDrive, AppData or hidden folders; no links).',
    'Outputs always go to a NEW subfolder of the existing --out folder; nothing is overwritten. See studio\\README-STUDIO.md.'].join('\n');
}
function features(asJson) {
  if (asJson) return JSON.stringify(REG.features, null, 2);
  return REG.features.map(f => `${f.status.padEnd(16)} ${f.id.padEnd(22)} ${f.title}\n${''.padEnd(17)}${f.entry}\n${''.padEnd(17)}${f.limits}`).join('\n');
}
async function main(argv) {
  if (!argv.length || ['help', '-h', '--help'].includes(argv[0])) { console.log(help()); return 0; }
  const cmd = argv[0]; need(Object.hasOwn(COMMANDS, cmd), 'Unknown studio command: ' + cmd + ' (try: studio help)');
  if (argv.length === 2 && ['--help', '-h'].includes(argv[1])) { console.log('node music-video.js studio ' + COMMANDS[cmd].help); return 0; }
  const o = parse(cmd, argv.slice(1));
  if (cmd === 'features') { console.log(features(o.json === 'yes')); return 0; }
  if (cmd === 'player') { require('./lib/integrity').check(); console.log(path.join(__dirname, 'player', 'index.html')); return 0; }
  const L = /-direction$|^gpt-camera$/.test(cmd) ? require('./lib/graphics') : require('./lib/lipsync');
  const fn = { 'gpt-camera': L.gptCamera, intake: L.intake, dynamics: L.dynamics, 'sing-plan': L.singPlan, 'pair-frames': L.pairFrames, 'pair-verify': L.pairVerify, 'camera-direction': L.cameraDirection, 'focus-direction': L.focusDirection }[cmd];
  const r = await fn(o); const show = r.manifest ? { directory: r.directory, range: r.manifest.range, changedFrames: r.manifest.changedFrames, totalBytes: r.manifest.totalBytes, manifest: path.join(r.directory, 'Pair Sequence Manifest.json') } : r;
  console.log(JSON.stringify(show, null, 2)); return 0;
}
if (require.main === module) main(process.argv.slice(2)).then(c => { process.exitCode = c; }, e => { console.error('studio: ' + e.message); process.exitCode = 2; });
module.exports = { main, COMMANDS, help };
