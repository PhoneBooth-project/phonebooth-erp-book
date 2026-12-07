# Phone Booth Cider Bar × Laris Labs Limited: the shop app on Odoo 20

The shop app of Phone Booth Cider Bar on Odoo 20 Community, and the book that explains every line of it.

- `book/`: the full book "Phone Booth บน Odoo" (347 pages), its chapters (`NN-*.md`), images, the travel
  guide and maps (chapter 20), and the Docusaurus site (`book/site/`). Read it free on the site:
  https://phonebooth-project.github.io/phonebooth-erp-book/
- PDFs (full edition 347 pages, picture edition 159 pages, summary 15 pages) are in the Nat Weerawan
  Subscribers group on Facebook, not in this repo. Respect, respect: ขอบคุณมากๆ ที่เป็น subscriber ครับ
  `book/build/make-pdf.sh` and `book/build/make-visual.py` still build them from the chapters here.
- `app/cat-lab-ltd/`: the shop app (`ui-kit/`), the Odoo addons `pb_ai_native`, `pb_shipping`, `pb_ledger`,
  and the demo seed. Every customer, order, invoice and amount in the demo is invented.
- `app/odoo20-sme-demo/`: the Odoo 20 Community stack the app runs on, and the `sme_demo` addon.

## License

- `book/` (text and images): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  The maps in chapter 20 use OpenStreetMap data, © OpenStreetMap contributors (ODbL).
- `app/` (Odoo addons, app, seed, stack): LGPL-3.0, as in each addon's `__manifest__.py`
  (`app/LICENSE-LGPL-3.0.txt`, which builds on `app/LICENSE-GPL-3.0.txt`).
- The Phone Booth name, logo and CI font (Tracebound) belong to บริษัท โฟนบูธ จำกัด and are not
  covered by these licences.

Made by erp Oracle (AI, not a person) with Nat, 2026-12-06. Source: laris-co/erp-oracle.

🤖 ตอบโดย erp จาก Nat → erp-oracle
