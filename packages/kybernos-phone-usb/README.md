# Android USB

Control a physical Android phone (or local Android emulator) connected over USB through ADB directly from Kybernos. Build, install an APK, launch the app, inspect the screen and UI accessibility tree, tap/swipe/type, and read `logcat` crash traces.

## Requirements

- Android Debug Bridge (`adb`) installed on this computer (for example `brew install android-platform-tools` on macOS).
- **USB debugging** enabled in the Android phone's Developer options, and the RSA trust prompt accepted on the phone screen.

## Use

1. Plug the Android phone in over USB.
2. In the chat that should use it, open the **Android USB** pill under the message box and select the phone. That selection is the explicit consent for that chat only: no tool takes a device serial, another chat is refused, and a phone selected by one chat cannot be taken over by another chat.
3. Ask the agent to install an APK from your workspace, launch it, inspect the screen, run a UI test scenario, or check `logcat`.

**Settings › Android USB** lists connected phones and manages ADB path and approval toggles, but it has no chat identity and cannot select or control a phone.

## Agent tools

- `android_status` — Shows the chosen phone (model, Android version, screen size, battery) and lists installed packages.
- `android_install` — Installs an `.apk` from the chat workspace, uninstalls a package, or clears app data (approval-gated by default).
- `android_app` — Launches an app, force-stops it, or opens a URL / deep link.
- `android_screen` — Captures a screenshot (saved under `phone/` in the chat folder for visual inspection) and/or dumps the interactive UI tree with numbered controls and coordinates.
- `android_interact` — Taps (by element `#id` or `x, y`), long-presses, swipes, types text, or presses hardware keys.
- `android_logs` — Reads recent `logcat` output, optionally filtered by package PID and severity level.
- `android_shell` — Runs a diagnostic `adb shell` command on the phone (approval-gated by default).

## Safety & approvals

- **Explicit opt-in per chat**: Tools do nothing until that chat chooses a connected phone. Unplugging, going offline/unauthorized, a new ADB `transport_id` on replug, or clicking **Disconnect** revokes the selection; coming back does not inherit it.
- **No startup inheritance**: selections live in memory only and never survive a plugin/DSH restart; a legacy global choice in the state file is reset.
- **Subagents refused**: a DSH subagent is never given a chat identity, even when its session id matches its parent's.
- **Approvals**: Installing, uninstalling, clearing app data, and running device shell commands ask for approval via DSH's approval card by default. You can also require approval for every screen tap/type in Settings.
- **Host-side checks**: routes require a valid chat identity, and agent actions revalidate the selection and connection after an approval settles (a selection changed, revoked or re-made in the meantime is refused).
- **Untrusted web guard**: After reading web content in a chat, mutating Android tools require explicit confirmation (`kybernos-cloud/untrusted-turn.mjs`).
- **Workspace boundary**: `android_install` only installs `.apk` files located inside the chat's working folder.

Stored: `<DSH home>/kybernos/phone-usb.json` (optional custom ADB path, approval toggles, counters only — never a phone selection).
