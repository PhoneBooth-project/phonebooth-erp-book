# Phone Booth บน Odoo — doc book site

The same book as `../book.pdf`, as a local website (Docusaurus 3.10.2), made by
`/oracle-write-doc-book`.

The site has no copy of the chapters. The docs plugin reads `../[0-9][0-9]-*.md` in place
(`path: '..'`); images and the PDF are imported from `../images/` and `../book.pdf`. Edit a
chapter once and both the PDF (`make pdf`) and the site pick it up.

```bash
npm ci             # Node.js 20 or newer; postinstall re-applies patches/
npm start          # dev server with hot reload: http://127.0.0.1:3412/ (search works only in a build)
npm run build      # static site + search index in build/; fails on any broken link or image
npm run serve      # serve build/ on http://127.0.0.1:3412/
```

| File | What it does |
|---|---|
| `docusaurus.config.js` | the `BOOK` block on top holds every book-specific value; docs read from `..` and served at `/` (preface = home via `markdown.parseFrontMatter`), CommonMark for `.md`, offline search, broken links fail the build |
| `sidebars.js` | one sidebar; categories = the book's parts; `customProps.note` = the line under each chapter on the cover |
| `src/theme/DocSidebar/index.js` | wrap (safe): search box at the top of the sidebar on desktop |
| `src/theme/MDXContent/index.js` | wrap (safe): the cover above the preface on `/` |
| `src/components/HomeBanner/` | the cover: brand gradient, read and PDF buttons, chapter list read from the sidebar |
| `src/css/custom.css` | brand block (from `brand.py`), IBM Plex Sans Thai (bundled), prose measure, one zoom for every capture, themed selection/focus/scrollbar |
| `static/img/` | brand mark (white tile for the dark navbar) and favicon, if a logo was given |
| `i18n/th/code.json` | 40 Thai UI strings (theme + search); Docusaurus ships none for `th` |
| `patches/lunr-languages+1.22.0.patch` | fixes Thai search in lunr-languages (see below) |

## Search

`@easyops-cn/docusaurus-search-local` builds `build/search-index.json` at build time and searches
it in the browser. Ask AI stays off: no `askAi` option, and `open-ask-ai` is not installed.

- Thai needs `language: ['th']` exactly: only then does the browser cut queries into words
  with the same `wordcut` segmenter as the index.
- `forceIgnoreNoIndex: true`: the site sets `noIndex`, which this plugin otherwise reads as
  "unlisted" and skips every page.
- The patch: `lunr-languages` 1.22.0 `lunr.th` returns plain strings from its tokenizer, but
  lunr 2 needs `lunr.Token` objects with position metadata (the index build crashed with
  `Cannot read properties of undefined (reading 'position')`), and it never reset the search
  pipeline (queries were English-stemmed against an unstemmed index). The patched file returns
  lowercased tokens with exact offsets and resets both pipelines.
- After editing anything under `node_modules` or `patches/`, run `npm run clear` before
  building: the bundler cache treats `node_modules` as immutable per package version.

Local only: `url` is `127.0.0.1` and `noIndex` is on. Ask before deploying it anywhere.
