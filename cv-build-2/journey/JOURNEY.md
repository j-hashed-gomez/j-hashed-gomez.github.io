# What the journey (`paquete.html`, `paquete/`) needs

Nothing here is applied: the journey is not edited in this branch. `journey.patch` is the exact
change, made against `8eefdbf`. From the repository root:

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
`200 OK` in green), same name and role. Both name the panel `view-transition-name: sheet` and
declare `@view-transition { navigation: auto }` (not under reduced motion), so that a browser with
cross-document view transitions turns one into the other. Others just navigate.

Left different on purpose: the response keeps its real `Content-Length` and `Connection: close`,
and its body is the whole CV as text; the page says `Connection: keep-alive` and shows the summary.

## 2. Back to the job of the era

- `#btn-cv` follows the journey: `cv-build-2/#<job id>` (`cv-build-2/es/#<job id>` in Spanish), the
  job being the one that starts in the year on screen; `#root` in 1986.
- "View CV" (`#btn-see` and the link in the response) opens the top of the page in that language.

## 3. Clean mode, for rendering

`?clean=1` hides everything but the canvas and gives the camera the whole frame. `window.__sway =
[x, y, z, yaw, pitch]` moves the camera from where the scene put it; `render/loops.mjs` uses it.
`render/` needs both.
