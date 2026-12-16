/* Perplexity mesh topology validator. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MeshAudit = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function bad(m) { throw new Error('MeshAudit: ' + m); }
  function dense(a, n, lo, hi, name) {
    if (!Array.isArray(a) || a.length < lo || a.length > hi) bad(name + ' must be an array of ' + lo + '..' + hi + ' entries');
    for (var i = 0; i < a.length; i++) if (!(i in a) || !Array.isArray(a[i]) || a[i].length !== n) bad(name + '[' + i + '] must be a dense array of ' + n);
    for (i = 0; i < a.length; i++) for (var j = 0; j < n; j++) if (!(j in a[i])) bad(name + '[' + i + '] has a hole');
  }
  function auditMesh(mesh) {
    if (!mesh || typeof mesh !== 'object' || Array.isArray(mesh)) bad('mesh must be a plain object');
    var pr = Object.getPrototypeOf(mesh), k = Object.keys(mesh);
    if ((pr !== Object.prototype && pr !== null) || k.length !== 2 || k.indexOf('vertices') < 0 || k.indexOf('triangles') < 0) bad('mesh must have exactly vertices and triangles');
    var V = mesh.vertices, T = mesh.triangles, i, j, n = V && V.length, m = T && T.length;
    dense(V, 3, 3, 512, 'vertices'); dense(T, 3, 1, 512, 'triangles');
    var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], seenV = new Map();
    for (i = 0; i < n; i++) {
      for (j = 0; j < 3; j++) {
        var c = V[i][j];
        if (typeof c !== 'number' || !isFinite(c) || c < -2 || c > 2) bad('vertex ' + i + ' coordinate ' + j + ' not finite in -2..2');
        if (c < min[j]) min[j] = c; if (c > max[j]) max[j] = c;
      }
      var key = V[i].map(function (c) { return Math.round(c / 1e-8); }).join(',');
      if (seenV.has(key)) bad('duplicate vertex coordinates: ' + seenV.get(key) + ' and ' + i);
      seenV.set(key, i);
    }
    var used = new Uint8Array(n), seenF = new Set(), dir = new Map(), minCross = Infinity, vol = 0, par = [], link = new Array(n);
    function find(x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; }
    for (i = 0; i < m; i++) {
      var f = T[i];
      for (j = 0; j < 3; j++) if (typeof f[j] !== 'number' || Math.floor(f[j]) !== f[j] || f[j] < 0 || f[j] >= n) bad('triangle ' + i + ' has an invalid index');
      if (f[0] === f[1] || f[1] === f[2] || f[0] === f[2]) bad('triangle ' + i + ' repeats a vertex index');
      var fk = f.slice().sort(function (a, b) { return a - b; }).join(',');
      if (seenF.has(fk)) bad('duplicate face (ignoring winding) at triangle ' + i);
      seenF.add(fk);
      var a = V[f[0]], b = V[f[1]], d = V[f[2]];
      var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      var cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      var cn = Math.sqrt(cr[0] * cr[0] + cr[1] * cr[1] + cr[2] * cr[2]);
      if (!(cn > 1e-8)) bad('triangle ' + i + ' is degenerate (cross norm ' + cn + ')');
      if (cn < minCross) minCross = cn;
      vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
      par[i] = i;
      for (j = 0; j < 3; j++) {
        used[f[j]] = 1;
        var p = f[j], q = f[(j + 1) % 3], r = f[(j + 2) % 3], dk = p * 1024 + q;
        if (dir.has(dk)) bad('directed edge ' + p + '->' + q + ' used twice (non-manifold or inconsistent winding)');
        dir.set(dk, i);
        (link[p] || (link[p] = [])).push([q, r]);
      }
    }
    for (i = 0; i < n; i++) if (!used[i]) bad('unused vertex ' + i);
    var edges = 0;
    dir.forEach(function (fi, dk) {
      var p = Math.floor(dk / 1024), q = dk % 1024, o = dir.get(q * 1024 + p);
      if (o === undefined) bad('edge ' + p + '-' + q + ' is not shared by exactly two opposite faces (open boundary)');
      if (p < q) edges++;
      var x = find(fi), y = find(o); if (x !== y) par[x] = y;
    });
    var roots = new Set(); for (i = 0; i < m; i++) roots.add(find(i));
    if (roots.size !== 1) bad('mesh has ' + roots.size + ' face-connected components');
    for (i = 0; i < n; i++) {
      var adj = new Map(), L = link[i];
      L.forEach(function (e) { (adj.get(e[0]) || adj.set(e[0], []).get(e[0])).push(e[1]); (adj.get(e[1]) || adj.set(e[1], []).get(e[1])).push(e[0]); });
      var start = L[0][0], prev = -1, cur = start, steps = 0;
      adj.forEach(function (nb, v) { if (nb.length !== 2) bad('vertex ' + i + ' link is not degree 2 at ' + v + ' (pinched)'); });
      do { var nb = adj.get(cur), nx = nb[0] !== prev ? nb[0] : nb[1]; if (nb[0] === nb[1]) nx = nb[0]; prev = cur; cur = nx; steps++; } while (cur !== start && steps <= adj.size);
      if (steps !== adj.size || adj.size !== L.length) bad('vertex ' + i + ' link is not a single cycle (pinched)');
    }
    if (!(vol > 1e-8)) bad('signed volume not positive: ' + vol);
    return { vertices: n, faces: m, edges: edges, euler: n - edges + m, components: 1, volume: vol, bounds: { min: min, max: max }, minCrossNorm: minCross };
  }
  return { auditMesh: auditMesh };
}));