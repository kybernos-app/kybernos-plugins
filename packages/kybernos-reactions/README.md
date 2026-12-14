# kybernos-reactions

Emoji reactions and replies in the chat, as in a messaging app.

- **React**: under each answer of the agent, the React button opens the full emoji picker (search in French or English words, recent,
  categories, the whole Unicode list). Reactions show in a single WhatsApp-style capsule (distinct emojis + total, hidden when empty)
  under the answer on the left. Clicking an emoji toggles it.
- **A reaction is an answer**: the agent receives one short queued message, « The person reacted 🇫🇷 (drapeau : France) to your message:
  « … » », and reads it as the person's answer to that message. No emoji has a meaning fixed in code. In the chat, that message is drawn as one
  small line (« 🇫🇷 Reaction to « … » »), not a bubble.
- **The agent reacts too**: tool `react` (`emoji`, optional `quote` of the person's words). Reactions show in the same WhatsApp-style capsule
  straddling the bottom-left edge of the person's bubble (hidden when empty).
- **Reply & quote blocks**: the row's Reply button (kybernos-plugin's former Cite) puts the answer in the message box as a quote (`> …`).
  Sent messages that start with a quote render an embedded WhatsApp-style quote block at the top of the bubble (`kb-quote` rule on
  `conversation.user.text.node`), and assistant replies starting with a quote of an earlier message render the same block: tinted card,
  3 px coloured left bar (blue for Kaby, green for You), author name and one-line truncated excerpt. Clicking scrolls to and highlights the
  original message. The agent is told, in one sentence of context, to answer a specific earlier message by starting with a quote line of it.
- **The row, tidied** (computer only, CSS plus one « … » entry): React, Reply, Copy, Read aloud and the person's actions; the rating as one star
  that opens the five on hover; « Add an action » and « Branch » in « … »; the time last and quieter. Nothing is removed: « … » clicks the
  engine's and kybernos-slash's own buttons. The phone's tap row keeps its own layout.

Where: in a chat, under each answer. Stored: `$DSH_HOME/kybernos/kybernos-reactions/reactions.json` (emoji, author, message id, a short excerpt;
300 per chat at most). Slots: `conversation.chat.assistant-actions`, `conversation.chat.user-actions`, `conversation.user.text.node`. No engine patch.

The emoji names come from Emojibase (French data, MIT), reduced to `emojis.json` (emoji, group, name, keywords).

Kybernos Connect (WhatsApp, Telegram) uses the same sentence (`compose` in `reactions.mjs`), so a reaction means the same thing on every channel.
