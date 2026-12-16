"""Moon Studio pair-frames pixel bridge. Derived from Moon Vocal Character Frame Sequence - TEST/sequence-pixels.py (373e0e05...):
only change = import order, so it runs under the installed app's isolated python like sing.js.
Paired original/candidate PNG frames from two already-verified plans, using the actual Owner Batch 04 sing_render CPU path
(Smile + poses + composite, still image, no tracking) exactly as Moon Vocal Character Frame Review's frame-pixels.py does.
Usage: python sequence-pixels.py OUT_DIR SING_RENDER_DIR. Reads OUT_DIR/{baseline,candidate}-plan.json and sequence-request.json.
Writes only OUT_DIR/original/frame-NNNNNN.png, OUT_DIR/candidate/frame-NNNNNN.png and an append-only sequence-rows.jsonl
(one row per finished pair, so a failure leaves exact evidence). No ffmpeg, no movie, no audio output."""
import sys, json, hashlib, pathlib, time
out, engine = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
sys.path.insert(0, str(engine))
import sing_render as s  # first: it adds the lab site-packages (needed under the app's python -I -S, as sing.js runs it)
import numpy as np, cv2 as cv

t0 = time.monotonic()
def load(n): return json.loads((out / n).read_text(encoding='utf-8'))
a, b, req = load('baseline-plan.json'), load('candidate-plan.json'), load('sequence-request.json')
h256 = lambda x: hashlib.sha256(x).hexdigest()
image_bytes = np.fromfile(a['image'], dtype='uint8')
assert h256(image_bytes.tobytes()) == req['imageSha256'] and a['image'] == b['image'], 'image identity changed'
dry = [s.run({**p, 'output': '', 'bin': ''}) for p in (a, b)]  # renderer's own preflight; returns before any encoder exists
source = cv.imdecode(image_bytes, cv.IMREAD_COLOR)  # identical decode to sing_render.run
rig_a, rig_b = s.Smile(source, a), s.Smile(source, b)
assert rig_a.rect == rig_b.rect
x0, y0, x1, y1 = (int(v) for v in rig_a.rect)
outside = np.ones(source.shape[:2], bool); outside[y0:y1, x0:x1] = False
first, last, total, stop = req['first'], req['last'], 0, req.get('stopAfterPairs')
pa_all, pb_all = list(s.poses(a)), list(s.poses(b))
assert len(pa_all) == len(pb_all) == a['frames'] == b['frames'] and 0 <= first < last < a['frames'], 'range outside the plan'
(out / 'original').mkdir(); (out / 'candidate').mkdir()
rows = open(out / 'sequence-rows.jsonl', 'x', encoding='utf-8')
(out / 'renderer-preflight.json').open('x', encoding='utf-8').write(json.dumps(dict(rendererDryRun=dry, mouthRect=[x0, y0, x1, y1], width=int(source.shape[1]), height=int(source.shape[0]))))
for i, f in enumerate(range(first, last + 1)):
    if stop is not None and i == stop: raise RuntimeError('Injected test failure after %d pairs' % i)
    if time.monotonic() - t0 > req['maxSeconds']: raise RuntimeError('Time budget exceeded')
    pa, pb = pa_all[f], pb_all[f]
    v = s.composite(source.copy(), rig_a, rig_a.pose(*pa), None, None)
    w = s.composite(source.copy(), rig_b, rig_b.pose(*pb), None, None)
    d = np.any(v != w, axis=2)
    name, row = 'frame-%06d.png' % i, dict(index=i, frame=f, baselineControls=[float(x) for x in pa], candidateControls=[float(x) for x in pb],
        rawBaselineSha256=h256(v.tobytes()), rawCandidateSha256=h256(w.tobytes()), diffPixels=int(d.sum()), maxAbsDiff=int(np.abs(v.astype(int) - w).max()),
        outsideMouthUnchanged=bool(np.array_equal(v[outside], source[outside]) and np.array_equal(w[outside], source[outside])))
    for tag, img in (('original', v), ('candidate', w)):
        ok, png = cv.imencode('.png', img); assert ok
        data = png.tobytes(); total += len(data)
        if total > req['maxBytes']: raise RuntimeError('PNG byte budget exceeded')
        with open(out / tag / name, 'xb') as fh: fh.write(data)
        row[tag] = dict(name=tag + '/' + name, bytes=len(data), sha256=h256(data))
    rows.write(json.dumps(row) + '\n'); rows.flush()
rows.close()
print(json.dumps(dict(pairs=last - first + 1, bytes=total)))
