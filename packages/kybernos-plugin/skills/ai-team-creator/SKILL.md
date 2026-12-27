---
name: ai-team-creator
description: Interviews the person, then creates a working Agent Team (a kyber) with its name, mission, roles and their instructions, through the tool kybernos_create_team, so it appears on the Agent Teams page. A one-role team is a real team. Use when the person asks to create an AI Team, an Agent Team, a crew of agents, an assistant that runs a job for them, or the spokesperson that answers their clients.
whenToUse: The person asks to create an AI Team, an Agent Team, a new team, a crew of agents or an assistant for a job (« help me create an AI Agent Team »), or Kaby decides that a job the person describes needs a team of its own. Ask the interview questions before creating anything.
---

# Creating an Agent Team

An Agent Team is a **crew of agents that runs a mission**: a real object the Agent
Teams page lists and the person can open, edit and run, not a persona in this chat.
Creating one is an interview, a proposal the person approves, then one tool call.
Never create a team before the interview: a team built from a one-line guess is a
team nobody asked for.

## 1. Interview first

Ask these in plain words, in ONE message, and wait for the answers:

1. **What is the job?** The outcome the team must produce, not the tools it uses.
   Ask for the *done* condition: « the pipeline reaches 180 k€ » beats « do sales ».
2. **One member, or several?** Say it in those words: a one-member team is a real
   Agent Team and the person must hear that option. Then take the roles in their
   words; if they do not know, propose two or three and let them cut. Every role
   owns a distinct part of the mission: a role added to look like a crew buys nothing.
3. **What does « done » look like?** One sentence the team can be checked against.
4. **Any hard constraint?** A deadline, a language, a model they want.

If the person already gave the job in one sentence (the « New agent » box of the AI Agents
page does), do not ask it again: ask only what is missing, two questions at most, or go
straight to the proposal.

Do not ask about providers or models. A role with none runs on the model the person
chose in Kybernos; name one only when the person asked for it.

## 2. Propose, then wait for a yes

Show a short block the person can correct:

```
Name:      Client Onboarding Team
Category:  Operations
Tags:      onboarding
Mission:   Take a signed client from contract to first value in 14 days and
           report the blockers that would delay it.
Roles:
  - lead     (lead)    owns the plan and the deadline
  - research (doer)    gathers what the client already has
  - checker  (checker) challenges the plan before it is sent
```

This is a three-role EXAMPLE, not a target: show as many roles as the mission
splits into. A one-member team shows one line under `Roles:`; never pad it.

Create nothing until the person says yes or gives corrections.

## 3. Create it

Call the tool `kybernos_create_team` once, with:

- `name`: the approved name (60 characters at most);
- `mission`: the approved mission, with its done condition;
- `roles`: one object per role, `{ "id": "lead", "role": "lead", "prompt": "…" }`.
  `id` is short and kebab-case. A `prompt` is two or three dense sentences: what
  the agent is, what it produces, what it refuses. Add `provider` and `model` only
  when the person named them;
- `category` and `tags`, when the proposal had them.

The tool uses the same rules as the « New team » screen: it picks a free id, writes
the team into the person's own folder and answers `{ ok, id }` or `{ ok: false, error }`.
Do not write a `kyber.yml` yourself and do not call `/kybernos/create` (the page's own
route refuses anything but the page).

If the tool is not available, or answers an error, say so in one sentence with the
error, and tell the person they can create the team from the Agent Teams page with
« New team ». Never say a team exists when the tool did not answer `ok: true`.

## 4. Hand over

Tell the person, in two or three lines: the team's name, its roles, that it runs on
their chosen model unless they named one, and that it is on the Agent Teams page,
where they can rename it, change its icon and edit each role.

When the answer of the tool says the team is paused, say so: they start it on that page,
after reading it. You cannot start it, and you never say that it is at work.
