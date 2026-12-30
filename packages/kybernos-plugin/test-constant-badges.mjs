#!/usr/bin/env node
// A badge that says the same thing on every row says nothing (UX audit 2026-10-20), checked at source level. No browser.
//
//   node packages/kybernos-plugin/test-constant-badges.mjs
//
// Measured on the real GUI: « Available » on 9 skills of 9, « Active » on 5 connectors of 5, « Manual » on 4 automations of 4 (the cell was
// written in the code, there was no origin to read). A status now shows only where it differs from the usual one: a skill that is attached,
// a connection that is not active. The Origin column of the Automations list is gone, with its grid track, its skeleton bone and its words.
import { readFileSync } from 'node:fs'

let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) console.log('  ✓ ' + name)
  else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) }
}
const SRC = readFileSync(new URL('./client.js', import.meta.url), 'utf8')

console.log('skills (the checkbox already says the rest)')
check('the project\'s skill row shows Attached, and nothing when the skill is only available', /\(k\.attached === true \? h\('span', \{ style: pillAttached, 'data-kb': 'project-skill-pill' \}, 'Attached'\) : null\)/.test(SRC))
// The Agent Team's skills page (mockup v9) splits the rows in two lists, « Attached · n » with Remove and « Add » with Add: no badge to draw.
check('the Agent Team\'s skills are two lists, Attached (Remove) and Add', /h\('h3', \{ 'data-kb': 'team-skills-hint' \}, kbe\('Attached · \{n\}'/.test(SRC) && /kbe\('Remove', 'Retirer'\)/.test(SRC))
check('no « Available » label is drawn any more', !/'Available'\)/.test(SRC.slice(SRC.indexOf("'data-kb': 'project-skill-pill'") - 200, SRC.indexOf("'data-kb': 'project-skill-pill'") + 200)))

console.log('connectors (only a state that is not the usual one)')
check('the project\'s connection shows its state unless it is active or ready (an active one only says « In use » when the project selects it)', /const live = c\.state === 'ACTIVE' \|\| c\.state === 'READY'/.test(SRC) && /\(live === true\s*\? \(c\.selected === true \? h\('span', \{ style: pillOn, 'data-kb': 'project-conn-pill' \}, kbe\('In use', 'Utilisé'\)\) : null\)\s*: h\('span', \{ style: Object\.assign\(\{\}, pillStyle,/.test(SRC))
check('the Agent Team\'s connection too', /\(\(c\.state === 'ACTIVE' \|\| c\.state === 'READY'\) \? null : h\('span', \{ style: Object\.assign\(\{\}, pillT,/.test(SRC))
check('a failed or pending connection still says so', /c\.state === 'FAILED' \? \{ color: 'var\(--dsw-alias-state-error-primary\)'/.test(SRC))

console.log('automations (no Origin column)')
// A-03/N-03: the fourth header is the run's STATE (« État »/« State »), not a session: « Last session » showed « Paused ».
check('the header names five columns (name, trigger, state, success, sessions) and no origin', (SRC.slice(SRC.indexOf('const kbaListHead = '), SRC.indexOf('const kbaSkeleton = ')).match(/className: 'kba-tabver' \}, kbt\('tasks\.col\.(name|trigger|state|success|sessions)'\)/g) || []).length === 5 && !/tasks\.col\.origin|tasks\.origin\.manual|kba-origin-badge/.test(SRC))
check('the grid has five tracks, the same for the header and the rows (the State track has room for the weight of a run)', /\n\.kba-rowbtn,\.kba-rowhead\{display:grid;grid-template-columns:minmax\(0,1\.2fr\) minmax\(0,1\.2fr\) minmax\(150px,236px\) 112px 64px;/.test(SRC))
check('the narrow layouts hide the success and sessions columns, the fourth and the fifth', /\.kba-rowbtn>:nth-child\(n\+4\),\.kba-rowhead>:nth-child\(n\+4\)\{display:none\}/.test(SRC))
check('the skeleton row has a bone for each column, like the real row', /kbBone\('72%', 12\), kbBone\('70%', 12\), kbBone\('60%', 12\), kbBone\(20, 12\)\)/.test(SRC))
console.log('list and calendar labels (V-1, V-2, 30/12)')
// V-1: long trigger and last-run labels wrap inside their cell instead of being ellipsized on a wide list row.
check('long trigger and last-run labels wrap inside the list rows instead of being ellipsized', /\n\.kba-rowbtn \.kba-ell\{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:break-word\}/.test(SRC) && !/\.kba-rowbtn \.kba-ell\{[^}]*white-space:normal;overflow:visible;text-overflow:clip\}/.test(SRC.slice(SRC.indexOf('@container (max-width:699px)'), SRC.indexOf('@container (max-width:519px)'))))
// V-2: the hook chips of the board and the calendar wrap their whole label on a phone instead of being ellipsized.
check('the hook chips wrap their whole label instead of being ellipsized', /\.kbbd-hooks \.kbbd-chip\{height:auto;min-height:20px;white-space:normal;padding-block:2px;line-height:1\.35\}/.test(SRC) && /\.kbbd-hooks \.kbbd-chip-t\{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;text-align:start\}/.test(SRC))
process.exit(fail === 0 ? 0 : 1)
