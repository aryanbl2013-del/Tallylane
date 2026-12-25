#!/bin/bash
# Builds Tallylane.apk (Android 10 and newer) from index.html two folders up. Needs the Android SDK and a JDK (17 or newer). Nothing is downloaded.
# The key in $KEYS proves that an update comes from the same maker. Without it, phones refuse updates, so keep a copy somewhere safe and never put it in git.
set -euo pipefail
cd "$(dirname "$0")"; HERE="$PWD"
[ -f ../local.sh ] && . ../local.sh # where the tools are on this computer, not in git
SDK="${ANDROID_HOME:?Set ANDROID_HOME to the folder of the Android SDK}"; [ -z "${JAVA_HOME:-}" ] || export PATH="$JAVA_HOME/bin:$PATH"
KEYS="${TALLYLANE_KEYS:-$HOME/Tallylane signing key}"; OUT="$HERE/../out"
T="$(ls -d "$SDK"/build-tools/* | tail -1)"; JAR="$(ls -d "$SDK"/platforms/android-*/android.jar | tail -1)"
VERSION="$(cat ../version.txt)"
grep -qF "Version $VERSION." ../../index.html || { echo "index.html does not say Version $VERSION"; exit 1; }
W="$(mktemp -d "${TMPDIR:-/tmp}/tallylane-apk.XXXXXX")"; trap 'rm -rf "$W"' EXIT
mkdir -p "$W/assets" "$W/classes" "$W/dex" "$OUT"
cp ../../index.html "$W/assets/"
"$T/aapt2" compile --dir res -o "$W/res.zip"
IFS=. read -r major minor patch <<< "$VERSION" # Android only installs an update whose number is higher
"$T/aapt2" link --version-name "$VERSION" --version-code $((major*10000+minor*100+patch)) -o "$W/base.apk" -I "$JAR" --manifest AndroidManifest.xml -A "$W/assets" "$W/res.zip"
javac -Xlint:all,-options,-serial,-deprecation -Werror -source 17 -target 17 -encoding utf-8 -classpath "$JAR" -d "$W/classes" $(find src -name '*.java')
find "$W/classes" -name '*.class' -print0 | xargs -0 "$T/d8" --release --min-api 29 --lib "$JAR" --output "$W/dex"
(cd "$W/dex" && zip -q -X "$W/base.apk" classes.dex)
"$T/zipalign" -f 4 "$W/base.apk" "$W/aligned.apk"
if [ ! -f "$KEYS/tallylane.p12" ]; then
  mkdir -p "$KEYS"; chmod 700 "$KEYS"; (umask 077; openssl rand -hex 24 > "$KEYS/password.txt")
  keytool -genkeypair -keystore "$KEYS/tallylane.p12" -storetype PKCS12 -storepass:file "$KEYS/password.txt" -alias tallylane -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=Tallylane" 2>/dev/null
  chmod 600 "$KEYS/tallylane.p12"; echo "made a new signing key in $KEYS"
fi
"$T/apksigner" sign --ks "$KEYS/tallylane.p12" --ks-pass "file:$KEYS/password.txt" --min-sdk-version 29 --out "$W/Tallylane.apk" "$W/aligned.apk"
"$T/apksigner" verify --min-sdk-version 29 "$W/Tallylane.apk"
cp "$W/Tallylane.apk" "$OUT/"; ls -l "$OUT/Tallylane.apk"
