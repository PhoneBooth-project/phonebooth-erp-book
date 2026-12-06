# Visual edition brief — "Phone Booth บน Odoo" ฉบับภาพ

Nat (2026-12-07): "make sure images much more than text". Goal: a picture-first edition of the SAME book.
Every page = ONE big image + a caption of 1-2 short Thai lines (max ~35 words). No paragraphs.

Book dir: /opt/Code/github.com/laris-co/erp-oracle/ψ/writing/books/2026-12-06_phone-booth-odoo
Read: your chapters `NN-*.md`, `BRIEF.md`, the images they use (`images/`), and `graphics/NN.json` (existing cards).
Card renderer format: look at any `graphics/*.json` — kinds:
- `proof`: {"id","kind":"proof","title","cmd","metrics":[{"v","k"}x3-4],"note","src"}
- `flow`:  {"id","kind":"flow","title","steps":[{"t","s"}] EXACTLY 3 steps,"note"}
- `compare`: {"id","kind":"compare","title","left":{"h","items":[3-4]},"right":{"h","items":[3-4]},"note"}
Keep every text short (titles <= 30 chars, step t <= 18 chars, step s <= 40 chars, items <= 34 chars, metric k <= 22 chars) so nothing wraps badly.

For EACH of your chapters write two files:
1. `visual/graphics/VNN.json` — NEW cards (ids `V<NN><a,b,c...>-slug`), one per idea of the chapter that has
   no picture yet. Aim 6-10 new cards per chapter (long code chapters 14/15: 10-14). Every number and claim
   must come from the chapter text (which was fact-checked); do not invent.
2. `visual/NN.json` — the page list, in reading order:
   {"chapter":"NN","title":"<chapter H1>","pages":[{"img":"images/<file>.png","cap":"<1-2 lines>"}, ...]}
   - Use EVERY image the chapter already uses (screenshots + G/H/M cards) plus all your new V cards
     (as "images/<V id>.png" — they will be rendered there).
   - Order so the pages tell the chapter's story start to finish.
   - Caption: plain Thai, what to look at in the picture and why it matters. No "." at the end of Thai sentences.
     No drink names or prices, no ports/IPs/hostnames/pbc_ ids, no real people except Nat.

Do not edit chapter files or anything else. Report: per chapter, pages count, new cards count.
