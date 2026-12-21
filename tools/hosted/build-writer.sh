#!/usr/bin/env bash
# sqlite_dbpage is compiled into SQLite, not a loadable extension. Pin the
# public-domain amalgamation to the same release as the private WASM writer.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
cache="${XDG_CACHE_HOME:-$HOME/.cache}/peep-hosted"
mkdir -p "$cache"
hash=$(sha256sum build-writer.sh sqlite-writer.c | sha256sum | cut -d' ' -f1)
writer="$cache/writer-$hash"
if [[ ! -x "$writer" ]]; then
  tmp=$(mktemp -d "$cache/build.XXXXXXXX")
  trap 'rm -rf -- "$tmp"' EXIT
  archive="$cache/sqlite-amalgamation-3550000.zip"
  digest=d1ae05ff834bde94ce8d795034d3727ea12fae09711b96703539ba580b824214
  verified() { [[ -f "$1" && $(openssl dgst -sha3-256 -r "$1" | cut -d' ' -f1) == "$digest" ]]; }
  if ! verified "$archive"; then
    curl -fsS --max-time 120 "https://www.sqlite.org/2026/${archive##*/}" -o "$tmp/sqlite.zip"
    verified "$tmp/sqlite.zip" || { echo "SQLite source checksum mismatch." >&2; exit 1; }
    mv "$tmp/sqlite.zip" "$archive"
  fi
  unzip -qj "$archive" '*/sqlite3.c' '*/sqlite3.h' -d "$tmp"
  cc -O2 -DSQLITE_ENABLE_DBPAGE_VTAB -DSQLITE_OMIT_LOAD_EXTENSION -DSQLITE_THREADSAFE=0 \
    -I"$tmp" sqlite-writer.c "$tmp/sqlite3.c" -lm -o "$tmp/writer"
  mv "$tmp/writer" "$writer"
fi
printf '%s\n' "$writer"
