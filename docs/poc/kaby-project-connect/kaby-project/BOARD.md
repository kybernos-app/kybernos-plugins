# Board — Kybernos Connect (poc-projet)

**State: delivered.** Both files are final; `.kaby-project/shots/` holds the verification captures.

## swarm / facts — done

- **Owns**: nothing (read-only).
- **Found**: 39 client-level facts with README line numbers in `.kaby-project/facts.md`; 5 things not to claim; imposed French vocabulary.

## build-page — done

- **Owns**: `<project folder>/connect.html`
- **Doing**: finished, after one reassignment and one correction pass.
- **Found**: the first thread (Claude Code, unattended) could not write outside its working folder; reassigned to `page-writer`. Fresh review then found a dead closing CTA (`#inscription`), an absolute promise the source contradicts, "agents/assistants" drift, unglossed "clé/secret", and a wrong pairing fallback — all six fixed by the owner.
- **Needs**: nothing. The closing CTA points to `https://kybernos.app` (measured HTTP 200); the HTML comment beside it says where the real sign-up URL goes.

## write-faq — done

- **Owns**: `<project folder>/faq.md`
- **Doing**: finished, after two correction passes (unsourced setup duration and cloud wake-up; then the send/delete/phone claim, the "full text" rule, "clé/secret", the pairing fallback, and "Trois cas" against four channels).
- **Found**: 8 questions, 72-85 words each, no forbidden jargon.
- **Needs**: nothing.

## Shared truth (kept by both files)

- **Kybernos Connect** (product), **Kaby** (the assistant), **canaux** (Telegram, WhatsApp Beta, WeChat/iMessage later), **applications connectées** (Gmail, GitHub, catalogue).
- The promise: **il demande avant d'agir** — a channel never drives the computer; what sends, deletes or phones always asks; only actions the service declares without effect pass unquestioned.
- No price, plan name, date, trial or country anywhere.
