#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
# Mirror a pithings/unkernel GitHub release into the R2 bucket y4y0-mirror
# at <tag>/<file>, so a page built with KW_MIRROR=<r2 public URL> loads its
# kernels, GL renderer, Vulkan translator and distro images from R2 with
# CORS. The upstream mirror (mirror.unkernel.dev) answers only unkernel.dev,
# localhost, LAN and *.vercel.app, so from https://y4y0.pages.dev its CORS
# preflight returns 403 and no distro image (read with Range) loads.
#
#   web/scripts/mirror-r2.sh [TAG]      (default: v0.3.0-261208-e33fa0c)
#   BUCKET=y4y0-mirror web/scripts/mirror-r2.sh v0.3.0-261208-e33fa0c
#
# Prerequisite: R2 enabled on the Cloudflare account in the dashboard
# (wrangler fails with code 10042 until it is) and wrangler logged in
# (`npx wrangler login`). Assets are downloaded to tmp/r2-stage/<tag>/
# (gitignored), sha256-checked against the GitHub API digests, uploaded
# with wrangler, and the bucket's public r2.dev URL enabled with the CORS
# policy in r2-cors.json (next to this script). Probe curls run at the end.
# Then rebuild and redeploy the page:
#   KW_MIRROR=<r2 public URL> NITRO_PRESET=cloudflare-pages pnpm build:web
#   npx wrangler pages deploy web/dist --project-name y4y0
set -euo pipefail

TAG="${1:-v0.3.0-261208-e33fa0c}"
BUCKET="${BUCKET:-y4y0-mirror}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
STAGE="$ROOT/tmp/r2-stage/$TAG"
CORS="$ROOT/web/scripts/r2-cors.json"
REPO="pithings/unkernel"
die() { echo "mirror-r2: error: $*" >&2; exit 1; }
command -v python3 >/dev/null || die "python3 is required (to read the GitHub API reply)"
command -v curl >/dev/null || die "curl is required"
mkdir -p "$STAGE"

sha256_of() {
	if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1
	else shasum -a 256 "$1" | cut -d' ' -f1; fi
}
content_type() {
	case "$1" in
	*.wasm) echo "application/wasm" ;;
	*.wasm.gz | *.tgz) echo "application/gzip" ;;
	*.mjs) echo "text/javascript" ;;
	*.json) echo "application/json" ;;
	*.md) echo "text/markdown" ;;
	*) echo "application/octet-stream" ;;
	esac
}

echo "== release $TAG of $REPO =="
API="https://api.github.com/repos/$REPO/releases/tags/$TAG"
TOKEN="${GITHUB_TOKEN:-${GH_TOKEN:-}}"
if [ -n "$TOKEN" ]; then
	curl -fsSL -H "Authorization: Bearer $TOKEN" -H "User-Agent: y4y0-mirror-r2" -H "Accept: application/vnd.github+json" "$API" -o "$STAGE/release.json" \
		|| die "no release $TAG on $REPO (GitHub API failed; a proxy or rate limit?)"
else
	curl -fsSL -H "User-Agent: y4y0-mirror-r2" -H "Accept: application/vnd.github+json" "$API" -o "$STAGE/release.json" \
		|| die "no release $TAG on $REPO (GitHub API failed; a proxy or rate limit?)"
fi
eval "$(python3 - "$STAGE/release.json" <<'PY'
import json, shlex, sys
rel = json.load(open(sys.argv[1]))
print(f"N={len(rel['assets'])}")
for i, a in enumerate(sorted(rel["assets"], key=lambda x: x["name"])):
    print(f"F{i}={shlex.quote(a['name'])}")
    print(f"S{i}={a['size']}")
    print(f"D{i}={shlex.quote((a.get('digest') or '').removeprefix('sha256:'))}")
PY
)"
[ "${N:-0}" -gt 0 ] || die "$TAG has no assets"

echo "== staging $N assets in ${STAGE#$ROOT/}/ (sha256 vs the API digests) =="
for i in $(seq 0 $((N - 1))); do
	eval "f=\$F$i; s=\$S$i; d=\$D$i"
	if [ ! -f "$STAGE/$f" ] || [ "$(stat -c %s "$STAGE/$f" 2>/dev/null || stat -f %z "$STAGE/$f")" != "$s" ]; then
		echo "  get $f ($s bytes)"
		curl -fsSL -H "User-Agent: y4y0-mirror-r2" "https://github.com/$REPO/releases/download/$TAG/$f" -o "$STAGE/$f.part"
		mv "$STAGE/$f.part" "$STAGE/$f"
	fi
	got="$(sha256_of "$STAGE/$f")"
	[ "$got" = "$d" ] || die "$f: sha256 $got, the release says $d"
	echo "  ok  $f"
done

echo "== bucket $BUCKET =="
if ! npx wrangler r2 bucket create "$BUCKET" >"$STAGE/create.log" 2>&1; then
	if npx wrangler r2 bucket info "$BUCKET" >/dev/null 2>&1; then
		echo "  bucket exists, reusing it"
	else
		cat "$STAGE/create.log" >&2
		die "cannot create bucket $BUCKET. If the error is code 10042, enable R2 for the account in the Cloudflare dashboard first (R2, then add a payment method), then re-run."
	fi
fi
npx wrangler r2 bucket dev-url enable "$BUCKET" >/dev/null
URL="$(npx wrangler r2 bucket dev-url get "$BUCKET" 2>/dev/null | grep -oE 'https://[a-z0-9.-]+\.r2\.dev' | head -1 || true)"
[ -n "$URL" ] || die "no r2.dev URL for $BUCKET yet (check: npx wrangler r2 bucket dev-url get $BUCKET)"
echo "  public URL: $URL"
npx wrangler r2 bucket cors set "$BUCKET" --file "$CORS" --force >/dev/null
echo "  CORS set from web/scripts/r2-cors.json"

echo "== uploading $TAG/ to $BUCKET =="
for i in $(seq 0 $((N - 1))); do
	eval "f=\$F$i"
	echo "  put $TAG/$f ($(content_type "$f"))"
	npx wrangler r2 object put "$BUCKET/$TAG/$f" --file="$STAGE/$f" \
		--content-type="$(content_type "$f")" \
		--cache-control="public, max-age=31536000, immutable" --remote >/dev/null
done

echo "== probes (origin https://y4y0.pages.dev) =="
echo "-- preflight OPTIONS $URL/$TAG/alpine.erofs"
curl -sS -i -m 30 -X OPTIONS "$URL/$TAG/alpine.erofs" \
	-H "Origin: https://y4y0.pages.dev" -H "Access-Control-Request-Method: GET" \
	-H "Access-Control-Request-Headers: range" | grep -iE '^HTTP/|access-control-(allow-)?(origin|methods|headers)' || true
echo "-- Range GET $URL/$TAG/alpine.erofs (bytes 0-1023)"
curl -sS -D - -o /dev/null -m 30 -H "Origin: https://y4y0.pages.dev" -H "Range: bytes=0-1023" \
	"$URL/$TAG/alpine.erofs" | grep -iE '^HTTP/|access-control-allow-origin|content-range|accept-ranges|content-length|etag' || true

cat <<EOF

Done. R2 public URL: $URL
Rebuild and redeploy the page from the repository root:
  KW_MIRROR=$URL NITRO_PRESET=cloudflare-pages pnpm build:web
  npx wrangler pages deploy web/dist --project-name y4y0
EOF
