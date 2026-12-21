// Unit tests for adb.mjs, store.mjs, runtime.mjs, and tools.mjs using an in-memory fake ADB runner.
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
check('parses USB, TCP and emulator devices with state and model', devs.length === 3 && devs[0].serial === 'R5CW30ABCDE' && devs[0].model === 'SM S911B' && devs[0].connection === 'usb' && devs[1].state === 'unauthorized' && devs[1].connection === 'tcp' && devs[2].connection === 'emulator', devs)
check('parses PNG dimensions and rejects non-PNG buffers', parsePngDimensions(FAKE_PNG)?.width === 1080 && parsePngDimensions(FAKE_PNG)?.height === 2400 && parsePngDimensions(Buffer.from('not a png')) === null)

const ui = parseUiXml(FAKE_XML)
check('parses UI XML, decodes entities, computes center, masks passwords', ui.length === 2 && ui[0].text === 'Sign in & continue' && ui[0].resourceId === 'btn_login' && ui[0].cx === 540 && ui[0].cy === 1280 && ui[1].text === '(password)' && ui[1].editable === true, ui)

const controls = parseUiXml(`<hierarchy>
  <node class="android.widget.Button" focused="true" clickable="true" bounds="[0,0][40,40]" />
  <node class="android.view.View" focused="true" scrollable="true" bounds="[0,40][40,80]" />
  <node class="android.widget.EditText" focused="false" bounds="[0,80][40,120]" />
  <node class="android.widget.AutoCompleteTextView" bounds="[0,120][40,160]" />
  <node class="custom.Editor" editable="true" bounds="[0,160][40,200]" />
  <node class="android.widget.EditText" editable="false" text="Read only" bounds="[0,200][40,240]" />
</hierarchy>`)
check('focus does not imply input; explicit editability wins over class hints',
  controls.map(c => c.editable).join(',') === 'false,false,true,true,true,false', controls)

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

console.log('end-to-end tool loop with fake ADB')
const calls = []
const fakeExecFile = async (bin, args) => {
  calls.push(args)
  const joined = args.join(' ')
  if (args[0] === 'version') return { stdout: 'Android Debug Bridge version 1.0.41\n', stderr: '' }
  if (args[0] === 'devices') return { stdout: 'List of devices attached\nR5CW30ABCDE device model:Pixel_8 transport_id:1\n', stderr: '' }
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

const storeFile = join(work, 'state', 'phone-usb.json')
const store = createStore(storeFile)
const adb = createAdb({ getBinary: () => '/fake/adb', execFileImpl: fakeExecFile })
const approvalRequests = []
let approvalOutcome = 'allowed-once'
const runtime = createRuntime({
  store,
  adb,
  approval: () => ({ request: async (req) => { approvalRequests.push(req); return approvalOutcome } }),
})
const tools = new Map(createTools({ runtime, folderOf: async () => work, textResult: (t) => [{ type: 'text', text: t }] }).map((t) => [t.name, t]))
const exec = { agent: { id: 'chat-1' }, callId: 'c1', signal: new AbortController().signal }

const beforeChoose = await tools.get('android_status').execute({}, exec)
check('before a phone is chosen, prompt is empty and tools refuse cleanly', promptText(runtime.chosenSerial()) === '' && beforeChoose.ok === false && /No Android phone is selected/.test(beforeChoose.text))

await runtime.choose('R5CW30ABCDE')
check('choosing a phone activates the prompt section and persists to disk', /R5CW30ABCDE/.test(promptText(runtime.chosenSerial())) && JSON.parse(readFileSync(storeFile, 'utf8')).chosen === 'R5CW30ABCDE')

const st = await tools.get('android_status').execute({ list_apps: true, filter: 'demo' }, exec)
check('android_status reports model, version, battery, and filtered apps', st.ok === true && /Google Pixel 8/.test(st.text) && /Android 15/.test(st.text) && /84%/.test(st.text) && /com\.demo\.app/.test(st.text) && !/com\.other\.tool/.test(st.text), st)

approvalOutcome = 'rejected'
const deniedInstall = await tools.get('android_install').execute({ apk_path: 'build/app-debug.apk' }, exec)
check('install asks for approval and stops when refused', deniedInstall.ok === false && /refused/.test(deniedInstall.text) && approvalRequests.length === 1, deniedInstall)

approvalOutcome = 'allowed-once'
const okInstall = await tools.get('android_install').execute({ apk_path: 'build/app-debug.apk' }, exec)
check('install succeeds after approval and bumps install counter', okInstall.ok === true && /Installed build\/app-debug\.apk/.test(okInstall.text) && store.get().counters.installs === 1, okInstall)

const launched = await tools.get('android_app').execute({ action: 'launch', package: 'com.demo.app' }, exec)
check('android_app launches the package', launched.ok === true && /Launched com\.demo\.app/.test(launched.text), launched)

const scr = await tools.get('android_screen').execute({ mode: 'both' }, exec)
const savedMatch = /phone\/screen-[^ )]+\.png/.exec(scr.text)
check('android_screen saves PNG under phone/ and returns numbered UI controls', scr.ok === true && savedMatch !== null && existsSync(join(work, savedMatch[0])) && /#1 \[Button clickable\] "Sign in & continue" id=btn_login @\(540,1280\)/.test(scr.text), scr)

const tapped = await tools.get('android_interact').execute({ action: 'tap', element: 1 }, exec)
check('android_interact taps element #1 at its computed center (540, 1280)', tapped.ok === true && /540, 1280/.test(tapped.text) && calls.some((c) => c.join(' ') === '-s R5CW30ABCDE shell input tap 540 1280'), tapped)

const typed = await tools.get('android_interact').execute({ action: 'type', text: 'test user', submit: true }, exec)
check('android_interact types escaped text and presses enter', typed.ok === true && calls.some((c) => c.join(' ') === '-s R5CW30ABCDE shell input text test%suser') && calls.some((c) => c.join(' ') === '-s R5CW30ABCDE shell input keyevent KEYCODE_ENTER'), typed)

const logsRes = await tools.get('android_logs').execute({ package: 'com.demo.app', level: 'E' }, exec)
check('android_logs filters by package PID and returns crash trace', logsRes.ok === true && /pid 4242/.test(logsRes.text) && /FATAL EXCEPTION/.test(logsRes.text), logsRes)

approvalOutcome = 'rejected'
const deniedShell = await tools.get('android_shell').execute({ command: 'getprop' }, exec)
check('android_shell is approval-gated by default', deniedShell.ok === false && /refused/.test(deniedShell.text))

rmSync(work, { recursive: true, force: true })
rmSync(outside, { recursive: true, force: true })
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
