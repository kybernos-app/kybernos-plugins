    // ── typage des livrables ──
    // `tint` et `color` etaient lus par KbArtCard mais absents de cette table :
    // badges et pastilles de type sortaient donc sans couleur. Teintes
    // translucides, pour rester lisibles sur le fond sombre des cartes.
    const KB_ART_TYPES = [
      { id: 'miniapp', label: 'Mini-app', exts: ['miniapp.json'], ico: 'zap', tint: 'rgba(85,99,214,0.16)', color: '#8f9cf0' },
      { id: 'html', label: 'HTML', exts: ['html', 'htm', 'css'], ico: 'file', tint: 'rgba(249,115,22,0.16)', color: '#fdba74' },
      { id: 'js', label: 'JS', exts: ['js', 'mjs', 'cjs', 'ts', 'jsx', 'tsx', 'sh'], ico: 'settings', tint: 'rgba(234,179,8,0.16)', color: '#fde047' },
      { id: 'quiz', label: 'Quiz', exts: ['quiz'], ico: 'target', tint: 'rgba(59,130,246,0.16)', color: '#93c5fd' },
      { id: 'doc', label: 'Doc', exts: ['md', 'markdown', 'txt', 'rst'], ico: 'fileText', tint: 'rgba(99,102,241,0.16)', color: '#a5b4fc' },
      { id: 'deck', label: 'Deck', exts: ['deck'], ico: 'grid', tint: 'rgba(217,70,239,0.16)', color: '#f0abfc' },
      { id: 'cards', label: 'Cards', exts: ['cards'], ico: 'list', tint: 'rgba(34,197,94,0.16)', color: '#86efac' },
      { id: 'resume', label: kbe('Summary'), exts: ['resume'], ico: 'fileText', tint: 'rgba(139,92,246,0.16)', color: '#c4b5fd' },
      { id: 'fiche', label: kbe('Study sheet', 'Fiche'), exts: ['fiche'], ico: 'library', tint: 'rgba(245,158,11,0.16)', color: '#fcd34d' },
      { id: 'engine', label: 'Diagram', exts: ['engine'], ico: 'zap', tint: 'rgba(132,204,22,0.16)', color: '#bef264' },
      { id: 'data', label: 'Data', exts: ['json', 'yaml', 'yml', 'toml', 'lock', 'sha256', 'csv'], ico: 'settings', tint: 'rgba(20,184,166,0.16)', color: '#5eead4' },
      { id: 'image', label: 'Image', exts: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif', 'bmp', 'ico'], ico: 'image', tint: 'rgba(236,72,153,0.16)', color: '#f9a8d4' },
      { id: 'other', label: kbe('Other'), exts: [], ico: 'package', tint: 'rgba(148,163,184,0.16)', color: '#cbd5e1' },
    ]
    // Audio and video files used to read « Other » (Autre): the badge now says what they are. Not in KB_ART_TYPES on purpose: the
    // Audio & Video FAMILY already is the filter tile, so this type must not add a second row to the type picker. Its label is read
    // when drawn (a getter), so it follows the language like the tile does.
    const KB_ART_TYPE_MEDIA = { id: 'media', get label() { return kbt('deliv.type.media') }, exts: [], ico: 'play', tint: 'rgba(14,165,233,0.16)', color: '#7dd3fc' }
    // Un artefact produit par un agent conforme au contrat partage déclare son
    // genre DANS le fichier (« un kind, un titre, des items ») et se nomme donc
    // `<sujet>-quiz.json`. Or l'extension `.json` n'a pas de genre à elle : sans
    // cette table, l'artefact tombe en « Data », l'aperçu reste du JSON brut et
    // le lecteur n'est jamais atteint. Mesuré, contenu identique :
    //   complexite-quiz.quiz → Quiz, 18 items rendus
    //   complexite-quiz.json → Data, aucun lecteur
    // (docs/handoff/studencik/RAPPORT.md, 4.8.)
    // On ne mappe que les genres qui ont un lecteur réel — les autres tombent de
    // toute façon sur <pre>, les mapper changerait le badge sans le rendu.
    const KB_KIND_SUFFIX = { quiz: 'quiz', exam: 'quiz', cards: 'cards', flashcards: 'cards', resume: 'resume', fiche: 'fiche' }
    // Panneau « Choisir les types affichés » (maquette Livrables 29/09) : une
    // case par famille/type — cochée = proposé en filtre. Un type masqué reste
    // dans « Tous » et dans la recherche ; il disparaît seulement des filtres.
    const KbTypePanel = (props) => {
      const defs = Array.isArray(props.defs) === true ? props.defs : []
      const visible = typeof props.visible === 'function' ? props.visible : (() => true)
      const onToggle = typeof props.onToggle === 'function' ? props.onToggle : (() => {})
      const onClose = typeof props.onClose === 'function' ? props.onClose : (() => {})
      const row = (d) => h('label', { key: d.id, className: 'kb-typepanel-row' },
        h('input', { type: 'checkbox', checked: visible(d.id) === true, onChange: (e) => onToggle(d.id, e.target.checked === true), 'aria-label': d.label, style: { width: 16, height: 16, margin: 0, accentColor: 'var(--dsw-alias-brand-primary,#5563d6)', flex: 'none' } }),
        h('span', { className: 'kb-typepanel-thumb kb8-sl-stage' }, d.art),
        h('span', { className: 'kb-typepanel-lab' }, d.label),
        h('span', { className: 'kb-typepanel-cnt' }, String(d.count)))
      return h('div', { className: 'kb-typepanel', 'data-kb': 'type-panel', role: 'dialog', 'aria-label': kbt('deliv.customize.title') },
        h('div', { className: 'kb-typepanel-head' },
          h('div', { className: 'kb-typepanel-top' },
            h('span', { className: 'kb-typepanel-title' }, kbt('deliv.customize.title')),
            h('button', { type: 'button', className: 'kb-typepanel-x', 'data-kb': 'type-panel-close', 'aria-label': kbt('deliv.customize.close'), title: kbt('deliv.customize.close'), onClick: onClose }, Icon('x', 12))),
          h('span', { className: 'kb-typepanel-hint' }, kbt('deliv.customize.hint')),
          (typeof props.visLabel === 'string' && props.visLabel.length > 0 ? h('span', { className: 'kb-typepanel-vis' }, props.visLabel) : null)),
        h('div', { className: 'kb-typepanel-body' },
          h('div', { className: 'kb-typepanel-group' },
            h('span', { className: 'kb-typepanel-grouplab' }, kbt('deliv.customize.families')),
            defs.filter((d) => d.kind === 'fam').map(row)),
          h('div', { className: 'kb-typepanel-group' },
            h('span', { className: 'kb-typepanel-grouplab' }, kbt('deliv.customize.types')),
            defs.filter((d) => d.kind === 'type').map(row))),
        h('div', { className: 'kb-typepanel-foot' },
          h('button', { type: 'button', className: 'kb-typesellink', 'data-kb': 'type-panel-reset', onClick: props.onReset }, kbt('deliv.customize.reset')),
          h('button', { type: 'button', className: 'kb6-btn kb6-btn-primary', 'data-kb': 'type-panel-done', onClick: onClose }, kbt('deliv.customize.done'))))
    }
    // <kb-type-icons:begin> (généré par harmonisation/build-type-icons.mjs — ne pas éditer)
    const KB_TI = {"ids":["cards","chart","code","deck","doc","folder","image","media","miniapp","other","pdf","quiz","sheet","site"],"icons":{"cards":[["rect",{"x":20,"y":8,"width":38,"height":30,"rx":6},"N",null,1],["rect",{"x":6,"y":22,"width":40,"height":32,"rx":6},null,"P",1],["rect",{"x":6,"y":22,"width":40,"height":32,"rx":6},"A","A",0.12],["line",{"x1":14,"y1":32,"x2":26,"y2":32},"B",null,1],["line",{"x1":14,"y1":41,"x2":36,"y2":41},"N",null,1]],"chart":[["path",{"d":"M9 8 V54 H57"},"N",null,1],["rect",{"x":17,"y":34,"width":9,"height":20,"rx":2},"A","A",0.9],["rect",{"x":30,"y":22,"width":9,"height":32,"rx":2},"B","B",0.9],["rect",{"x":43,"y":12,"width":9,"height":42,"rx":2},"A","A",0.45]],"code":[["rect",{"x":6,"y":10,"width":52,"height":44,"rx":6},"A","A",0.12],["path",{"d":"M24 24 L15 32 L24 40"},"B",null,1],["path",{"d":"M40 24 L49 32 L40 40"},"B",null,1],["line",{"x1":35,"y1":21,"x2":29,"y2":43},"N",null,1]],"deck":[["rect",{"x":16,"y":8,"width":42,"height":30,"rx":6},"N",null,1],["rect",{"x":6,"y":18,"width":44,"height":34,"rx":6},null,"P",1],["rect",{"x":6,"y":18,"width":44,"height":34,"rx":6},"A","A",0.12],["line",{"x1":14,"y1":28,"x2":28,"y2":28},"B",null,1],["line",{"x1":14,"y1":36,"x2":40,"y2":36},"N",null,1],["line",{"x1":14,"y1":43,"x2":32,"y2":43},"N",null,1]],"doc":[["rect",{"x":14,"y":8,"width":36,"height":48,"rx":6},"A","A",0.12],["line",{"x1":22,"y1":20,"x2":34,"y2":20},"B",null,1],["line",{"x1":22,"y1":30,"x2":42,"y2":30},"N",null,1],["line",{"x1":22,"y1":38,"x2":42,"y2":38},"N",null,1],["line",{"x1":22,"y1":46,"x2":32,"y2":46},"N",null,1]],"folder":[["path",{"d":"M8 20 A6 6 0 0 1 14 14 H26 L32 22 H50 A6 6 0 0 1 56 28 V46 A6 6 0 0 1 50 52 H14 A6 6 0 0 1 8 46 Z"},"A","A",0.12],["line",{"x1":8,"y1":31,"x2":56,"y2":31},"A",null,1],["line",{"x1":18,"y1":41,"x2":34,"y2":41},"N",null,1],["circle",{"cx":45,"cy":41,"r":2.5},"B","B",1]],"image":[["rect",{"x":6,"y":10,"width":52,"height":44,"rx":6},"A","A",0.12],["circle",{"cx":21,"cy":24,"r":5},"B","B",1],["path",{"d":"M7 46 L22 32 L33 42 L41 35 L57 48"},"A",null,1]],"media":[["rect",{"x":6,"y":10,"width":52,"height":44,"rx":8},"A","A",0.12],["path",{"d":"M27 18 L41 26 L27 34 Z"},"B","B",1],["line",{"x1":14,"y1":44,"x2":50,"y2":44},"N",null,1],["line",{"x1":14,"y1":44,"x2":30,"y2":44},"B",null,1]],"miniapp":[["rect",{"x":14,"y":6,"width":36,"height":52,"rx":10},"A","A",0.12],["rect",{"x":21,"y":15,"width":9,"height":9,"rx":2.5},"B","B",1],["rect",{"x":34,"y":15,"width":9,"height":9,"rx":2.5},"A",null,1],["rect",{"x":21,"y":28,"width":9,"height":9,"rx":2.5},"A",null,1],["rect",{"x":34,"y":28,"width":9,"height":9,"rx":2.5},"B","B",1],["line",{"x1":26,"y1":48,"x2":38,"y2":48},"N",null,1]],"other":[["path",{"d":"M20 8 H38 L50 20 V50 A6 6 0 0 1 44 56 H20 A6 6 0 0 1 14 50 V14 A6 6 0 0 1 20 8 Z"},"A","A",0.12],["path",{"d":"M38 8 V20 H50"},"A",null,1],["circle",{"cx":23,"cy":38,"r":2.5},"B","B",1],["circle",{"cx":32,"cy":38,"r":2.5},"B","B",1],["circle",{"cx":41,"cy":38,"r":2.5},"B","B",1]],"pdf":[["path",{"d":"M20 8 H38 L50 20 V50 A6 6 0 0 1 44 56 H20 A6 6 0 0 1 14 50 V14 A6 6 0 0 1 20 8 Z"},"A","A",0.12],["path",{"d":"M38 8 V20 H50"},"A",null,1],["line",{"x1":22,"y1":28,"x2":32,"y2":28},"N",null,1],["rect",{"x":20,"y":36,"width":24,"height":12,"rx":3},"B","B",0.9]],"quiz":[["rect",{"x":10,"y":10,"width":44,"height":44,"rx":8},"A","A",0.12],["circle",{"cx":22,"cy":23,"r":4},"B","B",1],["line",{"x1":31,"y1":23,"x2":45,"y2":23},"N",null,1],["circle",{"cx":22,"cy":34,"r":4},"A",null,1],["line",{"x1":31,"y1":34,"x2":43,"y2":34},"N",null,1],["circle",{"cx":22,"cy":45,"r":4},"A",null,1],["line",{"x1":31,"y1":45,"x2":41,"y2":45},"N",null,1]],"sheet":[["rect",{"x":8,"y":10,"width":48,"height":44,"rx":6},"A","A",0.12],["rect",{"x":25,"y":35,"width":14,"height":9,"rx":1.5},null,"B",0.45],["line",{"x1":8,"y1":23,"x2":56,"y2":23},"A",null,1],["line",{"x1":8,"y1":34,"x2":56,"y2":34},"N",null,1],["line",{"x1":8,"y1":45,"x2":56,"y2":45},"N",null,1],["line",{"x1":24,"y1":23,"x2":24,"y2":54},"N",null,1],["line",{"x1":40,"y1":23,"x2":40,"y2":54},"N",null,1]],"site":[["rect",{"x":6,"y":10,"width":52,"height":44,"rx":6},"A","A",0.12],["line",{"x1":6,"y1":23,"x2":58,"y2":23},"A",null,1],["circle",{"cx":13,"cy":16.5,"r":1.5},"N","N",1],["circle",{"cx":19,"cy":16.5,"r":1.5},"N","N",1],["rect",{"x":14,"y":31,"width":16,"height":14,"rx":3},"B","B",0.3],["line",{"x1":37,"y1":33,"x2":50,"y2":33},"N",null,1],["line",{"x1":37,"y1":42,"x2":46,"y2":42},"N",null,1]]},"type":{"miniapp":"miniapp","html":"site","js":"code","quiz":"quiz","doc":"doc","deck":"deck","cards":"cards","resume":"doc","fiche":"doc","engine":"chart","data":"sheet","image":"image","other":"other"},"family":{"slides":"deck","websites":"site","documents":"doc","spreadsheets":"sheet","images":"image","av":"media"},"ext":{"html":"site","htm":"site","css":"code","js":"code","mjs":"code","cjs":"code","ts":"code","jsx":"code","tsx":"code","sh":"code","bash":"code","zsh":"code","py":"code","sql":"code","xml":"code","md":"doc","markdown":"doc","txt":"doc","rst":"doc","docx":"doc","doc":"doc","rtf":"doc","pages":"doc","log":"doc","resume":"doc","fiche":"doc","pdf":"pdf","deck":"deck","pptx":"deck","ppt":"deck","key":"deck","odp":"deck","csv":"sheet","tsv":"sheet","xlsx":"sheet","xls":"sheet","ods":"sheet","json":"sheet","yaml":"sheet","yml":"sheet","toml":"sheet","lock":"sheet","sha256":"sheet","png":"image","jpg":"image","jpeg":"image","webp":"image","gif":"image","svg":"image","avif":"image","bmp":"image","ico":"image","heic":"image","tif":"image","tiff":"image","sketch":"image","mp3":"media","wav":"media","m4a":"media","ogg":"media","oga":"media","flac":"media","aac":"media","opus":"media","mp4":"media","m4v":"media","mov":"media","webm":"media","mkv":"media","avi":"media","mpg":"media","mpeg":"media","engine":"chart","quiz":"quiz","exam":"quiz","cards":"cards","flashcards":"cards","zip":"folder","tar":"folder","gz":"folder","tgz":"folder","7z":"folder","rar":"folder"},"kind":{"note":"doc","plan":"chart","page":"site","pdf":"pdf","deck":"deck","quiz":"quiz","exam":"quiz","flashcards":"cards","game":"miniapp","sketchnote":"image","miniapp":"miniapp"}}
    // <kb-type-icons:end>
    const kbTypeById = (id) => KB_ART_TYPES.filter((t) => t.id === id)[0] || null
    // The Creations tiles draw what the new chat page draws on its cards (KB_NC_ART: a small model of the result, ink and the
    // theme's tint), so the two pages read as one. A family or a type with no drawing of its own borrows the nearest one.
    const KB_ART_DRAW = {
      fam: { slides: 'slides', websites: 'website', documents: 'doc', spreadsheets: 'sheet', images: 'image', av: 'video' },
      type: { miniapp: 'miniapp', html: 'website', js: 'code', quiz: 'quiz', deck: 'slides', cards: 'cards', resume: 'doc', fiche: 'doc', engine: 'diagram', data: 'sheet', image: 'image' },
    }
    const kbArtDraw = (id) => h('svg', { viewBox: '0 0 64 44', 'aria-hidden': 'true', focusable: 'false', dangerouslySetInnerHTML: { __html: KB_NC_ART[id] === undefined ? KB_NC_ART.file : KB_NC_ART[id] } })
    // What a file wears in a row, a preview or the viewer's header: the icon id of kbTiOfName, drawn as the tiles are.
    const KB_TI_DRAW = { cards: 'cards', chart: 'diagram', code: 'code', deck: 'slides', doc: 'doc', folder: 'folder', image: 'image', media: 'video', miniapp: 'miniapp', other: 'file', pdf: 'pdf', quiz: 'quiz', sheet: 'sheet', site: 'website' }
    const kbTiArt = (id) => kbArtDraw(KB_TI_DRAW[id])
    const kbArtType = (name) => {
      const n = String(name || '').toLowerCase()
      // MiniApp universel : *.miniapp.json → type 'miniapp'
      if (n.endsWith('.miniapp.json')) return kbTypeById('miniapp') || KB_ART_TYPES[KB_ART_TYPES.length - 1]
      const dot = n.lastIndexOf('.')
      const ext = dot >= 0 ? n.slice(dot + 1) : ''
      if (ext === 'json') {
        const stem = dot >= 0 ? n.slice(0, dot) : n
        const toks = stem.split(/[-_.]/)
        for (let i = toks.length - 1; i >= 0; i -= 1) {
          const typed = kbTypeById(KB_KIND_SUFFIX[toks[i]])
          if (typed !== null) return typed
        }
      }
      for (const t of KB_ART_TYPES) { if (t.exts.indexOf(ext) >= 0) return t }
      if (KB_FAM_EXTS.av.indexOf(ext) >= 0) return KB_ART_TYPE_MEDIA
      // A Word, Excel or PowerPoint file read « Other » (pilot U.8, 2026-12-10, H.8): its badge now names its family, as audio and video do above.
      for (const fam of ['documents', 'spreadsheets', 'slides']) {
        if (KB_FAM_EXTS[fam].indexOf(ext) < 0) continue
        const f = KB_ART_FAMILIES.filter((x) => x.id === fam)[0]
        return { id: fam, get label() { return kbt('deliv.fam.' + fam) }, exts: [], ico: fam === 'slides' ? 'grid' : 'fileText', tint: f.tint, color: f.color }
      }
      return KB_ART_TYPES[KB_ART_TYPES.length - 1]
    }
    // File name → the icon id (miniapp, kind inside a .json, extension, DSH type); KB_TI_DRAW says what is drawn for it.
    const kbTiOfName = (name) => {
      const n = String(name || '').toLowerCase()
      if (n.endsWith('.miniapp.json')) return 'miniapp'
      const d = n.lastIndexOf('.')
      const ext = d >= 0 ? n.slice(d + 1) : ''
      if (ext === 'json') {
        const toks = (d >= 0 ? n.slice(0, d) : n).split(/[-_.]/)
        for (let i = toks.length - 1; i >= 0; i -= 1) {
          const sfx = KB_KIND_SUFFIX[toks[i]]
          if (sfx !== undefined && KB_TI.type[sfx] !== undefined) return KB_TI.type[sfx]
        }
      }
      if (KB_TI.ext[ext] !== undefined) return KB_TI.ext[ext]
      return KB_TI.type[kbArtType(name).id] || 'other'
    }
    // One size style per language, the same as Motion and the media player: English « 86 KB », « 5.0 MB », « 880 B »; French « 86 Ko »,
    // « 5,0 Mo », « 880 o ». It used to say « Ko » / « Mo » / « o » in every language.
    const kbFmtSize = (s) => {
      if (typeof s !== 'number' || s < 0) return ''
      const lang = kbLangResolve()
      const fr = lang === 'kybernos' || String(lang).split(/[-_]/)[0] === 'fr'
      if (s >= 1048576) { const v = (s / 1048576).toFixed(1); return (fr ? v.replace('.', ',') + ' Mo' : v + ' MB') }
      if (s >= 1024) return Math.round(s / 1024) + (fr ? ' Ko' : ' KB')
      return s + (fr ? ' o' : ' B')
    }
    // ── familles de livrables (demande 26/09 : « en haut de la sélection ») ─
    // Six familles GRAND PUBLIC passées en tête de la bande, devant les types
    // fins : Slides, Sites web, Documents, Tableurs, Images, Audio & vidéo.
    // Classement par extension — une carte appartient à UNE famille ; les
    // miniapps gardent leur type propre. Les six tuiles restent visibles même
    // à compteur 0 : c'est la taxonomie d'entrée de la page.
    const KB_ART_FAMILIES = [
      { id: 'slides', color: '#f0abfc', tint: 'rgba(217,70,239,0.16)' },
      { id: 'websites', color: '#fdba74', tint: 'rgba(249,115,22,0.16)' },
      { id: 'documents', color: '#a5b4fc', tint: 'rgba(99,102,241,0.16)' },
      { id: 'spreadsheets', color: '#6ee7b7', tint: 'rgba(16,185,129,0.16)' },
      { id: 'images', color: '#f9a8d4', tint: 'rgba(236,72,153,0.16)' },
      { id: 'av', color: '#7dd3fc', tint: 'rgba(14,165,233,0.16)' },
    ]
    const KB_FAM_EXTS = {
      slides: ['deck', 'pptx', 'ppt', 'key', 'odp'],
      websites: ['html', 'htm'],
      documents: ['md', 'markdown', 'txt', 'rst', 'pdf', 'docx', 'doc', 'rtf', 'pages', 'log'],
      spreadsheets: ['csv', 'tsv', 'xlsx', 'xls', 'ods', 'json', 'yaml', 'yml', 'toml', 'lock', 'sha256'],
      images: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif', 'bmp', 'ico', 'heic', 'tif', 'tiff'],
      av: ['mp3', 'wav', 'm4a', 'ogg', 'oga', 'flac', 'aac', 'opus', 'mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'mpg', 'mpeg'],
    }
    const kbArtFamille = (name) => {
      const n = String(name || '').toLowerCase()
      // Une *.miniapp.json reste une MiniApp : jamais rangée sous « Tableurs »
      // malgré l'extension .json héritée (fusion Data→Tableurs du 28/09).
      if (n.endsWith('.miniapp.json')) return null
      const d = n.lastIndexOf('.')
      const e = d >= 0 ? n.slice(d + 1) : ''
      for (const f of KB_ART_FAMILIES) { if (KB_FAM_EXTS[f.id].indexOf(e) >= 0) return f.id }
      return null
    }
    // Plafond d'affichage initial (« x more files ») : 6 cartes visibles au
    // premier rendu, puis +12 par clic — l'affichage reste léger sur les
    // longues listes au lieu de peindre d'un bloc 24+ cartes.
    const KB_ART_REVEAL = 6
    const KB_ART_STEP = 12
    // ── cartes riches (demande 26/09)
    // La maquette montre des cartes qui montrent LE CONTENU : code réellement
    // coloré, grille de tableur, page PDF, lecteur média. Tout est rendu avec
    // les éléments du thème (tokens --dsw-alias-*) — aucune librairie : un
    // tokenizer par langage, volontairement grossier, suffit à 8 lignes.
    const KB_HL = {
      html: { re: /(<!--[\s\S]*?-->|<![^>]*>)|(<\/?[A-Za-z][\w-]*|\/?>)|([A-Za-z][\w-]*)(?==)|("[^"]*"|'[^']*')/g, cls: (m) => (m[1] !== undefined ? 'dim' : (m[2] !== undefined ? 'tag' : (m[3] !== undefined ? 'attr' : 'str'))) },
      css: { re: /([{};])|([.#]?[A-Za-z][\w-]*(?:::?[a-z-]+)*)\s*(?=\{)|([\w-]+)(?=\s*:)|(#[0-9a-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|fr|s|ms)?\b)/g, cls: (m) => (m[1] !== undefined ? 'dim' : (m[2] !== undefined ? 'tag' : (m[3] !== undefined ? 'attr' : 'num'))) },
      js: { re: /(\/\/.*|\/\*[\s\S]*?\*\/)|(`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(const|let|var|function|return|if|else|for|while|do|await|async|import|export|from|class|new|try|catch|finally|throw|typeof|instanceof|delete|void|yield|switch|case|break|continue|default|extends|super|this|null|undefined|true|false|of|in)\b|\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b/g, cls: (m) => (m[1] !== undefined ? 'dim' : (m[2] !== undefined ? 'str' : (m[3] !== undefined ? 'kw' : 'num'))) },
      sh: { re: /(#[^\n]*)|("(?:[^"\\]|\\.)*"|'[^']*')|\b(if|then|else|elif|fi|for|in|do|done|while|case|esac|function|echo|set|export|local|return|exit|cd|sudo|apt|npm|npx|pnpm|yarn|git|curl|wget|node|python3?|mkdir|rm|cp|mv|cat|ls|grep|sed|awk|chmod|source)\b/g, cls: (m) => (m[1] !== undefined ? 'dim' : (m[2] !== undefined ? 'str' : 'kw')) },
      json: { re: /("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g, cls: (m) => (m[1] !== undefined ? (m[2] !== undefined ? 'attr' : 'str') : (m[3] !== undefined ? 'kw' : 'num')) },
      sql: { re: /\b(CREATE|TABLE|INSERT|INTO|VALUES|SELECT|FROM|WHERE|ORDER|GROUP|LIMIT|BY|PRIMARY|KEY|NOT|NULL|DEFAULT|AND|OR|AS|ON|JOIN|INNER|LEFT|RIGHT|UPDATE|SET|DELETE|DISTINCT|COUNT|SUM|AVG|MIN|MAX)\b|('(?:[^']|'')*')|\b(\d+(?:\.\d+)?)\b/gi, cls: (m) => (m[1] !== undefined ? 'kw' : (m[2] !== undefined ? 'str' : 'num')) },
      yaml: { re: /(#[^\n]*)|("[^"]*"|'[^']*')|(^[ \t]*-[ \t])|([\w.-]+)(?=\s*:)/gm, cls: (m) => (m[1] !== undefined || m[3] !== undefined ? 'dim' : (m[2] !== undefined ? 'str' : 'attr')) },
    }
    const kbHl = (line, lang) => {
      const r = KB_HL[lang]
      if (r === null || r === undefined) return [h('span', null, line)]
      const out = []
      let dernier = 0
      let m
      r.re.lastIndex = 0
      while ((m = r.re.exec(line)) !== null) {
        if (m[0].length === 0) { r.re.lastIndex += 1; continue }
        if (m.index > dernier) out.push(h('span', { key: 's' + out.length }, line.slice(dernier, m.index)))
        out.push(h('span', { key: 's' + out.length, className: 'kbc-' + r.cls(m) }, m[0]))
        dernier = m.index + m[0].length
      }
      if (dernier < line.length) out.push(h('span', { key: 's' + out.length }, line.slice(dernier)))
      return out
    }
    const kbCodeLang = (name) => {
      const n = String(name || '').toLowerCase()
      const d = n.lastIndexOf('.')
      const e = d >= 0 ? n.slice(d + 1) : ''
      if (e === 'html' || e === 'htm' || e === 'xml' || e === 'svg') return 'html'
      if (e === 'css') return 'css'
      if (e === 'js' || e === 'mjs' || e === 'cjs' || e === 'ts' || e === 'tsx' || e === 'jsx' || e === 'py') return 'js'
      if (e === 'sh' || e === 'bash' || e === 'zsh') return 'sh'
      if (e === 'json' || e === 'lock' || e === 'webmanifest') return 'json'
      if (e === 'sql') return 'sql'
      if (e === 'yaml' || e === 'yml' || e === 'toml') return 'yaml'
      return null
    }
    const kbCodeBlock = (text, lang, max) => String(text || '').split(/\r?\n/).slice(0, max === undefined ? 8 : max)
      .map((l, i) => h('div', { className: 'kb6-codeln', key: 'cl' + i }, kbHl(l.length > 120 ? l.slice(0, 120) : l, lang)))
    // Tableur : l'aperçu texte d'un CSV devient une micro-grille (lettres de
    // colonnes, en-tête teinté, onglet vert) — la carte du tableur ne trahit
    // plus son contenu. Un xlsx binaire tombe ici sans texte : grille vide,
    // mais la chrome dit déjà « classeur ».
    const kbSheetNode = (text) => {
      const rows = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '').slice(0, 3)
        .map((l) => l.split(/[,\t;]/).map((c) => c.replace(/^"(.*)"$/, '$1').trim().slice(0, 16)))
      const ncol = rows.reduce((a, r) => Math.max(a, r.length), 3)
      const lettres = 'ABCDEFGHIJ'
      const nshow = Math.min(Math.max(ncol, 3), 6)
      return [
        h('div', { className: 'kb6-sheet', key: 'sheet' },
          h('div', { className: 'kb6-sheet-row kb6-sheet-letters' }, Array.from({ length: nshow }, (_, i) => h('span', { className: 'kb6-cell kb6-cell-letter', key: 'L' + i }, lettres[i] || ''))),
          rows.map((r, ri) => h('div', { className: 'kb6-sheet-row' + (ri === 0 ? ' kb6-sheet-head' : ''), key: 'r' + ri },
            Array.from({ length: nshow }, (_, ci) => h('span', { className: 'kb6-cell' + (ri === 0 ? ' kb6-cell-hd' : ''), key: 'c' + ci }, r[ci] || '')))),
          h('div', { className: 'kb6-sheet-bar' }, h('span', { className: 'kb6-sheet-tab' }, kbt('deliv.sheet.tab')))),
      ]
    }
    // PDF : la page blanche du lecteur, avec le vrai titre du document.
    const kbPdfNode = (text, name) => {
      const lignes = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '' && /^%PDF-/.test(l) === false).slice(0, 3)
      return [
        h('div', { className: 'kb6-pdfpage', key: 'pdf' },
          h('div', { className: 'kb6-pdf-h' }, (lignes[0] || name || 'PDF').replace(/^#+\s*/, '').slice(0, 48)),
          lignes.slice(1).map((l, i) => h('div', { className: 'kb6-pdf-l', key: 'pl' + i }, h('i', { className: 'kb6-pdf-dot' }), h('span', { className: 'kb6-pdf-t' }, l.slice(0, 70)))),
          (lignes.length <= 1 ? [0, 1, 2].map((i) => h('div', { className: 'kb6-pdf-l', key: 'pe' + i }, h('i', { className: 'kb6-pdf-dot' }), h('span', { className: 'kb6-pdf-t kb6-pdf-skel', style: { width: (72 - i * 14) + '%' } }))) : null)),
      ]
    }
    // Média : forme d'onde déterministe (le même fichier dessine la même
    // forme) pour l'audio, cadre 16:9 avec bouton de lecture pour la vidéo.
    const KB_AV_AUDIO = ['mp3', 'wav', 'm4a', 'ogg', 'oga', 'flac', 'aac', 'opus']
    const kbMediaNode = (ext, name) => {
      const audio = KB_AV_AUDIO.indexOf(ext) >= 0
      const graine = String(name || '').split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
      const bars = Array.from({ length: 14 }, (_, i) => 6 + (((graine ^ (i * 2654435761)) >>> 24) % 26))
      return [
        h('div', { className: 'kb6-media', key: 'media' },
          (audio === true
            ? h('div', { className: 'kb6-wave' }, bars.map((bh, i) => h('i', { key: 'w' + i, style: { height: bh + 'px' } })))
            : h('div', { className: 'kb6-vframe' }, h('span', { className: 'kb6-playbtn sm' }, h('i', { className: 'kb6-playtri' })))),
          h('div', { className: 'kb6-mrow' },
            h('span', { className: 'kb6-playbtn' }, h('i', { className: 'kb6-playtri' })),
            h('span', { className: 'kb6-mtrack' }, h('span', { className: 'kb6-mfill' })),
            h('span', { className: 'kb6-mtime' }, audio === true ? '0:00' : '0:07'))),
      ]
    }
    const kbArcNode = (t, size) => [
      h('div', { className: 'kb6-arc', key: 'arc' },
        h('span', { className: 'kb6-arc-ico kb8-sl-stage' }, kbTiArt('folder')),
        h('span', { className: 'kb6-line2' }, 'Archive' + (kbFmtSize(size) !== '' ? ' · ' + kbFmtSize(size) : ''))),
    ]
    // ── Data creations: shown as DATA, never as the code of the file
    // A .json / .yaml / .csv an agent produced is a table or a record of fields. The preview the host sends is cut
    // at 1 200 characters, so a JSON preview is usually incomplete: the loose reader keeps every element and member
    // that is whole and drops the one that was cut, instead of failing and falling back to the raw text.
    // <kb-data-view:begin> (read by test-data-view.mjs: the pure half, no DOM)
    /** Index just after the JSON value that starts at s[i], or -1 when the text ends before the value does. */
    const kbJsonEnd = (s, i) => {
      const n = s.length
      const c = s.charAt(i)
      if (c === '"') {
        for (let j = i + 1; j < n; j += 1) {
          const d = s.charAt(j)
          if (d === '\\') { j += 1; continue }
          if (d === '"') return j + 1
        }
        return -1
      }
      if (c === '{' || c === '[') {
        let depth = 0
        for (let j = i; j < n; j += 1) {
          const d = s.charAt(j)
          if (d === '"') { const e = kbJsonEnd(s, j); if (e < 0) return -1; j = e - 1; continue }
          if (d === '{' || d === '[') depth += 1
          else if (d === '}' || d === ']') { depth -= 1; if (depth === 0) return j + 1 }
        }
        return -1
      }
      let j = i
      while (j < n && ',]} \t\r\n'.indexOf(s.charAt(j)) < 0) j += 1
      return j >= n ? -1 : j // a number or literal that touches the end of the text may have been cut
    }
    /** { value, partial } for a JSON text, complete or cut; null when it is not JSON at all. */
    const kbJsonLoose = (text) => {
      let s = String(text === undefined || text === null ? '' : text)
      if (s.length > 0 && s.charCodeAt(0) === 65279) s = s.slice(1)
      s = s.trim()
      if (s.length === 0) return null
      try { return { value: JSON.parse(s), partial: false } } catch (e) { /* a cut preview: read what is whole */ }
      const SP = ' \t\r\n'
      const c = s.charAt(0)
      if (c === '[') {
        const items = []
        let i = 1
        for (;;) {
          while (i < s.length && (SP.indexOf(s.charAt(i)) >= 0 || s.charAt(i) === ',')) i += 1
          if (i >= s.length || s.charAt(i) === ']') break
          const end = kbJsonEnd(s, i)
          if (end < 0) break
          try { items.push(JSON.parse(s.slice(i, end))) } catch (e) { break }
          i = end
        }
        return { value: items, partial: true }
      }
      if (c === '{') {
        const obj = {}
        let i = 1
        for (;;) {
          while (i < s.length && (SP.indexOf(s.charAt(i)) >= 0 || s.charAt(i) === ',')) i += 1
          if (i >= s.length || s.charAt(i) !== '"') break
          const kend = kbJsonEnd(s, i)
          if (kend < 0) break
          let key
          try { key = JSON.parse(s.slice(i, kend)) } catch (e) { break }
          i = kend
          while (i < s.length && SP.indexOf(s.charAt(i)) >= 0) i += 1
          if (s.charAt(i) !== ':') break
          i += 1
          while (i < s.length && SP.indexOf(s.charAt(i)) >= 0) i += 1
          const vend = kbJsonEnd(s, i)
          if (vend < 0) { obj[key] = undefined; break } // the key is known, its value was cut
          try { obj[key] = JSON.parse(s.slice(i, vend)) } catch (e) { break }
          i = vend
        }
        return { value: obj, partial: true }
      }
      return null
    }
    const kbDataCount = (n, one, many) => (n === 1 ? kbt(one) : kbt(many).replace('{n}', String(n)))
    /** One value, as a short readable cell: a nested object or list says what it holds instead of showing its braces. */
    const kbDataCell = (v) => {
      if (v === undefined) return '…'
      if (v === null) return '—'
      if (typeof v === 'string') return v.length > 60 ? v.slice(0, 59) + '…' : v
      if (typeof v === 'number' || typeof v === 'boolean') return String(v)
      if (Array.isArray(v) === true) return kbDataCount(v.length, 'deliv.data.item1', 'deliv.data.items')
      if (typeof v === 'object') return kbDataCount(Object.keys(v).length, 'deliv.data.field1', 'deliv.data.fields')
      return String(v)
    }
    /** Splits one delimited line (a CSV cell may be quoted and hold the delimiter). */
    const kbDelimited = (line, sep) => {
      const out = []
      let cur = ''
      let q = false
      for (let i = 0; i < line.length; i += 1) {
        const ch = line.charAt(i)
        if (q === true) {
          if (ch === '"') { if (line.charAt(i + 1) === '"') { cur += '"'; i += 1 } else q = false } else cur += ch
        } else if (ch === '"') q = true
        else if (ch === sep) { out.push(cur); cur = '' } else cur += ch
      }
      out.push(cur)
      return out.map((x) => x.trim())
    }
    /** What a Data creation holds, as one of: table (rows of columns), list, record (named fields), text, empty.
     *  `maxRows` caps the rows kept; `value` is the parsed JSON when there is one (the open view walks it). */
    const kbDataInfo = (text, name, maxRows) => {
      const cap = typeof maxRows === 'number' ? maxRows : 3
      const raw = String(text === undefined || text === null ? '' : text)
      if (raw.trim().length === 0) return { shape: 'empty' }
      const n = String(name || '').toLowerCase()
      const ext = n.lastIndexOf('.') >= 0 ? n.slice(n.lastIndexOf('.') + 1) : ''
      if (ext === 'csv' || ext === 'tsv') {
        const sep = ext === 'tsv' ? '\t' : (raw.split('\n')[0].indexOf(';') >= 0 && raw.split('\n')[0].indexOf(',') < 0 ? ';' : ',')
        const all = raw.split(/\r?\n/).filter((l) => l.trim() !== '')
        if (all.length > 0) {
          const head = kbDelimited(all[0], sep)
          const body = all.slice(1)
          return { shape: 'table', cols: head, rows: body.slice(0, cap).map((l) => kbDelimited(l, sep)), count: body.length, partial: false }
        }
      }
      if (ext === 'json' || /^\s*[[{]/.test(raw)) {
        const j = kbJsonLoose(raw)
        if (j !== null && j.value !== null && typeof j.value === 'object') {
          const v = j.value
          if (Array.isArray(v) === true) {
            const objs = v.length > 0 && v.every((x) => x !== null && typeof x === 'object' && Array.isArray(x) === false)
            if (objs === true) {
              const cols = []
              v.slice(0, 40).forEach((r) => { Object.keys(r).forEach((k) => { if (cols.indexOf(k) < 0) cols.push(k) }) })
              return { shape: 'table', cols: cols, rows: v.slice(0, cap).map((r) => cols.map((k) => kbDataCell(r[k]))), count: v.length, partial: j.partial === true, value: v }
            }
            return { shape: 'list', rows: v.slice(0, cap).map((x) => [kbDataCell(x)]), count: v.length, partial: j.partial === true, value: v }
          }
          const keys = Object.keys(v)
          return { shape: 'record', entries: keys.slice(0, cap).map((k) => [k, kbDataCell(v[k])]), count: keys.length, partial: j.partial === true, value: v }
        }
      }
      // yaml, toml, ini, .env: `key: value` / `key = value` at the left margin make a record; anything else stays text.
      const lines = raw.split(/\r?\n/)
      const entries = []
      for (const l of lines) {
        const m = /^([A-Za-z0-9_.-]{1,48})\s*[:=]\s*(.*)$/.exec(l)
        if (m !== null) entries.push([m[1], m[2].trim().replace(/^["']|["']$/g, '')])
      }
      if (entries.length >= 2) return { shape: 'record', entries: entries.slice(0, cap).map((e) => [e[0], kbDataCell(e[1])]), count: entries.length, partial: false, flat: entries }
      return { shape: 'text', lines: lines.map((l) => l.trim()).filter((l) => l.length > 0 && /^[-_=*#]{3,}$/.test(l) === false).slice(0, Math.max(cap, 3)) }
    }
    /** The one line the list shows under a Data creation: what is in it, in words. */
    const kbDataSummary = (info) => {
      if (info === null || info === undefined) return ''
      if (info.shape === 'table') {
        const n = info.partial === true && info.count < 40 ? kbt('deliv.data.rowsmore').replace('{n}', String(info.count)) : kbDataCount(info.count, 'deliv.data.row1', 'deliv.data.rows')
        return n + ' · ' + info.cols.slice(0, 4).join(', ') + (info.cols.length > 4 ? '…' : '')
      }
      if (info.shape === 'list') return kbDataCount(info.count, 'deliv.data.item1', 'deliv.data.items')
      if (info.shape === 'record') {
        const keys = (info.flat !== undefined ? info.flat.map((e) => e[0]) : (info.value !== undefined ? Object.keys(info.value) : info.entries.map((e) => e[0])))
        return kbDataCount(info.count, 'deliv.data.field1', 'deliv.data.fields') + ' · ' + keys.slice(0, 4).join(', ') + (keys.length > 4 ? '…' : '')
      }
      if (info.shape === 'text') return (info.lines[0] || '').slice(0, 96)
      return ''
    }
    // <kb-data-view:end>
    /** The card preview of a Data creation: a small table (columns and the first rows) or a few name: value lines. */
    const kbDataNode = (info) => {
      const row = (cells, key, head, firstKey) => h('div', { className: 'kb6-sheet-row' + (head === true ? ' kb6-sheet-head' : ''), key: key },
        cells.map((c, i) => h('span', { className: 'kb6-cell' + (firstKey === true && i === 0 ? ' kb6-cell-key' : ''), key: 'c' + i, title: String(c) }, String(c))))
      if (info.shape === 'table') {
        const cols = info.cols.slice(0, 4)
        return [h('div', { className: 'kb6-sheet', key: 'data' }, row(cols, 'h', true), info.rows.slice(0, 2).map((r, i) => row(cols.map((c, ci) => (r[ci] === undefined ? '' : r[ci])), 'r' + i)))]
      }
      if (info.shape === 'list') return [h('div', { className: 'kb6-sheet', key: 'data' }, row([kbt('deliv.data.value')], 'h', true), info.rows.slice(0, 2).map((r, i) => row(r, 'r' + i)))]
      if (info.shape === 'record') return [h('div', { className: 'kb6-sheet', key: 'data' }, info.entries.slice(0, 3).map((e, i) => row(e, 'r' + i, false, true)))]
      if (info.shape === 'text') return [info.lines.slice(0, 3).map((l, i) => h('div', { className: 'kb6-line2', key: 'tl' + i }, l.slice(0, 90)))]
      return [h('div', { className: 'kb6-line2', key: 'nd' }, kbt('deliv.data.nodata'))]
    }
    // <kb-art-rules:begin>
    // Small rules of the Creations page, kept pure so test-creations-honesty.mjs can run them as they are.
    // One line of a text creation as plain words: tags, the heading hashes, a quote or list bullet at the start, backticks and emphasis stars are markup, not text.
    const kbArtPlain = (line) => String(line === null || line === undefined ? '' : line).replace(/<[^>]*>/g, '').replace(/^#+\s*/, '').replace(/^[>+-]\s+/, '').replace(/`+/g, '').replace(/\*{1,2}/g, '').trim()
    // The « Modified » period of the toolbar: '7' or '30' keeps what changed in the last N days, anything else keeps all. A file with no usable date is kept
    // (nothing says it is old). The clock is passed in (`nowMs`), so the rule gives the same answer in a test.
    const kbArtInPeriod = (mtimeMs, period, nowMs) => {
      const days = period === '7' ? 7 : (period === '30' ? 30 : 0)
      if (days === 0 || Number.isFinite(nowMs) !== true || typeof mtimeMs !== 'number' || Number.isFinite(mtimeMs) !== true) return true
      return (nowMs - mtimeMs) <= days * 86400000
    }
    // Whether something the person set (a search, a type, the favourites star, a period) narrows the list: an empty list is then « nothing matches », not « no creations yet ».
    const kbArtNarrowed = (query, fav, types, period) => String(query === undefined || query === null ? '' : query).trim() !== '' || fav === true || (Array.isArray(types) && types.length > 0) || period === '7' || period === '30'
    // A count of Creations as the page says it: the host lists at most ARTIFACT_LIMIT files and flags a cut list (`artifactsCut`), so that list reads « 500+ », never a bare 500.
    const kbArtCountLabel = (n, cut) => String(n) + (cut === true ? '+' : '')
    // Delete takes the file for good (no trash): it goes ahead only when the person says yes, and with no way to ask nothing is deleted. `ask` is window.confirm.
    const kbArtDeleteOk = (name, ask) => {
      if (typeof ask !== 'function') return false
      try { return ask(kbt('deliv.delete.confirm').split('{name}').join(String(name === null || name === undefined ? '' : name))) === true } catch (e) { return false }
    }
    // <kb-art-rules:end>
    const previewLine = (i, w) => h('div', { className: 'kb6-line', key: 'pl' + i, style: { width: w + '%' } })
    const previewContent = (t, name, preview, path, size) => {
      const kind = (preview !== null && preview !== undefined && typeof preview === 'object' && typeof preview.kind === 'string') ? preview.kind : 'text'
      const text = (preview !== null && preview !== undefined && typeof preview === 'object' && typeof preview.text === 'string') ? preview.text : (typeof preview === 'string' ? preview : null)
      if (kind === 'image') {
        // Le contenu reel, servi par /kybernos/art-raw : lecture des octets
        // cote host, restreinte aux extensions d'image et aux workspaces connus.
        return h('img', {
          className: 'kb6-previmg', src: kbArtRawUrl(path), alt: name || '', loading: 'lazy',
          onError: (e) => { try { e.target.style.display = 'none' } catch (e2) { /* image absente */ } },
        })
      }
      // ── cartes riches par famille (maquette 26/09)
      // Tableur, média, PDF et archive ont LEUR carte dédiée, posée par
      // extension — AVANT le test binaire : un .pdf, un .mp4 ou un .xlsx sont
      // binaires (texte vide) et leur visuel est justement fait pour ça
      // (grille-chrome, page squelette, lecteur, archive).
      const nomB = String(name || '').toLowerCase()
      const dB = nomB.lastIndexOf('.')
      const extB = dB >= 0 ? nomB.slice(dB + 1) : ''
      if (extB === 'csv' || extB === 'tsv' || extB === 'xlsx' || extB === 'xls') return kbSheetNode(text)
      if (KB_AV_AUDIO.indexOf(extB) >= 0 || extB === 'mp4' || extB === 'm4v' || extB === 'mov' || extB === 'webm' || extB === 'mkv' || extB === 'avi' || extB === 'mpg' || extB === 'mpeg') return kbMediaNode(extB, name)
      if (extB === 'pdf') return kbPdfNode(text, name)
      if (extB === 'zip' || extB === 'tar' || extB === 'gz' || extB === 'tgz' || extB === '7z' || extB === 'rar') return kbArcNode(t, size)
      if (kind === 'binary') {
        return [
          h('div', { className: 'kb6-prevkind kb8-sl-stage', key: 'bk' }, kbTiArt(kbTiOfName(name))),
          h('div', { className: 'kb6-line2', key: 'bt' }, kbe('Binary content — no text preview')),
          h('div', { className: 'kb6-line2', key: 'bs' }, kbFmtSize(typeof preview.size === 'number' ? preview.size : null) + (typeof preview.ext === 'string' && preview.ext.length > 0 ? ' · .' + preview.ext : '')),
        ]
      }
      const lines = (typeof text === 'string' && text.length > 0)
        ? String(text).split('\n').map((l) => l.trim()).filter((l) => l.length > 0).slice(0, 6)
        : null
      // Sans donnee reelle, les branches ci-dessous dessinaient des lignes de
      // maquette : une carte semblait avoir du contenu alors que le host n'en
      // avait rendu aucun. Au-dessus du plafond, on le dit.
      if (lines === null && typeof size === 'number' && size > 1200000) {
        return [
          h('div', { className: 'kb6-prevkind kb8-sl-stage', key: 'ov' }, kbTiArt(kbTiOfName(name))),
          h('div', { className: 'kb6-line2', key: 'o1' }, kbt('kbui.apercu.unavailable') + kbFmtSize(size)),
          h('div', { className: 'kb6-line2', key: 'o2' }, kbe('Above the 1.2 MB limit')),
        ]
      }
      if (t.id === 'html') {
        // Carte riche : fenêtre navigateur + code réellement coloré, comme la
        // maquette — les lignes décolorées (« doctype html » en gris plat)
        // faisaient maquette, pas aperçu.
        return [
          h('div', { className: 'kb6-dots', key: 'dots' }, h('span', null), h('span', null), h('span', null)),
          ...(lines !== null ? kbCodeBlock(text, kbCodeLang(name) || 'html', 4) : [previewLine(1, 88), previewLine(2, 70)]),
        ]
      }
      if (t.id === 'js') {
        return lines !== null ? kbCodeBlock(text, kbCodeLang(name) || 'js', 4) : [previewLine(1, 78), previewLine(2, 60)]
      }
      if (t.id === 'doc') {
        // The lines are shown as plain words (the card subtitle's own strip), not as markdown: no **, backticks or bullets.
        const plain = lines === null ? [] : lines.map(kbArtPlain).filter((l) => l.length > 0)
        if (plain.length > 0) return [
          h('div', { className: 'kb6-prevtitle', key: 'tt' }, plain[0].slice(0, 60)),
          plain.slice(1, 3).map((l, i) => h('div', { className: 'kb6-line2', key: 'rl' + i }, l.slice(0, 90))),
        ]
        return [h('div', { className: 'kb6-prevtitle', key: 'tt' }, name || 'doc'), previewLine(1, 84), previewLine(2, 66), previewLine(3, 48)]
      }
      // ── MiniApp : un aperçu HONNÊTE, pas le JSON du fichier
      // Une carte `.miniapp.json` tombait dans la branche générique et montrait
      // `{"kind":"bricks","renderer":"bricks",…}` en clair : l'utilisateur voyait
      // du code là où il attendait un livrable.
      if (t.id === 'miniapp') {
        let p = null
        try { p = JSON.parse(String(text || '')) } catch (e) { p = null }
        // L'hôte tronque l'aperçu à 1 200 caractères : le JSON est alors
        // INCOMPLET et `JSON.parse` échoue. On lit les champs qui tiennent dans
        // la fenêtre, et on ne compte PAS les lots (le compte serait faux) —
        // mieux vaut « aperçu tronqué » qu'un nombre inventé.
        const champ = (nom) => {
          const m = new RegExp('"' + nom + '"\\s*:\\s*"([^"]{1,160})"').exec(String(text || ''))
          return m !== null ? m[1] : null
        }
        const titre = (p !== null && typeof p.title === 'string' && p.title.length > 0)
          ? p.title
          : (champ('title') || (name || '').replace(/\.miniapp\.json$/, ''))
        const rendu = (p !== null && typeof p.renderer === 'string' && p.renderer.length > 0)
          ? p.renderer
          : (champ('renderer') || champ('kind') || 'miniapp')
        const resume = (p !== null && typeof p.summary === 'string' && p.summary.length > 0) ? p.summary : champ('summary')
        const lots = (p !== null && Array.isArray(p.data)) ? p.data.length : null
        const comps = (p !== null && Array.isArray(p.components)) ? p.components.length
          : ((p !== null && Array.isArray(p.parts)) ? p.parts.length : null)
        return [
          h('div', { className: 'kb6-prevkind kb8-sl-stage', key: 'pk' }, kbTiArt('miniapp')),
          h('div', { className: 'kb6-prevtitle', key: 'tt' }, titre),
          h('div', { className: 'kb6-line2', key: 'ln' }, 'Mini-app ' + rendu
            + (lots !== null ? ' · ' + lots + (lots > 1 ? ' lots' : ' lot') : ' · ' + kbe('preview truncated'))
            + (comps !== null && comps > 0 ? ' · ' + comps + kbe(' components') : '')),
          (resume !== null && resume.length > 0 ? h('div', { className: 'kb6-line2', key: 'sm' }, resume.slice(0, 88)) : null),
        ]
      }
      // Data (json, yaml, toml, env…): the rows or the fields, not the code of the file. Showing `{` and
      // `"commentaire": …` told the user nothing about what the creation holds.
      if (lines !== null && t.id === 'data') return kbDataNode(kbDataInfo(text, name, 3))
      // Données structurées (artefacts quiz/cards/deck…) : code
      // coloré comme les autres familles — le JSON brut en gris était la carte
      // la moins lisible de la grille.
      if (lines !== null && (kbCodeLang(name) !== null || t.id === 'data' ||t.id === 'quiz' || t.id === 'cards' || t.id === 'resume' || t.id === 'fiche' || t.id === 'deck' || t.id === 'engine')) {
        return kbCodeBlock(text, kbCodeLang(name) || 'json', 4)
      }
      if (lines !== null) return [
        h('div', { className: 'kb6-prevtitle', key: 'tt' }, name || '—'),
        lines.map((l, i) => h('div', { className: 'kb6-line2', key: 'rl' + i }, l.slice(0, 90))),
      ]
      return [h('div', { className: 'kb6-prevtitle', key: 'tt' }, name || '—'), previewLine(1, 80), previewLine(2, 62)]
    }
    const KbArtMenu = (p0) => {
      const a = p0.a
      const hosted = p0.hosted === true
      const onAction = p0.onAction
      const pinned = p0.pinned === true
      const onPin = p0.onPin
      const pair = React.useState(false)
      const open = pair[0]
      const setOpen = pair[1]
      // Sens du menu (28/09) : près du bas de la fenêtre, le menu s'ouvre
      // AU-DESSUS du bouton — sinon sa queue dépasse le bas de l'écran.
      const btnRectRef = React.useRef(null)
      const upPair = React.useState(false)
      const up = upPair[0]
      const setUp = upPair[1]
      const renamePair = React.useState(false)
      const renaming = renamePair[0]
      const setRenaming = renamePair[1]
      const namePair = React.useState(a.name || '')
      const newName = namePair[0]
      const setNewName = namePair[1]
      useKbSites()
      const siteOn = kbIsPage(a.name) ? kbSites.siteOf(a.path) : null
      const sitesHere = kbIsPage(a.name) && kbSites.shown()
      const item = (id, icon, label, danger, onClick, mark) => h('button', { type: 'button', key: id, className: 'kb6-menu-item' + (danger === true ? ' danger' : ''), 'data-kb': mark, onClick: onClick }, Icon(icon, 14), h('span', null, label))
      if (renaming === true) {
        return h('div', { className: 'kb6-menu', onClick: (e) => e.stopPropagation() },
          h('input', { className: 'kb6-menu-input', value: newName, autoFocus: true, onChange: (e) => setNewName(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') { setRenaming(false); onAction('rename', a, { name: newName }) } if (e.key === 'Escape') setRenaming(false) } }),
          h('div', { style: { display: 'flex', gap: '6px' } },
            h('button', { type: 'button', className: 'kb6-btn kb6-btn-primary', onClick: () => { setRenaming(false); onAction('rename', a, { name: newName }) } }, kbt('kbui.rename')),
            h('button', { type: 'button', className: 'kb6-btn', onClick: () => setRenaming(false) }, kbt('kbui.cancel'))))
      }
      return h('div', { className: 'kb6-menu-wrap', onClick: (e) => e.stopPropagation() },
        h('button', { type: 'button', className: 'kb6-btn kb6-menu-btn', title: kbt('kbui.actions'), onClick: (e) => { btnRectRef.current = kbAncreDe(e.currentTarget); try { const r = e.currentTarget.getBoundingClientRect(); setUp((r.bottom + 360) > (window.innerHeight || 900)) } catch (e2) { /* repli : menu vers le bas */ } setOpen(open !== true) } }, Icon('more', 15)),
        (open === true ? h('div', { className: 'kb6-menu' + (up === true ? ' kb6-menu-up' : '') },
          item('download', 'download', kbt('kbui.download'), false, () => { setOpen(false); onAction('download', a) }, 'action-export'),
          item('reveal', 'folderOpen', kbt('kbui.reveal'), false, () => { setOpen(false); onAction('reveal', a) }),
          item('fav', 'star', kbt(pinned === true ? 'kbui.unfav' : 'kbui.fav'), false, () => { setOpen(false); if (typeof onPin === 'function') onPin() }),
          item('rename', 'fileText', kbt('kbui.rename'), false, () => { setOpen(false); setRenaming(true) }),
          item('duplicate', 'package', kbt('kbui.duplicate'), false, () => { setOpen(false); onAction('duplicate', a) }, 'action-clone'),
          item('share', 'share', kbt('kbui.share'), false, () => { setOpen(false); onAction('share', a, { anchor: btnRectRef.current }) }),
          item('copylink', 'link', hosted === true ? kbt('kbui.copylink') : kbt('kbui.copylink.hosted'), false, () => { setOpen(false); onAction('copy-link', a) }),
          (sitesHere !== true ? null : (siteOn === null
            ? item('publish', 'globe', kbe('Publish…'), false, () => { setOpen(false); onAction('publish', a, { anchor: btnRectRef.current }) }, 'action-publish')
            : [
              item('site-open', 'globe', kbe('Open online page'), false, () => { setOpen(false); onAction('site-open', a) }, 'action-site-open'),
              item('site-update', 'refresh', kbe('Update online page'), false, () => { setOpen(false); onAction('site-update', a) }, 'action-site-update'),
              item('site-down', 'trash', kbe('Take down online page…'), true, () => { setOpen(false); onAction('site-down', a, { anchor: btnRectRef.current }) }, 'action-site-down'),
            ])),
          item('delete', 'trash', kbt('kbui.delete'), true, () => { setOpen(false); onAction('delete', a) })) : null))
    }
    // Pieces produites en serie : six « SPEC.md » cote a cote portaient le meme
    // nom et ne se distinguaient que par l'apercu, illisible a cette taille.
    // La premiere ligne utile du document devient le sous-titre de la carte.
    const kbArtFirstLine = (preview) => {
      const text = (preview !== null && preview !== undefined && typeof preview === 'object' && typeof preview.text === 'string')
        ? preview.text
        : (typeof preview === 'string' ? preview : '')
      if (typeof text !== 'string' || text.length === 0) return ''
      const lines = String(text).split('\n').map((l) => l.trim())
        .filter((l) => l.length > 0 && /^[-_=*]{3,}$/.test(l) === false)
      if (lines.length === 0) return ''
      // Markup marks are not shown as text: backticks, emphasis stars, a quote or list bullet at the start.
      return kbArtPlain(lines[0]).slice(0, 96)
    }
    const KbArtCard = ({ a, onOpen, preview, onAction, pinned, onPin, read, appear }) => {
      useKbSites()
      const siteOn = kbIsPage(a.name) ? kbSites.siteOf(a.path) : null
      const t = kbArtType(a.name)
      // Répertoire, taille et première ligne masqués sur la carte (demande
      // 26/09, maquette « barre fine + média plein-cadre ») : la barre ne
      // montre que l'icône, le nom et le badge — le reste vit dans le title.
      const open = () => { if (typeof onOpen === 'function') onOpen() }
      // MiniApp : la carte montre le VISUEL du livrable (le vrai renderer,
      // réduit), pas un résumé JSON — demande 26/09. HTML et Markdown : rendu
      // VIVANT du document (iframe sandboxée à l'échelle) — le code coloré
      // reste en repli. Sans lecteur disponible, repli sur l'aperçu historique.
      const contenu = t.id === 'miniapp'
        ? h(KbArtMiniVisual, { path: a.path, name: a.name, read: (typeof read === 'function') ? read : null, fallback: previewContent(t, a.name, preview, a.path, a.size) })
        : ((t.id === 'html' || t.id === 'doc') && typeof read === 'function')
          ? h(KbArtLiveVisual, { path: a.path, name: a.name, lang: t.id === 'doc' ? 'md' : 'html', read: read, fallback: previewContent(t, a.name, preview, a.path, a.size) })
          : previewContent(t, a.name, preview, a.path, a.size)
      return h('div', { className: 'kb6-card' + (typeof appear === 'string' ? appear : ''), title: a.path },
        h('div', { className: 'kb6-cardrow' },
          h('div', { className: 'kb6-ico kb6-ico-ti kb8-sl-stage' }, kbTiArt(kbTiOfName(a.name))),
          h('div', { className: 'kb6-cname' },
            h('div', { className: 'kbg-name', title: a.name || undefined }, a.name || '—')),
          h('span', { className: 'kb6-type', style: { background: t.tint, '--kb6-ink': t.color } }, t.label),
          h('button', { type: 'button', className: 'kb6-cbtn', 'data-kb': 'art-locate', title: kbt('kbui.localiser') + a.path, onClick: (e) => { e.stopPropagation(); if (typeof onAction === 'function') onAction('reveal', a) } }, Icon('folderOpen', 13)),
          h('button', {
            type: 'button', className: 'kb6-cbtn kb6-pinbtn' + (pinned === true ? ' on' : ''), 'data-kb': 'art-pin',
            'aria-pressed': pinned === true ? 'true' : 'false',
            title: pinned === true ? kbt('ui.unpin') : kbe('Pin to top'),
            onClick: (e) => { e.stopPropagation(); if (typeof onPin === 'function') onPin(a.path) },
          }, Icon('star', 13)),
          (typeof onAction === 'function' ? h(KbArtMenu, { a: a, hosted: false, onAction: onAction, pinned: pinned, onPin: onPin }) : null)),
        h('div', { className: 'kb6-prev kb6-prev-' + t.id + (t.id === 'miniapp' ? ' kb6-prev-mini' : ''), 'data-kb': 'art-prev', onClick: open }, contenu),
        // The header row of a tile has no room left for a word: the mark floats over the corner of the preview.
        (siteOn !== null ? h('span', { className: 'kb6-online kb6-online-float', 'data-kb': 'art-online', title: siteOn.url }, h('span', { className: 'kb6-online-dot', 'aria-hidden': 'true' }), kbe('Online')) : null))
    }
    // ── Artefacts rejouables
    // Contrat partage du systeme Kybernos : un artefact a un `kind`, un `title`
    // et une liste d'`items` ; chaque item porte un `payload`. Les agents
    // ecrivent ces fichiers a la main, donc on accepte aussi les formes
    // courtes : tableau nu, paires [recto, verso], ou `cards` au lieu d'`items`.
    const kbArtItems = (text) => {
      let data = null
      try { data = JSON.parse(String(text || '')) } catch (e) { data = null }
      if (Array.isArray(data) === true) return data
      if (data !== null && typeof data === 'object') {
        if (Array.isArray(data.items) === true) return data.items
        if (Array.isArray(data.cards) === true) return data.cards
        if (Array.isArray(data.questions) === true) return data.questions
        // Un `*.miniapp.json` porte ses lots dans `data[]` — la forme des skills
        // (artifact-bricks, slides, places). Sans cette branche, l'enveloppe
        // `{items: data}` que fabriquait ArtBody était la seule lue, et les
        // renderers qui lisent `data` (briques) partaient sur un repli.
        if (Array.isArray(data.data) === true) return data.data
        return []
      }
      // Repli texte : une ligne non vide = un item.
      return String(text || '').split('\n').map((l) => l.trim()).filter((l) => l !== '')
    }
    const kbPayload = (it) => (it !== null && typeof it === 'object' && it.payload !== null && typeof it.payload === 'object') ? it.payload : (it !== null && typeof it === 'object' ? it : null)
    const kbQuizItems = (text) => kbArtItems(text).map((it) => {
      const p = kbPayload(it)
      if (p === null) return { q: String(it), choices: [], answer: -1, why: '' }
      const raw = Array.isArray(p.choices) === true ? p.choices : (Array.isArray(p.options) === true ? p.options : [])
      const choices = raw.map((c) => String(c))
      let answer = p.answer
      const asNum = typeof answer === 'number' ? answer : parseInt(String(answer), 10)
      const asText = typeof answer === 'string' ? choices.indexOf(answer) : -1
      const idx = asText >= 0 ? asText : (typeof asNum === 'number' && isNaN(asNum) === false ? asNum : -1)
      return {
        q: String(p.question !== undefined ? p.question : (p.title !== undefined ? p.title : '')),
        choices: choices,
        answer: idx,
        why: typeof p.explanation === 'string' ? p.explanation : '',
      }
    }).filter((x) => x.q !== '' && x.choices.length > 0)
    const kbCardItems = (text) => kbArtItems(text).map((it) => {
      if (Array.isArray(it) === true) return { front: String(it[0] !== undefined ? it[0] : ''), back: String(it[1] !== undefined ? it[1] : '') }
      const p = kbPayload(it)
      if (p === null) return { front: String(it), back: '' }
      const f = p.front !== undefined ? p.front : (p.question !== undefined ? p.question : (p.term !== undefined ? p.term : ''))
      const b = p.back !== undefined ? p.back : (p.answer !== undefined ? p.answer : (p.definition !== undefined ? p.definition : ''))
      return { front: String(f), back: String(b) }
    }).filter((x) => x.front !== '' || x.back !== '')

    // QCM : on repond a tout, on corrige, on relance. Aucun score n'est
    // conserve par le plugin — la mesure appartient au systeme d'artefacts.
    const KbQuizPlay = ({ text, name, onEditParams, onScore, onReplay, round: extRound }) => {
      const items = React.useMemo(() => kbQuizItems(text), [text])
      const [picks, setPicks] = React.useState({})
      const [checked, setChecked] = React.useState(false)
      const [round, setRound] = React.useState(typeof extRound === 'number' ? extRound : 1)
      if (items.length === 0) return h('div', { className: 'kbg-empty' }, kbe('Unreadable quiz: no usable item in ') + name)
      const answered = Object.keys(picks).length
      const good = items.reduce((n, it, i) => n + (picks[i] === it.answer ? 1 : 0), 0)
      const replay = () => { setPicks({}); setChecked(false); setRound(round + 1); if (typeof onReplay === 'function') onReplay() }
      const doCheck = () => { setChecked(true); if (typeof onScore === 'function') onScore(good, items.length, { round: round }) }
      return h('div', { className: 'kbq-wrap', 'data-kb': 'quiz' },
        h('div', { className: 'kbq-bar' },
          h('span', { className: 'kbq-stat', 'data-kb': 'quiz-progress' }, answered + ' / ' + items.length + (answered > 1 ? kbe(' answered', ' répondues') : kbe(' answered', ' répondu'))),
          (checked === true ? h('span', { className: 'kbq-stat kbq-score', 'data-kb': 'quiz-score' }, good + ' / ' + items.length + (good > 1 ? kbe(' correct', ' justes') : kbe(' correct', ' juste'))) : null),
          (round > 1 ? h('span', { className: 'kbq-stat kbq-round' }, kbe('retry #') + round) : null),
          h('span', { className: 'kbq-spacer' }),
          (typeof onEditParams === 'function' ? h('button', { type: 'button', className: 'kbq-btn', 'data-kb': 'quiz-edit-params', onClick: onEditParams, title: kbe('Change the settings and regenerate') }, Icon('settings', 13), kbe(' Edit')) : null),
          (checked === true
            ? h('button', { type: 'button', className: 'kbq-btn kbq-btn-primary', 'data-kb': 'quiz-replay', onClick: replay }, Icon('rotateCcw', 13), kbe(' Replay'))
            : h('button', {
              type: 'button', className: 'kbq-btn kbq-btn-primary', 'data-kb': 'quiz-check',
              disabled: answered < items.length,
              title: answered < items.length ? kbe('Answer every question before grading') : kbe('Grade'),
              onClick: doCheck,
            }, Icon('check', 13), kbe(' Check')))),
        h('ol', { className: 'kbq-list' }, items.map((it, i) => {
          const picked = picks[i]
          return h('li', { className: 'kbq-item', key: 'q' + i, 'data-kb': 'quiz-item' },
            h('div', { className: 'kbq-q' }, h('span', { className: 'kbq-n' }, String(i + 1)), it.q),
            h('div', { className: 'kbq-choices' }, it.choices.map((c, j) => {
              const isPicked = picked === j
              const isRight = checked === true && j === it.answer
              const isWrong = checked === true && isPicked === true && j !== it.answer
              return h('button', {
                type: 'button', key: 'c' + j,
                className: 'kbq-choice' + (isPicked === true ? ' picked' : '') + (isRight === true ? ' right' : '') + (isWrong === true ? ' wrong' : ''),
                'aria-pressed': isPicked === true ? 'true' : 'false',
                disabled: checked === true,
                onClick: () => setPicks((old) => Object.assign({}, old, { [i]: j })),
              },
                h('span', { className: 'kbq-mark' }, isRight === true ? Icon('check', 12) : (isWrong === true ? Icon('x', 12) : null)),
                h('span', { className: 'kbq-ctext' }, c))
            })),
            (checked === true && it.why !== '' ? h('div', { className: 'kbq-why' }, it.why) : null),
            (checked === true && it.why === '' && picked !== it.answer && it.answer >= 0 ? h('div', { className: 'kbq-why' }, kbe('Correct answer: ') + it.choices[it.answer]) : null),
            (checked === true && it.answer < 0 ? h('div', { className: 'kbq-why kbq-why-warn' }, kbe('This item declares no correct answer — artifact to fix.')) : null))
        })))
    }

    // Flashcards : recto/verso, on retourne, on compte, on relance.
    const KbCardsPlay = ({ text, name }) => {
      const items = React.useMemo(() => kbCardItems(text), [text])
      const [flipped, setFlipped] = React.useState({})
      const [round, setRound] = React.useState(1)
      if (items.length === 0) return h('div', { className: 'kbg-empty' }, kbe('Unreadable card deck: no usable item in ') + name)
      const seen = Object.keys(flipped).length
      const replay = () => { setFlipped({}); setRound(round + 1) }
      return h('div', { className: 'kbf-wrap', 'data-kb': 'cards' },
        h('div', { className: 'kbq-bar' },
          h('span', { className: 'kbq-stat', 'data-kb': 'cards-progress' }, seen + ' / ' + items.length + (seen > 1 ? kbe(' returned', ' retournées') : kbe(' returned', ' retournée'))),
          (round > 1 ? h('span', { className: 'kbq-stat kbq-round' }, kbe('retry #') + round) : null),
          h('span', { className: 'kbq-spacer' }),
          h('button', { type: 'button', className: 'kbq-btn', 'data-kb': 'cards-reveal', onClick: () => { const all = {}; items.forEach((_, i) => { all[i] = true }); setFlipped(all) } }, kbe('Reveal all')),
          h('button', { type: 'button', className: 'kbq-btn kbq-btn-primary', 'data-kb': 'cards-replay', onClick: replay }, Icon('rotateCcw', 13), kbe(' Replay'))),
        h('div', { className: 'kbf-grid' }, items.map((it, i) => {
          const on = flipped[i] === true
          return h('div', {
            key: 'c' + i, className: 'kbf-card' + (on === true ? ' on' : ''),
            'data-kb': 'card', role: 'button', tabIndex: 0,
            'aria-pressed': on === true ? 'true' : 'false',
            onClick: () => setFlipped((old) => Object.assign({}, old, { [i]: old[i] !== true })),
            onKeyDown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setFlipped((old) => Object.assign({}, old, { [i]: old[i] !== true })) } },
          },
            h('div', { className: 'kbf-side' }, it.front),
            h('div', { className: 'kbf-back' }, it.back !== '' ? it.back : '—'),
            h('div', { className: 'kbf-card-hint' }, on === true ? kbe('back') : kbe('front — click to flip')))
        })))
    }

    // Chargement partage entre la page pleine et le popup. `rev` is the refresh counter: bumping it re-reads the file from disk, so a
    // page the agent just rewrote shows its new state without closing the pane (the popup's `art-popup-reload` button does exactly that).
    const useArtLoad = (path, rev) => {
      const pair = React.useState({ state: 'loading', text: '', truncated: false, error: null })
      const load = pair[0]
      const setLoad = pair[1]
      React.useEffect(() => {
        let dead = false
        setLoad({ state: 'loading', text: '', truncated: false, error: null })
        host.call('kybers/art-read', { path: path }).then((res) => {
          if (dead === true) return
          if (res !== null && res !== undefined && res.ok === true) setLoad({ state: 'ok', text: String(res.text || ''), truncated: res.truncated === true, error: null })
          else setLoad({ state: 'error', text: '', truncated: false, error: res !== null && res !== undefined ? String(res.error || kbe('error')) : kbe('error') })
        }).catch((e) => { if (dead === false) setLoad({ state: 'error', text: '', truncated: false, error: String(e && e.message ? e.message : e) }) })
        return () => { dead = true }
      }, [path, rev])
      return load
    }

    // ── Data view: a table, a list or the named fields — the source is behind one button
    // The node of a nested JSON value: a leaf is `name  value`; an object or a list folds under its name and says what it holds.
    const KbDataNode = ({ k, v, depth }) => {
      const nested = v !== null && typeof v === 'object'
      if (nested === false || (Array.isArray(v) === true ? v.length === 0 : Object.keys(v).length === 0)) {
        const kind = v === null ? 'nul' : (typeof v === 'number' ? 'num' : (typeof v === 'boolean' ? 'bool' : 'str'))
        return h('div', { className: 'kb-dkv' }, h('span', { className: 'kb-dk' }, String(k)), h('span', { className: 'kb-dv ' + kind }, nested === true ? (Array.isArray(v) === true ? '[ ]' : '{ }') : (v === null ? '—' : String(v))))
      }
      const arr = Array.isArray(v) === true
      const keys = arr === true ? v.map((x, i) => String(i + 1)) : Object.keys(v)
      const shown = keys.slice(0, 60)
      return h('details', { className: 'kb-dnode', open: depth < 1 },
        h('summary', null, h('span', { className: 'kb-dk' }, String(k)), h('span', { className: 'kb-dm' }, kbDataCell(v))),
        h('div', { className: 'kb-dkids' },
          shown.map((kk, i) => {
            // An item of a list is named after what identifies it (name, title, id…) when it has one: `#3` alone says nothing.
            let label = kk
            if (arr === true) {
              const it = v[i]
              const own = (it !== null && typeof it === 'object' && Array.isArray(it) === false) ? ['name', 'title', 'label', 'id', 'slug'].map((f) => it[f]).filter((x) => typeof x === 'string' && x.length > 0)[0] : undefined
              label = '#' + kk + (own !== undefined ? ' · ' + (own.length > 40 ? own.slice(0, 39) + '…' : own) : '')
            }
            return h(KbDataNode, { key: kk + ':' + i, k: label, v: arr === true ? v[i] : v[kk], depth: depth + 1 })
          }),
          (keys.length > shown.length ? h('div', { className: 'kb-dm kb-dmore' }, kbt('deliv.data.capmore').replace('{n}', String(shown.length))) : null)))
    }
    const KbDataView = ({ text, name, truncated }) => {
      const rawPair = React.useState(false)
      const showRaw = rawPair[0]
      const setShowRaw = rawPair[1]
      const info = React.useMemo(() => kbDataInfo(text, name, 200), [text, name])
      const rawNode = h('pre', { className: 'kb6-pre', 'data-kb': 'data-source' }, text + (truncated === true ? '\n\n— ' + kbe('preview truncated') : ''))
      const structured = info.shape === 'table' || info.shape === 'list' || info.shape === 'record'
      if (structured === false) return info.shape === 'empty' ? h('div', { className: 'kbg-empty' }, kbt('deliv.data.nodata')) : rawNode
      const summary = kbDataSummary(info)
      let body
      if (showRaw === true) body = rawNode
      else if (info.shape === 'table' || info.shape === 'list') {
        const cols = info.shape === 'table' ? info.cols.slice(0, 12) : [kbt('deliv.data.value')]
        const rows = info.shape === 'table'
          ? info.rows.map((r) => cols.map((c, ci) => (r[ci] === undefined ? '' : r[ci])))
          : info.rows
        body = h('div', { className: 'kb-dwrap', 'data-kb': 'data-table' },
          h('table', { className: 'kb-dtbl' },
            h('thead', null, h('tr', null, cols.map((c, i) => h('th', { key: 'h' + i }, String(c))))),
            h('tbody', null, rows.map((r, ri) => h('tr', { key: 'r' + ri }, r.map((c, ci) => h('td', { key: 'c' + ci, title: String(c) }, String(c))))))))
      } else if (info.value !== undefined) {
        body = h('div', { className: 'kb-dwrap kb-dtree', 'data-kb': 'data-tree' },
          Object.keys(info.value).map((k, i) => h(KbDataNode, { key: k + ':' + i, k: k, v: info.value[k], depth: 0 })))
      } else {
        body = h('div', { className: 'kb-dwrap kb-dtree', 'data-kb': 'data-tree' },
          (info.flat || []).map((e, i) => h('div', { className: 'kb-dkv', key: 'f' + i }, h('span', { className: 'kb-dk' }, e[0]), h('span', { className: 'kb-dv str' }, e[1]))))
      }
      const capped = showRaw !== true && (info.shape === 'table' || info.shape === 'list') && info.count > info.rows.length
      return h('div', { className: 'kb-dview', 'data-kb': 'data-view' },
        h('div', { className: 'kb-dbar' },
          h('span', { className: 'kb-dsum' }, summary),
          (capped === true ? h('span', { className: 'kb-dcap' }, kbt('deliv.data.cap').replace('{n}', String(info.rows.length)).replace('{m}', String(info.count))) : null),
          (truncated === true && showRaw !== true ? h('span', { className: 'kb-dcap' }, kbt('deliv.data.partial')) : null),
          h('span', { className: 'grow' }),
          h('button', { type: 'button', className: 'kb6-btn', 'data-kb': 'data-source-toggle', 'aria-pressed': showRaw === true ? 'true' : 'false', onClick: () => setShowRaw(showRaw !== true) }, showRaw === true ? kbt('deliv.data.back') : kbt('deliv.data.src'))),
        body)
    }
    // Un seul lecteur pour les deux surfaces : le rendu ne doit pas dependre
    // de l'endroit ou l'artefact est ouvert.
    const ArtBody = ({ name, load, path, rev }) => {
      const kind = kbArtType(name).id
      const fam = kbArtFamille(name)
      // After a refresh (`rev` = the moment of the click) a file shown by its address is asked again under a new query, so the
      // browser cannot answer from its cache: the person sees what the agent just wrote, not the copy of a minute ago.
      const bust = typeof rev === 'number' && rev > 0 ? '&_=' + String(rev) : ''
      // Binaires (28/09) : le texte ne sert à rien — la source brute suffit.
      // Avant, l'échec de `art-read` (« fichier binaire ou illisible ») tombait
      // AVANT le rendu : une image affichait « Preview unavailable ». Image et
      // audio/vidéo rendent donc directement, sans attendre la lecture.
      if (kind === 'image') return h('div', { className: 'kb6-imgwrap' }, h('img', { className: 'kb6-imgfull', src: kbArtRawUrl(path) + bust, alt: name }))
      if (fam === 'av') {
        const video = /\.(mp4|m4v|mov|webm|mkv|avi|mpg|mpeg)$/i.test(String(name))
        return h('div', { className: 'kb6-avwrap' }, video === true
          ? h('video', { className: 'kb6-avfull', src: kbArtRawUrl(path) + bust, controls: true, title: name })
          : h('audio', { className: 'kb6-avfull', src: kbArtRawUrl(path) + bust, controls: true, title: name }))
      }
      // A file a declared editor can draw (the Office files): the editor shows it itself, read-only, and the bytes are never read as text.
      // Its `key` carries the refresh counter, so a reload mounts a new element and the editor reads the file again.
      const embedEditor = kbFileEditors.forName(name)
      if (embedEditor !== null && embedEditor.embed !== null && embedEditor.embeds(name) === true) return h(KbFileEmbed, { key: 'rev' + String(typeof rev === 'number' ? rev : 0), editor: embedEditor, path: path, name: name })
      if (load.state === 'loading') return h('div', { className: 'kbg-empty' }, kbt('kbui.loading'))
      if (load.state === 'error') return h('div', { className: 'kbg-empty' }, kbt('deliverables.notfound') + ' — ' + load.error)
      if (kind === 'html') return h('iframe', { className: 'kb6-frame', srcDoc: kbThemeDoc(load.text), sandbox: 'allow-scripts', title: name })
      // Documents md/txt (28/09) : le rendu VIVANT des cartes, en plein cadre —
      // le repli « generic » les traitait en JSON et finissait illisible.
      if (kind === 'doc') return h('iframe', { className: 'kb6-frame', srcDoc: kbThemeDoc('<!doctype html><html><head><meta charset="utf-8"><style>' + KB_DOC_CSS + '</style></head><body>' + kbMdToDoc(load.text) + '</body></html>'), sandbox: 'allow-scripts', title: name })
      // Data (json/yaml/csv…): the fields and rows, with the source one click away (it used to be the raw text only).
      if (kind === 'data') return h(KbDataView, { text: load.text, name: name, truncated: load.truncated === true })
      // pdf (28/09) : le navigateur sait l'afficher — iframe du fichier brut.
      if (/\.pdf$/i.test(String(name))) return h('iframe', { className: 'kb6-frame', src: kbArtRawUrl(path) + bust, title: name })
      // ── MiniApp universel (.miniapp.json)
      // Lit le JSON pour extraire kind + renderer, puis dispatche vers KbMiniApp.
      // Le texte interne est reconstruit au format attendu par les renderers
      // existants (qui lisent items[] via kbArtItems).
      if (kind === 'miniapp') {
        try {
          const parsed = JSON.parse(load.text)
          const innerKind = String(parsed.kind || 'generic')
          const renderer = String(parsed.renderer || KB_MINIAPP_RENDERERS[innerKind] || 'generic')
          // Le texte part BRUT : chaque renderer lit ce qu'il connaît (`data[]`
          // pour les briques et les diapos, `items[]` pour les quiz et les
          // cartes — kbArtItems accepte les deux). L'ancienne enveloppe
          // `{items: data}` faisait lire 0 lot à `kbBricksParse`, qui repliait
          // alors sur un archétype : ouvrir le château affichait « Retro Rocket ».
          return h(KbMiniApp, { text: load.text, name: name, path: path, renderer: renderer, kind: innerKind, meta: parsed })
        } catch (e) {
          return h('pre', { className: 'kb6-pre' }, load.text + '\n\n— ' + kbe('invalid Mini-app JSON: ') + String(e.message || e))
        }
      }
      // ── Legacy types (.quiz, .cards, .deck, etc.)
      const miniappRenderer = KB_MINIAPP_RENDERERS[kind] || 'generic'
      return h(KbMiniApp, { text: load.text, name: name, path: path, renderer: miniappRenderer, kind: kind })
    }

    // ── Registre de progression
    // Keeps the scores per artifact in <DSH_HOME>/kybernos/progress.json
    // via fetch direct (host.call passe par routeMap qui peut être en cache).
    const kbProgressStore = { data: null, loaded: false, subs: [] }
    const kbProgressFetch = (body) => fetch('/kybernos/art-progress', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body), credentials: 'same-origin'
    }).then((r) => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))
    const kbProgressLoad = () => {
      if (kbProgressStore.loaded) return Promise.resolve(kbProgressStore.data)
      return kbProgressFetch({ action: 'read' }).then((res) => {
        kbProgressStore.loaded = true
        kbProgressStore.data = (res !== null && res !== undefined && res.ok === true && res.data !== null && res.data !== undefined) ? res.data : { goals: {} }
        kbProgressStore.subs.forEach((fn) => { try { fn(kbProgressStore.data) } catch (e) {} })
        return kbProgressStore.data
      }).catch(() => {
        kbProgressStore.loaded = true
        kbProgressStore.data = { goals: {} }
        return kbProgressStore.data
      })
    }
    const kbProgressRecord = (artifactPath, score, max, meta) => {
      const entry = { artifact: artifactPath, score: score, max: max, date: new Date().toISOString(), round: (meta !== null && meta !== undefined && typeof meta.round === 'number') ? meta.round : 1 }
      if (meta !== null && meta !== undefined && typeof meta.duration_ms === 'number') entry.duration_ms = meta.duration_ms
      return kbProgressFetch({ action: 'record', entry: entry }).then((res) => {
        if (res !== null && res !== undefined && res.ok === true && res.data !== null && res.data !== undefined) {
          kbProgressStore.data = res.data
          kbProgressStore.subs.forEach((fn) => { try { fn(kbProgressStore.data) } catch (e) {} })
        }
        return res
      }).catch(() => null)
    }
    const kbProgressSubscribe = (fn) => {
      kbProgressStore.subs.push(fn)
      if (kbProgressStore.loaded) try { fn(kbProgressStore.data) } catch (e) {}
      return () => { kbProgressStore.subs = kbProgressStore.subs.filter((f) => f !== fn) }
    }
    // Charger au montage
    try { kbProgressLoad() } catch (e) {}

    // ── Renderer Slides
    const KbSlidesPlay = ({ text, name }) => {
      const items = React.useMemo(() => {
        try {
          const parsed = JSON.parse(text)
          const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.slides) ? parsed.slides : (Array.isArray(parsed.items) ? parsed.items : []))
          return arr.map((s) => {
            const p = (s !== null && typeof s === 'object' && s.payload !== null && typeof s.payload === 'object') ? s.payload : s
            return { heading: String(p.heading || p.title || ''), body: String(p.body || p.content || ''), notes: String(p.notes || '') }
          }).filter((x) => x.heading !== '' || x.body !== '')
        } catch (e) { return [] }
      }, [text])
      const [cur, setCur] = React.useState(0)
      if (items.length === 0) return h('div', { className: 'kbg-empty' }, kbe('Unreadable slides: no item in ') + name)
      const slide = items[cur] || items[0]
      return h('div', { className: 'kbs-wrap', 'data-kb': 'slides' },
        h('div', { className: 'kbs-slide' },
          h('div', { className: 'kbs-heading' }, slide.heading),
          h('div', { className: 'kbs-body' }, slide.body),
          (slide.notes !== '' ? h('div', { className: 'kbs-notes' }, Icon('fileText', 12), ' ' + slide.notes) : null)),
        h('div', { className: 'kbq-bar' },
          h('span', { className: 'kbq-stat' }, (cur + 1) + ' / ' + items.length),
          h('span', { className: 'kbq-spacer' }),
          h('button', { type: 'button', className: 'kbq-btn', disabled: cur === 0, onClick: () => setCur(cur - 1) }, kbe('← Prev.')),
          h('button', { type: 'button', className: 'kbq-btn kbq-btn-primary', disabled: cur >= items.length - 1, onClick: () => setCur(cur + 1) }, kbe('Next →'))))
    }

    // ── Renderer Media (vidéo/audio storyboard)
    const KbMediaPlay = ({ text, name }) => {
      const items = React.useMemo(() => {
        try {
          const parsed = JSON.parse(text)
          const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.scenes) ? parsed.scenes : (Array.isArray(parsed.segments) ? parsed.segments : (Array.isArray(parsed.items) ? parsed.items : [])))
          return arr.map((s) => {
            const p = (s !== null && typeof s === 'object' && s.payload !== null && typeof s.payload === 'object') ? s.payload : s
            return { narration: String(p.narration || p.text || ''), visual: String(p.visual || ''), timing: String(p.timing || ''), speaker: String(p.speaker || '') }
          }).filter((x) => x.narration !== '' || x.visual !== '')
        } catch (e) { return [] }
      }, [text])
      const [cur, setCur] = React.useState(0)
      if (items.length === 0) return h('div', { className: 'kbg-empty' }, kbe('Unreadable media: no item in ') + name)
      const scene = items[cur] || items[0]
      return h('div', { className: 'kbs-wrap', 'data-kb': 'media' },
        h('div', { className: 'kbs-slide' },
          (scene.speaker !== '' ? h('div', { className: 'kbs-speaker' }, Icon('mic', 12), ' ' + scene.speaker) : null),
          h('div', { className: 'kbs-heading' }, scene.narration),
          (scene.visual !== '' ? h('div', { className: 'kbs-body' }, Icon('play', 12), ' ' + scene.visual) : null),
          (scene.timing !== '' ? h('div', { className: 'kbs-timing' }, '⏱ ' + scene.timing) : null)),
        h('div', { className: 'kbq-bar' },
          h('span', { className: 'kbq-stat' }, kbe('Scene ') + (cur + 1) + ' / ' + items.length),
          h('span', { className: 'kbq-spacer' }),
          h('button', { type: 'button', className: 'kbq-btn', disabled: cur === 0, onClick: () => setCur(cur - 1) }, kbe('← Prev.')),
          h('button', { type: 'button', className: 'kbq-btn kbq-btn-primary', disabled: cur >= items.length - 1, onClick: () => setCur(cur + 1) }, kbe('Next →'))))
    }

    // ── Renderer Generic (fallback JSON)
    const KbGenericPlay = ({ text, name }) => {
      return h('pre', { className: 'kb6-pre' }, text + kbe('\n\n— Generic render: add artifact_miniapp.renderer in the skill for a dedicated render.'))
    }

    // ── Renderer « score » : maîtrise par thème (studencik-mastery)
    // Émis par kybers/studencik/score.cjs miniapp — { kind:'score',
    // renderer:'score', data:[thème…] } dans un fichier *.miniapp.json.
    // Ici AUCUN calcul : les chiffres viennent du registre, le script seul
    // fait foi (même partition que kyber-memory). Styles inline : le
    // préfixe kbs- appartient déjà au renderer slides.
    const KB_SCORE_NIVEAU_COULEUR = { Expert: '#16a34a', 'Maîtrise': '#16a34a', Solide: '#2563eb', 'En cours': '#d97706', 'Découverte': '#dc2626' }
    const KbScorePlay = ({ text, name }) => {
      const themes = React.useMemo(() => {
        try {
          const parsed = JSON.parse(text)
          const items = Array.isArray(parsed.items) === true ? parsed.items : []
          return items.slice().sort((a, b) => ((typeof a.maitrise === 'number' ? a.maitrise : -1) - (typeof b.maitrise === 'number' ? b.maitrise : -1)))
        } catch (e) { return null }
      }, [text])
      if (themes === null) return h('div', { className: 'kbg-empty' }, kbe('Mini-app score unreadable: invalid JSON in ') + name)
      if (themes.length === 0) return h('div', { className: 'kbg-empty' }, kbe('No themes — no score exists without recorded events.'))
      const chip = (label, extra) => h('span', Object.assign({
        style: { display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: '6px', fontSize: '11.5px', background: 'var(--dsw-alias-interactive-bg-active, rgba(127,127,127,.14))', color: 'var(--dsw-alias-label-secondary, #6b7280)' },
      }, extra || {}), label)
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' }, 'data-kb': 'score' },
        h('div', { className: 'kbq-bar' },
          h('span', { className: 'kbq-stat', 'data-kb': 'score-count' }, themes.length + (themes.length > 1 ? kbe(' themes') : kbe(' theme'))),
          h('span', { className: 'kbq-spacer' }),
          h('span', { className: 'kbq-stat' }, kbe('from most fragile to most solid'))),
        themes.map((t, i) => {
          const m = (typeof t.maitrise === 'number') ? t.maitrise : null
          const couleur = KB_SCORE_NIVEAU_COULEUR[t.niveau] || '#6b7280'
          const prog = (typeof t.progression === 'number') ? t.progression : null
          return h('div', { key: 't' + i, 'data-kb': 'score-row', style: { border: '1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.25))', borderRadius: '10px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '8px' } },
            h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' } },
              h('span', { 'data-kb': 'score-theme', style: { fontWeight: '600', fontSize: '14px', color: 'var(--dsw-alias-label-primary, inherit)' } }, String(t.theme || '?')),
              h('span', { 'data-kb': 'score-maitrise', style: { fontWeight: '700', fontSize: '18px', fontVariantNumeric: 'tabular-nums', color: couleur } }, m === null ? '—' : m.toFixed(1)),
              h('span', { 'data-kb': 'score-niveau', style: { fontSize: '11px', fontWeight: '600', color: '#fff', background: couleur, borderRadius: '6px', padding: '2px 8px' } }, String(t.niveau || '—')),
              h('span', { 'data-kb': 'score-progression', style: { marginLeft: 'auto', fontSize: '12px', fontWeight: '600', color: prog === null ? 'var(--dsw-alias-label-tertiary, #9ca3af)' : (prog >= 0 ? '#16a34a' : '#dc2626') } },
                prog === null ? kbe('Δ 7d: too early') : kbe('Δ 7d: ') + (prog >= 0 ? '+' : '') + prog.toFixed(1))),
            h('div', { style: { height: '8px', borderRadius: '4px', background: 'var(--dsw-alias-interactive-bg-active, rgba(127,127,127,.18))', overflow: 'hidden' } },
              h('div', { 'data-kb': 'score-barre', style: { height: '100%', width: (m === null ? 0 : Math.max(2, Math.round(m))) + '%', background: couleur, borderRadius: '4px' } })),
            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
              (t.quiz && typeof t.quiz.precision === 'number') ? chip(kbe('quiz ') + Math.round(t.quiz.precision * 100) + '% · ' + (t.quiz.items || 0) + kbe(' items')) : null,
              (t.quiz && typeof t.quiz.ratioTempsMoyen === 'number') ? chip(kbe('time ×') + t.quiz.ratioTempsMoyen.toFixed(2)) : null,
              (t.discussion && t.discussion.evenements) ? chip(t.discussion.evenements + (t.discussion.evenements > 1 ? kbe(' exchanges') : kbe(' exchange'))) : null,
              (Array.isArray(t.notionsEnDifficulte) === true) ? t.notionsEnDifficulte.map((n, j) => chip(String(n.notion) + ' ×' + n.fois, { style: Object.assign({}, { display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: '6px', fontSize: '11.5px' }, { background: 'rgba(217,119,6,.15)', color: '#b45309', border: '1px solid rgba(217,119,6,.4)' }) })) : null,
              chip((t.evenements || 0) + ((t.evenements || 0) > 1 ? kbe(' events') : kbe(' event')))))
        }))
    }

    // ── Renderer « places » : module externe à chaud (kb-places.js)
    // Le vrai code vit dans kybernos-plugin/kb-places.js, servi par la route
    // /kybernos/kb-places.js et évalué ici via fetch + new Function — même
    // patron que le chargeur de Leaflet. Itérer = éditer le fichier et recharger la page.
    const KBPLACES_SRCS = ['/kybernos/kb-places.js']
    let kbPlacesState = { status: 'idle', mod: null, error: null }
    let kbPlacesWaiters = []
    const kbPlacesEmit = () => {
      const w = kbPlacesWaiters
      kbPlacesWaiters = []
      for (const fn of w) { try { fn(kbPlacesState) } catch (e) { /* abonne mort */ } }
    }
    const kbPlacesEval = (src) => {
      const shim = { React: React }
      const run = new Function('globalThis', 'self', 'exports', 'module', 'define', src)
      run(shim, shim, undefined, undefined, undefined)
      return (shim.KB_PLACES !== undefined && shim.KB_PLACES !== null) ? shim.KB_PLACES : (window.KB_PLACES || null)
    }
    const kbPlacesLoad = () => {
      if (kbPlacesState.status === 'ok' || kbPlacesState.status === 'failed') return Promise.resolve(kbPlacesState)
      kbPlacesState = { status: 'loading', mod: null, error: null }
      const p = new Promise((res) => { kbPlacesWaiters.push(res) })
      const tryOne = (i) => {
        if (i >= KBPLACES_SRCS.length) {
          kbPlacesState = { status: 'failed', mod: null, error: 'kb-places unreachable' }
          kbPlacesEmit(); return
        }
        fetch(KBPLACES_SRCS[i], { method: 'GET' })
          .then((r) => { if (r === null || r === undefined || r.ok !== true) throw new Error('HTTP'); return r.text() })
          .then((src) => {
            const mod = kbPlacesEval(src)
            if (mod === null || typeof mod.component !== 'function') throw new Error('invalid module')
            kbPlacesState = { status: 'ok', mod: mod, error: null }
            kbPlacesEmit()
          })
          .catch(() => tryOne(i + 1))
      }
      tryOne(0)
      return p
    }
    const KbPlacesLazy = (props) => {
      const [st, setSt] = React.useState(kbPlacesState)
      React.useEffect(() => {
        let dead = false
        if (st.status === 'ok' || st.status === 'loading') { if (st.status === 'loading') kbPlacesLoad().then((s) => { if (!dead) setSt(s) }); return () => { dead = true } }
        kbPlacesLoad().then((s) => { if (!dead) setSt(s) })
        return () => { dead = true }
      }, [])
      if (st.status !== 'ok') return h('div', { className: 'kbg-empty' }, st.status === 'failed' ? (kbe('Places renderer unavailable: ') + st.error) : kbt('kbui.loading'))
      return h(st.mod.component, props)
    }

    // ── Map des renderers
// [KB-BRICKS-MINIAPP] renderer MiniApp « briques » (artifact-bricks).
// Installé / retiré par scripts/poser-renderer-briques.mjs — ne pas éditer ici, éditer scripts/renderer-briques.inc.js.
    // MiniApp « briques » — artifact-bricks.
    //
    // La géométrie est une DONNÉE : `data[]` porte une liste ordonnée de lots,
    // le rendu les pose dans cet ordre, puis laisse rejouer. Aucun réseau,
    // aucune dépendance, aucun CDN.
    //
    // Le moteur vit dans une IIFE : ce fichier fait 17 000 lignes et des noms
    // aussi banals que `cone`, `tree`, `plan` ou `renderScene` s'y
    // percuteraient. Rien de KB_BRICKS ne fuit hors du compartiment.
    const KB_BRICKS = (function () {
    /* ══════════════════════ MOTEUR (extrait du POC vérifié) */

const RAD = Math.PI / 180;
const $ = s => document.querySelector(s);
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
function mulberry32(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; } }
function hash(str){ let h=2166136261; for(let i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619); } return h>>>0; }

/* ============================ couleurs ============================ */
const C = {
  green:'#4C9A52', green2:'#3F8A47', pine:'#2F6B3A', pine2:'#255833',
  red:'#C4291C', darkRed:'#8E1B14', orange:'#E8772E',
  blue:'#2A6FD6', water:'#3FB6B0', azure:'#4FA3E3',
  white:'#F4F4F2', cream:'#EFE4C8', sand:'#E6D8B8',
  grey:'#9BA3A7', lightGrey:'#C3C8CB', darkGrey:'#5A6165', rock:'#7C848A',
  tan:'#D9C08C', brown:'#7A4E2B', wood:'#8E6239',
  yellow:'#F2C31A', black:'#25282A', purple:'#7B4FA8', pink:'#E39CB0'
};
const _rgbCache = new Map();
function hexRgb(h){
  let c = _rgbCache.get(h);
  if(c) return c;
  const s = h.replace('#','');
  const n = parseInt(s.length===3 ? s.split('').map(x=>x+x).join('') : s, 16);
  c = [n>>16&255, n>>8&255, n&255];
  _rgbCache.set(h,c); return c;
}
const _shadeCache = new Map();
function shade(hex, k){
  const key = hex + '|' + k.toFixed(3);
  let v = _shadeCache.get(key);
  if(v) return v;
  const [r,g,b] = hexRgb(hex);
  v = '#' + [r*k, g*k, b*k].map(x => clamp(Math.round(x),0,255).toString(16).padStart(2,'0')).join('');
  _shadeCache.set(key, v); return v;
}

/* ============================ modèle ============================ */
class BrickModel {
  constructor(){ this.bricks = []; this.occ = new Set(); this.groups = []; }
  has(x,y,z){ return this.occ.has(x+','+y+','+z); }
  place(x,y,z,w,d,hp,color,group,shape,decal){
    const b = { x,y,z,w,d,hp,color, group: group||'', shape: shape||'brick', decal: !!decal };
    if(!decal) for(let j=y;j<y+d;j++) for(let i=x;i<x+w;i++) for(let k=z;k<z+hp;k++) this.occ.add(i+','+j+','+k);
    this.bricks.push(b); return b;
  }
  bounds(){
    if(!this.bricks.length) return {x0:0,y0:0,z0:0,x1:1,y1:1,z1:1};
    let x0=1e9,y0=1e9,z0=1e9,x1=-1e9,y1=-1e9,z1=-1e9;
    for(const b of this.bricks){
      x0=Math.min(x0,b.x); y0=Math.min(y0,b.y); z0=Math.min(z0,b.z);
      x1=Math.max(x1,b.x+b.w); y1=Math.max(y1,b.y+b.d); z1=Math.max(z1,b.z+b.hp);
    }
    return {x0,y0,z0,x1,y1,z1};
  }
  palette(){
    const m = new Map();
    for(const b of this.bricks) m.set(b.color,(m.get(b.color)||0)+1);
    return [...m.entries()].sort((a,b)=>b[1]-a[1]);
  }
}
class Builder {
  constructor(seed){ this.m = new BrickModel(); this.rng = mulberry32(seed); this.cur = ''; }
  g(name){ this.cur = name; if(!this.m.groups.includes(name)) this.m.groups.push(name); return this; }
  put(x,y,z,w,d,hp,color,shape){ return this.m.place(x,y,z,w,d,hp,color,this.cur,shape); }
  dput(x,y,z,w,d,hp,color){ return this.m.place(x,y,z,w,d,hp,color,this.cur,'tile',true); }
  plate(x,y,w,d,color){ return this.put(x,y,0,w,d,1,color,'plate'); }
  fill(mask,z,hp,color){
    const col = (typeof color === 'function') ? color : (()=>color);
    for(const p of tileMask(mask,this.rng)) this.put(p.x,p.y,z,p.w,p.d,hp,col(p.x,p.y));
    return this;
  }
  discFill(mask,z,hp,color){ return this.fill(mask,z,hp,color); }
}

/* ============================ masques + pavage ============================ */
const K = (x,y) => x+','+y;
function rectMask(w,d,x0=0,y0=0){ const s=new Set(); for(let y=0;y<d;y++) for(let x=0;x<w;x++) s.add(K(x+x0,y+y0)); return s; }
function discMask(cx,cy,r){ const s=new Set(); const r2=r*r;
  for(let y=Math.floor(cy-r-1);y<=Math.ceil(cy+r+1);y++) for(let x=Math.floor(cx-r-1);x<=Math.ceil(cx+r+1);x++){
    const dx=x+0.5-cx, dy=y+0.5-cy; if(dx*dx+dy*dy<=r2+0.2) s.add(K(x,y)); } return s; }
function ringDiscMask(cx,cy,r,t){ const a=discMask(cx,cy,r); const b=discMask(cx,cy,Math.max(0.01,r-t));
  for(const k of b) a.delete(k); return a; }
function ringRectMask(w,d,t){ const a=rectMask(w,d); const b=rectMask(w-2*t,d-2*t,t,t); for(const k of b) a.delete(k); return a; }
function minus(mask,x,y,w,d){ const s=new Set(mask); for(let j=y;j<y+d;j++) for(let i=x;i<x+w;i++) s.delete(K(i,j)); return s; }
function offs(mask,dx,dy){ const s=new Set(); for(const k of mask){ const [x,y]=k.split(',').map(Number); s.add(K(x+dx,y+dy)); } return s; }

const SIZES = [[2,4],[4,2],[2,3],[3,2],[2,2],[1,4],[4,1],[1,3],[3,1],[1,2],[2,1],[1,1]];
function tileMask(mask, rng){
  const free = new Set(mask);
  const cells = [...mask].map(k => k.split(',').map(Number));
  cells.sort((a,b) => a[1]-b[1] || a[0]-b[0]);
  const out = [];
  for(const [x,y] of cells){
    if(!free.has(K(x,y))) continue;
    const fits = [];
    for(const [w,d] of SIZES){
      let ok = true;
      for(let j=0;j<d&&ok;j++) for(let i=0;i<w;i++) if(!free.has(K(x+i,y+j))){ ok=false; break; }
      if(ok) fits.push([w,d]);
    }
    let pick = fits.length ? fits[Math.floor(Math.pow(rng(),1.6)*Math.min(fits.length,3))] || fits[0] : [1,1];
    for(let j=0;j<pick[1];j++) for(let i=0;i<pick[0];i++) free.delete(K(x+i,y+j));
    out.push({x,y,w:pick[0],d:pick[1]});
  }
  return out;
}
function varc(rng, cols){ return () => cols[Math.floor(rng()*cols.length)]; }

/* ============================ structures ============================ */
function cone(b, cx, cy, z, r, levels, color, hp=3){
  for(let l=0;l<levels;l++){
    const r1 = r*(1 - l/levels);
    if(r1 < 0.6) break;
    const m = discMask(cx,cy,r1);
    if(m.size) b.fill(m, z + l*hp, hp, color);
  }
}
function pyramid(b, x, y, z, w, d, levels, color){
  for(let l=0;l<levels;l++){
    const ww = w-2*l, dd = d-2*l;
    if(ww < 2 || dd < 2) break;
    b.fill(rectMask(ww,dd,x+l,y+l), z+l*3, 3, color);
  }
}
function tree(b, x, y, z, h){
  b.put(x,y,z,1,1,3,C.brown,'brick');
  for(let l=0;l<h;l++){
    const r = 2.1 - l*0.42;
    if(r < 0.7) break;
    b.fill(discMask(x+0.5,y+0.5,r), z+3+l*2, 2, l%2 ? C.pine : C.pine2);
  }
}

/* ============================ archétypes ============================ */
const BUILDERS = {
  castle(seed){
    const b = new Builder(seed); const R = b.rng;
    b.g('Baseplate'); b.plate(0,0,96,96,C.green);
    b.g('Moat'); b.fill(ringDiscMask(48,48,45,4), 1, 1, varc(R,[C.water,C.azure]));
    const stone = varc(R,[C.lightGrey,C.grey,C.tan,'#B7BCC0']);
    const reds  = varc(R,[C.red,C.darkRed]);
    b.g('Curtain wall');
    const wall = offs(ringRectMask(58,58,2), 19, 19);
    const gate = minus(wall, 26, 19, 6, 2);
    for(let l=0;l<5;l++) b.fill(gate, 1+l*3, 3, stone);
    b.g('Battlements');
    for(const k of gate){ const [x,y]=k.split(',').map(Number); if((x+y)%2===0) b.put(x,y,16,1,1,3,stone()); }
    b.g('Corner towers');
    for(const [cx,cy] of [[26,26],[69,26],[26,69],[69,69]]){
      const ring = ringDiscMask(cx,cy,5.2,2);
      for(let l=0;l<11;l++) b.fill(ring, 1+l*3, 3, stone);
      b.fill(discMask(cx,cy,5.2), 31, 3, stone);
      cone(b, cx, cy, 34, 5.2, 5, reds(), 3);
    }
    b.g('Gatehouse');
    for(let l=0;l<8;l++) b.fill(rectMask(8,3,25,18), 1+l*3, 3, stone);
    b.put(26,18,25,2,1,3,stone()); b.put(31,18,25,2,1,3,stone());
    for(let l=0;l<3;l++){ b.fill(rectMask(3,3,25,18), 25+l*3, 3, stone); b.fill(rectMask(3,3,31,18), 25+l*3, 3, stone); }
    b.fill(rectMask(3,3,25,18), 34, 3, stone); b.fill(rectMask(3,3,31,18), 34, 3, stone);
    b.g('Keep');
    const keep = offs(ringRectMask(16,16,3), 40, 40);
    for(let l=0;l<14;l++) b.fill(keep, 1+l*3, 3, stone);
    for(let l=0;l<2;l++) b.fill(offs(ringRectMask(16,16,2),40,40), 43+l*3, 3, stone);
    b.fill(offs(rectMask(16,16),40,40), 46, 3, C.wood);
    pyramid(b, 40, 40, 49, 16, 16, 4, reds());
    b.g('Trees');
    [[30,80],[28,84],[84,30],[80,84],[84,84]].forEach(([x,y]) => tree(b,x,y,1,5));
    return { model:b.m, desc:'A stone castle with battlemented walls, four round corner towers with red-cone roofs, a gatehouse, a tall keep with a stepped red roof, a wide moat and pine trees.' };
  },

  chalet(seed){
    const b = new Builder(seed); const R = b.rng;
    b.g('Snowy ground'); b.plate(0,0,26,22,C.white);
    const stone = varc(R,[C.lightGrey,C.grey,C.tan]);
    const wood  = varc(R,[C.wood,C.brown,C.tan]);
    const roof  = varc(R,[C.darkRed,'#7A1A12',C.brown]);
    const walls = rectMask(18,14,4,4);
    b.g('Stone ground floor');
    for(let l=0;l<4;l++) b.fill(walls, 1+l*3, 3, stone);
    b.g('Log walls');
    for(let l=0;l<6;l++) b.fill(walls, 13+l*3, 3, wood);
    b.g('Roof');
    for(let l=0;l<7;l++){
      const w = 18-2*l, d = 14-2*l;
      if(w<2 || d<2) break;
      b.fill(rectMask(w,d,4+l,4+l), 31+l*3, 3, roof);
    }
    b.g('Details');
    b.dput(11,18,1,2,1,3,C.brown);
    b.dput(5,18,16,3,1,3,C.black); b.dput(14,18,16,3,1,3,C.black);
    b.dput(5,18,22,3,1,3,C.black); b.dput(14,18,22,3,1,3,C.black);
    b.fill(rectMask(20,2,3,16), 13, 1, C.brown);
    [[2,2],[22,2],[2,18],[22,18]].forEach(([x,y]) => tree(b,x,y,1,6));
    return { model:b.m, desc:'A cozy two-story alpine chalet with a stone ground floor, log walls, a wide dark red gable roof, warm dark windows and a ring of pine trees on snow.' };
  },

  lighthouse(seed){
    const b = new Builder(seed); const R = b.rng;
    b.g('Sea'); b.plate(0,0,44,40,C.water);
    b.g('Rocky point');
    b.fill(discMask(22,20,15), 1, 2, varc(R,[C.rock,C.darkGrey,C.grey]));
    b.fill(discMask(22,20,13), 3, 2, C.grey);
    b.g('Tower');
    for(let l=0;l<22;l++) b.fill(discMask(22,20,4.2), 5+l*3, 3, l%4<2 ? C.white : C.red);
    b.g('Lantern room');
    b.fill(discMask(22,20,4.2), 71, 3, C.darkGrey);
    b.fill(ringDiscMask(22,20,4.2,0.7), 74, 3, C.lightGrey);
    b.fill(discMask(22,20,3.6), 74, 3, C.yellow);
    cone(b, 22, 20, 77, 4.2, 4, C.red);
    b.g('Keeper cottage');
    const cot = rectMask(8,6,27,17);
    for(let l=0;l<4;l++) b.fill(cot, 5+l*3, 3, varc(R,[C.white,C.cream]));
    b.fill(discMask(31,20,5), 17, 3, C.brown);
    cone(b, 31, 20, 20, 4.8, 4, C.darkRed);
    b.g('Shore'); [[12,12],[14,30],[32,12]].forEach(([x,y]) => tree(b,x,y,5,4));
    return { model:b.m, desc:"A red-and-white striped lighthouse on a rocky harbor point, with a keeper's cottage, a warm lantern room and a small stand of pines." };
  },

  rocket(seed){
    const b = new Builder(seed); const R = b.rng;
    b.g('Launch pad'); b.plate(0,0,34,34,C.grey);
    b.fill(rectMask(34,34), 1, 1, (x,y) => (Math.floor(y/3)%2) ? C.yellow : C.white);
    b.g('Fins');
    for(const [dx,dy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
      for(let l=0;l<6;l++){
        const w = 7-l;
        b.fill(rectMask(w,w, dx<0 ? 12-w : 22, dy<0 ? 12-w : 22), 2+l*3, 3, C.red);
      }
    }
    b.g('Body');
    for(let l=0;l<20;l++) b.fill(discMask(17,17,5), 2+l*3, 3, l%5===0 ? C.red : C.white);
    b.g('Nose cone'); cone(b, 17, 17, 62, 5.4, 7, C.white);
    b.fill(discMask(17,17,1.3), 80, 3, C.red);
    b.g('Windows'); b.dput(16,12,38,2,1,3,C.azure);
    return { model:b.m, desc:'A 1950s white-and-red rocket on four swept fins, standing on a striped launch pad, with a porthole and a tapered nose cone.' };
  },

  robot(seed){
    const b = new Builder(seed); const R = b.rng;
    b.g('Base'); b.plate(0,0,18,16,C.lightGrey);
    b.g('Legs');
    [[3,4],[11,4]].forEach(([x,y]) => { for(let l=0;l<3;l++) b.fill(rectMask(4,5,x,y), 1+l*3, 3, C.darkGrey); });
    b.g('Body'); b.fill(rectMask(18,9,0,4), 7, 3, C.darkGrey);
    for(let l=0;l<7;l++) b.fill(rectMask(12,9,3,4), 10+l*3, 3, l<2 ? C.azure : C.grey);
    b.dput(6,13,19,4,1,3,C.yellow); b.dput(8,13,25,2,1,3,C.white);
    b.g('Arms');
    [[0,4],[15,4]].forEach(([x,y]) => {
      for(let l=0;l<6;l++) b.fill(rectMask(3,3,x,y), 10+l*3, 3, C.grey);
      b.put(x,y,28,3,3,2,C.darkGrey,'plate');
      b.put(x,y,30,1,1,3,C.rock); b.put(x+2,y+2,30,1,1,3,C.rock);
    });
    b.g('TV head');
    for(let l=0;l<6;l++) b.fill(rectMask(11,7,4,6), 31+l*3, 3, varc(R,[C.cream,C.white,'#E2D6BC']));
    b.dput(5,13,33,9,1,12,C.black);
    b.dput(6,13.6,38,3,0.5,3,C.yellow); b.dput(11,13.6,38,3,0.5,3,C.yellow);
    b.dput(7,13.6,34,5,0.5,2,C.darkGrey);
    b.g('Antenna'); b.put(9,6,49,1,1,3,C.darkGrey,'brick'); b.put(9,6,52,1,1,3,C.orange,'brick');
    return { model:b.m, desc:'A cheerful robot with a cream TV head, glowing pixel eyes, chunky claw hands and an antenna, standing on a light grey baseplate.' };
  },

  canal(seed){
    const b = new Builder(seed); const R = b.rng;
    b.g('Baseplate'); b.plate(0,0,48,48,C.green);
    b.g('Canal'); b.fill(rectMask(48,12,0,18), 1, 1, varc(R,[C.water,C.azure]));
    b.fill(rectMask(48,1,0,17), 1, 1, C.tan); b.fill(rectMask(48,1,0,30), 1, 1, C.tan);
    const brickCols = [[C.red,C.darkRed],[C.tan,C.brown],[C.white,C.cream],[C.blue,C.azure]];
    b.g('Canal houses');
    [2,11,20,29].forEach((x, i) => {
      const cols = brickCols[i%4];
      for(let l=0;l<10;l++) b.fill(rectMask(8,10,x,4), 1+l*3, 3, l===0 ? cols[1] : varc(R,cols)());
      b.dput(x+2,14,16,2,1,3,C.white); b.dput(x+5,14,16,2,1,3,C.white);
      b.dput(x+2,14,22,2,1,3,C.white); b.dput(x+5,14,22,2,1,3,C.white);
      b.dput(x+3,14,1,2,1,3,C.darkGrey);
      for(let s=0;s<4;s++){
        const w = 8-2*s; if(w<2) break;
        b.fill(rectMask(w,1,x+s,13), 31+s*3, 3, cols[1]);
      }
    });
    b.g('Clock tower');
    for(let l=0;l<28;l++) b.fill(rectMask(7,7,38,3), 1+l*3, 3, varc(R,[C.cream,C.tan]));
    b.dput(39,10,68,4,1,4,C.white); b.dput(40,10,71,2,1,4,C.black);
    b.fill(rectMask(7,7,38,3), 85, 3, C.tan);
    cone(b, 41.5, 6.5, 88, 4.2, 6, C.green);
    b.g('Canal bridge');
    for(let l=0;l<3;l++) b.fill(rectMask(6,13,20,18), 2+l, 1, l===1 ? C.lightGrey : C.tan);
    b.fill(rectMask(2,13,19,18), 5, 1, C.tan); b.fill(rectMask(2,13,26,18), 5, 1, C.tan);
    b.g('Quay');
    for(let x=2;x<46;x+=6) tree(b, x, 33, 1, 4);
    b.put(6,15,1,2,2,3,C.grey,'brick'); b.put(30,15,1,2,2,3,C.grey,'brick');
    b.g('Canal boats');
    b.put(14,22,2,6,3,2,C.brown,'plate');
    b.put(18,23,4,1,1,4,C.white,'brick'); b.put(16,23,4,1,1,4,C.white,'brick');
    b.fill(ringRectMask(48,48,1), 1, 1, C.green2);
    return { model:b.m, desc:'A canal-side town square with a tall cream clock tower and green spire, four step-gabled canal houses in red, tan, white and blue, a brick bridge over a turquoise canal, boats and a row of pines along the quay.' };
  },

  mosaic(seed){
    const b = new Builder(seed);
    b.g('Backing board'); b.plate(0,0,40,30,C.darkGrey);
    b.g('Mosaic');
    const W = 40, D = 30;
    const col = (x,y) => {
      const sun = Math.hypot(x-11, y-9);
      if(sun < 3.4) return C.yellow;
      if(sun < 4.6) return C.orange;
      if(y < 9) return mixHex(C.azure, C.yellow, 0.15 + y*0.09);
      if(y < 12) return C.orange;
      if(y < 16) return y<14 ? '#C4573F' : '#8E3A46';
      if(y < 19) return C.darkRed;
      if(y < 22) return C.blue;
      return y<26 ? '#1E5AA8' : '#123C74';
    };
    for(let y=0;y<D;y+=2) for(let x=0;x<W;x+=2){
      if(x>25 && x<35 && y>6 && y<26) continue;
      b.put(x,y,1,2,2,1,col(x,y));
    }
    for(let y=10;y<26;y+=2) b.put(28,y,1,2,2,1,C.white);
    for(let y=14;y<20;y+=2) b.put(30,y,1,2,2,1,C.red);
    b.put(28,22,1,2,4,1,C.darkGrey);
    b.put(4,16,1,2,2,1,C.cream); b.put(6,14,1,2,4,1,C.white);
    b.put(8,18,1,1,8,2,C.white);
    return { model:b.m, desc:'A standing brick mosaic of a harbor sunset, where a sailboat drifts past a lighthouse under a wide orange sky, tiled in two-by-two plates.' };
  },

  camper(seed){
    const b = new Builder(seed); const R = b.rng;
    b.g('Beach'); b.plate(0,0,38,24,C.sand);
    b.g('Wheels');
    [[5,2],[5,15],[25,2],[25,15]].forEach(([x,y]) => {
      b.put(x,y,1,4,4,4,C.black,'brick'); b.put(x+1,y+1,5,2,2,1,C.lightGrey,'tile'); });
    b.g('Van body');
    for(let l=0;l<6;l++) b.fill(rectMask(30,14,4,4), 5+l*3, 3, l<2 ? C.white : C.red);
    b.g('Windows'); b.dput(7,18,14,8,1,6,C.azure); b.dput(19,18,14,8,1,6,C.azure);
    b.dput(5,18,8,4,1,6,C.cream); b.dput(34,8,14,1,10,6,C.azure);
    b.g('Roof'); b.fill(rectMask(30,14,4,4), 23, 3, C.white);
    b.g('Roof rack'); b.fill(rectMask(16,10,8,6), 26, 2, C.lightGrey);
    b.g('Surfboard'); b.put(10,7,28,2,8,2,C.yellow); b.put(13,10,28,3,1,2,C.orange);
    b.g('Details');
    b.put(4,4,8,1,1,3,C.yellow,'brick'); b.put(33,4,8,1,1,3,C.yellow,'brick');
    b.put(4,17,8,1,1,3,C.yellow,'brick'); b.put(33,17,8,1,1,3,C.yellow,'brick');
    return { model:b.m, desc:'A chunky 1960s camper van parked on the beach, white over red, with a surfboard on the roof rack, blue windows and four black wheels.' };
  },

  hummingbird(seed){
    const b = new Builder(seed); const R = b.rng;
    b.g('Perch'); b.plate(0,0,22,18,C.green);
    b.g('Body');
    for(let l=0;l<4;l++) b.fill(rectMask(7,9,8,5), 1+l*3, 3, varc(R,['#2E8B84','#3FB6B0','#1F6B66']));
    b.g('Head'); for(let l=0;l<3;l++) b.fill(rectMask(5,5,12,4), 13+l*3, 3, '#2E8B84');
    b.g('Throat'); b.dput(15,8,12,3,1,3,C.red); b.dput(15,8,16,3,1,3,C.pink);
    b.g('Beak'); b.dput(17,5,16,3,1,3,C.black);
    b.g('Wings');
    for(let l=0;l<3;l++) b.fill(rectMask(9,1,4,13-l*2), 1+l*3, 3, '#1F6B66');
    b.fill(rectMask(8,1,6,11), 7, 3, '#4FBDB6');
    b.g('Tail'); for(let l=0;l<3;l++) b.fill(rectMask(6,2,2,7+l), 1+l*3, 3, '#1F6B66');
    b.g('Flowers'); [[17,15],[20,2],[2,2]].forEach(([x,y]) => { b.put(x,y,1,1,1,3,C.pine); b.put(x,y,4,2,2,1,C.red); });
    return { model:b.m, desc:'A ruby-throated hummingbird in mid-hover, built in turquoise and deep green bricks with a red throat patch, beside a small stand of flowers.' };
  }
};

function mixHex(a,b,t){
  const A = hexRgb(a), B = hexRgb(b);
  return '#' + [0,1,2].map(i => clamp(Math.round(A[i]+(B[i]-A[i])*t),0,255).toString(16).padStart(2,'0')).join('');
}

/* ============================ planificateur ============================ */
const SHOWCASE = [
  ['chalet','Alpine Chalet','A cozy two-story alpine chalet with a stone ground floor, log walls, a wide dark red roof and a ring of pine trees on snow.'],
  ['canal','Canal Clock Square','A canal-side town square with a tall clock tower, four step-gabled canal houses, a turquoise canal and boats.'],
  ['robot','Friendly Robot','A cheerful robot with a TV head, glowing pixel eyes and claw hands, standing on a light grey base.'],
  ['lighthouse','Harbor Lighthouse','A red-and-white striped lighthouse on a rocky harbor point, with a keeper\u2019s cottage and a warm lantern room.'],
  ['rocket','Retro Rocket','A 1950s white-and-red rocket on four swept fins, waiting on a striped launch pad.'],
  ['mosaic','Sunset Harbor Mosaic','A standing brick mosaic of a harbor sunset, where a sailboat drifts past a lighthouse.'],
  ['camper','Vintage Camper Van','A chunky 1960s camper van parked on the beach, with a surfboard on the roof.'],
  ['castle','Stone Castle','A stone castle with four round towers with red-cone roofs, a gatehouse, a tall keep and a wide moat.']
];
const KEYWORDS = [
  [/ch[aâ]teau|castle|forteresse|donjon|fortress/i, 'castle'],
  [/chalet|alpin|cabine|cabin|montagne|mountain|ski/i, 'chalet'],
  [/phare|lighthouse|port|harbor|harbour|marin/i, 'lighthouse'],
  [/fus[ée]e|rocket|navette|spatial|espace|space/i, 'rocket'],
  [/robot|andro[iï]de|mecha|automate/i, 'robot'],
  [/canal|place|horloge|clock|square|ville|town|maison|house/i, 'canal'],
  [/mosa[iï]que|mosaic|tableau|affiche|poster|coucher|sunset/i, 'mosaic'],
  [/van|camping|car|camper|surf|plage|beach/i, 'camper'],
  [/colibri|hummingbird|oiseau|bird/i, 'hummingbird']
];
function plan(prompt){
  const p = (prompt||'').trim();
  let key = null;
  for(const [re,k] of KEYWORDS) if(re.test(p)) { key = k; break; }
  let name = null;
  if(!key){
    const h = hash(p.toLowerCase() || 'brick');
    const keys = ['chalet','canal','castle','rocket','lighthouse','camper','robot'];
    key = keys[h % keys.length];
    name = titleFromPrompt(p);
  }
  return { key, name, prompt:p, seed: hash(p.toLowerCase() + '|' + key) };
}
function titleFromPrompt(p){
  const stop = new Set(['the','a','an','avec','with','and','et','de','du','des','le','la','les','un','une','sur','on','dans','of','for','my','me','make','build','construis','fais','moi','je','veux','un','une','qui','that']);
  const w = p.toLowerCase().replace(/[^a-zà-ÿ0-9 ]/gi,' ').split(/\s+/).filter(x => x.length>2 && !stop.has(x));
  if(!w.length) return null;
  return w.slice(0,3).map(x => x[0].toUpperCase()+x.slice(1)).join(' ');
}
const DEFAULT_DESC = {
  castle:'A stone castle with battlemented walls, four round corner towers with red-cone roofs, a gatehouse, a tall keep with a red roof and a wide moat.',
  chalet:'A cozy two-story alpine chalet with a stone ground floor, log walls, a wide dark red roof and a ring of pine trees on snow.',
  lighthouse:'A red-and-white striped lighthouse on a rocky harbor point, with a keeper\u2019s cottage and a warm lantern room.',
  rocket:'A 1950s white-and-red rocket on four swept fins, waiting on a striped launch pad.',
  robot:'A cheerful robot with a TV head, glowing pixel eyes and claw hands, standing on a light grey base.',
  canal:'A canal-side town square with a tall clock tower, four step-gabled canal houses, a turquoise canal and boats.',
  mosaic:'A standing brick mosaic of a harbor sunset, where a sailboat drifts past a lighthouse.',
  camper:'A chunky 1960s camper van parked on the beach, with a surfboard on the roof.',
  hummingbird:'A ruby-throated hummingbird in mid-hover, built in turquoise and deep green bricks with a red throat patch.'
};

/* ============================ rendu ============================ */
const ZK = 0.4;   // une plaque = 0,4 stud de haut ; z est exprimé en plaques
function makeCam(){ return { yaw:38*RAD, pitch:27*RAD, zoom:1, cx:0, cy:0, scale:8 }; }
function camBasis(cam){
  return { c:Math.cos(cam.yaw), s:Math.sin(cam.yaw), cp:Math.cos(cam.pitch), sp:Math.sin(cam.pitch) };
}
function project(cam,B,x,y,z){
  const X = cam.cx + (x*B.c - y*B.s)*cam.scale;
  const Y = cam.cy - (z*ZK*B.cp - (x*B.s + y*B.c)*B.sp)*cam.scale;
  return [X,Y];
}
function depthOf(B,x,y,z){ return (x*B.s + y*B.c)*B.cp + z*ZK*B.sp; }
const LIGHT = (()=>{ const v=[-0.40,-0.62,1.0]; const n=Math.hypot(v[0],v[1],v[2]); return v.map(x=>x/n); })();
function faceShade(nx,ny,nz){
  const dot = nx*LIGHT[0] + ny*LIGHT[1] + nz*LIGHT[2];
  return 0.44 + 0.60*Math.max(0,dot);
}
const FACES = [
  { n:[0,0,1],  v:[[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
  { n:[0,1,0],  v:[[0,1,0],[0,1,1],[1,1,1],[1,1,0]] },
  { n:[1,0,0],  v:[[1,0,0],[1,0,1],[1,1,1],[1,1,0]] },
  { n:[0,-1,0], v:[[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
  { n:[-1,0,0], v:[[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
  { n:[0,0,-1], v:[[0,0,0],[0,1,0],[1,1,0],[1,0,0]] }
];

function fitCamera(cam, W, H, bounds, pad){
  const B = camBasis(cam);
  const pts = [];
  for(const x of [bounds.x0,bounds.x1]) for(const y of [bounds.y0,bounds.y1]) for(const z of [bounds.z0,bounds.z1]){
    const X = (x*B.c - y*B.s), Y = -(z*ZK*B.cp - (x*B.s + y*B.c)*B.sp);
    pts.push([X,Y]);
  }
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const [X,Y] of pts){ x0=Math.min(x0,X); y0=Math.min(y0,Y); x1=Math.max(x1,X); y1=Math.max(y1,Y); }
  const w = Math.max(0.001, x1-x0), h = Math.max(0.001, y1-y0);
  const p = pad || 0.80;
  cam.scale = Math.min(W*p/w, H*p/h);
  cam.cx = W/2 - ((x0+x1)/2)*cam.scale;
  cam.cy = H/2 - ((y0+y1)/2)*cam.scale;
}

function renderScene(ctx, W, H, bricks, cam, opts){
  opts = opts || {};
  const B = camBasis(cam);
  ctx.clearRect(0,0,W,H);
  if(opts.bg){ ctx.fillStyle = opts.bg; ctx.fillRect(0,0,W,H); }
  if(!bricks.length) return;

  // ombre portée : empreinte des volumes AU-DESSUS du socle, projetée au sol puis floutée
  if(opts.shadow !== false && opts.shadowCanvas){
    const sc = opts.shadowCanvas;
    const g2 = sc.getContext('2d');
    g2.save(); g2.setTransform(1,0,0,1,0,0); g2.clearRect(0,0,sc.width,sc.height); g2.restore();
    g2.fillStyle = '#1E2A1E';
    const z0 = cam._z0 || 0;
    for(const b of bricks){
      if(b.z < z0 + 0.5) continue;
      const q = [project(cam,B,b.x,b.y,0), project(cam,B,b.x+b.w,b.y,0), project(cam,B,b.x+b.w,b.y+b.d,0), project(cam,B,b.x,b.y+b.d,0)];
      g2.beginPath(); g2.moveTo(q[0][0],q[0][1]+7);
      for(let i=1;i<4;i++) g2.lineTo(q[i][0],q[i][1]+7);
      g2.closePath(); g2.fill();
    }
    ctx.save(); ctx.globalAlpha = 0.22; ctx.filter = 'blur(12px)';
    ctx.drawImage(sc,0,0,W,H); ctx.restore();
  }

  const hl = opts.highlight || null;
  const list = bricks.map(b => ({ b, d: depthOf(B, b.x+b.w/2, b.y+b.d/2, b.z+b.hp/2) + (b.decal ? 0.4 : 0) }));
  list.sort((p,q) => p.d - q.d);

  for(const {b} of list){
    const hx = b.x, hy = b.y, hz = b.z, hw = b.w, hd = b.d, hh = b.hp;
    const base = hl && hl.has(b) ? '#E1502A' : b.color;
    const drawn = [];
    for(const f of FACES){
      const nd = -(B.cp*(f.n[0]*B.s + f.n[1]*B.c) + f.n[2]*B.sp);
      if(nd >= -1e-6) continue;
      let d = 0;
      const pts = f.v.map(([ux,uy,uz]) => {
        d += depthOf(B, hx+ux*hw, hy+uy*hd, hz+uz*hh);
        return project(cam,B, hx+ux*hw, hy+uy*hd, hz+uz*hh);
      });
      drawn.push({ pts, d: d/4, s: faceShade(f.n[0],f.n[1],f.n[2]), top: f.n[2] === 1 });
    }
    drawn.sort((p,q) => p.d - q.d);
    for(const f of drawn){
      ctx.beginPath();
      ctx.moveTo(f.pts[0][0], f.pts[0][1]);
      for(let i=1;i<4;i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = shade(base, f.s);
      ctx.fill();
      ctx.strokeStyle = shade(base, f.s*0.90); ctx.lineWidth = 1; ctx.stroke();
    }
    // tenons : cercle unité transformé par l'affine de projection du plan horizontal
    if(opts.studs !== false && !b.decal && drawn.some(f => f.top)){
      const zTop = hz + hh;
      const sc = cam.scale/64;
      const fillS = shade(base, 1.26), strokeS = shade(base, 0.78);
      for(let j=0;j<hd;j++) for(let i=0;i<hw;i++){
        if(opts.occ && opts.occ.has((hx+i)+','+(hy+j)+','+(hz+hh))) continue;
        const [px,py] = project(cam,B, hx+i+0.5, hy+j+0.5, zTop);
        ctx.save();
        ctx.transform(sc*B.c, sc*B.s*B.sp, -sc*B.s, sc*B.c*B.sp, px, py);
        ctx.beginPath(); ctx.arc(0,0,17.5,0,7);
        ctx.fillStyle = fillS; ctx.fill();
        ctx.strokeStyle = strokeS; ctx.lineWidth = 2.0; ctx.stroke();
        ctx.restore();
      }
    }
  }
}

    /* ══════════════════════ exécuteur d'ops
     * La géométrie que l'agent envoie (`ops`) devient un modèle. Chaque lot est
     * posé dans l'ordre du tableau : c'est ce qui rend la pose « en direct »
     * honnête — le panneau ne rejoue pas un script, il exécute les lots reçus. */

    const entier = (v, def) => Math.max(1, Math.round(Number.isFinite(Number(v)) ? Number(v) : def))
    const reel = (v, def) => (Number.isFinite(Number(v)) ? Number(v) : def)
    const teinte = (v, secours) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v.trim()) ? v.trim() : secours)
    const SECOURS = ['#4C9A52', '#9BA3A7', '#C4291C', '#2A6FD6', '#D9C08C', '#7A4E2B', '#F2C31A']
    /** Les ops que le panneau sait poser — un op inconnu est ignoré, sans groupe. */
    const OPS_CONNUES = new Set([
      'rect', 'wall', 'bloc', 'plate', 'dalle', 'disc', 'cylindre', 'ring', 'anneau',
      'cone', 'pyramide', 'pyramid', 'arbre', 'tree', 'brique', 'brick', 'point',
    ])
    /**
     * Clés d'archétype, en français comme en anglais. Une clé non reconnue
     * tombait en silence : `{op:'archetype',cle:'chateau'}` rendait 0 pièce
     * sans que rien ne le dise — le pire des échecs, une maquette vide qui a
     * l'air d'avoir réussi.
     */
    const CLES_ARCHETYPE = {
      chateau: 'castle', castle: 'castle', forteresse: 'castle',
      chalet: 'chalet', cabane: 'chalet', cabin: 'chalet',
      phare: 'lighthouse', lighthouse: 'lighthouse', port: 'lighthouse',
      fusee: 'rocket', rocket: 'rocket', navette: 'rocket',
      robot: 'robot', automate: 'robot',
      place: 'canal', canal: 'canal', horloge: 'canal', clock: 'canal', ville: 'canal',
      mosaique: 'mosaic', mosaic: 'mosaic', tableau: 'mosaic',
      van: 'camper', camper: 'camper', camping: 'camper', plage: 'camper',
      colibri: 'hummingbird', hummingbird: 'hummingbird', oiseau: 'hummingbird',
    }
    /** Résout une clé (française ou anglaise) vers un générateur, ou null. */
    const archetypeDe = (cle) => {
      const k = String(cle === undefined || cle === null ? '' : cle).toLowerCase().trim()
      const canonique = CLES_ARCHETYPE[k] || k
      return typeof BUILDERS[canonique] === 'function' ? { canonique: canonique, fabrique: BUILDERS[canonique] } : null
    }

    /** Verse un modèle déjà construit dans un Builder (archetype posé comme un lot). */
    function fusionner (dest, modele) {
      for (const k of modele.occ) dest.m.occ.add(k)
      for (const b of modele.bricks) {
        dest.m.bricks.push(b)
        if (b.group && !dest.m.groups.includes(b.group)) dest.m.groups.push(b.group)
      }
    }

    function executerOps (ops, builder) {
      const liste = Array.isArray(ops) ? ops : []
      let lots = 0
      for (const o of liste) {
        if (!o || typeof o !== 'object') continue
        const g = String(o.group || o.lot || o.op || 'lot')
        const col = teinte(o.color, SECOURS[lots % SECOURS.length])
        const op = String(o.op || '')
        if (op === 'archetype' || op === 'modele') {
          const a = archetypeDe(o.cle || o.key)
          if (a !== null) fusionner(builder, a.fabrique(hash(a.canonique + '|' + String(o.seed ?? 0))).model)
          lots++
          continue
        }
        // Un op inconnu est ignoré SANS créer de groupe : le nombre de
        // sub-builds affiché doit rester celui des lots réellement posés.
        if (!OPS_CONNUES.has(op)) continue
        builder.g(g)
        switch (op) {
          case 'rect': case 'wall': case 'bloc':
            builder.fill(rectMask(entier(o.w, 2), entier(o.d, 2), Math.round(reel(o.x, 0)), Math.round(reel(o.y, 0))),
              Math.round(reel(o.z, 0)), entier(o.h, 3), col)
            break
          case 'plate': case 'dalle':
            builder.fill(rectMask(entier(o.w, 2), entier(o.d, 2), Math.round(reel(o.x, 0)), Math.round(reel(o.y, 0))),
              Math.round(reel(o.z, 0)), entier(o.h, 1), col)
            break
          case 'disc': case 'cylindre':
            builder.fill(discMask(reel(o.cx, 0), reel(o.cy, 0), Math.max(0.6, reel(o.r, 3))),
              Math.round(reel(o.z, 0)), entier(o.h, 3), col)
            break
          case 'ring': case 'anneau':
            builder.fill(ringDiscMask(reel(o.cx, 0), reel(o.cy, 0), Math.max(0.6, reel(o.r, 4)), Math.max(0.6, reel(o.t, 2))),
              Math.round(reel(o.z, 0)), entier(o.h, 3), col)
            break
          case 'cone':
            cone(builder, reel(o.cx, 0), reel(o.cy, 0), Math.round(reel(o.z, 0)), Math.max(1, reel(o.r, 4)),
              entier(o.niveaux ?? o.n, 5), col)
            break
          case 'pyramide': case 'pyramid':
            pyramid(builder, Math.round(reel(o.x, 0)), Math.round(reel(o.y, 0)), Math.round(reel(o.z, 0)),
              entier(o.w, 8), entier(o.d, 8), entier(o.niveaux ?? o.n, 4), col)
            break
          case 'arbre': case 'tree':
            tree(builder, Math.round(reel(o.x, 0)), Math.round(reel(o.y, 0)), Math.round(reel(o.z, 1)), entier(o.h, 4))
            break
          case 'brique': case 'brick': case 'point':
            builder.put(Math.round(reel(o.x, 0)), Math.round(reel(o.y, 0)), Math.round(reel(o.z, 0)),
              entier(o.w, 2), entier(o.d, 4), entier(o.h, 3), col)
            break
        }
        lots++
      }
      return lots
    }

    // Un enregistrement reçu de l'hôte tient en un modèle et ce qu'il faut afficher.
    function construire (etat) {
      if (Array.isArray(etat.ops) && etat.ops.length > 0) {
        const b = new Builder(hash(String(etat.sessionId || '') + '|' + String(etat.version)))
        const lots = executerOps(etat.ops, b)
        return { model: b.m, lots, source: 'ops', desc: etat.prompt || '' }
      }
      const pl = plan(etat.prompt || '')
      const cle = typeof BUILDERS[etat.cle] === 'function' ? etat.cle : pl.key
      const built = BUILDERS[cle](hash(cle + '|0'))
      const titreConnu = (SHOWCASE.find((s) => s[0] === cle) || [])[1]
      return {
        model: built.model,
        lots: built.model.groups.length,
        source: 'archetype',
        cle,
        desc: built.desc || DEFAULT_DESC[cle] || '',
        titre: etat.titre && etat.titre !== kbe('Bricks') ? etat.titre : (titreConnu || pl.name || kbe('Bricks')),
      }
    }
      return { construire: construire, executerOps: executerOps, makeCam: makeCam, fitCamera: fitCamera, renderScene: renderScene, Builder: Builder, hash: hash, plan: plan, SHOWCASE: SHOWCASE, BUILDERS: BUILDERS }
    })()

    /** Le fichier d'artifact → ce qu'il faut pour construire et animer. */
    function kbBricksParse (text) {
      const brut = JSON.parse(String(text === undefined || text === null ? '{}' : text))
      const ops = []
      const data = Array.isArray(brut.data) ? brut.data : []
      for (let i = 0; i < data.length; i++) {
        const item = data[i]
        if (item === null || typeof item !== 'object') continue
        const p = item.payload === undefined || item.payload === null ? item : item.payload
        if (p !== null && typeof p === 'object') ops.push(p)
      }
      // Assemblage technique : `components` nomme les sous-ensembles et dit à
      // quoi ils servent. Un `group` de lot qui ne figure pas dans la légende
      // n'y est simplement pas expliqué — la maquette, elle, se pose.
      const comps = Array.isArray(brut.components) ? brut.components : []
      const components = []
      for (const c of comps) {
        if (c === null || typeof c !== 'object') continue
        const group = typeof c.group === 'string' ? c.group : (typeof c.lot === 'string' ? c.lot : '')
        const label = typeof c.label === 'string' && c.label.length > 0 ? c.label : group
        const expl = typeof c.text === 'string' ? c.text : (typeof c.explanation === 'string' ? c.explanation : '')
        if (group === '' && expl === '') continue
        components.push({ group: group, label: label, text: expl, color: typeof c.color === 'string' ? c.color : null })
      }
      return {
        titre: typeof brut.title === 'string' ? brut.title : '',
        source: typeof brut.source === 'string' ? brut.source : '',
        summary: typeof brut.summary === 'string' ? brut.summary : '',
        dureeMs: Math.max(1500, Math.min(60000, Number(brut.duree_ms) || 12000)),
        ops: ops,
        components: components,
      }
    }

    /** Les plages de la POSE : quel composant est en train de monter à la
     *  brique n° `pose`. Les briques sont ajoutées lot par lot, donc un scan
     *  suffit ; un sous-ensemble repris plus tard donne plusieurs plages. */
    function kbBricksEtapes (bricks) {
      const etapes = []
      for (let i = 0; i < bricks.length; i++) {
        const g = String((bricks[i] && bricks[i].group) || '')
        const derniere = etapes.length > 0 ? etapes[etapes.length - 1] : null
        if (derniere !== null && derniere.group === g) { derniere.fin = i; continue }
        etapes.push({ group: g, debut: i, fin: i })
      }
      return etapes
    }

    const KB_BRICKS_VUES = [['iso', '3/4'], ['front', 'Front'], ['top', 'Top']]

    function KbBricksPlay (props) {
      const texte = props ? props.text : ''
      const nom = props ? props.name : ''
      const cvRef = React.useRef(null)
      const R = React.useRef(null)
      const [erreur, setErreur] = React.useState('')
      const [titre, setTitre] = React.useState(nom || kbe('Brick model'))
      const [lots, setLots] = React.useState(0)
      const [etapes, setEtapes] = React.useState([])
      const [composants, setComposants] = React.useState([])
      const [resume, setResume] = React.useState('')
      const [vue, setVue] = React.useState('iso')
      const [spin, setSpin] = React.useState(false)
      const [vitesse, setVitesse] = React.useState(1)
      const [etat, setEtat] = React.useState({ pose: 0, total: 0, enCours: false })

      const dessiner = React.useCallback(function () {
        const r = R.current
        const el = cvRef.current
        if (r === null || el === null) return
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const W = el.clientWidth || 320
        const H = el.clientHeight || 240
        if (el.width !== Math.round(W * dpr) || el.height !== Math.round(H * dpr)) {
          el.width = Math.round(W * dpr)
          el.height = Math.round(H * dpr)
        }
        const ctx = el.getContext('2d')
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        const sc = r.ombre
        if (sc !== null) {
          if (sc.width !== el.width || sc.height !== el.height) { sc.width = el.width; sc.height = el.height }
          sc.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0)
        }
        const bd = r.modele.bounds()
        r.cam._z0 = bd.z0
        KB_BRICKS.fitCamera(r.cam, W, H, bd, 0.86)
        KB_BRICKS.renderScene(ctx, W, H, r.modele.bricks.slice(0, Math.max(1, r.pose)), r.cam, {
          bg: '#f7f6f3',
          shadowCanvas: sc,
          occ: r.modele.occ,
          studs: !r.enCours && r.pose < 1400,
        })
      }, [])

      const boucle = React.useCallback(function () {
        const r = R.current
        if (r === null) return
        r.raf = 0
        const anime = r.enCours || r.spin
        if (r.spin) r.cam.yaw += 0.005
        if (r.enCours) {
          const total = r.modele.bricks.length
          const part = Math.max(0, Math.min(1, ((performance.now() - r.t0) * r.vitesse) / r.duree))
          r.pose = Math.min(total, Math.round(r.partMin + (total - r.partMin) * part))
          if (part >= 1) r.enCours = false
        }
        dessiner()
        const t = performance.now()
        if (t - r.dernierePub > 100 || !anime) {
          r.dernierePub = t
          setEtat({ pose: r.pose, total: r.modele.bricks.length, enCours: r.enCours })
        }
        if (anime) r.raf = requestAnimationFrame(boucle)
      }, [dessiner])

      const reveiller = React.useCallback(function () {
        const r = R.current
        if (r !== null && r.raf === 0) r.raf = requestAnimationFrame(boucle)
      }, [boucle])

      React.useEffect(function () {
        let annule = false
        const r0 = R.current
        if (r0 !== null && r0.raf !== 0) cancelAnimationFrame(r0.raf)
        R.current = null
        try {
          const spec = kbBricksParse(texte)
          const c = KB_BRICKS.construire({ ops: spec.ops, prompt: spec.source, titre: spec.titre, version: 1, sessionId: 'artifact' })
          const modele = c.model
          if (modele === null || modele.bricks.length === 0) throw new Error('no brick in data[]')
          R.current = {
            modele: modele,
            cam: KB_BRICKS.makeCam(),
            ombre: document.createElement('canvas'),
            pose: 0, partMin: 0, t0: performance.now(), duree: spec.dureeMs, vitesse: 1,
            enCours: true, raf: 0, spin: false, glisse: null, dernierePub: 0,
          }
          setTitre(c.titre || spec.titre || nom || kbe('Brick model'))
          setLots(c.lots || 0)
          setEtapes(kbBricksEtapes(modele.bricks))
          setComposants(spec.components)
          setResume(spec.summary || '')
          setVitesse(1)
          setSpin(false)
          setErreur('')
          setEtat({ pose: 0, total: modele.bricks.length, enCours: true })
          reveiller()
        } catch (e) {
          if (!annule) {
            setErreur(String((e && e.message) || e))
            R.current = null
            setEtapes([])
            setComposants([])
            setEtat({ pose: 0, total: 0, enCours: false })
          }
        }
        return function () {
          annule = true
          const r = R.current
          if (r !== null && r.raf !== 0) cancelAnimationFrame(r.raf)
          R.current = null
        }
      }, [texte, nom, reveiller])

      React.useEffect(function () {
        const el = cvRef.current
        if (el === null) return undefined
        el.style.touchAction = 'none'
        const roue = function (e) {
          e.preventDefault()
          const r = R.current
          if (r === null) return
          r.cam.zoom = Math.max(0.35, Math.min(3, r.cam.zoom * (e.deltaY > 0 ? 0.92 : 1.08)))
          reveiller()
        }
        el.addEventListener('wheel', roue, { passive: false })
        const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(function () { reveiller() }) : null
        if (ro !== null) ro.observe(el)
        reveiller()
        return function () {
          el.removeEventListener('wheel', roue)
          if (ro !== null) ro.disconnect()
        }
      }, [reveiller, erreur])

      const poser = function (p) {
        const r = R.current
        if (r === null) return
        r.pose = p
        r.enCours = false
        r.partMin = 0
        setEtat({ pose: p, total: r.modele.bricks.length, enCours: false })
        reveiller()
      }
      const relancer = function () {
        const r = R.current
        if (r === null) return
        r.partMin = 0
        r.pose = 0
        r.t0 = performance.now()
        r.enCours = true
        setEtat({ pose: 0, total: r.modele.bricks.length, enCours: true })
        reveiller()
      }
      const basculer = function () {
        const r = R.current
        if (r === null) return
        if (r.enCours) { r.enCours = false; setEtat({ pose: r.pose, total: r.modele.bricks.length, enCours: false }) }
        else relancer()
        reveiller()
      }
      const changerVitesse = function (v) {
        const r = R.current
        if (r !== null) r.vitesse = v
        setVitesse(v)
        reveiller()
      }
      const changerVue = function (v) {
        setVue(v)
        const r = R.current
        if (r === null) return
        r.cam.yaw = (v === 'iso' ? 38 : 0) * Math.PI / 180
        r.cam.pitch = (v === 'iso' ? 27 : v === 'front' ? 0 : 84) * Math.PI / 180
        reveiller()
      }
      const basculerSpin = function () {
        const r = R.current
        if (r === null) return
        r.spin = !r.spin
        setSpin(r.spin)
        reveiller()
      }
      const onDown = function (e) {
        const r = R.current
        if (r === null) return
        r.glisse = { x: e.clientX, y: e.clientY }
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch (err) { /* le clic reste utilisable */ }
      }
      const onMove = function (e) {
        const r = R.current
        if (r === null || r.glisse === null) return
        r.cam.yaw += (e.clientX - r.glisse.x) * 0.006
        r.cam.pitch = Math.max(0, Math.min(1.5, r.cam.pitch - (e.clientY - r.glisse.y) * 0.005))
        r.glisse = { x: e.clientX, y: e.clientY }
        reveiller()
      }
      const onUp = function () {
        const r = R.current
        if (r !== null) r.glisse = null
      }

      if (erreur.length > 0) {
        return h('div', { className: 'kbbm-root', 'data-kb': 'bricks' },
          h('div', { className: 'kbbm-err' }, kbe('Unreadable brick model: ') + erreur))
      }

      const total = etat.total
      const pose = Math.min(total, etat.pose)
      const pct = total > 0 ? Math.round((100 * pose) / total) : 0

      // Assemblage technique : où en est le montage, et quel composant il pose.
      let groupeCourant = null
      if (pose > 0 && etapes.length > 0) {
        const e = etapes.find(function (x) { return pose - 1 >= x.debut && pose - 1 <= x.fin })
        groupeCourant = e !== undefined && e !== null ? e.group : null
      }
      const fait = function (group) {
        if (pose <= 0) return false
        for (let i = 0; i < etapes.length; i++) { if (etapes[i].group === group && etapes[i].fin >= pose) return false }
        return true
      }
      const libelleCourant = (function () {
        for (let i = 0; i < composants.length; i++) {
          if (composants[i].group === groupeCourant) return composants[i].label || composants[i].group
        }
        return groupeCourant
      })()
      const legende = composants.length > 0
        ? h('div', { className: 'kbbm-legend', 'data-kb': 'bricks-legend' },
          h('div', { className: 'kbbm-legend-head' },
            h('span', null, kbe('Components')),
            (libelleCourant !== null && libelleCourant !== undefined && libelleCourant !== ''
              ? h('span', { className: 'kbbm-legend-now', 'data-kb': 'bricks-legend-now' }, 'en cours : ' + libelleCourant)
              : null)),
          h('ol', { className: 'kbbm-legend-list' }, composants.map(function (c, i) {
            const actif = groupeCourant !== null && c.group === groupeCourant
            const pose_ = fait(c.group)
            return h('li', {
              key: i,
              className: 'kbbm-legend-row' + (actif ? ' on' : '') + (pose_ ? ' done' : ''),
              'data-kb': 'bricks-component',
              'data-state': actif ? 'actif' : (pose_ ? 'pose' : 'attente'),
            },
              h('span', { className: 'kbbm-legend-n' }, String(i + 1)),
              h('div', { className: 'kbbm-legend-body' },
                h('div', { className: 'kbbm-legend-label' }, c.label || c.group),
                (c.text ? h('div', { className: 'kbbm-legend-text' }, c.text) : null)))
          })))
        : null
      const vueModele = h('div', { className: 'kbbm-view' },
        h('canvas', {
          ref: cvRef,
          onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp,
        }),
        h('div', { className: 'kbbm-tools' },
          KB_BRICKS_VUES.map(function (v) {
            return h('button', {
              key: v[0], type: 'button',
              className: 'kbbm-tool' + (vue === v[0] ? ' on' : ''),
              onClick: function () { changerVue(v[0]) },
            }, v[1])
          }),
          h('button', {
            type: 'button', className: 'kbbm-tool' + (spin ? ' on' : ''),
            onClick: basculerSpin,
          }, 'Spin')))

      return h('div', { className: 'kbbm-root', 'data-kb': 'bricks', 'data-mode': legende !== null ? 'technique' : 'modele' },
        h('div', { className: 'kbbm-head' },
          h('span', { className: 'kbbm-title', title: props && props.name }, titre),
          h('span', { className: 'kbbm-badge' }, kbFmtNum(total) + kbe(' pieces')),
          h('span', { className: 'kbbm-badge' }, lots + (lots > 1 ? ' lots' : ' lot'))),
        (resume.length > 0 ? h('div', { className: 'kbbm-resume', 'data-kb': 'bricks-summary' }, resume) : null),
        (legende !== null
          ? h('div', { className: 'kbbm-tech' }, vueModele, legende)
          : vueModele),
        h('div', { className: 'kbbm-foot' },
          h('div', { className: 'kbbm-line' },
            h('button', { type: 'button', className: 'kbbm-step', title: kbe('Start'), onClick: function () { poser(0) } }, '\u25C0\u25C0'),
            h('button', {
              type: 'button', className: 'kbbm-play', title: etat.enCours ? 'Pause' : kbe('Replay'), onClick: basculer,
            }, etat.enCours ? '\u23F8' : '\u25B6'),
            h('button', { type: 'button', className: 'kbbm-step', title: kbe('End'), onClick: function () { poser(total) } }, '\u25B6\u25B6'),
            [0.5, 1, 2, 4].map(function (v) {
              return h('button', {
                key: v, type: 'button',
                className: 'kbbm-sp' + (vitesse === v ? ' on' : ''),
                onClick: function () { changerVitesse(v) },
              }, kbFmtNum(v) + '\u00D7')
            }),
            h('span', { className: 'kbbm-badge' + (etat.enCours ? ' run' : '') },
              total > 0 ? (etat.enCours ? pct + ' %' : kbe('Built', 'Monté')) : '\u2014')),
          h('div', { className: 'kbbm-track' },
            h('div', { className: 'kbbm-lab' },
              h('b', {}, pose.toLocaleString('fr-FR')),
              ' / ' + kbFmtNum(total) + kbe(' pieces')),
            h('input', {
              className: 'kbbm-range', type: 'range', min: 0, max: Math.max(1, total), value: pose,
              onChange: function (e) { poser(Number(e.target.value)) },
            }))))
    }

    const KB_MINIAPP_RENDERERS = { bricks: 'bricks', model: 'bricks', lego: 'bricks', quiz: 'quiz', cards: 'cards', places: 'places', slides: 'slides', video: 'media', audio: 'media', deck: 'slides', resume: 'generic', fiche: 'cards', score: 'score' }
    const KB_MINIAPP_COMPONENTS = { bricks: KbBricksPlay, quiz: KbQuizPlay, cards: KbCardsPlay, places: KbPlacesLazy, slides: KbSlidesPlay, media: KbMediaPlay, generic: KbGenericPlay, score: KbScorePlay }
    // ── vignette vivante d'une MiniApp (demande 26/09 : « le visuel »)
    // La carte ne montrait qu'un résumé JSON : on rend maintenant le VRAI
    // composant du renderer (bricks, slides, quiz…) dans une boîte réduite —
    // scale 0.25, pointeur coupé, aria-hidden : même code que la vue plein
    // écran, même rendu. Le texte complet vient de `kybers/art-read` (l'aperçu
    // 1 200 car. de `art-previews` est tronqué et casse `JSON.parse`) ; tant
    // que la lecture n'est pas faite, on garde le résumé historique.
    // ── Rendu vivant des livrables html / markdown
    // « Plus représentatif » (26/09) : la carte montre le DOCUMENT RENDU —
    // une iframe sandbox="" (aucun script, aucune navigation, aucune origine)
    // du vrai contenu, réduite à l'échelle de la carte. Le code coloré reste
    // en repli quand la lecture échoue. Pas de dépendance externe : le
    // markdown est converti ici (titres, listes, code, citations, gras,
    // italique, liens, hr) — pdf.js / marked restent une option de vendoring
    // ultérieure si on veut aller plus loin.
    const kbEscapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    const kbMdInline = (s) => {
      let out = kbEscapeHtml(s)
      out = out.replace(/`([^`]+)`/g, '<code>$1</code>')
      out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      out = out.replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<span style="color:#2563eb;text-decoration:underline">$1</span>')
      return out
    }
    const kbMdToDoc = (text) => {
      const lines = String(text || '').replace(/```/g, '\n```\n').split(/\r?\n/)
      const out = []
      let inCode = false
      let inList = false
      let listTag = 'ul'
      const closeList = () => { if (inList === true) { out.push('</' + listTag + '>'); inList = false } }
      for (const raw of lines) {
        const l = raw.trim()
        if (l.startsWith('```') === true) { closeList(); out.push(inCode === true ? '</code></pre>' : '<pre><code>'); inCode = inCode === false; continue }
        if (inCode === true) { out.push(kbEscapeHtml(raw)); continue }
        if (l === '') { closeList(); continue }
        const h = /^(#{1,6})\s+(.*)$/.exec(l)
        if (h !== null) { closeList(); out.push('<h' + h[1].length + '>' + kbMdInline(h[2]) + '</h' + h[1].length + '>'); continue }
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(l) === true) { closeList(); out.push('<hr>'); continue }
        if (l.startsWith('>') === true) { closeList(); out.push('<blockquote>' + kbMdInline(l.replace(/^>\s?/, '')) + '</blockquote>'); continue }
        const li = /^[-*+]\s+(.*)$/.exec(l)
        if (li !== null) { if (inList === false || listTag !== 'ul') { closeList(); out.push('<ul>'); inList = true; listTag = 'ul' } out.push('<li>' + kbMdInline(li[1]) + '</li>'); continue }
        const ol = /^\d+[.)]\s+(.*)$/.exec(l)
        if (ol !== null) { if (inList === false || listTag !== 'ol') { closeList(); out.push('<ol>'); inList = true; listTag = 'ol' } out.push('<li>' + kbMdInline(ol[1]) + '</li>'); continue }
        closeList()
        out.push('<p>' + kbMdInline(l) + '</p>')
      }
      closeList()
      if (inCode === true) out.push('</code></pre>')
      return out.join('\n')
    }
    const KB_DOC_CSS = 'body{margin:0;padding:34px 44px;font:14px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#1f2937;background:#fff}' +
      'h1{font-size:30px;margin:0 0 18px;letter-spacing:-.01em}h2{font-size:22px;margin:26px 0 12px;padding-bottom:6px;border-bottom:1px solid #e5e7eb}h3{font-size:17px;margin:20px 0 8px}h4,h5,h6{font-size:14.5px;margin:16px 0 6px}' +
      'p{margin:0 0 11px}ul,ol{margin:0 0 12px;padding-left:26px}li{margin:3px 0}' +
      'code{font-family:ui-monospace,Menlo,monospace;font-size:12.5px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:4px;padding:1px 5px}' +
      'pre{margin:0 0 14px}pre code{display:block;background:#0f172a;color:#e2e8f0;border:none;padding:13px 15px;border-radius:8px;line-height:1.55;white-space:pre-wrap;word-break:break-word}' +
      'blockquote{margin:0 0 12px;padding:8px 14px;border-left:3px solid #cbd5e1;color:#64748b;background:#f8fafc}' +
      'hr{border:none;border-top:1px solid #e5e7eb;margin:18px 0}strong{font-weight:650}' +
      '[data-kb-theme=dark]{color-scheme:dark}[data-kb-theme=dark] body{background:transparent;color:#e7e5df}[data-kb-theme=dark] :is(h2,hr){border-color:#ffffff1f}' +
      '[data-kb-theme=dark] code{background:#ffffff10;border-color:#ffffff1c}[data-kb-theme=dark] blockquote{background:#ffffff0a;border-color:#ffffff33;color:#aeaca4}'
    const KbArtLiveVisual = (p0) => {
      const pair = React.useState(null)
      const texte = pair[0]
      const setTexte = pair[1]
      // Même contract que la vignette miniapp : l'échelle se cale sur la
      // largeur réelle de la carte, mesurée après montage.
      const boxRef = React.useRef(null)
      const scalePair = React.useState(0.25)
      const scale = scalePair[0]
      const setScale = scalePair[1]
      React.useLayoutEffect(() => {
        const box = boxRef.current
        if (box === null) return undefined
        // Échelle COVER (demande du 27/09 : « pas de padding dans le content
        // intérieur ») : on prend le plus GRAND des deux rapports, l'iframe
        // couvre toute la boîte et l'excès est rogné — plus aucun letterbox.
        const calc = () => {
          const w = box.clientWidth
          const ht = box.clientHeight
          if (w > 40) setScale(Math.max(w / 1200, ht / 440))
        }
        calc()
        const t = setTimeout(calc, 150)
        // the card changes width without being remounted (a window resized, a phone turned, a sidebar opened): follow it
        let ro = null
        try { if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(calc); ro.observe(box) } } catch (e) { ro = null }
        return () => { clearTimeout(t); if (ro !== null) { try { ro.disconnect() } catch (e) { /* gone */ } } }
      }, [texte])
      React.useEffect(() => {
        let mort = false
        if (typeof p0.read !== 'function') return undefined
        p0.read(p0.path).then((res) => {
          if (mort === true) return
          if (res !== null && res !== undefined && res.ok === true && typeof res.text === 'string' && res.text.length > 0) setTexte(res.text)
        }).catch(() => { /* lecture refusée : repli sur l'aperçu code */ })
        return () => { mort = true }
      }, [p0.path])
      if (typeof texte !== 'string' || texte.length === 0) return p0.fallback
      const doc = p0.lang === 'md'
        ? kbThemeDoc('<!doctype html><html><head><meta charset="utf-8"><style>' + KB_DOC_CSS + '</style></head><body>' + kbMdToDoc(texte) + '</body></html>')
        : kbThemeDoc(texte)
      return h('div', { className: 'kb6-live', ref: boxRef, 'aria-hidden': 'true' },
        h('div', { className: 'kb6-live-in', style: { transform: 'scale(' + String(Math.max(scale, 0.05)) + ')' } },
          h('iframe', { className: 'kb6-live-frame', sandbox: 'allow-scripts', srcDoc: doc, scrolling: 'no', title: '' })))
    }
    const KbArtMiniVisual = (p0) => {
      const pair = React.useState(null)
      const texte = pair[0]
      const setTexte = pair[1]
      const chemin = p0.path
      // L'échelle se cale sur la largeur RÉELLE de la carte (mesurée après
      // montage) : la vignette remplit la carte quelle que soit sa colonne.
      const boxRef = React.useRef(null)
      const scalePair = React.useState(0.25)
      const scale = scalePair[0]
      const setScale = scalePair[1]
      React.useLayoutEffect(() => {
        const box = boxRef.current
        if (box === null) return undefined
        const calc = () => { const w = box.clientWidth; if (w > 40) setScale(w / 1200) }
        calc()
        const t = setTimeout(calc, 150)
        // the card changes width without being remounted (a window resized, a phone turned, a sidebar opened): follow it
        let ro = null
        try { if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(calc); ro.observe(box) } } catch (e) { ro = null }
        return () => { clearTimeout(t); if (ro !== null) { try { ro.disconnect() } catch (e) { /* gone */ } } }
      }, [texte])
      React.useEffect(() => {
        let mort = false
        if (typeof p0.read !== 'function') return undefined
        p0.read(chemin).then((res) => {
          if (mort === true) return
          if (res !== null && res !== undefined && res.ok === true && typeof res.text === 'string') setTexte(res.text)
        }).catch(() => { /* pas de lecture : résumé */ })
        return () => { mort = true }
      }, [chemin])
      if (typeof texte !== 'string' || texte.length === 0) return p0.fallback
      let p = null
      try { p = JSON.parse(texte) } catch (e) { p = null }
      const cle = (p !== null && typeof p === 'object' && typeof p.renderer === 'string' && p.renderer.length > 0) ? p.renderer : ((p !== null && typeof p === 'object' && typeof p.kind === 'string') ? p.kind : '')
      const Comp = KB_MINIAPP_COMPONENTS[KB_MINIAPP_RENDERERS[cle] || 'generic']
      if (Comp === null || Comp === undefined) return p0.fallback
      return h('div', { className: 'kb6-minivis', ref: boxRef, 'aria-hidden': 'true' },
        h('div', { className: 'kb6-minivis-in', style: { transform: 'scale(' + String(Math.max(scale, 0.05)) + ')' } }, h(Comp, { text: texte, name: p0.name, path: p0.path, compact: true })))
    }

    // ── MiniApp « technique » : la visite 3D d'une machine
    // three.js (670 Ko) et le renderer vivent dans `kybernos-plugin/technique/`,
    // servis par deux routes STATIQUES de l'hôte (`/kybernos-technique/…`) :
    // les inliner ici ferait écrire ce fichier chaud pour rien.
    //
    // AVANT LA RELANCE qui enregistre ces routes, le repli lit les deux fichiers
    // comme du TEXTE par `/kybernos/art-load` et les importe en Blob — l'import
    // relatif du renderer est recâblé vers le Blob de three.js. Une fois la
    // relance faite, c'est la route statique qui sert (mise en cache par le
    // navigateur, bon type MIME).
    let KB_TECHNIQUE_MODULE = null
    const KB_TECHNIQUE_ROUTE = '/kybernos-technique/renderer.js'
    const kbTechniqueLire = async (chemin) => {
      const res = await fetch('/kybernos/art-load', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        credentials: 'same-origin', body: JSON.stringify({ path: chemin }),
      })
      if (res.ok !== true) throw new Error('art-load ' + res.status)
      const j = await res.json()
      if (j === null || j === undefined || j.ok !== true) throw new Error(String((j && j.error) || 'unreadable'))
      return String(j.text || '')
    }
    const kbTechniqueCharger = async () => {
      if (KB_TECHNIQUE_MODULE !== null) return KB_TECHNIQUE_MODULE
      try {
        const r = await fetch(KB_TECHNIQUE_ROUTE, { credentials: 'same-origin' })
        if (r.ok === true) { KB_TECHNIQUE_MODULE = await import(KB_TECHNIQUE_ROUTE); return KB_TECHNIQUE_MODULE }
      } catch (e) { /* route absente avant relance — on passe au repli */ }
      const trois = await kbTechniqueLire('kybernos-plugin/technique/vendor/three.module.min.js')
      const urlTrois = URL.createObjectURL(new Blob([trois], { type: 'text/javascript' }))
      let rendu = await kbTechniqueLire('kybernos-plugin/technique/renderer.js')
      rendu = rendu.replace("'./vendor/three.module.min.js'", JSON.stringify(urlTrois))
      const urlRendu = URL.createObjectURL(new Blob([rendu], { type: 'text/javascript' }))
      try { KB_TECHNIQUE_MODULE = await import(urlRendu) } finally { URL.revokeObjectURL(urlRendu) }
      return KB_TECHNIQUE_MODULE
    }
    const KbTechniquePlay = ({ text, name }) => {
      const ref = React.useRef(null)
      const [etat, setEtat] = React.useState('chargement')
      const [panne, setPanne] = React.useState('')
      React.useEffect(() => {
        let mort = false
        let instance = null
        let art = null
        try { art = JSON.parse(String(text === undefined || text === null ? '{}' : text)) } catch (e) {
          setPanne('invalid JSON — ' + String((e && e.message) || e)); setEtat('erreur'); return undefined
        }
        kbTechniqueCharger().then((mod) => {
          if (mort === true || ref.current === null) return
          instance = mod.monter(ref.current, art)
          setEtat('ok')
        }).catch((e) => {
          if (mort === false) { setPanne(String((e && e.message) || e)); setEtat('erreur') }
        })
        return () => { mort = true; try { if (instance !== null) instance.demonter() } catch (e) { /* déjà démonté */ } }
      }, [text])
      return h('div', {
        className: 'kbtq-host', ref: ref, 'data-kb': 'technique-host',
        style: { minHeight: '440px', height: 'min(74vh, 780px)' },
      },
      (etat === 'chargement' ? h('div', { className: 'kbtq-chargement' }, 'Loading the 3D viewer…') : null),
      (etat === 'erreur' ? h('div', { className: 'kbtq-erreur' }, '3D viewer unavailable — ' + panne) : null))
    }
    // Ajoutés APRÈS les tables (et non dedans) : le bloc du renderer briques est
    // régénéré par scripts/poser-renderer-briques.mjs, qui réécrit ces deux
    // lignes-là — une entrée glissée dans la table serait perdue au retrait.
    KB_MINIAPP_RENDERERS.technique = 'technique'
    KB_MINIAPP_COMPONENTS.technique = KbTechniquePlay
    // The door for players that live in another bundle (Motion): `window.__KB_MINIAPP__.register(name, Component)` adds a renderer and
    // its component to the two tables above, so Livrables, the card thumbnails, the chat card and the popup all pick it up. A built-in
    // renderer cannot be replaced. A bundle that loads before this point queues `[name, Component]` on `window.__KB_MINIAPP_PENDING__`;
    // the queue is drained here. A player receives { text, name, path } (and `compact: true` when it is drawn as a card thumbnail).
    // KB-MINIAPP-DOOR-BEGIN (run by test-miniapp-door.mjs)
    {
      const builtin = new Set(Object.keys(KB_MINIAPP_COMPONENTS))
      const door = {
        register (name, Component) {
          if (typeof name !== 'string' || !/^[a-z][a-z0-9-]{0,30}$/.test(name) || builtin.has(name) || typeof Component !== 'function') return false
          KB_MINIAPP_RENDERERS[name] = name
          KB_MINIAPP_COMPONENTS[name] = Component
          return true
        },
      }
      try {
        window.__KB_MINIAPP__ = door
        const queued = window.__KB_MINIAPP_PENDING__
        window.__KB_MINIAPP_PENDING__ = []
        if (Array.isArray(queued)) queued.forEach((e) => { try { door.register(e[0], e[1]) } catch (x) { /* a bad registration must not stop the others */ } })
      } catch (e) { /* no window: nothing to expose */ }
    }
    // KB-MINIAPP-DOOR-END

