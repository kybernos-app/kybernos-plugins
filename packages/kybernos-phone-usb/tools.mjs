// Agent-facing side of kybernos-phone-usb: the system prompt note (emitted only for a chat that
// selected a phone) and the seven Android USB tools. No tool takes a device serial: the per-chat
// selection in the composer pill is the explicit consent boundary, and every tool rechecks it
// after an approval settles.
import { PhoneError } from './adb.mjs'
import { chatIdOfExec } from './identity.mjs'

const SAY = {
  adb_not_found: 'ADB is not installed or not found on this computer. Ask the person to install Android Platform Tools or set the ADB path in Settings › Android USB.',
  no_device_chosen: 'No Android phone is selected. Ask the person to plug their phone in over USB and choose it in Settings › Android USB (or the Android USB pill under the message box).',
  device_not_found: 'The selected Android phone is not connected over USB right now. Ask the person to check the cable.',
  device_unauthorized: 'The Android phone has not authorized this computer yet. Ask the person to unlock the phone and tap Allow on the USB debugging prompt.',
  device_offline: 'The Android phone is offline. Ask the person to unplug and replug the USB cable.',
  bad_serial: 'Invalid device serial.',
  bad_package: 'Invalid Android package name (expected e.g. com.example.app).',
  bad_activity: 'Invalid Android activity name.',
  bad_apk: 'Invalid APK path.',
  apk_too_large: 'The APK file is larger than 512 MB.',
  bad_coords: 'Screen coordinates must be non-negative integers.',
  bad_key: 'Unsupported Android key name.',
  bad_url: 'Invalid URL or deep link.',
  bad_command: 'Invalid device shell command.',
  install_failed: 'APK installation failed on the phone.',
  uninstall_failed: 'App uninstallation failed on the phone.',
  screenshot_failed: 'Could not capture a screenshot from the phone.',
  ui_dump_failed: 'Could not read the UI hierarchy from the phone.',
  timeout: 'The phone or ADB took too long to answer.',
  cancelled: 'The operation was cancelled.',
  refused: 'The person refused this action on the phone.',
  no_folder: 'This chat has no working folder.',
  bad_request: 'The tool call arguments are incomplete or invalid.',
  no_session: 'This chat cannot be identified reliably, so no Android phone can be used here.',
  device_changed: 'The Android phone selected for this chat changed; the action was cancelled.',
}

export const explain = (e) => {
  const code = e !== null && typeof e === 'object' && typeof e.code === 'string' ? e.code : ''
  const base = SAY[code] ?? 'The Android USB tool returned an error.'
  const detail = e !== null && typeof e === 'object' && typeof e.detail === 'string' && e.detail.trim() !== '' ? e.detail.trim() : ''
  return detail !== '' && detail !== base ? base + ' Detail: ' + detail : base
}

export const promptText = (chosenSerial) => {
  if (typeof chosenSerial !== 'string' || chosenSerial === '') return ''
  return [
    '## Connected Android phone (USB)',
    'The person selected an Android phone connected over USB. You have dedicated Android tools (`android_status`, `android_install`, `android_app`, `android_screen`, `android_interact`, `android_logs`, `android_shell`) — prefer them over raw shell `adb` commands.',
    'Testing loop: build/locate the `.apk` in the workspace -> `android_install` -> `android_app` (`launch`) -> `android_screen` (captures a screenshot in `phone/` you can inspect with `read_image` AND returns numbered UI controls) -> `android_interact` (tap by element `#id` or coordinates, type, swipe, keys) -> `android_logs` to check for crashes or errors.',
    'Never invent UI coordinates blindly: call `android_screen` after transitions. If the person refuses an approval card, stop and report what was completed.',
  ].join('\n')
}

const APPROVAL_TEXT = {
  install: { en: 'Install APK "{apk}" ({kb} KB) on the selected Android phone', fr: 'Installer l’APK « {apk} » ({kb} Ko) sur le téléphone Android sélectionné' },
  uninstall: { en: 'Uninstall app "{pkg}" from the selected Android phone', fr: 'Désinstaller l’application « {pkg} » du téléphone Android sélectionné' },
  clear: { en: 'Clear all app data for "{pkg}" on the selected Android phone', fr: 'Effacer les données de l’application « {pkg} » sur le téléphone Android sélectionné' },
  tap: { en: 'Tap {target} on the selected Android phone', fr: 'Toucher {target} sur le téléphone Android sélectionné' },
  long_press: { en: 'Long-press {target} on the selected Android phone', fr: 'Appui long sur {target} sur le téléphone Android sélectionné' },
  swipe: { en: 'Swipe from ({x1},{y1}) to ({x2},{y2}) on the selected Android phone', fr: 'Glisser de ({x1},{y1}) vers ({x2},{y2}) sur le téléphone Android sélectionné' },
  type: { en: 'Type text into the selected Android phone', fr: 'Saisir du texte sur le téléphone Android sélectionné' },
  key: { en: 'Press key "{key}" on the selected Android phone', fr: 'Appuyer sur la touche « {key} » sur le téléphone Android sélectionné' },
  shell: { en: 'Run on the selected Android phone: {cmd}', fr: 'Exécuter sur le téléphone Android sélectionné : {cmd}' },
}

const approvalReason = (kind, vars) => {
  const tpl = APPROVAL_TEXT[kind]
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))
  return { en: fill(tpl.en), fr: fill(tpl.fr) }
}

const formatElement = (el) => {
  const flags = [
    el.clickable ? 'clickable' : '',
    el.editable ? 'input' : '',
    el.scrollable ? 'scrollable' : '',
    el.checkable ? (el.checked ? 'checked' : 'unchecked') : '',
    !el.enabled ? 'disabled' : '',
  ].filter(Boolean).join(',')
  const label = [
    el.text ? '"' + el.text + '"' : '',
    el.desc && el.desc !== el.text ? 'desc="' + el.desc + '"' : '',
    el.resourceId ? 'id=' + el.resourceId : '',
  ].filter(Boolean).join(' ')
  return '#' + el.id + ' [' + el.className + (flags ? ' ' + flags : '') + '] ' + (label || '(unlabelled)') + ' @(' + el.cx + ',' + el.cy + ')'
}

export const createTools = ({ runtime, folderOf, textResult }) => {
  const tool = (name, description, properties, required, run) => ({
    name,
    description,
    parameters: { type: 'object', additionalProperties: false, properties, required },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { ok: { type: 'boolean' }, text: { type: 'string' } },
        required: ['ok', 'text'],
      },
      render: (args, value) => textResult(value.text),
    },
    async execute (args, exec) {
      try {
        const text = await run(args !== null && typeof args === 'object' ? args : {}, { ...exec, name })
        return { ok: true, text }
      } catch (e) {
        if (!(e instanceof PhoneError)) console.error('[kybernos-phone-usb] ' + name + ': ' + String((e && e.message) || e))
        return { ok: false, text: explain(e) }
      }
    },
  })

  const signalOf = (exec) => (exec !== null && exec !== undefined ? exec.signal : undefined)
  const bad = (msg) => { throw new PhoneError('bad_request', msg) }
  const scopeOf = async (exec) => {
    const chatId = chatIdOfExec(exec)
    if (chatId === null) throw new PhoneError('no_session', 'This chat cannot be identified reliably, so no Android phone can be used here.')
    const signal = signalOf(exec)
    const serial = await runtime.requireChosen(chatId, signal)
    const lease = runtime.leaseOf(chatId, serial)
    return { chatId, signal, serial, lease }
  }
  const afterApproval = async (chatId, serial, signal, lease) => {
    if (signal !== undefined && signal !== null && signal.aborted) throw new PhoneError('timeout', 'The operation was cancelled.')
    return runtime.recheckLease(lease, signal)
  }

  return [
    tool(
      'android_status',
      'Checks the chosen USB Android phone (model, Android version, screen resolution, battery) and optionally lists installed user apps.',
      {
        list_apps: { type: 'boolean', description: 'When true, lists installed third-party packages on the phone.' },
        filter: { type: 'string', description: 'Optional substring filter when list_apps is true.' },
      },
      [],
      async (a, exec) => {
        const { signal, serial } = await scopeOf(exec)
        const info = await runtime.adb.deviceDetails(serial, signal)
        const lines = [
          'Android USB phone ready: ' + (info.model || 'Android phone') + '.',
          'Android ' + (info.androidVersion || '?') + (info.sdk ? ' (API ' + info.sdk + ')' : '') +
            (info.screen ? ', screen ' + info.screen.width + 'x' + info.screen.height : '') +
            (info.battery !== null ? ', battery ' + info.battery + '%' : '') + '.',
        ]
        if (a.list_apps === true) {
          const pkgs = await runtime.adb.listPackages(serial, { thirdParty: true, filter: typeof a.filter === 'string' ? a.filter : '', signal })
          lines.push(pkgs.length === 0 ? 'Installed user apps: none matched.' : 'Installed user apps (' + pkgs.length + '):\n' + pkgs.slice(0, 60).map((p) => '- ' + p).join('\n'))
        }
        return lines.join('\n')
      },
    ),

    tool(
      'android_install',
      'Installs an .apk file from the chat working folder onto the chosen Android phone, or uninstalls / clears data for a package. Approval-gated by default.',
      {
        action: { type: 'string', enum: ['install', 'uninstall', 'clear'], description: 'Default "install". Use "uninstall" to remove a package or "clear" to reset its app data.' },
        apk_path: { type: 'string', description: 'For action="install": path to the .apk inside this chat\'s working folder.' },
        package: { type: 'string', description: 'For action="uninstall" or "clear": Android package name (e.g. com.example.app).' },
        replace: { type: 'boolean', description: 'For install: replace existing app while keeping data (default true).' },
        grant_permissions: { type: 'boolean', description: 'For install: grant runtime permissions automatically (default true).' },
      },
      [],
      async (a, exec) => {
        const { chatId, signal, serial, lease } = await scopeOf(exec)
        const action = a.action || 'install'
        if (action === 'install') {
          const dir = await folderOf(exec)
          const apk = runtime.resolveWorkspaceApk(dir, a.apk_path)
          await runtime.checkApproval('install', exec, approvalReason('install', { apk: apk.relPath, kb: Math.max(1, Math.round(apk.size / 1024)), serial }))
          await afterApproval(chatId, serial, signal, lease)
          const res = await runtime.adb.installApk(serial, apk.realPath, {
            replace: a.replace !== false,
            grantPermissions: a.grant_permissions !== false,
            signal,
          })
          runtime.bump('installs')
          return 'Installed ' + apk.relPath + ' on the selected Android phone.\n' + res.output
        }
        if (action === 'uninstall') {
          if (typeof a.package !== 'string' || a.package.trim() === '') bad('Provide `package` to uninstall.')
          await runtime.checkApproval('uninstall', exec, approvalReason('uninstall', { pkg: a.package.trim(), serial }))
          await afterApproval(chatId, serial, signal, lease)
          const res = await runtime.adb.uninstallApp(serial, a.package, { signal })
          return 'Uninstalled ' + a.package.trim() + ' from the selected Android phone.\n' + res.output
        }
        if (action === 'clear') {
          if (typeof a.package !== 'string' || a.package.trim() === '') bad('Provide `package` to clear.')
          await runtime.checkApproval('uninstall', exec, approvalReason('clear', { pkg: a.package.trim(), serial }))
          await afterApproval(chatId, serial, signal, lease)
          await runtime.adb.clearAppData(serial, a.package, { signal })
          return 'Cleared app data for ' + a.package.trim() + ' on the selected Android phone.'
        }
        bad('Unknown action: ' + String(action))
      },
    ),

    tool(
      'android_app',
      'Launches an installed app, force-stops it, or opens a URL / deep link on the chosen Android phone.',
      {
        action: { type: 'string', enum: ['launch', 'stop', 'open_url'], description: 'What to do: launch an app, force-stop it, or open a URL/deep link.' },
        package: { type: 'string', description: 'Android package name for launch or stop (e.g. com.example.app).' },
        activity: { type: 'string', description: 'Optional activity class name for launch (e.g. .MainActivity).' },
        url: { type: 'string', description: 'URL or deep link for open_url.' },
      },
      ['action'],
      async (a, exec) => {
        const { signal, serial } = await scopeOf(exec)
        if (a.action === 'launch') {
          const res = await runtime.adb.launchApp(serial, a.package, { activity: a.activity || '', signal })
          runtime.bump('actions')
          return 'Launched ' + String(a.package).trim() + '.\n' + res.output
        }
        if (a.action === 'stop') {
          await runtime.adb.stopApp(serial, a.package, { signal })
          runtime.bump('actions')
          return 'Force-stopped ' + String(a.package).trim() + '.'
        }
        if (a.action === 'open_url') {
          const res = await runtime.adb.openUrl(serial, a.url, { signal })
          runtime.bump('actions')
          return 'Opened URL on phone.\n' + res.output
        }
        bad('Unknown action: ' + String(a.action))
      },
    ),

    tool(
      'android_screen',
      'Inspects the current screen of the chosen Android phone: captures a PNG screenshot into phone/ (viewable with read_image) and/or dumps the interactive UI tree with numbered controls (#1, #2, ...) for tapping.',
      {
        mode: { type: 'string', enum: ['both', 'tree', 'screenshot'], description: 'Default "both". Use "tree" for fast text-only UI inspection or "screenshot" for image only.' },
      },
      [],
      async (a, exec) => {
        const { chatId, signal, serial, lease } = await scopeOf(exec)
        const mode = a.mode || 'both'
        const parts = []
        if (mode === 'both' || mode === 'screenshot') {
          const shot = await runtime.adb.screenshot(serial, { signal })
          runtime.bump('screenshots')
          const dir = await folderOf(exec)
          if (dir !== null) {
            const saved = runtime.saveScreenshot(dir, shot.buffer)
            parts.push('Screenshot saved to ' + saved.relPath + ' (' + shot.width + 'x' + shot.height + '). Inspect visually with read_image if needed.')
          } else {
            parts.push('Screenshot captured (' + shot.width + 'x' + shot.height + '), not saved to disk because this chat has no working folder.')
          }
        }
        if (mode === 'both' || mode === 'tree') {
          const tree = await runtime.adb.uiTree(serial, { signal })
          runtime.rememberUi(chatId, serial, tree.elements)
          if (tree.elements.length === 0) {
            parts.push('UI tree: no visible or interactive elements found (screen may be off or WebView/Canvas-only).')
          } else {
            parts.push('UI controls (' + tree.elements.length + '):\n' + tree.elements.map(formatElement).join('\n'))
          }
        }
        return parts.join('\n\n')
      },
    ),

    tool(
      'android_interact',
      'Performs a touch, text entry, swipe, or hardware key press on the chosen Android phone. Can tap by element #id returned by android_screen or by explicit (x, y) pixel coordinates.',
      {
        action: { type: 'string', enum: ['tap', 'long_press', 'swipe', 'type', 'key'], description: 'Interaction type.' },
        element: { type: 'integer', description: 'For tap or long_press: element #id from the latest android_screen UI tree.' },
        x: { type: 'number', description: 'X coordinate in pixels (for tap/long_press, or start X for swipe).' },
        y: { type: 'number', description: 'Y coordinate in pixels (for tap/long_press, or start Y for swipe).' },
        x2: { type: 'number', description: 'End X coordinate in pixels (for swipe).' },
        y2: { type: 'number', description: 'End Y coordinate in pixels (for swipe).' },
        duration_ms: { type: 'number', description: 'Duration in ms for swipe (default 300) or long_press (default 700).' },
        text: { type: 'string', description: 'For action="type": ASCII text to type into the focused field.' },
        submit: { type: 'boolean', description: 'For action="type": press Enter after typing (default false).' },
        key: { type: 'string', description: 'For action="key": home, back, recents, enter, delete, tab, escape, power, volume_up, volume_down, or KEYCODE_*.' },
      },
      ['action'],
      async (a, exec) => {
        const { chatId, signal, serial, lease } = await scopeOf(exec)
        const action = a.action

        const resolveCoords = () => {
          if (Number.isInteger(a.element)) {
            const el = runtime.elementById(chatId, serial, a.element)
            if (el === null) throw new PhoneError('bad_request', 'Element #' + a.element + ' not found. Call android_screen first.')
            return { x: el.cx, y: el.cy, label: '#' + el.id + (el.text ? ' "' + el.text + '"' : el.desc ? ' "' + el.desc + '"' : '') }
          }
          return { x: a.x, y: a.y, label: '(' + a.x + ',' + a.y + ')' }
        }

        if (action === 'tap' || action === 'long_press') {
          const target = resolveCoords()
          await runtime.checkApproval('input', exec, approvalReason(action, { target: target.label, serial }))
          await afterApproval(chatId, serial, signal, lease)
          const res = action === 'tap'
            ? await runtime.adb.tap(serial, target.x, target.y, { signal })
            : await runtime.adb.longPress(serial, target.x, target.y, a.duration_ms, { signal })
          runtime.bump('actions')
          return (action === 'tap' ? 'Tapped ' : 'Long-pressed ') + target.label + ' at (' + res.x + ', ' + res.y + ').'
        }
        if (action === 'swipe') {
          await runtime.checkApproval('input', exec, approvalReason('swipe', { x1: a.x, y1: a.y, x2: a.x2, y2: a.y2, serial }))
          await afterApproval(chatId, serial, signal, lease)
          const res = await runtime.adb.swipe(serial, a.x, a.y, a.x2, a.y2, a.duration_ms, { signal })
          runtime.bump('actions')
          return 'Swiped from (' + res.x1 + ',' + res.y1 + ') to (' + res.x2 + ',' + res.y2 + ') in ' + res.durationMs + ' ms.'
        }
        if (action === 'type') {
          await runtime.checkApproval('input', exec, approvalReason('type', { serial }))
          await afterApproval(chatId, serial, signal, lease)
          const res = await runtime.adb.typeText(serial, a.text, { submit: a.submit === true, signal })
          runtime.bump('actions')
          return 'Typed ' + res.length + ' character(s)' + (res.submit ? ' and pressed Enter' : '') + '.'
        }
        if (action === 'key') {
          await runtime.checkApproval('input', exec, approvalReason('key', { key: String(a.key || ''), serial }))
          await afterApproval(chatId, serial, signal, lease)
          const res = await runtime.adb.pressKey(serial, a.key, { signal })
          runtime.bump('actions')
          return 'Pressed ' + res.keycode + '.'
        }
        bad('Unknown action: ' + String(action))
      },
    ),

    tool(
      'android_logs',
      'Reads recent Android logcat logs (warnings, errors, crash stack traces) from the chosen phone, optionally filtered to a running app package.',
      {
        package: { type: 'string', description: 'Optional Android package name to filter logs by its PID.' },
        level: { type: 'string', enum: ['V', 'D', 'I', 'W', 'E', 'F'], description: 'Minimum logcat priority (default "W").' },
        lines: { type: 'integer', description: 'Number of recent log lines to read (10 to 400, default 80).' },
        clear: { type: 'boolean', description: 'When true, clears the logcat buffer before a fresh test run.' },
      },
      [],
      async (a, exec) => {
        const { signal, serial } = await scopeOf(exec)
        const res = await runtime.adb.logs(serial, {
          packageName: typeof a.package === 'string' ? a.package : '',
          level: a.level || 'W',
          lines: a.lines ?? 80,
          clear: a.clear === true,
          signal,
        })
        if (res.cleared) return 'Cleared Android logcat buffer on the selected Android phone.'
        const head = 'logcat (*:' + res.level + (res.pid ? ', pid ' + res.pid : '') + (res.truncated ? ', truncated' : '') + '):'
        return head + '\n' + (res.text || '(no matching log lines)')
      },
    ),

    tool(
      'android_shell',
      'Runs a diagnostic command inside `adb shell` on the chosen Android phone (for example dumpsys, settings get, or pm). Approval-gated by default.',
      {
        command: { type: 'string', description: 'Command to run on the Android device via adb shell.' },
      },
      ['command'],
      async (a, exec) => {
        const { chatId, signal, serial, lease } = await scopeOf(exec)
        const cmd = typeof a.command === 'string' ? a.command.trim() : ''
        if (cmd === '') bad('Provide a shell command.')
        await runtime.checkApproval('shell', exec, approvalReason('shell', { serial, cmd: cmd.slice(0, 180) }))
        await afterApproval(chatId, serial, signal, lease)
        const res = await runtime.adb.shell(serial, cmd, { signal })
        runtime.bump('actions')
        return (res.truncated ? '(output truncated)\n' : '') + (res.output || '(no output)')
      },
    ),
  ]
}
