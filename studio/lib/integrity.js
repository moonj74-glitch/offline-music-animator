'use strict';
// Before any command uses code, every studio file must match studio/BUILD-MANIFEST.json, and no unlisted code may sit beside it.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..'), NAME = 'BUILD-MANIFEST.json', CODE = /\.(js|py|html|json|css|mjs|cjs)$/i;
let done = null;
function walk(d, rel = '') { const out = []; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name, p = path.join(d, e.name);
  if (fs.lstatSync(p).isSymbolicLink()) throw Error('Studio integrity: link inside the studio folder: ' + r);
  if (e.isDirectory()) out.push(...walk(p, r)); else out.push(r); } return out; }
function check() {
  if (done) return done;
  const mf = path.join(ROOT, NAME); if (!fs.existsSync(mf)) throw Error('Studio integrity: ' + NAME + ' is missing; reinstall the studio folder');
  const m = JSON.parse(fs.readFileSync(mf, 'utf8')); if (m.schemaVersion !== 1 || !m.files) throw Error('Studio integrity: bad ' + NAME);
  for (const [rel, want] of Object.entries(m.files)) {
    if (!/^[A-Za-z0-9._ -]+(\/[A-Za-z0-9._ -]+)*$/.test(rel) || rel.split('/').includes('..')) throw Error('Studio integrity: bad listed name ' + rel);
    const got = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
    if (got !== want) throw Error('Studio integrity: ' + rel + ' differs from the build manifest');
  }
  const extra = walk(ROOT).filter(r => r !== NAME && CODE.test(r) && !(r in m.files));
  if (extra.length) throw Error('Studio integrity: unlisted code file(s): ' + extra.slice(0, 5).join(', '));
  done = { buildManifestSha256: crypto.createHash('sha256').update(fs.readFileSync(mf)).digest('hex'), files: Object.keys(m.files).length, version: m.version };
  return done;
}
module.exports = { check, summary: () => check() };
