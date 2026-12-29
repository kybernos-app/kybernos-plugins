// ═══════════════════════════════════════════════════════
// kybernos-vault — client half: the Settings section "Vault".
//
// A flat list on the left (search, filters All · Recent · Logins · Keys · Cards · Activity; a site icon or a card brand on every item), the item on the right
// (fields with an eye and a copy button, the allowed sites, who asked for it), Add (Login, API key, Secret, Card) in a full-pane form, CSV import, the recovery kit,
// the key banner and the passphrase lock. It is the validated maquette (docs/dev/vault-and-payments/maquette-lot3) on the real routes of /kybernos-vault/.
//
// What this page does NOT do, and says: it does not ask Touch ID or the Mac password. Showing or copying a secret needs one explicit click on « Confirm it is you »,
// the signed session of this browser, and it is written to the activity log. A shown secret leaves the page after 10 seconds and on any navigation; a copied one
// leaves the clipboard after 30 seconds where the browser allows it. A card's security code is OPTIONAL (decision 2026-12-04): it is only saved when the owner types it, it is shown or copied like the number (one explicit confirmation), and the list never carries it. The card number and the expiry are typed in groups (4242 4242 4242 4242, 12/34). The page makes no request but to this
// host: the icon of a site comes from the host (which asked the site itself, once), never from an icon service; the card brand is drawn here, in code.
//
// Everything is wrapped in try/catch: this section is optional, never the reason a page fails to load.
// ═══════════════════════════════════════════════════════

window.__ModuleLoader__.load({
  id: '@local/kybernos-vault',
  factory: (require) => {
    try {
      const NAME = 'kybernos-vault'

      const lang = () => {
        try {
          const s = String((window.__KB_LANG_RESOLVE__ && window.__KB_LANG_RESOLVE__()) || '')
          // French only when the resolved language IS French (the 'kybernos' default or a fr base); every other language gets English.
          return (s === 'kybernos' || s.split(/[-_]/)[0] === 'fr') ? 'fr' : 'en'
        } catch (e) { return 'en' }
      }
      const kt = (fr, en) => {
        const pack = kt.pack || (kt.pack = {})
        if (pack[fr] === undefined) pack[fr] = { fr, en }
        return (lang() === 'fr' ? fr : en)
      }

      // ── pure parts (tested without a browser) ─────────────────────────────────────────────────────────────────────────────────
      const SHOW_MS = 10_000 // a shown secret leaves the page after this
      const CLIP_MS = 30_000 // a copied secret leaves the clipboard after this
      const KINDS = ['login', 'apikey', 'secret', 'card', 's3']
      // Scaleway Paris object storage: one fixed endpoint, one DNS bucket name, one credential pair.
      const S3_HOST = 's3.fr-par.scw.cloud'
      const S3_BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/
      const ICON_PATHS = {
        key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/></svg>',
        globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
        card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 11h18M7 15.5h3"/></svg>',
        secret: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>',
        eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
        eyeoff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 3l18 18M10.6 6.2A10 10 0 0112 6c6.4 0 10 6 10 6a17 17 0 01-3.2 3.9M6.2 7.6A16 16 0 002 12s3.6 7 10 7c1.4 0 2.7-.3 3.8-.8"/></svg>',
        copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 017.5 4H15"/></svg>',
        search: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
        plus: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
        gen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 00-14-4M4 5v3h3M4 13a8 8 0 0014 4M20 19v-3h-3"/></svg>',
        bucket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7l2 13h12l2-13M3 7h18M9 7a3 3 0 016 0"/></svg>'
      }
      const KIND_ICON = { login: 'globe', apikey: 'key', secret: 'secret', card: 'card', s3: 'bucket' }
      const kindLabel = (k) => ({ login: kt('Identifiant', 'Login'), apikey: kt('Clé d’API', 'API key'), secret: kt('Secret', 'Secret'), card: kt('Carte', 'Card'), s3: kt('Bucket S3', 'S3 bucket') })[k] || String(k)

      /** `https://www.example.com/path` → `www.example.com`. */
      const hostOf = (origin) => String(origin || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '')
      const bareHost = (origin) => hostOf(origin).replace(/^www\./, '')
      /** The tint of a site's letter tile: a stable number 1..6 from its name. */
      const tintOf = (name) => { let n = 0; for (let i = 0; i < String(name).length; i++) n += String(name).charCodeAt(i); return 1 + (n % 6) }

      /** The origin the host would keep for what was typed, or null: the client's reading of vault-origin.mjs (https, or http on this computer; no user name; a full domain). */
      const readOrigin = (input) => {
        const raw = String(input == null ? '' : input).trim()
        if (raw === '') return null
        let url
        try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw) } catch (e) { return null }
        const host = url.hostname.toLowerCase()
        const loopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
        if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return null
        if (url.username !== '' || url.password !== '') return null
        if (!loopback && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && !host.startsWith('[') && !host.includes('.')) return null
        return url.origin
      }

      const luhn = (digits) => { let sum = 0; for (let i = 0; i < digits.length; i++) { let d = Number(digits[digits.length - 1 - i]); if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 } sum += d } return sum % 10 === 0 }
      // The same rules as vault-brand.mjs: the brand is DETECTED from the first digits, never typed.
      const BRANDS = [
        { id: 'amex', name: 'American Express', test: /^3[47]/, mark: 'AMEX' },
        { id: 'mastercard', name: 'Mastercard', test: /^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/, mark: '' },
        { id: 'visa', name: 'Visa', test: /^4/, mark: 'VISA' },
        { id: 'diners', name: 'Diners Club', test: /^(36|30[0-5])/, mark: 'DC' },
        { id: 'jcb', name: 'JCB', test: /^35(2[89]|[3-8])/, mark: 'JCB' },
        { id: 'discover', name: 'Discover', test: /^(6011|65|64[4-9])/, mark: 'DISC' },
        { id: 'unionpay', name: 'UnionPay', test: /^62/, mark: 'UP' }
      ]
      const brandById = (id) => BRANDS.filter((b) => b.id === id)[0] || null
      const brandOfNumber = (number) => { const d = String(number || '').replace(/[\s-]/g, ''); if (!/^\d+$/.test(d)) return null; return BRANDS.filter((b) => b.test.test(d))[0] || null }
      const brandOfEntry = (e) => (e && e.brand ? brandById(e.brand) : null)
      const last4Of = (e) => { const t = String((e && (e.last4 || e.hint)) || ''); const m = /(\d{4})\D*$/.exec(t); return m === null ? '' : m[1] }

      // ── typing a card number and an expiry: digits only, grouped as they are typed, the caret kept where the owner is ─────────────────────────────
      const isAmex = (digits) => /^3[47]/.test(digits)
      /** `4242424242424242` → `4242 4242 4242 4242`; American Express in 4-6-5. Fewer digits give fewer groups, never a trailing space. */
      const groupNumber = (digits) => {
        const d = String(digits == null ? '' : digits).replace(/\D/g, '')
        const out = []
        let i = 0
        for (const size of (isAmex(d) ? [4, 6, 5] : [4, 4, 4, 4, 4])) { if (i >= d.length) break; out.push(d.slice(i, i + size)); i += size }
        if (i < d.length) out.push(d.slice(i))
        return out.join(' ')
      }
      /** The caret after the `n`-th digit of `out` (0 = start, all of them = the very end, so a trailing « / » is passed). */
      const caretAfterDigits = (out, n, total) => { if (n <= 0) return 0; if (n >= total) return out.length; let seen = 0; let pos = 0; while (pos < out.length && seen < n) { if (/\d/.test(out[pos])) seen++; pos++ } return pos }
      /**
       * What the number field holds after a keystroke: `text` as the browser has it, `caret` where it is, `prev` the text before, `inputType` the browser's name for the edit.
       * Digits only (a paste with spaces or dashes is fine), at most 15 for American Express and 19 for the rest. Deleting a space in the middle deletes the digit before it
       * (otherwise nothing would seem to happen). Returns `{ text, caret }`.
       */
      const reformatNumber = (text, caret, prev, inputType) => {
        const s0 = String(text == null ? '' : text)
        const c = caret == null ? s0.length : Math.max(0, Math.min(caret, s0.length))
        let digits = s0.replace(/\D/g, '')
        let before = s0.slice(0, c).replace(/\D/g, '').length
        const same = digits.length === String(prev == null ? '' : prev).replace(/\D/g, '').length
        if (/^deleteContentBackward/.test(inputType || '') && same && before > 0 && before < digits.length) { digits = digits.slice(0, before - 1) + digits.slice(before); before -= 1 }
        else if (/^deleteContentForward/.test(inputType || '') && same && before < digits.length) digits = digits.slice(0, before) + digits.slice(before + 1)
        digits = digits.slice(0, isAmex(digits) ? 15 : 19)
        const out = groupNumber(digits)
        return { text: out, caret: caretAfterDigits(out, before, digits.length) }
      }
      /**
       * The same for the expiry: `1234` → `12/34`. A first digit above 1 is a month with a leading zero (`2` → `02/`). The « / » appears after the second digit while typing and
       * goes away with the digit that justified it when deleting. Returns `{ text, caret }`.
       */
      const reformatExpiry = (text, caret, prev, inputType) => {
        const s0 = String(text == null ? '' : text)
        const c = caret == null ? s0.length : Math.max(0, Math.min(caret, s0.length))
        let digits = s0.replace(/\D/g, '')
        let before = s0.slice(0, c).replace(/\D/g, '').length
        const deleting = /^deleteContent/.test(inputType || '')
        const same = digits.length === String(prev == null ? '' : prev).replace(/\D/g, '').length
        if (/^deleteContentBackward/.test(inputType || '') && same && before > 0 && before < digits.length) { digits = digits.slice(0, before - 1) + digits.slice(before); before -= 1 }
        else if (/^deleteContentForward/.test(inputType || '') && same && before < digits.length) digits = digits.slice(0, before) + digits.slice(before + 1)
        if (!deleting && digits.length > 0 && digits.charAt(0) > '1') { digits = '0' + digits; before += 1 }
        digits = digits.slice(0, 4)
        before = Math.min(before, digits.length)
        const out = digits.length > 2 || (digits.length === 2 && !deleting) ? digits.slice(0, 2) + '/' + digits.slice(2) : digits
        return { text: out, caret: caretAfterDigits(out, before, digits.length) }
      }
      /** A number typed or saved, masked the way the card shows it: `•••• •••• •••• 4242` (American Express `•••• •••••• •0005`). */
      const maskedNumber = (e) => (e && e.brand === 'amex' ? '•••• •••••• •' : '•••• •••• •••• ') + last4Of(e)
      /** The code of a card: nothing, or 3 to 4 digits. */
      const cleanCode = (x) => String(x == null ? '' : x).replace(/\D/g, '').slice(0, 4)
      /** « 50 », « 49,90 » or « 49.90 » → 49.9 ; anything else (or 0, or a negative, or absurd) → null. */
      const parseLimit = (x) => { const t = String(x == null ? '' : x).trim(); if (!/^\d{1,8}([.,]\d{1,2})?$/.test(t)) return null; const n = Number(t.replace(',', '.')); return n > 0 && n <= 10000000 ? n : null }
      /** A limit as it is written to the owner (no « .00 »). */
      const limitText = (n) => String(Number(n)).replace('.', lang() === 'fr' ? ',' : '.')
      /** What a `pay` journal line says after the card: « approved · 49.90 EUR · sent » in words. */
      const PAY_HOW = { auto: { fr: 'automatique', en: 'automatic' }, approved: { fr: 'approuvé par toi', en: 'approved by you' } }
      const payHow = (reason, l) => {
        const parts = String(reason || '').split(' · ')
        const how = PAY_HOW[parts[0]] === undefined ? '' : PAY_HOW[parts[0]][(l || lang()) === 'fr' ? 'fr' : 'en']
        return [how, parts[1] || ''].filter(Boolean).join(', ')
      }
      const PAY_WHY = { approval_needed: ['sans ton approbation', 'without your approval'], amount_changed: ['un montant nouveau ou répété est apparu', 'a new or repeated amount appeared'], page_changed: ['la page n’est plus celle préparée', 'the page is no longer the prepared one'], form_changed: ['le formulaire a changé', 'the form changed'], text_unreadable: ['le texte de la page est illisible', 'the page text could not be read'], card_changed: ['la carte a été modifiée', 'the card was edited'], card_expired: ['la carte est expirée', 'the card is expired'], expired: ['la demande a expiré', 'the request expired'], replaced: ['une demande plus récente l’a remplacée', 'a newer request replaced it'], cancelled: ['la demande a été annulée', 'the request was cancelled'], origin_changed: ['la page a changé de site', 'the page changed website'], cvv_needed: ['le code de sécurité manquait', 'the security code was missing'], no_browser: ['le navigateur n’était pas ouvert', 'the browser was not open'] }
      const payWhy = (code, l) => { const w = PAY_WHY[String(code || '')]; return w === undefined ? String(code || '') : ((l || lang()) === 'fr' ? w[0] : w[1]) }

      /** The password generator: 20 characters from an alphabet without look-alikes, drawn without bias from `random(n)` (an integer below n). */
      const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789-_'
      const cryptoRandom = (n) => {
        const limit = Math.floor(4294967296 / n) * n
        const buf = new Uint32Array(1)
        for (;;) { window.crypto.getRandomValues(buf); if (buf[0] < limit) return buf[0] % n }
      }
      const genPassword = (random = cryptoRandom, length = 20) => { let out = ''; for (let i = 0; i < length; i++) out += ALPHABET[random(ALPHABET.length)]; return out }

      /** The first rule of a form: what is wrong with these values (a map of field → sentence), for a new item or an edit (an empty secret field of an edit keeps the saved one). */
      const validate = (kind, v, editing, now = new Date(), saved = {}) => {
        const E = {}
        const need = kt('À remplir', 'Required')
        const t = (x) => String(x == null ? '' : x)
        if (t(v.name).trim() === '') E.name = kt('Le titre est obligatoire', 'Title is required')
        else if (t(v.name).length > 80) E.name = kt('80 caractères au plus', '80 characters at most')
        if (kind === 'login' || kind === 'apikey') {
          const list = (v.origins && v.origins.length ? v.origins : [''])
          list.forEach((o, i) => {
            if (t(o).trim() === '') { if (i === 0) E.origin0 = kt('Une adresse https:// exacte (ou http://localhost). Pas de chemin.', 'An exact https:// address (or http://localhost). No path.'); return }
            if (readOrigin(o) === null) E['origin' + i] = i === 0 ? kt('Une adresse https:// exacte (ou http://localhost). Pas de chemin.', 'An exact https:// address (or http://localhost). No path.') : kt('Adresse invalide.', 'Invalid address.')
          })
        }
        if (kind === 'login') {
          if (t(v.user).trim() === '') E.user = need
          if (!editing && t(v.pw) === '') E.pw = need
          if (t(v.totp).trim() !== '' && !/^(otpauth:\/\/totp\/.+|[A-Za-z2-7\s-]{8,200}=*)$/i.test(t(v.totp).trim())) E.totp = kt('Clé non valide : lettres et chiffres de l’application d’authentification.', 'Not a valid key: letters and digits from the authenticator setup.')
        }
        if (kind === 's3') {
          const bucket = t(v.bucket).trim()
          const id = t(v.accessKeyId).trim()
          const key = t(v.secretAccessKey).trim()
          const badBucket = kt('Bucket DNS invalide : 3 à 63 caractères, lettres minuscules, chiffres et traits d’union, sans trait d’union au début ni à la fin.', 'Invalid DNS bucket: 3 to 63 characters, lowercase letters, digits and hyphens, with no hyphen at the start or end.')
          const allThree = kt('Remplis aussi la clé d’accès et la clé secrète : les trois champs vont ensemble.', 'Fill in the access key ID and the secret key too: all three fields go together.')
          if (!editing) {
            if (bucket === '') E.bucket = need
            else if (!S3_BUCKET.test(bucket)) E.bucket = badBucket
            if (id === '') E.accessKeyId = need
            if (key === '') E.secretAccessKey = need
          } else if (id !== '' || key !== '' || bucket !== t(saved && saved.bucket).trim()) {
            // No partial change: touching the bucket or either credential replaces the whole triple.
            if (!S3_BUCKET.test(bucket)) E.bucket = bucket === '' ? allThree : badBucket
            if (id === '') E.accessKeyId = allThree
            if (key === '') E.secretAccessKey = allThree
          }
          if (id && !/^SCW[A-Za-z0-9]{12,40}$/.test(id)) E.accessKeyId = kt('L’Access Key ID commence par SCW, suivi de 12 à 40 lettres ou chiffres.', 'The Access Key ID starts with SCW followed by 12 to 40 letters or digits.')
          if (key && (!/^[A-Za-z0-9_+/=.-]{20,128}$/.test(key) || key === id)) E.secretAccessKey = kt('Vérifie la clé secrète Scaleway : elle doit être différente de l’Access Key ID.', 'Check the Scaleway Secret Key: it must differ from the Access Key ID.')
        }
        if ((kind === 'apikey' || kind === 'secret') && !editing && t(v.value) === '') E.value = need
        if (kind === 'card') {
          if (t(v.holder).trim() === '') E.holder = need
          const num = t(v.number).replace(/[\s-]/g, '')
          if (!(editing && num === '') && (!/^\d{12,19}$/.test(num) || !luhn(num))) E.number = kt('Numéro de carte invalide.', 'Invalid card number.')
          const m = /^(\d{2})\/(\d{2}|\d{4})$/.exec(t(v.expiry).trim())
          const year = m === null ? 0 : (m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]))
          if (m === null || Number(m[1]) < 1 || Number(m[1]) > 12 || year * 12 + Number(m[1]) < now.getFullYear() * 12 + now.getMonth() + 1) E.expiry = kt('Date invalide ou passée.', 'Invalid or past date.')
          const code = t(v.cvv).replace(/\s/g, '')
          if (code !== '' && !/^\d{3,4}$/.test(code)) E.cvv = kt('3 ou 4 chiffres.', '3 or 4 digits.')
          if (v.payMode === 'auto') {
            const hasCode = code !== '' || (editing && v.hasCvv === true && v.removeCvv !== true)
            if (!hasCode) E.payMode = kt('Le paiement automatique demande que le code de sécurité soit enregistré.', 'Automatic payment needs the security code to be saved.')
            if (parseLimit(v.autoLimit) === null) E.autoLimit = kt('Indique le montant maximum par paiement, par exemple 50.', 'Enter the largest amount per payment, for example 50.')
            if (!/^[A-Za-z]{3}$/.test(t(v.currency).trim())) E.currency = kt('Indique la devise de la carte en trois lettres, par exemple EUR.', 'Enter the card’s currency as three letters, for example EUR.')
          }
        }
        if (t(v.note).length > 10000) E.note = kt('10 000 caractères au plus', '10,000 characters at most')
        return E
      }

      /** The text a 2FA code shows: « 482 913 » and the seconds left of what was shown. */
      const totpView = (info, now) => {
        if (info === null || info === undefined) return null
        const left = Math.max(0, Math.ceil((info.until - now) / 1000))
        const c = String(info.code)
        return { text: c.length === 6 ? c.slice(0, 3) + ' ' + c.slice(3) : c, left, renews: Math.max(0, Math.ceil(info.expiresIn - (now - info.at) / 1000)) }
      }

      /** Clear the clipboard `ms` after a copy. Where the browser lets the page read it, only if it still holds what was copied; otherwise it is emptied anyway. */
      const clearClipboardLater = (clip, value, ms = CLIP_MS, setTimer = setTimeout) => {
        let held = value
        return setTimer(async () => {
          try {
            let same = true
            if (clip && typeof clip.readText === 'function') { try { same = (await clip.readText()) === held } catch (e) { same = true } }
            if (same && clip && typeof clip.writeText === 'function') await clip.writeText('')
          } catch (e) { /* the browser does not allow it */ }
          held = null
        }, ms)
      }

      /** Put text on the clipboard; true when it worked. The text is not kept anywhere by this function. */
      const toClipboard = async (text) => {
        try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true } } catch (e) { /* the fallback below */ }
        try {
          const ta = document.createElement('textarea')
          ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0'
          document.body.appendChild(ta); ta.select()
          const done = document.execCommand('copy')
          ta.remove()
          return done === true
        } catch (e) { return false }
      }

      /** One line of the activity log, in words: who, what, and the tag of its badge. `nameOf(itemId)` gives the item's title (or '' once it is deleted). */
      const describeActivity = (row, nameOf) => {
        const name = nameOf(row.itemId)
        const q = name === '' ? kt('un élément', 'an item') : '« ' + name + ' »'
        const reason = String(row.reason || '')
        const field = reason.split(':')[2] || ''
        const what = ({ password: kt('le mot de passe', 'the password'), username: kt('l’identifiant', 'the login'), value: kt('la valeur', 'the value'), number: kt('le numéro', 'the number'), cvv: kt('le code de sécurité', 'the security code'), holder: kt('le titulaire', 'the holder'), expiry: kt('la date d’expiration', 'the expiry date'), note: kt('la note', 'the note') })[field] || ''
        const quoted = name === '' ? kt('un élément', 'an item') : '“' + name + '”'
        const lines = {
          add: [kt('Tu as ajouté ' + q, 'You added ' + quoted), 'ok'],
          automation_allow: [kt('Lecture autorisée : ' + q, 'Read allowed: ' + quoted), 'ok'],
          automation_revoke: [kt('Accès retiré : ' + q, 'Access revoked: ' + quoted), 'warn'],
          automation_denied: [kt('Lecture bloquée : ' + q, 'Read blocked: ' + quoted), 'warn'],
          update: [kt('Tu as modifié ' + q, 'You edited ' + quoted), ''],
          delete: [kt('Tu as supprimé ' + q, 'You deleted ' + quoted), 'warn'],
          totp: [kt('Tu as affiché un code à 6 chiffres de ' + q, 'You showed a 6-digit code of ' + quoted), ''],
          kit: [kt('Tu as affiché le kit de secours', 'You showed the recovery kit'), ''],
          use: [kt('Utilisé par l’assistant : ' + q, 'Used by the assistant: ' + quoted), 'ok'],
          signin: [kt('Tentative de connexion de l’assistant avec ' + q + (row.origin ? ' sur ' + hostOf(row.origin) : ''), 'The assistant tried to sign in with ' + quoted + (row.origin ? ' at ' + hostOf(row.origin) : '')), ''],
          signin_self: [kt('Tu as ouvert une fenêtre de connexion' + (row.origin ? ' sur ' + hostOf(row.origin) : ''), 'You opened a sign-in window' + (row.origin ? ' at ' + hostOf(row.origin) : '')), ''],
          signin_self_done: [kt('Tu as rendu la main à l’assistant' + (row.origin ? ' (' + hostOf(row.origin) + ')' : ''), 'You handed the browser back to the assistant' + (row.origin ? ' (' + hostOf(row.origin) + ')' : '')), ''],
          browser_forget: [kt('Tu as oublié les sessions du navigateur de l’assistant', 'You forgot the sessions of the assistant’s browser'), 'warn'],
          pay_prepared: [kt('Paiement préparé avec ' + q + (row.origin ? ' pour ' + hostOf(row.origin) : ''), 'Payment prepared with ' + quoted + (row.origin ? ' for ' + hostOf(row.origin) : '')), ''],
          pay: [kt('Paiement envoyé avec ' + q + (row.origin ? ' à ' + hostOf(row.origin) : '') + (payHow(reason) === '' ? '' : ' (' + payHow(reason) + ')'), 'Payment sent with ' + quoted + (row.origin ? ' to ' + hostOf(row.origin) : '') + (payHow(reason, 'en') === '' ? '' : ' (' + payHow(reason, 'en') + ')')), 'ok'],
          pay_refused: [kt('Paiement refusé avec ' + q + (row.origin ? ' à ' + hostOf(row.origin) : '') + ' : ' + payWhy(reason, 'fr'), 'Payment refused with ' + quoted + (row.origin ? ' to ' + hostOf(row.origin) : '') + ': ' + payWhy(reason, 'en')), 'warn']
        }
        let line = lines[row.action]
        if (row.action === 'pay' && reason.endsWith(' · stayed')) line = [kt('Envoi tenté avec ' + q + ', résultat inconnu', 'Submission attempted with ' + quoted + ', outcome unknown'), 'warn']
        if (row.action === 'reveal') {
          const verb = reason.startsWith('owner:copy') ? 'copy' : (reason.startsWith('owner:edit') ? 'edit' : 'show')
          const t = verb === 'copy' ? kt('Tu as copié ' + (what === '' ? '' : what + ' de ') + q, 'You copied ' + (what === '' ? '' : what + ' of ') + quoted)
            : verb === 'edit' ? kt('Tu as ouvert ' + q + ' pour le modifier', 'You opened ' + quoted + ' to edit it')
              : kt('Tu as affiché ' + (what === '' ? '' : what + ' de ') + q, 'You showed ' + (what === '' ? '' : what + ' of ') + quoted)
          line = [t, '']
        }
        if (line === undefined) line = [String(row.action || ''), '']
        const scheduled = /sched|cron|planif|^automation/i.test(String(row.by || '') + ' ' + String(row.task || ''))
        const byAssistant = ['use', 'signin', 'pay_prepared', 'pay', 'pay_refused', 'automation_denied'].includes(row.action)
        const by = byAssistant ? (scheduled ? kt('Tâche planifiée', 'Scheduled task') : kt('Assistant', 'Assistant')) : kt('Toi', 'You')
        const why = row.purpose === 'scw-servers-par1' ? [readTitle(), row.origin].join(' · ') : byAssistant ? [row.task, row.purpose].filter((x) => typeof x === 'string' && x !== '').join(' · ') : ''
        return { text: line[0], tag: line[1], by, why }
      }

      /** « just now », « 4 min ago », « 13:25 », « yesterday 08:00 », a date. */
      const when = (at, now = Date.now()) => {
        const d = new Date(at)
        const ago = Math.round((now - at) / 1000)
        if (ago < 60) return kt('à l’instant', 'just now')
        if (ago < 3600) return kt('il y a ' + Math.round(ago / 60) + ' min', Math.round(ago / 60) + ' min ago')
        const loc = lang() === 'fr' ? 'fr' : 'en'
        const hm = d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' })
        const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
        if (sameDay(d, new Date(now))) return hm
        if (sameDay(d, new Date(now - 86400000))) return kt('hier ', 'yesterday ') + hm
        return d.toLocaleDateString(loc, { day: 'numeric', month: 'short' }) + ' ' + hm
      }

      /** The sentence for an answer that is not ok. Known codes are said in the language of the page; the rest keeps the host's own sentence. */
      const say = (r) => {
        const code = r && r.error
        const known = {
          locked: kt('Le coffre est verrouillé : entre ta phrase secrète.', 'The vault is locked: enter your passphrase.'),
          bad_kit: kt('Ce n’est pas un kit de secours, ou il y a une faute de frappe. Vérifie chaque groupe de lettres.', 'This is not a recovery kit, or it has a typing mistake. Check each group of letters.'),
          wrong_kit: kt('Ce kit appartient à un autre coffre. Rien n’a été modifié.', 'This kit belongs to another vault. Nothing was changed.'),
          no_vault: kt('Il n’y a pas de coffre à rouvrir sur cet ordinateur.', 'There is no vault to reopen on this computer.'),
          wrong_key: kt('Cette phrase ne rouvre pas ce coffre. Rien n’a été modifié.', 'That phrase does not open this vault. Nothing was changed.'),
          hands_gone: kt('Le coffre s’est arrêté avant de répondre. Vérifie le résultat avant de réessayer : rien n’a été renvoyé.', 'The vault stopped before it answered. Check the result before trying again: nothing was sent a second time.'),
          hands_timeout: kt('Le coffre n’a pas répondu à temps. Vérifie le résultat avant de réessayer.', 'The vault did not answer in time. Check the result before trying again.'),
          hands_unavailable: kt('Le coffre n’a pas pu démarrer.', 'The vault could not start.'),
          not_implemented: kt('Cette fonction n’est pas encore disponible dans cette version.', 'This is not available in this version yet.'),
          refused_on_phone: kt('Cela se fait sur l’ordinateur, pas depuis le téléphone.', 'This is only done on the computer, not from the phone.'),
          sign_in_required: kt('Ta session Kybernos a expiré : recharge la page.', 'Your Kybernos session has expired: reload the page.'),
          refused: kt('Demande refusée.', 'Request refused.'),
          not_found: kt('Cet élément n’existe plus.', 'This item no longer exists.'),
          cannot_be_opened: kt('Cet élément ne s’ouvre pas avec la clé actuelle.', 'This item cannot be opened with the current key.'),
          too_large: kt('Ce fichier est trop gros pour être importé d’un coup (environ 900 Ko au plus).', 'This file is too large to import in one go (about 900 KB at most).'),
          not_supported: kt('Ce coffre n’a pas de phrase secrète.', 'This vault has no passphrase.'),
          network: kt('Kybernos est injoignable pour l’instant.', 'Kybernos cannot be reached right now.')
        }
        if (code !== undefined && known[code] !== undefined) return known[code]
        return String((r && r.message) || kt('Le coffre n’a pas pu faire cela.', 'The vault could not do this.'))
      }

      const FILTERS = [['all', () => kt('Tout', 'All')], ['recent', () => kt('Récents', 'Recent')], ['login', () => kt('Identifiants', 'Logins')], ['apikey', () => kt('Clés', 'Keys')], ['card', () => kt('Cartes', 'Cards')], ['journal', () => kt('Journal', 'Activity')]]
      /** The items the list shows: the filter, then the search (title, site, hint); the most recently changed first. */
      const visibleEntries = (entries, filter, search, now = Date.now()) => {
        const q = String(search || '').trim().toLowerCase()
        const recentFrom = now - 7 * 86400000
        return entries.filter((e) => {
          if (filter === 'recent' && !(Number(e.updatedAt) >= recentFrom)) return false
          if (filter === 'apikey') { if (e.kind !== 'apikey' && e.kind !== 's3') return false }
          else if (['login', 'card'].indexOf(filter) >= 0 && e.kind !== filter) return false
          if (q === '') return true
          return [e.name, e.bucket || '', (e.origins || []).join(' '), e.origin || '', e.hint || '', e.holder || ''].join(' ').toLowerCase().indexOf(q) >= 0
        }).slice().sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
      }
      /** The grey line under an item's title. */
      const subtitleOf = (e) => {
        if (e.kind === 's3') return e.bucket ? String(e.bucket) + ' · ' + S3_HOST : S3_HOST
        if (e.kind === 'login' || e.kind === 'apikey') return hostOf((e.origins && e.origins[0]) || e.origin) || kindLabel(e.kind)
        if (e.kind === 'card') { const b = brandOfEntry(e); return (b ? b.name : kt('Carte', 'Card')) + (last4Of(e) === '' ? '' : ' •••• ' + last4Of(e)) + (e.expiry ? ' · ' + e.expiry : '') }
        return kt('Secret', 'Secret')
      }

      const CSS = `
  /* The engine's approval card puts all its words on one line: ours say one value a line (cardOf, vault_http, payments). */
  [data-approval-scroll] { white-space: pre-line }
  .kbvlt-chips { display: flex; gap: 4px; flex-wrap: wrap; align-items: center }
  .kbvlt-chip { font: inherit; font-size: 11.5px; padding: 2px 9px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer }
  .kbvlt-chip[aria-pressed='true'] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary) }
  .kbvlt-chip.grant[aria-pressed='true'] { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-layer-1); border-color: transparent }
  .kbvlt-note { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); margin: 0 }
  .kbvlt-card { border-radius: 16px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); overflow: hidden }
  .kbvlt-rowline { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 14px; align-items: center; padding: 12px 16px; border-top: 1px solid var(--dsw-alias-border-l1) }
  .kbvlt-rowline:first-child { border-top: 0 }
  .kbvlt-name { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
  .kbvlt-last { font-size: 12.5px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
  .kbvlt-btn { display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 13px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap }
  .kbvlt-btn:hover { background: var(--dsw-alias-interactive-bg-hover) }
  .kbvlt-btn.pri { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-layer-1); border-color: transparent }
  .kbvlt-btn.danger { color: var(--dsw-alias-state-error-primary) }
  .kbvlt-btn.sm { height: 28px; padding: 0 10px; border-radius: 12px }
  .kbvlt-btn[disabled] { opacity: .45; cursor: default }
  .kbvlt-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; font-weight: 600; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); white-space: nowrap }
  .kbvlt-badge.ok { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary) }
  .kbvlt-badge.warn { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary) }
  .kbvlt-badge.bad { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary) }
  .kbvlt-page { max-width: 980px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px }
  .kbvlt-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap }
  .kbvlt-page .kbvlt-head h1 { margin: 0; font-size: 23px; line-height: 1.25 }
  .kbvlt-nav { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid var(--dsw-alias-border-l1); padding-bottom: 9px }
  .kbvlt-nav button { font: inherit; font-size: 13px; font-weight: 500; border: 0; cursor: pointer; color: var(--dsw-alias-label-secondary); background: transparent; padding: 8px 10px; border-radius: 9px }
  .kbvlt-nav button:hover { background: var(--dsw-alias-interactive-bg-hover) }
  .kbvlt-nav button[aria-current] { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); font-weight: 650 }
  .kbvlt-stats { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(122px,100%),1fr)); gap: 10px }
  .kbvlt-stats > div { background: var(--dsw-alias-bg-layer-1); border-radius: 14px; border: 1px solid var(--dsw-alias-border-l1); padding: 12px; display: grid; gap: 5px; color: var(--dsw-alias-label-secondary); font-size: 13px }
  .kbvlt-stats strong { color: var(--dsw-alias-label-primary); font-size: 24px; font-weight: 650; line-height: 1.1 }
  .kbvlt-page .kbvlt-stitle { font-size: 15px; font-weight: 650; margin: 0; color: var(--dsw-alias-label-primary) }
  .kbvlt-left .kbvlt-stitle { margin: 14px 14px 0 }
  .kbvlt-split.kbvlt-home { min-height: 0; grid-template-columns: repeat(2, minmax(0,1fr)) }
  .kbvlt-page.narrow .kbvlt-split.kbvlt-home { grid-template-columns: minmax(0,1fr) }
  .kbvlt-page.narrow .kbvlt-home .kbvlt-left { border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1) }
  .kbvlt-page .kbvlt-split.kbvlt-first { display: block; min-height: 0 }
  .kbvlt-page .kbvlt-split.kbvlt-first .kbvlt-left { display: none }
  .kbvlt-page .kbvlt-split.kbvlt-first .kbvlt-chips { justify-content: center; gap: 8px }
  .kbvlt-page .kbvlt-split.kbvlt-first .kbvlt-btn { min-height: 36px }
  .kbvlt-page.narrow .kbvlt-right { padding: 13px }
  .kbvlt-h1 { display: flex; align-items: center; gap: 8px }
  .kbvlt-h1f { font-size: 20px; font-weight: 600; margin: 0; display: flex; align-items: center; gap: 8px }
  .kbvlt-acts { display: flex; gap: 6px; flex-wrap: wrap; margin-inline-start: auto; position: relative }
  .kbvlt-banner { display: flex; gap: 10px; align-items: center; padding: 8px 14px; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); font-size: 12.5px; color: var(--dsw-alias-label-secondary); flex-wrap: wrap }
  .kbvlt-banner.warn { border-color: var(--dsw-alias-state-warn-primary) }
  .kbvlt-banner b { color: var(--dsw-alias-label-primary) }
  .kbvlt-banner .grow { flex: 1; min-width: 200px }
  .kbvlt-split { display: grid; grid-template-columns: minmax(250px, 0.9fr) minmax(0, 1.5fr); gap: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; min-height: 460px }
  .kbvlt-left { border-inline-end: 1px solid var(--dsw-alias-border-l1); display: flex; flex-direction: column; min-width: 0 }
  .kbvlt-right { padding: 16px 20px; display: flex; flex-direction: column; gap: 12px; min-width: 0 }
  .kbvlt-searchrow { padding: 10px 12px 6px; display: flex; flex-direction: column; gap: 8px }
  .kbvlt-searchbox { display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary) }
  @media (max-width: 700px) { .kbvlt-searchbox { height: auto; min-height: 44px } }
  /* the phone layer's rule of the rows (text, then a control) reads this column as a row and gave the field the column's height: 370 px */
  @media (max-width: 700px) { .kbvlt-left .kbvlt-searchrow > .kbvlt-searchbox:not(#kb-x):not(#kb-y) { flex: none !important } }
  .kbvlt-searchbox input { flex: 1; min-width: 0; border: 0; background: transparent; font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary); outline: 0 }
  .kbvlt-chips { display: flex; gap: 4px; flex-wrap: wrap }
  .kbvlt-list { overflow-y: auto; max-height: 520px; padding: 0 6px 8px }
  .kbvlt-gt { font-size: 11.5px; font-weight: 600; color: var(--dsw-alias-label-secondary); margin: 8px 8px 2px }
  .kbvlt-item { display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 10px; align-items: center; width: 100%; padding: 8px 8px; border: 0; border-radius: 10px; background: transparent; font: inherit; color: inherit; text-align: start; cursor: pointer }
  .kbvlt-item:hover { background: var(--dsw-alias-interactive-bg-hover) }
  .kbvlt-item[aria-current='true'] { background: var(--dsw-alias-bg-layer-3); box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2) }
  .kbvlt-ico { width: 30px; height: 30px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1); display: inline-flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2) }
  .kbvlt-ico.big { width: 44px; height: 44px; border-radius: 12px }
  .kbvlt-ico svg { width: 17px; height: 17px }
  .kbvlt-ico.big svg { width: 24px; height: 24px }
  .kbvlt-ico.fav, .kbvlt-ico.brand { border-color: transparent; color: var(--dsw-alias-label-primary); font-weight: 700; font-size: 13px }
  .kbvlt-ico.big.fav { font-size: 19px }
  .kbvlt-ico.t1 { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, var(--dsw-alias-bg-layer-2)) } .kbvlt-ico.t2 { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 18%, var(--dsw-alias-bg-layer-2)) } .kbvlt-ico.t3 { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 20%, var(--dsw-alias-bg-layer-2)) } .kbvlt-ico.t4 { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 22%, var(--dsw-alias-bg-layer-2)) } .kbvlt-ico.t5 { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-2))) } .kbvlt-ico.t6 { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, var(--dsw-alias-bg-layer-2))) }
  .kbvlt-ico.brand { font-size: 9.5px; letter-spacing: .4px }
  .kbvlt-ico.big.brand { font-size: 12px }
  .kbvlt-ico.brand svg { width: 22px; height: 14px }
  .kbvlt-ico.big.brand svg { width: 32px; height: 20px }
  .kbvlt-c1 { fill: var(--dsw-alias-state-error-primary) } .kbvlt-c2 { fill: var(--dsw-alias-state-warn-primary); fill-opacity: .85 }
  .kbvlt-live { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap }
  .kbvlt-live .kbvlt-ico { width: 22px; height: 22px; border-radius: 7px; font-size: 11px }
  .kbvlt-i { width: 24px; height: 24px; border-radius: 50%; border: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; font-style: italic; font-family: Georgia, serif; cursor: pointer; display: inline-flex; align-items: center; justify-content: center }
  .kbvlt-i:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary) }
  .kbvlt-pop { position: absolute; top: 34px; inset-inline-start: 0; z-index: 6; width: min(380px, 86vw); padding: 14px 16px; border-radius: 16px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3); display: flex; flex-direction: column; gap: 8px; font-size: 13px; font-weight: 400 }
  .kbvlt-pop h3 { margin: 0; font-size: 13.5px }
  .kbvlt-pop ol { margin: 0; padding-inline-start: 18px; display: flex; flex-direction: column; gap: 5px; color: var(--dsw-alias-label-secondary); font-size: 12.5px }
  .kbvlt-pop ol b { color: var(--dsw-alias-label-primary) }
  .kbvlt-pop a, .kbvlt-doc a { color: var(--dsw-alias-label-primary); text-decoration: underline; cursor: pointer; font-size: 12.5px }
  .kbvlt-doc { display: flex; flex-direction: column; gap: 10px }
  .kbvlt-doc h3 { margin: 6px 0 0; font-size: 13.5px }
  .kbvlt-doc p { margin: 0; font-size: 12.5px; color: var(--dsw-alias-label-secondary); line-height: 1.5 }
  .kbvlt-doc p b { color: var(--dsw-alias-label-primary) }
  .kbvlt-doc table { border-collapse: collapse; font-size: 12.5px; width: 100% }
  .kbvlt-doc td { padding: 6px 8px; border-top: 1px solid var(--dsw-alias-border-l1); vertical-align: top; color: var(--dsw-alias-label-secondary) }
  .kbvlt-doc td:first-child { color: var(--dsw-alias-label-primary); font-weight: 600; white-space: nowrap }
  .kbvlt-it-main { display: flex; flex-direction: column; min-width: 0 }
  .kbvlt-it-t { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
  .kbvlt-it-s { font-size: 12px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
  .kbvlt-dhead { display: flex; align-items: center; gap: 12px }
  .kbvlt-dtitle { font-size: 18px; font-weight: 600; margin: 0 }
  .kbvlt-dsub { font-size: 12.5px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere }
  .kbvlt-fcard { border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-layer-1) }
  .kbvlt-f { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; align-items: center; padding: 9px 14px; border-top: 1px solid var(--dsw-alias-border-l1) }
  .kbvlt-f:first-child { border-top: 0 }
  .kbvlt-f.kbvlt-s3-access { display: flex; flex-direction: column; align-items: stretch; gap: 5px }
  .kbvlt-fl { font-size: 11.5px; color: var(--dsw-alias-label-secondary); grid-column: 1 }
  .kbvlt-fv { font-size: 13.5px; grid-column: 1; overflow-wrap: anywhere; min-height: 18px }
  .kbvlt-fa { grid-column: 2; grid-row: 1 / span 2; display: flex; gap: 2px }
  .kbvlt-ib { width: 30px; height: 30px; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; display: inline-flex; align-items: center; justify-content: center }
  .kbvlt-ib:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary) }
  .kbvlt-ib svg { width: 16px; height: 16px }
  .kbvlt-mono { font-family: ui-monospace, Menlo, monospace }
  .kbvlt-confirm { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 12px; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3); font-size: 12.5px }
  .kbvlt-confirm .grow { flex: 1; min-width: 160px }
  .kbvlt-act { display: flex; flex-direction: column; gap: 6px }
  .kbvlt-act-row { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 10px; align-items: center; font-size: 13px }
  .kbvlt-act-row small { display: block; font-size: 12px; color: var(--dsw-alias-label-secondary) }
  .kbvlt-link-danger { align-self: flex-start; border: 0; background: transparent; font: inherit; font-size: 13px; color: var(--dsw-alias-state-error-primary); cursor: pointer; padding: 2px 0 }
  .kbvlt-empty { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; padding: 26px 20px; color: var(--dsw-alias-label-secondary) }
  .kbvlt-empty p { margin: 0 }
  .kbvlt-menu { position: absolute; top: calc(100% + 6px); inset-inline-end: 0; z-index: 4; min-width: 210px; padding: 6px; border-radius: 14px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3); display: flex; flex-direction: column; gap: 2px }
  .kbvlt-menu button { display: flex; align-items: center; gap: 10px; border: 0; background: transparent; font: inherit; font-size: 13px; color: inherit; padding: 7px 8px; border-radius: 9px; cursor: pointer; text-align: start }
  .kbvlt-menu button:hover { background: var(--dsw-alias-interactive-bg-hover) }
  .kbvlt-form-top { display: flex; align-items: center; gap: 8px }
  .kbvlt-titlebox { border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px; padding: 8px 14px; background: var(--dsw-alias-bg-layer-1) }
  .kbvlt-titlebox.bad { border-color: var(--dsw-alias-state-error-primary) }
  .kbvlt-titlebox label { font-size: 11.5px; color: var(--dsw-alias-label-secondary) }
  .kbvlt-titlebox input { display: block; width: 100%; border: 0; background: transparent; font: inherit; font-size: 20px; font-weight: 600; color: var(--dsw-alias-label-primary); outline: 0; padding: 2px 0 }
  .kbvlt-ff { display: flex; flex-direction: column; gap: 2px; padding: 8px 14px; border-top: 1px solid var(--dsw-alias-border-l1) }
  .kbvlt-ff:first-child { border-top: 0 }
  .kbvlt-ff label { font-size: 11.5px; color: var(--dsw-alias-label-secondary) }
  .kbvlt-ff .row { display: flex; gap: 6px; align-items: center }
  .kbvlt-ff input { flex: 1; min-width: 0; border: 0; background: transparent; font: inherit; font-size: 13.5px; color: var(--dsw-alias-label-primary); outline: 0; padding: 3px 0 }
  .kbvlt-ff.bad { box-shadow: inset 3px 0 0 var(--dsw-alias-state-error-primary) }
  .kbvlt-err { font-size: 11.5px; color: var(--dsw-alias-state-error-primary); margin: 0 }
  .kbvlt-hint { font-size: 12px; color: var(--dsw-alias-label-secondary); margin: 0 }
  .kbvlt-doclink { margin-top: 10px }
  .kbvlt-doclink a { cursor: pointer; text-decoration: underline }
  .kbvlt-secret { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3); font-family: ui-monospace, Menlo, monospace; font-size: 13px }
  .kbvlt-foot { display: flex; gap: 6px; justify-content: flex-end; flex-wrap: wrap }
  .kbvlt-toast { position: sticky; bottom: 8px; align-self: center; font-size: 12.5px; padding: 8px 12px; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3) }
  .kbvlt-lock { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; padding: 22px 18px; border-radius: 16px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1) }
  .kbvlt-lock p { margin: 0; color: var(--dsw-alias-label-secondary) }
  .kbvlt-link { align-self: flex-start; border: 0; background: transparent; font: inherit; font-size: 13px; color: var(--dsw-alias-label-link, var(--dsw-alias-label-secondary)); text-decoration: underline; cursor: pointer; padding: 2px 0 }
  .kbvlt-recover { display: flex; flex-direction: column; gap: 8px; align-self: stretch; max-width: 460px; margin-top: 6px; padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l1) }
  .kbvlt-recover .in { width: 100%; box-sizing: border-box }
  .kbvlt-recover-acts { display: flex; gap: 8px }
  .kbvlt-lock .in { height: 32px; padding: 0 10px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; width: min(360px, 100%) }
    .kbvlt-back { display: inline-flex }

  .kbvlt-page { max-width: 980px; display: flex; flex-direction: column; gap: 12px; position: relative }
  .kbvlt-page [hidden] { display: none !important }
  .kbvlt-h1 { display: flex; align-items: center; gap: 8px; position: relative }
  .kbvlt-h1f { position: relative }
  .kbvlt-svg { display: inline-flex; width: 17px; height: 17px }
  .kbvlt-svg > svg { width: 100%; height: 100% }
  .kbvlt-h1ico { width: 22px; height: 22px }
  .kbvlt-ico .kbvlt-svg { width: 17px; height: 17px }
  .kbvlt-ico.big .kbvlt-svg { width: 24px; height: 24px }
  .kbvlt-ib .kbvlt-svg { width: 16px; height: 16px }
  .kbvlt-ico img { display: block; border-radius: 5px }
  .kbvlt-round { border: 1px solid var(--dsw-alias-border-l2); border-radius: 50% }
  .kbvlt-frow { display: flex; flex-direction: column; border-top: 1px solid var(--dsw-alias-border-l1) }
  .kbvlt-frow:first-child { border-top: 0 }
  .kbvlt-frow > .kbvlt-f { border-top: 0 }
  .kbvlt-frow > .kbvlt-confirm { margin: 0 10px 10px }
  .kbvlt-act-row .kbvlt-ico { width: 30px; height: 30px }
  .kbvlt-secret .kbvlt-mono { overflow-wrap: anywhere }
  .kbvlt-page input:focus-visible, .kbvlt-page button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px }
  .kbvlt-split.narrow { grid-template-columns: minmax(0, 1fr) }
  .kbvlt-split.narrow.sel .kbvlt-left { display: none }
  .kbvlt-split.narrow:not(.sel) .kbvlt-right { display: none }
  .kbvlt-split:not(.narrow) .kbvlt-back { display: none }
  .kbvlt-back { align-self: flex-start }
  .kbvlt-page.narrow .kbvlt-acts { margin-inline-start: auto; justify-content: flex-end }
  .kbvlt-split.narrow:is(.kbvlt-first,.kbvlt-home) .kbvlt-right { display: flex }
  .kbvlt-page.narrow .kbvlt-home .kbvlt-left { border-inline-end: 0 }
  /* the payment panel beside the chat (lot 5): drawn in the composer's dock, outside the page above */
  [data-composer-dock]:has([data-kb='vault-pay']) { flex-wrap: wrap }
  .kbvpay { flex: 1 1 100%; min-width: 0; box-sizing: border-box; margin: 8px auto; width: 100%; max-width: var(--dsh-chat-content-width, 720px); padding: 14px 16px; border: 1px solid var(--dsw-alias-state-warn-primary); border-radius: 14px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); display: flex; flex-direction: column; gap: 10px; font-size: 12.5px }
  .kbvpay h3 { margin: 0; font-size: 14px; color: var(--dsw-alias-label-primary) }
  .kbvpay dl { margin: 0; display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 14px }
  .kbvpay dt { color: var(--dsw-alias-label-tertiary) }
  .kbvpay dd { margin: 0; overflow-wrap: anywhere; color: var(--dsw-alias-label-primary) }
  .kbvpay p { margin: 0 }
  .kbvpay .warn { color: var(--dsw-alias-state-warn-primary) }
  .kbvpay .err { color: var(--dsw-alias-state-error-primary) }
  .kbvpay .fine { font-size: 11.5px; color: var(--dsw-alias-label-tertiary) }
  .kbvpay input { font: inherit; font-size: 14px; letter-spacing: .2em; width: 8em; padding: 6px 10px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-primary) }
  .kbvpay .acts { display: flex; gap: 8px; justify-content: flex-end; align-items: center; flex-wrap: wrap }
  .kbvpay button { font: inherit; height: 32px; padding: 0 14px; border-radius: 16px; border: 1px solid var(--dsw-alias-border-l2); background: transparent; color: inherit; cursor: pointer }
  .kbvpay button.pri { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-layer-1); border-color: transparent }
  .kbvpay button:disabled { opacity: .5; cursor: default }
  .kbvlt-acc-sum { display: flex; align-items: center; gap: 10px; justify-content: space-between; font-size: 13px; color: var(--dsw-alias-label-primary); padding: 2px 0 4px }
  .kbvlt-chip.grant.on { display: inline-flex; align-items: center; gap: 4px; cursor: default; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2) }
  .kbvlt-x { border: 0; background: transparent; color: var(--dsw-alias-label-tertiary); font: inherit; font-size: 10px; padding: 0 0 0 2px; cursor: pointer; line-height: 1 }
  .kbvlt-x:hover { color: var(--dsw-alias-state-error-primary) }
  .kbvlt-accv { display: block }
  .kbvlt-accbox { display: grid; grid-template-columns: minmax(0,1fr); gap: 10px; margin-top: 6px }
  .kbvlt-auto { display: grid; grid-template-columns: minmax(0,1fr); gap: 9px; margin: 10px 0; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; padding: 12px; font-size: 13px; overflow-wrap: anywhere }
  .kbvlt-auto .kbvlt-btn { height: auto; min-height: 34px; padding-block: 6px; white-space: normal; max-width: 100%; justify-content: center }
  .kbvlt-line { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; padding-block: 5px }
  .kbvlt-line > span { flex: 1 1 140px; min-width: 0 }
  .kbvlt-line small { display: block; color: var(--dsw-alias-label-secondary); font-size: 12px; margin-top: 3px }
  .kbvlt-line + .kbvlt-line { border-top: 1px solid var(--dsw-alias-border-l1) }
  .kbvlt-auto .kbvlt-err { margin: 0 }
  .kbvlt-accq { box-sizing: border-box; width: 100%; min-width: 0; font: inherit; font-size: 13px; height: 36px; padding: 0 10px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary) }
  .kbvlt-grp { min-width: 0; background: var(--dsw-alias-bg-layer-2); border-radius: 13px; padding: 12px }
  .kbvlt-grp h4, .kbvlt-pager { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 0 0 8px; font-size: 14px; color: var(--dsw-alias-label-primary) }
  .kbvlt-gn { margin-inline-start: auto; font-size: 12px; font-weight: 500; border-radius: 6px; background: var(--dsw-alias-bg-layer-1); padding: 3px 7px }
  .kbvlt-pager { justify-content: flex-end; color: var(--dsw-alias-label-secondary); font-size: 13px; font-variant-numeric: tabular-nums; margin: 5px 0 0 }
  .kbvlt-pager button { min-width: 34px; min-height: 32px; justify-content: center }
  .kbvlt-opt { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 9px; border: 0; background: transparent; font: inherit; font-size: 14px; color: var(--dsw-alias-label-primary); min-height: 43px; padding: 6px 2px; cursor: pointer; text-align: start; overflow-wrap: anywhere }
  .kbvlt-opt + .kbvlt-opt { border-top: 1px solid var(--dsw-alias-border-l2) }
  .kbvlt-opt:hover { background: var(--dsw-alias-interactive-bg-hover) }
  .kbvlt-box { box-sizing: border-box; width: 38px; height: 23px; flex: none; border-radius: 20px; padding: 3px; background: var(--dsw-alias-label-tertiary) }
  .kbvlt-box::after { content: ''; display: block; width: 17px; height: 17px; border-radius: 50%; background: var(--dsw-alias-bg-layer-1) }
  .kbvlt-opt[aria-checked='true'] .kbvlt-box { background: var(--dsw-alias-brand-primary, var(--dsw-alias-label-primary)) }
  .kbvlt-opt[aria-checked='true'] .kbvlt-box::after { margin-inline-start: auto }
  .kbvlt-chip.grant { max-width: 100%; height: auto; min-height: 26px; white-space: normal; overflow-wrap: anywhere }
  .kbvlt-page .kbvlt-opt { box-sizing: border-box; min-width: 0 }
  .kbvlt-page .kbvlt-opt > span:first-child { min-width: 0; overflow-wrap: anywhere }
  .kbvlt-page .kbvlt-opt:disabled { cursor: default }
  .kbvlt-page .kbvlt-opt:disabled .kbvlt-box { opacity: .65 }
  .kbvlt-page .kbvlt-ff .kbvlt-accq { padding: 6px 10px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2) }
  @media (max-width: 700px) {
    .kbvlt-page .kbvlt-nav:not(#kb-x):not(#kb-y) { display: flex !important; flex-wrap: wrap !important; overflow: visible !important; mask-image: none !important }
    /* A whole row is already a touch target; the phone layer's extra hit area would overlap its neighbours. */
    .kbvlt-page .kbvlt-opt:not(#kb-x):not(#kb-y)::before { content: none !important }
    .kbvlt-page .kbvlt-opt { min-height: 44px }
    .kbvlt-page .kbvlt-accv { padding: 8px }
    .kbvlt-page .kbvlt-acc-sum { flex-wrap: wrap }
  }
  .kbvsc { display: flex; flex-direction: column; gap: 10px; max-width: 760px }
  .kbvsc-bar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap }
  .kbvsc-search { flex: 1; min-width: 200px; display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary) }
  .kbvsc-search input { flex: 1; min-width: 0; border: 0; background: transparent; font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary); outline: 0 }
  .kbvsc-search .kbvlt-svg, .kbvsc .kbvlt-btn .kbvlt-svg { display: inline-flex }
  .kbvsc-count { font-size: 12px; color: var(--dsw-alias-label-tertiary); white-space: nowrap }
  .kbvsc-list { border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px; background: var(--dsw-alias-bg-layer-1); overflow: hidden }
  .kbvsc-row { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 10px 14px; border-top: 1px solid var(--dsw-alias-border-l1) }
  .kbvsc-row:first-child { border-top: 0 }
  .kbvsc-row.off { opacity: .6 }
  .kbvsc-sw { position: relative; width: 36px; height: 20px; flex: none; border-radius: 999px; border: 0; padding: 0; cursor: pointer; background: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); transition: background .15s }
  .kbvsc-sw span { position: absolute; top: 2px; inset-inline-start: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 0 0 1px var(--dsw-alias-border-l2); transition: transform .15s }
  .kbvsc-sw[aria-checked='true'] { background: var(--dsw-alias-state-success-primary) }
  .kbvsc-sw[aria-checked='true'] span { transform: translateX(16px) }
  .kbvsc-sw:disabled { cursor: default; opacity: .5 }
  .kbvsc-sw:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px }
  .kbvsc-uses { border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px }
  .kbvsc-uses h3 { margin: 0 0 2px; font-size: 13.5px; font-weight: 600 }
  .kbvsc-use { display: flex; gap: 10px; justify-content: space-between; font-size: 12.5px }
  .kbvsc-use small { color: var(--dsw-alias-label-tertiary); white-space: nowrap }
  .kbvpay input:focus-visible, .kbvpay button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px }

      `

      // ── the page ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
      const readTitle = () => kt('Scaleway · Nombre de serveurs Elastic Metal à Paris 1', 'Scaleway · Elastic Metal server count in Paris 1')
      const grantStatus = g => (g.state === 'expired' || g.expiresAt <= Date.now()) ? kt('Expiré', 'Expired') : g.state === 'active' ? kt('Actif', 'Active') : kt('À revoir', 'Review required')
      const readRows = (h, items, state, change, row) => {
        const { q = '', page = 0 } = state || {}
        const fold = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        const matches = items.filter(x => fold(x.name).includes(fold(q.trim())))
        const n = matches.length, size = 5, index = Math.max(0, Math.min(page, Math.ceil(n / size) - 1)), start = index * size
        return h('div', { className: 'kbvlt-accbox' },
          items.length > 0 ? h('input', { type: 'search', className: 'kbvlt-accq', placeholder: kt('Rechercher…', 'Search…'), 'aria-label': kt('Rechercher dans les autorisations', 'Search permissions'), value: q, onChange: ev => change({ q: ev.target.value, page: 0 }) }) : null,
          n ? matches.slice(start, start + size).map(row) : h('p', { className: 'kbvlt-hint' }, q ? kt('Aucun résultat.', 'No results.') : kt('Aucune automatisation éligible dans ces espaces.', 'No eligible automation in these workspaces.')),
          n > size ? h('div', { className: 'kbvlt-pager' }, (start + 1) + '–' + Math.min(n, start + size) + ' / ' + n, [-1, 1].map(step => h('button', { type: 'button', key: step, className: 'kbvlt-btn sm', disabled: step < 0 ? !index : start + size >= n, 'aria-label': step < 0 ? kt('Page précédente', 'Previous page') : kt('Page suivante', 'Next page'), onClick: () => change({ q, page: index + step }) }, step < 0 ? '←' : '→'))) : null)
      }
      const grantRow = (h, g, revoke, disabled) => h('div', { className: 'kbvlt-line', key: g.id }, h('span', null, h('b', null, g.name), h('small', null, readTitle()), h('small', null, grantStatus(g) + ' · ' + new Date(g.expiresAt).toLocaleString(lang()) + ' · ' + g.origin)), h('button', { type: 'button', className: 'kbvlt-btn sm danger', disabled, 'data-act': 'revoke-read', onClick: () => revoke(g) }, kt('Révoquer', 'Revoke')))
      const buildAutomationView = React => function AutomationView ({ id }) {
        const h = React.createElement
        const [result, setResult] = React.useState(null), [revision, refresh] = React.useState(0), [filter, setFilter] = React.useState({})
        const [busy, setBusy] = React.useState(false), [error, setError] = React.useState(false)
        React.useEffect(() => {
          let live = true
          fetch('/kybernos-vault/' + 'automation-access?task=' + encodeURIComponent(id), { cache: 'no-store', credentials: 'same-origin' }).then(r => r.json()).then(r => { if (live) setResult(r.ok && Array.isArray(r.grants) ? r.grants : null) }).catch(() => { if (live) setResult(null) })
          return () => { live = false }
        }, [id, revision])
        if (!result?.length) return null
        const revoke = async g => {
          if (busy) return
          setBusy(true); setError(false)
          try {
            const r = await fetch('/kybernos-vault/' + 'automation-access', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'revoke', entryId: g.entryId, taskId: id, id: g.id }) })
            if (!(await r.json()).revoked) throw Error()
            setFilter({}); refresh(n => n + 1)
          } catch { setError(true) } finally { setBusy(false) }
        }
        return h('section', { className: 'kbvlt-auto', 'data-kb': 'automation-vault-reads' }, h('b', null, kt('Coffre · Lectures autorisées', 'Vault · Allowed reads')), readRows(h, result.map(g => ({ ...g, name: g.item })), filter, setFilter, g => grantRow(h, g, revoke, busy)), error ? h('span', { role: 'alert' }, kt('Révocation non confirmée. Vérifie le coffre.', 'Revocation not confirmed. Check Vault.')) : null)
      }
      const buildPage = (React, openChat = null) => {
        const h = React.createElement
        const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
        const { useState, useEffect, useRef, useCallback } = React
        const svg = (name, cls) => h('span', { className: 'kbvlt-svg' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: ICON_PATHS[name] } })

        const api = async (path, body) => {
          try {
            const r = await fetch('/kybernos-vault/' + path, body === undefined
              ? { credentials: 'same-origin', cache: 'no-store' }
              : { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
            let j = null
            try { j = await r.json() } catch (e) { j = null }
            if (j !== null && typeof j === 'object') return j
            return { ok: false, error: 'bad_answer', message: kt('Réponse inattendue.', 'Unexpected answer.') }
          } catch (e) { return { ok: false, error: 'network' } }
        }

        // The mark of a card brand, drawn here: two circles for Mastercard, letters for the rest. No image, no file.
        const BrandMark = ({ brand }) => (brand === null ? svg('card') : (brand.id === 'mastercard'
          ? h('svg', { viewBox: '0 0 32 20', 'aria-hidden': 'true' }, h('circle', { className: 'kbvlt-c1', cx: 12, cy: 10, r: 9 }), h('circle', { className: 'kbvlt-c2', cx: 20, cy: 10, r: 9 }))
          : brand.mark))

        /** The tile of an item: a card brand, the icon the host kept for the site, a letter or the globe, or the kind's own glyph. */
        const Tile = ({ entry, big, icons, origin }) => {
          const cls = 'kbvlt-ico' + (big ? ' big' : '')
          if (entry.kind === 'card') { const b = brandOfEntry(entry); return h('span', { className: cls + ' brand', title: b ? b.name : '' }, h(BrandMark, { brand: b })) }
          if (entry.kind === 's3') return h('span', { className: cls }, svg('bucket'))
          const o = origin !== undefined ? origin : ((entry.origins && entry.origins[0]) || entry.origin)
          if (entry.kind === 'secret' || !o) return h('span', { className: cls }, svg(KIND_ICON[entry.kind] || 'secret'))
          const uri = icons[o]
          if (typeof uri === 'string') return h('span', { className: cls + ' fav', title: hostOf(o) }, h('img', { src: uri, alt: '', width: big ? 28 : 18, height: big ? 28 : 18, referrerPolicy: 'no-referrer' }))
          if (uri === null) return h('span', { className: cls + ' fav t' + tintOf(bareHost(o)), title: hostOf(o) }, bareHost(o).charAt(0).toUpperCase())
          return h('span', { className: cls }, svg('globe'))
        }

        const Badge = ({ tone, children }) => h('span', { className: 'kbvlt-badge' + (tone ? ' ' + tone : '') }, children)

        function Vault () {
          const [status, setStatus] = useState(null) // the answer of /status, null until it came
          const [entries, setEntries] = useState([])
          const [activity, setActivity] = useState([])
          const [filter, setFilter] = useState('all')
          const [search, setSearch] = useState('')
          const [sel, setSel] = useState(null)
          const [pane, setPane] = useState('home')
          const [itemView, setItemView] = useState('overview')
          const [form, setForm] = useState(null)
          const [menu, setMenu] = useState(false)
          const [help, setHelp] = useState(false)
          const [confirm, setConfirm] = useState(null) // { id, field, then } — the explicit click before a secret is shown or copied
          const [shown, setShown] = useState({}) // key → value, for SHOW_MS only
          const [delAsk, setDelAsk] = useState(false)
          const [toast, setToast] = useState('')
          const [icons, setIcons] = useState({}) // origin → data URI | null (asked, none) ; absent = not asked yet
          const [caps, setCaps] = useState({ totp: true, importCsv: true, icons: true })
          const [imp, setImp] = useState(null)
          const [kit, setKit] = useState(null) // { value, until } while shown
          const [busy, setBusy] = useState(false)
          const [br, setBr] = useState(null) // the answer of /browser/status while the browser pane is open
          const [brUrl, setBrUrl] = useState('')
          const [brName, setBrName] = useState('')
          const [brForget, setBrForget] = useState(false)
          const [accessEdit, setAccessEdit] = useState(false) // « Allowed for »: the whole list is open
          const [accessLists, setAccessLists] = useState({})
          const [widen, setWiden] = useState(null)
          const [actions, setActions] = useState(null)
          const [picker, setPicker] = useState(null)
          const [reloadGrants, setReloadGrants] = useState(0)
          const [notices, setNotices] = useState(null)
          const [reloadNotices, setReloadNotices] = useState(0)
          const [paymentLinks, setPaymentLinks] = useState([])
          const savingPermission = useRef(false)
          const [grantBusy, setGrantBusy] = useState('') // the grant whose ✕ or box on the item page is being saved
          const [scopes, setScopes] = useState(null) // { teams: [{ id, name }], workspaces: [{ id, name }] } for « Allowed for », asked when a form opens
          const [lockErr, setLockErr] = useState('')
          const [kitAsk, setKitAsk] = useState(false) // « I have my recovery kit » is open
          const [kitErr, setKitErr] = useState('')
          const [narrow, setNarrow] = useState(false)
          const [tick, setTick] = useState(0)
          const timers = useRef({})
          const iconAsked = useRef({})
          const iconQueue = useRef(Promise.resolve()) // the asks to the sites go one at a time: a list of fifty logins does not open fifty connections
          const caretWant = useRef(null) // where to put the caret after the number or the expiry was reformatted
          const importText = useRef(null)
          const passRef = useRef(null)
          const kitRef = useRef(null)
          const rootRef = useRef(null)
          const alive = useRef(true)

          const say2 = (fr, en) => { setToast(kt(fr, en)); try { clearTimeout(timers.current.toast) } catch (e) { /* none */ } timers.current.toast = setTimeout(() => { if (alive.current) setToast('') }, 3200) }
          const sayText = (text) => { setToast(text); try { clearTimeout(timers.current.toast) } catch (e) { /* none */ } timers.current.toast = setTimeout(() => { if (alive.current) setToast('') }, 4200) }

          // ── what leaves the page: shown secrets after SHOW_MS or on any navigation ─────────────────────────────────────────────
          const hideKey = (key) => { clearTimeout(timers.current['s' + key]); delete timers.current['s' + key]; setShown((s) => { if (s[key] === undefined) return s; const n = Object.assign({}, s); delete n[key]; return n }) }
          const revealEpoch = useRef(0)
          const hideAll = () => {
            revealEpoch.current++ // A delayed reply must never re-show a value after leaving its page.
            for (const k of Object.keys(timers.current)) if (k.charAt(0) === 's' || k === 'kit') clearTimeout(timers.current[k])
            for (const k of Object.keys(timers.current)) if (k.charAt(0) === 's' || k === 'kit') delete timers.current[k]
            setShown({}); setKit(null)
          }
          const display = (key, value, ms) => {
            setShown((s) => Object.assign({}, s, { [key]: value }))
            clearTimeout(timers.current['s' + key])
            timers.current['s' + key] = setTimeout(() => hideKey(key), ms || SHOW_MS)
          }
          useEffect(() => { hideAll(); setConfirm((c) => (c !== null && c.field === 'kit' && pane === 'kit' ? c : null)); setDelAsk(false) }, [sel, pane]) // eslint-disable-line
          useEffect(() => () => { alive.current = false; for (const k of Object.keys(timers.current)) clearTimeout(timers.current[k]); importText.current = null }, [])
          // Escape closes what is open here and nothing else: the Settings dialog listens too (capture, on the document), so this one is earlier (capture, on the window).
          useEffect(() => {
            if (!menu && !help && confirm === null && !delAsk && !kitAsk) return undefined
            const esc = (e) => {
              if (e.key !== 'Escape') return
              e.stopPropagation()
              if (menu || help) { setMenu(false); setHelp(false) } else if (confirm !== null) setConfirm(null); else if (delAsk) setDelAsk(false); else setKitAsk(false)
            }
            window.addEventListener('keydown', esc, true)
            return () => window.removeEventListener('keydown', esc, true)
          }, [menu, help, confirm, delAsk, kitAsk])
          // the countdown of a shown 2FA code and of the kit
          const anyTimed = Object.keys(shown).some((k) => /\/totp$/.test(k)) || kit !== null
          useEffect(() => { if (!anyTimed) return undefined; const i = setInterval(() => setTick((t) => t + 1), 500); return () => clearInterval(i) }, [anyTimed])

          // ── loading ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
          const load = useCallback(async () => {
            const st = await api('status')
            if (!alive.current) return null
            setStatus(st)
            if (st.ok !== true || st.available !== true || st.locked === true) { setEntries([]); setActivity([]); return st }
            const [l, a] = await Promise.all([api('list'), api('activity?limit=300')])
            if (!alive.current) return st
            if (l.ok === true) setEntries(Array.isArray(l.entries) ? l.entries : [])
            else if (l.error === 'locked') setStatus(Object.assign({}, st, { locked: true }))
            else if (l.error === 'wrong_key') setStatus(Object.assign({}, st, { wrongKey: true })) // the key this computer holds does not open the vault: the kit can
            if (a.ok === true) setActivity(Array.isArray(a.activity) ? a.activity : [])
            return st
          }, [])
          useEffect(() => { load() }, [load])
          const selected = entries.find(e => e.id === sel)
          useEffect(() => {
            if (!openChat || pane !== 'home' || !status?.available || status.locked || status.wrongKey) { setPaymentLinks(old => old.length ? [] : old); return }
            let current = true, timer
            const refresh = async () => {
              const r = await api('pay/links')
              if (!current) return
              const links = Array.isArray(r.links) ? r.links.filter(l => l.expiresAt > Date.now()) : []
              setPaymentLinks(links)
              timer = setTimeout(refresh, Math.max(100, Math.min(5000, ...links.map(l => l.expiresAt - Date.now()))))
            }
            refresh()
            return () => { current = false; clearTimeout(timer) }
          }, [pane, status])
          const viewPayment = async link => {
            const epoch = revealEpoch.current
            const r = await api('pay/links')
            if (!alive.current || epoch !== revealEpoch.current) return
            if (!r.links?.some(l => l.chat === link.chat && l.requestId === link.requestId && l.expiresAt > Date.now())) {
              setPaymentLinks(old => old.filter(l => l.requestId !== link.requestId)); return say2('Demande indisponible.', 'Request unavailable.')
            }
            try { await openChat(link.chat) } catch { say2('Ouvre la conversation pour voir la demande.', 'Open the chat to review the request.') }
          }
          useEffect(() => {
            let current = true
            setWiden(null); setPicker(null); setActions(null)
            if (pane === 'detail' && selected?.kind === 'apikey' && !status?.locked) {
              api('automation-access?entry=' + encodeURIComponent(sel)).then(r => {
                if (current) setActions({ ...r, entryId: sel })
              })
            }
            return () => { current = false }
          }, [sel, pane, selected?.updatedAt, itemView, reloadGrants, status?.locked])
          useEffect(() => {
            let current = true
            if (status?.available && !status.locked && !status.wrongKey && (pane === 'home' || pane === 'kit')) {
              api('notices').then(r => { if (current) setNotices(r.ok && r.kit ? r : null) })
            } else setNotices(null)
            return () => { current = false }
          }, [status, pane, reloadNotices])
          const saveNotice = async body => {
            const r = await api('notices', body)
            if (!alive.current) return
            if (!r.ok) return sayText(say(r))
            setReloadNotices(n => n + 1)
            if (body.op === 'confirm') navigate('home')
          }
          const reloadActivity = async () => { const a = await api('activity?limit=300'); if (alive.current && a.ok === true) setActivity(a.activity || []) }

          // the width of the page decides whether the list and the item take turns (the Settings frame, not the window, is what matters)
          useEffect(() => {
            const el = rootRef.current
            if (el === null) return undefined
            const measure = () => setNarrow(el.getBoundingClientRect().width < 640)
            measure()
            let ro = null
            try { ro = new ResizeObserver(measure); ro.observe(el) } catch (e) { window.addEventListener('resize', measure) }
            return () => { try { if (ro !== null) ro.disconnect(); else window.removeEventListener('resize', measure) } catch (e) { /* gone */ } }
          }, [status === null])

          // menus close on a click elsewhere (Escape: above)
          useEffect(() => {
            if (!menu && !help) return undefined
            const off = (e) => { try { if (!e.target.closest('[data-kb-pop]')) { setMenu(false); setHelp(false) } } catch (x) { /* gone */ } }
            document.addEventListener('mousedown', off)
            return () => document.removeEventListener('mousedown', off)
          }, [menu, help])

          // ── icons: asked of the host, lazily, once per site; none for an engine that does not have them ────────────────────────────
          const wantIcon = useCallback(async (origin, id) => {
            if (typeof origin !== 'string' || iconAsked.current[origin] !== undefined || caps.icons === false) return
            iconAsked.current[origin] = true
            const keep = (uri) => { if (alive.current) setIcons((m) => Object.assign({}, m, { [origin]: uri })) }
            const get = async () => api('iconget?origin=' + encodeURIComponent(origin))
            const r = await get()
            if (!alive.current) return
            if (r.ok !== true) { if (r.error === 'not_implemented') setCaps((c) => Object.assign({}, c, { icons: false })); else keep(null); return }
            if (typeof r.dataUri === 'string') { keep(r.dataUri); return }
            // Nothing kept yet (an item saved before icons existed, or a first look): the host asks the site itself, once, and remembers a miss for 7 days.
            if (typeof id !== 'string' || id === '') { keep(null); return }
            iconQueue.current = iconQueue.current.then(async () => {
              if (!alive.current) return
              const f = await api('icon', { id })
              if (!alive.current) return
              if (f.ok === true && f.found === true) { const again = await get(); keep(again.ok === true && typeof again.dataUri === 'string' ? again.dataUri : null) } else keep(null)
            }).catch(() => { keep(null) })
          }, [caps.icons])
          useEffect(() => { for (const e of entries) { const o = (e.origins && e.origins[0]) || e.origin; if (e.kind !== 'card' && e.kind !== 'secret' && o) wantIcon(o, e.id) } }, [entries, wantIcon])
          // the caret goes back where the owner was typing once a number or an expiry has been regrouped
          useEffect(() => { const w = caretWant.current; if (w === null) return; caretWant.current = null; try { const el = document.getElementById('kbvlt-f-' + w.id); if (el && document.activeElement === el) el.setSelectionRange(w.pos, w.pos) } catch (e) { /* no caret to move */ } })

          // ── actions ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
          const keyed = (id, field) => id + '/' + field
          const needConfirm = (field) => field === 'password' || field === 'value' || field === 'number' || field === 'cvv' || field === 'totp'
          const reveal = (id, field, purpose, confirmed) => api('reveal', { id, field, purpose, confirm: confirmed === true })

          const onEye = async (e, field) => {
            const key = keyed(e.id, field)
            if (shown[key] !== undefined) { hideKey(key); return }
            if (needConfirm(field)) { setConfirm({ id: e.id, field, then: 'show' }); return }
            const epoch = revealEpoch.current
            const r = await reveal(e.id, field, 'show', false)
            if (!alive.current || epoch !== revealEpoch.current) return
            if (r.ok === true) { display(key, r.value); reloadActivity() } else sayText(say(r))
          }
          const onCopy = async (e, field) => {
            if (needConfirm(field)) { setConfirm({ id: e.id, field, then: 'copy' }); return }
            const epoch = revealEpoch.current
            const r = await reveal(e.id, field, 'copy', false)
            if (!alive.current || epoch !== revealEpoch.current) return
            if (r.ok !== true) { sayText(say(r)); return }
            if (await toClipboard(r.value)) { clearClipboardLater(navigator.clipboard, r.value); say2('Copié. Le presse-papiers sera vidé dans 30 s.', 'Copied. The clipboard is cleared in 30 s.') } else say2('Copie impossible : sélectionne le texte à la main.', 'Copy failed: select the text by hand.')
            reloadActivity()
          }
          const runConfirmed = async () => {
            const epoch = revealEpoch.current
            const c = confirm
            if (c === null) return
            setConfirm(null)
            if (c.field === 'totp') {
              const r = await api('totp', { id: c.id, confirm: true })
              if (!alive.current || epoch !== revealEpoch.current) return
              if (r.ok !== true) { if (r.error === 'not_implemented') { setCaps((x) => Object.assign({}, x, { totp: false })); say2('Les codes 2FA ne sont pas encore disponibles dans cette version.', '2FA codes are not available in this version yet.') } else sayText(say(r)); return }
              if (c.then === 'copy') { if (await toClipboard(r.code)) { clearClipboardLater(navigator.clipboard, r.code); say2('Copié. Le presse-papiers sera vidé dans 30 s.', 'Copied. The clipboard is cleared in 30 s.') } } else display(keyed(c.id, 'totp'), { code: r.code, expiresIn: r.expiresIn, at: Date.now(), until: Date.now() + Math.min(SHOW_MS, r.expiresIn * 1000) }, Math.min(SHOW_MS, r.expiresIn * 1000))
              reloadActivity(); return
            }
            const r = await reveal(c.id, c.field, c.then === 'copy' ? 'copy' : 'show', true)
            if (!alive.current || epoch !== revealEpoch.current) return
            if (r.ok !== true) { sayText(say(r)); return }
            if (c.then === 'copy') { if (await toClipboard(r.value)) { clearClipboardLater(navigator.clipboard, r.value); say2('Copié. Le presse-papiers sera vidé dans 30 s.', 'Copied. The clipboard is cleared in 30 s.') } else say2('Copie impossible : sélectionne le texte à la main.', 'Copy failed: select the text by hand.') } else display(keyed(c.id, c.field), r.value)
            reloadActivity()
          }

          const select = (id) => { setSel(id); setPane('detail'); setItemView('overview'); setForm(null); setImp(null); setAccessEdit(false); setAccessLists({}); if (filter === 'journal') setFilter('all') }
          const back = () => { setSel(null); setPane('detail'); setForm(null); setImp(null); importText.current = null }
          const setFilterTo = (f) => { setFilter(f); setMenu(false); if (f === 'journal') { back(); setPane('journal'); reloadActivity() } else if (pane === 'journal' || pane === 'home') setPane('detail') }
          const navigate = (to) => {
            hideAll(); setConfirm(null); setDelAsk(false); setMenu(false); setAccessEdit(false); setAccessLists({}); setSearch(''); setFilter('all'); back()
            if (to === 'browser') return openBrowser()
            if (to === 'doc') return openDoc()
            if (to === 'journal') return setFilterTo('journal')
            if (to === 'home') reloadActivity()
            setPane(to)
          }

          const newForm = (kind) => { setMenu(false); setSel(null); setAccessEdit(false); setAccessLists({}); setForm({ kind, id: null, savedBucket: '', values: { access: ['chats'], name: '', user: '', pw: '', totp: '', value: '', bucket: '', accessKeyId: '', secretAccessKey: '', holder: '', number: '', expiry: '', cvv: '', payMode: 'ask', autoLimit: '', currency: '', hasCvv: false, removeCvv: false, note: '', origins: [''] }, err: {}, dirty: {}, busy: false, loading: false, pwVisible: false }); setPane('form') }
          const openEdit = async (e) => {
            // An S3 bucket has no sharing choice and its credentials are never put back in the form.
            const base = { access: e.kind === 's3' ? ['chats'] : (Array.isArray(e.access) && e.access.length > 0 ? e.access.slice() : ['chats']), name: e.name, user: '', pw: '', totp: '', value: '', bucket: e.kind === 's3' ? String(e.bucket || '') : '', accessKeyId: '', secretAccessKey: '', holder: e.holder || '', number: '', expiry: e.expiry || '', cvv: '', payMode: e.payMode === 'auto' ? 'auto' : 'ask', autoLimit: e.payMode === 'auto' && e.autoLimit ? String(e.autoLimit) : '', currency: e.payMode === 'auto' && e.currency ? String(e.currency) : '', hasCvv: e.hasCvv === true, removeCvv: false, note: '', origins: e.kind === 's3' ? [''] : (e.origins && e.origins.length ? e.origins : (e.origin ? [e.origin] : [''])).slice() }
            setAccessEdit(false); setAccessLists({})
            setForm({ kind: e.kind, id: e.id, updatedAt: e.updatedAt, savedBucket: e.kind === 's3' ? String(e.bucket || '') : '', values: base, err: {}, dirty: {}, busy: false, loading: true, pwVisible: false, hasTotp: e.hasTotp === true }); setPane('form')
            // What the form shows of the saved item is read like any reveal (and written to the log): the user name, the note, a card's holder and expiry. A secret is never put back.
            const wanted = [['note', 'note']].concat(e.kind === 'login' ? [['username', 'user']] : []).concat(e.kind === 'card' ? [['holder', 'holder'], ['expiry', 'expiry']].filter((p) => base[p[1]] === '') : [])
            const got = await Promise.all(wanted.map((p) => reveal(e.id, p[0], 'view', false)))
            if (!alive.current) return
            const failed = got.filter((r) => r.ok !== true)[0]
            if (failed !== undefined) { sayText(say(failed)); setForm(null); setPane('detail'); return }
            const values = Object.assign({}, base)
            wanted.forEach((p, i) => { values[p[1]] = got[i].value })
            setForm((f) => (f === null || f.id !== e.id ? f : Object.assign({}, f, { values, loading: false })))
            reloadActivity()
          }
          const setField = (k, v) => setForm((f) => Object.assign({}, f, { values: Object.assign({}, f.values, { [k]: v }), dirty: Object.assign({}, f.dirty, { [k]: true }), err: Object.assign({}, f.err, { [k]: undefined }) }))
          const setOrigin = (i, v) => setForm((f) => { const o = (f.values.origins || ['']).slice(); o[i] = v; return Object.assign({}, f, { values: Object.assign({}, f.values, { origins: o }), dirty: Object.assign({}, f.dirty, { origins: true }), err: Object.assign({}, f.err, { ['origin' + i]: undefined }) }) })
          useEffect(() => { if (scopes === null) { api('scopes').then((r) => { if (alive.current) setScopes(r?.ok && Array.isArray(r.teams) && Array.isArray(r.workspaces) ? r : { teams: [], workspaces: [], failed: true }) }) } }, [scopes])
          const toggleGrant = (g) => setForm((f) => { if (f.kind === 's3') return f; const cur = Array.isArray(f.values.access) ? f.values.access : ['chats']; const next = cur.indexOf(g) >= 0 ? cur.filter((x) => x !== g) : cur.concat([g]); return Object.assign({}, f, { values: Object.assign({}, f.values, { access: next }), dirty: Object.assign({}, f.dirty, { access: true }), err: Object.assign({}, f.err, { access: undefined }) }) })
          // The item page changes « Allowed for » one grant at a time, saved at once (/kybernos-vault/grant, the same call as a team's or a workspace's Vault page): no form, nothing revealed.
          const flipGrant = async (e, g, on, allWorkspaces = false) => {
            if (grantBusy !== '') return
            if (e.kind === 's3') { sayText(kt('Un bucket S3 reste dans tes propres conversations : il ne se partage pas.', 'An S3 bucket stays in your own chats: it is not shared.')); return }
            setGrantBusy(g)
            const r = await api('grant', { id: e.id, grant: g, on, updatedAt: e.updatedAt, allWorkspaces })
            if (!alive.current) return
            setGrantBusy('')
            if (r.ok === true && r.entry) { setEntries((list) => (list || []).map((x) => (x.id === e.id ? Object.assign({}, x, r.entry) : x))); reloadActivity() } else sayText(say(r))
          }
          const addOrigin = () => setForm((f) => Object.assign({}, f, { values: Object.assign({}, f.values, { origins: (f.values.origins || ['']).concat(['']) }), dirty: Object.assign({}, f.dirty, { origins: true }) }))

          const submit = async () => {
            const f = form
            if (f === null || f.busy || f.loading) return
            const editing = f.id !== null
            const E = validate(f.kind, f.values, editing, new Date(), { bucket: f.savedBucket || '' })
            if (f.kind !== 's3' && !grantsOf(f.values.access).some((g) => g === 'chats' || isTeamG(g))) {
              E.access = kt('Sélectionne tes conversations ou au moins une Agent Team.', 'Select your chats or at least one Agent Team.')
              setAccessEdit(true)
            }
            if (Object.keys(E).length > 0) { setForm(Object.assign({}, f, { err: E })); return }
            const v = f.values
            const origins = (v.origins || []).map((o) => String(o).trim()).filter(Boolean)
            let body
            if (!editing) {
              const secret = f.kind === 's3' ? { bucket: v.bucket.trim(), accessKeyId: v.accessKeyId.trim(), secretAccessKey: v.secretAccessKey.trim() } : (f.kind === 'login' ? { username: v.user.trim(), password: v.pw } : (f.kind === 'card' ? { holder: v.holder.trim(), number: v.number.replace(/[\s-]/g, ''), expiry: v.expiry.trim() } : { value: v.value }))
              if (f.kind === 'card') { const code = cleanCode(v.cvv); if (code !== '') secret.cvv = code; if (code !== '' && v.payMode === 'auto') { secret.payMode = 'auto'; secret.autoLimit = parseLimit(v.autoLimit); secret.currency = v.currency.trim().toUpperCase() } }
              body = { kind: f.kind, name: v.name.trim(), secret, access: f.kind === 's3' ? ['chats'] : v.access }
              if (f.kind === 'login' || f.kind === 'apikey') body.origins = origins
              if (v.note !== '') body.note = v.note
              if (f.kind === 'login' && v.totp.trim() !== '') body.totp = v.totp.trim()
            } else {
              body = { id: f.id }
              const d = f.dirty
              if (d.name) body.name = v.name.trim()
              if (d.access && f.kind !== 's3') {
                body.access = v.access; body.updatedAt = f.updatedAt
                body.allWorkspaces = f.allWorkspaces === true && !v.access.some(isSpaceG)
              }
              if (f.kind === 's3') body.access = ['chats'] // owner only, whatever the saved entry used to say
              if ((f.kind === 'login' || f.kind === 'apikey') && d.origins) body.origins = origins
              if (d.note) body.note = v.note
              if (f.kind === 'login' && d.totp) body.totp = v.totp.trim()
              const secret = {}
              if (f.kind === 'login') { if (d.user) secret.username = v.user.trim(); if (d.pw && v.pw !== '') secret.password = v.pw }
              if (f.kind === 's3') {
                const bucket = v.bucket.trim(); const id = v.accessKeyId.trim(); const key = v.secretAccessKey.trim()
                // Leaving everything alone omits the whole secret; otherwise all three travel together.
                if (id !== '' || key !== '' || bucket !== String(f.savedBucket || '').trim()) { secret.bucket = bucket; secret.accessKeyId = id; secret.secretAccessKey = key }
              }
              if (f.kind === 'card') {
                if (d.holder) secret.holder = v.holder.trim(); if (d.number && v.number !== '') secret.number = v.number.replace(/[\s-]/g, ''); if (d.expiry) secret.expiry = v.expiry.trim()
                const code = cleanCode(v.cvv)
                if (v.removeCvv === true) { secret.cvv = null; secret.payMode = 'ask' } else if (d.cvv && code !== '') secret.cvv = code
                if (v.removeCvv !== true && (d.payMode || d.autoLimit || d.currency || (d.cvv && code !== '' && v.payMode === 'auto'))) { secret.payMode = v.payMode === 'auto' ? 'auto' : 'ask'; if (v.payMode === 'auto') { secret.autoLimit = parseLimit(v.autoLimit); secret.currency = v.currency.trim().toUpperCase() } else secret.currency = null }
              }
              if (f.kind === 'apikey' || f.kind === 'secret') { if (d.value && v.value !== '') secret.value = v.value }
              if (Object.keys(secret).length > 0) body.secret = secret
              if (Object.keys(body).length === 1) { setForm(null); setPane('detail'); return }
            }
            setForm(Object.assign({}, f, { busy: true }))
            const r = await api(editing ? 'update' : 'add', body)
            if (!alive.current) return
            if (r.ok !== true) {
              setForm((cur) => (cur === null ? cur : Object.assign({}, cur, { busy: false, err: r.field ? { [r.field]: say(r) } : { _top: say(r) } })))
              return
            }
            const id = r.entry && r.entry.id
            select(id || null)
            // A login or a key was saved: its site is asked for its icon (once, by the host) when the list comes back. The page asks again for this site even if it asked before.
            const savedOrigin = origins.length > 0 ? readOrigin(origins[0]) : null
            if (id && savedOrigin !== null && caps.icons !== false) { iconAsked.current[savedOrigin] = undefined; setIcons((m) => { if (m[savedOrigin] !== null) return m; const n = Object.assign({}, m); delete n[savedOrigin]; return n }) }
            await load()
            if (Array.isArray(r.warnings) && r.warnings.length > 0) say2('Enregistré, mais cette version du coffre ne garde ni les sites en plus ni la note.', 'Saved, but this version of the vault does not keep the extra sites or the note.')
            else say2('Enregistré dans le coffre.', 'Saved to the vault.')
            if (id && savedOrigin !== null && caps.icons !== false) wantIcon(savedOrigin, id) // the same answer the list's own look gets: kept icon, or the site is asked once
          }

          const doDelete = async () => {
            const e = entries.filter((x) => x.id === sel)[0]
            if (e === undefined) return
            setBusy(true)
            const r = await api('remove', { id: e.id })
            setBusy(false)
            if (r.ok !== true) { sayText(say(r)); return }
            setDelAsk(false); setSel(null); await load(); say2('Supprimé.', 'Deleted.')
          }

          // ── import ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
          const startImport = () => { setMenu(false); setSel(null); setForm(null); setImp({ fileName: '', format: undefined, preview: null, busy: false, error: '' }); setPane('import'); importText.current = null }
          const previewImport = async (format) => {
            if (importText.current === null) return
            setImp((i) => Object.assign({}, i, { busy: true, error: '', format }))
            const r = await api('import', Object.assign({ text: importText.current, dryRun: true }, format === undefined ? {} : { format }))
            if (!alive.current) return
            if (r.ok !== true) {
              if (r.error === 'not_implemented') setCaps((c) => Object.assign({}, c, { importCsv: false }))
              setImp((i) => Object.assign({}, i, { busy: false, preview: null, error: r.error === 'not_implemented' ? kt('L’import n’est pas encore disponible dans cette version.', 'Import is not available in this version yet.') : say(r) }))
              return
            }
            setImp((i) => Object.assign({}, i, { busy: false, preview: r }))
          }
          const pickFile = async (file) => {
            if (!file) return
            if (file.size > 900 * 1024) { setImp((i) => Object.assign({}, i, { error: say({ error: 'too_large' }), preview: null })); return }
            let text = ''
            try { text = await file.text() } catch (e) { setImp((i) => Object.assign({}, i, { error: kt('Ce fichier n’a pas pu être lu.', 'This file could not be read.') })); return }
            importText.current = text
            setImp((i) => Object.assign({}, i, { fileName: file.name, preview: null, error: '' }))
            await previewImport(imp ? imp.format : undefined)
          }
          const doImport = async () => {
            if (importText.current === null || imp === null || imp.preview === null) return
            setImp((i) => Object.assign({}, i, { busy: true, error: '' }))
            const r = await api('import', Object.assign({ text: importText.current, dryRun: false }, imp.format === undefined ? {} : { format: imp.format }))
            if (!alive.current) return
            if (r.ok !== true) { setImp((i) => Object.assign({}, i, { busy: false, error: say(r) })); return }
            importText.current = null
            setImp(null); setPane('detail')
            await load()
            sayText(kt(r.added + ' élément' + (r.added > 1 ? 's' : '') + ' importé' + (r.added > 1 ? 's' : '') + '. Pense à supprimer le fichier CSV.', r.added + ' item' + (r.added === 1 ? '' : 's') + ' imported. Remember to delete the CSV file.'))
          }

          // ── kit, lock, unlock ───────────────────────────────────────────────────────────────────────────────────────────────────
          // ── the assistant's own browser ────────────────────────────────────────────────────────────
          const loadBrowser = useCallback(async () => { const r = await api('browser/status'); if (alive.current) setBr(r) }, [])
          useEffect(() => {
            if (pane !== 'browser') return undefined
            loadBrowser()
            const i = setInterval(loadBrowser, 4000)
            return () => clearInterval(i)
          }, [pane, loadBrowser])
          const openBrowser = () => { setMenu(false); setSel(null); setForm(null); setImp(null); setBrForget(false); setPane('browser') }
          /** One press of a button of the browser pane: one request, never repeated; the answer is a sentence on error, a line of thanks on success. */
          const brAct = async (path, body, thanks) => {
            if (busy) return null
            setBusy(true)
            const r = await api('browser/' + path, body || {})
            if (!alive.current) return r
            setBusy(false)
            if (r.ok !== true) sayText(say(r))
            else if (thanks) say2(thanks[0], thanks[1])
            loadBrowser()
            reloadActivity()
            return r
          }
          const brOwnerOpen = async () => { const r = await brAct('owner-open', { url: brUrl.trim() }); if (r !== null && r.ok === true) setBrUrl('') }
          const brOwnerSave = async () => {
            const r = await brAct('owner-save', { name: brName.trim() })
            if (r === null || r.ok !== true) return
            if (r.saved === true) { setBrName(''); say2('Compte enregistré dans le coffre.', 'Login saved in the vault.'); load() } else sayText(kt('Ce compte est déjà dans le coffre.', 'This login is already in the vault.'))
          }
          const brOwnerDone = async () => { await brAct('owner-done', {}, ['L’assistant reprend la main. Tu restes connecté dans ce navigateur.', 'The assistant has the browser back. You stay signed in there.']) }
          const brForgetNow = async () => { setBrForget(false); await brAct('forget', { confirm: true }, ['Les sessions du navigateur sont oubliées.', 'The browser’s sessions are forgotten.']) }
          const openKit = () => { setMenu(false); setSel(null); setForm(null); setPane('kit'); setConfirm({ id: 'kit', field: 'kit', then: 'show' }) }
          const showKit = async () => {
            const epoch = revealEpoch.current
            setConfirm(null)
            const r = await api('kit', { confirm: true })
            if (!alive.current || epoch !== revealEpoch.current) return
            if (r.ok !== true) { sayText(say(r)); return }
            setKit({ value: r.kit, until: Date.now() + SHOW_MS })
            setReloadNotices(n => n + 1)
            clearTimeout(timers.current.kit); timers.current.kit = setTimeout(() => { if (alive.current) setKit(null) }, SHOW_MS)
            reloadActivity()
          }
          const doLock = async () => { hideAll(); setConfirm(null); const r = await api('lock', {}); if (r.ok === true) { back(); setActions(null); setNotices(null); await load() } else sayText(say(r)) }
          const doUnlock = async () => {
            const input = passRef.current
            const phrase = input ? input.value : ''
            if (phrase.length < 10) { setLockErr(kt('Au moins 10 caractères.', 'At least 10 characters.')); return }
            setBusy(true)
            const r = await api('unlock', { passphrase: phrase })
            setBusy(false)
            if (input) input.value = ''
            if (r.ok !== true) { setLockErr(say(r)); return }
            setLockErr(''); await load()
          }

          const doRecover = async () => {
            const input = kitRef.current
            const kit = input ? input.value.replace(/\s+/g, '').toUpperCase() : ''
            if (!/^KBV1-/.test(kit)) { setKitErr(kt('Le kit commence par KBV1-.', 'The kit starts with KBV1-.')); return }
            setBusy(true)
            const r = await api('recover', { kit })
            setBusy(false)
            if (r.ok !== true) { setKitErr(say(r)); return }
            if (input) input.value = ''
            setKitErr(''); setKitAsk(false); await load()
          }
          /** « I have my recovery kit »: a link, then one field and one button. The kit never stays on the page once used. */
          const RecoverBox = () => kitAsk
            ? h('div', { className: 'kbvlt-recover', 'data-kb': 'vault-recover' },
                h('p', null, kt('Colle ou tape ton kit de secours (KBV1-…). Il rouvre ce coffre ; il ne sert pas pour un autre.', 'Paste or type your recovery kit (KBV1-…). It reopens this vault; it does not work for another one.')),
                h('input', { className: 'in kbvlt-mono', ref: kitRef, 'data-kb': 'vault-kit-input', type: 'password', autoComplete: 'off', spellCheck: false, 'aria-label': kt('Kit de secours', 'Recovery kit'), placeholder: 'KBV1-…', onKeyDown: (ev) => { if (ev.key === 'Enter') doRecover() } }),
                kitErr ? h('p', { className: 'kbvlt-err', role: 'alert' }, kitErr) : null,
                h('div', { className: 'kbvlt-recover-acts' },
                  h('button', { type: 'button', className: 'kbvlt-btn pri', 'data-act': 'recover', disabled: busy, onClick: doRecover }, kt('Rouvrir avec le kit', 'Reopen with the kit')),
                  h('button', { type: 'button', className: 'kbvlt-btn', 'data-act': 'recover-cancel', onClick: () => { setKitAsk(false); setKitErr('') } }, kt('Annuler', 'Cancel'))))
            : h('button', { type: 'button', className: 'kbvlt-link', 'data-act': 'recover-open', onClick: () => { setKitAsk(true); setKitErr('') } }, kt('J’ai mon kit de secours', 'I have my recovery kit'))

          // ── drawing ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
          const openDoc = () => { setHelp(false); setSel(null); setForm(null); setImp(null); setPane('doc') }
          const helpTitle = () => {
            const T = window.__KB_HELP__ && window.__KB_HELP__.Title
            const action = { label: kt('Lire la documentation détaillée', 'Read the detailed documentation'), onClick: openDoc }
            if (T) return pageHead({ as: 'h1', className: 'kbvlt-h1', title: kt('Coffre', 'Vault'), id: 'kybernos-vault', action })
            return h('h1', { className: 'kbvlt-h1f', 'data-kb-pop': '1' }, svg('key', 'kbvlt-h1ico'), kt('Coffre', 'Vault'),
              h('button', { type: 'button', className: 'kbvlt-i', 'data-kb': 'vault-help', 'aria-label': kt('Comment ça marche', 'How it works'), 'aria-expanded': help, onClick: () => setHelp(!help) }, 'i'),
              help ? h('div', { className: 'kbvlt-pop', 'data-kb': 'vault-help-card' },
                h('h3', null, kt('Comment le coffre protège tes secrets', 'How the vault protects your secrets')),
                h('ol', null,
                  h('li', null, h('b', null, kt('Chiffré avant d’être écrit.', 'Sealed before it is written.')), ' ', kt('Chaque valeur est scellée (AES-256) avec une clé qui reste sur cet ordinateur.', 'Every value is encrypted (AES-256) with a key that stays on this computer.')),
                  h('li', null, h('b', null, kt('Aucune copie ailleurs.', 'No copy anywhere else.')), ' ', kt('La clé est dans le Trousseau du Mac, dans un fichier ou dérivée de ta phrase secrète : rien ne part chez Kybernos.', 'The key is in the Mac Keychain, in a file or derived from your passphrase: nothing goes to Kybernos.')),
                  h('li', null, h('b', null, kt('L’assistant ne voit pas les valeurs.', 'The assistant does not see the values.')), ' ', kt('Il demande l’action, le coffre la fait : jamais un mot de passe ni un numéro de carte.', 'It asks for the action, the vault does it: never a password or a card number.')),
                  h('li', null, h('b', null, kt('Un identifiant, un site.', 'One login, one site.')), ' ', kt('Il ne sert que sur son adresse exacte. Le code de sécurité d’une carte n’est gardé que si tu le demandes.', 'It only works on its exact address. A card’s security code is only kept if you ask for it.'))),
                h('a', { role: 'button', tabIndex: 0, 'data-act': 'doc', onClick: action.onClick, onKeyDown: (ev) => { if (ev.key === 'Enter') action.onClick() } }, action.label + ' →')) : null)
          }

          const KeyBanner = () => {
            const src = status && status.keySource
            if (status !== null && status.available === false) return h('div', { className: 'kbvlt-banner warn', 'data-kb': 'vault-banner' }, h(Badge, { tone: 'warn' }, kt('Indisponible', 'Unavailable')), h('span', { className: 'grow' }, h('b', null, kt('Le coffre n’a pas pu démarrer.', 'The vault could not start.')), ' ', say(status)), h('button', { type: 'button', className: 'kbvlt-btn sm', 'data-act': 'retry', onClick: () => { setStatus(null); load() } }, kt('Réessayer', 'Try again')))
            if (src === 'keychain') return h('div', { className: 'kbvlt-banner', 'data-kb': 'vault-banner' }, h(Badge, { tone: 'ok' }, kt('Clé protégée', 'Key protected')), h('span', { className: 'grow' }, h('b', null, kt('La clé est dans le Trousseau de ce Mac.', 'The key is in this Mac’s Keychain.')), ' ', kt('Rien n’est copié chez Kybernos : sans la clé ni le kit de secours, le coffre est perdu.', 'Nothing is copied to Kybernos: without the key or the recovery kit, the vault is lost.')))
            if (src === 'passphrase') return h('div', { className: 'kbvlt-banner', 'data-kb': 'vault-banner' }, h(Badge, { tone: 'ok' }, kt('Phrase secrète', 'Passphrase')), h('span', { className: 'grow' }, h('b', null, kt('La clé n’existe que dans la mémoire du coffre, quand il est ouvert.', 'The key only exists in the vault’s memory while it is open.')), ' ', kt('Rien n’est écrit sur le disque.', 'Nothing is written to disk.')), h('button', { type: 'button', className: 'kbvlt-btn sm', 'data-act': 'lock', onClick: doLock }, kt('Verrouiller', 'Lock')))
            if (src === 'env') return h('div', { className: 'kbvlt-banner', 'data-kb': 'vault-banner' }, h(Badge, null, kt('Clé fournie', 'Key provided')), h('span', { className: 'grow' }, h('b', null, kt('La clé est fournie par l’environnement de ce serveur.', 'The key is given by this server’s environment.')), ' ', kt('Elle n’est pas écrite par Kybernos.', 'Kybernos does not write it anywhere.')))
            return h('div', { className: 'kbvlt-banner warn', 'data-kb': 'vault-banner' }, h(Badge, { tone: 'warn' }, kt('Protection de base', 'Basic protection')), h('span', { className: 'grow' }, h('b', null, kt('Tes secrets sont chiffrés, et leur clé est gardée sur cet ordinateur.', 'Your secrets are encrypted, and their key is kept on this computer.')), ' ', kt('Cela protège contre un disque volé ou un autre utilisateur, pas contre un programme qui tourne sous ton compte.', 'That protects against a stolen disk or another user, not against a program running as you.')))
          }

          const ConfirmBar = ({ onYes, onNo, danger, text, yes }) => h('div', { key: 'confirm', className: 'kbvlt-confirm', role: 'group', 'data-kb': 'vault-confirm' },
            h('span', { className: 'grow' }, text),
            h('button', { type: 'button', className: 'kbvlt-btn sm ' + (danger ? 'danger' : 'pri'), 'data-act': 'confirm', disabled: busy, onClick: onYes }, yes),
            h('button', { type: 'button', className: 'kbvlt-btn sm', 'data-act': 'cancel-confirm', onClick: onNo }, kt('Annuler', 'Cancel')))
          const confirmText = () => kt('Confirme que c’est toi. Ce n’est pas Touch ID ni le mot de passe du Mac : seule ta session Kybernos est vérifiée, pour l’instant. C’est écrit dans le journal ; l’assistant ne voit pas cet écran.', 'Confirm it is you. This is not Touch ID or the Mac password: only your Kybernos session is checked, for now. It is written to the log; the assistant does not see this screen.')

          /** A line of the item: a label, a value (masked until the eye), an eye and a copy button. `kind`: 'secret' (confirmation), 'plain' (a detail of the item), 'static' (already known: no button). */
          const Row = ({ key: rowKey, e, field, label, masked, kind, mono }) => {
            const key = keyed(e.id, field)
            const v = shown[key]
            const pending = confirm !== null && confirm.id === e.id && confirm.field === field
            let body
            if (field === 'totp') { const view = totpView(v === undefined ? null : v, Date.now()); body = view === null ? h('span', { className: 'kbvlt-mono' }, masked) : h('span', { className: 'kbvlt-mono', 'data-kb': 'vault-totp' }, view.text, ' ', h('span', { className: 'kbvlt-dsub' }, '· ' + kt('se renouvelle dans ', 'renews in ') + view.renews + ' s')) }
            else body = v === undefined ? h('span', { className: 'kbvlt-mono' }, masked) : h('span', { className: mono ? 'kbvlt-mono' : '', 'data-kb': 'vault-shown' }, v === '' ? kt('Rien d’enregistré.', 'Nothing saved.') : (field === 'number' ? groupNumber(v) : v))
            return h('div', { key: rowKey, className: 'kbvlt-frow' },
              h('div', { className: 'kbvlt-f', 'data-kb': 'vault-field', 'data-field': field },
                h('span', { className: 'kbvlt-fl' }, label),
                h('span', { className: 'kbvlt-fv' }, body),
                h('span', { className: 'kbvlt-fa' },
                  h('button', { type: 'button', className: 'kbvlt-ib', 'data-act': 'eye', 'data-field': field, 'aria-label': v === undefined ? kt('Afficher', 'Show') : kt('Masquer', 'Hide'), onClick: () => onEye(e, field) }, svg(v === undefined ? 'eye' : 'eyeoff')),
                  kind === 'note' ? null : h('button', { type: 'button', className: 'kbvlt-ib', 'data-act': 'copy', 'data-field': field, 'aria-label': kt('Copier', 'Copy'), onClick: () => onCopy(e, field) }, svg('copy')))),
              pending ? ConfirmBar({ text: confirmText(), yes: kt('Confirmer', 'Confirm'), onYes: runConfirmed, onNo: () => setConfirm(null) }) : null)
          }
          const Static = ({ key, label, mute }, children) => h('div', { key, className: 'kbvlt-f' }, h('span', { className: 'kbvlt-fl' }, label), h('span', { className: 'kbvlt-fv', style: mute ? { color: 'var(--dsw-alias-label-secondary)' } : undefined }, children))

          // Who used an item (the `by` of the activity, vault-access.mjs callerLabel: « direct team:x ws:y », « door », « messaging+sub »…), in words.
          const whoLabel = (by) => {
            if (typeof by !== 'string' || by === '') return ''
            const parts = by.split(' ')
            const head = parts[0].split('+')
            const via = { direct: kt('ta conversation', 'your chat'), door: 'Kaby MCP', messaging: kt('Telegram ou WhatsApp', 'Telegram or WhatsApp'), cloud: kt('un ordinateur cloud', 'a cloud computer'), automation: kt('une automatisation', 'an automation') }[head[0]] || head[0]
            const team = (parts.filter((x) => x.indexOf('team:') === 0)[0] || '').slice(5)
            let t = team !== '' ? team.split(',').map((id) => grantLabel('team:' + id)).join(', ') + kt(', depuis ', ', from ') + via : via
            if (head[1] === 'sub') t = kt('un sous-agent, depuis ', 'a sub-agent, from ') + t
            return kt('par ', 'by ') + t
          }
          const ActivityList = ({ rows, withItem }) => {
            if (rows.length === 0) return h('p', { className: 'kbvlt-hint' }, kt('Rien pour l’instant. Chaque usage par l’assistant, chaque affichage et chaque modification apparaîtront ici.', 'Nothing yet. Every use by the assistant, every reveal and every change will show here.'))
            const nameOf = (id) => { const x = entries.filter((y) => y.id === id)[0]; return x ? x.name : '' }
            return h('div', { className: 'kbvlt-act', 'data-kb': 'vault-activity' }, rows.map((r) => {
              const d = describeActivity(r, nameOf)
              if (r.purpose === 'scw-servers-par1') {
                const task = [...(actions?.tasks || []), ...(actions?.grants || [])].find(x => (x.taskId || x.id) === r.task)
                const space = r.reason || String(r.by || '').split('ws:')[1]
                d.why = [task?.name || task?.label || kt('Tâche', 'Task') + ' …' + String(r.task || '').slice(-6), scopes?.workspaces?.find(x => x.id === space)?.name, d.why].filter(Boolean).join(' · ')
              }
              return h('div', { className: 'kbvlt-act-row', key: r.id },
                svg('key', 'kbvlt-ico'),
                h('span', null, d.text, h('small', null, when(r.at) + (whoLabel(r.by) !== '' ? ' · ' + whoLabel(r.by) : '') + (d.why !== '' ? ' · ' + d.why : ''))),
                h(Badge, { tone: d.tag }, d.by))
            }))
          }

          const Detail = () => {
            const e = entries.filter((x) => x.id === sel)[0]
            if (e === undefined) {
              if (entries.length === 0) return h('div', { className: 'kbvlt-empty', 'data-kb': 'vault-empty' }, h('p', null, h('b', null, kt('Le coffre est vide.', 'The vault is empty.'))), h('p', null, kt('Ajoute un identifiant, une clé d’API, un secret, une carte ou un bucket S3. Ils sont chiffrés sur cet ordinateur et l’assistant ne voit jamais leurs valeurs.', 'Add a login, an API key, a secret, a card or an S3 bucket. They are encrypted on this computer and the assistant never sees their values.')), h('div', { className: 'kbvlt-chips' }, KINDS.map((k) => h('button', { type: 'button', key: k, className: 'kbvlt-btn sm', 'data-act': 'new', 'data-v': k, onClick: () => newForm(k) }, kindLabel(k)))))
              return h('div', { className: 'kbvlt-empty' }, h('p', null, kt('Choisis un élément à gauche, ou ajoute-en un.', 'Pick an item on the left, or add one.')))
            }
            const origins = (e.origins && e.origins.length ? e.origins : (e.origin ? [e.origin] : []))
            const mine = activity.filter((r) => r.itemId === e.id).slice(0, 12)
            const rows = []
            if (e.kind === 'login') {
              rows.push(Row({ key: 'u', e, field: 'username', label: kt('Identifiant ou e-mail', 'Username or email'), masked: (e.hint || '') + '••••••', kind: 'plain' }))
              rows.push(Row({ key: 'p', e, field: 'password', label: kt('Mot de passe', 'Password'), masked: '••••••••••', kind: 'secret', mono: true }))
              if (e.hasTotp === true && caps.totp !== false) rows.push(Row({ key: 't', e, field: 'totp', label: kt('Code à 6 chiffres (2FA)', '6-digit code (2FA)'), masked: '••• •••', kind: 'secret', mono: true }))
              rows.push(Static({ key: 'o', label: kt('Sites autorisés', 'Allowed sites') }, origins.map((o, i) => h('div', { key: i }, o))))
            }
            if (e.kind === 'apikey') { rows.push(Row({ key: 'v', e, field: 'value', label: kt('Clé', 'Key'), masked: '••••••••••••', kind: 'secret', mono: true })); rows.push(Static({ key: 'o', label: kt('Service autorisé', 'Allowed service') }, origins.length > 0 ? origins.map((o, i) => h('div', { key: i }, o)) : kt('Aucun site autorisé pour les requêtes web.', 'No site is allowed for web requests.'))) }
            if (e.kind === 'secret') rows.push(Row({ key: 'v', e, field: 'value', label: kt('Valeur', 'Value'), masked: '••••••••••••', kind: 'secret', mono: true }))
            if (e.kind === 's3') {
              // The summary carries the bucket name only: credentials are never revealed, copied or put back in the editor.
              rows.push(Static({ key: 'b', label: 'Bucket' }, e.bucket || '—'))
              rows.push(Static({ key: 'ep', label: kt('Point de terminaison (Scaleway Paris)', 'Endpoint (Scaleway Paris)') }, h('span', { className: 'kbvlt-mono', 'data-kb': 'vault-s3-endpoint' }, S3_HOST)))
              rows.push(Static({ key: 'ak', label: kt('Clé d’accès (Access Key ID)', 'Access Key ID'), mute: true }, '••••••••••••'))
              rows.push(Static({ key: 'sk', label: kt('Clé secrète (Secret Key)', 'Secret Key'), mute: true }, '••••••••••••'))
            }
            if (e.kind === 'card') {
              rows.push(e.holder ? Static({ key: 'h', label: kt('Titulaire', 'Holder') }, e.holder) : Row({ key: 'h', e, field: 'holder', label: kt('Titulaire', 'Holder'), masked: '••••••', kind: 'plain' }))
              rows.push(Row({ key: 'n', e, field: 'number', label: kt('Numéro', 'Number'), masked: maskedNumber(e), kind: 'secret', mono: true }))
              rows.push(e.expiry ? Static({ key: 'x', label: kt('Expire', 'Expires') }, e.expiry) : Row({ key: 'x', e, field: 'expiry', label: kt('Expire', 'Expires'), masked: '••/••', kind: 'plain' }))
              rows.push(e.hasCvv === true
                ? Row({ key: 'c', e, field: 'cvv', label: kt('Code de sécurité', 'Security code'), masked: '•••', kind: 'secret', mono: true })
                : Static({ key: 'c', label: kt('Code de sécurité', 'Security code'), mute: true }, kt('Non enregistré : il te sera demandé à chaque paiement.', 'Not saved: you will be asked for it for each payment.')))
              rows.push(Static({ key: 'm', label: kt('Paiement avec cette carte', 'Paying with this card'), mute: e.payMode !== 'auto' }, e.payMode === 'auto'
                ? kt('Automatique, jusqu’à ' + limitText(e.autoLimit) + (e.currency ? ' ' + e.currency : '') + ' par paiement' + (e.currency ? '' : ' (devise non indiquée : je te demande toujours)') + '. Au-dessus, la demande d’approbation s’affiche.', 'Automatic, up to ' + limitText(e.autoLimit) + (e.currency ? ' ' + e.currency : '') + ' per payment' + (e.currency ? '' : ' (no currency set: I always ask)') + '. Above that, the approval request shows.')
                : kt('Je te demande à chaque paiement.', 'I ask you for each payment.')))
            }
            rows.push(Row({ key: 'note', e, field: 'note', label: 'Note', masked: '••••••••', kind: 'note' }))
            const tabs = [['overview', kt('Aperçu', 'Overview')], ['who', kt('Qui peut l’utiliser ?', 'Who Can Use It')], ['log', kt('Activité', 'Activity')], ['settings', kt('Réglages', 'Settings')]]
            const itemPage = (id) => { hideAll(); setConfirm(null); setDelAsk(false); setItemView(id); setAccessEdit(id === 'who'); setAccessLists({}); if (id === 'log') reloadActivity() }
            const b = brandOfEntry(e)
            return h(React.Fragment, null,
              narrow ? h('button', { type: 'button', className: 'kbvlt-btn sm kbvlt-back', 'data-act': 'back', onClick: back }, '← ', kt('Retour', 'Back')) : null,
              h('div', { className: 'kbvlt-dhead' }, h(Tile, { entry: e, big: true, icons }), h('div', { style: { flex: 1, minWidth: 0 } }, h('h2', { className: 'kbvlt-dtitle', 'data-kb': 'vault-title' }, e.name), h('span', { className: 'kbvlt-dsub' }, kindLabel(e.kind) + (origins[0] ? ' · ' + hostOf(origins[0]) : (e.kind === 'card' && b ? ' · ' + b.name : (e.kind === 's3' && e.bucket ? ' · ' + e.bucket : ''))))), h('button', { type: 'button', className: 'kbvlt-btn', 'data-act': 'edit', onClick: () => openEdit(e) }, kt('Modifier', 'Edit'))),
              e.status === 'cannot_be_opened' ? h('div', { className: 'kbvlt-banner warn' }, h(Badge, { tone: 'bad' }, kt('Fermé', 'Locked out')), h('span', { className: 'grow' }, kt('Cet élément ne s’ouvre pas avec la clé actuelle.', 'This item cannot be opened with the current key.'))) : null,
              h('nav', { className: 'kbvlt-nav', 'aria-label': kt('Fiche', 'Item') }, tabs.map(([id, title]) => h('button', { type: 'button', key: id, 'data-act': 'item-page', 'data-v': id, 'aria-current': itemView === id ? 'page' : undefined, onClick: () => itemPage(id) }, title))),
              itemView === 'overview' || itemView === 'who' ? h('div', { className: 'kbvlt-fcard' }, itemView === 'overview' ? rows : null, AccessView({ key: 'acc', e })) : null,
              itemView === 'log' || itemView === 'overview' ? h('div', null, h('p', { className: 'kbvlt-gt', style: { marginInline: 0 } }, kt('Activité de cet élément', 'Activity of this item')), ActivityList({ rows: itemView === 'log' ? activity.filter((r) => r.itemId === e.id) : mine.slice(0, 3), withItem: false })) : null,
              itemView === 'settings' ? h('p', { className: 'kbvlt-hint' }, kt('Utilise Modifier pour changer les informations de cette fiche. La suppression est définitive.', 'Use Edit to change this item. Deletion is permanent.')) : null,
              itemView !== 'overview' && itemView !== 'settings' ? null : delAsk
                ? ConfirmBar({ danger: true, text: e.kind === 's3'
                  ? kt('Retirer cette fiche du coffre ? Le bucket et les clés chez Scaleway ne seront pas modifiés.', 'Remove this entry from the vault? This does not change the bucket or keys at Scaleway.')
                  : kt('Supprimer « ' + e.name + ' » pour de bon ? Les tâches qui s’en servaient demanderont un autre accès.', 'Delete “' + e.name + '” for good? Tasks that used it will need another access.'), yes: kt('Supprimer', 'Delete'), onYes: doDelete, onNo: () => setDelAsk(false) })
                : h('button', { type: 'button', className: 'kbvlt-link-danger', 'data-act': 'del', onClick: () => setDelAsk(true) }, e.kind === 's3' ? kt('Retirer la fiche du coffre', 'Remove entry from vault') : kt('Supprimer', 'Delete') + ' ' + kindLabel(e.kind).toLowerCase()))
          }

          const FF = ({ key, id, label, value, onChange, type, ph, after, gen, toggle, inputmode, autoFocus, maxlength, hint, autocomplete }) => {
            const err = form.err[id]
            return h('div', { key, className: 'kbvlt-ff' + (err ? ' bad' : '') },
              h('label', { htmlFor: 'kbvlt-f-' + id }, label),
              h('div', { className: 'row' },
                h('input', { id: 'kbvlt-f-' + id, 'data-kb': 'vault-in-' + id, type: type || 'text', value: value || '', placeholder: ph || '', autoComplete: autocomplete || 'off', spellCheck: false, inputMode: inputmode, 'data-1p-ignore': 'true', onChange: (ev) => onChange(ev.target.value, ev), autoFocus: autoFocus === true, maxLength: maxlength }),
                after || null,
                toggle ? h('button', { type: 'button', className: 'kbvlt-ib', 'data-act': 'toggle-pw', 'aria-label': form.pwVisible ? kt('Masquer', 'Hide') : kt('Afficher', 'Show'), onClick: () => setForm(Object.assign({}, form, { pwVisible: !form.pwVisible })) }, svg(form.pwVisible ? 'eyeoff' : 'eye')) : null,
                gen ? h('button', { type: 'button', className: 'kbvlt-ib', 'data-act': 'gen', 'aria-label': kt('Générer un mot de passe', 'Generate a password'), onClick: () => { const p = genPassword(); setForm(Object.assign({}, form, { values: Object.assign({}, form.values, { pw: p }), dirty: Object.assign({}, form.dirty, { pw: true }), pwVisible: true, err: Object.assign({}, form.err, { pw: undefined }) })) } }, svg('gen')) : null),
              err ? h('p', { className: 'kbvlt-err', role: 'alert' }, err) : (hint ? h('p', { className: 'kbvlt-hint' }, hint) : null))
          }

          /** A keystroke in the number or the expiry: regroup it and remember where the caret goes (an effect puts it back once React has drawn the new text). */
          const typeFormatted = (id, reformat) => (value, ev) => {
            const el = ev && ev.target
            const prev = form && form.values && form.values[id]
            const r = reformat(value, el && typeof el.selectionStart === 'number' ? el.selectionStart : null, prev, ev && ev.nativeEvent ? ev.nativeEvent.inputType : '')
            caretWant.current = { id, pos: r.caret }
            setField(id, r.text)
          }

          // « Allowed for » (vault-access.mjs): the owner's chats, a team, a workspace. Ids that the computer no longer has stay listed so that a save does not drop them silently.
          const grantsOf = (a) => (Array.isArray(a) ? a : ['chats'])
          const grantLabel = (g) => {
            if (g === 'chats') return kt('Mes conversations (sans équipe)', 'My chats (no team)')
            const sc = scopes || { teams: [], workspaces: [] }
            if (g.indexOf('team:') === 0) { const id = g.slice(5); const t = sc.teams.filter((x) => x.id === id)[0]; return kt('Équipe « ', 'Team “') + (t ? t.name : id) + kt(' »', '”') }
            if (g.indexOf('workspace:') === 0) { const id = g.slice(10); const w = sc.workspaces.filter((x) => x.id === id)[0]; return kt('Espace « ', 'Workspace “') + (w ? w.name : id.slice(0, 12)) + kt(' »', '”') }
            return g
          }
          // Keep the compact summary on the form and overview. Each picker has its own cursor and query.
          const isTeamG = (g) => g.indexOf('team:') === 0
          const isSpaceG = (g) => g.indexOf('workspace:') === 0
          const accessSummary = (cur) => {
            const nT = cur.filter(isTeamG).length
            const nS = cur.filter(isSpaceG).length
            return [cur.indexOf('chats') >= 0 ? kt('Mes conversations', 'My chats') : null,
              nT === 0 ? null : (nT === 1 ? kt('1 équipe', '1 team') : kt(nT + ' équipes', nT + ' teams')),
              nS === 0 ? kt('partout', 'everywhere') : (nS === 1 ? kt('1 espace', '1 workspace') : kt(nS + ' espaces', nS + ' workspaces'))].filter((x) => x !== null).join(' · ')
          }
          /** The summary line with « Edit », the chips (each with its ✕ when `canDrop` says so), or the open box. `flip(g)` adds or removes one grant. */
          const accessBody = (cur, flip, canDrop, busyG, kind) => {
            const sc = scopes || { teams: [], workspaces: [] }
            const chosen = new Set(cur)
            const personal = kind === 'card' || kind === 'secret'
            const request = g => {
              if (isSpaceG(g) && chosen.has(g) && cur.filter(isSpaceG).length === 1) { setWiden(g); return }
              setWiden(null); flip(g)
            }
            const opt = (g, label) => h('button', { type: 'button', key: g, className: 'kbvlt-opt', role: 'switch', 'data-act': 'grant', 'data-v': g, 'aria-checked': chosen.has(g), disabled: busyG !== '' || (chosen.has(g) && !canDrop(g)) || (personal && isTeamG(g) && !chosen.has(g)), onClick: () => request(g) },
              h('span', null, label), h('span', { className: 'kbvlt-box', 'aria-hidden': 'true' }))
            const group = (id, title, placeholder) => {
              const spaces = id === 'spaces', prefix = spaces ? 'workspace:' : 'team:'
              const names = new Map((spaces ? sc.workspaces : sc.teams).map((item) => [prefix + item.id, item.name]))
              const checked = cur.filter(spaces ? isSpaceG : isTeamG)
              for (const g of checked) if (!names.has(g)) names.set(g, grantLabel(g))
              const { query = '', page = 0 } = accessLists[id] || {}
              const update = (query, page) => setAccessLists((prev) => ({ ...prev, [id]: { query, page } }))
              const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
              const term = fold(query.trim()), size = 2
              const shown = [...names].filter(([, label]) => fold(label).includes(term))
              const last = Math.max(0, Math.ceil(shown.length / size) - 1), index = Math.min(page, last), start = index * size
              const arrow = (step, text) => h('button', { type: 'button', className: 'kbvlt-btn sm', 'data-act': step < 0 ? 'grant-prev' : 'grant-next', 'data-v': id, 'aria-label': text + ' · ' + title, disabled: step < 0 ? index === 0 : index === last, onClick: () => update(query, index + step) }, step < 0 ? '←' : '→')
              const count = checked.length
              return h('section', { key: id, className: 'kbvlt-grp', 'data-kb': 'vault-access-group', 'data-group': id, 'aria-label': title },
                h('h4', null, title, h('span', { className: 'kbvlt-gn', role: 'status' }, count + kt(count === 1 ? ' sélectionné' : ' sélectionnés', ' selected'))),
                h('input', { type: 'search', className: 'kbvlt-accq', 'data-kb': 'vault-access-' + id, value: query, placeholder, 'aria-label': placeholder, onChange: (ev) => update(ev.target.value, 0) }),
                shown.length ? shown.slice(start, start + size).map(([g, label]) => opt(g, label)) : h('p', { className: 'kbvlt-hint', role: 'status' }, scopes === null ? kt('Chargement…', 'Loading…') : sc.failed ? kt('Liste indisponible.', 'List unavailable.') : term ? kt('Aucun résultat.', 'No results.') : spaces ? kt('Aucun espace.', 'No workspaces.') : kt('Aucune Agent Team.', 'No Agent Teams.')),
                last > 0 ? h('div', { className: 'kbvlt-pager' }, h('span', { 'aria-live': 'polite' }, (start + 1) + '–' + Math.min(shown.length, start + size) + kt(' sur ', ' of ') + shown.length), arrow(-1, kt('Page précédente', 'Previous page')), arrow(1, kt('Page suivante', 'Next page'))) : null,
                h('p', { className: 'kbvlt-hint' }, spaces ? (count ? kt('Uniquement dans les espaces sélectionnés.', 'Available only in selected workspaces.') : kt('Sans sélection, tous les espaces sont autorisés.', 'No selection: available in all workspaces.')) : kt('L’accès inclut le responsable et les membres de chaque équipe sélectionnée.', 'Access includes the lead and members of each selected Agent Team.')))
            }
            return h(React.Fragment, null,
              h('div', { className: 'kbvlt-acc-sum' },
                h('span', { 'data-kb': 'vault-access-summary' }, accessSummary(cur)),
                h('button', { type: 'button', className: 'kbvlt-btn sm', 'data-act': 'grant-edit', 'aria-expanded': accessEdit ? 'true' : 'false', onClick: () => { hideAll(); setConfirm(null); setAccessEdit(!accessEdit); setAccessLists({}) } }, accessEdit ? kt('Fermer', 'Close') : kt('Modifier', 'Edit'))),
              accessEdit ? null : h('div', { className: 'kbvlt-chips', role: 'list' }, cur.map((g) => h('span', { key: g, role: 'listitem', className: 'kbvlt-chip grant on', 'data-kb': 'vault-access-chosen' }, h('span', { 'data-kb': 'vault-grant' }, grantLabel(g)),
                canDrop(g) ? h('button', { type: 'button', className: 'kbvlt-x', 'data-act': 'grant-remove', 'data-v': g, disabled: busyG !== '', 'aria-label': kt('Retirer ', 'Remove ') + grantLabel(g), onClick: () => request(g) }, '✕') : null))),
              accessEdit ? h('div', { className: 'kbvlt-accbox', 'data-kb': 'vault-access-box' },
                opt('chats', kt('Mes conversations', 'My chats')),
                personal ? h('p', { className: 'kbvlt-hint' }, kind === 'card' ? kt('Aucun nouveau partage avec une équipe. Une automatisation ne peut jamais payer.', 'No new team access. Automations can never pay.') : kt('Secret local : une commande approuvée dans ta conversation peut l’utiliser. Aucun nouvel accès équipe.', 'Local secret: an approved command in your own chat can use it. No new team access.')) : null,
                personal && cur.some(isTeamG) ? h('p', { className: 'kbvlt-hint' }, kt('Anciens droits conservés. Tu peux les retirer ici.', 'Existing permissions were retained. You can remove them here.')) : null,
                !personal || cur.some(isTeamG) ? group('teams', 'Agent Teams', kt('Rechercher une Agent Team', 'Search Agent Teams')) : null,
                group('spaces', kt('Uniquement dans ces espaces', 'Only in These Workspaces'), kt('Rechercher un espace', 'Search workspaces'))) : null,
              widen && chosen.has(widen) ? ConfirmBar({ text: kt('Retirer le dernier espace rend cet élément utilisable dans tous les espaces, y compris les futurs. Continuer ?', 'Removing the last restriction allows use in all current and future workspaces. Continue?'), yes: kt('Tous les espaces', 'All workspaces'), onNo: () => setWiden(null), onYes: () => { setWiden(null); flip(widen, true) } }) : null)
          }
          const AccessCard = () => {
            if (form.kind === 's3') return h('div', { className: 'kbvlt-fcard', 'data-kb': 'vault-access' },
              h('div', { className: 'kbvlt-ff' },
                h('label', null, kt('Autorisé pour', 'Allowed for')),
                h('div', { className: 'kbvlt-chips', 'data-kb': 'vault-access-owner' }, h('span', { className: 'kbvlt-chip grant on' }, kt('Mes conversations (sans équipe)', 'My chats (no team)'))),
                h('p', { className: 'kbvlt-hint' }, kt('Un bucket S3 reste dans tes propres conversations : ni équipe, ni espace, ni partage global.', 'An S3 bucket stays in your own chats: no team, no workspace, no global sharing.'))))
            const cur = grantsOf(form.values.access)
            const err = form.err.access
            return h('div', { className: 'kbvlt-fcard', 'data-kb': 'vault-access' },
              h('div', { className: 'kbvlt-ff' + (err ? ' bad' : '') },
                h('label', null, kt('Autorisé pour', 'Allowed for')),
                accessBody(cur, (g, all) => { toggleGrant(g); if (isSpaceG(g)) setForm(f => ({ ...f, allWorkspaces: all === true })) }, () => true, form.busy ? 'saving' : '', form.kind),
                err ? h('p', { className: 'kbvlt-err', role: 'alert' }, err) : h('p', { className: 'kbvlt-hint' }, kt('Ces choix s’appliquent après enregistrement. Un espace limite l’accès, il ne l’accorde pas.', 'Changes apply when you save. A workspace limits access; it does not grant it.'))))
          }
          /** « Allowed for » on the item page: the same summary, chips and box, each change saved at once. A ✕ that would leave nobody (no chats, no team) is not drawn: the host refuses it. */
          const AutomationAccess = e => {
            if (e.kind === 'login') return h('p', { className: 'kbvlt-hint' }, kt('Connexion automatique sans confirmation indisponible : une session web peut aussi modifier des données.', 'Unattended sign-in is unavailable: a web session could also change data.'))
            if (e.kind !== 'apikey') return null
            const text = kt('Automatisations', 'Automations')
            const button = (label, fn, act, primary = false) => h('button', { type: 'button', className: 'kbvlt-btn sm' + (primary ? ' pri' : ''), disabled: !!grantBusy, 'data-act': act, onClick: fn }, label)
            const panel = (...kids) => h('section', { className: 'kbvlt-auto', 'data-kb': 'vault-automation' }, h('b', null, text), ...kids)
            if (!actions || actions.entryId !== e.id) return panel(kt('Chargement…', 'Loading…'))
            if (!actions.ok || !Array.isArray(actions.grants)) return panel(kt('Accès indisponibles.', 'Permissions unavailable.'), button(kt('Réessayer', 'Retry'), () => setReloadGrants(n => n + 1), 'read-retry'))
            const { grants, tasks, origin, action } = actions
            const save = async body => {
              if (savingPermission.current || grantBusy) return
              savingPermission.current = true; setGrantBusy('automation')
              const r = await api('automation-access', { ...body, entryId: e.id })
              savingPermission.current = false
              if (!alive.current) return
              setGrantBusy(''); setReloadGrants(n => n + 1); reloadActivity()
              if (!r.ok) return say2('Modification non confirmée. Vérifie la liste.', 'Change not confirmed. Check the list.')
              say2(r.revoked ? 'Accès retiré.' : 'Lecture autorisée.', r.revoked ? 'Access revoked.' : 'Read allowed.')
            }
            const where = id => scopes?.workspaces?.find(x => x.id === id)?.name || kt('Espace', 'Workspace') + ' …' + id.slice(-6)
            const close = button(kt('Annuler', 'Cancel'), () => setPicker(null), 'read-cancel')
            if (picker?.task) {
              const { task, days } = picker
              return panel(h('b', null, task.name + ' · ' + e.name), h('span', null, readTitle()), h('span', null, origin + ' · ' + where(task.workspace) + ' · …' + task.id.slice(-6)),
                h('p', { className: 'kbvlt-hint' }, kt('Une lecture par exécution, sans nouvelle confirmation. Seul le nombre revient. Aucune modification ni paiement.', 'One read per run without another prompt. Only the count returns. No changes or payments.')),
                h('div', { className: 'kbvlt-chips' }, [7, 30, 90].map(d => h('button', { key: d, className: 'kbvlt-chip', type: 'button', 'aria-pressed': days === d, onClick: () => setPicker({ task, days: d }) }, d + kt(' jours', ' days')))),
                h('small', null, kt('Fin sans renouvellement : ', 'Expires without renewal: ') + new Date(Date.now() + days * 86400000).toLocaleDateString(lang())),
                h('div', { className: 'kbvlt-line' }, close, button(kt('Autoriser cette lecture', 'Allow this read'), () => save({ op: 'allow', taskId: task.id, revision: task.revision, workspace: task.workspace, action, origin, days, updatedAt: e.updatedAt, confirm: true }), 'read-allow', true)))
            }
            if (picker?.adding) return panel(readRows(h, tasks, picker, state => setPicker({ ...state, adding: true }), t => h('div', { key: t.id, className: 'kbvlt-line' }, h('span', null, t.name, h('small', null, where(t.workspace) + ' · …' + t.id.slice(-6))), button(kt('Examiner', 'Review'), () => setPicker({ task: t, days: 90 }), 'read-review'))), close)
            const canUse = e.origins?.includes(origin) && action === 'scw-servers-par1'
            return panel(grants.length ? readRows(h, grants.map(g => ({ ...g, name: g.label + ' · ' + where(g.workspace) })), picker, setPicker, g => grantRow(h, g, () => save({ op: 'revoke', id: g.id, taskId: g.taskId }), !!grantBusy)) : null,
              !e.origins?.length ? kt('Ajoute d’abord un site autorisé.', 'Add an allowed site first.') : !canUse ? kt('Aucune lecture automatique validée pour ce site.', 'No reviewed scheduled read for this site.') : !actions.available ? kt('Catalogue indisponible.', 'Catalog unavailable.') : !tasks.length ? kt('Aucune autre tâche locale éligible dans ces espaces.', 'No other eligible local tasks in these workspaces.') : button(kt('Autoriser une lecture', 'Allow a read'), () => setPicker({ adding: true }), 'read-add'))
          }
          const AccessView = ({ key, e }) => {
            if (e.kind === 's3') return h('div', { key, className: 'kbvlt-f kbvlt-accv kbvlt-s3-access', 'data-kb': 'vault-access-view' },
              h('span', { className: 'kbvlt-fl' }, kt('Autorisé pour', 'Allowed for')),
              h('p', { className: 'kbvlt-hint' }, kt('Tes conversations personnelles uniquement. Chaque lecture nécessite ton accord.', 'S3 bucket: only in your own chats. Each read requires your approval.')))
            const cur = grantsOf(e.access)
            const who = cur.filter((g) => g === 'chats' || isTeamG(g)).length
            const canDrop = (g) => isSpaceG(g) || who > 1
            const flip = (g, all) => {
              const on = cur.indexOf(g) < 0
              if (!on && !canDrop(g)) { sayText(kt('Il faut au moins tes conversations ou une équipe : coche-en une autre avant de retirer celle-ci.', 'At least your chats or one team is needed: tick another one before removing this one.')); return }
              void flipGrant(e, g, on, all)
            }
            return h('div', { key, className: 'kbvlt-f kbvlt-accv', 'data-kb': 'vault-access-view' },
              h('span', { className: 'kbvlt-fl' }, kt('Autorisé pour', 'Allowed for')),
              h('div', { className: 'kbvlt-fv' }, accessBody(cur, flip, canDrop, grantBusy, e.kind)),
              itemView === 'who' ? AutomationAccess(e) : actions?.entryId === e.id && actions.grants?.length ? h('button', { type: 'button', className: 'kbvlt-btn sm', onClick: () => { hideAll(); setConfirm(null); setItemView('who'); setAccessEdit(true) } }, kt('Automatisations : ', 'Automations: ') + actions.grants.length + ' ›') : null)
          }

          const Form = () => {
            const k = form.kind
            const v = form.values
            const editing = form.id !== null
            const origins = v.origins && v.origins.length ? v.origins : ['']
            const liveOrigin = (o) => {
              const n = readOrigin(o)
              if (n === null) return null
              const uri = icons[n]
              return h('span', { className: 'kbvlt-live', 'data-kb': 'vault-live-origin' }, typeof uri === 'string' ? h(Tile, { entry: { kind: 'login' }, icons, origin: n }) : h('span', { className: 'kbvlt-ico' }, svg('globe')), typeof uri === 'string' ? kt('Icône trouvée', 'Icon found') : kt('L’icône est demandée au site à l’enregistrement', 'The icon is asked from the site when you save'))
            }
            const originRows = origins.map((o, i) => FF({ key: 'o' + i, id: 'origin' + i, label: i === 0 ? kt('Sites autorisés (adresse exacte, sans le chemin)', 'Allowed sites (exact address, no path)') : kt('Autre site autorisé', 'Another allowed site'), value: o, onChange: (x) => setOrigin(i, x), ph: 'https://', after: liveOrigin(o) }))
            const addSite = origins.length < 3 ? h('div', { className: 'kbvlt-ff' }, h('button', { type: 'button', className: 'kbvlt-btn sm', style: { alignSelf: 'flex-start' }, 'data-act': 'add-origin', onClick: addOrigin }, svg('plus'), ' ' + kt('Ajouter un site', 'Add a site'))) : null
            const keep = editing ? kt('Laisse vide pour garder l’actuel', 'Leave empty to keep the current one') : ''
            let body = null
            if (k === 'login') body = h(React.Fragment, null,
              h('div', { className: 'kbvlt-fcard' },
                FF({ id: 'user', label: kt('Identifiant ou e-mail', 'Email or username'), value: v.user, onChange: (x) => setField('user', x), ph: kt('Entre l’identifiant', 'Enter email or username') }),
                FF({ id: 'pw', label: kt('Mot de passe', 'Password'), value: v.pw, onChange: (x) => setField('pw', x), type: form.pwVisible ? 'text' : 'password', gen: true, toggle: true, ph: editing ? keep : kt('Entre le mot de passe', 'Enter password') }),
                FF({ id: 'totp', label: kt('Clé secrète 2FA (TOTP, facultatif)', '2FA secret key (TOTP, optional)'), value: v.totp, onChange: (x) => setField('totp', x), type: 'password', ph: editing && form.hasTotp ? kt('Une clé est enregistrée : laisse vide pour la garder', 'A key is saved: leave empty to keep it') : kt('Colle la clé de l’application d’authentification', 'Paste the authenticator key') })),
              h('div', { className: 'kbvlt-fcard' }, originRows, addSite),
              h('p', { className: 'kbvlt-hint' }, kt('Cet identifiant ne servira que sur ces sites : un autre sous-domaine, un autre port, ou http au lieu de https, sont refusés.', 'This login only works on these sites: another subdomain, another port, or http instead of https, is refused.')))
            if (k === 'apikey') body = h(React.Fragment, null, h('div', { className: 'kbvlt-fcard' }, FF({ id: 'value', label: kt('Clé', 'Key'), value: v.value, onChange: (x) => setField('value', x), type: form.pwVisible ? 'text' : 'password', toggle: true, ph: editing ? keep : 'sk_…' })), h('div', { className: 'kbvlt-fcard' }, originRows, addSite))
            if (k === 'secret') body = h('div', { className: 'kbvlt-fcard' }, FF({ id: 'value', label: kt('Valeur', 'Value'), value: v.value, onChange: (x) => setField('value', x), type: form.pwVisible ? 'text' : 'password', toggle: true, ph: editing ? keep : '' }))
            if (k === 's3') {
              const keepPair = kt('Laisse vide pour conserver', 'Leave empty to keep')
              body = h(React.Fragment, null,
                h('div', { className: 'kbvlt-fcard', 'data-kb': 'vault-s3' },
                  FF({ id: 'bucket', label: 'Bucket', value: v.bucket, onChange: (x) => setField('bucket', x), ph: 'mon-bucket-scaleway', maxlength: 63 }),
                  h('div', { className: 'kbvlt-ff', 'data-kb': 'vault-s3-endpoint' },
                    h('label', null, kt('Scaleway Paris · lecture seule', 'Scaleway Paris · read-only')),
                    h('div', { className: 'row' }, h('span', { className: 'kbvlt-fv kbvlt-mono' }, S3_HOST))),
                  FF({ id: 'accessKeyId', label: kt('Clé d’accès (Access Key ID)', 'Access Key ID'), value: v.accessKeyId, onChange: (x) => setField('accessKeyId', x), type: 'password', autocomplete: 'new-password', ph: editing ? keepPair : 'SCW…' }),
                  FF({ id: 'secretAccessKey', label: kt('Clé secrète (Secret Key)', 'Secret Key'), value: v.secretAccessKey, onChange: (x) => setField('secretAccessKey', x), type: 'password', autocomplete: 'new-password', ph: editing ? keepPair : '••••••••••••' })),
                h('p', { className: 'kbvlt-hint' }, editing
                  ? kt('Pour remplacer le bucket ou les identifiants, remplis les trois champs ensemble. Sinon, laisse la clé d’accès et la clé secrète vides.', 'To replace the bucket or the credentials, fill in all three fields together. Otherwise leave the access key ID and secret key empty.')
                  : kt('Bucket DNS : 3 à 63 caractères, lettres minuscules, chiffres et traits d’union, sans trait d’union au début ni à la fin. L’adresse est fixe : Scaleway Paris.', 'DNS bucket: 3 to 63 characters, lowercase letters, digits and hyphens, with no hyphen at the start or end. The endpoint is fixed: Scaleway Paris.')))
            }
            if (k === 'card') {
              const live = brandOfNumber(v.number)
              const savedRow = editing ? entries.filter((x) => x.id === form.id)[0] : undefined
              const keepCode = editing && v.hasCvv === true && v.removeCvv !== true
              const hasCode = cleanCode(v.cvv) !== '' || keepCode
              const mode = hasCode ? v.payMode : 'ask'
              body = h(React.Fragment, null,
                h('div', { className: 'kbvlt-fcard' },
                  FF({ id: 'holder', label: kt('Titulaire', 'Holder'), value: v.holder, onChange: (x) => setField('holder', x) }),
                  FF({ id: 'number', label: kt('Numéro', 'Number'), value: v.number, onChange: typeFormatted('number', reformatNumber), ph: editing ? kt('•••• ' + last4Of(savedRow) + ' : laisse vide pour le garder', '•••• ' + last4Of(savedRow) + ': leave empty to keep it') : '4242 4242 4242 4242', inputmode: 'numeric', after: live ? h('span', { className: 'kbvlt-live', 'data-kb': 'vault-live-brand' }, h('span', { className: 'kbvlt-ico brand' }, h(BrandMark, { brand: live })), live.name) : null }),
                  FF({ id: 'expiry', label: kt('Expire (MM/AA)', 'Expires (MM/YY)'), value: v.expiry, onChange: typeFormatted('expiry', reformatExpiry), ph: '08/29', inputmode: 'numeric' }),
                  FF({ id: 'cvv', label: kt('Code de sécurité (CVV, facultatif)', 'Security code (CVV, optional)'), value: v.cvv, onChange: (x) => { setField('cvv', cleanCode(x)) }, type: form.pwVisible ? 'text' : 'password', toggle: true, inputmode: 'numeric', maxlength: 4,
                    ph: keepCode ? kt('Un code est enregistré : laisse vide pour le garder', 'A code is saved: leave empty to keep it') : (editing && v.hasCvv && v.removeCvv ? kt('Le code enregistré sera supprimé', 'The saved code will be removed') : '123'),
                    after: editing && v.hasCvv === true ? h('button', { type: 'button', className: 'kbvlt-btn sm', 'data-act': 'toggle-cvv', onClick: () => setForm(Object.assign({}, form, { values: Object.assign({}, form.values, { removeCvv: !v.removeCvv, payMode: !v.removeCvv ? 'ask' : v.payMode, cvv: '' }), dirty: Object.assign({}, form.dirty, { cvv: true, payMode: true }) })) }, v.removeCvv ? kt('Garder le code', 'Keep the code') : kt('Supprimer le code', 'Remove the code')) : null })),
                hasCode
                  ? h('div', { className: 'kbvlt-banner warn', 'data-kb': 'vault-cvv-banner' }, h(Badge, { tone: 'warn' }, kt('Code enregistré', 'Code saved')), h('span', { className: 'grow' }, h('b', null, kt('Le code sera gardé à côté du numéro.', 'The code will be kept next to the number.')), ' ', kt('Il est chiffré comme lui, mais quiconque ouvre ce coffre obtient les deux : c’est pourquoi c’est facultatif. L’assistant ne le voit jamais.', 'It is encrypted like the number, but anyone who gets into this vault gets both: that is why it is optional. The assistant never sees it.')))
                  : h('div', { className: 'kbvlt-banner', 'data-kb': 'vault-cvv-banner' }, h(Badge, null, kt('Pas de code', 'No code')), h('span', { className: 'grow' }, h('b', null, kt('Le code de sécurité (CVV) n’est pas enregistré.', 'The security code (CVV) is not saved.')), ' ', kt('Il te sera demandé à chaque paiement, dans la conversation, dans un champ que l’assistant ne voit pas. Tu peux aussi l’enregistrer ci-dessus pour ne plus le taper.', 'It will be asked for each payment, in the conversation, in a field the assistant cannot see. You can also save it above so you never type it again.'))),
                h('div', { className: 'kbvlt-fcard', 'data-kb': 'vault-paymode' },
                  h('div', { className: 'kbvlt-ff' + (form.err.payMode ? ' bad' : '') },
                    h('label', null, kt('Quand l’assistant paie avec cette carte', 'When the assistant pays with this card')),
                    h('div', { className: 'kbvlt-chips', role: 'group' },
                      h('button', { type: 'button', className: 'kbvlt-chip', 'data-act': 'pay-mode', 'data-v': 'ask', 'aria-pressed': mode !== 'auto', onClick: () => setForm(Object.assign({}, form, { values: Object.assign({}, v, { payMode: 'ask' }), dirty: Object.assign({}, form.dirty, { payMode: true }), err: Object.assign({}, form.err, { payMode: undefined, autoLimit: undefined }) })) }, kt('Me demander à chaque fois', 'Ask me each time')),
                      h('button', { type: 'button', className: 'kbvlt-chip', 'data-act': 'pay-mode', 'data-v': 'auto', 'aria-pressed': mode === 'auto', disabled: !hasCode, onClick: () => setForm(Object.assign({}, form, { values: Object.assign({}, v, { payMode: 'auto' }), dirty: Object.assign({}, form.dirty, { payMode: true }), err: Object.assign({}, form.err, { payMode: undefined }) })) }, kt('Automatique', 'Automatic'))),
                    form.err.payMode ? h('p', { className: 'kbvlt-err', role: 'alert' }, form.err.payMode) : h('p', { className: 'kbvlt-hint' }, hasCode ? kt('« Me demander » affiche une demande d’approbation à chaque paiement : c’est le réglage par défaut.', '“Ask me” shows an approval request for each payment: this is the default.') : kt('Le paiement automatique n’est possible qu’avec le code enregistré.', 'Automatic payment is only possible with the code saved.'))),
                  mode === 'auto' ? FF({ id: 'autoLimit', label: kt('Montant maximum par paiement', 'Largest amount per payment'), value: v.autoLimit, onChange: (x) => setField('autoLimit', x), inputmode: 'decimal', ph: '50', hint: kt('Un nombre, dans la devise de la carte (par exemple 50). C’est ton garde-fou : au-dessus de ce montant, la demande d’approbation s’affiche quand même.', 'A plain number, in the card’s own currency (for example 50). This is your safeguard: above this amount, the approval request still shows.') }) : null,
                  mode === 'auto' ? FF({ id: 'currency', label: kt('Devise de la carte', 'Card’s currency'), value: v.currency, onChange: (x) => setField('currency', String(x).replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()), ph: 'EUR', maxlength: 3, hint: kt('Trois lettres, comme EUR ou USD. Un montant dans une autre devise demande toujours ton approbation.', 'Three letters, like EUR or USD. An amount in another currency always asks for your approval.') }) : null),
                editing ? h('p', { className: 'kbvlt-hint' }, kt('Modifier la carte change sa version : toute demande de paiement en attente est annulée.', 'Editing the card changes its version: any payment request that is waiting is cancelled.')) : null)
            }
            return h(React.Fragment, null,
              h('div', { className: 'kbvlt-form-top' },
                h('button', { type: 'button', className: 'kbvlt-ib kbvlt-round', 'data-act': 'close-form', 'aria-label': kt('Fermer', 'Close'), onClick: back }, '✕'),
                h('span', { className: 'kbvlt-dsub', style: { flex: 1 } }, (editing ? kt('Modifier', 'Edit') : kt('Nouveau', 'New')) + ' · ' + (k === 's3' ? kindLabel(k) : kindLabel(k).toLowerCase())),
                h('button', { type: 'button', className: 'kbvlt-btn pri', 'data-act': 'save', disabled: form.busy || form.loading, onClick: submit }, form.loading ? kt('Chargement…', 'Loading…') : (editing ? kt('Enregistrer', 'Save') : kt('Créer', 'Create')))),
              form.err._top ? h('p', { className: 'kbvlt-err', role: 'alert', 'data-kb': 'vault-form-error' }, form.err._top) : null,
              h('div', { className: 'kbvlt-titlebox' + (form.err.name ? ' bad' : '') }, h('label', { htmlFor: 'kbvlt-f-name' }, kt('Titre', 'Title')), h('input', { id: 'kbvlt-f-name', 'data-kb': 'vault-in-name', value: v.name, placeholder: kt('Sans titre', 'Untitled'), autoComplete: 'off', autoFocus: !editing, onChange: (ev) => setField('name', ev.target.value) }), form.err.name ? h('p', { className: 'kbvlt-err', role: 'alert' }, form.err.name) : null),
              body,
              AccessCard(),
              h('div', { className: 'kbvlt-fcard' }, FF({ id: 'note', label: 'Note', value: v.note, onChange: (x) => setField('note', x), ph: kt('Ajouter une note', 'Add note') })))
          }

          const ImportPane = () => {
            const i = imp
            const fmts = [[undefined, kt('Détecter', 'Detect')], ['chrome', 'Chrome'], ['1password', '1Password'], ['bitwarden', 'Bitwarden']]
            const p = i.preview
            return h(React.Fragment, null,
              h('div', { className: 'kbvlt-form-top' }, h('button', { type: 'button', className: 'kbvlt-ib kbvlt-round', 'data-act': 'close-form', 'aria-label': kt('Fermer', 'Close'), onClick: back }, '✕'), h('span', { className: 'kbvlt-dsub', style: { flex: 1 } }, kt('Importer depuis un gestionnaire de mots de passe', 'Import from a password manager'))),
              h('p', { className: 'kbvlt-hint' }, kt('Chrome, 1Password ou Bitwarden : exporte en CSV, puis choisis le fichier. Les éléments archivés sont ignorés ; les clés d’authentification sont reprises quand elles y sont.', 'Chrome, 1Password or Bitwarden: export as CSV, then pick the file. Archived items are skipped; authenticator keys are taken when present.')),
              h('div', { className: 'kbvlt-chips' }, fmts.map((f) => h('button', { type: 'button', key: String(f[0]), className: 'kbvlt-chip', 'aria-pressed': i.format === f[0], 'data-act': 'format', 'data-v': String(f[0]), disabled: i.busy, onClick: () => previewImport(f[0]) }, f[1]))),
              h('div', null, h('input', { type: 'file', accept: '.csv,text/csv', 'data-kb': 'vault-file', style: { display: 'none' }, id: 'kbvlt-file', onChange: (ev) => { const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; pickFile(f) } }),
                h('button', { type: 'button', className: 'kbvlt-btn', 'data-act': 'pick', disabled: i.busy || caps.importCsv === false, onClick: () => { const n = document.getElementById('kbvlt-file'); if (n) n.click() } }, caps.importCsv === false ? kt('Import indisponible dans cette version', 'Import is not available in this version') : (i.fileName === '' ? kt('Choisir un fichier CSV', 'Pick a CSV file') : kt('Choisir un autre fichier', 'Pick another file')))),
              i.error ? h('p', { className: 'kbvlt-err', role: 'alert', 'data-kb': 'vault-import-error' }, i.error) : null,
              p ? h('div', { className: 'kbvlt-secret', 'data-kb': 'vault-import-preview' }, h('span', null, i.fileName), h(Badge, { tone: 'ok' }, p.items.length + ' ' + kt('éléments lus', 'items read')), p.skipped.length > 0 ? h(Badge, null, p.skipped.length + ' ' + kt('ignoré(s)', 'skipped')) : null, p.format ? h(Badge, null, p.format) : null) : null,
              p && p.skipped.length > 0 ? h('p', { className: 'kbvlt-hint' }, p.skipped.slice(0, 5).map((s) => kt('Ligne ', 'Line ') + s.line + ' : ' + s.why).join(' · ')) : null,
              p ? h('div', { className: 'kbvlt-banner warn' }, h(Badge, { tone: 'warn' }, kt('Après l’import', 'After the import')), h('span', { className: 'grow' }, h('b', null, kt('Supprime le fichier CSV', 'Delete the CSV file')), ' ', kt('et vide la corbeille : il contient tes mots de passe en clair.', 'and empty the trash: it holds your passwords in clear text.'))) : null,
              h('div', { className: 'kbvlt-foot' }, h('button', { type: 'button', className: 'kbvlt-btn', 'data-act': 'close-form', onClick: back }, kt('Annuler', 'Cancel')), h('button', { type: 'button', className: 'kbvlt-btn pri', 'data-act': 'do-import', disabled: !p || p.items.length === 0 || i.busy, onClick: doImport }, p ? kt('Importer ' + p.items.length + ' élément' + (p.items.length > 1 ? 's' : ''), 'Import ' + p.items.length + ' item' + (p.items.length === 1 ? '' : 's')) : kt('Importer', 'Import'))))
          }

          const KitPane = () => {
            const view = kit === null ? null : Math.max(0, Math.ceil((kit.until - Date.now()) / 1000))
            return h(React.Fragment, null,
              h('div', { className: 'kbvlt-form-top' }, h('button', { type: 'button', className: 'kbvlt-ib kbvlt-round', 'data-act': 'close-form', 'aria-label': kt('Fermer', 'Close'), onClick: back }, '✕'), h('span', { className: 'kbvlt-dsub', style: { flex: 1 } }, kt('Kit de secours', 'Recovery kit'))),
              h('p', { className: 'kbvlt-hint' }, kt('Ce code est la clé du coffre : il le rouvre si tu perds la clé de cet ordinateur. Écris-le sur papier et garde-le ailleurs que sur cet ordinateur. Il ne s’affiche que 10 secondes, et c’est écrit dans le journal.', 'This code is the vault’s key: it reopens the vault if you lose this computer’s key. Write it on paper and keep it away from this computer. It only shows for 10 seconds, and it is written to the log.')),
              confirm !== null && confirm.field === 'kit' ? ConfirmBar({ text: confirmText(), yes: kt('Confirmer', 'Confirm'), onYes: showKit, onNo: () => setConfirm(null) }) : null,
              kit !== null ? h('div', { className: 'kbvlt-secret', 'data-kb': 'vault-kit' }, h('span', { className: 'kbvlt-mono' }, kit.value), h('span', { className: 'kbvlt-dsub' }, kt('masqué dans ', 'hidden in ') + view + ' s'), h('button', { type: 'button', className: 'kbvlt-btn sm', 'data-act': 'copy-kit', onClick: async () => { if (await toClipboard(kit.value)) { clearClipboardLater(navigator.clipboard, kit.value); say2('Copié. Le presse-papiers sera vidé dans 30 s.', 'Copied. The clipboard is cleared in 30 s.') } } }, kt('Copier', 'Copy'))) : null,
              kit === null && confirm === null ? h('div', { className: 'kbvlt-foot' }, h('button', { type: 'button', className: 'kbvlt-btn', 'data-act': 'kit-again', onClick: () => setConfirm({ id: 'kit', field: 'kit', then: 'show' }) }, kt('Afficher à nouveau', 'Show again'))) : null,
              notices?.kit?.shownAt && !notices.kit.confirmedAt && !confirm ? h('button', { type: 'button', className: 'kbvlt-btn pri', 'data-act': 'kit-written', onClick: () => { hideAll(); saveNotice({ op: 'confirm', confirm: true }) } }, kt('J’ai mis le kit à l’abri', 'I wrote it down')) : null,
              h('p', { className: 'kbvlt-hint' }, kt('Si la phrase secrète est oubliée ou si la clé de cet ordinateur est perdue, « J’ai mon kit de secours » rouvre le coffre avec ce kit.', 'If the passphrase is forgotten or this computer’s key is lost, “I have my recovery kit” reopens the vault with this kit.')))
          }

          const BrowserPane = () => {
            const ok = br !== null && br.ok === true
            const b = ok ? br.browser : null
            const use = ok ? br.browserUse : null
            const running = b !== null && b.state === 'running'
            const ownerOn = b !== null && b.ownerWindow === true
            const noChrome = b !== null && b.chromeFound === false
            const state = !ok ? kt('Indisponible', 'Unavailable') : running ? kt('Ouvert', 'Open') : noChrome ? kt('Chrome introuvable', 'Chrome not found') : kt('Fermé', 'Closed')
            const tone = running ? 'ok' : (!ok || noChrome ? 'warn' : '')
            return h(React.Fragment, null,
              h('div', { className: 'kbvlt-form-top' }, h('button', { type: 'button', className: 'kbvlt-ib kbvlt-round', 'data-act': 'close-form', 'aria-label': kt('Fermer', 'Close'), onClick: back }, '✕'), h('span', { className: 'kbvlt-dsub', style: { flex: 1 } }, kt('Navigateur de l’assistant', 'The assistant’s browser'))),
              h('div', { className: 'kbvlt-doc', 'data-kb': 'vault-browser' },
                h('h2', { className: 'kbvlt-dtitle' }, kt('Navigateur de l’assistant', 'The assistant’s browser'), ' ', h(Badge, { tone }, state)),
                h('p', null, kt('Un Chrome à part, qui n’est pas le tien : l’assistant s’y connecte à tes sites avec les identifiants du coffre, sans jamais voir un mot de passe. Il ne voit jamais non plus ce que tu tapes dans sa fenêtre.', 'A Chrome of its own, not yours: the assistant signs in to your sites there with the vault’s logins, without ever seeing a password. It never sees what you type in its window either.')),
                !ok ? h('p', { className: 'kbvlt-err', role: 'alert' }, say(br || { error: 'network' })) : null,
                noChrome ? h('p', { className: 'kbvlt-hint' }, kt('Installe Google Chrome sur cet ordinateur : le coffre n’en télécharge pas.', 'Install Google Chrome on this computer: the vault does not download one.')) : null,
                h('h3', null, kt('1. Laisser l’assistant s’en servir', '1. Let the assistant use it')),
                h('p', null, use !== null && use.on === true ? kt('Les outils navigateur de l’assistant sont branchés sur ce navigateur.', 'The assistant’s browser tools are plugged into this browser.')
                  : kt('Éteint. Il s’allume tout seul quand l’assistant doit se connecter quelque part (et tu es prévenu avant), ou ici.', 'Off. It switches on by itself when the assistant has to sign in somewhere (you are asked first), or here.')),
                use !== null && use.installed === false ? h('p', { className: 'kbvlt-hint' }, kt('Les outils navigateur ne sont pas installés : Kybernos Suite › Browser Use.', 'The browser tools are not installed: Kybernos Suite › Browser Use.')) : null,
                h('div', { className: 'kbvlt-foot', style: { justifyContent: 'flex-start' } },
                  use !== null && use.on === true
                    ? h('button', { type: 'button', className: 'kbvlt-btn', 'data-act': 'browser-disconnect', disabled: busy, onClick: () => brAct('disconnect', {}, ['Outils navigateur éteints.', 'Browser tools switched off.']) }, kt('Éteindre', 'Switch off'))
                    : h('button', { type: 'button', className: 'kbvlt-btn pri', 'data-act': 'browser-connect', disabled: busy || noChrome || !ok || (use !== null && use.installed === false), onClick: () => brAct('connect', {}, ['Outils navigateur allumés.', 'Browser tools switched on.']) }, kt('Allumer', 'Switch on'))),
                h('h3', null, kt('2. Me connecter moi-même', '2. Sign in myself')),
                ownerOn
                  ? h('div', { 'data-kb': 'vault-owner' },
                    h('p', null, kt('Une fenêtre est ouverte : saisis ton identifiant et ton mot de passe dedans. L’assistant attend et ne voit rien. Quand c’est fait, tu peux enregistrer ce compte dans le coffre, puis rendre la main.', 'A window is open: type your user name and password in it. The assistant waits and sees nothing. When it is done you can save this login in the vault, then hand the browser back.')),
                    h('div', { className: 'kbvlt-ff' }, h('label', { htmlFor: 'kbvlt-brname' }, kt('Nom du compte à enregistrer', 'Name for the saved login')), h('div', { className: 'row' }, h('input', { id: 'kbvlt-brname', 'data-kb': 'vault-browser-name', value: brName, maxLength: 80, placeholder: kt('ex. Boutique', 'e.g. Shop'), onChange: (ev) => setBrName(ev.target.value) }))),
                    h('div', { className: 'kbvlt-foot' },
                      h('button', { type: 'button', className: 'kbvlt-btn', 'data-act': 'browser-save', disabled: busy || brName.trim() === '', onClick: brOwnerSave }, kt('Enregistrer ce compte', 'Save this login')),
                      h('button', { type: 'button', className: 'kbvlt-btn pri', 'data-act': 'browser-done', disabled: busy, onClick: brOwnerDone }, kt('J’ai terminé', 'I’m done'))),
                    h('p', { className: 'kbvlt-hint' }, kt('Sans « J’ai terminé », l’assistant est remis en route tout seul après 15 minutes.', 'Without “I’m done”, the assistant is let back in by itself after 15 minutes.')))
                  : h('div', null,
                    h('p', null, kt('Pour un site que l’assistant ne sait pas remplir (un code, une vérification) : une fenêtre s’ouvre sur la page, tu te connectes, et tu restes connecté ensuite.', 'For a site the assistant cannot fill in (a code, a check): a window opens on the page, you sign in, and you stay signed in afterwards.')),
                    h('div', { className: 'kbvlt-ff' }, h('label', { htmlFor: 'kbvlt-brurl' }, kt('Adresse de la page de connexion', 'Address of the sign-in page')), h('div', { className: 'row' }, h('input', { id: 'kbvlt-brurl', 'data-kb': 'vault-browser-url', value: brUrl, placeholder: 'https://', autoComplete: 'off', spellCheck: false, onChange: (ev) => setBrUrl(ev.target.value), onKeyDown: (ev) => { if (ev.key === 'Enter' && brUrl.trim() !== '') brOwnerOpen() } }))),
                    h('div', { className: 'kbvlt-foot' }, h('button', { type: 'button', className: 'kbvlt-btn pri', 'data-act': 'browser-owner-open', disabled: busy || brUrl.trim() === '' || noChrome || !ok, onClick: brOwnerOpen }, kt('Ouvrir la fenêtre', 'Open the window')))),
                h('h3', null, kt('3. Oublier les sessions', '3. Forget the sessions')),
                h('p', null, kt('Les connexions faites dans ce navigateur y restent, même quand tu fermes Kybernos, sauf celles que le site n’a pas voulu garder au-delà de la visite : elles disparaissent quand le navigateur redémarre, et l’assistant doit se reconnecter.', 'The sign-ins made in this browser stay there, even when you close Kybernos, except those the site did not want kept beyond the visit: they go when the browser restarts, and the assistant has to sign in again.')),
                brForget
                  ? ConfirmBar({ danger: true, text: kt('Fermer ce navigateur et effacer toutes ses connexions ? C’est écrit dans le journal.', 'Close this browser and erase all its sign-ins? It is written in the journal.'), yes: kt('Oublier', 'Forget'), onYes: brForgetNow, onNo: () => setBrForget(false) })
                  : h('div', { className: 'kbvlt-foot', style: { justifyContent: 'flex-start' } }, h('button', { type: 'button', className: 'kbvlt-btn danger', 'data-act': 'browser-forget', disabled: busy || !ok || b.profile !== true, onClick: () => setBrForget(true) }, kt('Oublier les sessions du navigateur', 'Forget the browser’s sessions'))),
                h('h3', null, kt('Les limites, dites franchement', 'The limits, stated plainly')),
                h('p', { className: 'kbvlt-hint' }, kt('Un programme lancé sous ton compte sur cet ordinateur peut lire les fichiers de ce navigateur, comme ceux du coffre. Une connexion qui demande les scripts de la page (sans formulaire) est refusée : connecte-toi toi-même. Les cookies que le site laisse lisibles par ses scripts peuvent être lus par les outils navigateur de l’assistant. Les sites de ton propre ordinateur (localhost, réseau local) lui sont fermés.', 'A program running under your account on this computer can read this browser’s files, as it can the vault’s. A sign-in that needs the page’s own scripts (no form) is refused: sign in yourself. Cookies the site leaves readable by its scripts can be read by the assistant’s browser tools. The sites of your own computer (localhost, local network) are closed to it.')))
            )
          }

          const DocPane = () => {
            const tr = (a, b) => h('tr', null, h('td', null, a), h('td', null, b))
            return h(React.Fragment, null,
              h('button', { type: 'button', className: 'kbvlt-btn sm kbvlt-back', style: { display: 'inline-flex', alignSelf: 'flex-start' }, 'data-act': 'back', onClick: back }, '← ', kt('Retour', 'Back')),
              h('div', { className: 'kbvlt-doc', 'data-kb': 'vault-doc' },
                h('h2', { className: 'kbvlt-dtitle' }, kt('Comment le coffre protège tes secrets', 'How the vault protects your secrets')),
                h('h3', null, kt('1. Le chiffrement', '1. Encryption')),
                h('p', null, kt('Chaque identifiant, clé ou carte est chiffré en AES-256-GCM avant d’être écrit sur le disque. La valeur est liée à son élément : copier un texte chiffré ailleurs dans le coffre ne l’ouvre pas. Un contrôle de clé vérifie la clé à l’ouverture : une mauvaise clé n’ouvre rien et ne modifie rien.', 'Every login, key or card is encrypted with AES-256-GCM before it is written to disk. The value is bound to its item: copying an encrypted text elsewhere in the vault does not open it. A key check runs on opening: a wrong key opens nothing and changes nothing.')),
                h('h3', null, kt('2. Où est la clé', '2. Where the key is')),
                h('table', null, h('tbody', null,
                  tr(kt('Mac', 'Mac'), kt('Dans le Trousseau, par un petit programme de Kybernos, jamais par la commande security que tout programme de ton compte peut appeler.', 'In the Keychain, through a small Kybernos program, never through the security command that any program of your account can call.')),
                  tr(kt('Phrase secrète', 'Passphrase'), kt('Dérivée de ta phrase, gardée en mémoire seulement, effacée au verrouillage. Rien sur le disque.', 'Derived from your phrase, kept in memory only, wiped when locked. Nothing on disk.')),
                  tr(kt('Fichier', 'File'), kt('Protège d’un disque volé ou d’un autre utilisateur, pas d’un programme qui tourne sous ton compte. Le coffre te le dit.', 'Protects against a stolen disk or another user, not against a program running as you. The vault tells you so.')))),
                h('h3', null, kt('3. Ce que voit l’assistant', '3. What the assistant sees')),
                h('p', null, kt('Jamais une valeur. Un processus à part (Hands) tient la clé et fait l’action ; ce que l’assistant lit en retour est masqué. L’assistant peut lister les noms et les sites, et se servir d’un identifiant ou d’une clé dans une requête ou une commande, sur le site exact enregistré. Se connecter à une page web et payer ne sont pas encore construits.', 'Never a value. A separate process (Hands) holds the key and does the action; what the assistant reads back is masked. The assistant can list names and sites, and use a login or a key in a request or a command, on the exact site saved. Signing in on a web page and paying are not built yet.')),
                h('h3', null, kt('4. Ce qui sort de l’ordinateur', '4. What leaves the computer')),
                h('p', null, kt('Rien du coffre. Pas de copie chez Kybernos, pas de synchronisation. L’icône d’un site est demandée au site lui-même, une fois, sans aucun identifiant, et gardée ici : aucun service tiers ne sait quels comptes tu as.', 'Nothing from the vault. No copy at Kybernos, no sync. A site’s icon is asked from the site itself, once, with no credential, and kept here: no third-party service learns which accounts you have.')),
                h('h3', null, kt('5. Les limites, dites franchement', '5. The limits, stated plainly')),
                h('p', null, kt('Afficher ou copier un secret demande un clic de confirmation et ta session Kybernos : pas Touch ID ni le mot de passe du Mac, pas encore. Une carte enregistrée ne permet pas à la banque de plafonner un paiement ; le plafond du paiement automatique est le tien, pas celui de la banque. Le code de sécurité est facultatif : enregistré, il est chiffré à côté du numéro, et un coffre volé et ouvert donne les deux. Si tu perds la clé et le kit de secours, le coffre est perdu. Un programme malveillant qui tourne déjà sous ton compte reste un risque : c’est pourquoi la phrase secrète existe.', 'Showing or copying a secret needs a confirmation click and your Kybernos session: not Touch ID or the Mac password, not yet. A stored card does not let the bank cap a payment; the automatic-payment limit is yours, not the bank’s. The security code is optional: saved, it is encrypted next to the number, and a stolen and opened vault gives both. If you lose the key and the recovery kit, the vault is lost. A malicious program already running as you remains a risk: that is why the passphrase exists.')),
                h('p', { className: 'kbvlt-note' }, kt('La version complète de ce texte est le fichier docs/vault.md du dépôt ouvert.', 'The full version of this text is the file docs/vault.md of the open repository.'))))
          }

          // Home uses only the summaries already loaded. Never treat a truncated log as a weekly total.
          const homeStats = () => {
            const stat = (title, value) => h('div', { key: title }, h('span', null, title), h('strong', null, value))
            return h('div', { className: 'kbvlt-stats', 'data-kb': 'vault-stats' },
              stat(kt('Éléments', 'Items'), entries.length),
              stat(kt('Identifiants', 'Logins'), entries.filter((e) => e.kind === 'login').length),
              stat(kt('Accès équipe', 'Team access'), entries.filter((e) => grantsOf(e.access).some(isTeamG)).length),
              stat(kt('Accès limité par espace', 'Workspace limits'), entries.filter((e) => grantsOf(e.access).some(isSpaceG)).length))
          }
          const navigation = () => {
            const current = pane === 'kit' ? 'doc' : pane === 'form' || pane === 'import' ? 'detail' : pane
            const tabs = [['home', kt('Accueil', 'Home')], ['detail', kt('Éléments', 'Items')], ['journal', kt('Activité', 'Activity')], ['browser', kt('Navigateur de Kaby', 'Kaby’s Browser')], ['doc', kt('Sécurité', 'Security')]]
            return h('nav', { className: 'kbvlt-nav', 'aria-label': kt('Coffre', 'Vault'), 'data-kb': 'vault-nav' }, tabs.map(([id, title]) => h('button', { type: 'button', key: id, 'aria-current': current === id ? 'page' : undefined, 'data-act': id === 'browser' ? 'browser' : id === 'journal' ? 'filter' : 'vault-nav', 'data-v': id, disabled: busy || !!form?.busy || !!imp?.busy, onClick: () => navigate(id) }, title)))
          }
          const addMenu = menu ? h('div', { className: 'kbvlt-menu', 'data-kb': 'vault-add-menu' }, KINDS.map((k) => h('button', { type: 'button', key: k, 'data-act': 'new', 'data-v': k, onClick: () => newForm(k) }, h('span', { className: 'kbvlt-ico' }, svg(KIND_ICON[k])), kindLabel(k)))) : null
          let content
          if (status === null) content = h('div', { className: 'kbvlt-empty', 'data-kb': 'vault-loading' }, h('p', null, kt('Chargement…', 'Loading…')))
          else if (status.ok === true && status.locked === true) {
            content = h('div', { className: 'kbvlt-lock', 'data-kb': 'vault-locked' },
              h(Badge, null, kt('Verrouillé', 'Locked')),
              h('p', null, kt('Entre ta phrase secrète pour ouvrir le coffre. Elle ne quitte pas cet ordinateur et n’est jamais enregistrée.', 'Enter your passphrase to open the vault. It never leaves this computer and is never saved.')),
              h('input', { className: 'in', ref: passRef, 'data-kb': 'vault-passphrase', type: 'password', autoComplete: 'off', 'aria-label': kt('Phrase secrète', 'Passphrase'), onKeyDown: (ev) => { if (ev.key === 'Enter') doUnlock() } }),
              lockErr ? h('p', { className: 'kbvlt-err', role: 'alert' }, lockErr) : null,
              h('button', { type: 'button', className: 'kbvlt-btn pri', 'data-act': 'unlock', disabled: busy, onClick: doUnlock }, kt('Ouvrir le coffre', 'Unlock')),
              h('p', { className: 'kbvlt-note' }, kt('Première fois ? La phrase que tu tapes crée le coffre. Personne ne peut la retrouver : note-la, ou garde le kit de secours.', 'First time? The phrase you type now creates the vault. Nobody can recover it: write it down, or keep the recovery kit.')),
              RecoverBox())
          } else if (status.ok === true && status.wrongKey === true) {
            content = h('div', { className: 'kbvlt-lock', 'data-kb': 'vault-wrong-key' },
              h(Badge, { tone: 'warn' }, kt('Clé différente', 'Different key')),
              h('p', null, kt('La clé que cet ordinateur garde n’ouvre pas ce coffre (Trousseau ou fichier de clé perdu, autre ordinateur). Ton kit de secours le rouvre.', 'The key this computer holds does not open this vault (a lost Keychain item or key file, another computer). Your recovery kit reopens it.')),
              RecoverBox())
          } else {
            const rows = visibleEntries(entries, filter, search)
            const home = pane === 'home', first = (home || pane === 'detail') && entries.length === 0
            const hasRight = !home && (pane !== 'detail' || sel !== null)
            const right = home && !first ? h(React.Fragment, null, h('h2', { className: 'kbvlt-stitle' }, kt('Activité récente', 'Recent activity')), ActivityList({ rows: activity.slice(0, 5), withItem: true }))
              : pane === 'doc' ? DocPane() : pane === 'browser' ? BrowserPane() : pane === 'form' && form !== null ? Form() : pane === 'import' && imp !== null ? ImportPane() : pane === 'kit' ? KitPane()
              : pane === 'journal' ? h(React.Fragment, null, narrow ? h('button', { type: 'button', className: 'kbvlt-btn sm kbvlt-back', 'data-act': 'back', onClick: () => { setFilterTo('all'); back() } }, '← ', kt('Retour', 'Back')) : null, h('h2', { className: 'kbvlt-dtitle' }, kt('Journal', 'Activity')), h('p', { className: 'kbvlt-hint' }, kt('Chaque usage, affichage, modification et suppression, avec qui l’a demandé. Jamais une valeur.', 'Every use, reveal, change and deletion, with who asked. Never a value.')), ActivityList({ rows: activity, withItem: true }))
                : Detail()
            content = h(React.Fragment, null,
              home && openChat ? paymentLinks.filter(l => l.expiresAt > Date.now()).map(l => h('div', { key: l.requestId, className: 'kbvlt-banner' }, h('span', { className: 'grow' }, kt('Paiement en attente · ', 'Pending payment · ') + l.shop + ' · ' + new Date(l.expiresAt).toLocaleTimeString(lang())), h('button', { type: 'button', className: 'kbvlt-btn sm', 'data-act': 'view-payment', onClick: () => viewPayment(l) }, kt('Voir la demande', 'View request')))) : null,
              home && !first && notices?.kit && status.keySource !== 'env' && !notices.kit.confirmedAt ? h('div', { className: 'kbvlt-banner', 'data-kb': 'kit-reminder' }, h('span', { className: 'grow' }, notices.kit.shownAt ? kt('Kit affiché, sauvegarde non confirmée.', 'Kit shown, backup not confirmed.') : kt('Mets ton kit de secours à l’abri.', 'Keep your recovery kit safe.')), h('button', { type: 'button', className: 'kbvlt-btn sm', onClick: openKit }, kt('Vérifier', 'Review'))) : null,
              home && !first && notices?.suggestions?.length ? h('section', { className: 'kbvlt-auto' }, h('b', null, kt('Kaby suggère', 'Kaby suggests')), notices.suggestions.map(s => {
                const e = entries.find(x => x.id === s.id)
                if (!e) return null
                return h('div', { key: e.id, className: 'kbvlt-line' }, h('span', null, e.name, h('small', null, kt('Agent Teams autorisées : ', 'Agent Teams with access: ') + s.count)), h('button', { type: 'button', className: 'kbvlt-btn sm', 'data-act': 'dismiss-notice', onClick: () => saveNotice({ op: 'dismiss', id: e.id }) }, kt('Non', 'No')), h('button', { type: 'button', className: 'kbvlt-btn sm', onClick: () => { select(e.id); setItemView('who'); setAccessEdit(true) } }, kt('Vérifier', 'Review')))
              })) : null,
              home && !first ? homeStats() : null,
              h('div', { className: 'kbvlt-split' + (narrow ? ' narrow' : '') + (narrow && hasRight ? ' sel' : '') + (first ? ' kbvlt-first' : home ? ' kbvlt-home' : ''), 'data-kb': 'vault-split' },
                h('div', { className: 'kbvlt-left' },
                  home ? h('h2', { className: 'kbvlt-stitle' }, kt('Dernières modifications', 'Recently updated')) : null,
                  h('div', { className: 'kbvlt-searchrow' },
                    h('div', { className: 'kbvlt-searchbox' }, /* the role keeps the phone layer from reading this pair as « a setting and its control » (two lines) */ h('span', { role: 'presentation' }, svg('search')), h('input', { 'data-kb': 'vault-search', value: search, placeholder: kt('Rechercher dans le coffre…', 'Search the vault…'), 'aria-label': kt('Rechercher dans le coffre', 'Search the vault'), onChange: (ev) => setSearch(ev.target.value) })),
                    h('div', { className: 'kbvlt-chips' }, FILTERS.filter(([id]) => id !== 'journal').map((f) => h('button', { type: 'button', key: f[0], className: 'kbvlt-chip', 'aria-pressed': filter === f[0], 'data-act': 'filter', 'data-v': f[0], onClick: () => setFilterTo(f[0]) }, f[1]() + (f[0] === 'all' ? ' (' + entries.length + ')' : ''))))),
                  h('div', { className: 'kbvlt-list', 'data-kb': 'vault-list' },
                    entries.length === 0 ? null // the pane beside says it, with the ways to add the first one
                      : rows.length === 0 ? h('div', { className: 'kbvlt-empty' }, h('p', null, kt('Rien ne correspond.', 'Nothing matches.')))
                        : rows.map((e) => h('button', { type: 'button', key: e.id, className: 'kbvlt-item', 'data-kb': 'vault-item', 'data-id': e.id, 'aria-current': sel === e.id && pane === 'detail', onClick: () => select(e.id) }, h(Tile, { entry: e, icons }), h('span', { className: 'kbvlt-it-main' }, h('span', { className: 'kbvlt-it-t' }, e.name), h('span', { className: 'kbvlt-it-s' }, subtitleOf(e))))))),
                h('div', { className: 'kbvlt-right' }, right)),
              // Always there, even where the Suite's « ? » has no card for this page yet (a catalogue published before the Vault).
              h('p', { className: 'kbvlt-hint kbvlt-doclink', 'data-kb': 'vault-doclink' }, h('a', { role: 'button', tabIndex: 0, 'data-act': 'doc', onClick: openDoc, onKeyDown: (ev) => { if (ev.key === 'Enter') openDoc() } }, kt('Comment le coffre protège tes secrets', 'How the vault protects your secrets') + ' →')),
              toast ? h('div', { className: 'kbvlt-toast', role: 'status', 'data-kb': 'vault-toast' }, toast) : null,
              h('span', { style: { display: 'none' } }, tick))
          }

          const unlockedUi = status !== null && !(status.ok === true && status.locked === true)
          return h('div', { className: 'kbvlt-page' + (narrow ? ' narrow' : ''), ref: rootRef, 'data-kb': 'vault-page' },
            h('div', { className: 'kbvlt-head' },
              helpTitle(),
              unlockedUi ? h('div', { className: 'kbvlt-acts', 'data-kb-pop': '1' },
                h('button', { type: 'button', className: 'kbvlt-btn', 'data-act': 'import', disabled: status.available !== true || caps.importCsv === false, title: caps.importCsv === false ? kt('L’import n’est pas encore disponible dans cette version.', 'Import is not available in this version yet.') : '', onClick: startImport }, caps.importCsv === false ? kt('Import indisponible', 'Import not available') : kt('Importer un CSV', 'Import a CSV')),
                status.available === true && status.keySource !== 'env' ? h('button', { type: 'button', className: 'kbvlt-btn', 'data-act': 'kit', onClick: openKit }, kt('Kit de secours', 'Recovery kit')) : null,
                h('button', { type: 'button', className: 'kbvlt-btn pri', 'data-act': 'menu', 'aria-expanded': menu, disabled: status.available !== true, onClick: () => setMenu(!menu) }, svg('plus'), ' ' + kt('Ajouter', 'Add')),
                addMenu) : null),
            unlockedUi && status.available === true && !status.wrongKey ? navigation() : null,
            status !== null ? KeyBanner() : null,
            content)
        }
        return Vault
      }

      // ── the payment panel (lot 5) ─────────────────────────────────────────────────────────────────────────────────────────────────────────
      // Drawn in the composer's dock of the chat, asked for what waits for THIS chat once a second (like the card of a connected app). The host words the request (vault-pay-text.mjs): this only
      // draws it. When no security code is saved the owner types it here: it goes to /kybernos-vault/pay/approve and nowhere else (no storage, no URL, no model, no log), and is wiped from the page
      // after the answer. An approval is only possible on this computer (the route refuses the phone link): the panel says so.
      const PAY_ERR = {
        cvv_required: ['Saisis le code de sécurité (3 ou 4 chiffres) pour payer.', 'Type the security code (3 or 4 digits) to pay.'],
        bad_cvv: ['Le code de sécurité fait 3 ou 4 chiffres.', 'The security code is 3 or 4 digits.'],
        expired: ['Cette demande a expiré. L’assistant peut la préparer à nouveau.', 'This request expired. The assistant can prepare it again.'],
        replaced: ['Une demande plus récente a pris sa place.', 'A newer request replaced this one.'],
        cancelled: ['Cette demande a été annulée.', 'This request was cancelled.'],
        already_used: ['Cette demande a déjà servi.', 'This request was already used.'],
        card_changed: ['La carte a été modifiée : la demande est annulée.', 'The card was edited: the request is cancelled.'],
        unknown_request: ['Cette demande n’existe plus.', 'This request no longer exists.'],
        refused_on_phone: ['Un paiement s’approuve sur l’ordinateur, pas depuis le téléphone.', 'A payment is approved on the computer, not from the phone.'],
        sign_in_required: ['Reconnecte-toi à Kybernos pour approuver.', 'Sign in to Kybernos to approve.'],
        network: ['Résultat inconnu. Vérifie la demande avant toute nouvelle action.', 'Result unknown. Check the request before taking another action.']
      }
      const payError = (r) => { const m = PAY_ERR[r && r.error] ?? PAY_ERR.network; return kt(m[0], m[1]) }
      // The vault relay (vault lot 2): what the person's cloud computers ask of this vault, on the vault's own card above the message box. The words are the card the vault
      // always shows (relay-host.mjs builds them with cardFor), with who asks; « Allow » carries back the one-time value the list handed this card. Read every 5 s while it shows.
      const buildRelayCard = (React) => {
        const h = React.createElement
        const tx = (v) => (v !== null && typeof v === 'object' ? (lang() === 'fr' ? v.fr : v.en) : String(v == null ? '' : v))
        return function VaultRelayAsk () {
          const [items, setItems] = React.useState([])
          const [busy, setBusy] = React.useState('')
          const [said, setSaid] = React.useState({})
            const read = React.useCallback(() => {
            if (typeof document !== 'undefined' && document.hidden === true) return
            fetch('/kybernos-vault/' + 'relay', { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j && j.ok === true && Array.isArray(j.requests)) setItems(j.requests) }).catch(() => null)
          }, [])
          React.useEffect(() => {
            read()
            const timer = setInterval(read, 5000)
            const w = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null
            if (w !== null) w.addEventListener('focus', read)
            return () => { clearInterval(timer); if (w !== null) w.removeEventListener('focus', read) }
          }, [read])
          const answer = (a, decision) => {
            setBusy(a.id)
            fetch('/kybernos-vault/' + 'relay/decide', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(decision === 'allowed' ? { id: a.id, decision, nonce: a.nonce } : { id: a.id, decision }) })
              .then((r) => r.json()).catch(() => ({ ok: false, error: 'network' }))
              .then((j) => {
                const text = j && j.ok === true
                  ? (decision === 'allowed' ? kt('Fait : la réponse est partie vers l’ordinateur cloud, la valeur masquée.', 'Done: the answer went to the cloud computer, the value hidden.') : kt('Refusé. L’ordinateur cloud le saura.', 'Refused. The cloud computer will know.'))
                  : (j && j.error === 'late' ? kt('Trop tard : la demande a expiré.', 'Too late: the request expired.') : kt('L’appel n’a pas pu être fait.', 'The call could not be made.'))
                setSaid((prev) => Object.assign({}, prev, { [a.id]: text }))
                setBusy('')
                setTimeout(() => { setSaid((prev) => { const next = Object.assign({}, prev); delete next[a.id]; return next }); read() }, 4000)
              })
          }
          if (items.length === 0 && Object.keys(said).length === 0) return null
          return h('div', { role: 'region', 'aria-label': kt('Demandes de tes ordinateurs cloud', 'Requests of your cloud computers'), 'data-kb': 'vault-relay-ask', style: { width: '100%' } },
            items.map((a) => h('div', { key: a.id, className: 'kbvpay', 'data-kb': 'vault-relay-card', 'data-id': a.id },
              h('h3', null, kt('Coffre · demande d’un ordinateur cloud', 'Vault · a cloud computer asks')),
              h('p', { style: { whiteSpace: 'pre-wrap', color: 'var(--dsw-alias-label-primary)' }, 'data-kb': 'vault-relay-text' }, tx(a.card)),
              h('dl', null,
                h('dt', null, kt('Ordinateur', 'Computer')), h('dd', null, a.computer || kt('ordinateur cloud', 'cloud computer')),
                a.team ? h('dt', null, kt('Équipe', 'Team')) : null, a.team ? h('dd', null, a.team) : null,
                a.purpose ? h('dt', null, kt('Pourquoi', 'Why')) : null, a.purpose ? h('dd', null, a.purpose) : null,
                h('dt', null, kt('Qui fait l’appel', 'Who makes the call')), h('dd', { 'data-kb': 'vault-relay-who' }, kt('ton ordinateur : la valeur ne quitte jamais cette machine, l’ordinateur cloud ne reçoit que la réponse, valeur masquée', 'this computer: the value never leaves it, the cloud computer only gets the answer, the value hidden'))),
              said[a.id] !== undefined
                ? h('p', { role: 'status', 'data-kb': 'vault-relay-said' }, said[a.id])
                : h('div', { className: 'acts' },
                  h('button', { type: 'button', 'data-kb': 'vault-relay-deny', disabled: busy !== '', onClick: () => answer(a, 'denied') }, kt('Refuser', 'Deny')),
                  h('button', { type: 'button', className: 'pri', 'data-kb': 'vault-relay-allow', disabled: busy !== '', onClick: (ev) => { if (ev && ev.nativeEvent && ev.nativeEvent.isTrusted === false) return; answer(a, 'allowed') } }, kt('Autoriser cette fois', 'Allow this time'))))),
            Object.keys(said).filter((id) => !items.some((a) => a.id === id)).map((id) => h('p', { key: id, className: 'kbvpay', role: 'status' }, said[id])))
        }
      }

      const buildPayPanel = (React) => {
        const h = React.createElement
        const tx = (v) => (v !== null && typeof v === 'object' ? (lang() === 'fr' ? v.fr : v.en) : String(v == null ? '' : v))
        const call = async (path, body) => {
          try {
            const r = await fetch('/kybernos-vault/' + path, body === undefined
              ? { credentials: 'same-origin', cache: 'no-store' }
              : { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
            let j = null
            try { j = await r.json() } catch (e) { j = null }
            return j !== null && typeof j === 'object' ? j : { ok: false, error: 'bad_answer' }
          } catch (e) { return { ok: false, error: 'network' } }
        }
        return function PayPanel (props) {
          const sessionId = props !== null && props !== undefined && typeof props.sessionId === 'string' ? props.sessionId : ''
          const [reqs, setReqs] = React.useState([])
          const [code, setCode] = React.useState('')
          const [err, setErr] = React.useState('')
          const [busy, setBusy] = React.useState(false)
          const sending = React.useRef(false), generation = React.useRef(0), dismissed = React.useRef(new Set())
          const [unknown, setUnknown] = React.useState(false)
          React.useEffect(() => {
            let alive = true
            setReqs([]); setCode(''); setErr(''); setUnknown(false); sending.current = false; setBusy(false)
            const look = async () => {
              if (!alive || sending.current) return
              setReqs(prev => prev.some(r => r.expiresAt <= Date.now()) ? prev.filter(r => r.expiresAt > Date.now()) : prev)
              try { if (typeof document !== 'undefined' && document.hidden === true) return } catch (e) { /* no document */ }
              const seq = ++generation.current
              const r = await call('pay/pending?session=' + encodeURIComponent(sessionId))
              if (!alive || seq !== generation.current) return
              // On a cloud computer there is no vault, for good: asking every second would only be refused every second (R22-06).
              if (r.ok !== true && r.error === 'on_cloud_computer') { clearInterval(timer); return }
              if (r.ok !== true || !Array.isArray(r.requests)) { setReqs([]); return }
              const fresh = r.requests.filter(x => x && x.requestId && Number.isFinite(x.expiresAt) && x.expiresAt > Date.now() && !dismissed.current.has(x.requestId))
              setReqs(prev => JSON.stringify(prev) === JSON.stringify(fresh) ? prev : fresh)
            }
            const timer = setInterval(look, 1000)
            look()
            return () => { alive = false; generation.current++; clearInterval(timer) }
          }, [sessionId])
          const first = reqs[0]
          const id = first === undefined ? '' : first.requestId
          React.useEffect(() => { setCode(''); setErr('') }, [id]) // a code typed for one request is never carried to the next
          React.useEffect(() => {
            if (!first) return undefined
            const timer = setTimeout(() => { setReqs(prev => prev.filter(r => r.requestId !== id)); setCode('') }, Math.max(0, first.expiresAt - Date.now()))
            return () => clearTimeout(timer)
          }, [id, first?.expiresAt])
          if (!first?.view || first.expiresAt <= Date.now()) return unknown ? h('p', { role: 'alert', className: 'kbvpay' }, payError({ error: 'network' })) : null
          const v = first.view
          const answer = async (kind) => {
            if (busy || sending.current || dismissed.current.has(id) || first.expiresAt <= Date.now()) return
            if (kind === 'approve' && first.needsCvv === true && cleanCode(code).length < 3) { setErr(kt(PAY_ERR.cvv_required[0], PAY_ERR.cvv_required[1])); return }
            sending.current = true
            const seq = ++generation.current
            setBusy(true); setErr('')
            const r = kind === 'approve' ? await call('pay/approve', { requestId: id, ...(first.needsCvv === true ? { cvv: cleanCode(code) } : {}) }) : await call('pay/cancel', { requestId: id })
            if (seq !== generation.current) return
            sending.current = false
            setBusy(false)
            if (r.ok === true || !PAY_ERR[r.error] || r.error === 'network') { dismissed.current.add(id); setUnknown(!r.ok); setCode(''); setReqs((prev) => prev.filter((x) => x.requestId !== id)); return }
            if (r.error !== 'bad_cvv' && r.error !== 'cvv_required') setCode('')
            setErr(payError(r))
            if (r.error === 'expired' || r.error === 'replaced' || r.error === 'cancelled' || r.error === 'unknown_request' || r.error === 'card_changed' || r.error === 'already_used') setReqs((prev) => prev.filter((x) => x.requestId !== id))
          }
          const more = reqs.length > 1 ? ' (1/' + reqs.length + ')' : ''
          return h('div', { 'data-kb': 'vault-pay', role: 'alertdialog', 'aria-label': tx(v.title), className: 'kbvpay' },
            h('div', { className: 'warn', 'data-kb': 'vault-pay-waiting' }, kt('Un paiement attend ton accord', 'A payment is waiting for your approval') + more),
            h('p', { className: 'fine', 'data-kb': 'vault-pay-deadline' }, kt('Expire au plus tard à ', 'Expires no later than ') + new Date(first.expiresAt).toLocaleTimeString(lang())),
            h('h3', { 'data-kb': 'vault-pay-title' }, tx(v.title)),
            h('dl', null, v.rows.map((r) => [h('dt', { key: r.key + 't' }, tx(r.label)), h('dd', { key: r.key + 'd', 'data-row': r.key }, tx(r.value))])),
            v.why ? h('p', { 'data-kb': 'vault-pay-why' }, h('b', null, kt('Pourquoi on te demande : ', 'Why you are asked: ')), tx(v.why)) : null,
            v.warn.map((w, i) => h('p', { key: 'w' + i, className: 'warn', 'data-kb': 'vault-pay-warn' }, tx(w))),
            first.needsCvv === true
              ? h('div', { 'data-kb': 'vault-pay-codebox' },
                h('label', { className: 'fine', htmlFor: 'kbvpay-code' }, kt('Code de sécurité de la carte', 'Card security code')), ' ',
                h('input', { id: 'kbvpay-code', 'data-kb': 'vault-pay-code', type: 'password', inputMode: 'numeric', autoComplete: 'off', maxLength: 4, name: 'kb-pay-code', value: code, 'aria-label': kt('Code de sécurité', 'Security code'), onChange: (ev) => { setCode(cleanCode(ev.target.value)); setErr('') }, onKeyDown: (ev) => { if (ev.key === 'Enter') answer('approve') } }))
              : null,
            err ? h('p', { className: 'err', role: 'alert', 'data-kb': 'vault-pay-error' }, err) : null,
            h('div', { className: 'acts' },
              h('button', { type: 'button', 'data-kb': 'vault-pay-no', disabled: busy, onClick: () => answer('cancel') }, kt('Ne pas payer', 'Do not pay')),
              h('button', { type: 'button', className: 'pri', 'data-kb': 'vault-pay-yes', disabled: busy, onClick: () => answer('approve') }, kt('Payer ', 'Pay ') + (first.amount ? Number(first.amount.value).toFixed(2) + ' ' + first.amount.currency : ''))),
            v.notes.map((n, i) => h('p', { key: 'n' + i, className: 'fine', 'data-kb': 'vault-pay-note' }, tx(n))))
        }
      }

      // ── the « Vault » page of an agent, a team or a workspace ───────────────────────────────────────────────────────────────────────
      // The same « Allowed for » list as the form of Settings › Vault, seen from one side (decided 2026-12-10, vault lot 2): every item, one switch each. The core plugin draws
      // the sheet's menu and head and asks this seam for the body (`kybernos.vaultScope`); a switch is one call to /kybernos-vault/grant. `scope`: 'chats' (Kaby, the owner's own
      // chats), 'team' (`team:<id>`) or 'workspace' (`workspace:<id>`: it only narrows, an item with no workspace serves everywhere).
      const scopeGrant = (scope, id) => (scope === 'chats' ? 'chats' : scope + ':' + (scope === 'team' ? String(id).toLowerCase() : String(id)))
      const grantsOfEntry = (e) => (e && Array.isArray(e.access) && e.access.length > 0 ? e.access : ['chats'])
      const scopeFilters = () => [['all', kt('Tous', 'All')], ['on', kt('Activés', 'On')], ['login', kt('Identifiants', 'Logins')], ['apikey', kt('Clés', 'Keys')], ['secret', kt('Secrets', 'Secrets')], ['card', kt('Cartes', 'Cards')]]
      const buildScopePanel = (React) => {
        const h = React.createElement
        const call = async (path, body) => {
          try {
            const r = await fetch('/kybernos-vault/' + path, body === undefined
              ? { credentials: 'same-origin', cache: 'no-store' }
              : { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
            let j = null
            try { j = await r.json() } catch (e) { j = null }
            return j !== null && typeof j === 'object' ? j : { ok: false, error: 'bad_answer' }
          } catch (e) { return { ok: false, error: 'network' } }
        }
        const ico = (name) => h('span', { className: 'kbvlt-svg', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: ICON_PATHS[name] } })
        return function VaultScope (p) {
          const scope = p.scope === 'team' || p.scope === 'workspace' ? p.scope : 'chats'
          const grant = scopeGrant(scope, p.id)
          const [entries, setEntries] = React.useState(null)
          const [fail, setFail] = React.useState('')
          const [uses, setUses] = React.useState([])
          const [q, setQ] = React.useState('')
          const [filter, setFilter] = React.useState('all')
          const [busy, setBusy] = React.useState('')
          const [msg, setMsg] = React.useState('')
          const [expandId, setExpandId] = React.useState(null)
          React.useEffect(() => {
            let alive = true
            ;(async () => {
              const r = await call('list')
              if (!alive) return
              if (r.ok === true && Array.isArray(r.entries)) setEntries(r.entries)
              else { setEntries([]); setFail(r.error === 'locked' || r.error === 'vault_locked' ? 'locked' : 'off') }
              if (scope === 'team') {
                const a = await call('activity?limit=200')
                if (alive && Array.isArray(a.activity)) setUses(a.activity.filter((x) => typeof x.by === 'string' && (' ' + x.by + ' ').indexOf(' team:' + String(p.id).toLowerCase()) >= 0).slice(0, 5))
              }
            })()
            return () => { alive = false }
          }, [grant])
          const isOn = (e) => grantsOfEntry(e).indexOf(grant) >= 0
          const lockedReason = (e) => {
            if (e.kind === 's3') return kt('Un bucket S3 reste dans tes propres conversations : il ne se partage pas.', 'An S3 bucket stays in your own chats: it is not shared.')
            if (scope === 'team' && e.kind === 'card') return kt('Une carte ne sert que dans ta propre conversation.', 'A card is used in your own chat only.')
            if (scope === 'team' && e.kind === 'secret' && !isOn(e)) return kt('Ce secret local ne peut pas être partagé.', 'This local secret cannot be shared.')
            if (scope === 'chats' && isOn(e) && !grantsOfEntry(e).some((g) => g.indexOf('team:') === 0)) return kt('Seules tes conversations l’utilisent : pour l’enlever ici, ouvre-le d’abord à une équipe.', 'Only your chats use it: to turn it off here, open it to a team first.')
            return ''
          }
          const flip = async (e, allWorkspaces = false) => {
            if (e.kind === 's3') return
            if (busy !== '' || lockedReason(e) !== '') return
            if (!allWorkspaces && scope === 'workspace' && isOn(e) && grantsOfEntry(e).filter(x => x.startsWith('workspace:')).length === 1) { setExpandId(e.id); return }
            setExpandId(null)
            setBusy(e.id); setMsg('')
            const r = await call('grant', { id: e.id, grant, on: !isOn(e), updatedAt: e.updatedAt, allWorkspaces })
            setBusy('')
            if (r.ok === true && r.entry) setEntries((list) => (list || []).map((x) => (x.id === e.id ? Object.assign({}, x, r.entry) : x)))
            else setMsg(typeof r.message === 'string' && r.message !== '' ? r.message : kt('Le changement n’a pas pu être enregistré.', 'The change could not be saved.'))
          }
          const sub = (e) => {
            const base = subtitleOf(e)
            if (scope !== 'workspace') return base
            const n = grantsOfEntry(e).filter((g) => g.indexOf('workspace:') === 0).length
            return base + ' · ' + (n === 0 ? kt('sert dans tous les espaces', 'used in every workspace') : (n === 1 ? kt('limité à 1 espace', 'limited to 1 workspace') : kt('limité à ' + n + ' espaces', 'limited to ' + n + ' workspaces')))
          }
          const hint = scope === 'team'
            ? kt('Activer un élément ici revient à cocher l’équipe « ' + p.name + ' » dans Réglages › Coffre. L’équipe ne voit jamais la valeur, et chaque utilisation te demande ton accord (une heure au plus dans ta conversation).', 'Turning an item on here is ticking the team “' + p.name + '” in Settings › Vault. The team never sees the value, and every use asks for your approval (at most one hour in your chat).')
            : scope === 'workspace'
              ? kt('Activé ici, un élément ne sert plus que dans les espaces où il est activé. Sans aucun espace, il sert partout.', 'Turned on here, an item is only used in the workspaces where it is on. With no workspace, it is used everywhere.')
              : kt('Kaby utilise les éléments activés dans tes propres conversations, avec ton accord une fois par tâche. Il ne voit jamais leur valeur.', 'Kaby uses the items turned on in your own chats, with your approval once per task. It never sees their value.')
          if (entries === null) return h('div', { className: 'kbvsc', 'data-kb': 'vault-scope' }, h('p', { className: 'kbvlt-hint' }, kt('Chargement…', 'Loading…')))
          const all = entries.filter((e) => scope === 'chats' || e.kind !== 's3') // an S3 bucket is owner-only: never offered to a team or a workspace
          const nOn = all.filter(isOn).length
          const ql = q.trim().toLowerCase()
          const rows = all.filter((e) => (filter === 'all' || (filter === 'on' ? isOn(e) : (filter === 'apikey' ? (e.kind === 'apikey' || e.kind === 's3') : e.kind === filter))) && (ql === '' || (String(e.name) + ' ' + sub(e)).toLowerCase().indexOf(ql) >= 0))
          const open = () => { try { if (typeof p.openVault === 'function') p.openVault() } catch (e) { /* nothing to open */ } }
          const addButton = h('button', { type: 'button', className: 'kbvlt-btn sm', 'data-kb': 'vault-scope-add', onClick: open }, ico('plus'), ' ' + kt('Ajouter au coffre', 'Add to the vault'))
          // The page around it can draw the top line (title, count, help, search, action), like its other sections do.
          let head = null
          try { if (typeof p.head === 'function') head = p.head({ title: kt('Coffre', 'Vault'), count: nOn, help: hint, search: all.length === 0 ? null : { value: q, onChange: setQ, label: kt('Chercher dans le coffre', 'Search the vault'), dataKb: 'vault-scope-search' }, action: addButton }) || null } catch (e) { head = null }
          return h('div', { className: 'kbvsc', 'data-kb': 'vault-scope', 'data-scope': scope },
            fail !== '' ? h('div', { className: 'kbvlt-banner warn', 'data-kb': 'vault-scope-fail' }, fail === 'locked' ? kt('Le coffre est verrouillé : ouvre-le dans Réglages › Coffre.', 'The vault is locked: open it in Settings › Vault.') : kt('Le coffre ne répond pas pour l’instant.', 'The vault is not answering right now.')) : null,
            head !== null ? head : h('div', { className: 'kbvsc-bar' },
              h('label', { className: 'kbvsc-search' }, ico('search'), h('input', { value: q, 'data-kb': 'vault-scope-search', placeholder: kt('Chercher dans le coffre…', 'Search the vault…'), 'aria-label': kt('Chercher dans le coffre', 'Search the vault'), onChange: (ev) => setQ(ev.target.value) })),
              h('span', { className: 'kbvsc-count', 'data-kb': 'vault-scope-count' }, kt(nOn + ' sur ' + all.length + ' activé' + (nOn > 1 ? 's' : ''), nOn + ' of ' + all.length + ' on')),
              addButton),
            h('div', { className: 'kbvlt-chips', role: 'group', 'aria-label': kt('Filtrer', 'Filter') }, scopeFilters().map((f) => h('button', { type: 'button', key: f[0], className: 'kbvlt-chip', 'aria-pressed': filter === f[0], 'data-kb': 'vault-scope-filter', onClick: () => setFilter(f[0]) }, f[1]))),
            h('div', { className: 'kbvsc-list', 'data-kb': 'vault-scope-list' },
              all.length === 0 && fail === ''
                ? h('div', { className: 'kbvlt-empty' }, h('p', null, h('b', null, kt('Le coffre est vide.', 'The vault is empty.'))), h('p', null, kt('Ajoute un identifiant, une clé d’API ou un secret dans Réglages › Coffre, puis active-le ici.', 'Add a login, an API key or a secret in Settings › Vault, then turn it on here.')))
                : rows.length === 0 ? h('p', { className: 'kbvlt-hint', style: { padding: '14px 16px' } }, kt('Rien ne correspond.', 'Nothing matches.'))
                  : rows.map((e) => {
                    const on = isOn(e)
                    const why = lockedReason(e)
                    return h('div', { className: 'kbvsc-row' + (why !== '' && !on ? ' off' : ''), key: e.id, 'data-kb': 'vault-scope-row', 'data-id': e.id },
                      h('span', { className: 'kbvlt-ico t' + tintOf(e.name) }, e.kind === 'login' || e.kind === 'apikey' ? String(e.name || '?').trim().charAt(0).toUpperCase() : ico(KIND_ICON[e.kind] || 'key')),
                      h('span', { className: 'kbvlt-it-main' }, h('span', { className: 'kbvlt-it-t' }, e.name), h('span', { className: 'kbvlt-it-s' }, why !== '' ? why : sub(e))),
                      h('button', { type: 'button', role: 'switch', className: 'kbvsc-sw', 'aria-checked': on ? 'true' : 'false', 'aria-label': e.name, title: why || undefined, disabled: why !== '' || busy === e.id, 'data-kb': 'vault-scope-switch', onClick: () => flip(e) }, h('span', null)))
                  })),
            expandId && scope === 'workspace' && rows.some(e => e.id === expandId) ? h('div', { className: 'kbvlt-confirm' }, h('span', null, rows.find(e => e.id === expandId).name, kt(' : autoriser tous les espaces actuels et futurs ?', ': allow all current and future workspaces?')), h('button', { type: 'button', className: 'kbvlt-btn', onClick: () => setExpandId(null) }, kt('Annuler', 'Cancel')), h('button', { type: 'button', className: 'kbvlt-btn pri', 'data-act': 'scope-all', onClick: () => flip(rows.find(e => e.id === expandId), true) }, kt('Tous les espaces', 'All workspaces'))) : null,
            msg !== '' ? h('p', { className: 'kbvlt-err', role: 'alert', 'data-kb': 'vault-scope-error' }, msg) : null,
            head !== null ? null : h('p', { className: 'kbvlt-hint' }, hint),
            scope === 'team' ? h('div', { className: 'kbvsc-uses', 'data-kb': 'vault-scope-uses' },
              h('h3', null, kt('Dernières utilisations par cette équipe', 'Last uses by this team')),
              uses.length === 0 ? h('p', { className: 'kbvlt-hint' }, kt('Aucune pour l’instant.', 'None yet.'))
                : uses.map((r) => { const d = describeActivity(r, (id) => { const x = all.filter((y) => y.id === id)[0]; return x ? x.name : '' }); return h('div', { className: 'kbvsc-use', key: r.id }, h('span', null, d.text), h('small', null, when(r.at))) })) : null)
        }
      }

      const mount = (ctx, scope) => {
        try {
          const slots = scope.slots
          if (slots == null || typeof slots.inject !== 'function') return
          const React = typeof require === 'function' ? require('react') : null
          if (React == null) return
          ctx.effect(() => { const s = document.createElement('style'); s.dataset.plugin = '@local/kybernos-vault'; s.textContent = CSS; document.head.appendChild(s); return () => s.remove() }, 'kybernos-vault: styles')
          let openChat = null
          try {
            const service = ctx.get('uiWorkspace')
            if (typeof service?.openSession === 'function') openChat = id => service.openSession(id)
          } catch { /* No navigation service: keep approval in chat only. */ }
          const Page = buildPage(React, openChat)
          ctx.effect(() => slots.inject('settings.section', () => slots.register(
            { name: 'settings.section', id: 'kybernos-vault', order: 33, label: () => kt('Coffre', 'Vault') },
            () => React.createElement(Page))), 'kybernos-vault: section')
          // The payment panel: its own try/catch, so that a dock that is not there never takes the Settings section down with it.
          try {
            const PayPanel = buildPayPanel(React)
            ctx.effect(() => slots.inject('conversation.composer.dock', () => slots.register(
              { name: 'conversation.composer.dock', id: 'kybernos-vault-pay', order: 2 },
              (props) => { try { return React.createElement(PayPanel, props) } catch (e) { return null } })), 'kybernos-vault: payment panel')
          } catch (e) { /* the panel is optional: a payment then waits in the tool until it times out */ }
          // What the person's cloud computers ask of this vault (vault lot 2): its own try/catch, like the payment panel.
          try {
            const RelayAsk = buildRelayCard(React)
            // The input dock, not the composer's: it is drawn on the new-chat screen too, so a request is seen wherever the person is in the app, not only inside a chat.
            ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
              { name: 'conversation.input.dock', id: 'kybernos-vault-relay', order: 3 },
              () => { try { return React.createElement(RelayAsk) } catch (e) { return null } })), 'kybernos-vault: cloud computer requests')
          } catch (e) { /* the card is optional: the request then expires, a refusal */ }
          // The « Vault » page of an agent, a team or a workspace (the core plugin draws its menu and head, see buildScopePanel).
          try {
            const VaultScope = buildScopePanel(React)
            const AutomationView = buildAutomationView(React)
            const key = Symbol.for('kybernos.vaultScope')
            ctx.effect(() => { globalThis[key] = (hh, props) => props?.scope === 'automation' ? hh(AutomationView, { key: props.id, id: props.id }) : hh(VaultScope, props); return () => { try { delete globalThis[key] } catch (e) { /* gone */ } } }, 'kybernos-vault: scope page')
          } catch (e) { /* the page then says the vault is not switched on */ }
        } catch (e) { /* the section is optional */ }
      }

      const start = (ctx) => {
        try { ctx.inject(['slots'], (scope) => { mount(ctx, scope || {}) }) } catch (e) { /* optional */ }
      }

      return { name: NAME, inject: [], apply: start, __test: { buildPayPanel, buildScopePanel, buildRelayCard, payHow, payWhy, kt, lang, readOrigin, luhn, brandOfNumber, brandById, genPassword, validate, totpView, clearClipboardLater, describeActivity, when, say, visibleEntries, subtitleOf, last4Of, tintOf, hostOf, groupNumber, reformatNumber, reformatExpiry, maskedNumber, cleanCode, parseLimit, limitText, toClipboard, CSS, SHOW_MS, CLIP_MS, ICON_PATHS, ALPHABET, FILTERS, KINDS, buildPage } }
    } catch (e) {
      console.warn('[kybernos-vault] disabled:', e)
      return { apply () {} }
    }
  }
})
