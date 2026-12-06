# Cat Lab Ltd icon (Siamese cat)

Drawn on 2026-12-06 by Codex's built-in image_gen, run through `omx exec` (oh-my-codex v0.20.5).

It was first made for the purrbot workspace `cat-lab-ltd` ("Cat Lab Ltd"). Nat's request was
"บ. Cat Lab.co use siamese icon draw using omx codex", and then the name "Cat Lab Ltd". The
first workspace, `cat-lab-co`, was made under the first name. It is kept in
`~/.tombstones/purrbot/cat-lab-co.json.2026-12-06`.

The same drawings are now the company's logo in Odoo and the source of the UI kit's colours and
app icons (`../ui-kit/`).

## Files

| File | What it is |
|---|---|
| `siamese-face-512.png` | The logo: a Siamese face. v2, on a flat paper background (RGB). |
| `siamese-lab-512.png` | The mascot: the cat holding a lab flask. v2, flat background (RGB). |
| `siamese-lab-cutout-512.png` | The mascot on a transparent background (RGBA), for pages and the kit. |
| `siamese-face-1254.png`, `siamese-lab-1254.png` | The full-size originals Codex returned (1254 px). The 512 files are scaled from these. |
| `siamese-lab-cutout-1254.png` | Full-size cutout, same flood fill. The kit's `mascot-lab-640.png` / `-960.png` (2x, 3x) come from it, because the 320 px file looked soft on a retina screen (Nat, 2026-12-06: "ตัวการ์ตูนไม่ค่อยชัดนะ มันเบลอ ๆ"). |
| `v1/` | The first two drawings. |

**Why v2.** The v1 drawings sat on a rounded-square background with faint grey smudges near the
corners. As an app icon or masked into a circle, that read as dirt.

**How v2 differs from v1.** v2 asked for a background with no frame, and for the cat to fill
most of the square. The prompt additions are below.

**How the cutout was made.** The flat v2 background was flood-filled to transparent from the
four corners, with a 3% colour tolerance.

## Prompts

Every prompt began with "Use your built-in image_gen tool. Do not write code, SVG, or base64.
Generate" and ended with "No text, no letters, no logos, no people. It must read clearly at
64 px. Reply with only the absolute path of the generated PNG."

The run directory was an empty folder outside every repo (`~/.local/state/erp-oracle/imagegen-*`),
as the `imagegen` skill says.

| File | Prompt (after the prefix above) |
|---|---|
| `siamese-lab-512.png` | ONE square 1:1 app icon for a small lab company: a Siamese cat (cream fur, dark seal-brown face mask and ears, bright blue eyes) sitting upright and holding a small glass lab flask with soft teal liquid. Flat modern vector mascot style, bold clean shapes, soft shading, centered on a plain warm off-white rounded-square background. |
| `siamese-face-512.png` | ONE square 1:1 app icon: the face of a Siamese cat, front view, cream fur with a dark seal-brown mask around the eyes and nose, dark brown ears, bright blue almond eyes, calm friendly look. Flat modern vector style, bold clean shapes, soft shading, centered on a plain warm off-white rounded-square background. |

v2 kept those prompts and made two changes:

- "rounded-square background" was replaced by: "Background: one perfectly flat solid warm
  off-white colour (#FBF6F0) filling the whole square edge to edge: no rounded corners, no
  frame, no gradient, no vignette, no shadow, no texture, no smudges."
- "fills about 80 percent of the square, centred" was added.

## Size

Codex draws a 1254×1254 PNG of about 1.9 MB.

The files here are `sips -s format png -z 512 512` copies, 170 to 290 KB each. That is the size
purrbot asks for: a square 512×512 PNG with no text. purrbot accepts png, jpeg, webp, gif or svg
under 4 MB.

## Where it can go in purrbot

**A workspace has no icon field yet.** The `Workspace` type in purrbot's `workspaces.ts` and the
team charter in `teams.ts` carry none.

purrbot's own answer (2026-12-06) for the smallest change:

- add `icon?: string` on `Workspace`
- keep the file beside the workspace file, as `~/.config/purrbot/workspaces/<id>.icon.png`
- add `GET/PUT /api/workspaces/<id>/icon`, reusing the checks in `setIcon`
- add `purrbot ws icon <id> <file>` beside `ws new`
- show the image in `WorkspaceSwitcher` (`web/src/workspace.tsx`)

**Until then, the icon can only be a bot's face.** Put `{"name": "...", "icon": "icon.png"}` in
`<bot folder>/.purrbot/bot.json`, with `.purrbot/icon.png` beside it.

## Run notes

- **Run `omx exec` one at a time.** When two run at once, the second stops immediately with
  `session_pointer_owner_conflict` (or "Session pointer lock requires explicit recovery"), even
  from a different directory. The `imagegen` skill's parallel batch uses plain `codex exec`
  instead.
- **`cd` into the image folder first.** omx writes a `.omx/` state folder into the shell's
  current directory, whatever `-C` says. This run left one in the erp-oracle checkout; it was
  moved to `~/.local/state/erp-oracle/omx-state-from-repo-2026-12-06/`.
- **One drawing took about a minute.**
- **Both icons were checked at 64 px** (`sips -z 64 64`). The face reads best when small; the
  flask version still shows the flask.
