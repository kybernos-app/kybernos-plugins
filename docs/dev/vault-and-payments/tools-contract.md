# Vault tools: the contract (lot 3, « tools and approval », 2026-12-04)

What the model can call, what the owner is asked, what comes back, and what is refused. Code: `packages/kybernos-vault/` (`vault-tools.mjs` the tools and the gate,
`vault-checker.mjs` the checks, `hands-ops-tools.mjs` the operations inside Hands, `host-tools.mjs` the mount and the masking). Design: `../vault-and-payments-target.md`
sections 3, 4, 6, 10. Tests: `test-checker.mjs` (pure), `test-tools.mjs` (the real in-process Hands, a local http server, the guard).

**The rule: the model passes entry ids, never a value.** The secret is read, injected, used and hidden inside Hands. The host and the model only get masked, capped output.

## The tools

| Tool | Arguments | What it does |
|---|---|---|
| `vault_list` | `kind?`, `query?` | Summaries: `id`, `kind`, `name`, `sites`, `fields` (the names that can be injected), `status`; a card also has `card.last4` (and `brand` when the store gives one). No value, no user name, no note. Never asks. |
| `vault_http` | `entry?`, `method?`, `url`, `headers?`, `body?`, `inject`, `timeoutMs?` | One HTTP request. `inject` = `{ where: 'header'\|'query'\|'body', name?, template?, field? }`: `template` may use `{{secret}}` (the chosen field) and `{{username}}`, `{{password}}`, `{{value}}`; `where: 'body'` replaces `{{secret}}` written in `body` (JSON-escaped for a JSON body, URL-encoded for a form). `field` defaults to `password` (login) or `value` (key, secret). |
| `vault_run` | `entry`, `argv[]`, `env?`, `cwd?`, `timeoutMs?` | One command, **argv only** (no shell line). `env` maps a variable name to a field of the entry (`{"API_TOKEN": "value"}`). The environment is scrubbed (PATH, HOME, locale, temp folder) plus the mapped secrets; `LD_*`, `DYLD_*`, `PATH`, `NODE_OPTIONS` and the like cannot be a target. The secret is never on the command line. The description tells the model not to print, echo or encode a secret. |

Results are `{ ok, status, … }`:

| `status` | Meaning | The model is told |
|---|---|---|
| `done` | It ran. `http: { status, headers, body, truncated, bytes, redirect? }` or `run: { exitCode, signal, stdout, stderr, timedOut, truncated }`, all masked. | Look at the website's own status code: « sent » is not « worked ». |
| `refused` | The checker or Hands said no; nothing was sent or run. `message` + `reason: { en, fr }`. | Why, in a sentence. |
| `held` | A scheduled or unattended run. Nothing used, nothing claimed, one line in the log. | Say in the last message what needs the owner. |
| `not_approved` | The call did not go through the approval (no card was answered yes). | Tell the owner what you wanted and why. |
| `locked` | The key store is locked or the key is missing. | Ask the owner to unlock in Settings › Vault. |
| `uncertain` | It may have reached the website or started. Recorded `uncertain` in the ledger. | Check before trying again; never repeat blindly. |
| `error` | A malformed request (a sentence says which part). | Fix the arguments. |

## The checker (`vault-checker.mjs`: deterministic, cheapest first, the first refusal wins)

1. **The address**: http(s) only, no user name or password in it; `https` only, `http` only for an address on this computer (`localhost`, `127.0.0.1`, `[::1]`).
2. **The account**: the entry named, or the only one that fits the address (several fit: `ambiguous`, the names are listed). A card, or an entry that cannot be opened, is refused.
3. **The entry's own sites**: exact origin by the rules of `vault-origin.mjs` (`www` and root are one site; another subdomain, protocol or port is not). An entry with no site cannot be sent to one (`no_origin`).
4. **Nobody there**: a scheduled or unattended run is **held**, not run. Unattended = the turn's message carries a request id starting `kb-task-` (the automation runs of `kybernos-plugin`, as `kybernos-cloud` reads it), or `globalThis[Symbol.for('kybernos.automationRuns')].local(agent)` says so. Nothing yet lets the owner mark an entry « usable by scheduled runs » (`allowScheduled`), so every scheduled use is held.

The host runs it before asking the owner; Hands runs it again with the real entries and has the last word (`origin_not_allowed` even if the host were bypassed).

## What the owner sees (the engine's native `ask` card, the guard's own card)

`vault_http`, the first use of an entry **on a site** in a task:

> Use “Stripe — test mode” to call api.stripe.com? · What: POST https://api.stripe.com/v1/charges · The secret goes in: the header Authorization · Lasts: this task only, this site only · The assistant never sees the value: the vault adds it and hides it in the answer.

(« Utiliser « Stripe — mode test » pour appeler api.stripe.com ? … » in French, carried by `displayReason`.) `vault_run`, **each distinct command**: the exact command (quoted; a long one shows
its start, its end and its length), the folder, the variables that receive a secret, « this exact command, this task only ». A yes covers that entry on that site (or that exact command) for the rest
of the task; **the owner's next message starts a new task** and everything is asked again (also after eight hours). A refusal or a timeout of the card is the engine's own error result: the tool is not run.
A chat whose approval policy is « never ask » gets a `deny` with an explanation instead (the engine would reject the card without showing it).

The gate leaves a one-use grant for the exact call (`exec.callId`), and `execute` refuses without it: a session where the gate is not mounted ends in `not_approved`, never in a silent use.

## The ledger (`vault-uses.mjs`) and the log

Every use is claimed in the one-use ledger **before** anything is sent, with the id `kb-vault-<callId>` (an engine that replayed a call would find it `already_used`): `running` → `submitted`
(the request or the process started and finished) / `uncertain` (it may have started and the result is unknown, or Hands restarted while it ran) / `not_entered` (refused after the claim: the checker,
a missing field, an unknown command, a bad folder). A restart turns `running` into `uncertain`; nothing replays. The activity log gets `use` with a purpose (`http GET <origin>`, `run <command name>`) and the
task, never a value.

## Limits that hold inside Hands

`vault_http`: at most 3 redirects, each only to a site the entry is saved for (otherwise the redirect is not followed and the model is told where it pointed); request body ≤ 256 KiB; the response read is capped at 512 KiB,
masked, then cut to 64 KiB (the cut leaves a margin of three times the longest value, so a value split by it is never left half); only an allow-list of response headers comes back (never `Set-Cookie`).
`vault_run`: timeout default 30 s, at most 10 min (SIGTERM, then SIGKILL of the process group); output capped the same way; it cannot run inside the vault folder.
**Hands serves `http` and `run` beside its other requests** (`LONG_OPS` in `hands-server.mjs`), so a slow website or command never stops the masking of other results.

## Masking of every tool result (`tools/post-execute`, outermost)

The result of ANY tool (a shell `cat`, a web fetch, anything) is searched for the vault's own values (plain, URL-encoded, base64, JSON-escaped), by asking Hands (`maskText`). Cost: one `stat` of the
vault file per result, and one round trip to Hands (about 0.1 ms in the test) only when the vault has entries and the result has text of 4 characters or more. Nothing is done when the vault has no entries on disk;
Hands is started by the first such result, never at start-up. A locked key store or a Hands that does not answer leaves the result untouched and writes one log line (at most one a minute). A text over 400,000
characters is cut with a notice (what cannot be checked is not shown). It never throws into a turn.

## Honest limits

- A value the model makes the service or the command **transform** (reversed, split, hashed, triple-escaped) cannot be found again: the masker is exact, not a guess. The description says never to echo a secret, and
  the owner reads the exact command of every `vault_run` on the card. `vault_run` is as safe as the command the owner approves.
- Entries still have **one site** (a login's `origin`): an API key or a secret saved with no site is refused by `vault_http` (`no_origin`) and works with `vault_run`. The checker already reads a list (`origins`) when the store gives one; the allowed-sites list of the form (up to three) is a change of `vault-store.mjs` (the Vault page's piece).
- Refused and held attempts are in the host's log line and in the ledger only when they were refused after the claim; the Journal shows them once Hands can write an activity line for an attempt (a `note` operation of `hands-server.mjs`, not built).
- Permissions in `plugin.json`: `agent.tools`, `exec` (any command the owner approves), `net:localhost` (the only `net:` word that fits: the sites are the owner's entries, data, not code; the manifest has no word for « the sites of the vault »).
