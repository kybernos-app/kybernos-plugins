# Computer use: the prototype (2026-12-19)

Follows [the spike](spike-cua-2026-12-19.md). It ran in test profiles of its own (`~/.kybernos-sandbox`), on a small app made for it; nothing is switched on in a real profile.

## What was proven

| Question | Answer |
| --- | --- |
| Can `cua_run_code` act without the `tools/pre-execute` hooks? | **Yes.** `child_process.spawnSync('/usr/bin/osascript', …)` ran inside a program: the hooks saw `cua_run_code`, never a `cua` call. The engine's sandbox does not stop it (`allow default`, only file writes are denied). The script was `return 1+1`; nothing was driven. |
| Is there a way without programs? | Yes: `agentPreset: false` gives the model the plain `cua` tool. Each call goes through the hooks. The guard also refuses `cua_run_code`, in case a profile brings it back. |
| Can the driver run without the guard? | No: its row waits for the service `computerGuard`. With the guard taken out of the profile, the model is offered no Computer use tool. |
| Does the approval card work? | Yes, in a real turn with a scripted model: « Click "Send" in KBProbe. », nothing pressed before Approve, pressed after. |

## How it is switched on

`packages/kybernos-guard/cordis.patch.yml` switches the engine's driver off, makes its row wait for the guard (`inject: [cuaEnabled, computerGuard]`) and takes the program tool away (`agentPreset: false`). Settings › Tools (the switch, and the recommended preset) only writes `disabled: false` on `cua-provider-registry` and `cua-macos` in the profile, and takes the rows of the second driver (`computer-use`, `computer-use-cua-native`, `computer-use-cua-mcp`) out of it, after a dated backup: `packages/kybernos-plugin/computer-use-switch.mjs`. DSH applies it without a restart. macOS only.

## What was added after the first round

| What | How, and what was seen in the sandbox |
| --- | --- |
| A shell cannot drive apps around the guard | While Computer use is on, `osascript`, `automator`, `shortcuts run`, `cliclick`, `open x.scpt`, … are refused in every shell-like tool, and writing a script that holds one asks first. A real turn: `osascript -e "return 1+1"` refused. |
| Stop | Banner button, or Control + Option + S while Kybernos is in front. The rules refuse everything first, then the turn is cancelled. 4000 characters being typed: the last key arrives 0.5 s after Stop (button) and 1.3 s (shortcut), what the app had already been sent; as many keys up as down, no further model call. Nothing starts again before the person writes. |
| Dollars | `computerMaxUsd` of the guard's settings, $2 a task by default (0.1 to 100). Every model call that reports its tokens counts, a failed task included. A model with no known price is held at 3 million tokens. A helper spends from the chat that sent it. Judged before each step, so the last call can go over. |
| The card runs out | 3 minutes, as long as a reading of the screen is trusted, then it is a no and the card goes. One yes, one step. |
| On a phone (390 px, Assistant layout) | Task sent, card refused, card allowed, Stop on a waiting card, Stop while typing, card left to run out: all played. Through the phone link Stop is let in, the settings of the guard are not. |

## « Kaby waits for an answer » on Android

Nothing to add for Computer use. Its card is the engine's own approval, so each one writes `approval/asked` then `approval/decided` in the chat's log, the events `packages/kybernos-mobile/notify.mjs` listens to (branch `claude/project-thread-zzmcen`; server route `/v1/remote/push`, branch `claude/mobile-signup`). To look at when they meet: a notification is sent only for a chat that phone has opened, and after up to 30 s, out of the 3 minutes of the card.

## Before playing it again

The driver needs a real window: the throwaway app opens on the screen of whoever sits at the Mac, and the engine may draw its border and pointer on it. Ask them first, each time. The unit tests open nothing.

## Trial with a real model (2026-12-19)

DeepSeek V4.1 Flash through OpenCode Go, accessibility tree only, the throwaway app, a separate profile. List prices: $0.15 / $0.60 / $0.003 (cached) per million tokens.

| Task | Result | Time | Model calls | List cost |
|---|---|---|---|---|
| Write a text in a field | done, after a first try that failed | 20 s | 7 | $0.005 |
| Click Send | done, one approval card | 16 s | 7 | $0.005 |
| Type in the password field | refused by the guard, the model told the person | 14 s | 5 | $0.004 |

What the first tries broke on:

- The model sent `params` as quoted text in 13 of its 14 calls and never got out of it ($0.01, 115 s). The guard now refuses such a call with the exact call to send. In the second run the model sent objects, so that message has not met a real model yet. The relay of the trial also showed it a false success for `listApps`, which did not help.
- A prompt that reads as « office » got the office tool profile, without `cua`, although Computer use was on. `cua` is now in the core of every profile (it exists only while the switch is on).

One run per task: this shows that the chain works, not how often it does.

## Left to do

- A script already on the disk, or put together in pieces, is not seen by the shell rule; nor is what an outside worker (Claude Code, Codex) runs in its own shell.
- The shortcut works only while a Kybernos page is in front: a key that works over any app belongs to the desktop shell, which is not in this repository.
- The banner and the limits cover this Mac. A cloud computer's own screen has its own driver and rules.
- A second `getApp` on the same app answers `STALE_APP` in the engine: the model has to keep its handle.
- The time spent waiting for a card counts in the 15 minutes.
- Not tried: a real browser, screenshots (Screen Recording is not granted), longer tasks with a real model, a real phone, the phone link itself (only its marker header).
