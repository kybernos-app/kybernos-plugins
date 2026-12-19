# Computer use: the prototype (2026-12-19)

Follows [the spike](spike-cua-2026-12-19.md). It ran in test profiles of its own (`~/.kybernos-sandbox`), on a small app made for it; nothing is switched on in a real profile.

## What was proven

| Question | Answer |
| --- | --- |
| Can `cua_run_code` act without the `tools/pre-execute` hooks? | **Yes.** `child_process.spawnSync('/usr/bin/osascript', …)` ran inside a program: the hooks saw `cua_run_code`, never a `cua` call. The engine's sandbox does not stop it (`allow default`, only file writes are denied). The script was `return 1+1`; nothing was driven. |
| Is there a way without programs? | Yes: `agentPreset: false` gives the model the plain `cua` tool. Each call goes through the hooks. The guard also refuses `cua_run_code`, in case a profile brings it back. |
| Can the driver run without the guard? | No: its row waits for the service `computerGuard`. With the guard taken out of the profile, the model is offered no Computer use tool. |
| Does the approval card work? | Yes, in a real turn with a scripted model: « Click "Send" in KBProbe. », nothing pressed before Approve, pressed after. |

## The profile rows (test profile only)

```yaml
- id: cua-provider-registry
  disabled: false
- id: cua-macos
  disabled: false
  inject: [cuaEnabled, computerGuard]
  config:
    agentPreset: false
# one driver only
- id: computer-use-cua-native
  disabled: true
```

## Left to do

- Settings › Tools still acts on the second driver (its switch, and the recommended preset). It has to act on the rows above.
- `osascript` in a shell tool also drives applications, with the shell's rules only.
- Not tried: a real browser, screenshots (Screen Recording is not granted), a real model, the cost in tokens of full readings (`showDiff` is refused).
- The budget has no dollars, and it counts the time spent waiting for an approval.
- From the plan, not started: a Stop that is proven, the « Kaby is using your Mac » banner, consent per task.
