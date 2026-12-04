# Vault and payments — maquette of lot 3

What the owner will see, drawn before it is built (`docs/dev/vault-and-payments-target.md`, sections 6, 8 and 10). Text only: no image, no font, no network call, no storage; fake data. Colours come from `tokens.css`
(the 13 aliases of the product, same as the gate maquette); controls are copies of the rules of `packages/kybernos-plugin/client.js`.

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory docs/dev/vault-and-payments/maquette-lot3
# then http://127.0.0.1:8765/index.html?scene=vault&state=default&lang=fr&theme=dark
```

Scenes (`scene=`) and states (`state=`): `vault` (default, keyfile, locked, empty, reveal, add-login, add-card, import) · `signin` (pending, approved, refused, held, mismatch, uncertain, save) · `pay` (ready, amount, unreadable, expired, submitted, uncertain, telegram). French and English (`lang=`), light and dark (`theme=dark`), checked at 375 px.

## What this asks the owner to decide

1. **The Vault page is a Settings page** with one honest banner on top about where the key lives (Keychain: « protected »; a file: « limited protection, not against a program running as you »; passphrase: locked/unlock).
2. **The sign-in card** says site, account, task and duration (« this task, this site only »), with a third way out: « I'll sign in myself ». A scheduled task never signs in alone: it is « held ».
3. **A site that is not the saved one is refused by the vault, with no question**, and says so in words (`mismatch`).
4. **An interrupted sign-in or payment is « uncertain »** and is never sent again by itself; the owner checks first.
5. **The payment panel is beside the chat**, the security code is typed there (never saved, never seen by the assistant), `Sent` is not `paid`, a changed amount or an unreadable total means « nothing was paid », a new message in the conversation replaces the request.
6. **Telegram and WhatsApp only point to the app**: no approval, no code through a messaging app.
7. **Reveal asks for the Mac's own confirmation (or Touch ID) and is logged**; the CSV import ends by telling the owner to delete the file.

## Not drawn on purpose

Windows wording, transfer between machines (lot 6), the model checker, one-use virtual cards; the page for the recovery kit is only a button.
