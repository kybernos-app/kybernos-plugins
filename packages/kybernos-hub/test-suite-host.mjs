// Suite panel — host logic and routes, played without DSH, a disk or a network.
//   node packages/kybernos-hub/test-suite-host.mjs
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { signalDe, suiteDeps } from './index.js'
import { activationAEcrire, activesResolues, avecLesModulesDeCetteCopie, basculer, basculerFonction, bundlesDuProfil, charge, idsCoupes, installer, sansRangeesCoupees, lireActivation } from './suite-host.mjs'
import { monterSuite } from './hub-host.mjs'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import * as moteur from '../../scripts/lifecycle-engine.mjs'

const ICI = dirname(fileURLToPath(import.meta.url))
const catalogue = JSON.parse(readFileSync(join(ICI, 'catalog.json'), 'utf8'))
// How many modules there are is decided by the lifecycle's package list, not by this file:
// a hard-coded count broke the suite for every bundle added (it said 25 until the 26th).
const NB_MODULES = JSON.parse(readFileSync(join(ICI, '..', '..', 'scripts', 'lifecycle-packages.json'), 'utf8')).packages.length
// What is in development (scripts/test-in-development.mjs) is off; the panel lists it too, with the switches of the core that are (catalogue `fonctions`).
const NB_DEV = catalogue.modules.filter((m) => m.defaut === 'developpement').length
const NB_CARTES = NB_MODULES + (catalogue.fonctions ?? []).length
// The Suite panel's POSTs need the signed session as well as the Origin (L3-14): the panel's own request carries both.
sessionSource.secret = () => SESSION_SECRET
let echecs = 0
let total = 0
const ok = (nom, cond, detail) => { total++; if (cond) console.log('  ✓ ' + nom); else { echecs++; console.log('  ✗ ' + nom + (detail !== undefined ? ' — ' + detail : '')) } }

const nomDe = (id) => catalogue.modules.find((m) => m.id === id).nom
const satellites = catalogue.modules.filter((m) => !m.socle).map((m) => ({ nom: m.nom, defaut: m.defaut }))
const socle = catalogue.modules.filter((m) => m.socle).map((m) => m.nom)

console.log('── catalogue ──')
ok('one module per lifecycle package, ids unique', catalogue.modules.length === NB_MODULES && new Set(catalogue.modules.map((m) => m.id)).size === NB_MODULES)
ok('every module belongs to a declared family', catalogue.modules.every((m) => catalogue.familles.some((f) => f.id === m.famille)))
ok('every module has a promise in fr and en', catalogue.modules.every((m) => m.promesse.fr.length > 10 && m.promesse.en.length > 10))
ok('hub and core are in the socle', catalogue.modules.find((m) => m.id === 'kybernos-hub').socle && catalogue.modules.find((m) => m.id === 'kybernos-plugin').socle)

console.log('── activation: same rule as the lifecycle robot ──')
{
  const cas = [
    { brut: null }, { brut: [] }, { brut: { actives: [nomDe('kybernos-auto')] } },
    { brut: { actives: [nomDe('kybernos-models')], desactives: [nomDe('kybernos-flow')] } }, { brut: { actives: socle } },
    { brut: { actives: [nomDe('kybernos-auto')], developpement: [nomDe('kybernos-auto'), nomDe('kybernos-pulse'), 'templates'] } }
  ]
  const pareil = cas.every((c) => JSON.stringify(activesResolues({ ...c, satellites, socle })) === JSON.stringify(moteur.activesResolues({ ...c, satellites, socle })))
  ok('activesResolues agrees with scripts/lifecycle-engine.mjs on 6 shapes of file', pareil)
  const liste = [nomDe('kybernos-models')]
  const gestes = [
    { liste }, { liste, eteints: [nomDe('kybernos-auto')] }, { liste: [...liste, nomDe('kybernos-auto')], allumes: [nomDe('kybernos-auto'), nomDe('kybernos-models')] },
    { liste, avant: { desactives: [nomDe('kybernos-pulse'), 'templates'], developpement: [nomDe('kybernos-knowledge')] } }, { liste, avant: [nomDe('kybernos-auto')] }
  ]
  ok('activationAEcrire agrees with the robot on 5 gestures', gestes.every((g) => JSON.stringify(activationAEcrire({ ...g, satellites })) === JSON.stringify(moteur.activationAEcrire({ ...g, satellites }))))
  ok('no file → everything is on but what is in development', lireActivation({ catalogue, brut: null }).actifs.length === NB_MODULES - NB_DEV)
  const legacy = lireActivation({ catalogue, brut: { actives: [nomDe('kybernos-models')] } }).actifs
  ok('legacy file (predates the new satellites): flow stays ON', legacy.includes(nomDe('kybernos-flow')))
}

console.log('── payload ──')
{
  const p = charge({ catalogue, brut: { actives: [nomDe('kybernos-models')], desactives: [nomDe('kybernos-modeleur')] }, etatHub: { ok: true } })
  ok('payload carries every module, and a card for each switch of the core in development', p.ok === true && p.modules.length === NB_CARTES)
  ok('a switched-off module reads voulu=false', p.modules.find((m) => m.id === 'kybernos-modeleur').voulu === false)
  ok('the socle always reads voulu=true', p.modules.filter((m) => m.socle).every((m) => m.voulu === true))
  ok('catalogue source is labelled as embedded', p.catalogue.source === 'embarque')
}

console.log('── a signed release older in content than this copy ──')
{
  // The release as it was published: the same suite version as the copy here, without the modules added since.
  const sansLesNouveaux = catalogue.modules.filter((m) => m.id !== 'kybernos-mobile' && m.id !== 'kybernos-websearch')
  const signe = { schema: catalogue.schema, familles: catalogue.familles, modules: sansLesNouveaux, source: 'signe', suite: { version: '1.0.0', publieLe: '2026-10-09T00:00:00.000Z', plusRecent: false } }
  const p = charge({ catalogue, brut: null, etatHub: { ok: true }, effectif: signe })
  ok('the modules of this copy that the release does not know are listed', ['kybernos-mobile', 'kybernos-websearch'].every((id) => p.modules.some((m) => m.id === id)))
  ok('they are marked local, the release\'s own are not', p.modules.filter((m) => m.local === true).map((m) => m.id).sort().join() === 'kybernos-mobile,kybernos-websearch')
  const listesDuSigne = sansLesNouveaux.filter((m) => m.defaut !== 'developpement')
  ok('the release\'s modules come first, in its order', p.modules.slice(0, listesDuSigne.length).map((m) => m.id).join() === listesDuSigne.map((m) => m.id).join())
  ok('Kybernos Essentials comes from this copy: the groups, and each member\'s group, even when the release predates them (2026-12-07)', p.catalogue.groupes.some((g) => g.id === 'essentials') && charge({ catalogue, brut: null, effectif: { ...signe, modules: signe.modules.map(({ groupe, ...m }) => m) } }).modules.filter((m) => m.groupe === 'essentials').length === 9)
  ok('a listed local module can be switched like any other (voulu follows the activation file)', p.modules.find((m) => m.id === 'kybernos-mobile').voulu === true && charge({ catalogue, brut: { actives: [], desactives: [nomDe('kybernos-mobile')] }, etatHub: null, effectif: signe }).modules.find((m) => m.id === 'kybernos-mobile').voulu === false)
  ok('the release stays the source of the entries it knows (its version wins)', charge({ catalogue, brut: null, effectif: { ...signe, modules: signe.modules.map((m) => (m.id === 'kybernos-models' ? { ...m, version: '9.9.9' } : m)) } }).modules.find((m) => m.id === 'kybernos-models').version === '9.9.9')
  // A6-26: the help describes the code that RUNS. A release written before a help was reworded must not put its older text over the checkout's.
  const ancienneAide = { ...catalogue.modules.find((m) => m.id === 'kybernos-models').aide, steps: [{ en: 'an older sentence of the release', fr: 'une ancienne phrase de la release' }] }
  const ecrit = charge({ catalogue, brut: null, effectif: { ...signe, modules: signe.modules.map((m) => (m.id === 'kybernos-models' ? { ...m, aide: ancienneAide } : m)) } })
  ok('the help of a module this copy holds is the one that shipped, not the release\'s', JSON.stringify(ecrit.modules.find((m) => m.id === 'kybernos-models').aide) === JSON.stringify(catalogue.modules.find((m) => m.id === 'kybernos-models').aide))
  // R-A5-01: the name is part of what runs too. The release published before the rename called Kaby « Kyber », and the help card (and the module list) read it.
  const ancienNom = charge({ catalogue, brut: null, effectif: { ...signe, modules: signe.modules.map((m) => (m.id === 'kybernos-kyber' ? { ...m, titre: 'Kyber' } : m)) } })
  ok('the name of a module this copy holds is the one that shipped, not the release\'s (a release that still says « Kyber » shows « Kaby »)', ancienNom.modules.find((m) => m.id === 'kybernos-kyber').titre === 'Kaby' && catalogue.modules.find((m) => m.id === 'kybernos-kyber').titre === 'Kaby')
  const inconnu = { id: 'kybernos-from-the-future', nom: '@local/kybernos-from-the-future', famille: catalogue.familles[0].id, promesse: { fr: 'x', en: 'x' }, aide: { steps: [{ en: 'its own help', fr: 'son aide' }] } }
  ok('a module the release adds (this copy does not hold it) keeps its own help', charge({ catalogue, brut: null, effectif: { ...signe, modules: signe.modules.concat([inconnu]) } }).modules.find((m) => m.id === 'kybernos-from-the-future').aide.steps[0].en === 'its own help')
  // A strictly newer release is what an update would bring: a module it dropped does not come back from the old copy.
  const plusRecent = { ...signe, suite: { ...signe.suite, plusRecent: true } }
  ok('a strictly newer release is shown as it is, plus this copy’s cards of what is in development', charge({ catalogue, brut: null, effectif: plusRecent }).modules.filter((m) => m.experimental !== true).length === listesDuSigne.length && charge({ catalogue, brut: null, effectif: plusRecent }).modules.length === listesDuSigne.length + NB_DEV + (catalogue.fonctions ?? []).length)
  // R21-PLG-10: what is installed is read from the profile's bundles, the only list the host has.
  const absent = catalogue.modules.find((m) => m.experimental !== true && !signe.modules.some((x) => x.id === m.id))
  if (absent !== undefined) ok('…except a module the release does not know that IS installed here: it stays listed', charge({ catalogue, brut: null, effectif: plusRecent, profilBundles: [{ name: absent.nom, enabled: true, installed: true }] }).modules.some((m) => m.id === absent.id && m.local === true) && !charge({ catalogue, brut: null, effectif: plusRecent, profilBundles: [] }).modules.some((m) => m.id === absent.id))
  else ok('the fixture leaves a module out of the release', false)
  ok('the shipped catalogue alone is untouched', charge({ catalogue, brut: null }).modules.length === NB_CARTES && charge({ catalogue, brut: null }).modules.every((m) => m.local !== true))
  ok('nothing missing from the release: the same object comes back', (() => { const entier = { ...signe, modules: catalogue.modules }; return avecLesModulesDeCetteCopie({ catalogue, effectif: entier }) === entier })())
  ok('hostile input does not throw', [null, undefined, 42, { source: 'signe', modules: [] }].every((e) => { try { avecLesModulesDeCetteCopie({ catalogue, effectif: e }); return true } catch (x) { return false } }) || false)
}

console.log('── in development: listed, locked, switched on by command only ──')
{
  const AUTO = nomDe('kybernos-auto')
  const DEV = catalogue.modules.filter((m) => m.defaut === 'developpement').map((m) => m.id)
  const attendues = [...DEV, 'templates'].sort().join()
  const cartes = (p) => p.modules.filter((m) => m.experimental === true)
  const neuf = charge({ catalogue, brut: null })
  ok('the four are cards, marked experimental and off, Templates included', cartes(neuf).map((m) => m.id).sort().join() === attendues && cartes(neuf).every((m) => m.voulu === false), JSON.stringify(cartes(neuf).map((m) => [m.id, m.voulu])))
  ok('...they close the list, together, and no other card carries the mark', neuf.modules.slice(-cartes(neuf).length).every((m) => m.experimental === true))
  const gabarit = neuf.modules.find((m) => m.id === 'templates')
  ok('...the Templates card is a switch of the core with all a card draws', gabarit.fonction === true && gabarit.socle === false && gabarit.titre === 'More themes' && gabarit.version.length > 0 && gabarit.promesse.fr.length > 10 && gabarit.promesse.en.length > 10 && catalogue.familles.some((f) => f.id === gabarit.famille))
  const ancien = charge({ catalogue, brut: { actives: [...DEV.map(nomDe), nomDe('kybernos-modeleur')] } })
  ok('an old file that listed them does not switch them on', cartes(ancien).every((m) => m.voulu === false))
  // The signed release never lists them: under it, older or strictly newer, this copy's cards are added.
  for (const plusRecent of [false, true]) {
    const signe = { schema: 1, familles: catalogue.familles, modules: catalogue.modules.filter((m) => m.defaut !== 'developpement'), source: 'signe', suite: { version: '0.1.2', publieLe: '2026-01-01', plusRecent } }
    ok('the signed online catalogue (' + (plusRecent ? 'newer' : 'not newer') + ') shows them too', cartes(charge({ catalogue, brut: null, effectif: signe })).map((m) => m.id).sort().join() === attendues)
    const vieille = { ...signe, modules: catalogue.modules.map((m) => (m.defaut === 'developpement' ? { ...m, defaut: 'actif' } : m)) }
    ok('...and a release that still calls them « actif » does not unlock them', cartes(charge({ catalogue, brut: null, effectif: vieille })).map((m) => m.id).sort().join() === attendues)
  }
  for (const id of [...DEV, 'templates']) {
    ok('the panel refuses to switch ' + id + ' on', basculer({ catalogue, brut: null, id, actif: true }).error === 'in-development' && basculer({ catalogue, brut: { actives: [], desactives: [] }, id, actif: true }).error === 'in-development')
  }
  let robot = 0
  const ecrits = []
  const refus = await installer({ catalogue, brut: null, id: 'kybernos-auto', ecrire: (o) => { ecrits.push(o) }, executer: async () => { robot += 1; return { code: 0, sortie: '' } } })
  ok('...or to install it: nothing written, the robot not run', refus.ok === false && refus.error === 'in-development' && ecrits.length === 0 && robot === 0, JSON.stringify(refus))

  // What a developer switched on by command (the file the robot writes) is a normal card that keeps its mark.
  const choisi = { actives: [AUTO], desactives: [], developpement: [AUTO, 'templates'] }
  const allume = charge({ catalogue, brut: choisi })
  ok('switched on by command: on, still marked', ['kybernos-auto', 'templates'].every((id) => { const m = allume.modules.find((x) => x.id === id); return m.voulu === true && m.experimental === true }))
  const eteint = basculer({ catalogue, brut: choisi, id: 'kybernos-auto', actif: false })
  ok('...the panel can switch it off, which forgets the choice', eteint.ok === true && !eteint.ecrit.actives.includes(AUTO) && !(eteint.ecrit.developpement ?? []).includes(AUTO), JSON.stringify(eteint.ecrit?.developpement))
  ok('...and cannot switch it back on', basculer({ catalogue, brut: eteint.ecrit, id: 'kybernos-auto', actif: true }).error === 'in-development')
  const sansModeles = basculer({ catalogue, brut: choisi, id: 'templates', actif: false })
  ok('Templates switched off by the panel writes what the robot writes', sansModeles.ok === true && JSON.stringify(sansModeles.ecrit) === JSON.stringify(moteur.basculerFonction({ brut: choisi, id: 'templates', actif: false })), JSON.stringify(sansModeles.ecrit))
  ok('...and stays off from there', basculer({ catalogue, brut: sansModeles.ecrit, id: 'templates', actif: true }).error === 'in-development' && charge({ catalogue, brut: sansModeles.ecrit }).modules.find((m) => m.id === 'templates').voulu === false)
  const formes = [null, [], [AUTO], { actives: [AUTO] }, { developpement: ['templates'], desactives: ['x'], maj: 'd' }]
  ok('basculerFonction agrees with the robot on ' + formes.length + ' shapes of file', formes.every((brut) => [true, false].every((actif) => JSON.stringify(basculerFonction({ brut, id: 'templates', actif })) === JSON.stringify(moteur.basculerFonction({ brut, id: 'templates', actif })))))
}

console.log('── switching ──')
{
  const off = basculer({ catalogue, brut: null, id: 'kybernos-modeleur', actif: false })
  ok('switching a default-on module off (3D modeller) writes it in desactives', off.ok && off.ecrit.desactives.includes(nomDe('kybernos-modeleur')) && !off.ecrit.actives.includes(nomDe('kybernos-modeleur')))
  const on = basculer({ catalogue, brut: off.ecrit, id: 'kybernos-modeleur', actif: true })
  ok('switching it back on clears it from desactives', on.ok && !on.ecrit.desactives.includes(nomDe('kybernos-modeleur')) && on.ecrit.actives.includes(nomDe('kybernos-modeleur')))
  ok('the socle cannot be switched off', basculer({ catalogue, brut: null, id: 'kybernos-hub', actif: false }).error === 'socle-cannot-be-switched')
  ok('an unknown id is refused', basculer({ catalogue, brut: null, id: 'nope', actif: true }).error === 'unknown-module')
  ok('a hostile id (path, flag) is refused', ['../x', '--force', 'a b', '', null, 42].every((id) => basculer({ catalogue, brut: null, id, actif: true }).ok === false))
}

console.log('── install ──')
{
  let ecrit = null
  let argv = null
  const r = await installer({ catalogue, brut: { actives: [] }, id: 'dsh-mermaid', ecrire: (o) => { ecrit = o }, executer: async (a) => { argv = a; return { code: 0, sortie: 'ok' } } })
  ok('install activates the module, then runs the robot', r.ok === true && r.relanceRequise === true && ecrit.actives.includes(nomDe('dsh-mermaid')) && argv[0] === 'install')
  ok('install never asks the robot to restart DSH', !argv.includes('--restart') && !argv.includes('--relancer'))
  const refus = await installer({ catalogue, brut: null, id: 'dsh-mermaid', ecrire: () => {}, executer: async () => ({ code: 1, sortie: 'a\nb\nboot check failed' }) })
  ok('a refusing robot is reported with its last lines', refus.ok === false && refus.error === 'robot-refused' && refus.detail.includes('boot check failed'))
  const casse = await installer({ catalogue, brut: null, id: 'dsh-mermaid', ecrire: () => {}, executer: async () => { throw new Error('robot introuvable') } })
  ok('a robot that cannot start is reported, not thrown', casse.ok === false && casse.error === 'robot-failed')
  const ecritureKO = await installer({ catalogue, brut: null, id: 'dsh-mermaid', ecrire: () => { throw new Error('EACCES') }, executer: async () => ({ code: 0 }) })
  ok('a failed activation write stops before the robot', ecritureKO.error === 'activation-write-failed')
}

// L3-95: the activation is written BEFORE the robot runs (the robot links what the file names); when the robot cannot start or refuses, the previous state is written back.
console.log('── a failed install leaves the activation as it was ──')
{
  const avant = { actives: [nomDe('kybernos-modeleur')], desactives: [] }
  const essai = async (brut, executer, id = 'dsh-mermaid') => {
    const ecrits = []
    const r = await installer({ catalogue, brut, id, ecrire: (o) => { ecrits.push(o) }, executer })
    return { r, ecrits }
  }
  let t = await essai(avant, async () => ({ code: 1, sortie: 'a\nboot check failed' }))
  ok('a robot that refuses: the activation written for the install is written back as it was (the same object)', t.r.ok === false && t.r.error === 'robot-refused' && t.ecrits.length === 2 && t.ecrits[0].actives.includes(nomDe('dsh-mermaid')) && t.ecrits[1] === avant && t.r.activationRestauree === true, t)
  t = await essai(avant, async () => { throw new Error('robot introuvable') })
  ok('a robot that cannot start: the same', t.r.error === 'robot-failed' && t.ecrits.length === 2 && t.ecrits[1] === avant && t.r.activationRestauree === true)
  t = await essai(null, async () => ({ code: 2, sortie: 'ENOSPC' }))
  ok('with no activation file before (everything on), the file is put back to « none »: ecrire(null), not a full list', t.ecrits.length === 2 && t.ecrits[1] === null && t.r.activationRestauree === true, t.ecrits)
  t = await essai(avant, async () => ({ code: 0, sortie: 'ok' }))
  ok('a success keeps the activation: one write, nothing restored', t.r.ok === true && t.ecrits.length === 1 && t.r.activationRestauree === undefined)
  t = await essai(avant, async () => ({ code: 1, sortie: 'no' }), 'kybernos-hub')
  ok('the socle writes no activation, so a failure has nothing to put back', t.r.ok === false && t.ecrits.length === 0 && t.r.activationRestauree === undefined)
  t = await essai(avant, async () => ({ code: 1, signal: 'SIGKILL', sortie: '' }))
  ok('L3-88: an installer killed by a signal is « robot-stopped » (nothing is promised about the profile), and the activation is still put back', t.r.error === 'robot-stopped' && t.ecrits.length === 2 && t.ecrits[1] === avant && t.r.activationRestauree === true)
  // R21-PLG-01: the host passes `lire`; the file on disk is then what the install itself wrote, and that is not « another window ».
  const surDisque = async (brut, pendant) => {
    let disque = brut
    const r = await installer({ catalogue, brut, lire: () => disque, id: 'dsh-mermaid', ecrire: (o) => { disque = o }, executer: async () => { if (pendant) disque = pendant(disque); return { code: 1, sortie: 'no' } } })
    return { r, disque }
  }
  let d = await surDisque(avant)
  ok('with the file re-read before the rollback, it still comes back as it was', d.disque === avant && d.r.activationRestauree === true, d)
  d = await surDisque(null)
  ok('…and « no file » comes back to no file', d.disque === null, d)
  d = await surDisque(avant, (x) => ({ ...x, actives: [...x.actives, nomDe('kybernos-vault')] }))
  ok('a switch made by another window meanwhile is kept, and the failed module goes', d.disque.actives.includes(nomDe('kybernos-vault')) && !d.disque.actives.includes(nomDe('dsh-mermaid')), d.disque)
  d = await surDisque({ actives: [nomDe('dsh-mermaid')], desactives: [] }, (x) => ({ ...x, actives: [...x.actives, nomDe('kybernos-vault')] }))
  ok('…but a module that was already wanted before a failed reinstall stays wanted', d.disque.actives.includes(nomDe('dsh-mermaid')), d.disque)
  let appels = 0
  const r1 = await installer({ catalogue, brut: avant, id: 'dsh-mermaid', ecrire: () => { appels += 1; if (appels === 2) throw new Error('EACCES') }, executer: async () => ({ code: 1, sortie: 'x' }) })
  ok('a restore that itself fails is reported next to the robot’s own error, which is kept', r1.error === 'robot-refused' && r1.activationRestauree === false)

  // R25-52: the rollback writes back the file's own bytes, and never recreates a file another window removed.
  const compact = '{"actives":["@local/x"],"desactives":[]}\r\n'
  let disqueTexte = compact
  let ecritBrut = []
  const avecBrut = async (pendant) => installer({
    catalogue, brut: JSON.parse(compact), id: 'dsh-mermaid',
    lire: () => { try { return JSON.parse(disqueTexte) } catch { return null } },
    lireBrut: () => disqueTexte,
    ecrire: (o) => { disqueTexte = JSON.stringify(o, null, 2) + '\n' },
    ecrireBrut: (t) => { ecritBrut.push(t); disqueTexte = t },
    executer: async () => { if (pendant) pendant(); return { code: 1, sortie: 'no' } },
  })
  let rb = await avecBrut()
  ok('R25-52: a failed install restores the exact original bytes (compact JSON, CRLF)', rb.activationRestauree === true && disqueTexte === compact && ecritBrut.length === 2 && ecritBrut[1] === compact, { rb, disqueTexte, ecritBrut })
  disqueTexte = compact
  ecritBrut = []
  rb = await avecBrut(() => { disqueTexte = null })
  ok('R25-52: a file removed by another window meanwhile is not recreated by the rollback', rb.activationRestauree === false && rb.conflit === true && disqueTexte === null && ecritBrut.length === 1, { rb, disqueTexte, ecritBrut })
  disqueTexte = null
  ecritBrut = []
  rb = await installer({
    catalogue, brut: null, id: 'dsh-mermaid',
    lire: () => { try { return JSON.parse(disqueTexte) } catch { return null } },
    lireBrut: () => disqueTexte,
    ecrire: (o) => { disqueTexte = JSON.stringify(o, null, 2) + '\n' },
    ecrireBrut: (t) => { ecritBrut.push(t); disqueTexte = t },
    executer: async () => ({ code: 1, sortie: 'no' }),
  })
  ok('R25-52: a file absent before the install is absent again after the rollback', rb.activationRestauree === true && disqueTexte === null && ecritBrut.length === 2 && ecritBrut[1] === null, { rb, disqueTexte, ecritBrut })
}

console.log('── the real activation writer (a throw-away DSH home) ──')
{
  const home = mkdtempSync(join(tmpdir(), 'kb-hub-activation-'))
  const d = suiteDeps(home, { etat: () => ({}) })
  const fichier = join(home, 'kybernos', 'satellites-actives.json')
  d.ecrireActivation({ actives: ['@local/x'], desactives: [] })
  ok('an object is written (atomically) as the activation file', existsSync(fichier) && JSON.parse(readFileSync(fichier, 'utf8')).actives[0] === '@local/x' && d.lireActivation().actives[0] === '@local/x')
  d.ecrireActivation(null)
  ok('null puts it back to « no file » (= everything on), which is what a failed install of a module needs when there was none', existsSync(fichier) === false && d.lireActivation() === null)
  d.ecrireActivation(null)
  ok('…and removing it twice is harmless', existsSync(fichier) === false)
  const raw = '{"actives":["@local/x"],"desactives":[]}\r\n'
  d.ecrireActivationTexte(raw)
  ok('the raw activation writer keeps the exact bytes and the raw reader returns them', readFileSync(fichier, 'utf8') === raw && d.lireActivationTexte() === raw)
  d.ecrireActivationTexte(null)
  ok('null raw text removes the file and the raw reader reports no file as null', existsSync(fichier) === false && d.lireActivationTexte() === null)
  rmSync(home, { recursive: true, force: true })
}

console.log('── what ended the installer: it exited, or it was killed (L3-88) ──')
{
  const fin = (args, options) => new Promise((resoudre) => execFile(process.execPath, args, options, (erreur) => resoudre(erreur)))
  ok('a child that exits with a code by itself: no signal', signalDe(await fin(['-e', 'process.exit(3)'], {})) === null && signalDe(null) === null && signalDe(undefined) === null)
  ok('a child that is killed by the time limit (execFile timeout) is a signal, even if it were to answer with an exit code', signalDe(await fin(['-e', 'setInterval(() => {}, 1000)'], { timeout: 150 })) === 'SIGTERM' && signalDe({ killed: true, code: 128, signal: null }) === 'SIGTERM')
  ok('a child killed with another signal says which', signalDe({ signal: 'SIGKILL' }) === 'SIGKILL')
}

console.log('── routes ──')
const routes = {}
const hub = { etat: () => ({ ok: true }) }
let ecritures = []
let robots = []
let relances = 0
const deps = {
  catalogue, hub,
  lireActivation: () => null,
  ecrireActivation: (o) => { ecritures.push(o) },
  executer: async (a) => { robots.push(a); return { code: 0, sortie: '' } },
  relancer: async () => { relances++; return { ok: true } }
}
monterSuite({ register: (r) => { routes[r.path] = r.handler } }, deps)
const faux = (methode, corps, entetes = {}) => {
  const req = Object.assign((async function * () { if (corps !== undefined) yield Buffer.from(JSON.stringify(corps)) })(), {
    method: methode,
    headers: { origin: 'http://127.0.0.1:3080', cookie: sessionCookie('127.0.0.1:3080'), 'content-type': 'application/json', ...entetes },
    socket: { localPort: 3080 }
  })
  const res = { code: null, body: null, writeHead (c) { this.code = c }, end (b) { this.body = b === undefined ? null : JSON.parse(b) } }
  return { req, res }
}
const appeler = async (chemin, methode, corps, entetes) => { const { req, res } = faux(methode, corps, entetes); await routes[chemin](req, res); return res }
{
  const s = await appeler('/kybernos-hub/suite', 'GET')
  ok('GET /suite answers 200 with the catalogue', s.code === 200 && s.body.modules.length === NB_CARTES)
  ok('POST on /suite is refused', (await appeler('/kybernos-hub/suite', 'POST', {})).code === 405)
  ok('a foreign origin cannot switch a module', (await appeler('/kybernos-hub/module', 'POST', { id: 'kybernos-modeleur', action: 'desactiver' }, { origin: 'http://evil.example' })).code === 403)
  ok('a request with no origin cannot switch a module (strict)', (await appeler('/kybernos-hub/module', 'POST', { id: 'kybernos-modeleur', action: 'desactiver' }, { origin: undefined, referer: undefined })).code === 403)
  ok('a non-JSON body is refused', (await appeler('/kybernos-hub/module', 'POST', { id: 'x' }, { 'content-type': 'text/plain' })).code === 415)
  const off = await appeler('/kybernos-hub/module', 'POST', { id: 'kybernos-modeleur', action: 'desactiver' })
  ok('desactiver writes the activation file', off.code === 200 && ecritures.length === 1 && ecritures[0].desactives.includes(nomDe('kybernos-modeleur')))
  ok('the socle answers 403', (await appeler('/kybernos-hub/module', 'POST', { id: 'kybernos-hub', action: 'desactiver' })).code === 403)
  ok('an unknown module answers 404', (await appeler('/kybernos-hub/module', 'POST', { id: 'nope', action: 'activer' })).code === 404)
  ok('an unknown action answers 400', (await appeler('/kybernos-hub/module', 'POST', { id: 'kybernos-modeleur', action: 'rm' })).code === 400)
  const inst = await appeler('/kybernos-hub/module', 'POST', { id: 'dsh-mermaid', action: 'installer' })
  ok('installer runs the robot once and asks for a relaunch', inst.code === 200 && inst.body.relanceRequise === true && robots.length === 1)
  // L3-95 through the route: the robot refuses, the page gets the refusal, and the activation file is written back (here: to « no file », since lireActivation reads none)
  const avantEchec = ecritures.length
  const executerAvant = deps.executer
  deps.executer = async () => ({ code: 1, sortie: 'rolled back' })
  const raté = await appeler('/kybernos-hub/module', 'POST', { id: 'dsh-media-player', action: 'installer' })
  deps.executer = executerAvant
  ok('the route: a refused install answers 500 robot-refused and the activation file is put back', raté.code === 500 && raté.body.error === 'robot-refused' && raté.body.activationRestauree === true && ecritures.length === avantEchec + 2 && ecritures[ecritures.length - 1] === null, JSON.stringify(ecritures.slice(avantEchec)).slice(0, 200))
  const avantRefus = [ecritures.length, robots.length]
  const refus = []
  for (const [id, action] of [['kybernos-auto', 'activer'], ['templates', 'activer'], ['kybernos-pulse', 'installer']]) refus.push(await appeler('/kybernos-hub/module', 'POST', { id, action }))
  ok('the route: what is in development answers 403 in-development to « on » and « install », and nothing moves', refus.every((r) => r.code === 403 && r.body.error === 'in-development') && ecritures.length === avantRefus[0] && robots.length === avantRefus[1], JSON.stringify(refus.map((r) => [r.code, r.body.error])))
  ok('relaunch without confirmation does nothing', (await appeler('/kybernos-hub/relaunch', 'POST', {})).code === 400 && relances === 0)
  ok('relaunch with confirmation runs once', (await appeler('/kybernos-hub/relaunch', 'POST', { confirm: true })).code === 200 && relances === 1)
  ok('a foreign origin cannot relaunch DSH', (await appeler('/kybernos-hub/relaunch', 'POST', { confirm: true }, { origin: 'http://evil.example' })).code === 403 && relances === 1)
}
{
  // two installs at once: the second is told to wait, the robot runs once
  let liberer
  const bloque = new Promise((r) => { liberer = r })
  const r2 = {}
  let n = 0
  monterSuite({ register: (r) => { r2[r.path] = r.handler } }, { ...deps, executer: async () => { n++; await bloque; return { code: 0, sortie: '' } } })
  const a = faux('POST', { id: 'dsh-mermaid', action: 'installer' }); const pa = r2['/kybernos-hub/module'](a.req, a.res)
  await new Promise((r) => setTimeout(r, 10))
  const b = faux('POST', { id: 'dsh-db-viewer', action: 'installer' }); await r2['/kybernos-hub/module'](b.req, b.res)
  ok('a second install while one runs answers 409', b.res.code === 409 && n === 1)
  liberer(); await pa
  const c = faux('POST', { id: 'dsh-media-player', action: 'activer' }); await r2['/kybernos-hub/module'](c.req, c.res)
  ok('the lock is released afterwards', c.res.code === 200)
}
{
  // lane-hub-04: two overlapping POST /relaunch calls: second gets 409 busy and relaunch runs once
  let release
  const gate = new Promise((r) => { release = r })
  const r3 = {}
  let runs = 0
  monterSuite({ register: (r) => { r3[r.path] = r.handler } }, { ...deps, relancer: async () => { runs++; await gate; return { ok: true } } })
  const a = faux('POST', { confirm: true }); const pa = r3['/kybernos-hub/relaunch'](a.req, a.res)
  await new Promise((r) => setTimeout(r, 10))
  const b = faux('POST', { confirm: true }); await r3['/kybernos-hub/relaunch'](b.req, b.res)
  ok('overlapping POST /relaunch answers 409 busy (lane-hub-04)', b.res.code === 409 && runs === 1)
  release(); await pa
}

// K.41: a module switched off by the profile's own `disabled: true` row is reported, so the panel stops calling it « Active ».
{
  const patch = '- insert:\n    - id: dsh-mermaid\n      disabled: true\n- id: dsh-mermaid\n  disabled: true\n- id: kybernos-refs\n  disabled: false\n- id: dsh-media-player\n  disabled: true\n  config: {}\n'
  ok('the hub\'s idsCoupes agrees with the lifecycle engine\'s', JSON.stringify(idsCoupes(patch)) === JSON.stringify(moteur.idsCoupes(patch)), JSON.stringify(idsCoupes(patch)))
  ok('a nested insert row is not a switch; `disabled: false` is not off', JSON.stringify(idsCoupes(patch)) === JSON.stringify(['dsh-mermaid', 'dsh-media-player']))
  const p = charge({ catalogue, brut: null, etatHub: null, coupes: ['dsh-mermaid', 'not-a-module'] })
  ok('GET /suite names the package switched off in the profile (K.41)', JSON.stringify(p.coupes) === JSON.stringify([nomDe('dsh-mermaid')]), JSON.stringify(p.coupes))
  ok('no profile row, no coupes', charge({ catalogue, brut: null, etatHub: null }).coupes.length === 0)
  const lev = sansRangeesCoupees(patch, ['dsh-mermaid', 'dsh-media-player'])
  ok('switching on lifts a row that only says disabled, keeps one with settings', JSON.stringify(lev.retirees) === '["dsh-mermaid"]' && JSON.stringify(lev.gardees) === '["dsh-media-player"]' && JSON.stringify(idsCoupes(lev.texte)) === '["dsh-media-player"]' && lev.texte.includes('    - id: dsh-mermaid'))
  // The route: « activer » on a module the profile switches off lifts its row.
  const leves = []
  const r4 = {}
  monterSuite({ register: (r) => { r4[r.path] = r.handler } }, { catalogue, hub: { etat: () => null }, lireActivation: () => null, ecrireActivation: () => {}, executer: async () => ({ code: 0 }), lireCoupes: () => ['dsh-mermaid'], leverCoupe: (id) => { leves.push(id); return { retirees: [id], gardees: [] } } })
  const g = faux('GET'); await r4['/kybernos-hub/suite'](g.req, g.res)
  ok('the route serves the switched-off package', JSON.stringify(g.res.body.coupes) === JSON.stringify([nomDe('dsh-mermaid')]), JSON.stringify(g.res.body).slice(0, 80))
  const a = faux('POST', { id: 'dsh-mermaid', action: 'activer' }); await r4['/kybernos-hub/module'](a.req, a.res)
  ok('POST activer lifts the profile row (K.41)', a.res.code === 200 && JSON.stringify(leves) === '["dsh-mermaid"]', a.res.code + ' ' + JSON.stringify(leves))
}

// V2-B1 / V8-B4: host fallback reads installed/enabled bundles from profiles/web/package.json.
{
  const pkg = {
    dependencies: { '@local/kybernos': 'link:./a', '@local/kybernos-hub': 'link:./b', '@local/kybernos-auto': 'link:./c' },
    dsh: { profile: { bundles: ['@local/kybernos', '@local/kybernos-hub'] } }
  }
  const pb = bundlesDuProfil(pkg)
  ok('V2-B1: bundlesDuProfil marks dependencies as installed and dsh.profile.bundles as enabled', Array.isArray(pb) && pb.length === 3 && pb.find((x) => x.name === '@local/kybernos').enabled === true && pb.find((x) => x.name === '@local/kybernos-auto').enabled === false && pb.every((x) => x.installed === true), JSON.stringify(pb))
  ok('V2-B1: bundlesDuProfil handles null/invalid input safely', bundlesDuProfil(null) === null)
  const payload = charge({ catalogue, brut: null, etatHub: null, profilBundles: pb })
  ok('V2-B1: GET /suite payload includes profilBundles when provided', Array.isArray(payload.profilBundles) && payload.profilBundles.length === 3)
}

console.log('\nSUITE HOST — ' + total + ' assertions, ' + echecs + ' failure(s)')
process.exit(echecs === 0 ? 0 : 1)
