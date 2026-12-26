# Vault, private sign-in and payments: the target

Status: framing, nothing built (2026-12-04). Decided by the owner: the target is designed now, before production, not grown from a small first step.
Inspiration: the open-source Nod assistant (Apache-2.0), its trust documentation and its `src/server/vault-*.ts`, `payments.ts`, `trust.ts` and
`src/providers/agent-browser/`. We port its logic, not its code (it is TypeScript on Postgres and Docker; this repo is plain ESM on the DSH host).
If a piece is copied, `NOTICE` carries its attribution and the file says what changed.

## 1. Three rules (the whole design follows from them)

1. **Authority comes from the owner.** Only the owner's messages, approvals, rules and schedules allow a sign-in or a payment. A page, an e-mail, a file or a tool result never does.
2. **Secrets have their own path.** No tool returns a password, a code, a key or a card to the model. A value is read, used and masked inside the host.
3. **One use, one result.** A private operation is claimed once, before it starts. If its outcome is unknown it is `uncertain`, it is never replayed, and the owner checks first.

## 2. The constraint that shapes everything

**A vault lives on the machine that runs the DSH, and nowhere else.** The Cloud Computer is just another DSH install: it has its own vault, filled on that install.
Consequences:

- The Kybernos server never holds a key or a secret. It is out of the loop (and out of any PCI question).
- There is no sync in the first version. A secret is added on the machine that will use it, or moved on purpose (section 9).
- The machine's own isolation is the only isolation: on every machine the model's shell and the vault run as the same OS user unless we separate them (section 5).
- A lost key is a lost vault: a recovery kit is part of the first version, not a later feature.

## 3. What Nod does, and where it lands here

| Nod | Idea | Kybernos |
|---|---|---|
| `vault-crypto.ts` | AES-256-GCM, nonce per value, AAD = owner, origin, record id | `vault-crypto.mjs`: same, AAD = `['kb-vault-v1', purpose, record id]` |
| `vault.ts` key check | a sealed canary; a wrong key stops everything, nothing is overwritten | same; `Can't be opened` rows stay deletable |
| `CredentialKeyStore` | key from env, file or macOS Keychain | key store per platform (section 5) |
| `vault-use.ts` | claim row `running` -> `submitted` / `uncertain` / `not_entered`; restart turns `running` into `uncertain` | `vault-uses.mjs` on SQLite, same states |
| `authenticator.ts` | TOTP in 11 lines of `node:crypto` | same |
| `trust.ts` | a model checker sees only the owner's words and the action, answers `{run, source}`; the server verifies the quoted source | deterministic checker first, model checker second (section 6) |
| `vault-access.ts` | `vault_activity` log of every use, reveal and permission change | `vault-activity.mjs`, shown on the Journal page |
| `payments.ts` | one payment request bound to card version, shop, page, field origins, button, amount | `vault-payments.mjs` (section 8) |
| `agent-browser` + `devtools.ts` | CDP: real origin of every field per frame, isolated world, document identity, submit gating | the browser executor (section 7) |
| `environment-secrets.mjs` | known secret values stripped from output | `vault-mask.mjs` (post-execute) |

## 4. Architecture

```
 model ──► tools (vault_login, vault_http, vault_run, vault_pay)   references only, never values
              │
              ▼
        kybernos-vault (DSH plugin, in the host)
          · checker (who may use what, for which task)
          · claims  (vault_uses: running / submitted / uncertain)
          · activity log, masking, approval cards, Vault page
              │  narrow local socket
              ▼
        Hands (separate process)  holds the unlocked key and the browser
```

- **`kybernos-vault`**: a DSH plugin (public, Apache-2.0). Guard every client factory with try/catch; it must never stop DSH from starting (rule 2 of `AGENTS.md`).
- **Hands**: a small separate process, the only one that holds the unlocked key. The plugin asks it to do one thing (claim, sign in, code, call, run, pay) and gets a status back, never a value.
- **`ctx.credentials` provider**: the engine's credentials seam names a sibling package for a keychain-backed provider. The vault becomes that provider, so the keys that sit
  in `~/.dsh/.credentials.yaml` today move into it, and settings keep carrying references only.
- **Tools** (the only door for a secret): `vault_login(site, account)`, `vault_http(request, secret refs)`, `vault_run(command, env refs)`, `vault_pay(request)`.
  Their results say `done`, `refused` or `uncertain`, plus masked page text.

### Engine facts that rule out the obvious shortcuts (checked in `dsh-tools` 0.2.3-alpha.3)

- `tools/pre-execute` can `allow`, `deny`, `cancel` or `ask`. It **cannot rewrite the arguments** ("input rewriting is excluded because arguments are already logged and presented"). A `{{secret:NAME}}` replaced on the fly in someone else's tool is impossible; only our own tools can resolve a reference.
- `tools/post-execute` can replace the result content. That is where masking of known secret values (plain, URL-encoded, base64) and of one-time codes in e-mails goes.
- `ask` runs through the engine's approval service. It is the card for "Sign in to X?".
- Zero new engine patches (rule 1): everything above uses a plugin seam.

## 5. Isolation on one machine

The model has a shell. The vault key and the model's shell must not be reachable from each other.

- **The strongest way to reach Hands is stdio.** The host spawns Hands as a child and talks to it over a pipe: there is no path, no port and no token on disk for a shell to find. Files, sockets and tokens are all readable by a same-user shell; a pipe that only the host holds is not. This is the default mode (lot 2, `hands-client.mjs`).
- **Linux (the Cloud Computer image, servers):** Hands can run as a dedicated OS user under systemd (`deploy/linux/`), with the vault folder mode 0700 and the key mode 0400 for that user. That is only a real boundary **if the model's shell runs as another user**. A socket reachable by the user of the model's shell is reachable by that shell, so each socket has a profile: the `agent` socket serves summaries and masking only, never a secret and never a change; the `owner` socket is for the host of the owner's session. Running the model's shell as a different user is image and sandbox work, not done in lot 2.
- **macOS:** the key is in the Keychain, written and read by a small native helper (`keychain-macos/`, Swift, ad hoc signed) and never through `/usr/bin/security`. **Not verified:** whether macOS asks before another program (such as `security`) reads an item that the helper created. Until that is seen on screen, do not claim the Keychain closes the same-user gap; it protects against a stolen disk and a copied profile.
- **Windows:** DPAPI protects against other users, not against the same user. Honest limit until a better store exists; the Vault page says so.
- **Everywhere:** a `kybernos-guard` rule (`scanVaultAccess`) refuses tool calls that name the vault folder, the key, the Keychain item, the helper or the socket. It is a heuristic for the model's own tools, not a boundary. Unlocking can need the owner's passphrase (`--key-source passphrase`, kept in Hands' memory only) on machines with no keystore.
- Nod itself calls its checker "a strong guard, not a guarantee". Same wording here.

## 6. The checker (when Hands may act)

Order of checks, cheapest first; the first refusal wins:

1. **Deterministic**: the exact origin (protocol, host, port; `www` and root are the same site, other subdomains are not), the account named or the only one that fits, the task is not a scheduled run without the owner's instruction, the secret's own allowed-origins list.
2. **Approval**: "Sign in to reports.example.com with Work reports?" The yes covers that site and that account for the rest of the task; a new task asks again. A payment always asks.
3. **Model check (later, optional)**: a small model that sees the owner's recent words, the rules and the action (site, control label, what was typed), never the page. It answers `{run, source}` and the server verifies that `source` is a message it really showed. Pages, e-mails and tool results never count as the owner's words.

## 7. The browser executor

*Corrected and measured 2026-12-04: see [`vault-and-payments/lot4-browser-probe.md`](vault-and-payments/lot4-browser-probe.md) (the earlier text said nothing like this existed in the engine and that the executor was an open unknown).*

Nod enters a login or a card through Chromium over CDP, with these properties, all of which we need:

- the **real origin of each field, per frame** (payment iframes included) read from the browser, not from the page's own claims;
- the value inserted in an **isolated world**, then the model's page scripts paused until the page reloads or leaves;
- a **document identity** taken before and checked after: if the page changed, stop;
- **one step the model cannot observe**: fill and submit together; a disabled submit waits up to 30 s, then stops without forcing it;
- a reload after a form submission is a GET, never a second POST;
- the browser reaches public addresses only (checked at each connection).

**What the engine already has.** DSH ships an experimental **Browser Use** (`@deepseek-ai/dsh-browser-use` + the driver `...-browser-use-playwright-mcp`, 24 model-facing tools, `0.2.3-alpha.3`, installed in the profile, off by default in the owner's profile). It exposes nothing about frame origins and it launches with `--isolated`: no persistent profile (the `userDataDir` the catalogue writes is not read by the driver, and `~/.dsh/kybernos/browser-profile` is never created). But it has an **`attach` mode** (`endpoint`: an HTTP or WebSocket debugging URL). `dsh-computer-use` and the client's browser pane remain out of scope.

**Decided 2026-12-04 and built (lot 4, branch `claude/eager-ellis-946629`): Hands owns the browser, the model's Browser Use attaches to it.** Owner decisions: one dedicated Chrome driven over raw CDP through `--remote-debugging-pipe`; the model's Browser Use attaches only through Hands' token-guarded relay (`mode: attach`) and is switched on only when a task needs it; a login with no `<form>` is refused at first with a clear message; the dedicated browser stays open (session-only cookies vanish at a restart, and the UI and `docs/vault.md` say so); the owner's local sites (localhost, private ranges, the app on :3080) are refused by default; the installed Chrome is used (macOS and Linux discovery, no download). Code in `packages/kybernos-vault/`: `browser-chrome.mjs` (supervisor), `browser-fill.mjs` (private fill), `browser-proxy.mjs` (public-only proxy), `browser-relay.mjs` + `browser-ws.mjs` (relay), `browser-use-wiring.mjs` (the profile's driver row), `hands-ops-browser.mjs` (the operations), `host-browser.mjs` (the host side); tools `vault_signin` and `vault_owner_signin`, the Browser pane of Settings › Vault. Proven by `test-browser-*.mjs`, `test-signin-tools.mjs`, `test-browser-routes.mjs` and `scripts/check-vault-browser-live.mjs` (sandbox, real DSH host, real Chrome). Not proven: a full DSH session with a model driving the tools, real sites, Linux Chromium. Still open: `kybernos-guard` rules for `browser_run_code_unsafe` and local navigation (the relay already refuses `file:` and the proxy refuses local addresses; the guard is another layer).

- Hands spawns **its own Chrome** on a dedicated user data dir with `--remote-debugging-pipe` (no TCP port exists: with an open port any local process, the model's shell included, reads every cookie), and drives it over **raw CDP** (no Playwright in Hands, no new dependency): frame origins from `Page.getFrameTree` (a cross-origin frame is its own target), a document identity from `loaderId`, the write done from an isolated world with the origin re-checked in the same JS turn, the page's scripts paused (`Emulation.setScriptExecutionDisabled`) while the secret is in the page, the fields wiped if the submit does not leave the page.
- The model's Browser Use attaches in `mode: attach` to a **relay** run by Hands: a loopback WebSocket whose URL carries a random token, forwarding the model's CDP except a deny-list (cookies) and **holding** the model's traffic during a private step. Without the relay, `browser_run_code_unsafe` returns the session cookies of the shared profile.
- **Public addresses only:** a forward proxy in Hands that resolves once, refuses a name with any non-public answer and connects to that same address; Chrome gets `--proxy-server` and `--proxy-bypass-list=<-loopback>`. URL-based request interception is not enough (a name that maps to loopback passes it).
- A login whose page has no `<form>` (a JS handler) cannot be submitted while the scripts are paused: refused, or done in an "events" mode that leaks the value to any main-world listener the model installed (owner's choice).
- One Chrome per profile (a second one exits); headless and headed need a restart, which drops session-only cookies.
- The guard (`kybernos-guard`) today allows `browser_run_code_unsafe` and navigation to loopback, link-local and the owner's own app: to be closed in lot 4, independently of the Vault.

**Built 2026-12-26 (branch `feat/live-browser`): the person sees this browser in the right pane.** `hands-ops-view.mjs` gives a page as pictures (`Page.startScreencast`, or a sharp `Page.captureScreenshot` on a dense screen) and sends the person's mouse, keys and text back; the page side is `sources/kybernos-plugin-client/25d-live-browser.js`.

- Routes: `GET /kybernos-vault/browser/view/list|frame`, `POST …/open|act|close`. All need the signed session; refused from the phone link and on a cloud computer.
- A page the person opens is **hidden from the model**: the relay drops its events, filters it from `Target.getTargets` and refuses calls that name it, its popups included (`hide`, `createHidden`).
- The person's input makes the model wait (`yieldTo`), which is not the private hold: during a private step the view has no picture and takes no act.
- `GET /kybernos/frame-check?url=` (core plugin) reads one thing from a site, whether it may be framed, and answers a word. Sites that accept keep the engine's frame.

## 8. Payments

- The card (number, expiry, holder) is sealed like any secret and stays on the owner's machine. **The security code is optional and off by default** (decision 2026-12-04, below): by default the owner types it for each payment, in a panel outside the chat, and it never reaches the model or the history; if the owner chose to save it, it is sealed in the card and only the payment step reads it.
- **Decision 2026-12-04: an optional saved CVV and a payment mode per card.** The owner asked to be able to save the code and to choose how a payment is approved. Built in lot 3 (store, routes, page); applied by lot 5.
  - A card may hold `cvv` (3 or 4 digits), `payMode` (`'ask'` by default, or `'auto'`) and, for `'auto'`, `autoLimit` (a number above 0: the largest amount one payment may cost without asking, in the card's own currency). All three are sealed in the card's secret, so they cannot be flipped on the disk without the key. `cvv` exists on a card only; it is refused on every other kind and under any other name (`cvc`, `csc`, `cid`, `security_code`). `'auto'` needs a saved `cvv` and an `autoLimit`; the store refuses it otherwise.
  - A summary (and so the agent's `list`, and the page's list) carries only `hasCvv` (bool), `payMode` and, for `'auto'`, `autoLimit`. The code is never in a list, a summary, a tool result (`vault_list` shows none of the three), the activity log (a reveal logs `owner:show:cvv`, never the value), a note or a URL. The masker hides the code like the number. Revealing it takes the same explicit confirmation as the number.
  - **The honest trade-off:** a saved code next to the number weakens the protection of a stolen vault (the pair is what online payment needs). That is why it is optional, off by default, explained in the form when a code is typed, and removable at any time. The limit of the automatic mode is the owner's safeguard, not the issuer's: a stored card cannot make the issuer enforce an amount (see the limit below).
  - **Contract for lot 5 (payments).** The payment step reads the card with `withSecret(id, { purpose: 'card', task }, fn)`: `secret.cvv` (string or absent), `secret.payMode` (absent means `'ask'`), `secret.autoLimit` (number or absent). A payment is made **without an approval card only when** `payMode === 'auto'`, a `cvv` is saved, and `amount <= autoLimit` in the card's own currency (an amount in another currency, an amount that cannot be read, or one above the limit, **asks**). In every other case it asks, as in the paragraph above, and the code, if not saved, is typed in the panel. The vault stores the setting and does not enforce it: enforcement belongs to the payment step, and an approval request still never reaches the model with the code in it.
- When the checkout is filled, the agent prepares **one payment request** bound to: card and card version (editing the card cancels it), shop origin, exact checkout page, the real origin of every card field, the one submit control, amount and currency as shown.
- A new request, a newer message from the owner in the same conversation, a changed card or Stop makes the request unusable.
- After approval Hands claim the use, enter the card and submit in one step. `Submitted` means "sent", not "paid": the agent then reads the shop's page and says what happened. An interrupted step is `uncertain`: check the order first.
- **Never pays** when the request is expired, replaced or used; when a new or repeated amount appears after approval (card surcharge, conversion); when the page's text cannot be read to check amounts.
- Limit to state in the UI: a stored card cannot make the issuer enforce the amount or the shop, and amounts inside payment frames or images are not seen. We make no PCI claim.
- Telegram and WhatsApp cannot approve a payment or receive a code: the message sends the owner to the app (desktop or phone) where the panel waits.
- **Built in lot 5 (2026-12-05), and what was decided on the way.**
  - Two tools, `vault_pay_prepare` and `vault_pay`; Hands holds the request (memory only, 15 minutes, `prepared → approved → running → done | refused | cancelled | replaced | expired`), the use is claimed in the one-use ledger with the request id as the use id (`kind: 'payment'`), and the card is opened with `withSecret(id, { purpose: 'card', task }, fn)` at the moment of the payment, where the automatic rule is decided again from the sealed card (a setting edited after the request was prepared is honoured).
  - **Card `currency` (new, optional, three letters).** The contract said the limit is « in the card's own currency » but a card had none: it is stored sealed with the mode, required for `auto`, and an amount in another currency asks. It is in the summary (not secret) so the page can show it.
  - **Automatic is narrower than the contract.** On top of mode, saved code, limit and currency, the amount must be the largest the page shows (and the only currency on it) and every card field and the form's destination must be on the shop's own site; otherwise it asks, and the panel says why (`decideMode`, pure, `vault-pay-amount.mjs`).
  - **Approval is the panel, not the engine's card.** The two tools pass the engine's gate; `vault_pay` waits (polling Hands) up to 10 minutes for the owner without a new message. Approving is a write route (`/pay/approve`, same origin, signed session, **refused through the phone link**), the typed code is sent in that one body and held in Hands' memory only. A scheduled run is held.
  - **What a page must be to be paid:** one card form, method POST, https action (an `allowInsecure` option exists for the local test fixtures only), same-window target, exactly one submit control, fields found by `autocomplete=cc-*` and name patterns; the amount shown in the page text. Else refused with a code before the owner is asked. A plain card form in a frame of another site (or sending to another site) is read with its real origin, warned about, never automatic, and filled only after approval; a script-made token form (no plain fields) is refused.
  - **Not seen:** amounts in images or payment frames, written-out amounts, anything the shop does after the form is sent. « Submitted » is not « paid ».
  - **Open for a real-shop trial** (owner's own shop and card): a shop whose card form is plain HTML (no Stripe Elements or similar), real https, a small amount; not proven: a real shop, a real model driving the two tools, Linux Chromium, the panel on screen in the real app.
- **Better later: one-use virtual cards** from an issuer, with an amount and merchant limit enforced by the issuer. Not in the first version: it needs an issuer, availability in the EU, a cost model and a regulatory read for DIGI.

## 9. Moving a secret between machines (after lot 5)

No sync service. A secret goes from machine A to machine B only by an explicit owner action: A encrypts the item for B's public key (shown as a code or QR on B), B decrypts it. The Kybernos server is at most a blind relay. The model is never involved, and the transfer is logged on both sides.

## 10. What the owner sees

- **Vault** page (Settings): logins, API keys, cards; add, import a CSV (Chrome, 1Password, Bitwarden; skip archived items, take authenticator keys when present, tell the owner to delete the file), edit, reveal (re-authentication, always logged), delete.
- **Approval card** in the chat for a sign-in; **payment panel** beside the chat.
- **Journal** lists every sign-in, code, question, held attempt, reveal and permission change, with the task and the reason.
- **Sign in yourself** on the page when a task needs a login that is not saved, then "Return to Kybernos"; "Save login to Vault" appears for HTTPS sites and local addresses. A password typed there is hidden from the model.

## 11. Build order

Each lot ends with an executable test (nothing enters without one, see `docs/dev/skills-vs-plugins.md`) and a use counter. Estimates are AI-time.

1. **Core** (1-2 days): crypto, key check, key stores, `vault_uses` claims, activity log, `ctx.credentials` provider, migration of `.credentials.yaml`, recovery kit. Tests: wrong key stops and overwrites nothing; a copied ciphertext does not open elsewhere; restart turns `running` into `uncertain`; no tool result contains a seeded secret.
2. **Hands and isolation** (2-3 days): **built, not yet in prod**: Hands process over stdio or Unix socket with profiles, passphrase store, macOS Keychain helper, Linux service files, guard rules, dry run of the credentials move (`credentials-plan.mjs`). Left: the provider that fronts `ctx.credentials` (owner's go), the model's shell as another user on the Linux image, the Keychain prompt check on screen.
3. **Tools without a browser** (1-2 days): `vault_http`, `vault_run`, masking, TOTP, e-mail code masking, approval cards, Vault page, CSV import.
4. **Browser executor and private sign-in** (the longest: 7-10 working days of AI time after the 2026-12-04 probe, was 1-2 weeks): section 7, sign-in, "sign in yourself" and save. **Built 2026-12-04 on the branch, not merged:** see section 7.
5. **Payments** (3-4 days after lot 4): section 8, the panel, amount checks. **Built 2026-12-05 on the branch `claude/vault-lot5-payments-fc95f3`, not merged:** see the decisions at the end of section 8.
6. **Transfer between machines** (2 days), then the optional model checker and virtual cards.

## 12. Open decisions

1. Browser driver for Hands (section 7): **decided and built 2026-12-04**: raw CDP in Hands over a pipe, Browser Use attached through Hands' relay. What is left for the owner: a trial with a real model and a real site of his, and whether `plugin.json` may declare a public-sites `net` permission (the schema only allows named hosts; the browser's proxy reaches any public address a page asks for).
2. macOS helper: Swift, as `kybernos-pulse`, or Electron `safeStorage` inside the desktop app (weaker: same user, no helper process).
3. Windows policy until a stronger store exists (ship with the stated limit, or leave the vault off there).
4. Whether the vault ships in the open core entirely (my recommendation: yes, security code is better public) and what the paid layer is (team-managed vault policy, audit export).
5. Cards: owner's own card only, or an issuer for one-use cards.
6. (Decided 2026-12-04, no longer open) the card security code: optional and saved only on request, with a payment mode per card; see section 8.

## 13. Not in scope

Passkeys, cookies import, browser-profile import, a Kybernos-server vault, shared team vaults, autofill into the owner's own browser.
