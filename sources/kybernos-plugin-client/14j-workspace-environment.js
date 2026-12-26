    // ── Workspace environments panel
    // The Environment tab of a workspace: how a cloud computer works on it (host: workspace-environments.mjs, route /kybernos/workspace-environments). What it reuses stays where it is:
    // Instructions and Memory are ticked here and written in their own tabs, keys live in the Vault, the computers and their settings come from kybernos-cloud
    // (/kybernos-cloud/computers…). When a computer is awake and what it may reach belong to the computer: the page says that everything on it follows, then sends it on Save.
    const kbEnvStyles = `
.kbenv .kbprojectv2-line,.kbenv-nm,.kbenv-act,.kbenv-ln{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.kbenv .kbprojectv2-line{gap:10px 14px}
.kbenv-pill{font-size:12px;font-weight:600;padding:1px 8px;border-radius:99px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbenv-sec{border-bottom:1px solid var(--dsw-alias-border-l1)}.kbenv-sec:last-child{border:0}
.kbenv-sh{display:flex;width:100%;align-items:center;gap:13px;padding:12px 16px;min-height:62px;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}.kbenv-sh:hover{background:var(--dsw-alias-bg-layer-2)}
.kbenv-sh b{font-weight:650}.kbenv-v{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:13px;text-align:right;min-width:0;overflow-wrap:anywhere}.kbenv-sh>svg{flex:none;transition:transform .15s}.kbenv-sh[aria-expanded=true]>svg{transform:rotate(180deg)}
.kbenv-body{padding:4px 16px 18px 65px;display:grid;gap:12px;min-width:0}
.kbenv-modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.kbenv-modes button{display:grid;gap:3px;align-content:start;text-align:left;padding:12px 13px;border:1px solid var(--dsw-alias-border-l1);border-radius:13px;background:var(--dsw-alias-bg-layer-1);color:inherit;font:inherit;cursor:pointer}
.kbenv-modes [aria-checked=true]{border-color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-label-primary)}.kbenv-modes [disabled]{cursor:default;background:var(--dsw-alias-bg-layer-2)}.kbenv-modes b{font-weight:650}.kbenv-modes small{font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbenv-f{display:grid;gap:5px;font-size:13px;font-weight:600;min-width:0}.kbenv .kbprojectv2-field{width:100%;font-weight:400}.kbenv-ln .kbprojectv2-field{width:auto;flex:1 1 150px}.kbenv-g{flex:1 1 150px;min-width:0;overflow-wrap:anywhere}
.kbenv-warn{display:flex;gap:9px;align-items:flex-start;padding:9px 12px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1);font-size:13px;line-height:1.5}.kbenv-warn svg{flex:none;margin-top:2px;color:var(--dsw-alias-state-warning-primary,currentColor)}.kbenv-err{color:var(--dsw-alias-state-error-primary);font-size:13px}
.kbenv-ib{width:36px;height:36px;flex:none;display:grid;place-items:center;border:0;background:none;border-radius:10px;color:var(--dsw-alias-label-secondary);cursor:pointer}.kbenv-ib:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbenv-chips{display:flex;flex-wrap:wrap;gap:6px}.kbenv-chips span{display:inline-flex;align-items:center;padding:0 2px 0 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:99px;font-size:13px}.kbenv-chips .kbenv-ib{width:30px;height:30px}
.kbenv-ck{display:flex;gap:10px;align-items:center;min-height:36px;cursor:pointer}.kbenv-ck input{width:18px;height:18px;flex:none}
.kbenv-seg{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:11px;width:max-content;max-width:100%}.kbenv-seg button{border:0;background:none;border-radius:9px;min-height:32px;padding:3px 13px;font:inherit;font-size:13px;color:var(--dsw-alias-label-secondary);cursor:pointer}.kbenv-seg [aria-checked=true]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}
.kbenv-script{min-height:96px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace!important}
.kbenv-foot{position:sticky;bottom:calc(-1 * var(--kb-page-pb,36px));display:flex;gap:10px;justify-content:flex-end;align-items:center;flex-wrap:wrap;padding:12px 0;background:var(--dsw-alias-bg-base,var(--dsw-alias-bg-layer-1));border-top:1px solid var(--dsw-alias-border-l1)}.kbenv-foot>.kbenv-err{flex:1 0 100%}.kbenv-foot>.kbenv-left{margin-right:auto}
.kbenv-empty{display:grid;justify-items:center;gap:10px;text-align:center;padding:44px 20px;border:1px dashed var(--dsw-alias-border-l1);border-radius:16px}.kbenv-empty>svg{color:var(--dsw-alias-label-secondary)}
@container kbpanel (max-width:560px){.kbenv-body{padding-left:16px}.kbenv-modes{grid-template-columns:minmax(0,1fr)}.kbenv-sh .kbenv-v{max-width:42%}.kbenv .kbprojectv2-field{font-size:16px;min-height:40px}}
`
    /** GitHub and the usual package registries: what a computer on a short list needs to get the code and its dependencies. */
    const KB_ENV_HOSTS = ['github.com', 'registry.npmjs.org', 'pypi.org', 'files.pythonhosted.org']
    /** Can a computer with this network reach a host? Null: its settings were not read. Pure. */
    const kbEnvReaches = (net, host) => net === null || net === undefined ? null : net.mode === 'public' || (net.mode === 'list' && net.allow.indexOf(host) >= 0)
    /** What the computer has to be told on Save: only what differs from what it has now. Pure. */
    const kbEnvComputerChange = (now, next) => {
      const out = {}
      if (now === null || next === null) return out
      if (next.mode !== now.mode) out.mode = next.mode
      const same = next.network.mode === now.network.mode && (next.network.mode !== 'list' || next.network.allow.slice().sort().join() === now.network.allow.slice().sort().join())
      if (!same) out.network = { mode: next.network.mode, allow: next.network.mode === 'list' ? next.network.allow : [] }
      return out
    }
    const kbEnvJson = (path, body) => fetch(path, body === undefined ? { cache: 'no-store', credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then((r) => r.json()).then((j) => (j !== null && typeof j === 'object' ? j : { ok: false, error: 'read' })).catch(() => ({ ok: false, error: 'read' }))
    const kbEnvError = (code, at) => {
      const of = at === undefined ? '' : ' (' + at + ')'
      const words = {
        'name-required': kbe('Give it a name.', 'Donne-lui un nom.'), 'name-taken': kbe('This name is already used.', 'Ce nom est déjà pris.'),
        'computer-required': kbe('Choose a cloud computer.', 'Choisis un ordinateur cloud.'),
        'bad-repo': kbe('Write the repository as owner/name, or paste its GitHub address.', 'Écris le dépôt sous la forme propriétaire/nom, ou colle son adresse GitHub.'),
        'repo-twice': kbe('This repository is already there', 'Ce dépôt est déjà là') + of, 'too-many-repos': kbe('5 repositories at most.', '5 dépôts au plus.'),
        'bad-branch': kbe('This branch name is not valid', 'Ce nom de branche n’est pas valide') + of,
        'bad-variable': kbe('A variable name has letters, digits and _, and does not start with a digit.', 'Un nom de variable contient des lettres, des chiffres et _, sans commencer par un chiffre.'),
        'bad-value': kbe('This value is too long or has several lines', 'Cette valeur est trop longue ou a plusieurs lignes') + of,
        'variable-twice': kbe('This variable is already there', 'Cette variable est déjà là') + of, 'too-many-variables': kbe('30 variables at most.', '30 variables au plus.'),
        'looks-secret': kbe('This looks like a secret: put it in the Vault', 'On dirait un secret : mets-le dans le Coffre') + of,
        'bad-script': kbe('The script is too long (4000 characters at most).', 'Le script est trop long (4000 caractères au plus).'),
        'script-secret': kbe('The script seems to hold a key or a password: put it in the Vault.', 'Le script semble contenir une clé ou un mot de passe : mets-le dans le Coffre.'),
        'too-many-environments': kbe('10 environments at most.', '10 environnements au plus.'),
        'store-unreadable': kbe('The saved environments cannot be read. Nothing was changed.', 'Les environnements enregistrés sont illisibles. Rien n’a été modifié.'),
        always_on_limit: kbe('Your plan has no more “always awake” computer.', 'Ton offre n’a plus d’ordinateur « toujours éveillé ».'),
        invalid_network_allow: kbe('One of the sites is not a public address, or there are more than 20.', 'Un des sites n’est pas une adresse publique, ou il y en a plus de 20.'),
        computer_not_ready: kbe('This computer is starting. Try again in a moment.', 'Cet ordinateur démarre. Réessaie dans un instant.'), forbidden: kbe('Only the owner of this computer can change it.', 'Seul le propriétaire de cet ordinateur peut le modifier.'),
        rate_limited: kbe('Too many changes in a row. Try again in a minute.', 'Trop de changements d’affilée. Réessaie dans une minute.'),
      }
      return Object.prototype.hasOwnProperty.call(words, code) ? words[code] : kbe('It did not work. Try again.', 'Cela n’a pas marché. Réessaie.')
    }
    const KbWorkspaceEnvironments = ({ ws, goTab }) => {
      const wid = ws.workspaceId
      const url = kbApiBase() + '/workspace-environments'
      const [data, setData] = React.useState(null)
      const [machines, setMachines] = React.useState(null)
      const [error, setError] = React.useState('')
      const [draft, setDraft] = React.useState(null)
      const [open, setOpen] = React.useState('machine')
      // The computer of the draft: `now` as the server has it, `next` as the page shows it.
      const [pc, setPc] = React.useState({ id: '', now: null, next: null, error: '' })
      const [busy, setBusy] = React.useState(false)
      const [asking, setAsking] = React.useState(false)
      const [add, setAdd] = React.useState({ repo: '', branch: '', host: '', name: '', value: '' })
      const [reload, setReload] = React.useState(0)
      const alive = React.useRef(true)
      React.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
      React.useEffect(() => {
        let dead = false
        void kbEnvJson(url + '?workspaceId=' + encodeURIComponent(wid)).then((j) => { if (!dead) { if (j.ok === true) { setData(j); setError('') } else setError(kbEnvError(j.error)) } })
        void kbEnvJson('/kybernos-cloud/computers').then((j) => { if (!dead) setMachines(j.ok === true ? { connected: j.connected === true, failed: j.error !== undefined, list: Array.isArray(j.computers) ? j.computers : [] } : { connected: true, failed: true, list: [] }) })
        return () => { dead = true }
      }, [wid, reload])
      const pcId = draft === null ? '' : draft.computer.id
      React.useEffect(() => {
        if (pcId === '') return undefined
        let dead = false
        setPc({ id: pcId, now: null, next: null, error: '' })
        void kbEnvJson('/kybernos-cloud/computers/settings?id=' + encodeURIComponent(pcId)).then((j) => { if (!dead) setPc(j.ok === true ? { id: pcId, now: j.computer, next: j.computer, error: '' } : { id: pcId, now: null, next: null, error: kbe('The settings of this computer could not be read.', 'Les réglages de cet ordinateur n’ont pas pu être lus.') }) })
        return () => { dead = true }
      }, [pcId])
      const post = async (body) => {
        setBusy(true); setError('')
        const j = await kbEnvJson(url, { workspaceId: wid, ...body })
        if (!alive.current) return j
        setBusy(false)
        if (j.ok === true) setData(j); else setError(kbEnvError(j.error, j.at))
        return j
      }
      const list = machines === null ? [] : machines.list
      const start = (env) => {
        const first = list[0]
        setDraft(env !== null ? JSON.parse(JSON.stringify(env)) : { name: '', computer: first === undefined ? { id: '', name: '' } : { id: first.id, name: first.name }, repos: [], context: { instructions: true, memory: true }, variables: [], script: '' })
        setOpen('machine'); setError(''); setAsking(false); setAdd({ repo: '', branch: '', host: '', name: '', value: '' })
      }
      const change = (patch) => { setError(''); setDraft((d) => ({ ...d, ...patch })) }
      const leave = () => { setDraft(null); setError(''); setAsking(false) }
      const save = async () => {
        if (busy) return
        // What is typed in a line and not added yet is part of what the person sees: it is added by Save.
        const env = { ...draft, repos: add.repo.trim() === '' ? draft.repos : draft.repos.concat([{ repo: add.repo, branch: add.branch }]), variables: add.name.trim() === '' ? draft.variables : draft.variables.concat([{ name: add.name.trim(), value: add.value }]) }
        const j = await post({ op: 'save', environment: env })
        if (j.ok !== true || !alive.current) return
        const told = kbEnvComputerChange(pc.now, pc.next)
        if (Object.keys(told).length > 0) {
          setBusy(true)
          const r = await kbEnvJson('/kybernos-cloud/computers/settings/set', { id: pc.id, ...told })
          if (!alive.current) return
          setBusy(false)
          if (r.ok !== true) {
            // The environment is saved, its computer is not: the page stays here, on what was saved.
            setDraft({ ...j.environments.find((e) => e.id === j.saved) }); setAdd({ repo: '', branch: '', host: '', name: '', value: '' })
            setOpen(told.network !== undefined ? 'network' : 'machine')
            setError(kbe('The environment is saved, but the computer was not changed. ', 'L’environnement est enregistré, mais l’ordinateur n’a pas changé. ') + kbEnvError(r.error))
            return
          }
          setPc({ id: pc.id, now: r.computer, next: r.computer, error: '' })
        }
        leave()
      }
      const remove = async () => { const j = await post({ op: 'remove', id: draft.id }); if (j.ok === true && alive.current) leave() }
      const icon = (n, size) => h(KbDynIcon, { name: n, size: size || 16 })
      const sub = (...x) => h('span', { className: 'kbprojectv2-sub', style: { margin: 0 } }, ...x)
      const gone = (id) => machines !== null && machines.failed !== true && !list.some((c) => c.id === id)
      const shown = (repo) => repo.repo.split('/')[1] + (repo.branch !== '' ? ' @ ' + repo.branch : '')
      const problem = error === '' ? null : h('div', { className: 'kbenv-err', role: 'alert', 'data-kb': 'env-error' }, error)

      if (draft === null) {
        const envs = data === null ? [] : data.environments
        const none = machines !== null && (machines.connected !== true || (machines.failed !== true && list.length === 0))
        const canAdd = data !== null && machines !== null && list.length > 0
        return h('section', { className: 'kbprojectv2-stack kbenv', 'data-kb': 'project-environments' }, h('style', null, kbEnvStyles),
          h('div', { className: 'kbprojectv2-line kbwsh' },
            kbWsTitle(kbe('Environment', 'Environnement'), kbe('How a cloud computer works on this workspace: the code, the context, the network.', 'Comment un ordinateur cloud travaille sur cet espace : le code, le contexte, le réseau.')),
            envs.length > 0 ? kbWsAction('env-new', kbe('New environment', 'Nouvel environnement'), () => start(null), 'kb8-primary', 'plus', !canAdd || busy) : null),
          problem,
          data === null ? (error === '' ? sub(kbe('Loading…', 'Chargement…')) : kbWsAction('env-retry', kbe('Try again', 'Réessayer'), () => { setError(''); setReload((x) => x + 1) }))
          : envs.length === 0
            ? h('div', { className: 'kbenv-empty', 'data-kb': 'env-empty' }, icon('container', 28), h('strong', null, kbe('No environment yet', 'Pas encore d’environnement')),
                sub(none ? (machines.connected !== true ? kbe('Connect this app to Kybernos Cloud first.', 'Connecte d’abord cette app à Kybernos Cloud.') : kbe('You need a cloud computer first. Create one in Kybernos Cloud.', 'Il te faut d’abord un ordinateur cloud. Crées-en un dans Kybernos Cloud.'))
                  : machines !== null && machines.failed && list.length === 0 ? kbe('Your cloud computers could not be read.', 'Tes ordinateurs cloud n’ont pas pu être lus.')
                    : kbe('Without one, a cloud task gets your message and the files you attach.', 'Sans lui, une tâche cloud reçoit ton message et les fichiers joints.')),
                none || (machines !== null && machines.failed && list.length === 0) ? kbWsAction('env-again', kbe('Check again', 'Vérifier à nouveau'), () => setReload((x) => x + 1)) : kbWsAction('env-new', kbe('New environment', 'Nouvel environnement'), () => start(null), 'kb8-primary', 'plus', !canAdd))
            : h(React.Fragment, null,
                h('div', { className: 'kb8-rows', style: { margin: 0 } }, envs.map((e) => h('div', { key: e.id, className: 'kb8-row', 'data-kb': 'env-row' },
                  h('span', { className: 'kbprojectv2-ico' }, icon('container', 18)),
                  h('div', { className: 'kbprojectv2-info' },
                    h('div', { className: 'kbenv-nm' }, h('strong', null, e.name), data.default === e.id ? h('span', { className: 'kbenv-pill' }, kbe('Default', 'Par défaut')) : null, gone(e.computer.id) ? h('span', { className: 'kbenv-pill' }, kbe('Computer deleted', 'Ordinateur supprimé')) : null),
                    h('div', { className: 'kbprojectv2-sub' }, ((list.find((c) => c.id === e.computer.id) || e.computer).name || 'Cloud Computer') + ' · ' + (e.repos.length > 0 ? e.repos.map(shown).join(', ') : kbe('No repository', 'Aucun dépôt')))),
                  h('div', { className: 'kbenv-act' }, kbWsAction('env-edit', kbe('Edit', 'Modifier'), () => start(e), 'kbprojectv2-source-link', 'pencil', busy),
                    data.default === e.id ? null : kbWsAction('env-default', kbe('Make default', 'Par défaut'), () => { void post({ op: 'choose', id: e.id }) }, 'kbprojectv2-source-link', null, busy))))),
                h('div', { className: 'kbprojectv2-line' }, h('span', { className: 'kbenv-g' }, sub(data.cloud === true ? kbe('The chats of this workspace work in the default environment, unless you choose another place in the chat.', 'Les chats de cet espace travaillent dans l’environnement par défaut, sauf si tu choisis un autre endroit dans le chat.')
                  : kbe('The chats of this workspace work on this computer, unless you choose an environment with “Works on” in the chat.', 'Les chats de cet espace travaillent sur cet ordinateur, sauf si tu choisis un environnement avec « Travaille sur » dans le chat.'))),
                  kbWsAction('env-place', data.cloud === true ? kbe('Work on this computer', 'Travailler sur cet ordinateur') : kbe('Work in the default environment', 'Travailler dans l’environnement par défaut'), () => { void post({ op: 'choose', cloud: data.cloud !== true }) }, 'kbprojectv2-source-link', data.cloud === true ? 'monitor' : 'container', busy))))
      }

      const net = pc.next === null ? null : pc.next.network
      const told = kbEnvComputerChange(pc.now, pc.next)
      const setMachine = (patch) => { setError(''); setPc((x) => ({ ...x, next: { ...x.next, ...patch } })) }
      const netLabel = net === null ? '—' : net.mode === 'closed' ? kbe('None', 'Aucun') : net.mode === 'public' ? kbe('Full internet', 'Internet complet') : kbe('Limited', 'Limité') + ' · ' + net.allow.length
      const modeLabel = { sleep: kbe('Sleeps when idle', 'Dort sans travail'), always: kbe('Always awake', 'Toujours éveillé') }
      const pcName = draft.computer.name || 'Cloud Computer'
      const drop = (key, i, label) => h('button', { type: 'button', className: 'kbenv-ib', 'aria-label': kbe('Remove', 'Retirer') + ' ' + label, title: kbe('Remove', 'Retirer') + ' ' + label, onClick: () => change({ [key]: draft[key].filter((x, n) => n !== i) }) }, icon('trash-2'))
      const warn = (key, text, action) => h('div', { className: 'kbenv-warn', role: 'status', 'data-kb': 'env-warn-' + key }, icon('circle-alert'), h('span', { className: 'kbenv-g' }, text), action || null)
      const input = (key, label, props) => h('input', { className: 'kbprojectv2-field', value: add[key], 'aria-label': label, placeholder: label, autoComplete: 'off', spellCheck: false, 'data-kb': 'env-add-' + key, onChange: (e) => { const v = e.target.value; setError(''); setAdd((x) => ({ ...x, [key]: v })) }, ...props })
      const form = (submit, ...children) => h('form', { className: 'kbenv-ln', onSubmit: (e) => { e.preventDefault(); submit() } }, ...children, h('button', { type: 'submit', className: 'kbprojectv2-btn' }, kbe('Add', 'Ajouter')))
      const addRepo = () => { if (add.repo.trim() !== '') { change({ repos: draft.repos.concat([{ repo: add.repo.trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//, '').replace(/(?:\.git)?\/?$/, ''), branch: add.branch.trim() }]) }); setAdd((x) => ({ ...x, repo: '', branch: '' })) } }
      const addVariable = () => { if (add.name.trim() !== '') { change({ variables: draft.variables.concat([{ name: add.name.trim(), value: add.value }]) }); setAdd((x) => ({ ...x, name: '', value: '' })) } }
      const allow = (hosts) => setMachine({ network: { mode: 'list', allow: (net.mode === 'list' ? net.allow : []).concat(hosts).filter((x, i, all) => all.indexOf(x) === i) } })
      const addHost = () => { const host = add.host.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); if (host !== '') { allow([host]); setAdd((x) => ({ ...x, host: '' })) } }
      const section = (key, ico, title, value, body) => h('div', { className: 'kbenv-sec', key, 'data-kb': 'env-section-' + key },
        h('button', { type: 'button', className: 'kbenv-sh', 'aria-expanded': open === key ? 'true' : 'false', onClick: () => setOpen(open === key ? '' : key) }, h('span', { className: 'kbprojectv2-ico' }, icon(ico, 18)), h('b', null, title), h('span', { className: 'kbenv-v' }, value), icon('chevron-down')),
        open === key ? h('div', { className: 'kbenv-body' }, ...body()) : null)
      const reading = pc.error !== '' ? h('div', { className: 'kbenv-err', role: 'alert' }, pc.error) : sub(draft.computer.id === '' ? kbe('Choose a cloud computer first.', 'Choisis d’abord un ordinateur cloud.') : kbe('Reading this computer…', 'Lecture de cet ordinateur…'))
      const allOn = (text) => kbe('This is a setting of ' + pcName + ' itself: it changes for everything that runs on it. ', 'C’est un réglage de ' + pcName + ' lui-même : il change pour tout ce qui y tourne. ') + text
      const missing = net !== null && net.mode === 'list' ? KB_ENV_HOSTS.filter((x) => net.allow.indexOf(x) < 0) : []
      return h('section', { className: 'kbprojectv2-stack kbenv', 'data-kb': 'project-environment-edit' }, h('style', null, kbEnvStyles),
        h('div', { className: 'kbprojectv2-line' }, kbWsAction('env-back', kbe('All environments', 'Tous les environnements'), leave, 'kbprojectv2-source-link', 'arrow-left', busy)),
        h('label', { className: 'kbenv-f' }, kbe('Name', 'Nom'), h('input', { className: 'kbprojectv2-field', value: draft.name, maxLength: 60, 'data-kb': 'env-name', placeholder: kbe('Website', 'Site web'), onChange: (e) => change({ name: e.target.value }) })),
        h('div', { className: 'kb8-rows', style: { margin: 0 } },
          section('machine', 'cpu', kbe('Machine', 'Machine'), pcName + (pc.next === null ? '' : ' · ' + modeLabel[pc.next.mode]), () => [
            h('label', { className: 'kbenv-f', key: 'pc' }, kbe('Cloud computer', 'Ordinateur cloud'), h('select', { className: 'kbprojectv2-field', value: draft.computer.id, 'data-kb': 'env-computer', onChange: (e) => { const c = list.find((x) => x.id === e.target.value); if (c !== undefined) change({ computer: { id: c.id, name: c.name } }) } },
              list.some((c) => c.id === draft.computer.id) ? null : h('option', { value: draft.computer.id }, draft.computer.id === '' ? '—' : pcName + (gone(draft.computer.id) ? ' (' + kbe('deleted', 'supprimé') + ')' : '')), list.map((c) => h('option', { key: c.id, value: c.id }, c.name)))),
            pc.next === null ? h('div', { key: 'r' }, reading) : h('div', { key: 'modes', className: 'kbenv-modes', role: 'radiogroup', 'aria-label': kbe('When it is awake', 'Quand il est éveillé') },
              [['sleep', kbe('Wakes for a task, then goes back to sleep.', 'Se réveille pour une tâche, puis se rendort.')], ['always', kbe('Starts at once, day and night.', 'Démarre tout de suite, jour et nuit.')]].map((m) => h('button', { type: 'button', key: m[0], role: 'radio', 'aria-checked': pc.next.mode === m[0] ? 'true' : 'false', 'data-kb': 'env-mode-' + m[0], onClick: () => setMachine({ mode: m[0] }) }, h('b', null, modeLabel[m[0]]), h('small', null, m[1]))),
              h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', disabled: true, 'data-kb': 'env-mode-task' }, h('b', null, kbe('One per task', 'Une par tâche')), h('small', null, kbe('Not available yet.', 'Pas encore disponible.')))),
            told.mode === undefined ? null : h('div', { key: 'w' }, warn('mode', allOn('')))]),
          section('repos', 'git-branch', kbe('Repositories', 'Dépôts'), draft.repos.length > 0 ? draft.repos.map(shown).join(', ') : kbe('None', 'Aucun'), () => [
            ...draft.repos.map((r, i) => h('div', { className: 'kbenv-ln', key: r.repo + i, 'data-kb': 'env-repo' }, h('span', { className: 'kbenv-g' }, h('strong', null, r.repo), h('br'), sub(r.branch === '' ? kbe('Starts from the default branch', 'Part de la branche par défaut') : kbe('Starts from ', 'Part de ') + r.branch)), drop('repos', i, r.repo))),
            draft.repos.length >= 5 ? null : h(React.Fragment, { key: 'add' }, form(addRepo, input('repo', kbe('owner/name', 'propriétaire/nom')), input('branch', kbe('Branch (main)', 'Branche (main)')))),
            h('div', { key: 's' }, sub(kbe('Kaby gets a fresh copy for each task and works on a new branch. You approve the merge. A private repository needs a GitHub access already set up on the computer.', 'Kaby prend une copie neuve pour chaque tâche et travaille sur une nouvelle branche. Tu approuves la fusion. Un dépôt privé demande un accès GitHub déjà en place sur l’ordinateur.'))),
            draft.repos.length > 0 && kbEnvReaches(net, 'github.com') === false ? h('div', { key: 'w' }, warn('github', pcName + kbe(' cannot reach github.com.', ' ne peut pas joindre github.com.'), kbWsAction('env-allow-github', kbe('Allow it', 'L’autoriser'), () => { allow(['github.com']); setOpen('network') }))) : null]),
          section('context', 'scroll-text', kbe('Context', 'Contexte'), [draft.context.instructions ? kbt('kbui.instructions') : '', draft.context.memory ? kbe('Memory', 'Mémoire') : ''].filter((x) => x !== '').join(', ') || kbe('None', 'Aucun'), () => [
            ...[['instructions', kbt('kbui.instructions')], ['memory', kbe('Memory', 'Mémoire')]].map((c) => h('div', { className: 'kbenv-ln', key: c[0] }, h('label', { className: 'kbenv-ck kbenv-g' }, h('input', { type: 'checkbox', checked: draft.context[c[0]], 'data-kb': 'env-context-' + c[0], onChange: (e) => change({ context: { ...draft.context, [c[0]]: e.target.checked } }) }), c[1]))),
            h('div', { key: 's' }, sub(kbe('Read from the other tabs of this workspace when a task starts. The folders of Details and the documents stay on this computer: attach the files a task needs in the chat.', 'Lu dans les autres onglets de cet espace quand une tâche démarre. Les dossiers de Détails et les documents restent sur cet ordinateur : joins dans le chat les fichiers dont une tâche a besoin.')))]),
          section('network', 'globe', kbe('Network', 'Réseau'), netLabel, () => net === null ? [h('div', { key: 'r' }, reading)] : [
            h('div', { key: 'seg', className: 'kbenv-seg', role: 'radiogroup', 'aria-label': kbe('Network', 'Réseau') }, [['closed', kbe('None', 'Aucun')], ['list', kbe('Limited', 'Limité')], ['public', kbe('Full', 'Complet')]].map((m) => h('button', { type: 'button', key: m[0], role: 'radio', 'aria-checked': net.mode === m[0] ? 'true' : 'false', 'data-kb': 'env-net-' + m[0], onClick: () => setMachine({ network: { mode: m[0], allow: net.allow } }) }, m[1]))),
            net.mode !== 'list' ? null : h(React.Fragment, { key: 'list' },
              net.allow.length === 0 ? null : h('div', { className: 'kbenv-chips' }, net.allow.map((x) => h('span', { key: x }, x, h('button', { type: 'button', className: 'kbenv-ib', 'aria-label': kbe('Remove', 'Retirer') + ' ' + x, onClick: () => setMachine({ network: { mode: 'list', allow: net.allow.filter((y) => y !== x) } }) }, icon('x', 13))))),
              form(addHost, input('host', 'api.example.com')),
              missing.length === 0 ? null : h('div', null, kbWsAction('env-allow-packages', kbe('Add GitHub and package managers', 'Ajouter GitHub et les gestionnaires de paquets'), () => allow(missing), 'kbprojectv2-btn', 'plus'))),
            told.network === undefined ? null : h('div', { key: 'w' }, warn('network', allOn(kbe('Saving starts it again: what it is doing now stops.', 'Enregistrer le redémarre : ce qu’il fait maintenant s’arrête.'))))]),
          section('variables', 'settings-2', kbe('Variables', 'Variables'), draft.variables.length > 0 ? String(draft.variables.length) : kbe('None', 'Aucune'), () => [
            ...draft.variables.map((v, i) => h('div', { className: 'kbenv-ln', key: v.name + i, 'data-kb': 'env-variable' }, h('code', { className: 'kbenv-g' }, v.name + '=' + v.value), drop('variables', i, v.name))),
            h(React.Fragment, { key: 'add' }, form(addVariable, input('name', 'NAME', { 'aria-label': kbe('Variable name', 'Nom de la variable') }), input('value', kbe('value', 'valeur'), { 'aria-label': kbe('Variable value', 'Valeur de la variable'), maxLength: 500 }))),
            h('div', { key: 's' }, sub(kbe('Kaby can read these values. Put passwords and keys in the Vault.', 'Kaby peut lire ces valeurs. Mets les mots de passe et les clés dans le Coffre.')))]),
          section('vault', 'vault', kbe('Vault', 'Coffre'), kbe('In its own tab', 'Dans son onglet'), () => [
            h('div', { key: 's' }, sub(kbe('What is turned on in the Vault tab is used without Kaby seeing the value. The Vault stays on your computer: keep it on while a task needs a key.', 'Ce qui est activé dans l’onglet Coffre s’utilise sans que Kaby voie la valeur. Le Coffre reste sur ton ordinateur : laisse-le allumé tant qu’une tâche a besoin d’une clé.'))),
            h('div', { key: 'b' }, kbWsAction('env-vault', kbe('Open the Vault tab', 'Ouvrir l’onglet Coffre'), () => goTab(kbe('Vault', 'Coffre')), 'kbprojectv2-btn', 'vault'))]),
          section('script', 'terminal', kbe('Setup script', 'Script d’installation'), draft.script.trim() !== '' ? kbe('Set', 'Défini') : kbe('None', 'Aucun'), () => [
            h('textarea', { key: 't', className: 'kbprojectv2-field kbenv-script', value: draft.script, maxLength: 4000, spellCheck: false, placeholder: 'npm ci', 'aria-label': kbe('Setup script', 'Script d’installation'), 'data-kb': 'env-script', onChange: (e) => change({ script: e.target.value }) }),
            h('div', { key: 's' }, sub(kbe('Kaby runs it at the start of each task, once the code is there. A task lasts 10 minutes at most, setup included.', 'Kaby le lance au début de chaque tâche, une fois le code en place. Une tâche dure 10 minutes au plus, installation comprise.')))])),
        asking ? h('div', { className: 'kbenv-foot', role: 'alertdialog', 'aria-label': kbe('Delete this environment?', 'Supprimer cet environnement ?') }, problem, h('span', { className: 'kbenv-left' }, kbe('Delete “' + draft.name + '”? The computer and the branches on GitHub stay.', 'Supprimer « ' + draft.name + ' » ? L’ordinateur et les branches sur GitHub restent.')), kbWsAction('env-keep', kbe('Cancel', 'Annuler'), () => setAsking(false), null, null, busy), kbWsAction('env-delete-ok', kbe('Delete', 'Supprimer'), () => { void remove() }, 'kb8-primary', null, busy))
          : h('div', { className: 'kbenv-foot' }, problem, draft.id === undefined ? null : kbWsAction('env-delete', kbe('Delete', 'Supprimer'), () => setAsking(true), 'kbprojectv2-source-link kbenv-left', 'trash-2', busy), kbWsAction('env-cancel', kbe('Cancel', 'Annuler'), leave, null, null, busy), kbWsAction('env-save', busy ? kbe('Saving…', 'Enregistrement…') : kbe('Save', 'Enregistrer'), () => { void save() }, 'kb8-primary', null, busy)))
    }
