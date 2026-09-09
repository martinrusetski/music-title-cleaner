#!/bin/sh
set -eu

PROJECT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
APP_NAME='Music Title Normalizer.app'
DESTINATION="/Applications/$APP_NAME"

fail() {
    printf '%s\n' "$*" >&2
    exit 1
}

[ "$(uname -s)" = Darwin ] || fail 'This script requires macOS.'
[ "$(uname -m)" = arm64 ] || fail 'The current app build requires Apple Silicon. Run this from a native terminal.'
[ "$(id -u)" -ne 0 ] || fail 'Run this script without sudo. It will request administrator access only if installation needs it.'
command -v npm >/dev/null 2>&1 || fail 'Install Node.js and npm before running this script.'

check_closed() {
    if pgrep -f '/Music Title Normalizer[.]app/Contents/MacOS/' >/dev/null; then
        fail 'Quit Music Title Normalizer, then run this script again.'
    fi
}

check_closed
cd "$PROJECT_DIR"
export TMPDIR="${TMPDIR:-/tmp}"
printf '%s\n' 'Installing dependencies...'
npm ci
printf '%s\n' 'Installing the Electron runtime...'
node node_modules/electron/install.js
printf '%s\n' 'Building Music Title Normalizer...'
npm run build

SOURCE="$PROJECT_DIR/dist/mac-arm64/$APP_NAME"
[ -d "$SOURCE" ] || fail "Build did not produce $SOURCE"
codesign --verify --deep --strict "$SOURCE"
check_closed

# Stage and verify the complete bundle before replacing an existing installation.
INSTALL_STAGE=$(mktemp -d /Applications/.music-title-normalizer.XXXXXX 2>/dev/null) || INSTALL_STAGE=''
if [ -n "$INSTALL_STAGE" ]; then
    elevated=false
else
    printf '%s\n' 'Administrator access is required to install in /Applications.'
    sudo -v
    INSTALL_STAGE=$(sudo mktemp -d /Applications/.music-title-normalizer.XXXXXX)
    elevated=true
fi

install_command() {
    if [ "$elevated" = true ]; then
        sudo "$@"
    else
        "$@"
    fi
}

cleanup() {
    install_command rm -rf "$INSTALL_STAGE"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

install_command ditto "$SOURCE" "$INSTALL_STAGE/$APP_NAME"
install_command codesign --verify --deep --strict "$INSTALL_STAGE/$APP_NAME"
check_closed
if [ -e "$DESTINATION" ] || [ -L "$DESTINATION" ]; then
    install_command mv "$DESTINATION" "$INSTALL_STAGE/previous.app"
fi
if ! install_command mv "$INSTALL_STAGE/$APP_NAME" "$DESTINATION"; then
    if [ -e "$INSTALL_STAGE/previous.app" ] || [ -L "$INSTALL_STAGE/previous.app" ]; then
        if ! install_command mv "$INSTALL_STAGE/previous.app" "$DESTINATION"; then
            trap - EXIT
            fail "Installation failed. The previous app is preserved in $INSTALL_STAGE/previous.app"
        fi
    fi
    fail 'Installation failed; the previous installation was restored if present.'
fi
printf 'Installed %s\n' "$DESTINATION"
