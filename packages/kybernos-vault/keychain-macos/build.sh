#!/usr/bin/env bash
# Builds kybernos-keychain, the macOS Keychain helper of the vault, next to this file (build/kybernos-keychain).
#   bash build.sh        (needs Xcode or the Command Line Tools)
# Signed ad hoc by the compiler: enough to run on the Mac that built it. A copy for other Macs needs a Developer ID signature, and a
# rebuilt helper is a different program to the Keychain: the item it made before asks the person again (re-run `set` after a rebuild).
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ "$(uname -s)" != "Darwin" ]; then echo "The Keychain helper is for macOS: nothing to build on $(uname -s)." >&2; exit 2; fi
if ! command -v swiftc >/dev/null 2>&1; then echo "swiftc not found: install Xcode or the Command Line Tools (xcode-select --install)." >&2; exit 2; fi
mkdir -p "$here/build"
swiftc -O "$here/kybernos-keychain.swift" -o "$here/build/kybernos-keychain"
codesign --force --sign - "$here/build/kybernos-keychain" >/dev/null 2>&1 || true
echo "$here/build/kybernos-keychain"
