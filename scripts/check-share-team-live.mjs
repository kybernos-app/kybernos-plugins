#!/usr/bin/env node
// « Share this project » on a team, on the isolated instance: the members are read in the app and changed on the website only (the server refuses a device,
// `403 managed_on_web`). A stand-in server lists made-up people and records any write; no system browser starts.
//
//   source scripts/sandbox/env.sh && node scripts/check-share-team-live.mjs [--shots <dir>] [--keep]
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runPayLive } from './pay-live-kit.mjs'
import { ACME, ME, PERSONAL } from './fake-kybernos.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const arabic = JSON.parse(readFileSync(join(root, 'packages/kybernos-plugin/i18n/ready/ar.pack.json'), 'utf8')).kb

const MEMBERS = [
  { user_id: '44444444-4444-4444-8444-444444444444', role: 'member', name: 'Bartholomew Montgomery-Featherstonehaugh of the Northern Office', email: 'bartholomew@example.test' },
  { user_id: '55555555-5555-4555-8555-555555555555', role: 'owner', name: 'Olga Owner', email: 'olga@example.test' },
  { user_id: ME.id, role: 'admin', name: ME.name, email: ME.email },
]
const world = { members: 'ok', link: 'ok', writes: [] }
const routes = (call, sent, reply) => {
  if (/^\/v1\/workspaces\/[^/]+\/(members|invitations)(\/|$)/.test(call.path)) {
    if (call.method !== 'GET') { world.writes.push(call.method + ' ' + call.path); reply(403, { error: 'managed_on_web', message: 'This is managed on the website.' }); return true }
    if (world.members === 'unavail') reply(404, { error: 'not_found' })
    else if (world.members === 'boom') reply(500, { error: 'internal', message: 'boom' })
    else reply(200, { members: MEMBERS.map((m) => (m.user_id === ME.id && world.members === 'member' ? Object.assign({}, m, { role: 'member' }) : m)) })
    return true
  }
  if (call.path === '/v1/console/link' && world.link === 'fail') { reply(500, { error: 'internal', message: 'boom' }); return true }
  return false
}

await runPayLive(async (kit) => {
  const { fake, page, check, section, openedByHost, writeState, val, until, press, kb, exists, seen, gone, text, settle, shot, reload, size, language, schemeNow, switchScheme, contrast, sleep } = kit
  const card = kb('share-card')
  const projects = '[data-kb="project-card"], [data-kb="project-row"]'
  const openSheet = async () => {
    await val(`window.__KB_OPEN__({ view: 'projects' })`)
    if ((await seen(projects)) !== true) { check('the Projects page shows a project', false); return false }
    // The card's actions show under the pointer only: move it there first, as a person would.
    const over = await until(() => val(`(() => { const e = document.querySelector('${projects}'); if (!e) return null; const r = e.getBoundingClientRect(); return r.width === 0 ? null : { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`))
    if (over) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: over.x, y: over.y })
    await settle()
    await press('[data-kb="project-card"] [data-kb="action-share"], [data-kb="project-row"] [data-kb="action-share"]')
    return seen(card + '[data-variant="project"]')
  }
  const closeSheet = async () => { if (await exists(card)) await press(kb('share-close')); return gone(card) }
  const roles = () => val(`Array.from(document.querySelectorAll('[data-kb="share-member-role"]')).map((e) => e.textContent)`)
  // Nothing in the sheet may stick out of it or be cut, and the new button is tall enough to touch.
  const fits = async (label) => {
    const l = await val(`(() => { const c = document.querySelector('${card}'); if (!c) return null; const box = c.getBoundingClientRect(); const bad = []
      if (box.left < -1 || box.right > window.innerWidth + 1) bad.push('sheet ' + Math.round(box.left) + '..' + Math.round(box.right))
      for (const e of c.querySelectorAll('[data-kb="share-members"] *, [data-kb="share-members-reason"], [data-kb="share-members-web"], [data-kb="share-note"], [data-kb="share-members-err"]')) {
        const r = e.getBoundingClientRect(); if (r.width === 0) continue; if (r.left < box.left - 1 || r.right > box.right + 1) bad.push('out ' + (e.getAttribute('data-kb') || e.className))
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis' && getComputedStyle(e).display !== 'inline') bad.push('cut ' + (e.getAttribute('data-kb') || e.className)) }
      const b = c.querySelector('[data-kb="share-members-web"]'); const body = c.querySelector('.kbsp-body')
      return { bad: bad.slice(0, 6), sideways: !!body && body.scrollWidth > body.clientWidth + 1, button: b ? Math.round(b.getBoundingClientRect().height) : null } })()`)
    check(label + ': nothing out of the sheet or cut, the button tall enough', l !== null && l.bad.length === 0 && l.sideways === false && l.button >= 32, l)
  }
  const readable = async (label, selectors) => {
    const low = []
    for (const sel of selectors) { const c = await contrast(sel); if (typeof c !== 'number' || c < 4.5) low.push(sel + ' ' + c) }
    check(label + ': the new texts read at 4.5 to 1 or better', low.length === 0, low)
  }
  const NEW_TEXTS = [kb('share-member-role'), kb('share-members-web')]
  const links = () => fake.calls.filter((c) => c.path === '/v1/console/link')

  section('A team, seen by an administrator')
  await language('kybernos')
  check('the project’s Share sheet opens', await openSheet())
  await seen(kb('share-members'))
  check('the owner first, each role as a word', JSON.stringify(await roles()) === JSON.stringify(['Propriétaire', 'Membre', 'Administrateur']), await roles())
  check('nothing to type, pick or press in the list, and no invitation form', (await val(`document.querySelectorAll('[data-kb="share-members"] button, [data-kb="share-members"] select, [data-kb="share-members"] input, ${card} input').length`)) === 0)
  check('one button to the website', (await text(kb('share-members-web'))) === 'Gérer les membres sur le site ↗', await text(kb('share-members-web')))
  check('an administrator reads no extra sentence', (await exists(kb('share-members-reason'))) !== true)
  await fits('French')
  await readable('French', NEW_TEXTS)
  await shot('share-team-fr')

  section('The button')
  const before = openedByHost().length
  await press(kb('share-members-web'))
  await until(() => openedByHost().length > before)
  check('the computer opens the members page of the website', openedByHost().length === before + 1 && openedByHost().slice(-1)[0] === fake.url + '/account#members', openedByHost())
  const asked = links().slice(-1)[0]
  check('asked for this team’s space', asked !== undefined && JSON.parse(asked.body).workspace_id === ACME.id && JSON.parse(asked.body).section === 'members', asked && asked.body)
  await seen(kb('share-note'))
  check('the sheet says it opened', (await text(kb('share-note'))) === 'La page des membres s’ouvre dans ton navigateur.', await text(kb('share-note')))
  await fits('after the button')
  await shot('share-team-opened-fr')

  world.link = 'fail'
  const opened = openedByHost().length
  await press(kb('share-members-web'))
  await until(async () => (await text(kb('share-note'))) === 'Le site n’a pas pu s’ouvrir. Réessaie.')
  check('a server that refuses the link is said, and nothing opens', (await text(kb('share-note'))) === 'Le site n’a pas pu s’ouvrir. Réessaie.' && openedByHost().length === opened, await text(kb('share-note')))
  check('the button can be pressed again', (await val(`document.querySelector('${kb('share-members-web')}').disabled`)) === false)
  await readable('the refusal', [kb('share-note')])
  await shot('share-team-failed-fr')
  world.link = 'ok'
  await press(kb('share-members-web'))
  await until(() => openedByHost().length > opened)
  check('and it works on the next try', openedByHost().length === opened + 1)
  await closeSheet()

  section('A simple member, a server that lists nobody, a server in trouble')
  world.members = 'member'
  await openSheet()
  await seen(kb('share-members-reason'))
  check('a member reads who may change the members', (await text(kb('share-members-reason'))) === 'Seuls les propriétaires et les administrateurs peuvent changer les membres.', await text(kb('share-members-reason')))
  check('and still has the button', await exists(kb('share-members-web')))
  await fits('a member')
  await readable('a member', [kb('share-members-reason')])
  await shot('share-team-member-fr')
  await closeSheet()
  world.members = 'unavail'
  await openSheet()
  await seen(kb('share-members-reason'))
  check('no list on this server: said, with the button', (await text(kb('share-members-reason'))) === 'Ce serveur ne donne pas la liste des membres ici.' && (await exists(kb('share-members'))) !== true && (await exists(kb('share-members-web'))), await text(kb('share-members-reason')))
  await fits('no list')
  await shot('share-team-nolist-fr')
  await closeSheet()
  world.members = 'boom'
  await openSheet()
  await seen(kb('share-members-err'))
  check('a server error is said, and the website stays reachable', (await exists(kb('share-members-err'))) && (await exists(kb('share-members-web'))))
  await fits('server error')
  await shot('share-team-error-fr')
  await closeSheet()
  world.members = 'ok'

  section('Narrow window')
  await size(390, 844)
  await reload()
  check('the sheet opens in a narrow window', await openSheet())
  await seen(kb('share-members'))
  await fits('narrow')
  await shot('share-team-narrow-fr')
  await closeSheet()
  await size(1280, 713)

  section('Right to left (Arabic)')
  // The test page never writes the computer's language store (scripts/live-page.mjs): read the Arabic texts the host holds and give them to this page only.
  const loaded = await val(`(async () => { const j = await (await fetch('/kybernos/i18n-store?id=ar', { credentials: 'same-origin' })).json(); if (!j.pack) return false; localStorage.setItem('kybernos.i18n.ar', JSON.stringify(j.pack.kb)); return typeof j.pack.kb['kbsd.members.web'] === 'string' })()`)
  check('the Arabic texts shipped with the plugin hold the new keys', loaded === true, loaded)
  await language('ar')
  check('the sheet opens', await openSheet())
  await seen(kb('share-members'))
  await settle()
  check('the new words are in Arabic', (await text(kb('share-members-web'))) === arabic['kbsd.members.web'] + ' ↗' && JSON.stringify(await roles()) === JSON.stringify([arabic['kbsd.owner'], arabic['kbsd.role.member'], arabic['kbsd.role.admin']]), [await text(kb('share-members-web')), await roles()])
  const sides = await val(`(() => { const row = document.querySelector('[data-kb="share-member"]'); const r = (s) => row.querySelector(s).getBoundingClientRect(); return { dir: getComputedStyle(row).direction, face: r('.kbsp-av').left, role: r('.kbsp-mrole').left } })()`)
  check('the row reads right to left: the face on the right, the role on the left', sides.dir === 'rtl' && sides.face > sides.role, sides)
  await fits('Arabic')
  await shot('share-team-rtl')
  await closeSheet()
  await val(`localStorage.removeItem('kybernos.i18n.ar')`)
  await language('kybernos')

  section('The other colour scheme')
  const was = await schemeNow()
  const other = was === 'dark' ? 'light' : 'dark'
  check('the app switches to ' + other, await switchScheme(other))
  await openSheet()
  await seen(kb('share-members'))
  await readable(other, NEW_TEXTS)
  await shot('share-team-' + other + '-fr')
  await closeSheet()
  await switchScheme(was)

  section('A personal space')
  writeState(true, PERSONAL.id)
  await sleep(300)
  await reload()
  check('the sheet opens', await openSheet())
  await seen(kb('share-personal'))
  check('no list and no button, only its sentence', (await exists(kb('share-personal'))) && (await exists(kb('share-members'))) !== true && (await exists(kb('share-members-web'))) !== true)
  await shot('share-personal-fr')
  await closeSheet()

  section('Nothing written')
  check('the app never asked to change the members or to invite anyone', world.writes.length === 0, world.writes)
}, { spaces: [PERSONAL, ACME], active: ACME.id, routes })
