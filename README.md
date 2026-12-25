# Kybernos plugins for DSH

Plugins that turn DSH (the DeepSeek harness) into an agent workspace: crew workflows with human approval, models catalog, skills, sessions, cloud memory and more.

> **Status: beta, rebuilt from a clean history (October 2026).** Requires DSH within the range declared in [`dsh-compat.json`](dsh-compat.json). Installation has been measured on macOS and, inside a Docker image, on Linux.

## Install

Download the archive of your system from the [latest release](https://github.com/kybernos-app/kybernos-plugins/releases/latest)
(or clone this repository), extract it in a new folder, and from there:

```sh
./kybernos-install --dry   # shows what would change, touches nothing
./kybernos-install         # checks the archive, installs DSH if missing, links the bundles, restores a snapshot if DSH fails to restart
dsh web --port 3080        # opens your browser, already signed in
```

No browser opened (a server, a window you closed)? Open the address that `dsh web` prints: it looks like `http://127.0.0.1:3080/?token=…`
and carries your sign-in. The bare `http://127.0.0.1:3080/` answers 401 on purpose.

Needs Node.js 24.9 or later (the newest engine in the tested range, DSH 0.2.3-alpha.3, needs 24.22.3 or later, or 26.13.1 or later: the installer checks it and says what to update). The first run opens a few welcome pages (your field, your goals, which models to use, what Kaby should know about you, how much your agents may do alone, a
starter kit of skills and agent teams for your field); each can be skipped and replayed from Settings. What leaves your machine, and the one switch for it: [`docs/privacy.md`](docs/privacy.md).
The full guide (Windows, update, rollback, safe mode, the welcome pages) is [`docs/install.md`](docs/install.md).

## Install on a server or with Docker

On your own computer, `./kybernos-install` above is all you need. To run Kybernos on a **server** other people or your own
devices reach over the internet, put the [Kybernos Gate](packages/kybernos-gate/README.md) in front of DSH: a sign-in page
(username and password, one login) with a reverse proxy. DSH refuses to listen on the network by itself, and its own sign-in is
not a login for other people (DSH before 0.2.3 serves plugin routes before it), so a hosted instance should never be exposed without the gate.

**With Docker** (one image: DSH, the plugins and the gate):

```sh
cd packages/kybernos-gate/docker
printf 'KYBERNOS_GATE_PASSWORD=%s\nKYBERNOS_PUBLIC_HOST=kybernos.example.com\n' 'a long password' > .env   # do not commit it
docker compose up -d --build
```

Then put a TLS reverse proxy (Caddy, Traefik, nginx, Coolify) in front of `127.0.0.1:3080`.

The image installs `KB_REF` of this repository (a release tag such as `v1.0.0-beta.6`, or `main` = the last release; never `dev`).
It is cloned when the image is built: to update, change `KB_REF` and rebuild with `docker compose build --no-cache`; a restart
or a cached redeploy keeps the old version. Details: [`packages/kybernos-gate/README.md`](packages/kybernos-gate/README.md#which-version-to-install-and-how-to-update).

**On a Linux server without Docker**: install Node 24.9+, pnpm and DSH, run `./kybernos-install`, start `dsh web` on `127.0.0.1:3081`
with `--trusted-host <your domain>`, then start the gate (`node packages/kybernos-gate/bin/kybernos-gate.mjs`). The step-by-step
commands, the two systemd units, a Caddy example and every setting are in [`packages/kybernos-gate/README.md`](packages/kybernos-gate/README.md);
what a hosted instance changes for the plugins is in [`docs/dev/hosted-instances.md`](docs/dev/hosted-instances.md).

## Bundles

Each folder under [`packages/`](packages) is an independent DSH bundle (`package.json` with a `dsh` block).

| Bundle | What it does |
|---|---|
| [`kybernos-plugin`](packages/kybernos-plugin/README.md) | Core: crew, journal, settings, tools catalog |
| [`kybernos-hub`](packages/kybernos-hub/README.md) | Boot guard and the Kybernos Suite panel: switch, install and update modules |
| [`kybernos-theme`](packages/kybernos-theme/README.md) | Theme |
| [`kybernos-models`](packages/kybernos-models/README.md) | Models catalog |
| [`kybernos-auto`](packages/kybernos-auto/README.md) | Auto mode: routes delegations by class |
| [`kybernos-workers`](packages/kybernos-workers/README.md) | Workers screen: verified state, install and exposure of Claude Code, Codex, Gemini, OpenCode, Qwen, Hermes and ZCode, with a guide and a clickable demo |
| [`dsh-subagent-maison`](packages/dsh-subagent-maison/README.md) | Workers connectors: the subagent providers for OpenCode, Gemini CLI, Qwen Code and Hermes (no page: the Workers page turns them on) |
| [`kybernos-slides`](packages/kybernos-slides/README.md) | Slide decks driven by chat |
| [`kybernos-motion`](packages/kybernos-motion/README.md) | Motion design driven by chat: titles, charts, particles, 3D, characters, sound, MP4 export |
| [`kybernos-studio`](packages/kybernos-studio/README.md) | Studio: local video projects in the left sidebar — create, rename and open a project; timeline and revision store core in place, no media import or editing yet |
| [`kybernos-modeleur`](packages/kybernos-modeleur/README.md) | 2D/3D models driven by chat |
| [`kybernos-miniapps`](packages/kybernos-miniapps/README.md) | "Install as app" for right-sidebar mini-apps |
| [`kybernos-webapp-creator`](packages/kybernos-webapp-creator/README.md) | Create web apps with a mini SQLite base and run them locally (POC; publishing next) |
| [`kybernos-maintenance`](packages/kybernos-maintenance/README.md) | About page: version, compatibility with DSH, update log |
| [`kybernos-relance`](packages/kybernos-relance/README.md) | Approved restart of DSH |
| [`dsh-mermaid`](packages/dsh-mermaid/README.md) | Renders mermaid fences as SVG |
| [`dsh-db-viewer`](packages/dsh-db-viewer/README.md) | SQLite viewer in the right sidebar |
| [`dsh-media-player`](packages/dsh-media-player/README.md) | Audio/video preview |
| [`kybernos-cloud`](packages/kybernos-cloud/README.md) | Pairs DSH with a Kybernos Cloud account and imports the cloud model catalog |
| [`kybernos-usage`](packages/kybernos-usage/README.md) | Usage and cost: a chip under the composer and a Settings page: how much of your plan's window is used (as the server counts it) and what your own keys and local models cost |
| [`kybernos-dashboards`](packages/kybernos-dashboards/README.md) | Dashboards: a page before Agent Teams, built and changed by chat with the `dashboard-builder` skill (cards, animated charts, calendar, list, kanban, notes, carousel, flow, sankey), your own sources read on this computer, and the dashboard live in the right sidebar |
| [`kybernos-adaptive-ui`](packages/kybernos-adaptive-ui/README.md) | KabyCard: Kaby answers with interactive cards in the chat (charts, tables, kanban, map, forms), changed in place by chat (« passe en barres ») and pinned as local widgets |
| [`kybernos-summary`](packages/kybernos-summary/README.md) | Summary: a tab in the chat's right-hand panel with the agents, the task list, the skills and tools used and the files written, read in the browser from what the chat already holds |
| [`kybernos-session-msg`](packages/kybernos-session-msg/README.md) | Message between chats: the agent proposes an inline form (a message or an instruction, to another chat, to a new one or to this one) that the person edits and sends, with the sent trail, the received card and a local journal — no engine patch |
| [`kybernos-reactions`](packages/kybernos-reactions/README.md) | Emoji reactions and replies in the chat: any emoji on an answer (full picker) is read by the agent as an answer to that message, the agent reacts too (`react` tool); also tidies the row under the answers — no engine patch |
| [`kybernos-team-chat`](packages/kybernos-team-chat/README.md) | Team chat: a tab where the agents of a team talk to each other in short messages, with reactions, replies, the portraits of AI Agents and the documents that matter. The person reads; off by default |
| [`kybernos-pulse`](packages/kybernos-pulse/README.md) | Pulse: tells you when an automation finished, failed or waits for you, in a floating window, a system banner and a badge, each with a link back to Kybernos; its own Settings page "Widget" |
| [`kybernos-log`](packages/kybernos-log/README.md) | The activity log: what this machine sends out — model calls with their tokens, connectors, web search, tools and the calls nobody asked for — with family filters and a live tail, on its own Settings page "Activity log" |
| [`kybernos-db`](packages/kybernos-db/README.md) | Tables: your own tables (tasks, customers, orders…) that Kaby builds, fills and queries from a sentence, and a page to see them as a table, a board, cards or a calendar |
| [`kybernos-front-desk`](packages/kybernos-front-desk/README.md) | Front desk: the public assistant of a shop (a chat page, a site widget, Telegram) that runs as its own service on this computer; one page to set it up and run it, and a tool for Kaby to draft its fiche, with every change to what visitors see waiting for your approval |
| [`kybernos-documents`](packages/kybernos-documents/README.md) | Documents: what Kaby filed for you in its knowledge folder (photos, PDFs, notes you sent it), in folders, with previews and favourites; read-only, Kaby does the filing |
| [`kybernos-maquettes`](packages/kybernos-maquettes/README.md) | Mockups: the HTML screens Kaby drew for you, opened in a page and changed by clicking on them (text, colours, sizes, blocks, pictures); the file is patched in place, only what you touch changes |
| [`kybernos-office`](packages/kybernos-office/README.md) | Office: the Word documents, Excel workbooks, Markdown notes and PDFs of your Creations, opened in a light editor; the file is checked first for what the editor would lose, a save never overwrites a change made meanwhile, and Undo puts the file back. The editors are built on the computer by `packages/kybernos-office/build-editors.mjs`, not shipped. |
| [`kybernos-kaby-customisation`](packages/kybernos-kaby-customisation/README.md) | The Kaby page in Settings: the assistant's name, portrait and voice, and the face of its video calls with its own keys (face providers listed as soon) |
| [`kybernos-kyber`](packages/kybernos-kyber/README.md) | Kaby: your assistant as a real DSH chat with your account's memory, Telegram connected by QR code or link, and the cloud computer it works on |
| [`kybernos-multi-device`](packages/kybernos-multi-device/README.md) | Workspaces with or without a folder: Create offers a private folder in Documents/Kybernos, and Details shows where a workspace works, with a greyed preview of execution and devices |
| [`kybernos-door`](packages/kybernos-door/README.md) | Kaby MCP: Claude Code (or any MCP client) on this computer gives your Kaby a task and reads its answer. Off by default; a secret token from your profile is the only way in. |
| [`kybernos-guard`](packages/kybernos-guard/README.md) | Deterministic Pass 1 security guard: blocks secret leaks and catastrophic commands, asks confirmation on risky actions, and flags prompt injections in external tool outputs |
| [`kybernos-pii`](packages/kybernos-pii/README.md) | Personal data: names, addresses and numbers are hidden before a message goes to an online model, and put back in the answer. Off by default; the names need Ollama on this computer, the rules work without it |
| [`kybernos-vault`](packages/kybernos-vault/README.md) | Local vault core (off by default): logins, API keys and cards sealed on this computer, never shown to the model; key check, recovery kit, one-use ledger, activity log. The Vault page of Settings ([`docs/vault.md`](docs/vault.md)) |
| [`kybernos-knowledge`](packages/kybernos-knowledge/README.md) | Local document knowledge base and auto-maintained Markdown wiki (.md, .txt, .csv, .docx, .pdf) with citable BM25 search for Workspaces, Kaby and Front Desk |
| [`kybernos-no-process`](packages/kybernos-no-process/README.md) | For the Kybernos phone app only: commands, search, a shell and MCP servers run inside the app, where a phone cannot launch programs. Off by default on a computer. |
| [`kybernos-changes`](packages/kybernos-changes/README.md) | One chip under the composer: where this chat's work stands (changed, saved, on GitHub, in the project) and what to do next; Simple / Developer view |
| [`kybernos-call`](packages/kybernos-call/README.md) | Voice calls from any chat session: a LiveKit room, a listening worker, the Call / Video buttons of team members |
| [`kybernos-composio`](packages/kybernos-composio/README.md) | Composio integration: MCP connection and app catalog |
| [`kybernos-flow`](packages/kybernos-flow/README.md) | Conversation flow without engine patches: auto-continue, queue-move |
| [`kybernos-language`](packages/kybernos-language/README.md) | Language page: every ISO 639-1 language, Kybernos and DSH screens translated by the configured LLM (progress, pause, resume), right-to-left. Translations are saved on your disk (`~/.dsh/kybernos/i18n/<lang>.json`), the browser keeps a copy |
| [`kybernos-modeles-locaux`](packages/kybernos-modeles-locaux/README.md) | Local models panel: detects the machine, installs an Ollama model |
| [`kybernos-refs`](packages/kybernos-refs/README.md) | Markdown links become compact reference chips |
| [`kybernos-search`](packages/kybernos-search/README.md) | Search everywhere: the content of the chats, skills, memories, lessons, creations, automations and agent teams (⌘K) |
| [`kybernos-registry`](packages/kybernos-registry/README.md) | The registry of plugins: reads the data plugins installed on this computer, checks them, publishes the one versioned seam `window.__KB__` other bundles use, and feeds the Plugins tab of the Suite (add, read and accept, switch and remove, all through DSH's own manager); ships the `plugin-creator` skill |
| [`kybernos-servers`](packages/kybernos-servers/README.md) | The Servers page: add a Kybernos server from its address, switch between servers, rename and remove them; nothing to buy and no key to paste |
| [`kybernos-remote-computers`](packages/kybernos-remote-computers/README.md) | Remote computers: the heavy tasks of a chat (memory, GPU) on the company's own servers, through E2B or OpenSandbox; results back as files |
| [`kybernos-phone-usb`](packages/kybernos-phone-usb/README.md) | Android USB: control an Android phone over USB (ADB) — install an APK, launch and test apps, inspect screen and UI tree, tap/swipe/type, and read logcat |
| [`kybernos-mobile`](packages/kybernos-mobile/README.md) | The phone: DSH usable on a narrow screen (drawer, stacked Settings), and on a paid plan a QR code that links a phone to this computer, end to end encrypted |
| [`kybernos-phone-model`](packages/kybernos-phone-model/README.md) | The small model that runs on the phone itself, for plain chat (provider, « Discussion » preset with no tools, one quiet line); inert without the Kybernos phone app |
| [`kybernos-websearch`](packages/kybernos-websearch/README.md) | Web search for the agents with or without an API key: free engines out of the box, keyed engines when you add one, one fallback chain |
| [`kybernos-terminal`](packages/kybernos-terminal/README.md) | Shell fences dressed as terminal windows, with a run button |
| [`kybernos-memory`](packages/kybernos-memory/README.md) | Lessons learned: read, written and injected per agent team (compatible with `memory.cjs`), switches, tools |
| [`kybernos-sessions`](packages/kybernos-sessions/README.md) | Session and agent team memory status per folder |
| [`kybernos-skills`](packages/kybernos-skills/README.md) | Skills catalog backed by DSH's native skill registry |
| [`kybernos-slash`](packages/kybernos-slash/README.md) | Slash commands and message actions |
| [`kybernos-atlas`](packages/kybernos-atlas/README.md) | Atlas: a read-only map of how your projects, agent teams, skills, memory, lessons, automations and apps fit together |
| [`kybernos-free-llms`](packages/kybernos-free-llms/README.md) | Free LLMs: connects the free language models of OpenCode Zen to DSH, with no account and no API key |

`kybernos-install` links **all** of these bundles in one go. Switch any satellite on or off afterwards with `node scripts/dsh-lifecycle.mjs satellites --desactiver <name>` / `--activer <name>`; the socle (`kybernos-plugin`, `-hub`, `-theme`, `-sessions`, `-skills`) is always on.

## Testing

```bash
for t in scripts/test-*.mjs; do node "$t"; done                                   # robot, layout, packaging, safe mode
for t in packages/*/test*.mjs; do (cd "$(dirname "$t")" && node "$(basename "$t")"); done   # every plugin
dsh web --no-open --port 3080 &                                                  # then, with the token it prints:
node scripts/smoke-gui.mjs --token <token>                                       # real GUI: boot, host routes, panels (needs `npm i playwright`)
```

## Standalone tools

None of these is a DSH bundle. All but the first are separate processes, with their own tests (`node --test test/*.test.mjs` in their folder); the first is a library for now.

- [`packages/kybernos-db`](packages/kybernos-db): user- and agent-defined databases: the rules (field types, filter, sort, views, rights, operations; pure, shared with the server), the SQLite file with its journal and attachments, and the agent's tools, prompt block and `db-builder` skill. Test them with `node packages/kybernos-db/test-core.mjs`, `test-store.mjs`, `test-agent.mjs` and `test-host.mjs`.
- [`packages/kybernos-gate`](packages/kybernos-gate): the sign-in gate for a hosted DSH (see [Install on a server or with Docker](#install-on-a-server-or-with-docker)). Run it with `node bin/kybernos-gate.mjs`; it refuses to start without a password.
- [`packages/front-desk`](packages/front-desk): "Accueil client", the public assistant of one shop on a public link (closed action menu, budget caps, anonymous chat, text inbox for the owner); running it on the cloud computer needs a Kybernos Computer Cloud subscription. Try it with `node bin/front-desk.mjs --dry-run --fiche examples/atelier-lune.json` in that folder.
- [`packages/kybernos-front-desk`](packages/kybernos-front-desk): the DSH side of the front desk: starts and watches that service on the owner's computer, shows its Atelier and Inbox pages in a « Front desk » page, and gives Kaby a `front_desk` tool (draft, check, publish behind an approval card). Test it with `npm test` in that folder.

## Contributing

Read [`AGENTS.md`](AGENTS.md) first. Licence: [Apache-2.0](LICENSE). The "Kybernos" name is covered by the [trademark policy](TRADEMARK.md).
A draft of the plugin contract (manifest, extension points, permissions, free and paid, trust and catalogues) is in [`docs/dev/plugin-contract.md`](docs/dev/plugin-contract.md); it is a specification, nothing in it is built yet.
