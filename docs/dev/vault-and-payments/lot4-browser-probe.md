# Lot 4 browser probe: what exists, what holds, what to build (2026-12-04)

A probe, not a build. Run on the sandbox of this worktree, on two local fixture sites (two origins), with Chrome 158 stable on macOS arm64.
Scripts: `scripts/probe/lot4-*.mjs` (Node built-ins only; Playwright is read from the engine profile for the comparison tests, nothing was added to any `package.json`).
Target design: [`../vault-and-payments-target.md`](../vault-and-payments-target.md), section 7 and section 12.

**Status (2026-12-04 evening): the design of section 5 is built** in `packages/kybernos-vault/` (the probe's tables S3-S10, N1-N4 and R1-R4 are permanent tests: `test-browser-fill.mjs`, `test-browser-proxy.mjs`, `test-browser-relay.mjs`). One leak the probe did not cover was found and closed while building: the model's `Network` events carried the login POST body and cookies (`headersText` included); the relay now scrubs them, refuses `Network.getRequestPostData`, and hides Hands' isolated world (its name is random per Hands process, and Chrome hands an existing isolated world to anyone who asks for its name).

## Verdict

**Hands can own the browser itself over raw CDP, and the model's existing Browser Use can attach to that same browser through a token-guarded relay.** Every property of section 7 passed on the fixture, with one honest limit (a login with no `<form>` cannot be done with the page's scripts paused). Lot 4 goes from "1-2 weeks with the biggest unknown" to **7-10 working days of AI time** with no unknown left on the browser side: the gain is mostly certainty (the driver question is answered and prototyped), not a short cut.

## 1. Browser Use today

**Section 7 was wrong:** DSH has an experimental Browser Use, and it is installed.

| Fact | Evidence |
|---|---|
| Packages are **in the profile**, not in the engine tree: `~/.dsh/profiles/<profile>/node_modules/@deepseek-ai/dsh-browser-use`, `...-experimental-browser-use-{playwright-mcp,chrome-devtools-mcp,stagehand-native,runtime}`, all `0.2.3-alpha.3` (the engine's version), with `@playwright/mcp 0.0.80`, `playwright` and `playwright-core 1.63.0-alpha-2026-08-31`, `chrome-devtools-mcp 1.9.0`. DSH's own plugin installer puts them there from npm (published, dist-tag `alpha` = `0.2.3-alpha.3`). | sandbox profile (a clone of the real one); `npm view` |
| Licences: DSH packages MIT; Playwright, `@playwright/mcp`, `chrome-devtools-mcp` Apache-2.0. Weight on disk: `@playwright/mcp` 0.1 MB, `playwright` 5 MB, `playwright-core` 13 MB, `chrome-devtools-mcp` 14 MB. **No browser is downloaded** when `executablePath` is given. | `package.json`, `du` |
| In the owner's real profile the row `browser-use-playwright` is mounted but `disabled: true` (a token saving: "24 tools = 3,700 tokens"), from an old block (2026-09-22: `mode: launch`, `headless: false`, Chrome at `/Applications/...`). | `cordis.patch.yml` lines ~1885 and ~1991 |
| **Switching it on** = the Tools tab's switch, `POST /kybernos/tools/apply {family:'browser-use', action:'enable'}`: it removes the `disabled` row. Done in the sandbox; after a restart nothing about browser-use failed to activate. (The one "1 entry did not activate" line is `computer-use` registered twice, already known, unrelated.) | sandbox log |
| The provider starts its MCP server **per session**, so the real end-to-end path (a model calling the tools) needs a session with a model key; the sandbox has none. I therefore ran the **exact server the driver launches**, with the exact arguments of its `apply()` (`cli.js --browser chromium --isolated [--headless] --executable-path <chrome>`) and spoke MCP to it. | `lot4-probe-profile.mjs` P1 |
| Tool surface: **24 tools** (`browser_navigate`, `_snapshot`, `_click`, `_type`, `_fill_form`, `_evaluate`, `_run_code_unsafe`, `_network_request(s)`, `_take_screenshot`, ...). On the fixture the model-facing tools opened the login page, typed, clicked and got "Signed in". | P1: pass |
| **The "dedicated profile" does not exist.** Launch mode passes `--isolated`: the profile lives in memory/a temp dir and is gone at close (after a restart the fixture was signed out). The `userDataDir` the catalogue (`KB_TOOLS_CATALOG`, `packages/kybernos-plugin/index.js`) writes into a fresh install is **not a field of the driver** (`apply()` reads only `mode`, `headless`, `executablePath`, `toolCallTimeoutMs`): ignored. `~/.dsh/kybernos/browser-profile` is never created. And a profile that already has the old block counts as "already installed", so the catalogue's config is never written there. | P1; driver source |
| **`attach` mode is first-class:** `mode: attach`, `endpoint: http(s)://... or ws(s)://...`; one live session claims it (exclusive); cleanup leaves the browser running. This is the seam to use. | driver README + source |
| Needs: Node 22+, a Chromium path (the catalogue hard-codes the macOS Chrome path; Linux/Windows need their own). | |
| **Guard gaps found (not Vault-specific, worth a ticket):** `evaluateBrowserAction` asks for `browser_evaluate` but **allows `browser_run_code_unsafe`**, even with `page.context().cookies()`; it allows navigation to `127.0.0.1:3080` (the owner's own app), `localhost` and `169.254.169.254` (cloud metadata). There is no private-address rule. | `packages/kybernos-guard/guard-rules.mjs`, run on 7 calls |

## 2. Hands and the dedicated profile

**Yes: a plain Node process can own the profile and the model's Browser Use sees the login.** Playwright cannot be the owner: its own launch uses a pipe nobody else can reach, and the DSH driver forces `--isolated`. So Hands spawns Chrome itself.

| Test | Result |
|---|---|
| P2 Hands (raw CDP, no Playwright) logs in on site A; an MCP server attached with `--cdp-endpoint` to the same Chrome opens `/account` and shows "Signed in as demo"; the password appears in no model-facing output | pass |
| P3 a second Chrome on the same user data dir | exits at once (code 21, a process-singleton error on the profile), never serves its own debugging port: **one Chrome process per profile, so Hands owns it and Browser Use attaches** |
| P5 restart on the same dir, headless then headed | a cookie with an expiry survives; a **session cookie (no expiry) does not**. Headless and headed cannot be mixed in one process: switching = restart. The owner must be told some sites sign out when the dedicated browser restarts. |
| P6 the owner's own Chrome open at the same time | no conflict: two processes, two user data dirs. The dedicated profile must never be the owner's default profile (not tried on the real one; do not). |
| **P4a open `--remote-debugging-port`: any local process reads every cookie, HttpOnly included, with no token** | **FAIL (exposure)**: the model's shell is such a process |
| P2b with a direct attach, the model's own tool `browser_run_code_unsafe` returns `page.context().cookies()` with the HttpOnly session values | **FAIL (exposure)** |
| P4b `--remote-debugging-pipe`: no TCP port exists | pass |
| R1-R4 **relay**: Hands holds Chrome through the pipe; a loopback WebSocket relay whose URL carries a random token forwards the model's CDP and refuses a deny-list (`Storage.getCookies`, `Network.getCookies`, ...). Playwright MCP attached through it: navigates, snapshots, signed in; token-less connect refused; the cookie call now answers "blocked by Hands"; the network-request tool showed no `Cookie` header; model traffic can be **held** while Hands runs a private step | pass (4/4) |

The relay is the new piece. It is small (about 60 lines of forwarding plus a WebSocket server; the probe borrowed `ws` from Playwright's bundle) and it is also where "hold the model's traffic during a private step" lives.

## 3. Security properties (fixture tests)

`lot4-probe-sec.mjs`, `lot4-probe-net.mjs`. "Control" = a leak is expected and shown so the test means something.

| # | Property | Result | What exactly happens |
|---|---|---|---|
| S1 | Control: Playwright `locator.fill` | leaks (control) | `focus`, `beforeinput`, `input` fire, trusted; a main-world listener reads the secret from `event.target.value`. `agent-browser fill`: same, plus one extra `input` (the clearing). |
| S2 | Control: CDP `Input.insertText`, page scripts running | leaks (control) | the same three events, the same read |
| S3 | Value set from an isolated world (`el.value = x`) | **pass** | **no event fires**; a main-world hook on the `value` getter is not triggered (an isolated world has its own prototypes). Leak left: the value sits in the DOM, so any later main-world read sees it. |
| S4 | Page scripts **paused** (`Emulation.setScriptExecutionDisabled`) during insert + submit | **pass** | a main-world listener saw 0 events; the classic form posted natively and the server received the value; scripts resume once the new document loads |
| S4b | Secret stays in the DOM until wiped | shown | so Hands must wipe on any submit that does not navigate |
| S10 | **Limit:** a login with no `<form>` (a JS click handler) | pass, with a limit | it cannot submit while scripts are paused; Hands wipes the field and returns "stayed on the page"; nothing was posted |
| S5a | Secret bound to origin A, field in a cross-origin iframe B | **pass** | refused (`origin_mismatch`); the browser says B's origin (`Page.getFrameTree` `securityOrigin`); B's frame is its own target (site isolation); nothing typed |
| S5b | Same, secret bound to B | pass | typed into B's frame only |
| S5c | Same selector in a frame of A and one of B | pass | the bound one wins; B stays empty |
| S6a | Control: check, wait, type | shows the race | the same `<iframe>` was A at the check and B afterwards |
| S6b/c | Frame turns into B before / between the check and the write | **pass** | refused; the write is `location.origin === bound` checked **in the same JS turn** in the frame's isolated world; the stale object errors out; the secret is not in B |
| S7 | Document identity | pass | `loaderId` changes on every new document, even a reload of the same URL: usable as the identity taken before and checked after |
| S8 | Fill + submit in one step, nothing returned | pass | the step returns only `{ok, navigated, finalOrigin, documentChanged}` |
| S9 | A reload after a POST | pass | `Page.reload` re-sent the POST; `Page.navigate` to the same URL did not: use navigate |
| N1 | Control: `--proxy-server` alone | bypassed (control) | Chrome goes to `127.0.0.1` and `localhost` directly, the proxy never sees it |
| N2 | Proxy that resolves once and connects to what it checked, with `--proxy-bypass-list=<-loopback>` | **pass** | refused: `127.0.0.1`, `localhost`, `2130706433`, `0x7f.0.0.1`, `[::1]`, `[::ffff:127.0.0.1]`, a name that resolves to loopback, a name that resolves to `169.254.169.254`, HTTPS to a private name, link-local; nothing reached the fixture. **A first version let `[::ffff:127.0.0.1]` through** (Chrome sends it as `::ffff:7f00:1`): the table now refuses the whole mapped range |
| N3 | A public name through the same proxy, HTTP and HTTPS | pass | `example.com` loaded |
| N4 | Control: request interception (`Fetch.enable`) by URL | **misses** (control) | the name looked public, the connection went to loopback and the page loaded; `remoteIPAddress` is known only after the response. Interception is a convenience, not the guard. |

**What the solid answer is for "public addresses only":** a forward proxy in Hands, Chrome started with `--proxy-server` and `--proxy-bypass-list=<-loopback>`. Chrome sends the name; the proxy resolves it **once**, refuses the name if any answer is not public, and connects to that same address, so a DNS answer that changes between check and use cannot matter. Not covered by the probe: WebRTC/UDP (add `--force-webrtc-ip-handling-policy=disable_non_proxied_udp`), and Chrome's own background traffic (it still reached Google through the proxy even with `--disable-background-networking`; harmless, but the proxy sees it). Owner's local dev servers then need an explicit per-task allowance (a decision below).

**What no variant protects:** the site's own scripts see what is typed (they will receive it anyway); anything the model can read while the fields are filled (a concurrent `browser_snapshot` or screenshot: not tested, solved by the relay's hold); a JS-only login when the scripts must stay running (the events mode leaks to any main-world listener the model installed earlier).

## 4. Candidates

| | Playwright inside Hands | Raw CDP (this probe) | `agent-browser` |
|---|---|---|---|
| Isolated-world write, no events | possible through a CDP session, but its `fill` is the leaky path (S1) | **done**, S3-S8 | its `fill` leaks like Playwright's (measured); no per-frame origin bound to a secret that I could find |
| Frame origin, document id, script pause | via `newCDPSession`, you write the same CDP calls | **done** | not offered; WebMCP tools mention cross-origin frames, nothing for typing |
| Can share a profile with Browser Use | no: its launch uses a pipe; `connectOverCDP` works but then Hands launched Chrome itself anyway | **yes**, Hands spawns Chrome (pipe) | `connect <port>` exists; its daemon owns the browser by default |
| Weight | `playwright-core` 13 MB (already in the profile) | **0** (Node 22+ has `WebSocket`; the pipe needs nothing) | npm 0.3 MB + a 19 MB native binary per platform (darwin arm64/x64, linux x64/arm64, musl) |
| Licence | Apache-2.0 | n/a | Apache-2.0 |
| Linux / macOS | both (Chromium must exist: system Chrome, or a Playwright/Chrome-for-Testing download of 150-350 MB; **not run on Linux here**) | same Chrome needs | binary for both; its own vault (`auth save/login`) and credential-provider plugin protocol exist |
| Fit with Hands' stdio JSON lines | a library call inside an op | a library call inside an op (about 250 lines) | a second daemon and process; it keeps credentials in its own vault |

**Recommendation:** raw CDP inside Hands, no Playwright dependency in Hands; Browser Use stays the model's tool and attaches through the relay. Playwright stays only as the engine's own dependency for the model side. `agent-browser` is not recommended for this job (its fill path leaks, it would be a second vault).

## 5. Lot 4, shorter

The estimate was 1-2 weeks, with the driver as the open unknown. Now **7-10 working days of AI time** (sub-steps below, upper bounds add to 10), about 3-5 days less than the upper end of the old estimate:

1. **Chrome supervisor in Hands** (spawn with the pipe, dedicated dir, flags, proxy, crash and restart, path discovery on macOS and Linux): 1 day.
2. **Private fill op** (productionise `lot4-fill.mjs`: shadow DOM, several candidate fields, username/password pairs, disabled-submit wait of 30 s, wipe on failure, "stayed on the page" result, JS-form events mode): 2 days.
3. **Public-only proxy** (productionise, per-task allowances, log): 1 day.
4. **Relay** (own the WebSocket framing or depend on `ws`, deny-list, hold during a private step, token rotation per session): 1-1.5 days.
5. **Browser Use wiring** (the catalogue writes `mode: attach` + relay URL, start order, one-time migration of the old block, guard rules for `browser_run_code_unsafe` and private addresses): 1 day.
6. **Vault side** ("sign in yourself" headed window, "save login", the approval card, journal lines): 2 days.
7. **Tests**: the table above becomes permanent tests plus a live check in the sandbox: 1.5 days.

Not probed and still risky: real sites (bot detection against headless Chrome, shadow DOM, real payment iframes such as Stripe Elements), 2FA pages, password-manager UIs, Linux Chromium.

## 6. What the owner decides

1. **Go for the design:** Hands owns a dedicated Chrome, the model's Browser Use attaches to it through Hands' relay. (Replaces open decision 1.)
2. **Browser Use is off today** (token cost). Vault sign-in needs it on, or Hands could open its own page without Browser Use for the private steps. Switch it on for everyone, or only when a task needs it?
3. **Logins that need the page's scripts** (no `<form>`): refuse them, or allow with a warning that anything the model installed in the page could read the value?
4. **The dedicated browser forgets session-only logins at restart.** Keep it open all the time, or accept some sites asking again?
5. **Owner's local sites** (their own dev server): refused by default; allow per task by name?
6. **Chrome:** use the owner's installed Chrome when found (small), or ship a Chromium download (150-350 MB) for Linux and for machines without Chrome.
7. **Ticket the guard gaps** of section 1 (they are independent of the Vault).

## 7. Re-run

```bash
source scripts/sandbox/env.sh      # the sandbox profile holds @playwright/mcp and playwright-core
for t in sec profile relay net; do node scripts/probe/lot4-probe-$t.mjs; done
```

Each prints one JSON line per test (`pass`; controls are marked `expectedLeak`). They open Chrome processes (one briefly headed) on temporary user data dirs and remove them. `lot4-probe-net.mjs` needs internet for N3 only.
