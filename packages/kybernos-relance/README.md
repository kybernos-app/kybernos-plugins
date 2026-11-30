# `@local/kybernos-relance`

Lets the agent **restart DSH without losing work**. The `relancer_dsh` tool asks for the user's approval when other
sessions are running, then starts a detached script that restarts DSH and wakes every session that was running. The
browser half reloads the page once when the host restarts, instead of leaving the interface black until F5.

## What the user sees

- **No other session running:** the restart starts after `delai` seconds, with no prompt.
- **Other sessions running:** DSH's native approval panel opens, naming those sessions. Only *Allow once* cuts
  anything; refusal, cancellation or an unavailable channel leave DSH untouched (fail closed).
- Under the `never` approval policy (full-access preset) no panel can open, so the tool refuses and says so, with the
  hint to switch the session to `workspace-write`.
- After the restart, DSH sends each resumed session a "resume where you stopped" message, and the open page reloads
  itself once.

## When DSH restarts without anyone asking (crash, update, manual restart)

That case is not this bundle's: the tool above only covers a restart the agent asks for. The one nobody asked for is covered by the
supervisor of `scripts/dsh-relance.mjs` (`supervise install` loads a LaunchAgent on macOS; `supervise status` says whether it is
loaded). It samples the running chats every 15 s and, once the server answers again, wakes the ones that were running. The sample
counts for 15 minutes only, so a chat that was active last month is never woken.

**Stopping a task that goes round in circles:**

- press **Stop** on the chat: it stops running, the next sample drops it, and nothing resumes it;
- the supervisor wakes a chat on its own **3 times in 30 minutes at most**; the next time it puts the chat on the stop list
  and leaves it alone (`supervise status` names it, the log says how to give it back);
- `supervise stop <id>` keeps one chat from ever being resumed on its own, `supervise allow <id>` gives it back;
- `supervise pause` suspends every automatic resume, `supervise resume` re-arms them.

A restart the agent asked for (`relancer_dsh`) always wakes the chat that asked for it, whatever the list says.

## Host tool

| Tool | Parameters | Result |
| --- | --- | --- |
| `relancer_dsh` | `motif` (note kept for the resumed session), `delai` (seconds before the cut; default 20, clamped to 5–300) | `{coupe: true, dans_secondes, pid, approbation, sessions_actives, message}`, or `{coupe: false, raison, message}` |

Refusal reasons: `script_absent`, `agent_inconnu`, `sessions_illisibles`, `approbation_indisponible`,
`politique_never`, the approval outcome (`rejected`, `cancelled`, `unavailable`) and `spawn_impossible`.
Running sessions come from `sessionController.list` (the current session and sub-agent children are excluded),
falling back to `node ~/.dsh/tools/dsh-relance.mjs actives --json`. The tool then spawns, detached:
`dsh-relance.mjs relance --avec-autres --session <id> --delay <n> --port <port> [--motif <text>]`.

## Files and settings

- Reads `~/.dsh/tools/dsh-relance.mjs` when it exists, else `scripts/dsh-relance.mjs` of the suite (the source in this repo). Env: `DSH_HOME`;
  `DSH_PORT` only when `webServer` gives no port (default 3080).
- `defineTool` is resolved lazily from `@deepseek-ai/dsh-tools` under `~/.dsh/profiles/web/node_modules`, then two
  Homebrew/global paths; otherwise a literal definition of the same shape is registered.
- Client: `sessionStorage` key `kybernos-relance:dernier-rechargement` (anti-loop timestamp).
- The script, not this bundle, writes `~/.dsh/logs/dsh-relance*.{log,json}` and derives its API cookie from the
  secret in `~/.dsh/.credentials.yaml`.

## DSH seams and network

- Host: `ctx.tools.register` (waits for the `tools` service through `ctx.inject`), plus `ctx.get` of
  `sessionController`, `approval` (`request`, `effectivePolicy`) and `webServer`. No static `@deepseek-ai/*` import.
- Client: no-op module (`inject: []`). The legacy `EventSource('/plugins/events')` workaround for DSH 0.1.x was removed because DSH 0.2.x (`@deepseek-ai/dsh-client-hmr`) replaced `/plugins/events` with the authenticated `pluginEvents/follow` Remote stream and preserves unchanged bundle revisions across host restarts.
- `remote.*`: none. The browser half makes no network requests. The script talks to the local
  DSH only (`http://127.0.0.1:<port>`).

## Tests

```bash
node packages/kybernos-relance/test-client.mjs   # verifies guarded no-op client and zero EventSource / /plugins/events requests
node packages/kybernos-relance/test-host.mjs     # fake script, sessionController and approval; add -v to keep the temp DSH_HOME
```

`test-host.mjs` covers the approval paths, the `never` policy, the CLI fallback, argv passed to the script and the
`defineTool` fallback shape. That last comparison is skipped, and says so, when DSH is not installed on the machine.

## Known limits

- The script is `~/.dsh/tools/dsh-relance.mjs` when the person has put one there (found first), else `scripts/dsh-relance.mjs` of the suite, which the release
  archive carries (`outilRelance`). Nothing copies it into `tools/`; without either the tool answers `script_absent`.
- The fallback shape was checked against `dsh-tools` 0.1.7-alpha.1 only (per the source comment).
- The stop/start mechanics of the script on each OS are not verified here.
- The tool description and results are French, as agent-facing text.
