'use strict';

// Synthetic unit tests only: no GPU checks, model jobs, or real media.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const child = require('node:child_process');

const tempRoot = fs.realpathSync(os.tmpdir());
if (/onedrive/i.test(tempRoot) || /^(?:\\\\|\/\/)/.test(tempRoot)) {
  throw new Error('Tests require a local OS temp directory outside OneDrive');
}
const temp = fs.mkdtempSync(path.join(tempRoot, 'gpu-face-unit-'));
const wavFiles = new Set();
let probeCalls = 0;
const originalSpawnSync = child.spawnSync;
const originalSpawn = child.spawn;

// gpu-face captures these functions at import time. Only a fake ffprobe can
// run, and its duration comes from the generated PCM WAV header and file size.
child.spawnSync = (bin, args) => {
  if (!/^ffprobe(?:\.exe)?$/i.test(path.basename(bin))) throw new Error('Unexpected subprocess blocked');
  const file = args.find(arg => wavFiles.has(arg));
  if (!file) throw new Error('Probe input is not a registered synthetic WAV');
  probeCalls++;
  const bytes = fs.readFileSync(file);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
  assert.equal(bytes.toString('ascii', 36, 40), 'data');
  const duration = bytes.readUInt32LE(40) / bytes.readUInt32LE(28);
  return {status: 0, stdout: JSON.stringify({format: {duration}, streams: [{codec_type: 'audio'}]}), stderr: ''};
};
child.spawn = () => { throw new Error('Unexpected subprocess blocked'); };
let face;
try {
  face = require('../gpu-face.js');
} catch (error) {
  child.spawnSync = originalSpawnSync;
  child.spawn = originalSpawn;
  fs.rmSync(temp, {recursive: true, force: true});
  throw error;
}
child.spawnSync = originalSpawnSync;
child.spawn = originalSpawn;

test.after(() => fs.rmSync(temp, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}));

function wav(name, seconds) {
  const rate = 8000, samples = Math.round(rate * seconds), dataSize = samples * 2;
  const data = Buffer.alloc(44 + dataSize);
  data.write('RIFF', 0); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(dataSize, 40);
  const file = path.join(temp, name);
  fs.writeFileSync(file, data, {flag: 'wx'});
  wavFiles.add(fs.realpathSync(file));
  return file;
}
const image = path.join(temp, 'synthetic.png');
fs.writeFileSync(image, Buffer.from('synthetic PNG placeholder'), {flag: 'wx'});
const one = wav('one.wav', 1);
const ten = wav('ten.wav', 10);
const short = wav('short.wav', 0.999);
const long = wav('long.wav', 10.001);
const output = path.join(temp, 'new-output.mp4');
function args(audio = one, picture = image, out = output) {
  return ['--image', picture, '--audio', audio, '--output', out];
}
function validate(audio = one, picture = image, out = output, extra = []) {
  return face.validatePaths(face.parseArgs([...args(audio, picture, out), ...extra]));
}

test('requires complete arguments and allows exactly one explicit --run', () => {
  assert.throws(() => face.parseArgs([]), /missing/i);
  assert.throws(() => face.parseArgs(['--run']), /missing/i);
  assert.throws(() => face.parseArgs([...args(), '--run', '--run']), /unknown|repeated/i);
  assert.throws(() => face.parseArgs([...args(), '--dry-run', '--run']), /unknown/i);
  assert.throws(() => face.parseArgs([...args(), '--image', image]), /repeated/i);
  assert.equal(face.parseArgs(args()).run, false);
  assert.equal(face.parseArgs([...args(), '--run']).run, true);
});

test('GPU readings must be explicit numeric values for exactly one device', () => {
  assert.deepEqual(face.parseGpuNumbers('7948, 0, 72.5\n', 3), [7948, 0, 72.5]);
  assert.deepEqual(face.parseGpuNumbers('83\n', 1), [83]);
  for (const invalid of ['', ' ', '7948,0,', '7948,,72', 'N/A', 'NaN', '75\n70', '-1', '9'.repeat(400)]) {
    assert.throws(() => face.parseGpuNumbers(invalid, invalid.includes(',') ? 3 : 1));
  }
});

test('validates inclusive 1 and 10 second synthetic WAV boundaries without writing', () => {
  const imageBefore = fs.readFileSync(image), audioBefore = fs.readFileSync(one);
  const lower = validate(one), upper = validate(ten, image, output, ['--run']);
  assert.equal(lower.seconds, 1);
  assert.equal(lower.run, false);
  assert.equal(upper.seconds, 10);
  assert.equal(upper.run, true);
  assert.equal(fs.existsSync(output), false);
  assert.deepEqual(fs.readFileSync(image), imageBefore);
  assert.deepEqual(fs.readFileSync(one), audioBefore);
});

test('rejects WAVs just below 1 second and above 10 seconds', () => {
  assert.throws(() => validate(short), /1.*10|10.*1/);
  assert.throws(() => validate(long), /1.*10|10.*1/);
  assert.equal(fs.existsSync(output), false);
});

test('refuses an existing output and leaves its contents intact', () => {
  const existing = path.join(temp, 'existing.mp4');
  const sentinel = Buffer.from('synthetic existing output');
  fs.writeFileSync(existing, sentinel, {flag: 'wx'});
  const probes = probeCalls;
  assert.throws(() => validate(one, image, existing), /already exists/i);
  assert.equal(probeCalls, probes);
  assert.deepEqual(fs.readFileSync(existing), sentinel);
});

test('rejects OneDrive, URL and network paths for each path option before probing', () => {
  const badPaths = [path.join(temp, 'OneDrive', 'synthetic.wav'),
    'https://example.invalid/synthetic.wav', 'file:///synthetic.wav',
    '\\\\example.invalid\\share\\synthetic.wav'];
  for (const bad of badPaths) {
    for (const index of [1, 3, 5]) {
      const input = args();
      input[index] = bad;
      const probes = probeCalls;
      assert.throws(() => face.validatePaths(face.parseArgs(input)), /local|onedrive|prohibited/i);
      assert.equal(probeCalls, probes);
    }
  }
});

test('requires a WAV and existing image and audio files', () => {
  const text = path.join(temp, 'synthetic.txt');
  fs.writeFileSync(text, 'synthetic audio placeholder', {flag: 'wx'});
  assert.throws(() => validate(text), /extension/i);
  assert.throws(() => validate(one, path.join(temp, 'missing.png')));
  assert.throws(() => validate(path.join(temp, 'missing.wav')));
});

test('safeEnv redacts injected credentials and confines child temp paths to the lab', () => {
  const lab = path.join(temp, 'synthetic-lab');
  const source = {
    PATH: [path.join(temp, 'local-bin'), path.join(temp, 'OneDrive', 'bin'),
      '\\\\example.invalid\\share'].join(path.delimiter),
    OPENAI_API_KEY: 'synthetic-openai-secret', HF_TOKEN: 'synthetic-hf-token',
    REPLICATE_API_TOKEN: 'synthetic-replicate-token', AWS_SECRET_ACCESS_KEY: 'synthetic-aws-secret',
    TEMP: path.join(temp, 'other-temp'), TMP: path.join(temp, 'other-tmp'),
  };
  const env = face.safeEnv(source, lab);
  const serialized = JSON.stringify(env);
  for (const key of ['OPENAI_API_KEY', 'HF_TOKEN', 'REPLICATE_API_TOKEN', 'AWS_SECRET_ACCESS_KEY']) {
    assert.equal(Object.hasOwn(env, key), false, key);
    assert.equal(serialized.includes(source[key]), false, key);
  }
  assert.equal(env.TEMP, path.join(lab, 'temp'));
  assert.equal(env.TMP, path.join(lab, 'temp'));
  for (const key of ['TORCH_HOME', 'HF_HOME', 'NUMBA_CACHE_DIR', 'MPLCONFIGDIR']) {
    assert.ok(env[key].startsWith(lab + path.sep), key);
  }
  assert.ok(env.PATH.split(path.delimiter).includes(path.join(temp, 'local-bin')));
  assert.doesNotMatch(env.PATH, /onedrive|example\.invalid/i);
  assert.equal(env.HF_HUB_OFFLINE, '1');
  assert.equal(env.TRANSFORMERS_OFFLINE, '1');
  assert.equal(env.PIP_NO_INDEX, '1');
});
