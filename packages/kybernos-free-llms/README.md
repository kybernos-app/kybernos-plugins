# @local/kybernos-free-llms — « Free LLMs »

The first section of the « Free models » tab of Settings › AI Providers and Models. The tab itself (and the « Free with your own key »
cards below this section) belongs to `kybernos-models`; this bundle publishes its panel on `window.__KB_FREE_LLMS__`.

- **client (`client.js`)**: Kybernos Cloud's free models. It lists the chat models the signed-in catalogue prices `0` in and out
  (`GET /kybernos-cloud/models`, `models.prices`). « Use » (after « I understand ») first accepts the provider's statement when the
  workspace has not yet (server ADR 0048: `GET /kybernos-cloud/llm/acceptances`, `POST /kybernos-cloud/llm/accept`), then asks
  `POST /kybernos/model/auto { provider, model, chosen: true }`, so that exact model becomes the default.
- **host (`index.js`)**: no routes. It only retires the old `opencode-free` route, once (below).

## The old OpenCode Zen gateway is gone (owner's call, 2026-12-07)

Until 2026-12-07 this bundle served a local gateway (`/free-llms/*`) that rewrote requests to satisfy the contract of OpenCode Zen's
free tier. That tier now answers OpenCode v2 only (anomalyco/opencode#59387), so the gateway got 429/403. The owner chose to remove
it (« on garde la v2 »: OpenCode v2 stays available in Workers). At start, the host reads `~/.dsh/kybernos/free-llms.json`: when the
person had wired the old route (`wired: true`), it removes `providers.opencode-free` from the `llm-pi-ai` settings and records
`retiredAt`, so it never runs twice (`retire.mjs`). Nothing else is written.

## Checks

```bash
node packages/kybernos-free-llms/test-panel.mjs    # the panel, rendered with a scripted host
node packages/kybernos-free-llms/test-lang.mjs     # its words, in both languages
node packages/kybernos-free-llms/test-retire.mjs   # the one-time retirement of the old route
```
