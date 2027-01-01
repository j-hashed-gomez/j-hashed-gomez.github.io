# The CV site: "Still on"

The journey's `200 OK` sheet never closes: it is the page. Still in its own folder; moving it to the root is a later step, and nothing of the present site changes here.

## Open it

The page enters `../paquete.html`, and the finished journey (`8eefdbf`) is on `feature/paquete-scene-cloudblue`, not yet on `main`. To see both together:

```sh
rm -rf /tmp/cv2 && mkdir /tmp/cv2
git archive 8eefdbf | tar -x -C /tmp/cv2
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
| `journey/` | what the journey has to change, as a patch and in words |

The PDFs are the page printed with Chromium (`Page.printToPDF`, CSS page size). The drift test does not cover them: print again after changing the data.

## Footage

Every job moves. A loop has no cut and no dissolve: the scene's clock goes from one instant to another and back along `(1 - cos)/2` while the camera sways on a sine of the same period, so the frame after the last is the first. The instants are in `render/clips.mjs`, and again in `CLOCK` in `assets/page.js` so that entering the journey starts where the visitor was looking.

To render, outside the repository: serve a copy of the journey with `journey/journey.patch` applied on `127.0.0.1:8000` (or set `PORT`), copy `render/*` next to an empty `frames/`, then

    node loops.mjs d route arrival fleet city redhat mono atos ambar ibm mail mail-en tape   # and p
    python encode.py route-d route-p ...        # ffmpeg from imageio-ffmpeg, Pillow, numpy
    python motion.py media/*.mp4                # seam and flash estimate

`encode.py` lifts dark clips as a whole and writes AV1, an H.264 fallback (each under 500 KB) and the poster, which is frame 0.

## The change of era

When a job arrives, its line draws across with the cube at its head, the digits of the year that differ roll over from the job read before, and its scene opens from the same side: 0.6 s, no scroll taken, no word hidden. Not under reduced motion, without script or in print.

## What the journey would have to change

See `journey/JOURNEY.md`.

## What the rest of the site would have to change

- `/` and `/es/` become these pages; `index.html` stops redirecting to `resume.html`; `resume.html` becomes the stub here.
- `robots: noindex` goes; canonical addresses, `sitemap.xml` and social preview images are added.
- `resume.js`, `resume-graphs.js`, `estilos.css` and the CDN libraries can be removed once nothing else uses them.
- `platform.html` is not linked from here.

## Left out of `resume-data.js`

`tagline`, `status` (said as "Looking for: senior leadership"), `os_name`, `os_version`, `handle`, `log_lines`, `telemetry`, `ui_labels`, language percentages, certification highlights, Holoflota's highlights, decisions, stack, video and AR entry. Shortened in the identity block and the career list only: company names, and "Cantabria, Spain" to "Cantabria".
