# The vault: how it protects your secrets

Settings › Vault keeps your logins, API keys, secret notes and cards on the computer that runs Kybernos, sealed, so that the assistant can use them without ever reading them.
This page says what the code does today, including its limits. It is the document the « Read the detailed documentation » link of the page opens (the same five parts).

## 1. Encryption

- Every secret value is sealed with **AES-256-GCM** under a random 12-byte nonce before anything is written to disk.
- The seal is bound to its **purpose and to the id of its record**. A sealed value copied onto another record, or opened for another purpose, fails to open.
- What is sealed: the password, the API key or secret value, the card number, and the other private fields of an item (user name, card holder, expiry, note, the 2FA key).
- What is **not** sealed, because the list needs it to draw itself: the title, the kind, the allowed sites, a short masked hint, the dates. A summary never holds a value.
- A wrong or missing key stops the vault and writes nothing: the file stays exactly as it was.
- **The card security code (CVV/CVC) is never stored.** The page has no field for it and the store refuses it whatever the field is called. You type it for each payment.

## 2. Where the key is

The key is held by **Hands**, a separate process. The Kybernos host never holds it: it asks Hands for an operation and gets an answer.

| Key store | Where the key lives | What it protects against |
|---|---|---|
| File (the default) | a file in the vault folder, readable by you only (mode 0600) | another user of the computer, a stolen disk copy of the folder alone. **Not** a program that runs as you |
| Passphrase | nowhere on disk: derived with scrypt from the phrase you type, kept in Hands' memory while unlocked | a stolen disk, a program that runs as you while the vault is locked. You unlock it from the page; **Lock** forgets the key |
| macOS Keychain | the Keychain, through a small native helper | the same as the file, plus the system's own rules for the Keychain |
| Environment | in the environment of the process (hosted setups) | what the host's own setup gives |

The page shows which one is in use. With the file key it says « Limited protection »: be honest with yourself that a program running as you could read that file.

The vault folder is `kybernos/vault/` inside the DSH home folder: `vault.json` (sealed items), `key` (the file key store), `activity.jsonl`, `uses.jsonl`, and `icons/` where site icons are kept.
There is **no copy of the vault or of its key on any Kybernos server.**

## 3. What the assistant sees

- The assistant reaches the vault only through Hands' `agent` channel: **summaries** (title, kind, allowed site, masked hint) and text with known secret values hidden. It has no operation that returns a secret.
- A tool that needs a secret (typing a password into a page, a request that carries an API key) asks Hands to use it; the value goes from Hands to the action and is hidden in what comes back to the model.
- Every use is written to the activity log: what, for which task, and never the value. You see it in the page under **Activity**.
- A login is **bound to its sites** (protocol, host and port, never a path): it is only offered to those, not to a look-alike address.
- The routes of this page are for **you**, not the assistant: they require the same origin and your signed Kybernos session. Through the phone tunnel, only reading is allowed; changing the vault is done on the computer.

### Showing and copying a secret

- The eye and the copy button ask first: « Confirm it is you ». This is **not Touch ID and not your Mac password**: only your Kybernos session is checked, for now. The confirmation exists so that a click is deliberate, and the action is written to the activity log.
- A shown secret is in the page for **10 seconds**, then removed (also when you leave the item or the page).
- A copied secret stays on the clipboard for **30 seconds**, then the page empties it (where the browser does not allow reading the clipboard, it is emptied anyway).
- Secrets are never in a URL, a log line, an error message or the activity file.

## 4. What leaves the computer

- The page makes no request except to its own Kybernos host under `/kybernos-vault/`. No analytics, no font, no icon service, no third-party script.
- A site's icon is asked **from the site itself**, once, when you save a login with a site, and kept on this computer. It is never fetched from an icon service. Card brands are drawn in code.
- Nothing from the vault is sent to a model unless you copy it and paste it yourself.
- Export and import: the page imports a CSV from another manager (a dry run first, then the real import). The file is read in your browser and sent to your own host; after the import, delete the CSV and empty the clipboard: it holds every password in clear text.

## 5. The limits

- The default file key does not stop a program that runs as you (including a shell the assistant controls as you). A passphrase or the Keychain is stronger; a separate user for Hands is the real boundary and is described in the Linux deployment notes.
- The confirmation before a reveal is a deliberate click on your session, **not** a biometric check.
- If Hands stops while an operation runs, the page says so and does **not** send it again: check the result before you retry.
- If you lose the key and the recovery kit, the content is lost. Nobody can recover it for you.
- The note and the extra sites are kept only by a vault that supports them; the page says so when it saves on one that does not.
- 2FA codes, the CSV import and icons depend on the vault operations that are present in your version. When one is not, the page hides it or says « not available in this version yet » and the rest keeps working.

## The recovery kit

The kit is the vault key written as a code starting with `KBV1-` and ending with a checksum. It is the key itself: anyone who has it can open a copy of your vault.

- **Settings › Vault › Recovery kit** shows it after the confirmation, for 10 seconds. It is not shown with the environment key store.
- Write it on paper and keep it away from this computer. Do not photograph it, mail it or store it in a note on this computer.
- Showing the kit is written to the activity log (« kit », no value).
- Reopening a vault with the kit is **not a button of this page yet**. The code to turn the kit back into the key exists (`keyFromRecoveryKit` in `vault-crypto.mjs`), but nothing in the page uses it: today a restore is a manual job on the vault folder, not something to count on in a hurry.
