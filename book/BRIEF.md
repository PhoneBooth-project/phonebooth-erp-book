# BRIEF — Phone Booth บน Odoo (full edition, 2026-12-06)

## The book
A full-detail Thai technical book (target 200+ pages, ~40,000 real Thai words) about a demo app built in one day:
**Phone Booth Cider Bar** (a REAL bar, Phone Booth Cider Bar of บริษัท โฟนบูธ จำกัด, Soi Luk Luang 7, Nang Loeng, Bangkok; co-branded "made with Laris Labs"). The bar is real; every row of Odoo data in the demo is invented running on **Odoo 20 Community**.
The same chapter files feed two things: the PDF and a Docusaurus docs site (the site reads `NN-*.md` in place).

Reader: a Thai SME owner's tech person or a developer who has never built an Odoo module. They came to learn
(1) what Odoo is, (2) why this is a prototype for the community, (3) what modules the app is made of, (4) how each
feature works on screen, (5) how the code works, line by line, (6) what breaks on Odoo 20 and how to fix it.

## Facts (use only these and the files you read; never memory)
- Evidence: `captures/01-db.txt`, `captures/02-code.txt`, `captures/03-db-detail.txt`, `captures/04-session-verified.txt`
- Old short chapters (v1, 2,968 words, accurate but brief): `v1/*.md` — reuse their facts and images
- Source code (read it; quote it verbatim with the path): `/opt/Code/github.com/laris-co/erp-oracle/ψ/lab/cat-lab-ltd/`
  (`addons/pb_ai_native`, `addons/pb_shipping`, `addons/pb_ledger`, `seed/seed_cider_bar.py`, `ui-kit/app.js`, `ui-kit/topbar.js`,
  `ui-kit/index.html`, `ui-kit/src/catlab.css`, `README.md`) and `/opt/Code/github.com/laris-co/erp-oracle/ψ/lab/odoo20-sme-demo/`
  (`addons/sme_demo` incl. `tests/`, `ui.nginx.conf`, `scripts/`, `README.md`)
- Git history: `git -C /opt/Code/github.com/laris-co/erp-oracle log --date=format-local:%H:%M --format='%ad %s (%h)' --reverse` (TZ=Asia/Bangkok), 18 commits 14:31-22:47 on 2026-12-06
- Screenshots: `images/` (list in OUTLINE). Cards from the short edition: `images/H01..H16-*.png` (see `human/graphics.json` for what each says)

## What is NOT in this book
- No machine names, IP addresses, tailnet/MagicDNS names, ports, URLs of our servers, ssh paths, keys, tokens, passwords,
  OAuth client ids (`pbc_...`). Say "เครื่องทดลอง" for the server. Do not write port numbers, even Odoo's default.
- No costs, prices paid, suppliers, customers of Laris Labs. No real people's names except Nat as the human who asked.
- No real business data: all data is invented demo data, and the book says so.
- No drama, no other teams; problems appear only as engineering rules with their cause.
- **Light mode only**: never reference `images/70-dark-*.png` or `images/71-dark-*.png`; do not describe the dark theme as a feature to use.

## Writing rules
- Thai, Nat's technical voice (/nat-technical-kien-thai): topic-comment, space between clauses, English identifiers untranslated.
- **No "." after Thai sentences.** No "·"-joined run-ons. "เรา" voice. No hype, no sales tone.
- Plain words first: every Odoo term gets a one-line everyday meaning the first time (module, model, wizard, journal, ...).
- Per command or step: why it exists · the exact command/code · every parameter explained · the real output · what failure looks like · the rule it leaves.
- Code: verbatim excerpts from the real files, in fenced blocks with a language (`python`, `js`, `xml`, `nginx`, `bash`), a line
  `ไฟล์: <path relative to ψ/lab>` right above each block, then an explanation. Keep each block ≤ 25 lines; longer → excerpt + "โค้ดเต็มอยู่ในภาคผนวก".
- Markdown only (CommonMark .md for Docusaurus): exactly one `# ` H1 per file (the chapter title), 4-8 `## ` sections, `### ` allowed.
  No HTML, no MDX, no `{` or `<` outside code. Flags/identifiers in headings go in backticks.
- Images: `![คำบรรยายสั้น](images/<file>.png)` on its own line, then one plain sentence saying what to look at. ~1 image per 150 words.
- Numbers only from the captures/source. If unsure, leave it out.
- Word target per chapter in OUTLINE, counted in real Thai words:
  `uvx --from pythainlp python3 ~/.claude/skills/press-run/thai-wordcount.py <file>` (first column). Hit ≥ 90 % of target.

## Colour cards (G-cards) — required, ≥ 2 per chapter (aim 3)
For each of your chapters write `graphics/<NN>.json`: a JSON array of cards for `press-teaser/scripts/graphics.py`.
ids MUST be `G<NN><letter>-<slug>` (e.g. `G08a-down-payment`), and the chapter MUST reference each as `![..](images/<id>.png)`.
Kinds (copy the shapes exactly):
  {"id":"G08a-x","kind":"proof","title":"…","cmd":"<short command, ≤ 45 chars>","metrics":[{"v":"16,050","k":"ยอดรวม"},…≤4],"note":"…","src":"capture 04"}
  {"id":"G08b-y","kind":"flow","title":"…","steps":[{"t":"…","s":"…"}, … EXACTLY 3 steps],"note":"…"}
  {"id":"G08c-z","kind":"compare","title":"…","left":{"h":"…","items":["…" ≤4, each ≤ 32 chars]},"right":{"h":"…","items":[…]},"note":"…"}
Every number on a card must be in the captures. Titles ≤ 40 Thai chars. Do NOT render them; the lead renders.

## Do not
- Do not touch files other than your own chapter files and `graphics/<NN>.json`. No git commands.
