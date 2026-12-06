// Phone Booth บน Odoo — full edition. LIGHT MODE ONLY (Nat 2026-12-06: "go only light mode make sure all pages").
// Docs look (book-docs-look) on white paper: one sans (Sukhumvit Set), ink/soft/muted hierarchy, medium headings,
// code as real text on a LIGHT panel (typst's own light syntax colours), Phone Booth crimson as the one accent.
#let horizontalrule = line(length: 100%, stroke: 0.5pt + rgb("#181d161f"))
#show terms.item: it => block(breakable: false)[#text(weight: "medium")[#it.term] #block(inset: (left: 1.5em, top: -0.4em))[#it.description]]
#let dl-paper = rgb("#ffffff")
#let dl-ink = rgb("#181d16")
#let dl-soft = rgb("#4a4e48")
#let dl-muted = rgb("#737b6f")
#let dl-rule = rgb("#181d161f")
#let dl-wash = rgb("#b7162d0f")
#let dl-accent = rgb("#b7162d")
#let dl-panel = rgb("#f6f8fa")
#let dl-sans = ("Sukhumvit Set",)
#let dl-mono = ("Menlo",)

// cover: full page, no margin, no number
#page(paper: "a4", margin: 0pt, fill: white, image("../cover/cover.png", width: 100%, height: 100%))

#set page(paper: "a4", fill: dl-paper,
  margin: (top: 2.2cm, bottom: 2.2cm, left: 2.4cm, right: 2.4cm),
  numbering: "1",
  footer: context align(center, text(size: 8.5pt, fill: dl-muted, counter(page).display())))
#counter(page).update(1)
#set text(font: dl-sans, size: 11pt, lang: "th", fill: dl-soft)
#set heading(numbering: none)
#set par(leading: 0.95em, spacing: 1.45em, justify: false, first-line-indent: 0em)
#set block(spacing: 1.45em)
#set smartquote(enabled: false)

#show heading.where(level: 1): it => {
  pagebreak(weak: true)
  v(1.0em)
  block(width: 100%, below: 1.6em, {
    box(width: 14mm, height: 1.2mm, fill: dl-accent, radius: 0.6mm)
    v(0.9em)
    text(size: 24pt, weight: "medium", fill: dl-ink, tracking: -0.2pt, it.body)
  })
}
#show heading.where(level: 2): it => block(above: 2.6em, below: 1.3em, sticky: true,
  text(size: 14.5pt, weight: "medium", fill: dl-ink, it.body))
#show heading.where(level: 3): it => block(above: 2.2em, below: 1.1em, sticky: true,
  text(size: 11.5pt, weight: "medium", fill: dl-ink, it.body))
#show strong: it => text(weight: "medium", fill: dl-ink, it.body)
#show emph: it => text(fill: dl-ink, it.body)
#show link: it => underline(stroke: 0.6pt + dl-ink.transparentize(50%), offset: 2.5pt, text(fill: dl-ink, it))
#show raw.where(block: false): it => box(fill: dl-wash, inset: (x: 3pt, y: 1.6pt), outset: (y: 0.5pt), radius: 3pt,
  text(font: dl-mono, size: 9pt, fill: rgb("#8a1022"), it))
// block code: LIGHT panel, hairline border, typst's light syntax theme
#show raw.where(block: true): it => {
  set text(font: dl-mono, size: 8.2pt)
  set par(leading: 0.55em, spacing: 0.55em, justify: false)
  block(width: 100%, fill: dl-panel, radius: 6pt, inset: (x: 12pt, y: 10pt),
    stroke: 0.6pt + rgb("#d0d7de"), breakable: true, it)
}
#show quote.where(block: true): it => block(stroke: (left: 2pt + dl-accent), inset: (left: 12pt, y: 4pt), text(fill: dl-ink, it.body))
#set table(stroke: (x, y) => (bottom: 0.5pt + dl-rule, top: if y == 0 { 0.5pt + dl-rule } else { none }),
  fill: none, inset: (x: 6pt, y: 6pt))
#show table.cell: it => { set text(size: 9.5pt); set align(left); if it.y == 0 { text(fill: dl-muted, weight: "medium", it) } else { it } }
#show image: it => align(center, it)
#show figure: set block(breakable: false, above: 1.4em, below: 1.4em)
#show figure.caption: it => text(size: 8.5pt, fill: dl-muted, it)

// contents
#show outline.entry: set block(spacing: 1.0em)
#show outline.entry: set par(leading: 0.5em)
#show outline.entry.where(level: 1): it => text(fill: dl-ink, it)
#outline(title: text(size: 22pt, weight: "medium", fill: dl-ink)[สารบัญ], depth: 1, indent: 0pt)
#pagebreak()

$body$
