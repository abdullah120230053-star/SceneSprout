# SceneSprout

Turn a story, a book brief, or a cartoon reference into printable coloring pages. SceneSprout is a portable Agent Skill for **Codex** and **Google Antigravity**. It uses the image generator built into your signed-in app and requires no separate API key.

![Animated preview of SceneSprout turning a spice bazaar brief into a color reference, matching outline, and printable sheet](docs/scenesprout-workflow.gif)

## Install

Copy the [`scenesprout`](scenesprout/) folder into one of the locations below. Keep the folder name and its contents together.

| Host | Global location | Run |
| --- | --- | --- |
| Codex | `~/.agents/skills/scenesprout/` | `$scenesprout` |
| Google Antigravity | `~/.gemini/config/skills/scenesprout/` | `/scenesprout` |

For a single project, both hosts can discover `.agents/skills/scenesprout/` in the workspace. Codex uses native ImageGen. Antigravity uses its built-in image generator. Image generation depends on the tools available in your session.

## Try it

> Create a coloring book about a curious rabbit in a magical garden. Make it easy for kids to color. Give me 12 black-and-white designs and 12 matching color references, then prepare the paperback interior and cover.

One scene can become a side-by-side printable sheet. A book can include separate KDP interior and wrap-cover PDFs plus listing copy and keywords. The optional local PDF helper uses Python, Pillow, and ReportLab. See [print packaging](scenesprout/references/print-packaging.md).

For commercial publishing, verify reuse rights for any references and review the final PDFs in KDP Print Previewer.
