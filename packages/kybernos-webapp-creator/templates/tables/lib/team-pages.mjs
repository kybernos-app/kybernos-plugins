// team-pages.mjs — the pages of an app the owner opened to their team: a colleague who is signed in reads them with the rights of their own profile, and on a board takes a row to its
// next step, which is signed with their name in the app's journal. Every row and every write goes through the door of the app (`apps.door(slug, actor)`): nothing here decides a right.
//
//   GET  /t/:slug/:page     the page; a visitor who is not signed in goes to the sign-in, and back here
//   POST /t/:slug/:page     one press on a board, behind the Origin and CSRF checks of every form here: { row, from, to, undo? }
//
// The drawing is the one of Kybernos (lib/team-draw.mjs, built there), so the owner sees in their App what their team sees here.
import { PAGE_ID } from './client-recipe.mjs'
import { teamDocument, notice } from './html.mjs'
import { oneStep, readPage, seenPage, tablesOf, teamPage } from './team-draw.mjs'

const MOVED = /^[0-9A-Z]{26}\.[a-z0-9_-]{1,40}\.[a-z0-9_-]{1,40}$/
export const addressOf = (slug, page) => '/t/' + slug + '/' + page

/** The app as this person sees it: `{ db, today }`, or null when their profile opens nothing of it. */
function seenBy (door) {
  const state = door?.state()
  return state?.ok && state.dbs.length > 0 ? { db: state.dbs[0], today: state.today } : null
}
/** The pages this person can read, in the order the owner put them online: `[{ id, name, kind, at }]`, for the menu of the app. */
export function teamPagesFor (door, recipes, slug) {
  const seen = seenBy(door)
  return seen === null ? [] : recipes.filter((p) => seenPage(p, seen.db) !== null).map((p) => ({ id: p.id, name: p.name, kind: p.kind, at: addressOf(slug, p.id) }))
}

/** `recipes(slug)`: the team's pages of an app; `session(c)`: who is signed in, or null. */
export function mountTeamPages ({ app, session, apps, recipes, csrfFor }) {
  const visit = (run) => async (c) => {
    const { slug, page } = c.req.param()
    c.header('cache-control', 'no-store')
    const all = PAGE_ID.test(page) && apps.has(slug) ? recipes(slug) : []
    const me = await session(c)
    // the same answer whether the page exists or not: an address tells nothing to somebody who is not signed in
    if (me === null) return c.redirect('/?to=' + encodeURIComponent(addressOf(slug, page)), 303)
    const online = all.find((p) => p.id === page)
    if (online === undefined) return c.html(notice('Page not found', 'This page is not online.'), 404)
    const door = apps.door(slug, me.actor)
    const seen = seenBy(door)
    const recipe = seen === null ? null : seenPage(online, seen.db)
    if (recipe === null) return c.html(notice('Not in your profile', 'Your profile does not show what this page reads. Ask the person who invited you.'), 403)
    return run(c, { slug, recipe, door, ...seen, all })
  }
  app.get('/t/:slug/:page', visit((c, { slug, recipe, door, db, today, all }) => {
    const records = {}
    for (const object of tablesOf(recipe)) if (db.objects.some((o) => o.key === object)) records[object] = door.records({ object })
    const file = (id, q) => '/api/apps/' + slug + '/file?' + new URLSearchParams(q)
    const moved = c.req.query('moved') ?? ''
    return c.html(teamDocument({
      title: recipe.name + ' · ' + recipe.shop,
      body: teamPage({
        pages: all.filter((p) => p.shop === recipe.shop && seenPage(p, db) !== null), page: recipe, read: readPage(recipe, db.id, { dbs: [db], today }, records, file), db, today,
        to: (id) => addressOf(slug, id), csrf: csrfFor(c), moved: MOVED.test(moved) ? moved : '', late: c.req.query('late') !== undefined
      })
    }))
  }))
  app.post('/t/:slug/:page', visit(async (c, { slug, recipe, door }) => {
    const { row, from, to, undo } = await c.req.parseBody()
    const at = addressOf(slug, recipe.id)
    if (!oneStep(recipe, from, to)) return c.html(notice('Not done', 'That is not a step of this page.'), 400)
    // the read and the write run in one tick of this single process: nothing else writes in between
    const now = door.records({ object: recipe.object })
    const found = now.ok ? now.records.find((r) => r.id === row) : undefined
    if (found === undefined || found.values[recipe.by] !== from) return c.redirect(at + '?late', 303)
    const done = door.write({ object: recipe.object, op: 'update', id: found.id, values: { [recipe.by]: to } })
    if (!done.ok) return c.html(notice('Not done', done.error === 'forbidden' ? 'Your profile does not change this table.' : 'This row could not be changed.'), done.error === 'forbidden' ? 403 : 400)
    return c.redirect(at + (undo === undefined ? '?moved=' + [found.id, from, to].join('.') : ''), 303)
  }))
}
