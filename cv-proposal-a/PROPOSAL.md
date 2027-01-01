# Proposal A: The Response (art direction)

## 1. The idea

**The journey is the night it took to get here; the page is the response, printed in daylight, and reading it downwards is a root-cause analysis that ends in 1986.**

It is his because every part is already in his work: you send `GET /jose`, you receive `200 OK`, an SRE reads backwards from the present to the cause, and the journey already says it: *Root cause: in 1986, my parents gave me a Spectrum.* The journey runs forwards; the page runs back.

So the page is not dark, not a terminal and not a second journey. It is a well-made book: paper, black ink, very large condensed type, and one object that runs through it.

## 2. The page, top to bottom

**The one image is the line:** a column from 1986 to today, **drawn to scale**, each employer in the matter of its era, with the ink cube (holding the first real bytes of `GET /jose HTTP/1.1`) at its head. Half of it is tape-loading stripes, before his first job here (2006). The stripe widths are the request's real bits.

### First screen, desktop
- Running head: `HTTP/1.1 200 OK`, language, PDF, Contact.
- The name in two lines, as large as the column allows.
- `DevOps · SRE · Tech Lead`, then the first sentence of the third "about" paragraph (shortened, not rewritten), current job, location, Remote, B2B.
- At the foot: *Available for senior leadership*, the email set large, LinkedIn, GitHub, and two doors: **Travel it** (night-black) and **Read it** (outlined).
- On the right, full height: cube and line, each segment labelled with year and company. It is picture, career summary and table of contents at once.

### First screen, phone
Same order in one column; the name breaks into three lines. The line lies down under the doors, newest on the left, followed by a ten-row index. Both doors are on the first screen at 360×640.

### Below
1. **Nine jobs, newest first.** Huge start year, period, title, company, description, bullets, stack as one line of text. Then its **plate**: a still from its scene, bleeding off the paper, the only place the night shows. The line runs down the left margin in that era's matter.
2. **1986.** The first "about" paragraph, the root-cause line at poster size, email, *Run it forwards*.
3. **Back matter,** set like a book's index: the second "about" paragraph; Holoflota (its existing clip and poster) and Platform Architecture (`platform.html`), one plate each; certifications; trainings; skills; languages in words.
4. **Contact:** the form, open on the page, not in a modal.

The 2006–2008 entries are shorter than the recent ones because their data is shorter. Let them be: the pages get quieter as you go back.

### What moves, and why
- Once, on arrival, the line is drawn from the cube downwards (1.4 s): the response is being received.
- While you read, the small cube rides the margin: you are the packet, going back.
- Nothing else. No reveals on scroll, no parallax, no counters. With reduced motion, nothing moves. Nothing flashes.

## 3. How journey and page meet

- **Entering:** *Travel it* opens `paquete.html`. Each plate's *Enter this scene* opens `paquete.html?at=<second>`, which already works: IBM 20.6, Valnera 37.6, Ambar 54.6, Atos 71.6, monolith 89.6, Red Hat 111.6, SRE 127.6, CloudAppi 145.6, CloudBlue 161.6.
- **Coming back:** one small change in the journey: *Go to the CV* and *View CV* point to `/#<job-id>` of the current era, so you land on the page of the scene you left, with its language.
- **Without WebGL:** plates are ordinary images, so every scene is still seen. *Enter this scene* is hidden, and *Travel it* becomes *See the plates*. Without JavaScript the journey link stays, and the journey already offers the way back.

## 4. Type, colour, light, matter, space

| | Value |
|---|---|
| Display | Archivo, width 62%, weight 900, capitals; name up to 30% of screen height |
| Titles | Archivo, width 75–85%, 700 |
| Text | Source Serif 4, 18 px (17 phone), 1.55; lead 20–25 px |
| Protocol, dates | IBM Plex Mono 11–13 px (IBM: where the career line starts) |
| Paper / ink | `#eee9de` / `#151310` (15.3:1); grey `#5b564d` (6:1) |
| Red, used twice | `#b3122b` (5.7:1): availability, root cause |
| Night | `#07080d`, plates and the journey door only |
| Margins | `clamp(20px, 4.4vw, 64px)`; rules 1 px; no radii, shadows or cards |

Light exists only inside the plates. Matter exists only in the line: braid (CloudAppi), lit windows (SRE), layers (Red Hat), blocks (monolith), beams (Atos), cables and LEDs (Ambar), envelopes (Valnera), tape holes (IBM), stripes (Spectrum).

**Taken from the journey:** the cube, the bytes, each era's colour, the request and response, the root-cause line, its own frames. **Refused:** dark ground, glow, HUD, glass, 3D, sound.

## 5. Removed and kept

**Removed**, because they show effort instead of him: Matrix rain, scanlines, glitch, boot prompts; the ten "SECTION/PANEL" labels; telemetry counters; heatmap, neural graph, orbital, integrations grid; language percentages; the invented log (coffee queue, `ssh prod-eu-1`); uptime and UID; Konami modal; command palette; static toggle (the page is static); ASCII sign-off. The palette is the one some engineers may miss.

**Kept:** every job, text, date and figure; certifications, trainings, skills, languages; Holoflota; `platform.html`; journey; Spanish and English; PDF; contact form. `resume.html` redirects to `/`.

## 6. Technique

- **Static HTML**: `/` in English, `/es/` in Spanish, with `hreflang`, canonical and `Person` structured data. Readable without JavaScript, indexable.
- No build on the server. The two HTML files are committed, and a test fails if any text differs from `resume-data.js`, which is not rewritten.
- The line is CSS gradients plus one 10 KB SVG; the cube is inline SVG. No canvas, no live 3D, no libraries on the page.
- Plates are prerendered WebP stills from the real engine, separate crops for phone, lazy-loaded. Measured for the monolith pair: 70 KB desktop, 33 KB phone.
- The first-screen study is about 270 KB, mostly three self-hosted OFL fonts. Estimate for the whole page: under 1 MB, plus Holoflota's video on demand.
- PDF: today's jsPDF generator, self-hosted and loaded on click, instead of from a CDN. A print stylesheet too.
- Contact: the same Telegram worker (needs JavaScript; `mailto:` is always there).

## 7. The moment people will tell

"His CV ends with the root cause." You scroll back through twenty years of jobs, the margin turns into a Spectrum loading, and the last thing, as big as his name, is *Root cause: in 1986, my parents gave me a Spectrum.* Under it: run it forwards.

The second: "the line is to scale, and half of it is before the first job."

## 8. Risks and doubts

1. **Paper after the night may read as a let-down.** He asked for something "equally impressive", and may mean more spectacle. This bets on contrast. I am least sure of this.
2. **The line may look like a chart or a barcode,** not matter. Short jobs are slivers (Red Hat is 9–16 px); the labels carry them. The textures need hand-drawing beyond these gradients.
3. **The plates are dark and small-detailed.** On a sunlit phone the monolith almost disappears. Each needs its own composed frame and crop, possibly a print-oriented render.

Also unsure: whether the stripes, loud beside the name, steal the first second; and whether "Root cause" reads as wit to a non-technical recruiter.

## Studies

- `index.html`: first screen. `job.html`: the 2019 job and the end of the line.
- Serve the repository root (`python3 -m http.server`) and open `/cv-proposal-a/index.html`.
- English with a Spanish toggle (`?lang=es`); the `about` paragraph at the end uses the real Spanish too.
- Not built in the studies: the other eight jobs (their line segments lead nowhere), back matter, form, travelling-cube animation beyond a sticky cube, print testing, `/es/`.
