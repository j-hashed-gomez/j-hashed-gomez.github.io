# CV redesign, prototype 2: "Still on"

The journey's `200 OK` sheet never closes: it is the page. A laboratory folder; nothing of the present site changes and this branch is not meant to be merged.

## Open it

The page enters `../paquete.html`, and eras 4 to 10 of the journey are on `feature/paquete-phase-5`, not yet on `main`. To see both together:

```sh
rm -rf /tmp/cv2 && mkdir /tmp/cv2
git archive origin/feature/paquete-phase-5 | tar -x -C /tmp/cv2
git archive origin/feature/cv-build-2 cv-build-2 | tar -x -C /tmp/cv2
python3 -m http.server 8000 --bind 127.0.0.1 -d /tmp/cv2
# http://127.0.0.1:8000/cv-build-2/      English
# http://127.0.0.1:8000/cv-build-2/es/   Spanish
```

## Files

| | |
|---|---|
| `build.mjs` | writes `index.html` and `es/index.html` from `../resume-data.js` |
| `test/drift.test.mjs` | `node --test cv-build-2/test/drift.test.mjs` |
| `assets/` | stylesheet, script, fonts (OFL), fragments, posters, PDFs |
| `resume.html` | what the site's `resume.html` would become |
| `render/` | how the fragments were made |

The PDFs are the page printed with Chromium (`Page.printToPDF`, CSS page size). The drift test does not cover them: print again after changing the data.

## Footage

`render/clips.mjs` draws each loop frame by frame from `paquete.html?t=…&q=2` on the GPU; `render/encode.py` (ffmpeg from the `imageio-ffmpeg` package, Pillow) dissolves the tail into the head, turns the loop to open on its poster and encodes AV1 with an H.264 fallback under 500 KB.

They expect a working directory outside the repository, with `frames/` and `media/`, serving a **copy** of the journey on `127.0.0.1:8791` with one line added at the top of `reserved()` in `paquete/core/ui.js`, so that no words move the camera:

```js
if (location.search.includes('clean=1')) return { top: 0, bottom: innerHeight, words: null };
```

Then `node clips.mjs d route city mono mail mail-en tape`, the same with `p` (phone), and `python encode.py route-d route-p …`.

Stills of the jobs without a fragment, at these instants, saved as WebP: 2006 30, 2011 56, 2016 80, 2021 115, 2025 155, 2026 160.3. The dark ones were lifted with a gamma of 1.1 to 1.6 until their median luma reached 15%.

## What the journey would have to change

1. Merge phases 5 onwards, so every `?at=` exists.
2. "Go to the CV", in the header and in the finale, should go to `/#<job id of the era on screen>` (`/es/` in Spanish), not to `resume.html`.
3. A finished journey should lead to `/`, whose first screen is its own last frame.
4. A clean mode (the line above) in the engine itself, so footage can be rendered without patching a copy.
5. Show the poster of the era while it boots, so that entering from a fragment never passes through an empty loading screen.

## What the rest of the site would have to change

- `/` and `/es/` become these pages; `index.html` stops redirecting to `resume.html`; `resume.html` becomes the stub here.
- `robots: noindex` goes; canonical addresses, `sitemap.xml` and social preview images are added.
- `resume.js`, `resume-graphs.js`, `estilos.css` and the CDN libraries can be removed once nothing else uses them.
- `platform.html` is not linked from here.

## Left out of `resume-data.js`

`tagline`, `status` (said as "Looking for: senior leadership"), `os_name`, `os_version`, `handle`, `log_lines`, `telemetry`, `ui_labels`, language percentages, certification highlights, Holoflota's highlights, decisions, stack, video and AR entry. Shortened in the identity block and the career list only: company names, and "Cantabria, Spain" to "Cantabria".
