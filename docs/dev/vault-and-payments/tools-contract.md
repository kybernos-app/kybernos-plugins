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

| `vault_signin` | `entry?`, `url?` | **Lot 4.** Types a saved login into the sign-in form of a page, in the dedicated browser, through Hands (`browserSignin`): `{ ok, status: 'done', entry, signin: { stage, navigated, finalOrigin, documentChanged, note }, browserUse }`. Only a **login** (not a card or a key); `entry` is an id or the exact name of a login (case and surrounding spaces ignored; several logins with that name: `ambiguous`, the list of names, ids and sites, no value); with no entry, the one login saved for the address; with no address, the entry's only site (several sites: `need_address`). Approval key `signin|entry|site`: asked once per task and site (a two-step login is two calls). The first call switches Browser Use on (`browserUse: 'on'`, or `'unavailable'` with a note: the sign-in itself does not depend on it). The page is opened in the browser's blank tab when there is one (the driver's current tab is the first page it saw). The page is not shown to the model while the values are typed. « Sent » is not « worked »: look at the page. A site on this computer or network (`localhost`, a private or link-local address, `.local`/`.internal` names; the proxy's public-only rule, `isLocalOrigin`) is refused with `local_site` before any card; the same for `vault_owner_signin`. |
| `vault_pay_prepare` | `card`, `amount`, `currency`, `url?` | **Lot 5.** Reads the checkout page open in the dedicated browser (or `url`) and prepares ONE payment request, bound to the card and its version, the shop, the exact page, the real site of every card field, the one submit control and the amount: `{ ok, status: 'prepared', requestId, card: { name, last4 }, shop, button, amount, mode: 'auto' \| 'ask', next }`. Nothing is typed. `card` is an id or an exact name (several: `ambiguous`). Refusals come with a code before the owner is asked (`amount_not_on_page`, `form_not_post`, `no_form`, `submit_count`, `text_unreadable`, `card_expired`, `no_page`…). Never a value. A scheduled run is `held`. |
| `vault_pay` | `request` | **Lot 5.** Makes the prepared request. When the owner's approval is needed it **waits** (polling Hands, 10 minutes at most) for the panel; an automatic request does not wait. The result is `{ ok, status: 'done', sent: true, paid: 'unknown', payment: { how: 'auto' \| 'approved', amount }, message }`, or `not_approved` (`declined`, `timeout`, `stopped`: the model is told not to insist), `refused` (`superseded`, the code of Hands), `uncertain`. « Sent », never « paid »: the model reads the shop's page afterwards. The engine's approval card is not used: the panel is the approval, and the gate lets both tools through. |
| `vault_owner_signin` | `url`, `reason?` | **Lot 4.** Asks the owner to sign in by hand: a window of the dedicated browser opens on `url`, the model's traffic is held, and the tool returns at once `{ status: 'done', ownerIsSigningIn: true, message }` (the model is told to stop and wait). It ends by « I'm done » in Settings › Vault › Browser, or by itself after 15 minutes. Approval key `owner|site`. A scheduled run is `held`. No entry and no value are involved. |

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

`vault_signin` (lot 4): « Sign in to shop.example.com with “Shop account”? · What: the vault types the saved user name and password into the sign-in form of the page open on that site, and sends it ·
[Also: this switches on the assistant's browser tools, so it can carry on in the page: only when Browser Use is off] · Lasts: this task only, this site only · The assistant never sees the password,
and never sees what the page shows while it is typed. » `vault_owner_signin`: « Open a window so you can sign in yourself at …? · … you press “I'm done” in Settings › Vault (or it ends by itself after 15 minutes) ·
The assistant never sees what you type. » Both in French through `displayReason`. The refusals come **before** any card (no entry, not a login, a card, another site, several sites and no address, a site on this computer or network, a held scheduled run).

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
