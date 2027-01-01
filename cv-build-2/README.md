# The CV site: "Still on"

The journey's `200 OK` sheet never closes: it is the page. Still in its own folder; moving it to the root is a later step, and nothing of the present site changes here.

## Open it

The page enters `../paquete.html`. Serve the journey of `main` and this folder together, from any static server:

```sh
mkdir cv-preview
git archive origin/main | tar -x -C cv-preview
git archive origin/feature/cv-build-2 cv-build-2 | tar -x -C cv-preview
python3 -m http.server -d cv-preview          # then open /cv-build-2/ and /cv-build-2/es/
```

## Files

| | |
|---|---|
| `build.mjs` | writes `index.html` and `es/index.html` from `../resume-data.js` |
| `test/` | the pages are up to date with the data; nothing committed names a local address |
| `assets/` | stylesheet, script, fonts (OFL), fragments, posters, PDFs |
| `resume.html` | what the site's `resume.html` would become |
| `render/` | how the fragments were made |
| `journey/` | what the journey has to change, as a patch and in words |

The PDFs are the page printed with Chromium (`render/pages.mjs`). The tests do not compare them with the data: print again after changing it.

## Footage

Nothing runs backwards and nothing loops: each fragment plays once, the scene forwards and the camera to a rest, and holds its last frame, which then breathes. Every fragment has a poster (its first frame), which is on screen before, during and after. The instants are in `render/clips.mjs`, and again in `CLOCK` in `assets/page.js` so that entering the journey starts where the visitor was looking.

To draw everything again, for instance when the scenes in polish are merged:

```sh
HOST=<loopback address> cv-build-2/render/all.sh <empty work dir> [branch with a newer scene ...]
```

It copies the journey of `main`, lays the branches over it, applies `journey/journey.patch` and `render/hooks.patch`, serves the copy, renders 26 sets, encodes them (ffmpeg from the `imageio-ffmpeg` package, Pillow, numpy: set `PY` to a Python that has them), estimates flashes and copies the result into `assets/media/`. `render/pages.mjs` then makes the PDFs and the images of shared links from the built page.

## The change of era

When a job arrives, its line draws across, the digits of the year that differ roll over from the job read before, and an edge of the era's light crosses the scene, which is already there. 0.6 s, no scroll taken, no word hidden. Not under reduced motion, without script or in print.

## Tests

```sh
node --test cv-build-2/test/*.test.mjs
```

## What the journey would have to change

See `journey/JOURNEY.md`.

## What the rest of the site would have to change

- `/` and `/es/` become these pages; `index.html` stops redirecting to `resume.html`; `resume.html` becomes the stub here.
- `robots: noindex` goes; canonical addresses, `sitemap.xml` and social preview images are added.
- `resume.js`, `resume-graphs.js`, `estilos.css` and the CDN libraries can be removed once nothing else uses them.
- `platform.html` is not linked from here.

## Left out of `resume-data.js`

`tagline`, `status` (said as "Looking for: senior leadership"), `os_name`, `os_version`, `handle`, `log_lines`, `telemetry`, `ui_labels`, language percentages, certification highlights, Holoflota's highlights, decisions, stack, video and AR entry. Shortened in the identity block and the career list only: company names, and "Cantabria, Spain" to "Cantabria".
