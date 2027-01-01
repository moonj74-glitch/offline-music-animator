# Perplexity Computer | Model: GPT-6.3 Astra

Base: 7c8bf95cba2a1765a0392608e32626cc3983328f. Linux, Node 20.20.2, FFmpeg 8.0.1.
Run: `node --test tests/animator.test.js tests/rough-cut.test.js tests/song-length.test.js shotlist-adapter.test.js`

Same 40 tests: base with new tests only, 35 passed / 3 failed / 2 skipped.
Final: 38 passed / 0 failed / 2 skipped.

On base the one-second picture rendered with both a 1.4-second song and a
0.6-second song. Neither console nor rough-cut report disclosed the missing
0.4 seconds or added silence. Standalone animator also failed to warn for
0.041 seconds cut at 25 fps. All three now pass. Equal length, exactly one
frame longer and half a frame shorter stayed quiet before and after.

Both lossless checks passed before and after. For a generated 48 kHz mono
16-bit WAV, decoded ALAC matched the first 48,000 samples byte for byte.
With the short song, all 28,800 samples matched, followed by 19,200 zeros.
The existing render command, timing and codecs are unchanged. Reporting
counts decoded audio samples with ffprobe and reports uncertainty if unavailable.

Skipped in both runs:

- refuses output through a junction outside the approved user folder (Windows path rule)
- renders synthetic media with NVENC when the encoder is usable (NVENC unavailable)

No Windows, real project media, other source formats for sample identity,
or unrelated test suites tested. No purchase or paid API call.
