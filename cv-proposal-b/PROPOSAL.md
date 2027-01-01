# Proposal B: the reader

## 1. The idea

**The journey ends in `200 OK`; the page is that response, printed: a calm paper CV whose forty-year line opens, job by job, into the worlds he built.**

It is his because the request, the ten eras and the Spectrum already exist. Nobody else can link a CV line to a scene of it. It also avoids the costume: the worlds stay in the journey, and the page is what a hiring manager can read on a phone in daylight.

What would make me call: in thirty seconds, level, availability, recent roles and one figure of scale; in ten minutes, evidence of judgment. Design gives the first. The second needs facts only he has (section 8).

Studies: [first screen](first.html), [one job in the line](job.html), [captures](shots/). Add `?lang=es` for Spanish.

## 2. The page, top to bottom

Nine blocks, one column on phone, no section numbers.

1. **Strip:** `GET /jose → 200 OK`, EN, ES.
2. **Who and reach (first screen):** name; "DevOps · SRE · Tech Lead"; one sentence; availability; email as the only filled button; LinkedIn, PDF, GitHub; "Cantabria, Spain · Remote · B2B". On a 390×844 phone this ends near the middle.
3. **Twenty years to scale:** one bar, January 2006 to January 2027, a segment per job in its era's colour. Tenure is visible without reading.
4. **Last three roles:** years, title, company. The SRE lead also carries "$55B platform · High Availability, Scalability, Observability".
5. **The door:** a still of the whole line of light, "Travel the 40 years in 3D · 3 min". Desktop puts it right of block 2; phone puts it below block 4, with a text link in block 3.
6. **The line:** newest first. Each job hangs from a 4 px rule in its colour: dates and duration, title, company, description, stack, still. Desktop adds the year in the left gutter and the still in a right column (large for the SRE lead, thumbnails elsewhere). It ends at 1986 with the Spectrum paragraph and still, closed by the journey's own "Root cause: in 1986, my parents gave me a Spectrum."
7. **Built on the side:** Holoflota, with its poster, "prototype, simulated data"; video plays on tap.
8. **Credentials:** the other two "about" paragraphs, ten certifications, trainings, languages, four lines of skills.
9. **Contact:** email, form, PDF.

**What moves:** nothing on its own. One transition exists, between journey and page (section 3). Movement would compete with reading, and the moving thing is one tap away.

**Text choices** (`resume-data.js` untouched): the one-line sentence shortens the third "about" paragraph; "Leading an army of warriors." is omitted from CloudAppi; the SRE lead's three bullets are omitted because they repeat its description. Durations are computed from the dates.

I reject two of the coordinator's ideas. The **cube on the first screen** delays the name and says nothing to someone who has not travelled; it appears in the stills. **Two doors, travel or read:** reading is not a choice to make; the reader is already doing it. One door.

## 3. Where journey and page meet

- **In:** the door (`paquete.html?lang=…`). Never automatic.
- **Job to scene:** `paquete.html?at=<scene start + 1.6 s>`. The parameter already works (tried at 127.6).
- **Back:** "Go to the CV" and "View CV" point to `resume.html#y2022`, the era on screen, so the reader lands on that job. Browser Back keeps the scroll position. This is a small change in the journey.
- **The end:** the dark response sheet cross-fades into this paper page, 400 ms, with CSS cross-document view transitions. Where unsupported, or with reduced motion, it is a plain link.
- **No WebGL or no JavaScript:** the stills stay and the "open" links are hidden; a few inline lines add them when WebGL2 exists. The studies do not do this yet.

Dependency: `main` has eras 1, 2, 3 and 6. The others must be merged before scene links ship.

## 4. Type, colour, light, matter, space

- **Type:** system fonts only. Serif (`Iowan Old Style, Palatino, Georgia`) for reading; name 36/66 px, job title 26, body 17/1.55. Monospace (13 px) for dates, stacks, buttons and the HTTP line: the journey's voice.
- **Colour:** paper `#f6f4ef`, ink `#15171b`, secondary `#4b505a`, rule `#d6d2c7`, night `#070b14` only behind stills. Eras: `#1f7a45 #8f5809 #1565a0 #a8233a #3d4fa6 #b0431c #0e7373 #6a3d9a #0a5f8f`, all above 4.5:1 on paper.
- **Light:** none simulated. No glow, gradient, shadow or blur. The only light is inside the renders, which is why they stand out.
- **Matter:** paper, ink, one rule, and dark windows. No CSS imitation of phosphor or envelopes: next to the real renders it would look like fancy dress.
- **Space:** 4, 8, 12, 20, 40, 56 px; text measure about 36 em; 20 px phone margins; square corners.

From the journey: the request line, era colours, real frames, the single line. Refused: sound, scroll capture, parallax, dark ground for text.

## 5. Removed and kept

| Removed | Why |
|---|---|
| Matrix rain, scanlines, custom cursor | Effects that slow reading |
| Telemetry counters, heatmap, neural graph, orbital, skill panels | They restate the stacks without saying how well |
| `now_playing.log`, uptime, UID | Decoration; `ssh prod-eu-1` reads as theatre |
| Command palette, static mode, Konami | The page is already static |
| "SECTION 01: system_monitor.live" headings | The reader wants "Experience" |
| jsPDF, Three.js, Google Fonts from third parties | Not needed on this page |

Kept: every job, certification and training, languages, skills, about, Holoflota, contact form (same endpoint), PDF, both languages. `holoflota.html` is untouched. **`platform.html` stays online but unlinked** until he confirms he may publish it: it appears to describe an employer's architecture, and a hiring manager would notice.

Today the phone page is 13,420 px tall, and without JavaScript its sections are empty.

## 6. Technique

- HTML and CSS. No canvas, no live 3D; the bar is a flex list.
- `resume.html` (English) and `resume.es.html`, with `hreflang`, canonical, `Person` JSON-LD and a share image. Text is in the HTML. To stop drift from `resume-data.js`, a script run by hand writes both and a Node test fails if they differ. The site still has no build step.
- **Stills:** rendered from the journey itself, WebP 960×540; the eleven weigh 491 KB, 9–86 KB each, lazy-loaded below the fold, with fixed dimensions and alt text. Target for the first screen without images: under 40 KB. A caption says they are recreations.
- **PDF:** two committed files printed from the page's print stylesheet with headless Chromium, replacing browser-side jsPDF. One tap on a phone; regenerated with the HTML. The current PDF's photo stays in it; the page shows none.
- **Form:** progressive; without JavaScript the email address is there.
- Semantic lists and headings, visible focus, 44 px targets; on phone the bar is a picture and the list is the navigation.

## 7. The moment people tell

You finish the journey, the response arrives on the dark sheet, and it **turns into paper**: the body of `200 OK` is a CV you can forward. Then you tap the monolith beside 2019, you are inside it, and "Go to the CV" returns you to that line.

For a busy reader the moment is quieter: twenty years understood from one bar, then an email button.

## 8. Risks and doubts

1. **Too plain for "equally impressive."** This is my largest doubt. The bet is that contrast with the journey impresses and imitation does not. The owner may disagree on sight.
2. **Stills go stale** as scenes change, and dark ones (2019, 2026) lose detail when small. They need a capture script and hand-picked crops.
3. **The facts invite questions the design cannot answer:**
   - Why Senior DevOps Engineer, an individual contributor title, after DevOps Manager, while seeking senior leadership? One line from him would help most.
   - Team sizes, and one thing that changed because of him in each lead role. This, more than any design, would get the call.
   - `$55B platform` and `$5B marketplace` sit two entries apart. Confirm both; a reader will compare them.

Not verified: the studies in Safari or Firefox or on a real phone, print output, screen readers. Their PDF link goes to the current CV, some bar segments point to jobs the study lacks, and scene links on this branch reach only the eras `main` has.
