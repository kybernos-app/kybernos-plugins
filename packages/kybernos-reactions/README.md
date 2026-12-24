# kybernos-reactions

Emoji reactions and replies in the chat, as in a messaging app.

- **React**: under each answer of the agent, the React button opens the full emoji picker (search in French or English words, recent,
  categories, the whole Unicode list). Reactions show in a single WhatsApp-style capsule (distinct emojis + total, hidden when empty)
  under the answer on the left. Clicking an emoji toggles it.
- **A reaction is an answer**: the agent receives one short queued message, « The person reacted 🇫🇷 (drapeau : France) to your message:
  « … » », and reads it as the person's answer to that message. No emoji has a meaning fixed in code. In the chat and in the composer's
  queue dock, that internal message stays silent (hidden) so the emoji capsule on the target message is the only visible trace.
- **The agent reacts too**: tool `react` (`emoji`, optional `quote` of the person's words). Reactions show in the same WhatsApp-style capsule
  straddling the bottom-left edge of the person's bubble (hidden when empty).
- **Reply & quote blocks**: clicking Reply (kybernos-plugin's former Cite) opens a compact **« Replying to … »** banner above the composer
  (`conversation.input.dock`, 1-line truncated quote, × button and Escape to cancel) and keeps the text box clean instead of dumping raw
  `> …` Markdown into it; on send (Enter or Send click), the `> …` context prefix is re-attached synchronously so DSH and the model keep full
  quote context. Sent user messages (both `kb-quote` on `conversation.user.text.node` and DSH's native `[data-quote-preview]`) and assistant
  replies starting with a quote of an earlier message render the same embedded WhatsApp-style quote card at the head of the bubble/reply on
  its own line: tinted 10 px card, 3 px coloured left bar (blue for Kaby, green for You), author name and one-line truncated excerpt, with the
  reply text below. Clicking scrolls to and highlights the original message. The agent is told, in one sentence of context, to answer a
  specific earlier message by starting with a quote line of it.
- **The row, tidied** (computer only, CSS plus one « … » entry): React, Reply, Copy, Read aloud and the person's actions; the rating as one star
  that opens the five on hover; « Add an action » and « Branch » in « … »; the time last and quieter. Nothing is removed: « … » clicks the
  engine's and kybernos-slash's own buttons. The phone's tap row keeps its own layout.
- **Team discussion**: a final fenced Markdown block with language `kaby-team`, one `Name: short status` line per reported contribution,
  renders as a collapsed native `<details>` labelled « Rapporté » / "Reported" with a non-verified note, in place of the raw code block.
  It uses the `conversation.chat.markdown.fence` slot (language-keyed HOC layer); while streaming or when a line is malformed, the engine's
  plain code block stays visible. Text is rendered as React text nodes only, never as HTML.

Where: in a chat, under each answer and above the composer when replying. Stored: `$DSH_HOME/kybernos/kybernos-reactions/reactions.json`
(emoji, author, message id, a short excerpt; 300 per chat at most). Slots: `conversation.chat.assistant-actions`,
`conversation.chat.user-actions`, `conversation.input.dock`, `conversation.user.text.node`, `conversation.chat.markdown.fence`. No engine patch.

The emoji names come from Emojibase (French data, MIT), reduced to `emojis.json` (emoji, group, name, keywords).

Kybernos Connect (WhatsApp, Telegram) uses the same sentence (`compose` in `reactions.mjs`), so a reaction means the same thing on every channel.
