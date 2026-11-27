# Print packaging

The local helper uses Python 3 with Pillow and ReportLab. It makes no network calls. Resolve the script path from the skill directory. Use that Python environment's package workflow if the modules are missing.

## One scene

```text
python scripts/build_print.py sheet reference.png outline.png scene.pdf --title "A curious garden" --credit "Reference: source title and attribution"
```

The sheet is landscape US Letter, with equal-size placements for matching images when their proportions match.

## Paperback

Verify trim, supported paper choices, minimum pages, margins, and cover math against the [KDP paperback guidelines](https://kdp.amazon.com/en_US/help/topic/G201857950). The helper targets black ink or premium color on white paper, no interior bleed. It supports 6×9, 8×10, 8.5×8.5, and 8.5×11 inch trims.

- Use `single` for an outline followed by a blank back, `pair` for an outline followed by its color companion, and `double` for consecutive outlines. The pair layout places companions consecutively, so choose a different imposition if the user requests facing pages.
- Use at least 24 physical pages. For example, 12 illustrations with 12 color companions give 24 physical pages. An odd double-sided count is rounded up with one final blank back.
- The helper checks effective resolution against 300 PPI. If a source is too small, regenerate at higher resolution or choose a supported smaller trim if the user allows it. Use `--draft` to make lower-resolution preview PDFs with clearly marked filenames. Do not present a draft as ready for KDP.
- Start with original front artwork without lettering. The script typesets the title and subtitle, adds the back copy, spine, and bleed, and leaves room for the KDP barcode. The paired layout uses premium-color white-paper spine math.
- The listing must match the actual book and use seven relevant phrases. Avoid misleading comparative, sales, or copyright claims. Tell the user where the provider requires disclosure of AI-generated material. Confirm submission choices in KDP Print Previewer.

Write this JSON next to the project artwork and include one object per planned design. Paths are relative to the JSON file. U.S. trim sizes are expressed in inches.

```json
{
  "title": "The Curious Garden",
  "subtitle": "A Storybook Coloring Adventure",
  "description": "Explore playful garden scenes in bold black outlines.",
  "back_blurb": "Color your way through an imaginative garden.",
  "keywords": ["garden coloring book", "storybook art", "tea party", "mushroom forest", "white rabbit", "creative activity", "kids coloring"],
  "layout": "pair",
  "trim": "8.5x11",
  "cover": "cover-art.png",
  "pages": [
    {"outline": "pages/01-outline.png", "color": "pages/01-color.png"}
  ]
}
```

```text
python scripts/build_print.py book book.json output/
```

This writes an interior PDF, wrap-cover PDF and listing text. For an independent check, inspect both PDFs with the host's PDF tools and render at least one page of each layout type and the cover. Use artwork you have permission to publish.

