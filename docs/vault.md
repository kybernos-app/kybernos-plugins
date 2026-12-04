# The vault: how it protects your secrets

Settings › Vault keeps your logins, API keys, secret notes and cards on the computer that runs Kybernos, sealed, so that the assistant can use them without ever reading them.
This page says what the code does today, including its limits. It is the document the « Read the detailed documentation » link of the page opens (the same five parts).

## 1. Encryption

- Every secret value is sealed with **AES-256-GCM** under a random 12-byte nonce before anything is written to disk.
- The seal is bound to its **purpose and to the id of its record**. A sealed value copied onto another record, or opened for another purpose, fails to open.
- What is sealed: the password, the API key or secret value, the card number, and the other private fields of an item (user name, card holder, expiry, note, the 2FA key, and a card's optional security code, payment mode and automatic limit).
- What is **not** sealed, because the list needs it to draw itself: the title, the kind, the allowed sites, a short masked hint, the dates. A summary never holds a value.
- A wrong or missing key stops the vault and writes nothing: the file stays exactly as it was.
- **The card security code (CVV/CVC) is optional, and off by default.** Left empty (the default), it is never stored: you type it for each payment, in a field the assistant cannot see. If you type it in the card form, it is sealed inside the card, next to the number. Only a card can hold one (the store refuses it on any other kind and under any other name), and no list, summary, tool result or activity line ever carries it; the page shows it only after the same explicit confirmation as the number.
- **Why that is a trade-off.** A saved code next to the number is exactly what a thief needs to pay online. The vault is sealed, but a stolen vault that is also opened (a program running as you with the file key, or a lost key and kit) gives both. That is why it is your choice, why the page says so when you type a code, and why you can remove it at any moment.
- **How a payment with this card is approved** (a setting of the card, saved with it): **ask me each time** (the default: an approval request for each payment) or **automatic**, which needs a saved code and **a maximum amount per payment**, a plain number in the card's own currency. Above that amount the payment still asks. That limit is your safeguard, not the bank's: the issuer cannot enforce it. The vault stores the setting; the payment step (not built yet) is what applies it, as described in `docs/dev/vault-and-payments-target.md` (section 8).
- The card number and the expiry are typed in groups (`4242 4242 4242 4242`, `12/34`) and shown the same way; what is stored is the digits and `MM/YY`.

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

### Signing in for the assistant: its own browser

When the assistant has to sign in to a website, it does not use your Chrome. The vault runs **a Chrome of its own** (the one already installed on this computer: nothing is downloaded), with its own folder under the vault's, and the assistant's browser tools are plugged into it.

- **The assistant asks, you answer.** `vault_signin` shows the engine's own card: *Sign in to this site with this login? This task only, this site only.* The first use of a login on a site in a task asks; the assistant never sees the password, and never sees what the page shows while it is typed.
- **How the password gets in.** Inside Hands (the process that holds the key), over a private pipe to the browser: the site of each field is read from the browser itself, the page's own scripts are paused while the value is written and the form is sent, and nothing happens if the page changed in between. A form that does not post to the same site, a page with several password fields, a button that stays disabled: refused, and nothing is typed. A site that asks for the user name first and the password after is done in two steps.
- **Sign in yourself.** For a code, a check by the site, or a login with no plain form: the assistant asks, a window of that browser opens on the page, **you** type, and the assistant waits and sees nothing. In Settings › Vault › Browser you can save what you typed as a login (it is read inside Hands, never shown to the assistant) and press *I'm done*. The assistant is let back in by itself after 15 minutes.
- **What the assistant's browser tools cannot do.** Read the browser's cookies (including by a script), read a request's POST body, close the browser, open `file:` or browser pages, see the window where you type, or reach your own computer: *localhost, your local network and the Kybernos app itself are refused by default* (a developer names the sites to allow in `KYBERNOS_BROWSER_ALLOW`, which the assistant cannot set).
- **The browser stays open and stays signed in.** Logins that the site keeps (a normal « stay signed in » cookie) are still there tomorrow, also after Kybernos restarts. Logins the site keeps **only for the visit** (a *session* cookie) go when the browser restarts, and the assistant has to sign in again. *Forget the browser's sessions* in Settings › Vault › Browser closes it and deletes its folder.
- **The browser tools reach new chats.** The assistant's browser tools (Browser Use) are plugged in when a chat is opened, so the first sign-in, which switches them on, does not give them to the chat that asks for it: the sign-in is done and the browser stays signed in, and the assistant tells you to open a new chat to carry on in the page (the card says so before you answer). Only one chat can hold the attachment at a time: another chat gets « browser tool belongs to another session » until the first one is closed. This is how the engine's attach mode works, not a limit of the vault.
- **Where the signed-in page shows.** The sign-in uses the browser's blank tab when there is one, so the assistant's current tab is the signed-in page; if it keeps several tabs open, it lists them and selects the one on the site. A site on your own computer or network (`localhost`, `127.0.0.1`, a private address) is refused **before** you are asked: the vault never signs in there.
- **Naming the login.** The assistant can name a login by its exact name (any case) or by its id; if two logins have the same name, it is given the short list of names and ids to choose from.
- **If the browser stops by itself.** It is started again, at most 3 times in a minute (the count is of the last minute only, and *Connect* starts afresh). Each end is written, one line, to `browser/chrome.log` in the vault's folder (how it ended, after how long): the file holds no value.
- **Browser Use is on only when a task needs it.** The sign-in switches it on (the card says so when it is off, and that it reaches the next chats only); Settings › Vault › Browser switches it off again.
- The activity log records the sign-in (which login, which site, which task), your own window being opened and handed back, and the sessions being forgotten. Never a value.

### Showing and copying a secret

- The eye and the copy button ask first: « Confirm it is you ». This is **not Touch ID and not your Mac password**: only your Kybernos session is checked, for now. The confirmation exists so that a click is deliberate, and the action is written to the activity log.
- A shown secret is in the page for **10 seconds**, then removed (also when you leave the item or the page).
- A copied secret stays on the clipboard for **30 seconds**, then the page empties it (where the browser does not allow reading the clipboard, it is emptied anyway).
- Secrets are never in a URL, a log line, an error message or the activity file.

## 4. What leaves the computer

- The page makes no request except to its own Kybernos host under `/kybernos-vault/`. No analytics, no font, no icon service, no third-party script.
- A site's icon is asked **from the site itself**, once, when you save a login with a site (and once for an older item that has none), and kept on this computer. It is the icon the site's own page declares, wherever it keeps it: a site that puts its icons on a content host of its own is asked there too, after the same checks as the site (https only, every address public, redirects checked again, at most 16 KiB, images only). It is never fetched from an icon service. Card brands are drawn in code.
- Nothing from the vault is sent to a model unless you copy it and paste it yourself.
- Export and import: the page imports a CSV from another manager (a dry run first, then the real import). The file is read in your browser and sent to your own host; after the import, delete the CSV and empty the clipboard: it holds every password in clear text.

## 5. The limits

- **The dedicated browser is only as separate as the user it runs as.** A program on this computer that runs as you can read the browser's folder (cookies included), as it can read the vault's key file. The browser has no network port, so a program cannot simply connect to it, but it can read its files. The real boundary is a separate user, as for Hands.
- **Cookies a site leaves readable by its own scripts** (not marked *HttpOnly*) and the page's local storage can be read by a script the assistant runs in the page it browses. Most sites mark the session cookie HttpOnly; some do not.
- **A login that needs the page's own scripts** (no `<form>`, a single-page app that sends the password with a script) is refused at first, with a message: the scripts must stay paused while the value is typed. Sign in yourself.
- **Session cookies are lost at a restart** of that browser (a crash, a switch between a hidden and a visible window, an update of Chrome).
- **Real sites are not all alike.** The sign-in was proven on local test sites with two origins and on the cases of the probe (classic form, two steps, shadow DOM, a form that posts elsewhere, a disabled button); a given bank or shop can still ask for something it does not handle. It then stops and says so, and sends nothing it was not sure of.
- Linux: Chromium from the distribution or a Flatpak/Snap build may not accept a debugging pipe the same way; Google Chrome is the tested one (`KYBERNOS_CHROME` names another program).
- The proxy of this browser reaches **any public address** the pages ask for, like a browser does; it refuses addresses on this computer and its network.
- A saved security code weakens a stolen, opened vault (see section 1). Automatic payment is only as safe as its limit and the shop pages the assistant can read: amounts in images or payment frames are not seen.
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
