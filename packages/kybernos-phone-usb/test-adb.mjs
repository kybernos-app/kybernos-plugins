// Unit tests for adb.mjs, store.mjs, runtime.mjs, identity.mjs and tools.mjs using an in-memory
// fake ADB runner. No real phone, profile or network is touched.
//   node packages/kybernos-phone-usb/test-adb.mjs
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createAdb,
  escapeAdbInputText,
  parseDevicesList,
  parsePngDimensions,
  parseUiXml,
  validateKey,
  validatePackage,
  validateSerial,
  validateUrl,
} from './adb.mjs'
import { createRuntime, resolveWorkspaceApk } from './runtime.mjs'
import { createStore } from './store.mjs'
import { createTools, promptText } from './tools.mjs'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}
const errCode = (fn) => { try { fn(); return 'none' } catch (e) { return e.code } }
const refusal = async (fn) => { try { await fn(); return 'none' } catch (e) { return e.code } }

// Minimal valid 1080x2400 PNG header (24 bytes is enough for parsePngDimensions).
const FAKE_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from([0x00, 0x00, 0x00, 0x0d]),
  Buffer.from('IHDR', 'ascii'),
  Buffer.from([0x00, 0x00, 0x04, 0x38]), // 1080
  Buffer.from([0x00, 0x00, 0x09, 0x60]), // 2400
  Buffer.from([0x08, 0x06, 0x00, 0x00, 0x00]),
])

const FAKE_XML = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<hierarchy rotation="0">
  <node index="0" text="" resource-id="" class="android.widget.FrameLayout" package="com.demo.app" content-desc="" checkable="false" checked="false" clickable="false" enabled="true" focusable="false" focused="false" scrollable="false" long-clickable="false" password="false" selected="false" bounds="[0,0][1080,2400]">
    <node index="0" text="Sign in &amp; continue" resource-id="com.demo.app:id/btn_login" class="android.widget.Button" package="com.demo.app" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="false" scrollable="false" long-clickable="false" password="false" selected="false" bounds="[100,1200][980,1360]" />
    <node index="1" text="secret123" resource-id="com.demo.app:id/input_pass" class="android.widget.EditText" package="com.demo.app" content-desc="Password field" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="false" password="true" selected="false" bounds="[100,900][980,1040]" />
  </node>
</hierarchy>`

console.log('parsers and validators')
const devs = parseDevicesList(`List of devices attached
R5CW30ABCDE            device usb:1-1 product:dm1qxxx model:SM_S911B device:dm1q transport_id:2
192.168.1.50:5555      unauthorized transport_id:4
emulator-5554          offline transport_id:5
`)
check('parses USB, TCP and emulator devices with state, model, transport_id and connection',
  devs.length === 3 && devs[0].serial === 'R5CW30ABCDE' && devs[0].model === 'SM S911B' &&
  devs[0].connection === 'usb' && devs[0].transportId === '2' && devs[1].state === 'unauthorized' &&
  devs[1].connection === 'tcp' && devs[2].connection === 'emulator', devs)
check('parses PNG dimensions and rejects non-PNG buffers', parsePngDimensions(FAKE_PNG)?.width === 1080 && parsePngDimensions(FAKE_PNG)?.height === 2400 && parsePngDimensions(Buffer.from('not a png')) === null)

const ui = parseUiXml(FAKE_XML)
check('parses UI XML, decodes entities, computes center, masks passwords', ui.length === 2 && ui[0].text === 'Sign in & continue' && ui[0].resourceId === 'btn_login' && ui[0].cx === 540 && ui[0].cy === 1280 && ui[1].text === '(password)' && ui[1].editable === true, ui)

const controls = parseUiXml(`<hierarchy>
  <node class="android.widget.Button" focused="true" scrollable="true" bounds="[0,40][40,80]" />
  <node class="android.widget.EditText" focused="false" bounds="[0,80][40,120]" />
  <node class="android.widget.AutoCompleteTextView" bounds="[0,120][40,160]" />
  <node class="custom.Editor" editable="true" bounds="[0,160][40,200]" />
  <node class="android.widget.EditText" editable="false" text="Read only" bounds="[0,200][40,240]" />
</hierarchy>`)
check('focus does not imply input; explicit editability wins over class hints',
  controls.map((c) => c.editable).join(',') === 'false,true,true,true,false', controls)

check('validators reject bad serials, packages, keys, URLs and shell chars',
  validateSerial('R5CW30ABCDE') === 'R5CW30ABCDE' &&
  errCode(() => validateSerial('abc; rm -rf /')) === 'bad_serial' &&
  validatePackage('com.demo.app_1') === 'com.demo.app_1' &&
  errCode(() => validatePackage('notapackage')) === 'bad_package' &&
  errCode(() => validatePackage('com.a;reboot')) === 'bad_package' &&
  validateKey('home') === 'KEYCODE_HOME' &&
  validateKey('KEYCODE_MEDIA_PLAY') === 'KEYCODE_MEDIA_PLAY' &&
  errCode(() => validateKey('home; reboot')) === 'bad_key' &&
  validateUrl('https://example.com/path?a=1') === 'https://example.com/path?a=1' &&
  errCode(() => validateUrl("https://evil.com/'$(id)")) === 'bad_url' &&
  escapeAdbInputText('hello world & $1') === 'hello%sworld%s\\&%s\\$1')

console.log('workspace APK boundary')
const work = mkdtempSync(join(tmpdir(), 'kb-phone-work-'))
const outside = mkdtempSync(join(tmpdir(), 'kb-phone-out-'))
mkdirSync(join(work, 'build'), { recursive: true })
writeFileSync(join(work, 'build', 'app-debug.apk'), Buffer.from('PK\x03\x04fakeapk'))
writeFileSync(join(outside, 'evil.apk'), Buffer.from('PK\x03\x04evil'))
symlinkSync(join(outside, 'evil.apk'), join(work, 'link.apk'))
writeFileSync(join(work, 'readme.txt'), 'hi')

check('accepts an .apk inside the chat workspace', resolveWorkspaceApk(work, 'build/app-debug.apk').relPath === 'build/app-debug.apk')
check('rejects traversal, symlinks outside workspace, and non-apk files',
  errCode(() => resolveWorkspaceApk(work, '../evil.apk')) === 'bad_apk' &&
  errCode(() => resolveWorkspaceApk(work, 'link.apk')) === 'bad_apk' &&
  errCode(() => resolveWorkspaceApk(work, 'readme.txt')) === 'bad_apk')

console.log('legacy global selection is reset and selections are not persisted')

const storeFile = join(work, 'state', 'phone-usb.json')
mkdirSync(join(work, 'state'), { recursive: true })
writeFileSync(storeFile, JSON.stringify({ chosen: 'R5CW30ABCDE', chosenByChat: { 'chat-1': 'R5CW30ABCDE' }, adbPath: '', requireApproval: {}, counters: {} }))
const legacyStore = createStore(storeFile)
check('a legacy global chosen or chosenByChat on disk is dropped', Object.keys(legacyStore.get().chosenByChat).length === 0, legacyStore.get().chosenByChat)
const rewritten = JSON.parse(readFileSync(storeFile, 'utf8'))
check('the legacy file is rewritten without any device selection', rewritten.chosen === undefined && rewritten.chosenByChat === undefined, rewritten)

console.log('end-to-end tool loop with fake ADB')
const calls = []
const devices = [
  { serial: 'R5CW30ABCDE', state: 'device', model: 'Pixel_8', transportId: '1' },
  { serial: 'USB-CHAT2', state: 'device', model: 'Pixel_9', transportId: '2' },
]
const fakeExecFile = async (bin, args) => {
  calls.push(args)
  const joined = args.join(' ')
  if (args[0] === 'version') return { stdout: 'Android Debug Bridge version 1.0.41\n', stderr: '' }
  if (args[0] === 'devices') {
    const lines = ['List of devices attached', ...devices.map((d) => `${d.serial} ${d.state}${d.model ? ' model:' + d.model : ''}${d.transportId ? ' transport_id:' + d.transportId : ''}`)]
    return { stdout: lines.join('\n') + '\n', stderr: '' }
  }
  if (joined.includes('getprop ro.product.manufacturer')) return { stdout: 'Google\n', stderr: '' }
  if (joined.includes('getprop ro.product.model')) return { stdout: 'Pixel 8\n', stderr: '' }
  if (joined.includes('getprop ro.build.version.release')) return { stdout: '15\n', stderr: '' }
  if (joined.includes('getprop ro.build.version.sdk')) return { stdout: '35\n', stderr: '' }
  if (joined.includes('wm size')) return { stdout: 'Physical size: 1080x2400\n', stderr: '' }
  if (joined.includes('dumpsys battery')) return { stdout: '  level: 84\n', stderr: '' }
  if (joined.includes('pm list packages')) return { stdout: 'package:com.demo.app\npackage:com.other.tool\n', stderr: '' }
  if (args[2] === 'install') return { stdout: 'Performing Streamed Install\nSuccess\n', stderr: '' }
  if (args[2] === 'uninstall') return { stdout: 'Success\n', stderr: '' }
  if (joined.includes('monkey -p com.demo.app')) return { stdout: 'Events injected: 1\n', stderr: '' }
  if (joined.includes('screencap -p')) return { stdout: FAKE_PNG, stderr: '' }
  if (joined.includes('uiautomator dump')) return { stdout: 'UI hierchary dumped to: /sdcard/kybernos_ui_dump.xml\n', stderr: '' }
  if (joined.includes('exec-out cat /sdcard/kybernos_ui_dump.xml')) return { stdout: FAKE_XML, stderr: '' }
  if (joined.includes('pidof -s com.demo.app')) return { stdout: '4242\n', stderr: '' }
  if (args[2] === 'logcat') return { stdout: 'E/AndroidRuntime( 4242): FATAL EXCEPTION: main\n', stderr: '' }
  return { stdout: 'ok\n', stderr: '' }
}

const store = createStore(storeFile)
const adb = createAdb({ getBinary: () => '/fake/adb', execFileImpl: fakeExecFile })
const approvalRequests = []
let approvalOutcome = 'allowed-once'
let approvalHook = null
const runtime = createRuntime({
  store,
  adb,
  approval: () => ({ request: async (req) => { approvalRequests.push(req); if (approvalHook !== null) await approvalHook(req); return approvalOutcome } }),
})
const tools = new Map(createTools({ runtime, folderOf: async () => work, textResult: (t) => [{ type: 'text', text: t }] }).map((t) => [t.name, t]))
const signal = new AbortController().signal
const exec = { agent: { session: { id: 'chat-1' } }, name: 'android_shell', callId: 'c1', signal }
const exec2 = { agent: { session: { id: 'chat-2' } }, name: 'android_status', callId: 'c2', signal }

const agentOnly = await tools.get('android_status').execute({}, { agent: { id: 'agent-only' } })
check('agent.id alone is not a chat identity and no ADB command runs', agentOnly.ok === false && /cannot be identified/.test(agentOnly.text) && calls.length === 0, { agentOnly, calls })
const invalidSession = await tools.get('android_status').execute({}, { agent: { session: { id: '../chat' } } })
check('an unsafe session id is refused without ADB', invalidSession.ok === false && /cannot be identified/.test(invalidSession.text) && calls.length === 0)

const beforeChoose = await tools.get('android_status').execute({}, exec)
check('before a phone is chosen, the prompt is empty and tools refuse cleanly', promptText(runtime.chosenSerial('chat-1')) === '' && beforeChoose.ok === false && /No Android phone is selected/.test(beforeChoose.text))

await runtime.choose('chat-1', 'R5CW30ABCDE')
check('choosing a phone activates the prompt only for that chat, without leaking its serial',
  promptText(runtime.chosenSerial('chat-1')).includes('Connected Android phone (USB)') &&
  !promptText(runtime.chosenSerial('chat-1')).includes('R5CW30ABCDE') &&
  promptText(runtime.chosenSerial('chat-2')) === '')
const diskAfterChoose = JSON.parse(readFileSync(storeFile, 'utf8'))
check('per-chat consent is not persisted to disk', diskAfterChoose.chosen === undefined && diskAfterChoose.chosenByChat === undefined && !JSON.stringify(diskAfterChoose).includes('R5CW30ABCDE'), diskAfterChoose)

const callsBeforeSubagent = calls.length
const subagentExec = { agent: { session: { id: 'chat-1', header: { origin: 'subagent' } } }, name: 'android_status', callId: 'sub-1', signal }
const subagentStatus = await tools.get('android_status').execute({}, subagentExec)
check('a DSH subagent is refused explicitly even with the exact same session id',
  subagentStatus.ok === false && /cannot be identified/.test(subagentStatus.text) && calls.length === callsBeforeSubagent, { subagentStatus, added: calls.slice(callsBeforeSubagent) })

const beforeCalls = calls.length
const chat2Status = await tools.get('android_status').execute({}, exec2)
check('another chat is refused and cannot start an ADB list/read on the reserved phone',
  chat2Status.ok === false && /No Android phone is selected/.test(chat2Status.text) && calls.length === beforeCalls, { chat2Status, added: calls.slice(beforeCalls) })

const reservedCode = await refusal(() => runtime.choose('chat-2', 'R5CW30ABCDE'))
check('another chat cannot force-take a phone selected by another chat', reservedCode === 'device_reserved' && runtime.chosenSerial('chat-1') === 'R5CW30ABCDE' && runtime.chosenSerial('chat-2') === null, reservedCode)

const statusRes = await tools.get('android_status').execute({}, exec)
check('android_status reports model, version, battery and filtered apps without the serial',
  statusRes.ok === true && /Pixel 8/.test(statusRes.text) && /Android 15/.test(statusRes.text) && /84%/.test(statusRes.text) && !/R5CW30ABCDE/.test(statusRes.text), statusRes)
const listed = await tools.get('android_status').execute({ list_apps: true, filter: 'demo' }, exec)
check('android_status lists only matching installed apps', listed.ok === true && /com.demo.app/.test(listed.text) && !/com.other.tool/.test(listed.text), listed)

approvalOutcome = 'rejected'
const deniedInstall = await tools.get('android_install').execute({ apk_path: 'build/app-debug.apk' }, exec)
check('install asks for approval and stops when refused', deniedInstall.ok === false && approvalRequests.length >= 1 && /refused/.test(deniedInstall.text))
const installActionsBefore = calls.length
approvalOutcome = 'allowed-once'
const inst = await tools.get('android_install').execute({ apk_path: 'build/app-debug.apk' }, exec)
const installCall = calls.slice(installActionsBefore).find((a) => a[2] === 'install')
check('install succeeds after approval, bumps installs and does not print the serial',
  inst.ok === true && /Installed build\/app-debug.apk/.test(inst.text) && !/R5CW30ABCDE/.test(inst.text) && store.get().counters.installs === 1 && installCall !== undefined, inst)

const appRes = await tools.get('android_app').execute({ action: 'launch', package: 'com.demo.app' }, exec)
check('android_app launches the package', appRes.ok === true && /Launched/.test(appRes.text), appRes)

const screenRes = await tools.get('android_screen').execute({}, exec)
check('android_screen saves PNG under phone/ and returns numbered UI controls', screenRes.ok === true && /phone\/screen-/.test(screenRes.text) && /#1/.test(screenRes.text) && !/R5CW30ABCDE/.test(screenRes.text), screenRes)

const choiceCalls = calls.length
const tapped = await tools.get('android_interact').execute({ action: 'tap', element: 1 }, exec)
check('android_interact taps element #1 at its computed center (540, 1280)', tapped.ok === true && /540, 1280/.test(tapped.text) && calls.some((c) => c.join(' ') === '-s R5CW30ABCDE shell input tap 540 1280'), tapped)

const typed = await tools.get('android_interact').execute({ action: 'type', text: 'test user', submit: true }, exec)
check('android_interact types escaped text and presses enter', typed.ok === true && calls.some((c) => c.join(' ') === '-s R5CW30ABCDE shell input text test%suser') && calls.some((c) => c.join(' ') === '-s R5CW30ABCDE shell input keyevent KEYCODE_ENTER'), typed)

const logsRes = await tools.get('android_logs').execute({ package: 'com.demo.app', level: 'E' }, exec)
check('android_logs filters by package PID and returns crash trace', logsRes.ok === true && /pid 4242/.test(logsRes.text) && /FATAL EXCEPTION/.test(logsRes.text), logsRes)

approvalOutcome = 'rejected'
const deniedShell = await tools.get('android_shell').execute({ command: 'getprop ro.product.model' }, exec)
check('android_shell is approval-gated by default', deniedShell.ok === false && /refused/.test(deniedShell.text))

console.log('per-chat UI cache, revocation and post-approval checks')
// A second device belongs to chat-2; chat-1's numbered controls must not be usable there.
await runtime.choose('chat-2', 'USB-CHAT2')
const chat2Tap = await tools.get('android_interact').execute({ action: 'tap', element: 1 }, exec2)
check('lastUi elements are isolated per chat even on another device', chat2Tap.ok === false && /Element #1 not found/.test(chat2Tap.text), chat2Tap)
await tools.get('android_screen').execute({}, exec2)
const chat2TapAgain = await tools.get('android_interact').execute({ action: 'tap', element: 1 }, exec2)
check('each chat taps with its own numbered controls', chat2TapAgain.ok === true && calls.some((c) => c.join(' ') === '-s USB-CHAT2 shell input tap 540 1280'), chat2TapAgain)

// Offline/unplugged revokes, and replugging never inherits the old selection.
devices.splice(0, devices.length)
const revokedUnplug = await refusal(() => runtime.requireChosen('chat-1'))
check('unplugging revokes the selection without leaking the serial', revokedUnplug === 'device_not_found' && runtime.chosenSerial('chat-1') === null && runtime.chosenSerial('chat-2') === null, revokedUnplug)
devices.push({ serial: 'R5CW30ABCDE', state: 'device', model: 'Pixel_8', transportId: '1' })
const replug = await refusal(() => runtime.requireChosen('chat-1'))
check('replugging does not restore access without an explicit new selection', replug === 'no_device_chosen', replug)
const oldUiTap = await tools.get('android_interact').execute({ action: 'tap', element: 1 }, exec)
check('revocation also drops the chat UI cache and tool refuses', oldUiTap.ok === false && /No Android phone is selected/.test(oldUiTap.text), oldUiTap)

await runtime.choose('chat-1', 'R5CW30ABCDE')
devices[0].state = 'offline'
const revokedOffline = await refusal(() => runtime.requireChosen('chat-1'))
check('offline revokes the selection too', revokedOffline === 'device_offline' && runtime.chosenSerial('chat-1') === null, revokedOffline)
devices[0].state = 'unauthorized'
if (!devices.some((d) => d.serial === 'USB-CHAT2')) devices.push({ serial: 'USB-CHAT2', state: 'device', model: 'Pixel_9', transportId: '2' })
await runtime.choose('chat-2', 'USB-CHAT2')
const chooseUnauthorized = await refusal(() => runtime.choose('chat-2', 'R5CW30ABCDE'))
check('an unauthorized phone cannot be chosen', chooseUnauthorized === 'device_unauthorized', chooseUnauthorized)
devices[0].state = 'device'

await runtime.choose('chat-1', 'R5CW30ABCDE')
devices[0].transportId = '9'
const transportChanged = await refusal(() => runtime.requireChosen('chat-1'))
check('a replugged serial with a new ADB transport_id revokes the old selection', transportChanged === 'device_not_found' && runtime.chosenSerial('chat-1') === null, transportChanged)
devices[0].transportId = '1'

// Approval starts, the phone goes offline and comes back/re-chosen during the wait: the lease version refuses.
await runtime.choose('chat-1', 'R5CW30ABCDE')
const shellCallsBefore = calls.length
approvalOutcome = 'allowed-once'
approvalHook = async () => {
  devices[0].state = 'offline'
  await refusal(() => runtime.requireChosen('chat-1'))
  devices[0].state = 'device'
  await runtime.choose('chat-1', 'R5CW30ABCDE')
}
const staleApproval = await tools.get('android_shell').execute({ command: 'getprop ro.product.model' }, exec)
approvalHook = null
check('an Off->On/re-selection during approval cannot reuse the old authorization lease',
  staleApproval.ok === false && /changed|No Android phone/.test(staleApproval.text) && calls.slice(shellCallsBefore).every((a) => !(a[0] === '-s' && a[1] === 'R5CW30ABCDE' && a[2] === 'shell' && a[3] === 'getprop' && a[4] === 'ro.product.model')), staleApproval)

// Approval service unavailable fails closed.
const noApprovalRuntime = createRuntime({ store: createStore(join(work, 'state', 'no-approval.json')), adb, approval: () => null })
const noApproval = await refusal(() => noApprovalRuntime.requireChosen('chat-1'))
check('a runtime without a selected phone still refuses before approval', noApproval === 'no_device_chosen', noApproval)
await noApprovalRuntime.choose('chat-1', 'R5CW30ABCDE')
approvalOutcome = 'allowed-once'
const noApprovalShell = await createTools({ runtime: noApprovalRuntime, folderOf: async () => work, textResult: (t) => [{ type: 'text', text: t }] }).find((t) => t.name === 'android_shell').execute({ command: 'getprop' }, exec)
check('requiring approval with no approval service fails closed', noApprovalShell.ok === false && /Approval could not be confirmed/.test(noApprovalShell.text), noApprovalShell)

// A clean tool call after the re-selection still works.
const cleanShell = await tools.get('android_shell').execute({ command: 'getprop ro.product.model' }, exec)
check('a fresh explicit selection works after approval checks', cleanShell.ok === true && /Pixel 8/.test(cleanShell.text) && !/R5CW30ABCDE/.test(cleanShell.text), cleanShell)

rmSync(work, { recursive: true, force: true })
rmSync(outside, { recursive: true, force: true })
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
