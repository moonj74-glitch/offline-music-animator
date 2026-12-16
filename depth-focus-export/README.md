# Installed Moon Graphic Depth Focus Frame Export

Use the exact animation source, unapproved camera plan and focus plan produced by the installed graphic editors. Select a fresh output location under an existing approved local C user folder (not the installed program folder or OneDrive). Example:

node music-video.js depth-focus SOURCE.json CAMERA_PLAN.json FOCUS_PLAN.json --first 0 --last 23 --out EXISTING_FOLDER

Inputs are distinct explicit absolute local JSON files. An exact compatible source/motion recipe, camera and focus binding is checked before rendering. The preflight validates every source frame, bounds the visible layers, time, cumulative pixels/bytes and disk usage, and refuses edited/forged bindings. The exporter uses the locally bundled creator-suite revision and existing headless Edge/Playwright, with no network, GPU or movie encoding. Outputs only a fresh indexed PNG sequence and complete manifest; on failure retains incomplete evidence instead of overwriting anything. Zero focus blur must match camera-only frame; selected blur can be visually unchanged and is reported. The actual renderer supports the explicit compatible Music Motif extension recipe, 24/25/30 FPS and bounded 2–240 frame ranges. It is not a general video blur tool. Existing originals remain untouched; visual review needed before production use.
