#!/bin/bash
# Downloads the Sparkle release the app ships with into .cache/sparkle, checks it against its
# checksum, and prints the folder it unpacked to. Later runs reuse the folder.
set -euo pipefail
cd "$(dirname "$0")/.."

SPARKLE_VERSION="2.11.0"
SPARKLE_SHA256="34940e60a4f8a0b1c3bcbb8a6ecc15a0708b55d0b667e9a3bfc732df354bb89e"
DIR=".cache/sparkle/$SPARKLE_VERSION"

if [ ! -d "$DIR/Sparkle.framework" ]; then
    TEMP="$(mktemp -d)"
    trap 'rm -rf "$TEMP"' EXIT
    curl -fsSL "https://github.com/sparkle-project/Sparkle/releases/download/$SPARKLE_VERSION/Sparkle-$SPARKLE_VERSION.tar.xz" -o "$TEMP/sparkle.tar.xz"
    echo "$SPARKLE_SHA256  $TEMP/sparkle.tar.xz" | shasum -a 256 -c - > /dev/null \
        || { echo "The Sparkle download doesn't match its checksum" >&2; exit 1; }
    mkdir "$TEMP/unpacked"
    tar -xJf "$TEMP/sparkle.tar.xz" -C "$TEMP/unpacked"
    mkdir -p "$(dirname "$DIR")"
    rm -rf "$DIR"
    mv "$TEMP/unpacked" "$DIR"
fi
echo "$PWD/$DIR"
