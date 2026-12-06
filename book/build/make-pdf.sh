#!/bin/sh
# book.pdf from the same chapter files the site reads: pandoc -> typst with the light docs-look template.
set -e
cd "$(dirname "$0")/.."
python3 build/make-appendix.py
python3 build/make-full.py >/dev/null
# 98-read-all.md is the site's one-page copy of the chapters: never in the PDF
pandoc $(ls [0-9][0-9]-*.md | grep -v '^98-') -f markdown-implicit_figures -t typst --syntax-highlighting=none \
  --template build/book.template.typ -o build/body.typ
# images: paths relative to build/, never taller than 11 cm
sed -i '' -e 's#image("images/#image(height: 11cm, fit: "contain", "../images/#g' build/body.typ
typst compile --root . build/body.typ book.pdf
pdfinfo book.pdf | grep Pages
