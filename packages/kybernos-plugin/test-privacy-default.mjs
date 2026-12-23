#!/usr/bin/env node
// The privacy default of the core plugin: DSH's `session-log-deepseek` row (it uploads the whole session log with every request to the OFFICIAL
// DeepSeek API, `enabled: true` in the dsh-base bundle) is switched off AND disabled by the bundle patch (so its switch under Settings › General is not
// shown either), and docs/privacy.md says so.
//
//   node packages/kybernos-plugin/test-privacy-default.mjs
//
// The page-level proof (Settings › General shows the switch off on a fresh instance, on 0.2.1-rc.2) is a measurement made on an isolated instance;
// this file keeps the two texts from drifting apart: the patch row and the sentence.
import { readFileSync } from 'node:fs'

let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 200))) }
}

const patch = readFileSync(new URL('./cordis.patch.yml', import.meta.url), 'utf8')
const privacy = readFileSync(new URL('../../docs/privacy.md', import.meta.url), 'utf8')
const lines = patch.split('\n').filter((l) => !/^\s*#/.test(l))

const permission = lines.join('\n').split(/^- id: permission\s*$/m)[1]?.split(/^-/m)[0] ?? ''
for (const mode of ['read-only', 'workspace-write', 'danger-full-access']) {
  check(`${mode} keeps its sandbox and asks for guarded requests`, permission.includes(`      ${mode}:\n        sandbox: ${mode}\n        approval: ask\n`))
}
check('the bundle never selects a broader sandbox or forces session approval policy', !/defaultPreset:|approval: never/.test(permission) && !lines.includes('- id: approval'))

check('the plugin is still inserted into the layer stack', lines.some((l) => /^- insert:/.test(l)) && lines.some((l) => /name: '@local\/kybernos'/.test(l)))
const at = lines.findIndex((l) => /^- id: session-log-deepseek\s*$/.test(l))
check('the patch addresses the row session-log-deepseek by id', at >= 0)
const block = at >= 0 ? lines.slice(at, at + 4).join('\n') : ''
check('…and sets enabled: false in its config', /config:\s*\n\s+enabled: false/.test(block), block)
check('…and disables the row itself, so the switch of Settings › General is not served (nothing to switch on)', /disabled:\s*true/.test(block))
const sl = privacy.search(/The session log\./)
check('docs/privacy.md has a section on the session log', sl >= 0)
check('…and says Kybernos ships it off and disabled, with no switch shown', sl >= 0 && /\*\*off and\s+disabled\*\*/.test(privacy.slice(sl, sl + 900)) && /is not shown/.test(privacy.slice(sl, sl + 900)))
check('…and no longer calls the model provider « the one request » that carries your prompts', !/the one request that carries/.test(privacy))

console.log('\n' + (fail === 0 ? 'PRIVACY DEFAULT GREEN' : 'PRIVACY DEFAULT RED') + ' — ' + pass + ' checks, ' + fail + ' failed')
process.exit(fail === 0 ? 0 : 1)
