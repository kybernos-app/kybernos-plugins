/* V8 — menu symbol picker.
   Global entry point: openPicker(id).
   Host globals read when the dialog opens (never cached across calls):
     entries[id] = [lucideName, label]
     draft.symbols[id] = { name, color, image }  (strings, empty = auto)
     menuGlyphs = { englishName: svgHtml }
     rasterIcon(file) -> Promise<data:image/png;base64,... | Error>
     setSymbol(id, { name, color, image })
   Only Valider calls setSymbol. No data-* action attributes are used. */
(function () {
  'use strict';

  var PALETTE = [
    ['#427aff', studioFr.app_454],
    ['#1684d4', studioFr.picker_482],
    ['#815aca', 'Violet'],
    ['#e44195', studioFr.app_455],
    ['#ef4444', studioFr.picker_483],
    ['#f59e0b', studioFr.picker_484],
    ['#228052', studioFr.picker_485],
    ['#414859', 'Anthracite']
  ];
  var PALETTE_MAP = Object.create(null);
  PALETTE.forEach(function (p) { PALETTE_MAP[p[0]] = true; });

  var HEX_RE = /^#[0-9a-f]{6}$/i;
  var IMAGE_PREFIX = 'data:image/png;base64,';
  var IMAGE_EXT = /\.(png|jpe?g|webp|svg)$/i;
  var ALLOWED_TYPES = {
    'image/png': true,
    'image/jpeg': true,
    'image/webp': true,
    'image/svg+xml': true
  };

  /* French labels and keywords for the Lucide icon names the menu is likely to use.
     Names missing from this table still match on their English words. */
  var FR = {
    GripVertical: [studioFr.picker_70, studioFr.picker_71],
    ChevronUp: [studioFr.picker_72, 'monter, replier, plier, chevron, haut'],
    ChevronDown: [studioFr.picker_73, studioFr.picker_74],
    ChevronRight: [studioFr.picker_75, studioFr.picker_76],
    ChevronLeft: [studioFr.picker_77, studioFr.picker_78],
    EyeOff: [studioFr.picker_79, studioFr.picker_80],
    ArrowDownToLine: [studioFr.picker_81, studioFr.picker_82],
    ArrowUpRight: [studioFr.picker_83, studioFr.picker_84],
    ArrowUp: [studioFr.picker_72, studioFr.picker_85],
    ArrowDown: [studioFr.picker_73, studioFr.picker_86],
    ArrowRight: [studioFr.picker_75, studioFr.picker_87],
    ArrowLeft: [studioFr.picker_77, studioFr.picker_88],
    ThumbsUp: [studioFr.picker_89, studioFr.picker_90],
    ThumbsDown: [studioFr.picker_91, studioFr.picker_92],
    Settings: [studioFr.picker_93, studioFr.picker_94],
    Search: [studioFr.picker_95, 'recherche, loupe, trouver, filtrer, magnifier'],
    House: ['Accueil', 'maison, home, domicile, foyer'],
    Home: ['Accueil', 'maison, house, domicile, foyer'],
    User: ['Utilisateur', studioFr.picker_96],
    Users: ['Utilisateurs', studioFr.picker_97],
    UserPlus: [studioFr.picker_98, studioFr.picker_99],
    UserCheck: [studioFr.picker_100, studioFr.picker_101],
    UserCog: [studioFr.picker_102, studioFr.picker_103],
    Gift: ['Cadeau', studioFr.picker_104],
    Smartphone: [studioFr.app_45, 'mobile, portable, smartphone, appareil'],
    Monitor: [studioFr.picker_105, studioFr.picker_106],
    Laptop: [studioFr.picker_107, 'portable, pc, machine, travail, nomade'],
    Cloud: ['Nuage', studioFr.picker_108],
    CloudUpload: [studioFr.picker_109, studioFr.picker_110],
    CloudDownload: [studioFr.picker_111, 'cloud, recevoir, exporter, sauvegarde'],
    Network: [studioFr.picker_112, studioFr.picker_113],
    Cpu: ['Processeur', studioFr.picker_114],
    ChartNoAxesCombined: ['Graphique', studioFr.picker_115],
    ChartColumn: ['Graphique en barres', studioFr.picker_116],
    BarChart3: ['Graphique en barres', studioFr.picker_116],
    Video: [studioFr.picker_117, studioFr.picker_118],
    Bot: ['Robot', 'assistant, ia, agent, automate, chatbot'],
    Wrench: ['Outils', studioFr.picker_119],
    Brain: ['Cerveau', studioFr.picker_120],
    Mic: ['Micro', studioFr.picker_121],
    Palette: ['Palette', studioFr.picker_122],
    Globe: ['Globe', studioFr.picker_123],
    Layers: ['Calques', 'couches, piles, niveaux, superposer, stack'],
    Server: [studioFr.picker_124, studioFr.picker_125],
    PanelLeft: [studioFr.picker_126, studioFr.picker_127],
    Check: ['Coche', studioFr.picker_128],
    Moon: ['Lune', studioFr.picker_129],
    Sun: ['Soleil', studioFr.picker_130],
    RotateCcw: [studioFr.picker_131, studioFr.picker_132],
    RotateCw: ['Rotation', studioFr.picker_133],
    Undo2: [studioFr.app_43, studioFr.picker_134],
    Undo: [studioFr.app_43, studioFr.picker_135],
    Redo: [studioFr.picker_136, studioFr.picker_137],
    RefreshCw: [studioFr.picker_138, studioFr.picker_139],
    SlidersHorizontal: ['Curseurs', studioFr.picker_140],
    Plus: ['Plus', studioFr.picker_141],
    MessageCircle: ['Message', 'discussion, chat, bulle, conversation, commentaire'],
    MessageSquare: ['Message', 'discussion, chat, bulle, conversation, commentaire'],
    MessagesSquare: ['Discussions', studioFr.picker_142],
    LayoutDashboard: ['Tableau de bord', studioFr.picker_143],
    Contact: ['Contact', studioFr.picker_144],
    Menu: ['Menu', 'hamburger, navigation, liste, trois traits'],
    X: [studioFr.picker_145, studioFr.picker_146],
    CircleHelp: ['Aide', 'question, information, assistance, aide, ?'],
    PencilLine: ['Modifier', studioFr.picker_147],
    Pencil: ['Modifier', studioFr.picker_147],
    Eye: [studioFr.picker_148, studioFr.picker_149],
    Columns2: ['Colonnes', studioFr.picker_150],
    BriefcaseBusiness: ['Travail', 'mallette, entreprise, bureau, professionnel, affaires'],
    Briefcase: ['Travail', 'mallette, entreprise, bureau, professionnel, affaires'],
    Paintbrush: ['Pinceau', 'peindre, dessiner, style, couleurs, art'],
    LayoutGrid: ['Applications', studioFr.picker_151],
    Shield: ['Bouclier', studioFr.picker_152],
    ShieldCheck: [studioFr.picker_153, studioFr.picker_154],
    Lock: ['Verrou', studioFr.picker_155],
    Unlock: [studioFr.picker_156, studioFr.picker_157],
    Sparkles: [studioFr.picker_158, studioFr.picker_159],
    AudioLines: ['Audio', studioFr.picker_160],
    Paperclip: ['Trombone', studioFr.picker_161],
    Mail: ['Courriel', studioFr.picker_162],
    Send: [studioFr.picker_163, studioFr.picker_164],
    Phone: [studioFr.app_45, studioFr.picker_165],
    ListFilter: ['Filtre', 'trier, liste, filtrer, entonnoir'],
    Filter: ['Filtre', studioFr.picker_166],
    Clock: ['Horloge', studioFr.picker_167],
    History: ['Historique', studioFr.picker_168],
    Calendar: ['Calendrier', studioFr.picker_169],
    Database: [studioFr.picker_170, studioFr.picker_171],
    Bell: ['Cloche', studioFr.picker_172],
    AppWindow: [studioFr.picker_173, studioFr.picker_174],
    PanelsTopLeft: ['Panneaux', studioFr.picker_175],
    Download: [studioFr.picker_81, studioFr.picker_176],
    Upload: [studioFr.picker_177, 'envoyer, importer, charger, upload, vers le haut'],
    Image: ['Image', studioFr.picker_178],
    Type: [studioFr.picker_179, studioFr.picker_180],
    Zap: [studioFr.picker_181, studioFr.picker_182],
    Folder: [studioFr.picker_183, studioFr.picker_184],
    FolderOpen: [studioFr.picker_185, studioFr.picker_184],
    FolderPlus: [studioFr.picker_186, studioFr.picker_187],
    FileText: ['Document', studioFr.picker_188],
    File: [studioFr.picker_189, studioFr.picker_190],
    Files: [studioFr.picker_191, studioFr.picker_192],
    Bookmark: ['Signet', studioFr.picker_193],
    Ellipsis: [studioFr.picker_194, 'menu, points de suspension, autres, options'],
    WandSparkles: ['Baguette magique', studioFr.picker_195],
    Accessibility: [studioFr.app_29, 'handicap, fauteuil, inclusion, lecture, ergonomie'],
    Shapes: ['Formes', studioFr.picker_196],
    CircleCheck: [studioFr.picker_197, studioFr.picker_198],
    Play: ['Lire', studioFr.picker_199],
    SquarePen: [studioFr.picker_200, studioFr.picker_201],
    Maximize2: ['Agrandir', studioFr.picker_202],
    Minimize2: [studioFr.picker_203, studioFr.picker_204],
    Flag: ['Drapeau', studioFr.picker_205],
    Workflow: ['Workflow', studioFr.picker_206],
    Box: [studioFr.picker_207, studioFr.picker_208],
    Package: ['Colis', studioFr.picker_209],
    Truck: ['Camion', studioFr.picker_210],
    Code: ['Code', studioFr.picker_211],
    Terminal: ['Terminal', studioFr.picker_212],
    Table2: ['Tableau', studioFr.picker_213],
    Presentation: [studioFr.picker_214, studioFr.picker_215],
    Star: [studioFr.picker_216, studioFr.picker_217],
    Heart: [studioFr.picker_218, studioFr.picker_219],
    ShoppingCart: ['Panier', 'achats, boutique, commande, commerce, e-commerce'],
    Store: ['Boutique', 'magasin, commerce, point de vente, vitrine'],
    Tag: [studioFr.picker_220, studioFr.picker_221],
    Tags: [studioFr.picker_222, studioFr.picker_223],
    Camera: [studioFr.picker_224, 'photo, appareil, capture, image, objectif'],
    Headphones: ['Casque', studioFr.picker_225],
    Music: ['Musique', studioFr.picker_226],
    Inbox: [studioFr.picker_227, studioFr.picker_228],
    Trash2: ['Corbeille', studioFr.picker_229],
    Trash: ['Corbeille', studioFr.picker_229],
    MapPin: ['Lieu', studioFr.picker_230],
    Map: ['Carte', studioFr.picker_231],
    Compass: ['Boussole', 'orientation, explorer, direction, navigation'],
    Rocket: [studioFr.picker_232, studioFr.picker_233],
    Target: ['Cible', 'objectif, but, cible, concentrer, viser'],
    Lightbulb: [studioFr.picker_234, 'ampoule, inspiration, astuce, conseil, suggestion'],
    BookOpen: ['Livre ouvert', 'lecture, documentation, manuel, savoir, apprendre'],
    GraduationCap: [studioFr.app_3, studioFr.picker_235],
    Building: [studioFr.picker_236, studioFr.picker_237],
    Building2: ['Entreprise', studioFr.picker_238],
    CreditCard: ['Carte bancaire', 'paiement, carte, banque, acheter, facture'],
    Wallet: ['Portefeuille', 'argent, paiement, finances, budget'],
    Receipt: [studioFr.picker_239, studioFr.picker_240],
    Calculator: ['Calculatrice', studioFr.picker_241],
    Link: ['Lien', studioFr.picker_242],
    Share2: ['Partager', studioFr.picker_243],
    ExternalLink: ['Lien externe', studioFr.picker_244],
    Copy: [studioFr.picker_245, studioFr.picker_246],
    Info: ['Information', studioFr.picker_247],
    CircleAlert: ['Alerte', studioFr.picker_248],
    CircleX: [studioFr.picker_249, studioFr.picker_250],
    TriangleAlert: ['Alerte', 'attention, avertissement, danger, alerte'],
    AlertTriangle: ['Alerte', 'attention, avertissement, danger, alerte'],
    Headset: ['Casque audio', studioFr.picker_251],
    Megaphone: [studioFr.picker_252, studioFr.picker_253],
    Gift2: ['Cadeau', studioFr.picker_254],
    Banknote: ['Billet', studioFr.picker_255],
    Landmark: ['Banque', studioFr.picker_256],
    Scale: ['Balance', studioFr.picker_257],
    FileSignature: ['Contrat', 'signature, document, accord, engagement'],
    Wifi: ['Wi-Fi', studioFr.picker_258],
    Battery: ['Batterie', studioFr.picker_259],
    Printer: ['Imprimante', 'impression, imprimer, document, papier'],
    Keyboard: ['Clavier', studioFr.picker_260],
    Mouse: ['Souris', studioFr.picker_261],
    HardDrive: ['Disque', studioFr.picker_262],
    Tablet: ['Tablette', studioFr.picker_263],
    Watch: ['Montre', studioFr.picker_264],
    Film: ['Film', studioFr.picker_265],
    Gamepad2: ['Jeu', studioFr.picker_266],
    Leaf: ['Feuille', studioFr.picker_267],
    Puzzle: ['Puzzle', studioFr.picker_268],
    Key: [studioFr.picker_269, studioFr.picker_270],
    Fingerprint: ['Empreinte', studioFr.picker_271],
    QrCode: ['QR code', 'scanner, code, partage, mobile'],
    Globe2: ['Globe', 'monde, terre, langues, international, web'],
    Languages: ['Langues', studioFr.picker_272],
    Smile: ['Sourire', 'content, joyeux, emoji, humeur, positif'],
    Handshake: ['Partenariat', studioFr.picker_273],
    Hand: ['Main', studioFr.picker_274],
    Crown: ['Couronne', 'roi, reine, premium, vip, meilleur'],
    Trophy: [studioFr.picker_275, studioFr.picker_276],
    Award: [studioFr.picker_277, studioFr.picker_278],
    Flame: ['Flamme', studioFr.picker_279],
    TrendUp: [studioFr.picker_280, studioFr.picker_281],
    TrendingUp: [studioFr.picker_280, studioFr.picker_281],
    TrendingDown: [studioFr.picker_282, studioFr.picker_283],
    Activity: [studioFr.picker_284, 'pouls, statistiques, performance, monitoring'],
    PieChart: ['Camembert', studioFr.picker_285],
    LineChart: ['Courbe', studioFr.picker_286],
    Percent: ['Pourcentage', studioFr.picker_287],
    Coins: [studioFr.picker_288, 'argent, monnaie, finances, budget'],
    BadgeCheck: [studioFr.picker_289, studioFr.picker_290],
    Parcel: ['Colis', studioFr.picker_291],
    ShoppingBag: ['Sac', 'achats, boutique, panier, commerce'],
    Wallet2: ['Portefeuille', 'argent, paiement, finances']
  };

  var SKELETON = [
    '<div class="kbth8-kp-head">',
    '  <div class="kbth8-kp-headtext">',
    studioFr.picker_292,
    '    <p class="kbth8-kp-sub"></p>',
    '  </div>',
    '  <button type="button" class="kbth8-kp-btn kbth8-kp-close" aria-label="' + studioFr.picker_478 + '" title="' + studioFr.picker_478 + '">×</button>',
    '</div>',
    '<div class="kbth8-kp-body">',
    '  <div class="kbth8-kp-preview">',
    '    <span class="kbth8-kp-preview-icon" aria-hidden="true"></span>',
    '    <div class="kbth8-kp-preview-text">',
    '      <strong class="kbth8-kp-label"></strong>',
    '      <span class="kbth8-kp-state"></span>',
    '    </div>',
    '  </div>',
    '  <label class="kbth8-kp-search">',
    studioFr.picker_293,
    studioFr.picker_294,
    '  </label>',
    studioFr.picker_295,
    '  <p class="kbth8-kp-status" role="status" aria-live="polite"></p>',
    studioFr.picker_296,
    '  <div class="kbth8-kp-import-row">',
    '    <button type="button" class="kbth8-kp-btn kbth8-kp-btn-ghost kbth8-kp-import-btn">' + studioFr.picker_479 + '</button>',
    studioFr.picker_297,
    '    <span class="kbth8-kp-hint">' + studioFr.picker_480 + '</span>',
    '    <input type="file" class="kbth8-kp-file" accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg">',
    '  </div>',
    '  <p class="kbth8-kp-error" role="alert" hidden></p>',
    '</div>',
    '<div class="kbth8-kp-actions">',
    studioFr.picker_298,
    '  <button type="button" class="kbth8-kp-btn kbth8-kp-btn-ghost kbth8-kp-cancel">' + studioFr.app_43 + '</button>',
    '  <button type="button" class="kbth8-kp-btn kbth8-kp-btn-primary kbth8-kp-validate">' + studioFr.picker_481 + '</button>',
    '</div>'
  ].join('\n');

  var current = null;

  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/œ/g,'oe')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/^\s+|\s+$/g, '');
  }

  function humanize(key) {
    return String(key)
      .replace(/\d+$/, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/^./, function (c) { return c.toUpperCase(); });
  }

  function frOf(name) {
    return studioLang === 'fr' && Object.prototype.hasOwnProperty.call(FR, name) ? FR[name] : null;
  }

  function labelOf(name) {
    var d = frOf(name);
    return d ? d[0] : humanize(name);
  }

  function searchIndexOf(name) {
    var d = frOf(name);
    return norm(humanize(name)) + ' ' + norm(labelOf(name)) + ' ' + norm(d ? d[1] : '');
  }

  function safeString(v) {
    return typeof v === 'string' ? v : '';
  }

  function readEntry(id) {
    var list = (typeof entries !== 'undefined' && entries) ? entries : null;
    var e = list ? list[id] : null;
    return {
      def: e ? safeString(e[0]) : '',
      label: e ? safeString(e[1]) : ''
    };
  }

  function readSymbol(id) {
    var d = (typeof draft !== 'undefined' && draft) ? draft : null;
    var symbols = d && d.symbols && typeof d.symbols === 'object' ? d.symbols : null;
    var s = symbols ? symbols[id] : null;
    var name = s ? safeString(s.name) : '';
    var rawColor = s ? safeString(s.color) : '';
    var color = HEX_RE.test(rawColor) ? rawColor.toLowerCase() : '';
    var rawImage = s ? safeString(s.image) : '';
    var image = rawImage.indexOf(IMAGE_PREFIX) === 0 && rawImage.length > IMAGE_PREFIX.length ? rawImage : '';
    return { name: name, color: color, image: image };
  }

  window.openPicker = function openPicker(id) {
    if (current) {
      var old = current;
      current = null;
      try { if (old.open) old.close('replaced'); } catch (e) { /* ignore */ }
      if (old.parentNode) old.parentNode.removeChild(old);
    }

    var entry = readEntry(id);
    var defaultName = entry.def;
    var entryLabel = entry.label;
    var state = readSymbol(id);

    var glyphs = Object.create(null);
    var rawGlyphs = (typeof menuGlyphs !== 'undefined' && menuGlyphs && typeof menuGlyphs === 'object') ? menuGlyphs : null;
    var icons = [];
    if (rawGlyphs) {
      var names = Object.keys(rawGlyphs);
      for (var gi = 0; gi < names.length && gi < 500; gi++) {
        var gk = names[gi];
        var gv = rawGlyphs[gk];
        if (typeof gv === 'string') {
          glyphs[gk] = gv;
          icons.push({ key: gk, label: labelOf(gk), index: searchIndexOf(gk) });
        }
      }
    }

    var dialog = document.createElement('dialog');
    dialog.className = 'kbth8-kp-dialog';
    dialog.setAttribute('aria-labelledby', 'kbth8-kp-dialog-title');
    dialog.innerHTML = SKELETON;

    var headSub = dialog.querySelector('.kbth8-kp-sub');
    var previewIcon = dialog.querySelector('.kbth8-kp-preview-icon');
    var previewLabel = dialog.querySelector('.kbth8-kp-label');
    var previewState = dialog.querySelector('.kbth8-kp-state');
    var filterInput = dialog.querySelector('.kbth8-kp-input');
    var grid = dialog.querySelector('.kbth8-kp-grid');
    var statusEl = dialog.querySelector('.kbth8-kp-status');
    var colorsEl = dialog.querySelector('.kbth8-kp-colors');
    var importBtn = dialog.querySelector('.kbth8-kp-import-btn');
    var removeImgBtn = dialog.querySelector('.kbth8-kp-remove-img');
    var fileInput = dialog.querySelector('.kbth8-kp-file');
    var errorEl = dialog.querySelector('.kbth8-kp-error');
    var resetBtn = dialog.querySelector('.kbth8-kp-reset');
    var cancelBtn = dialog.querySelector('.kbth8-kp-cancel');
    var validateBtn = dialog.querySelector('.kbth8-kp-validate');
    var closeBtn = dialog.querySelector('.kbth8-kp-close');

    headSub.textContent = entryLabel || studioFr.picker_299;
    previewLabel.textContent = entryLabel || studioFr.picker_299;

    var importSeq = 0;
    var busy = false;
    var saving = false;
    var tileEls = Object.create(null);
    var autoTile = null;
    var autoColorBtn = null;
    var swatches = [];
    var customWrap = null;
    var colorInput = null;
    var hexEl = null;

    function clearError() {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }

    function showError(message) {
      errorEl.textContent = message || studioFr.picker_300;
      errorEl.hidden = false;
    }

    function paintIcon(box, name, image, color) {
      while (box.firstChild) box.removeChild(box.firstChild);
      box.style.color=color||'';box.style.backgroundColor='';box.style.mask='';
      if (image) {
        var img = document.createElement('img');
        img.className = 'kbth8-kp-img';
        img.alt = '';
        img.draggable = false;
        img.src = image;if(color){img.style.opacity='0';box.style.backgroundColor=color;box.style.mask='url('+image+') center / 70% 70% no-repeat';box.style.maskSize='70% 70%'}
        box.appendChild(img);
        return;
      }
      var key = name || defaultName;
      var html = key && Object.prototype.hasOwnProperty.call(glyphs, key) ? glyphs[key] : '';
      if (typeof html === 'string' && /^\s*<svg[\s>]/i.test(html)) {
        var wrap = document.createElement('span');
        wrap.className = 'kbth8-kp-svg';
        wrap.setAttribute('aria-hidden', 'true');
        /* Markup comes from the host page's menuGlyphs object only, never from input. */
        wrap.innerHTML = html;
        box.appendChild(wrap);
      } else {
        var none = document.createElement('span');
        none.className = 'kbth8-kp-none';
        none.setAttribute('aria-hidden', 'true');
        none.textContent = '?';
        box.appendChild(none);
      }
    }

    function sync() {
      paintIcon(previewIcon, state.name, state.image, state.color);

      var iconTxt;
      if (state.image) iconTxt = studioFr.picker_301;
      else if (state.name) iconTxt = studioFr.picker_302 + labelOf(state.name);
      else iconTxt = studioFr.picker_303 + (defaultName ? ' (' + labelOf(defaultName) + ')' : '');
      var colTxt = state.color ? studioFr.picker_304 + state.color : studioFr.custom_56;
      previewState.textContent = iconTxt + ' · ' + colTxt;

      if (autoTile) autoTile.setAttribute('aria-pressed', String(!state.image && !state.name));
      Object.keys(tileEls).forEach(function (k) {
        tileEls[k].setAttribute('aria-pressed', String(!state.image && state.name === k));
      });

      if (autoColorBtn) autoColorBtn.setAttribute('aria-pressed', String(!state.color));
      for (var i = 0; i < swatches.length; i++) {
        swatches[i].el.setAttribute('aria-pressed', String(swatches[i].hex === state.color));
      }
      var isCustom = !!state.color && !PALETTE_MAP[state.color];
      if (customWrap) customWrap.classList.toggle('is-active', isCustom);
      if (hexEl) {
        hexEl.hidden = false;
        hexEl.value = state.color || '';hexEl.removeAttribute('aria-invalid');
      }
      if (colorInput && HEX_RE.test(state.color)) colorInput.value = state.color;

      removeImgBtn.hidden = !state.image;
      var locked = busy || saving;
      importBtn.disabled = locked;
      validateBtn.disabled = locked;
      resetBtn.disabled = saving || (!state.name && !state.color && !state.image);
    }

    function makeTile(it) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'kbth8-kp-tile';
      b.title = it.label + ' — ' + it.key;
      b.setAttribute('aria-label', it.label);
      paintIcon(b, it.key, '', '');
      b.addEventListener('click', function () {
        state.name = it.key;
        state.image = '';
        clearError();
        sync();
      });
      tileEls[it.key] = b;
      return b;
    }

    function buildGrid() {
      while (grid.firstChild) grid.removeChild(grid.firstChild);
      tileEls = Object.create(null);
      autoTile = null;
      var tokens = norm(filterInput.value).split(' ');
      var hasQuery = false;
      for (var t = 0; t < tokens.length; t++) if (tokens[t]) hasQuery = true;
      tokens = tokens.filter(function (tok) { return !!tok; });

      if (!hasQuery) {
        autoTile = document.createElement('button');
        autoTile.type = 'button';
        autoTile.className = 'kbth8-kp-tile kbth8-kp-tile-auto';
        autoTile.title = studioFr.picker_303;
        autoTile.setAttribute('aria-label', studioFr.picker_303);
        paintIcon(autoTile, defaultName, '', '');
        autoTile.addEventListener('click', function () {
          state.name = '';
          state.image = '';
          clearError();
          sync();
        });
        grid.appendChild(autoTile);
      }

      var count = 0;
      for (var i = 0; i < icons.length; i++) {
        var it = icons[i];
        var ok = true;
        for (var j = 0; j < tokens.length; j++) {
          if (it.index.indexOf(tokens[j]) < 0) { ok = false; break; }
        }
        if (!ok) continue;
        grid.appendChild(makeTile(it));
        count++;
      }

      if (!icons.length) statusEl.textContent = studioFr.picker_305;
      else if (!hasQuery) statusEl.textContent = icons.length + (icons.length > 1 ? studioFr.picker_306 : studioFr.picker_307);
      else if (!count) statusEl.textContent = studioFr.picker_308;
      else statusEl.textContent = count + (count > 1 ? studioFr.picker_309 : studioFr.picker_310) + icons.length;

      sync();
    }

    /* Colours: Auto, 8 swatches, native hex picker. */
    autoColorBtn = document.createElement('button');
    autoColorBtn.type = 'button';
    autoColorBtn.className = 'kbth8-kp-auto-color';
    autoColorBtn.textContent = 'Auto';
    autoColorBtn.title = studioFr.custom_56;
    autoColorBtn.setAttribute('aria-label', studioFr.custom_56);
    autoColorBtn.addEventListener('click', function () {
      state.color = '';
      clearError();
      sync();
    });
    colorsEl.appendChild(autoColorBtn);

    PALETTE.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'kbth8-kp-swatch';
      b.style.setProperty('--kbth8-kp-c', p[0]);
      b.title = p[1];
      b.setAttribute('aria-label', studioFr.picker_304 + p[1]);
      b.addEventListener('click', function () {
        state.color = p[0];
        clearError();
        sync();
      });
      colorsEl.appendChild(b);
      swatches.push({ hex: p[0], el: b });
    });

    customWrap = document.createElement('label');
    customWrap.className = 'kbth8-kp-custom';
    customWrap.title = studioFr.picker_311;
    var customSr = document.createElement('span');
    customSr.className = 'kbth8-kp-visually-hidden';
    customSr.textContent = studioFr.picker_311;
    customWrap.appendChild(customSr);
    colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'kbth8-kp-color';
    colorInput.value = HEX_RE.test(state.color) ? state.color : '#335ed9';
    colorInput.setAttribute('aria-label', studioFr.picker_311);
    colorInput.addEventListener('input', function () {
      var v = colorInput.value;
      if (HEX_RE.test(v)) {
        state.color = v.toLowerCase();
        clearError();
        sync();
      }
    });
    customWrap.appendChild(colorInput);
    hexEl = document.createElement('input');hexEl.type='text';hexEl.placeholder='#Hex';hexEl.maxLength=7;hexEl.setAttribute('aria-label',studioFr.picker_312);hexEl.oninput=function(){const value='#'+hexEl.value.replace(/^#/,''); if(!hex8(value)){hexEl.setAttribute('aria-invalid','true');validateBtn.disabled=true;return}validateBtn.disabled=false;state.color=value.toLowerCase();sync()};hexEl.onblur=function(){if(hexEl.hasAttribute('aria-invalid')){validateBtn.disabled=false;sync()}};
    hexEl.className = 'kbth8-kp-hex';
    hexEl.hidden = true;
    customWrap.appendChild(hexEl);
    colorsEl.appendChild(customWrap);

    /* Image import. */
    importBtn.addEventListener('click', function () {
      clearError();
      fileInput.value = '';
      fileInput.click();
    });
    removeImgBtn.addEventListener('click', function () {
      state.image = '';
      clearError();
      sync();
    });

    async function importFile(file) {
      if (typeof rasterIcon !== 'function') {
        showError(studioFr.picker_313);
        return;
      }
      var seq = ++importSeq;
      busy = true;
      clearError();
      importBtn.textContent = 'Import…';
      sync();
      try {
        var out = await rasterIcon(file);
        if (seq !== importSeq || !dialog.isConnected) return;
        if (out instanceof Error || Object.prototype.toString.call(out) === '[object Error]') {
          showError(out.message || studioFr.picker_314);
          return;
        }
        if (typeof out !== 'string' || out.indexOf(IMAGE_PREFIX) !== 0 || out.length <= IMAGE_PREFIX.length + 8) {
          showError(studioFr.picker_315);
          return;
        }
        state.image = out;
        state.name = '';
        clearError();
      } catch (err) {
        if (seq !== importSeq || !dialog.isConnected) return;
        showError(err && typeof err.message === 'string' && err.message ? err.message : studioFr.picker_314);
      } finally {
        if (seq === importSeq && dialog.isConnected) {
          busy = false;
          importBtn.textContent = studioFr.picker_479;
          sync();
        }
      }
    }

    fileInput.addEventListener('change', function () {
      var files = fileInput.files;
      var file = files && files[0] ? files[0] : null;
      fileInput.value = '';
      if (!file) return;
      var type = safeString(file.type).toLowerCase();
      var fileName = safeString(file.name);
      if (!ALLOWED_TYPES[type] && !IMAGE_EXT.test(fileName)) {
        showError(studioFr.picker_316);
        return;
      }
      importFile(file);
    });

    /* Filtering. */
    filterInput.addEventListener('input', function () {
      buildGrid();
    });

    /* Footer actions. */
    resetBtn.addEventListener('click', function () {
      importSeq++;
      busy = false;
      importBtn.textContent = studioFr.picker_479;
      state.name = '';
      state.color = '';
      state.image = '';
      fileInput.value = '';
      clearError();
      sync();
    });

    cancelBtn.addEventListener('click', function () {
      dialog.close('cancel');
    });
    closeBtn.addEventListener('click', function () {
      dialog.close('cancel');
    });

    validateBtn.addEventListener('click', function () {
      if (busy || saving) return;
      if (typeof setSymbol !== 'function') {
        showError(studioFr.picker_317);
        return;
      }
      var payload = {
        name: safeString(state.name),
        color: safeString(state.color),
        image: safeString(state.image)
      };
      var result;
      try {
        result = setSymbol(id, payload);
      } catch (err) {
        showError(err && typeof err.message === 'string' && err.message ? err.message : studioFr.picker_318);
        return;
      }
      if (result && typeof result.then === 'function') {
        saving = true;
        sync();
        result.then(function () {
          saving = false;
          if (dialog.isConnected) dialog.close('done');
        }, function (err) {
          saving = false;
          if (dialog.isConnected) {
            showError(err && typeof err.message === 'string' && err.message ? err.message : studioFr.picker_318);
            sync();
          }
        });
        return;
      }
      dialog.close('done');
    });

    /* Modal dismissal: backdrop click, native Escape (cancel event). */
    dialog.addEventListener('click', function (ev) {
      if (ev.target === dialog) dialog.close('cancel');
    });
    dialog.addEventListener('close', function () {
      importSeq++;
      if (current === dialog) current = null;
      if (dialog.parentNode) dialog.parentNode.removeChild(dialog);
    });

    document.body.appendChild(dialog);
    current = dialog;
    buildGrid();
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return dialog;
  };
})();
