# Android USB

Control a physical Android phone (or local Android emulator) connected over USB through ADB directly from Kybernos. Build, install an APK, launch the app, inspect the screen and UI accessibility tree, tap/swipe/type, and read `logcat` crash traces.

## Requirements

- Android Debug Bridge (`adb`) installed on this computer (for example `brew install android-platform-tools` on macOS).
- **USB debugging** enabled in the Android phone's Developer options, and the RSA trust prompt accepted on the phone screen.

## Use

1. Plug the Android phone in over USB and open **Settings › Android USB**.
2. Click **Use in chats** on the detected phone (or toggle it from the pill under the chat message box). That selection is the explicit consent: no tool takes a device serial, so a model can never target a phone you did not choose.
3. Ask the agent to install an APK from your workspace, launch it, inspect the screen, run a UI test scenario, or check `logcat`.

You can also view a live screenshot right inside **Settings › Android USB**, click directly on the preview to tap the real phone, press hardware buttons (Back, Home, Recents, Power), install an APK, or inspect logs.

## Agent tools

- `android_status` — Shows the chosen phone (model, Android version, screen size, battery) and lists installed packages.
- `android_install` — Installs an `.apk` from the chat workspace, uninstalls a package, or clears app data (approval-gated by default).
- `android_app` — Launches an app, force-stops it, or opens a URL / deep link.
- `android_screen` — Captures a screenshot (saved under `phone/` in the chat folder for visual inspection) and/or dumps the interactive UI tree with numbered controls and coordinates.
- `android_interact` — Taps (by element `#id` or `x, y`), long-presses, swipes, types text, or presses hardware keys.
- `android_logs` — Reads recent `logcat` output, optionally filtered by package PID and severity level.
- `android_shell` — Runs a diagnostic `adb shell` command on the phone (approval-gated by default).

## Safety & approvals

- **Explicit opt-in**: Tools do nothing until you choose a connected phone. Unplugging or clicking **Disconnect** immediately stops access.
- **Approvals**: Installing, uninstalling, clearing app data, and running device shell commands ask for approval via DSH's approval card by default. You can also require approval for every screen tap/type in Settings.
- **Untrusted web guard**: After reading web content in a chat, mutating Android tools require explicit confirmation (`kybernos-cloud/untrusted-turn.mjs`).
- **Workspace boundary**: `android_install` only installs `.apk` files located inside the chat's working folder.

Stored: `<DSH home>/kybernos/phone-usb.json` (chosen device serial, optional custom ADB path, approval toggles, counters).
