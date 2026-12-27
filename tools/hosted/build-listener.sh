#!/usr/bin/env bash
# The speech recogniser that hears a waiting recording's opening (listener.mjs):
# whisper.cpp and OpenAI's Whisper "base" model, both MIT, pinned by checksum.
# Prints the program and the model, one on each line. Needs cmake and a C++ compiler.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
cache="${XDG_CACHE_HOME:-$HOME/.cache}/peep-hosted"
mkdir -p "$cache"
release=1.9.6
sources=7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445
weights=60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe
program="$cache/whisper-$release" model="$cache/whisper-base-${weights:0:12}.bin"
tmp=$(mktemp -d "$cache/build.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
fetch() {
  curl -fsSL --retry 2 --max-time 900 "$1" -o "$2"
  [[ $(sha256sum "$2" | cut -d' ' -f1) == "$3" ]] || { echo "Checksum mismatch: $1" >&2; exit 1; }
}
if [[ ! -x $program ]]; then
  command -v cmake >/dev/null || { echo 'cmake is not installed.' >&2; exit 1; }
  fetch "https://github.com/ggml-org/whisper.cpp/archive/refs/tags/v$release.tar.gz" "$tmp/source.tgz" "$sources"
  mkdir "$tmp/source"
  tar xzf "$tmp/source.tgz" -C "$tmp/source" --strip-components=1
  cmake -S "$tmp/source" -B "$tmp/build" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
    -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF >&2
  cmake --build "$tmp/build" --target whisper-cli -j 4 >&2
  mv "$tmp/build/bin/whisper-cli" "$program"
fi
if [[ ! -f $model ]]; then
  fetch https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin "$tmp/model" "$weights"
  mv "$tmp/model" "$model"
fi
printf '%s\n%s\n' "$program" "$model"
