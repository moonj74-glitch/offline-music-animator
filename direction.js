'use strict';
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { TextDecoder } = require('node:util');
const HOME = 'C:\\Users\\jason';
const STATE = path.join(HOME, '.offline-music-animator-direction');
const HEADER = 'OFFLINE-MUSIC-ANIMATOR-DIRECTION-LEDGER-1\n';
const fail = message => { throw new Error(message); };

function safePath(p, root) {
  if (typeof p !== 'string' || !path.isAbsolute(p) || /^\\\\/.test(p) || /onedrive/i.test(p) || p.includes('\0')) fail('Path must be local and outside OneDrive.');
  const tail = p.slice(path.parse(p).root.length);
  if (/[:<>"|?*\x00-\x1f]/.test(tail) || tail.split(/[\\/]/).some(part => /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) fail('Invalid local path.');
  const resolved = path.resolve(p), relative = path.relative(root, resolved);
  if (relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) fail('Path must be inside the approved user folder.');
  return resolved;
}
function realInside(p, root) {
  const real = fs.realpathSync.native(p);
  safePath(real, root);
  return real;
}
function validateSelection(brief, output, root) {
  root = fs.realpathSync.native(root);
  if (/onedrive/i.test(root) || /^\\\\/.test(root)) fail('Invalid user folder.');
  brief = safePath(brief, root); output = safePath(output, root);
  if (!/\.(txt|md)$/i.test(brief) || !/\.(txt|md)$/i.test(output)) fail('Paths must use .txt or .md.');
  const source = realInside(brief, root), parent = realInside(path.dirname(output), root);
  if (!fs.statSync(source).isFile() || !fs.statSync(parent).isDirectory()) fail('Invalid selection.');
  const dest = path.join(parent, path.basename(output));
  if (fs.existsSync(dest)) fail('Output already exists.');
  const fd = fs.openSync(source, 'r');
  let bytes;
  try {
    if (!fs.fstatSync(fd).isFile()) fail('Invalid brief.');
    const buffer = Buffer.alloc(3001), n = fs.readSync(fd, buffer, 0, buffer.length, 0);
    if (n > 3000) fail('Brief exceeds 3000 UTF-8 bytes.');
    bytes = buffer.subarray(0, n);
  } finally { fs.closeSync(fd); }
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { fail('Brief must be valid UTF-8.'); }
  if (!text.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) fail('Brief must contain plain text.');
  return { text, dest };
}
function reserve(state, root, now) {
  safePath(state, root);
  let fresh = false;
  try { fs.mkdirSync(state, { mode: 0o700 }); fresh = true; }
  catch (e) { if (e.code !== 'EEXIST') throw e; }
  const real = realInside(state, root);
  if (path.resolve(real).toLowerCase() !== path.resolve(state).toLowerCase() || !fs.lstatSync(state).isDirectory()) fail('Invalid ledger location.');
  const lock = path.join(state, 'reservation.lock');
  try { fs.mkdirSync(lock, { mode: 0o700 }); }
  catch (e) { if (e.code === 'EEXIST') fail('Ledger lock exists; stop and inspect it.'); throw e; }
  let release = false;
  try {
    const ledger = path.join(state, 'reservations.log');
    if (fresh) {
      const init = fs.openSync(ledger, 'wx', 0o600);
      try { fs.writeFileSync(init, HEADER, 'utf8'); fs.fsyncSync(init); } finally { fs.closeSync(init); }
    }
    const stat = fs.lstatSync(ledger);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4000000) fail('Invalid ledger.');
    const content = fs.readFileSync(ledger, 'utf8');
    if (!content.startsWith(HEADER)) fail('Invalid ledger.');
    const lines = content.slice(HEADER.length);
    if (lines && !/^(?:\d{4}-(?:0[1-9]|1[0-2]) 5\n)+$/.test(lines)) fail('Invalid ledger.');
    const month = now.toISOString().slice(0, 7);
    const count = lines ? lines.trimEnd().split('\n').filter(line => line === month + ' 5').length : 0;
    if ((count + 1) * 5 > 200) { release = true; fail('Monthly reservation budget exhausted.'); }
    const fd = fs.openSync(ledger, 'a');
    try { fs.writeFileSync(fd, month + ' 5\n', 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    release = true;
  } finally {
    // Uncertain ledger writes leave the lock in place and fail closed.
    if (release) fs.rmdirSync(lock);
  }
}
function fixedTransport(text, key) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ model: 'gpt-6-luna', input: text, max_output_tokens: 2000 });
    let settled = false, timer;
    const done = (err, value) => { if (settled) return; settled = true; clearTimeout(timer); err ? reject(new Error('Request failed.')) : resolve(value); };
    const req = https.request({ protocol: 'https:', hostname: 'api.openai.com', port: 443, path: '/v1/responses', method: 'POST', agent: false, rejectUnauthorized: true, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, res => {
      if (res.statusCode !== 200) { req.destroy(); done(true); return; }
      let size = 0; const chunks = [];
      res.on('data', chunk => { size += chunk.length; if (size > 1000000) { req.destroy(); done(true); } else chunks.push(chunk); });
      res.on('error', () => done(true));
      res.on('end', () => {
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (data.status !== 'completed' || !Array.isArray(data.output)) return done(true);
          const items = data.output.flatMap(item => item.type === 'message' && Array.isArray(item.content) ? item.content.filter(c => c.type === 'output_text' && typeof c.text === 'string').map(c => c.text) : []);
          if (!items.length || !items.join('\n').trim()) return done(true);
          done(null, items.join('\n'));
        } catch { done(true); }
      });
    });
    timer = setTimeout(() => { req.destroy(); done(true); }, 30000);
    req.on('error', () => done(true));
    req.end(body);
  });
}
async function execute(args, deps = {}) {
  // Overrides are for in-process offline tests, not CLI options.
  const root = deps.root || HOME, state = deps.state || STATE;
  if (!args.run) {
    const brief = safePath(args.brief, root), output = safePath(args.output, root);
    if (!/\.(txt|md)$/i.test(brief) || !/\.(txt|md)$/i.test(output)) fail('Paths must use .txt or .md.');
    return 'Dry run: path syntax checked; no files read, request, or reservation.';
  }
  const selection = validateSelection(args.brief, args.output, root);
  const key = deps.getKey ? deps.getKey() : process.env.BACKGROUND_OPENAI_API_KEY;
  if (typeof key !== 'string' || !/^[\x21-\x7e]+$/.test(key)) fail('BACKGROUND_OPENAI_API_KEY is missing or invalid.');
  if (selection.text.includes(key) || JSON.stringify({ model: 'gpt-6-luna', input: selection.text, max_output_tokens: 2000 }).includes(key)) fail('Request body contains the API key.');
  reserve(state, fs.realpathSync.native(root), deps.now ? deps.now() : new Date());
  let result;
  try { result = await (deps.transport || fixedTransport)(selection.text, key); }
  catch { fail('OpenAI request failed. Reservation remains recorded.'); }
  if (typeof result !== 'string' || !result.trim() || result.includes(key)) fail('Invalid response. Reservation remains recorded.');
  const parent = realInside(path.dirname(selection.dest), fs.realpathSync.native(root));
  const fd = fs.openSync(path.join(parent, path.basename(selection.dest)), 'wx', 0o600);
  try { fs.writeFileSync(fd, result, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  return 'Direction saved to the selected new output file. Reservation remains recorded.';
}
function parse(argv) {
  const args = { run: false }, seen = new Set();
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (!['--brief', '--output', '--run'].includes(flag) || seen.has(flag)) fail('Usage: node direction.js --brief ABSOLUTE.txt --output ABSOLUTE.txt [--run]');
    seen.add(flag);
    if (flag === '--run') args.run = true;
    else { if (!argv[i + 1] || argv[i + 1].startsWith('--')) fail('Missing path.'); args[flag.slice(2)] = argv[++i]; }
  }
  if (!args.brief || !args.output) fail('Both --brief and --output are required.');
  return args;
}
if (require.main === module) {
  if (process.argv.length === 3 && ['--help', '-h'].includes(process.argv[2])) {
    console.log('Optional paid text direction. Preview is the default and uses no API.\nUsage: node music-video.js direction --brief ABSOLUTE.txt --output NEW.txt [--run]\n--run sends the selected text to OpenAI and may incur charges. See DIRECTION.md.');
  } else Promise.resolve().then(() => execute(parse(process.argv.slice(2)))).then(message => console.log(message)).catch(() => { console.error('Direction command failed; check the selected paths, brief, key, ledger, and budget. No details or credentials are displayed.'); process.exitCode = 1; });
}
module.exports = { execute, parse, reserve, constants: { HEADER } };
