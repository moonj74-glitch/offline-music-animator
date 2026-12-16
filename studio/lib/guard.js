'use strict';
// Path rules for every studio command. Derived from the lexical-first guards of the Depth Focus / Vocal / Dynamics Frame Sequence TESTs,
// generalised from "one TEST folder" to the installed app's own scope (C:\Users\jason, never OneDrive), and made stricter, not broader:
//   1. lexical(): string rules only, NO filesystem call. Every path of a command is checked this way before any metadata is touched.
//   2. canonical(): realpath must equal the plain resolved path (refuses junctions, symlinks, 8.3 aliases), then type/size.
//   3. Inputs are read once with a size/mtime stability check; outputs only go to a fresh mkdtemp folder, files written with 'wx'.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const ROOT = 'C:\\Users\\jason';
const NO_WRITE = ['C:\\Users\\jason\\api-programs']; // installed programs and their labs are never an output location
const RESERVED = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$|clock\$)(\..*)?$/i;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
class PathError extends Error {}
const need = (v, m) => { if (!v) throw new PathError(m); };
const under = (q, base) => q.toLowerCase() === base.toLowerCase() || q.toLowerCase().startsWith(base.toLowerCase() + '\\');

function lexical(p, role, ext) {
  need(typeof p === 'string' && p.length >= 4 && p.length < 248 && !/[\x00-\x1f<>"|?*]/.test(p) && p === p.trim(), role + ': plain bounded path without control or wildcard characters');
  const q = p.replace(/\//g, '\\');
  need(/^[Cc]:\\/.test(q) && !q.startsWith('\\\\') && q.indexOf(':', 2) < 0, role + ': drive-absolute C:\\ path required (no UNC, device prefix, other drive or alternate data stream)');
  const segs = q.slice(3).split('\\');
  need(segs.every(s => s && s !== '.' && s !== '..' && !/[. ]$/.test(s) && !RESERVED.test(s) && !/onedrive/i.test(s) && !/~[0-9]/.test(s)),
    role + ': no OneDrive, empty, relative (. or ..), reserved, 8.3 short-name or trailing dot/space segment');
  need(under(q, ROOT) && q.length > ROOT.length, role + ': must be inside ' + ROOT);
  need(!segs.slice(2).some(s => s.startsWith('.') || /^appdata$/i.test(s)), role + ': hidden (dot) folders and AppData are not used (settings, credentials, caches)');
  if (role.startsWith('Output')) need(!NO_WRITE.some(b => under(q, b)), role + ': never inside installed programs (' + NO_WRITE.join(', ') + ')');
  if (ext) need(ext.some(e => q.toLowerCase().endsWith(e)), role + ': expected ' + ext.join(' or '));
  return q;
}
function canonical(q, role, kind, limit) {
  let real; try { real = fs.realpathSync.native(q); } catch { throw new PathError(role + ': does not exist'); }
  need(real.toLowerCase() === path.win32.resolve(q).toLowerCase(), role + ': redirected through a junction, symbolic link or short-name alias');
  const st = fs.lstatSync(real);
  if (kind === 'dir') need(st.isDirectory(), role + ': must be an existing folder');
  else need(st.isFile() && st.size > 0 && st.size <= limit, role + ': must be a regular file of 1..' + limit + ' bytes');
  return { path: real, size: st.size, mtimeMs: st.mtimeMs };
}
// spec: { name: { path, role, kind:'file'|'dir', ext:[...], limit } }  -> all lexical first, then all canonical.
function resolveAll(spec) {
  const lex = Object.fromEntries(Object.entries(spec).map(([k, s]) => [k, lexical(s.path, s.role, s.ext)]));
  return Object.fromEntries(Object.entries(spec).map(([k, s]) => [k, canonical(lex[k], s.role, s.kind, s.limit)]));
}
function readStable(c) {
  const b = fs.readFileSync(c.path), st = fs.statSync(c.path);
  need(b.length === c.size && st.size === c.size && st.mtimeMs === c.mtimeMs, 'Input changed while it was being read: ' + path.basename(c.path));
  return { path: c.path, bytes: b, sha256: sha(b) };
}
function unchanged(items) { for (const x of items) need(sha(fs.readFileSync(x.path)) === x.sha256, 'Input changed during the command: ' + path.basename(x.path)); }
function freshFolder(parent, prefix) {
  need(/^[A-Za-z0-9 ._-]{1,60}$/.test(prefix), 'bad output prefix');
  const d = fs.mkdtempSync(path.join(parent.path, prefix + ' - '));
  need(fs.realpathSync.native(d).toLowerCase() === path.win32.resolve(d).toLowerCase(), 'Output folder was redirected');
  return d;
}
const writeNew = (dir, name, data) => fs.writeFileSync(path.join(dir, name), data, { flag: 'wx' });
module.exports = { ROOT, NO_WRITE, PathError, lexical, canonical, resolveAll, readStable, unchanged, freshFolder, writeNew, sha };
