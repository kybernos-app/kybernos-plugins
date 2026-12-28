/* Kybernos agent bubble — a private, local-only preview widget for an agent's saved draft.
 *
 * Embed it in a local test page (see agent-bubble-demo.html):
 *   <script src="/kybernos-db/screens/agent-bubble.js"
 *           data-agent-bubble data-name="Nora" data-greeting="Hi!"
 *           data-position="right" data-lang="en" async></script>
 *
 * It renders one launcher and one preview panel in its own open shadow root.
 * What it does not do is the point: it never sends or fetches a message, never
 * touches storage or cookies, never writes HTML from configuration, and never
 * reaches outside its shadow root. Sending needs a private chat backend that
 * this draft does not have yet; the panel says so instead of faking a reply.
 */
(function () {
  'use strict'
  var W = typeof window !== 'undefined' ? window : null
  if (!W || W.KybernosAgentBubble) return
  var D = W.document
  if (!D || typeof D.createElement !== 'function') return

  var VERSION = '1.0.0'
  var DEFAULT_GREETING = { en: 'Hi, how can I help?', fr: 'Bonjour, comment puis-je t’aider ?' }
  var LABELS = {
    en: {
      open: 'Open chat preview', close: 'Close', preview: 'Private preview', dialog: 'Chat preview',
      previewNote: 'Local preview — no messages are sent.', placeholder: 'Write a message…', send: 'Send',
      notSent: 'Not sent: no chat service is connected to this preview.', empty: 'Type a message first.', input: 'Message (preview only)',
    },
    fr: {
      open: 'Ouvrir l’aperçu de la discussion', close: 'Fermer', preview: 'Aperçu privé', dialog: 'Aperçu de la discussion',
      previewNote: 'Aperçu local — aucun message n’est envoyé.', placeholder: 'Écris un message…', send: 'Envoyer',
      notSent: 'Non envoyé : aucun service de discussion n’est relié à cet aperçu.', empty: 'Écris d’abord un message.', input: 'Message (aperçu seulement)',
    },
  }
  var CSS = ''
    + ':host{all:initial}'
    + '.kab-launcher{position:fixed;bottom:20px;right:20px;width:56px;height:56px;border-radius:50%;border:0;padding:0;margin:0;background:#2f6b54;color:#fff;cursor:pointer;display:grid;place-items:center;box-shadow:0 4px 14px rgba(0,0,0,.28);z-index:2147483000;font:600 22px/1 system-ui,sans-serif}'
    + ':host([data-side="left"]) .kab-launcher{left:20px;right:auto}'
    + '.kab-launcher:hover{background:#275b47}'
    + '.kab-panel{position:fixed;bottom:88px;right:20px;width:min(380px,calc(100vw - 24px));height:min(560px,calc(100vh - 110px));box-sizing:border-box;background:#fff;color:#17211c;border-radius:16px;overflow:hidden;box-shadow:0 12px 40px rgba(0,0,0,.28);z-index:2147483000;display:flex;flex-direction:column;font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}'
    + '.kab-panel[hidden]{display:none}'
    + ':host([data-side="left"]) .kab-panel{left:20px;right:auto}'
    + '.kab-head{display:flex;align-items:center;gap:8px;padding:12px 12px 12px 16px;background:#2f6b54;color:#fff;flex:none}'
    + '.kab-who{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}'
    + '.kab-name{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.kab-badge{font-size:11px;font-weight:500;opacity:.86;letter-spacing:.01em}'
    + '.kab-x{flex:none;width:32px;height:32px;border:0;border-radius:50%;background:rgba(255,255,255,.16);color:#fff;cursor:pointer;font:600 18px/1 system-ui,sans-serif;display:grid;place-items:center;padding:0;margin:0}'
    + '.kab-x:hover{background:rgba(255,255,255,.28)}'
    + '.kab-x:focus-visible,.kab-launcher:focus-visible,.kab-send:focus-visible,.kab-input:focus-visible{outline:3px solid #9fd3b9;outline-offset:2px}'
    + '.kab-body{flex:1;min-height:0;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:12px;background:#fff}'
    + '.kab-greeting{margin:0;padding:10px 12px;border-radius:12px 12px 12px 4px;background:#eef4f1;color:#1b2a22;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;line-height:1.45;align-self:flex-start;max-width:92%}'
    + '.kab-form{margin-top:auto;display:flex;gap:8px;align-items:center}'
    + '.kab-input{flex:1;min-width:0;border:1px solid #cfd8d3;border-radius:10px;padding:9px 10px;font:inherit;color:#17211c;background:#fff;outline:none;margin:0}'
    + '.kab-input:focus{border-color:#2f6b54}'
    + '.kab-send{border:0;border-radius:10px;padding:9px 12px;margin:0;font:inherit;font-weight:600;background:#2f6b54;color:#fff;cursor:pointer;white-space:nowrap}'
    + '.kab-send:hover{background:#275b47}'
    + '.kab-status{min-height:1.3em;margin:0;font-size:11.5px;line-height:1.4;color:#5b3b00;overflow-wrap:anywhere}'
    + '.kab-note{margin:0;padding:9px 16px;border-top:1px solid #e7ece9;color:#5c6b63;font-size:11px;line-height:1.35;background:#fafcfb;flex:none}'
    + '@media (max-width:480px){.kab-panel,:host([data-side="left"]) .kab-panel{inset:0;width:100%;height:100%;border-radius:0}:host([data-open="true"]) .kab-launcher{display:none}}'
    + '@media (prefers-color-scheme:dark){.kab-panel,.kab-body{background:#1b2420;color:#f5faf7}.kab-greeting{background:#314b40;color:#f4faf6}.kab-input{background:#242f2a;color:#fff;border-color:#789688}.kab-input::placeholder{color:#c1d3c9}.kab-status{color:#ffd69a}.kab-note{background:#202d27;color:#c3d6cb;border-color:#485c53}}'
    + '@media (prefers-reduced-motion:no-preference){.kab-panel:not([hidden]){animation:kabrise .18s ease-out}@keyframes kabrise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}}'

  var state = { mounted: false, host: null, root: null, cfg: null, open: false, launcher: null, panel: null, closeBtn: null, title: null, badge: null, greeting: null, form: null, input: null, sendBtn: null, status: null, note: null, onKey: null }

  function normalize(input) {
    var src = input && typeof input === 'object' ? input : {}
    var lang = src.lang === 'fr' ? 'fr' : 'en'
    var name = typeof src.name === 'string' ? src.name.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
    var greeting = typeof src.greeting === 'string' ? src.greeting.replace(/\r\n?/g, '\n').trim().slice(0, 200) : ''
    var position = src.position === 'left' ? 'left' : 'right'
    return {
      name: name || (lang === 'fr' ? 'Assistant IA' : 'AI assistant'),
      greeting: greeting || DEFAULT_GREETING[lang],
      position: position,
      lang: lang,
    }
  }

  function make(tag, cls) {
    var n = D.createElement(tag)
    if (cls) n.className = cls
    return n
  }

  function chatIcon() {
    var ns = 'http://www.w3.org/2000/svg'
    var svg = typeof D.createElementNS === 'function' ? D.createElementNS(ns, 'svg') : D.createElement('svg')
    svg.setAttribute('width', '24')
    svg.setAttribute('height', '24')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '2')
    svg.setAttribute('stroke-linecap', 'round')
    svg.setAttribute('stroke-linejoin', 'round')
    svg.setAttribute('aria-hidden', 'true')
    var path = typeof D.createElementNS === 'function' ? D.createElementNS(ns, 'path') : D.createElement('path')
    path.setAttribute('d', 'M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.5 8.5 0 1 1 16.1-3.8z')
    svg.appendChild(path)
    return svg
  }

  function attachCss(root) {
    try {
      if (typeof W.CSSStyleSheet === 'function' && 'adoptedStyleSheets' in root) {
        var sheet = new W.CSSStyleSheet()
        sheet.replaceSync(CSS)
        root.adoptedStyleSheets = [sheet]
        return
      }
    } catch (e) { /* fall back to a style element */ }
    var st = make('style')
    st.textContent = CSS
    root.appendChild(st)
  }

  function setStatus(text) {
    if (state.status) state.status.textContent = text || ''
  }

  function setOpen(open, returnFocus) {
    if (!state.mounted) return
    state.open = !!open
    state.panel.hidden = !state.open
    state.launcher.setAttribute('aria-expanded', state.open ? 'true' : 'false')
    if (state.open) state.host.setAttribute('data-open', 'true')
    else state.host.removeAttribute('data-open')
    if (state.open) {
      if (state.input && typeof state.input.focus === 'function') state.input.focus()
    } else if (returnFocus && state.launcher && typeof state.launcher.focus === 'function') {
      state.launcher.focus()
    }
  }

  function submit() {
    if (!state.mounted) return
    var labels = LABELS[state.cfg.lang]
    var text = state.input ? String(state.input.value || '').trim() : ''
    if (state.input) state.input.value = ''
    setStatus(text ? labels.notSent : labels.empty)
    if (state.input && typeof state.input.focus === 'function') state.input.focus()
  }

  function applyConfig(cfg) {
    var labels = LABELS[cfg.lang]
    state.cfg = cfg
    state.host.setAttribute('data-side', cfg.position)
    state.title.textContent = cfg.name
    state.badge.textContent = labels.preview
    state.greeting.textContent = cfg.greeting
    state.note.textContent = labels.previewNote
    state.input.setAttribute('placeholder', labels.placeholder)
    state.input.setAttribute('aria-label', labels.input)
    state.sendBtn.textContent = labels.send
    state.closeBtn.setAttribute('aria-label', labels.close)
    state.launcher.setAttribute('aria-label', labels.open)
    state.panel.setAttribute('aria-label', cfg.name + ' — ' + labels.dialog)
    setStatus('')
  }

  function build() {
    var body = D.body || D.documentElement
    if (!body || typeof body.appendChild !== 'function') return false
    var host = make('div')
    host.setAttribute('data-kybernos-agent-bubble', '')
    var root = typeof host.attachShadow === 'function' ? host.attachShadow({ mode: 'open' }) : null
    if (!root) return false
    attachCss(root)

    var launcher = make('button', 'kab-launcher')
    launcher.type = 'button'
    launcher.setAttribute('aria-haspopup', 'dialog')
    launcher.setAttribute('aria-expanded', 'false')
    launcher.setAttribute('aria-controls', 'kab-panel')
    launcher.appendChild(chatIcon())
    launcher.addEventListener('click', function () { setOpen(!state.open, false) })

    var panel = make('section', 'kab-panel')
    panel.id = 'kab-panel'
    panel.hidden = true
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('tabindex', '-1')

    var head = make('header', 'kab-head')
    var who = make('div', 'kab-who')
    var title = make('strong', 'kab-name')
    var badge = make('span', 'kab-badge')
    who.appendChild(title)
    who.appendChild(badge)
    var closeBtn = make('button', 'kab-x')
    closeBtn.type = 'button'
    var glyph = make('span')
    glyph.setAttribute('aria-hidden', 'true')
    glyph.textContent = '×'
    closeBtn.appendChild(glyph)
    closeBtn.addEventListener('click', function () { setOpen(false, true) })
    head.appendChild(who)
    head.appendChild(closeBtn)

    var bodyEl = make('div', 'kab-body')
    var greeting = make('p', 'kab-greeting')
    var form = make('form', 'kab-form')
    var input = make('input', 'kab-input')
    input.type = 'text'
    input.autocomplete = 'off'
    input.maxLength = 500
    var sendBtn = make('button', 'kab-send')
    sendBtn.type = 'submit'
    form.appendChild(input)
    form.appendChild(sendBtn)
    form.addEventListener('submit', function (e) { if (e && typeof e.preventDefault === 'function') e.preventDefault(); submit() })
    var statusEl = make('p', 'kab-status')
    statusEl.setAttribute('role', 'status')
    statusEl.setAttribute('aria-live', 'polite')
    bodyEl.appendChild(greeting)
    bodyEl.appendChild(form)
    bodyEl.appendChild(statusEl)
    var note = make('p', 'kab-note')

    panel.appendChild(head)
    panel.appendChild(bodyEl)
    panel.appendChild(note)
    root.appendChild(panel)
    root.appendChild(launcher)
    body.appendChild(host)

    var onKey = function (e) {
      if (state.open && e && e.key === 'Escape') {
        if (typeof e.preventDefault === 'function') e.preventDefault()
        setOpen(false, true)
      }
    }
    if (typeof D.addEventListener === 'function') D.addEventListener('keydown', onKey)
    state = { mounted: true, host: host, root: root, cfg: null, open: false, launcher: launcher, panel: panel, closeBtn: closeBtn, title: title, badge: badge, greeting: greeting, form: form, input: input, sendBtn: sendBtn, status: statusEl, note: note, onKey: onKey }
    return true
  }

  function mount(config) {
    if (!state.mounted && !build()) return false
    applyConfig(normalize(config))
    return true
  }

  function update(config) {
    if (!state.mounted) return mount(config)
    if (state.open) setOpen(false, false)
    applyConfig(normalize(config))
    return true
  }

  function unmount() {
    if (state.mounted) {
      if (typeof D.removeEventListener === 'function' && state.onKey) D.removeEventListener('keydown', state.onKey)
      if (state.host && state.host.parentNode && typeof state.host.parentNode.removeChild === 'function') state.host.parentNode.removeChild(state.host)
      else if (state.host && typeof state.host.remove === 'function') state.host.remove()
    }
    state = { mounted: false, host: null, root: null, cfg: null, open: false, launcher: null, panel: null, closeBtn: null, title: null, badge: null, greeting: null, form: null, input: null, sendBtn: null, status: null, note: null, onKey: null }
  }

  W.KybernosAgentBubble = { version: VERSION, normalize: normalize, mount: mount, update: update, unmount: unmount }

  var script = D.currentScript
  if (script && typeof script.hasAttribute === 'function' && (script.hasAttribute('data-agent-bubble') || script.hasAttribute('data-name') || script.hasAttribute('data-greeting') || script.hasAttribute('data-position') || script.hasAttribute('data-lang'))) {
    var auto = normalize({ name: script.getAttribute('data-name'), greeting: script.getAttribute('data-greeting'), position: script.getAttribute('data-position'), lang: script.getAttribute('data-lang') })
    if (D.body) mount(auto)
    else if (typeof D.addEventListener === 'function') D.addEventListener('DOMContentLoaded', function () { mount(auto) })
  }
})()
