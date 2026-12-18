// client-page.mjs — the page a visitor opens to leave a request: its markup, and nothing else. Pure, no import: the team space serves it (lib/pages.mjs) and Kybernos draws the very
// same one as a preview, so what the owner sees before they publish is what their clients get. No script and no inline style in it: public/js/client.mjs only makes it nicer.
export const COLORS = Object.freeze(['clay', 'forest', 'navy', 'plum'])
export const LANGS = Object.freeze(['fr', 'en'])
export const MAX_QUANTITY = 9999

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
const WORDS = {
  fr: { choose: 'Choisissez', yours: 'Votre demande', each: 'l’unité', quantity: 'Quantité', estimate: 'Estimation', send: 'Envoyer la demande', goes: (n) => 'Vos réponses sont envoyées à ' + n + '.', pick: 'Choisir', done: 'Demande reçue', thanks: (n) => n + ' a bien reçu votre demande.', again: 'Nouvelle demande', optional: 'facultatif', privacy: 'Vos données', missing: (f) => 'Il manque : ' + f + '.', check: (f) => 'À vérifier : ' + f + '.', nothing: 'Choisissez au moins un article.', later: 'Trop de demandes pour le moment. Réessayez dans un quart d’heure.', failed: 'La demande n’a pas pu être enregistrée. Vérifiez vos réponses.' },
  en: { choose: 'Choose', yours: 'Your request', each: 'each', quantity: 'Quantity', estimate: 'Estimate', send: 'Send the request', goes: (n) => 'Your answers are sent to ' + n + '.', pick: 'Choose', done: 'Request received', thanks: (n) => n + ' has received your request.', again: 'New request', optional: 'optional', privacy: 'Your data', missing: (f) => 'Missing: ' + f + '.', check: (f) => 'Please check: ' + f + '.', nothing: 'Choose at least one item.', later: 'Too many requests for now. Try again in fifteen minutes.', failed: 'The request could not be saved. Please check your answers.' },
}
export const wordsOf = (lang) => WORDS[lang] ?? WORDS.en

/** An amount in its currency, or a plain number. */
export const priced = (v, currency, lang) => v.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB', currency ? { style: 'currency', currency, minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 2 })

const INPUT = { text: 'type="text" maxlength="200"', email: 'type="email" maxlength="320" autocomplete="email"', phone: 'type="tel" maxlength="64" autocomplete="tel"', url: 'type="url" maxlength="2000" placeholder="https://"', number: 'type="number" step="any"', date: 'type="date"' }
function field (f, value, w) {
  const name = 'f.' + f.key
  const need = f.required ? ' required' : ''
  const label = '<span>' + esc(f.label) + (f.required ? '' : ' <small>(' + w.optional + ')</small>') + '</span>'
  if (f.type === 'checkbox') return '<label class="check"><input type="checkbox" name="' + name + '" value="on"' + (value ? ' checked' : '') + '><span>' + esc(f.label) + '</span></label>'
  if (f.type === 'longtext') return '<label>' + label + '<textarea name="' + name + '" rows="3" maxlength="2000"' + need + '>' + esc(value) + '</textarea></label>'
  if (f.type === 'choice') return '<label>' + label + '<select name="' + name + '"' + need + '><option value="">' + w.pick + '</option>' + f.options.map((o) => '<option value="' + esc(o.key) + '"' + (o.key === value ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') + '</select></label>'
  return '<label>' + label + '<input name="' + name + '" ' + INPUT[f.type] + ' value="' + esc(value) + '"' + need + '></label>'
}

/**
 * The page: `{ name (who it is for), title, intro, lang, color, fields: [{ key, type, label, required, options }], items: [{ id, title, amount, picture }] | null, currency }`, and what one
 * answer needs: `{ action, csrf, values, quantities, error, done, privacy }`. `values` and `quantities` bring back what the visitor wrote when something has to be corrected.
 */
export function clientPage (p, { action = '', csrf = '', values = {}, quantities = {}, error = '', done = false, privacy = '' } = {}) {
  const w = wordsOf(p.lang)
  const items = p.items ?? []
  const cover = items.find((i) => i.picture)
  const hero = '<header class="hero">' + (cover ? '<img src="' + esc(cover.picture) + '" alt="">' : '') + '<p>' + esc(p.name) + '</p><h1>' + esc(p.intro || p.title) + '</h1></header>'
  const color = COLORS.includes(p.color) ? p.color : COLORS[0]
  const page = (inner) => '<main class="site" data-color="' + color + '" lang="' + (LANGS.includes(p.lang) ? p.lang : 'en') + '">' + inner + '</main>'
  if (done) return page('<section class="done"><h1>' + w.done + '</h1><p>' + esc(w.thanks(p.name)) + '</p><a href="' + esc(action) + '">' + w.again + '</a></section>')
  const good = (i) => {
    const q = quantities[i.id] || 0
    return '<li class="good"' + (q ? ' data-on' : '') + '>' + (i.picture ? '<img src="' + esc(i.picture) + '" alt="" loading="lazy">' : '') + '<div><b>' + esc(i.title) + '</b>' + (i.amount === null ? '' : '<small>' + esc(priced(i.amount, p.currency, p.lang)) + ' ' + w.each + '</small>')
      + '<label><span class="off">' + w.quantity + ' : ' + esc(i.title) + '</span><input type="number" inputmode="numeric" name="q.' + esc(i.id) + '" min="0" max="' + MAX_QUANTITY + '" step="1" value="' + q + '"' + (i.amount === null ? '' : ' data-price="' + i.amount + '"') + '></label></div></li>'
  }
  const sum = items.reduce((n, i) => n + (i.amount ?? 0) * (quantities[i.id] || 0), 0)
  return page(hero + '<form class="order" method="post" action="' + esc(action) + '"' + (items.length ? '' : ' data-alone') + '>'
    + (items.length ? '<section><h2>' + w.choose + '</h2><ul class="choose">' + items.map(good).join('') + '</ul></section>' : '')
    + '<section class="you"><h2>' + w.yours + '</h2>' + (error ? '<p class="wrong" role="alert">' + esc(error) + '</p>' : '')
    + p.fields.map((f) => field(f, values[f.key], w)).join('')
    + '<label class="off" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><input type="hidden" name="_csrf" value="' + esc(csrf) + '">'
    + (items.some((i) => i.amount !== null) ? '<p class="sum" data-currency="' + esc(p.currency || '') + '"><span>' + w.estimate + '</span><output>' + esc(priced(sum, p.currency, p.lang)) + '</output></p>' : '')
    + '<button>' + w.send + '</button><small>' + esc(w.goes(p.name)) + (privacy ? ' <a href="' + esc(privacy) + '">' + w.privacy + '</a>' : '') + '</small></section></form>')
}
