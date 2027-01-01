# The CV site: "Still on"

The journey's `200 OK` sheet never closes: it is the page. Still in its own folder; moving it to the root is a later step, and nothing of the present site changes here.

## Open it

The page enters `../paquete.html`. Serve the joined journey (`feature/paquete-phase-7` until it is in `main`) and this folder together, from any static server:

```sh
mkdir cv-preview
git archive origin/feature/paquete-phase-7 | tar -x -C cv-preview
git archive origin/feature/cv-build-2 cv-build-2 | tar -x -C cv-preview
(cd cv-preview && git apply cv-build-2/journey/journey.patch)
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

Nothing runs backwards and nothing loops: each fragment plays once, the scene forwards and the camera to a rest. Every fragment has a poster (its first frame), on screen before, during and after. A held scene then goes on living: `assets/page.js` copies the bright parts of its last frame onto canvases over it. In most scenes a band of light runs across them, always the same way, starting and ending off the picture; in the city and the corridor the small lights come on here and there instead. Off with reduced motion and with the pause. The instants are in `render/clips.mjs`, and again in `CLOCK` in `assets/page.js` so that entering the journey starts where the visitor was looking.

To draw everything again, for instance when the scenes in polish are merged:

```sh
HOST=<loopback address> cv-build-2/render/all.sh <empty work dir> [branch with a newer scene ...]
```

One scene alone: `ONLY="atos" HOST=… cv-build-2/render/all.sh <empty work dir>`, with the names of `render/clips.mjs` (`tape` is 1986, `atos` 2016, `monolith` 2019; `ibm`, `mail`, `atos` and `redhat` have words in them, so each also has an `-en` clip). `MAIN=<commit>` pins the journey it draws.

It copies the journey (`MAIN`: `origin/feature/paquete-phase-7` while it is ahead of `main`, otherwise `origin/main`), lays the branches over it, applies `journey/journey.patch` and `render/hooks.patch`, serves the copy, renders 32 sets, encodes them (ffmpeg from the `imageio-ffmpeg` package, Pillow, numpy: set `PY` to a Python that has them), estimates flashes and copies the result into `assets/media/`. About 25 minutes. `render/pages.mjs` then makes the PDFs and the cards of shared links from the built page.

## The card of a pasted address

`/`, `/es/`, `resume.html` and (through `journey.patch`) `paquete.html` carry their Open Graph and
Twitter tags in the HTML. The pictures are `assets/card-{en,es,journey}-v1.jpg`, 1200×630, drawn by
`render/pages.mjs` from the footage; the words sit inside the middle square. Chats keep a picture
by its address, so a new picture needs a new `CARD` version in `build.mjs` (and in the tags of
`resume.html` and `journey.patch`; the tests say if one is left behind). Robots run no script, so
whoever pastes `/` gets the English card.

## Languages

English at `/`, Spanish at `/es/`. A small script at the top of both, before anything is painted,
gives a visitor who comes back what they had: `?lang`, then the cookie `selectedLanguage` (the
present site's and the journey's). The language link carries `?lang`, which is written to the cookie
and taken off the address. A first visit, a search engine and a browser without script get `/` in
English. `/es/` is asked for by name, so a cookie alone never takes anybody away from it.

## The change of era

When a job arrives, its line draws across, the digits of the year that differ roll over from the job read before, and an edge of the era's light crosses the scene, which is already there. 0.6 s, no scroll taken, no word hidden. Not under reduced motion, without script or in print.

## Tests

```sh
node --test cv-build-2/test/*.test.mjs
```

## What the journey would have to change

See `journey/JOURNEY.md`.

## The move to the root (not done yet)

Once the joined journey is in `main`, on a branch:

```sh
sh cv-build-2/move/move.sh
node _cv/move/linkcheck.mjs && node --test _cv/test/*.test.mjs paquete/_tests/*.test.mjs
```

It applies `journey/journey.patch` with the new addresses, puts the pages at `/` (English, as today) and `/es/`, the assets at `/assets/`, writes `resume.html` (a stub that takes `#section-…` links, `?lang` and the old language cookie to their place) and `sitemap.xml` without the journey, drops `noindex` from the CV pages only, and moves sources, tests and READMEs to `_cv/`, which GitHub Pages does not publish. It commits nothing, and lists the files of the old site that are no longer used without deleting them.

## Left out of `resume-data.js`

`tagline`, `status` (said as "Looking for: senior leadership"), `os_name`, `os_version`, `handle`, `log_lines`, `telemetry`, `ui_labels`, language percentages, certification highlights, Holoflota's highlights, decisions, stack, video and AR entry. Shortened in the identity block and the career list only: company names, and "Cantabria, Spain" to "Cantabria".
