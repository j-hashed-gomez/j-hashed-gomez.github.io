# Proposal C: the response

## 1. The idea

**The journey is the night the request crossed; the page is the `200 OK` it delivers, a sheet of daylight you read from today down to the root cause, a Spectrum in 1986, where every job is a window back into that night.**

It is his because nobody else has this request: `GET /jose`, these twenty bytes, these ten eras, and a closing line the journey already says: "Root cause: in 1986, my parents gave me a Spectrum." An SRE reads a trace downwards until he finds the cause. The page is that reading.

## 2. Top to bottom

**First screen, desktop.** A thin bar: `200 OK  GET /jose`, language, GitHub, LinkedIn. Left, on paper: the name very large; `DevOps · SRE · Tech Lead`, 20+ years in IT; one sentence from his profile; the availability line; Contact and PDF; email, location, remote, B2B. Right, a tall dark window: a still of the journey's final route, all ten eras on one line, with two doors, **Travel the journey** (3 min) and **Read**. On the seam between night and paper sits the cube, drawn in CSS, its faces carrying the real bytes of `GET /jose HTTP/1.1`. Along the bottom, **forty years to scale**: each segment as wide as its months, a dashed stretch from 1986 to 2006, every segment a link.

**First screen, phone.** The same order in one column: name, role, availability, Contact/PDF, the window with the whole route, both doors, the ruler. The long sentence moves down.

**What moves.** The cube turns as you scroll, and only then. Nothing plays by itself.

**Then, in order:**
1. **The career, newest first.** A line in the era's colour runs down the left with the small cube riding it. Each job: a huge year, dates, title, company, description, bullets, stack; beside it, its window. The line draws and the window's aperture opens as you reach them (scroll-driven), so you see the packet arrive where you are. The three latest jobs get tall windows; older ones are shorter, their bullets folded (open in print).
2. **Root cause, 1986.** The first paragraph of "About me", verbatim, beside the Spectrum window.
3. **Now.** The other two "About" paragraphs and his photo.
4. **Things you can open.** Holoflota (its poster, video on demand, AR link) and the platform architecture.
5. **Credentials.** Certifications in full, training folded, languages in words, skills as four lines.
6. **Contact.** Email first, then the form, LinkedIn, GitHub, PDF.

On the phone each window sits between its year and its text, bleeding off the right edge.

## 3. Where journey and page meet

- **Entering.** The first door starts at 1986. Each job's window links to `paquete.html?at=…` for its own stage (2022 is `at=127.6`). A cross-document view transition grows the window to full screen; the journey's loading screen shows that same still until its first frame is drawn, then it starts to move.
- **Returning.** Back, or "Go to the CV" at any moment, lands on `/#<job>` for the era on screen, and the scene folds into its window. The journey's finale links to `/`.
- **Changes needed in the journey:** that boot still, the link target, the transition names. Eras 4, 5 and 7–10 must be merged before their windows can open.
- **No WebGL:** the stills stay; "Enter" and "Travel" are hidden. **No JavaScript:** everything reads; the journey's own notice sends you back.

## 4. Type, colour, light, matter, space

- **Type.** Source Serif 4, variable, one self-hosted 54 KB file (OFL). Name `clamp(44px, …, 124px)`, weight 640, tracking −0.028em; year 112px, weight 300; body 17–19px/1.5. The system monospace only for bytes, dates and stacks.
- **Colour.** Paper `#F4F1EA`, ink `#14171F`, secondary `#50545E`, night `#04060D`, link `#1744B8`, OK `#0B6B3A`. Era inks are the journey's accents darkened for paper: 2006 `#17703A`, 2008 `#8F5300`, 2011 `#0A648F`, 2016 `#A8132A`, 2019 `#7A5712`, 2021 `#B02A1C`, 2022 `#1357A6`, 2025 `#0B6F5F`, 2026 ink. All are at least 5.3:1 on paper.
- **Light and matter.** Paper is flat: no shadows, gradients or glow. Only the windows and the cube emit light. Each era's matter lives inside its window; on paper it is just a colour.
- **Space.** 8px unit; text no wider than 34em; 1px rules; square corners.
- **Taken from the journey:** cube, bytes, line, colours, `200 OK`. **Refused:** dark page, HUD, monospace prose, sound, anything pretending to be a terminal.

## 5. Removed and kept

| Removed | Why |
|---|---|
| Matrix rain, scanlines, noise, custom cursor, Konami | Decoration over the words |
| `JOSE_OS`, uptime, UID, `SECTION 0n` labels | Say nothing |
| Timeline, heatmap, neural graph | The ruler and the jobs say it once |
| Counters, language percentages | Counting is not seniority; 80% means nothing |
| Scripted log (`pipeline #4892 green`) | Reads as fact and is not |
| 3D orbital, skills matrix | Four lines of text do it |
| Command palette, STATIC toggle | A static document needs neither |
| jsPDF and Three.js from CDNs | Print CSS and stills |

**Kept:** every job, date, figure and certification (`resume-data.js` untouched); ES/EN; PDF; the contact form and its endpoint, in a `<dialog>`, with `mailto` without JavaScript; Holoflota; `platform.html`. `resume.html` redirects to `/`, so old links work. New words are only interface labels, alt texts and "Root cause".

## 6. Technique

- **HTML** written ahead: `/` and `/en/`, produced from `resume-data.js` by a small script the author runs and commits, with a test that fails if they drift. Hosting stays static, with no build step there. Today the CV exists only after JavaScript runs; this fixes search and no-JS reading. Add `hreflang`, Person JSON-LD, sitemap.
- **CSS** draws the cube, ruler, line, apertures, transitions and print. Motion sits behind `prefers-reduced-motion` and `@supports`; without either, the page is complete and still. Nothing flashes.
- **Stills**, not live 3D: captured from the journey with `?t=`, two crops each, WebP, lazy below the fold.
- **JavaScript**, a few KB: form dialog, WebGL check, transition names.
- **Print** is the PDF: the study prints to two A4 pages. A PDF made from it is committed, so "Download" works everywhere.
- **Weight.** Study first screen: about 110 KB raw (HTML, CSS, font, still). Text does not wait for font or image. Budget: 150 KB first view; ten stills, about 1.2 MB, only for someone who reads to 1986.

## 7. The moment

You are reading about the 2022 job. You press the picture of the city. It grows to fill the screen, and **it is alive**: the cube starts to move from where the photograph held it. Press back, and the city folds into the paragraph you were reading.

## 8. Risks and doubts

1. **The still may not match the first live frame.** Aspect ratio, the journey's card shifting the cube, shader compilation on a phone. If it jumps, the moment is lost; a cross-fade is the fallback.
2. **Daylight may read as a let-down after the night.** I think the contrast is what keeps the page from being a second journey, but the owner asked for "as impressive".
3. **Two copies of the truth** (data and HTML), held together only by the test.

**Least sure:** whether `?at=` entry behaves well at every stage on real phones (not tested), and whether a non-technical reader cares about `200 OK`. On phones shorter than about 800px the doors fall below the fold.

**For the owner:** `platform.html` names datacentres and customer groups and does not say whether they are illustrative. Check that before giving it a prominent link.

## Studies

`index.html` (first screen), `job.html` (2022), `scene.html` (stand-in for the journey, to try the transition); `.en.html` for English. Serve the repository root and open `/cv-proposal-c/`. Checked in Chromium at 1440, 390 and 320px: no horizontal scroll, transition runs between study pages, reduced motion stops the cube. Not checked: Safari, Firefox, a real phone, screen readers, the real journey as destination. The studies have one job, no form and no WebGL check; Contact is a `mailto`.
