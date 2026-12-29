// Suite panel as a store, lot 1: the catalogue says what the page draws (title, glyph, family colour, featured sheets), and the
// pure helpers (title, compatibility verdict, Featured/family filters). Played without DSH, React or a browser; the rendered page is
// checked on the real GUI.
//   node packages/kybernos-hub/test-suite-store.mjs
import { readFileSync } from 'node:fs'

const catalogue = JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8'))
const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
let echecs = 0
let total = 0
const ok = (nom, cond, detail) => { total++; if (cond) console.log('  ✓ ' + nom); else { echecs++; console.log('  ✗ ' + nom + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 200) : '')) } }

let def
new Function('window', source)({ __ModuleLoader__: { load: (d) => { def = d } } })
const T = def.factory().__test
ok('the search field includes its padding in constrained settings rows', source.includes('.kbsu-bar > .kbsu-search{box-sizing:border-box}'))
// Run the panel's reload callback with deferred maintenance and no network.
{
  const body = source.split('const recharger = React.useCallback(async () => {')[1].split('}, [])')[0]
  const makeReload = new Function('gestionnaire', 'lireJson', 'setCharge', 'deballer', 'modulesOutils', `return async () => {${body}}`)
  const pending = []
  const read = async url => {
    if (url === '/kybernos-maintenance/state') return new Promise(resolve => pending.push(resolve))
    return url === '/kybernos-hub/suite' ? { ok: true, modules: [] } : null
  }
  let state = { etat: 'loading' }
  const reload = makeReload(() => null, read, value => { state = typeof value === 'function' ? value(state) : value }, T.deballer, () => [])
  const tick = () => new Promise(resolve => setImmediate(resolve))
  const first = reload()
  await tick()
  ok('the catalogue renders with unknown compatibility before maintenance responds', state.etat === 'ok' && state.maint === null)
  const second = reload()
  await tick()
  const current = state.suite
  pending[1]({ global: 'current' })
  await second
  await tick()
  ok('the compatibility result enriches the current catalogue', state.maint?.global === 'current' && state.suite === current)
  pending[0]({ global: 'stale' })
  await first
  await tick()
  ok('a stale response cannot replace the current verdict', state.maint?.global === 'current' && state.suite === current)
}
const bil = (o) => o !== null && typeof o === 'object' && typeof o.fr === 'string' && o.fr.length > 8 && typeof o.en === 'string' && o.en.length > 8

console.log('the catalogue says what the page draws')
ok('every module has a human title and a glyph the client knows', catalogue.modules.every((m) => typeof m.titre === 'string' && m.titre.length > 1 && typeof m.glyphe === 'string' && Object.prototype.hasOwnProperty.call(T.GLYPHES, m.glyphe)), catalogue.modules.filter((m) => !(m.titre && T.GLYPHES[m.glyphe])).map((m) => m.id))
ok('titles are unique, so two cards are never confused', new Set(catalogue.modules.map((m) => m.titre)).size === catalogue.modules.length)
ok('every family has a colour (the tile and the chip) and no unused fields', catalogue.familles.every((f) => /^#[0-9a-f]{6}$/i.test(f.couleur) && f.icone === undefined && f.ligne === undefined), catalogue.familles)
const vedettes = catalogue.modules.filter((m) => m.vedette !== undefined)
ok('at most six featured modules, ranked 1 to N with no gap or duplicate', vedettes.length >= 1 && vedettes.length <= 6 && vedettes.map((m) => m.vedette).sort().join() === vedettes.map((_, i) => i + 1).join(), vedettes.map((m) => [m.id, m.vedette]))
ok('a featured sheet has a tagline, a description and points, in French and English', vedettes.every((m) => bil(m.accroche) && bil(m.description) && Array.isArray(m.points) && m.points.length >= 3 && m.points.every(bil)))
ok('a module that is not featured carries none of it', catalogue.modules.filter((m) => m.vedette === undefined).every((m) => m.accroche === undefined && m.description === undefined && m.points === undefined))
ok('Databases is in its own family and featured', catalogue.modules.find((m) => m.id === 'dsh-db-viewer').famille === 'data' && catalogue.modules.find((m) => m.id === 'dsh-db-viewer').vedette > 0)
ok('the Databases sheet says SQLite and read-only — never Postgres, which the module does not read', /SQLite/.test(catalogue.modules.find((m) => m.id === 'dsh-db-viewer').description.en) && !/postgres/i.test(JSON.stringify(catalogue.modules.find((m) => m.id === 'dsh-db-viewer'))))

console.log('the pure helpers')
const mods = catalogue.modules
const installes = new Map(mods.slice(0, 20).map((m) => [m.nom, { name: m.nom, version: m.version, enabled: true }]))
ok('titreDe: the human name, the id when there is none', T.titreDe({ id: 'x', titre: 'Fancy' }) === 'Fancy' && T.titreDe({ id: 'x' }) === 'x' && T.titreDe({ id: 'x', titre: '' }) === 'x')
ok('etapeModule: a stable module (no `maturite`) has no chip', T.etapeModule({ id: 'x' }) === null && T.etapeModule(null) === null && T.etapeModule({ id: 'x', maturite: 'stable' }) === null && T.etapeModule({ id: 'x', maturite: 'gamma' }) === null)
ok('etapeModule: alpha and beta each have a key, a label and a sentence, in French and English', ['alpha', 'beta'].every((k) => { const e = T.etapeModule({ id: 'x', maturite: k }); return e !== null && e.cle === k && Array.isArray(e.aide) && e.aide[0].length > 8 && e.aide[1].length > 8 && e.libelle[0].length > 2 && e.libelle[1].length > 2 }))
ok('the catalogue only ever says alpha or beta', catalogue.modules.every((m) => m.maturite === undefined || m.maturite === 'alpha' || m.maturite === 'beta'))
ok('the chip is drawn on the card, the row and the module page, and is not a button', (source.match(/chipEtape\(m\)/g) || []).length >= 3 && /className: 'kbsu-chip stage-'/.test(source) && !/stage-[^}]*onClick/.test(source))
ok('the switch of a module is announced with its title (« Turn off Slides »), never the package id (R-A6-02)', T.libelleInterrupteur(true, { id: 'kybernos-slides', titre: 'Slides' }) === 'Turn off Slides' && T.libelleInterrupteur(false, { id: 'kybernos-slides', titre: 'Slides' }) === 'Turn on Slides' && T.libelleInterrupteur(true, { id: 'x' }) === 'Turn off x' && !/aria-label': \(actif[^\n]*\+ m\.id/.test(source))
ok('...for every module of the catalogue the label carries the title and not the id', mods.every((m) => T.libelleInterrupteur(true, m) === 'Turn off ' + m.titre && !T.libelleInterrupteur(true, m).includes(m.id)))
ok('verdictCompat: inside the range, outside it, unknown', T.verdictCompat({ min: 'a', max: 'b', horsZone: false }) === 'ok' && T.verdictCompat({ horsZone: true }) === 'hors' && T.verdictCompat(null) === 'inconnu' && T.verdictCompat(undefined) === 'inconnu')
const feat = T.filtrer({ modules: mods.slice().reverse(), filtre: 'featured', requete: '', installes })
ok('Featured lists the featured modules in the catalogue’s rank, whatever order they come in', feat.map((m) => m.id).join() === 'kybernos-models,kybernos-auto,kybernos-memory,dsh-db-viewer', feat.map((m) => m.id))
ok('every other filter still keeps the order it is given', T.filtrer({ modules: mods.slice().reverse(), filtre: 'all', requete: '', installes, techniques: true }).map((m) => m.id).join() === mods.slice().reverse().map((m) => m.id).join())
ok('the family filter keeps one family', T.filtrer({ modules: mods, filtre: 'all', requete: '', installes, techniques: true, famille: 'data' }).map((m) => m.id).join() === 'dsh-db-viewer,kybernos-db,kybernos-knowledge' && T.filtrer({ modules: mods, filtre: 'all', requete: '', installes, techniques: true, famille: '' }).length === mods.length && T.filtrer({ modules: mods, filtre: 'all', requete: '', installes, techniques: true }).length === mods.length)
ok('a family and Featured combine; a family with no featured module is empty', T.filtrer({ modules: mods, filtre: 'featured', requete: '', installes, famille: 'models' }).map((m) => m.id).join() === 'kybernos-models,kybernos-auto' && T.filtrer({ modules: mods, filtre: 'featured', requete: '', installes, famille: 'cloud' }).map((m) => m.id).join() === 'kybernos-memory' && T.filtrer({ modules: mods, filtre: 'featured', requete: '', installes, famille: 'base' }).length === 0)
ok('search finds a module by its human title, not only by its id', T.filtrer({ modules: mods, filtre: 'all', requete: 'AI routing', installes }).map((m) => m.id).join() === 'kybernos-auto' && T.filtrer({ modules: mods, filtre: 'all', requete: '3d modeller', installes }).map((m) => m.id).join() === 'kybernos-modeleur')
{
  const accented = [
    { id: 'x-1', nom: '@local/x-1', titre: 'Modèle Économique', promesse: { fr: 'Sécurité et données de l’atelier', en: 'Safety and workshop data' } },
    { id: 'x-2', nom: '@local/x-2', titre: 'Another module', promesse: { fr: 'Autre chose', en: 'Something else' } },
  ]
  const ids = (requete, list = accented) => T.filtrer({ modules: list, filtre: 'all', requete, installes: new Map(), techniques: true }).map((m) => m.id).join()
  ok('search ignores case, accents and word order, and reads both French and English', ids('modele economique') === 'x-1' && ids('ECONOMIQUE modele') === 'x-1' && ids('securite DONNEES') === 'x-1' && ids('atelier') === 'x-1' && ids('SAFETY workshop') === 'x-1', ids('modele economique'))
  ok('a punctuation-only search finds nothing instead of pretending to be empty', ids('?!') === '' && ids('   ') === 'x-1,x-2')
  ok('a missing promise never breaks a search', T.matchesSearch('Modèle', 'modele') && !T.matchesSearch('Autre', 'modele') && T.filtrer({ modules: [{ id: 'x', nom: '@local/x', titre: 'Sans promesse' }], filtre: 'all', requete: 'sans', installes: new Map() }).length === 1)
}
ok('Installed and Available still split the catalogue', T.filtrer({ modules: mods, filtre: 'installed', requete: '', installes, techniques: true }).length === 20 && T.filtrer({ modules: mods, filtre: 'available', requete: '', installes, techniques: true }).length === mods.length - 20)

console.log('in development: the locked « Experimental » card')
{
  const m = { id: 'kybernos-pulse', nom: '@local/kybernos-pulse', experimental: true, voulu: false, version: '1.0.0', maturite: 'alpha', vedette: 2, promesse: { fr: '', en: '' } }
  const f = { id: 'templates', nom: 'templates', fonction: true, experimental: true, voulu: false, version: '1.0.0', promesse: { fr: '', en: '' } }
  const etat = (module, bundle, securite = false) => T.etatCarte({ module, bundle, occupe: false, enAttente: false, securite })
  ok('off: locked, with or without its bundle, in safe mode too', etat(m, null) === 'experimental' && etat(m, { enabled: false, version: '0.0.1' }) === 'experimental' && etat(m, { enabled: false }, true) === 'experimental' && etat(f, null) === 'experimental')
  ok('switched on by a developer: the states of any card', etat({ ...m, voulu: true }, { enabled: true, version: '1.0.0' }) === 'active' && etat({ ...m, voulu: true }, null) === 'available' && etat({ ...m, voulu: true }, { enabled: false, version: '1.0.0' }) === 'off' && etat({ ...f, voulu: true }, null) === 'active')
  ok('a bundle the profile still runs is shown as running', etat(m, { enabled: true, version: '1.0.0' }) === 'active')
  ok('the chip says Experimental rather than Alpha, locked or switched on', [m, { ...m, voulu: true }, f].every((x) => { const e = T.etapeModule(x); return e.cle === 'experimental' && e.libelle.join() === 'Expérimental,Experimental' }))
  const liste = [m, f, { ...m, id: 'x', nom: '@local/x', experimental: false, vedette: 1 }]
  const ids = (modules, filtre) => T.filtrer({ modules, filtre, requete: '', installes: new Map() }).map((x) => x.id).join()
  ok('locked cards are in All, never in Featured, Installed or Available', ids(liste, 'all') === 'kybernos-pulse,templates,x' && ids(liste, 'featured') === 'x' && ids(liste, 'installed') === '' && ids(liste, 'available') === 'x')
  const reste = new Map([[m.nom, { enabled: false, version: '0.0.1' }]])
  const vu = (filtre) => T.filtrer({ modules: [m], filtre, requete: '', installes: reste }).length
  ok('a switched-off bundle left in the profile keeps its card locked: not Installed, no update offered', !T.estInstalle(m, reste) && vu('installed') === 0 && vu('available') === 0 && vu('updates') === 0 && vu('all') === 1)
  ok('the same bundle wanted by a developer counts again', T.estInstalle({ ...m, voulu: true }, reste) && T.filtrer({ modules: [{ ...m, voulu: true }], filtre: 'updates', requete: '', installes: reste }).length === 1)
  ok('Templates switched on counts as installed, never as available', ids([{ ...f, voulu: true }], 'installed') === 'templates' && ids([{ ...f, voulu: true }], 'available') === '')
  const branche = source.slice(source.indexOf("} else if (etat === 'experimental') {"), source.indexOf("} else if (etat === 'available') {"))
  ok('the locked card has a switch that cannot move and no install button', branche.length > 0 && /disabled: true/.test(branche) && !/parts\.install|onClick/.test(branche))
  ok('only a module of the signed release is called signed: never a local one, never a part of the core', T.signe({ id: 'x' }, 'signe') && !T.signe({ ...m, local: true }, 'signe') && !T.signe(f, 'signe') && !T.signe({ id: 'x' }, 'local'))
  ok('the page of a locked module is greyed like its card', /'kbsu-fiche' \+ \(p\.etat === 'experimental' \? ' exp' : ''\)/.test(source) && /\.kbsu-fiche\.exp \.kbsu-ico/.test(source))
}

console.log('the words of the online catalogue and of the update')
{
  const mc = T.messageCatalogue
  ok('a new signed release, an up-to-date one, in both languages', /1\.1\.0/.test(mc({ ok: true, etat: 'nouveau', suite: '1.1.0', publieLe: '2026-10-05T12:00:00Z' })[0]) && /2026-10-05/.test(mc({ ok: true, etat: 'nouveau', suite: '1.1.0', publieLe: '2026-10-05T12:00:00Z' })[1]) && /à jour/.test(mc({ ok: true, etat: 'a-jour', suite: '1.1.0' })[0]) && /up to date/.test(mc({ ok: true, etat: 'a-jour', suite: '1.1.0' })[1]))
  ok('every refusal the host can give has its own sentence, in French and English', ['pas-de-cle', 'url', 'reseau', 'signature', 'plus-ancien', 'forme', 'taille', 'cache', 'busy'].every((e) => { const m = mc({ ok: false, erreur: e }); return m.length === 2 && m[0].length > 15 && m[1].length > 15 && !m[0].includes('refusé (') && m[0] !== m[1] }))
  ok('a DSH that predates the online catalogue (404, not JSON) is told to restart, not shown an undefined refusal', /redémarre-la/.test(mc({ ok: false, error: 'bad-response' })[0]) && /restart/.test(mc({ ok: false, error: 'bad-response' })[1]) && !/undefined/.test(mc({ ok: false, error: 'network' }).join()))
  ok('an unknown refusal still says something; an unreadable answer does not throw', /zzz/.test(mc({ ok: false, erreur: 'zzz' })[1]) && mc(null).length === 2 && mc(undefined).length === 2)
  const rm = T.raisonMiseAJour
  ok('an update that can be applied has no reason; one that cannot says why', rm({ miseAJour: { possible: true } }) === null && rm(null) === null && rm({}) === null && /git/.test(rm({ miseAJour: { possible: false, raison: 'development-checkout' } })[1]) && /archive/.test(rm({ miseAJour: { possible: false, raison: 'no-archive-for-platform' } })[1]) && rm({ miseAJour: { possible: false, raison: 'odd' } })[0] === 'odd')
  const mm = T.messageMiseAJour
  ok('each step of the update has a line; the end says to restart; a failure says nothing was installed or that it was rolled back', ['telechargement', 'extraction', 'installation'].every((e) => mm({ etat: e }).length === 2) && /Relance Kybernos/.test(mm({ etat: 'termine', version: '1.1.0' })[0]) && /Restart/.test(mm({ etat: 'termine', version: '1.1.0' })[1]) && /rien n’a été installé/.test(mm({ etat: 'echec', erreur: 'digest-mismatch' })[0]) && /rolled back/.test(mm({ etat: 'echec', erreur: 'robot-refused' })[1]) && mm({ etat: 'idle' }) === null && mm(null) === null)
  // L3-88: « refused and rolled back, your current install is intact » is the robot's word, said only when it exited by itself; a killed installer gets another sentence.
  const arret = mm({ etat: 'echec', erreur: 'robot-stopped' })
  ok('a killed installer has its own sentence, in both languages, with no promise that the install is intact', Array.isArray(arret) && arret.length === 2 && /inattendue/.test(arret[0]) && /stopped unexpectedly/.test(arret[1]) && !/intact|rolled back|annulée/.test(arret.join(' ')) && /safe mode/.test(arret[1]), arret)
  ok('…while a refusal still says it was rolled back', /rolled back/.test(mm({ etat: 'echec', erreur: 'robot-refused' })[1]))
  // L3-85: the panel opened after a DSH restart picks up an installer that outlived it, follows it, and says what it can when it ends.
  const sv = T.suiviInstallation
  const lu = (etat) => ({ ok: true, etat })
  ok('an installer running when the panel opens is followed, whatever step it is on', ['telechargement', 'extraction', 'installation'].every((e) => sv(lu(e), true) === 'suivre' && sv(lu(e), false) === 'suivre'))
  ok('idle or a finished update at the first reading is nothing to show (the panel opens as it always did)', ['idle', 'termine', 'echec'].every((e) => sv(lu(e), true) === 'rien') && sv(null, true) === 'rien')
  ok('once followed: this DSH’s own update ends as termine or echec, an installer from before the restart ends as idle (or unreadable) and is reported as ended', sv(lu('termine'), false) === 'termine' && sv(lu('echec'), false) === 'echec' && sv(lu('idle'), false) === 'fini' && sv(null, false) === 'fini' && sv({ ok: false }, false) === 'fini')
  ok('the line for the busy relaunch is in both languages', /installation est en cours/.test(source) && /An installation is running/.test(source))
  // A code in a sentence is a developer's line on a person's page (audit 2026-10-16: « Suite 1.0.0-beta.10 is available. hosted-instance »,
  // « Update failed (robot-failed) »). The codes are read from the host sources, so a code added there without a sentence fails here.
  const hostSrc = readFileSync(new URL('./suite-host.mjs', import.meta.url), 'utf8')
  const hubHostSrc = readFileSync(new URL('./hub-host.mjs', import.meta.url), 'utf8')
  const downloadSrc = readFileSync(new URL('./telechargement.mjs', import.meta.url), 'utf8')
  const reasons = [...hostSrc.matchAll(/raison = '([a-z-]+)'/g)].map((m) => m[1])
  const unspoken = reasons.filter((r) => { const x = rm({ miseAJour: { possible: false, raison: r } }); return x === null || x[0] === r || x[1] === r })
  ok('every reason the host gives for « cannot update from here » has a sentence, in French and English', reasons.length >= 6 && unspoken.length === 0, { reasons, unspoken })
  const from = hostSrc.indexOf('export async function mettreAJour')
  const updateSrc = hostSrc.slice(from, hostSrc.indexOf('\n}\n', from))
  const failures = new Set([].concat(
    [...updateSrc.matchAll(/error: '([a-z-]+)'/g)].map((m) => m[1]),
    [...downloadSrc.matchAll(/erreur\('([a-z-]+)'/g)].map((m) => m[1]),
    [...hostSrc.matchAll(/error: '(robot-failed)'/g)].map((m) => m[1]),
    [...hubHostSrc.matchAll(/erreur: '(engine-update-failed)'/g)].map((m) => m[1]),
    ['busy', 'update-failed']))
  const raw = [...failures].filter((c) => { const x = mm({ etat: 'echec', erreur: c }); return !Array.isArray(x) || x.length !== 2 || x[0].includes('(' + c + ')') || x[1].includes('(' + c + ')') })
  ok('every way an update can fail has a sentence of its own, with no code in brackets', failures.size >= 12 && raw.length === 0, { failures: [...failures], raw })
  ok('a failure the table does not know still says something, with its code for the support', /zzz/.test(mm({ etat: 'echec', erreur: 'zzz' })[1]))
  ok('the restart that cannot run gives a next step a person can do alone, not « ask the agent »', !/ask the agent|demandez à l’agent/.test(source) && /stop “dsh web” in your terminal/.test(source))
}

console.log('wiring')
const has = (f) => source.includes(f)
ok('a catalogue with no featured module opens on All, not on an empty page', has("filtreChoisi === 'featured' && !modules.some((m) => typeof m.vedette === 'number') ? 'all' : filtreChoisi"))
ok('the page opens on All (V-42): Featured stays the first tab, it is not the one the page opens on', has("React.useState(pluginsPage ? 'plugins' : 'all')") && !has("React.useState('featured')") && has("segment('featured', kt('À la une', 'Featured'), nbVedettes), segment('all'"))
ok('a module’s name keeps the page typeface in the List view as in the cards (A1-27): the ids may be monospace, the title is not', !/\.kbsu-rowname b\{[^}]*monospace/.test(source) && /\.kbsu-rowname b\{[^}]*font-weight:600/.test(source) && /\.kbsu-name b\{[^}]*font-weight:600/.test(source))
ok('one flat grid, no family heading any more: the chips filter', !has('kbsu-fam h5') && !has('const familles =') && has("'data-kb': 'suite-grid'") && has("'kbsu-fams'"))
ok('every card and row opens the module’s page on a click, Enter or Space; a control inside it does not', has('onClick: ouvrirFiche(m.id), onKeyDown: clavierFiche(m.id)') && (source.match(/onClick: ouvrirFiche\(m\.id\)/g) || []).length === 2 && has("closest('button,a,input,select,textarea,[role=\"switch\"],.kbsu-cfg')"))
ok('the module’s page: back link, header with its actions, Description and Compatibility tabs, a details column', has("'data-kb': 'suite-retour'") && has("onglet('description'") && has("onglet('compat'") && has("'data-kb': 'suite-fiche'") && has('kbsu-side'))
ok('the page shows nothing the catalogue does not say: no screenshots, no banner, no changelog tab', !/screenshot|capture d.écran|changelog|journal des changements/i.test(source.slice(source.indexOf('const fiche = '), source.indexOf('// ── Reordering'))))
ok('the artwork is the glyph on a family-coloured tile, in cards and rows', has('const artwork = ') && (source.match(/artwork\(m, p\.fam/g) || []).length === 3 && !has('ic(p.fam.icone)'))
ok('Check for updates asks the online catalogue first, then reloads', has("post('/kybernos-hub/catalogue/refresh', {})") && has("kt('Rechercher des mises à jour', 'Check for updates')"))
ok('the update banner shows only for a verified newer suite, explains when it cannot apply, asks once more before it starts', has("suite.distant && suite.distant.plusRecent === true") && has("'data-kb': 'suite-maj-ask'") && has("'data-kb': 'suite-maj-go'") && has("post('/kybernos-hub/update', { confirm: true })") && has("lireJson('/kybernos-hub/update/status')"))
ok('a module’s Update button opens that confirmation when a verified newer suite exists, and keeps the old install otherwise', has("suite.distant && suite.distant.plusRecent === true ? demanderMaj(m) : installer(m)") && has("setDetail(null); setConfirmerMaj(true)"))
ok('a finished update becomes a pending restart (the existing banner), the catalogue source and release notes are shown', has('__suite: true') && has("'data-kb': 'suite-source'") && has("Array.isArray(m.notes) && m.notes.length > 0"))
ok('compatibility only speaks up on a card when something is wrong', has("chipCompat(false)") && has("verdict === 'hors'"))
ok('the family icons nothing draws any more are gone', !/\n      (cpu|users|layout|cloud|database): '/.test(source.slice(source.indexOf('const ICONES = {'), source.indexOf('const construirePanneau'))))
ok('no hard-coded colour in the new styles except the DSH orange the page already uses', !/kbsu-(fb|chip|hero|panel|ticks|dl|side|vedette)[^']*#[0-9a-fA-F]{3,8}\b/.test(source))

console.log('the language: French only for French, English for everything else, and when the resolver fails (decision D1)')
{
  const dans = (win) => { let d; new Function('window', source)({ __ModuleLoader__: { load: (x) => { d = x } }, ...win }); const t = d.factory().__test; return t.kt('FR', 'EN') + '/' + t.lang() }
  const avec = (l) => dans({ __KB_LANG_RESOLVE__: () => l })
  ok('« kybernos » and every fr tag read French', ['kybernos', 'fr', 'fr-CA', 'fr_FR'].every((l) => avec(l) === 'FR/fr'), ['kybernos', 'fr', 'fr-CA', 'fr_FR'].map(avec))
  ok('English and every other language read English', ['en', 'es', 'ar', 'zh', 'de'].every((l) => avec(l) === 'EN/en'), ['en', 'es', 'ar', 'zh', 'de'].map(avec))
  ok('a resolver that throws reads English, never French', dans({ __KB_LANG_RESOLVE__: () => { throw new Error('not ready') } }) === 'EN/en')
  ok('no resolver at all reads English', dans({}) === 'EN/en' && dans({ __KB_LANG_RESOLVE__: () => undefined }) === 'EN/en')
  ok('the rows built from a value are pairs with the French first', T.pair('a', 'b').join() === 'a,b' && T.messageMiseAJour({ etat: 'termine', version: '1.1.0' })[0].startsWith('Suite 1.1.0 installée') && T.messageMiseAJour({ etat: 'echec', erreur: 'zzz' })[0] === 'Mise à jour échouée (zzz).' && T.messageCatalogue({ ok: false, erreur: 'zzz' })[1] === 'Online catalogue refused (zzz).')
  ok('the French of the panel is in « tu »: no « vous », no imperative in -ez', !/\b(?:vous|votre|vos)\b/i.test(source) && !/Relancez|Redémarrez|redémarrez|Activez|Réessayez|mettez-la|cherchez|attendez|arrêtez/.test(source))
}

console.log('the names of the catalogue (A1-28 / A2-27)')
{
  const maison = catalogue.modules.find((m) => m.id === 'dsh-subagent-maison')
  const connexions = catalogue.familles.find((f) => f.id === 'connect')
  ok('the module the Workers page turns on is titled « Workers connectors » and its description says Workers', maison.titre === 'Workers connectors' && /Workers/.test(maison.promesse.en) && /workers|Workers/.test(maison.promesse.fr) && /Workers connectors/.test(maison.aide.what.en))
  ok('nothing in the catalogue still calls it « Agent connectors »', !/Agent connectors/.test(JSON.stringify(catalogue)))
  const maisonPkg = JSON.parse(readFileSync(new URL('../dsh-subagent-maison/package.json', import.meta.url), 'utf8'))
  ok('...and neither does the bundle\'s own package.json (R3-05: the signed remote catalogue still does until the next release)', /Workers connectors/.test(maisonPkg.description) && !/agent connectors/i.test(maisonPkg.description), maisonPkg.description)
  ok('the family is « Connections » (fr « Connexions »), no longer confused with the Connectors page', connexions.en === 'Connections' && connexions.fr === 'Connexions' && !/Connectors and machines|Connecteurs et machines/.test(JSON.stringify(catalogue)), connexions)
}

console.log('technical modules are hidden until asked for (owner decision 2026-12-04)')
{
  const TECH = ['kybernos-hub', 'kybernos-registry', 'kybernos-relance', 'kybernos-no-process', 'kybernos-session-msg', 'kybernos-refs', 'dsh-subagent-maison', 'kybernos-maintenance', 'kybernos-sessions', 'kybernos-slash']
  const tech = catalogue.modules.filter((m) => m.technique === true).map((m) => m.id).sort()
  ok('the catalogue marks exactly the ten plumbing modules as technical', tech.join() === TECH.slice().sort().join(), tech)
  ok('the modules people trust or use stay visible (guard, log, vault, skills)', ['kybernos-guard', 'kybernos-log', 'kybernos-vault', 'kybernos-skills'].every((id) => catalogue.modules.find((m) => m.id === id).technique === undefined))
  ok('the catalogue only ever says technique: true, never false', catalogue.modules.every((m) => m.technique === undefined || m.technique === true))
  const tous = (o) => T.filtrer({ modules: mods, filtre: 'all', requete: '', installes, ...o }).map((m) => m.id)
  ok('All hides the technical modules by default', !tous({}).some((id) => TECH.includes(id)) && tous({}).length === mods.length - TECH.length)
  ok('All shows every module once technical modules are shown', tous({ techniques: true }).length === mods.length)
  ok('a search still finds a technical module', T.filtrer({ modules: mods, filtre: 'all', requete: 'relaunch', installes }).some((m) => m.id === 'kybernos-relance'))
  const avecMaj = new Map([['@local/kybernos-relance', { name: '@local/kybernos-relance', version: '0.0.1', enabled: true }]])
  const maj = (t) => T.filtrer({ modules: mods, filtre: 'updates', requete: '', installes: avecMaj, techniques: t }).map((m) => m.id).join()
  ok('an update waiting on a technical module is still shown (Updates ignores the hiding)', maj(false) === maj(true))
  ok('modulesVus: the counts follow what is shown', T.modulesVus(mods, false).length === mods.length - TECH.length && T.modulesVus(mods, true).length === mods.length)
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
  const st = mem()
  ok('the choice is remembered in this browser, and off by default', T.readTechniques(st) === false && T.writeTechniques(st, true) && T.readTechniques(st) === true && T.writeTechniques(st, false) && T.readTechniques(st) === false)
  ok('a store that throws or is absent reads « hidden »', T.readTechniques(null) === false && T.readTechniques({ getItem: () => { throw new Error('x') } }) === false && T.writeTechniques(null, true) === false)
  ok('the page draws a toggle that says how many are hidden', /'data-kb': 'suite-tech-toggle'/.test(source) && /Afficher les modules techniques \(/.test(source) && /Hide technical modules/.test(source))
  ok('Slides is off by default (owner decision 2026-12-04)', catalogue.modules.find((m) => m.id === 'kybernos-slides').defaut === null)
}

console.log('Kybernos Essentials: nine small modules under one card (owner decision 2026-12-07)')
{
  const MEMBRES = ['dsh-media-player', 'dsh-mermaid', 'kybernos-changes', 'kybernos-flow', 'kybernos-miniapps', 'kybernos-refs', 'kybernos-relance', 'kybernos-summary', 'kybernos-terminal']
  const groupes = catalogue.groupes
  ok('the catalogue declares three groups, each with a title, a known glyph, a family and a promise in both languages', Array.isArray(groupes) && groupes.map((g) => g.id).join() === 'essentials,office,maintenance' && groupes.every((g) => /^Kybernos /.test(g.titre) && Object.prototype.hasOwnProperty.call(T.GLYPHES, g.glyphe) && catalogue.familles.some((f) => f.id === g.famille) && bil(g.promesse)), groupes)
  ok('Kybernos Office holds Office, Slides and Mockups; Kybernos Maintenance holds Maintenance and Atlas (lot 2, 2026-12-07)', catalogue.modules.filter((m) => m.groupe === 'office').map((m) => m.id).sort().join() === 'kybernos-maquettes,kybernos-office,kybernos-slides' && catalogue.modules.filter((m) => m.groupe === 'maintenance').map((m) => m.id).sort().join() === 'kybernos-atlas,kybernos-maintenance')
  ok('exactly the nine members carry groupe: essentials', catalogue.modules.filter((m) => m.groupe === 'essentials').map((m) => m.id).sort().join() === MEMBRES.join(), catalogue.modules.filter((m) => m.groupe).map((m) => m.id))
  ok('every member keeps its own bundle name (its switch, tools, routes and settings do not move)', MEMBRES.every((id) => { const m = catalogue.modules.find((x) => x.id === id); return typeof m.nom === 'string' && m.nom.endsWith(id) }))
  const tous = T.filtrer({ modules: mods, filtre: 'all', requete: '', installes, techniques: true })
  const plie = T.regrouper({ visibles: tous, modules: mods, groupes, filtre: 'all', requete: '', famille: '' })
  const cartes = plie.filter(T.estGroupe)
  const nGroupes = catalogue.modules.filter((m) => typeof m.groupe === 'string').length
  ok('All shows one card per group instead of their members', cartes.map((c) => c.groupe.id).sort().join() === 'essentials,maintenance,office' && !plie.some((e) => !T.estGroupe(e) && typeof e.groupe === 'string') && plie.length === tous.length - nGroupes + 3)
  ok('the card sits where its first member was', plie.findIndex((e) => T.estGroupe(e) && e.groupe.id === 'essentials') === tous.findIndex((m) => m.groupe === 'essentials'))
  const cache = T.filtrer({ modules: mods, filtre: 'all', requete: '', installes })
  ok('the card holds all nine members, the technical ones included, even while technical modules are hidden', T.regrouper({ visibles: cache, modules: mods, groupes, filtre: 'all', requete: '', famille: '' }).find((e) => T.estGroupe(e) && e.groupe.id === 'essentials').membres.length === MEMBRES.length)
  ok('a search shows the member itself, not the group', T.regrouper({ visibles: T.filtrer({ modules: mods, filtre: 'all', requete: 'mermaid', installes }), modules: mods, groupes, filtre: 'all', requete: 'mermaid', famille: '' }).map((e) => e.id).join() === 'dsh-mermaid')
  ok('a family filter, Featured and Updates do not fold', ['featured', 'updates'].every((f) => !T.regrouper({ visibles: tous, modules: mods, groupes, filtre: f, requete: '', famille: '' }).some(T.estGroupe)) && !T.regrouper({ visibles: tous, modules: mods, groupes, filtre: 'all', requete: '', famille: 'create' }).some(T.estGroupe))
  ok('a catalogue with no groups (an older copy) is left as it is', T.regrouper({ visibles: tous, modules: mods, groupes: undefined, filtre: 'all', requete: '', famille: '' }) === tous && T.regrouper({ visibles: tous, modules: mods, groupes: [], filtre: 'all', requete: '', famille: '' }) === tous)
  ok('estGroupe tells a group from a module', T.estGroupe({ groupe: groupes[0], membres: [] }) && !T.estGroupe(mods[0]) && !T.estGroupe(null))
  ok('the page draws the group card, its count, its open button and a way back', /'data-kb': 'suite-groupe'/.test(source) && /'data-kb': 'suite-groupe-compte'/.test(source) && /'data-kb': 'suite-groupe-ouvrir'/.test(source) && /'data-kb': 'suite-groupe-retour'/.test(source))
}

ok('top search: labelled region and field, clear button with Escape and focus back, live count, empty clear and phone sizing', has("role: 'search'") && has("'data-kb': 'suite-search'") && has("'data-kb': 'suite-search-clear'") && has("'data-kb': 'suite-empty-clear'") && has("e.key === 'Escape' && requete !== ''") && has("'data-kb': 'suite-summary'") && has("searchRef.current.focus()") && has("'.kbsu-search input::-webkit-search-cancel-button{display:none}'") && has("'.kbsu-search:focus-within{border-color:var(--kybernos-accent,var(--dsw-alias-brand-primary));box-shadow:0 0 0 1.5px var(--kybernos-accent,var(--dsw-alias-brand-primary))}'") && /\.kbsu-bar>\.kbsu-search\{flex-basis:100%\}\.kbsu-clear\{width:36px;height:36px/.test(source))

ok('Free LLMs and Ollama open AI Providers and Models on their filter of the Providers tab (2026-12-07, 2026-12-08)', /'kybernos-free-llms': 'kybernos-models'/.test(source) && /'kybernos-modeles-locaux': 'kybernos-models'/.test(source) && /const ONGLETS = \{ 'kybernos-free-llms': \['kybernos\.models\.tab', 'kybernos-models:tab', 'free'\], 'kybernos-modeles-locaux': \['kybernos\.models\.tab', 'kybernos-models:tab', 'local'\] \}/.test(source))

// R21-PLG-02: the saved choice and DSH's bundle change together or not at all; a refusal is said, a needed restart is told.
{
  const essai = async (dsh, hote, dabordDsh) => {
    const j = []
    const r = await T.poserInterrupteur({ mgr: { setBundleEnabled: async (n, v) => { j.push('dsh:' + v); return dsh(v) } }, nom: '@local/x', voulu: true, dabordDsh, enregistrer: async (v) => { j.push('hote:' + v); return hote(v) } })
    return { r, j: j.join(' ') }
  }
  const oui = () => ({ ok: true })
  let e = await essai(() => ({ error: { code: 'stop-profile' } }), oui)
  ok('a refusal DSH returns (it throws nothing) puts the choice back and gives its sentence', e.r.ok === false && e.j === 'hote:true dsh:true hote:false' && /Stop the profile/.test(e.r.raison[1]), e)
  e = await essai(oui, () => ({ ok: false, error: 'x' }), true)
  ok('in development: DSH first, put back when the host refuses', e.r.ok === false && e.j === 'dsh:true hote:true dsh:false', e)
  e = await essai(() => ({ ok: false, error: 'x' }), oui, true)
  ok('in development: DSH refuses, nothing is saved', e.r.ok === false && e.j === 'dsh:true', e)
  e = await essai(() => ({ ok: true, value: { application: 'restart-required' } }), () => ({ ok: true, gardees: ['x'] }))
  ok('a module a profile row keeps off is said', e.r.ok === true && Array.isArray(e.r.raison), e)
  e = await essai(oui, oui)
  ok('nothing to say when both agree', e.r.ok === true && e.r.raison === null && e.j === 'hote:true dsh:true', e)
}

// V2-B1 / V8-B4: resoudreBundles prefers live RPC result, falls back to host profilBundles when RPC fails, and returns null if neither is available.
{
  const rpc = [{ name: '@local/kybernos', enabled: true }]
  const host = [{ name: '@local/kybernos', enabled: true }, { name: '@local/kybernos-hub', enabled: true }]
  ok('V2-B1/V8-B4: resoudreBundles returns live RPC list when present', T.resoudreBundles(rpc, host) === rpc)
  ok('V2-B1/V8-B4: resoudreBundles falls back to host profilBundles when RPC failed (null)', T.resoudreBundles(null, host) === host)
  ok('V2-B1/V8-B4: resoudreBundles returns null (never silent empty array) when both RPC and host fallback are absent', T.resoudreBundles(null, null) === null)
  ok('V2-B1/V8-B4: listBundles calls with {} options object and banner shows when bundles are unavailable', /mgr\.listBundles\(\{\}\)/.test(source) && /\(mgr === null \|\| bundlesIndispo\)/.test(source))
}

ok('R25-10: the panel toggle and the Settings page button carry distinct names, and the page button is not a second « Settings »', source.includes("kt('Paramètres', 'Settings')") && source.includes("kt('Ouvrir les réglages', 'Open settings')") && !/data-kb': 'suite-reglages'[^\n]*kt\('Réglages', 'Settings'\)/.test(source))

console.log('\n' + (total - echecs) + '/' + total + ' passed')
process.exit(echecs === 0 ? 0 : 1)
