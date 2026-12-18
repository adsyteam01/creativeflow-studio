#!/bin/zsh
set -euo pipefail

ROOT_DIR="/Users/khaedar_/Projects/creativeflow-studio"
MACOS_DIR="$ROOT_DIR/macos"
APP_NAME="CreativeFlow Studio.app"
APP_DIR="$MACOS_DIR/build/$APP_NAME"
ICONSET_DIR="$MACOS_DIR/build/AppIcon.iconset"

rm -rf "$APP_DIR" "$ICONSET_DIR"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources" "$ICONSET_DIR"

# Generate rounded, raised macOS-style AppIcon.icns from public/Logo_3.jpeg
SRC_LOGO="$ROOT_DIR/public/Logo_3.jpeg"
ICON_GEN="$MACOS_DIR/build/make_icon"
clang -O2 -fobjc-arc -framework Cocoa "$MACOS_DIR/make_icon.m" -o "$ICON_GEN"
"$ICON_GEN" "$SRC_LOGO" "$APP_DIR/Contents/Resources/AppIcon.icns"
rm -rf "$ICONSET_DIR" "$ICON_GEN"

# Compile native macOS binary (Objective-C + Cocoa + WebKit)
clang -O2 -fobjc-arc \
  -framework Cocoa -framework WebKit -framework UserNotifications \
  "$MACOS_DIR/main.m" \
  -o "$APP_DIR/Contents/MacOS/CreativeFlowStudio"

cp "$MACOS_DIR/Info.plist" "$APP_DIR/Contents/Info.plist"

# Ad-hoc sign so macOS launches cleanly
codesign --force --deep --sign - "$APP_DIR"

echo "Built: $APP_DIR"
