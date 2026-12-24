# Auto Mode, as a person who is not a developer (J10-15)

The model picker, Auto Mode and « Why this model », walked from end to end on a computer and on a phone, the way a person who
never read the code uses them. Each step says what the person does, what they must see, and the ergonomic rule it is held to.
The script covers the original journey. Run the additional S4a–S4e subscription checks manually, as described below.

```bash
source scripts/sandbox/env.sh && SHOTS=<folder> node scripts/check-auto-mode-usability-live.mjs
```

```bash
source scripts/sandbox/env.sh && MOBILE=1 W=390 H=780 SHOTS=<folder> node scripts/check-auto-mode-usability-live.mjs
```

Sandbox only, started with a placeholder key so the models are connected and nothing can be paid:
`KB_SANDBOX_TTL=0 DEEPINFRA_API_KEY=test-not-a-real-key ./scripts/sandbox/start.sh`. The script puts the routing settings back.

## The rules every step is held to

- **In view**: what the step needs can be reached without a hidden scroll; nothing it needs is covered by a sticky bar.
- **Words**: each control says what it does in plain words; no title in capitals.
- **Feedback**: each tap changes something the person can see (a pressed chip, a grey badge, a count, a sentence).
- **Nothing closes by itself**: the picker closes only on « Use Auto Mode », on a choice, on × or outside it, and a demo closes it only
  once its chat has opened.
- **Phone**: every target a finger needs is at least 44 px (a ::after that widens what the finger hits counts).

## The steps

| Step | The person | Must see | Rule |
| --- | --- | --- | --- |
| S1 | Opens the model picker from the message box | The picker, all of it inside the window | In view; the model button ≥ 44 px on a phone |
| S2 | Reads the Auto Mode row and taps it | « Auto Mode » · « Kaby chooses for the chat and its tasks », in full on a phone; the check mark; section titles as words, not capitals | Words; feedback |
| S3 | Taps a filter chip (Free, On my machines, No data kept · ZDR, Hosted in Europe), then again | The chip pressed, the « N in Auto Mode » count following, the chip released | Feedback; chips ≥ 44 px on a phone |
| S4 | Takes the A badge off one model, then puts it back | The badge grey, one model fewer in the count, no error, the picker still open; then back as it was | Feedback; nothing closes; badge ≥ 44 px |
| S5 | Looks at the stars of the favourites | ★ alone when there is no level or the level is off, « ★ High » when there is one, never « ★ Off » | Words; star ≥ 44 px |
| S6 | Opens « Auto Mode settings » | « Use Auto Mode » reachable at once (sticky at the bottom); the sentence counts the same models as the list | In view; button ≥ 44 px |
| S7 | Taps « Better », then has a point of their own (set on the AI Routing page) | « Better » lit and « leans to better »; with their own point no preset is lit and the sentence names what leads (« better and cheaper ») | Feedback; one truth |
| S8 | Reads the decision model and its ⓘ | The menu, and the ⓘ that says it reads each message first, the pane still open | Words; nothing closes |
| S9 | Scrolls to « From memory » | « Open Memory » and « ▶ Watch Auto Mode in a chat » reachable, not under the sticky button | In view |
| S10 | Taps « Use Auto Mode » | The picker closes because they asked; open again, Auto Mode is the choice | Feedback |
| S11 | Sends a real question, then opens « Why this model » | The question; Kaby reads it (Field, Level, Answer, Private data) and who read it; the AI Routing chart (dots, the bar, the pick and its label); « My list · N of M »; the candidates above the bar with « Picked »; « Kaby picks » with the cost of this question and its prices; « Details » opens what Kaby read; on a phone the pane takes the screen | Words; × ≥ 44 px |
| S12 | Watches the demo « Coding, then a simple question » | A new chat marked demo; « Why » on Q3 of 3 with the return to model 1 for its warm cache; ‹ goes to Q2, the small model, no cache | Nothing closes before the chat opened; ‹ › ≥ 44 px |
| S13 | Watches the demo « Patient file with a #privacy rule » | Private data: yes, and the #privacy note named | Words |
| S14 | Watches the demo of a team's #routing recipe | The recipe named as the reason | Words |

## S4 regression checks: subscription models (manual, sandbox only)

Start with Auto Mode off, a fixture chat model, and a disposable Claude Subscription adapter advertising `claude-opus-5-6` without an API provider entry. Keep another model available. Do not send a prompt or sign in. Record the initial model, Auto Mode setting and allowed list.

| Case | Action | Expected result |
| --- | --- | --- |
| S4a — discovery | Open the picker, draft “My model, tasks in Auto”, filter Claude Subscription and search `opus`. | One Opus 5.6 row with an enabled A. The seat response contains `claude-local/claude-opus-5-6` exactly once, not as an on-device model. |
| S4b — reversible draft | Toggle A twice, then change it again and cancel. Reopen the picker. | The pressed state and count follow each click. Cancel preserves the saved list, chat model and Auto Mode setting. No subagent permission changes. |
| S4c — phone | At 390 × 844 in dark mode, leave the Cloud sign-in notice visible, search `opus`, scroll the results and tap A twice without forcing clicks. | The model name and badge are reachable together. Neither the sticky heading nor Details or Confirm intercepts a tap. |
| S4d — withdrawal | Disable the fixture adapter and reopen after catalog refresh. | The route disappears from eligible models. Other connected models remain usable. A stale row cannot offer an enabled A. |
| S4e — provider isolation | Repeat discovery with an enabled Antigravity Subscription fixture and a failing Claude catalog. | Only the advertised `agy-local` model remains eligible from those two subscriptions. No fallback to a similarly named API model. |

Record each result separately. The catalog checks in `node packages/kybernos-auto/test-modeles.mjs` do not prove mobile hit testing, real sign-in or successful inference.

## What the first play found (2026-12-18), all fixed and played again

- S6: « Use Auto Mode » was below the fold of the pane (877 px of content in 555 px); now a sticky foot.
- S8, S9: a link scrolled into view landed under that sticky foot, so a tap hit « Use Auto Mode » instead; the pane keeps a bottom margin
  for scrolling into view now.
- S4: taking the A off one model of « every model » (598) was refused, because the list became a typed list of 597 over the 200 limit;
  every-model scope now keeps a list of models left out instead.
- S6: « 598 in Auto Mode » against « picks among 569 »: the count included models Auto Mode cannot use; both count the same now.
- S7: « Better » was lit for a point that was only near it; a preset is lit on an exact match only.
- S11: the first chats after the app started had no model to route among for about ten seconds (an empty list kept 15 s); the routing
  now asks again while the app starts.
- S11 (chart): « bar for this request » was written under the pick's label; it moves aside now.
- Phone: the model button (36 px, but its ::after makes 44), the chips (32), the A badge (28), the star (32) and the picker's main
  buttons (42) were under 44 px; the Auto Mode row's sentence and the count line were cut; « Details » stayed open from one pane to the next.

## Not covered by the script

- The warm-cache marker of the chart and the « with its warm cache, X is now the cheapest » sentence need a provider's real usage (the
  sandbox key is a placeholder): they are checked by the unit tests of `packages/kybernos-auto/test-client.mjs`.
- A real touch drag on the triangle (the script sets the point through the AI Routing settings).
- The routing of tasks (subagents, team members) is in `scripts/check-auto-live.mjs` and the team journeys.
- What Auto Mode picks with real models, its cost, and a supplier's failure: seven cases in `auto-mode-routing.md`, played by hand.
