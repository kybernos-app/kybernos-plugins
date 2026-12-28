# Agent site bubble — private local preview

An agent record (**AI Agents → Channels → Site widget**) keeps a small bubble
draft in this browser under `kb.agent-bubble.v1:<agent or team key>#<role>`:
welcome message (200 characters) and side (`left` or `right`). It was a text
preview only; the isolated asset below turns that same draft into a testable,
embeddable bubble without pretending a public chat service exists.

## What was added

| File | Role |
| --- | --- |
| `screens/agent-bubble.js` | Embeddable widget script. Reads `data-agent-bubble`, `data-name`, `data-greeting`, `data-position`, `data-lang` from its own script tag, or is driven with `window.KybernosAgentBubble.mount/update/unmount(config)`. |
| `screens/agent-bubble-demo.html` | Local host page used by the agent record and by hand tests. |
| `screens/agent-bubble-demo.css` | Example host page styles; in the record's preview frame (`#embed=1`) only the background shows. |
| `screens/agent-bubble-demo.js` | Reads the saved draft from this browser for a `kb.agent-bubble.v1:…` key passed in the URL hash, or values in the hash for the unsaved live preview. |
| `test-agent-bubble.mjs` | Asset serving guards, widget behaviour with a tiny DOM stub, draft-key safety and agent-record URL wiring. |

The widget follows the same embedding contract as the working front-desk
widget: one shadow root, constructed stylesheet when available, no `innerHTML`,
no `eval`, accessible launcher/panel, Escape to close, mobile full-screen panel
and reduced-motion support. It is deliberately **not** wired to the disabled
public widget runtime (`KBW_PUBLIC_RUNTIME = false`).

## Use it locally

1. Start/use the local DSH instance you are allowed to test with and sign in.
2. Open **AI Agents → an agent → Channels → Site widget**.
3. **Edit**: change the welcome message or side; the embedded preview reloads
   with the unsaved values. **Save draft** keeps them in this browser only.
4. **Local test page / Open**: opens `agent-bubble-demo.html` with a hash that
   names the saved draft key. The test page reads that draft from this browser
   and fills the bubble. Because the hash carries only the key, name and
   language, the saved draft is not copied into the address or server logs.
5. Click the launcher: the panel opens with the agent name, **Private preview**
   badge, greeting and composer. Typing a message and pressing Send shows
   *Not sent: no chat service is connected to this preview* — nothing is added
   to a fake conversation and no request is made. Escape or × closes it and
   returns focus to the launcher.

Direct URL shape (the key is URL-encoded):

```
/kybernos-db/screens/agent-bubble-demo.html#key=kb.agent-bubble.v1%3A<team-key>%23<role>&name=<agent>&lang=fr
```

A static embed on another local page can use the attribute form:

```html
<script src="/kybernos-db/screens/agent-bubble.js"
        data-agent-bubble data-name="Nora" data-greeting="Bonjour !"
        data-position="right" data-lang="fr" async></script>
```

The script URL must be reachable inside the owner's local Kybernos session (or
the file copied to the test page). There is no public CDN address, and none is
claimed.

## Privacy and limitations

- **Private by default.** `agent-bubble.js`, the demo page and its CSS/JS live
  in `SCREEN_FILES` behind the existing screens session and host guards; a
  request without DSH's signed session gets `401`, another host gets `403`. The
  CSP is the same `default-src 'none'` / `script-src 'self'` policy as other
  screens.
- **No network messages, no tools.** `agent-bubble.js` contains no `fetch`,
  XHR, WebSocket, beacon, storage, cookie, `postMessage`, `innerHTML`, `eval`
  or opener/parent access. Sending is only local status text. It has no path to
  DSH tools or to an agent's chat runtime.
- **Draft is local to this browser.** It is not written to the agent's
  `kyber.yml`, not shared between browsers or devices, and not synced. Clearing
  site data loses it.
- **No chat backend.** The panel is an honest preview: it does not call the
  agent, a model, front-desk, email, Telegram or any external service. Real
  replies need a separate private backend/authorization that this change does
  not add. The separate public front-desk service and its widget were left
  untouched.
- **Only two draft fields exist today.** Greeting and side; no colour, icon,
  title or legal pages are editable here. The demo page's mock copy is static
  and English; widget labels are English/French.
- **Live preview frame** is same-origin, static and sandboxed only by CSP; it
  receives unsaved values through its hash. The top-level local test page
  reads one `kb.agent-bubble.v1:` localStorage key and is session-gated.

## Tests

```bash
node --test packages/kybernos-db/test-agent-bubble.mjs
node --test packages/kybernos-db/test-agents-screens.mjs packages/kybernos-db/test-alm-screens.mjs
```

No browser, network, public runtime or real agent call is required.
