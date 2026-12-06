#!/usr/bin/env bash
# Build the Cat Lab Ltd UI kit from src/catlab.css:
#   dist/kit.css       the bundle: Tailwind v4 + theme + components, minified (index.html and guide.html link it)
#   starter-cdn.html   the CDN starter: its inline theme block is refreshed from src/catlab.css
# Needs curl and python3 only. The pinned Tailwind CLI is downloaded once, checked against the
# sha256 published with the release, and cached in ~/.cache/catlab-ui-kit/.
#   ./build.sh
set -euo pipefail
cd "$(dirname "$0")"

TW_VERSION=4.3.5
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64)  ASSET=tailwindcss-macos-arm64; SUM=f3f4f5d1727e2b693b8f1c9a1492b5dd87008c86ea286bee1589cb458e6235fc ;;
  Darwin-x86_64) ASSET=tailwindcss-macos-x64;   SUM=a63702686a3ed048b3135d84a73be49ea9d47f880c9b20e54b3ef60934ad8cdf ;;
  Linux-x86_64)  ASSET=tailwindcss-linux-x64;   SUM=e47695cee3f0d90623a91f3939b08bdee610eb5ad99340adff9d4145b284d6cc ;;
  Linux-aarch64) ASSET=tailwindcss-linux-arm64; SUM=ffcd0d21dbd7c605dc12743ff0c0b47debc963c86b399674084c1c8f2c96ecad ;;
  *) echo "no pinned Tailwind CLI for $(uname -sm); add its sha256 from the release's sha256sums.txt" >&2; exit 1 ;;
esac

sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }

BIN="${XDG_CACHE_HOME:-$HOME/.cache}/catlab-ui-kit/$ASSET-$TW_VERSION"
if [ ! -x "$BIN" ] || [ "$(sha256 "$BIN")" != "$SUM" ]; then
  mkdir -p "$(dirname "$BIN")"
  curl -fsSL -o "$BIN.part" "https://github.com/tailwindlabs/tailwindcss/releases/download/v$TW_VERSION/$ASSET"
  GOT=$(sha256 "$BIN.part")
  [ "$GOT" = "$SUM" ] || { rm -f "$BIN.part"; echo "checksum mismatch for $ASSET: got $GOT" >&2; exit 1; }
  chmod +x "$BIN.part" && mv "$BIN.part" "$BIN"
fi

# The CDN compiler (@tailwindcss/browser) injects Tailwind only when its CSS text has no
# "@import" anywhere, comments included: one stray mention and the starter loses every utility.
if grep -nE '@(import|source)' src/catlab.css >&2; then
  echo "src/catlab.css must not contain @import or @source (see the lines above)" >&2; exit 1
fi

mkdir -p dist
"$BIN" -i src/kit.css -o dist/kit.css --minify
for want in '.cl-btn' '--color-primary' 'data-theme' '.bg-primary'; do
  grep -qF -- "$want" dist/kit.css || { echo "dist/kit.css is missing $want" >&2; exit 1; }
done

python3 -I - <<'PY'
import re
theme = open("src/catlab.css", encoding="utf-8").read().rstrip() + "\n"
path = "starter-cdn.html"
page = open(path, encoding="utf-8").read()
begin, end = "/* BEGIN src/catlab.css", "/* END src/catlab.css */"
pattern = re.compile(re.escape(begin) + r"[^\n]*\n.*?" + re.escape(end), re.S)
assert len(pattern.findall(page)) == 1, "starter-cdn.html needs exactly one BEGIN/END theme block"
block = begin + ": copied by build.sh, edit the source and rebuild */\n" + theme + end
open(path, "w", encoding="utf-8").write(pattern.sub(lambda _: block, page))
PY

printf 'BUILD DONE: dist/kit.css %s bytes (tailwindcss %s), starter-cdn.html theme refreshed\n' \
  "$(wc -c < dist/kit.css | tr -d ' ')" "$TW_VERSION"
