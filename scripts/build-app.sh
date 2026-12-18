#!/bin/bash
# Builds "Music Title Normalizer.app" into dist/mac-arm64, with Sparkle inside for updates.
#
# Signs with your Apple Development certificate, or the identity in SIGNING_IDENTITY. macOS ties the
# app's permission to control Music to its signature, so a build signed with the same certificate
# keeps it. Without a certificate the build is signed ad hoc: it runs, but macOS asks for that
# permission again after every build.
set -euo pipefail
cd "$(dirname "$0")/.."

APP="dist/mac-arm64/Music Title Normalizer.app"
# The version is in VERSION. The build number counts the commits on main, so every later build has
# a higher one, which is how Sparkle tells which build is newer.
VERSION="$(tr -d '[:space:]' < VERSION)"
BUILD_NUMBER="${BUILD_NUMBER:-$(git rev-list --count HEAD)}"
SPARKLE="$(scripts/fetch-sparkle.sh)"

IDENTITY="${SIGNING_IDENTITY:-$(security find-identity -v -p codesigning | awk -F'"' '/Apple Development/ { print $2; exit }')}"
if [ -z "$IDENTITY" ]; then
    echo "No Apple Development certificate found. Signing ad hoc: macOS will ask again for access to Music." >&2
    IDENTITY="-"
fi

npm run build:renderer
rm -rf "$APP"
ELECTRON_BUILDER_CACHE="${TMPDIR:-/tmp}/music-title-normalizer-builder-cache" npx electron-builder --dir \
    -c.extraMetadata.version="$VERSION" -c.buildVersion="$BUILD_NUMBER"

# Sparkle and the addon that lets the main process drive it sit side by side in Contents/Frameworks.
FRAMEWORKS="$APP/Contents/Frameworks"
ditto "$SPARKLE/Sparkle.framework" "$FRAMEWORKS/Sparkle.framework"
clang -bundle -fobjc-arc -arch arm64 -mmacosx-version-min=13.0 -O2 -Wall -Wextra -Wno-unused-parameter \
    -I node_modules/node-api-headers/include -F "$SPARKLE" -framework Sparkle -framework Foundation \
    -undefined dynamic_lookup -Wl,-rpath,@loader_path \
    -o "$FRAMEWORKS/SparkleBridge.node" native/sparkle-bridge.m
cp LICENSE "$APP/Contents/Resources/LICENSE.txt"
cp "$SPARKLE/LICENSE" "$APP/Contents/Resources/Sparkle-LICENSE.txt"

# The app doesn't use the hardened runtime, so one signature over everything is enough. The addon
# isn't a bundle, so --deep doesn't reach it: it's signed first.
codesign --force --sign "$IDENTITY" "$FRAMEWORKS/SparkleBridge.node"
codesign --force --deep --sign "$IDENTITY" "$APP"
codesign --verify --deep --strict "$APP"
echo "Built $APP $VERSION ($BUILD_NUMBER), signed by $IDENTITY"
