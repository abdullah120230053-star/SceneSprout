<p align="center">
  <img src="docs/banner.svg?v=2" alt="SceneSprout — Local Coloring Book Studio for Amazon KDP" width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-22%2B-284d3b?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 22+">
  <img src="https://img.shields.io/badge/Amazon%20KDP-Print%20Ready-9b4e2d?style=flat-square" alt="Amazon KDP Print Ready">
  <img src="https://img.shields.io/badge/GPT%20Image-2.6%20Sunburst-4a825b?style=flat-square" alt="GPT Image 2.6 Sunburst">
  <img src="https://img.shields.io/badge/Storage-Local%20Workspace-536057?style=flat-square" alt="Local Workspace">
</p>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#make-a-book">Make a Book</a> •
  <a href="#turn-a-cartoon-scene-into-a-coloring-sheet">Color a Scene</a> •
  <a href="#sample-art">Sample Art</a> •
  <a href="#project-architecture">Architecture</a>
</p>

---

# SceneSprout

A local coloring-book studio for **Amazon KDP** and printable coloring sheets. Paste a brief, Markdown outline, or story—**GPT-6 Luna** plans the scenes and retail listing, **GPT Image 2.6 Sunburst** draws crisp black-ink pages, color companions, and cover art, and automated quality checks verify every asset before exporting print-ready PDFs.

<p align="center">
  <img src="docs/workflow.svg" alt="SceneSprout 4-step workflow: Brief or Story to GPT-6 Outline to Sunburst Artwork to Verify and Export" width="100%">
</p>

<p align="center">
  <img src="docs/studio-preview.svg?v=2" alt="Automated KDP Print Verification and Export ZIP Contents" width="100%">
</p>

---

## Features

- **End-to-End Book Studio:** Generates a full scene plan, front cover prompt, title, subtitle, retail description, back-cover blurb, and 7 KDP search keywords from a single brief or story.
- **KDP-Ready Print Packaging:** Exports `interior.pdf` (no bleed), `wrap-cover.pdf` (with `0.125 in` bleed, spine width calculation, and clear back-cover barcode area), `kdp-listing.txt`, and `review.txt` in one verified ZIP archive.
- **Three Interior Layouts:** Single-sided (blank backs), paired coloring page + full-color reference, or double-sided line art.
- **Kids & Detailed Modes:** **Easy for kids** produces bold, rounded outlines, large closed shapes, and flat colored-pencil palettes; **Detailed** preserves intricate patterns and backgrounds.
- **Color a Scene (Google Images + SerpAPI):** Describe a single scene or an entire book—SceneSprout plans targeted image queries, selects usable references, and generates matching black-and-white outlines or full books.
- **Interactive Project Controls:** Review and edit prompts before drawing, pause between API requests, redraw or recolor individual pages, and inspect full-resolution previews.
- **Automated Final Checks:** Combines a 300 effective DPI interior resolution check, `pdf-lib` page-count/dimension verification, and GPT vision review of all pages, cover art, and listing copy.

---

## Quick Start

### Run on Windows

1. Install **Node.js 22** or newer.
2. Double-click `Start SceneSprout.cmd`. The first run installs dependencies and opens the studio at [http://127.0.0.1:4317](http://127.0.0.1:4317).
3. Select **OpenAI setup** in the top bar and enter a key from your [OpenAI API project](https://platform.openai.com/api-keys) for the current session.
   - To load keys automatically on startup, copy `.env.example` to `.env` next to `server.mjs` and set `OPENAI_API_KEY` (and optionally `SERPAPI_KEY`).
   - Ensure API billing is enabled and complete [organization verification](https://developers.openai.com/api/docs/guides/image-generation) if required for image generation.

### Run from Terminal

```bash
npm ci
npm start
```

Keep the terminal open while generating. To run syntax checks across all modules:

```bash
npm run check
```

<details>
<summary><strong>Environment Variables</strong></summary>

| Variable | Required | Description |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | For book/scene generation | OpenAI API key used for `gpt-6-luna` planning/review and `gpt-image-2.6-sunburst` artwork. |
| `SERPAPI_KEY` | For **Color a scene** | SerpAPI key used for Google Images reference search. |
| `PORT` | Optional | Server port (defaults to `4317`). |
| `INKLEAF_DATA_DIR` | Optional | Custom directory for saved books, scenes, and exports (defaults to `./data`). |

</details>

---

## Make a Book

1. **Enter your brief or story:** Paste your idea, or click **Try the Aladdin example** (16 designs + 16 matching color references) or one of the quick style presets (*Cozy animals*, *Bold & easy*, *Seasonal*, *Intricate*). You can also upload a PNG, JPEG, or WebP reference image (up to 6 MB).
2. **Configure Book options:** Choose design count, trim size, interior layout, coloring difficulty (**Easy for kids** or **Detailed**), image quality, and whether to review the outline before drawing.
3. **Create & Draw:** Choose **Create my book** for a single-pass build, or **Create outline** to inspect/edit scene prompts and listing copy before clicking **Draw and check**. You can pause between requests and resume unfinished pages anytime.
4. **Run Final Checks:** GPT reviews the artwork and listing copy, and SceneSprout verifies that every interior page meets 300 effective DPI. Resolve anything marked **Fix** and rerun checks.
5. **Download KDP Package:** Downloads a ZIP containing `interior.pdf`, `wrap-cover.pdf`, `kdp-listing.txt`, and `review.txt` after `pdf-lib` verifies page counts, trim dimensions, and KDP file-size limits.

### KDP Layout & Trim Specifications

| Layout Option | Designs Allowed | Physical Pages | KDP Paper & Ink |
| :--- | :--- | :--- | :--- |
| **Single-sided · blank backs** | 12 – 60 | `designs × 2` | Black ink on white paper (no bleed) |
| **Coloring page + full-color companion** | 12 – 60 | `designs × 2` | Premium color on white paper (no bleed) |
| **Double-sided · line art only** | 24 – 60 | `designs` (padded to even) | Black ink on white paper (no bleed) |

- **Supported Trim Sizes:** `8.5 × 11 in`, `8 × 10 in`, `8.5 × 8.5 in`, `6 × 9 in`.

> [!IMPORTANT]
> Amazon KDP paperback submission requires at least **24 interior pages** (books under 24 pages export as a printable edition). Always confirm your exported files in the [KDP Print Previewer](https://kdp.amazon.com/en_US/help/topic/G201857950) and follow [KDP AI content guidelines](https://kdp.amazon.com/en_US/help/topic/G200672390) when publishing.

---

## Turn a Cartoon Scene into a Coloring Sheet

Open **Color a scene**, connect your OpenAI and [SerpAPI](https://serpapi.com/manage-api-key) keys, and describe either a single scene or a complete book. Select **Find references and create**:

- **Single Scene:** Searches Google Images for a usable reference, generates a matching black-on-white outline PNG, and creates a side-by-side US Letter PDF (`coloring-sheet.pdf`).
- **Full Book:** Plans a multi-page book, finds per-scene visual references, generates original illustrations (and color companions if requested), and runs final checks. Source domains and links are recorded on each card and in `review.txt`.

> [!NOTE]
> The commercial reuse filter (`licenses=fmc`) is a starting point only. For KDP or commercial publishing, always verify that the source license permits your planned edits and distribution ([Google Images usage rights](https://support.google.com/websearch/answer/29508)).

---

## Sample Art

### Aladdin Sample — *Nights of the Desert Palace*

An original, title-free palace cover and paired scenes combining warm color references with crisp black-ink coloring pages.

| Cover | Spice Bazaar (Full Color) | Spice Bazaar (Coloring Page) |
| :---: | :---: | :---: |
| <img src="public/assets/desert-cover.webp" width="220" alt="Desert Palace Cover"> | <img src="public/assets/desert-bazaar-color.webp" width="220" alt="Spice Bazaar Full Color"> | <img src="public/assets/desert-bazaar.webp" width="220" alt="Spice Bazaar Coloring Page"> |

| Palace Courtyard (Full Color) | Palace Courtyard (Coloring Page) |
| :---: | :---: |
| <img src="public/assets/desert-courtyard-color.webp" width="220" alt="Palace Courtyard Full Color"> | <img src="public/assets/desert-courtyard.webp" width="220" alt="Palace Courtyard Coloring Page"> |

### Scene Outline Sample

The **Color a scene** tab ships with a supplied Spider-Man reference and outline, available together as a downloadable side-by-side PDF.

| Reference | Coloring Page |
| :---: | :---: |
| <img src="public/assets/spider-man-reference.webp" width="240" alt="Spider-Man Reference"> | <img src="public/assets/spider-man-outline.webp" width="240" alt="Spider-Man Coloring Outline"> |

---

## Project Architecture

```text
inkleaf-studio/
├── server.mjs           # Loopback HTTP server, job runner, REST API & static assets
├── openai.mjs           # GPT-6 Luna planning/review & GPT Image 2.6 Sunburst generation
├── print.mjs            # PDFKit interior/wrap-cover layout, pdf-lib verification & ZIP export
├── scene-search.mjs     # SerpAPI Google Images search & Sharp image normalization
├── Start SceneSprout.cmd
├── docs/                # Animated README SVGs (banner.svg, workflow.svg, studio-preview.svg)
└── public/
    ├── index.html       # Hash-routed studio UI (#new, #scene, #library, #book/<id>)
    ├── app.js           # Book brief form, polling, artwork cards, listing editor & review UI
    ├── scenes.js        # Color-a-scene prompt & side-by-side download workflow
    ├── book-format.js   # Shared design count & physical page calculation rules
    ├── style.css        # Paper-and-forest-green responsive UI theme
    └── assets/          # Supplied Aladdin & Spider-Man sample WebPs and PDFs
```

<details>
<summary><strong>Local REST API Endpoints</strong></summary>

| Method & Path | Description |
| :--- | :--- |
| `GET /api/status` | Returns OpenAI/SerpAPI key readiness and active image model. |
| `POST /api/setup` | Sets `OPENAI_API_KEY` or `SERPAPI_KEY` in-memory for the current session. |
| `GET /api/books` | Lists all saved book projects from `data/`. |
| `POST /api/books` | Creates a new book project and starts planning. |
| `GET /api/books/:id` | Returns book state and active background job progress. |
| `POST /api/books/:id/{plan,generate,review,copy,prompt,stop}` | Plans, generates, reviews, updates copy/prompts, or pauses a running job. |
| `GET /api/books/:id/export` | Verifies PDFs and streams the KDP / printable / draft ZIP package. |
| `POST /api/scenes/create` | Auto-plans a single coloring sheet or full reference-guided book. |

</details>

---

## Privacy & Local Storage

- The server binds strictly to loopback (`127.0.0.1:4317`) with host/origin validation and Content Security Policy headers.
- Projects, generated images, scenes, and ZIP exports are stored locally in the `data/` folder.
- API keys remain on your machine and are read only by the local server. Briefs, prompts, and relevant images are sent to OpenAI (and search queries to SerpAPI when using **Color a scene**) and billed to your API accounts.
