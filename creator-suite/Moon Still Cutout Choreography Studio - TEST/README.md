# Moon Still Cutout Choreography Studio - TEST

`index.html` plans 1 to 8 actions for a character exported from Still Character Workshop v2, and previews every frame. `prepare-choreo.js` then puts that exact recipe and plan into a new folder. It makes no movie.

    node prepare-choreo.js RECIPE.json PLAN.json NEW-FOLDER

- **RECIPE.json**: the v2 recipe, exactly as the workshop saved it (up to 12 MB). Changing one byte breaks its match with the plan.
- **PLAN.json**: the plan saved by the page (up to 64 KB, at most 480 frames).
- **NEW-FOLDER**: a name that does not exist yet, inside `C:\Users\jason`, never OneDrive and never the installed programs.

## What the folder holds

- `layer-01-thighL.png` to `layer-10-foreR.png`: the ten pieces, byte for byte from the recipe, in drawing order.
- `plate.png` and `still.png`: the background and the character at rest.
- `scene-project.json`: the pieces, the artist's pivots, and one pose for every frame. Frame `i` sits at `(i + 0.5) / frames`. Angles are in degrees; body travel is a share of the picture's width and height.
- `recipe.json` and `plan.json`: exact copies.
- `Receipt.json`: SHA-256 of every file, the frame clock, the number of different poses, and all warnings. Always `approved: false`.

## When it refuses

It prints `NOT PREPARED`, gives the reason and leaves no folder when: the plan belongs to another recipe; a file is damaged or too large; a picture is not 640 x 360; a piece's visible pixels do not match the recipe's report; no joint moves; or the folder already exists. The recipe and plan are only read.

## Limits

No renderer in this version reads `scene-project.json`. The `scene` command refuses it, so a still cannot pass for this motion. Pieces turn as flat cutouts: look at the joints in the page before using them. The original picture is known only by its SHA-256 and is not opened.
