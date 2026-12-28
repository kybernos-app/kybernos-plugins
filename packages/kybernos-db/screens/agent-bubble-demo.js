/* Local host page wiring for agent-bubble-demo.html. It only reads the saved
 * bubble draft from this browser (the kb.agent-bubble.v1: key passed in the
 * hash) or values typed in the preview hash, then hands them to the widget.
 * It never writes storage, never calls the network and never renders markup. */
(function () {
  'use strict'
  var D = document
  var W = window
  var api = W.KybernosAgentBubble
  if (!api || typeof api.mount !== 'function' || typeof api.update !== 'function') return
  var PREFIX = 'kb.agent-bubble.v1:'

  function params() {
    try { return new URLSearchParams(String(W.location && W.location.hash || '').replace(/^#/, '')) }
    catch (e) { return null }
  }

  function savedDraft(key) {
    if (typeof key !== 'string' || key.indexOf(PREFIX) !== 0) return null
    try {
      var value = JSON.parse(W.localStorage.getItem(key) || 'null')
      return value && typeof value === 'object' ? value : null
    } catch (e) { return null }
  }

  function config() {
    var p = params()
    var asked = p ? p.get('lang') : null
    var lang = asked === 'fr' ? 'fr' : asked === 'en' ? 'en' : (D.documentElement.lang === 'fr' ? 'fr' : 'en')
    var draft = savedDraft(p ? p.get('key') : null)
    var name = p && p.get('name') ? p.get('name') : ''
    var greeting = p && p.get('greeting') !== null ? p.get('greeting') : (draft && typeof draft.greeting === 'string' ? draft.greeting : '')
    var position = p && p.get('position') !== null ? p.get('position') : (draft && typeof draft.position === 'string' ? draft.position : '')
    return { name: name, greeting: greeting, position: position, lang: lang }
  }

  function apply(first) {
    var cfg = api.normalize(config())
    var p = params()
    var embed = !!(p && p.get('embed') === '1')
    D.documentElement.lang = cfg.lang
    D.documentElement.classList.toggle('embed', embed)
    if (D.body) D.body.classList.toggle('embed', embed)
    var title = { fr: 'Aperçu local de la bulle — ', en: 'Agent bubble local preview — ' }
    if (typeof D.title === 'string' || first) D.title = (cfg.lang === 'fr' ? title.fr : title.en) + cfg.name
    if (first) api.mount(cfg)
    else api.update(cfg)
  }

  apply(true)
  if (typeof W.addEventListener === 'function') W.addEventListener('hashchange', function () { apply(false) })
})()
