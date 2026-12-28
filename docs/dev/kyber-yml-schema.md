# `kyber.yml`: the file of an AI Agent Team

Status (2026-12-10): written from the code of this repository's `dev` (e4686d5e) and the server's `dev` (78d040c6). There is no formal
schema file. The schema is what the readers and writers below accept. Where two readers disagree, this page says so.

An AI Agent Team (a « kyber ») is a folder `kybers/<id>/` that holds a `kyber.yml`. The file is plain YAML in a narrow subset: the readers
are hand-written line readers, not a YAML library. Block style is what every writer produces and what every reader understands.

## Machine limits

The optional top-level `machine:` block uses two-space indentation. `size` accepts `any`, `small` (1 CPU, 2 GB), `medium` (2 CPU, 4 GB) or `large` (4 CPU, 8 GB). `gpu` accepts `any` or `no`. Both default to `any`. These are restrictions, not a provisioning request. Remote computers declare CPU and memory; cloud checks use the memory of the known shape. Under a cap an unknown size is denied. A GPU ban requires a confirmed GPU-free target. The monthly agent budget is independent of this block.

## Who reads and writes it

| Code | Does | Reads or writes |
|---|---|---|
| `parseKyber` (`packages/kybernos-plugin/index.js`, between the markers `KB-KYBER-YAML-BEGIN` and `-END`) | the read model of the Agent Teams pages | reads |
| `buildKyber` / `buildRole` (same file) | turns the read model into what the page shows (adds the model's status, the stage index of each role) | reads |
| `serializeKyber` (same file, in `createKyber`) | writes a NEW team (« New team » screen, `kybernos_create_team` tool) | writes the whole file |
| `cloneKyberText` (same file) | « Duplicate »: copies the raw file under a new `id`, every other line kept | writes the whole file |
| `saveKyber` (same file, route `POST /kybernos/save`) with `applyRole`, `applyBudget`, `applySkillsSection`, `replaceTopLevel` | the team editor | patches the file |
| `kyber-workflow.mjs` (`cleanStages`, `applyWorkflow`) | the Workflow editor | patches `topology:` and `stages:` |
| `lireKyberYml` and `valider` (`sources/kybernos-plugin-client/03-icons-session-data.js`) | the page's own reader of the workflow, and its checks | reads |
| `kyber-roles.mjs` | the provider and model a new role is written with | rule, no I/O |
| `kyber-root.mjs` | which folder a new team goes to | rule, no I/O |
| `kyber-trash.mjs` | « Delete »: moves the folder to a trash folder | moves the folder |
| `agent-teams-prompt.mjs` | lists the teams in the system prompt (ids only) | checks the file exists |
| `kybernos-cloud/team-pack.mjs` (also `services/computer-image/team-pack.mjs`, byte for byte) | packs a team for the cloud computer (`readTeam`) | reads |
| `kybernos-cloud/marketplace-kyber.mjs` (`ymlDuKyber`) | installs a team from the server's catalogue | writes a new file |
| `kybernos-plugin/gateway-watcher.mjs` (`kyberYml`) | writes a team synced from the server under `cloud-<id>` | rewrites the file at every change |
| `kybernos-auto` (`lecteurEquipes`) | AI Routing: finds a teammate's role | reads |

The independent scheduler under `packages/kybernos-plugin/orchestrator` accepts explicit plans. Its source reader uses a host-supplied YAML parser and requires a matching team id and version 2. It does not derive prompts or stages from the truncated UI read model. It is not yet the default execution path. In the existing chat path the agent is the team lead: it reads the file and starts the teammates,
following the `kyber-selection`, `kyber-topology` and `kyber-routing` skills. Those skills are not in this repository: they live in the
person's profile (`<DSH home>/skills/`). `team-pack.mjs` sends them along to a cloud computer when the profile has them (`METHOD_SKILLS`).

## Where the file lives (`rootsFor`, `kyber-root.mjs`)

The host knows up to four « kybers roots », in this order:

| Root id | Path | Note |
|---|---|---|
| `session` | `<the chat's folder>/kybers` | only when a session id is given |
| `plugin` | `<the folder that holds the plugin>/kybers` | |
| `workspace` | `<sandbox.workspaceRoot>/kybers` | the project the person works in |
| `installed` | `<DSH home>/kybers` (`~/.dsh/kybers`) | DSH's own home; from the presets' path when the home is not known |

- A new team from the Teams page goes to the `workspace` root, else the first root (`kyberTarget`).
- A team made with `home: true` goes to `installed`: the first-run kit and the `kybernos_create_team` tool use it.
- The folder name is the team id: `slugify(name or id)`, lower case `a-z0-9` and `-`, at most 48 characters, `ai-team` if empty. A taken id gets
  `-2`, `-3`… up to `-50`.
- « Delete » works only in the `installed` root. It moves the folder to `<DSH home>/agent-teams-trash/<id>-<UTC stamp>` (`kyber-trash.mjs`).
  `digital-clone` is never deleted.
- A team packed for the cloud computer must be in `<DSH home>/kybers/<id>/` (`packTeam`): a team of a project folder is not packed.
- `agent-teams-prompt.mjs` lists a folder as a team when it holds `kyber.yml` or `kyber.yaml` and its name is not `default`.

## The keys

Types: `string`, `number`, `bool` (`true` or `false`, anything else is false), `list` (a flow list `[a, b]` or one item).
« Read » is `parseKyber`. « New » is `serializeKyber`. « Editor » is `saveKyber` and the Workflow editor.

### Top level

| Key | Type | Read | New | Editor | Meaning |
|---|---|---|---|---|---|
| `id` | string | yes | yes | never changed (a save that changes it is refused) | the team id; the folder name when absent |
| `specVersion` | string | yes | writes `1` | kept | the format version. The catalogue and the sync write `2`. No code branches on it |
| `topology` | string | yes | when given | owns it (Workflow editor) | `pool`, `pipeline`, `adversarial`, `mapreduce` or `loop` (`TOPOLOGIES`) |
| `mission` | string | yes (a block is folded to one line, 600 characters) | yes (`|` block when several lines) | owns it | what the team must produce |
| `skills` | list of names | yes (block list `- name`; each name once) | when given | owns it (24 at most, `sanitizeSkillList`) | skills the team uses; sent to the cloud computer with the team |
| `budget` | map | yes | never | owns `total`, `currency`, `usdEur`, `deadline` | see « Budget » |
| `roles` | list of maps | yes | yes | patches `provider`, `model`, `prompt`, `fallback` per role | see « Roles » |
| `stages` | list of maps | yes | when given | owns it (Workflow editor) | see « Stages » |
| `elucidation` | string | yes | never | kept | read and shown as is; no code uses it |
| `maxDepth` | number | yes | never | kept | read and shown as is; no code uses it |
| `name` | string | no (`readTeam` reads it) | never | kept | written by the catalogue install; the display name normally lives in `.kyber-ui.json` |

A block value (`key: |` or `key: >`) is read for `mission` and for a role's `prompt` only. `parseKyber` joins its lines with spaces and cuts
at 600 characters: it is a summary for a card. The exact text of a role prompt is read by `readRolePromptBlock` (`kyber-role-prompt.mjs`).
Any other top-level key is ignored by every reader and kept by every editor (they patch lines, they never rewrite the file).

### Roles (`roles:`, items at 2 spaces, keys at 4)

| Key | Type | Read | New | Editor | Meaning |
|---|---|---|---|---|---|
| `id` | string | yes | yes (`slugify`) | the key the editor finds the role by | the role id; teammates are named `<team>-<role>` |
| `kind` (or `role`) | string | yes | from the request's `role`, 40 characters | kept | what the role is. `lead` is the team lead (Kaby on a cloud computer). Other values are free text |
| `provider` | string | yes | see « The model of a new role » | owns it | the model's provider, e.g. `kybernos` |
| `model` | string | yes | see below | owns it | the model id |
| `fallback` | string | yes | never | owns it (empty removes the line) | the replacement model: a model id on the role's provider, or `provider/model`; never the primary route. The Agent page writes `provider/model`; Kybernos Connect tries it once per request after the primary is refused or a model failure leaves no answer, after checking the agent's limits again |
| `reasoningEffort`, `fallbackReasoningEffort` | string | yes | never | owns them (empty removes the line) | how long the main model and the fallback think, by the id of a level of that model; put on the member as it is created (`agent-thinking.mjs`), ignored when the model has no such level |
| `prompt` | string | yes (block: summary) | yes, 20,000 characters at most | owns it | the role's instructions |
| `tools` (or `connectors`) | list | yes, 12 shown | never | kept | apps the role needs; shown on the page. No code restricts a role to them |
| `needs` | inline map `{ modality: image, tier: …, context: … }` | yes | never | kept | what the model must handle; `modality: image` marks the role as needing an image model |

The editor refuses a role written inline (`- { id: x, … }` or a comma on the `- id:` line).

### Stages (`stages:`, items at 2 spaces, keys at 4)

| Key | Type | Read (`parseKyber`) | Read (page, `lireKyberYml`) | New | Workflow editor | Meaning |
|---|---|---|---|---|---|---|
| `id` | string | yes | yes | yes | key | `a-z0-9` joined by `-`, 48 characters, unique |
| `roles` | list | yes | yes | yes | owns | 1 or more role ids of the team |
| `mode` | string | yes | yes | when given | owns | `once` (default), `forEach` (one agent per item received), `untilConverged` (repeat until the check passes) |
| `inputs` | list | yes | yes | when given | owns | ids of the stages this one receives from; never itself |
| `maxRounds` | number | **no** | yes | never | owns | 1 to 50; required with `untilConverged` |
| `adversarial` | bool | yes | yes | never | owns | this stage tries to refute its first input; it must come after it |
| `when` | string | no | yes | never | owns (flow canvas) | a branch: this stage runs only if the condition holds on what it receives; `else` (or `otherwise`, `sinon`) = when no sibling's condition holds. Stages with the same `inputs` and a `when` are drawn under one decision node. One line, 80 characters, no `#`, written double-quoted |
| `until` | string | no | yes | never | owns (flow canvas) | only with `untilConverged`: the exit condition, judged by the stage's own check; drawn as a loop node (« done » / « again ») |
| `loopBack` | string | no | yes | never | owns (flow canvas) | only with `untilConverged`: the stage each new round starts from (itself when absent); must come before or be the stage |
| `cap` | number | yes | no | when given | kept | shown on the page; no code uses it |
| `gate` | bool | yes | no | always writes it (`true` or `false`) | kept | shown on the page; no code uses it |

Checks (`cleanStages` on save, `valider` on the page): 1 to 24 stages; known roles only; inputs name existing stages; `loop` needs at
least one `untilConverged` stage; an `adversarial` stage needs an input and comes after it. The page warns that `forEach` with n roles makes
n agents per item. The flow keys are optional: a team without them reads, draws (Start → its stages → End) and saves exactly as before;
the Workflow page draws the stages as a Node-RED-like flow (`packages/kybernos-plugin/team-flow/`, tested by `test-team-flow-model.mjs`).
The run rules for `when`/`until`/`loopBack` reach the team lead through the Agent Teams prompt block (`agent-teams-prompt.mjs`); the
`kyber-topology` skill (outside this repository) does not describe them yet. A file whose stages are in flow style (`- { id: x, … }`) is refused by the Workflow editor: edit it by hand.

### Budget (`budget:`, keys at 2 spaces)

`total` (number), `currency` (string, `EUR` by default), `usdEur` (number, 0.92 by default), `deadline` (date string). A budget with no
numeric `total` reads as no budget. The page shows the money spent, what is left, the days left and `overBudget` (`index.js`, the usage
view of a team). **The budget is not enforced**: no code stops or slows a team that is over it (checked by grep of `budget` and
`overBudget` in `packages/`).

## The model of a new role (`kyber-roles.mjs`)

- A role that names both `provider` and `model` keeps them.
- A role that names neither gets the person's default model: the engine setting `agent-default-model` (`{ provider, model }`), the one
  the model picker starts on (`readCatalog().default`).
- With no default in the profile, the role is written with no `provider` and no `model`. The page shows « provider/model not declared ».
- A role that names only one keeps that one and leaves the other empty. A provider is never paired with a model it did not come with.
- A request with no role at all gets one role `lead` of kind `lead`.
- There is no built-in model (owner, 2026-11-08).

On a cloud computer (`cloudRoles`, `team-pack.mjs`), a role whose provider is not `kybernos` runs on the computer's default model, and
the person is told (`fellBack`).

## Files beside `kyber.yml`

In the team folder `kybers/<id>/`:

| File | What |
|---|---|
| `kyber.yml.bak-<stamp>` | the file before each editor save |
| `skills/<name>/` | the team's own skills (12 listed on the page) |
| other files and folders | shown as the team's documents (14 listed) |
| `memory/`, `sessions/`, hidden files (`.active/`…) | stay on the person's machine; never packed for the cloud computer |

At the root of the kybers folder (one file for every team of that root, keyed by team id):

| File | What |
|---|---|
| `.kyber-ui.json` | `{ "<id>": { name, icon, color, category, hosted, tags, starters, workflows, avatar, avatarAt, members, portraitSheet, coordinator } }`: the display name and look, conversation starters (10 at most), the draft workflows (`cleanWorkflowList`: 12 at most; the entry `main` names the workflow `kyber.yml` holds, the others are drafts nothing runs), the team picture and the portraits, and the role id of the team coordinator chosen on the Team page (absent or unknown: the `kind: lead` role, else the only role, else the chat agent) |
| `.kyber-avatars/` | the pictures, base64 files named `<id>.<ext>.b64` and `<id>-<role>.png.b64` |

The display name of a team is in `.kyber-ui.json`, not in `kyber.yml`.

## What the editor owns and what it keeps

The editor never rewrites the file. It patches lines and checks the result with `parseKyber` before it writes (the `id` must not change;
the mission, budget, skills, each role's provider, model, fallback, thinking levels and prompt must read back as sent; the workflow patch must be a fixed
point). It writes a `.bak-<stamp>` first.

- Owned (replaced, added or removed): `mission`, `budget.total|currency|usdEur|deadline`, `skills`, `topology`, each stage's `roles`, `mode`,
  `inputs`, `maxRounds`, `adversarial`, `when`, `until`, `loopBack`, each role's `provider`, `model`, `prompt`, `fallback`.
- Kept as written: comments, every key the editor does not know (`definitionOfDone`, `memory`, `elucidation`, `maxDepth`, `name`, a stage's
  `cap` and `gate`, a role's `kind`, `tools`, `needs`, other budget keys), and the order of the stages it keeps.
- Never written by any editor: a role's `tools` and `needs`, a stage's `cap` and `gate` after creation.

## The server's copy (`product.kybers`, `product.kyber_agents`)

The server keeps its own kybers (ADR 0011 of the server): `product.kybers` (id `kg` + 12 hex, `name`, `glyph`, `color`, `cat`, `pitch`,
`tags`, `slug`, public fields…) and the crew `product.kyber_agents` (`position`, `role_key`, `name`, `does`, `tools` (20 at most),
`model_route`, `is_manager`), in `src/db/schema/product.ts` and `src/db/schema/kyber-data.ts`.

It goes one way: from the server to a local file. No code of this repository sends a local `kyber.yml` to the server.

| Server field | Local `kyber.yml` (`ymlDuKyber`, catalogue install) | Local `kyber.yml` (`kyberYml`, sync under `cloud-<id>`) |
|---|---|---|
| `slug` / `id` | `id` | `id: cloud-<id>` |
| `name` | `name` | a comment |
| `cat`, `glyph`, `color` | `categorie`, `glyphe`, `couleur` (ignored by the readers) | `cat` as a comment |
| `pitch` | `mission` | `mission` |
| `role_key` | role `id` (the `custom:` prefix removed) | role `id`, and `role:` |
| `does` | role `prompt` | role `prompt` |
| `model_route` | role `route:` (not a provider/model pair; ignored by the readers, listed as « to complete ») | not written |
| `tools` | role `tools` | not written |
| `is_manager`, a role's `name` | not written | not written |
| (none) | no stages (listed as « to complete ») | one stage `equipe`, every role, `mode: once` |

Never on the server: `topology`, `stages`, `budget`, `skills`, `needs`, `fallback`, a role's `provider` and `model`. A team sent to a cloud
computer travels as a pack of files (`team-pack.mjs`), not through these tables.

## Not in the schema

- **Per-role MCP servers.** A role has `tools`, a list of names. There is no key for an MCP server, its address or its credentials.
- **The run rules.** How stages are run is in the `kyber-selection`, `kyber-topology` and `kyber-routing` skills, outside this repository.
- **A budget limit.** `budget` is shown, not enforced. The limits that hold (pause, rules, monthly budget) are the person's, outside this file, which an agent may edit: `kybernos-cloud/agent-limits.mjs`.
- **A team's display name and look, and its chosen coordinator.** They are in `.kyber-ui.json`; a role's `kind: lead` (or `coordinator`) still works when no coordinator is chosen. The coordinator is the role that answers and routes work in Kybernos Connect, never one of the roles it may start.
- **A team for an automation.** An automation names its AI Agent Team in `tasks.json` (`agentTeam`, set by the `team-set` action), not in `kyber.yml`.

## A complete example

Every key below is one a reader in this repository understands. Comments say who uses it.

```yaml
id: market-study                 # folder name; never changed by the editor
specVersion: 1                   # serializeKyber writes 1; nothing branches on it
topology: adversarial            # pool | pipeline | adversarial | mapreduce | loop (Workflow editor)
mission: |                       # owned by the editor; the page shows 600 characters on one line
  Compare three linen suppliers and write a one-page report.
  Done when the report names one supplier and says why.
elucidation: brief               # read and shown, used by nothing
maxDepth: 2                      # read and shown, used by nothing
budget:                          # shown with what was spent; NOT enforced
  total: 20
  currency: EUR
  usdEur: 0.92
  deadline: 2026-12-31
skills:                          # sent with the team to a cloud computer
  - web-research
  - report-writer
roles:
  - id: lead
    kind: lead                   # the team lead (Kaby on a cloud computer)
    provider: kybernos           # a new role gets the person's default model
    model: claude-haiku-5.5
  - id: researcher
    kind: analyst
    provider: kybernos
    model: deepseek-v4.1-flash
    fallback: claude-haiku-5.5   # owned by the editor
    tools: [gmail, notion]       # shown; no code restricts the role to them
    needs: { modality: text, tier: fast }
    prompt: |
      Find three suppliers of washed linen in Europe.
      For each: price per metre, minimum order, delivery time.
  - id: critic
    kind: reviewer
    provider: kybernos
    model: claude-haiku-5.5
    prompt: Find what is wrong or missing in the research.
  - id: writer
    kind: writer
    provider: kybernos
    model: claude-haiku-5.5
    prompt: Write the one-page report from the research and the critique.
stages:
  - id: research
    roles: [researcher]
    mode: once
    cap: 3                       # read and shown, used by nothing
    gate: false                  # written by serializeKyber, used by nothing
  - id: critique
    roles: [critic]
    mode: once
    inputs: [research]
    adversarial: true            # refutes its first input; must come after it
  - id: report
    roles: [writer]
    mode: untilConverged
    maxRounds: 2                 # required with untilConverged; parseKyber does not read it
    inputs: [research, critique]
```

`serializeKyber` would write the same file without `elucidation`, `maxDepth`, `budget`, `fallback`, `tools`, `needs`, `adversarial` and
`maxRounds` (it does not know them), and with `gate: false` on every stage.
