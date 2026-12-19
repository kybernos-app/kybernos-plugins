# Private data: protected by default

Owner's decision, 2026-12-19: a person will not think of writing `#privacy` each time, so a message that holds somebody's private data is protected with no
note, while « Private data » (Settings › AI Routing, on by default) is on.

**What happens.** Each message the person wrote is read on this computer before anything leaves it. When it holds private data, the call only goes to this
computer, « My GPU » or a provider that keeps nothing (ZDR). Auto Mode picks among those and never shows the message to a cloud decision model. A model
picked by hand, a task, a subagent, a title or a summary is held the same way (`gardeMemoire`, on `llm/stream`, in `packages/kybernos-auto/chat.mjs`): nothing
is sent and the chat says what was seen and which models fit. A later turn still carries the message, so it is held too. A `#privacy` note only makes this
stricter. With the switch off, only the notes apply.

**What is seen** (`packages/kybernos-auto/detection-privee.mjs`, tested by `test-private-data.mjs`):

- by itself: a valid IBAN, a valid card number, a social security number, a phone number, a postal address, a birth date, a password with its value, a
  word of the private list;
- only beside a sign of a person (« my father », « Mrs Example », a first and a last name, « 54-year-old patient », « I have… »): an illness, a payslip
  or a salary, an ID, tax or medical paper.

**With `d1:3b` installed** (`local-reader.mjs`, 2026-12-19), Auto Mode also asks that model of this computer whether the message reveals a fact about a named
person (health, money, justice, dismissal, a secret). A yes narrows what Auto Mode may pick, like the words above. It does not hold a model picked by hand:
that check runs on every call and stays with the words alone.

**What is not seen.** A name alone, a name without capitals beside an illness (« marie durand a un cancer »), an e-mail address, an illness that is not in
the list, the content of a file or of a tool's result, languages other than French and English.

**Known false alarms.** A public figure or a character and an illness (« Steve Jobs died of cancer »), a figure of speech (« my son is allergic to
maths »), a subject explained to somebody (« explain how insulin works to my daughter »), an address that is nobody's home (« a table at 221 Baker Street »).
Measured on 40 everyday messages written after the rules were set: 2 wrongly seen (2026-12-19).

## The second layer: masking (`kybernos-pii`, off by default)

The rule above decides **whether** a message may leave. `packages/kybernos-pii` changes **what** leaves, for the messages that may: names, e-mails, phones,
addresses, account numbers and keys become tags, and the answer gets the real values back. It is added to the rule and never replaces it: a masked call
carries the real one (`Symbol.for('kybernos.pii.original')`), and the hold reads that one, whichever plugin is outside (`test-private-data.mjs` tries both
orders). Names are read by a small model of « Local models », the contacts of the business base or the CRM are known without it, and the person sees what left hidden
beside the time of their message. A picture the person attaches is read on this computer and leaves with black boxes on what is private. See [`packages/kybernos-pii/README.md`](../../packages/kybernos-pii/README.md).
