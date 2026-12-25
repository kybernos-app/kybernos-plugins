# kybernos-team-chat

A « Team chat » tab in the chat's right-hand panel: the agents of a team talk to each other while they work, like colleagues on a messaging app. The person reads and does not write there; to step in, they write to Kaby in the chat.

It is a view of the chat that is already running, not a second harness: no agent, model call or copy of the conversation is added. Off by default (Suite, beta).

## What the person sees

- Short messages, with the name, the job and the time. `> words` on the first line is drawn as a reply; `team_react` puts an emoji under a message.
- Documents that matter (`📎 path`): documents, pictures, films and sounds inside the chat's folder. Source code, settings and anything outside the folder are never shown.
- ☕ lines: the break room (`team_break`), about anything but the job.
- « In short »: the first paragraph of Kaby's last answer.
- Faces: a member of an installed Agent Team (`<team>-<role>`) has the name and the portrait of AI Agents, through `kybernos.agentTeams`.`member()`; Kaby has the ones the person chose; anyone else gets one of the characters the core draws, then its initial.

## How it works

| File | Role |
|---|---|
| `messages.mjs` | Reads the session logs of the chat and of its agents (only the frames added since the last look) and returns `{ agents, items, recap }`. |
| `manners.mjs` | The text at the end of the system prompt of every agent of a chat in Team mode, and the checks of the gate. |
| `break.mjs` | `team_break`: one subject by job, two lines by person. An agent about to wait is invited there once or twice. |
| `react.mjs` | `team_react`: wakes nobody. |
| `index.js` | The prompt section, the tools (given to the agents of a chat in Team mode only, with the engine's `wait_agent`, which the core's tool profiles hide from « office » and « code » chats), the gate (`tools/pre-execute`) and `GET /kybernos-team-chat/messages?chat=<id>` behind DSH's signed session. |

The gate sends a call back to its author, with the reason, when a message is too long (32 words) or written as a report, when the lead's brief opens with a paragraph, or when messages come in a burst. Twice in a row at most, then the call passes: manners never block the work. A member of an installed Agent Team keeps its own brief and persona: only the first line of its brief is judged. The length of a brief never is.

`config: { manners: false }` on the `kybernos-team-chat` row keeps the tab and leaves the agents' tone alone.

## Limits

- Needs Team mode in the chat (off by default in DSH): the switch at the top of the tab turns it on, because the engine’s own switch lives in the model menu that Kybernos replaces. Played with DSH 0.3.0-rc.3 and 0.4.0-alpha.1. On an engine without these services the tab still opens and the agents keep their usual tone.
- The shared task board (`team_task_*`) stays hidden from « office » and « code » chats by the same profiles; the agents then hand work over by message.
- The humour depends on the model.
- Every message between agents already exists without this module, but reactions, breaks and refused calls are extra model steps, so a job costs a little more.

Tests: `node test-host.mjs && node test-client.mjs`.
