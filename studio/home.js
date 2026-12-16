// Studio home page: renders the feature registry table.
'use strict';
for (const f of STUDIO_REGISTRY.features) { const tr = document.createElement('tr');
  for (const [v, cls] of [[f.status, f.status], [f.title, ''], [f.entry, ''], [f.limits, '']]) { const td = document.createElement('td'); td.textContent = v; if (cls) td.className = cls; tr.append(td); }
  document.getElementById('rows').append(tr); }
