// The site of an app, drawn from the copies that were published (web/register.mjs): each page is one whole HTML document. Pure: no disk, no clock, no database.
//
// What a table shows to visitors is said here, in WEB, the way « Has web view » does it in other tools: its address, its public fields, and what a visitor does with it. A field that is not in the
// list is never in a page, and a `personal` one cannot be put in it.
//   whole     the table goes online in one go (the services, the team), not record by record
//   needs     what the visitor does needs a computer that answers: these pages are not in the folder of files sent to a host

export const WEB = Object.freeze({
  site_page: { app: 'website', route: '', fields: ['title', 'path', 'menu', 'order', 'description', 'html', 'css', 'js'] },
  blog_post: { app: 'blog', route: 'blog', fields: ['title', 'topic', 'author', 'date', 'summary', 'cover', 'body'], may: ['topic', 'author', 'date', 'summary', 'cover'] },
  form: { app: 'forms', route: 'f', fields: ['title', 'kind', 'intro', 'thanks'], needs: true },
  service: { app: 'appointments', route: 'rdv', fields: ['title', 'description', 'duration', 'price', 'place', 'staff'], may: ['description', 'duration', 'price', 'place', 'staff'], whole: ['status', 'live'], needs: true },
  staff: { app: 'people', route: 'equipe', fields: ['title', 'role', 'bio', 'photo'], may: ['role', 'bio', 'photo'], whole: ['status', 'active'] },
})
export const COLORS = Object.freeze({ blue: '#2f5bd7', green: '#217a4b', plum: '#8a3f73', brick: '#a6482f', ink: '#24272e' })

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const slugOf = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'page'
/** « /Venir au salon » → « /venir-au-salon »; an empty one is made from the title. */
export const pathOf = (path, title) => (String(path ?? '').trim() === '/' ? '/' : '/' + String(path || title).split('/').map((p) => p.trim()).filter(Boolean).map(slugOf).join('/'))

const LINK = /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i
const inline = (s) => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => (LINK.test(u) ? `<a href="${u}">${t}</a>` : t))
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>')
/** The Markdown people and Kaby write in an article: headings, lists, quotes, links, bold and italic. Everything else is text; HTML is shown, never run. */
export function markdown (text) {
  const out = []
  for (const block of String(text ?? '').replace(/\r/g, '').split(/\n{2,}/)) {
    let list = null
    let para = []
    const flush = () => { if (para.length > 0) out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = [] }
    const close = () => { if (list !== null) out.push('</' + list + '>'); list = null }
    for (const line of block.split('\n')) {
      const head = /^(#{1,3})\s+(.+)/.exec(line)
      const item = /^\s*(?:[-*•]|(\d+)[.)])\s+(.+)/.exec(line)
      const quote = /^>\s?(.*)/.exec(line)
      if (item) { flush(); const want = item[1] ? 'ol' : 'ul'; if (list !== want) { close(); out.push('<' + want + '>'); list = want } out.push('<li>' + inline(item[2]) + '</li>'); continue }
      close()
      if (head) { flush(); const n = Math.min(4, head[1].length + 1); out.push(`<h${n}>${inline(head[2])}</h${n}>`) } else if (quote) { flush(); out.push('<blockquote>' + inline(quote[1]) + '</blockquote>') } else if (line.trim() !== '') para.push(line.trim())
    }
    flush(); close()
  }
  return out.join('\n')
}

const WORDS = {
  fr: { book: 'Réserver', team: 'L’équipe', blog: 'Blog', read: 'Lire l’article', all: 'Tous les articles', with: 'Avec', any: 'Peu importe', day: 'Jour', pick: 'Choisis une prestation', free: 'Moments libres', none: 'Aucun moment libre ce jour-là.', name: 'Ton nom', email: 'Ton e-mail', phone: 'Ton téléphone', ask: 'Demander ce rendez-vous', send: 'Envoyer', thanks: 'Merci, c’est bien reçu.', booked: 'Ta demande est envoyée.', wrong: 'Cela n’a pas marché. Vérifie et recommence.', gone: 'Page introuvable', back: 'Retour à l’accueil', min: 'min', shop: 'Sur place', home: 'À domicile', online: 'En visio', phoneP: 'Par téléphone', closed: 'Ce formulaire est fermé.', must: 'obligatoire', soon: 'Il n’y a encore rien ici.' },
  en: { book: 'Book', team: 'The team', blog: 'Blog', read: 'Read the article', all: 'All the articles', with: 'With', any: 'Anyone', day: 'Day', pick: 'Choose a service', free: 'Free times', none: 'No free time on that day.', name: 'Your name', email: 'Your email', phone: 'Your phone', ask: 'Ask for this appointment', send: 'Send', thanks: 'Thank you, we have it.', booked: 'Your request is sent.', wrong: 'That did not work. Check it and try again.', gone: 'Page not found', back: 'Back to the start', min: 'min', shop: 'At our place', home: 'At your place', online: 'Video call', phoneP: 'By phone', closed: 'This form is closed.', must: 'required', soon: 'Nothing here yet.' },
}

export const SITE_CSS = `*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;font:400 17px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d1f24;background:#fff;--ink2:#5c6068;--line:#e4e5e2;--soft:#f5f5f2;--r:14px}
img{max-width:100%;display:block}a{color:var(--main)}h1,h2,h3,h4{line-height:1.2;text-wrap:balance;margin:1.6em 0 .5em}h1{font-size:clamp(32px,6vw,52px);letter-spacing:-.02em;margin-top:0}h2{font-size:clamp(23px,3.4vw,30px);letter-spacing:-.01em}h3{font-size:20px}p,ul,ol,blockquote{margin:0 0 1.1em}
kybernos-menu,kybernos-pied,kybernos-bloc{display:block}.wrap,.sec{max-width:1040px;margin:0 auto;padding:0 24px}.sec{padding-block:56px}.top{display:flex;flex-wrap:wrap;gap:6px 28px;align-items:center;padding:18px 24px;max-width:1040px;margin:0 auto}.top>a{font-weight:650;font-size:19px;color:inherit;text-decoration:none;margin-right:auto}
.menu{display:flex;flex-wrap:wrap;gap:4px 22px}.menu a{color:var(--ink2);text-decoration:none;min-height:40px;display:flex;align-items:center}.menu a:hover{color:inherit}.foot{border-top:1px solid var(--line);margin-top:64px;padding:26px 24px;color:var(--ink2);text-align:center;font-size:15px}
.hero{padding-block:clamp(56px,11vw,120px)}.lead{font-size:clamp(18px,2.4vw,22px);color:var(--ink2);max-width:36em}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border:0;border-radius:var(--r);background:var(--main);color:#fff;font:600 16px/1 inherit;font-family:inherit;text-decoration:none;cursor:pointer}.btn:disabled{opacity:.5}
.cards{display:grid;gap:28px;grid-template-columns:repeat(auto-fill,minmax(min(280px,100%),1fr))}.card{display:block;color:inherit;text-decoration:none}.card img{aspect-ratio:16/10;object-fit:cover;width:100%;border-radius:var(--r);margin-bottom:14px}.card h3{margin:0 0 6px}.card p{color:var(--ink2);margin:0}.card small,.meta{color:var(--ink2);font-size:14.5px}.people img{aspect-ratio:1}
.read{max-width:700px;margin:0 auto;padding:40px 24px}.read>img{border-radius:var(--r);margin:26px 0}blockquote{border-left:3px solid var(--line);padding-left:18px;color:var(--ink2);margin-left:0}
form{display:grid;gap:18px;max-width:560px}label,legend{font-weight:600;font-size:16px;display:grid;gap:7px}fieldset{border:0;padding:0;margin:0;display:grid;gap:8px}fieldset label{display:flex;gap:10px;align-items:center;font-weight:400;min-height:36px}input:not([type=radio]):not([type=checkbox]),textarea,select{font:inherit;font-weight:400;width:100%;min-height:48px;padding:10px 14px;border:1px solid #c9cbc6;border-radius:10px;background:#fff;color:inherit}textarea{min-height:120px}input[type=radio],input[type=checkbox]{width:20px;height:20px;accent-color:var(--main);flex:none}
.pick{display:grid;gap:10px}.pick button,.times button{font:inherit;color:inherit;background:var(--soft);border:2px solid transparent;border-radius:var(--r);cursor:pointer;text-align:left;padding:14px 18px;display:flex;flex-wrap:wrap;gap:2px 16px;justify-content:space-between}.pick small{flex-basis:100%;color:var(--ink2)}.times{display:flex;flex-wrap:wrap;gap:8px}.times button{padding:9px 14px}[aria-pressed=true]{border-color:var(--main)!important;background:#fff!important}.said{padding:16px 18px;border-radius:var(--r);background:var(--soft)}.said:empty{display:none}
[hidden]{display:none!important}form[data-kyb-booking]{margin-top:28px}:focus-visible{outline:3px solid var(--main);outline-offset:2px}`

const eur = (n, lang) => new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { style: 'currency', currency: 'EUR', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n)
const dayOf = (d, lang) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? new Date(d + 'T12:00:00Z').toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '')

/**
 * The pages of a site. `site` is `{ name, line, color, lang, fields }`, `shown` the published copies (`{ id, object, slug, at, values }`), `picture(object, id, field, value)` the address of a
 * picture or ''. Answers `{ paths, page(path, { static }), needs(path) }`; `page` is null for an address that does not exist.
 */
export function siteOf ({ site, shown, picture = () => '' }) {
  const lang = site.lang === 'en' ? 'en' : 'fr'
  const w = WORDS[lang]
  const hidden = (object, k) => WEB[object].may?.includes(k) === true && site.fields?.[object]?.includes(k) === true
  const of = (object) => shown.filter((x) => x.object === object).map((x) => ({ ...x, values: Object.fromEntries(WEB[object].fields.filter((k) => !hidden(object, k)).map((k) => [k, x.values[k]])), questions: x.values.questions }))
  const posts = of('blog_post').sort((a, b) => String(b.values.date ?? '').localeCompare(String(a.values.date ?? '')))
  const services = of('service')
  const staff = of('staff')
  const forms = of('form')
  const pages = of('site_page').sort((a, b) => (a.values.order ?? 1e9) - (b.values.order ?? 1e9) || String(a.values.title).localeCompare(String(b.values.title)))
  const img = (x, k) => { const u = picture(x.object, x.id, k, x.values[k]); return u === '' ? '' : `<img src="${esc(u)}" alt="">` }

  const blogCards = (l) => `<div class="cards">${l.map((x) => `<a class="card" href="/blog/${x.slug}">${img(x, 'cover')}<h3>${esc(x.values.title)}</h3><p>${esc(x.values.summary)}</p><small>${esc([x.values.topic, dayOf(x.values.date, lang)].filter(Boolean).join(', '))}</small></a>`).join('')}</div>`
  const team = () => `<div class="cards people">${staff.map((x) => `<div class="card">${img(x, 'photo')}<h3>${esc(x.values.title)}</h3><p>${esc(x.values.role)}</p><p>${esc(x.values.bio)}</p></div>`).join('')}</div>`
  const names = new Map(staff.map((x) => [x.id, x.values.title]))
  const booking = () => `<div data-kyb-book class="pick" data-names="${esc(JSON.stringify(Object.fromEntries(names)))}">${services.map((x) => `<button type="button" data-service="${esc(x.id)}" aria-pressed="false"><b>${esc(x.values.title)}</b><span>${esc([x.values.duration ? x.values.duration + ' ' + w.min : '', typeof x.values.price === 'number' ? eur(x.values.price, lang) : ''].filter(Boolean).join(', '))}</span><small>${esc([x.values.description, { shop: '', home: w.home, online: w.online, phone: w.phoneP }[x.values.place]].filter(Boolean).join(' '))}</small></button>`).join('')}</div>
<form data-kyb-booking hidden><label>${w.day}<input type="date" name="date" required></label><div><b>${w.free}</b><div class="times" data-times></div></div><label>${w.name}<input name="name" autocomplete="name" maxlength="120" required></label><label>${w.email}<input type="email" name="email" autocomplete="email" required></label><label>${w.phone}<input type="tel" name="phone" autocomplete="tel"></label><button class="btn">${w.ask}</button><p class="said" role="status"></p></form>`
  const field = (q, i) => {
    const n = 'q' + i
    const req = q.must ? ' required' : ''
    const label = esc(q.title) + (q.must ? ` <span class="meta">${w.must}</span>` : '')
    if (q.kind === 'one' || q.kind === 'many') return `<fieldset${q.must ? ' data-must' : ''}><legend>${label}</legend>${q.choices.map((c) => `<label><input type="${q.kind === 'one' ? 'radio' : 'checkbox'}" name="${n}" value="${esc(c)}"${q.kind === 'one' ? req : ''}>${esc(c)}</label>`).join('')}</fieldset>`
    const type = { email: 'email', phone: 'tel', number: 'number', date: 'date' }[q.kind] ?? 'text'
    return `<label><span>${label}</span>${q.kind === 'long' ? `<textarea name="${n}" maxlength="5000"${req}></textarea>` : `<input type="${type}" name="${n}" maxlength="300"${req}>`}</label>`
  }
  const asked = (x) => `<form data-kyb-form="${esc(x.id)}">${x.questions.map(field).join('')}<button class="btn">${w.send}</button><p class="said" role="status"></p></form>`

  /** A block a page asks for by name; '' when its module has nothing online. */
  const block = (type, more) => {
    if (type === 'rendez-vous') return services.length > 0 ? `<section class="sec" id="rdv"><h2>${w.book}</h2>${booking()}</section>` : ''
    if (type === 'equipe') return staff.length > 0 ? `<section class="sec"><h2>${w.team}</h2>${team()}</section>` : ''
    if (type === 'blog') return posts.length > 0 ? `<section class="sec"><h2>${w.blog}</h2>${blogCards(posts.slice(0, 3))}<p><a href="/blog">${w.all}</a></p></section>` : ''
    if (type === 'formulaire') { const f = forms.find((x) => x.slug === more) ?? (more ? undefined : forms[0]); return f ? `<section class="sec"><h2>${esc(f.values.title)}</h2><p class="lead">${esc(f.values.intro)}</p>${asked(f)}</section>` : '' }
    return ''
  }
  const menu = () => `<nav class="menu">${[services.length > 0 && ['/rdv', w.book], staff.length > 0 && ['/equipe', w.team], posts.length > 0 && ['/blog', w.blog], ...pages.filter((p) => p.values.menu === true && p.slug !== '/').map((p) => [p.slug, p.values.title])].filter(Boolean).map(([a, t]) => `<a href="${esc(a)}">${esc(t)}</a>`).join('')}</nav>`
  const foot = () => `<footer class="foot">${esc([site.name, site.line].filter(Boolean).join(', '))}</footer>`
  const frame = (body) => `<header class="top"><a href="/">${esc(site.name)}</a><kybernos-menu></kybernos-menu></header>\n<main>${body}</main>\n<kybernos-pied></kybernos-pied>`
  /** The blocks filled in. `hint`, in the editor, says what an empty block waits for. */
  const fill = (html, hint) => String(html ?? '')
    .replace(/<kybernos-menu\b[^>]*>[\s\S]*?<\/kybernos-menu>/gi, () => `<kybernos-menu>${menu()}</kybernos-menu>`)
    .replace(/<kybernos-pied\b[^>]*>[\s\S]*?<\/kybernos-pied>/gi, () => `<kybernos-pied>${foot()}</kybernos-pied>`)
    .replace(/<kybernos-bloc\b([^>]*)>[\s\S]*?<\/kybernos-bloc>/gi, (m, at) => { const a = (k) => new RegExp(k + '="([^"]*)"').exec(at)?.[1] ?? ''; return `<kybernos-bloc type="${a('type')}"${a('nom') ? ` nom="${a('nom')}"` : ''}>${block(a('type'), a('nom')) || (hint ? hint(a('type')) : '')}</kybernos-bloc>` })
  const doc = ({ title, description = '', body, css = '', js = '', more = '' }) => `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${description ? `<meta name="description" content="${esc(String(description).slice(0, 300))}">` : ''}
<style>${SITE_CSS}
body{--main:${COLORS[site.color] ?? COLORS.blue}}</style><style>${String(css ?? '').replace(/<\/style/gi, '')}</style></head>
<body>${body}
${js ? `<script>{${String(js).replace(/<\/script/gi, '<\\/script')}\n}</script>` : ''}${more}</body></html>`
  const draw = (p, more, hint) => doc({ title: p.title + (p.title === site.name ? '' : ', ' + site.name), description: p.description, css: p.css, js: p.js, body: fill(p.body, hint), more })
  const own = (v) => ({ title: v.title, description: v.description, css: v.css, js: v.js, body: v.html })
  const post = (x) => ({ title: x.values.title, description: x.values.summary, body: frame(`<article class="read"><h1>${esc(x.values.title)}</h1><p class="meta">${esc([x.values.author, dayOf(x.values.date, lang)].filter(Boolean).join(', '))}</p>${x.values.summary ? `<p class="lead">${esc(x.values.summary)}</p>` : ''}${img(x, 'cover')}${markdown(x.values.body)}</article>`) })
  const form = (x) => ({ title: x.values.title, description: x.values.intro, body: frame(`<div class="read"><h1>${esc(x.values.title)}</h1><p class="lead">${esc(x.values.intro)}</p>${asked(x)}</div>`) })

  const map = new Map()
  for (const p of pages) map.set(p.slug, () => own(p.values))
  if (posts.length > 0) map.set('/blog', () => ({ title: w.blog, body: frame(`<div class="sec"><h1>${w.blog}</h1>${blogCards(posts)}</div>`) }))
  for (const x of posts) map.set('/blog/' + x.slug, () => post(x))
  if (staff.length > 0) map.set('/equipe', () => ({ title: w.team, body: frame(`<div class="sec"><h1>${w.team}</h1>${team()}</div>`) }))
  if (services.length > 0) map.set('/rdv', () => ({ title: w.book, body: frame(`<div class="sec"><h1>${w.book}</h1>${booking()}</div>`) }))
  for (const x of forms) map.set('/f/' + x.slug, () => form(x))
  // a site without a home page starts on what it has
  if (!map.has('/') && map.size > 0) {
    const l = [...map.keys()]
    map.set('/', l.length === 1 ? map.get(l[0]) : () => ({ title: site.name, body: frame(`<div class="sec hero"><h1>${esc(site.name)}</h1><p class="lead">${esc(site.line)}</p></div><kybernos-bloc type="rendez-vous"></kybernos-bloc><kybernos-bloc type="blog"></kybernos-bloc><kybernos-bloc type="equipe"></kybernos-bloc>`) }))
  }
  return {
    paths: [...map.keys()],
    /** A page whose visitor needs an answer from a computer (a booking, a form). */
    needs: (path) => path === '/rdv' || path.startsWith('/f/') || /data-kyb-(book|form)/.test(map.has(path) ? fill(map.get(path)().body) : ''),
    page: (path, more = '') => (map.has(path) ? draw(map.get(path)(), more) : null),
    /** A record as it would be, online or not: what the editor and the previews show. */
    draft (object, values, { more = '', hint, questions } = {}) {
      const x = { id: 'draft', object, values: { ...values }, slug: '', questions: questions ?? [] }
      return draw(object === 'site_page' ? own(values) : object === 'blog_post' ? post(x) : form(x), more, hint)
    },
    lost: () => draw({ title: w.gone, body: frame(`<div class="read"><h1>${w.gone}</h1><p><a href="/">${w.back}</a></p></div>`) }),
  }
}
