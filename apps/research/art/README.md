# art/: the site's images, as Blender scripts

Every image on research.firstline.care is a still rendered by a Python script in this folder.
The scripts are the source: no `.blend` files are kept. A scene can be changed in a text
editor, reviewed in a diff, and rendered again on any machine with Blender 5.

| Script | Image | Used on |
| --- | --- | --- |
| `hero-clay.py` | `hero-clay` | Index hero |
| `article-scenes.py` | `intake`, `routing`, `look-first`, `unsure`, `two-models` (+ layers) | `medgemma-vs-falcon-arabic` |
| `_common.py` | | Shared helpers: palette, materials, shapes, camera, lights, render settings |
| `drafts/` | | Lo-fi sketches; `article-scenes.py` takes its shapes from here |

The hero glass and isometric directions and the first "two readers" article image were
dropped after review; they are in git history.

The images have a transparent background with soft contact shadows, so one file works on the
light and the dark theme (the theme toggle sets a class, so `prefers-color-scheme` in
`<picture>` would not follow it). The article figures also sit on a rounded plate in the
`--plate` colour (`styles/globals.css`: a grey-teal a step darker than the light page, a
near-black teal on the dark one). Without it, the pale clay and white paper disappeared on the
white page. `article-scenes.py` also deepens the draft pastels (`REMAP`) and adds a shadowless
back light, so each shape has a bright edge on the dark page.

## The article figures and their animations

`blender -b -P art/article-scenes.py -- --scene all` renders the five scenes at 1600 px,
128 samples (15-65 s each, about 5.5 minutes in all). A scene can render extra layers with
the same camera: full-frame transparent PNGs that stack exactly, so CSS can move one part
(`routing-unlit`, `look-first-card`, `unsure-mark`, `two-models-teal`, `two-models-coral`).
Each run also writes `art/.renders/<scene>.json`, the frame position (0-1) of the moving
parts. Copy those numbers into `POS` in `components/ArticleFigures.tsx` when a camera
changes.

The animations are CSS (`styles/globals.css`, "Figure motion"), each played once when the
figure scrolls into view. `components/FigureMotion.tsx` (about 30 lines, no library) sets
`data-anim` on each figure. Readers who prefer reduced motion, readers without JavaScript,
and figures already on screen at load see the final still:

- intake: the bubble, the half-way shape and the form card appear left to right;
- routing: the left tray flickers, the middle one lights and stays lit, the right flickers;
- look first: the flagged card rises off the stack and tips once;
- unsure: the question mark bobs twice;
- two models: the teal and coral glasses glide down the patient list and settle on their rows.

## Drafts

`drafts/lofi.py` holds quick clay sketches for choosing an idea before polishing it: 16 samples,
800 px, a few seconds each. `blender -b -P art/drafts/lofi.py -- --scene all` renders every
scene to `art/.renders/lofi-<scene>.png` (the scene list is in the file's docstring). The two
scenes with real text need `node art/drafts/textures.mjs` first: Blender can't shape Arabic, so
the text is drawn into PNGs with sharp and shown on planes (`image_plane` in `_common.py`).
`drafts/lofi3.py` (same flags) adds the AI magnifying glass (`ai_glass()`: chip handle, rim
traces or lens circuit; teal for MedGemma, coral for Falcon), ten specialty icons in trays,
and the routing, look-first, unsure and two-glasses scenes that use them. It imports the shapes
from `lofi.py`. Drafts are never committed as images.

## Rendering again

From `apps/research`:

```sh
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
$BLENDER -b -P art/hero-clay.py -- --width 1600      # writes art/.renders/hero-clay.png
node art/drafts/textures.mjs                        # the lens circuit, before article-scenes.py
$BLENDER -b -P art/article-scenes.py -- --scene all
```

- Cycles on the CPU, 64-160 samples with OpenImageDenoise: 20-40 s per scene at 1600x800 on a
  Mac mini (M-series). `--gpu` uses Metal, but its first run spends minutes compiling kernels,
  so the CPU is faster for one still.
- `--samples N` overrides the scene's default; `--width 800 --samples 32` gives a draft in a
  few seconds.
- `art/.renders/` is ignored by git: only the encoded files are committed.

Then encode (sharp is not a site dependency; install it once outside the repo):

```sh
npm i --prefix ~/.cache/firstline-art sharp@0.34.5
node art/encode.mjs                # every PNG in art/.renders/, or: node art/encode.mjs hero-clay
```

`encode.mjs` writes `public/images/<name>-800.avif|webp` and `-1600.avif|webp`. It fades the
alpha out over the last 7% of each edge (so a shadow never ends in a hard line) and pulls the
shadow catcher's faint noise to zero (AVIF turns it into visible blocks on a light page). Commit
the four files.

The images are served with a one-day cache and their names have no hash. When a change should
show at once, give the scene a new name (`hero-clay-2.py`) and update the reference.

## Adding an image to an article

1. Write `art/<name>.py`. Start from a similar scene: call `c.reset()`, `c.setup_render(args)`,
   build the objects with the helpers in `_common.py`, add `c.shadow_catcher()`, a camera and
   lights, and end with `c.render(args)`. Keep the 2:1 frame.
2. Render at 1600 wide and encode, as above. Check it on a light and a dark page.
3. In the article's `.mdx`, where the image belongs:

   ```mdx
   <Figure
     name="<name>"
     alt="Illustration: what it shows, in one plain sentence."
     caption="One plain line, or leave it out."
   />
   ```

   `Figure` and `Picture` are in `components/Picture.tsx`. They set `width`/`height` (no layout
   shift), lazy-load the image, and let the browser pick AVIF or WebP at 800 or 1600 px. The
   first image above the fold (the index hero) uses `<Picture … priority />` instead: eager,
   `fetchpriority="high"`.

## Style rules

- Abstract objects only: no text in the image, no faces, no national flags or political
  symbols, no real logos, no organisation names in file names, alt text or captions.
- The magnifying glass with a circuit in its lens is the AI model, in every picture (teal for
  MedGemma, coral for Falcon).
- Every article figure gets a caption that says what it shows.
- Colours from Firstline's palette (`PALETTE` in `_common.py`, from
  `packages/shared/src/theme/palette.ts`).
- Captions are plain and short. Decorative images get `alt=""`.

## Size budget

| Width | Per file |
| --- | --- |
| 800 px | 60 KB or less |
| 1600 px | 120 KB or less |

`encode.mjs` lowers the quality step by step until each file fits, and stops with an error if
it can't. The current files are well under (AVIF 3-21 KB, WebP 5-87 KB). No WebGL, three.js
or video: stills and CSS keep the pages fast (Lighthouse mobile on the index: 97 before the
hero, 96 with it).
