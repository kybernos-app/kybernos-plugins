# Shared truth — Kybernos Connect (from the four READMEs, read only)

Every claim on the page and in the FAQ must come from a line below. If a claim is not here and not in a README, it is not written.

## What it is

1. Kaby is the person's own assistant: a real chat on this machine, with the account's memory, opened from the menu row "Kaby" — kyber:3
2. One assistant, one memory, one conversation in two places: this machine, and its cloud computer on Telegram — kyber:10
3. "Kaby Connect" is the Settings section tagged "Always asks first", with two blocks: Messaging apps, then Kaby's computer — kyber:45
4. A messaging app never controls the computer: Kaby asks for the person's OK first — kyber:46
5. Linked messaging apps share one conversation and one memory — kyber:46
6. Kaby answers in a linked messaging app even with this computer off — kyber:46

## The channels

7. Telegram has a switch; turning it on asks for a code, never when the page opens — kyber:47
8. Pairing is a QR code and three steps, or a link that opens Telegram; the code lives 5 minutes — kyber:49-50,65
9. On a bot the person already used, the link only opens the chat: they must still press Start (or Restart) — kyber:65
10. WhatsApp carries a Beta chip: one number Kybernos owns, linked to the server by a separate service — kyber:52
11. Once connected, WhatsApp says who is linked and that Kaby answers within 24 hours of the person's message (WhatsApp's own rule) — kyber:56
12. WeChat and iMessage are "Soon" (iMessage "Mac only"), switch off and greyed — kyber:57
13. Turning a connected app off asks the person before it disconnects — kyber:47,56
14. With no account and no server, this computer still answers the person's own Telegram bots and WhatsApp numbers — kyber:59

## What it refuses

15. Kaby's chat runs in "workspace-write" mode: the app asks in its own card before a command that leaves its folder or a tool that changes something — kyber:19
16. A messaging app never drives the computer on its own (see 4) — kyber:46

## The apps

17. Connecting an app is done once, in the web app or in DSH, through the server's own Composio project — not a key typed on the machine — cloud:501
18. Once connected, every agent of the person can use that app — cloud:502
19. The connectable apps come from the server's public catalogue, open signed in or not — cloud:510
20. Gmail and GitHub are the two apps the package names as examples — cloud:501
21. Connecting redirects: the server answers a link the page opens in a new tab, on the server's own page — cloud:513
22. A key given for an app is sent in that one call and never kept, logged or answered back — cloud:513
23. A connection is pending, active, failed, expired or disabled; the page polls it every 5 s while pending — cloud:509,512
24. The plan sets how many apps may be connected (the answer carries limit, count, entitled) — cloud:509
25. When the plan does not include connecting apps, the page offers the plans instead of a limit to reach — cloud:518
26. An add is never sent twice: "upstream_unavailable" means list before trying again — cloud:519
27. Agents get three tools: what is connected, an app's actions, and running one action with the person's own account — cloud:523-525
28. Running an action acts for real and is not retried — cloud:528
29. A read passes without asking only on a clear read-only answer; a send, a delete, a phone message and every strict turn still ask — cloud:539-540

## Messages between chats

30. One chat can send a message or an instruction to another running or recent session, to a new one, or to itself — session-msg:3
31. A message is information, nothing is started; an instruction asks the other session to act with its own permissions, then answer briefly — session-msg:14,47-48
32. The agent prepares the text and the destination; nothing leaves without the person's click, with the full text in front of them — session-msg:15,67
33. An instruction gives no right the target does not already have; a full-access target is flagged in orange — session-msg:51
34. Refused: unknown target, subagent, blank or archived chat, a message forwarded again, over 30 a minute, over 8 000 characters, any attachment or path — session-msg:62-65
35. No tunnel, no open port, no public URL: the messaging bridge connects outbound to Telegram — messaging:10
36. A received message starts one session per conversation, resumed at every message — messaging:5-6
37. The Telegram token is never copied: it stays in the existing .env, read in memory only — messaging:60
38. The messaging bridge is not a Kybernos Cloud channel: the cloud routes no message — messaging:184

## Unsure — do not claim

- A date for WeChat or iMessage: both read only "Soon" (kyber:57).
- That the Beta WhatsApp number works for every account: it is one number Kybernos owns (kyber:52).
- That a session message was answered: "answered" is a heuristic, the answer stays in the target chat (session-msg:54-57).
- That connection limits or the catalogue are the same on every plan: the numbers come from the server (cloud:509,518).
- A price, a plan name, a trial length, a country: nowhere in these four files.

## Imposed French vocabulary (both deliverables)

- **Kybernos Connect** — the product name, never translated, never "Connect" alone.
- **Kaby** — the assistant's name, never "l'IA" or "le bot".
- **canaux** — Telegram, WhatsApp, WeChat, iMessage.
- **applications connectées** — Gmail, GitHub, the rest of the catalogue.
- **« il demande avant d'agir »** — the one promise repeated everywhere it applies.
- Say "selon votre offre" instead of any number when a limit is involved.
