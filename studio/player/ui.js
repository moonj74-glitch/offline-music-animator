'use strict';
// Moon Video Lab Studio lip-sync player UI: generalised from Moon Vocal Lip-Sync Player - TEST ui.js (5488ebfb...).
// fps, frame count and size now come from the verified manifest; seeking uses the vendored CuePlayback.seekFrame, which carries the
// frame-centre seek fix, so the TEST copy's private seek workaround is gone. The audio element remains the master clock.
const $ = i => document.getElementById(i), S = StudioPairSource, P = CuePlayback, IDS = ['play', 'pause', 'reset', 'prev', 'next', 'scrub', 'changed', 'loop'];
let fEpoch = 0, aEpoch = 0, token = null, url = null, audio = null, ctl = null, wanted = null, shown = null, inflight = false, cur = 0;
const text = (i, t) => { $(i).textContent = t; };
function controls(on) { for (const i of IDS) $(i).disabled = !on; if (on) { $('play').disabled = !!ctl?.playing; $('pause').disabled = !ctl?.playing; } }
function clearPreview() { wanted = shown = null; for (const id of ['before', 'after']) { const c = $(id); c.getContext('2d').clearRect(0, 0, c.width, c.height); }
  text('request', '—'); text('display', '—'); text('metrics', ''); $('scrub').value = 0; }
function dropAudio() { aEpoch++; inflight = false; if (ctl) { ctl.dispose(); ctl = null; } if (url) { URL.revokeObjectURL(url); url = null; } audio = null; controls(false); clearPreview(); }
function frame(a, f) { cur = f; wanted = f; $('scrub').value = f; text('request', 'Audio clock ' + a.currentTime.toFixed(6) + ' s → frame ' + f + ' (floor(t × ' + token.fps + '))'); pump(); }
async function pump() {
  if (inflight || !token || !ctl || wanted === null || wanted === shown) return; const e = aEpoch, t = token; inflight = true;
  try { while (e === aEpoch && wanted !== null && wanted !== shown) { const f = wanted, p = await S.loadPair(t, f, () => e === aEpoch);
      try { if (e !== aEpoch) return;
        if (f !== wanted && audio.paused) continue; // a newer seek is wanted; only while it plays is a late frame better than none
        for (const [id, b] of [['before', p.a], ['after', p.b]]) { const g = $(id).getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy'; g.drawImage(b, 0, 0); }
        shown = f; const r = p.row; text('display', 'Displayed exact frame ' + f + ' · ' + (r.diffPixels ? 'changed' : 'unchanged (pixel-identical pair)'));
        text('metrics', r.diffPixels + ' differing pixels · largest channel difference ' + r.maxAbsDiff + ' · mouth controls original ' + r.baselineControls.join(' / ') + ' → candidate ' + r.candidateControls.join(' / '));
      } finally { p.close(); } } }
  catch (err) { if (e === aEpoch) { dropAudio(); text('audioStatus', 'Playback stopped: ' + err.message); } }
  finally { if (e === aEpoch) { inflight = false; if (wanted !== shown) pump(); } }
}
function onAudioStatus(c, s, e) {
  if (e !== aEpoch) return;
  if (s.state === 'error') { dropAudio(); text('audioStatus', 'Audio rejected: ' + s.reason); return; }
  if (s.state === 'ended' && $('loop').checked) { c.seekFrame(0); c.play().catch(err => { if (e === aEpoch) text('audioStatus', 'Loop restart failed: ' + err.message); }); return; }
  const words = { loading: 'Loading the verified WAV…', ready: 'Ready. Paused at the start.', starting: 'Starting…', playing: 'Playing: the audio element drives the frame.', paused: 'Paused.', ended: 'End of audio (last frame shown).', seeking: 'Seeking…', seeked: 'Paused at the chosen frame.' };
  if (words[s.state]) text('audioStatus', words[s.state] + (s.state === 'seeked' ? ' Requested ' + s.requested + ', clock frame ' + s.actual + '.' : ''));
  if (ctl === c && !$('scrub').disabled) controls(true);
}
function seekTo(f) { if (!ctl) return; try { ctl.seekFrame(f); } catch (err) { text('audioStatus', 'Seek failed: ' + err.message); } }
async function connectAudio() {
  dropAudio(); const e = aEpoch, f = $('wav').files[0];
  if (!token) { text('audioStatus', f ? 'WAV selected; waiting for the verified pair folder.' : 'Select the bound local WAV after the folder.'); return; }
  if (!f) { text('audioStatus', 'Select the WAV bound to this export (SHA-256 shown above).'); return; }
  try {
    text('audioStatus', 'Verifying WAV bytes and binding…'); const w = await S.verifyWav(f, token, () => e === aEpoch); if (e !== aEpoch) return;
    const a = new Audio(); a.preload = 'auto'; const u = URL.createObjectURL(w.blob); let c;
    c = P.createCuePlayback({ audio: a, fps: token.fps, totalFrames: token.totalFrames, raf: cb => requestAnimationFrame(cb), cancelRaf: id => cancelAnimationFrame(id),
      onFrame: fr => { if (e === aEpoch) frame(a, fr); }, onStatus: s => onAudioStatus(c, s, e) });
    audio = a; url = u; ctl = c;
    if (!(await c.loadLocal(u, e)) || e !== aEpoch) return;
    text('wavIdentity', 'WAV SHA-256 ' + w.sha256 + '\n' + w.info.sampleFrames + ' samples · ' + w.info.sampleRate + ' Hz · ' + w.info.channels + ' channel(s) · ' + w.info.bitsPerSample + '-bit · ' + token.totalFrames + ' frames at ' + token.fps + ' fps · element duration ' + a.duration + ' s');
    controls(true); seekTo(0);
  } catch (err) { if (e === aEpoch) { dropAudio(); text('wavIdentity', ''); text('audioStatus', 'Audio rejected: ' + err.message); } }
}
$('folder').addEventListener('click', () => { $('folder').value = ''; }); // so the same folder can be chosen again
$('folder').addEventListener('input', async () => {
  fEpoch++; token = null; dropAudio(); const e = fEpoch; text('identity', ''); text('wavIdentity', ''); $('changed').replaceChildren(); text('status', 'Verifying manifest, all PNG bytes and decoded pixels…');
  try {
    const t = await S.verifyFolder($('folder').files, $('expect').value.trim(), (n, m) => { if (e === fEpoch) text('status', 'Verified ' + n + ' of ' + m + ' pairs…'); }, () => e === fEpoch); if (e !== fEpoch) return;
    token = t; for (const id of ['before', 'after']) { $(id).width = t.width; $(id).height = t.height; $(id).style.aspectRatio = t.width + '/' + t.height; }
    $('scrub').max = t.totalFrames - 1;
    for (const n of [0, ...t.changedFrames]) { const o = document.createElement('option'); o.value = n; o.textContent = 'Frame ' + n + (t.changedFrames.includes(n) ? ' · changed' : ' · start'); $('changed').append(o); }
    text('status', 'Verified ' + t.checkedPairs + ' paired frames and ' + t.checkedPngFiles + ' PNG files. Review only; not approved.');
    text('identity', 'Manifest SHA-256 ' + t.manifestSHA256 + (t.expectMatched ? ' (matches the value you entered)' : ' (compare it with the one recorded when the export was made)') + '\n' + t.rootName + ' · ' + t.kind +
      '\n' + t.totalFrames + ' frames at ' + t.fps + ' fps · ' + t.width + '×' + t.height + ' · changed ' + (t.changedFrames.join(', ') || 'none') + ' · ' + t.unchangedPairs + ' pixel-identical pairs · outside-mouth pixels identical on all frames' +
      '\nBound WAV ' + t.audioBinding.sha256 + ' (' + t.sources.wav.name + ')\nApproval false · review required · no singing recognition');
    await connectAudio();
  } catch (err) { if (e === fEpoch) { token = null; text('status', 'Folder rejected: ' + err.message); } }
});
$('wav').addEventListener('input', () => connectAudio());
$('play').addEventListener('click', () => ctl && ctl.play().catch(err => text('audioStatus', 'Play failed: ' + err.message)));
$('pause').addEventListener('click', () => ctl && ctl.pause());
$('reset').addEventListener('click', () => seekTo(0));
for (const [id, d] of [['prev', -1], ['next', 1]]) $(id).addEventListener('click', () => token && seekTo(Math.max(0, Math.min(token.totalFrames - 1, cur + d))));
$('scrub').addEventListener('input', () => seekTo(Number($('scrub').value)));
$('changed').addEventListener('change', () => seekTo(Number($('changed').value)));
controls(false); text('status', 'Select one completed pair folder (made by studio pair-frames, or an earlier frame-sequence TEST export).'); text('audioStatus', 'Then select the WAV bound to that export.');
