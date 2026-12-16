/* Moon Video Lab Studio feature registry: the single list of what is integrated and how far it is proven.
   status: "usable"       works on explicitly selected local projects within the stated limits (tested on a NEW synthetic project, not only the sample)
           "example-only" labelled synthetic fixture, for learning and regression checks; never production input
           "not-integrated" proven only as a separate TEST tool on its fixed sample; not part of this extension yet (reason given) */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.STUDIO_REGISTRY = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var features = [
    { id: 'vocal-intake', group: 'lip-sync', status: 'usable', title: 'Bind a phone TextGrid and WAV into a per-frame mouth preview',
      entry: 'studio intake', origin: 'Vocal Cue Intake Studio - TEST (intake-core, alignment modules from API Coding Batch 02)',
      limits: 'Phone-level TextGrid you supply (no recognition). 24/25/30 fps. WAV: RIFF PCM 16-bit. Warnings and timing diagnostics must be reviewed.' },
    { id: 'vowel-dynamics', group: 'lip-sync', status: 'usable', title: 'Audio-guided vowel dynamics (newest feature)',
      entry: 'studio dynamics', origin: 'Moon Audio Guided Vowel Dynamics - TEST (vocal-envelope, vocal-dynamics, audio-guided-core)',
      limits: 'Mono 16-bit PCM, 8-48 kHz, 2-720 frames. Relative RMS energy only. Closures, consonants and closed vowels untouched. Unapproved patch; flat energy gives no patch. Stereo is refused (no downmix).' },
    { id: 'sing-plan', group: 'lip-sync', status: 'usable', title: 'Export baseline/candidate plans for the installed sing command',
      entry: 'studio sing-plan  ->  music-video.js sing PLAN.json [--compare NEW.mp4] [--run]', origin: 'Vocal Performance Studio - TEST (review-compare.plan)',
      limits: 'Still image + traced smile geometry, up to 10 s (installed sing rule). Preview/patch warnings must be resolved first. Rendering stays the installed command\'s job.' },
    { id: 'vocal-pair-frames', group: 'lip-sync', status: 'usable', title: 'Paired original/candidate singer PNG frames (Vocal Character + Vocal Dynamics Frame Sequence)',
      entry: 'studio pair-frames', origin: 'Moon Vocal Character Frame Sequence - TEST + Moon Vocal Dynamics Frame Sequence - TEST (sequence-pixels, installed sing_render)',
      limits: 'CPU, still image only (no moving-video tracking), even dimensions up to 3840x2160, 600 pairs, fresh folder; PNG only, no movie or audio output.' },
    { id: 'pair-verify', group: 'lip-sync', status: 'usable', title: 'Strict verification of any vocal pair-sequence folder',
      entry: 'studio pair-verify', origin: 'new; checks generalised from the Vocal Character Animation / Lip-Sync Player sources',
      limits: 'Read-only. Studio and earlier TEST pair exports. Still-image shots only. Identity = manifest SHA-256 you compare with your own record (optional --expect).' },
    { id: 'lip-sync-player', group: 'lip-sync', status: 'usable', title: 'Audio-synchronised lip-sync pair player (Vocal Character Animation Player + Lip-Sync Player)',
      entry: 'studio\\player\\index.html', origin: 'Moon Vocal Lip-Sync Player - TEST (generalised: no sample hash pins)',
      limits: 'Full-range exports (first frame 0 to last frame) only. Plays only the WAV bound in the manifest. Up to 720 pairs. Picture differences are not a quality score; a person must listen and watch.' },
    { id: 'frame-centre-seek', group: 'lip-sync', status: 'usable', title: 'Exact frame seeking on the audio clock (seek fix)',
      entry: 'vendor\\lipsync\\cue-playback.js (used by the player)', origin: 'Moon Vocal Cue Seek Fix - TEST',
      limits: 'Measured in headless Edge; other browsers may round differently (the fix tolerates up to half a frame).' },
    { id: 'synthetic-vocal-example', group: 'examples', status: 'example-only', title: 'Synthetic singer, TextGrid, modulated tone and geometry',
      entry: 'studio\\examples\\synthetic-vocal', origin: 'the earlier TEST fixtures (byte-exact)',
      limits: 'Generated oscillator and drawing, not singing or a real character. For learning and regression only.' },
    { id: 'depth-focus-frames', group: 'graphics', status: 'not-integrated', title: 'Depth-focus PNG frame sequence (newest feature)',
      entry: 'Moon Graphic Depth Focus Frame Sequence - TEST', origin: 'TEST only',
      limits: 'The plans are integrated (camera-direction, focus-direction), but drawing frames needs the Motion Renderer frame engine, beat bridge and a headless browser render page from 6 more TEST folders; that renderer route is not yet copied and re-proven here.' },
    { id: 'still-pair-player', group: 'animation', status: 'not-integrated', title: '120-pair still-animation review player (newest feature, GPT-owned)',
      entry: 'Moon Animation Pair Review Player - TEST', origin: 'TEST only',
      limits: 'Its source module pins one 120-pair sample manifest by hash; a general version has not been written or proven.' },
    { id: 'camera-direction', group: 'graphics', status: 'usable', title: 'Written camera directions -> verified parallax camera plan',
      entry: 'studio camera-direction', origin: 'Moon Graphic Camera Direction - TEST (unchanged parser + Parallax Studio compile)',
      limits: 'Music Motif Extension motion recipes only (Foundry graphics, not photos or video). Plan only: validated frame by frame by the unchanged Parallax Studio rules (its own margin rule), nothing drawn; frames are drawn in the Parallax / Depth Focus TEST studios.' },
    { id: 'focus-direction', group: 'graphics', status: 'usable', title: 'Written depth-of-field directions -> verified focus plan',
      entry: 'studio focus-direction', origin: 'Moon Graphic Focus Direction - TEST (unchanged parser + Depth Focus Studio compile)',
      limits: 'Needs the exact canonical camera plan from camera-direction. Plan only; nothing drawn.' },
    { id: 'synthetic-graphics-example', group: 'examples', status: 'example-only', title: 'Synthetic all-props motion recipe with camera and focus directions',
      entry: 'studio\\examples\\synthetic-graphics', origin: 'the earlier TEST fixtures (byte-exact)', limits: 'Generated props only. For learning and regression only.' }
  ];
  return Object.freeze({ version: '0.1.0', features: Object.freeze(features.map(Object.freeze)) });
});
