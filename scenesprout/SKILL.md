---
name: scenesprout
description: Turn a story, book brief, or cartoon reference into coloring pages, matched color-and-outline sheets, or an Amazon KDP paperback using the current host's built-in image generation.
---

# SceneSprout

Use the current host's built-in image tool for artwork. In Codex, use the native ImageGen tool. In Google Antigravity, use the built-in image generator (the host may expose it as an image-generation tool or an image-generator agent). Keep image production in the host's signed-in session. If native generation or editing is unavailable, report that limit and continue with the brief, prompts, or supplied art. Use no API keys, account cookies, or unofficial sign-in automation.

## From brief to art

1. Identify the deliverable: a single coloring sheet, a set of images, or a paperback. Capture the audience, number of **designs**, art style, and whether to pair each outline with a color reference. Prefer the user's explicit choices. Use illustration style and children’s audience requirements together when the brief is mixed.
2. For a book, plan distinct scenes and an original cover. Keep recurring characters consistent across scenes. If the user asks you to find a real cartoon scene, use the host's search tool, select a suitable source, preserve its URL, and use the found image as the reference. Use original, public-domain, or appropriately licensed art for publishing and verify the relevant reuse rights with the source. A search result or an AI transformation does not establish publication rights. If the request is for original artwork, generate it directly.
3. For a found or supplied color reference, retain it and ask the native image tool to edit it into an outline. For original book art, generate the outline first, then use it as the edit input for the color companion. Match the same crop, pose, silhouettes, and large details. Use clean closed black lines on white for the outline. For young children, use large regions and a small coordinated palette with even fills. Reserve fine patterns and detailed shading for a brief that asks for them.
4. Inspect the native outputs. If an image needs correction, edit that image with a specific instruction. If the host blocks an output, preserve any completed work and respect the block. Copy every selected image to the project's chosen output folder. Keep color references and outlines as separate files and number them in reading order.

## Deliver

- For one matched scene, export the reference on the left and the coloring page on the right. Supply the individual images when requested. Keep source attribution in the sheet when available.
- For a paperback, read [Print packaging](references/print-packaging.md). It defines the file inputs, KDP layout options, and the bundled PDF helper. Keep the requested design count distinct from the finished interior page count.
- Reopen and inspect PDF output before handing it off. Confirm page count, trim, orientation, cover dimensions, sequence, and artwork placement. Disclose unresolved checks and label lower-resolution output as a draft. Deliver local files and links. Submit to a storefront only when the user separately asks for that action.

