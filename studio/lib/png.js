'use strict';
// Independent PNG decoder (derived from the Moon Vocal Character Frame Sequence TEST decoder) hardened for UNTRUSTED files:
// IHDR first and once, bounded dimensions, chunk bounds, CRC check, no interlace, inflate output capped at the exact expected size.
// 8-bit RGB (type 2) or RGBA (type 6) only. Returns BGR bytes (alpha must be opaque when present) to match OpenCV renderer hashes.
// With limits.rgba the picture must be RGBA, and its pixels are returned as they are, transparency included.
// encodeRgb() is a tiny writer used only to make synthetic test images (filter 0, no metadata).
const zlib = require('node:zlib');
const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), MAX_W = 3840, MAX_H = 2160;
const need = (v, m) => { if (!v) throw Error('PNG: ' + m); };
function decode(b, limits = {}) {
  need(Buffer.isBuffer(b) && b.length >= 57 && b.subarray(0, 8).equals(SIG), 'not a PNG file');
  let o = 8, W = 0, H = 0, ct = -1, seenIhdr = false, idat = [], idatBytes = 0, ended = false;
  while (o < b.length) {
    need(o + 12 <= b.length, 'truncated chunk'); const len = b.readUInt32BE(o), t = b.toString('latin1', o + 4, o + 8);
    need(len <= 0x7fffffff && o + 12 + len <= b.length && /^[A-Za-z]{4}$/.test(t), 'bad chunk bounds');
    const d = b.subarray(o + 8, o + 8 + len); need(zlib.crc32(b.subarray(o + 4, o + 8 + len)) === b.readUInt32BE(o + 8 + len), 'CRC mismatch in ' + t);
    if (!seenIhdr) { need(t === 'IHDR' && len === 13, 'IHDR must come first'); seenIhdr = true;
      W = d.readUInt32BE(0); H = d.readUInt32BE(4); ct = d[9];
      need(W >= 1 && H >= 1 && W <= (limits.maxWidth || MAX_W) && H <= (limits.maxHeight || MAX_H), 'dimensions out of bounds');
      need(d[8] === 8 && (ct === 2 || ct === 6) && d[10] === 0 && d[11] === 0 && d[12] === 0, 'only 8-bit RGB/RGBA, no interlace'); }
    else if (t === 'IHDR') need(false, 'duplicate IHDR');
    else if (t === 'IDAT') { idat.push(d); idatBytes += len; need(idatBytes <= b.length, 'IDAT size'); }
    else if (t === 'IEND') { ended = true; need(o + 12 + len === b.length, 'data after IEND'); break; }
    o += 12 + len;
  }
  need(ended && idat.length, 'missing IDAT or IEND');
  const bpp = ct === 6 ? 4 : 3, stride = W * bpp, want = H * (stride + 1);
  let raw; try { raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: want }); } catch { need(false, 'image data does not inflate to the declared size'); }
  need(raw.length === want, 'scanline length mismatch');
  const px = Buffer.alloc(H * stride);
  for (let y = 0; y < H; y++) { const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride; need(f <= 4, 'bad filter');
    for (let x = 0; x < stride; x++) { const r = raw[src + x], a = x >= bpp ? px[dst + x - bpp] : 0, up = y ? px[dst - stride + x] : 0, c = x >= bpp && y ? px[dst - stride + x - bpp] : 0;
      let v; if (f === 0) v = r; else if (f === 1) v = r + a; else if (f === 2) v = r + up; else if (f === 3) v = r + ((a + up) >> 1);
      else { const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c); v = r + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c); }
      px[dst + x] = v & 255; } }
  if (limits.rgba) { need(bpp === 4, 'an alpha channel is required'); return { width: W, height: H, rgba: px }; }
  const bgr = Buffer.alloc(W * H * 3);
  for (let i = 0, j = 0; i < px.length; i += bpp, j += 3) { if (bpp === 4) need(px[i + 3] === 255, 'transparent pixels are not supported'); bgr[j] = px[i + 2]; bgr[j + 1] = px[i + 1]; bgr[j + 2] = px[i]; }
  return { width: W, height: H, bgr };
}
function chunk(t, d) { const h = Buffer.alloc(8); h.writeUInt32BE(d.length, 0); h.write(t, 4, 'latin1'); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(Buffer.concat([h.subarray(4), d]))); return Buffer.concat([h, d, c]); }
function encodeRgb(W, H, rgb) {
  need(rgb.length === W * H * 3, 'rgb size'); const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.alloc(H * (W * 3 + 1)); for (let y = 0; y < H; y++) rgb.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  return Buffer.concat([SIG, chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
module.exports = { decode, encodeRgb };
