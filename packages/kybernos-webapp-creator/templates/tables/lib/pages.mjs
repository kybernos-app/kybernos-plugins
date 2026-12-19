// pages.mjs — the pages of an app the owner put online, and the ones of them that are open to everybody: a visitor, with no account, reads what the recipe shows (the words, and the
// names, prices and pictures of the table they choose from) and leaves one request. A request adds a row to the one table of the recipe; no answer ever carries a row of that table.
// A page for the team has a recipe of another shape (it says its `kind`) and another address, behind the sign-in: lib/team-pages.mjs. Neither address ever serves the other's pages.
//
//   GET    /api/apps/:slug/pages            the owner: the pages that are online, with their recipes
//   PUT    /api/apps/:slug/pages/:page      the owner: puts one online, or replaces it
//   DELETE /api/apps/:slug/pages/:page      the owner: takes it off at once
//   GET    /p/:slug/:page                   anybody: the page
//   GET    /p/:slug/:page/picture/:row      anybody: the first picture of a row of the table the page shows
//   POST   /p/:slug/:page                   anybody, behind the Origin and CSRF checks of every form here: one request
//
// The recipes are kept in `apps/<slug>/pages.json`, beside the app and not in it: they leave with it (release), and a copy of the app does not carry them.
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSlug } from './actor.mjs'
import { clientPage, wordsOf } from './client-page.mjs'
import { MAX_ITEMS, PAGE_ID, fieldsOf, modelOf, recipeOf, requestOf } from './client-recipe.mjs'
import { userFileHeaders } from './db.mjs'
import { clientDocument, notice } from './html.mjs'
import { teamRecipe, whole } from './team-draw.mjs'

export const MAX_PAGES = 24
/** How a row a visitor added is signed in the app's journal. */
export const VISITOR = 'visitor'
const forTeam = (recipe) => recipe.kind !== undefined
const anyRecipe = (p) => (p?.kind === undefined ? recipeOf(p) : teamRecipe(p))
const PICTURE = /^image\/(png|jpeg|webp|gif|avif)$/

export function mountPages ({ app, guards: { needMember, needOwner }, apps, appsDir, limits, ipOf, logRefusal, note, csrfFor, log }) {
  const fileOf = (slug) => join(appsDir, slug, 'pages.json')
  const read = (slug) => {
    try { return JSON.parse(readFileSync(fileOf(slug), 'utf8')).map(anyRecipe).filter(Boolean) } catch (e) {
      if (e.code !== 'ENOENT') log('pages: the list of ' + slug + ' could not be read')
      return []
    }
  }
  const write = (slug, pages) => {
    const tmp = fileOf(slug) + '.tmp'
    writeFileSync(tmp, JSON.stringify(pages), { mode: 0o600 })
    renameSync(tmp, fileOf(slug))
  }
  const dbOf = (slug) => { const r = isSlug(slug) ? apps.service(slug)?.resolve(undefined) : undefined; return r?.ok ? r.db : null }

  // ── the owner's side ──
  const owned = (run) => async (c) => {
    const slug = c.req.param('slug')
    const db = dbOf(slug)
    return db === null ? c.json({ ok: false, error: 'unknown', message: 'no such app' }, 404) : run(c, slug, db, c.req.param('page'))
  }
  const who = (c) => (c.get('bearer') === true ? 'owner-token' : c.get('me').user.id)
  const path = '/api/apps/:slug/pages'
  app.get(path, needMember, needOwner, owned((c, slug) => c.json({ ok: true, pages: read(slug) })))
  app.put(path + '/:page', needMember, needOwner, owned(async (c, slug, db, page) => {
    const recipe = anyRecipe(await c.req.json().catch(() => null))
    if (recipe === null || recipe.id !== page) return c.json({ ok: false, error: 'invalid', message: 'not a page this app can serve' }, 400)
    if (forTeam(recipe) ? !whole(recipe, { id: 'db', objects: db.objects() }) : fieldsOf(recipe, db.objects()) === null) return c.json({ ok: false, error: 'page-fields', message: 'the page reads or fills a field the app does not have, or one that must not be shown' }, 400)
    const all = read(slug)
    const at = all.findIndex((p) => p.id === page)
    if (at < 0 && all.length >= MAX_PAGES) return c.json({ ok: false, error: 'too-many-pages', message: 'at most ' + MAX_PAGES + ' pages' }, 409)
    write(slug, at < 0 ? [...all, recipe] : all.with(at, recipe))
    note(forTeam(recipe) ? 'page.team' : 'page.opened', c, { actor: who(c), subject: page, detail: { app: slug } })
    return c.json({ ok: true, pages: read(slug) })
  }))
  app.delete(path + '/:page', needMember, needOwner, owned((c, slug, db, page) => {
    const pages = read(slug)
    if (pages.some((p) => p.id === page)) {
      write(slug, pages.filter((p) => p.id !== page))
      note('page.closed', c, { actor: who(c), subject: page, detail: { app: slug } })
    }
    return c.json({ ok: true, pages: read(slug) })
  }))

  // ── the visitor's side ──
  /** The page as it stands now, or null: it is not online, or its table changed under it. */
  const open = (slug, page) => {
    const db = PAGE_ID.test(page) ? dbOf(slug) : null
    const recipe = db === null ? undefined : read(slug).find((p) => p.id === page && !forTeam(p))
    const found = recipe === undefined ? null : fieldsOf(recipe, db.objects())
    if (found === null) return null
    const at = '/p/' + slug + '/' + page
    const pictureOf = (r) => { const held = r.values[recipe.items.picture]; return Array.isArray(held) ? held.find((f) => PICTURE.test(f.type)) : undefined }
    const rows = found.items === null ? [] : db.list(recipe.items.object, {})
    return { db, recipe, at, rows, pictureOf, model: modelOf(recipe, found, rows, (r) => (pictureOf(r) === undefined ? null : at + '/picture/' + r.id)) }
  }
  const gone = (c) => c.html(notice('Page not found', 'This page is not online.'), 404)
  const draw = (c, p, more, status = 200) => {
    c.header('cache-control', 'no-store')
    return c.html(clientDocument({ title: p.recipe.name + ' · ' + p.recipe.shop, lang: p.recipe.lang, body: clientPage(p.model, { action: p.at, csrf: csrfFor(c), privacy: '/privacy', ...more }) }), status)
  }
  const visit = (run) => (c) => {
    const p = open(c.req.param('slug'), c.req.param('page'))
    return p === null ? gone(c) : run(c, p)
  }
  app.get('/p/:slug/:page', visit((c, p) => draw(c, p, { done: c.req.query('done') !== undefined })))
  app.get('/p/:slug/:page/picture/:row', visit((c, p) => {
    // only a picture the page itself shows: the row is one of those drawn
    const shown = p.model.items?.slice(0, MAX_ITEMS).some((i) => i.id === c.req.param('row') && i.picture !== null)
    const bytes = shown ? p.db.blobs.get(p.pictureOf(p.rows.find((r) => r.id === c.req.param('row'))).hash) : null
    return bytes === null ? c.json({ ok: false, error: 'not-found' }, 404) : new Response(Buffer.from(bytes), { headers: userFileHeaders(Buffer.from(bytes)) })
  }))
  app.post('/p/:slug/:page', visit(async (c, p) => {
    const w = wordsOf(p.recipe.lang)
    const form = await c.req.parseBody()
    const done = () => c.redirect(p.at + '?done', 303)
    if (form.website) return done() // only a robot fills the field nobody sees
    const asked = requestOf(p.recipe, p.model, form)
    const back = (error, status) => draw(c, p, { values: asked.values, quantities: asked.quantities, error }, status)
    if (asked.error !== undefined) return back(asked.error, 400)
    const ip = ipOf(c)
    if (!limits.request.hit(ip).ok || !limits.requests.hit(p.at).ok) { logRefusal('request', ip); return back(w.later, 429) }
    const made = p.db.create(p.recipe.object, asked.row, VISITOR)
    if (made.ok) return done()
    const wrong = p.model.fields.find((f) => (made.errors ?? []).some((e) => String(e.path ?? e.field ?? '').split('.').pop() === f.key))
    return back(wrong === undefined ? w.failed : w.check(wrong.label), 400)
  }))

  /** The pages of an app for the team, for lib/team-pages.mjs. */
  return { team: (slug) => read(slug).filter(forTeam) }
}
