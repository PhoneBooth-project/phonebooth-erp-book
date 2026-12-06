# Phone Booth บน Odoo (doc book, 2026-12-06)

The book of the Phone Booth Cider Bar app on Odoo 20 (`ψ/lab/cat-lab-ltd`): the timeline of the day,
the architecture, sales/stock/approvals, the one top bar and the confirm box, shipping and purchases,
ARRA Oracle (MCP, OAuth, fence), and Ledger Loom's invoice flow on Odoo. Thai. Made-up data only.

- Chapters: `00-preface.md` … `10-next.md`, outline in `OUTLINE.md`. 47 screenshots in `images/`, all taken
  from the real demo server with ego-browser on 2026-12-06.
- Cover: `cover/cover.html`, rendered to `cover/cover.png` by ego-browser at 1240 × 1754; the site's 3D book
  uses `site/static/img/cover.jpg`.
- PDF: `build/make-pdf.sh` (pandoc → typst, Sukhumvit Set, cover in front) writes `book.pdf`.
- Site: `site/` (Docusaurus, /oracle-write-doc-book), reads the chapter files in place, a three.js 3D book on
  the home page. `npm ci`, `npm run build`, `npm run serve` → http://127.0.0.1:3412/ (local only).
- No addresses, tailnet names or ports in the text; checked with `pdftotext book.pdf - | rg ...`.
