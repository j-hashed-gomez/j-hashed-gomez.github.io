# What the journey (`paquete.html`, `paquete/`) needs

Nothing here is applied: the journey is not edited in this branch. `journey.patch` is the exact
change, made against `feature/paquete-phase-7` (it applies at `efd896a` and at `824e5af`, which has the new Spectrum). From the repository root:

    git apply cv-build-2/journey/journey.patch

It loads its three fonts from `cv-build-2/assets/fonts/`. When the page moves to the root, change
`cv-build-2/` in the patch (and in the page's `../paquete.html` links) to match.

## 1. The two sheets coincide

The sheet at the end of the journey is `#response` (`10-arrival.sheet.js`), not `#finale`.

| | wide | tall (phone) |
|---|---|---|
| left / top | 18 / 52 px | 10 px / 46 + route + 4 |
| width | clamp(400px, 33.4vw, 580px) | viewport - 20 |
| bottom | 68 px | 58 px |

`route` is 36% of the height, at least 230 px (30% and 170 px when the height is 700 px or less).

Same panel (`#0b1020`, border `#252d45`, radius 10), same three fonts, same status line (only
`200 OK` in green), same name and role. The journey also names its words (`#arrival`, its header and its route bar) so that they leave before
the page's arrive, and only the picture crosses. Both name the panel `view-transition-name: sheet` and
declare `@view-transition { navigation: auto }` (not under reduced motion), so that a browser with
cross-document view transitions turns one into the other. Others just navigate.

Both show the status line alone: the patch hides the other headers on screen (the response and the
capture keep them). Left different on purpose: the response's body is the whole CV as text, the
page's is the summary, so the two cross-fade over the same rectangle.

A browser may refuse a transition (for instance when the journey is left while loading). The page
catches that; the patch adds no script for it.

## The wall between the two pictures

Entering from a job, the page leaves that scene's picture full screen and hands it over
(`sessionStorage`, key `cv-frame`). `paquete.html` lays it over its own loading card until
`body[data-ready]` says the first frame is drawn (20 s at most), so no black card comes between two
pictures of the same thing. The door to the whole journey (`at=0`) hands over the map, so that no loading card comes between it and 1986.

## 2. Back to the job of the era

- `#btn-cv` follows the journey: `cv-build-2/#<job id>` (`cv-build-2/es/#<job id>` in Spanish), the
  job being the one that starts in the year on screen; `#root` in 1986.
- "View CV" (`#btn-see` and the link in the response) opens the top of the page in that language.

## 3. Clean mode, for rendering

`?clean=1` hides everything but the canvas and gives the camera the whole frame. The camera hooks
the footage needs (`window.__sway`, `__orbit`, `__crack`) are not part of this patch: they are in
`render/hooks.patch`, which `render/all.sh` applies to a throwaway copy only.

## The journey's own card

`paquete.html` gets Open Graph and Twitter tags (title, description, `assets/card-journey-v1.jpg`),
so that its address pasted in a chat shows what it is. It stays `noindex, nofollow`.
