# Moon Still Cutout Choreography Studio - TEST

`index.html` plans 1 to 8 actions for a character exported from Still Character Workshop v2, and previews every frame. `prepare-choreo.js` then puts that exact recipe and plan into a new folder, and `render-choreo.js` draws that folder as numbered pictures. Neither makes a movie.

    node prepare-choreo.js RECIPE.json PLAN.json NEW-FOLDER
    node render-choreo.js PREPARED-FOLDER NEW-FOLDER

- **RECIPE.json**: the v2 recipe, exactly as the workshop saved it (up to 12 MB). Changing one byte breaks its match with the plan.
- **PLAN.json**: the plan saved by the page (up to 64 KB, at most 480 frames).
- **NEW-FOLDER**: a name that does not exist yet, inside `C:\Users\jason`, never OneDrive and never the installed programs.

## What the prepared folder holds

- `layer-01-thighL.png` to `layer-10-foreR.png`: the ten pieces, byte for byte from the recipe, in drawing order.
- `plate.png` and `still.png`: the background and the character at rest.
- `scene-project.json`: the pieces, the artist's pivots, and one pose for every frame. Frame `i` sits at `(i + 0.5) / frames`. Angles are in degrees; body travel is a share of the picture's width and height.
- `recipe.json` and `plan.json`: exact copies.
- `Receipt.json`: SHA-256 of every file, the frame clock, the number of different poses, and all warnings. Always `approved: false`.

## The pictures

`frames/frame-000000.png` and on: 640 x 360, one for each frame, drawn by the Seam Review page in hidden Microsoft Edge with nothing sent online. At most 480 frames, as in a plan, and 300 MB. Picture `i` is shown from `i / fps` to `(i + 1) / fps`.

`Picture Sequence Manifest TEST.json` appears only when every picture is written and checked. It lists each picture's SHA-256, pose, action and time, the joint-gap counts and all warnings. Always `approved: false`. A folder that holds `INCOMPLETE - NOT FOR USE.json`, or has no manifest, is not finished.

The prepared folder must be exactly what this version of `prepare-choreo.js` makes. If anything in it was changed, added or removed, the renderer refuses; prepare again.

## When preparing refuses

It prints `NOT PREPARED`, gives the reason and leaves no folder when: the plan belongs to another recipe; a file is damaged or too large; a picture is not 640 x 360; a piece's visible pixels do not match the recipe's report; no joint moves; or the folder already exists. The recipe and plan are only read.

## Limits

The `scene` command refuses `scene-project.json`, so a still cannot pass for this motion. Pieces turn as flat cutouts: look at the joints in the page before using them. The original picture is known only by its SHA-256 and is not opened.
