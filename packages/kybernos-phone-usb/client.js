// kybernos-phone-usb, client: Settings page « Android USB » (device picker, live screen control,
// quick APK install & logcat, approval toggles) and the composer pill under the chat input.
window.__ModuleLoader__.load({
  id: '@local/kybernos-phone-usb',
  factory (require) {
    try {
      const React = require('react')
      const h = React.createElement

      // French is the source, English the pair; every other language looks the French up in its dictionary, or reads English (scripts/test-no-french-literals.mjs).
      const lang = () => {
        try { return String(typeof window.__KB_LANG_RESOLVE__ === 'function' ? window.__KB_LANG_RESOLVE__() : (localStorage.getItem('kybernos.theme.lang') || (() => { try { return JSON.parse(document.getElementById('kybernos-locale').textContent).preference || null } catch (e) { return null } })() || document.documentElement.lang || 'en')) } catch (e) { return 'en' }
      }
      const kt = (fr, en) => {
        const l = lang()
        if (l === 'kybernos' || l.slice(0, 2) === 'fr') return fr
        if (l === 'en') return en
        try {
          const a = window.__KB_I18N_ACTIVE__
          if (a !== null && a !== undefined && a.dict !== null && typeof a.dict === 'object' && typeof a.dict[fr] === 'string') return a.dict[fr]
        } catch (e) { /* no dictionary: English */ }
        return en
      }
      const CHAT_RE = /^[A-Za-z0-9_.:-]{1,160}$/u
      const validChatId = (v) => typeof v === 'string' && CHAT_RE.test(v) && v !== '__proto__' && v !== 'constructor' && v !== 'prototype'

      const CSS = `
.kbau-page,.kbau-page *,.kbau-root,.kbau-root *{box-sizing:border-box}
.kbau-page{max-width:760px;font-size:14px;line-height:1.5;display:flex;flex-direction:column;gap:18px;color:var(--dsw-alias-label-primary,inherit)}
[data-slot="settings.section"]:has(.kbau-page){width:100%;max-width:none}
.kbau-head{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.kbau-head>div{flex:1;min-width:230px}
.kbau-sub{margin:2px 0 0;font-size:13px;color:var(--dsw-alias-label-secondary,inherit)}
.kbau-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 14px;border-radius:17px;border:.5px solid var(--dsw-alias-border-l3,rgba(0,0,0,.14));background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer;white-space:nowrap;transition:transform .14s cubic-bezier(.23,1,.32,1)}
.kbau-btn:active:not(:disabled){transform:scale(.97)}
.kbau-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.kbau-btn:disabled{cursor:not-allowed;opacity:.4}
.kbau-btn[data-primary="true"]{border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,currentColor));color:var(--dsw-alias-label-primary-foreground,#fff)}
.kbau-btn[data-small="true"]{height:28px;padding:0 11px;font-size:12px;border-radius:14px}
.kbau-btn:focus-visible,.kbau-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary-new-colorprimary-new-color,#4176e6);outline-offset:2px}
.kbau-card{border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:14px;background:var(--dsw-alias-bg-layer-1,transparent);padding:14px 16px;display:flex;flex-direction:column;gap:12px}
.kbau-card h3{margin:0;font-size:14px;font-weight:600}
.kbau-list{display:flex;flex-direction:column;gap:10px}
.kbau-row{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.kbau-tile{flex:none;width:38px;height:38px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.08));color:var(--dsw-alias-label-secondary,inherit)}
.kbau-who{flex:1;min-width:190px;display:flex;flex-direction:column;gap:2px}
.kbau-name{font-weight:600;font-size:15px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbau-meta{font-size:12px;color:var(--dsw-alias-label-secondary,inherit);overflow-wrap:anywhere}
.kbau-badge{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:var(--dsw-alias-interactive-bg-active,rgba(127,127,127,.14))}
.kbau-badge[data-state="device"]{color:var(--dsw-alias-state-success-primary,#16a34a)}
.kbau-badge[data-state="unauthorized"],.kbau-badge[data-state="offline"]{color:var(--dsw-alias-state-error-primary,#dc2626)}
.kbau-empty{border:1px dashed var(--dsw-alias-border-l2,rgba(0,0,0,.14));border-radius:16px;padding:22px;display:grid;gap:8px;justify-items:start}
.kbau-empty h3{margin:0;font-size:15px}
.kbau-empty p{margin:0;color:var(--dsw-alias-label-secondary,inherit);font-size:13px;max-width:60ch}
.kbau-note{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary,inherit)}
.kbau-says{margin:0;font-size:13px;color:var(--dsw-alias-label-secondary,inherit);overflow-wrap:anywhere}
.kbau-says[data-tone="ok"]{color:var(--dsw-alias-state-success-primary,#16a34a)}
.kbau-says[data-tone="bad"],.kbau-error{color:var(--dsw-alias-state-error-primary,#dc2626)}
.kbau-error{margin:0;font-size:13px;overflow-wrap:anywhere}
.kbau-split{display:grid;grid-template-columns:minmax(220px,280px) minmax(0,1fr);gap:16px;align-items:start}
.kbau-screen-box{display:flex;flex-direction:column;gap:8px;align-items:center}
.kbau-screen-wrap{width:100%;aspect-ratio:9/19;max-height:460px;border-radius:16px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.15));background:var(--dsw-alias-bg-layer-2,#0c0d10);display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative}
.kbau-screen-img{max-width:100%;max-height:100%;object-fit:contain;cursor:crosshair;display:block;user-select:none}
.kbau-keys{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
.kbau-controls{display:flex;flex-direction:column;gap:12px;min-width:0}
.kbau-inline{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.kbau-input{flex:1;min-width:160px;height:34px;padding:0 11px;border:.5px solid var(--dsw-alias-border-l4,rgba(0,0,0,.2));border-radius:10px;background:var(--dsw-alias-bg-layer-1,transparent);color:inherit;font:inherit;font-size:13px}
.kbau-logs{margin:0;padding:10px 12px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.06));font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;line-height:1.45;max-height:220px;overflow:auto;white-space:pre-wrap;word-break:break-word}
.kbau-checks{display:grid;gap:8px}
.kbau-check{display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer}
.kbau-wait{display:inline-block;flex:none;width:12px;height:12px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:kbau-spin .7s linear infinite}
@keyframes kbau-spin{to{transform:rotate(360deg)}}
.kbau-root{position:relative;display:inline-flex;min-width:0}
.kbau-pick{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 9px;border:1px solid transparent;border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#8a8a93);font:inherit;font-size:12px;cursor:pointer;max-width:200px;white-space:nowrap}
.kbau-pick>span:nth-child(2){overflow:hidden;text-overflow:ellipsis}
.kbau-pick:hover{border-color:var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.14));color:var(--dsw-alias-label-primary,inherit)}
.kbau-pick[data-on="true"]{border-color:var(--dsw-alias-brand-primary,#6a4fd8);color:var(--dsw-alias-label-primary,inherit)}
.kbau-spot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.8}
.kbau-pick[data-on="true"]>.kbau-spot{background:var(--dsw-alias-state-success-primary,#22c55e);opacity:1}
.kbau-menu{position:absolute;bottom:calc(100% + 6px);inset-inline-start:0;z-index:62;min-width:230px;max-width:min(320px,86vw);padding:6px;border-radius:12px;background:var(--dsw-alias-bg-layer-2,#191920);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));color:var(--dsw-alias-label-primary,inherit);line-height:1.4;display:flex;flex-direction:column;gap:2px;max-height:min(420px,60vh);overflow-y:auto}
.kbau-opt{display:block;width:100%;padding:7px 9px;border:none;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:12.5px;text-align:start;cursor:pointer}
.kbau-opt:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}
.kbau-opt[aria-checked="true"]{background:var(--dsw-alias-interactive-bg-active,rgba(127,127,127,.22))}
.kbau-opt:disabled{opacity:.45;cursor:default}
.kbau-opt b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis}
.kbau-opt span{display:block;font-size:11px;color:var(--dsw-alias-label-secondary,#8a8a93)}
@media (max-width:640px){.kbau-split{grid-template-columns:1fr}.kbau-input{font-size:16px}}
@media (prefers-reduced-motion:reduce){.kbau-wait{animation-duration:2.4s}.kbau-btn{transition:none}.kbau-btn:active:not(:disabled){transform:none}}
`

      const ERR = {
        adb_not_found: ['ADB est introuvable sur cet ordinateur.', 'ADB was not found on this computer.'],
        no_session: ['Ce chat ne peut pas être identifié de façon fiable.', 'This chat cannot be identified reliably.'],
        no_device_chosen: ['Aucun téléphone n’est sélectionné dans ce chat.', 'No phone is selected in this chat.'],
        device_changed: ['Le téléphone sélectionné pour ce chat a changé.', 'The phone selected for this chat changed.'],
        device_reserved: ['Ce téléphone est déjà sélectionné dans un autre chat. Déconnecte-le là-bas d’abord.', 'This phone is already selected in another chat. Disconnect it there first.'],
        device_not_found: ['Ce téléphone n’est plus branché en USB.', 'This phone is no longer connected over USB.'],
        device_unauthorized: ['Déverrouille le téléphone et accepte la fenêtre de débogage USB.', 'Unlock the phone and accept the USB debugging prompt.'],
        device_offline: ['Le téléphone est hors ligne : rebranche le câble USB.', 'The phone is offline: reconnect the USB cable.'],
        bad_apk: ['Chemin vers un fichier .apk invalide ou introuvable.', 'Invalid or missing .apk file path.'],
        apk_too_large: ['Le fichier APK dépasse 512 Mo.', 'The APK file exceeds 512 MB.'],
        bad_package: ['Nom de paquet Android invalide (ex. com.exemple.app).', 'Invalid Android package name (e.g. com.example.app).'],
        install_failed: ['L’installation de l’APK a échoué.', 'APK installation failed.'],
        uninstall_failed: ['La désinstallation a échoué.', 'Uninstallation failed.'],
        screenshot_failed: ['Impossible de capturer l’écran du téléphone.', 'Could not capture the phone screen.'],
        timeout: ['Le téléphone a mis trop de temps à répondre.', 'The phone took too long to answer.'],
        refused_on_phone: ['À faire depuis l’ordinateur, pas depuis le téléphone.', 'Do this from the computer, not from the phone.'],
      }
      const say = (r) => {
        const e = ERR[r && r.error]
        const text = e === undefined ? kt('Une erreur est survenue.', 'Something went wrong.') : kt(e[0], e[1])
        return r && typeof r.detail === 'string' && r.detail !== '' ? text + ' (' + r.detail + ')' : text
      }

      const stateLabel = (state) => {
        if (state === 'device') return kt('Prêt', 'Ready')
        if (state === 'unauthorized') return kt('À autoriser sur le téléphone', 'Authorize on phone')
        if (state === 'offline') return kt('Hors ligne', 'Offline')
        return String(state || '')
      }

      const PhoneIcon = () => h('span', { className: 'kbau-tile', 'aria-hidden': 'true' },
        h('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
          h('rect', { x: 6, y: 2.5, width: 12, height: 19, rx: 2.5 }),
          h('path', { d: 'M10.5 18.5h3M12 7v5M10 10l2-2 2 2' })))

      const Wait = () => h('span', { className: 'kbau-wait', 'aria-hidden': 'true' })

      const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
      const subFallback = (text) => {
        try { return typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? null : h('p', { className: 'kbau-sub' }, text) } catch (e) { return h('p', { className: 'kbau-sub' }, text) }
      }

      const LEAD = () => kt('Branche un téléphone Android en USB pour installer un APK, piloter l’écran et tester tes applications.', 'Plug in an Android phone over USB to install an APK, control the screen and test your apps.')

      const DeviceRow = ({ d, chosen, busy, act, canChoose }) => {
        const active = chosen === d.serial
        const ready = d.state === 'device'
        const meta = [
          d.serial,
          d.androidVersion ? 'Android ' + d.androidVersion + (d.sdk ? ' (API ' + d.sdk + ')' : '') : '',
          d.screen ? d.screen.width + '×' + d.screen.height : '',
          d.battery !== null && d.battery !== undefined ? d.battery + '%' : '',
        ].filter(Boolean).join(' · ')
        return h('div', { className: 'kbau-card', 'data-kb': 'phone-usb-device' },
          h('div', { className: 'kbau-row' },
            h(PhoneIcon),
            h('div', { className: 'kbau-who' },
              h('div', { className: 'kbau-name' },
                h('span', null, d.model || d.serial),
                h('span', { className: 'kbau-badge', 'data-state': d.state }, stateLabel(d.state)),
                active ? h('span', { className: 'kbau-badge', 'data-state': 'device' }, kt('Actif dans ce chat', 'Active in this chat')) : null),
              h('span', { className: 'kbau-meta' }, meta)),
            canChoose === true
              ? (active
                  ? h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-disconnect', disabled: busy, onClick: () => act.choose(null) }, kt('Déconnecter', 'Disconnect'))
                  : h('button', { type: 'button', className: 'kbau-btn', 'data-primary': 'true', 'data-small': 'true', 'data-kb': 'phone-usb-choose', disabled: busy || !ready, onClick: () => act.choose(d.serial) }, kt('Utiliser dans ce chat', 'Use in this chat')))
              : null))
      }

      const View = ({ data, ui, act, scoped = true }) => {
        const inChat = scoped !== false
        const activeDevice = inChat && data && data.chosen ? data.devices.find((d) => d.serial === data.chosen && d.state === 'device') || null : null
        return h('div', { className: 'kbau-page', 'data-kb': 'phone-usb-page' },
          h('div', { className: 'kbau-head' },
            h('div', null, pageHead({ id: 'kybernos-phone-usb', title: kt('Android USB', 'Android USB'), lead: LEAD(), className: 'kbau-title' }), subFallback(LEAD())),
            h('button', { type: 'button', className: 'kbau-btn', 'data-kb': 'phone-usb-refresh', disabled: ui.busy, onClick: act.refresh }, ui.busy ? h(Wait) : null, kt('Actualiser', 'Refresh'))),

          data === null
            ? (ui.failed !== null
                ? h('p', { className: 'kbau-error', role: 'alert' }, ui.failed)
                : h('p', { className: 'kbau-note', 'aria-busy': 'true' }, h(Wait), ' ', kt('Détection…', 'Detecting…')))
            : h(React.Fragment, null,
                !data.adb.available
                  ? h('div', { className: 'kbau-empty', 'data-kb': 'phone-usb-no-adb' },
                      h('h3', null, kt('ADB non détecté', 'ADB not found')),
                      h('p', null, kt('Installe Android Platform Tools (sur Mac : brew install android-platform-tools) ou indique le chemin d’adb ci-dessous.', 'Install Android Platform Tools (on macOS: brew install android-platform-tools) or enter the path to adb below.')))
                  : data.devices.length === 0
                    ? h('div', { className: 'kbau-empty', 'data-kb': 'phone-usb-empty' },
                        h('h3', null, kt('Aucun téléphone Android branché', 'No Android phone connected')),
                        h('p', null, kt('Active le débogage USB dans les options développeur de ton téléphone, branche le câble USB puis clique sur Actualiser.', 'Enable USB debugging in your phone’s Developer options, plug in the USB cable and click Refresh.')),
                        h('p', { className: 'kbau-note' }, data.adb.version))
                    : h('div', { className: 'kbau-list' }, data.devices.map((d) => h(DeviceRow, { key: d.serial, d, chosen: data.chosen, busy: ui.busy, act, canChoose: inChat }))),

                !inChat
                  ? h('p', { className: 'kbau-note', 'data-kb': 'phone-usb-chat-scope' }, kt('La sélection se fait dans le menu Android USB sous la zone de message d’un chat. Chaque chat garde son propre téléphone.', 'Select the phone from the Android USB menu under a chat message box. Each chat keeps its own phone.'))
                  : null,

                ui.note ? h('p', { className: 'kbau-says', 'data-tone': ui.note.tone, role: ui.note.tone === 'bad' ? 'alert' : 'status', 'data-kb': 'phone-usb-says' }, ui.note.text) : null,

                activeDevice !== null
                  ? h('div', { className: 'kbau-card', 'data-kb': 'phone-usb-control' },
                      h('h3', null, kt('Contrôle direct et test rapide', 'Direct control and quick test')),
                      h('div', { className: 'kbau-split' },
                        h('div', { className: 'kbau-screen-box' },
                          h('div', { className: 'kbau-screen-wrap' },
                            ui.screen
                              ? h('img', {
                                  className: 'kbau-screen-img',
                                  'data-kb': 'phone-usb-screen',
                                  src: ui.screen.image,
                                  alt: kt('Écran du téléphone Android', 'Android phone screen'),
                                  title: kt('Clique sur l’image pour toucher l’écran du téléphone', 'Click the image to tap the phone screen'),
                                  onClick: (e) => {
                                    const rect = e.currentTarget.getBoundingClientRect()
                                    if (rect.width <= 0 || rect.height <= 0) return
                                    const x = Math.round(((e.clientX - rect.left) / rect.width) * ui.screen.width)
                                    const y = Math.round(((e.clientY - rect.top) / rect.height) * ui.screen.height)
                                    act.tap(x, y)
                                  },
                                })
                              : h('p', { className: 'kbau-note' }, kt('Clique sur Capturer pour afficher l’écran.', 'Click Capture to view the screen.'))),
                          h('div', { className: 'kbau-keys' },
                            h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-shot', disabled: ui.busy, onClick: act.screenshot }, kt('Capturer', 'Capture')),
                            h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-key-back', disabled: ui.busy, onClick: () => act.key('back') }, kt('Retour', 'Back')),
                            h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-key-home', disabled: ui.busy, onClick: () => act.key('home') }, kt('Accueil', 'Home')),
                            h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-key-recents', disabled: ui.busy, onClick: () => act.key('recents') }, kt('Récents', 'Recents')),
                            h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-key-power', disabled: ui.busy, onClick: () => act.key('power') }, kt('Écran', 'Power')))),
                        h('div', { className: 'kbau-controls' },
                          h('div', { className: 'kbau-inline' },
                            h('input', { className: 'kbau-input', 'data-kb': 'phone-usb-type-input', placeholder: kt('Texte à taper sur le téléphone…', 'Text to type on the phone…'), value: ui.typeText, onChange: (e) => act.setField('typeText', e.target.value) }),
                            h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-type-go', disabled: ui.busy || ui.typeText === '', onClick: act.type }, kt('Envoyer', 'Type'))),
                          h('div', { className: 'kbau-inline' },
                            h('input', { className: 'kbau-input', 'data-kb': 'phone-usb-apk-input', placeholder: kt('Chemin local du fichier .apk…', 'Local path to .apk file…'), value: ui.apkPath, onChange: (e) => act.setField('apkPath', e.target.value) }),
                            h('button', { type: 'button', className: 'kbau-btn', 'data-primary': 'true', 'data-small': 'true', 'data-kb': 'phone-usb-install-go', disabled: ui.busy || ui.apkPath.trim() === '', onClick: act.install }, kt('Installer APK', 'Install APK'))),
                          h('div', { className: 'kbau-inline' },
                            h('input', { className: 'kbau-input', 'data-kb': 'phone-usb-pkg-input', placeholder: kt('Paquet Android (ex. com.exemple.app)', 'Android package (e.g. com.example.app)'), value: ui.pkg, onChange: (e) => act.setField('pkg', e.target.value) }),
                            h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-launch', disabled: ui.busy || ui.pkg.trim() === '', onClick: act.launch }, kt('Lancer', 'Launch')),
                            h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-stop', disabled: ui.busy || ui.pkg.trim() === '', onClick: act.stop }, kt('Arrêter', 'Stop')),
                            h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-logs', disabled: ui.busy, onClick: act.logs }, kt('Journaux', 'Logs'))),
                          ui.logs !== null ? h('pre', { className: 'kbau-logs', 'data-kb': 'phone-usb-logs-out' }, ui.logs || kt('(aucune ligne)', '(no log lines)')) : null)))
                  : null,

                h('div', { className: 'kbau-card', 'data-kb': 'phone-usb-settings' },
                  h('h3', null, kt('Validations et chemin ADB', 'Approvals and ADB path')),
                  h('div', { className: 'kbau-checks' },
                    h('label', { className: 'kbau-check' },
                      h('input', { type: 'checkbox', checked: data.config.requireApproval.install, onChange: (e) => act.toggleApproval('install', e.target.checked) }),
                      kt('Demander ma validation avant d’installer un APK', 'Ask my approval before installing an APK')),
                    h('label', { className: 'kbau-check' },
                      h('input', { type: 'checkbox', checked: data.config.requireApproval.uninstall, onChange: (e) => act.toggleApproval('uninstall', e.target.checked) }),
                      kt('Demander ma validation avant de désinstaller ou effacer une app', 'Ask my approval before uninstalling or clearing an app')),
                    h('label', { className: 'kbau-check' },
                      h('input', { type: 'checkbox', checked: data.config.requireApproval.shell, onChange: (e) => act.toggleApproval('shell', e.target.checked) }),
                      kt('Demander ma validation avant une commande shell sur le téléphone', 'Ask my approval before running a device shell command')),
                    h('label', { className: 'kbau-check' },
                      h('input', { type: 'checkbox', checked: data.config.requireApproval.input, onChange: (e) => act.toggleApproval('input', e.target.checked) }),
                      kt('Demander ma validation avant chaque clic ou saisie sur l’écran', 'Ask my approval before every screen tap or text input'))),
                  h('div', { className: 'kbau-inline' },
                    h('input', { className: 'kbau-input', 'data-kb': 'phone-usb-adb-input', placeholder: kt('Chemin adb personnalisé (laisser vide = auto)', 'Custom adb path (leave blank = auto)'), value: ui.adbPath, onChange: (e) => act.setField('adbPath', e.target.value) }),
                    h('button', { type: 'button', className: 'kbau-btn', 'data-small': 'true', 'data-kb': 'phone-usb-adb-save', disabled: ui.busy, onClick: act.saveAdbPath }, kt('Enregistrer', 'Save'))))))
      }

      const call = async (path, body) => {
        try {
          const r = await fetch(path, {
            method: body === undefined ? 'GET' : 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: body === undefined ? undefined : { 'content-type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
          })
          const j = await r.json()
          return j !== null && typeof j === 'object' ? j : { ok: false, error: 'internal' }
        } catch { return { ok: false, error: 'internal' } }
      }
      const api = (name, body, sessionId) => {
        const sid = validChatId(sessionId) ? sessionId : null
        if (name === 'status' && body === undefined) {
          return call('/kybernos-phone-usb/status' + (sid === null ? '' : '?sessionId=' + encodeURIComponent(sid)))
        }
        const payload = Object.assign({}, body)
        if (sid !== null) payload.sessionId = sid
        return call('/kybernos-phone-usb/' + name, payload)
      }
      const CHANGED = 'kybernos-phone-usb:changed'
      const tell = (name) => { try { window.dispatchEvent(new Event(name)) } catch { /* no window */ } }

      const Page = (props) => {
        const sessionId = validChatId(props && props.sessionId) ? props.sessionId : null
        const scoped = sessionId !== null
        const [data, setData] = React.useState(null)
        const [failed, setFailed] = React.useState(null)
        const [busy, setBusy] = React.useState(false)
        const [note, setNote] = React.useState(null)
        const [screen, setScreen] = React.useState(null)
        const [logs, setLogs] = React.useState(null)
        const [fields, setFields] = React.useState({ apkPath: '', pkg: '', typeText: '', adbPath: '' })
        const alive = React.useRef(true)

        const load = React.useCallback(async () => {
          const s = await api('status', undefined, sessionId)
          if (!alive.current) return
          if (s.ok === true) {
            setData(s)
            setFailed(null)
            setFields((f) => (f.adbPath === '' && s.config.adbPath ? Object.assign({}, f, { adbPath: s.config.adbPath }) : f))
          } else {
            setFailed(say(s))
          }
        }, [sessionId])

        React.useEffect(() => {
          alive.current = true
          void load()
          const timer = setInterval(() => { if (document.hidden !== true) void load() }, 8000)
          window.addEventListener(CHANGED, load)
          return () => { alive.current = false; clearInterval(timer); window.removeEventListener(CHANGED, load) }
        }, [load])

        const run = async (fn, okMsg) => {
          setBusy(true)
          const r = await fn()
          if (!alive.current) return null
          setBusy(false)
          if (r && r.ok === true) {
            if (okMsg) setNote({ tone: 'ok', text: okMsg })
            return r
          }
          setNote({ tone: 'bad', text: say(r) })
          return null
        }

        const act = {
          refresh: async () => { setBusy(true); await load(); if (alive.current) setBusy(false) },
          setField: (k, v) => setFields((f) => Object.assign({}, f, { [k]: v })),
          choose: async (serial) => {
            const r = await run(() => api('choose', { serial }, sessionId), serial ? kt('Téléphone activé pour ce chat.', 'Phone enabled for this chat.') : kt('Téléphone déconnecté de ce chat.', 'Phone disconnected from this chat.'))
            if (r) { if (!serial) setScreen(null); tell(CHANGED); void load() }
          },
          screenshot: async () => {
            const r = await run(() => api('screenshot', {}, sessionId))
            if (r) setScreen({ image: r.image, width: r.width, height: r.height })
          },
          tap: async (x, y) => {
            const r = await run(() => api('interact', { action: 'tap', x, y }, sessionId))
            if (r) {
              const s = await api('screenshot', {}, sessionId)
              if (alive.current && s.ok === true) setScreen({ image: s.image, width: s.width, height: s.height })
            }
          },
          key: async (key) => {
            const r = await run(() => api('interact', { action: 'key', key }, sessionId))
            if (r) {
              const s = await api('screenshot', {}, sessionId)
              if (alive.current && s.ok === true) setScreen({ image: s.image, width: s.width, height: s.height })
            }
          },
          type: async () => {
            const r = await run(() => api('interact', { action: 'type', text: fields.typeText, submit: false }, sessionId), kt('Texte envoyé.', 'Text sent.'))
            if (r) setFields((f) => Object.assign({}, f, { typeText: '' }))
          },
          install: async () => {
            await run(() => api('install', { action: 'install', apkPath: fields.apkPath.trim() }, sessionId), kt('APK installé.', 'APK installed.'))
          },
          launch: async () => {
            await run(() => api('install', { action: 'launch', package: fields.pkg.trim() }, sessionId), kt('Application lancée.', 'App launched.'))
          },
          stop: async () => {
            await run(() => api('install', { action: 'stop', package: fields.pkg.trim() }, sessionId), kt('Application arrêtée.', 'App stopped.'))
          },
          logs: async () => {
            const r = await run(() => api('logs', { package: fields.pkg.trim(), level: 'W', lines: 80 }, sessionId))
            if (r) setLogs(r.text || '')
          },
          toggleApproval: async (k, val) => {
            if (!data) return
            const next = Object.assign({}, data.config.requireApproval, { [k]: val })
            const r = await run(() => api('config', { requireApproval: next }))
            if (r) void load()
          },
          saveAdbPath: async () => {
            const r = await run(() => api('config', { adbPath: fields.adbPath.trim() }), kt('Chemin ADB enregistré.', 'ADB path saved.'))
            if (r) void load()
          },
        }

        return h(View, { data, ui: { failed, busy, note, screen, logs, ...fields }, act, scoped })
      }

      // ── Composer pill: shown only when an Android USB phone is plugged in or selected ──
      const PillMenu = ({ devices, chosen, open, act, boxRef }) => {
        const active = devices.find((d) => d.serial === chosen) || null
        const label = active ? (active.model || active.serial) : (chosen ? chosen : kt('Android USB', 'Android USB'))
        return h('div', { className: 'kbau-root', ref: boxRef, 'data-kb': 'phone-usb-pill' },
          h('button', {
            type: 'button',
            className: 'kbau-pick',
            'data-kb': 'phone-usb-pill-btn',
            'data-on': String(chosen !== null),
            title: kt('Téléphone Android USB', 'Android USB phone'),
            'aria-label': kt('Téléphone Android USB', 'Android USB phone') + ' : ' + label,
            'aria-haspopup': 'menu',
            'aria-expanded': String(open),
            onClick: act.toggle,
          }, h('span', { className: 'kbau-spot' }), h('span', null, label), h('span', { 'aria-hidden': 'true' }, '▾')),
          open
            ? h('div', { className: 'kbau-menu', role: 'menu' },
                h('button', {
                  type: 'button', className: 'kbau-opt', role: 'menuitemradio', 'aria-checked': String(chosen === null),
                  'data-kb': 'phone-usb-opt-off', onClick: () => act.choose(null),
                }, h('b', null, kt('Désactivé', 'Off')), h('span', null, kt('Aucun accès depuis ce chat.', 'No access from this chat.'))),
                devices.map((d) => h('button', {
                  key: d.serial, type: 'button', className: 'kbau-opt', role: 'menuitemradio',
                  'aria-checked': String(chosen === d.serial), disabled: d.state !== 'device',
                  'data-kb': 'phone-usb-opt-device', onClick: () => act.choose(d.serial),
                }, h('b', null, d.model || d.serial), h('span', null, d.state === 'device' ? kt('Ce chat uniquement', 'This chat only') + ' · ' + d.serial.slice(-4) : stateLabel(d.state)))))
            : null)
      }

      const ComposerPill = (props) => {
        const sessionId = validChatId(props && props.sessionId) ? props.sessionId : null
        const [state, setState] = React.useState(null)
        const [open, setOpen] = React.useState(false)
        const boxRef = React.useRef(null)
        const alive = React.useRef(true)
        const sessionRef = React.useRef(sessionId)
        sessionRef.current = sessionId

        const read = React.useCallback(async () => {
          const sid = sessionId
          if (sid === null) return
          const s = await api('status', undefined, sid)
          if (alive.current && sessionRef.current === sid) setState(s.ok === true ? { sid, devices: s.devices || [], chosen: s.chosen || null } : null)
        }, [sessionId])

        React.useEffect(() => {
          alive.current = true
          setState(null)
          setOpen(false)
          if (sessionId === null) return () => { alive.current = false }
          void read()
          const timer = setInterval(() => { if (document.hidden !== true) void read() }, 12000)
          window.addEventListener(CHANGED, read)
          return () => { alive.current = false; clearInterval(timer); window.removeEventListener(CHANGED, read) }
        }, [read, sessionId])

        React.useEffect(() => {
          if (!open) return undefined
          const away = (e) => { if (boxRef.current !== null && !boxRef.current.contains(e.target)) setOpen(false) }
          const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
          document.addEventListener('mousedown', away)
          document.addEventListener('keydown', esc)
          return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
        }, [open])

        if (sessionId === null || state === null || state.sid !== sessionId || (state.devices.length === 0 && state.chosen === null)) return null
        const choose = async (serial) => {
          setOpen(false)
          const sid = sessionId
          const r = await api('choose', { serial }, sid)
          if (r.ok === true) tell(CHANGED)
          if (sessionRef.current === sid) void read()
        }
        return h(PillMenu, { devices: state.devices, chosen: state.chosen, open, boxRef, act: { toggle: () => setOpen(!open), choose } })
      }

      const installCss = () => {
        const tag = document.createElement('style')
        tag.setAttribute('data-plugin', '@local/kybernos-phone-usb')
        tag.textContent = CSS
        document.head.appendChild(tag)
        return () => tag.remove()
      }

      return {
        name: 'kybernos-phone-usb',
        inject: ['slots'],
        apply (ctx) {
          const part = (what, fn) => {
            try { ctx.effect(fn, 'kybernos-phone-usb: ' + what) } catch (e) { console.error('[kybernos-phone-usb] ' + what + ': ' + String((e && e.message) || e)) }
          }
          const slots = ctx.slots
          part('styles', installCss)
          part('page', () => slots.inject('settings.section', () => slots.register({ name: 'settings.section', id: 'kybernos-phone-usb', order: 16, label: kt('Android USB', 'Android USB') }, (props) => h(Page, props))))
          part('pill', () => slots.inject('conversation.input.left', () => slots.register({ name: 'conversation.input.left', id: 'kybernos-phone-usb-pick', order: 62 }, (props) => h(ComposerPill, props))))
        },
        __test: { View, PillMenu, say, ERR, stateLabel, CSS, Page, ComposerPill, validChatId },
      }
    } catch (e) {
      try { console.warn('[kybernos-phone-usb] disabled:', e) } catch (e2) { /* no console */ }
      return { apply () {} }
    }
  },
})
