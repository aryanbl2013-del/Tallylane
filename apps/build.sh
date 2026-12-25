#!/bin/bash
# Builds Tallylane.app and Tallylane.dmg (Mac, Apple and Intel chips) and Tallylane.exe (Windows, 64-bit) from index.html in the folder above.
# Runs on a Mac with Go and the Xcode command line tools. Nothing is downloaded.
set -euo pipefail
cd "$(dirname "$0")"; HERE="$PWD"
[ -f local.sh ] && . ./local.sh # where the tools are on this computer, not in git
GO="${GO:-$(command -v go)}"
VERSION="$(cat version.txt)"; [ -n "$VERSION" ]
grep -qF "Version $VERSION." ../index.html || { echo "index.html does not say Version $VERSION"; exit 1; }
W="$(mktemp -d "${TMPDIR:-/tmp}/tallylane-build.XXXXXX")"
trap 'chmod -R u+w "$W"; rm -rf "$W"' EXIT
APP="$W/Tallylane.app"
mkdir -p "$W/src/web" "$W/win" "$W/Tallylane.iconset" "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp go.mod ./*.go "$W/src/"; cp ../index.html "$W/src/web/"

# icons: the Mac one has a margin around the tile, the Windows one fills the square
for n in 16 32 128 256 512; do
  sips -z $n $n icon.png --out "$W/Tallylane.iconset/icon_${n}x${n}.png" >/dev/null
  sips -z $((n*2)) $((n*2)) icon.png --out "$W/Tallylane.iconset/icon_${n}x${n}@2x.png" >/dev/null
done
iconutil -c icns "$W/Tallylane.iconset" -o "$APP/Contents/Resources/Tallylane.icns"
sips -c 824 824 icon.png --out "$W/full.png" >/dev/null
pics=(); for n in 16 24 32 48 64 128 256; do sips -z $n $n "$W/full.png" --out "$W/win/$n.png" >/dev/null; pics+=("$W/win/$n.png"); done
python3 resource.py "$W/src/tallylane_windows_amd64.syso" "${pics[@]}"

export GOTOOLCHAIN=local GOPROXY=off GOTELEMETRY=off GOFLAGS=-buildvcs=false CGO_ENABLED=0 GOCACHE="${GO_CACHE:-$W/cache}" GOPATH="$W/gopath"
cd "$W/src"
"$GO" vet .; GOOS=windows GOARCH=amd64 "$GO" vet .
"$GO" test .
# -trimpath and no build id: nothing about the computer that built it goes into the files
for a in arm64 amd64; do GOOS=darwin GOARCH=$a "$GO" build -trimpath -ldflags "-s -w -buildid=" -o "$W/mac-$a" .; done
lipo -create "$W/mac-arm64" "$W/mac-amd64" -output "$APP/Contents/MacOS/Tallylane"
GOOS=windows GOARCH=amd64 "$GO" build -trimpath -ldflags "-H windowsgui -s -w -buildid=" -o "$W/Tallylane.exe" .

cat > "$APP/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Tallylane</string>
<key>CFBundleIdentifier</key><string>app.tallylane</string>
<key>CFBundleExecutable</key><string>Tallylane</string>
<key>CFBundleIconFile</key><string>Tallylane</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$VERSION</string>
<key>CFBundleVersion</key><string>$VERSION</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
<key>LSUIElement</key><true/>
</dict></plist>
P
# Without SIGN_ID, other Macs warn before opening the app. With an Apple Developer ID:
#   SIGN_ID="Developer ID Application: ..." NOTARY_PROFILE="name saved with xcrun notarytool store-credentials" bash build.sh
SIGN_ID="${SIGN_ID:--}"; how=(--force --options runtime --sign "$SIGN_ID"); [ "$SIGN_ID" = - ] || how+=(--timestamp)
codesign "${how[@]}" "$APP"
codesign --verify --strict "$APP"
# the .dmg shows Tallylane next to a shortcut to Applications, to drag it across
mkdir "$W/dmg"; ditto "$APP" "$W/dmg/Tallylane.app"; ln -s /Applications "$W/dmg/Applications"
hdiutil create -quiet -volname Tallylane -srcfolder "$W/dmg" -fs HFS+ -format UDZO "$W/Tallylane.dmg"
hdiutil verify -quiet "$W/Tallylane.dmg"
if [ "$SIGN_ID" != - ]; then
  codesign --force --timestamp --sign "$SIGN_ID" "$W/Tallylane.dmg"
  if [ -n "${NOTARY_PROFILE:-}" ]; then
    xcrun notarytool submit "$W/Tallylane.dmg" --keychain-profile "$NOTARY_PROFILE" --wait
    xcrun stapler staple "$W/Tallylane.dmg"
  fi
fi
mkdir -p "$HERE/out/Tallylane.app"; rsync -a --delete "$APP/" "$HERE/out/Tallylane.app/"; cp "$W/Tallylane.exe" "$W/Tallylane.dmg" "$HERE/out/"
ls -l "$HERE/out"
