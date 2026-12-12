#!/usr/bin/env bash
# Builds "Kybernos Listen.app", the meeting listener of kybernos-call, from the Swift sources next to this file.
#   bash build.sh [<output dir>]   -> <output dir>/Kybernos Listen.app (default: build/); needs Xcode or the Command Line Tools, macOS 14.4+
# The app is signed ad hoc: enough to run on the Mac that built it. It prints the path of the app on its last line.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$here"
dest="${1:-$here/build}"

if [ "$(uname -s)" != "Darwin" ]; then echo "Kybernos Listen is a macOS app: nothing to build on $(uname -s)." >&2; exit 2; fi
if ! command -v swift >/dev/null 2>&1; then echo "swift not found: install Xcode or the Command Line Tools (xcode-select --install)." >&2; exit 2; fi

swift build -c release >&2
bin="$(swift build -c release --show-bin-path)/KybernosListen"

app="$dest/Kybernos Listen.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS"
cp "$bin" "$app/Contents/MacOS/KybernosListen"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>app.kybernos.listen</string>
  <key>CFBundleName</key><string>Kybernos Listen</string>
  <key>CFBundleDisplayName</key><string>Kybernos Listen</string>
  <key>CFBundleExecutable</key><string>KybernosListen</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>14.4</string>
  <key>LSUIElement</key><true/>
  <key>NSMicrophoneUsageDescription</key><string>Kybernos écoute votre voix pendant la réunion pour l’écrire. Le son n’est pas gardé. / Kybernos listens to your voice during the meeting to write it down. The sound is not kept.</string>
  <key>NSAudioCaptureUsageDescription</key><string>Kybernos écoute le son de la réunion (les autres participants) pour l’écrire. Le son n’est pas gardé. / Kybernos listens to the meeting's sound (the other people) to write it down. The sound is not kept.</string>
</dict>
</plist>
PLIST
codesign --force --sign - "$app" >&2
echo "$app"
