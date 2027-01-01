# The CV site: "Still on"

The journey's `200 OK` sheet never closes: it is the page. English is at `/`, Spanish at `/es/`.
This folder is what the site is made with; it starts with `_`, so GitHub Pages does not publish it.

## Change the CV

Edit `resume-data.js` (at the root), then:

```sh
node _cv/build.mjs                                   # index.html, es/index.html, sitemap.xml
node _cv/move/linkcheck.mjs                          # every local link and #anchor resolves
node --test _cv/test/*.test.mjs paquete/_tests/*.test.mjs
```

The PDFs and the cards of shared links are made from the built page: serve the repository on a
loopback address and run `BASE=<address> node _cv/render/pages.mjs`. The tests do not compare the
PDFs with the data: print again after changing it.

## Files

| | |
|---|---|
| `build.mjs` | writes the two pages and the sitemap from `../resume-data.js` |
| `test/` | pages up to date with the data, no asset nobody asks for, cards, no local address |
| `render/` | how the footage, the PDFs and the cards are made |
| `move/linkcheck.mjs` | the link check |
| `journey/JOURNEY.md` | what the journey does for the CV |

Outside: `assets/` (stylesheet, script, fonts (OFL), footage, posters, cards, PDFs) and
`resume.html`, written by hand, which takes old links (`#section-…`, `?lang`, the language cookie)
to their place.

## Footage

Nothing runs backwards and nothing loops: each fragment plays once, the scene forwards and the camera to a rest. Every fragment has a poster (its first frame), on screen before, during and after. A held scene then goes on living: `assets/page.js` copies the bright parts of its last frame onto canvases over it. In most scenes a band of light runs across them, always the same way, starting and ending off the picture; in the city and the corridor the small lights come on here and there instead. Off with reduced motion and with the pause. The instants are in `render/clips.mjs`, and again in `CLOCK` in `assets/page.js` so that entering the journey starts where the visitor was looking.

To draw everything again:

```sh
HOST=<loopback address> _cv/render/all.sh <empty work dir> [branch with a newer scene ...]
```

One scene alone: `ONLY="atos" HOST=… _cv/render/all.sh <empty work dir>`, with the names of `render/clips.mjs` (`tape` is 1986, `atos` 2016, `monolith` 2019; `ibm`, `mail`, `atos` and `redhat` have words in them, so each also has an `-en` clip).

It copies the checkout's last commit (or `MAIN=<commit>`), lays the branches over it, applies `render/hooks.patch` to that throwaway copy, serves it, renders 32 sets, encodes them (ffmpeg from the `imageio-ffmpeg` package, Pillow, numpy: set `PY` to a Python that has them), estimates flashes and copies the result into `assets/media/`. About 25 minutes.

## The card of a pasted address

`/`, `/es/`, `resume.html` and `paquete.html` carry their Open Graph and
Twitter tags in the HTML. The pictures are `assets/card-{en,es,journey}-v1.jpg`, 1200×630, drawn by
`render/pages.mjs` from the footage; the words sit inside the middle square. Chats keep a picture
by its address, so a new picture needs a new `CARD` version in `build.mjs` (and in the tags of
`resume.html` and `paquete.html`; the tests say if one is left behind). Robots run no script, so
whoever pastes `/` gets the English card.

## Languages

English at `/`, Spanish at `/es/`. A small script at the top of both, before anything is painted,
gives a visitor who comes back what they had: `?lang`, then the cookie `selectedLanguage` (the
present site's and the journey's). The language link carries `?lang`, which is written to the cookie
and taken off the address. A first visit, a search engine and a browser without script get `/` in
English. `/es/` is asked for by name, so a cookie alone never takes anybody away from it.

## The change of era

When a job arrives, its line draws across, the digits of the year that differ roll over from the job read before, and an edge of the era's light crosses the scene, which is already there. 0.6 s, no scroll taken, no word hidden. Not under reduced motion, without script or in print.

## Left out of `resume-data.js`

`tagline`, `status` (said as "Open to: senior leadership roles"), `os_name`, `os_version`, `handle`, `log_lines`, `telemetry`, `ui_labels`, language percentages, certification highlights, Holoflota's highlights, decisions, stack, video and AR entry. Shortened in the identity block and the career list only: company names, and "Cantabria, Spain" to "Cantabria".
