    // ── Settings menu: sections, order, icons and the Advanced fold ──
    // The shell's nav is a flex column: no node is MOVED (the shell's reconciler stays in charge of the DOM). Each cell gets a style.order
    // and the section headers are inserted; an observer applies it again whenever the shell renders the nav anew.
    ctx.effect(() => {
      const norm = (s) => {
        try {
          return String(s === undefined || s === null ? '' : s).toLowerCase().normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
        } catch (e) { return String(s || '').toLowerCase().trim() }
      }
      // Groups, in order. The pages people open often sit at the root (`titre: null`); the others are in folds with an icon, one open at a time (an
      // accordion), so a page is never more than two clicks away. The order INSIDE
      // a group is the position of the title in `mots`. `icone`: the key of the drawing in ICONES. A page no group knows (a plugin added later) falls
      // to the tail, after the groups and before About.
      const GROUPES = [
        { id: 'general', titre: null, mots: ['general', 'mon espace', 'my workspace'] },
        // The person's own pages sit at the root, under General, with no fold (owner, 2026-12-06: « sors My Account et Referral à la racine »).
        { id: 'account', titre: null, mots: ['my account', 'mon compte', 'referral', 'parrainage'] },
        // Reaching Kaby from elsewhere: two pages side by side, no header of their own.
        { id: 'connect', titre: null, mots: ['remote control', 'kybernos connect', 'kybernos app'] },
        // Core pages at the root (owner, 2026-12-09 and 2026-12-25): the models, then the secrets and the web search they use, the tools, what is hidden from them, the usage.
        // A title of KB_SETTINGS_POPUP_TITLES has its place here too, for its icon and the search, but its cell is never drawn.
        { id: 'models', titre: null, mots: ['fournisseur ia et modeles', 'ai providers and models', 'ai routing', 'workers'] },
        { id: 'tools', titre: null, mots: ['vault', 'coffre', 'web search', 'outils', 'tools', 'connectors', 'skills', 'kaby mcp', 'personal data', 'usage'] },
        { id: 'calls', titre: null, mots: ['audio & video calls', 'appels audio et vidéo', 'appels audio et video'] },
        // « Kaby » is drawn here only where AI Agent Teams is absent.
        { id: 'agents', titre: null, mots: ['kaby', 'agent presets', 'automations', 'commandes', 'commands'] },
        { id: 'look', titre: null, mots: ['voix', 'voice', 'theme', 'templates', 'langue', 'language'] },
        { id: 'memory', titre: kbt('settings.group.memory'), pliable: true, icone: 'memory & lessons', mots: ['memory & lessons', 'learned skills', 'atlas'] },
        // Devices & cloud has no header while all its pages are hidden.
        { id: 'devices', titre: kbt('settings.group.devices'), pliable: true, icone: 'servers', mots: ['remote connection', 'ordinateurs distants', 'remote computers', 'android usb', 'cloud gpu'] },
        // System is flattened at the root (owner, 2026-12-29): Widget, Activity log, Kybernos Suite, Servers and About are direct rows, never a fold.
        { id: 'system', titre: null, mots: ['widget', 'journal', 'activity log', 'journal d’activite', 'journal d\'activite', 'kybernos suite', 'plugins', 'listing', 'built-in plugins', 'models', 'plugins kybernos', 'kybernos plugins', 'serveurs', 'servers', 'about', 'a propos'] }
      ]
      // The open group is remembered under one key of its own (the shared fold store keeps booleans, an accordion needs a name).
      const OUVERT_CLE = 'kybernos.settings.open-group'
      let ouvertMem
      const lireOuvert = () => {
        if (ouvertMem !== undefined) return ouvertMem
        try { const v = window.localStorage.getItem(OUVERT_CLE); if (v !== null) return v } catch (e) { /* storage refused: no memory */ }
        return null
      }
      const ecrireOuvert = (id) => {
        ouvertMem = id
        try { window.localStorage.setItem(OUVERT_CLE, id) } catch (e) { /* storage refused: the memory above is enough for now */ }
      }
      // The ONE icon table of the Settings menu (audit V-25: no two pages share a drawing, test-settings-icons.mjs reads it): Lucide drawings
      // on a 24×24 grid, keyed by the page's normalised title and put into the cell's native svg (viewBox rewritten). stroke=currentColor: the
      // icon follows the shell's active / inactive state. There used to be a second table that painted a mask over this one once the icon
      // catalogue had come from the server: it made Theme a palette again (like Appearance), and only in English.
      const trait = 'stroke="currentColor" stroke-width="1.75" fill="none" stroke-linecap="round" stroke-linejoin="round"'
      const ICONES = {
        'compte': '<circle cx="12" cy="8" r="4" ' + trait + '/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" ' + trait + '/>',
        'account': '<circle cx="12" cy="8" r="4" ' + trait + '/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" ' + trait + '/>',
        // « My account » wears the person of the account menu (the approved mockup); « Referral », its gift.
        'my account': '<circle cx="12" cy="8" r="4" ' + trait + '/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" ' + trait + '/>',
        'referral': '<rect x="3" y="8" width="18" height="4" rx="1" ' + trait + '/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" ' + trait + '/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" ' + trait + '/>',
        'apparence': '<circle cx="13.5" cy="6.5" r=".5" ' + trait + '/><circle cx="17.5" cy="10.5" r=".5" ' + trait + '/><circle cx="8.5" cy="7.5" r=".5" ' + trait + '/><circle cx="6.5" cy="12.5" r=".5" ' + trait + '/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" ' + trait + '/>',
        'appearance': '<circle cx="13.5" cy="6.5" r=".5" ' + trait + '/><circle cx="17.5" cy="10.5" r=".5" ' + trait + '/><circle cx="8.5" cy="7.5" r=".5" ' + trait + '/><circle cx="6.5" cy="12.5" r=".5" ' + trait + '/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" ' + trait + '/>',
        'serveurs': '<rect x="2" y="2" width="20" height="8" rx="2" ' + trait + '/><rect x="2" y="14" width="20" height="8" rx="2" ' + trait + '/><line x1="6" y1="6" x2="6.01" y2="6" ' + trait + '/><line x1="6" y1="18" x2="6.01" y2="18" ' + trait + '/>',
        'servers': '<rect x="2" y="2" width="20" height="8" rx="2" ' + trait + '/><rect x="2" y="14" width="20" height="8" rx="2" ' + trait + '/><line x1="6" y1="6" x2="6.01" y2="6" ' + trait + '/><line x1="6" y1="18" x2="6.01" y2="18" ' + trait + '/>',
        'remote computers': '<rect x="3" y="3" width="18" height="7" rx="2" ' + trait + '/><path d="M11 21H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h6M7 6.5h.01M7 17.5h.01M21 17.5h-6M18 14.5l-3 3 3 3" ' + trait + '/>',
        'android usb': '<rect x="6" y="2" width="12" height="17" rx="2.5" ' + trait + '/><path d="M10.5 16h3M12 19v3M9.5 22h5" ' + trait + '/>',
        'general': '<path d="M4 7h10M18 7h2M4 17h2M10 17h10" ' + trait + '/><circle cx="16" cy="7" r="2" ' + trait + '/><circle cx="8" cy="17" r="2" ' + trait + '/>',
        // The activity log's own page (kybernos-log): a journal sheet with its lines and a live dot.
        'activity log': '<path d="M5 3h12a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2z" ' + trait + '/><path d="M9 8h6M9 12h6M9 16h4" ' + trait + '/><circle cx="17.5" cy="16" r="1.5" ' + trait + '/>',
        'commandes': '<rect width="18" height="18" x="3" y="3" rx="2" ' + trait + '/>' + '<line x1="9" x2="15" y1="15" y2="9" ' + trait + '/>',
        'commands': '<rect width="18" height="18" x="3" y="3" rx="2" ' + trait + '/>' + '<line x1="9" x2="15" y1="15" y2="9" ' + trait + '/>',
        'theme': '<circle cx="12" cy="12" r="9" ' + trait + '/><path d="M12 3v18M12 3a9 9 0 0 1 0 18z" ' + trait + '/>',
        'templates': '<path d="M4 6h16M4 12h6M4 18h6M17 14v8M13 18h8" ' + trait + '/>',
        'mon espace': '<path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 10h5a1 1 0 0 1 1 1v10M2 21h20M8 8h2M8 12h2M8 16h2" ' + trait + '/>',
        'atlas': '<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" ' + trait + '/><line x1="9" y1="3" x2="9" y2="18" ' + trait + '/><line x1="15" y1="6" x2="15" y2="21" ' + trait + '/>',
        'usage': '<path d="m12 14 4-4" ' + trait + '/><path d="M3.34 19a10 10 0 1 1 17.32 0" ' + trait + '/>',
        'fournisseur ia et modeles': '<rect x="16" y="16" width="6" height="6" rx="1" ' + trait + '/>' + '<rect x="2" y="16" width="6" height="6" rx="1" ' + trait + '/>' + '<rect x="9" y="2" width="6" height="6" rx="1" ' + trait + '/>' + '<path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" ' + trait + '/>' + '<path d="M12 12V8" ' + trait + '/>',
        'ai providers and models': '<rect x="16" y="16" width="6" height="6" rx="1" ' + trait + '/>' + '<rect x="2" y="16" width="6" height="6" rx="1" ' + trait + '/>' + '<rect x="9" y="2" width="6" height="6" rx="1" ' + trait + '/>' + '<path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" ' + trait + '/>' + '<path d="M12 12V8" ' + trait + '/>',
        // The « Models & routing » group keeps the key it always wore: the page inside it has its own drawing now (no two entries share one).
        'models & routing': '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4" ' + trait + '/>' + '<path d="m21 2-9.6 9.6" ' + trait + '/>' + '<circle cx="7.5" cy="15.5" r="5.5" ' + trait + '/>',
        'models': '<path d="M12 2 2 7l10 5 10-5-10-5z" ' + trait + '/><path d="M2 12l10 5 10-5" ' + trait + '/><path d="M2 17l10 5 10-5" ' + trait + '/>',
        'voix': '<path d="M2 10v3" ' + trait + '/>' + '<path d="M6 6v11" ' + trait + '/>' + '<path d="M10 3v18" ' + trait + '/>' + '<path d="M14 8v7" ' + trait + '/>' + '<path d="M18 5v13" ' + trait + '/>' + '<path d="M22 10v3" ' + trait + '/>',
        'voice': '<path d="M2 10v3" ' + trait + '/>' + '<path d="M6 6v11" ' + trait + '/>' + '<path d="M10 3v18" ' + trait + '/>' + '<path d="M14 8v7" ' + trait + '/>' + '<path d="M18 5v13" ' + trait + '/>' + '<path d="M22 10v3" ' + trait + '/>',
        'outils': '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" ' + trait + '/>',
        'tools': '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" ' + trait + '/>',
        'web search': '<circle cx="11" cy="11" r="7" ' + trait + '/><path d="m20 20-3.5-3.5" ' + trait + '/><path d="M4 11h14M11 4c2 2 3 4.5 3 7s-1 5-3 7c-2-2-3-4.5-3-7s1-5 3-7z" ' + trait + '/>',
        'agent presets': '<rect x="4" y="8" width="16" height="12" rx="2" ' + trait + '/><line x1="12" y1="8" x2="12" y2="5" ' + trait + '/><circle cx="9" cy="14" r="1" fill="currentColor"/><circle cx="15" cy="14" r="1" fill="currentColor"/><line x1="2" y1="13" x2="4" y2="13" ' + trait + '/><line x1="20" y1="13" x2="22" y2="13" ' + trait + '/>',
        'about': '<circle cx="12" cy="12" r="10" ' + trait + '/><path d="M12 16v-4" ' + trait + '/><path d="M12 8h.01" ' + trait + '/>',
        'a propos': '<circle cx="12" cy="12" r="10" ' + trait + '/><path d="M12 16v-4" ' + trait + '/><path d="M12 8h.01" ' + trait + '/>',
        'langue': '<path d="m5 8 6 6" ' + trait + '/>' + '<path d="m4 14 6-6 2-3" ' + trait + '/>' + '<path d="M2 5h12" ' + trait + '/>' + '<path d="M7 2h1" ' + trait + '/>' + '<path d="m22 22-5-10-5 10" ' + trait + '/>' + '<path d="M14 18h6" ' + trait + '/>',
        'language': '<path d="m5 8 6 6" ' + trait + '/>' + '<path d="m4 14 6-6 2-3" ' + trait + '/>' + '<path d="M2 5h12" ' + trait + '/>' + '<path d="M7 2h1" ' + trait + '/>' + '<path d="m22 22-5-10-5 10" ' + trait + '/>' + '<path d="M14 18h6" ' + trait + '/>',
        'learned skills': '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" ' + trait + '/><path d="M22 10v6" ' + trait + '/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" ' + trait + '/>',
        'memory & lessons': '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" ' + trait + '/><path d="M9 18h6" ' + trait + '/><path d="M10 22h4" ' + trait + '/>',
        'plugins kybernos': '<rect x="3" y="3" width="7" height="7" rx="1" ' + trait + '/><rect x="14" y="3" width="7" height="7" rx="1" ' + trait + '/><rect x="3" y="14" width="7" height="7" rx="1" ' + trait + '/>',
        'kybernos plugins': '<rect x="3" y="3" width="7" height="7" rx="1" ' + trait + '/><rect x="14" y="3" width="7" height="7" rx="1" ' + trait + '/><rect x="3" y="14" width="7" height="7" rx="1" ' + trait + '/>',
        'plugins': '<rect x="3" y="3" width="7" height="7" rx="1" ' + trait + '/><rect x="14" y="3" width="7" height="7" rx="1" ' + trait + '/><rect x="3" y="14" width="7" height="7" rx="1" ' + trait + '/><rect x="14" y="14" width="7" height="7" rx="1" ' + trait + '/>',
        'listing': '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" ' + trait + '/>',
        'built-in plugins': '<path d="M21 8l-9-5-9 5v8l9 5 9-5z" ' + trait + '/><path d="M3 8l9 5 9-5" ' + trait + '/><path d="M12 13v8" ' + trait + '/>',
        // The pages the Suite's plugins add under « Third party plugins »: each its own picture instead of the shell's gear.
        'ai routing': '<path d="M16 3h5v5" ' + trait + '/><path d="M8 3H3v5" ' + trait + '/><path d="M12 22v-8.3a4 4 0 0 0-1.17-2.87L3 3" ' + trait + '/><path d="m15 9 6-6" ' + trait + '/>',
        'personal data': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" ' + trait + '/><path d="M9 12h6" ' + trait + '/>',
        'kybernos suite': '<path d="M19.44 7.85c-.05.32.06.65.29.88l1.57 1.57c.47.47.7 1.09.7 1.7s-.23 1.23-.7 1.7l-1.61 1.61a.98.98 0 0 1-.84.28c-.47-.07-.8-.48-.97-.93a2.5 2.5 0 1 0-3.21 3.21c.45.17.86.5.93.97a.98.98 0 0 1-.28.84l-1.61 1.61a2.4 2.4 0 0 1-1.7.7 2.4 2.4 0 0 1-1.7-.7l-1.57-1.57a1.03 1.03 0 0 0-.88-.29c-.49.07-.84.5-1.02.97a2.5 2.5 0 1 1-3.24-3.24c.46-.18.89-.53.97-1.02a1.03 1.03 0 0 0-.29-.88l-1.57-1.57A2.4 2.4 0 0 1 2 12c0-.62.24-1.23.7-1.7l1.53-1.53c.24-.24.58-.35.92-.3.52.08.88.53 1.07 1.01a2.5 2.5 0 1 0 3.26-3.26c-.48-.2-.93-.56-1.01-1.07-.05-.34.06-.68.3-.92l1.53-1.53A2.4 2.4 0 0 1 12 2c.62 0 1.23.24 1.7.7l1.57 1.57c.23.23.56.34.88.29.49-.07.84-.5 1.02-.97a2.5 2.5 0 1 1 3.24 3.24c-.46.18-.89.53-.97 1.02z" ' + trait + '/>',
        // Kaby's own face (it wore « My account »'s person until 2026-11-26), the one of the welcome: a rounded square, two tall eyes, a smile.
        'kaby': '<rect x="3" y="3.5" width="18" height="17" rx="7" ' + trait + '/><path d="M9.3 9.2v2.6M14.7 9.2v2.6" ' + trait + '/><path d="M9.2 15.2c1.7 1.5 3.9 1.5 5.6 0" ' + trait + '/>',
        'workers': '<rect x="4" y="4" width="16" height="16" rx="2" ' + trait + '/><rect x="9" y="9" width="6" height="6" rx="1" ' + trait + '/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2" ' + trait + '/>',
        'automations': '<path d="M13 2 4 14h7l-1 8 9-12h-7z" ' + trait + '/>',
        'skills': '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" ' + trait + '/><path d="M20 3v4M22 5h-4M4 17v2M5 18H3" ' + trait + '/>',
        'vault': '<circle cx="7.5" cy="15.5" r="4.5" ' + trait + '/><path d="m10.7 12.3 9.3-9.3" ' + trait + '/><path d="m16 7 3 3" ' + trait + '/>',
        'kaby mcp': '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" ' + trait + '/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" ' + trait + '/>',
        'connectors': '<path d="M12 22v-5M9 8V2M15 8V2" ' + trait + '/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z" ' + trait + '/>',
        'widget': '<path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15z" ' + trait + '/><path d="M10 20.5a2 2 0 0 0 4 0" ' + trait + '/>',
        'remote control': '<rect x="5" y="2" width="14" height="20" rx="2" ry="2" ' + trait + '/><path d="M12 18h.01" ' + trait + '/>',
        'kybernos connect': '<path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.8A8.4 8.4 0 1 1 21 11.5z" ' + trait + '/>',
        'kybernos app': '<rect x="6" y="3" width="12" height="18" rx="3" ' + trait + '/><path d="M10 6.5h4M9.5 12.5l2 2 3.5-4" ' + trait + '/>',
        'remote connection': '<rect width="5" height="5" x="3" y="3" rx="1" ' + trait + '/><rect width="5" height="5" x="16" y="3" rx="1" ' + trait + '/><rect width="5" height="5" x="3" y="16" rx="1" ' + trait + '/><path d="M21 16h-3a2 2 0 0 0-2 2v3M21 21v.01M12 7v3a2 2 0 0 1-2 2H7M3 12h.01M12 3h.01M12 16v.01M16 12h1M21 12v.01M12 21v-1" ' + trait + '/>',
        'audio & video calls': '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" ' + trait + '/>',
      }
      // LANGUAGE variants of the titles: under a translated language the title drawn on a cell is no longer French or English and the match
      // by keyword (GROUPES + ICONES) failed — the menu changed order and the varied icons were no longer painted (seen in Spanish, 08/10).
      // Each variant points at the canonical French / English key whose section and drawing it takes over.
      for (const [variante, base] of Object.entries({
        'cuenta': 'compte',
        'apariencia': 'apparence',
        'idioma': 'langue', 'tema': 'theme', 'modelos': 'models', 'voz': 'voix',
        'herramientas': 'outils', 'preajustes de agente': 'agent presets', 'plugins integrados': 'built-in plugins',
      })) {
        if (ICONES[base] !== undefined && ICONES[variante] === undefined) ICONES[variante] = ICONES[base]
        for (let g = 0; g < GROUPES.length; g++) {
          if (GROUPES[g].mots.indexOf(base) !== -1 && GROUPES[g].mots.indexOf(variante) === -1) GROUPES[g].mots.push(variante)
        }
      }
      // Titles (normalised) that close the Settings menu, wherever GROUPES puts them.
      const FIN_DE_LISTE = ['about', 'a propos']
      const rang = (libelle) => {
        const n = norm(libelle)
        for (let g = 0; g < GROUPES.length; g++) {
          if (GROUPES[g].mots.indexOf(n) !== -1) return g
        }
        return -1
      }
      // Varied icon: the shell's native svg gets the drawing of the page's title (several items used to share the shell's gear). Put on BEFORE
      // the section sort: a plugin page that is in no section keeps its place at the tail, but no longer the gear.
      const poserIcone = (cellule, n) => {
        const icone = ICONES[n]
        const svg = cellule.querySelector('svg')
        if (icone !== undefined && svg !== null && svg.dataset.kbIcon !== n) {
          svg.dataset.kbIcon = n
          svg.setAttribute('viewBox', '0 0 24 24')
          svg.setAttribute('stroke-width', '1.75')
          svg.innerHTML = icone
        }
      }
      let minuteur = null
      // The accordion. Which group is open is ONE attribute of each of its cells (data-kb-shown): a stylesheet rule hides the cells of a group
      // that lack it, the cells themselves are never touched otherwise (React owns them). It follows the person's saved choice and the page they land
      // on (kbGroupNext); while a search runs (data-kb-searching, set by KbSettingsSearchInline) the search decides instead.
      const montrerGroupe = (liste, ouvert) => {
        for (const cellule of liste.querySelectorAll('[data-kb-fold-cell]')) {
          if (String(cellule.dataset.kbG) === ouvert) cellule.setAttribute('data-kb-shown', '1')
          else cellule.removeAttribute('data-kb-shown')
        }
        for (const tete of liste.querySelectorAll('[data-kb-fold-toggle]')) tete.setAttribute('aria-expanded', String(tete.dataset.kbG) === ouvert ? 'true' : 'false')
        liste.dataset.kbOpen = ouvert
      }
      const suivrePli = (liste, cellules) => {
        if (liste.hasAttribute('data-kb-searching')) return // a search is running: its own matches show, whatever the accordion says
        const actif = cellules.find((c) => c.getAttribute('aria-current') === 'true')
        const page = actif === undefined ? '' : String(actif.dataset.kbT || '')
        const groupe = actif === undefined || actif.dataset.kbFoldCell === undefined ? null : String(actif.dataset.kbG)
        const plan = kbGroupNext({ stored: lireOuvert(), active: groupe, changed: page !== (liste.dataset.kbActive || '') })
        liste.dataset.kbActive = page
        if (plan.remember) ecrireOuvert(plan.open)
        montrerGroupe(liste, plan.open === null ? '' : plan.open)
        // The header of the group the open page is in is drawn stronger, shut or open: the person still sees where they are.
        for (const tete of liste.querySelectorAll('[data-kb-fold-toggle]')) {
          if (groupe !== null && String(tete.dataset.kbG) === groupe) tete.setAttribute('data-kb-here', '1')
          else tete.removeAttribute('data-kb-here')
        }
      }
      const basculer = (liste, id) => {
        if (liste.hasAttribute('data-kb-searching')) return // a search is running: every group with a match shows, whatever the accordion says
        const suite = String(liste.dataset.kbOpen) === id ? '' : id
        ecrireOuvert(suite)
        montrerGroupe(liste, suite)
      }
      // The header of a group: a row like a page (its drawing, its name, a count while a search runs, a chevron). A <div role="button">, not a
      // <button>: the Settings list is full of rules for its buttons (the phone layout takes a tap on one for « a page was picked » and hides the list).
      const teteDeGroupe = (groupe, auClic) => {
        const tete = document.createElement('div')
        tete.setAttribute('role', 'button')
        tete.tabIndex = 0
        tete.setAttribute('aria-expanded', 'false')
        const dessin = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        dessin.setAttribute('viewBox', '0 0 24 24')
        dessin.setAttribute('class', 'kb-nav-ic')
        dessin.setAttribute('aria-hidden', 'true')
        dessin.setAttribute('stroke-width', '1.75')
        dessin.innerHTML = ICONES[groupe.icone] === undefined ? '' : ICONES[groupe.icone]
        const nom = document.createElement('span')
        nom.className = 'kb-nav-t'
        nom.textContent = groupe.titre
        const nombre = document.createElement('span')
        nombre.className = 'kb-nav-cnt'
        const chevron = document.createElement('span')
        chevron.className = 'kb-cz-chev'
        chevron.setAttribute('aria-hidden', 'true')
        chevron.innerHTML = KB_CZ_CHEV
        tete.append(dessin, nom, nombre, chevron)
        tete.addEventListener('click', auClic)
        tete.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); auClic() } })
        return tete
      }
      const organiser = () => {
        const listes = Array.from(document.querySelectorAll('[class*="navList"]'))
        for (let li = 0; li < listes.length; li++) {
          const liste = listes[li]
          const cellules = Array.from(liste.children).filter((e) => String(e.className || '').indexOf('navCell') !== -1)
          if (cellules.length === 0) continue
          // The Settings nav is recognised by its known cells (General, Theme…): the app's other navs carry none of them.
          // Titles by what the cells stand for, not by how they are drawn in the language of the day (kbNavTitles).
          const dessines = cellules.map((e) => norm(e.textContent))
          const titres = kbNavTitles(dessines, cellules.map(kbNavKeyOf))
          if (titres.every((t) => rang(t) === -1)) continue
          // Idempotence: when the cells have not changed and the headers are already there, nothing is touched (only the fold follows the
          // page) — else the observer re-arms itself on its own mutations and loops (seen 30/09: the nav flickered out of order).
          const signature = dessines.join('|')
          const tetes = liste.querySelectorAll('[data-kb="settings-group"]')
          // A page that is never on screen (merged into another, or hidden by the arrangement) does not make its group's header appear:
          // « Devices & cloud » showed with nothing under it once DSH's remote connection page became a hidden cell (batch 5 item 2).
          let caches = []
          try { caches = kbSurfaceHiddenTitles(kbSurfaceDoc()) } catch (e) { caches = ['remote connection', 'remote control', 'kaby mcp'] }
          caches = caches.concat(KB_SETTINGS_POPUP_TITLES, KB_SETTINGS_MODULE_TITLES)
          const visible = (t) => caches.indexOf(t) === -1
          const attendues = GROUPES.filter((g) => g.titre !== null && titres.some((t) => g.mots.indexOf(t) !== -1 && visible(t))).length
          if (liste.dataset.kbSig === signature && tetes.length === attendues) { suivrePli(liste, cellules); continue }
          liste.dataset.kbSig = signature
          Array.from(tetes).forEach((e) => e.remove())
          liste.dataset.kbSettings = '1'
          const vus = GROUPES.map(() => false)
          cellules.forEach((cellule, idx) => {
            const n = titres[idx]
            let g = -1
            let wi = 0
            for (let k = 0; k < GROUPES.length; k++) {
              const pos = GROUPES[k].mots.indexOf(n)
              if (pos !== -1) { g = k; wi = pos; break }
            }
            poserIcone(cellule, n)
            cellule.dataset.kbT = n
            cellule.removeAttribute('data-kb-g')
            cellule.removeAttribute('data-kb-fold-cell')
            cellule.removeAttribute('data-kb-sub')
            cellule.removeAttribute('data-kb-shown')
            if (g === -1) { cellule.style.order = String(450 + idx); return }
            cellule.dataset.kbG = GROUPES[g].id
            if (GROUPES[g].pliable === true) { cellule.dataset.kbFoldCell = '1'; cellule.dataset.kbSub = '1' }
            if (vus[g] !== true && visible(n)) {
              vus[g] = true
              if (GROUPES[g].titre !== null) {
                const tete = teteDeGroupe(GROUPES[g], () => basculer(liste, GROUPES[g].id))
                tete.dataset.kb = 'settings-group'
                tete.dataset.kbFoldToggle = '1'
                tete.dataset.kbG = GROUPES[g].id
                tete.style.order = String(g * 100)
                liste.append(tete)
              }
            }
            // Order INSIDE a section: the position of the title in its list (the mockup's order), not the original index.
            cellule.style.order = String(g * 100 + 10 + wi)
            // « About » closes the list, after the pages the plugins add (those fall at 450+).
            if (FIN_DE_LISTE.indexOf(n) !== -1) cellule.style.order = '9000'
            // Audio & Video Calls then Kybernos Connect sit at the very bottom, after About (owner, 2026-12-29).
            if (['audio & video calls', 'appels audio et vidéo', 'appels audio et video'].indexOf(n) !== -1) cellule.style.order = '9010'
            if (n === 'kybernos connect') cellule.style.order = '9020'
          })
          suivrePli(liste, cellules)
        }
      }
      const programmer = () => {
        if (minuteur !== null) return
        minuteur = setTimeout(() => { minuteur = null; try { organiser() } catch (e) { /* nav absent */ } }, 250)
      }
      // The search hands the menu back through this when its query is cleared: at once, not after the debounce.
      kbNavRefresh = () => { try { organiser() } catch (e) { /* nav absent */ } }
      const observateur = new MutationObserver(programmer)
      // The page changing (aria-current moves to another cell) is heard too: a click on a cell the fold hides lands the person inside it.
      observateur.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current'] })
      programmer()
      return () => { kbNavRefresh = null; observateur.disconnect(); if (minuteur !== null) clearTimeout(minuteur) }
    }, 'kybers: settings menu groups')
    // System › Plugins is the engine's own page: the shell closes Settings and draws it in the main panel (it cannot be moved inside the dialog
    // without patching the engine, AGENTS.md rule 1). So the way back is drawn on it (2026-12-07): « ← Settings » above its title, back to the page
    // the person was on when they pressed Plugins (kept for the tab), else the Kybernos Suite.
    ctx.effect(() => {
      if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {}
      const CLE = 'kybernos.plugins.from'
      const onClick = (ev) => {
        try {
          const cell = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button[class*="navCell"]') : null
          if (cell === null || kbNavKeyOf(cell) !== 'plugins') return
          const here = document.querySelector('button[class*="navCell"][aria-current="page"], button[class*="navCell"][aria-current="true"]')
          const from = here !== null ? kbNavKeyOf(here) : null
          window.sessionStorage.setItem(CLE, typeof from === 'string' && from !== '' && from !== 'plugins' ? from : 'kybernos-suite')
        } catch (e) { /* no storage: the button goes to the Suite */ }
      }
      document.addEventListener('click', onClick, true)
      let raf = 0
      const poser = () => {
        raf = 0
        try {
          const panel = document.querySelector('[data-plugin-panel]')
          if (panel === null) return
          const head = panel.querySelector('header')
          if (head === null || head.querySelector('[data-kb="plugins-back"]') !== null) return
          const b = document.createElement('button')
          b.type = 'button'
          b.className = 'kb-plugins-back'
          b.setAttribute('data-kb', 'plugins-back')
          b.textContent = '← ' + kbt('settings.backToSettings')
          b.addEventListener('click', () => {
            let from = 'kybernos-suite'
            try { from = window.sessionStorage.getItem(CLE) || from } catch (e) { /* the Suite */ }
            kbOpenSettingsPage([from, 'kybernos-suite'])
          })
          const t = head.querySelector('h1')
          if (t !== null && t.parentElement !== null) t.parentElement.insertBefore(b, t)
          else head.insertBefore(b, head.firstChild)
        } catch (e) { /* the page moved: no button, the menu still works */ }
      }
      const obs = new MutationObserver(() => { if (raf === 0) raf = requestAnimationFrame(poser) })
      obs.observe(document.body, { childList: true, subtree: true })
      poser()
      const st = styles.insert('[data-plugin-panel] .kb-plugins-back{align-self:flex-start;display:inline-flex;align-items:center;gap:4px;margin:0 0 4px -8px;padding:2px 8px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;cursor:pointer}[data-plugin-panel] .kb-plugins-back:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}')
      return () => { document.removeEventListener('click', onClick, true); obs.disconnect(); if (raf !== 0) cancelAnimationFrame(raf); try { if (typeof st === 'function') st() } catch (e) { /* gone */ } }
    }, 'kybers: a way back to Settings on the Plugins page')
    ctx.effect(() => styles.insert(`
/* Group headers of the Settings menu: a row like a page (drawing, name, chevron), a fold. Shell tokens only. */
[class*="navList"] [data-kb="settings-group"]{display:flex;align-items:center;align-self:stretch;gap:12px;min-height:var(--kb-nav-h-lg,40px);margin:0;padding:0 12px;border-radius:var(--kb-nav-r,10px);color:var(--dsw-alias-label-secondary);font-size:var(--kb-nav-fs,13px);font-weight:500;cursor:pointer;-webkit-user-select:none;user-select:none;-webkit-text-size-adjust:100%;text-size-adjust:100%}
[class*="navList"] [data-kb="settings-group"]:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
[class*="navList"] [data-kb="settings-group"]:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
/* An open group has no fill: its chevron turns down and its name is heavier. The soft pill is the open page's alone. */
[class*="navList"] [data-kb="settings-group"][aria-expanded="true"]{color:var(--dsw-alias-label-primary);font-weight:600}
[class*="navList"] [data-kb="settings-group"][aria-expanded="true"] .kb-cz-chev{transform:rotate(90deg);color:var(--dsw-alias-label-secondary)}
html[dir="rtl"] [class*="navList"] [data-kb="settings-group"] .kb-cz-chev{transform:scaleX(-1)}
html[dir="rtl"] [class*="navList"] [data-kb="settings-group"][aria-expanded="true"] .kb-cz-chev{transform:scaleX(-1) rotate(90deg)}
[class*="navList"] [data-kb="settings-group"][data-kb-here]{color:var(--dsw-alias-label-primary);font-weight:600}
[class*="navList"] [data-kb="settings-group"] .kb-nav-ic{flex:none;width:16px;height:16px;stroke:currentColor;fill:none;stroke-linecap:round;stroke-linejoin:round}
[class*="navList"] [data-kb="settings-group"] .kb-nav-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[class*="navList"] [data-kb="settings-group"] .kb-cz-chev{color:var(--dsw-alias-label-tertiary)}
/* The phone layout (kybernos-mobile, mobile.css) draws the shell's rows at 48px, 17px text and 22px icons, under its own media: the headers follow
   with the same numbers under the same media, or they would read as small print over the pages (W-10). */
@media (max-width:700px),(max-height:500px) and (pointer:coarse){[class*="navList"] [data-kb="settings-group"]{min-height:48px;padding:0 16px;gap:14px;font-size:var(--kbmob-t-body,17px)}[class*="navList"] [data-kb="settings-group"] .kb-nav-ic{width:22px;height:22px}[class*="navList"] [data-kb="settings-group"] .kb-cz-chev svg{width:16px;height:16px}}
/* While a search runs: a count on each group and page with a match, a quiet look on the others. */
.kb-nav-cnt{display:none;flex:none;min-width:20px;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);color:var(--dsw-alias-label-primary);font-size:11.5px;font-weight:600;text-align:center;font-variant-numeric:tabular-nums}
[class*="navList"] [data-kb-hits] .kb-nav-cnt{display:inline-block}
[class*="navList"] [data-kb-dim]{opacity:.45}
/* Settings menu only (set by the organiser): room under the last tab, tab names a notch smaller. */
[class*="navList"][data-kb-settings]{padding-bottom:32px}
[class*="navList"][data-kb-settings] [class*="navCell"]{font-size:var(--kb-nav-fs,13px)}
/* A group that is not open hides its pages (the search opens the groups with a match by setting data-kb-shown on their cells). A live check
   that must press a cell with a real mouse sets data-kb-all-pages on <html> to have every page drawn. */
html:not([data-kb-all-pages]) [class*="navList"][data-kb-settings] [data-kb-fold-cell]:not([data-kb-shown]){display:none}
/* The pages of a group are drawn one step in under it. */
[class*="navList"][data-kb-settings] [data-kb-sub]{padding-inline-start:30px}
/* Pages merged into another one keep their cell but leave the menu: DSH's « Remote connection » and « Remote control » are « Your devices » in Kybernos Connect
   (owner, 2026-12-08); Kaby MCP is a tile of Kybernos Connect too (batch 5 item 3). The id is there for its weight only (the phone layout's five-attribute rule shows every cell). */
[class*="navList"] :is([data-kb-t="remote connection"],[data-kb-t="remote control"],[data-kb-t="kaby mcp"]):not(#kb-merged-page){display:none!important}
/* Pages drawn in a window of their own (KB_SETTINGS_POPUPS), hidden the same way. */
[class*="navList"] :is(${KB_SETTINGS_POPUP_TITLES.map((t) => '[data-kb-t="' + t + '"]').join(',')}):not(#kb-merged-page){display:none!important}
/* Pages moved into their modules (KB_SETTINGS_MODULE_TITLES): registered, opened from the module card or their own links, never drawn in the menu. */
[class*="navList"] :is(${KB_SETTINGS_MODULE_TITLES.map((t) => '[data-kb-t="' + t + '"]').join(',')}):not(#kb-merged-page){display:none!important}
/* Batch 5 item 6: the engine's « Plugins » cell closes Settings; the Suite's page of the same name, inside Settings, takes its place when it is there. */
html [data-shortcut-modal="settings"] [data-kb-settings] [class*="navList"]:has([data-kb-t="plugins"]) [data-kb-t="built-in plugins"],[class*="navList"]:has([data-kb-t="plugins"]) [data-kb-t="built-in plugins"]{display:none!important}
`), 'kybers: settings menu group styles')

    // (The French→English DOM rewriter of the Theme, Language and Commands pages lived here. Those bundles write their own English and French now: removed.)

    // ── langue « Kybernos » : surcharge du hero de nouvelle session, fallback complet vers en ──
    const localeSvc = ctx.get('locale')
    if (localeSvc !== undefined && localeSvc !== null && typeof localeSvc.addLanguage === 'function') {
      ctx.effect(() => {
        let dLang = null
        let dDict = null
        // Listed in DSH's own General › Language selector: named for what it does (Kybernos in French; DSH had no French before 0.2.2-rc.5).
        // Not over an engine that ships its own French: the list showed « Français » twice, and French Kybernos now puts DSH on that `fr` (dshFrench).
        const second = (() => { try { return localeSvc.getLocale().locales.some((l) => String(l.id).toLowerCase() === 'fr') } catch (e) { return false } })()
        if (second) return () => {}
        try { dLang = localeSvc.addLanguage({ id: 'kybernos', label: 'Français', fallback: 'en' }) } catch (e) { /* already registered (update race) */ }
        try { dDict = localeSvc.register('conversation', 'kybernos', {
          'hero.headline': kbt('kbui.kybernos'),
          'hero.preview': KB_T['kbui.hero.preview'].kybernos,
        }) } catch (e) { /* dictionnaire déjà présent */ }
        // On ne force plus la locale « kybernos » : l'app suit la locale DSH
        // (anglais par défaut). La locale reste disponible dans le sélecteur.
        return () => {
          if (dDict !== null) { try { dDict() } catch (e2) { /* deja dispose */ } }
          if (dLang !== null) { try { dLang() } catch (e2) { /* deja dispose */ } }
        }
      }, 'kybers: kybernos language')
    }
    // Translated languages stay available — registered in DSH, followed from its
    // selector — even when the optional Language plugin is switched off.
    try { kbNotifyStart() } catch (e) { /* no notification store: the bell stays empty */ }
    try { kbLangRuntimeStart(ctx, localeSvc !== undefined ? localeSvc : null, { onPulled: () => { kbI18nCache = { lang: null, dict: null } } }) } catch (e) { try { console.error('[kybernos] language runtime', e) } catch (e2) { /* */ } }
    slots.inject('tool.view.cordis', () => slots.register(
      { name: 'tool.view.cordis', key: 'self' },
      RunCard));
    // ════ workflows-v2 · journal d'exécution — onglet du chat
    // Maquette « Journal de session Kybernos » implémentée de zéro (React), en
    // vue conversation.view « workflows-v2 ». Tokens DSH uniquement :
    //   chrome        → alias dsw (bg-layer-*, label-*, border-l*, interactive-*)
    //   statuts       → alias dsw state-* (success / warn / error / idle)
    //   boutons/chips → alias dsw button-*, interactive-*
    //   identité or   → échelle amber dsw via --wv-accent (l'or de la maquette)
    //   catégories    → échelles statiques dsw (--wv-act-*, stables entre thèmes)
    // Données : jeu de démonstration de la maquette (4 exécutions). La seule
    // couche à remplacer pour du temps réel est wv2Source (plus bas).
    ;(function () {
      try {
        const WV2_TYPE = 'workflows-v2'
        const WV_ACT = {
          orch: { label: kbe('Orchestrator'), letter: 'O' },
          doer: { label: 'Doer', letter: 'D' },
          checker: { label: 'Checker', letter: 'C' },
          connector: { label: kbe('Connector'), letter: 'A' },
          human: { label: kbe('Human'), letter: 'H' },
          system: { label: kbe('System'), letter: 'S' },
        }
        const WV_ORDER = ['orch', 'doer', 'checker', 'connector', 'human', 'system']
        const WV_LLM = { orch: 1, doer: 1, checker: 1 }
        const WV_SLOT = {
          orch: [kbe('Model'), kbe('Provider')], doer: [kbe('Model'), kbe('Provider')], checker: [kbe('Model'), kbe('Provider')],
          connector: [kbe('Operation'), kbe('Access')], human: [kbe('Role'), kbe('Channel')], system: [kbe('Component'), kbe('Detail')],
        }
        const WV_ST = {
          ok: { label: 'OK', tone: 'ok' },
          pending: { label: kbe('Awaiting decision'), tone: 'wait', pulse: 1 },
          error: { label: kbe('Failed'), tone: 'err' },
          rejected: { label: kbe('Rejected by the Checker'), tone: 'err' },
          queued: { label: kbe('Queued — blocked'), tone: 'idle' },
        }
        const WV_RST = {
          ok: { label: kbe('Done'), tone: 'ok' },
          pending: { label: kbe('Awaiting a human'), tone: 'wait', pulse: 1 },
          error: { label: kbe('Failed'), tone: 'err' },
        }
        const WV_TRIG = { webhook: 'WEBHOOK', human: kbe('Human'), cron: 'CRON', agent: 'AGENT' }
        const WV_SECS = [['tl', kbe('Timeline')], ['graph', kbe('Graph')], ['cascade', 'Cascade'], ['detail', kbe('Step detail')], ['analyse', kbe('Analysis')]]
        const WV_EDGE = {
          ok: { cls: 'e-ok', dash: 'none', w: 1.5 },
          active: { cls: 'e-active', dash: '6 6', w: 2, flow: 1 },
          queued: { cls: 'e-queued', dash: '4 5', w: 1.5, lc: 'e-queued' },
          err: { cls: 'e-err', dash: 'none', w: 2 },
          loopIdle: { cls: 'e-queued', dash: '3 5', w: 1.5, lc: 'e-queued' },
          loopHit: { cls: 'e-err', dash: '6 4', w: 2 },
        }

        const WV2_CSS = `
.wv2-root{
  --wv-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  --wv-ink:var(--dsw-alias-label-primary);--wv-mut:var(--dsw-alias-label-secondary);--wv-faint:var(--dsw-alias-label-tertiary);
  --wv-panel:var(--dsw-alias-bg-layer-1);--wv-box:var(--dsw-alias-bg-layer-2);--wv-page:var(--dsw-alias-bg-base);
  --wv-line:var(--dsw-alias-border-l1);--wv-line2:var(--dsw-alias-border-l2);--wv-line3:var(--dsw-alias-border-l3);
  --wv-hover:var(--dsw-alias-interactive-bg-hover);--wv-on:var(--dsw-alias-interactive-bg-active);
  --wv-accent:var(--dsw-alias-state-warn-primary);--wv-accent-ink:var(--dsw-alias-state-warn-label);--wv-accent-soft:var(--dsw-alias-state-warn-tertiary);
  --wv-brand:var(--dsw-alias-state-business-primary);
  --wv-ok:var(--dsw-alias-state-success-primary);--wv-ok-soft:var(--dsw-alias-state-success-tertiary);
  --wv-warn:var(--dsw-alias-state-warn-primary);--wv-warn-ink:var(--dsw-alias-state-warn-secondary);
  --wv-err:var(--dsw-alias-state-error-primary);--wv-err-ink:var(--dsw-alias-state-error-secondary);--wv-err-soft:var(--dsw-alias-interactive-bg-hover-danger);
  --wv-idle:var(--dsw-alias-state-idle-primary);--wv-idle-soft:var(--dsw-alias-bg-module-platform);
  --wv-act-orch:var(--dsw-static-deepseek-450,#5686fe);--wv-act-doer:var(--dsw-static-amber-500,#f59e0b);
  --wv-act-checker:var(--dsw-static-green-500,#22c55e);--wv-act-connector:var(--dsw-static-blue-300,#93c5fd);
  --wv-act-human:var(--dsw-static-red-400,#f25a5a);--wv-act-system:var(--dsw-static-neutral-500,#7f8287);
  display:flex;flex-direction:column;gap:12px;padding:24px;min-height:100%;box-sizing:border-box;
  background:var(--wv-page);color:var(--wv-ink);font-size:13px;line-height:1.45;
}
.wv2-root *{box-sizing:border-box}
.wv2-mono{font-family:var(--wv-mono)}
.wv2-panel{display:flex;flex-direction:column;gap:12px;padding:16px 20px;background:var(--wv-panel);border:1px solid var(--wv-line);border-radius:10px}
.wv2-h2{margin:0;font-size:15px;font-weight:600}
.wv2-h3{margin:0;font-size:14px;font-weight:600;white-space:nowrap}
.wv2-hint{font-family:var(--wv-mono);font-size:11px;color:var(--wv-mut);min-width:0;text-align:end}
.wv2-lbl{font-size:11px;color:var(--wv-mut);}
.wv2-grow{flex-grow:1}
/* pastille LED d état */
.wv2-led{width:8px;height:8px;border-radius:50%;flex-shrink:0;background:var(--wv-idle)}
.wv2-led.t-ok{background:var(--wv-ok)}.wv2-led.t-wait{background:var(--wv-warn)}.wv2-led.t-err{background:var(--wv-err)}
.wv2-pulse{animation:wv2-pulse 1.6s ease-in-out infinite}
@keyframes wv2-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.wv2-soft{animation:wv2-soft 2.2s ease-in-out infinite}
@keyframes wv2-soft{0%,100%{opacity:1}50%{opacity:.72}}
@media (prefers-reduced-motion: reduce){.wv2-pulse,.wv2-soft{animation:none}}
/* boutons & chips */
.wv2-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:36px;padding:0 14px;border:0;border-radius:6px;
  background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.wv2-btn:hover{background:var(--dsw-alias-button-primary-hover)}
.wv2-ghost{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:36px;padding:0 14px;border:1px solid var(--wv-line3);border-radius:6px;
  background:transparent;color:var(--wv-ink);font:inherit;font-size:13px;cursor:pointer}
.wv2-ghost:hover{background:var(--wv-hover)}
.wv2-chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--wv-line3);
  background:transparent;color:var(--wv-mut);font:inherit;font-size:12px;cursor:pointer}
.wv2-chip:hover{background:var(--wv-hover)}
.wv2-chip.on{background:var(--wv-accent-soft);border-color:var(--wv-accent);color:var(--wv-accent-ink)}
.wv2-sq{width:12px;height:12px;border-radius:3px;border:1px solid currentColor;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.wv2-sq.on{background:var(--wv-accent);border-color:var(--wv-accent)}
.wv2-sq svg{display:block}
/* en-tête */
.wv2-head{display:flex;flex-direction:column;gap:14px}
.wv2-head-r{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.wv2-brand{font-family:var(--wv-mono);font-size:13px;font-weight:600;letter-spacing:3px;color:var(--wv-accent)}
.wv2-rule{width:1px;height:32px;background:var(--wv-line2)}
.wv2-ident{display:flex;flex-direction:column;gap:3px;flex-grow:1;min-width:240px}
.wv2-idline{font-family:var(--wv-mono);font-size:11px;color:var(--wv-mut)}
.wv2-h1{margin:0;font-size:20px;font-weight:600}
.wv2-pill{display:flex;align-items:center;gap:8px;padding:6px 12px;border:1px solid var(--wv-accent);background:var(--wv-accent-soft);border-radius:999px}
.wv2-pill span{font-family:var(--wv-mono);font-size:12px;color:var(--wv-accent-ink)}
/* période (brush + KPI) */
.wv2-rng{font-family:var(--wv-mono);font-size:14px;font-weight:600;color:var(--wv-brand)}
.wv2-brush{position:relative;height:64px;border-radius:6px;background:var(--wv-box);border:1px solid var(--wv-line2);overflow:hidden;cursor:crosshair;touch-action:none}
.wv2-ov-lanes{position:absolute;left:0;right:0;top:8px;display:flex;flex-direction:column;gap:5px;pointer-events:none}
.wv2-ov-lane{position:relative;height:7px}
.wv2-ov-seg{position:absolute;top:0;height:7px;border-radius:1px}
.wv2-ov-mask{position:absolute;top:0;bottom:0;background:var(--wv-page);opacity:.62;pointer-events:none}
.wv2-ov-sel{position:absolute;top:0;bottom:0;background:color-mix(in srgb,var(--wv-brand) 12%,transparent);pointer-events:none}
.wv2-ov-h{position:absolute;top:0;bottom:0;width:3px;margin-left:-1px;background:var(--wv-brand);pointer-events:none}
.wv2-ov-h i{position:absolute;top:24px;left:-3px;width:9px;height:16px;border-radius:2px;background:var(--wv-brand)}
.wv2-ov-now{position:absolute;top:0;bottom:0;width:1px;background:var(--wv-warn);pointer-events:none}
.wv2-ticks{display:flex;justify-content:space-between;font-family:var(--wv-mono);font-size:10px;color:var(--wv-faint)}
.wv2-kpis{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:10px}
@media (max-width:1280px){.wv2-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}}
.wv2-kpi{display:flex;flex-direction:column;gap:3px;padding:10px 12px;background:var(--wv-box);border:1px solid var(--wv-line2);border-radius:8px;min-width:0}
.wv2-kpi .k{font-size:11px;color:var(--wv-mut);}
.wv2-kpi .v{font-family:var(--wv-mono);font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wv2-kpi .s{font-family:var(--wv-mono);font-size:10.5px;color:var(--wv-mut);line-height:1.35;min-height:28px}
/* chronologie */
.wv2-tl-head{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.wv2-legend{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--wv-mut)}
.wv2-swatch{width:8px;height:8px;border-radius:2px;flex-shrink:0}
.wv2-tl-ticks{display:flex;align-items:center;gap:12px;height:16px}
.wv2-tl-ticks .wv2-ticks{flex-grow:1}
.wv2-row{display:flex;align-items:center;gap:12px;width:100%;height:36px;padding:0;border:0;border-radius:6px;cursor:pointer;text-align:start;
  background:transparent;color:var(--wv-ink);font:inherit}
.wv2-row:hover{background:var(--wv-hover)}
.wv2-row.on{background:var(--wv-on);box-shadow:inset 0 0 0 1px var(--wv-accent)}
.wv2-row-id{width:300px;flex-shrink:0;display:flex;align-items:center;gap:8px;padding-inline-start:10px;min-width:0}
.wv2-row-id .id{font-family:var(--wv-mono);font-size:11px;color:var(--wv-accent)}
.wv2-row-id .ti{font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wv2-row-id .tr{font-family:var(--wv-mono);font-size:10px;color:var(--wv-faint);white-space:nowrap}
.wv2-track{flex-grow:1;position:relative;height:22px;border-radius:3px;background-color:var(--wv-box);
  background-image:linear-gradient(to right,var(--wv-line2) 1px,transparent 1px);background-size:20% 100%}
.wv2-seg{position:absolute;top:12px;height:7px;border-radius:1px}
.wv2-mark{position:absolute;top:3px;width:7px;height:7px;margin-left:-3px;transform:rotate(45deg);background:var(--wv-accent);box-shadow:0 0 0 1.5px var(--wv-page)}
.wv2-track .lb{position:absolute;top:5px;font-family:var(--wv-mono);font-size:10px;color:var(--wv-mut);white-space:nowrap;
  background:color-mix(in srgb,var(--wv-panel) 85%,transparent);padding:0 4px;border-radius:3px}
/* exécution + graphe */
.wv2-runbar{display:flex;align-items:center;gap:24px;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid var(--wv-line)}
.wv2-runbar .rt{font-family:var(--wv-mono);font-size:12px;color:var(--wv-accent)}
.wv2-runbar .rti{font-size:15px;font-weight:600}
.wv2-tag{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:999px;font-family:var(--wv-mono);font-size:10px;letter-spacing:.5px;
  border:1px solid var(--wv-line2);color:var(--wv-mut)}
.wv2-stat{display:flex;flex-direction:column;gap:1px}
.wv2-stat .k{font-size:10.5px;color:var(--wv-faint);}
.wv2-stat .v{font-family:var(--wv-mono);font-size:13px}
.wv2-canvas{position:relative;height:290px;border-radius:8px;background:var(--wv-box);border:1px solid var(--wv-line2);overflow-x:auto;overflow-y:hidden}
.wv2-grid{position:absolute;inset:0;background-image:radial-gradient(var(--wv-line2) 1px,transparent 1px);background-size:24px 24px}
.wv2-plot{position:relative;width:1350px;height:290px}
.wv2-node{position:absolute;width:156px;height:64px;border-radius:8px;background:var(--wv-panel);border:1px solid var(--wv-line3);cursor:pointer;
  padding:7px 9px;display:flex;flex-direction:column;gap:2px;overflow:hidden;color:var(--wv-ink);font:inherit;text-align:left}
.wv2-node:hover{background:var(--wv-hover)}
.wv2-node.on{border-color:var(--wv-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--wv-accent) 18%,transparent)}
.wv2-node.idle{opacity:.6}
.wv2-node .nt{font-size:11.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wv2-node .ns{font-family:var(--wv-mono);font-size:9.5px;color:var(--wv-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wv2-node .nm{font-family:var(--wv-mono);font-size:10px;color:var(--wv-mut);margin-top:auto;padding-inline-end:50px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wv2-letter{position:absolute;top:6px;right:6px;width:15px;height:15px;border-radius:4px;display:flex;align-items:center;justify-content:center;
  font-family:var(--wv-mono);font-size:9.5px;font-weight:700;color:var(--wv-page)}
.wv2-port{position:absolute;top:50%;width:7px;height:7px;margin-top:-3.5px;border-radius:50%;background:var(--wv-line3)}
.wv2-port.in{left:-4px}.wv2-port.out{right:-4px}
.wv2-badge{position:absolute;bottom:5px;right:7px;padding:1px 6px;border-radius:5px;font-family:var(--wv-mono);font-size:9px;border:1px solid}
.wv2-tone-ok{background:var(--wv-ok-soft);color:var(--wv-ok);border-color:var(--wv-ok)}
.wv2-tone-wait{background:var(--wv-accent-soft);color:var(--wv-warn-ink);border-color:var(--wv-accent)}
.wv2-tone-err{background:var(--wv-err-soft);color:var(--wv-err-ink);border-color:var(--wv-err)}
.wv2-tone-idle{background:var(--wv-idle-soft);color:var(--wv-idle);border-color:var(--wv-line3)}
.wv2-edge{fill:none}
.wv2-edge.e-ok{stroke:var(--wv-line3)}
.wv2-edge.e-active{stroke:var(--wv-warn)}
.wv2-edge.e-err{stroke:var(--wv-err)}
.wv2-edge.e-queued{stroke:var(--wv-line2)}
.wv2-flow{stroke-dasharray:6 6;animation:wv2-flow 1.1s linear infinite}
@keyframes wv2-flow{to{stroke-dashoffset:-12}}
@media (prefers-reduced-motion: reduce){.wv2-flow{animation:none}}
.wv2-elabel{font-family:var(--wv-mono);font-size:9.5px}
/* cascade + détail */
.wv2-row2{display:flex;gap:12px;align-items:stretch}
.wv2-cas{flex-grow:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.wv2-cas-head{display:flex;align-items:center;gap:12px;padding:0 12px;height:20px;font-size:11px;color:var(--wv-mut)}
.wv2-cas-head .wv2-ticks{flex-grow:1}
.wv2-crow{display:flex;align-items:center;gap:12px;width:100%;height:50px;padding:0 12px;border:0;border-radius:6px;cursor:pointer;text-align:start;
  background:transparent;color:var(--wv-ink);font:inherit}
.wv2-crow:hover{background:var(--wv-hover)}
.wv2-crow.on{background:var(--wv-on);box-shadow:inset 0 0 0 1px var(--wv-accent)}
.wv2-cnum{width:22px;font-family:var(--wv-mono);font-size:11px;color:var(--wv-faint)}
.wv2-cname{width:250px;display:flex;flex-direction:column;gap:4px;min-width:0}
.wv2-cname .n{display:flex;align-items:center;gap:8px;min-width:0;font-size:14px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wv2-cname .w{font-family:var(--wv-mono);font-size:11px;color:var(--wv-mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wv2-ctrack{flex-grow:1;position:relative;height:20px;background:var(--wv-box);border-radius:3px}
.wv2-cbar{position:absolute;top:4px;height:12px;border-radius:2px}
.wv2-cbar.pending{animation:wv2-soft 2.2s ease-in-out infinite}
.wv2-band{position:absolute;top:-6px;bottom:-6px;background:color-mix(in srgb,var(--wv-brand) 10%,transparent);
  border-left:1px solid color-mix(in srgb,var(--wv-brand) 50%,transparent);border-right:1px solid color-mix(in srgb,var(--wv-brand) 50%,transparent)}
.wv2-aside{width:380px;flex-shrink:0;display:flex;flex-direction:column;gap:14px;padding:20px;background:var(--wv-panel);border:1px solid var(--wv-line);border-radius:10px}
.wv2-kv{display:flex;flex-direction:column;border-top:1px solid var(--wv-line)}
.wv2-kv .r{display:flex;gap:12px;padding:7px 0;border-bottom:1px solid var(--wv-line)}
.wv2-kv .r .k{width:84px;flex-shrink:0;font-size:12px;color:var(--wv-mut)}
.wv2-kv .r .v{font-family:var(--wv-mono);font-size:12px;word-break:break-word}
.wv2-io{padding:10px;background:var(--wv-box);border:1px solid var(--wv-line2);border-radius:6px;font-family:var(--wv-mono);font-size:12px;line-height:1.5}
.wv2-note{display:flex;gap:10px;padding:10px 12px;border-radius:6px;background:var(--wv-box);border:1px solid;font-size:12px;line-height:1.5}
.wv2-note.t-ok{border-color:var(--wv-ok)}.wv2-note.t-wait{border-color:var(--wv-accent)}.wv2-note.t-err{border-color:var(--wv-err)}.wv2-note.t-idle{border-color:var(--wv-line3)}
.wv2-gate{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:8px;background:var(--wv-accent-soft);border:1px solid var(--wv-accent)}
.wv2-gate .gt{font-size:13px;font-weight:600;color:var(--wv-accent-ink)}
.wv2-gate .gs{font-size:12px;color:var(--wv-mut);line-height:1.5}
.wv2-approve{flex-grow:1;height:36px;border:0;border-radius:6px;background:var(--wv-ok);color:var(--wv-page);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.wv2-reject{flex-grow:1;height:36px;border:1px solid var(--wv-err);border-radius:6px;background:transparent;color:var(--wv-err-ink);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.wv2-decision{padding:12px;border-radius:8px;background:var(--wv-box);border:1px solid;font-size:12px;line-height:1.5}
.wv2-decision.t-ok{border-color:var(--wv-ok)}.wv2-decision.t-err{border-color:var(--wv-err)}
/* analyse */
.wv2-an{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
@media (max-width:1100px){.wv2-an{grid-template-columns:1fr}}
.wv2-mrow{display:flex;align-items:center;gap:10px;height:20px}
.wv2-mrow .mn{width:128px;font-family:var(--wv-mono);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wv2-mrow .mc{width:26px;font-family:var(--wv-mono);font-size:11px;color:var(--wv-mut)}
.wv2-mrow .mv{width:92px;text-align:right;font-family:var(--wv-mono);font-size:12px}
.wv2-mbar{flex-grow:1;height:8px;background:var(--wv-box);border-radius:2px;overflow:hidden}
.wv2-mbar i{display:block;height:8px;border-radius:2px;background:var(--wv-accent)}
.wv2-actbar{display:flex;gap:2px;height:14px;border-radius:3px;overflow:hidden;background:var(--wv-box)}
.wv2-actgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 16px}
.wv2-actgrid .r{display:flex;align-items:center;gap:8px}
.wv2-actgrid .r .l{font-size:12px;flex-grow:1}
.wv2-actgrid .r .t{font-family:var(--wv-mono);font-size:12px;width:88px;text-align:right;white-space:nowrap}
.wv2-actgrid .r .p{width:34px;text-align:right;font-family:var(--wv-mono);font-size:11px;color:var(--wv-mut)}
.wv2-conn{display:flex;align-items:center;gap:10px;height:18px}
.wv2-conn .cn{font-size:12px;flex-grow:1}
.wv2-conn .cc{width:30px;text-align:right;font-family:var(--wv-mono);font-size:12px;color:var(--wv-mut)}
.wv2-conn .cl{width:64px;text-align:right;font-family:var(--wv-mono);font-size:12px}
.wv2-conn .cs{width:82px;font-size:11px}
/* export */
.wv2-exp{position:absolute;top:88px;right:44px;z-index:20;width:400px;display:flex;flex-direction:column;gap:14px;padding:18px;
  background:var(--wv-panel);border:1px solid var(--wv-line3);border-radius:10px;box-shadow:0 18px 50px var(--dsw-alias-bg-mask-1)}
.wv2-exp-head{display:flex;align-items:center;justify-content:space-between}
.wv2-exp-x{width:28px;height:28px;border:0;background:transparent;border-radius:6px;cursor:pointer;color:var(--wv-mut);display:flex;align-items:center;justify-content:center}
.wv2-exp-x:hover{background:var(--wv-hover)}
.wv2-optgrid{display:grid;gap:6px}
.wv2-optgrid.g3{grid-template-columns:repeat(3,minmax(0,1fr))}
.wv2-optgrid.g2{grid-template-columns:repeat(2,minmax(0,1fr))}
.wv2-opt{display:flex;flex-direction:column;gap:2px;padding:8px;text-align:start;border-radius:6px;cursor:pointer;
  background:transparent;border:1px solid var(--wv-line3);color:var(--wv-ink);font:inherit}
.wv2-opt.on{background:var(--wv-accent-soft);border-color:var(--wv-accent)}
.wv2-opt .ol{font-size:12px;font-weight:600}
.wv2-opt .os{font-family:var(--wv-mono);font-size:10px;color:var(--wv-mut)}
.wv2-check{display:flex;align-items:center;gap:8px;padding:6px 0;border:0;background:transparent;cursor:pointer;text-align:start;font-size:12px;color:var(--wv-ink);font:inherit}
.wv2-code{padding:10px;border-radius:6px;background:var(--wv-box);border:1px solid var(--wv-line2);font-family:var(--wv-mono);font-size:11px;line-height:1.6;color:var(--wv-mut);word-break:break-all}
.wv2-done{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:6px;background:var(--wv-ok-soft);border:1px solid var(--wv-ok);font-size:12px;color:var(--wv-ok)}
/* sélecteurs (source de données, style de nœud) */
.wv2-sel{height:32px;max-width:340px;padding:0 10px;border:1px solid var(--wv-line3);border-radius:6px;background:var(--wv-box);color:var(--wv-ink);font:inherit;font-size:12px;cursor:pointer}
.wv2-sel:hover{background:var(--wv-hover)}
/* scène du graphe : zoom molette + panoramique */
.wv2-canvas{overflow:hidden;cursor:grab}
.wv2-canvas.panning{cursor:grabbing}
.wv2-stage{transform-origin:0 0}
.wv2-vcontrols{display:flex;align-items:center;gap:6px}
.wv2-vbtn{width:26px;height:26px;border:1px solid var(--wv-line3);border-radius:6px;background:transparent;color:var(--wv-ink);font:inherit;font-size:14px;line-height:1;cursor:pointer}
.wv2-vbtn:hover{background:var(--wv-hover)}
.wv2-vpct{width:44px;text-align:center;font-family:var(--wv-mono);font-size:11px;color:var(--wv-mut)}
/* nœuds : déplaçables à la souris */
.wv2-node{cursor:grab;touch-action:none}
.wv2-node.dragging{cursor:grabbing}
/* style « flow » : carte claire et nette, comme l onglet Workflows */
.wv2-node.st-flow{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:3px;padding:8px 10px;
  box-shadow:0 1px 2px color-mix(in srgb,var(--dsw-alias-bg-mask-1) 55%,transparent)}
.wv2-node.st-flow:hover{background:var(--dsw-alias-bg-layer-3)}
.wv2-node.st-flow.on{border-color:var(--dsw-alias-label-tertiary);box-shadow:0 2px 6px color-mix(in srgb,var(--dsw-alias-bg-mask-1) 70%,transparent)}
.wv2-node.st-flow .wv2-letter{display:none}
.wv2-node.st-flow .nt{font-size:12px}
.wv2-node.st-flow .wv2-port{width:6px;height:6px;margin-top:-3px;border:0;background:var(--dsw-alias-label-secondary)}
.wv2-node.st-flow .wv2-port.in{left:-3px}
.wv2-node.st-flow .wv2-port.out{right:-3px}
.wv2-node.st-flow .wv2-badge{border:0;background:transparent;padding:0 2px}
/* style « journal » : terminal mono, liseré de couleur d acteur */
.wv2-node.st-log{background:var(--dsw-alias-bg-base);border:1px solid var(--wv-line2);border-left:2px solid var(--wv-nc,var(--wv-mut));border-radius:2px;padding:7px 8px}
.wv2-node.st-log:hover{background:var(--wv-hover)}
.wv2-node.st-log.on{border-color:var(--wv-line3);border-left-color:var(--wv-accent);box-shadow:inset 0 0 0 1px var(--wv-accent)}
.wv2-node.st-log .wv2-letter{display:none}
.wv2-node.st-log .nt{font-family:var(--wv-mono);font-size:11px}
.wv2-node.st-log .nt::before{content:'▸ ';color:var(--wv-nc,var(--wv-mut))}
.wv2-node.st-log .wv2-badge{border:0;background:transparent;padding:0 1px}
.wv2-node.st-log .wv2-badge::before{content:'['}
.wv2-node.st-log .wv2-badge::after{content:']'}
/* l'onglet workflows-v2 masque le bandeau de saisie du chat : toute la hauteur au journal */
html.wv2-actif [data-composer-seat]{display:none !important}
`

        /* ── format helpers (restored: the journal still calls them) */
        const wvEur = (v, d) => kbFmtMoney(v || 0, 'EUR', !v ? 0 : (d === undefined ? 4 : d))
        const wvDur = (ms) => {
          if (ms <= 0) return '0 s'
          if (ms < 1000) return Math.round(ms) + ' ms'
          const s = ms / 1000
          if (s < 60) return kbFmtNum(s, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' s'
          const m = Math.floor(s / 60)
          return m + ' min ' + String(Math.round(s % 60)).padStart(2, '0') + ' s'
        }
        const wvTok = (n) => kbFmtNum(n)
        const wvClock = (start, ms) => {
          const p = start.split(':').map(Number)
          const t = p[0] * 3600 + p[1] * 60 + p[2] + Math.floor(ms / 1000)
          const z = (x) => String(x).padStart(2, '0')
          return z(Math.floor(t / 3600) % 24) + ':' + z(Math.floor(t / 60) % 60) + ':' + z(t % 60)
        }
        const wvFirstIssue = (D, i) => {
          const st = D[i].steps
          for (let j = 0; j < st.length; j++) {
            const k = st[j].st
            if (k === 'pending' || k === 'error' || k === 'rejected') return j
          }
          return 0
        }
        const wvRunSpan = (D, i) => {
          const r = D[i]
          let t = 0
          r.steps.forEach((s) => { if (s.t1 > t) t = s.t1 })
          return [r.sp0, r.sp0 + t / 1000]
        }

        /* ── couche source : d où viennent les données */
        // Deux sources, au choix dans le sélecteur du haut : le jeu de
        function wv2Vide() {
          return {
            meta: { id: 'vide', workspace: '—', date: '', title: kbe('Execution journal'), status: kbe('no real run') },
            demo: false, vide: 1,
            base: '00:00:00', span: 900, now: 0,
            runs: [], graphs: [],
          }
        }
        function wv2Hms(ms) {
          const d = new Date(ms), z = (x) => String(x).padStart(2, '0')
          return z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds())
        }
        function wv2Reel(runs, meta) {
          const rs = (runs || []).filter((r) => r && r.startedAt)
          if (!rs.length) return null
          let t0 = Infinity, t1 = 0
          rs.forEach((r) => {
            if (r.startedAt < t0) t0 = r.startedAt
            const fin = r.endedAt || Date.now()
            ;(r.members || []).forEach((m) => {
              const mf = m.endedAt || (m.durationMs != null ? m.startedAt + m.durationMs : 0)
              if (mf > t1) t1 = mf
            })
            if (fin > t1) t1 = fin
          })
          const span = Math.max(60, Math.ceil((t1 - t0) / 1000) + 5)
          const now = Math.min(span, Math.max(0, (Date.now() - t0) / 1000))
          const mapped = rs.map((r, i) => {
            const rEnd = r.endedAt || Date.now()
            let status = 'ok'
            if (!r.endedAt) status = 'pending'
            else if ((r.totals && (r.totals.failed > 0 || r.totals.cancelled > 0)) || r.stopReason === 'failed') status = 'error'
            const membs = (r.members || []).slice().sort((a, b) => (a.seq || 0) - (b.seq || 0))
            const steps = membs.map((m) => {
              const s0 = Math.max(0, (m.startedAt || r.startedAt) - r.startedAt)
              let s1 = m.endedAt ? m.endedAt - r.startedAt : (m.durationMs != null ? s0 + m.durationMs : (rEnd - r.startedAt))
              if (!(s1 > s0)) s1 = s0 + 2000
              let st = 'ok'
              if (!m.endedAt && m.durationMs == null) st = 'pending'
              else if (m.outcome && m.outcome !== 'completed') st = 'error'
              const act = /check|criti|verif|review/i.test(String(m.label || '')) ? 'checker'
                : (/orchestr|lead/i.test(String(m.label || '')) ? 'orch' : 'doer')
              return {
                a: act, n: m.label || (kbe('Member ') + (m.seq || i + 1)),
                w: (m.actual && m.actual.provider) || '—',
                m: (m.actual && m.actual.model) || '—',
                p: (m.actual && m.actual.source) || (m.declared && m.declared.source) || '—',
                t0: s0, t1: s1, tk: (m.actual && m.actual.tokens) || 0, c: (m.actual && typeof m.actual.costEur === 'number') ? m.actual.costEur : null, st: st,
                i: m.phase ? 'phase ' + m.phase : '—',
                o: m.outcome || (st === 'pending' ? kbe('in progress') : '—'),
                note: m.childId ? 'trace ' + String(m.childId).slice(0, 8) + kbe(' · rank ') + (m.seq || '?') : kbe('rank ') + (m.seq || '?'),
              }
            })
            if (!steps.length) steps.push({ a: 'system', n: kbe('Run with no member observed'), w: 'workflow', m: '—', p: '—', t0: 0, t1: Math.max(2000, rEnd - r.startedAt), c: null, st: r.endedAt ? 'ok' : 'pending', i: '—', o: r.stopReason || '—' })
            return {
              id: r.runId ? String(r.runId).slice(0, 8) : 'run_' + (i + 1),
              kind: 'agent', title: r.name || kbe('Unnamed workflow'),
              source: (meta && meta.title) || kbe('workflow run'),
              by: (r.declaredFrom || 'workflow') + ' · ' + steps.length + kbe(' members'),
              start: wv2Hms(r.startedAt), status: status,
              sp0: Math.max(0, (r.startedAt - t0) / 1000), steps: steps,
            }
          })
          // graphes : éventail si ≤ 3 membres (en parallèle), chaîne sinon
          const graphs = rs.map((r, i) => {
            const run = mapped[i], steps = run.steps
            const fan = steps.length <= 3
            const ROWS = ['u', 'm', 'd']
            const nodes = [{ id: 't', c: 0, kind: 'trigger', t: run.title, sub: run.start, steps: [] }]
            const edges = []
            steps.forEach((s, j) => {
              nodes.push({ id: 'n' + j, c: fan ? 1 : j + 1, r: fan ? ROWS[j % 3] : 'm', t: s.n, sub: s.m !== '—' ? s.m : s.w, steps: [j] })
              const k = s.st === 'error' ? 'err' : (s.st === 'pending' ? 'active' : 'ok')
              edges.push({ f: fan || j === 0 ? 't' : 'n' + (j - 1), t: 'n' + j, k: k })
            })
            nodes.push({ id: 'e', c: fan ? 2 : steps.length + 1, kind: 'end' })
            steps.forEach((s, j) => edges.push({ f: 'n' + j, t: 'e', k: run.status === 'error' ? 'err' : (run.status === 'pending' ? 'queued' : 'ok') }))
            return { nodes: nodes, edges: edges }
          })
          const m = meta || {}
          return {
            meta: {
              id: m.id || 'session', workspace: m.workspace || '—',
              date: wv2Hms(t0) + ' · ' + rs.length + ' runs',
              title: m.title || kbe('Execution journal'),
              status: rs.some((r) => !r.endedAt) ? kbe('Run in progress') : rs.length + kbe(' runs · real journal'),
            },
            demo: false, vide: 0, pricing: (meta && meta.pricing) || null, base: wv2Hms(t0), span: span, now: now, runs: mapped, graphs: graphs,
          }
        }
        function wv2Source(S) {
          return (S && S.data) || wv2Vide()
        }

        /* ── modèle de vue : état → tout ce que les sections affichent */
        function wv2Modele(S) {
          const src = wv2Source(S)
          const RUNS = src.runs
          // No real run yet (UB-7: no demo dataset): there is nothing to model. The tab draws its empty state
          // instead of the sections; every field they read below is only reached with at least one run.
          if (RUNS.length === 0) return { empty: true, loading: S.data === null && !!S.srcSel, src: src, exp: S.exp, sess: 0 }
          const SESS = src.span, NOW = src.now
          const np = S.npos || {}
          const A = S.range[0], B = S.range[1], span = Math.max(B - A, 1)
          const at = (sec) => wvClock(src.base, sec * 1000)
          const trigOk = (r) => S.trig === 'all' || r.kind === S.trig

          // fenêtre absolue d une étape (secondes depuis 23:00:00)
          const stepWin = (ri, s) => {
            const base = RUNS[ri].sp0
            return [base + s.t0 / 1000, base + s.t1 / 1000]
          }

          // exécutions : totaux complets + fenêtre
          const runs = RUNS.map((r, i) => {
            let total = 0, cost = 0, tin = 0, tout = 0, llm = 0, tk = 0, unp = 0
            r.steps.forEach((s) => {
              if (s.t1 > total) total = s.t1
              cost += s.c || 0; tin += s.tin || 0; tout += s.tout || 0; tk += s.tk || 0
              if (WV_LLM[s.a]) llm++
              if (s.c === null && WV_LLM[s.a]) unp++
            })
            return { r: r, span: wvRunSpan(RUNS, i), total: total, cost: cost, tin: tin, tout: tout, tk: tk, llm: llm, unp: unp }
          })

          // agrégats de la période : étapes qui entrent dans [A, B]
          const inSteps = []
          const inRuns = {}
          runs.forEach((x, i) => {
            let hit = false
            x.r.steps.forEach((s, j) => {
              const w = stepWin(i, s)
              const clip = Math.max(0, Math.min(w[1], B) - Math.max(w[0], A)) * 1000
              if (clip > 0 || (s.st === 'queued' && w[0] >= A && w[0] <= B)) { inSteps.push({ ri: i, si: j, s: s, win: w, clip: clip }); hit = true }
            })
            if (hit) inRuns[i] = true
          })
          const actorMs = {}
          const models = {}, provs = {}
          const conns = {}, connOrder = []
          let cost = 0, tin = 0, tout = 0, llm = 0, tkTot = 0, humans = 0, humanPending = 0, rejects = 0, connErr = 0, unpTot = 0
          let activeMs = 0
          inSteps.forEach((it) => {
            const s = it.s
            activeMs += it.clip
            cost += s.c || 0; tin += s.tin || 0; tout += s.tout || 0; tkTot += s.tk || 0
            actorMs[s.a] = (actorMs[s.a] || 0) + it.clip
            if (s.a === 'human') { humans++; if (s.st === 'pending') humanPending++ }
            if (s.st === 'rejected') rejects++
            if (WV_LLM[s.a]) {
              llm++
              if (s.c === null) unpTot++
              const m = models[s.m] || (models[s.m] = { name: s.m, calls: 0, cost: 0 })
              m.calls++; m.cost += s.c || 0; if (s.c === null && WV_LLM[s.a]) m.unpriced = (m.unpriced || 0) + 1
              provs[String(s.p).split(' · ')[0]] = true
            }
            if (s.a === 'connector') {
              if (!conns[s.w]) { conns[s.w] = { name: s.w, calls: 0, ms: 0, err: 0, queued: 0 }; connOrder.push(s.w) }
              const c = conns[s.w]
              if (s.st === 'queued') c.queued++
              else { c.calls++; c.ms += s.t1 - s.t0 }
              if (s.st === 'error') { c.err++; connErr++ }
            }
          })
          let runPending = 0, runErr = 0
          Object.keys(inRuns).forEach((k) => { const st = RUNS[k].status; if (st === 'pending') runPending++; if (st === 'error') runErr++ })
          const modelList = Object.keys(models).map((k) => models[k]).sort((a, b) => b.cost - a.cost)
          const maxCost = modelList.length && modelList[0].cost ? modelList[0].cost : 1

          // sélection
          const ri = Math.min(S.run, RUNS.length - 1)
          const R = runs[ri], rr = R.r
          const T = R.total || 1
          const si = Math.min(S.step, rr.steps.length - 1)

          // en-tête : période
          const rng = {
            label: at(A) + ' → ' + at(B),
            short: at(A).slice(0, 5) + '–' + at(B).slice(0, 5),
            scope: wvDur(span * 1000) + ' · ' + Object.keys(inRuns).length + (Object.keys(inRuns).length > 1 ? kbe(' executions') : kbe(' execution')) + ' · ' + inSteps.length + kbe(' steps'),
          }
          const nRuns = Object.keys(inRuns).length
          const kpis = [
            { k: kbe('Executions'), v: String(nRuns), sub: runPending + kbe(' pending · ') + runErr + kbe(' failure'), tone: '' },
            { k: kbe('Active time'), v: wvDur(activeMs), sub: kbe('total over the period'), tone: '' },
            { k: kbe('Cost'), v: cost > 0 ? wvEur(cost, 3) : (unpTot ? '—' : wvEur(0)), sub: nRuns ? ((src.pricing ? kbe('estimated · ') : '') + (unpTot ? (unpTot > 1 ? unpTot + kbe(' unpriced calls') : unpTot + kbe(' unpriced call')) : '≈ ' + wvEur(cost / nRuns, 3) + kbe(' / execution'))) : '—', tone: 'accent' },
            { k: 'Tokens', v: wvTok(tin + tout + tkTot), sub: (tin + tout) ? wvTok(tin) + ' in · ' + wvTok(tout) + ' out' : (tkTot ? kbe('journal total') : '—'), tone: '' },
            { k: kbe('LLM calls'), v: String(llm), sub: modelList.length + (modelList.length > 1 ? kbe(' models') : kbe(' model')) + ' · ' + Object.keys(provs).length + (Object.keys(provs).length > 1 ? kbe(' providers') : kbe(' provider')), tone: '' },
            { k: kbe('Human gates'), v: String(humans), sub: humanPending + kbe(' pending'), tone: humanPending ? 'warn' : '' },
            { k: kbe('Check rejections'), v: String(rejects), sub: rejects ? kbe('fixed on the 1st retry') : kbe('none', 'aucun'), tone: '' },
            { k: kbe('Connector errors'), v: String(connErr), sub: connErr ? 'Google Drive · timeout' : kbe('none', 'aucune'), tone: connErr ? 'err' : '' },
          ]

          // préréglages de période
          const fit = [Math.max(0, Math.floor(R.span[0] - 5)), Math.min(SESS, Math.ceil(R.span[1] + 5))]
          const presetDefs = [
            [kbe('Whole session'), [0, SESS]],
            [kbe('Last 6 min'), [Math.max(0, SESS - 360), SESS]],
            [kbe('Last minute'), [Math.max(0, NOW - 60), NOW]],
            [kbe('Adjust to ') + rr.id, fit],
          ]
          const presets = presetDefs.map((p) => ({ label: p[0], range: p[1], on: A === p[1][0] && B === p[1][1] }))

          // vue d ensemble (brush)
          const order = runs.map((x, i) => i).sort((a, b) => runs[a].span[0] - runs[b].span[0])
          const ovLanes = order.map((i) => {
            const x = runs[i]
            return x.r.steps.filter((s) => s.st !== 'queued').map((s) => {
              const a = x.span[0] + s.t0 / 1000, b = x.span[0] + s.t1 / 1000
              const dead = (s.st === 'error' || s.st === 'rejected') ? ' err' : ''
              return {
                left: (a / SESS * 100) + '%',
                width: Math.max((b - a) / SESS * 100, 0.3) + '%',
                act: s.a, dead: !!dead, dim: !trigOk(x.r),
              }
            })
          })

          // chronologie zoomée
          let hidden = 0
          const lanes = []
          order.forEach((i) => {
            const x = runs[i], r = x.r
            if (!trigOk(r)) return
            if (!inRuns[i]) { hidden++; return }
            const segs = []
            r.steps.forEach((s) => {
              if (s.st === 'queued') return
              const a0 = x.span[0] + s.t0 / 1000, b0 = x.span[0] + s.t1 / 1000
              if (b0 < A || a0 > B) return
              const a = Math.max(a0, A), b = Math.min(b0, B)
              segs.push({
                left: ((a - A) / span * 100) + '%',
                width: Math.max((b - a) / span * 100, 0.8) + '%',
                act: s.a, dead: s.st === 'error' || s.st === 'rejected', pending: s.st === 'pending',
              })
            })
            const sp = ((x.span[0] - A) / span * 100)
            const ep = ((Math.min(x.span[1], B) - A) / span * 100)
            // libellé après la barre ; si la fin approche du bord droit, il passe avant le début
            const toLeft = ep > 65
            const rs = WV_RST[r.status]
            lanes.push({
              idx: i, id: r.id, title: r.title, trig: WV_TRIG[r.kind], segs: segs,
              tone: rs.tone, pulse: !!rs.pulse, on: i === ri,
              showMark: x.span[0] >= A && x.span[0] <= B, markLeft: sp + '%',
              label: wvDur(x.total) + (r.status === 'pending' ? '…' : '') + ' · ' + (x.cost > 0 ? wvEur(x.cost, 3) : (x.unp ? '—' : wvEur(0))),
              labelLeft: (toLeft ? Math.max(sp - 0.8, 1) : ep + 0.6) + '%',
              labelTf: toLeft && sp > 12 ? 'translateX(-100%)' : 'none',
            })
          })
          const tl = {
            lanes: lanes,
            ticks: [0, 1, 2, 3, 4, 5].map((k) => at(A + span * k / 5)),
            showNow: NOW >= A && NOW <= B, now: ((NOW - A) / span * 100) + '%',
            hidden: hidden,
          }

          // exécution sélectionnée
          const run = {
            idx: ri, id: rr.id, title: rr.title, trig: WV_TRIG[rr.kind], by: rr.by, source: rr.source,
            stLabel: WV_RST[rr.status].label, tone: WV_RST[rr.status].tone, pulse: !!WV_RST[rr.status].pulse,
            hasParent: rr.parent !== undefined,
            stats: [
              { k: kbe('Start'), v: rr.start },
              { k: kbe('Duration'), v: wvDur(T) + (rr.status === 'pending' ? '…' : '') },
              { k: kbe('Cost'), v: R.cost > 0 ? wvEur(R.cost, 4) : (R.unp ? '—' : wvEur(0)) },
              { k: 'Tokens', v: wvTok(R.tin + R.tout + R.tk) },
              { k: 'LLM', v: String(R.llm) },
            ],
          }

          // cascade
          const casTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => wvDur(Math.round(T * f)))
          const ra = (A - R.span[0]) * 1000, rb = (B - R.span[0]) * 1000
          const band = { on: rb > 0 && ra < T && !(ra <= 0 && rb >= T) }
          band.left = (Math.max(0, ra) / T * 100) + '%'
          band.width = ((Math.min(T, rb) - Math.max(0, ra)) / T * 100) + '%'
          const steps = rr.steps.map((s, j) => {
            const key = s.st || 'ok'
            const width = Math.max((s.t1 - s.t0) / T * 100, 0.8)
            const left = Math.min(s.t0 / T * 100, 100 - width)
            return {
              num: String(j + 1).padStart(2, '0'), name: s.n, whoModel: s.w + (s.m ? ' · ' + s.m : ''),
              act: s.a, on: j === si,
              left: left + '%', width: (key === 'queued' ? 3 : width) + '%',
              barKind: key === 'queued' ? 'queued' : (key === 'pending' ? 'pending' : (key === 'error' || key === 'rejected' ? 'err' : 'ok')),
              dur: key === 'queued' ? '—' : wvDur(s.t1 - s.t0) + (key === 'pending' ? '…' : ''),
              costStr: WV_LLM[s.a] ? (s.c === null ? '—' : wvEur(s.c || 0)) : '—', costDim: !WV_LLM[s.a],
              st: s.st || 'ok',
            }
          })

          // détail de l étape
          const s = rr.steps[si]
          const sk = s.st || 'ok'
          const decided = !!(s.gate && S.decision)
          const slot = WV_SLOT[s.a]
          const sel = {
            num: String(si + 1).padStart(2, '0'), act: s.a, name: s.n,
            stLabel: decided ? (S.decision === 'ok' ? kbe('Approved') : kbe('Rejected')) : WV_ST[sk].label,
            tone: decided ? (S.decision === 'ok' ? 'ok' : 'err') : WV_ST[sk].tone,
            pulse: !decided && !!WV_ST[sk].pulse,
            kv: [
              { k: kbe('Actor'), v: s.w },
              { k: slot[0], v: s.m || '—' },
              { k: slot[1], v: s.p || '—' },
              { k: kbe('Start'), v: wvClock(rr.start, s.t0) + ' · T+' + wvDur(s.t0) },
              { k: kbe('Duration'), v: sk === 'queued' ? '—' : wvDur(s.t1 - s.t0) + (sk === 'pending' ? kbe(' (in progress)') : '') },
              { k: 'Tokens', v: WV_LLM[s.a] ? (s.tk && !(s.tin || s.tout) ? wvTok(s.tk) + ' (total)' : wvTok(s.tin || 0) + ' in → ' + wvTok(s.tout || 0) + ' out') : '—' },
              { k: kbe('Cost'), v: WV_LLM[s.a] ? (s.c === null ? '—' : wvEur(s.c || 0) + (s.c === 0 ? ' (local)' : '')) : '—' },
              { k: 'Trace', v: 'trc_' + rr.id.slice(4) + '_' + String(si + 1).padStart(2, '0') + ' · span ' + (7120 + si * 13).toString(16) },
            ],
            input: s.i || '—', output: s.o || '—',
            hasNote: !!s.note, note: s.note || '', noteTone: WV_ST[sk].tone,
            isGate: !!s.gate && !S.decision, decided: decided,
            decisionText: S.decision === 'ok'
              ? kbe('Approved by you at 23:14:44 · reason logged · step 08 (Gmail) resumes automatically.')
              : kbe('Rejected · the Doer will rerun with your reason, then go through the Checker again.'),
            decisionTone: S.decision === 'ok' ? 'ok' : 'err',
            hasChild: s.child !== undefined,
          }

          // graphe
          const G = src.graphs[ri]
          const NW = 140, NH = 64
          const NY = { u: 22, m: 110, d: 198 }
          const pos = {}
          const gnodes = G.nodes.map((n) => {
            const off = np[ri + ':' + n.id] || { x: 0, y: 0 }
            const x = 20 + n.c * 184 + off.x, y = NY[n.r || 'm'] + off.y
            pos[n.id] = { x: x, y: y }
            const kind = n.kind || 'step'
            let tone = 'ok', badge = 'done', title = n.t || '', sub = n.sub || '', metrics = '', letter = '', selected = false, act = null
            if (kind === 'end') {
              title = { ok: kbe('Done'), pending: kbe('Pending'), error: kbe('Failed') }[rr.status]
              sub = rr.id
              badge = { ok: 'done', pending: 'waiting', error: 'failed' }[rr.status]
              tone = { ok: 'ok', pending: 'wait', error: 'err' }[rr.status]
              metrics = wvDur(T) + ' · ' + (R.cost > 0 ? wvEur(R.cost, 3) : (R.unp ? '—' : wvEur(0)))
            } else if (n.steps.length) {
              const ss = n.steps.map((i2) => rr.steps[i2])
              const a0 = ss[0].a
              if (kind !== 'trigger') { act = a0; letter = WV_ACT[a0].letter }
              const hasP = ss.some((q) => q.st === 'pending')
              const hasE = ss.some((q) => q.st === 'error')
              const allQ = ss.every((q) => q.st === 'queued')
              if (hasP) { tone = 'wait'; badge = 'waiting' }
              else if (hasE) { tone = 'err'; badge = 'error' }
              else if (allQ) { tone = 'idle'; badge = 'queued' }
              if (ss.length > 1) badge += ' ×' + ss.length
              let dsum = 0, csum = 0
              ss.forEach((q) => { if (q.st !== 'queued') dsum += q.t1 - q.t0; csum += q.c || 0 })
              metrics = allQ ? kbe('blocked by the gate') : wvDur(dsum) + (hasP ? '…' : '') + (WV_LLM[a0] ? ' · ' + (csum > 0 ? wvEur(csum, 3) : '—') : '')
              selected = n.steps.indexOf(si) >= 0
            } else {
              metrics = kbe('see ') + (rr.parent !== undefined ? RUNS[rr.parent].id : '')
            }
            return {
              id: n.id, kind: kind, title: title, sub: sub, metrics: metrics, letter: letter, act: act,
              x: x, y: y, hasIn: kind !== 'trigger', hasOut: kind !== 'end',
              badge: badge, tone: tone, badgePulse: tone === 'wait',
              on: selected, idle: tone === 'idle', steps: n.steps, parent: !!n.parent,
            }
          })
          const gedges = G.edges.map((e) => {
            const a = pos[e.f], b = pos[e.t], sty = WV_EDGE[e.k]
            let d, lx, ly
            if (e.k === 'loopIdle' || e.k === 'loopHit') {
              const dp = e.depth || 50
              const x1 = a.x + NW / 2, y1 = a.y + NH, x2 = b.x + NW / 2, y2 = b.y + NH
              d = 'M' + x1 + ' ' + y1 + ' C' + x1 + ' ' + (y1 + dp) + ', ' + x2 + ' ' + (y2 + dp) + ', ' + x2 + ' ' + y2
              lx = (x1 + x2) / 2; ly = y1 + dp * 0.75
            } else {
              const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2
              const dx = Math.max(24, (x2 - x1) / 2)
              d = 'M' + x1 + ' ' + y1 + ' C' + (x1 + dx) + ' ' + y1 + ', ' + (x2 - dx) + ' ' + y2 + ', ' + x2 + ' ' + y2
              lx = (x1 + x2) / 2; ly = (y1 + y2) / 2 - 12
            }
            return {
              d: d, cls: sty.cls, dash: sty.dash, width: sty.w, flow: !!sty.flow,
              label: e.l || '', lx: lx, ly: ly, lc: sty.lc || sty.cls,
            }
          })

          // analyse
          let actorTotal = 0
          WV_ORDER.forEach((a) => { actorTotal += actorMs[a] || 0 })
          const actorTime = WV_ORDER.map((a) => {
            const ms = actorMs[a] || 0
            return {
              label: WV_ACT[a].label, act: a, grow: String(Math.max(Math.round(ms), 0)) || '0',
              time: wvDur(ms), pct: (actorTotal ? Math.round(ms / actorTotal * 100) : 0) + ' %',
            }
          })
          const connectors = connOrder.map((k) => {
            const c = conns[k]
            let status = 'OK', tone = 'ok'
            if (c.err) { status = c.err + kbe(' failure'); tone = 'err' }
            else if (c.queued) { status = c.queued + kbe(' queued'); tone = 'idle' }
            return {
              name: c.name, calls: '×' + (c.calls + c.queued),
              lat: c.calls ? wvDur(Math.round(c.ms / c.calls)) : '—', status: status, tone: tone,
            }
          })

          // sections + filtres déclencheur
          const secs = WV_SECS.map((x) => ({ key: x[0], label: x[1], on: !!S.sec[x[0]] }))
          const chips = [['all', kbe('All', 'Tous')], ['webhook', 'Webhook'], ['human', kbe('Human')], ['cron', 'Cron'], ['agent', 'Agent']].map((c) => ({
            key: c[0], label: c[1] + ' ' + (c[0] === 'all' ? RUNS.length : RUNS.filter((r) => r.kind === c[0]).length),
            on: S.trig === c[0],
          }))

          // export
          const E = S.exp
          const scopeN = { range: inSteps.length, run: rr.steps.length, session: RUNS.reduce((a, r) => a + r.steps.length, 0) }
          const scopeDefs = [['range', kbe('Period'), rng.short], ['run', kbe('Execution'), rr.id], ['session', kbe('Session'), RUNS.length + kbe(' executions')]]
          const fmtDefs = [['jsonl', 'JSONL', kbe('1 span per line')], ['csv', 'CSV', kbe('spreadsheet · 1 row / step')], ['otlp', 'OpenTelemetry', 'OTLP/JSON → Grafana, Datadog'], ['pdf', kbe('PDF report'), kbe('summary + graph')]]
          const ext = { jsonl: 'jsonl', csv: 'csv', otlp: 'otlp.json', pdf: 'pdf' }[E.fmt]
          const nStepsExp = scopeN[E.scope]
          const kb = Math.round(nStepsExp * (E.prompts ? 14.5 : 1.6) + (E.fmt === 'pdf' ? 180 : 2))
          const scopeTag = E.scope === 'range'
            ? at(A).replace(/:/g, '').slice(0, 4) + '-' + at(B).replace(/:/g, '').slice(0, 4)
            : (E.scope === 'run' ? rr.id : 'full')
          const qs = E.scope === 'range' ? '?from=' + at(A) + '&to=' + at(B) : (E.scope === 'run' ? '?run=' + rr.id : '')
          const exp = {
            open: E.open, done: E.done,
            file: 'kybernos_' + src.meta.id + '_' + scopeTag + '.' + ext,
            summary: nStepsExp + kbe(' steps · ≈ ') + kb + kbe(' KB · ') + (E.pii ? kbe('PII masked') : kbe('PII in clear')) + (E.prompts ? kbe(' · prompts included') : ''),
            api: 'GET /v1/sessions/' + src.meta.id + '/export' + qs + (qs ? '&' : '?') + 'format=' + E.fmt,
            copyLabel: E.copied ? kbe('API link copied') : kbe('Copy the API link'),
            scopes: scopeDefs.map((o) => ({ key: o[0], label: o[1], sub: o[2], on: E.scope === o[0] })),
            formats: fmtDefs.map((o) => ({ key: o[0], label: o[1], sub: o[2], on: E.fmt === o[0] })),
            opts: [['pii', kbe('Mask personal data (PII)')], ['prompts', kbe('Include prompts and full outputs')]].map((o) => ({
              key: o[0], label: o[1], on: !!E[o[0]],
            })),
          }

          return {
            src: src, rng: rng, kpis: kpis, presets: presets, ovLanes: ovLanes,
            sess: SESS,
            ovA: (A / SESS * 100) + '%', ovW: (span / SESS * 100) + '%',
            ovRest: ((SESS - B) / SESS * 100) + '%', ovNow: (NOW / SESS * 100) + '%',
            ovTicks: [0, 1, 2, 3, 4, 5].map((k) => at(SESS * k / 5).slice(0, 5)),
            tl: tl, run: run, casTicks: casTicks, band: band, steps: steps, sel: sel,
            gnodes: gnodes, gedges: gedges,
            models: modelList.map((m) => ({
              name: m.name, calls: '×' + m.calls,
              cost: m.cost ? wvEur(m.cost) : (m.unpriced ? '—' : wvEur(0) + ' (local)'),
              pct: Math.max(m.cost / maxCost * 100, 1.5).toFixed(1) + '%',
            })),
            actorTime: actorTime,
            humanWait: kbe('of which ') + wvDur(actorMs.human || 0) + kbe(' of human wait'),
            connectors: connectors,
            secs: secs, chips: chips, exp: exp,
            showRow: !!(S.sec.cascade || S.sec.detail),
          }
        }

        /* ── composants React */
        const El = h
        const wvEdgeInk = (c) => ({ 'e-ok': 'var(--wv-mut)', 'e-active': 'var(--wv-warn)', 'e-err': 'var(--wv-err)', 'e-queued': 'var(--wv-idle)' }[c] || 'var(--wv-mut)')
        const actVar = (a) => (a ? 'var(--wv-act-' + a + ')' : 'var(--wv-mut)')
        const wvBarStyle = (st) => {
          const c = actVar(st.act)
          if (st.barKind === 'queued') return { background: 'transparent', border: '1px dashed var(--wv-idle)', boxSizing: 'border-box' }
          if (st.barKind === 'err') return { background: 'var(--wv-err)' }
          if (st.barKind === 'pending') return { background: 'repeating-linear-gradient(135deg,' + c + ' 0 6px, color-mix(in srgb,' + c + ' 30%, transparent) 6px 11px)' }
          return { background: c }
        }
        const wvSegStyle = (g) => ({ background: g.dead ? 'var(--wv-err)' : (g.dim ? 'var(--wv-line2)' : actVar(g.act)) })

        function WV2Led(tone, pulse) {
          return El('span', { className: 'wv2-led t-' + (tone || 'idle') + (pulse ? ' wv2-pulse' : '') })
        }
        function WV2Check(on) {
          return El('span', { className: 'wv2-sq' + (on ? ' on' : '') },
            on ? El('svg', { width: 9, height: 9, viewBox: '0 0 24 24', fill: 'none', stroke: 'var(--wv-page)', strokeWidth: 4, strokeLinecap: 'round', strokeLinejoin: 'round' },
              El('path', { d: 'M5 12l5 5 9-10' })) : null)
        }

        function WorkflowsV2Tab(props) {
          // L'onglet masque le bandeau de saisie du chat : toute la hauteur au
          // journal ; il revient dès qu'un autre onglet de conversation s'affiche.
          React.useEffect(() => {
            const root = document.documentElement
            root.classList.add('wv2-actif')
            return () => { root.classList.remove('wv2-actif') }
          }, [])
          // (29/09) Le conteneur de la vue conversation garde le scroll de
          // l'onglet précédent : en arrivant sur le Journal on se posait au
          // milieu (section Cascade). On remonte tout en haut au montage.
          React.useEffect(() => {
            const remonter = () => {
              try {
                const node = document.querySelector('.wv2-root')
                let el = node
                while (el !== null && el.scrollTop === 0 && el !== document.documentElement) el = el.parentElement
                if (el !== null && el.scrollTop !== undefined) el.scrollTop = 0
                if (node !== null && node.scrollTop !== undefined) node.scrollTop = 0
              } catch (e) { /* DOM pas prêt */ }
            }
            remonter()
            const id = setTimeout(remonter, 60)
            return () => { clearTimeout(id) }
          }, [])
          const [S, setS] = React.useState({
            sessionId: (props && (props.sessionId || (props.session && props.session.id))) || null,
            run: 0, step: 0, trig: 'all', decision: null,
            range: [540, 900],
            sec: { tl: 1, graph: 1, cascade: 1, detail: 1, analyse: 1 },
            exp: { open: 0, scope: 'range', fmt: 'jsonl', prompts: 0, pii: 1, done: 0, copied: 0 },
            data: null, srcSel: null, srcs: [], nstyle: 'carte',
            // Lignée de la session ouverte, publiée par l'hôte (`lineage` de
            // GET /kybernos/runs) : renseignée ⇒ on est DANS une sous-tâche et
            // le Journal est celui de l'enfant, pas celui de la tâche.
            lineage: null,
            view: { x: 0, y: 0, k: 1 }, npos: {}, panning: 0,
          })
          const set = (p) => setS((s) => Object.assign({}, s, p))
          const setExp = (p) => setS((s) => Object.assign({}, s, { exp: Object.assign({}, s.exp, { done: 0, copied: 0 }, p) }))
          const M = wv2Modele(S)
          const pickRun = (i) => set({ run: i, step: wvFirstIssue(M.src.runs, i), decision: null })
          const pickStep = (j) => set({ step: j, decision: null })

          // ── sources de données : VRAIES runs (GET /kybernos/runs) ou démo ──
          // (29/09) Le sélecteur ne propose QUE « Session courante · réel » et
          // « Jeu de démonstration » — on ne liste plus les autres sessions du
          // runs-index (choix utilisateur : une session + démo, rien d'autre).
          React.useEffect(() => {
            let cancel = false
            const base = []
            if (S.sessionId) base.push({ key: 'courante', label: kbe('Current session · real') })
            setS((s) => (s.srcSel ? s : Object.assign({}, s, { srcSel: s.sessionId ? 'courante' : null })))
            set({ srcs: base })
            return () => { cancel = true }
          }, [])
          // Lignée : dite par l'hôte, jamais devinée. Dans une sous-tâche elle
          // change le libellé de la source et le titre de l'en-tête, pour qu'un
          // journal d'enfant ne se présente pas comme la session de la tâche.
          React.useEffect(() => {
            if (!S.sessionId) return
            let cancel = false
            fetch('/kybernos/runs?sessionId=' + encodeURIComponent(S.sessionId) + '&lineageOnly=1')
              .then((r) => r.json())
              .then((j) => {
                if (cancel) return
                const lin = j !== null && j !== undefined && j.lineage !== null && typeof j.lineage === 'object' ? j.lineage : null
                const estSousTache = lin !== null && lin.isSubtask === true
                set({ lineage: estSousTache ? lin : null })
                // Le sélecteur nomme la session telle qu'elle est : « sous-tâche »
                // quand l'hôte l'a dit, « session courante » sinon.
                if (estSousTache) {
                  setS((s) => Object.assign({}, s, {
                    srcs: s.srcs.map((o) => (o.key === 'courante' ? Object.assign({}, o, { label: kbe('Current sub-task · real') }) : o)),
                  }))
                }
              })
              .catch(() => { if (!cancel) set({ lineage: null }) })
            return () => { cancel = true }
          }, [S.sessionId])
          React.useEffect(() => {
            if (!S.srcSel) return
            let cancel = false
            const reset = { run: 0, step: 0, decision: null, npos: {}, view: { x: 0, y: 0, k: 1 } }
            const enVide = () => set(Object.assign({ data: wv2Vide(), range: [540, 900] }, reset))
            const sid = S.srcSel === 'courante' ? S.sessionId : S.srcSel
            if (!sid) { enVide(); return }
            const metaOpt = (S.srcs.find((o) => o.key === S.srcSel) || {}).meta
            fetch('/kybernos/runs?sessionId=' + encodeURIComponent(sid))
              .then((r) => r.json())
              .then((j) => {
                if (cancel) return
                const D = wv2Reel(j && j.runs, Object.assign({ id: sid, pricing: (j && j.pricing) || null }, metaOpt || {}))
                if (D) set(Object.assign({ data: D, range: [Math.max(0, D.span - 360), D.span] }, reset))
                else set(Object.assign({ data: wv2Vide(), range: [540, 900] }, reset))
              })
              .catch(() => {
                if (!cancel) set(Object.assign({ data: wv2Vide(), range: [540, 900] }, reset))
              })
            return () => { cancel = true }
          }, [S.srcSel])

          // ── graphe : zoom molette, panoramique, nœuds déplaçables ──
          const stageRef = React.useRef(null)
          const panRef = React.useRef(null)
          const nodeDrag = React.useRef(null)
          const clickLock = React.useRef(0)
          React.useEffect(() => {
            const el = stageRef.current
            if (!el) return
            const onWheel = (ev) => {
              // Zoom UNIQUEMENT avec ctrl/cmd (ou pince) : la molette simple doit
              // laisser défiler la page, comme partout ailleurs dans l'app.
              if (ev.ctrlKey !== true && ev.metaKey !== true) return
              ev.preventDefault()
              const r = el.getBoundingClientRect()
              const mx = ev.clientX - r.left, my = ev.clientY - r.top
              setS((s) => {
                const k = Math.max(0.35, Math.min(2.5, s.view.k * (ev.deltaY < 0 ? 1.12 : 1 / 1.12)))
                const f = k / s.view.k
                return Object.assign({}, s, { view: { x: mx - f * (mx - s.view.x), y: my - f * (my - s.view.y), k: k } })
              })
            }
            el.addEventListener('wheel', onWheel, { passive: false })
            return () => el.removeEventListener('wheel', onWheel)
          }, [])
          const zoomBy = (f) => setS((s) => {
            const k = Math.max(0.35, Math.min(2.5, s.view.k * f))
            const g = k / s.view.k
            return Object.assign({}, s, { view: { x: 775 - g * (775 - s.view.x), y: 145 - g * (145 - s.view.y), k: k } })
          })
          const onCanvasDown = (e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            panRef.current = { sx: e.clientX, sy: e.clientY, ox: S.view.x, oy: S.view.y }
            set({ panning: 1 })
          }
          const onCanvasMove = (e) => {
            const p = panRef.current
            if (!p) return
            setS((s) => Object.assign({}, s, { view: Object.assign({}, s.view, { x: p.ox + (e.clientX - p.sx), y: p.oy + (e.clientY - p.sy) }) }))
          }
          const onCanvasUp = () => { panRef.current = null; set({ panning: 0 }) }
          const onNodeDown = (e, n) => {
            e.stopPropagation()
            e.currentTarget.setPointerCapture(e.pointerId)
            const o = ((S.npos || {})[S.run + ':' + n.id]) || { x: 0, y: 0 }
            nodeDrag.current = { id: n.id, sx: e.clientX, sy: e.clientY, moved: 0, ox: o.x, oy: o.y }
          }
          const onNodeMove = (e) => {
            const d = nodeDrag.current
            if (!d) return
            const dx = (e.clientX - d.sx) / S.view.k, dy = (e.clientY - d.sy) / S.view.k
            d.moved = Math.max(d.moved, Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy))
            const key = S.run + ':' + d.id
            setS((s) => Object.assign({}, s, { npos: Object.assign({}, s.npos, { [key]: { x: d.ox + dx, y: d.oy + dy } }) }))
          }
          const onNodeUp = () => {
            const d = nodeDrag.current
            nodeDrag.current = null
            if (d && d.moved > 3) clickLock.current = 1
          }

          // ── brosse de période (glisser les poignées) ──
          const brushRef = React.useRef(null)
          const dragRef = React.useRef(null)
          const secAt = (clientX) => {
            const el = brushRef.current
            if (!el) return 0
            const r = el.getBoundingClientRect()
            const f = (clientX - r.left) / r.width
            return Math.max(0, Math.min(M.sess, f * M.sess))
          }
          const onDown = (e) => {
            const el = brushRef.current
            if (!el) return
            el.setPointerCapture(e.pointerId)
            const s = secAt(e.clientX)
            const A = S.range[0], B = S.range[1]
            const tol = 10 / el.getBoundingClientRect().width * M.sess
            if (Math.abs(s - A) <= tol) dragRef.current = { m: 'l' }
            else if (Math.abs(s - B) <= tol) dragRef.current = { m: 'r' }
            else if (s > A && s < B) dragRef.current = { m: 'move', off: s - A, w: B - A }
            else { dragRef.current = { m: 'new', anchor: s }; set({ range: [Math.round(s), Math.round(s)] }) }
          }
          const onMove = (e) => {
            const d = dragRef.current
            if (!d) return
            const s = secAt(e.clientX)
            let A = S.range[0], B = S.range[1]
            const MIN = 15
            if (d.m === 'l') A = Math.min(s, B - MIN)
            else if (d.m === 'r') B = Math.max(s, A + MIN)
            else if (d.m === 'move') { A = Math.max(0, Math.min(M.sess - d.w, s - d.off)); B = A + d.w }
            else { A = Math.min(d.anchor, s); B = Math.max(d.anchor, s) }
            set({ range: [Math.round(A), Math.round(B)] })
          }
          const onUp = () => {
            const d = dragRef.current
            if (!d) return
            dragRef.current = null
            let A = S.range[0], B = S.range[1]
            if (B - A < 15) {
              const c = (A + B) / 2
              A = Math.max(0, Math.round(c - 30)); B = Math.min(M.sess, A + 60)
              set({ range: [A, B] })
            }
          }
          const onKey = (e) => {
            const stepN = e.shiftKey ? 60 : 10
            let A = S.range[0], B = S.range[1]
            if (e.key === 'ArrowLeft') { A = Math.max(0, A - stepN); B = Math.max(A + 15, B - stepN) }
            else if (e.key === 'ArrowRight') { B = Math.min(M.sess, B + stepN); A = Math.min(B - 15, A + stepN) }
            else return
            e.preventDefault()
            set({ range: [Math.round(A), Math.round(B)] })
          }

          if (M.empty === true) {
            return El('div', { className: 'wv2-root' },
              El('section', { className: 'wv2-panel', 'data-kb': 'wv2-empty' },
                El('h2', { className: 'wv2-h3' }, kbe('Execution journal')),
                El('p', { style: { margin: '6px 0 0', fontSize: 13, color: 'var(--wv-mut)' } },
                  M.loading === true ? kbe('Reading the journal…') : kbe('No real run for this session. The journal fills in when a workflow runs here.'))))
          }
          const legend = WV_ORDER.map((a) => El('span', { key: a, className: 'wv2-legend' },
            El('span', { className: 'wv2-swatch', style: { background: actVar(a) } }), WV_ACT[a].label))

          /* ── en-tête ── */
          // Sous-tâche : l'hôte a dit la lignée (`S.lineage`). Deux
          const subTask = S.lineage !== null && S.lineage !== undefined
          const idLine = (subTask ? kbe('Sub-task') : 'SESSION ' + M.src.meta.id)
            + (subTask && S.lineage.parentSession ? ' · ' + kbe('parent ') + String(S.lineage.parentSession).slice(0, 8) : '')
            + ' · workspace ' + M.src.meta.workspace + ' · ' + M.src.meta.date
          const head = El('header', { className: 'wv2-panel wv2-head', style: { position: 'relative' } },
            El('div', { className: 'wv2-head-r' },
              El('div', { className: 'wv2-brand' }, 'KYBERNOS'),
              El('div', { className: 'wv2-rule' }),
              El('div', { className: 'wv2-ident' },
                El('div', { className: 'wv2-idline' }, idLine),
                El('h1', { className: 'wv2-h1' }, subTask ? kbe('Sub-task journal') + ' — ' + M.src.meta.title : M.src.meta.title)),
              El('span', { className: 'wv2-lbl' }, 'Source'),
              El('select', {
                className: 'wv2-sel', value: S.srcSel || 'demo', 'aria-label': kbe('Data source'),
                onChange: (e) => set({ srcSel: e.target.value }),
              }, (S.srcs.length ? S.srcs : [{ key: '', label: kbe('no real run') }]).map((o) =>
                El('option', { key: o.key, value: o.key }, o.label))),
              // Empty real journal (UB-7): wv2Vide() carries the status « aucun run réel »; sample data
              // never poses as real runs.
              El('div', { className: 'wv2-pill' }, WV2Led('wait', true), El('span', null, M.src.meta.status)),
              El('button', { type: 'button', className: 'wv2-btn', 'aria-expanded': !!M.exp.open, onClick: () => setExp({ open: !S.exp.open }) },
                El('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' },
                  El('path', { d: 'M12 3v12M7 10l5 5 5-5M5 21h14' })), kbe('Export'))),
            El('div', { className: 'wv2-head-r' },
              El('span', { className: 'wv2-lbl' }, 'Sections'),
              M.secs.map((x) => El('button', {
                key: x.key, type: 'button', className: 'wv2-chip' + (x.on ? ' on' : ''), 'aria-pressed': !!x.on,
                onClick: () => set({ sec: Object.assign({}, S.sec, { [x.key]: !S.sec[x.key] }) }),
              }, WV2Check(x.on), x.label)),
              El('div', { className: 'wv2-rule', style: { height: 20, margin: '0 8px' } }),
              El('span', { className: 'wv2-lbl' }, kbe('Trigger')),
              M.chips.map((c) => El('button', {
                key: c.key, type: 'button', className: 'wv2-chip' + (c.on ? ' on' : ''), 'aria-pressed': !!c.on,
                onClick: () => set({ trig: c.key }),
              }, c.label))))

          /* ── dialogue d export ── */
          const expBox = M.exp.open ? El('div', { className: 'wv2-exp', role: 'dialog', 'aria-label': kbe('Export') },
            El('div', { className: 'wv2-exp-head' },
              El('span', { style: { fontSize: 15, fontWeight: 600 } }, kbe('Export the traces')),
              El('button', { type: 'button', className: 'wv2-exp-x', 'aria-label': kbe('Close'), onClick: () => setExp({ open: 0 }) },
                El('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' },
                  El('path', { d: 'M6 6l12 12M18 6L6 18' })))),
            El('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
              El('span', { className: 'wv2-lbl' }, kbe('Scope')),
              El('div', { className: 'wv2-optgrid g3' },
                M.exp.scopes.map((o) => El('button', {
                  key: o.key, type: 'button', className: 'wv2-opt' + (o.on ? ' on' : ''), 'aria-pressed': !!o.on,
                  onClick: () => setExp({ scope: o.key }),
                }, El('span', { className: 'ol' }, o.label), El('span', { className: 'os' }, o.sub))))),
            El('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
              El('span', { className: 'wv2-lbl' }, kbe('Format')),
              El('div', { className: 'wv2-optgrid g2' },
                M.exp.formats.map((o) => El('button', {
                  key: o.key, type: 'button', className: 'wv2-opt' + (o.on ? ' on' : ''), 'aria-pressed': !!o.on,
                  onClick: () => setExp({ fmt: o.key }),
                }, El('span', { className: 'ol' }, o.label), El('span', { className: 'os' }, o.sub))))),
            El('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
              M.exp.opts.map((o) => El('button', {
                key: o.key, type: 'button', className: 'wv2-check', 'aria-pressed': !!o.on,
                onClick: () => setExp({ [o.key]: !o.on }),
              }, WV2Check(o.on), o.label))),
            El('div', { className: 'wv2-code' }, M.exp.summary, El('br'), M.exp.api),
            M.exp.done ? El('div', { className: 'wv2-done' }, WV2Led('ok'), El('span', { className: 'wv2-mono', style: { wordBreak: 'break-all' } }, kbe('Ready: ') + M.exp.file)) : null,
            El('div', { style: { display: 'flex', gap: 8 } },
              El('button', {
                type: 'button', className: 'wv2-ghost', style: { flexGrow: 1 },
                onClick: () => {
                  try { if (navigator.clipboard) navigator.clipboard.writeText(M.exp.api) } catch (x) { /* pas de presse-papiers */ }
                  setExp({ copied: 1 })
                },
              }, M.exp.copyLabel),
              El('button', { type: 'button', className: 'wv2-btn', style: { flexGrow: 1 }, onClick: () => setS((s) => Object.assign({}, s, { exp: Object.assign({}, s.exp, { done: 1 }) })) }, kbe('Generate the export')))) : null

          /* ── période : brosse + KPI ── */
          const periode = El('section', { className: 'wv2-panel' },
            El('div', { className: 'wv2-head-r' },
              El('span', { className: 'wv2-lbl' }, kbe('Period')),
              El('span', { className: 'wv2-rng' }, M.rng.label),
              El('span', { className: 'wv2-hint' }, M.rng.scope),
              El('div', { className: 'wv2-grow' }),
              M.presets.map((p) => El('button', {
                key: p.label, type: 'button', className: 'wv2-chip' + (p.on ? ' on' : ''), 'aria-pressed': !!p.on,
                onClick: () => set({ range: p.range.slice() }),
              }, p.label))),
            El('div', {
              className: 'wv2-brush', ref: brushRef, role: 'slider', tabIndex: 0,
              'aria-label': kbe('Analyzed period — drag to select'), 'aria-valuetext': M.rng.label,
              onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp, onKeyDown: onKey,
            },
              El('div', { className: 'wv2-ov-lanes' },
                M.ovLanes.map((segs, i) => El('div', { key: i, className: 'wv2-ov-lane' },
                  segs.map((g, j) => El('div', { key: j, className: 'wv2-ov-seg', style: Object.assign({ left: g.left, width: g.width }, wvSegStyle(g)) }))))),
              El('div', { className: 'wv2-ov-mask', style: { left: 0, width: M.ovA } }),
              El('div', { className: 'wv2-ov-mask', style: { right: 0, width: M.ovRest } }),
              El('div', { className: 'wv2-ov-sel', style: { left: M.ovA, width: M.ovW } }),
              El('div', { className: 'wv2-ov-h', style: { left: M.ovA } }, El('i')),
              El('div', { className: 'wv2-ov-h', style: { left: 'calc(' + (100 - parseFloat(M.ovRest)) + '% - 3px)' } }, El('i')),
              El('div', { className: 'wv2-ov-now', style: { left: M.ovNow } })),
            El('div', { className: 'wv2-ticks', style: { marginTop: -6 } },
              M.ovTicks.map((t) => El('span', { key: t }, t))),
            El('div', { className: 'wv2-kpis' },
              M.kpis.map((k) => El('div', { key: k.k, className: 'wv2-kpi' },
                El('div', { className: 'k' }, k.k),
                El('div', { className: 'v', style: { color: k.tone === 'accent' ? 'var(--wv-accent)' : k.tone === 'warn' ? 'var(--wv-warn)' : k.tone === 'err' ? 'var(--wv-err)' : 'var(--wv-ink)' } }, k.v),
                El('div', { className: 's' }, k.sub)))))

          /* ── chronologie ── */
          const chrono = S.sec.tl ? El('section', { className: 'wv2-panel' },
            El('div', { className: 'wv2-tl-head' },
              El('h2', { className: 'wv2-h2' }, kbe('Timeline')),
              El('span', { className: 'wv2-hint' }, kbe('click a row to open the execution')),
              El('div', { className: 'wv2-grow' }), legend),
            El('div', { className: 'wv2-tl-ticks' },
              El('span', { style: { width: 300, flexShrink: 0 } }),
              El('div', { className: 'wv2-ticks' }, M.tl.ticks.map((t) => El('span', { key: t }, t)))),
            M.tl.lanes.map((l) => El('button', {
              key: l.idx, type: 'button', className: 'wv2-row' + (l.on ? ' on' : ''), onClick: () => pickRun(l.idx),
            },
              El('div', { className: 'wv2-row-id' },
                WV2Led(l.tone, l.pulse),
                El('span', { className: 'id' }, l.id),
                El('span', { className: 'ti' }, l.title),
                El('span', { className: 'tr' }, l.trig)),
              El('div', { className: 'wv2-track' },
                l.showMark ? El('span', { className: 'wv2-mark', style: { left: l.markLeft } }) : null,
                l.segs.map((g, j) => El('div', { key: j, className: 'wv2-seg' + (g.pending ? ' wv2-soft' : ''), style: Object.assign({ left: g.left, width: g.width }, wvSegStyle(g)) })),
                El('span', { className: 'lb', style: { left: l.labelLeft, transform: l.labelTf } }, l.label),
                M.tl.showNow ? El('div', { className: 'wv2-ov-now', style: { top: -4, bottom: -4, left: M.tl.now } }) : null))),
            M.tl.hidden > 0 ? El('div', { style: { display: 'flex', alignItems: 'center', gap: 10, paddingLeft: 10 } },
              El('span', { style: { fontSize: 12, color: 'var(--wv-mut)' } }, M.tl.hidden + (M.tl.hidden > 1 ? kbe(' executions outside the period') : kbe(' execution outside the period'))),
              El('button', { type: 'button', className: 'wv2-ghost', style: { height: 26, padding: '0 10px', fontSize: 12 }, onClick: () => set({ range: [0, M.sess] }) }, kbe('Expand to the whole session'))) : null) : null

          /* ── exécution : en-tête + graphe ── */
          const runBar = El('div', { className: 'wv2-runbar' },
            El('div', { style: { display: 'flex', flexDirection: 'column', gap: 3, minWidth: 240 } },
              El('div', { className: 'wv2-hint' }, M.run.id + ' · ' + M.run.source),
              El('div', { className: 'wv2-mono rt' }, M.run.trig + ' · ' + M.run.by),
              El('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
                El('span', { className: 'rti' }, M.run.title),
                El('span', { className: 'wv2-tag' }, WV2Led(M.run.tone, M.run.pulse), '\u00a0' + M.run.stLabel))),
            M.run.hasParent ? El('button', { type: 'button', className: 'wv2-ghost', style: { height: 30 }, onClick: () => pickRun(M.src.runs[M.run.idx].parent) }, '↑ parent ' + M.src.runs[M.src.runs[M.run.idx].parent].id) : null,
            El('div', { className: 'wv2-grow' }),
            M.run.stats.map((s) => El('div', { key: s.k, className: 'wv2-stat' },
              El('span', { className: 'k' }, s.k), El('span', { className: 'v' }, s.v))))

          const graphe = S.sec.graph ? El('section', { className: 'wv2-panel' },
            El('div', { className: 'wv2-tl-head' },
              El('h2', { className: 'wv2-h2' }, kbe('Graph')),
              El('span', { className: 'wv2-lbl' }, 'Style'),
              [['carte', 'Carte'], ['flow', 'Flow'], ['log', 'Journal']].map((sty) => El('button', {
                key: sty[0], type: 'button', className: 'wv2-chip' + (S.nstyle === sty[0] ? ' on' : ''), 'aria-pressed': S.nstyle === sty[0],
                onClick: () => set({ nstyle: sty[0] }),
              }, sty[1])),
              El('span', { className: 'wv2-hint' }, kbe('draggable nodes · wheel to zoom')),
              El('div', { className: 'wv2-grow' }),
              El('div', { className: 'wv2-vcontrols' },
                El('span', { className: 'wv2-hint', style: { marginRight: 6 } }, kbe('ctrl+wheel: zoom')),
                El('button', { type: 'button', className: 'wv2-vbtn', 'aria-label': kbe('Zoom out'), onClick: () => zoomBy(1 / 1.2) }, '−'),
                El('span', { className: 'wv2-vpct' }, Math.round(S.view.k * 100) + ' %'),
                El('button', { type: 'button', className: 'wv2-vbtn', 'aria-label': kbe('Zoom in'), onClick: () => zoomBy(1.2) }, '+'),
                El('button', { type: 'button', className: 'wv2-ghost', style: { height: 26, padding: '0 10px', fontSize: 12 }, onClick: () => set({ view: { x: 0, y: 0, k: 1 }, npos: {} }) }, kbe('Recenter')))),
            runBar,
            El('div', {
              className: 'wv2-canvas' + (S.panning ? ' panning' : ''), ref: stageRef,
              onPointerDown: onCanvasDown, onPointerMove: onCanvasMove, onPointerUp: onCanvasUp, onPointerCancel: onCanvasUp,
            },
              El('div', { className: 'wv2-grid' }),
              El('div', {
                className: 'wv2-stage wv2-plot',
                style: { transform: 'translate(' + S.view.x + 'px,' + S.view.y + 'px) scale(' + S.view.k + ')' },
              },
                El('svg', { width: 1350, height: 290, style: { position: 'absolute', inset: 0 } },
                  M.gedges.map((e, i) => El('g', { key: i },
                    El('path', {
                      className: 'wv2-edge ' + e.cls + (e.flow ? ' wv2-flow' : ''), d: e.d,
                      style: { strokeWidth: e.width, strokeDasharray: e.dash === 'none' ? undefined : e.dash },
                    }),
                    e.label ? El('text', { x: e.lx, y: e.ly, className: 'wv2-elabel', textAnchor: 'middle', style: { fill: wvEdgeInk(e.lc) } }, e.label) : null))),
                M.gnodes.map((n) => El('button', {
                  key: n.id, type: 'button',
                  className: 'wv2-node st-' + S.nstyle + (n.on ? ' on' : '') + (n.idle ? ' idle' : ''),
                  style: { left: n.x + 'px', top: n.y + 'px', '--wv-nc': actVar(n.act) },
                  onPointerDown: (e) => onNodeDown(e, n), onPointerMove: onNodeMove, onPointerUp: onNodeUp, onPointerCancel: onNodeUp,
                  onClick: () => {
                    if (clickLock.current) { clickLock.current = 0; return }
                    if (n.parent && M.src.runs[M.run.idx].parent !== undefined) { pickRun(M.src.runs[M.run.idx].parent); return }
                    if (n.kind === 'end') { pickStep(M.src.runs[M.run.idx].steps.length - 1); return }
                    if (!n.steps.length) return
                    let pickIdx = n.steps[n.steps.length - 1]
                    n.steps.forEach((i2) => { const q = M.src.runs[M.run.idx].steps[i2].st; if (q === 'pending' || q === 'error') pickIdx = i2 })
                    pickStep(pickIdx)
                  },
                },
                  n.hasIn ? El('span', { className: 'wv2-port in' }) : null,
                  n.hasOut ? El('span', { className: 'wv2-port out' }) : null,
                  n.letter ? El('span', { className: 'wv2-letter', style: { background: actVar(n.act) } }, n.letter) : null,
                  El('span', { className: 'nt' }, n.title),
                  El('span', { className: 'ns' }, n.sub),
                  El('span', { className: 'nm' }, n.metrics),
                  El('span', { className: 'wv2-badge wv2-tone-' + n.tone + (n.badgePulse ? ' wv2-soft' : '') }, n.badge)))))) : null

          /* ── cascade + détail ── */
          const cascade = S.sec.cascade ? El('section', { className: 'wv2-panel wv2-cas' },
            El('div', { className: 'wv2-tl-head' },
              El('h2', { className: 'wv2-h2' }, 'Cascade'),
              El('span', { className: 'wv2-hint' }, kbe('blue band = selected period'))),
            El('div', { className: 'wv2-cas-head' },
              El('span', { style: { width: 22 } }, '#'),
              El('span', { style: { width: 250 } }, kbe('Step · actor · model')),
              El('div', { className: 'wv2-ticks' }, M.casTicks.map((t) => El('span', { key: t }, t))),
              El('span', { style: { width: 92, textAlign: 'right' } }, kbe('Duration')),
              El('span', { style: { width: 82, textAlign: 'right' } }, kbe('Cost')),
              El('span', { style: { width: 10 } })),
            M.steps.map((s) => El('button', {
              key: s.num, type: 'button', className: 'wv2-crow' + (s.on ? ' on' : ''), onClick: () => pickStep(Number(s.num) - 1),
            },
              El('span', { className: 'wv2-cnum' }, s.num),
              El('div', { className: 'wv2-cname' },
                El('div', { className: 'n' }, El('span', { className: 'wv2-swatch', style: { background: actVar(s.act) } }), s.name),
                El('span', { className: 'w' }, s.whoModel)),
              El('div', { className: 'wv2-ctrack' },
                M.band.on ? El('div', { className: 'wv2-band', style: { left: M.band.left, width: M.band.width } }) : null,
                El('div', { className: 'wv2-cbar' + (s.barKind === 'pending' ? ' pending' : ''), style: Object.assign({ left: s.left, width: s.width }, wvBarStyle(s)) })),
              El('span', { className: 'wv2-mono', style: { width: 92, textAlign: 'right', fontSize: 12, whiteSpace: 'nowrap' } }, s.dur),
              El('span', { className: 'wv2-mono', style: { width: 82, textAlign: 'right', fontSize: 12, whiteSpace: 'nowrap', color: s.costDim ? 'var(--wv-faint)' : 'var(--wv-ink)' } }, s.costStr),
              WV2Led(WV_ST[s.st].tone, WV_ST[s.st].pulse)))) : null

          const sel = M.sel
          const detail = S.sec.detail ? El('aside', { className: 'wv2-aside', style: { width: S.sec.cascade ? 380 : '100%' } },
            El('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
              El('div', { className: 'wv2-mono', style: { fontSize: 11, letterSpacing: '.8px', color: actVar(sel.act) } },
                M.run.id + kbe(' · Step ') + sel.num + ' · ' + WV_ACT[sel.act].label),
              El('h2', { style: { margin: 0, fontSize: 18, fontWeight: 600 } }, sel.name),
              El('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                WV2Led(sel.tone, sel.pulse),
                El('span', { style: { fontSize: 12, color: sel.tone === 'ok' ? 'var(--wv-ok)' : sel.tone === 'err' ? 'var(--wv-err)' : sel.tone === 'wait' ? 'var(--wv-warn)' : 'var(--wv-idle)' } }, sel.stLabel))),
            El('div', { className: 'wv2-kv' },
              sel.kv.map((kv) => El('div', { key: kv.k, className: 'r' },
                El('span', { className: 'k' }, kv.k), El('span', { className: 'v' }, kv.v)))),
            El('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
              El('span', { className: 'wv2-lbl' }, kbe('Input')), El('div', { className: 'wv2-io' }, sel.input),
              El('span', { className: 'wv2-lbl' }, kbe('Output')), El('div', { className: 'wv2-io' }, sel.output)),
            sel.hasNote ? El('div', { className: 'wv2-note wv2-tone-' + sel.noteTone },
              WV2Led(sel.noteTone), El('span', null, sel.note)) : null,
            sel.isGate ? El('div', { className: 'wv2-gate' },
              El('div', { className: 'gt' }, kbe('Human decision required')),
              El('div', { className: 'gs' }, kbe('Assigned to Sarah M. · due 01:14 · 2 backup approvers')),
              El('div', { style: { display: 'flex', gap: 8 } },
                El('button', { type: 'button', className: 'wv2-approve', onClick: () => set({ decision: 'ok' }) }, kbe('Approve')),
                El('button', { type: 'button', className: 'wv2-reject', onClick: () => set({ decision: 'ko' }) }, kbe('Reject')))) : null,
            sel.decided ? El('div', { className: 'wv2-decision wv2-tone-' + sel.decisionTone }, sel.decisionText) : null,
            sel.hasChild ? El('button', {
              type: 'button', className: 'wv2-ghost',
              onClick: () => pickRun(M.src.runs[M.run.idx].steps[Number(sel.num) - 1].child),
            }, kbe('Open the sub-workflow ') + M.src.runs[M.src.runs[M.run.idx].steps[Number(sel.num) - 1].child].id + ' →') : null) : null

          const lower = (S.sec.cascade || S.sec.detail) ? El('div', { className: 'wv2-row2' }, cascade, detail) : null

          /* ── analyse ── */
          const analyse = S.sec.analyse ? El('section', { className: 'wv2-an' },
            El('div', { className: 'wv2-panel' },
              El('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
                El('h3', { className: 'wv2-h3' }, kbe('Cost per model')),
                El('span', { className: 'wv2-mono', style: { fontSize: 11, color: 'var(--wv-brand)' } }, M.rng.short)),
              M.models.length ? M.models.map((m) => El('div', { key: m.name, className: 'wv2-mrow' },
                El('span', { className: 'mn' }, m.name),
                El('span', { className: 'mc' }, m.calls),
                El('div', { className: 'wv2-mbar' }, El('i', { style: { width: m.pct } })),
                El('span', { className: 'mv' }, m.cost))) : El('span', { style: { fontSize: 12, color: 'var(--wv-mut)' } }, kbe('No LLM calls over the period.'))),
            El('div', { className: 'wv2-panel', style: { gap: 12 } },
              El('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
                El('h3', { className: 'wv2-h3' }, kbe('Time by actor type')),
                El('span', { className: 'wv2-hint' }, M.humanWait)),
              El('div', { className: 'wv2-actbar' },
                M.actorTime.map((a) => El('div', { key: a.act, style: { flexBasis: 0, flexGrow: Math.max(Number(a.grow), 0), background: actVar(a.act) } }))),
              El('div', { className: 'wv2-actgrid' },
                M.actorTime.map((a) => El('div', { key: a.act, className: 'r' },
                  El('span', { className: 'wv2-swatch', style: { background: actVar(a.act), width: 10, height: 10 } }),
                  El('span', { className: 'l' }, a.label),
                  El('span', { className: 't' }, a.time),
                  El('span', { className: 'p' }, a.pct))))),
            El('div', { className: 'wv2-panel' },
              El('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
                El('h3', { className: 'wv2-h3' }, kbe('Connectors')),
                El('span', { className: 'wv2-hint' }, kbe('calls · avg. latency'))),
              M.connectors.length ? M.connectors.map((c) => El('div', { key: c.name, className: 'wv2-conn' },
                El('span', { className: 'cn' }, c.name),
                El('span', { className: 'cc' }, c.calls),
                El('span', { className: 'cl' }, c.lat),
                WV2Led(c.tone),
                El('span', { className: 'cs', style: { color: c.tone === 'ok' ? 'var(--wv-ok)' : c.tone === 'err' ? 'var(--wv-err)' : 'var(--wv-mut)' } }, c.status))) : El('span', { style: { fontSize: 12, color: 'var(--wv-mut)' } }, kbe('No connector calls over the period.')))) : null

          return El('div', { className: 'wv2-root' }, head, expBox, periode, chrono, graphe, lower, analyse)
        }

        /* ═══ Story and Flow: the first views of the Journal (GET /kybernos/journal)
           One vertical story of the chat: what the person asked, which crews ran, which connectors were called, what was asked of a person and what they
           answered, what was delivered, which models ran and what they cost. The old sections (Timeline, Graph, Cascade, Step detail, Analysis) stay one
           click away under « Advanced ». Nothing here is invented: a field the chat's log does not carry (the approver's name and computer today) is left
           out, never faked. The model below is pure (no React, no DOM): test-journal-story-view.mjs plays it as it is. */
        // KB-STORY-VIEW-BEGIN
        const WVS_INK = ['var(--wv-act-orch)', 'var(--wv-act-doer)', 'var(--wv-act-checker)', 'var(--wv-act-connector)', 'var(--wv-brand)', 'var(--wv-act-human)']
        const WVS_MAX_NODES = 30
        const wvsNum = (v) => (typeof v === 'number' && Number.isFinite(v) === true ? v : null)
        const wvsDur = (ms) => {
          const n = wvsNum(ms)
          if (n === null || n < 0) return '—'
          if (n < 1000) return Math.round(n) + ' ms'
          const s = n / 1000
          if (s < 10) return kbFmtNum(s, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' s'
          if (s < 60) return Math.round(s) + ' s'
          const m = Math.floor(s / 60)
          if (m < 10) return m + ' min ' + String(Math.round(s % 60)).padStart(2, '0') + ' s'
          if (m < 60) return m + ' min'
          const h = Math.floor(m / 60)
          if (h < 48) return h + ' h ' + String(m % 60).padStart(2, '0') + ' min'
          return Math.round(h / 24) + ' d'
        }
        const wvsTime = (ms) => {
          const n = wvsNum(ms)
          if (n === null) return ''
          const d = new Date(n)
          return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
        }
        const wvsDayKey = (ms) => {
          const n = wvsNum(ms)
          if (n === null) return ''
          const d = new Date(n)
          return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate()
        }
        const wvsDay = (ms) => { try { return new Date(ms).toLocaleDateString(kbLocaleTag(), { weekday: 'short', day: 'numeric', month: 'short' }) } catch (e) { return wvsDayKey(ms) } }
        /** An error the person still has to care about: a connector call that failed and was never repeated with success, a crew that failed. */
        const wvsIsErr = (m) => (m.kind === 'connector' && m.status === 'error' && m.recovered !== true) || (m.kind === 'worker' && m.status === 'error') || (m.kind === 'crew' && m.status === 'failed') || (m.kind === 'handover' && m.outcome === 'error')
        /** The crew whose window holds a moment (the earliest to have started): « during », never « by », since a crew's own tool calls live in its own logs. */
        const wvsCrewAt = (crews, at) => {
          const t = wvsNum(at)
          if (t === null) return null
          for (let i = 0; i < crews.length; i += 1) {
            const c = crews[i]
            if (wvsNum(c.startedAt) !== null && t >= c.startedAt && (wvsNum(c.endedAt) === null || t <= c.endedAt)) return i
          }
          return null
        }
        const wvsPass = (m, f) => {
          if (f === 'all') return true
          if (f === 'needs') return m.kind === 'handover' && m.outcome === 'waiting'
          if (f === 'errors') return wvsIsErr(m) || (m.kind === 'connector' && m.status === 'error')
          if (f === 'handovers') return m.kind === 'handover'
          if (f === 'connectors') return m.kind === 'connector'
          if (f === 'workers') return m.kind === 'worker'
          if (f === 'skills') return m.kind === 'skill'
          if (f === 'memory') return m.kind === 'memory'
          if (f === 'outputs') return m.kind === 'output'
          if (f === 'models') return m.kind === 'model'
          return true
        }
        const wvsCounts = (moments) => {
          const c = { all: moments.length, needs: 0, errors: 0, handovers: 0, connectors: 0, workers: 0, skills: 0, memory: 0, outputs: 0, models: 0 }
          for (let i = 0; i < moments.length; i += 1) {
            const m = moments[i]
            if (wvsPass(m, 'needs')) c.needs += 1
            if (wvsPass(m, 'errors')) c.errors += 1
            if (m.kind === 'handover') c.handovers += 1
            else if (m.kind === 'connector') c.connectors += 1
            else if (m.kind === 'worker') c.workers += 1
            else if (m.kind === 'skill') c.skills += 1
            else if (m.kind === 'memory') c.memory += 1
            else if (m.kind === 'output') c.outputs += 1
            else if (m.kind === 'model') c.models += 1
          }
          return c
        }
        /** The rows of the story: the filter and the crew window applied, runs of automation ticks folded into one row, a divider where the day changes. */
        // The story is read a page at a time: 10, 25, 50 or 100 moments (the reader's choice, kept in this browser), 25 to begin with.
        const WVS_SIZES = [10, 25, 50, 100]
        const wvsSizeNow = () => { try { const n = Number(localStorage.getItem('kybernos.journal-page-size')); if (WVS_SIZES.indexOf(n) >= 0) return n } catch (e) { /* storage blocked: the default */ } return 25 }
        // One page of the feed: its moments (a collapsed run of automation ticks is one), the day headers put back for this page, and the numbers the pager shows.
        const wvsPage = (rows, page, size) => {
          const items = rows.filter((r) => r.kind !== 'day')
          const pages = Math.max(1, Math.ceil(items.length / size))
          const at = Math.min(Math.max(1, page), pages)
          const out = []
          let day = ''
          items.slice((at - 1) * size, at * size).forEach((r) => {
            const k = wvsDayKey(r.at)
            if (k !== '' && k !== day) { out.push({ kind: 'day', id: 'd' + r.id, at: r.at }); day = k }
            out.push(r)
          })
          return { rows: out, page: at, pages: pages, total: items.length, from: items.length === 0 ? 0 : (at - 1) * size + 1, to: Math.min(at * size, items.length) }
        }
        const wvsFeed = (story, filter, crewId) => {
          const crews = Array.isArray(story.crews) ? story.crews : []
          const win = crewId === 'all' ? null : crews.filter((c) => c.id === crewId)[0] || null
          const list = story.moments.filter((m) => {
            if (wvsPass(m, filter) === false) return false
            if (win === null) return true
            if (m.kind === 'crew') return m.crewId === crewId
            const at = wvsNum(m.at)
            return at !== null && wvsNum(win.startedAt) !== null && at >= win.startedAt && (wvsNum(win.endedAt) === null || at <= win.endedAt)
          }).slice().reverse()
          const rows = []
          let day = ''
          const add = (r) => {
            const k = wvsDayKey(r.at)
            if (k !== '' && k !== day) { rows.push({ kind: 'day', id: 'd' + rows.length, at: r.at }); day = k }
            rows.push(r)
          }
          for (let i = 0; i < list.length; i += 1) {
            const m = list[i]
            if (m.kind === 'message' && m.automation === true) {
              let j = i
              while (j + 1 < list.length && list[j + 1].kind === 'message' && list[j + 1].automation === true) j += 1
              if (j - i + 1 >= 3) { add({ kind: 'ticks', id: 't' + m.id, n: j - i + 1, at: m.at, endAt: list[j].at, text: m.text }); i = j; continue }
            }
            add(m)
          }
          return rows
        }
        /** The nodes of the flow: the key moments in order, consecutive calls of one connector (or one skill, one memory operation) merged into one node. */
        const wvsGraph = (story) => {
          const nodes = []
          const first = story.moments.filter((m) => m.kind === 'message')[0] || null
          const auto = story.trigger !== null && story.trigger !== undefined && story.trigger.kind === 'automation'
          nodes.push({ id: 'n0', kind: 'trigger', auto: auto, refs: first !== null ? [first.id] : [], count: 1, at: first !== null ? first.at : story.chat.startedAt, endAt: null, durMs: 0, errors: 0, open: 0, status: 'ok', ckey: null, m: first })
          const KEY = { crew: 1, connector: 1, worker: 1, handover: 1, output: 1, skill: 1, memory: 1 }
          let prev = null
          let dropped = 0
          for (let i = 0; i < story.moments.length; i += 1) {
            const m = story.moments[i]
            if (KEY[m.kind] !== 1) continue
            const ck = m.kind === 'connector' ? 'c:' + m.connector.id : ((m.kind === 'skill' || m.kind === 'memory') ? m.kind + ':' + m.op : null)
            const bad = m.kind === 'connector' && m.status === 'error'
            const live = wvsIsErr(m)
            if (prev !== null && ck !== null && prev.ckey === ck) {
              prev.count += 1
              prev.refs.push(m.id)
              prev.durMs += wvsNum(m.durMs) || 0
              prev.endAt = wvsNum(m.endAt) !== null ? m.endAt : m.at
              if (bad) prev.errors += 1
              if (live) prev.open += 1
              prev.status = prev.open > 0 ? 'err' : 'ok'
              continue
            }
            if (nodes.length >= WVS_MAX_NODES) { dropped += 1; continue }
            const wait = (m.kind === 'handover' && m.outcome === 'waiting') || ((m.kind === 'crew' || m.kind === 'worker') && m.status === 'running')
            prev = { id: 'n' + nodes.length, kind: m.kind, auto: false, refs: [m.id], count: 1, at: m.at, endAt: wvsNum(m.endAt) !== null ? m.endAt : m.at, durMs: wvsNum(m.durMs) || 0, errors: bad ? 1 : 0, open: live ? 1 : 0, status: live ? 'err' : (wait ? 'wait' : 'ok'), ckey: ck, m: m }
            nodes.push(prev)
          }
          return { nodes: nodes, dropped: dropped }
        }
        /** The cumulative cost (or tokens when nothing is priced) as one line and its area, in a w x h box; x is the call number, not the clock (a chat left alone for a day would be flat). */
        const wvsArea = (series, w, h) => {
          const pts = Array.isArray(series) ? series : []
          // A model that is free prices every call at €0: that is no curve, so the tokens are drawn instead.
          const priced = pts.some((p) => wvsNum(p.costEur) !== null && p.costEur > 0)
          const vals = pts.map((p) => (priced ? wvsNum(p.costEur) : wvsNum(p.tokens)))
          const max = Math.max.apply(null, vals.map((v) => (v === null ? 0 : v)).concat([0]))
          if (pts.length < 2 || max <= 0) return { ok: false, priced: priced, max: max, line: '', area: '', last: null }
          const xy = vals.map((v, i) => [(i / (pts.length - 1)) * w, h - 4 - ((v === null ? 0 : v) / max) * (h - 12)])
          let line = 'M' + xy[0][0].toFixed(1) + ' ' + xy[0][1].toFixed(1)
          for (let i = 1; i < xy.length; i += 1) {
            const mx = (xy[i - 1][0] + xy[i][0]) / 2
            line += ' C' + mx.toFixed(1) + ' ' + xy[i - 1][1].toFixed(1) + ' ' + mx.toFixed(1) + ' ' + xy[i][1].toFixed(1) + ' ' + xy[i][0].toFixed(1) + ' ' + xy[i][1].toFixed(1)
          }
          return { ok: true, priced: priced, max: max, line: line, area: line + ' L' + w + ' ' + h + ' L0 ' + h + ' Z', last: xy[xy.length - 1] }
        }
        /** The share of the active time spent waiting for people, running crews, or on the chat itself (the parts may overlap in the log: they are scaled to fit). */
        const wvsSplit = (stats) => {
          const active = wvsNum(stats.activeMs) || 0
          let wait = Math.min(active, wvsNum(stats.waitingMs) || 0)
          let crew = Math.min(active, wvsNum(stats.crewMs) || 0)
          let worker = Math.min(active, wvsNum(stats.workerMs) || 0)
          const sum = wait + crew + worker
          if (sum > active && sum > 0) { const f = active / sum; wait *= f; crew *= f; worker *= f }
          const parts = [{ key: 'crew', ms: crew }, { key: 'wait', ms: wait }]
          if (worker > 0) parts.push({ key: 'worker', ms: worker })
          parts.push({ key: 'chat', ms: Math.max(0, active - wait - crew - worker) })
          return { total: active, parts: parts }
        }
        const wvsHost = (u) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch (e) { return null } }
        // KB-STORY-VIEW-END

        const WVS_ICON = { message: 'messageSquare', reply: 'sparkles', crew: 'users', worker: 'cpu', skill: 'star', memory: 'layers', handover: 'idBadge', output: 'file', model: 'cpu', goal: 'target', work: 'terminal', automation: 'clock', connector: 'plug', trigger: 'messageSquare', ticks: 'clock' }
        const wvsName = (s) => (typeof s === 'string' && s.length > 0 ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '')
        /** The logo of an app from the connectors catalogue (the same one the Connections page shows); its initial in a round tile when the catalogue has none. */
        const wvsConnTile = (conn, logos, cls) => {
          const svg = conn !== null && conn !== undefined && logos !== null && logos !== undefined ? logos[kbTplSlug(conn.name)] : undefined
          if (typeof svg === 'string') return El('span', { className: 'wvs-tile logo' + (cls || ''), title: wvsName(conn.name), dangerouslySetInnerHTML: { __html: svg } })
          return El('span', { className: 'wvs-tile' + (cls || ''), title: conn !== null && conn !== undefined ? wvsName(conn.name) : '' }, El('b', null, conn !== null && conn !== undefined ? String(conn.name).charAt(0).toUpperCase() : '?'))
        }
        const wvsTile = (m, logos, cls) => {
          if (m.kind === 'connector' && m.connector) return wvsConnTile(m.connector, logos, cls)
          return El('span', { className: 'wvs-tile k-' + m.kind + (cls || '') }, Icon(WVS_ICON[m.kind] || 'zap', 16))
        }
        const wvsOutcome = (o) => ({ waiting: [kbe('Needs you'), 'wait'], answered: [kbe('Answered'), 'ok'], allowed: [kbe('Allowed'), 'ok'], denied: [kbe('Declined'), 'err'], error: [kbe('Failed'), 'err'] }[o] || [kbe('Answered'), 'ok'])
        const wvsClip = (s, n) => (typeof s === 'string' && s.length > n ? s.slice(0, n).trimEnd() + '…' : (s || ''))
        // The thinking mode beside the model (owner, 2026-12-10): « Thinking High », « Thinking off ».
        const wvsEffort = (e) => {
          if (typeof e !== 'string' || e === '') return ''
          if (e === 'off' || e === 'none') return kbe('Thinking off', 'Réflexion désactivée')
          const lv = { minimal: ['Minimal', 'Minimale'], low: ['Low', 'Faible'], medium: ['Medium', 'Moyenne'], high: ['High', 'Élevée'], xhigh: ['Extra high', 'Très élevée'], max: ['Max', 'Max'], ultra: ['Ultra', 'Ultra'] }[e]
          return kbe('Thinking', 'Réflexion') + ' ' + (lv ? kbe(lv[0], lv[1]) : e)
        }
        const wvsModelName = (m) => (m && m.model ? String(m.model) + (wvsEffort(m.effort) !== '' ? ' · ' + wvsEffort(m.effort) : '') : '')
        const wvsCrewName = (c) => (c && c.name ? c.name : kbe('Crew'))
        /** What a row says: who, what, and a quiet second line. The facts are the log's; only the wording is ours. */
        const wvsWords = (m, story) => {
          if (m.kind === 'message') return { actor: m.automation === true ? kbe('Automation') : kbe('You'), text: m.text, sub: '' }
          if (m.kind === 'ticks') return { actor: kbe('Automation'), text: kbe('Executions') + ' · ' + m.n, sub: wvsTime(m.at) + ' – ' + wvsTime(m.endAt) }
          if (m.kind === 'reply') return { actor: kbe('Reply'), text: m.text, sub: wvsModelName(m) }
          if (m.kind === 'crew') {
            const c = story.crews.filter((x) => x.id === m.crewId)[0] || null
            const st = m.status === 'running' ? kbe('is running') : (m.status === 'failed' ? kbe('failed') : kbe('finished'))
            const mem = c !== null ? c.members.length : 0
            return { actor: wvsCrewName(c), text: st, sub: kbe('Members') + ' · ' + mem + (c !== null && c.members[0] && c.members[0].model ? ' · ' + c.members[0].model : '') }
          }
          if (m.kind === 'connector') return { actor: wvsName(m.connector.name), text: m.status === 'error' ? kbe('call failed') + ' · ' + m.connector.action : m.connector.action, sub: m.status === 'error' && m.recovered === true ? kbe('Recovered on a later call') : '' }
          if (m.kind === 'worker') {
            const wk = m.worker || {}
            const meta = [wk.model, wk.reason, wk.cacheHitPct !== null && wk.cacheHitPct !== undefined ? kbe('Cache') + ' ' + wk.cacheHitPct + '%' : null].filter(Boolean).join(' · ')
            return { actor: wk.name || wk.instanceId || wk.id || kbe('Worker'), text: m.subject || (m.status === 'error' ? kbe('Failed') : kbe('Delegated task')), sub: meta }
          }
          if (m.kind === 'skill') return { actor: kbe('Skill'), text: m.subject || m.op || '', sub: '' }
          if (m.kind === 'memory') return { actor: kbe('Memory'), text: m.op === 'write' ? kbe('saved a note') : kbe('looked something up'), sub: wvsClip(m.subject, 140) }
          if (m.kind === 'handover') return { actor: m.source === 'permission' ? kbe('Permission asked') : kbe('Question asked'), text: m.text || m.tool || '', sub: '' }
          if (m.kind === 'output') return { actor: kbe('Delivered'), text: m.files.map((f) => f.name).join(', '), sub: '' }
          if (m.kind === 'model') return { actor: kbe('Model'), text: (m.initial === true ? kbe('starts on') : kbe('switched to')) + ' ' + wvsModelName(m), sub: m.provider || '' }
          if (m.kind === 'goal') return { actor: kbe('Objective'), text: m.text || '', sub: m.op || '' }
          if (m.kind === 'work') return { actor: kbe('Actions'), text: String(m.total), sub: '' }
          if (m.kind === 'automation') return { actor: kbe('Scheduling'), text: m.subject || m.tool || '', sub: '' }
          return { actor: '', text: m.kind, sub: '' }
        }
        const WVS_WORK = [['command', 'terminal', kbe('Commands')], ['edit', 'pencil', kbe('Files edited')], ['read', 'eye', kbe('Files read')], ['web', 'globe', kbe('Web lookups')], ['crew', 'users', kbe('Teammates and sub-agents')], ['other', 'wrench', kbe('Other actions')]]

        function WVSMore(props) {
          // Long texts show five lines, then « Show more »: the whole text is one press away, never in the way.
          const txt = typeof props.text === 'string' ? props.text : ''
          const open = props.ui.more[props.k] === true
          return El('div', { className: 'wvs-io' },
            El('div', { className: 'wvs-iol' }, props.label),
            El('pre', { className: 'wvs-pre' + (open ? ' open' : '') }, txt),
            txt.length > 220 || txt.split('\n').length > 5
              ? El('button', { type: 'button', className: 'wvs-link', 'aria-expanded': open, onClick: () => props.set({ more: Object.assign({}, props.ui.more, { [props.k]: !open }) }) }, open ? kbe('Show less') : kbe('Show more'))
              : null)
        }

        function WVSDetail(props) {
          const m = props.m
          const st = props.story
          const W = wvsWords(m, st)
          const bad = wvsIsErr(m) || (m.kind === 'connector' && m.status === 'error')
          const facts = []
          if (wvsNum(m.at) !== null) facts.push([kbe('Start'), wvsTime(m.at) + (m.at ? ' · ' + wvsDay(m.at) : '')])
          if (wvsNum(m.durMs) !== null) facts.push([kbe('Duration'), wvsDur(m.durMs)])
          if (m.kind === 'handover' && wvsNum(m.waitMs) !== null) facts.push([kbe('Waited'), wvsDur(m.waitMs)])
          if (m.tool) facts.push([kbe('Tool'), m.tool])
          if (m.kind === 'connector') facts.push([kbe('Connector'), wvsName(m.connector.name) + (m.connector.via === 'mcp' ? ' · MCP' : '')])
          if (m.kind === 'worker' && m.worker) {
            facts.push([kbe('Worker'), m.worker.name || m.worker.instanceId || m.worker.id])
            if (m.worker.model) facts.push([kbe('Model'), m.worker.model])
            if (m.worker.reason) facts.push([kbe('Routing'), m.worker.reason])
            if (m.worker.cacheHitPct !== null && m.worker.cacheHitPct !== undefined) facts.push([kbe('Cache hit'), m.worker.cacheHitPct + '%'])
          }
          if ((m.kind === 'reply' || m.kind === 'model') && m.model) facts.push([kbe('Model'), String(m.model)])
          if ((m.kind === 'reply' || m.kind === 'model') && wvsEffort(m.effort) !== '') facts.push([kbe('Thinking', 'Réflexion'), wvsEffort(m.effort)])
          if (m.kind === 'work') facts.push([kbe('Failed calls'), String(m.failed)])
          const out = [
            El('div', { key: 'h', className: 'wvs-dh' }, wvsTile(m, props.logos),
              El('div', { className: 'wvs-dt' }, El('span', { className: 'wvs-dk' }, W.actor), El('span', { className: 'wvs-dn' }, wvsClip(W.text, 90)))),
            El('dl', { key: 'f', className: 'wvs-facts' }, facts.map((f, i) => El('div', { key: i }, El('dt', null, f[0]), El('dd', null, f[1])))),
          ]
          if (bad && m.error) out.push(El('div', { key: 'e', className: 'wvs-err' }, El('b', null, kbe('Error')), El('span', null, m.error)))
          if (m.kind === 'handover') {
            out.push(El('div', { key: 'q', className: 'wvs-q' }, m.text || m.tool || ''))
            if (m.options.length > 0) out.push(El('div', { key: 'o', className: 'wvs-chips' }, m.options.map((o, i) => El('span', { key: i, className: 'wvs-chip' }, o))))
            if (m.answers) out.push(El('div', { key: 'a', className: 'wvs-ans' }, m.answers.map((a, i) => El('div', { key: i }, a.selected.concat(a.custom ? [a.custom] : []).join(' · ') || '—'))))
            else if (m.rawAnswer) out.push(El('div', { key: 'a', className: 'wvs-ans' }, m.rawAnswer))
          }
          if (m.kind === 'crew') {
            const c = st.crews.filter((x) => x.id === m.crewId)[0] || null
            if (c !== null) out.push(El('ul', { key: 'm', className: 'wvs-mem' }, c.members.map((x, i) => El('li', { key: i },
              El('span', { className: 'wvs-mn' }, x.label || x.phase || kbe('Member')),
              El('span', { className: 'wvs-mm' }, [x.model, wvsDur(x.durMs), x.costEur !== null && x.costEur !== undefined ? wvEur(x.costEur, 2) : null].filter((v) => v && v !== '—').join(' · '))))))
          }
          if (m.kind === 'work') {
            out.push(El('ul', { key: 'w', className: 'wvs-mem' }, m.items.map((x, i) => El('li', { key: i, className: x.error ? 'bad' : '' },
              El('span', { className: 'wvs-mn' }, x.name),
              El('span', { className: 'wvs-mm' }, [x.target, wvsDur(x.durMs)].filter((v) => v && v !== '—').join(' · '))))))
            if (m.total > m.items.length) out.push(El('div', { key: 'wm', className: 'wvs-muted' }, kbe('Showing the first') + ' ' + m.items.length + ' / ' + m.total))
          }
          if (typeof m.input === 'string' && m.input.length > 0) out.push(El(WVSMore, { key: 'i', label: kbe('Input'), text: m.input, k: m.id + ':i', ui: props.ui, set: props.set }))
          if (typeof m.output === 'string' && m.output.length > 0) out.push(El(WVSMore, { key: 'x', label: kbe('Output'), text: m.output, k: m.id + ':o', ui: props.ui, set: props.set }))
          if ((m.kind === 'message' || m.kind === 'reply') && m.text) out.push(El(WVSMore, { key: 't', label: kbe('Text'), text: m.text, k: m.id + ':t', ui: props.ui, set: props.set }))
          if (Array.isArray(m.links) && m.links.length > 0) out.push(El('div', { key: 'l', className: 'wvs-links' }, m.links.map((u, i) => El('a', { key: i, href: u, target: '_blank', rel: 'noopener noreferrer', className: 'wvs-link' }, u.replace(/^https?:\/\//, '')))))
          if (m.kind === 'output') out.push(El('ul', { key: 'of', className: 'wvs-mem' }, m.files.map((f, i) => El('li', { key: i }, El('span', { className: 'wvs-mn' }, f.name), El('span', { className: 'wvs-mm' }, f.description || '')))))
          return El('section', { className: 'wv2-panel wvs-detail', 'data-kb': 'wvs-detail' }, out)
        }

        function WVSRow(props) {
          const m = props.m
          const st = props.story
          if (m.kind === 'day') return El('li', { className: 'wvs-day' }, wvsDay(m.at))
          const W = wvsWords(m, st)
          const sel = props.ui.sel === m.id
          const bad = m.kind !== 'ticks' && (wvsIsErr(m) || (m.kind === 'connector' && m.status === 'error'))
          const ho = m.kind === 'handover' ? wvsOutcome(m.outcome) : null
          const ci = wvsCrewAt(st.crews, m.at)
          const ink = ci === null || m.kind === 'crew' || m.kind === 'ticks' ? null : WVS_INK[ci % WVS_INK.length]
          const clamp = m.kind === 'message' || m.kind === 'reply' || m.kind === 'goal'
          const right = []
          if (ho !== null) right.push(El('span', { key: 'p', className: 'wvs-pill ' + ho[1] }, ho[0]))
          else if (m.kind === 'connector' && m.status === 'error') right.push(El('span', { key: 'p', className: 'wvs-pill ' + (m.recovered === true ? 'wait' : 'err'), title: m.recovered === true ? kbe('Failed, then worked on a later call') : '' }, m.recovered === true ? kbe('Recovered') : kbe('Error')))
          else if (m.kind === 'crew' && m.status !== 'done') right.push(El('span', { key: 'p', className: 'wvs-pill ' + (m.status === 'failed' ? 'err' : 'wait') }, m.status === 'failed' ? kbe('Failed') : kbe('Running')))
          else if (m.kind === 'worker' && m.status !== 'ok') right.push(El('span', { key: 'p', className: 'wvs-pill ' + (m.status === 'error' ? 'err' : 'wait') }, m.status === 'error' ? kbe('Error') : kbe('Running')))
          const dur = m.kind === 'crew' ? (wvsNum(m.endAt) !== null ? m.endAt - m.at : null) : (m.kind === 'handover' ? m.waitMs : m.durMs)
          if (wvsNum(dur) !== null && m.kind !== 'work') right.push(El('span', { key: 'd', className: 'wvs-dur' }, wvsDur(dur)))
          if (m.kind === 'work') right.push(El('span', { key: 'd', className: 'wvs-dur' }, wvsDur(wvsNum(m.endAt) !== null ? m.endAt - m.at : null)))
          const extra = []
          if (m.kind === 'work') {
            extra.push(El('div', { key: 'w', className: 'wvs-chips' }, WVS_WORK.filter((w) => m.counts[w[0]] > 0).map((w) => El('span', { key: w[0], className: 'wvs-chip', title: w[2] }, Icon(w[1], 12), ' ', m.counts[w[0]])),
              m.failed > 0 ? El('span', { key: 'f', className: 'wvs-chip warn', title: kbe('Failed calls') }, Icon('triangleAlert', 12), ' ', m.failed) : null))
          }
          if (m.kind === 'crew') {
            const c = st.crews.filter((x) => x.id === m.crewId)[0] || null
            if (c !== null) extra.push(El('div', { key: 'c', className: 'wvs-chips' },
              c.tokens !== null && c.tokens !== undefined ? El('span', { key: 't', className: 'wvs-chip' }, wvTok(c.tokens) + ' ' + kbe('tokens')) : null,
              c.costEur !== null && c.costEur !== undefined ? El('span', { key: 'e', className: 'wvs-chip' }, wvEur(c.costEur, 2)) : null))
          }
          if (m.kind === 'connector' && Array.isArray(m.links) && m.links.length > 0) extra.push(El('div', { key: 'l', className: 'wvs-chips' }, m.links.slice(0, 2).map((u, i) => El('a', { key: i, href: u, target: '_blank', rel: 'noopener noreferrer', className: 'wvs-chip lnk', title: u }, Icon('link', 12), ' ', (wvsHost(u) || u)))))
          if (m.kind === 'handover') {
            if (m.options.length > 0) extra.push(El('div', { key: 'o', className: 'wvs-chips' }, m.options.map((o, i) => El('span', { key: i, className: 'wvs-chip' }, o))))
            extra.push(El('ul', { key: 'a', className: 'wvs-appr' }, (m.approvers.length > 0 ? m.approvers : [{ who: null, device: null, state: 'waiting', at: null, signed: false }]).map((a, i) => {
              const o = wvsOutcome(a.state)
              return El('li', { key: i },
                El('span', { className: 'wvs-av', 'aria-hidden': 'true' }, a.who ? String(a.who).charAt(0).toUpperCase() : Icon('idBadge', 12)),
                El('span', { className: 'wvs-an' }, a.who || kbe('Approver')),
                a.device ? El('span', { className: 'wvs-ad', title: kbe('Computer') }, Icon('monitor', 12), ' ', a.device) : null,
                a.seal === 'valid' ? El('span', { className: 'wvs-sig', title: kbe('Sealed on this computer: the log and the record of this decision have not changed since. A simple seal, not a qualified electronic signature.') }, Icon('fileCheck', 12), ' ', kbe('Sealed')) : null,
                a.seal === 'broken' ? El('span', { className: 'wvs-sig bad', title: kbe('The log or the record of this decision changed after it was sealed.') }, Icon('triangleAlert', 12), ' ', kbe('Seal broken')) : null,
                a.seal === 'foreign' ? El('span', { className: 'wvs-sig off', title: kbe('Sealed with another key: it cannot be checked here.') }, Icon('fileCheck', 12), ' ', kbe('Sealed elsewhere')) : null,
                El('span', { className: 'wvs-as ' + o[1] }, o[0]),
                a.at ? El('span', { className: 'wvs-at' }, wvsTime(a.at)) : null)
            })))
          }
          return El('li', { className: 'wvs-row' + (sel ? ' sel' : '') + (bad ? ' bad' : '') + (clamp ? ' say' : '') },
            El('span', { className: 'wvs-time' }, wvsTime(m.at)),
            wvsTile(m.kind === 'ticks' ? { kind: 'ticks' } : m, props.logos),
            El('div', { className: 'wvs-body' },
              El('button', { type: 'button', className: 'wvs-head', 'aria-expanded': sel, onClick: () => props.set({ sel: sel ? null : m.id }) },
                El('span', { className: 'wvs-actor' }, W.actor),
                ink !== null ? El('span', { className: 'wvs-dot', style: { background: ink }, title: kbe('While') + ' ' + wvsCrewName(st.crews[ci]) + ' ' + kbe('was running') }) : null,
                El('span', { className: 'wvs-text' + (clamp ? ' clamp' : '') }, m.kind === 'handover' && m.text ? '“' + m.text + '”' : W.text)),
              W.sub ? El('div', { className: 'wvs-sub' }, W.sub) : null,
              extra),
            El('div', { className: 'wvs-right' }, right))
        }

        function WVSKpis(props) {
          const s = props.story.stats
          const waiting = props.story.moments.filter((m) => wvsPass(m, 'needs'))
          const tile = (key, lab, val, sub, tone) => El('div', { key: key, className: 'wvs-kpi ' + (tone || '') },
            El('span', { className: 'wvs-kl' }, lab), El('span', { className: 'wvs-kv' }, val), El('span', { className: 'wvs-ks' }, sub))
          const tk = s.tokens.input + s.tokens.output + (s.tokens.crews || 0)
          return El('div', { className: 'wvs-kpis' },
            tile('n', kbe('Needs you'), String(s.handoversWaiting), waiting.length > 0 ? wvsClip(waiting[0].text || waiting[0].tool || '', 48) : kbe('Nothing is waiting'), s.handoversWaiting > 0 ? 'wait' : ''),
            tile('d', kbe('Duration'), wvsDur(s.activeMs), s.waitingMs > 0 ? kbe('of which') + ' ' + wvsDur(s.waitingMs) + ' ' + kbe('waiting for people') : kbe('No waiting on people'), ''),
            tile('c', kbe('Cost'), s.costEur === null || s.costEur === undefined ? '—' : wvEur(s.costEur, 2), (tk > 0 ? wvTok(tk) + ' ' + kbe('tokens') : kbe('No model call')) + (s.unpriced > 0 ? ' · ' + kbe('some not priced') : ''), ''),
            tile('e', kbe('Errors'), String(s.openErrors), s.errors > s.openErrors ? (s.errors - s.openErrors) + ' ' + kbe('recovered') : (s.errors === 0 ? kbe('None') : kbe('Still open')), s.openErrors > 0 ? 'err' : ''),
            tile('o', kbe('Deliverables'), String(s.deliverables), props.story.deliverables.length > 0 ? wvsClip(props.story.deliverables[0].name, 30) : kbe('Nothing delivered yet'), ''))
        }

        function WVSInsights(props) {
          const st = props.story
          const s = st.stats
          const area = wvsArea(st.series, 300, 96)
          const split = wvsSplit(s)
          const R = 36
          const C = 2 * Math.PI * R
          const INK = { crew: 'var(--wv-act-orch)', wait: 'var(--wv-warn)', worker: 'var(--wv-act-human)', chat: 'var(--wv-act-connector)' }
          const LAB = { crew: kbe('Crews working'), wait: kbe('Waiting for people'), worker: kbe('Workers running'), chat: kbe('The chat itself') }
          let off = 0
          const arcs = split.total > 0 ? split.parts.filter((p) => p.ms > 0).map((p) => {
            const len = (p.ms / split.total) * C
            const el = El('circle', { key: p.key, cx: 50, cy: 50, r: R, fill: 'none', stroke: INK[p.key], strokeWidth: 12, strokeDasharray: len.toFixed(2) + ' ' + (C - len).toFixed(2), strokeDashoffset: (-off).toFixed(2), transform: 'rotate(-90 50 50)' })
            off += len
            return el
          }) : []
          const work = st.moments.filter((m) => m.kind === 'work').reduce((a, m) => a + m.total, 0)
          const bars = [[kbe('Actions'), work, 'var(--wv-idle)'], [kbe('Connectors'), s.counts.connector || 0, 'var(--wv-act-connector)']]
            .concat((s.counts.worker || 0) > 0 ? [[kbe('Workers'), s.counts.worker || 0, 'var(--wv-act-human)']] : [])
            .concat([[kbe('Skills'), s.counts.skill || 0, 'var(--wv-act-human)'], [kbe('Memory'), s.counts.memory || 0, 'var(--wv-act-checker)'], [kbe('Outputs'), s.counts.output || 0, 'var(--wv-act-orch)'], [kbe('Handovers'), s.counts.handover || 0, 'var(--wv-warn)']])
          const bmax = Math.max.apply(null, bars.map((b) => b[1]).concat([1]))
          const crews = st.crews.filter((c) => wvsNum(c.startedAt) !== null)
          const t0 = Math.min.apply(null, crews.map((c) => c.startedAt).concat([st.chat.startedAt || Infinity]))
          const t1 = Math.max.apply(null, crews.map((c) => (wvsNum(c.endedAt) !== null ? c.endedAt : c.startedAt)).concat([st.chat.endedAt || 0]))
          const spanMs = Math.max(1, t1 - t0)
          return El('section', { className: 'wvs-ins', 'data-kb': 'wvs-insights' },
            El('div', { className: 'wvs-card' },
              El('div', { className: 'wvs-ch' }, area.priced ? kbe('Cost as the chat went on') : kbe('Tokens as the chat went on'), El('b', null, area.priced ? wvEur(s.costEur, 2) : wvTok(s.tokens.input + s.tokens.output))),
              area.ok
                ? El('svg', { className: 'wvs-area', viewBox: '0 0 300 96', preserveAspectRatio: 'none', role: 'img', 'aria-label': kbe('Cost as the chat went on') },
                  El('path', { d: area.area, fill: 'var(--wv-act-orch)', opacity: 0.18 }),
                  El('path', { d: area.line, fill: 'none', stroke: 'var(--wv-act-orch)', strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }))
                : El('div', { className: 'wvs-muted' }, kbe('Not enough model calls to draw a curve yet.'))),
            El('div', { className: 'wvs-card' },
              El('div', { className: 'wvs-ch' }, kbe('Where the time went'), El('b', null, wvsDur(split.total))),
              split.total > 0
                ? El('div', { className: 'wvs-donutrow' },
                  El('svg', { className: 'wvs-donut', viewBox: '0 0 100 100', role: 'img', 'aria-label': kbe('Where the time went') }, El('circle', { cx: 50, cy: 50, r: R, fill: 'none', stroke: 'var(--wv-line2)', strokeWidth: 12 }), arcs),
                  El('ul', { className: 'wvs-leg' }, split.parts.map((p) => El('li', { key: p.key }, El('i', { style: { background: INK[p.key] } }), El('span', null, LAB[p.key]), El('b', null, wvsDur(p.ms))))))
                : El('div', { className: 'wvs-muted' }, kbe('No time to split yet.'))),
            El('div', { className: 'wvs-card' },
              El('div', { className: 'wvs-ch' }, kbe('Moments by type')),
              El('ul', { className: 'wvs-bars' }, bars.map((b, i) => El('li', { key: i }, El('span', null, b[0]), El('div', { className: 'wvs-bt' }, El('div', { className: 'wvs-bf', style: { width: (b[1] / bmax) * 100 + '%', background: b[2] } })), El('b', null, b[1]))))),
            (() => {
              // Models usage breakdown (cost & % of usage across models in this chat).
              const byModel = {}
              const addM = (name, cost, calls, tokens) => {
                const k = String(name || '').trim()
                if (k === '') return
                if (!byModel[k]) byModel[k] = { name: k, cost: 0, calls: 0, tokens: 0 }
                if (typeof cost === 'number' && Number.isFinite(cost)) byModel[k].cost += cost
                if (typeof calls === 'number' && Number.isFinite(calls)) byModel[k].calls += calls
                if (typeof tokens === 'number' && Number.isFinite(tokens)) byModel[k].tokens += tokens
              }
              if (Array.isArray(st.models) && st.models.length > 0) {
                for (const m of st.models) {
                  if (!m) continue
                  const nm = wvsModelName(m) || m.model || m.id || ''
                  const tok = (typeof m.tokens === 'number' ? m.tokens : ((m.inputTokens || 0) + (m.outputTokens || 0)))
                  addM(nm, typeof m.costEur === 'number' ? m.costEur : (typeof m.cost === 'number' ? m.cost : 0), typeof m.calls === 'number' ? m.calls : 1, tok)
                }
              }
              if (Object.keys(byModel).length === 0 && Array.isArray(st.moments)) {
                for (const m of st.moments) {
                  if (m && m.model) addM(m.model, typeof m.costEur === 'number' ? m.costEur : 0, 1, typeof m.tokens === 'number' ? m.tokens : 0)
                }
              }
              const listM = Object.values(byModel).sort((a, b) => (b.cost - a.cost) || (b.tokens - a.tokens) || (b.calls - a.calls))
              if (listM.length === 0) return null
              const totalCost = listM.reduce((s2, x) => s2 + x.cost, 0)
              const totalWeight = totalCost > 0 ? totalCost : listM.reduce((s2, x) => s2 + (x.tokens > 0 ? x.tokens : Math.max(1, x.calls)), 0)
              return El('div', { className: 'wvs-card', 'data-kb': 'wvs-models-usage' },
                El('div', { className: 'wvs-ch' }, kbt('kbui.journal.models.usage'), El('b', null, totalCost > 0 ? wvEur(totalCost, 2) : String(listM.length))),
                El('ul', { className: 'wvs-bars' }, listM.map((m, i) => {
                  const weight = totalCost > 0 ? m.cost : (m.tokens > 0 ? m.tokens : Math.max(1, m.calls))
                  const pct = totalWeight > 0 ? Math.round((weight / totalWeight) * 100) : 0
                  const rightTxt = (m.cost > 0 ? wvEur(m.cost, 2) + ' · ' : '') + pct + '%'
                  return El('li', { key: m.name },
                    El('span', { title: m.name }, m.name),
                    El('div', { className: 'wvs-bt' }, El('div', { className: 'wvs-bf', style: { width: Math.max(pct, 2) + '%', background: WVS_INK[i % WVS_INK.length] } })),
                    El('b', null, rightTxt))
                })))
            })(),
            crews.length > 0 ? El('div', { className: 'wvs-card wide' },
              El('div', { className: 'wvs-ch' }, kbe('Crews on the clock')),
              El('div', { className: 'wvs-gantt' }, crews.map((c, i) => {
                const l = ((c.startedAt - t0) / spanMs) * 100
                const w = Math.max(1.5, (((wvsNum(c.endedAt) !== null ? c.endedAt : t1) - c.startedAt) / spanMs) * 100)
                return El('div', { key: c.id || i, className: 'wvs-gr' }, El('span', null, wvsCrewName(c)),
                  El('div', { className: 'wvs-gt' }, El('div', { className: 'wvs-gb' + (c.state === 'failed' ? ' bad' : ''), style: { left: l + '%', width: w + '%', background: c.state === 'failed' ? 'var(--wv-err)' : WVS_INK[i % WVS_INK.length] } })))
              }))) : null)
        }

        function WVSCrews(props) {
          const st = props.story
          if (st.crews.length === 0) return null
          const card = (id, name, note, tone, sub) => El('button', { key: id, type: 'button', className: 'wvs-crew' + (props.ui.crew === id ? ' on' : ''), 'aria-pressed': props.ui.crew === id, onClick: () => props.set({ crew: props.ui.crew === id ? 'all' : id, sel: null }) },
            El('span', { className: 'wvs-cn' }, name, note ? El('span', { className: 'wvs-pill ' + tone }, note) : null), El('span', { className: 'wvs-cs' }, sub))
          return El('div', { className: 'wvs-crews', 'data-kb': 'wvs-crews' },
            card('all', kbe('All crews'), st.stats.openErrors > 0 ? kbe('Errors') + ' ' + st.stats.openErrors : (st.stats.handoversWaiting > 0 ? kbe('Needs you') : ''), st.stats.openErrors > 0 ? 'err' : 'wait', kbe('Crews') + ' · ' + st.crews.length),
            st.crews.map((c, i) => card(c.id, wvsCrewName(c), c.state === 'running' ? kbe('Running') : (c.state === 'failed' ? kbe('Failed') : kbe('Done')), c.state === 'failed' ? 'err' : (c.state === 'running' ? 'wait' : 'ok'),
              [kbe('Members') + ' · ' + c.members.length, wvsDur(c.durMs), c.costEur !== null && c.costEur !== undefined ? wvEur(c.costEur, 2) : null].filter((v) => v && v !== '—').join(' · '))))
        }

        function WVSFilters(props) {
          const c = wvsCounts(props.story.moments)
          const defs = [['all', kbe('All', 'Tous')], ['needs', kbe('Needs you')], ['errors', kbe('Errors')], ['handovers', kbe('Handovers')], ['connectors', kbe('Connectors')], ['workers', kbe('Workers')], ['skills', kbe('Skills')], ['memory', kbe('Memory')], ['outputs', kbe('Outputs')], ['models', kbe('Models')]]
          return El('div', { className: 'wvs-filters', role: 'group', 'aria-label': kbe('Filter the story') },
            defs.filter((d) => d[0] === 'all' || c[d[0]] > 0 || props.ui.filter === d[0]).map((d) => El('button', { key: d[0], type: 'button', className: 'wv2-chip' + (props.ui.filter === d[0] ? ' on' : ''), 'aria-pressed': props.ui.filter === d[0], onClick: () => props.set({ filter: d[0], sel: null }) },
              d[1], El('span', { className: 'wvs-n' }, c[d[0]]))))
        }

        // « 26–50 of 132 · ‹ Previous · Page 2 / 6 · Next › · Per page [25] »: nothing when the story fits the smallest page.
        function WVSPager(props) {
          const pg = props.pg
          if (pg.total <= WVS_SIZES[0]) return null
          const go = (n) => {
            props.set({ page: n })
            window.requestAnimationFrame(() => { const e = document.querySelector('[data-kb="wvs-feed"]'); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'start' }) })
          }
          return El('div', { className: 'wvs-pager', 'data-kb': 'wvs-pager' },
            El('span', { className: 'wvs-pn', 'data-kb': 'wvs-pager-range' }, pg.from + '–' + pg.to + ' ' + kbe('of', 'sur') + ' ' + pg.total),
            pg.pages > 1 ? El('div', { className: 'wvs-pbtns' },
              El('button', { type: 'button', className: 'wv2-ghost', 'data-kb': 'wvs-prev', disabled: pg.page <= 1, onClick: () => go(pg.page - 1) }, '‹ ' + kbe('Previous', 'Précédent')),
              El('span', { className: 'wvs-pn', 'data-kb': 'wvs-pager-page' }, kbe('Page', 'Page') + ' ' + pg.page + ' / ' + pg.pages),
              El('button', { type: 'button', className: 'wv2-ghost', 'data-kb': 'wvs-next', disabled: pg.page >= pg.pages, onClick: () => go(pg.page + 1) }, kbe('Next', 'Suivant') + ' ›')) : null,
            El('label', { className: 'wvs-psize' }, kbe('Per page', 'Par page'),
              El('select', {
                className: 'wv2-sel', 'data-kb': 'wvs-size', value: props.size, 'aria-label': kbe('Per page', 'Par page'),
                onChange: (e) => {
                  const n = Number(e.target.value)
                  if (WVS_SIZES.indexOf(n) < 0) return
                  try { localStorage.setItem('kybernos.journal-page-size', String(n)) } catch (err) { /* storage blocked: kept for this visit only */ }
                  props.set({ size: n, page: 1 })
                },
              }, WVS_SIZES.map((n) => El('option', { key: n, value: n }, String(n))))))
        }

        function WVSDeliverables(props) {
          const list = props.story.deliverables
          return El('section', { className: 'wv2-panel wvs-deliv', 'data-kb': 'wvs-deliverables' },
            El('h3', { className: 'wv2-h3' }, kbe('Deliverables')),
            list.length === 0 ? El('div', { className: 'wvs-muted' }, kbe('Nothing delivered yet.')) : El('ul', { className: 'wvs-mem' }, list.slice(0, 8).map((d, i) => El('li', { key: i },
              d.kind === 'link' ? wvsConnTile({ name: d.description || d.name }, props.logos, ' sm') : El('span', { className: 'wvs-tile sm k-output' }, Icon('file', 14)),
              El('span', { className: 'wvs-dc' }, El('span', { className: 'wvs-mn' }, d.name), El('span', { className: 'wvs-mm' }, d.description || (d.kind === 'file' ? kbe('File') : kbe('Link')))),
              d.kind === 'link'
                ? El('a', { href: d.url, target: '_blank', rel: 'noopener noreferrer', className: 'wvs-ib', 'aria-label': kbe('Open') + ' ' + d.name, title: kbe('Open') }, Icon('link', 14))
                : El('button', { type: 'button', className: 'wvs-ib', 'aria-label': kbe('Copy the path of') + ' ' + d.name, title: kbe('Copy the path'), onClick: () => { try { navigator.clipboard.writeText(d.path) } catch (e) { /* no clipboard */ } } }, Icon('copy', 14))))),
            list.length > 8 ? El('div', { className: 'wvs-muted' }, kbe('Showing the first') + ' 8 / ' + list.length) : null)
        }

        // The Flow of a Journal is drawn by the shared canvas (KbFlowCanvas), the same cards, wires, styles and themes as the workflow of an automation.
        // A kind of moment takes the colour of the kind of card that looks most like it; the state of the step is the card's own.
        const WVS_CARD = { trigger: 'trg', connector: 'conn', crew: 'conn', worker: 'ai', skill: 'ai', memory: 'act', handover: 'trg', output: 'ai' }
        function WVSFlow(props) {
          const st = props.story
          const G = wvsGraph(st)
          const crews = st.crews
          const hi = props.ui.crew
          const selNode = G.nodes.filter((n) => n.refs.indexOf(props.ui.sel) >= 0)[0] || null
          const inCrew = (n) => {
            if (hi === 'all') return true
            if (n.kind === 'crew') return n.m.crewId === hi
            const c = crews.filter((x) => x.id === hi)[0] || null
            return c !== null && wvsNum(n.at) !== null && wvsNum(c.startedAt) !== null && n.at >= c.startedAt && (wvsNum(c.endedAt) === null || n.at <= c.endedAt)
          }
          const nodeWords = (n) => {
            if (n.kind === 'trigger') return { k: n.auto ? kbe('Automation') : kbe('Chat message'), t: n.m !== null ? wvsClip(n.m.text, 60) : kbe('Start'), s: wvsTime(n.at) }
            const W = wvsWords(n.m, st)
            return { k: W.actor, t: n.kind === 'connector' ? n.m.connector.action : wvsClip(W.text, 52), s: n.count > 1 ? '× ' + n.count + (n.durMs > 0 ? ' · ' + wvsDur(n.durMs) : '') : [wvsTime(n.at), wvsNum(n.m && n.m.durMs) !== null ? wvsDur(n.m.durMs) : null].filter((v) => v).join(' · ') }
          }
          const cards = G.nodes.map((n) => {
            const w = nodeWords(n)
            const o = n.kind === 'handover' ? wvsOutcome(n.m.outcome) : null
            const svg = n.kind === 'connector' && n.m.connector && props.logos !== null && props.logos !== undefined ? props.logos[kbTplSlug(n.m.connector.name)] : undefined
            const state = n.status === 'err' ? kbe('Error') : (n.status === 'wait' ? kbe('Waiting', 'En attente') : (n.errors > 0 ? kbe('Recovered') : kbe('Done')))
            return { id: n.id, trg: n.kind === 'trigger', kind: WVS_CARD[n.kind] || 'gry', icon: Icon(n.kind === 'trigger' ? (n.auto ? 'clock' : 'messageSquare') : (WVS_ICON[n.kind] || 'zap'), 15), logo: typeof svg === 'string' ? svg : undefined, title: w.t, kindLabel: w.k, sub: w.s, chips: [o !== null ? o[0] : state, w.s], st: n.status === 'err' ? 'bad' : (n.status === 'wait' ? 'wait' : 'ok'), dim: !inCrew(n), desc: '', cells: [], tip: w.k + ' · ' + w.t }
          })
          const links = G.nodes.slice(1).map((n, i) => ({ from: G.nodes[i].id, to: n.id, label: null, tone: !inCrew(G.nodes[i]) || !inCrew(n) ? 'dim' : (n.status === 'err' ? 'bad' : (n.status === 'wait' ? 'wait' : null)) }))
          return El('div', { className: 'wvs-flow' },
            El('div', { className: 'wvs-ftools' }, El('span', { className: 'wvs-muted' }, crews.length > 0 ? kbe('Pick a crew above to highlight its steps.') : '')),
            El('div', { className: 'wvs-fgrid' },
              El(KbFlowCanvas, { nodes: cards, links: links, selId: selNode !== null ? selNode.id : null, onSelect: (id) => { const n = G.nodes.filter((x) => x.id === id)[0]; if (n !== undefined) props.set({ sel: n.refs[0] }) }, storeKey: 'journal.' + String(st.chat.id), fitHeight: 640 }),
              El('aside', { className: 'wvs-finsp' },
                selNode !== null && props.ui.sel !== null
                  ? [El(WVSDetail, { key: 'd', m: st.moments.filter((m) => m.id === props.ui.sel)[0] || selNode.m, story: st, logos: props.logos, ui: props.ui, set: props.set }),
                    selNode.refs.length > 1 ? El('section', { key: 'c', className: 'wv2-panel' }, El('h3', { className: 'wv2-h3' }, kbe('Calls in this step') + ' · ' + selNode.refs.length),
                      El('ul', { className: 'wvs-mem' }, selNode.refs.slice(0, 20).map((rid) => {
                        const mm = st.moments.filter((m) => m.id === rid)[0]
                        return mm ? El('li', { key: rid }, El('button', { type: 'button', className: 'wvs-link', onClick: () => props.set({ sel: rid }) }, wvsTime(mm.at) + ' · ' + wvsDur(mm.durMs) + (mm.status === 'error' ? ' · ' + kbe('Error') : ''))) : null
                      }))) : null]
                  : El('section', { className: 'wv2-panel' }, El('h3', { className: 'wv2-h3' }, kbe('Pick a step')), El('div', { className: 'wvs-muted' }, kbe('Select a box to see its facts, its input and its output.'))))),
            G.dropped > 0 ? El('div', { className: 'wvs-muted' }, kbe('The flow shows the first') + ' ' + WVS_MAX_NODES + '. ' + G.dropped + ' ' + kbe('more are in the Story view.')) : null)
        }

        // What a shared page may hold (journal-page.mjs resolves the same switches): the person's words, who decided and the computers stay out unless asked.
        const WVS_INC0 = { approvers: true, timing: true, deliverables: true, prompts: false, names: false, computers: false, chatId: false, verify: false }
        const wvsSwitches = () => [
          ['approvers', kbe('Decisions'), kbe('Who was asked and how it ended (answered, allowed, declined), with the seals.')],
          ['timing', kbe('Durations and errors'), kbe('How long things took and what failed.')],
          ['deliverables', kbe('Deliverables and links'), kbe('The files delivered (names only, never paths) and the links.')],
          ['prompts', kbe('Messages and replies'), kbe('The words of the person, the replies and the questions asked.')],
          ['names', kbe('Names of who decided'), kbe('The name of the account that answered.')],
          ['computers', kbe('Computers'), kbe('The name of the computer where each decision was made.')],
          ['chatId', kbe('Chat number'), kbe('The identifier of this chat.')],
          ['verify', kbe('Let readers check the seals'), kbe('Adds the key and the signed facts so the page checks each seal itself. Shows names, computers and the chat number, because the seal covers them.')],
        ]
        function WVSShare(props) {
          const ui = props.ui
          const inc = ui.inc
          const flip = (k) => {
            const next = Object.assign({}, inc, { [k]: !inc[k] })
            // « Let readers check the seals » needs what the seal covers; turning those off turns it off.
            if (next.verify === true && (k === 'verify')) { next.approvers = true; next.names = true; next.computers = true; next.chatId = true }
            if (k !== 'verify' && next.verify === true && (next.names !== true || next.computers !== true || next.chatId !== true || next.approvers !== true)) next.verify = false
            props.set({ inc: next, shareState: 'idle' })
          }
          const save = () => {
            props.set({ shareState: 'busy', shareMsg: '' })
            const logoMap = {}
            props.story.connectors.forEach((c) => { const svg = props.logos !== null && props.logos !== undefined ? props.logos[kbTplSlug(c.name)] : undefined; if (typeof svg === 'string') logoMap[c.id] = svg })
            fetch('/kybernos/journal/page', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: props.sessionId, include: inc, lang: String(kbLocaleTag()).slice(0, 2) === 'fr' ? 'fr' : 'en', logos: logoMap }) })
              .then((r) => r.json())
              .then((j) => {
                if (j === null || j === undefined || j.ok !== true || typeof j.html !== 'string') throw new Error('page')
                const url = URL.createObjectURL(new Blob([j.html], { type: 'text/html' }))
                const a = document.createElement('a')
                a.href = url
                a.download = j.name
                document.body.appendChild(a)
                a.click()
                a.remove()
                setTimeout(() => URL.revokeObjectURL(url), 4000)
                props.set({ shareState: 'done', shareMsg: j.name })
              })
              .catch(() => props.set({ shareState: 'error', shareMsg: '' }))
          }
          return El('section', { className: 'wv2-panel wvs-share', 'data-kb': 'wvs-share' },
            El('div', { className: 'wvs-feedh' }, El('h3', { className: 'wv2-h3' }, kbe('Share this Journal')), El('span', { className: 'wv2-hint' }, kbe('Choose what the page holds, then save it as a file or make a link.'))),
            El('ul', { className: 'wvs-sws' }, wvsSwitches().map((w) => El('li', { key: w[0] },
              El('label', { className: 'wvs-sw' },
                El('input', { type: 'checkbox', checked: inc[w[0]] === true, onChange: () => flip(w[0]), 'data-kb': 'wvs-sw-' + w[0] }),
                El('span', { className: 'wvs-swt' }, El('b', null, w[1]), El('span', { className: 'wvs-muted' }, w[2])))))),
            El('p', { className: 'wvs-muted' }, kbe('Tool inputs and outputs, file paths and prompts of the engine are never included.')),
            El('div', { className: 'wvs-part' },
              El('div', { className: 'wvs-feedh' }, El('h4', { className: 'wvs-h4' }, kbe('As a file')), El('span', { className: 'wv2-hint' }, kbe('One file to keep or send. Nothing is uploaded: it opens offline in any browser.'))),
              El('div', { className: 'wvs-sharego' },
                El('button', { type: 'button', className: 'wv2-ghost wvs-primary', disabled: ui.shareState === 'busy', onClick: save, 'data-kb': 'wvs-share-save' }, Icon('download', 14), ' ', ui.shareState === 'busy' ? kbe('Making the page…') : kbe('Save the page')),
                ui.shareState === 'done' ? El('span', { className: 'wvs-ok', 'data-kb': 'wvs-share-done' }, Icon('check', 12), ' ', kbe('Saved') + ' · ' + ui.shareMsg) : null,
                ui.shareState === 'error' ? El('span', { className: 'wvs-bad', 'data-kb': 'wvs-share-error' }, kbe('The page could not be made: restart Kybernos once.')) : null)),
            El(WVSLink, { story: props.story, inc: inc, logos: props.logos, sessionId: props.sessionId }))
        }

        // The Journal as a link on the Kybernos account (journal-link.mjs behind /kybernos/journal/link): what the account allows, the link this chat already has, and the three things to do with it.
        const wvsLinkError = (code, action) => {
          if (code === 'too_big') return kbe('This page is too big for a link. Turn off some choices above, or save it as a file.')
          if (code === 'snapshot_limit') return kbe('You have reached the number of links your account allows. Delete one first.')
          if (code === 'network') return kbe('The server did not answer. Try again in a moment.')
          if (code === 'rate_limited' || code === 'busy') return kbe('Too many requests. Try again in a moment.')
          if (code === 'gone') return kbe('This link has ended. Make a new one.')
          return action === 'remove' ? kbe('The link could not be deleted.') : (action === 'update' ? kbe('The link could not be updated.') : kbe('The link could not be made.'))
        }
        const wvsLinkWhy = (reason) => {
          if (reason === 'no_account' || reason === 'not_connected') return kbe('Sign in to Kybernos to get a link.')
          if (reason === 'not_on_this_server') return kbe('Links are not available on your Kybernos server yet. You can still save the page as a file.')
          if (reason === 'snapshots_not_in_plan') return kbe('Links are not part of your plan.')
          return kbe('Links are not available right now.')
        }
        function WVSLink(props) {
          const sPair = React.useState({ phase: 'loading', av: false, reason: null, link: null, busy: null, error: null, protect: true, copied: null })
          const st = sPair[0]
          const patch = (p) => sPair[1]((u) => Object.assign({}, u, p))
          const call = (payload) => fetch('/kybernos/journal/link', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ sessionId: props.sessionId }, payload)) }).then((r) => r.json())
          const refresh = () => call({ action: 'state' })
            .then((j) => { if (j === null || j === undefined || j.ok !== true) throw new Error('state'); patch({ phase: 'ready', av: j.available === true, reason: j.reason || null, link: j.link || null }) })
            .catch(() => patch({ phase: 'ready', av: false, reason: 'unavailable' }))
          React.useEffect(() => { refresh() }, [props.sessionId])
          const publish = (action, fresh) => {
            patch({ busy: action, error: null })
            const logoMap = {}
            props.story.connectors.forEach((c) => { const svg = props.logos !== null && props.logos !== undefined ? props.logos[kbTplSlug(c.name)] : undefined; if (typeof svg === 'string') logoMap[c.id] = svg })
            const protect = st.link !== null && fresh !== true ? st.link.protected === true : st.protect
            call({ action: 'publish', include: props.inc, lang: String(kbLocaleTag()).slice(0, 2) === 'fr' ? 'fr' : 'en', logos: logoMap, protect: protect, fresh: fresh === true })
              .then((j) => {
                if (j === null || j === undefined || j.ok !== true) { patch({ busy: null, error: [j && typeof j.error === 'string' ? j.error : 'internal', action] }); if (j && j.error === 'gone') refresh(); return }
                patch({ busy: null, error: null, link: j.link })
              })
              .catch(() => patch({ busy: null, error: ['network', action] }))
          }
          const remove = () => {
            patch({ busy: 'remove', error: null })
            call({ action: 'remove' })
              .then((j) => { if (j === null || j === undefined || j.ok !== true) { patch({ busy: null, error: [j && typeof j.error === 'string' ? j.error : 'internal', 'remove'] }); return } patch({ busy: null, link: null }) })
              .catch(() => patch({ busy: null, error: ['network', 'remove'] }))
          }
          const copy = (key, text) => {
            try { navigator.clipboard.writeText(text).then(() => { patch({ copied: key }); setTimeout(() => patch({ copied: null }), 2000) }, () => {}) } catch (e) { /* no clipboard: the text is selectable */ }
          }
          const L = st.link
          const until = L !== null && L.expires ? new Date(L.expires) : null
          const untilText = until !== null && !isNaN(until.getTime()) ? until.toLocaleDateString(kbLocaleTag(), { year: 'numeric', month: 'short', day: 'numeric' }) : null
          const busy = st.busy !== null
          const copyBtn = (key, label, text) => El('button', { type: 'button', className: 'wv2-ghost', onClick: () => copy(key, text), 'data-kb': 'wvs-link-copy-' + key }, Icon(st.copied === key ? 'check' : 'copy', 12), ' ', st.copied === key ? kbe('Copied') : label)
          return El('div', { className: 'wvs-part', 'data-kb': 'wvs-link' },
            El('div', { className: 'wvs-feedh' }, El('h4', { className: 'wvs-h4' }, kbe('As a link')), El('span', { className: 'wv2-hint' }, kbe('A link on your Kybernos account. Whoever has it can read this page.'))),
            st.phase === 'loading' ? El('p', { className: 'wvs-muted' }, kbe('Looking for your link…')) : null,
            st.phase === 'ready' && !st.av ? El('p', { className: 'wvs-muted', 'data-kb': 'wvs-link-why' }, Icon('lock', 12), ' ', wvsLinkWhy(st.reason)) : null,
            st.phase === 'ready' && L === null && st.av ? El('div', { className: 'wvs-linkmake' },
              El('label', { className: 'wvs-sw' },
                El('input', { type: 'checkbox', checked: st.protect, onChange: () => patch({ protect: !st.protect }), 'data-kb': 'wvs-link-protect' }),
                El('span', { className: 'wvs-swt' }, El('b', null, kbe('Protect with a password')), El('span', { className: 'wvs-muted' }, st.protect ? kbe('Recommended. The server then keeps only a locked copy, and readers need the password.') : kbe('Without a password, anyone who has the link can read it.')))),
              El('div', { className: 'wvs-sharego' },
                El('button', { type: 'button', className: 'wv2-ghost wvs-primary', disabled: busy, onClick: () => publish('make', false), 'data-kb': 'wvs-link-make' }, Icon('link', 14), ' ', st.busy === 'make' ? kbe('Making the link…') : kbe('Create the link')))) : null,
            L !== null && L.gone ? El('div', { className: 'wvs-linkbox' },
              El('p', { className: 'wvs-bad', 'data-kb': 'wvs-link-gone' }, kbe('This link has ended. Make a new one.')),
              El('div', { className: 'wvs-sharego' },
                El('button', { type: 'button', className: 'wv2-ghost wvs-primary', disabled: busy || !st.av, onClick: () => publish('make', true), 'data-kb': 'wvs-link-fresh' }, Icon('link', 14), ' ', st.busy === 'make' ? kbe('Making the link…') : kbe('Make a new link')),
                El('button', { type: 'button', className: 'wv2-ghost', disabled: busy || !st.av, onClick: remove, 'data-kb': 'wvs-link-forget' }, Icon('trash', 12), ' ', kbe('Delete the link')))) : null,
            L !== null && !L.gone ? El('div', { className: 'wvs-linkbox' },
              El('div', { className: 'wvs-linkrow' },
                El('input', { className: 'wvs-url', readOnly: true, value: L.url, 'aria-label': kbe('The link'), onFocus: (e) => { try { e.target.select() } catch (x) { /* nothing to select */ } }, 'data-kb': 'wvs-link-url' }),
                copyBtn('url', kbe('Copy link'), L.url)),
              L.protected ? El('div', { className: 'wvs-linkrow' },
                El('span', { className: 'wvs-muted' }, Icon('lock', 12), ' ', kbe('Password')),
                El('code', { className: 'wvs-pw', 'data-kb': 'wvs-link-pw' }, L.password),
                copyBtn('pw', kbe('Copy password'), L.password)) : null,
              L.protected ? El('p', { className: 'wvs-muted' }, kbe('Send the password separately from the link.')) : El('p', { className: 'wvs-muted' }, kbe('Without a password, anyone who has the link can read it.')),
              untilText !== null ? El('p', { className: 'wvs-muted', 'data-kb': 'wvs-link-until' }, kbe('Valid until') + ' ' + untilText) : null,
              El('div', { className: 'wvs-sharego' },
                El('button', { type: 'button', className: 'wv2-ghost wvs-primary', disabled: busy || !st.av, onClick: () => publish('update', false), title: kbe('Same link and same password, with the Journal as it is now and the choices above.'), 'data-kb': 'wvs-link-update' }, Icon('refresh', 12), ' ', st.busy === 'update' ? kbe('Updating…') : kbe('Update the link')),
                El('button', { type: 'button', className: 'wv2-ghost', disabled: busy || !st.av, onClick: remove, 'data-kb': 'wvs-link-remove' }, Icon('trash', 12), ' ', st.busy === 'remove' ? kbe('Deleting…') : kbe('Delete the link')))) : null,
            st.error !== null && st.error[0] !== 'gone' ? El('p', { className: 'wvs-bad', 'data-kb': 'wvs-link-error' }, wvsLinkError(st.error[0], st.error[1])) : null)
        }

        function WV2Shell(props) {
          const sessionId = (props && (props.sessionId || (props.session && props.session.id))) || null
          // Embedded (the Sessions pane of an automation): no big title, the chat's input bar and scroll are not touched, and « Advanced » is what the host passes as `classic`.
          const embedded = props && props.embedded === true
          const rootCls = 'wv2-root wvs-root' + (embedded ? ' wvs-embed' : '')
          const modePair = React.useState('story')
          const mode = modePair[0]
          const dPair = React.useState({ state: sessionId ? 'loading' : 'empty', story: null, nonce: 0 })
          const D = dPair[0]
          const uiPair = React.useState(() => ({ filter: 'all', crew: 'all', sel: null, ins: true, more: {}, copied: false, page: 1, size: wvsSizeNow(), share: false, inc: WVS_INC0, shareState: 'idle', shareMsg: '' }))
          const ui = uiPair[0]
          // A new filter or crew starts again at the first page.
          const set = (p) => uiPair[1]((u) => Object.assign({}, u, p, ('filter' in p || 'crew' in p) && !('page' in p) ? { page: 1 } : {}))
          const logos = kbUseAppLogos()
          // Like the classic tab, the Journal takes the height the chat's input bar uses; it comes back with the next chat tab.
          React.useEffect(() => {
            if (embedded) return undefined
            const root = document.documentElement
            root.classList.add('wv2-actif')
            return () => { root.classList.remove('wv2-actif') }
          }, [mode])
          // The chat keeps its scroll position when a tab opens (DSH): a long chat would open the Journal in the middle of the story. It starts at its own top.
          React.useEffect(() => {
            if (embedded) return
            try {
              for (let e = document.querySelector('.wvs-root, .wvs-classic'); e !== null && e !== document.body; e = e.parentElement) { if (e.scrollTop > 0) e.scrollTop = 0 }
            } catch (err) { /* nothing to scroll */ }
          }, [mode, D.story === null])
          const running = D.story !== null && D.story.chat.running === true
          React.useEffect(() => {
            if (!sessionId) return undefined
            let cancel = false
            const fail = () => { if (!cancel) dPair[1]((d) => Object.assign({}, d, { state: d.story !== null ? 'ready' : 'error' })) }
            const load = () => fetch('/kybernos/journal?sessionId=' + encodeURIComponent(sessionId))
              .then((r) => r.json())
              .then((j) => { if (cancel) return; if (j !== null && j !== undefined && j.ok === true && j.story) dPair[1]((d) => Object.assign({}, d, { state: 'ready', story: j.story })); else fail() })
              .catch(fail)
            load()
            const id = running ? setInterval(load, 8000) : null
            return () => { cancel = true; if (id !== null) clearInterval(id) }
          }, [sessionId, running, D.nonce])
          const seg = El('div', { className: 'wvs-seg', role: 'group', 'aria-label': kbe('How to read the Journal') },
            [['story', kbe('Story')], ['flow', kbe('Flow')], ['classic', kbe('Advanced')]].map((d) => El('button', { key: d[0], type: 'button', 'aria-pressed': mode === d[0], className: mode === d[0] ? 'on' : '', onClick: () => modePair[1](d[0]) }, d[1])))
          // Advanced = the sections of the Journal as they were (Timeline, Graph, Cascade, Step detail, Analysis).
          // A run whose journal cannot be read keeps the host's own view of it, without the Journal's bar.
          if (embedded && (D.state === 'error' || D.state === 'empty')) return props.classic !== undefined ? props.classic : null
          if (mode === 'classic' || D.state === 'error' || D.state === 'empty') {
            return El('div', { className: 'wvs-classic' + (embedded ? ' wvs-embed' : '') },
              El('div', { className: 'wv2-root wvs-barwrap' + (embedded ? ' wvs-embed' : '') },
                El('div', { className: 'wvs-bar' }, seg),
                D.state === 'error' ? El('section', { className: 'wv2-panel', 'data-kb': 'wvs-unavailable' }, El('p', { className: 'wvs-muted' }, kbe('The new Journal views are not available yet: restart Kybernos once. The sections of the Journal are below.'))) : null),
              embedded ? (props.classic !== undefined ? props.classic : null) : El(WorkflowsV2Tab, props))
          }
          if (D.story === null) {
            return El('div', { className: rootCls }, El('div', { className: 'wvs-bar' }, seg),
              El('section', { className: 'wv2-panel', 'data-kb': 'wvs-loading' }, El('p', { className: 'wvs-muted' }, kbe('Reading the journal…'))))
          }
          const st = D.story
          const shortId = String(st.chat.id || sessionId || '').replace(/^session-/, '').slice(0, 8)
          const model = st.models.length > 0 ? st.models[0] : null
          const copy = () => { try { navigator.clipboard.writeText(String(st.chat.id || sessionId)) } catch (e) { /* no clipboard */ } set({ copied: true }); setTimeout(() => set({ copied: false }), 1600) }
          const chips = El('div', { className: 'wvs-chips top', 'data-kb': 'wvs-context' },
            running ? El('span', { className: 'wvs-chip run' }, WV2Led('wait', true), kbe('Running')) : null,
            El('button', { type: 'button', className: 'wvs-chip btn', onClick: copy, title: kbe('Copy the chat ID') }, Icon(ui.copied ? 'check' : 'copy', 12), ' ', ui.copied ? kbe('Copied') : kbe('Chat') + ' · ' + shortId),
            El('span', { className: 'wvs-chip', title: st.trigger.rpcId || '' }, Icon(st.trigger.kind === 'automation' ? 'clock' : 'messageSquare', 12), ' ', st.trigger.kind === 'automation' ? kbe('Started by an automation') : kbe('Started by you') + (wvsNum(st.chat.startedAt) !== null ? ' · ' + wvsTime(st.chat.startedAt) : '')),
            model !== null ? El('span', { className: 'wvs-chip', title: model.provider || '' }, Icon('cpu', 12), ' ', wvsModelName(Object.assign({}, model, { effort: ((Array.isArray(st.moments) ? st.moments : []).filter((x) => x && typeof x.effort === 'string' && x.effort !== '').pop() || {}).effort })) + (st.models.length > 1 ? ' +' + (st.models.length - 1) : '')) : null,
            st.droppedMoments > 0 ? El('span', { className: 'wvs-chip warn' }, kbe('Older moments left out') + ' · ' + st.droppedMoments) : null)
          const head = El('header', { className: 'wvs-top' },
            embedded ? null : El('div', { className: 'wvs-title' },
              El('div', { className: 'wv2-idline' }, kbe('Chat') + (st.chat.title ? ' · ' + st.chat.title : '')),
              El('h1', { className: 'wv2-h1' }, kbe('Journal'))),
            El('div', { className: 'wvs-bar' }, seg,
              mode === 'story' ? El('button', { type: 'button', className: 'wv2-chip' + (ui.ins ? ' on' : ''), 'aria-pressed': ui.ins, onClick: () => set({ ins: !ui.ins }) }, kbe('Insights')) : null,
              El('button', { type: 'button', className: 'wv2-chip' + (ui.share ? ' on' : ''), 'aria-pressed': ui.share, 'data-kb': 'wvs-share-btn', onClick: () => set({ share: !ui.share, shareState: 'idle' }) }, Icon('link', 12), ' ', kbe('Share')),
              El('button', { type: 'button', className: 'wv2-ghost wvs-refresh', 'aria-label': kbe('Refresh'), title: kbe('Refresh'), onClick: () => dPair[1]((d) => Object.assign({}, d, { nonce: d.nonce + 1 })) }, Icon('refresh', 14))))
          if (st.moments.length === 0) {
            return El('div', { className: rootCls }, head, chips, El('section', { className: 'wv2-panel', 'data-kb': 'wvs-empty' }, El('p', { className: 'wvs-muted' }, kbe('Nothing to show yet. The Journal fills in as the chat works.'))))
          }
          const kpis = El(WVSKpis, { story: st })
          const shareSheet = ui.share ? El(WVSShare, { story: st, ui: ui, set: set, logos: logos, sessionId: sessionId }) : null
          if (mode === 'flow') {
            return El('div', { className: rootCls }, head, chips, shareSheet, kpis, El(WVSCrews, { story: st, ui: ui, set: set }), El(WVSFlow, { story: st, ui: ui, set: set, logos: logos }))
          }
          const rows = wvsFeed(st, ui.filter, ui.crew)
          const pg = wvsPage(rows, ui.page, ui.size)
          const selM = ui.sel !== null ? st.moments.filter((m) => m.id === ui.sel)[0] || null : null
          return El('div', { className: rootCls }, head, chips, shareSheet, kpis,
            ui.ins ? El(WVSInsights, { story: st, ui: ui, set: set }) : null,
            El(WVSCrews, { story: st, ui: ui, set: set }),
            El(WVSFilters, { story: st, ui: ui, set: set }),
            El('div', { className: 'wvs-cols' },
              El('section', { className: 'wv2-panel wvs-feed', 'data-kb': 'wvs-feed' },
                El('div', { className: 'wvs-feedh' }, El('h3', { className: 'wv2-h3' }, kbe('Story of this chat')), El('span', { className: 'wv2-hint' }, rows.filter((r) => r.kind !== 'day').length + ' ' + kbe('moments'))),
                rows.length === 0 ? El('p', { className: 'wvs-muted' }, kbe('Nothing matches this filter.')) : El('ul', { className: 'wvs-list' }, pg.rows.map((r) => El(WVSRow, { key: r.id, m: r, story: st, ui: ui, set: set, logos: logos }))),
                El(WVSPager, { pg: pg, size: ui.size, set: set })),
              El('aside', { className: 'wvs-side' },
                El(WVSDeliverables, { story: st, logos: logos }),
                selM !== null ? El(WVSDetail, { m: selM, story: st, logos: logos, ui: ui, set: set }) : null)))
        }

        const WVS_CSS = `
.wvs-classic{display:flex;flex-direction:column;min-height:100%}
.wvs-classic > .wvs-barwrap{flex:0 0 auto;min-height:0;padding:16px 24px 0;gap:8px}
.wvs-classic > .wv2-root:not(.wvs-barwrap){flex:1 1 auto}
.wvs-top{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap}
/* embedded in the Sessions pane of an automation: the pane draws the frame and the padding */
.wv2-root.wvs-embed{padding:0;min-height:0;background:transparent}
.wvs-root.wvs-embed{padding-top:0}
.wvs-classic.wvs-embed > .wvs-barwrap{padding:0 0 10px}
@media (max-width:720px){.wvs-root{padding-top:44px}.wvs-classic > .wvs-barwrap{padding-top:44px}}
.wvs-title{display:flex;flex-direction:column;gap:3px;min-width:0}
.wvs-bar{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
/* The mode selector is the LAST of its bar and the bar sits at the right in every mode (Story, Flow, Advanced, reading): in Advanced it was alone and at the left, in Story and Flow
   it was at the right, so it jumped when the mode changed (owner, 2026-11-19). Its place is now the same whatever the buttons that go with it. */
.wvs-bar > .wvs-seg{order:99}
.wvs-seg{display:inline-flex;border:1px solid var(--wv-line3);border-radius:8px;overflow:hidden}
.wvs-seg button{height:36px;padding:0 14px;border:0;background:transparent;color:var(--wv-mut);font:inherit;font-size:13px;cursor:pointer}
.wvs-seg button:hover{background:var(--wv-hover)}
.wvs-seg button.on{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);font-weight:600}
.wvs-refresh{width:36px;padding:0}
.wvs-muted{font-size:12px;color:var(--wv-mut)}
.wvs-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.wvs-chips.top{gap:8px}
.wvs-chip{display:inline-flex;align-items:center;gap:5px;min-height:24px;padding:2px 9px;border-radius:999px;border:1px solid var(--wv-line3);background:transparent;color:var(--wv-mut);font:inherit;font-size:12px;max-width:100%;text-decoration:none}
.wvs-chip.btn{cursor:pointer}.wvs-chip.btn:hover,.wvs-chip.lnk:hover{background:var(--wv-hover)}
.wvs-chip.warn{border-color:var(--wv-warn);color:var(--wv-warn-ink)}
.wvs-chip.run{border-color:var(--wv-accent);color:var(--wv-accent-ink);background:var(--wv-accent-soft)}
.wvs-chip.lnk{color:var(--wv-ink)}
.wvs-n{margin-inline-start:2px;color:var(--wv-faint);font-variant-numeric:tabular-nums}
.wv2-chip.on .wvs-n{color:inherit}
/* indicateurs */
.wvs-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.wvs-kpi{display:flex;flex-direction:column;gap:2px;padding:12px 14px;background:var(--wv-panel);border:1px solid var(--wv-line);border-radius:10px;min-width:0}
.wvs-kpi.wait{border-color:var(--wv-warn)}.wvs-kpi.err{border-color:var(--wv-err)}
.wvs-kl{font-size:11px;color:var(--wv-mut)}
.wvs-kv{font-size:22px;font-weight:600;line-height:1.15;font-variant-numeric:tabular-nums}
.wvs-ks{font-size:12px;color:var(--wv-mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wvs-kpi.wait .wvs-kv{color:var(--wv-warn-ink)}.wvs-kpi.err .wvs-kv{color:var(--wv-err-ink)}
/* éclairages */
.wvs-ins{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px}
.wvs-card{display:flex;flex-direction:column;gap:10px;padding:14px 16px;background:var(--wv-panel);border:1px solid var(--wv-line);border-radius:10px;min-width:0}
.wvs-card.wide{grid-column:1/-1}
.wvs-ch{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:13px;font-weight:600}
.wvs-ch b{font-weight:600;font-variant-numeric:tabular-nums;color:var(--wv-mut)}
.wvs-area{width:100%;height:96px;display:block}
.wvs-donutrow{display:flex;align-items:center;gap:14px}
.wvs-donut{width:92px;height:92px;flex:none}
.wvs-leg{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px;font-size:12px;min-width:0;flex:1}
.wvs-leg li{display:flex;align-items:center;gap:7px}.wvs-leg i{width:9px;height:9px;border-radius:3px;flex:none}
.wvs-leg span{flex:1;min-width:0;color:var(--wv-mut)}.wvs-leg b{font-weight:500;font-variant-numeric:tabular-nums}
.wvs-bars{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;font-size:12px}
.wvs-bars li{display:grid;grid-template-columns:84px 1fr 28px;align-items:center;gap:8px}
.wvs-bars span{color:var(--wv-mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wvs-bars b{text-align:end;font-weight:500;font-variant-numeric:tabular-nums}
.wvs-bt{height:6px;border-radius:3px;background:var(--wv-line2);overflow:hidden}.wvs-bf{height:100%;border-radius:3px;min-width:2px}
.wvs-gantt{display:flex;flex-direction:column;gap:8px}
.wvs-gr{display:grid;grid-template-columns:120px 1fr;gap:10px;align-items:center;font-size:12px}
.wvs-gr > span{color:var(--wv-mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wvs-gt{position:relative;height:16px;border-radius:5px;background:var(--wv-line2)}.wvs-gb{position:absolute;top:2px;height:12px;border-radius:4px;opacity:.9}
/* équipes */
.wvs-crews{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.wvs-crew{display:flex;flex-direction:column;gap:4px;text-align:start;padding:12px 14px;background:var(--wv-panel);border:1px solid var(--wv-line);border-radius:10px;color:var(--wv-ink);font:inherit;cursor:pointer;min-width:0}
.wvs-crew:hover{background:var(--wv-hover)}.wvs-crew.on{border-color:var(--wv-accent);background:var(--wv-accent-soft)}
.wvs-cn{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:14px;font-weight:600}
.wvs-cs{font-size:12px;color:var(--wv-mut)}
.wvs-pill{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap;background:var(--wv-idle-soft);color:var(--wv-mut)}
.wvs-pill.ok{background:var(--wv-ok-soft);color:var(--wv-ok)}.wvs-pill.wait{background:var(--wv-accent-soft);color:var(--wv-accent-ink)}.wvs-pill.err{background:var(--wv-err-soft);color:var(--wv-err-ink)}
.wvs-filters{display:flex;flex-wrap:wrap;gap:6px}
/* récit */
.wvs-cols{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:12px;align-items:start}
@media (max-width:980px){.wvs-cols{grid-template-columns:1fr}}
.wvs-side{display:flex;flex-direction:column;gap:12px;min-width:0}
.wvs-feedh{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.wvs-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.wvs-day{padding:10px 0 4px;font-size:12px;font-weight:600;color:var(--wv-faint)}
.wvs-row{display:grid;grid-template-columns:42px 32px minmax(0,1fr) auto;gap:12px;align-items:start;padding:12px 8px;border-top:1px solid var(--wv-line);border-radius:6px}
.wvs-day + .wvs-row{border-top:0}
.wvs-row.sel{background:var(--wv-hover)}.wvs-row.bad{background:var(--wv-err-soft)}
.wvs-time{padding-top:7px;font-size:12px;color:var(--wv-mut);font-variant-numeric:tabular-nums}
.wvs-tile{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;flex:none;border-radius:9px;background:var(--wv-box);border:1px solid var(--wv-line2);color:var(--wv-mut);font-size:13px;overflow:hidden}
.wvs-tile.logo{background:#fff;padding:5px}.wvs-tile.logo svg{width:100%;height:100%;display:block}
.wvs-tile.sm{width:26px;height:26px;border-radius:7px}.wvs-tile.sm.logo{padding:4px}
.wvs-tile.k-connector,.wvs-tile.k-crew{color:var(--wv-act-connector)}.wvs-tile.k-skill{color:var(--wv-act-human)}.wvs-tile.k-memory{color:var(--wv-act-checker)}
.wvs-tile.k-handover{color:var(--wv-warn-ink)}.wvs-tile.k-output{color:var(--wv-act-orch)}.wvs-tile.k-message,.wvs-tile.k-trigger{color:var(--wv-ink)}
.wvs-body{display:flex;flex-direction:column;gap:5px;min-width:0}
.wvs-head{display:flex;align-items:baseline;gap:6px;width:100%;padding:0;border:0;background:transparent;color:var(--wv-ink);font:inherit;text-align:start;cursor:pointer;min-height:32px;align-self:stretch}
.wvs-head:focus-visible,.wvs-link:focus-visible,.wvs-crew:focus-visible,.wvs-seg button:focus-visible,.wvs-ib:focus-visible{outline:2px solid var(--wv-accent);outline-offset:2px}
.wvs-actor{font-weight:600;flex:none}
.wvs-dot{width:7px;height:7px;border-radius:50%;flex:none;align-self:center}
.wvs-text{color:var(--wv-ink);min-width:0;overflow-wrap:anywhere}
.wvs-text.clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.wvs-row.sel .wvs-text.clamp{-webkit-line-clamp:unset;display:block}
.wvs-sub{font-size:12px;color:var(--wv-mut);overflow-wrap:anywhere}
.wvs-right{display:flex;flex-direction:column;align-items:flex-end;gap:3px;padding-top:6px;font-size:12px;color:var(--wv-mut);font-variant-numeric:tabular-nums}
.wvs-dur{white-space:nowrap}
.wvs-appr{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.wvs-appr li{display:flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px;padding:7px 10px;border:1px solid var(--wv-line2);border-radius:8px;background:var(--wv-box)}
.wvs-av{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:var(--wv-idle-soft);color:var(--wv-ink);font-size:11px;font-weight:600;flex:none}
.wvs-an{font-weight:600}.wvs-ad,.wvs-at{color:var(--wv-mut);display:inline-flex;align-items:center;gap:4px}.wvs-at{margin-inline-start:auto;font-variant-numeric:tabular-nums}
.wvs-sig{display:inline-flex;align-items:center;gap:4px;color:var(--wv-ok)}.wvs-sig.bad{color:var(--wv-err-ink);font-weight:600}.wvs-sig.off{color:var(--wv-mut)}
.wvs-share{display:flex;flex-direction:column;gap:12px}
.wvs-sws{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:8px}
.wvs-sw{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border:1px solid var(--wv-line2);border-radius:8px;background:var(--wv-box);cursor:pointer}
.wvs-sw input{margin-top:3px;flex:none}.wvs-swt{display:flex;flex-direction:column;gap:2px;min-width:0}.wvs-swt .wvs-muted{font-size:12px}
.wvs-sharego{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.wvs-ok{display:inline-flex;align-items:center;gap:4px;color:var(--wv-ok);font-size:13px}.wvs-bad{color:var(--wv-err-ink);font-size:13px}
.wvs-part{display:flex;flex-direction:column;gap:10px;padding-top:12px;border-top:1px solid var(--wv-line2)}.wvs-h4{margin:0;font-size:13px;font-weight:650;white-space:nowrap}.wvs-part .wvs-feedh{flex-wrap:wrap}
.wvs-linkmake p,.wvs-linkbox p{margin:0}
.wvs-linkmake,.wvs-linkbox{display:flex;flex-direction:column;gap:8px}.wvs-linkrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.wvs-url{flex:1;min-width:200px;padding:6px 10px;border:1px solid var(--wv-line2);border-radius:8px;background:var(--wv-box);color:inherit;font:inherit;font-size:13px}
.wvs-pw{padding:3px 8px;border:1px solid var(--wv-line2);border-radius:6px;background:var(--wv-box);font-size:13px;letter-spacing:.02em;user-select:all}
.wvs-as{font-weight:600}.wvs-as.ok{color:var(--wv-ok)}.wvs-as.wait{color:var(--wv-accent-ink)}.wvs-as.err{color:var(--wv-err-ink)}
.wvs-pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;padding-top:10px;border-top:1px solid var(--wv-line2);font-size:12px;color:var(--wv-mut)}.wvs-pn{font-variant-numeric:tabular-nums}.wvs-pbtns{display:flex;align-items:center;gap:10px}.wvs-pbtns .wv2-ghost{height:30px;padding:0 12px}.wvs-pager button:disabled{opacity:.4;cursor:default}.wvs-psize{display:inline-flex;align-items:center;gap:8px}
/* détail et livrables */
.wvs-dh{display:flex;align-items:center;gap:10px}
.wvs-dt{display:flex;flex-direction:column;min-width:0}.wvs-dk{font-size:11px;color:var(--wv-mut)}.wvs-dn{font-weight:600;overflow-wrap:anywhere}
.wvs-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px;margin:0}
.wvs-facts > div{padding:8px 10px;background:var(--wv-box);border:1px solid var(--wv-line2);border-radius:8px;min-width:0}
.wvs-facts dt{font-size:11px;color:var(--wv-mut)}.wvs-facts dd{margin:0;font-weight:600;font-size:13px;overflow-wrap:anywhere}
.wvs-err{display:flex;flex-direction:column;gap:3px;padding:9px 11px;border:1px solid var(--wv-err);border-radius:8px;background:var(--wv-err-soft);font-size:12px;overflow-wrap:anywhere}.wvs-err b{color:var(--wv-err-ink)}
.wvs-q{font-size:14px;font-weight:500}.wvs-ans{padding:9px 11px;border-radius:8px;background:var(--wv-box);border:1px solid var(--wv-line2);font-size:13px}
.wvs-io{display:flex;flex-direction:column;gap:4px}.wvs-iol{font-size:11px;color:var(--wv-mut)}
.wvs-pre{margin:0;padding:9px 11px;border:1px solid var(--wv-line2);border-radius:8px;background:var(--wv-box);font-family:var(--wv-mono);font-size:11.5px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;max-height:7.6em;overflow:hidden}
.wvs-pre.open{max-height:none}
.wvs-link{align-self:flex-start;padding:2px 0;border:0;background:transparent;color:var(--wv-brand);font:inherit;font-size:12px;cursor:pointer;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere;text-align:start}
.wvs-links{display:flex;flex-direction:column;gap:3px}
.wvs-mem{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.wvs-mem li{display:flex;align-items:center;gap:10px;padding:6px 0;border-top:1px solid var(--wv-line);font-size:12px;min-width:0}
.wvs-mem li:first-child{border-top:0}.wvs-mem li.bad .wvs-mn{color:var(--wv-err-ink)}
.wvs-mn{font-weight:500;overflow-wrap:anywhere;min-width:0;flex:none;max-width:48%}.wvs-mm{color:var(--wv-mut);overflow-wrap:anywhere;min-width:0;flex:1}
.wvs-dc{display:flex;flex-direction:column;min-width:0;flex:1}.wvs-dc .wvs-mn{max-width:none}
.wvs-ib{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;flex:none;border:1px solid var(--wv-line3);border-radius:8px;background:transparent;color:var(--wv-ink);cursor:pointer;text-decoration:none}
.wvs-ib:hover{background:var(--wv-hover)}
/* flux */
.wvs-flow{display:flex;flex-direction:column;gap:10px}
.wvs-ftools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
.wvs-fgrid{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:12px;align-items:start}
@media (max-width:980px){.wvs-fgrid{grid-template-columns:1fr}}
.wvs-finsp{display:flex;flex-direction:column;gap:12px;min-width:0}
`

        /* ── enregistrement : onglet du chat ── */
        ctx.effect(() => styles.insert(WV2_CSS), 'workflows-v2: journal styles')
        ctx.effect(() => styles.insert(WVS_CSS), 'workflows-v2: story styles')
        kbJournalShell = WV2Shell
        ctx.effect(() => slots.inject('conversation.view', () => slots.register(
          { name: 'conversation.view', id: WV2_TYPE, order: 6, label: kbt('wv2.tab') }, WV2Shell)), kbe('workflows-v2: execution journal tab'))
      } catch (wv2Error) {
        try { console.error(kbe('[workflows-v2] tab disabled'), wv2Error) } catch (e2) { /* console indisponible */ }
      }
    })()

