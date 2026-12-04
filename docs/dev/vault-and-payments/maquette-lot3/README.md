# Vault and payments — playable maquette of lot 3 (v2, 2026-12-04)

Replaces the first drawing, which put a payment panel beside the chat. The owner's correction: **no new surface in the chat**. The chat already has its own cards (the engine's
approval card, the cards of the composer dock such as the connected-app card), and the phone shows the same page. So:

| What | Where it lives | New screen? |
|---|---|---|
| Manage the vault: add, edit, reveal, delete, import a CSV, recovery kit, journal, where the key is | **Settings › Vault** | **yes, the only one** |
| « Sign in to X with Y? » | the chat's **approval card** (the same family as the guard's card) | no |
| A payment request, with the field for the security code | a **card of the chat** (composer-dock family, like the connected-app card): needs a masked field the engine's own card does not have | no |
| Being told away from the chat | a **notification** on the phone; the phone page is the same chat | no |

Text only: no image, no font, no network call, no storage; fake data; colours from `tokens.css` only.

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory docs/dev/vault-and-payments/maquette-lot3
# http://127.0.0.1:8765/index.html?scene=vault        the Vault page (all of it works, in memory)
# http://127.0.0.1:8765/index.html?scene=chat&scenario=pay&device=phone     a payment on the phone
```

`scene=vault|chat` · `scenario=signin|held|wrong|pay|amount|uncertain` · `device=desktop|phone` · `key=keychain|file|passphrase` · `lang=fr|en` · `theme=dark` · `fast=1` (skips the pauses, for automated checks).

## What is playable

- **Vault page** (v3, after the owner's references: the Nod vault and Proton Pass): a flat list on the left (search, filters All / Recent / Logins / Keys / Cards / Activity; no group titles; **a site icon** or **a card brand** on each item), the item on the right (fields with an eye and a copy button, allowed sites, the activity of that item with who asked: « You asked », « Scheduled task »), Edit, Delete. **Add** opens a menu of types (Login, API key, Secret, Card) and a full-pane form (title, fields, 2FA key, up to three allowed sites, a password generator, note) with inline errors. The eye and copy ask for a (simulated) Touch ID and are logged; a 2FA code shows with its countdown. A card never has a security code. Also: CSV import with the « delete the file » reminder, recovery kit, the key banner in three modes, the passphrase lock; on a narrow screen the list and the item take turns.
- **Conversation:** sign-in (allow for this task / not now / I'll sign in myself → save to the vault); a scheduled task that is held; a look-alike site refused by the vault with no question; a payment (the code is required, cancel works, « sent » is not « paid », the assistant reads the shop's page); the amount changing after approval; a payment interrupted by a restart (« uncertain », never replayed).

- **Icons and brands (v4):** the site icon and the card brand are *detected*, never typed. The form shows « Icon found » under the site and the brand under the card number as it is typed (Visa, Mastercard, American Express, Diners, JCB, Discover, UnionPay). In the maquette the icon is a tinted letter and the brand a mark in code (tints live in `tokens.css`, maquette only).
- **Help (v4):** an (i) next to the title opens four plain sentences on how it is encrypted and a link « Read the detailed documentation », which opens an outline of that document (encryption, where the key is, what the assistant sees, what leaves the computer, the limits).

## To check before building

1. **The look of the cards** is drawn in the product's tokens, not copied from a capture of the engine's real approval card: put a real card next to it before building.
2. **The payment card needs a masked field.** The engine's own approval card cannot take one; the connected-app card shows the pattern (a card drawn by our client in the composer dock, answered through a route of ours). The code goes from that field straight to Hands, never through the chat or the model.
3. **Site icons:** the host asks the site itself for its icon (`/favicon.ico` or the page's own icon link), once, when the item is saved, and keeps it on this computer. **Never a third-party icon service**: it would be told which sites you have an account on. No icon found → the default globe. This is a plain public request with no credential, made by the host, not by Hands.
4. **The documentation page** behind the (i) link is to be written in lot 3 (a document of the open repository); its public address is not decided.
5. **Notifications:** push notifications do not exist yet (`docs/dev/mobile-remote.md`: with end-to-end encryption the server can only send a generic wake-up). What exists today is Telegram or iMessage when connected (a message that sends the owner to the app, never an approval). The phone view shows the target.

## Not drawn on purpose

Windows wording, transfer between machines (lot 6), the model checker, one-use virtual cards.
