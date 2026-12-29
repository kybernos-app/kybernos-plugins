# The vault: how it protects your secrets

Applications › Vault opens the dedicated module. Home, Items, Activity, Kaby’s Browser and Security use the same local vault as Settings › Vault, which remains available for compatibility. No vault is copied or migrated. The module uses the shared screen kit, not a second database. A linked phone is read-only. Payment reminders can lead to the original chat, not approve anything.
The vault keeps your logins, API keys, secret notes and cards on the computer that runs Kybernos, sealed, so that the assistant can use them without ever reading them.
This page says what the code does today, including its limits. It is the document the « Read the detailed documentation » link of the page opens (the same five parts).

## 1. Encryption

- Every secret value is sealed with **AES-256-GCM** under a random 12-byte nonce before anything is written to disk.
- The seal is bound to its **purpose and to the id of its record**. A sealed value copied onto another record, or opened for another purpose, fails to open.
- What is sealed: the password, the API key or secret value, the card number, and the other private fields of an item (user name, card holder, expiry, note, the 2FA key, and a card's optional security code, payment mode and automatic limit).
- What is **not** sealed, because the list needs it to draw itself: the title, the kind, the allowed sites, a short masked hint, the dates. A summary never holds a value.
- A wrong or missing key stops the vault and writes nothing: the file stays exactly as it was.
- **The card security code (CVV/CVC) is optional, and off by default.** Left empty (the default), it is never stored: you type it for each payment, in a field the assistant cannot see. If you type it in the card form, it is sealed inside the card, next to the number. Only a card can hold one (the store refuses it on any other kind and under any other name), and no list, summary, tool result or activity line ever carries it; the page shows it only after the same explicit confirmation as the number.
- **Why that is a trade-off.** A saved code next to the number is exactly what a thief needs to pay online. The vault is sealed, but a stolen vault that is also opened (a program running as you with the file key, or a lost key and kit) gives both. That is why it is your choice, why the page says so when you type a code, and why you can remove it at any moment.
- **How a payment with this card is approved**: the chat asks for each payment, even on a card with a legacy automatic limit. The dedicated module creates cards in ask mode. It neither offers automatic payments nor changes an existing limit when a name is edited. Scheduled runs cannot pay. See section 3, *Paying with a card*.
- **A card in automatic mode also has a currency** (three letters, for example `EUR`), the one its maximum amount is in. Without a currency the vault cannot compare an amount, so it asks. It is sealed with the other settings.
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

### Who may use an item (« Allowed for »)

Each item says who may use it (decided 2026-12-10). It is kept in clear next to the sites, because the list needs it; it is never a value.

- **My chats (no team)**: your conversations with Kaby where no AI Agent Team is active. A new item is for your chats only, and so is every item saved before this existed.
- **A team**: tick it to let that AI Agent Team (its lead and its members) use the item. When several teams are active, the item must be open to each of them.
- **Only in these workspaces** (optional): an item that names workspaces is used only from those. Removing the last one would extend access to all current and future workspaces. Confirm that change explicitly. A stale confirmation does not apply to a changed item.
- **Where it is set.** In the item's form, and on its own page. Search and paging are independent for teams and workspaces. The item page saves a confirmed change immediately; the form saves the draft only on Save. The last recipient cannot be removed from the item page. A new team cannot be added to a local secret or card. Existing permissions are not silently rewritten. A local secret may still be used by an explicitly approved local command in the owner’s chat; the absence of a web origin means it cannot be sent to a website.
- The narrowest rule wins, never the sum: a team working in a workspace sees only what is open to that team and, if the item names workspaces, to that workspace. `vault_list` shows nothing else.

**Who asks, and how long a yes lasts.** The vault knows where a call comes from: your own chat, a team, a sub-agent, an outside assistant through the Kaby MCP door, your Telegram or WhatsApp bot, a cloud computer or an automation.

| Where the call comes from | The card | `vault_run` | A card that pays by itself |
|---|---|---|---|
| Your own chat (no team) | per action; reviewed reads may be reused within their scope, writes ask again | yes, with its card | no: the chat panel always asks |
| A team in your chat | says which team asks; a yes lasts one hour at most and ends with your next message | refused | no: the payment panel asks |
| A sub-agent, an outside assistant, Telegram/WhatsApp, a cloud computer | says who asks; asked again for every use | refused | no: the payment panel asks |
| A scheduled automation | held except for the exact preapproved inventory count below | held | prohibited |

A yes given to Kaby is never a yes for a team, nor one team's for another. Hands, which holds the key, checks « Allowed for » and the `vault_run` rule again, whatever the host says. Every use is written to the activity log with who used it (`by`: the origin, the team, the workspace), never a value.

### Pilot: a named scheduled read, not access to a key

No permission is created by an upgrade. From **Who Can Use It**, an owner can grant an eligible personal local cron automation one pre-defined operation: the number of Elastic Metal servers visible to the selected Scaleway API key in `fr-par-1`. The site must be explicitly present. This is a fixed GET without redirects, custom headers, arbitrary paths or bodies. Only the integer count is returned, never server records. One call per run across all entries, enforced by a single-use ticket issued by Hands and the use ledger. Do not repeat an uncertain request. No chargeable resource is created. This does not grant browser sign-in, shell, payment, S3, or general API rights.

The job must be active, use a fresh session and explicitly name an existing workspace. Shared chats, manual starts, trials, webhooks, teams, subagents and cloud jobs are not eligible. The scheduler binds the task to its new session and request, and re-reads the definition at dispatch. The trusted local host attests that identity to Hands, which verifies the separately sealed permission, workspace, operation, origin, item and expiry again. A copy has a different identity. A label change alone does not change the authorization. Review changed task definitions, keys, sites and scopes; revoke obsolete permissions before granting again. Changing an item's allowed sites or access makes its current permissions unusable even if the old values are restored.

Choose 7, 30 or 90 days. There is no automatic renewal. Revoke from Vault or the automation overview. The next check refuses a revoked permission; a request already sent cannot be recalled. The host asks the scheduler to stop the matched run on refusal, not to replay it. An automation that needs anything else must request a manual decision in a separate owner interaction.

The local reminder file holds only timestamps and identifiers for dismissed review suggestions. Settings shows existing team permissions. The dedicated module also checks recorded uses of logins and API keys. A recorded add is required. After 365 days without a recorded use it can suggest reviewing the item. At least two uses, all with the same unambiguous workspace, can prompt a review of an unrestricted item. No suggestion changes or deletes anything. The local log does not cover what you do outside the vault. The visible activity list covers at most 500 events; the review uses a separate per-item summary of the available journal, not just that page. Malformed lines disable history-based advice.

**Security → Live Numbers in Your Chats** lists active feeds on the owner's computer. Review the title, item, cadence and end time before stopping one. An independent stop handle cannot read a number. Listing and stopping do not poll a provider or stop the other numbers in the same chat. A new approval is needed to start again.

The journal distinguishes a prepared payment request, an attempted submission with an unknown outcome and a sent form. None is a receipt. The Home reminder checks that the same request is still pending before opening the original chat. Only that chat has the approval panel.

### Signing in for the assistant: its own browser

The dedicated screen lists recent sign-in attempts, not authenticated sessions. Opening a window does not prove a successful sign-in. Only a global sign-out is available. While the browser page is visible, the screen checks the actual private pause on focus and every three seconds. If the pause has ended, stop typing and finish that session before opening another window.

When the assistant has to sign in to a website, it does not use your Chrome. The vault runs **a Chrome of its own** (the one already installed on this computer: nothing is downloaded), with its own folder under the vault's, and the assistant's browser tools are plugged into it.

- **The assistant asks, you answer.** `vault_signin` shows the engine's own card: *Sign in to this site with this login? This task only, this site only.* The first use of a login on a site in a task asks; the assistant never sees the password, and never sees what the page shows while it is typed.
- **How the password gets in.** Inside Hands (the process that holds the key), over a private pipe to the browser: the site of each field is read from the browser itself, the page's own scripts are paused while the value is written and the form is sent, and nothing happens if the page changed in between. A form that does not post to the same site, a page with several password fields, a button that stays disabled: refused, and nothing is typed. A site that asks for the user name first and the password after is done in two steps.
- **Sign in yourself.** For a code, a check by the site, or a login with no plain form: the assistant asks, a window of that browser opens on the page, **you** type, and the assistant waits and sees nothing. In Settings › Vault › Browser you can save what you typed as a login (it is read inside Hands, never shown to the assistant) and press *I'm done*. The assistant is let back in by itself after 15 minutes.
- **What the assistant's browser tools cannot do.** Read the browser's cookies (including by a script), read a request's POST body, close the browser, open `file:` or browser pages, see the window where you type, or reach your own computer: *localhost, your local network and the Kybernos app itself are refused by default* (a developer names the sites to allow in `KYBERNOS_BROWSER_ALLOW`, which the assistant cannot set).
- **The browser stays open and stays signed in.** Logins that the site keeps (a normal « stay signed in » cookie) are still there tomorrow, also after Kybernos restarts. Logins the site keeps **only for the visit** (a *session* cookie) go when the browser restarts, and the assistant has to sign in again. *Forget the browser's sessions* in Settings › Vault › Browser closes it and deletes its folder.
- **After a Kybernos restart.** The Vault attempts to refresh the relay address only for an enabled attachment marked as its own. For an older unmarked attachment, choose *Connect* once to confirm it. A disabled driver stays off. If startup fails, the Vault attempts to disable the stale attachment unless the profile changed. A switch shown as on does not prove a chat can use the browser: open a new chat after reconnection and check that it can read the page.
- **The browser tools reach new chats.** The assistant's browser tools (Browser Use) are plugged in when a chat is opened, so the first sign-in, which switches them on, does not give them to the chat that asks for it: the sign-in is done and the browser stays signed in, and the assistant tells you to open a new chat to carry on in the page (the card says so before you answer). Only one chat can hold the attachment at a time: another chat gets « browser tool belongs to another session » until the first one is closed. This is how the engine's attach mode works, not a limit of the vault.
- **Where the signed-in page shows.** The sign-in uses the browser's blank tab when there is one, so the assistant's current tab is the signed-in page; if it keeps several tabs open, it lists them and selects the one on the site. A site on your own computer or network (`localhost`, `127.0.0.1`, a private address) is refused **before** you are asked: the vault never signs in there.
- **Naming the login.** The assistant can name a login by its exact name (any case) or by its id; if two logins have the same name, it is given the short list of names and ids to choose from.
- **Watch it, and take over.** In the right pane, the Browser tab shows this browser live. A website that refuses to be shown inside another app (most big ones do) opens there by itself, in a page of yours: the assistant is not told about it and does not see it in its list. When the assistant has a page open, the eye button « Kaby » shows that page; click or type in it and the assistant waits. During a private sign-in or a payment no picture is sent. A page of this computer keeps the ordinary frame. Sending or downloading a file, a phone linked to this computer and a cloud computer are not covered: the pane then offers your own browser.
- **If the browser stops by itself.** It is started again, at most 3 times in a minute (the count is of the last minute only, and *Connect* starts afresh). Each end is written, one line, to `browser/chrome.log` in the vault's folder (how it ended, after how long): the file holds no value.
- **Browser Use is on only when a task needs it.** The sign-in switches it on (the card says so when it is off, and that it reaches the next chats only); Settings › Vault › Browser switches it off again.
- The activity log records the sign-in (which login, which site, which task), your own window being opened and handed back, and the sessions being forgotten. Never a value.

### Paying with a card

The assistant pays in two steps, with two tools: `vault_pay_prepare` reads the checkout page open in the dedicated browser and prepares **one** request; `vault_pay` makes it, once approved. The assistant gives a card (its id or exact name), the amount and its currency, never a card value, and it is told never to ask you for the number or the code in the chat.

- **What a request is bound to.** The card and its version (editing the card cancels the request), the shop's site, the exact checkout page, the real site of every card field (read from the browser, frame by frame), the one button that sends the form, and the amount and currency, which must be shown on the page. It asks nothing of the page and types nothing yet.
- **You approve in a panel beside the chat**, outside what the assistant can see: the amount, the shop, the card (name and last four digits), the button, why you are asked, and the limits below. When the card has no saved code, **you type the code in that panel**: it goes to the vault and into the card form, and to no tool result, no history, no journal line, no note and no address. Approving is done **on the computer, in the Kybernos app**. Telegram and WhatsApp cannot approve a payment or take a code: they send you to the app. The phone link can see the request but cannot approve it.
- **The chat always asks**, even with a legacy automatic limit. A scheduled run cannot prepare or execute a payment. There is no second approval button on Home. The panel displays the server's deadline. A newer message, cancellation or a shorter wait timeout can end the request earlier.
- **How the card gets in.** Inside Hands, like a password: the page's scripts are paused, the amounts are read again, the number, the expiry, the holder and the code (only if the form asks for one) are typed in one step and the form is sent, then the form is wiped if the page did not leave. The assistant sees none of it.
- **Never paid**: when the request has expired (15 minutes), was replaced by a new one, you wrote a newer message in that chat, you pressed Stop or edited the card, it was already used, the page is no longer the prepared one, a **new or repeated amount** shows up after you looked (a surcharge, a conversion), or the page's text cannot be read. A page that needs its own scripts to send the card, sends it by a link (GET), has no single card form, or has more than one button to send it is refused with a message, before you are asked.
- **« Sent » is not « paid ».** The result says the form was sent and what the page did; the assistant then reads the shop's page and tells you what it says. A step that was interrupted is `uncertain`: check the order before trying again.
- The journal gets a line per payment (which card, which shop, for which task, approved or automatic, the amount) and per refusal (the reason): never a value.

### Showing and copying a secret

- The eye and the copy button ask first: « Confirm it is you ». This is **not Touch ID and not your Mac password**: only your Kybernos session is checked, for now. The confirmation exists so that a click is deliberate, and the action is written to the activity log.
- A shown secret is in the page for **10 seconds**, then removed (also when you leave the item or the page).
- The page attempts to clear a copied secret after **30 seconds**, subject to browser permissions and the page staying open. A displayed one-time code is hidden at expiry or after ten seconds, whichever comes first.
- Secrets are never in a URL, a log line, an error message or the activity file.

### Live feeds (« Afficher un flux en direct », 2026-12-18)

A card in the chat can show one number read with a key of the vault, refreshed by itself (Adaptive UI 1.2). You approve it once, on a card that says
which item, which address, how often (every 15 s, 30 s, 1 min or 5 min) and which number. The yes lasts while the card stays open, 2 hours at most;
Stop, « Révoquer le coffre », closing the card or five failures in a row end it sooner. Only a plain read (GET) with the key in an authorization
header or a key parameter of the address can be a feed. The card never gets the key nor the site's answer, only the numbers; each read is in **Activity**.
A custom MCP connector can be the source too: the card then names the tool and its exact arguments, and only a tool the connector marks as
read-only is accepted (checked once after your yes, before anything is live). That mark is the connector's own word: read the call before you accept it.
Feeds are kept in memory: restarting Kybernos ends them all.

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
- **A stored card cannot make your bank enforce the amount or the shop.** The maximum amount of automatic mode and the amount you approve are checked by the vault on the page it reads, not by the issuer: a shop that charges more than it shows, or a page that shows the amount only in an image or in a payment frame of another site, is not caught. A one-use virtual card from an issuer would be the real limit; it is not in this version.
- **Payment forms of a provider.** A plain card form in a frame of another site, or one that sends to another site, is paid only after your approval (never automatically), and the panel warns that the card is typed on that other site. A form that makes a token with a script (no plain card fields, no plain form to send) is refused: the vault does not pay it.
- **This is not a PCI certification** and makes no such claim: the card is sealed on this computer, nothing more is promised.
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
- Showing the kit is written to the activity log (« kit », no value). Closing the panel is not confirmation. The reminder stays until you explicitly say you stored the kit; recovery resets this declaration.
- **« I have my recovery kit »** reopens the vault with the kit: on the lock screen (a forgotten passphrase) and when the key this computer holds no longer opens the vault (a lost Keychain item or key file). The kit is checked against this vault before anything is written: a typing mistake or the kit of another vault changes nothing. With the file or Keychain store the kit's key is put back (the key it replaces is kept beside, `key.replaced-<time>`); with the passphrase store it opens the vault for this session and the passphrase itself is unchanged. The activity log says « recover », never the kit.
