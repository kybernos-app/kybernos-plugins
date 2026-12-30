# Tool profiles

`packages/kybernos-plugin/tool-profiles.mjs` restricts each agent's model-facing tool set
at session start through the native per-agent `tools.restrict({ allow })` seam. The
choice happens once, at creation or on the first human message; the prompt note
(`[KYBERNOS TOOL PROFILE]`) is byte-identical for the whole session. Plugin pages,
routes and scheduled jobs are never switched off.

## Profiles

| Profile | Selection | Tools |
| --- | --- | --- |
| `code` | `auto` (code workspace or two code signals) | `CORE_TOOLS` + code/LSP/planning tools |
| `office` | `auto` (two office signals, or one when no code signal) | `CORE_TOOLS` + office, memory, making, mailbox/CRM tools |
| `automation` | `auto` (automation signals) | `CORE_TOOLS` + automation, mailbox/CRM, lookup and memory tools |
| `lean` | opt-in only: `KYBERNOS_TOOL_PROFILES=lean` | its own complete allowlist `LEAN_TOOLS`, NOT `CORE_TOOLS` |
| `full` | fallback when uncertain, or `KYBERNOS_TOOL_PROFILES=full` / `off` | no restriction |

`auto` is the default; `code`, `office`, `automation` and `full` keep their existing
behavior. `profileFor()` never returns `lean`.

## Lean (opt-in)

`lean` is a minimal allowlist for dev, test and fix sessions: file read/write/edit/patch,
glob/grep, bash, jobs, `ask_user_question`, `present`, `skill`, `subagent`,
`send_message`, `list_agents`, `working_directory`, terminals, `web_search`/`web_fetch`,
`session_search`, `mcp__lsp__load_tools`, repomap, Goal/Timeline controls,
`subagent_fork` and `list_subagent_models`.

It explicitly excludes computer use (`cua`, `computer_*`, cloud screen tools), Vault
API tools, HubSpot, business cards/widgets/apps (`show_business_view`, `make_widget`,
`make_app`), phone tools, connections, `workspace_device`, Android USB tools and the
office/memory/mailbox/CRM sets. Named automation tools (`NAMED_TOOLS`) are still kept
when the message names them; computer-use screen tools are never re-added to `lean`.

Safety is shared with the other restricted profiles: names absent from the registry
are ignored, a filter keeping fewer than five tools falls back to `full`, the global
leak guard is unchanged, worker policy allow/deny composes in the same pass (deny wins),
explicit capability commands remain turn-bound and reversible, and a resumed session
replays its recorded profile and explicit changes without later widening.

Measured in `test-tool-profiles.mjs`:

- `LIVE_TOOL_UNIVERSE` (81 names): `lean` keeps 29 tools, `code` keeps 37.
- Real 59-tool coding header (83,230 schema chars): without a worker policy, `lean`
  keeps 33 tools / 28,371 schema chars versus `code` 58 tools / 81,788 chars, a
  65.3% schema reduction (`cua` alone is 19,477 chars).

Run `node packages/kybernos-plugin/test-tool-profiles.mjs` to verify the profile
matrix, mount, resume, worker policy and measurements.
