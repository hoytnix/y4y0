#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
# Mirror apt.ladybird.org's noble repository into the R2 bucket
# y4y0-mirror under ladybird/, for the page's DEFAULT_ROUTES
# (web/src/config.ts): the origin sits behind Cloudflare, which the
# Wisp Worker cannot connect to, and the upstream mirror answers 403
# for it. apt fetches the host over plain HTTP and the page's
# fetchRoutes rewrites it to the R2 copy; InRelease, Packages and the
# .deb are mirrored byte for byte, so apt's signature and hash checks
# pass unchanged. Re-run when Ladybird publishes a new version (the
# InRelease Date changes); only the newest arm64 .deb is mirrored, and
# superseded .deb objects are left in the bucket (versioned names).
#
#   web/scripts/mirror-ladybird.sh
#   BUCKET=y4y0-mirror web/scripts/mirror-ladybird.sh
#
# Prerequisite: wrangler logged in (`npx wrangler login`). Files are
# staged in tmp/ladybird-repo/ (gitignored) and sha256-checked against
# InRelease (dists files) and Packages (the .deb) before upload.
set -euo pipefail

BUCKET="${BUCKET:-y4y0-mirror}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
STAGE="$ROOT/tmp/ladybird-repo"
ORIGIN="https://apt.ladybird.org"
PREFIX="ladybird"
die() { echo "mirror-ladybird: error: $*" >&2; exit 1; }
command -v python3 >/dev/null || die "python3 is required"
command -v curl >/dev/null || die "curl is required"
mkdir -p "$STAGE/dists/noble" "$STAGE/pool/main/l/ladybird"

sha256_of() {
	if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1
	else shasum -a 256 "$1" | cut -d' ' -f1; fi
}
size_of() { stat -c %s "$1" 2>/dev/null || stat -f %z "$1"; }

echo "== $ORIGIN/dists/noble/InRelease =="
curl -fsSL -H "User-Agent: y4y0-mirror-ladybird" "$ORIGIN/dists/noble/InRelease" -o "$STAGE/dists/noble/InRelease" \
	|| die "cannot fetch InRelease"
grep -Eq '^(Suite|Codename): noble' "$STAGE/dists/noble/InRelease" \
	|| die "InRelease is not the noble suite"
# Manifest: relpath<TAB>expected-sha256-or--<TAB>expected-size-or--
eval "$(python3 - "$STAGE/dists/noble/InRelease" <<'PY'
import re, shlex, sys
txt = open(sys.argv[1]).read()
print("REL0=dists/noble/InRelease")
m = re.search(r"^SHA256:\n((?: .*\n)+)", txt, re.M)
rows = []
for line in m.group(1).splitlines():
    h, size, path = line.split()
    rows.append((f"dists/noble/{path}", h, size))
    parts = path.split("/")
    byhash = "/".join(parts[:-1] + ["by-hash", "SHA256", h])
    rows.append((f"dists/noble/{byhash}", h, size))
rows.append(("dists/noble/Release", "-", "-"))
for i, (rel, h, size) in enumerate(rows):
    print(f"REL{i+1}={shlex.quote(rel)}")
    print(f"HSH{i+1}={shlex.quote(h)}")
    print(f"SZ{i+1}={size}")
print(f"N={len(rows)}")
PY
)"

echo "== dists files ($N) =="
for i in $(seq 0 "$N"); do
	eval "rel=\$REL$i"
	path="$STAGE/$rel"
	mkdir -p "$(dirname "$path")"
	if [ ! -f "$path" ]; then
		echo "  get $rel"
		curl -fsSL -H "User-Agent: y4y0-mirror-ladybird" "$ORIGIN/$rel" -o "$path.part" || die "cannot fetch $rel"
		mv "$path.part" "$path"
	fi
	if [ "$i" -gt 0 ]; then
		eval "want_hash=\$HSH$i; want_size=\$SZ$i"
		[ "$want_size" = "-" ] || [ "$(size_of "$path")" = "$want_size" ] || die "$rel: size $(size_of "$path"), InRelease says $want_size"
		[ "$want_hash" = "-" ] || [ "$(sha256_of "$path")" = "$want_hash" ] || die "$rel: sha256 mismatch vs InRelease"
	fi
done

echo "== newest arm64 .deb from Packages =="
eval "$(python3 - "$STAGE/dists/noble/main/binary-arm64/Packages" <<'PY'
import re, shlex, sys
best = None
for stanza in open(sys.argv[1]).read().strip().split("\n\n"):
    f = {}
    for line in stanza.splitlines():
        if ": " in line:
            k, v = line.split(": ", 1); f[k] = v
    if f.get("Architecture") not in ("arm64", "all"):
        continue
    key = tuple(int(n) for n in re.findall(r"\d+", f["Version"]))
    if best is None or key > best[0]:
        best = (key, f["Filename"], f["SHA256"], f["Size"], f["Version"])
print(f"DEBFILE={shlex.quote(best[1])}")
print(f"DEBHASH={best[2]}")
print(f"DEBSIZE={best[3]}")
print(f"DEBVER={shlex.quote(best[4])}")
PY
)"
echo "  $DEBFILE ($DEBVER, $DEBSIZE bytes)"
if [ ! -f "$STAGE/$DEBFILE" ] || [ "$(size_of "$STAGE/$DEBFILE")" != "$DEBSIZE" ]; then
	curl -fsSL -H "User-Agent: y4y0-mirror-ladybird" "$ORIGIN/$DEBFILE" -o "$STAGE/$DEBFILE.part" || die "cannot fetch $DEBFILE"
	mv "$STAGE/$DEBFILE.part" "$STAGE/$DEBFILE"
fi
[ "$(size_of "$STAGE/$DEBFILE")" = "$DEBSIZE" ] || die "$DEBFILE: size mismatch vs Packages"
[ "$(sha256_of "$STAGE/$DEBFILE")" = "$DEBHASH" ] || die "$DEBFILE: sha256 mismatch vs Packages"
echo "  sha256 ok"

echo "== uploading $PREFIX/ to $BUCKET =="
put() { # relpath content-type cache-control
	echo "  put $PREFIX/$1"
	npx wrangler r2 object put "$BUCKET/$PREFIX/$1" --file="$STAGE/$1" \
		--content-type="$2" --cache-control="$3" --remote >/dev/null
}
for i in $(seq 0 "$N"); do
	eval "rel=\$REL$i"
	put "$rel" "text/plain" "public, max-age=86400"
done
put "$DEBFILE" "application/octet-stream" "public, max-age=31536000, immutable"

URL="$(npx wrangler r2 bucket dev-url get "$BUCKET" 2>/dev/null | grep -oE 'https://[a-z0-9.-]+\.r2\.dev' | head -1 || true)"
cat <<EOF

Done. DEFAULT_ROUTES entry (web/src/config.ts):
  "apt.ladybird.org": "${URL:-https://<bucket>.r2.dev}/$PREFIX",
Rebuild and redeploy the page afterwards:
  KW_MIRROR=${URL:-https://<bucket>.r2.dev} KW_WISP=wss://y4y0-wisp.michael-hoyt.workers.dev/ NITRO_PRESET=cloudflare-pages pnpm build:web
  npx wrangler pages deploy web/dist --project-name y4y0
EOF
