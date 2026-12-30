// kybernos-remote-computers, client: the Settings page « Remote computers » and the composer's « Run on » menu.
//
// A remote computer is made on a server of the person's company (E2B on its own machines, OpenSandbox) or on E2B online. The page connects a server (an address, a key), shows what
// runs on it and stops it. The menu chooses where a chat's heavy work goes; it carries the cloud computers of the account too, and the cloud plugin's own menu steps aside for it
// (`window.__KB_ENV_SELECTOR__`, docs/dev/cloud-computer-run-on.md), so there is only ever one.
window.__ModuleLoader__.load({
  id: '@local/kybernos-remote-computers',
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

      const CSS = `
.kbrc-page,.kbrc-page *,.kbrc-veil,.kbrc-veil *,.kbrc-root,.kbrc-root *{box-sizing:border-box}
.kbrc-page{width:100%;max-width:720px;min-width:0;font-size:14px;line-height:1.5;display:flex;flex-direction:column;gap:18px;color:var(--dsw-alias-label-primary,inherit)}
[data-slot="settings.section"]:has(.kbrc-page){width:100%;max-width:none}
.kbrc-head{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.kbrc-head>div{flex:1 1 180px;min-width:0;max-width:100%}
.kbrc-sub{margin:2px 0 0;font-size:13px;color:var(--dsw-alias-label-secondary,inherit)}
.kbrc-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 16px;border-radius:18px;border:.5px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));background:transparent;color:inherit;font:inherit;font-size:14px;cursor:pointer;white-space:nowrap;transition:transform .14s cubic-bezier(.23,1,.32,1)}
.kbrc-btn:active:not(:disabled){transform:scale(.97)}
.kbrc-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.kbrc-btn:disabled{cursor:not-allowed;opacity:.4}
.kbrc-btn[data-primary="true"]{border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,currentColor));color:var(--dsw-alias-label-primary-foreground,#fff)}
.kbrc-btn[data-small="true"]{height:28px;padding:0 12px;font-size:12px;border-radius:14px}
.kbrc-btn[data-quiet="true"]{border-color:transparent}
.kbrc-btn:focus-visible,.kbrc-input:focus-visible,.kbrc-kind:focus-visible,.kbrc-more:focus-visible{outline:2px solid var(--dsw-alias-brand-primary-new-color,#4176e6);outline-offset:2px}
.kbrc-list{display:flex;flex-direction:column;gap:10px}
.kbrc-row{min-width:0;max-width:100%;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));border-radius:14px;background:var(--dsw-alias-bg-layer-1,transparent)}
.kbrc-top{display:flex;align-items:center;gap:14px;padding:12px 16px;flex-wrap:wrap}
.kbrc-tile{flex:none;width:38px;height:38px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.08));color:var(--dsw-alias-label-secondary,inherit)}
.kbrc-who{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.kbrc-name{font-weight:600;font-size:15px;overflow-wrap:anywhere}
.kbrc-role{font-size:12px;color:var(--dsw-alias-label-secondary,inherit);overflow-wrap:anywhere}
.kbrc-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.kbrc-says{margin:0;padding:0 16px 12px;font-size:13px;color:var(--dsw-alias-label-secondary,inherit);overflow-wrap:anywhere}
.kbrc-says[data-tone="ok"]{color:var(--dsw-alias-state-success-primary,#22c55e)}
body:not([data-ds-dark-theme]) .kbrc-says[data-tone="ok"]{color:var(--kybernos-ok-ink,#166534)}
.kbrc-says[data-tone="bad"],.kbrc-error{color:var(--dsw-alias-state-error-primary,#ec1313)}
.kbrc-error{margin:0;font-size:13px;overflow-wrap:anywhere}
.kbrc-live{display:flex;align-items:center;gap:12px;flex-wrap:wrap;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));padding:10px 16px;font-size:13px}
.kbrc-live>div{flex:1;min-width:0;overflow-wrap:anywhere}
.kbrc-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#22c55e)}
.kbrc-dot[data-state="asleep"]{background:var(--dsw-alias-label-tertiary,#8a8a93)}
.kbrc-note{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary,inherit)}
.kbrc-empty{border:1px dashed var(--dsw-alias-border-l2,rgba(0,0,0,.1));border-radius:16px;padding:26px 22px;display:grid;gap:10px;justify-items:start}
.kbrc-empty h3{margin:0;font-size:16px}
.kbrc-empty p{margin:0;max-width:58ch;color:var(--dsw-alias-label-secondary,inherit)}
.kbrc-veil{position:fixed;inset:0;z-index:2147483000;background:var(--dsw-alias-bg-mask-1,rgba(0,0,0,.4));display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow-y:auto}
.kbrc-dlg{margin-block:auto;width:100%;max-width:560px;display:grid;gap:16px;padding:22px;border-radius:18px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,inherit);font-size:14px;line-height:1.5;box-shadow:0 16px 48px rgba(0,0,0,.28)}
.kbrc-dlg h3{margin:0;font-size:17px}
.kbrc-foot{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;align-items:center}
.kbrc-kinds{display:grid;gap:8px;border:0;margin:0;padding:0;min-width:0}
.kbrc-kinds[data-profiles="true"]{grid-template-columns:repeat(2,minmax(0,1fr))}
.kbrc-readonly{cursor:default;color:var(--dsw-alias-label-secondary,inherit);display:flex;align-items:center}
select.kbrc-input{cursor:pointer}
.kbrc-kind{display:grid;gap:1px;width:100%;padding:10px 14px;text-align:start;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));border-radius:12px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.kbrc-kind:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.kbrc-kind[aria-checked="true"]{border-color:var(--dsw-alias-brand-primary-new-color,#4176e6);box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary-new-color,#4176e6)}
.kbrc-kind b{font-size:14px;font-weight:600}
.kbrc-kind span{font-size:12px;color:var(--dsw-alias-label-secondary,inherit)}
.kbrc-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.kbrc-field>label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,inherit)}
.kbrc-input{width:100%;min-width:0;height:36px;padding:0 12px;border:.5px solid var(--dsw-alias-border-l4,rgba(0,0,0,.2));border-radius:10px;background:var(--dsw-alias-bg-layer-1,transparent);color:inherit;font:inherit}
.kbrc-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.kbrc-grid[data-n="2"]{grid-template-columns:repeat(2,minmax(0,1fr))}
.kbrc-more{justify-self:start;border:0;background:none;padding:0;color:var(--dsw-alias-brand-primary-new-color,#4176e6);font:inherit;font-size:13px;cursor:pointer}
.kbrc-more:hover{text-decoration:underline}
.kbrc-wait{display:inline-block;flex:none;width:12px;height:12px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:kbrc-spin .7s linear infinite;vertical-align:-2px;margin-inline-end:6px;opacity:.6}
@keyframes kbrc-spin{to{transform:rotate(360deg)}}
.kbrc-root{position:relative;display:inline-flex;min-width:0}
.kbrc-pick{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 9px;border:1px solid transparent;border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#8a8a93);font:inherit;font-size:12px;cursor:pointer;max-width:200px;white-space:nowrap}
.kbrc-pick>span:nth-child(2){overflow:hidden;text-overflow:ellipsis}
.kbrc-pick:hover{border-color:var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.14));color:var(--dsw-alias-label-primary,inherit)}
.kbrc-pick[data-on="true"]{border-color:var(--dsw-alias-brand-primary,#6a4fd8);color:var(--dsw-alias-label-primary,inherit)}
.kbrc-pick>.kbrc-spot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.8}
.kbrc-menu{position:absolute;bottom:calc(100% + 6px);inset-inline-start:0;z-index:62;min-width:230px;max-width:min(320px,86vw);padding:6px;border-radius:12px;background:var(--dsw-alias-bg-layer-2,#191920);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));color:var(--dsw-alias-label-primary,inherit);line-height:1.4;display:flex;flex-direction:column;gap:2px;max-height:min(420px,60vh);overflow-y:auto}
.kbrc-opt{display:block;width:100%;padding:7px 9px;border:none;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:12.5px;text-align:start;cursor:pointer}
.kbrc-opt:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}
.kbrc-opt[aria-checked="true"]{background:var(--dsw-alias-interactive-bg-active,rgba(127,127,127,.22))}
.kbrc-opt:disabled{opacity:.45;cursor:default}
.kbrc-opt b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis}
.kbrc-opt span{display:block;font-size:11px;color:var(--dsw-alias-label-secondary,#8a8a93)}
@media (prefers-reduced-motion:reduce){.kbrc-wait{animation-duration:2.4s}.kbrc-btn{transition:none}.kbrc-btn:active:not(:disabled){transform:none}}
@media (max-width:560px){.kbrc-grid,.kbrc-kinds[data-profiles="true"]{grid-template-columns:repeat(2,minmax(0,1fr))}.kbrc-kinds[data-profiles="true"]{grid-template-columns:1fr}.kbrc-input{font-size:16px}.kbrc-foot .kbrc-btn{flex:1}}
`

      // ── Words ──
      const ERR = {
        bad_address: ['Adresse invalide.', 'Invalid address.'],
        insecure_address: ['Utilise une adresse https. Le http n’est accepté que sur ton réseau privé.', 'Use an https address. Plain http is accepted on your private network only.'],
        unreachable: ['Le serveur ne répond pas. Vérifie l’adresse, et ton VPN si ton entreprise en a un.', 'The server does not answer. Check the address, and your VPN if your company has one.'],
        timeout: ['Le serveur met trop de temps à répondre.', 'The server takes too long to answer.'],
        cut: ['La connexion a été coupée.', 'The connection was cut.'],
        redirect: ['Ce serveur renvoie vers une autre adresse : saisis l’adresse finale.', 'This server redirects elsewhere: type its final address.'],
        bad_key: ['Le serveur refuse cette clé.', 'The server refuses this key.'],
        no_key: ['La clé de ce serveur manque : modifie-le pour la saisir.', 'The key of this server is missing: edit it to type it again.'],
        key_needed: ['Saisis la clé.', 'Type the key.'],
        not_this_service: ['Un programme répond à cette adresse, mais ce n’est pas ce type de serveur.', 'Something answers at this address, but it is not this kind of server.'],
        not_found: ['Ce serveur ne connaît pas ce qui est demandé : vérifie l’adresse et le type.', 'This server does not know what is asked: check the address and the kind.'],
        unavailable: ['Le serveur ne peut pas le faire pour le moment.', 'The server cannot do this right now.'],
        busy: ['Le serveur a atteint sa limite. Réessaie plus tard.', 'The server is at its limit. Try again later.'],
        refused: ['Le serveur a refusé.', 'The server refused.'],
        computer_unreachable: ['L’ordinateur a démarré, mais Kybernos ne peut pas l’atteindre sur le réseau.', 'The computer started, but Kybernos cannot reach it on the network.'],
        computer_gone: ['Cet ordinateur est déjà arrêté.', 'This computer is already stopped.'],
        no_gpu: ['E2B ne propose pas de GPU.', 'E2B has no GPU to offer.'],
        no_server: ['Ce serveur n’est plus dans la liste.', 'This server is no longer in the list.'],
        bad_name: ['Donne-lui un nom.', 'Give it a name.'],
        same_name: ['Un serveur porte déjà ce nom.', 'A server already has this name.'],
        no_sizes: ['Ce compte E2B ne permet pas de choisir la taille. Laisse CPU et mémoire vides, ou indique un modèle E2B créé à la bonne taille.', 'This E2B account cannot choose the size. Leave CPU and memory empty, or give an E2B template made with the right size.'],
        no_image: ['Le serveur n’a pas pu récupérer cette image. Vérifie son nom.', 'The server could not get this image. Check its name.'],
        too_big: ['Le serveur n’a pas autant de processeurs ou de GPU. Demande moins.', 'The server does not have that many CPUs or GPUs. Ask for less.'],
        bad_image: ['Ce nom d’image n’est pas valide.', 'This image name is not valid.'],
        no_credentials: ['Kybernos ne peut pas garder la clé sur cet ordinateur.', 'Kybernos cannot keep the key on this computer.'],
        too_many_servers: ['Vingt serveurs au plus.', 'Twenty servers at most.'],
        refused_on_phone: ['À faire depuis l’ordinateur, pas depuis le téléphone.', 'Do this from the computer, not from the phone.'],
      }
      const say = (r) => {
        const e = ERR[r.error]
        const text = e === undefined ? kt('Une erreur est survenue.', 'Something went wrong.') : kt(e[0], e[1])
        return typeof r.detail === 'string' && r.detail !== '' ? text + ' (' + r.detail + ')' : text
      }
      const KINDS = [
        ['opensandbox', 'OpenSandbox', ['Sur les serveurs de ton entreprise. Mémoire et GPU au choix.', 'On your company’s servers. Choose the memory and the GPU.']],
        ['e2b-own', ['E2B sur tes serveurs', 'E2B on your servers'], ['Sur les serveurs de ton entreprise. Sans GPU.', 'On your company’s servers. No GPU.']],
        ['e2b', ['E2B en ligne', 'E2B online'], ['Le service e2b.dev, avec ta propre clé. Sans GPU.', 'The e2b.dev service, with your own key. No GPU.']],
      ]
      const word = (w) => (typeof w === 'string' ? w : kt(w[0], w[1]))
      const kindName = (type) => { const k = KINDS.find((x) => x[0] === type); return k === undefined ? type : word(k[1]) }
      const hostOf = (u) => { try { return new URL(u).host } catch (e) { return String(u || '') } }
      const sizeText = (s) => [s.cpu > 0 ? s.cpu + ' CPU' : '', s.memoryGb > 0 ? s.memoryGb + kt(' Go de mémoire', ' GB of memory') : '', typeof s.gpu === 'string' && s.gpu !== '' ? s.gpu : s.gpu > 0 ? s.gpu + ' GPU' : ''].filter((x) => x !== '').join(' · ')
      const since = (at) => { const m = Math.max(0, Math.round((Date.now() - at) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') }

      const Tile = () => h('span', { className: 'kbrc-tile', 'aria-hidden': 'true' }, h('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('rect', { x: 3, y: 4, width: 18, height: 7, rx: 2 }), h('rect', { x: 3, y: 13, width: 18, height: 7, rx: 2 }), h('path', { d: 'M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6' })))
      const Wait = () => h('span', { className: 'kbrc-wait', 'aria-hidden': 'true' })
      /** The page's head through the Suite's Title (one style for every page title, the « ? » right after the text); the bare title where the Suite is not there. */
      const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
      const subFallback = (text) => { try { return typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? null : h('p', { className: 'kbrc-sub' }, text) } catch (e) { return h('p', { className: 'kbrc-sub' }, text) } }

      // ── The page: everything on screen is a function of (data, ui) ──
      const Computer = ({ c, ui, act }) => {
        const asleep = c.state === 'asleep'
        const task = c.tasks[0]
        const size = sizeText(c)
        return h('div', { className: 'kbrc-live', 'data-kb': 'remote-computer' },
          h('span', { className: 'kbrc-dot', 'data-state': c.state, 'aria-hidden': 'true' }),
          h('div', null,
            asleep ? kt('En veille, ses fichiers sont gardés', 'Asleep, its files are kept') : task !== undefined ? kt('Travaille depuis ', 'Working for ') + since(task.startedAt) : kt('Allumé depuis ', 'On for ') + since(c.startedAt),
            size !== '' ? h('span', { className: 'kbrc-role' }, ' · ' + size) : null,
            task !== undefined ? h('div', { className: 'kbrc-role' }, task.command + (c.tasks.length > 1 ? ' (+' + (c.tasks.length - 1) + ')' : '')) : null),
          h('button', { type: 'button', className: 'kbrc-btn', 'data-small': 'true', 'data-kb': 'remote-computer-stop', disabled: ui.busy !== null, onClick: () => act.stop(c) }, ui.busy === c.id ? h(Wait) : null, asleep ? kt('Supprimer', 'Delete') : kt('Arrêter', 'Stop')))
      }
      const Row = ({ s, data, ui, act }) => {
        const says = ui.says[s.id]
        const size = sizeText(s)
        const busy = ui.busy === s.id
        return h('div', { className: 'kbrc-row', 'data-kb': 'remote-server' },
          h('div', { className: 'kbrc-top' }, h(Tile),
            h('div', { className: 'kbrc-who' }, h('span', { className: 'kbrc-name' }, s.name),
              h('span', { className: 'kbrc-role' }, kindName(s.type) + (s.type === 'e2b' ? '' : ' · ' + hostOf(s.address)) + (size === '' ? '' : ' · ' + size))),
            h('div', { className: 'kbrc-actions' },
              h('button', { type: 'button', className: 'kbrc-btn', 'data-small': 'true', 'data-kb': 'remote-try', disabled: ui.busy !== null, onClick: () => act.attempt(s) }, busy ? h(Wait) : null, kt('Essayer', 'Try it')),
              h('button', { type: 'button', className: 'kbrc-btn', 'data-small': 'true', 'data-quiet': 'true', 'data-kb': 'remote-edit', disabled: ui.busy !== null, onClick: () => act.edit(s) }, kt('Modifier', 'Edit')),
              h('button', { type: 'button', className: 'kbrc-btn', 'data-small': 'true', 'data-quiet': 'true', 'data-kb': 'remote-remove', disabled: ui.busy !== null, onClick: () => act.askRemove(s) }, kt('Retirer', 'Remove')))),
          says !== undefined ? h('p', { className: 'kbrc-says', 'data-tone': says.tone, role: says.tone === 'bad' ? 'alert' : 'status', 'data-kb': 'remote-says' }, says.text) : null,
          data.computers.filter((c) => c.server === s.id).map((c) => h(Computer, { key: c.id, c, ui, act })))
      }

      const Field = ({ id, label, hint, ...input }) => h('div', { className: 'kbrc-field' }, h('label', { htmlFor: id }, label),
        h('input', Object.assign({ id, className: 'kbrc-input', autoComplete: 'off', spellCheck: false, 'data-kb': id.replace('kbrc-', 'remote-') }, input)), hint ? h('span', { className: 'kbrc-note' }, hint) : null)

      const Form = ({ form, act }) => {
        const { type } = form
        const own = type !== 'e2b'
        const gpu = form.profile === 'gpu'
        const set = (name) => (e) => act.set(name, e.target.value)
        const number = (name, label, props) => h(Field, Object.assign({ id: 'kbrc-' + name, label, type: 'number', inputMode: 'decimal', min: 0, value: form[name], onChange: set(name) }, props))
        const profiles = [
          ['cpu', kt('Serveur CPU', 'CPU server'), kt('Scripts et automatisations', 'Scripts and automation')],
          ['gpu', kt('Serveur GPU', 'GPU server'), kt('Modèles IA et rendu vidéo', 'AI models and video rendering')],
        ]
        return h('div', { className: 'kbrc-veil', role: 'presentation', onMouseDown: (e) => { if (e.target === e.currentTarget && !form.busy) act.close() } },
          h('form', { className: 'kbrc-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'kbrc-form-t', 'data-kb': 'remote-form', noValidate: true, onSubmit: (e) => { e.preventDefault(); act.save() } },
            h('h3', { id: 'kbrc-form-t' }, form.id ? kt('Modifier le serveur', 'Edit the server') : kt('Connecter un serveur', 'Connect a server')),
            h('p', { className: 'kbrc-note', style: { margin: 0 } }, kt('Utilise une machine de ton réseau, sans créer d’ordinateur chez Kybernos.', 'Use a machine on your network without creating a Kybernos cloud computer.')),
            h('div', { className: 'kbrc-kinds', 'data-profiles': 'true', role: 'radiogroup', 'aria-label': kt('Type de serveur', 'Server type') }, profiles.map(([id, name, what]) => h('button', {
              key: id, type: 'button', className: 'kbrc-kind', role: 'radio', 'aria-checked': String((id === 'gpu') === gpu), 'data-kb': 'remote-profile-' + id, onClick: () => act.profile(id),
            }, h('b', null, name), h('span', null, what)))),
            h('button', { type: 'button', className: 'kbrc-more', 'data-kb': 'remote-example', onClick: act.example }, kt('Remplir un exemple', 'Fill example')),
            h(Field, { id: 'kbrc-name', label: kt('Nom', 'Name'), value: form.name, maxLength: 40, placeholder: kt('Serveur de calcul', 'Compute server'), onChange: set('name') }),
            own ? h(Field, { id: 'kbrc-address', label: kt('Adresse du service', 'Service address'), value: form.address, inputMode: 'url', placeholder: type === 'e2b-own' ? 'http://10.0.0.5:3000' : 'http://10.0.0.5:8080', onChange: set('address'), hint: kt('Donnée par la personne qui a installé le serveur.', 'Given by the person who set the server up.') }) : null,
            gpu
              ? h('div', { className: 'kbrc-field' }, h('label', { htmlFor: 'kbrc-type' }, kt('Service sur site', 'On-prem service')), h('div', { className: 'kbrc-input kbrc-readonly', id: 'kbrc-type', 'data-kb': 'remote-type' }, 'OpenSandbox · GPU'))
              : h('div', { className: 'kbrc-field' }, h('label', { htmlFor: 'kbrc-type' }, kt('Service sur site', 'On-prem service')),
                h('select', { id: 'kbrc-type', className: 'kbrc-input', 'data-kb': 'remote-type', value: type, onChange: set('type') },
                  h('option', { value: 'opensandbox' }, 'OpenSandbox'),
                  h('option', { value: 'e2b-own' }, kt('E2B auto-hébergé', 'Self-hosted E2B')),
                  h('option', { value: 'e2b' }, kt('E2B en ligne (hébergé)', 'E2B online (hosted)'))),
                type === 'e2b' ? h('span', { className: 'kbrc-note' }, kt('Service hébergé par e2b.dev, hors réseau privé.', 'Service hosted by e2b.dev, outside your private network.')) : null),
            h(Field, { id: 'kbrc-key', label: kt('Clé d’accès', 'Access key'), type: 'password', autoComplete: 'new-password', value: form.key, onChange: set('key'), placeholder: form.id ? kt('Laisse vide pour garder la clé actuelle', 'Leave empty to keep the current key') : '', hint: kt('Gardée sur cet ordinateur, envoyée à ce serveur seulement.', 'Kept on this computer, sent to this server only.') }),
            type === 'opensandbox' ? h('div', { className: 'kbrc-grid', 'data-n': gpu ? '3' : '2' },
              number('cpu', 'CPU', { placeholder: '2' }), number('memoryGb', kt('Mémoire (Go)', 'Memory (GB)'), { placeholder: '4' }), gpu ? number('gpu', 'GPU', { placeholder: '1' }) : null) : h('p', { className: 'kbrc-note' }, kt('Le modèle E2B définit le CPU et la mémoire. Pas de GPU.', 'The E2B template sets CPU and memory. No GPU.')),
            h('button', { type: 'button', className: 'kbrc-more', 'data-kb': 'remote-more', 'aria-expanded': String(form.more), onClick: () => act.set('more', !form.more) }, form.more ? kt('Moins de réglages', 'Fewer settings') : kt('Plus de réglages', 'More settings')),
            form.more ? h(React.Fragment, null,
              type === 'opensandbox'
                ? h(Field, { id: 'kbrc-image', label: kt('Image de départ', 'Starting image'), value: form.image, placeholder: 'python:3.12', onChange: set('image'), hint: kt('L’image Docker avec les outils dont tes tâches ont besoin.', 'The Docker image with the tools your tasks need.') })
                : h(Field, { id: 'kbrc-image', label: kt('Modèle E2B', 'E2B template'), value: form.image, placeholder: 'base', onChange: set('image') }),
              type !== 'opensandbox' ? h('div', { className: 'kbrc-grid', 'data-n': '2' }, number('cpu', 'CPU', { placeholder: kt('Ceux du modèle', 'From the template') }), number('memoryGb', kt('Mémoire (Go)', 'Memory (GB)'), { placeholder: kt('Celle du modèle', 'From the template') })) : null,
              type === 'e2b-own' ? h(Field, { id: 'kbrc-computersAddress', label: kt('Adresse des ordinateurs', 'Address of the computers'), value: form.computersAddress, placeholder: 'http://10.0.0.5:3002', onChange: set('computersAddress'), hint: kt('Laisse vide pour l’installation standard d’E2B.', 'Leave empty for the standard E2B setup.') }) : null,
              h('div', { className: 'kbrc-grid', 'data-n': '2' },
                number('idleMin', type === 'opensandbox' ? kt('Arrêt sans activité (min)', 'Stop when idle (min)') : kt('Veille sans activité (min)', 'Sleep when idle (min)'), { placeholder: '10' }),
                number('aloneHours', kt('Continue sans Kybernos (h)', 'Runs on without Kybernos (h)'), { placeholder: type === 'e2b' ? '1' : '4', step: 'any' })),
              h('p', { className: 'kbrc-note' }, kt('« Continue sans Kybernos » : combien de temps une tâche peut tourner pendant que ton ordinateur est éteint.', '“Runs on without Kybernos”: how long a task can go on while your computer is off.'))) : null,
            form.error !== null ? h('p', { className: 'kbrc-error', role: 'alert', 'data-kb': 'remote-form-error' }, form.error) : null,
            h('div', { className: 'kbrc-foot' },
              h('button', { type: 'button', className: 'kbrc-btn', 'data-kb': 'remote-cancel', disabled: form.busy, onClick: act.close }, kt('Annuler', 'Cancel')),
              h('button', { type: 'submit', className: 'kbrc-btn', 'data-primary': 'true', 'data-kb': 'remote-save', disabled: form.busy }, form.busy ? h(Wait) : null, form.busy ? kt('Vérification…', 'Checking…') : kt('Vérifier et enregistrer', 'Check and save')))))
      }
      const Remove = ({ ask, act }) => h('div', { className: 'kbrc-veil', role: 'presentation' },
        h('div', { className: 'kbrc-dlg', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'kbrc-remove-t', 'data-kb': 'remote-remove-dialog' },
          h('h3', { id: 'kbrc-remove-t' }, kt('Retirer ', 'Remove ') + ask.server.name + ' ?'),
          h('p', { style: { margin: 0 } }, ask.running > 0
            ? kt('Ses ordinateurs allumés s’arrêtent et leurs fichiers sont perdus. La clé est oubliée.', 'Its running computers stop and their files are lost. The key is forgotten.')
            : kt('La clé est oubliée sur cet ordinateur. Rien ne change sur le serveur.', 'The key is forgotten on this computer. Nothing changes on the server.')),
          h('div', { className: 'kbrc-foot' },
            h('button', { type: 'button', className: 'kbrc-btn', disabled: ask.busy, 'data-kb': 'remote-remove-cancel', onClick: act.close }, kt('Annuler', 'Cancel')),
            h('button', { type: 'button', className: 'kbrc-btn', 'data-primary': 'true', disabled: ask.busy, 'data-kb': 'remote-remove-go', onClick: act.remove }, ask.busy ? h(Wait) : null, kt('Retirer', 'Remove')))))

      const LEAD = () => kt('Envoie les tâches lourdes d’un chat sur les serveurs de ton entreprise, et récupère le résultat en fichiers.', 'Send a chat’s heavy tasks to your company’s servers, and get the result back as files.')
      const View = ({ data, ui, act }) => h('div', { className: 'kbrc-page', 'data-kb': 'remote-computers-page' },
        h('div', { className: 'kbrc-head' },
          h('div', null, pageHead({ id: 'kybernos-remote-computers', title: kt('Ordinateurs distants', 'Remote computers'), lead: LEAD(), className: 'kbrc-title' }), subFallback(LEAD())),
          data !== null && data.servers.length > 0 ? h('button', { type: 'button', className: 'kbrc-btn', 'data-kb': 'remote-add', onClick: act.add }, kt('Connecter un serveur', 'Connect a server')) : null),
        data === null
          ? (ui.failed !== null
              ? h('p', { className: 'kbrc-error', role: 'alert' }, ui.failed)
              : h('p', { className: 'kbrc-note', 'aria-busy': 'true' }, h(Wait), kt('Lecture…', 'Loading…')))
          : data.servers.length === 0
            ? h('div', { className: 'kbrc-empty', 'data-kb': 'remote-empty' }, h('h3', null, kt('Aucun serveur connecté', 'No server connected')),
              h('p', null, kt('Il te faut un serveur avec OpenSandbox ou E2B, deux logiciels libres, et une clé donnée par la personne qui l’a installé.', 'You need a server with OpenSandbox or E2B, two open source programs, and a key from the person who set it up.')),
              h('button', { type: 'button', className: 'kbrc-btn', 'data-primary': 'true', 'data-kb': 'remote-add', onClick: act.add }, kt('Connecter un serveur', 'Connect a server')))
            : h(React.Fragment, null,
              h('div', { className: 'kbrc-list' }, data.servers.map((s) => h(Row, { key: s.id, s, data, ui, act }))),
              h('p', { className: 'kbrc-note' }, kt('Pour t’en servir : choisis le serveur dans le menu « Où tourne le travail », sous la zone de message.', 'To use one: choose it in the “Where the work runs” menu, under the message box.'))),
        ui.form !== null ? h(Form, { form: ui.form, act }) : null,
        ui.ask !== null ? h(Remove, { ask: ui.ask, act }) : null)

      // ── Wiring ──
      const call = async (path, body) => {
        try {
          const r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
          const j = await r.json()
          return j !== null && typeof j === 'object' ? j : { ok: false, error: 'internal' }
        } catch (e) { return { ok: false, error: 'internal' } }
      }
      const api = (name, body) => call('/kybernos-remote-computers/' + name, body)
      const CHANGED = 'kybernos-remote-computers:changed'
      const tell = (name) => { try { window.dispatchEvent(new Event(name)) } catch (e) { /* no window */ } }
      const NEW_FORM = () => ({ type: 'opensandbox', profile: 'cpu', name: '', address: '', key: '', image: '', computersAddress: '', cpu: '', memoryGb: '', gpu: '', idleMin: '', aloneHours: '', more: false, busy: false, error: null })
      const formOf = (s) => Object.assign(NEW_FORM(), { id: s.id, type: s.type, profile: s.type === 'opensandbox' && Number(s.gpu) > 0 ? 'gpu' : 'cpu', name: s.name, address: s.type === 'e2b' ? '' : s.address, image: s.image, computersAddress: s.computersAddress, cpu: s.cpu || '', memoryGb: s.memoryGb || '', gpu: s.gpu || '', idleMin: s.idleMin, aloneHours: s.aloneHours })

      const Page = () => {
        const [data, setData] = React.useState(null)
        const [failed, setFailed] = React.useState(null)
        const [form, setForm] = React.useState(null)
        const [ask, setAsk] = React.useState(null)
        const [busy, setBusy] = React.useState(null)
        const [says, setSays] = React.useState({})
        const alive = React.useRef(true)
        const load = React.useCallback(async () => {
          const s = await api('status')
          if (!alive.current) return
          if (s.ok === true) { setData(s); setFailed(null) } else setFailed(say(s))
        }, [])
        React.useEffect(() => {
          alive.current = true
          void load()
          const timer = setInterval(() => { if (document.hidden !== true) void load() }, 10000)
          return () => { alive.current = false; clearInterval(timer) }
        }, [load])
        const closable = (form !== null && !form.busy) || (ask !== null && !ask.busy)
        React.useEffect(() => {
          if (!closable) return undefined
          // Taken first and stopped, so that DSH's own Escape does not close Settings behind the dialog.
          const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setForm(null); setAsk(null) } }
          document.addEventListener('keydown', onKey, true)
          return () => document.removeEventListener('keydown', onKey, true)
        }, [closable])
        const note = (id, tone, text) => setSays((x) => Object.assign({}, x, { [id]: { tone, text } }))
        const act = {
          add: () => setForm(NEW_FORM()),
          edit: (s) => setForm(formOf(s)),
          close: () => { setForm(null); setAsk(null) },
          set: (name, value) => setForm((f) => {
            const next = Object.assign({}, f, { [name]: value, error: null })
            if (name === 'type') {
              if (value === 'opensandbox') {
                if (next.profile === 'gpu' && (next.gpu === '' || next.gpu === undefined || next.gpu === 0)) next.gpu = '1'
              } else {
                next.gpu = ''
                next.profile = 'cpu'
                next.cpu = ''
                next.memoryGb = ''
              }
            }
            return next
          }),
          profile: (profile) => setForm((f) => {
            const next = Object.assign({}, f, { profile: profile === 'gpu' ? 'gpu' : 'cpu', error: null })
            if (next.profile === 'gpu') {
              next.type = 'opensandbox'
              if (next.gpu === '' || next.gpu === undefined || next.gpu === 0 || next.gpu === '0') next.gpu = '1'
            } else {
              next.gpu = ''
            }
            return next
          }),
          example: () => setForm((f) => Object.assign({}, f, {
            name: kt('Serveur de calcul', 'Compute server') + ' ' + (f.profile === 'gpu' ? 'GPU' : 'CPU'),
            address: 'http://10.0.0.5:' + (f.type === 'opensandbox' ? '8080' : '3000'),
            error: null,
          })),
          save: async () => {
            if (form.busy) return
            setForm((f) => Object.assign({}, f, { busy: true, error: null }))
            const { more, profile, busy: b, error, ...sent } = form
            const r = await api('save', sent)
            if (!alive.current) return
            if (r.ok === true) { setForm(null); note(r.id, 'ok', kt('Connecté. « Essayer » démarre un ordinateur pour vérifier toute la chaîne.', 'Connected. “Try it” starts a computer to check the whole way.')); tell(CHANGED); void load() } else setForm((f) => (f === null ? f : Object.assign({}, f, { busy: false, error: say(r) })))
          },
          attempt: async (s) => {
            setBusy(s.id)
            note(s.id, 'wait', kt('Démarrage d’un ordinateur d’essai. La première fois peut prendre quelques minutes.', 'Starting a trial computer. The first time can take a few minutes.'))
            const r = await api('try', { id: s.id })
            if (!alive.current) return
            setBusy(null)
            const size = r.ok === true ? sizeText(r.facts) : ''
            if (r.ok === true) note(s.id, 'ok', kt('Tout fonctionne. Prêt en ', 'Everything works. Ready in ') + r.facts.seconds + ' s' + (size === '' ? '' : ' : ' + size) + '.')
            else note(s.id, 'bad', say(r))
          },
          stop: async (c) => { setBusy(c.id); const r = await api('stop', { id: c.id }); if (!alive.current) return; setBusy(null); if (r.ok !== true) note(c.server, 'bad', say(r)); void load() },
          askRemove: (server) => setAsk({ server, running: data.computers.filter((c) => c.server === server.id).length, busy: false }),
          remove: async () => {
            setAsk((a) => Object.assign({}, a, { busy: true }))
            const r = await api('remove', { id: ask.server.id })
            if (!alive.current) return
            setAsk(null)
            if (r.ok !== true) note(ask.server.id, 'bad', say(r))
            tell(CHANGED)
            void load()
          },
        }
        return h(View, { data, ui: { failed, form, ask, busy, says }, act })
      }

      // ── The composer's « Run on » menu: this machine, the servers connected here, the cloud computers of the account. One choice at a time. ──
      const CLOUD_SUB = { awake: ['Cloud Computer · éveillé', 'Cloud Computer · awake'], asleep: ['Cloud Computer · en veille, il se réveille pour la tâche', 'Cloud Computer · asleep, it wakes up for the task'], winding_down: ['Cloud Computer · se met en veille', 'Cloud Computer · going to sleep'], waking: ['Cloud Computer · en préparation', 'Cloud Computer · being set up'], off: ['Cloud Computer · indisponible', 'Cloud Computer · not available'] }
      /** The rows of the menu, from what the two plugins answered. */
      const optionsOf = ({ servers, cloud, paid }) => [
        { id: 'here', name: kt('Ce poste', 'This machine'), sub: kt('Le travail tourne sur cet ordinateur.', 'The work runs on this computer.') },
        ...servers.map((s) => ({ id: 'remote:' + s.id, name: s.name, sub: [kindName(s.type), sizeText(s)].filter((x) => x !== '').join(' · ') })),
        ...cloud.map((c) => {
          const state = CLOUD_SUB[c.state] === undefined ? 'off' : c.state
          return { id: 'cloud:' + c.id, name: c.name === '' ? 'Cloud Computer' : c.name, sub: paid ? word(CLOUD_SUB[state]) : kt('Disponible avec un abonnement', 'Available with a subscription'), disabled: !paid || state === 'off' || state === 'waking' }
        }),
      ]
      const Menu = ({ options, chosen, open, act, boxRef, sessionId, hybrid, busy, error }) => {
        const on = options.find((o) => o.id === chosen) || options[0]
        const cloud = chosen.startsWith('cloud:')
        const label = (hybrid && cloud ? kt('Hybride · ', 'Hybrid · ') : '') + on.name
        const toggle = (id, checked, text, hint, click) => h('button', { type: 'button', role: 'menuitemcheckbox', 'aria-checked': String(checked), className: 'kbrc-opt', 'data-kb': id, disabled: busy, onClick: click }, h('b', null, checked ? '✓ ' : '○ ', text), h('span', null, hint))
        return h('div', { className: 'kbrc-root', ref: boxRef, 'data-kb': 'remote-run-on' },
          h('button', { type: 'button', className: 'kbrc-pick', 'data-kb': 'remote-run-on-button', 'data-kb-goal-session': sessionId, 'data-on': String(on.id !== 'here'), title: kt('Où tourne le travail', 'Where the work runs'), 'aria-label': kt('Où tourne le travail', 'Where the work runs') + ' : ' + label, 'aria-haspopup': 'menu', 'aria-expanded': String(open), onClick: act.toggle },
            h('span', { className: 'kbrc-spot' }), h('span', null, label), h('span', { 'aria-hidden': 'true' }, '▾')),
          open ? h('div', { className: 'kbrc-menu', role: 'menu' }, options.map((o) => h('button', { key: o.id, type: 'button', className: 'kbrc-opt', role: 'menuitemradio', 'aria-checked': String(o.id === on.id), 'data-kb': 'remote-run-on-' + o.id.split(':')[0], disabled: busy || o.disabled === true, onClick: () => act.choose(o) }, h('b', null, o.name), h('span', null, o.sub))),
            cloud && !on.disabled && on.id === chosen ? toggle('remote-hybrid', hybrid, kt('Hybride', 'Hybrid'), hybrid ? kt('Garde ce poste éveillé. Seules les tâches lourdes partent dans le cloud.', 'Keep this machine awake. Only heavy tasks go to the cloud.') : kt('Cloud autonome : attends la confirmation du départ avant de fermer ce poste.', 'Cloud only: wait for dispatch confirmation before closing this machine.'), () => act.choose(on, !hybrid)) : null,
            h('button', { type: 'button', role: 'menuitem', className: 'kbrc-opt', 'data-kb': 'remote-goal', disabled: busy, onClick: act.prepare },
              h('b', null, kt('Pilote automatique · Préparer un objectif', 'Autopilot · Prepare a goal')),
              h('span', null, kt('Envoie ton objectif, puis utilise le bandeau pour le suspendre ou le reprendre.', 'Send your goal, then pause or resume it from the banner.'))),
            error ? h('span', { role: 'alert', className: 'kbrc-sub' }, error === 'goal' ? kt('Préparation impossible. Tape /goal suivi de ton objectif.', 'Unable to prepare. Type /goal followed by your goal.') : kt('Choix non confirmé. Vérifie la destination.', 'Selection not confirmed. Check the destination.')) : null) : null)
      }
      const RunOn = (props) => {
        const sessionId = props !== null && typeof props === 'object' && typeof props.sessionId === 'string' ? props.sessionId : ''
        const [known, setKnown] = React.useState(null)
        const [busy, setBusy] = React.useState(false)
        const [error, setError] = React.useState(false)
        const revision = React.useRef(0)
        const [open, setOpen] = React.useState(false)
        const boxRef = React.useRef(null)
        const alive = React.useRef(true)
        const read = React.useCallback(async () => {
          const current = ++revision.current
          const mine = await call('/kybernos-remote-computers/status?session=' + encodeURIComponent(sessionId))
          if (current !== revision.current) return
          const servers = mine.ok === true ? mine.servers : []
          if (servers.length === 0) { if (alive.current) setKnown({ servers, cloud: [], paid: false, chosen: 'here' }); return }
          const [list, target] = await Promise.all([call('/kybernos-cloud/computers'), call('/kybernos-cloud/computer/target?session=' + encodeURIComponent(sessionId))])
          const cloud = list.ok === true && list.connected === true && Array.isArray(list.computers) ? list.computers.filter((c) => c !== null && typeof c === 'object' && typeof c.id === 'string').map((c) => ({ id: c.id, name: String(c.name || ''), state: String(c.state || 'off') })) : []
          const at = target.ok === true && target.target !== null && typeof target.target === 'object' ? String(target.target.computer_id) : null
          if (alive.current && current === revision.current) setKnown({ servers, cloud, paid: target.paid === true, hybrid: target.mode === 'hybrid', chosen: mine.chosen !== null ? 'remote:' + mine.chosen : at !== null ? 'cloud:' + at : 'here' })
        }, [sessionId])
        React.useEffect(() => {
          alive.current = true
          void read()
          const timer = setInterval(() => { if (document.hidden !== true) void read() }, 30000)
          window.addEventListener(CHANGED, read)
          return () => { alive.current = false; clearInterval(timer); window.removeEventListener(CHANGED, read) }
        }, [read])
        // While a server is connected, this menu is the one: the cloud plugin's steps aside, and comes back when the last server is removed.
        const shown = known !== null && known.servers.length > 0
        React.useEffect(() => {
          if (!shown) return undefined
          window.__KB_ENV_SELECTOR__ = true
          tell('kybernos-env-selector')
          return () => { try { delete window.__KB_ENV_SELECTOR__ } catch (e) { /* gone */ } tell('kybernos-env-selector') }
        }, [shown])
        React.useEffect(() => {
          if (!open) return undefined
          const away = (e) => { if (boxRef.current !== null && !boxRef.current.contains(e.target)) setOpen(false) }
          const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
          document.addEventListener('mousedown', away)
          document.addEventListener('keydown', esc)
          return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
        }, [open])
        if (!shown) return null
        const choose = async (o, hybrid = known.hybrid) => {
          if (busy || !sessionId) return
          setBusy(true)
          setError(false)
          revision.current++
          const cloudId = o.id.startsWith('cloud:') ? o.id.slice(6) : null
          const remoteId = o.id.startsWith('remote:') ? o.id.slice(7) : null
          // The other choice is cleared first: the agent is never told two places at once.
          const save = () => call('/kybernos-cloud/computer/target/set', { computer_id: cloudId, name: cloudId ? o.name : '', sessionId, mode: cloudId ? (hybrid ? 'hybrid' : 'cloud') : 'local' })
          let ok = true
          if (!cloudId && known.chosen.startsWith('cloud:')) ok = (await save()).ok === true
          if (ok && o.id !== known.chosen) ok = (await api('choose', { id: remoteId, sessionId })).ok === true
          if (ok && cloudId) ok = (await save()).ok === true
          await read()
          if (!alive.current) return
          setBusy(false)
          setError(!ok)
          if (ok && !cloudId && o.id !== known.chosen) setOpen(false)
        }
        const prepare = () => {
          if (busy) return
          if (sessionId && window.__KB_PREPARE_GOAL__?.(sessionId) === true) { setError(false); setOpen(false) }
          else setError('goal')
        }
        return h(Menu, { sessionId, options: optionsOf(known), chosen: known.chosen, hybrid: known.hybrid, busy, error, open, boxRef, act: { toggle: () => setOpen(!open), choose, prepare } })
      }

      const installCss = () => {
        const tag = document.createElement('style')
        tag.setAttribute('data-plugin', '@local/kybernos-remote-computers')
        tag.textContent = CSS
        document.head.appendChild(tag)
        return () => tag.remove()
      }

      return {
        name: 'kybernos-remote-computers',
        inject: ['slots'],
        apply (ctx) {
          const part = (what, fn) => { try { ctx.effect(fn, 'kybernos-remote-computers: ' + what) } catch (e) { console.error('[kybernos-remote-computers] ' + what + ': ' + String((e && e.message) || e)) } }
          const slots = ctx.slots
          part('styles', installCss)
          part('page', () => slots.inject('settings.section', () => slots.register({ name: 'settings.section', id: 'kybernos-remote-computers', order: 15, label: () => kt('Ordinateurs distants', 'Remote computers') }, () => h(Page))))
          part('menu', () => slots.inject('conversation.input.left', () => slots.register({ name: 'conversation.input.left', id: 'kybernos-remote-computers-run-on', order: 60 }, (props) => h(RunOn, { ...props, key: props?.sessionId }))))
        },
        __test: { View, Menu, optionsOf, say, ERR, KINDS, NEW_FORM, formOf, CSS, Page, RunOn },
      }
    } catch (e) {
      try { console.warn('[kybernos-remote-computers] disabled:', e) } catch (e2) { /* no console */ }
      return { apply () {} }
    }
  },
})
