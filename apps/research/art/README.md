# art/: the site's images, as Blender scripts

Every image on research.firstline.care is a still rendered by a Python script in this folder.
The scripts are the source: no `.blend` files are kept. A scene can be changed in a text
editor, reviewed in a diff, and rendered again on any machine with Blender 5.

| Script | Image | Used on |
| --- | --- | --- |
| `hero-clay.py` | `hero-clay` | Index hero |
| `hero-glass.py` | `hero-glass` | Not used (direction (b) for review) |
| `hero-iso.py` | `hero-iso` | Not used (direction (c) for review) |
| `article-two-readers.py` | `article-two-readers` | `medgemma-vs-falcon-arabic`, after "Why I ran this" |
| `_common.py` | | Shared helpers: palette, materials, shapes, camera, lights, render settings |

The images have a transparent background with soft contact shadows, so one file works on the
light and the dark theme (the theme toggle sets a class, so `prefers-color-scheme` in
`<picture>` would not follow it).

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

- Abstract objects only: no text in the image, no faces, no flags or political symbols, no real
  logos, no organisation names in file names, alt text or captions.
- Colours from Firstline's palette (`PALETTE` in `_common.py`, from
  `packages/shared/src/theme/palette.ts`).
- Captions are plain and short. Decorative images get `alt=""`.

## Size budget

| Width | Per file |
| --- | --- |
| 800 px | 60 KB or less |
| 1600 px | 120 KB or less |

`encode.mjs` lowers the quality step by step until each file fits, and stops with an error if
it can't. The current files are well under (AVIF 8-21 KB, WebP 16-87 KB). No WebGL, three.js
or video: stills keep the pages as fast as they were (Lighthouse mobile 97 before the hero,
96 with it).
