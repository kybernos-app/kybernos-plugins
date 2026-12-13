    // ── « Replay welcome » under About (owner, 2026-11-26: in Assistant nothing led back to the welcome) ──
    // About is the one Settings page every preset shows; the row goes through its seam (`__KB_ABOUT_EXTRA__`, kybernos-maintenance).
    // KB-OB-ABOUT-START
    const KB_OB_ABOUT = {
      en: ['Replay welcome', 'Choose your theme, your goal and your starter kit again.', 'Replay'],
      fr: ['Rejouer l’accueil', 'Choisis de nouveau ton thème, ton but et ton kit de départ.', 'Rejouer'],
      es: ['Repetir la bienvenida', 'Vuelve a elegir tu tema, tu meta y tu kit inicial.', 'Repetir'],
      ar: ['إعادة الترحيب', 'اختر سمتك وهدفك وحزمة البداية من جديد.', 'إعادة'],
    }
    const kbObAboutWords = (lang) => { const l = String(lang).split(/[-_]/)[0]; return KB_OB_ABOUT[l === 'kybernos' ? 'fr' : l] || KB_OB_ABOUT.en }
    /** Shuts Settings (the new chat « Skip » opens would stay behind the dialog), then asks the boot below for the welcome. */
    const kbObReplayFromAbout = (win) => {
      try { win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) } catch (e) { /* no dialog to shut */ }
      try { win.dispatchEvent(new win.CustomEvent('kybernos:onboarding', { detail: { action: 'replay' } })) } catch (e) { /* no events */ }
    }
    const KbReplayWelcome = () => {
      const words = kbObAboutWords(kbLangResolve())
      return h('div', { className: 'kbmz-auto', 'data-kb': 'about-replay', style: { alignItems: 'center' } },
        h('div', { className: 'kbmz-auto-txt' }, h('span', { className: 'kbmz-auto-t' }, words[0]), h('span', { className: 'kbmz-auto-d' }, words[1])),
        h('button', { type: 'button', className: 'kbmz-bouton', 'data-kb': 'about-replay-btn', style: { flex: 'none', minHeight: '44px' }, onClick: () => kbObReplayFromAbout(window) }, words[2]))
    }
    // KB-OB-ABOUT-END
    ;(() => {
      try {
        if (!Array.isArray(window.__KB_ABOUT_EXTRA__)) window.__KB_ABOUT_EXTRA__ = []
        const list = window.__KB_ABOUT_EXTRA__
        for (let i = list.length - 1; i >= 0; i -= 1) if (list[i] !== null && typeof list[i] === 'object' && list[i].id === 'kybernos-welcome') list.splice(i, 1)
        list.push({ id: 'kybernos-welcome', order: 5, component: KbReplayWelcome })
        window.dispatchEvent(new Event('kb-about-extra'))
      } catch (e) { /* no window (test harness) */ }
    })()

    // ── boot: open on a fresh install, and on « Replay » ──
    ;(() => {
      let busy = false
      const win = window
      const env = {
        document,
        window: win,
        fetch: (url, init) => win.fetch(url, init),
        open: (url) => { try { win.open(url, '_blank', 'noopener,noreferrer') } catch (e) { /* popup blocked */ } },
        post: (body) => {
          try {
            return win.fetch('/kybernos/onboarding', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
          } catch (e) { return null }
        },
        // Settings is a dialog of the shell: press its button, then the cell of the page we want (kbOpenSettingsPage).
        openSettings: (names) => kbOpenSettingsPage(names),
      }
      const appLanguage = () => { try { return win.localStorage.getItem('kybernos.theme.lang') } catch (e) { return null } }
      const shellLanguage = () => { try { return String(kbLocaleRead()) } catch (e) { return null } }
      const deviceLanguage = () => { try { return String(win.navigator.language) } catch (e) { return null } }
      // Picked on the phone app's own first screen, which it tells every page before it loads.
      const phoneChoice = () => { try { const v = win.__KB_FIRST_LANG__; return typeof v === 'string' && v !== '' ? v : null } catch (e) { return null } }
      // The language the app is written in (the one picked on the Language page, else the shell's).
      const uiLanguage = () => { try { const l = String(kbLangResolve()).split(/[-_]/)[0]; return l === 'kybernos' ? 'fr' : l } catch (e) { return null } }
      // A true first run keeps what was picked on the way (saved, then the phone app's first screen); a replay follows the app's language.
      const language = (saved, firstRun) => {
        const picked = firstRun === true ? ((typeof saved === 'string' && saved !== '' ? saved : null) || phoneChoice()) : null
        return kbObPickLang(picked || uiLanguage() || appLanguage() || deviceLanguage(), shellLanguage())
      }
      const isDark = () => {
        try {
          const a = kbObIsDark(win.getComputedStyle(document.body).backgroundColor)
          if (a !== null) return a
          const b = kbObIsDark(win.getComputedStyle(document.documentElement).backgroundColor)
          if (b !== null) return b
          return win.matchMedia('(prefers-color-scheme: dark)').matches === true
        } catch (e) { return false }
      }
      // The phone app: kybernos-mobile marks the page with html.kb-app (packages/kybernos-mobile/client.js).
      const phoneApp = () => { try { return document.documentElement.classList.contains('kb-app') } catch (e) { return false } }
      const readSaved = async () => { const j = await kbObGet(env, '/kybernos/onboarding'); return j !== null && j.ok === true ? j : {} }
      /** One wizard at a time. `how` = { standalone, kitOnly } and, for a way to a model alone, { onConnected, sessionId }. */
      const show = async (saved, how) => {
        if (busy) return false
        busy = true
        try {
          const opts = how !== undefined && how !== null ? how : {}
          const [probe, packs] = await Promise.all([kbObProbe(env), kbObLoadPacks(env)])
          const wizard = kbObMount({ ...env, onClose: () => { busy = false }, onConnected: opts.onConnected, sessionId: opts.sessionId })
          const opened = wizard.open({
            ...probe, packs: packs, saved: saved, lang: language(saved.lang, saved.firstRun === true && opts.standalone !== true), dark: isDark(), phone: phoneApp(),
            memoryId: typeof saved.memoryId === 'string' ? saved.memoryId : null,
            standalone: opts.standalone === true, kitOnly: opts.kitOnly === true, kitDomain: opts.kitDomain, appAccount: kbSelShellCap(win.navigator.userAgent, 'account'),
            // Opened for a model alone, a model that already works is not a reason to skip the question.
            ...(opts.standalone === true && opts.kitOnly !== true ? { ready: null } : {}),
          })
          if (opened !== true) busy = false
          return opened === true
        } catch (e) { busy = false; return false }
      }
      kbObStandaloneOpen = (opts) => show({}, {
        standalone: true,
        onConnected: opts !== null && opts !== undefined ? opts.onConnected : undefined,
        sessionId: opts !== null && opts !== undefined && typeof opts.sessionId === 'string' ? opts.sessionId : undefined,
      })
      // The menu wording follows the saved field: read now, and again each time the choice is saved.
      try { win.addEventListener('kb-domain-reload', () => { kbDomainLoad() }); kbDomainLoad() } catch (e) { /* no window (test harness) */ }
      // A fresh install (or a newer wizard version) answers `completed:false`: the first run opens at boot.
      try {
        win.fetch('/kybernos/onboarding', { headers: { accept: 'application/json' } })
          .then((r) => r.json())
          .then(async (j) => {
            if (j === null || j === undefined || j.ok !== true || j.completed !== false) return
            // Drawn again in Assistant: the first run opens on that page. A page that is not drawn again after all still gets it.
            if (j.firstRun === true && (await kbObStartInAssistant(win))) { win.setTimeout(() => show(j), 8000); return }
            show(j)
          })
          .catch(() => { /* an older host: no route, nothing to show */ })
      } catch (e) { /* no fetch (test harness) */ }
      // « Replay » (the button at the top of Kybernos Settings) and the starter kit on its own (`action: 'kit'`, from the pages that suggest it).
      try {
        win.addEventListener('kybernos:onboarding', (ev) => {
          if (ev === null || ev === undefined || ev.detail === null || ev.detail === undefined) return
          if (ev.detail.action === 'kit') { const kitDomain = typeof ev.detail.domain === 'string' ? ev.detail.domain : undefined; readSaved().then((saved) => show(saved, { standalone: true, kitOnly: true, kitDomain })); return }
          if (ev.detail.action !== 'replay') return
          readSaved().then((saved) => {
            const posted = env.post({ action: 'replay' })
            const go = () => show({ ...saved, firstRun: false })
            if (posted !== null && typeof posted.then === 'function') posted.then(go)
            else go()
          })
        })
      } catch (e) { /* no window (test harness) */ }
    })()
    // One owner, prefix `kb-ob-`. No palette of its own: local aliases of the theme's tokens (the fallbacks are the warm greys shown before a
    // theme loads). One accent per field (`--ob-accent`, generated per pack). Logical properties only, so Arabic mirrors by itself.
    const KB_OB_CSS = [
      '.kb-ob-apps{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));align-items:start;gap:8px;margin:4px 0 8px}',
      '.kb-ob-app{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;min-height:56px;padding:8px 10px 8px 12px;box-sizing:border-box;border:1px solid var(--ob-line);border-radius:14px;background:var(--ob-card)}.kb-ob-app>b{flex:1;min-width:0}.kb-ob-app .kb-ob-btn{min-height:36px;padding:0 14px}.kb-ob-app>small,.kb-ob-app>.kb-ob-note{flex-basis:100%;margin:0;text-align:start}',
      '.kb-ob-app[data-state="active"]{border-color:var(--ob-good)}',
      '.kb-ob-app-logo{position:relative;display:grid;place-items:center;width:32px;height:32px;border-radius:8px;background:var(--ob-raised);font-weight:600;overflow:hidden}',
      '.kb-ob-app-logo img{position:absolute;inset:4px;width:24px;height:24px;object-fit:contain}',
      '.kb-ob-app-on{display:inline-flex;align-items:center;gap:6px;color:var(--ob-good);font-size:13px}',
      '.kb-ob-app small{color:var(--ob-sec);font-size:12px}',
      '.kb-ob-extra{display:flex;flex-direction:column;align-items:flex-start;gap:8px;margin:14px 0 0;padding:14px 0 0;border-top:1px solid var(--ob-line)}',
      '.kb-ob-extra p{margin:0}.kb-ob-extra~.kb-ob-primary{margin-top:16px}',
      '.kb-ob{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;box-sizing:border-box;height:100vh;height:100dvh;overflow:hidden;',
      '--ob-bg:var(--dsw-alias-bg-base,#ffffff);--ob-side:var(--dsw-alias-bg-layer-1,#f9fafb);--ob-card:var(--dsw-alias-bg-layer-2,#f5f6f8);--ob-raised:var(--dsw-alias-bg-layer-3,#eceef2);',
      '--ob-line:var(--dsw-alias-border-l2,#e2e5eb);--ob-text:var(--dsw-alias-label-primary,#0f1115);--ob-sec:var(--dsw-alias-label-secondary,#61666b);--ob-bad:var(--dsw-alias-state-error-primary,#b3261e);--ob-good:var(--dsw-alias-state-success-primary,#1e6b4a);',
      '--ob-accent:var(--kybernos-accent,var(--dsw-alias-brand-primary));--ob-solid:var(--ob-text);--ob-on:var(--ob-bg);--ob-ink:var(--ob-text);',
      'background:var(--ob-bg);color:var(--ob-text);font-family:var(--dsw-font-family,Figtree,system-ui,sans-serif);font-size:16px;line-height:1.5;-webkit-font-smoothing:antialiased;text-align:start}',
      '.kb-ob.kb-ob-dark{--ob-bg:var(--dsw-alias-bg-base,#262624);--ob-side:var(--dsw-alias-bg-layer-1,#1f1e1d);--ob-card:var(--dsw-alias-bg-layer-2,#30302e);--ob-raised:var(--dsw-alias-bg-layer-3,#3a3a37);',
      '--ob-line:var(--dsw-alias-border-l2,#3d3d3a);--ob-text:var(--dsw-alias-label-primary,#f2f1ec);--ob-sec:var(--dsw-alias-label-secondary,#a9a79e);--ob-bad:var(--dsw-alias-state-error-primary,#ffb4ab);--ob-good:var(--dsw-alias-state-success-primary,#8fd6b0)}',
      // a field chosen: its colour paints the buttons, the reply pills and the scene
      '.kb-ob[data-field]:not([data-field=""]){--ob-ink:var(--ob-ink-l)}.kb-ob.kb-ob-dark[data-field]:not([data-field=""]){--ob-ink:var(--ob-ink-d)}',
      '.kb-ob [data-pack]{--ob-ink:var(--ob-ink-l)}.kb-ob.kb-ob-dark [data-pack]{--ob-ink:var(--ob-ink-d)}',
      '.kb-ob *{box-sizing:border-box}.kb-ob h1,.kb-ob h2,.kb-ob h3,.kb-ob p,.kb-ob ul,.kb-ob ol{margin:0;padding:0}.kb-ob ul,.kb-ob ol{list-style:none}',
      '.kb-ob button,.kb-ob input,.kb-ob select{font:inherit;color:inherit}.kb-ob button{cursor:pointer}.kb-ob button:disabled{cursor:default;opacity:.55}',
      '.kb-ob :focus-visible{outline:2px solid var(--ob-ink);outline-offset:2px}',
      '.kb-ob-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}',
      // top bar
      '.kb-ob-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex:none;padding-block:max(8px,var(--kb-sat,env(safe-area-inset-top,0px))) 8px;padding-inline:max(16px,env(safe-area-inset-left)) max(16px,env(safe-area-inset-right));border-block-end:1px solid var(--ob-line)}',
      '.kb-ob-name{display:flex;align-items:center;gap:8px;font-size:16px}.kb-ob-brand{display:inline-flex;width:22px;height:24px;flex:none}.kb-ob-brand svg{width:100%;height:100%;fill:currentColor}',
      '.kb-ob-actions{display:flex;align-items:center;gap:8px}',
      '.kb-ob-lang{min-height:44px;padding-inline:12px;border:1px solid var(--ob-line);border-radius:12px;background:var(--ob-bg);font-size:15px}',
      '.kb-ob-top-btn{min-height:44px;padding-inline:14px;border:0;border-radius:12px;background:transparent;color:var(--ob-sec);font-size:15px}.kb-ob-top-btn:hover{color:var(--ob-text);background:var(--ob-card)}',
      // layout: steps, conversation, scene
      '.kb-ob-body{display:flex;flex:1;min-height:0}',
      '.kb-ob-side,.kb-ob-scene{display:none}',
      '.kb-ob-main{flex:1;min-width:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;padding-block:16px calc(32px + env(safe-area-inset-bottom));padding-inline:max(16px,env(safe-area-inset-left)) max(16px,env(safe-area-inset-right))}',
      '.kb-ob-hero{max-width:720px;margin-inline:auto}.kb-ob-hero .kb-ob-scene{display:flex;flex-direction:column;align-items:center;gap:4px;height:152px}.kb-ob-hero .kb-ob-art{height:128px}.kb-ob-hero .kb-ob-caption{display:none}',
      '.kb-ob-thread{max-width:720px;margin-inline:auto;display:flex;flex-direction:column;gap:20px}',
      '.kb-ob-turn{display:flex;flex-direction:column;gap:10px;scroll-margin-block-start:12px}',
      '.kb-ob-who{display:flex;align-items:center;gap:10px;font-size:15px}.kb-ob-face{width:28px;height:28px;flex:none}',
      '.kb-ob-prose{display:flex;flex-direction:column;gap:4px}.kb-ob-prose h1{font-size:24px;line-height:1.25}.kb-ob-prose h2{font-size:19px;line-height:1.3}.kb-ob-prose p{color:var(--ob-sec)}',
      '.kb-ob-choices{padding-block-start:4px}.kb-ob-stack{display:flex;flex-direction:column;gap:10px;align-items:stretch}',
      '.kb-ob-mine{display:flex;justify-content:flex-end}',
      '.kb-ob-reply{max-width:85%;min-height:44px;padding-block:10px;padding-inline:16px;border:0;border-radius:20px;border-end-end-radius:6px;background:var(--ob-solid);color:var(--ob-on);text-align:start;overflow-wrap:anywhere}.kb-ob .kb-ob-reply{color:var(--ob-on)}',
      // buttons, rows, chips
      '.kb-ob-ic{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.kb-ob-ic-solid{fill:currentColor;stroke:none}',
      '.kb-ob[dir="rtl"] .kb-ob-flip{transform:scaleX(-1)}',
      '.kb-ob-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:52px;padding-inline:20px;border:1px solid var(--ob-line);border-radius:999px;background:var(--ob-card);font-weight:600;text-align:center}',
      '.kb-ob-btn:hover:not(:disabled){background:var(--ob-raised)}',
      '.kb-ob .kb-ob-primary{border-color:var(--ob-solid);background:var(--ob-solid);color:var(--ob-on)}.kb-ob .kb-ob-primary:hover:not(:disabled){background:var(--ob-solid);filter:brightness(1.08)}',
      '.kb-ob .kb-ob-link{align-self:center;display:inline-flex;align-items:center;min-height:44px;padding-inline:10px;border:0;background:transparent;color:var(--ob-sec);font-size:15px;text-decoration:underline;text-underline-offset:3px}.kb-ob .kb-ob-link:hover{color:var(--ob-text)}',
      '.kb-ob-row{display:flex;align-items:center;gap:12px;width:100%;min-height:54px;padding-block:8px;padding-inline:12px;border:1px solid var(--ob-line);border-radius:15px;background:var(--ob-card);text-align:start;transition:transform .12s}',
      '.kb-ob-row:hover{background:var(--ob-raised)}.kb-ob-row:active{transform:scale(.985)}.kb-ob-row-slim{min-height:44px}',
      '.kb-ob-row-text{flex:1;min-width:0;display:flex;flex-direction:column}.kb-ob-row-text b{font-weight:600}.kb-ob-row-text small{font-size:14px;color:var(--ob-sec)}',
      '.kb-ob-glyph{display:grid;place-items:center;width:36px;height:36px;flex:none;border-radius:11px;background:var(--ob-raised);color:var(--ob-ink)}',
      // the first question: one photograph a field, all of them at once
      '.kb-ob-fields{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}',
      '.kb-ob-field{display:flex;flex-direction:column;min-width:0;padding:0;border:1px solid var(--ob-line);border-radius:14px;overflow:hidden;background:var(--ob-card);text-align:start;transition:transform .12s}',
      '.kb-ob-field:hover{background:var(--ob-raised);border-color:var(--ob-sec)}.kb-ob-field:active{transform:scale(.985)}.kb-ob-field:focus-visible{outline-offset:1px}',
      '.kb-ob-shot{position:relative;display:grid;place-items:center;width:100%;aspect-ratio:4/3;background:var(--ob-raised);color:var(--ob-ink)}.kb-ob-shot img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 14%}',
      '.kb-ob-field-text{display:flex;flex-direction:column;gap:2px;padding:10px}.kb-ob-field-text b{font-weight:600;font-size:15px;line-height:1.35;overflow-wrap:anywhere}.kb-ob-field-text small{font-size:13px;line-height:1.4;color:var(--ob-sec)}',
      // all ten at once: in a lower window the photographs get shorter before anything has to scroll
      '@media (min-width:840px){.kb-ob-shot{max-height:max(64px,calc((100vh - 430px) / 2))}}',
      '@media (max-width:839px){.kb-ob-fields{grid-template-columns:repeat(4,minmax(0,1fr))}}',
      '@media (min-width:700px) and (max-width:839px){.kb-ob-shot{max-height:max(64px,calc((100vh - 510px) / 3))}}',
      '@media (max-width:699px){.kb-ob-fields{grid-template-columns:repeat(3,minmax(0,1fr))}}',
      // a small screen: two columns, a shorter picture and the name alone
      '@media (max-width:600px){.kb-ob-fields{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.kb-ob-shot{aspect-ratio:12/5}.kb-ob-field-text{padding:6px 10px}.kb-ob-field-text b{font-size:16px;line-height:1.3}.kb-ob-field-text small{display:none}}',
      '.kb-ob-chips{display:flex;flex-wrap:wrap;gap:8px}',
      '.kb-ob-chip{display:inline-flex;align-items:center;gap:8px;min-height:46px;max-width:100%;padding-block:8px;padding-inline:16px;border:1px solid var(--ob-line);border-radius:16px;background:var(--ob-card);text-align:start;transition:transform .12s}',
      '.kb-ob-chip:hover:not(:disabled){background:var(--ob-raised)}.kb-ob-chip:active{transform:scale(.985)}',
      '.kb-ob-chip[aria-pressed="true"]{border-color:var(--ob-ink);background:var(--ob-raised)}',
      '.kb-ob-chip-own{border-style:dashed;background:transparent;color:var(--ob-sec)}',
      // the sign-in by e-mail, and the page of the key
      '.kb-ob[data-step="signin"] .kb-ob-thread{max-width:440px}',
      '.kb-ob-soon{padding:2px 8px;border-radius:999px;background:var(--ob-raised);color:var(--ob-sec);font-size:12px;font-weight:600}',
      // the name and « Soon » stay on one line on a narrow phone
      '.kb-ob .kb-ob-btn[data-ob-soon]{gap:8px;padding-inline:10px;font-size:15px;white-space:nowrap}',
      '.kb-ob-or{display:flex;align-items:center;gap:12px;color:var(--ob-sec);font-size:13px}.kb-ob-or::before,.kb-ob-or::after{content:"";flex:1;height:1px;background:var(--ob-line)}',
      '.kb-ob-mail{display:flex;flex-direction:column;gap:8px}',
      // the same red as the sign-in page it opens (the « brand » colour of the app is near white in the dark theme); a theme may set --kb-cta-red
      '.kb-ob .kb-ob-cta{width:100%;border-color:transparent;background:var(--kb-cta-red,#d92d20);color:#fff}.kb-ob .kb-ob-cta:hover:not(:disabled){background:var(--kb-cta-red,#d92d20);filter:brightness(1.08)}',
      '.kb-ob .kb-ob-fine{font-size:13px;text-align:center}.kb-ob-terms{font-size:13px;color:var(--ob-sec);text-align:center}.kb-ob .kb-ob-doc{color:inherit;text-underline-offset:3px}',
      '.kb-ob-links{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 16px}',
      '.kb-ob-page{max-width:420px;margin-inline:auto;min-height:100%;display:flex;flex-direction:column;justify-content:center;padding-block:48px 8px}',
      '.kb-ob-page .kb-ob-title{font-size:26px;line-height:1.25;text-align:center}.kb-ob-page .kb-ob-note{text-align:center}.kb-ob-page .kb-ob-chips{justify-content:center}',
      '.kb-ob-page .kb-ob-inline{flex-direction:column}.kb-ob-page .kb-ob-inline .kb-ob-input{flex:none}',
      '.kb-ob .kb-ob-back{position:absolute;inset-block-start:max(12px,var(--kb-sat,env(safe-area-inset-top,0px)));inset-inline-start:12px;width:44px;height:44px;border:0;border-radius:12px;background:transparent;font-size:22px}.kb-ob .kb-ob-back:hover{background:var(--ob-card)}.kb-ob[dir="rtl"] .kb-ob-back{transform:scaleX(-1)}',
      '.kb-ob-suggested{border-color:var(--ob-ink)}.kb-ob-chip small{font-size:13px;color:var(--ob-ink)}',
      '.kb-ob-inline{display:flex;flex-wrap:wrap;gap:8px}.kb-ob-inline .kb-ob-input{flex:1;min-width:200px}',
      '.kb-ob-composer{display:flex;flex-direction:column;gap:8px}.kb-ob-composer .kb-ob-send{display:flex;justify-content:flex-end}.kb-ob-found{display:flex;flex-direction:column;gap:8px;padding:14px 16px;border:1px solid var(--ob-line);border-radius:14px}.kb-ob-found-row{display:flex;gap:12px;align-items:baseline}.kb-ob-found-row span{min-width:92px;color:var(--ob-sec);font-size:13px}.kb-ob-area{min-height:96px;padding-block:14px;resize:vertical;font:inherit;line-height:1.45}',
      '.kb-ob-input{width:100%;min-height:52px;padding-inline:16px;border:1px solid var(--ob-line);border-radius:16px;background:var(--ob-card);font-size:16px}',
      '.kb-ob-check{display:flex;align-items:center;gap:10px;min-height:44px}.kb-ob-check input{width:20px;height:20px;accent-color:var(--ob-solid)}',
      '.kb-ob-lead{font-weight:600}.kb-ob-note{font-size:15px;color:var(--ob-sec)}.kb-ob .kb-ob-bad{color:var(--ob-bad)}.kb-ob .kb-ob-good{color:var(--ob-good)}',
      '.kb-ob-pair{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}',
      '.kb-ob-code{display:flex;flex-direction:column;align-items:center;gap:4px;padding:16px;border:1px dashed var(--ob-line);border-radius:16px;background:var(--ob-card)}.kb-ob-code small{font-size:14px;color:var(--ob-sec)}.kb-ob-code b{font-size:28px;letter-spacing:.08em;direction:ltr}',
      '.kb-ob-list{display:flex;flex-direction:column;gap:6px;max-height:280px;overflow-y:auto}',
      '.kb-ob-progress{width:100%;height:8px;accent-color:var(--ob-solid)}',
      '.kb-ob-wait{display:flex;align-items:center;gap:10px;min-height:44px;color:var(--ob-sec);font-size:15px}',
      '.kb-ob-dots{display:inline-flex;gap:5px}.kb-ob-dots i{width:7px;height:7px;border-radius:50%;background:var(--ob-ink);animation:kb-ob-wave 1s ease-in-out infinite}.kb-ob-dots i:nth-child(2){animation-delay:.15s}.kb-ob-dots i:nth-child(3){animation-delay:.3s}',
      // the kit and the first task
      '.kb-ob-kit{display:flex;flex-direction:column;gap:10px;padding:16px;border:1px solid var(--ob-line);border-block-start:3px solid var(--ob-accent);border-radius:18px;background:var(--ob-card)}.kb-ob-kit h3{font-size:17px}',
      '.kb-ob-pills{display:flex;flex-wrap:wrap;gap:6px}.kb-ob-pill{padding-block:4px;padding-inline:10px;border-radius:999px;background:var(--ob-raised);font-size:14px;overflow-wrap:anywhere}.kb-ob-off{background:transparent;border:1px dashed var(--ob-line);color:var(--ob-sec)}',
      '.kb-ob-drawer{display:flex;flex-direction:column}',
      '.kb-ob-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-block:10px;border-block-start:1px solid var(--ob-line)}.kb-ob-item>div{display:flex;flex-direction:column;min-width:0}.kb-ob-item b{font-weight:600;overflow-wrap:anywhere}.kb-ob-item small{font-size:14px;color:var(--ob-sec)}.kb-ob-item .kb-ob-src{font-size:13px}',
      '.kb-ob-switch{position:relative;flex:none;width:52px;height:44px;padding:0;border:0;background:transparent}.kb-ob-switch::before{content:"";position:absolute;inset-block:9px;inset-inline:4px;border-radius:999px;background:var(--ob-line)}',
      '.kb-ob-switch i{position:absolute;inset-block-start:12px;inset-inline-start:7px;width:20px;height:20px;border-radius:50%;background:var(--ob-bg);transition:transform .16s}',
      '.kb-ob-switch[aria-checked="true"]::before{background:var(--ob-solid)}.kb-ob-switch[aria-checked="true"] i{transform:translateX(18px)}.kb-ob[dir="rtl"] .kb-ob-switch[aria-checked="true"] i{transform:translateX(-18px)}',
      '.kb-ob-extra{display:flex;flex-direction:column;gap:6px;padding-block:12px 0;border-block-start:1px solid var(--ob-line)}.kb-ob-extra small{font-size:13px;color:var(--ob-sec)}.kb-ob-guid{font-size:15px;text-align:left}',
      '.kb-ob-task{display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid var(--ob-ink);border-radius:18px;background:color-mix(in srgb,var(--ob-accent) 10%,transparent)}.kb-ob-task p{font-size:17px;overflow-wrap:anywhere}',
      '.kb-ob-failed{display:flex;flex-direction:column;gap:4px}.kb-ob-failed li{font-weight:600}',
      // skipped: « Where to start? »
      // Kaby and the scene
      '.kb-ob-art{width:100%;max-width:360px}.kb-ob-a-soft{fill:var(--ob-accent);opacity:.1}.kb-ob-a-line{fill:none;stroke:var(--ob-ink);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}.kb-ob-a-dash{fill:none;stroke:var(--ob-accent);stroke-width:2;stroke-dasharray:4 7;stroke-linecap:round;opacity:.75}.kb-ob-s-card{fill:var(--ob-card);stroke:var(--ob-line)}',
      '.kb-kaby-classic .kb-ob-k-body{fill:var(--ob-text,var(--dsw-alias-label-primary,#1c1b19));stroke:var(--ob-accent,var(--dsw-alias-brand-kybernos,#f2372a))}.kb-kaby-classic .kb-ob-k-eye{fill:var(--ob-bg,var(--dsw-alias-bg-base,#fff))}.kb-kaby-classic .kb-ob-k-gloss,.kb-kaby-classic .kb-ob-k-smile{stroke:var(--ob-bg,var(--dsw-alias-bg-base,#fff))}.kb-kaby-classic .kb-ob-k-dot,.kb-kaby-classic .kb-ob-k-cheek{fill:var(--ob-accent,var(--dsw-alias-brand-kybernos,#f2372a))}',
      '.kb-kaby-classic .kb-ob-k-shadow{fill:var(--ob-text,var(--dsw-alias-label-primary,#1c1b19))}.kb-k-ring{stroke:var(--ob-accent,var(--dsw-alias-brand-kybernos,#f2372a))}',
      '.kb-ob .kb-ob-bob{animation:kb-ob-bob 4s ease-in-out infinite}.kb-ob .kb-ob-face .kb-ob-bob{animation:none}.kb-ob-prop{animation:kb-ob-rise .45s ease-out both}',
      // splash
      '.kb-ob-splash{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:32px 20px;overflow:auto;text-align:center;outline:0}.kb-ob-splash .kb-ob-wordmark{font-size:20px}.kb-ob-splash h1{margin:0;font-size:32px;line-height:1.15;max-width:640px}.kb-ob-promises{display:grid;grid-template-columns:repeat(2,minmax(0,280px));gap:14px;text-align:start;margin-block:8px}.kb-ob-promise{display:flex;flex-direction:column;gap:6px;padding:16px;border:1px solid var(--ob-line);border-radius:16px;background:var(--ob-card)}.kb-ob-promise p{margin:0;color:var(--ob-sec);font-size:14px;line-height:1.4}@media (max-width:620px){.kb-ob-promises{grid-template-columns:1fr}.kb-ob-splash h1{font-size:26px}}.kb-ob-progress{display:flex;align-items:center;gap:6px;justify-self:center}.kb-ob-progress i{width:8px;height:8px;border-radius:99px;background:var(--ob-line);transition:width .25s,background .25s}.kb-ob-progress i.kb-ob-done{background:var(--ob-text)}.kb-ob-progress i.kb-ob-now{width:24px;background:var(--ob-text)}@media (min-width:1100px){.kb-ob-progress{visibility:hidden}}.kb-ob-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 20px;border-top:1px solid var(--ob-line);background:var(--ob-bg)}.kb-ob-ghost{background:transparent;border-color:transparent}.kb-ob-who-for{padding-bottom:14px;margin-bottom:6px;border-bottom:1px solid var(--ob-line)}.kb-ob-meet{color:var(--ob-sec)}',
      '.kb-ob-mark{display:grid;place-items:center;width:76px;height:76px;border-radius:24px;background:var(--ob-card);border:1px solid var(--ob-line)}.kb-ob-mark .kb-ob-brand{width:36px;height:40px}.kb-ob-dots-brand i{width:9px;height:9px;background:var(--dsw-alias-brand-kybernos,#f2372a)}.kb-ob-splash .kb-ob-btn{min-width:160px}',
      // motion
      '.kb-ob-in{animation:kb-ob-turn .28s ease-out both}',
      '.kb-ob-leaving{animation:kb-ob-leave .22s ease-in forwards;pointer-events:none}',
      '@keyframes kb-ob-turn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
      '@keyframes kb-ob-rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}',
      '@keyframes kb-ob-wave{0%,60%,100%{transform:none;opacity:.5}30%{transform:translateY(-4px);opacity:1}}',
      '@keyframes kb-ob-bob{0%,100%{transform:none}50%{transform:translateY(-4px)}}',
      '@keyframes kb-ob-leave{to{opacity:0;transform:scale(1.01)}}',
      '@media (prefers-reduced-motion:reduce){.kb-ob-in,.kb-ob-leaving,.kb-ob-dots i,.kb-ob-typing i,.kb-ob-bob,.kb-ob-prop{animation:none}.kb-ob-row,.kb-ob-field,.kb-ob-chip,.kb-ob-switch i,.kb-ob-progress i{transition:none}}',
      // wider screens: the scene, then the steps
      '@media (min-width:1000px){.kb-ob-body>.kb-ob-scene{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;width:390px;flex:none;padding:24px;border-inline-start:1px solid var(--ob-line);background:var(--ob-side)}.kb-ob-hero{display:none}',
      '.kb-ob-caption{padding-block:6px;padding-inline:14px;border-radius:999px;background:var(--ob-card);border:1px solid var(--ob-line);font-size:15px;max-width:100%;text-align:center;overflow-wrap:anywhere}}',
      '@media (min-width:1100px){.kb-ob-side{display:flex;flex-direction:column;justify-content:space-between;gap:16px;width:248px;flex:none;padding:20px 16px;border-inline-end:1px solid var(--ob-line);background:var(--ob-side)}',
      '.kb-ob-side ol{display:flex;flex-direction:column;gap:4px}.kb-ob-side li{min-height:40px;display:flex;align-items:center;padding-inline:12px;border-radius:12px;color:var(--ob-sec);font-size:15px}.kb-ob-side li[aria-current="step"]{background:var(--ob-card);color:var(--ob-text);font-weight:600}.kb-ob-side li.kb-ob-past{color:var(--ob-text)}',
      '.kb-ob-card{display:flex;align-items:center;gap:10px;padding:12px;border-radius:14px;background:var(--ob-card)}.kb-ob-card div{display:flex;flex-direction:column}.kb-ob-card small{font-size:13px;color:var(--ob-sec)}.kb-ob-card .kb-ob-face{width:36px;height:36px}.kb-ob-main{padding-block-start:28px}}',
      // phones: bigger text, one column
      '@media (max-width:600px){.kb-ob-name b{display:none}.kb-ob-note,.kb-ob-wait,.kb-ob .kb-ob-link,.kb-ob-row-text small,.kb-ob-item small,.kb-ob-pill{font-size:15.5px}.kb-ob-item .kb-ob-src,.kb-ob-extra small,.kb-ob-chip small{font-size:15.5px}.kb-ob-pair>.kb-ob-btn{flex:1}}',
      '.kb-ob-phone .kb-ob-note,.kb-ob-phone .kb-ob-row-text small{font-size:15.5px}',
      // one centered column of bubbles, as the approved mockup (owner, 2026-12-04): no rail of steps, no drawing beside it
      '.kb-ob .kb-ob-side,.kb-ob .kb-ob-scene,.kb-ob .kb-ob-hero{display:none}',
      '.kb-ob-top{display:grid;grid-template-columns:1fr auto 1fr;border-block-end:0}.kb-ob-top>.kb-ob-actions{justify-self:end}.kb-ob-top .kb-ob-progress{visibility:visible;gap:8px}',
      '.kb-ob-progress i.kb-ob-done,.kb-ob-progress i.kb-ob-now{background:var(--ob-ink)}.kb-ob-progress i.kb-ob-now{width:26px}.kb-ob-progress i.kb-ob-skip{background:transparent;box-shadow:inset 0 0 0 1.5px var(--ob-line)}',
      'progress.kb-ob-progress{display:block}',
      '.kb-ob .kb-ob-main{padding-block-start:12px}',
      '.kb-ob .kb-ob-thread{max-width:760px;gap:14px}.kb-ob[data-step="signin"] .kb-ob-thread{max-width:620px}.kb-ob .kb-ob-thread:has(.kb-ob-fields){max-width:980px}',
      '.kb-ob-turn{gap:12px}.kb-ob-says{display:flex;flex-direction:column;gap:14px}.kb-ob-say{display:flex;gap:12px;align-items:flex-start}',
      '.kb-ob-avatar{flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:11px;background:var(--ob-card);border:1px solid var(--ob-line)}.kb-ob-avatar .kb-ob-brand{width:15px;height:17px}',
      '.kb-ob .kb-ob-top{padding:12px 20px}.kb-ob .kb-ob-name{font-size:17px;font-weight:600;gap:9px}.kb-ob .kb-ob-name .kb-ob-brand{width:20px;height:22px}.kb-ob .kb-ob-lang{min-height:40px;min-width:44px;padding-inline:10px;border-radius:10px;font-size:14px;appearance:none;-webkit-appearance:none;text-align:center}',
      '.kb-ob .kb-ob-top-btn{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding-inline:10px;border-radius:10px;font-size:14px}.kb-ob .kb-ob-top-btn .kb-ob-ic{width:17px;height:17px}.kb-ob-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px}',
      '.kb-ob-online{flex:1;min-height:0;overflow:auto;width:100%;max-width:520px;margin-inline:auto;padding:24px 20px;box-sizing:border-box;display:flex;flex-direction:column;gap:14px;outline:0}.kb-ob-online h2{margin:0;font-size:24px;font-weight:600}.kb-ob-online-card{display:flex;flex-direction:column;gap:12px;padding:18px;border:1px solid var(--ob-line);border-radius:18px;background:var(--ob-card)}.kb-ob-online-card b{font-weight:600}.kb-ob-online-card p{margin:2px 0 0}.kb-ob-online .kb-ob-note{margin:0}',
      'body .kbfb-overlay{z-index:2147483001}',
      '.kb-ob .kb-ob-composer .kb-ob-send{justify-content:flex-start;align-items:center;gap:12px;flex-wrap:wrap}.kb-ob .kb-ob-composer .kb-ob-link{color:var(--ob-text)}.kb-ob .kb-ob-area:focus-visible{outline:0;border-color:var(--ob-sec)}',
      '.kb-ob-bubbles{display:flex;flex-direction:column;align-items:flex-start;gap:6px;flex:1;min-width:0}',
      '.kb-ob-bub{max-width:100%;padding:11px 16px;border-radius:20px;border-start-start-radius:6px;background:var(--ob-card);overflow-wrap:anywhere}.kb-ob-bub b{font-weight:600}',
      '.kb-ob-typing{display:inline-flex;gap:5px;padding:14px 16px}.kb-ob-typing i{width:7px;height:7px;border-radius:50%;background:var(--ob-sec);animation:kb-ob-wave 1s ease-in-out infinite}.kb-ob-typing i:nth-child(2){animation-delay:.15s}.kb-ob-typing i:nth-child(3){animation-delay:.3s}',
      '.kb-ob .kb-ob-choices{display:flex;flex-direction:column;gap:10px;padding-block-start:0;padding-inline-start:46px}.kb-ob-choices .kb-ob-say,.kb-ob-choices .kb-ob-out{margin-inline-start:-46px}',
      '.kb-ob .kb-ob-reply{max-width:80%;border-radius:20px;border-end-end-radius:6px}',
      '.kb-ob .kb-ob-chip{border-radius:999px;min-height:44px}.kb-ob-ck{display:grid;place-items:center;width:18px;height:18px;flex:none;border:1.6px solid var(--ob-sec);border-radius:5px;font-size:12px;line-height:1}.kb-ob-chip[aria-pressed="true"] .kb-ob-ck{background:var(--ob-ink);border-color:var(--ob-ink);color:var(--ob-on)}',
      '.kb-ob .kb-ob-foot{min-height:62px;padding:10px 20px 14px;border-top:0}.kb-ob-foot-r{display:flex;align-items:center;gap:10px}.kb-ob-foot .kb-ob-btn{min-height:48px}.kb-ob-foot .kb-ob-ghost{border:0;font-weight:400;color:var(--ob-sec);padding-inline:12px}.kb-ob-foot .kb-ob-ghost:hover{color:var(--ob-text);background:var(--ob-card)}',
      '.kb-ob-ready{display:flex;gap:14px;align-items:flex-start;padding:18px;border:1px solid var(--ob-line);border-radius:18px;background:var(--ob-card)}.kb-ob-okic{flex:none;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:color-mix(in srgb,var(--ob-good) 18%,transparent);color:var(--ob-good)}',
      '.kb-ob-ready-body{flex:1;display:flex;flex-direction:column;gap:12px;min-width:0}.kb-ob-ready-body>div:first-child b{font-size:17px}.kb-ob-ready-model{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.kb-ob .kb-ob-ready .kb-ob-link{align-self:flex-start;min-height:32px;padding:0;color:var(--ob-ink)}',
      '.kb-ob-badge{padding:3px 10px;border-radius:999px;background:color-mix(in srgb,var(--ob-ink) 14%,transparent);color:var(--ob-ink);font-size:13px;font-weight:600}',
      '.kb-ob-app-group{display:flex;flex-direction:column;gap:8px}.kb-ob-sub{margin-block-start:6px;font-size:13px;font-weight:600;color:var(--ob-sec);letter-spacing:.02em}',
      '.kb-ob .kb-ob-app{min-height:58px;padding:10px 14px;border-radius:15px;gap:6px 12px}.kb-ob-app-text{flex:1 1 140px;min-width:0;display:flex;flex-direction:column}.kb-ob-app-text b{font-weight:600}.kb-ob-app-text small{font-size:14px;color:var(--ob-sec)}',
      '.kb-ob .kb-ob-app-logo{width:36px;height:36px;border-radius:11px;background:#fff;border:1px solid var(--ob-line);color:#111}.kb-ob .kb-ob-app .kb-ob-btn{flex:none;min-height:40px}.kb-ob-app-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px}',
      '.kb-ob-notif{display:flex;gap:12px;align-items:flex-start;max-width:440px;padding:14px;border:1px solid var(--ob-line);border-radius:18px;background:var(--ob-card);box-shadow:0 6px 20px rgba(0,0,0,.06)}.kb-ob-notif>div{flex:1}',
      '.kb-ob-notif-ic{flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:10px;background:#1c1b19;color:#fff}.kb-ob-notif-ic .kb-ob-brand{width:16px;height:18px}.kb-ob-notif-hd{display:flex;justify-content:space-between;gap:10px}.kb-ob-notif-hd small{color:var(--ob-sec)}',
      '.kb-ob-splash{justify-content:flex-start;gap:22px;padding-block-start:24px}.kb-ob .kb-ob-splash h1{font-weight:600}.kb-ob .kb-ob-choices .kb-ob-note{text-align:start}.kb-ob .kb-ob-app-grid .kb-ob-app{min-height:52px;padding:7px 10px}.kb-ob .kb-ob-app-grid .kb-ob-btn{min-height:36px;padding-inline:14px;font-size:14px}.kb-ob .kb-ob-splash:focus,.kb-ob .kb-ob-splash:focus-visible{outline:0}.kb-ob .kb-ob-ready-model .kb-ob-pill{display:inline-flex;align-items:center;min-height:40px;padding:0 16px;border:1px solid var(--ob-line);border-radius:999px;background:var(--ob-bg);font-size:15px}.kb-ob-splash .kb-ob-mark{display:flex;align-items:center;gap:12px;width:auto;height:auto;border:0;border-radius:0;background:none}.kb-ob-splash .kb-ob-mark .kb-ob-brand{width:30px;height:33px}.kb-ob-splash .kb-ob-wordmark{font-size:30px;font-weight:600}',
      '.kb-ob-splash h1{font-size:26px;line-height:1.25}.kb-ob .kb-ob-promises{display:flex;flex-direction:column;gap:16px;width:100%;max-width:560px;margin:0}.kb-ob .kb-ob-promise{display:grid;grid-template-columns:28px 1fr;gap:4px 12px;padding:0;border:0;background:none}.kb-ob-promise .kb-ob-ic{width:22px;height:22px;margin-top:2px}.kb-ob .kb-ob-promise p{grid-column:2;font-size:15px}',
      '@media (max-width:600px){.kb-ob .kb-ob-choices{padding-inline-start:0}.kb-ob-choices .kb-ob-say,.kb-ob-choices .kb-ob-out{margin-inline-start:0}.kb-ob-avatar{display:none}.kb-ob-top{grid-template-columns:auto 1fr auto}.kb-ob .kb-ob-foot{padding:8px 14px 18px}}',
      // the two cards after the first answer sit in the chat, outside the first-run layer
      '.kb-ob-dock{display:flex;flex-direction:column;gap:8px;width:calc(100% - 32px);max-width:748px;margin:0 auto 10px;padding:14px 16px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:15px;max-height:50vh;overflow-y:auto}',
      '.kb-ob-dock-t{font-weight:600}.kb-ob-dock-s{color:var(--dsw-alias-label-secondary);font-size:14px}',
      '.kb-ob-dock-chat{border:0;background:transparent;padding:4px 0;gap:10px}.kb-ob-dock-bub{align-self:flex-start;max-width:100%;padding:11px 16px;border-radius:20px;border-start-start-radius:6px;background:var(--dsw-alias-bg-layer-2)}.kb-ob-dock-bub b{font-weight:600}.kb-ob-dock-chat .kb-ob-dock-btn{min-height:44px}',
      '.kb-ob-dock-skill{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;font-size:14px;padding:10px 12px;border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;color:var(--dsw-alias-label-secondary)}.kb-ob-dock-link{border:0;padding:0;background:none;color:var(--dsw-alias-brand-primary,inherit);font:inherit;text-decoration:underline;cursor:pointer}',
      '.kb-ob-dock-f{display:flex;flex-direction:column;gap:4px;font-size:14px}.kb-ob-dock-f input,.kb-ob-dock-f textarea{min-height:44px;padding:10px 12px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-base);color:inherit;font:inherit;font-size:16px}',
      '.kb-ob-dock-c{display:flex;align-items:center;gap:8px;min-height:44px}.kb-ob-dock-row{display:flex;flex-wrap:wrap;gap:8px}',
      '.kb-ob-dock-btn{min-height:44px;padding:0 18px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer}.kb-ob-dock-btn:disabled{opacity:.55;cursor:default}',
      '.kb-ob-dock-main{border-color:var(--dsw-alias-label-primary);background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base)}',
    ].join('')
    ctx.effect(() => styles.insert(KB_OB_CSS), 'kybernos: onboarding styles')

    // <kb-engine-signin-step>
    // ── The engine's own first-screen step, replaced
    // On a new chat with no model key DSH opens « Get started — Sign in to your DeepSeek account or add an API Key »
    // (slot `settings.onboarding`, step `deepseek-official`). A person of Kybernos has no DeepSeek account, the wizard above
    // has just asked the same question in this product's words (a Kybernos account, a key, a model on this computer), and « later »
    // was an answer: the dialog came back after every reload, over the wizard, and a second « Sign in » sat beside the Kybernos
    // one. The slot's contract: a registrant that reuses a shipped `id` takes that cell, and the lowest priority renders (the shipped
    // entry has 0; the same priority is refused, measured on DSH 0.2.1-alpha.4). This one paints nothing and says at once that the step
    // is done, so the shell moves on. Whoever has no model yet is told by the card in the chat (below), at the moment it matters.
    const KbEngineSignInStep = (props) => {
      const complete = props !== null && props !== undefined && typeof props.complete === 'function' ? props.complete : null
      React.useEffect(() => { if (complete !== null) complete() }, [])
      return null
    }
    try {
      ctx.effect(() => slots.inject('settings.onboarding', () => slots.register(
        { name: 'settings.onboarding', id: 'deepseek-official', order: 0, priority: -1 }, KbEngineSignInStep)), 'kybernos: the engine sign-in step, replaced')
    } catch (kbEngineStepError) { /* an engine without this slot keeps its own dialog: nothing to replace */ }
    // </kb-engine-signin-step>

    // ── « This chat can't answer yet »: the moment the person needs a model
    // The engine's own sentence for a model whose key is missing (`MISSING_CREDENTIAL`) is a developer's: it stays
    // where it is, in the failed turn. Right above the box, this card says it in a person's words and offers the
    // shortest way out: the missing key itself, in one field (the reference is in the engine's sentence), or the
    // ways of the first run (a Kybernos account, a model on this computer) through the wizard's own model step.
    // It lives in `conversation.input.dock` (above the composer; its props carry `useChat` and `inputActions`) and
    // disappears when the person sends again. Texts: the wizard's, in the language of the app (English by default).
    const kbNmLang = () => {
      let appChoice = null
      try { appChoice = window.localStorage.getItem('kybernos.theme.lang') } catch (e) { appChoice = null }
      let shell = null
      try { shell = String(kbLocaleRead()) } catch (e) { shell = null }
      return kbObPickLang(appChoice, shell)
    }
    // The engine's shared model catalog (`ctx.modelDirectories.catalog.store`, the one the picker draws from), or null when this engine does not expose it:
    // then the « no model » card below simply never shows, and the picker keeps its own words.
    const kbCatalogStore = () => {
      try {
        const svc = ctx.get('modelDirectories')
        const store = svc !== null && svc !== undefined && svc.catalog !== null && svc.catalog !== undefined ? svc.catalog.store : null
        return store !== null && store !== undefined && typeof store.getSnapshot === 'function' && typeof store.subscribe === 'function' ? store : null
      } catch (e) { return null }
    }
    // Dismissed « no model » card: gone for the rest of this page (a reload brings it back), so it does not nag on every chat.
    let kbNoModelAway = false
    const KbNeedModel = (props) => {
      const p = props !== null && props !== undefined ? props : {}
      const sid = typeof p.sessionId === 'string' ? p.sessionId : ''
      const useChat = typeof p.useChat === 'function' ? p.useChat : null
      const nodes = useChat !== null ? useChat((c) => { try { return c.nodes.valuesCache } catch (e) { return null } }) : null
      const nav = useChat !== null ? useChat((c) => { try { return c.navigation.current } catch (e) { return null } }) : null
      const need = kbObNeedModel(nodes, nav)
      const stateKey = need === null ? '' : String(need.turn)
      const draftPair = React.useState('')
      const phasePair = React.useState('idle')
      const awayPair = React.useState('')
      const pickedPair = React.useState('')
      const draft = draftPair[0]
      const phase = phasePair[0]
      React.useEffect(() => { draftPair[1](''); phasePair[1]('idle'); pickedPair[1]('') }, [stateKey])
      // Before any failure: the engine's catalog holds no model at all (the picker says « No models available. » and offers nothing).
      const store = React.useMemo(kbCatalogStore, [])
      const catalogPair = React.useState(() => { try { return store === null ? null : store.getSnapshot() } catch (e) { return null } })
      React.useEffect(() => {
        if (store === null) return undefined
        const read = () => { try { catalogPair[1](store.getSnapshot()) } catch (e) { /* keep the last read */ } }
        read()
        let off = null
        try { off = store.subscribe(read) } catch (e) { off = null }
        return () => { try { if (typeof off === 'function') off() } catch (e) { /* the store is gone */ } }
      }, [store])
      const empty = need === null && kbObNoModel(catalogPair[0]) === true
      const hiddenPair = React.useState(kbNoModelAway)
      const accountPair = React.useState(false)
      // The card waits until the person does something (owner's decision Q7, 2026-11-25: « écrire, garder le brouillon, activer au moment d'envoyer »).
      // On a home with no model it used to stand in the middle of a page it said was blank: two buttons of the same weight as the box, before a word.
      // Now it comes when there is a message to answer (a session) or as soon as something is typed, and never before.
      // Re-render on typing (any input anywhere): what the box holds is read at render, never stored, so a draft that survives a remount is
      // seen too. This is the only thing the card's timing depends on.
      const [, kbNmcTick] = React.useState(0)
      React.useEffect(() => {
        if (empty !== true) return undefined
        let alive = true
        fetch('/kybernos-cloud/status', { cache: 'no-store' })
          .then((r) => r.json())
          .then((j) => { if (alive === true && j !== null && typeof j === 'object' && j.connected === true) accountPair[1](true); else if (alive === true) accountPair[1](false) })
          .catch(() => { /* no answer: treated as signed out, the sign-in stays offered */ })
        return () => { alive = false }
      }, [empty])
      React.useEffect(() => {
        if (empty !== true) return undefined
        const bump = () => kbNmcTick((n) => n + 1)
        document.addEventListener('input', bump, true)
        return () => { try { document.removeEventListener('input', bump, true) } catch (e) { /* gone */ } }
      }, [empty])
      // The empty home is recognisable by its hero: the card has no business there until the person types. Anywhere else (a real chat, or a
      // home the person has started writing in) it comes as before.
      const onEmptyHome = (() => { try { return document.querySelector('[data-slot^="conversation.hero."]') !== null } catch (e) { return false } })()
      const kbNmWrote = (() => {
        try {
          const f = document.querySelector('[data-composer-input]')
          if (f === null) return false
          return String(f.innerText !== undefined ? f.innerText : f.textContent || '').trim() !== ''
        } catch (e) { return false }
      })()
      if (empty === true && hiddenPair[0] !== true && (onEmptyHome === false || kbNmWrote === true)) return kbNoModelCard(accountPair[0] === true, () => { kbNoModelAway = true; hiddenPair[1](true) })
      if (need === null || awayPair[0] === stateKey) return null
      const lang = kbNmLang()
      const L = KB_OB_LANGS.find((l) => l.id === lang) || KB_OB_LANGS[0]
      const T = (key, vars) => kbObText(lang, key, vars)
      const seam = (() => { try { const x = window.__KB_MODELS__; return x !== undefined && x !== null && typeof x.saveCredential === 'function' ? x : null } catch (e) { return null } })()
      const canKey = need.ref !== null && seam !== null
      const shape = kbObKeyShape(draft)
      const save = async () => {
        if (shape === null || seam === null || need.ref === null) return
        phasePair[1]('saving')
        let r = null
        try { r = await seam.saveCredential(need.ref, shape) } catch (e) { r = null }
        if (r !== null && r !== undefined && r.ok === true) { draftPair[1](''); phasePair[1]('saved') } else phasePair[1]('fail')
      }
      const putBack = () => { try { kbPrefillDraft(need.prompt, 0, sid) } catch (e) { /* the person types it again */ } phasePair[1]('back') }
      const openWizard = () => {
        if (typeof kbObStandaloneOpen === 'function') {
          kbObStandaloneOpen({
            sessionId: sid !== '' ? sid : undefined,
            onConnected: (kind, picked) => { pickedPair[1](picked !== null && picked !== undefined && typeof picked.model === 'string' ? picked.model : ''); phasePair[1]('connected') },
          })
        }
      }
      const row = (...kids) => h('div', { className: 'kbnm-row' }, ...kids)
      const body = []
      body.push(h('div', { className: 'kbnm-t', key: 't' }, T('nm.t')))
      body.push(h('div', { className: 'kbnm-s', key: 's' }, need.route !== null ? T('nm.s.route', { route: need.route }) : T('nm.s.generic')))
      if (phase === 'connected') {
        body.push(h('div', { className: 'kbnm-ok', key: 'c' }, pickedPair[0] !== '' ? T('nm.connected.set', { model: pickedPair[0] }) : T('nm.connected')))
        body.push(row(h('button', { type: 'button', className: 'kbnm-btn', onClick: putBack, key: 'b' }, T('nm.resend'))))
      } else if (phase === 'saved' || phase === 'back') {
        body.push(h('div', { className: 'kbnm-ok', key: 'o' }, phase === 'back' ? T('nm.resent') : T('nm.saved')))
        if (phase === 'saved') body.push(row(h('button', { type: 'button', className: 'kbnm-btn kbnm-primary', onClick: putBack, key: 'b' }, T('nm.resend'))))
      } else {
        if (canKey) {
          body.push(h('label', { className: 'kbnm-lbl', htmlFor: 'kbnm-key', key: 'l' }, T('nm.field', { route: need.route })))
          body.push(row(
            h('input', {
              id: 'kbnm-key', className: 'kbnm-in' + (phase === 'fail' ? ' err' : ''), type: 'password', value: draft, autoComplete: 'off', spellCheck: false,
              placeholder: T('key.ph'), disabled: phase === 'saving', key: 'i',
              onChange: (ev) => { draftPair[1](ev.target.value); if (phase === 'fail') phasePair[1]('idle') },
              onKeyDown: (ev) => { if (ev.key === 'Enter' && shape !== null) { ev.preventDefault(); save() } },
            }),
            h('button', { type: 'button', className: 'kbnm-btn kbnm-primary', disabled: shape === null || phase === 'saving', onClick: save, key: 'b' }, T('nm.save'))))
          if (phase === 'fail') body.push(h('div', { className: 'kbnm-err', role: 'alert', key: 'e' }, T('key.err.fail')))
          body.push(h('div', { className: 'kbnm-or', key: 'or' }, T('nm.or')))
        }
        body.push(row(
          h('button', { type: 'button', className: 'kbnm-btn', 'data-kb': 'need-model-cloud', onClick: openWizard, key: 'w' }, T('nm.cloud')),
          h('button', { type: 'button', className: 'kbnm-btn', 'data-kb': 'need-model-local', onClick: openWizard, key: 'm' }, T('v.local.t'))))
      }
      return h('div', { className: 'kbnm', dir: L.rtl ? 'rtl' : 'ltr', lang: L.id, 'data-kb': 'need-model', role: 'region', 'aria-label': T('nm.t') },
        h('button', { type: 'button', className: 'kbnm-x', 'aria-label': T('close'), onClick: () => awayPair[1](stateKey) }, '\u00d7'),
        ...body)
    }
    /** The free models of the Kybernos Cloud catalogue (priced $0 in and out, owner decision 2026-12-07), from the card itself: the same sentence and
     *  the same « I understand » as the Free models tab. Shown only to a signed-in person whose catalogue has one; signed out, the card's sign-in is the way. */
    const kbCloudFreeIds = (body) => {
      if (body === null || typeof body !== 'object' || body.ok !== true || body.connected !== true) return null
      const models = body.models !== null && typeof body.models === 'object' ? body.models : {}
      const prices = models.prices !== null && typeof models.prices === 'object' && !Array.isArray(models.prices) ? models.prices : {}
      const known = Array.isArray(models.ids) ? models.ids : null
      const zero = (v) => typeof v === 'string' && /^0+(\.0+)?$/.test(v)
      // A model made only to call tools (Vercel's « toolcall ») cannot hold a conversation: agents may use it, the chat offer does not.
      const chatty = (id) => !/(^|[-_./])tool-?call([-_.]|$)/i.test(id)
      const ids = Object.keys(prices).filter((id) => chatty(id) && Array.isArray(prices[id]) && zero(prices[id][0]) && zero(prices[id][1]) && (known === null || known.indexOf(id) >= 0)).sort()
      return ids.length === 0 ? null : { provider: typeof models.provider === 'string' && models.provider !== '' ? models.provider : 'kybernos', ids }
    }
    const KbFreeOffer = (props) => {
      const T = (key) => kbObText(props.lang, key)
      const ackPair = React.useState(false)
      const phasePair = React.useState('idle')
      const freePair = React.useState(null)
      // The providers the workspace must accept first (server ADR 0048): the card shows the server's sentence and sends its digest back on « Use ».
      const accPair = React.useState([])
      React.useEffect(() => {
        let dead = false
        const getJson = async (path) => { try { return await (await window.fetch(path, { credentials: 'same-origin', headers: { accept: 'application/json' } })).json() } catch (e) { return null } }
        ;(async () => {
          const body = await getJson('/kybernos-cloud/models')
          if (!dead) freePair[1](kbCloudFreeIds(body))
          const acc = await getJson('/kybernos-cloud/llm/acceptances')
          if (!dead) accPair[1](acc !== null && acc.ok === true && Array.isArray(acc.providers) ? acc.providers : [])
        })()
        return () => { dead = true }
      }, [])
      const free = freePair[0]
      if (free === null) return null
      const needed = accPair[0].filter((p) => p !== null && typeof p === 'object' && p.status !== 'accepted' && typeof p.digest === 'string' && Array.isArray(p.models) && p.models.indexOf(free.ids[0]) >= 0)
      const use = async () => {
        phasePair[1]('busy')
        for (const p of needed) {
          let a = null
          try { a = await (await window.fetch('/kybernos-cloud/llm/accept', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider_id: p.provider_id, digest: p.digest }) })).json() } catch (e) { a = null }
          if (a === null || a.ok !== true) { phasePair[1]('fail'); return }
        }
        let r = null
        try { r = await (await window.fetch('/kybernos/model/auto', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: free.provider, model: free.ids[0], chosen: true }) })).json() } catch (e) { r = null }
        phasePair[1](r !== null && r.ok === true && r.switched === true ? 'done' : 'fail')
      }
      if (phasePair[0] === 'done') return h('div', { className: 'kbnm-ok' }, T('nm.connected'))
      return h('div', { className: 'kbnm-free' },
        h('div', { className: 'kbnm-s' }, T('free.s')),
        needed.map((p, i) => (typeof p.statement === 'string' && p.statement !== '' ? h('div', { className: 'kbnm-s', 'data-kb': 'no-model-statement', key: 'st' + i, style: { maxHeight: '120px', overflow: 'auto', fontSize: '12px', whiteSpace: 'pre-wrap' } }, p.statement) : null)),
        h('label', { className: 'kbnm-ack' }, h('input', { type: 'checkbox', checked: ackPair[0], 'data-kb': 'no-model-ack', onChange: (ev) => ackPair[1](ev.target.checked) }), h('span', null, T('free.ack'))),
        h('div', { className: 'kbnm-row' }, h('button', { type: 'button', className: 'kbnm-btn', 'data-kb': 'no-model-free', disabled: ackPair[0] !== true || phasePair[0] === 'busy', onClick: use }, T('nomodel.free'))),
        phasePair[0] === 'fail' ? h('div', { className: 'kbnm-err', role: 'alert' }, T('free.fail')) : null)
    }
    /** The card of a chat with no model at all: a sentence and the ways forward (sign in, add a model, free models). `signedIn`: the account is there, so no sign-in. */
    const kbNoModelCard = (signedIn, dismiss) => {
      const lang = kbNmLang()
      const L = KB_OB_LANGS.find((l) => l.id === lang) || KB_OB_LANGS[0]
      const T = (key, vars) => kbObText(lang, key, vars)
      const signIn = () => { try { window.dispatchEvent(new CustomEvent('kybernos-cloud:open')) } catch (e) { /* the account sheet is not mounted */ } }
      const addModel = () => kbOpenSettingsPage(['kybernos-models', 'models'])
      return h('div', { className: 'kbnm', dir: L.rtl ? 'rtl' : 'ltr', lang: L.id, 'data-kb': 'no-model', role: 'region', 'aria-label': T('nm.none.t') },
        h('button', { type: 'button', className: 'kbnm-x', 'aria-label': T('close'), onClick: dismiss }, '\u00d7'),
        h('div', { className: 'kbnm-t' }, T('nm.none.t')),
        h('div', { className: 'kbnm-s' }, signedIn === true ? T('nm.none.s.in') : T('nm.none.s')),
        h('div', { className: 'kbnm-row' },
          signedIn === true ? null : h('button', { type: 'button', className: 'kbnm-btn kbnm-primary', 'data-kb': 'no-model-signin', onClick: signIn }, T(kbSelShellCap(typeof navigator === 'undefined' ? '' : navigator.userAgent, 'account') ? 'nm.none.link' : 'nm.none.signin')),
          h('button', { type: 'button', className: 'kbnm-btn' + (signedIn === true ? ' kbnm-primary' : ''), 'data-kb': 'no-model-add', onClick: addModel }, T('nm.none.add'))),
        h(KbFreeOffer, { lang: lang }))
    }
    ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
      { name: 'conversation.input.dock', id: 'kybernos-need-model', order: 20 }, KbNeedModel)), 'kybers: “a model is missing” card')

    // ── After the first answer: « Tell Kaby about you », then once the plans
    // Optional, one card at a time, above the box of the chat the first run opened, and only once that chat has answered. Nothing is sent without a
    // press; the plans card shows no price and no form, and never in the phone app (the stores have their own rules).
    const KbObAfter = (props) => {
      const p = props !== null && props !== undefined ? props : {}
      const sid = typeof p.sessionId === 'string' ? p.sessionId : ''
      const useChat = typeof p.useChat === 'function' ? p.useChat : null
      const nodes = useChat !== null ? useChat((c) => { try { return c.nodes.valuesCache } catch (e) { return null } }) : null
      const tickPair = React.useState(0)
      const sitePair = React.useState('')
      const profilePair = React.useState('')
      const wordsPair = React.useState('')
      const learnPair = React.useState(false)
      const phasePair = React.useState('idle')
      React.useEffect(() => {
        const bump = () => tickPair[1]((n) => n + 1)
        window.addEventListener('kb-ob-after', bump)
        return () => window.removeEventListener('kb-ob-after', bump)
      }, [])
      const state = kbObAfterRead(window.localStorage)
      if (state === null || state.sid !== sid || !kbObAnswered(nodes)) return null
      const lang = typeof state.lang === 'string' ? state.lang : kbNmLang()
      const L = KB_OB_LANGS.find((l) => l.id === lang) || KB_OB_LANGS[0]
      const T = (key, vars) => kbObText(lang, key, vars)
      const phone = (() => { try { return document.documentElement.classList.contains('kb-app') } catch (e) { return false } })()
      const upgrade = (() => { try { const u = window.__KB_UPGRADE__; return u !== undefined && u !== null && typeof u.open === 'function' ? u : null } catch (e) { return null } })()
      const move = (value) => { kbObAfterWrite(window.localStorage, value); tickPair[1]((n) => n + 1) }
      const done = () => move(kbObAfterNext(state, phone))
      // The skills added in silence show when they serve: one line above the card, with the way to the Skills page.
      const used = kbObSkillsUsed(nodes)
      const skillLine = used.length === 0 ? null : h('div', { className: 'kb-ob-dock-skill', 'data-kb': 'first-skill' },
        h('span', null, used.length === 1 ? T('skill.used', { name: used[0] }) : T('skill.used.n', { names: used.map((n) => '« ' + n + ' »').join(', ') })),
        h('button', { type: 'button', className: 'kb-ob-dock-link', 'data-kb': 'first-skill-see', onClick: () => kbOpenSettingsPage(['kybernos-skills']) }, T('skill.see')))
      const frame = (name, title, ...kids) => h('div', { className: 'kb-ob-dock', dir: L.rtl ? 'rtl' : 'ltr', lang: L.id, 'data-kb': name, role: 'region', 'aria-label': title }, h('div', { className: 'kb-ob-dock-t' }, title), ...kids)
      const btn = (cls, label, onClick, extra) => h('button', Object.assign({ type: 'button', className: 'kb-ob-dock-btn' + cls, onClick: onClick }, extra), label)
      // The offer reads as the rest of the conversation: Kaby's bubble under the answer, the two replies as chips (the mockup, 2026-12-04).
      const chat = (name, label, ...kids) => h('div', { className: 'kb-ob-dock kb-ob-dock-chat', dir: L.rtl ? 'rtl' : 'ltr', lang: L.id, 'data-kb': name, role: 'region', 'aria-label': label }, ...kids)
      if (state.step === 'auto' && state.auto !== null && typeof state.auto === 'object') {
        const a = state.auto
        const yes = async () => {
          phasePair[1]('busy')
          let r = null
          try { r = await (await window.fetch('/kybernos/tasks', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'create', task: { name: a.name, prompt: a.prompt, schedule: { mode: 'cron', cron: a.cron }, active: true, approvals: 'ask' } }) })).json() } catch (e) { r = null }
          phasePair[1](r !== null && r.ok === true ? 'on' : 'fail')
        }
        if (phasePair[0] === 'on' || phasePair[0] === 'fail') {
          return chat('first-auto', T('auto.t'), skillLine, h('div', { className: 'kb-ob-dock-bub', role: phasePair[0] === 'fail' ? 'alert' : undefined }, T(phasePair[0] === 'on' ? 'auto.on' : 'auto.fail')),
            h('div', { className: 'kb-ob-dock-row' }, btn(' kb-ob-dock-main', T('cont'), () => { phasePair[1]('idle'); done() }, { 'data-kb': 'first-auto-next' })))
        }
        return chat('first-auto', T('auto.t'), skillLine,
          h('div', { className: 'kb-ob-dock-bub' }, h('b', null, T('auto.t')), ' ', T('auto.s', { name: a.name, when: kbObCronLabel(lang, a.cron) })),
          h('div', { className: 'kb-ob-dock-row' },
            btn(' kb-ob-dock-main', T('auto.yes'), yes, { disabled: phasePair[0] === 'busy', 'data-kb': 'first-auto-yes' }),
            btn('', T('auto.no'), done, { 'data-kb': 'first-auto-no' })))
      }
      if (state.step === 'plan') {
        if (upgrade === null || phone) return null
        return frame('first-plan', T('plan.t'), h('div', { className: 'kb-ob-dock-row' },
          btn(' kb-ob-dock-main', T('plan.go'), () => { move(null); try { upgrade.open() } catch (e) { /* no upgrade view */ } }, { 'data-kb': 'first-plan-open' }),
          btn('', T('about.no'), () => move(null), { 'data-kb': 'first-plan-no' })))
      }
      const about = { site: sitePair[0].trim(), profile: profilePair[0].trim(), words: wordsPair[0].trim() }
      const any = about.site !== '' || about.profile !== '' || about.words !== ''
      const pages = about.site !== '' || about.profile !== ''
      const save = async () => {
        phasePair[1]('busy')
        const ask = async (path, body) => { try { return await (await window.fetch(path, body === undefined ? { credentials: 'same-origin', cache: 'no-store' } : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json() } catch (e) { return null } }
        const r = await ask('/kybernos/onboarding', { action: 'about', about: about })
        if (r === null || r.ok !== true) { phasePair[1]('fail'); return }
        if (state.account === true) {
          const text = kbObMemoryText(lang, null, [], null, about)
          if (text !== null) await ask('/kybernos-cloud/memory/add', { kind: 'fact', source: 'taught', pinned: true, content: text })
        }
        if (learnPair[0] === true && pages) {
          const saved = await ask('/kybernos/onboarding')
          const packs = await ask('/kybernos/domains')
          const pack = packs !== null && saved !== null ? kbObPackOf(packs.packs, saved.domain) : null
          let tz = ''
          try { tz = new window.Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch (e) { tz = '' }
          const t = await ask('/kybernos/tasks', { action: 'learn', lang: lang, tz: tz, fieldId: pack !== null ? pack.id : null, field: pack !== null ? kbObPackText(lang, pack.name) : '', goals: pack !== null ? kbObGoalsOf(pack, saved.goals).map((g) => kbObPackText(lang, g.name)) : [], ownGoals: saved !== null && Array.isArray(saved.customGoals) ? saved.customGoals : [], about: about })
          if (t !== null && t.ok === true && t.existed !== true && t.task !== null && typeof t.task === 'object' && typeof t.task.id === 'string') await ask('/kybernos/tasks', { action: 'run-now', id: t.task.id })
        }
        done()
      }
      const field = (name, pair, label, max, long) => h('label', { className: 'kb-ob-dock-f' }, h('span', null, label),
        h(long ? 'textarea' : 'input', { 'data-kb': 'first-about-' + name, value: pair[0], maxLength: max, rows: long ? 2 : undefined, type: long ? undefined : 'text', autoComplete: 'off', onChange: (ev) => pair[1](ev.target.value) }))
      return frame('first-about', T('about.t'), skillLine,
        h('div', { className: 'kb-ob-dock-s' }, T('about.s')),
        field('site', sitePair, T('about.site'), 200, false),
        field('profile', profilePair, T('about.profile'), 200, false),
        field('words', wordsPair, T('about.words'), 600, true),
        pages ? h('label', { className: 'kb-ob-dock-c' }, h('input', { type: 'checkbox', 'data-kb': 'first-about-learn', checked: learnPair[0], onChange: (ev) => learnPair[1](ev.target.checked) }), h('span', null, T('about.learn'))) : null,
        pages && learnPair[0] ? h('div', { className: 'kb-ob-dock-s' }, T('about.learn.note')) : null,
        phasePair[0] === 'fail' ? h('div', { className: 'kb-ob-dock-s', role: 'alert' }, T('about.fail')) : null,
        h('div', { className: 'kb-ob-dock-row' },
          btn(' kb-ob-dock-main', T('about.save'), save, { disabled: !any || phasePair[0] === 'busy', 'data-kb': 'first-about-save' }),
          btn('', T('about.no'), done, { 'data-kb': 'first-about-no' })))
    }
    ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
      { name: 'conversation.input.dock', id: 'kybernos-first-answer', order: 19 }, KbObAfter)), 'kybernos: the cards after the first answer')
    // ── « The model isn't answering right now »: a failed turn whose model was down or busy
    // The engine's red « This turn failed » row prints the server's answer as it came (`502: {"message": …}`): that row is the engine's and stays in the failed turn (no engine
    // patch). This card, above the box and in the same dock, says it in a person's words (the model is down, or busy) and puts the message back on request. It goes when
    // the person sends again, and can be closed.
    const KbModelDown = (props) => {
      const p = props !== null && props !== undefined ? props : {}
      const sid = typeof p.sessionId === 'string' ? p.sessionId : ''
      const useChat = typeof p.useChat === 'function' ? p.useChat : null
      const nodes = useChat !== null ? useChat((c) => { try { return c.nodes.valuesCache } catch (e) { return null } }) : null
      const nav = useChat !== null ? useChat((c) => { try { return c.navigation.current } catch (e) { return null } }) : null
      const down = kbObModelDown(nodes, nav)
      const stateKey = down === null ? '' : String(down.turn)
      const awayPair = React.useState('')
      const phasePair = React.useState('idle')
      React.useEffect(() => { phasePair[1]('idle') }, [stateKey])
      if (down === null || awayPair[0] === stateKey) return null
      const lang = kbNmLang()
      const L = KB_OB_LANGS.find((l) => l.id === lang) || KB_OB_LANGS[0]
      const T = (key, vars) => kbObText(lang, key, vars)
      const which = down.kind === 'busy' ? 'busy' : 'down'
      const title = which === 'busy' ? T('nm.down.t.busy') : T('nm.down.t.down')
      const sentence = which === 'busy' ? T('nm.down.s.busy') : T('nm.down.s.down')
      const putBack = () => { try { kbPrefillDraft(down.prompt, 0, sid) } catch (e) { /* the person types it again */ } phasePair[1]('back') }
      return h('div', { className: 'kbnm', dir: L.rtl ? 'rtl' : 'ltr', lang: L.id, 'data-kb': 'model-down', 'data-kind': which, role: 'region', 'aria-label': title },
        h('button', { type: 'button', className: 'kbnm-x', 'aria-label': T('close'), onClick: () => awayPair[1](stateKey) }, '\u00d7'),
        h('div', { className: 'kbnm-t' }, title),
        h('div', { className: 'kbnm-s' }, sentence),
        phasePair[0] === 'back'
          ? h('div', { className: 'kbnm-ok' }, T('nm.resent'))
          : h('div', { className: 'kbnm-row' }, h('button', { type: 'button', className: 'kbnm-btn kbnm-primary', 'data-kb': 'model-down-resend', onClick: putBack }, T('nm.resend'))))
    }
    ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
      { name: 'conversation.input.dock', id: 'kybernos-model-down', order: 21 }, KbModelDown)), 'kybernos: “the model is not answering” card')
    ctx.effect(() => styles.insert([
      '.kbnm{position:relative;width:calc(100% - 32px);max-width:748px;margin:0 auto 10px;padding:14px 16px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-2);display:flex;flex-direction:column;gap:8px}',
      '.kbnm-t{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary);padding-inline-end:24px}',
      '.kbnm-free{display:flex;flex-direction:column;gap:6px}.kbnm-ack{display:flex;align-items:center;gap:8px;min-height:44px;font-size:13px;color:var(--dsw-alias-label-primary)}',
      '.kbnm-s,.kbnm-or{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
      '.kbnm-lbl{font-size:12.5px;color:var(--dsw-alias-label-secondary);margin-top:2px}',
      '.kbnm-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}',
      '.kbnm-in{flex:1;min-width:180px;height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:13px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;direction:ltr;text-align:start}',
      '.kbnm-in:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}',
      '.kbnm-in.err{border-color:var(--dsw-alias-state-error-primary)}',
      '.kbnm-btn{height:34px;padding:0 14px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-weight:500;cursor:pointer}',
      '.kbnm-btn:hover{border-color:var(--dsw-alias-label-secondary)}',
      '.kbnm-btn[disabled]{opacity:.45;cursor:default}',
      '.kbnm-primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);border-color:transparent}',
      '.kbnm-ok{font-size:13px;color:var(--dsw-alias-state-success-primary)}',
      '.kbnm-err{font-size:12.5px;color:var(--dsw-alias-state-error-primary)}',
      '.kbnm-x{position:absolute;top:8px;inset-inline-end:8px;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:18px;line-height:1;cursor:pointer}',
      '.kbnm-x:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3)}',
      // R-A5-03: a finger needs 44 px, and the 24 px cross measured 24 x 36 on a phone.
      '@media (max-width:700px){.kbnm-x{top:0;inset-inline-end:0;width:44px;height:44px}.kbnm-t{padding-inline-end:44px}}',
      // The card's buttons are the way forward (sign in, add a model, save the key): a finger needs 44 px.
      '@media (max-width:700px){.kbnm-btn{height:44px}}',
    ].join(String.fromCharCode(10))), 'kybers: styles of the “a model is missing” card')

    // ── Le siège du modèle : Kybernos d'abord (28/10/2026)
    // Mesuré dans le moteur (`@deepseek-ai/dsh-client-ui-model-selection`, `orderModelProviders`) : le sélecteur
    // natif ÉPINGLE les groupes DeepSeek en tête (`deepseek-account` 0, `deepseek-official` 1, tous les autres 2),
    // et rien côté déploiement ne peut passer devant — ni l'ordre du catalogue, ni un `headers` de profil. Pour
    // mettre le groupe Kybernos Cloud en premier, il faut donc TENIR le siège du sélecteur : le slot
    // `conversation.input.model` est `single` et le plus petit `priority` rend (le mécanisme déjà utilisé pour le
    // micro, plus haut ; une seconde inscription à la même priorité est REFUSÉE par le registre). On s'inscrit à
    // -1 : notre sélecteur remplace le natif, sans CSS de masquage et sans DOM natif résiduel.
    //
    // Deux règles de tenue : (1) tant que le service `modelDirectories` n'existe pas (moteur plus ancien), on ne
    // s'inscrit PAS — le natif garde sa place ; (2) la sélection, le catalogue et ses erreurs restent ceux du
    // moteur (`directory.select`, `directory.store`), on ne relit rien nous-mêmes. Deux plugins de la maison
    // repèrent le contrôle par `button[aria-label^="Select model"]` (kybernos-auto, kybernos-sessions) : l'aria
    // reste donc en anglais et commence par « Select model », avec le modèle courant, comme le natif.
    //
    // Le haut de la liste dit ce que Kybernos apporte : le groupe `kybernos` (les modèles Cloud) d'abord ; s'il
    // n'est pas là, une ligne dit pourquoi — pas de compte sur cette machine (on se connecte) ou une offre qui
    // n'inclut aucun modèle Kybernos — et ouvre Réglages ▸ Modèles, le seul endroit qui apparie le compte (`kbOpenSettingsPage`, la page « Fournisseurs IA et modèles »).
    // KB-MODELSEL-PURE-BEGIN
    // The seat's pure rules: the group order, the search, the Kybernos band and the effort levels. Self-contained
    // (no ctx, no React, no client helper) so `test-model-seat.mjs` runs this block as written.
    const KB_SEL_KYBERNOS = 'kybernos'
    /** The provider route of « Mon GPU » (gpu-route.mjs `GPU_ROUTE` in kybernos-cloud): the person's own GPU models. */
    const KB_SEL_GPU = 'kybernos-gpu'
    const kbSelSay = (row, lang) => Array.isArray(row) ? (typeof row[lang === 'fr' ? 0 : 1] === 'string' ? row[lang === 'fr' ? 0 : 1] : '') : (typeof row === 'string' ? row : '')
    /** Le groupe Kybernos d'abord, tous les autres dans l'ordre du catalogue. Pure. */
    const kbSelOrder = (groups) => {
      const list = Array.isArray(groups) ? groups.filter((g) => g !== null && typeof g === 'object' && typeof g.id === 'string' && Array.isArray(g.models)) : []
      const kybernos = list.filter((g) => g.id === KB_SEL_KYBERNOS)
      return kybernos.concat(list.filter((g) => g.id !== KB_SEL_KYBERNOS))
    }
    /** Search matches model name, model id, or provider/group name & id; empty query returns all. Pure. */
    const kbSelFilter = (groups, query) => {
      const q = String(query === null || query === undefined ? '' : query).trim().toLowerCase()
      const ordered = kbSelOrder(groups)
      if (q === '') return ordered
      const groupHit = (g) => String(g.name || '').toLowerCase().indexOf(q) >= 0 || String(g.id || '').toLowerCase().indexOf(q) >= 0
      const hit = (m) => String(m !== null && typeof m === 'object' ? m.name || '' : '').toLowerCase().indexOf(q) >= 0 ||
        String(m !== null && typeof m === 'object' ? m.id || '' : '').toLowerCase().indexOf(q) >= 0 ||
        String(m !== null && typeof m === 'object' ? m.provider || '' : '').toLowerCase().indexOf(q) >= 0
      return ordered.map((g) => (groupHit(g) ? g : Object.assign({}, g, { models: g.models.filter(hit) })))
        .filter((g) => g.models.length > 0)
    }
    /** What the top of the list says about Kybernos Cloud: `none` (the group is there), `signin` (no account on this
     *  machine) or `plan` (an account whose plan gives no Kybernos model). `label` is the plan's name as the server writes
     *  it for people (`space_plan.label`), never its key. `cloud` is the host's answer to `/kybernos-cloud/status`,
     *  null until it is read. Pure. */
    const kbSelBand = (groups, cloud) => {
      if (kbSelOrder(groups).some((g) => g.id === KB_SEL_KYBERNOS)) return { kind: 'none' }
      if (cloud === null || typeof cloud !== 'object') return { kind: 'signin' }
      if (cloud.connected !== true) return { kind: 'signin' }
      const state = cloud.state !== null && typeof cloud.state === 'object' ? cloud.state : {}
      const user = state.user !== null && typeof state.user === 'object' ? state.user : {}
      const space = state.space_plan !== null && typeof state.space_plan === 'object' ? state.space_plan : {}
      return { kind: 'plan', plan: typeof user.plan === 'string' && user.plan !== '' ? user.plan : null, label: typeof space.label === 'string' && space.label !== '' ? space.label : null }
    }
    /** Whether the phone's shell lists `name` in the user agent's `KybernosCaps/…` (docs/dev/kaby-mode-shell-contract.md §1c), inside the Kybernos app only. With `signin` the line above says « Sign in for more
     *  models » and the button opens the shell's own sign-in door (`kybernos://signin`); with `plans` the button of the plan line opens the shell's plans screen (`kybernos://plans`), not the Models page of
     *  Settings. Otherwise the line and the button are the ones they always were. Pure. */
    const kbSelShellCap = (userAgent, name) => {
      try {
        const ua = String(userAgent === undefined || userAgent === null ? '' : userAgent)
        if (!/\bKybernosHost\/\S+ \((ios|android)\)/.test(ua)) return false
        const m = /(?:^|\s)KybernosCaps\/([a-z][a-z0-9,-]{0,63})(?=\s|$)/.exec(ua)
        return m !== null && m[1].split(',').indexOf(name) >= 0
      } catch (e) { return false }
    }
    const kbSelShellSignin = (userAgent) => kbSelShellCap(userAgent, 'signin')
    /** Les niveaux de raisonnement d'un modèle tels que le catalogue les expose ; [] s'il n'en prend pas. Pure. */
    const kbSelEfforts = (model) => {
      const r = model !== null && typeof model === 'object' && model.reasoning !== null && typeof model.reasoning === 'object' ? model.reasoning : null
      return r !== null && Array.isArray(r.efforts) ? r.efforts.filter((e) => e !== null && typeof e === 'object' && typeof e.id === 'string') : []
    }
    /** Le nom d'un groupe tel qu'il se lit (`Kybernos Cloud` pour la route). Pure. */
    const kbSelGroupName = (group, lang) => group.id === KB_SEL_KYBERNOS ? kbSelSay(['Kybernos Cloud', 'Kybernos Cloud'], lang)
      : (group.id === KB_SEL_GPU ? kbSelSay(['Mes GPU privés', 'My private GPUs'], lang) : String(group.name || group.id))
    /** A private GPU model's line under its name: where it runs and its context (« GPU A10 · 32k »), read from the route's own
     *  naming (`<model> · <place>`, gpu-route.mjs `routeEntries`) and its declared context window. '' when nothing reads. Pure. */
    const kbSelGpuMeta = (model) => {
      if (model === null || typeof model !== 'object') return ''
      const parts = []
      const name = typeof model.name === 'string' ? model.name : ''
      const cut = name.lastIndexOf(' · ')
      if (cut > 0) parts.push(name.slice(cut + 3))
      const ctx = typeof model.ctx === 'string' && model.ctx !== '' ? model.ctx
        : (typeof model.contextWindow === 'number' && model.contextWindow > 0
          ? (model.contextWindow >= 1048576 ? String(Math.round(model.contextWindow / 1048576 * 10) / 10).replace(/\.0$/, '') + 'M' : String(Math.round(model.contextWindow / 1024)) + 'k')
          : '')
      if (ctx !== '') parts.push(ctx)
      return parts.join(' · ')
    }
    /** The models of the private GPU group, or [] when the route wrote nothing (no GPU yet). Pure. */
    const kbSelGpuModels = (groups) => {
      const g = (Array.isArray(groups) ? groups : []).find((x) => x !== null && typeof x === 'object' && x.id === KB_SEL_GPU)
      return g !== undefined && Array.isArray(g.models) ? g.models : []
    }
    /** « $0.80 / $4 »: what a Cloud model costs per million tokens, read then written, from the server's own two figures; '' unless both read. Pure. */
    const kbSelPrice = (pair) => {
      if (!Array.isArray(pair) || pair.length !== 2) return ''
      const money = (v) => {
        const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : (typeof v === 'number' ? v : NaN)
        if (!Number.isFinite(n) || n < 0) return ''
        return '$' + (Number.isInteger(n) ? String(n) : (n >= 0.1 ? n.toFixed(2) : String(Number(n.toPrecision(2)))))
      }
      const read = money(pair[0])
      const written = money(pair[1])
      return read !== '' && written !== '' ? read + ' / ' + written : ''
    }
    /** The list as it shows without a search: the model in use and the recommended one first, each in a group of its own with no title (`pinned`),
     *  then the other models, none twice. Without a Kybernos group (nothing long to dig through) the list stays as it is. Pure. */
    const kbSelPinned = (groups, current, recommended) => {
      const list = Array.isArray(groups) ? groups : []
      if (!list.some((g) => g.id === KB_SEL_KYBERNOS)) return list
      const top = []
      const pin = (provider, id) => {
        const group = list.find((g) => g.id === provider)
        const model = group === undefined ? undefined : group.models.find((m) => m !== null && typeof m === 'object' && m.id === id)
        if (model !== undefined && !top.some((t) => t.id === provider && t.models[0] === model)) top.push(Object.assign({}, group, { models: [model], pinned: true }))
      }
      if (current !== null && current !== undefined && typeof current === 'object') pin(current.provider, current.model)
      if (typeof recommended === 'string' && recommended !== '') pin(KB_SEL_KYBERNOS, recommended)
      if (top.length === 0) return list
      const rest = list.map((g) => Object.assign({}, g, { models: g.models.filter((m) => !top.some((t) => t.id === g.id && t.models[0] === m)) })).filter((g) => g.models.length > 0)
      return top.concat(rest)
    }
    const KB_EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
    const KB_EFFORT_LABELS = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra High', max: 'Max', ultra: 'Ultra' }
    const KB_EFFORT_RE = /-(low|medium|high|xhigh|max|ultra)$/i
    const kbPrettyModelSlug = (raw) => String(raw || '')
      .replace(/-/g, ' ')
      .replace(/\b(gpt|oss|ai|vl)\b/gi, (x) => x.toUpperCase())
      .replace(/\b(\d+)b\b/gi, '$1B')
      .replace(/\b([a-z])/g, (c) => c.toUpperCase())
      .replace(/\b(\d)\s+(\d)(?!\d|[bk]\b)/gi, '$1.$2')
      .trim()
    /** Groups `-(low|medium|high|xhigh|max|ultra)` variant rows into clean base models with `efforts` + `effortMap` (1:1 T3 Code). Pure. */
    const kbGroupWorkerModels = (models) => {
      if (!Array.isArray(models) || models.length === 0) return []
      // Pre-scan effort groups so standalone `-max` models (e.g. `qwen3-max`, `qwen-vl-max`) are NOT stripped unless sibling efforts exist.
      const siblingEfforts = new Map()
      for (const m of models) {
        if (m === null || typeof m !== 'object' || m.visible === false) continue
        const id = String(m.id || '').trim()
        const match = KB_EFFORT_RE.exec(id)
        if (!match) continue
        const baseId = id.slice(0, -match[0].length)
        const ef = match[1].toLowerCase()
        let set = siblingEfforts.get(baseId)
        if (set === undefined) { set = new Set(); siblingEfforts.set(baseId, set) }
        set.add(ef)
      }
      const byBase = new Map()
      const order = []
      for (const m of models) {
        if (m === null || typeof m !== 'object' || m.visible === false) continue
        const id = String(m.id || '').trim()
        if (id === '') continue
        const match = KB_EFFORT_RE.exec(id)
        const isStandaloneMax = match !== null && match[1].toLowerCase() === 'max' && ((siblingEfforts.get(id.slice(0, -match[0].length)) || new Set()).size < 2)
        if (!match || isStandaloneMax) {
          if (!byBase.has(id)) {
            const ef = Array.isArray(m.efforts) ? m.efforts.filter((x) => KB_EFFORT_ORDER.indexOf(String(x || '').toLowerCase()) >= 0).map((x) => String(x).toLowerCase()) : []
            ef.sort((a, b) => KB_EFFORT_ORDER.indexOf(a) - KB_EFFORT_ORDER.indexOf(b))
            const defEf = ef.length > 0 ? (ef.indexOf(String(m.defaultEffort || '').toLowerCase()) >= 0 ? String(m.defaultEffort).toLowerCase() : (ef.indexOf('medium') >= 0 ? 'medium' : (ef.indexOf('high') >= 0 ? 'high' : ef[0]))) : ''
            const rawLbl = String(m.label || m.name || id).trim()
            byBase.set(id, Object.assign({}, m, { id: id, label: rawLbl === id && /-/.test(id) ? kbPrettyModelSlug(id) : rawLbl, efforts: ef, defaultEffort: defEf }))
            order.push(id)
          }
          continue
        }
        const ef = match[1].toLowerCase()
        const baseId = id.slice(0, -match[0].length)
        const rawLbl = String(m.label || m.name || id).trim()
        const cleanLbl = rawLbl === id
          ? kbPrettyModelSlug(baseId)
          : rawLbl.replace(/\s*\((low|medium|high|xhigh|extra high|max|ultra)\)\s*$/i, '').replace(KB_EFFORT_RE, '').trim() || kbPrettyModelSlug(baseId)
        let g = byBase.get(baseId)
        if (g === undefined) {
          g = Object.assign({}, m, { id: baseId, label: cleanLbl, efforts: [], defaultEffort: '', effortMap: {} })
          byBase.set(baseId, g)
          order.push(baseId)
        }
        if (g.efforts.indexOf(ef) < 0) g.efforts.push(ef)
        g.effortMap[ef] = id
        if (m.isDefault === true) g.isDefault = true
        if (m.favorite === true) g.favorite = true
      }
      return order.map((k) => {
        const g = byBase.get(k)
        if (Array.isArray(g.efforts) && g.efforts.length > 0) {
          g.efforts.sort((a, b) => KB_EFFORT_ORDER.indexOf(a) - KB_EFFORT_ORDER.indexOf(b))
          if (!g.defaultEffort || g.efforts.indexOf(g.defaultEffort) < 0) {
            g.defaultEffort = g.efforts.indexOf('medium') >= 0 ? 'medium' : (g.efforts.indexOf('high') >= 0 ? 'high' : g.efforts[0])
          }
        }
        return g
      })
    }
    const KB_WORKER_SEL_KEY = 'kb.composer.workerSel.v1'
    /** Reads the session's cached Composer worker selection; ignores untagged legacy or foreign-session entries when sessionId is known. */
    const kbSelReadLocalWorker = (storage, sessionId) => {
      try {
        if (storage === null || storage === undefined || typeof storage.getItem !== 'function') return null
        const raw = storage.getItem(KB_WORKER_SEL_KEY)
        const parsed = raw ? JSON.parse(raw) : null
        if (parsed === null || typeof parsed !== 'object' || typeof parsed.workerId !== 'string' || parsed.workerId === '' || typeof parsed.modelId !== 'string') return null
        const sid = typeof sessionId === 'string' ? sessionId : ''
        const parsedSid = typeof parsed.sessionId === 'string' ? parsed.sessionId : ''
        if (sid !== '' && parsedSid !== sid) return null
        return parsed
      } catch (e) { return null }
    }
    /** Removes cached Composer worker selection only if untagged or owned by this session (never wipes another session's entry). */
    const kbSelClearLocalWorker = (storage, sessionId) => {
      try {
        if (storage === null || storage === undefined || typeof storage.removeItem !== 'function') return false
        const sid = typeof sessionId === 'string' ? sessionId : ''
        if (sid !== '' && typeof storage.getItem === 'function') {
          const raw = storage.getItem(KB_WORKER_SEL_KEY)
          if (raw) {
            try {
              const parsed = JSON.parse(raw)
              const parsedSid = parsed !== null && typeof parsed === 'object' && typeof parsed.sessionId === 'string' ? parsed.sessionId : ''
              if (parsedSid !== '' && parsedSid !== sid) return false
            } catch (e) { /* corrupt entry: remove it */ }
          }
        }
        storage.removeItem(KB_WORKER_SEL_KEY)
        return true
      } catch (e) { return false }
    }
    const kbSelBaseDiverged = (workerSel, current) => {
      if (workerSel === null || workerSel === undefined || typeof workerSel !== 'object') return false
      if (current === null || current === undefined || typeof current !== 'object') return false
      const bp = typeof workerSel.baseProvider === 'string' ? workerSel.baseProvider : ''
      const bm = typeof workerSel.baseModel === 'string' ? workerSel.baseModel : ''
      const cp = typeof current.provider === 'string' ? current.provider : ''
      const cm = typeof current.model === 'string' ? current.model : ''
      if (bp !== '' && cp !== '' && cp !== bp) return true
      if (bm !== '' && cm !== '' && cm !== bm) return true
      return false
    }
    /** Reconciles local Composer state against the host's authoritative GET /kybernos-workers/active-worker response. */
    const kbSelReconcileHostWorker = (hostActive, sessionId, current) => {
      if (hostActive === null || hostActive === undefined || typeof hostActive !== 'object' || typeof hostActive.workerId !== 'string' || hostActive.workerId === '') {
        return { action: 'clear-local' }
      }
      const sid = typeof sessionId === 'string' ? sessionId : ''
      const hostSid = typeof hostActive.sessionId === 'string' ? hostActive.sessionId : ''
      if (sid !== '' && hostSid !== '' && hostSid !== sid) {
        return { action: 'clear-local' }
      }
      if (kbSelBaseDiverged(hostActive, current)) {
        return { action: 'clear-both' }
      }
      return { action: 'keep', active: hostActive }
    }
    /** Determines whether a store snapshot transition should clear the active Composer worker selection. */
    const kbSelShouldClearWorkerOnSnap = (workerSel, prevKey, snap, ownPick) => {
      if (workerSel === null || workerSel === undefined || typeof workerSel !== 'object') return false
      if (snap === null || snap === undefined || typeof snap !== 'object') return false
      if (snap.status === 'selecting' && ownPick !== true) return true
      const cur = snap.current !== null && typeof snap.current === 'object' ? snap.current : null
      if (kbSelBaseDiverged(workerSel, cur)) return true
      const nextKey = cur !== null ? String(cur.provider || '') + '/' + String(cur.model || '') : ''
      if (typeof prevKey === 'string' && prevKey !== '' && nextKey !== '' && nextKey !== prevKey) return true
      return false
    }
    /** A Cloud model the server prices at nothing, read and written: a free model, offered with a daily quota (owner decision 2026-12-07). A price that does not read is never free. Pure. */
    const kbSelFree = (pair) => Array.isArray(pair) && pair.length === 2 && pair.every((v) => typeof v === 'string' && /^0+(\.0+)?$/.test(v.trim()))
    /** The Kybernos group cut in two: its free models first, under their own title (`tier: 'free'`), then the paid ones (`tier: 'paid'`). A group with no free
     *  model, a pinned group and every other route stay as they are. Pure. */
    const kbSelSplitFree = (groups, prices) => {
      const p = prices !== null && typeof prices === 'object' ? prices : {}
      const out = []
      for (const g of Array.isArray(groups) ? groups : []) {
        if (g === null || typeof g !== 'object' || g.id !== KB_SEL_KYBERNOS || g.pinned === true || !Array.isArray(g.models)) { out.push(g); continue }
        const free = g.models.filter((m) => m !== null && typeof m === 'object' && kbSelFree(p[m.id]))
        if (free.length === 0) { out.push(g); continue }
        const paid = g.models.filter((m) => free.indexOf(m) < 0)
        out.push(Object.assign({}, g, { models: free, tier: 'free' }))
        if (paid.length > 0) out.push(Object.assign({}, g, { models: paid, tier: 'paid' }))
      }
      return out
    }
    /** The title of a Kybernos group once cut in two; '' for any other group. Pure. */
    const kbSelTierName = (group, lang) => group !== null && typeof group === 'object' && group.id === KB_SEL_KYBERNOS
      ? (group.tier === 'free' ? kbSelSay(['Modèles gratuits · avec quota', 'Free models · with a quota'], lang) : (group.tier === 'paid' ? kbSelSay(['Modèles payants · sur le budget', 'Paid models · from the budget'], lang) : ''))
      : ''
    /** The providers the workspace must still accept before `modelId` answers (server ADR 0048), read from `/kybernos-cloud/llm/acceptances`: only those
     *  with a digest to send back. [] when the answer does not read: the server stays the judge and its refusal is shown. Pure. */
    const kbSelToAccept = (body, modelId) => {
      if (body === null || typeof body !== 'object' || body.ok !== true || !Array.isArray(body.providers)) return []
      return body.providers.filter((x) => x !== null && typeof x === 'object' && x.status !== 'accepted' && typeof x.provider_id === 'string' &&
        typeof x.digest === 'string' && /^[0-9a-f]{64}$/.test(x.digest) && Array.isArray(x.models) && x.models.indexOf(modelId) >= 0)
    }
    // KB-MODELSEL-PURE-END

    /** Le sélecteur lui-même. Il ne lit que le catalogue partagé du moteur et ne sélectionne que par lui.
     *  Les props utiles viennent du `inject` de l'inscription (`store`, `load`, `select`), pas des props du
     *  propriétaire : le propriétaire du slot d'un contrôle de composer ne passe que `locked` — c'est bien pour
     *  cela que le moteur expose un `inject(sessionId)` (mesuré sur le sélecteur natif, même signature). */
    // The model name in the chip shows WHOLE: when it is cut (the free width between « + » and send is narrow, and a phone's own text scale makes 15 px read as ~17), the label steps down one pixel at a
    // time, 15 → 12 px, until the name fits; only below 12 px does the ellipsis stay. The size is set inline with !important so it beats the Theme's 15 px, and it is taken off first so a wider screen or
    // a shorter name goes back to the Theme's size. Returns the size that was left inline ('' when none).
    const kbSelFitLabel = (el, floor) => {
      if (el === null || el === undefined || typeof el.style !== 'object' || el.style === null) return ''
      const over = () => el.scrollWidth > el.clientWidth + 1
      el.style.removeProperty('font-size')
      if (el.clientWidth <= 0 || over() !== true) return ''
      let from = 15
      try { from = Math.floor(parseFloat(window.getComputedStyle(el).fontSize)) || 15 } catch (e) { from = 15 }
      const min = typeof floor === 'number' ? floor : 12
      for (let s = from - 1; s >= min; s--) {
        el.style.setProperty('font-size', s + 'px', 'important')
        if (over() !== true) return s + 'px'
      }
      return min + 'px'
    }
    const KbModelSeat = (props) => {
      const p = props !== null && props !== undefined ? props : {}
      const lang = kbMarketLang()
      const say = (row) => marketSay(row, lang)
      const sessionId = typeof p.sessionId === 'string' ? p.sessionId : ''
      const store = p.store !== null && p.store !== undefined && typeof p.store.getSnapshot === 'function' ? p.store : null
      const load = typeof p.load === 'function' ? p.load : null
      const select = typeof p.select === 'function' ? p.select : null
      const [snap, setSnap] = React.useState(() => { try { return store === null ? null : store.getSnapshot() } catch (e) { return null } })
      const [open, setOpen] = React.useState(false)
      const [box, setBox] = React.useState(null)
      const [query, setQuery] = React.useState('')
      const [cloud, setCloud] = React.useState(null)
      const [harness, setHarness] = React.useState(null)
      const [wkState, setWkState] = React.useState(null)
      const [rail, setRail] = React.useState('kybernos')
      const [hovered, setHovered] = React.useState(null)
      const [railTip, setRailTip] = React.useState(null)
      const [skillTip, setSkillTip] = React.useState(null)
      const [workerSel, setWorkerSel] = React.useState(() => kbSelReadLocalWorker(typeof window !== 'undefined' ? window.localStorage : null, sessionId))
      const [favs, setFavs] = React.useState(() => {
        try {
          const raw = window.localStorage.getItem('kb.model.favorites.v1')
          const arr = raw ? JSON.parse(raw) : []
          return Array.isArray(arr) ? arr : []
        } catch (e) { return [] }
      })
      const [busy, setBusy] = React.useState(false)
      const [err, setErr] = React.useState('')
      // A free model picked whose provider the workspace has not accepted yet: `{ model, providers, ack }`, shown in place of the list until « Use » or « Cancel ».
      const [consent, setConsent] = React.useState(null)
      const rootRef = React.useRef(null)
      const searchRef = React.useRef(null)
      const labelRef = React.useRef(null)
      // Fit the name in the chip after each paint and when the window or the chip changes size (keyboard, rotation, the person's text scale).
      React.useEffect(() => {
        const el = labelRef.current
        if (el === null) return undefined
        const fit = () => { try { kbSelFitLabel(el) } catch (e) { /* the Theme's size stays */ } }
        fit()
        let ro = null
        try { if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(fit); ro.observe(el.parentElement !== null ? el.parentElement : el) } } catch (e) { ro = null }
        window.addEventListener('resize', fit)
        return () => { window.removeEventListener('resize', fit); try { if (ro !== null) ro.disconnect() } catch (e) { /* gone */ } }
      })
      React.useEffect(() => {
        if (store === null) return undefined
        const read = () => { try { setSnap(store.getSnapshot()) } catch (e) { /* la dernière lecture reste */ } }
        read()
        let off = null
        try { off = store.subscribe(read) } catch (e) { off = null }
        return () => { try { if (typeof off === 'function') off() } catch (e) { /* store parti */ } }
      }, [store])
      const openMenu = () => {
        // Le catalogue se rafraîchit à l'ouverture (le moteur partage une lecture en vol : aucune requête de plus).
        if (load !== null) { try { const p2 = load(); if (p2 !== null && p2 !== undefined && typeof p2.catch === 'function') p2.catch(() => {}) } catch (e) { /* statut porté par le store */ } }
        let rect = null
        let anchorRight = null
        try {
          rect = rootRef.current === null ? null : rootRef.current.getBoundingClientRect()
          const dock = rootRef.current !== null && typeof rootRef.current.closest === 'function' ? rootRef.current.closest('[data-composer-dock]') : null
          const composerBox = dock !== null && dock.parentElement !== null ? dock.parentElement : dock
          if (composerBox !== null) {
            const cr = composerBox.getBoundingClientRect()
            if (cr.width >= 320) anchorRight = Math.round(cr.right)
          }
        } catch (e) { rect = null }
        // Anchor the 3-pane picker squarely ABOVE the composer box (right-aligned to the composer's right edge)
        // rather than jutting out past the send button into empty space.
        const vw = window.innerWidth || 1200
        const estW = Math.min(640, Math.max(300, vw - 24))
        const targetRight = anchorRight !== null ? Math.min(vw - 16, anchorRight) : (rect !== null ? Math.min(vw - 16, Math.round(rect.right + 96)) : vw - 16)
        const desiredLeft = Math.max(16, Math.min(Math.round(targetRight - estW), Math.round(vw - 16 - estW)))
        const room = rect === null ? 380 : Math.max(200, Math.min(396, Math.round(rect.top - 56)))
        setBox(rect === null ? null : { left: desiredLeft, targetRight: targetRight, bottom: Math.round((window.innerHeight || 0) - rect.top + 8), maxH: room })
        setRailTip(null)
        setHovered(null)
        setRail(workerSel !== null ? 'wk:' + workerSel.workerId : 'kybernos')
        setErr('')
        setQuery('')
        setConsent(null)
        setOpen(true)
      }
      React.useEffect(() => {
        if (open !== true || cloud !== null) return undefined
        let gone = false
        fetch('/kybernos-cloud/status', { headers: { accept: 'application/json' } })
          .then((r) => r.json())
          .then((j) => { if (gone !== true) setCloud(j !== null && typeof j === 'object' ? j : {}) })
          .catch(() => { if (gone !== true) setCloud({}) })
        return () => { gone = true }
      }, [open, cloud])
      React.useEffect(() => {
        const onUpdated = (ev) => {
          const next = ev !== null && ev !== undefined && ev.detail !== null && typeof ev.detail === 'object' ? ev.detail : null
          if (next !== null) setHarness(next)
        }
        window.addEventListener('kb:harness-updated', onUpdated)
        return () => window.removeEventListener('kb:harness-updated', onUpdated)
      }, [])
      React.useEffect(() => {
        if (open !== true) return undefined
        let gone = false
        fetch('/kybernos-workers/harness', { cache: 'no-store', headers: { accept: 'application/json' } })
          .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
          .then((j) => {
            if (gone !== true && j !== null && j !== undefined && j.ok === true && j.harness !== null && typeof j.harness === 'object') {
              setHarness(j.harness)
            }
          })
          .catch(() => { /* optional workers plugin */ })
        fetch('/kybernos-workers/state', { cache: 'no-store', headers: { accept: 'application/json' } })
          .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
          .then((j) => {
            if (gone !== true && j !== null && j !== undefined && j.ok === true) {
              setWkState(j)
              if (j.harness !== null && typeof j.harness === 'object') {
                setHarness((prev) => (prev === null || (typeof j.harness.revision === 'number' && typeof prev.revision === 'number' && j.harness.revision >= prev.revision)) ? j.harness : prev)
              }
            }
          })
          .catch(() => { /* optional workers plugin */ })
        return () => { gone = true }
      }, [open])
      const toggleSeatFav = (kind, ownerId, modelId, ev) => {
        if (ev !== null && ev !== undefined && typeof ev.stopPropagation === 'function') ev.stopPropagation()
        const key = kind + '|' + ownerId + '|' + modelId
        setFavs((prev) => {
          const next = prev.indexOf(key) >= 0 ? prev.filter((x) => x !== key) : prev.concat([key])
          try { window.localStorage.setItem('kb.model.favorites.v1', JSON.stringify(next.slice(0, 64))) } catch (e) { /* storage optional */ }
          return next
        })
        if (harness !== null && typeof harness.revision === 'number') {
          fetch('/kybernos-workers/harness/policy', {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ kind: 'favorite', targetKind: kind, ownerId: ownerId, modelId: modelId, expectedRevision: harness.revision })
          })
            .then((r) => (r !== null && r !== undefined ? r.json() : null))
            .then((j) => { if (j !== null && j !== undefined && j.ok === true && j.harness !== null) setHarness(j.harness) })
            .catch(() => { /* optional */ })
        }
      }
      React.useEffect(() => {
        if (open !== true) return undefined
        const onDown = (ev) => {
          const node = rootRef.current
          if (node !== null && ev.target instanceof Node && node.contains(ev.target) !== true) setOpen(false)
        }
        const onKey = (ev) => { if (ev.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return () => {
          document.removeEventListener('mousedown', onDown, true)
          document.removeEventListener('keydown', onKey, true)
        }
      }, [open])
      // The search field takes the focus when the menu opens, except on a touch screen: the on-screen keyboard would rise at once and cover half of
      // the list (seen on a real phone, 2026-11-07). A person who wants to search taps the field.
      React.useEffect(() => {
        if (open !== true || searchRef.current === null) return
        let touch = false
        try { touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches === true } catch (e) { touch = false }
        if (touch === true) return
        try { searchRef.current.focus() } catch (e) { /* not focusable */ }
      }, [open])
      // Le menu est en `position: fixed` : une ancre près du bord droit le poussait hors de la fenêtre (mesuré à
      // 390 px de large). Une fois la largeur réelle connue, on ramène l'arête gauche dans le viewport.
      React.useEffect(() => {
        if (open !== true || box === null) return
        const node = rootRef.current === null ? null : rootRef.current.querySelector('.kbmsl-menu')
        if (node === null) return
        const mr = node.getBoundingClientRect()
        const vw = window.innerWidth || 0
        const wantRight = typeof box.targetRight === 'number' ? Math.min(vw - 16, box.targetRight) : (vw - 16)
        let nextLeft = box.left
        if (vw > 0 && mr.right > wantRight + 2) nextLeft = box.left - Math.round(mr.right - wantRight)
        else if (mr.left < 16) nextLeft = box.left + Math.ceil(16 - mr.left)
        if (Math.abs(nextLeft - box.left) > 1) setBox(Object.assign({}, box, { left: nextLeft }))
      }, [open, box])
      const groups = snap !== null && Array.isArray(snap.groups) ? snap.groups : []
      const current = snap !== null && snap.current !== null && typeof snap.current === 'object' ? snap.current : null
      // The current model is looked up in ITS provider's group first: the same id in two groups (« qwen3-coder-30b-a3b » in the Kybernos cloud catalogue and in
      // « Mon GPU ») named the chosen GPU model after the cloud one (2026-12-11).
      const findIn = (list) => list.reduce((found, g) => found !== null ? found : (Array.isArray(g.models) ? g.models : []).reduce((hit, m) => hit !== null ? hit : (m.id === current.model ? m : null), null), null)
      const currentModel = current === null ? null : (findIn(groups.filter((g) => g.id === current.provider)) || findIn(groups))
      const llmCurrentName = currentModel !== null && typeof currentModel.name === 'string' && currentModel.name !== '' ? currentModel.name : (current !== null && typeof current.model === 'string' ? current.model : '')
      // The effort caption: the engine fills `retainedEffort` only while the saved model is missing from the catalogue, so for a model that IS
      // there the caption is the name of the saved level, else of the model's default level (owner, 2026-12-10: « the thinking mode disappears »).
      const effortName = (() => {
        if (snap !== null && typeof snap.retainedEffort === 'string' && snap.retainedEffort !== '') return snap.retainedEffort
        const levels = currentModel === null ? [] : kbSelEfforts(currentModel)
        if (levels.length === 0) return ''
        const r = currentModel.reasoning
        const want = current !== null && typeof current.reasoningEffort === 'string' && current.reasoningEffort !== '' ? current.reasoningEffort : (r && typeof r.defaultEffort === 'string' ? r.defaultEffort : '')
        const lv = levels.find((l) => l.id === want) || null
        return lv === null ? '' : (typeof lv.name === 'string' && lv.name !== '' ? lv.name : lv.id)
      })()
      const currentName = workerSel !== null ? workerSel.modelLabel : llmCurrentName
      const displayEffortName = workerSel !== null ? (KB_EFFORT_LABELS[workerSel.effort] || workerSel.effort || '') : effortName
      const aria = currentName !== '' ? 'Select model, current ' + currentName + (displayEffortName !== '' ? ', reasoning effort ' + displayEffortName : '') : 'Select model'
      const syncActiveWorkerToHost = (next, clearSessionId) => {
        try {
          if (typeof fetch !== 'function') return Promise.resolve()
          const payload = next === null && typeof clearSessionId === 'string' && clearSessionId !== ''
            ? { active: null, sessionId: clearSessionId }
            : { active: next }
          return fetch('/kybernos-workers/active-worker', {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify(payload)
          }).catch(() => { /* optional host sync */ })
        } catch (e) { return Promise.resolve() }
      }
      const prevModelKeyRef = React.useRef(current !== null ? String(current.provider || '') + '/' + String(current.model || '') : '')
      const currentRef = React.useRef(current)
      currentRef.current = current
      const syncGenRef = React.useRef(0)
      const ownPickRef = React.useRef(false)
      const clearLocalWorkerState = () => {
        setWorkerSel(null)
        try {
          const cleared = kbSelClearLocalWorker(window.localStorage, sessionId)
          if (cleared) {
            window.__KB_ACTIVE_WORKER__ = null
            window.dispatchEvent(new CustomEvent('kb:worker-select', { detail: null }))
          }
        } catch (e) { /* storage optional */ }
      }
      const commitWorkerSel = (next) => {
        syncGenRef.current += 1
        setWorkerSel(next)
        try {
          if (next === null) {
            const cleared = kbSelClearLocalWorker(window.localStorage, sessionId)
            if (cleared) {
              window.__KB_ACTIVE_WORKER__ = null
              window.dispatchEvent(new CustomEvent('kb:worker-select', { detail: null }))
            }
          } else {
            window.localStorage.setItem(KB_WORKER_SEL_KEY, JSON.stringify(next))
            window.__KB_ACTIVE_WORKER__ = next
            window.dispatchEvent(new CustomEvent('kb:worker-select', { detail: next }))
          }
        } catch (e) { /* storage optional */ }
        return syncActiveWorkerToHost(next, sessionId)
      }
      // On mount (and session change), treat the host's GET /kybernos-workers/active-worker as authoritative.
      // Never blindly POST localStorage back to the host on mount (would resurrect a host-cleared binding).
      React.useEffect(() => {
        setWorkerSel(kbSelReadLocalWorker(typeof window !== 'undefined' ? window.localStorage : null, sessionId))
        if (typeof fetch !== 'function') return undefined
        let gone = false
        const gen = syncGenRef.current
        fetch('/kybernos-workers/active-worker', { cache: 'no-store', headers: { accept: 'application/json' } })
          .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
          .then((j) => {
            if (gone === true || syncGenRef.current !== gen || j === null || j === undefined || j.ok !== true) return
            const verdict = kbSelReconcileHostWorker(j.active, sessionId, currentRef.current)
            if (verdict.action === 'clear-local') {
              clearLocalWorkerState()
            } else if (verdict.action === 'clear-both') {
              commitWorkerSel(null)
            } else if (verdict.action === 'keep') {
              setWorkerSel(verdict.active)
              try {
                window.localStorage.setItem(KB_WORKER_SEL_KEY, JSON.stringify(verdict.active))
                window.__KB_ACTIVE_WORKER__ = verdict.active
              } catch (e) { /* storage optional */ }
            }
          })
          .catch(() => { /* optional workers plugin */ })
        return () => { gone = true }
      }, [sessionId])
      // Watch model directory transitions: clears workerSel if snap.current loads/changes away from baseModel
      // OR if an external caller triggers snap.status === 'selecting' (including same-model re-picks via /model).
      React.useEffect(() => {
        const nextKey = current !== null ? String(current.provider || '') + '/' + String(current.model || '') : ''
        const prevKey = prevModelKeyRef.current
        prevModelKeyRef.current = nextKey
        if (kbSelShouldClearWorkerOnSnap(workerSel, prevKey, snap, ownPickRef.current)) {
          commitWorkerSel(null)
        }
      }, [snap !== null ? snap.status : '', current !== null ? current.provider : '', current !== null ? current.model : '', workerSel !== null ? workerSel.workerId : '', workerSel !== null ? workerSel.baseProvider : '', workerSel !== null ? workerSel.baseModel : ''])
      const selectWorkerModel = (wi, wm, requestedEffort, keepOpen) => {
        if (wi === null || wm === null) return
        const efforts = Array.isArray(wm.efforts) ? wm.efforts : []
        const ef = requestedEffort && (efforts.length === 0 || efforts.indexOf(requestedEffort) >= 0)
          ? requestedEffort
          : (workerSel !== null && workerSel.workerId === wi.id && workerSel.modelId === wm.id && efforts.indexOf(workerSel.effort) >= 0
            ? workerSel.effort
            : (wm.defaultEffort || (efforts.length > 0 ? efforts[0] : '')))
        const resolvedId = (wm.effortMap && ef && wm.effortMap[ef]) ? wm.effortMap[ef] : wm.id
        const nextSel = {
          workerId: wi.id,
          driverId: wi.driverId,
          workerLabel: wi.label,
          modelId: wm.id,
          modelLabel: wm.label || wm.id,
          resolvedModelId: resolvedId,
          effort: ef,
          accent: wi.accent || '#3b82f6',
          sessionId: sessionId,
          baseProvider: current !== null && typeof current.provider === 'string' ? current.provider : '',
          baseModel: current !== null && typeof current.model === 'string' ? current.model : ''
        }
        commitWorkerSel(nextSel)
        setHovered({ kind: 'worker', worker: wi, model: wm })
        if (keepOpen !== true) setOpen(false)
        // Best-effort sync of default model in harness.json for workers that support per-run model selection
        if (harness !== null && typeof harness.revision === 'number' && wi.fromProfile !== true && wi.driverId !== 'antigravity' && wi.driverId !== 'zcode' && wi.driverId !== 'acp' && Array.isArray(wi.models) && wi.models.some((x) => x.id === wm.id)) {
          const nextModels = wi.models.map((x) => Object.assign({}, x, { isDefault: x.id === wm.id, visible: x.id === wm.id ? true : x.visible }))
          fetch('/kybernos-workers/harness/models', {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ action: 'update', instanceId: wi.id, models: nextModels, expectedRevision: harness.revision })
          })
            .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
            .then((j) => { if (j !== null && j !== undefined && j.ok === true && j.harness !== null) setHarness(j.harness) })
            .catch(() => { /* optional background persistence */ })
        }
      }
      const pick = async (provider, model, reasoningEffort) => {
        if (select === null) return
        setBusy(true)
        setErr('')
        ownPickRef.current = true
        try {
          const selection = { provider, model }
          if (reasoningEffort !== undefined) selection.reasoningEffort = reasoningEffort
          const result = await select(selection)
          if (result !== null && result !== undefined && result.ok !== true) {
            const code = result.error !== null && result.error !== undefined && typeof result.error.code === 'string' ? result.error.code : ''
            const message = result.error !== null && result.error !== undefined && typeof result.error.message === 'string' ? result.error.message : say(['refusé', 'refused'])
            setErr((code !== '' ? code + ' — ' : '') + message)
          } else {
            await commitWorkerSel(null)
            setOpen(false)
          }
        } catch (e) {
          setErr(String(e && e.message ? e.message : e))
        } finally { ownPickRef.current = false; setBusy(false) }
      }
      // A free Cloud model: the workspace's agreement first, asked once with one tick (owner decision 2026-12-07). Its provider already accepted, or the
      // list not readable, it is picked at once (the server stays the judge, and its refusal shows as any other).
      const pickCloud = async (model, isFree) => {
        if (isFree !== true) { pick(KB_SEL_KYBERNOS, model.id); return }
        setBusy(true)
        let body = null
        try { body = await (await fetch('/kybernos-cloud/llm/acceptances', { cache: 'no-store', headers: { accept: 'application/json' } })).json() } catch (e) { body = null }
        setBusy(false)
        const providers = kbSelToAccept(body, model.id)
        if (providers.length === 0) { pick(KB_SEL_KYBERNOS, model.id); return }
        setErr('')
        setConsent({ model, providers, ack: false })
      }
      const acceptAndPick = async () => {
        if (consent === null || consent.ack !== true) return
        setBusy(true)
        setErr('')
        for (const pv of consent.providers) {
          let a = null
          try { a = await (await fetch('/kybernos-cloud/llm/accept', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ provider_id: pv.provider_id, digest: pv.digest }) })).json() } catch (e) { a = null }
          if (a === null || a.ok !== true) {
            setBusy(false)
            setErr(say(['ton accord n’a pas pu être enregistré', 'your agreement could not be recorded']) + ' (' + String((a && a.error) || 'error') + ')')
            return
          }
        }
        setBusy(false)
        const chosen = consent.model
        setConsent(null)
        await pick(KB_SEL_KYBERNOS, chosen.id)
      }
      // The agreement, in the list's place: what the free model costs (nothing, within a quota), what it costs in return, one tick for the workspace.
      // The server's own statement (what the digest stands for) stays one click away under « Details ».
      const seatConsent = () => {
        if (consent === null) return null
        const name = typeof consent.model.name === 'string' && consent.model.name !== '' ? consent.model.name : consent.model.id
        const statements = consent.providers.map((pv) => (typeof pv.statement === 'string' ? pv.statement.trim() : '')).filter((t, i, all) => t !== '' && all.indexOf(t) === i)
        return h('div', { className: 'kbmsl-consent', 'data-kb': 'model-seat-consent', role: 'group', 'aria-label': say(['Utiliser un modèle gratuit', 'Use a free model']) },
          h('div', { className: 'kbmsl-consent-t' }, say(['Utiliser ', 'Use ']) + name + say([' (gratuit)', ' (free)'])),
          h('p', { className: 'kbmsl-consent-s' }, say(['Gratuit dans la limite d’un quota par jour. En échange, le fournisseur peut conserver tes messages et s’en servir pour améliorer ses modèles. N’y mets rien de sensible.', 'Free within a daily quota. In return, the provider may keep your messages and use them to improve its models. Do not put anything sensitive in them.'])),
          statements.length > 0 ? h('details', { className: 'kbmsl-consent-d' },
            h('summary', null, say(['Détails', 'Details'])),
            statements.map((t, i) => h('p', { key: 'st' + i }, t))) : null,
          h('label', { className: 'kbmsl-consent-ack' },
            h('input', { type: 'checkbox', checked: consent.ack === true, 'data-kb': 'model-seat-consent-ack', onChange: (ev) => setConsent(Object.assign({}, consent, { ack: ev.target.checked })) }),
            h('span', null, say(['J’accepte, pour cet espace de travail', 'I agree, for this workspace']))),
          h('div', { className: 'kbmsl-consent-row' },
            h('button', { type: 'button', className: 'kbmsl-consent-b', 'data-kb': 'model-seat-consent-cancel', onClick: () => { setConsent(null); setErr('') } }, say(['Annuler', 'Cancel'])),
            h('button', { type: 'button', className: 'kbmsl-consent-b is-main', 'data-kb': 'model-seat-consent-use', disabled: consent.ack !== true || busy, onClick: acceptAndPick }, say(['Utiliser ce modèle', 'Use this model']))),
          h('div', { className: 'kbmsl-consent-n' }, say(['Demandé une seule fois pour cet espace de travail.', 'Asked once for this workspace.'])))
      }
      const move = (ev) => {
        if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return
        ev.preventDefault()
        const rows = Array.prototype.slice.call(ev.currentTarget.querySelectorAll('[data-kbmsl-row]'), 0)
        if (rows.length === 0) return
        const at = rows.indexOf(document.activeElement)
        const next = ev.key === 'ArrowDown' ? (at < 0 ? 0 : Math.min(rows.length - 1, at + 1)) : (at < 0 ? rows.length - 1 : Math.max(0, at - 1))
        try { rows[next].focus() } catch (e) { /* pas focusable */ }
      }
      if (store === null) return null
      const band = open === true ? kbSelBand(groups, cloud) : { kind: 'none' }
      const nativeSignin = band.kind === 'signin' && kbSelShellSignin(typeof navigator !== 'undefined' ? navigator.userAgent : '')
      const nativePlans = band.kind === 'plan' && kbSelShellCap(typeof navigator !== 'undefined' ? navigator.userAgent : '', 'plans')
      const shown = open === true ? kbSelFilter(groups, query) : []
      const seatEfforts = currentModel === null ? [] : kbSelEfforts(currentModel)
      const WK_ACCENTS = { 'claude-code': '#e67a2e', codex: '#3b82f6', gemini: '#a78bfa', antigravity: '#38bdf8', qwen: '#615ced', hermes: '#f59e0b', opencode: '#14b8a6', zcode: '#0f766e', acp: '#64748b' }
      const WK_FALLBACK_MODELS = {
        codex: [{ id: 'gpt-5.2-codex', label: 'GPT-5.2 Codex', ctx: '200k', visible: true, isDefault: true, efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' }, { id: 'gpt-5.2', label: 'GPT-5.2', ctx: '200k', visible: true, efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' }, { id: 'gpt-5.1-codex-mini', label: 'GPT-5.1 Codex Mini', ctx: '200k', visible: true, efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' }, { id: 'o3-pro', label: 'o3 Pro', ctx: '200k', visible: true, efforts: ['medium', 'high'], defaultEffort: 'high' }],
        'claude-code': [{ id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', ctx: '200k', visible: true, isDefault: true, efforts: ['low', 'medium', 'high', 'max'], defaultEffort: 'medium' }, { id: 'claude-opus-4-6', label: 'Claude Opus 4.6', ctx: '200k', visible: true, efforts: ['low', 'medium', 'high', 'max'], defaultEffort: 'medium' }, { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', ctx: '200k', visible: true }],
        gemini: [{ id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', ctx: '1000k', visible: true, isDefault: true, efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' }, { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', ctx: '1000k', visible: true }, { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', ctx: '1000k', visible: true }],
        qwen: [{ id: 'qwen3-coder-plus', label: 'Qwen3 Coder Plus', ctx: '256k', visible: true, isDefault: true }, { id: 'qwen3-coder-480b-a35b', label: 'Qwen3 Coder 480B', ctx: '256k', visible: true }, { id: 'qwen-max-latest', label: 'Qwen Max Latest', ctx: '128k', visible: true }],
        hermes: [{ id: 'nous/hermes-4-405b', label: 'Hermes 4 405B', ctx: '128k', visible: true, isDefault: true }, { id: 'nous/hermes-4-70b', label: 'Hermes 4 70B', ctx: '128k', visible: true }],
        opencode: [{ id: 'anthropic/claude-sonnet-4-6', label: 'Claude Sonnet 4.6', ctx: '200k', visible: true, isDefault: true }, { id: 'openai/gpt-5.2-codex', label: 'GPT-5.2 Codex', ctx: '200k', visible: true }],
        antigravity: [],
        zcode: []
      }
      const wkSvg = (did) => {
        const s = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' }
        // Brand colours sit behind a named token: no engine token has these two hues, the fallback is the mark's own.
        if (did === 'kybernos') return h('svg', s, h('circle', { cx: 12, cy: 12, r: 9.5, style: { fill: 'var(--kb-brand-kybernos,#e67a2e)' } }), h('path',{ d: 'M8.5 8v8M15.5 8l-5 4 5 4', stroke: '#fff', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' }))
        if (did === 'codex') return h('svg', s, h('rect', { x: 2.5, y: 2.5, width: 19, height: 19, rx: 5, fill: '#1f2937' }), h('path', { d: 'M8 9.2l3.4 2.8L8 14.8M12.8 14.8H16', stroke: '#fff', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }))
        if (did === 'claude-code') return h('svg', s, h('path', { d: 'M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4', style: { stroke: 'var(--kb-brand-claude,#e07a5f)' }, strokeWidth: 2.3, strokeLinecap: 'round' }))
        if (did === 'gemini') return h('svg', s, h('path', { d: 'M12 2.5C12.9 7.8 16.2 11.1 21.5 12c-5.3.9-8.6 4.2-9.5 9.5-.9-5.3-4.2-8.6-9.5-9.5 5.3-.9 8.6-4.2 9.5-9.5Z', fill: '#a78bfa' }))
        if (did === 'antigravity') return h('svg', s, h('path', { d: 'M12 3.2L20 19.5h-3.6l-4.4-9.2-4.4 9.2H4L12 3.2Z', fill: '#38bdf8' }), h('circle', { cx: 12, cy: 15.8, r: 2.2, fill: '#fff' }))
        if (did === 'qwen') return h('svg', s, h('polygon', { points: '12,2.5 20.5,7.4 20.5,16.6 12,21.5 3.5,16.6 3.5,7.4', fill: '#615ced' }), h('circle', { cx: 12, cy: 12, r: 3.4, fill: '#fff' }))
        if (did === 'hermes') return h('svg', s, h('circle', { cx: 12, cy: 12, r: 9.5, fill: '#312e81' }), h('path', { d: 'M7.5 14.5c2.2-5 6.3-6.8 9.5-7-1.4 2.6-2.4 5-1.5 8.5-2.5-.8-5.2-1.2-8-1.5Z', fill: '#f59e0b' }))
        if (did === 'opencode') return h('svg', s, h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 4, fill: '#14b8a6' }), h('rect', { x: 7.5, y: 7.5, width: 9, height: 9, rx: 1.5, stroke: '#fff', strokeWidth: 2 }))
        return h('svg', s, h('circle', { cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 2 }), h('path', { d: 'M8.5 15.5L12 7.5l3.5 8M9.8 13h4.4', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      }
      const workerInstances = (() => {
        const list = harness !== null && Array.isArray(harness.instances) ? harness.instances.filter((w) => w.enabled !== false) : []
        const seenDrv = new Set(list.map((x) => x.driverId))
        const stateWorkers = wkState !== null && Array.isArray(wkState.workers) ? wkState.workers : []
        const stateCurated = wkState !== null && wkState.curatedModels !== null && typeof wkState.curatedModels === 'object' ? wkState.curatedModels : {}
        const merged = list.slice()
        for (const sw of stateWorkers) {
          if (sw !== null && sw.connexion === true && !seenDrv.has(sw.id)) {
            const rawCur = Array.isArray(stateCurated[sw.id]) && stateCurated[sw.id].length > 0 ? stateCurated[sw.id] : (WK_FALLBACK_MODELS[sw.id] || [])
            merged.push({
              id: sw.id, driverId: sw.id, label: sw.nom || sw.id, accent: WK_ACCENTS[sw.id] || '#3b82f6',
              enabled: true, fromProfile: true, models: rawCur.map((m, idx) => Object.assign({ visible: true, isDefault: idx === 0 }, m))
            })
          }
        }
        return merged
      })()
      const isFav = (kind, ownerId, modelId) => {
        if (favs.indexOf(kind + '|' + ownerId + '|' + modelId) >= 0) return true
        return harness !== null && Array.isArray(harness.favorites) && harness.favorites.some((f) => f.ownerId === ownerId && f.modelId === modelId)
      }
      // The Cloud catalogue the host imported: what each model costs and the cheapest one, the one recommended (the first run starts a person on it).
      // `/kybernos-cloud/status` answers the imported catalogue under `state.models` (measured on a cloud computer, 2026-12-07: no prices, no
      // recommended model and no free group were ever shown while it was read at the top); the top is kept for an older host.
      const catalogue = (() => {
        const top = cloud !== null && cloud.models !== null && typeof cloud.models === 'object' ? cloud.models : null
        const st = cloud !== null && cloud.state !== null && typeof cloud.state === 'object' && cloud.state.models !== null && typeof cloud.state.models === 'object' ? cloud.state.models : null
        return top !== null ? top : (st !== null ? st : {})
      })()
      const prices = catalogue.prices !== null && typeof catalogue.prices === 'object' ? catalogue.prices : {}
      const recommended = typeof catalogue.cheapest === 'string' ? catalogue.cheapest : ''
      const priced = shown.some((g) => g.id === KB_SEL_KYBERNOS && g.models.some((m) => kbSelPrice(prices[m.id]) !== ''))
      const railGroups = open !== true ? [] : (
        rail === 'gpu' ? shown.filter((g) => g.id === KB_SEL_GPU)
          : rail === 'kybernos' ? kbSelSplitFree(query.trim() === '' ? kbSelPinned(shown, current, recommended) : shown, prices)
          : (rail === 'fav'
            ? shown.map((g) => Object.assign({}, g, { models: g.models.filter((m) => isFav('llm', g.id, m.id)) })).filter((g) => g.models.length > 0)
            : [])
      )
      const favWorkerRows = open !== true || rail !== 'fav' ? [] : workerInstances.reduce((acc, wi) => {
        const q = String(query || '').trim().toLowerCase()
        const mods = kbGroupWorkerModels(wi.models).filter((m) => isFav('worker', wi.id, m.id))
        for (const wm of mods) {
          if (q !== '' && String(wm.label || wm.id).toLowerCase().indexOf(q) < 0 && String(wi.label).toLowerCase().indexOf(q) < 0) continue
          acc.push({ worker: wi, model: wm })
        }
        return acc
      }, [])
      const activeWorkerRail = rail.indexOf('wk:') === 0 ? workerInstances.find((w) => 'wk:' + w.id === rail) || null : null
      const activeWorkerModels = activeWorkerRail !== null ? kbGroupWorkerModels(activeWorkerRail.models) : []
      const selectRail = (nextRail) => {
        setRail(nextRail)
        setRailTip(null)
        if (nextRail.indexOf('wk:') === 0) {
          const wi = workerInstances.find((w) => 'wk:' + w.id === nextRail) || null
          const gMods = wi !== null ? kbGroupWorkerModels(wi.models) : []
          const selM = workerSel !== null && wi !== null && workerSel.workerId === wi.id ? gMods.find((m) => m.id === workerSel.modelId) || null : null
          const firstM = selM || gMods.find((m) => m.isDefault) || gMods[0] || null
          setHovered(wi !== null && firstM !== null ? { kind: 'worker', worker: wi, model: firstM } : null)
        } else {
          setHovered(null)
        }
      }
      const showRailTip = (title, sub, ev) => {
        try {
          const el = ev.currentTarget
          const menu = rootRef.current !== null ? rootRef.current.querySelector('.kbmsl-menu') : null
          const y = menu !== null && el !== null ? Math.max(8, Math.round(el.getBoundingClientRect().top - menu.getBoundingClientRect().top + 1)) : 12
          setRailTip({ title, sub, y })
        } catch (e) { setRailTip({ title, sub, y: 12 }) }
      }
      const defaultWorkerPreview = activeWorkerRail !== null && activeWorkerModels.length > 0
        ? (() => {
          const selM = workerSel !== null && workerSel.workerId === activeWorkerRail.id ? activeWorkerModels.find((m) => m.id === workerSel.modelId) || null : null
          const fm = selM || activeWorkerModels.find((m) => m.isDefault) || activeWorkerModels[0] || null
          return fm !== null ? { kind: 'worker', worker: activeWorkerRail, model: fm } : null
        })()
        : null
      const skillPreview = hovered !== null ? hovered : (activeWorkerRail !== null ? defaultWorkerPreview : (currentModel !== null ? { kind: 'llm', group: current !== null ? current.provider : '', model: currentModel } : null))
      const wkReasoningPreview = skillPreview !== null && skillPreview.kind === 'worker' && skillPreview.model !== null && Array.isArray(skillPreview.model.efforts) && skillPreview.model.efforts.length > 0 ? skillPreview : null
      const extractSkills = (preview) => {
        if (preview === null || preview.model === null || preview.model === undefined) return { badges: [], meta: '' }
        const m = preview.model
        const idLo = String(m.id || m.name || '').toLowerCase()
        const caps = m.capabilities && typeof m.capabilities === 'object' ? m.capabilities : {}
        const mods = m.modalities && typeof m.modalities === 'object' ? m.modalities : {}
        const inp = Array.isArray(mods.input) ? mods.input : (Array.isArray(m.inputModalities) ? m.inputModalities : [])
        const hasVision = inp.indexOf('image') >= 0 || m.vision === true || m.supportsVision === true || caps.vision === true || /(claude|gpt-5|gpt-4|gemini|kimi|qwen-vl|opus|sonnet|haiku|pixtral)/i.test(idLo)
        const hasReason = kbSelEfforts(m).length > 0 || (Array.isArray(m.efforts) && m.efforts.length > 0) || m.reasoning === true || caps.reasoning === true || /(opus|sonnet|fable|o1|o3|r1|reason|think|pro|k3|gpt-5|gpt-6|deepseek|qwen3)/i.test(idLo)
        const hasTools = m.toolCall !== false && caps.tools !== false
        const hasStruct = m.structuredOutput !== false && caps.structuredOutput !== false
        const hasCode = preview.kind === 'worker' || /(codex|coder|claude|gpt|gemini|deepseek|qwen|k3|opus|sonnet)/i.test(idLo)
        const ctxRaw = m.ctx || (m.limit && m.limit.context) || m.contextWindow || m.maxInputTokens || null
        const ctxStr = typeof ctxRaw === 'number' ? (ctxRaw >= 1000 ? Math.round(ctxRaw / 1000) + 'k' : String(ctxRaw)) : (typeof ctxRaw === 'string' && ctxRaw !== '' ? ctxRaw : '')
        const badges = [
          { id: 'tools', label: say(['Outils', 'Tools']), color: '#f59e0b', on: hasTools },
          { id: 'vision', label: say(['Vision', 'Vision']), color: '#38bdf8', on: hasVision },
          { id: 'reasoning', label: say(['Raisonnement', 'Reasoning']), color: '#a78bfa', on: hasReason },
          { id: 'structured', label: say(['Structuré', 'Structured']), color: 'var(--dsw-static-green-500,#22c55e)', on: hasStruct },
          { id: 'code', label: say(['Code', 'Code']), color: 'var(--dsw-static-red-400,#f25a5a)', on: hasCode }
        ]
        const parts = []
        if (ctxStr !== '') parts.push(ctxStr)
        if (m.price) parts.push(String(m.price))
        parts.push(preview.kind === 'worker' ? 'CLI' : 'API')
        return { badges, meta: parts.join(' · '), owner: preview.kind === 'worker' ? preview.worker.label : String(preview.group || '') }
      }
      const skillIconSvg = (id) => {
        const s = { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }
        if (id === 'tools') return h('svg', s, h('path', { d: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z' }))
        if (id === 'vision') return h('svg', s, h('path', { d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z' }), h('circle', { cx: 12, cy: 12, r: 3 }))
        if (id === 'reasoning') return h('svg', s, h('path', { d: 'M12 3l1.9 4.3L18.5 9l-4.6 1.7L12 15l-1.9-4.3L5.5 9l4.6-1.7z' }), h('path', { d: 'M19 15l.8 1.8L21.5 17.5l-1.7.7L19 20l-.8-1.8-1.7-.7 1.7-.7z' }))
        if (id === 'structured') return h('svg', s, h('path', { d: 'M8 4H6a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h2' }), h('path', { d: 'M16 4h2a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-2' }))
        return h('svg', s, h('polyline', { points: '16 18 22 12 16 6' }), h('polyline', { points: '8 6 2 12 8 18' }))
      }
      let rowNum = 0
      return h('div', { className: 'kbmsl', ref: rootRef },
        h('button', {
          type: 'button', className: 'kbmsl-trigger', 'data-kb': 'model-seat', 'aria-haspopup': 'menu',
          'aria-expanded': open === true ? 'true' : 'false', 'aria-label': aria, disabled: p.locked === true,
          onClick: () => { if (open === true) setOpen(false); else openMenu() },
        },
        h('span', { className: 'kbmsl-ic', 'aria-hidden': 'true' }, workerSel !== null ? wkSvg(workerSel.driverId) : h('svg', { width: '14', height: '14', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z' }))),
        h('span', { className: 'kbmsl-label', ref: labelRef }, currentName !== '' ? currentName : say(['Choisir un modèle', 'Select model'])),
        workerSel === null && current !== null && current.provider === KB_SEL_GPU ? h('svg', { width: '12', height: '12', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', 'data-kb': 'model-seat-gpu-chip-lock' }, h('rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }), h('path', { d: 'M8 11V8a4 4 0 0 1 8 0v3' })) : null,
        workerSel === null && current !== null && current.provider === KB_SEL_GPU ? h('span', { className: 'kbmsl-badge kbmsl-gpu-badge', 'data-kb': 'model-seat-gpu-chip-private' }, say(['Privé', 'Private'])) : null,
        displayEffortName !== '' ? h('span', { className: 'kbmsl-effort' }, displayEffortName) : null,
        h('span', { className: 'kbmsl-chev', 'aria-hidden': 'true' }, h('svg', { width: '12', height: '12', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M6 9l6 6 6-6' })))),
        open !== true ? null : h('div', {
          className: 'kbmsl-menu kbmsl-t3', role: 'menu', 'aria-label': say(['Modèles', 'Models']), onKeyDown: move,
          style: box === null ? null : { left: box.left + 'px', bottom: box.bottom + 'px', maxHeight: String(box.maxH) + 'px' },
        },
        railTip !== null ? h('div', { className: 'kbmsl-rtip', role: 'tooltip', 'data-kb': 'model-seat-tip', style: { top: railTip.y + 'px' } },
          h('strong', null, railTip.title),
          railTip.sub ? h('span', null, railTip.sub) : null) : null,
        h('div', { className: 'kbmsl-panes' },
          // Left T3 rail: strictly by WORKER — ★ Favorites | Kybernos (Built-in) | External Workers (with instant tooltips)
          h('div', { className: 'kbmsl-rail', 'data-kb': 'model-seat-rail', onMouseLeave: () => setRailTip(null) },
            h('button', {
              type: 'button', className: 'kbmsl-rbtn' + (rail === 'fav' ? ' on' : ''), 'data-rail': 'fav',
              'aria-label': say(['Favoris', 'Favorites']),
              onMouseEnter: (ev) => showRailTip(say(['Favoris', 'Favorites']), say(['Modèles et workers épinglés', 'Pinned models & workers']), ev),
              onFocus: (ev) => showRailTip(say(['Favoris', 'Favorites']), say(['Modèles et workers épinglés', 'Pinned models & workers']), ev),
              onClick: () => selectRail('fav')
            },
            h('span', { style: { fontSize: '15px', lineHeight: 1, flex: 'none' } }, '★'),
            h('span', { className: 'kbmsl-rlabel' }, say(['Favoris', 'Favorites'])),
            rail === 'fav' ? h('span', { className: 'kbmsl-rbar', style: { background: 'var(--dsw-alias-label-primary)' } }) : null),
            h('span', { className: 'kbmsl-rdiv' }),
            h('button', {
              type: 'button', className: 'kbmsl-rbtn' + (rail === 'kybernos' ? ' on' : ''), 'data-rail': 'kybernos',
              'aria-label': say(['Kybernos (Built-in) · Modèles LLM', 'Kybernos (Built-in) · LLM models']),
              onMouseEnter: (ev) => showRailTip('Kybernos (Built-in)', say(['Worker interne · modèles LLM', 'Built-in worker · LLM models']), ev),
              onFocus: (ev) => showRailTip('Kybernos (Built-in)', say(['Worker interne · modèles LLM', 'Built-in worker · LLM models']), ev),
              onClick: () => selectRail('kybernos')
            },
            wkSvg('kybernos'),
            h('span', { className: 'kbmsl-rlabel' }, 'Kybernos'),
            rail === 'kybernos' ? h('span', { className: 'kbmsl-rbar', style: { background: 'var(--kb-brand-kybernos,#e67a2e)' } }) : null),
            workerInstances.length > 0 ? h('span', { className: 'kbmsl-rdiv' }) : null,
            workerInstances.map((wi) => {
              const mc = kbGroupWorkerModels(wi.models).length
              const subTip = (mc > 0 ? mc + ' ' + (mc > 1 ? say(['modèles', 'models']) : say(['modèle', 'model'])) + ' · ' : '') + say(['Worker externe', 'External worker'])
              return h('button', {
                key: wi.id, type: 'button', className: 'kbmsl-rbtn' + (rail === 'wk:' + wi.id ? ' on' : ''), 'data-rail': 'wk:' + wi.id,
                'aria-label': wi.label,
                onMouseEnter: (ev) => showRailTip(wi.label, subTip, ev),
                onFocus: (ev) => showRailTip(wi.label, subTip, ev),
                onClick: () => selectRail('wk:' + wi.id)
              },
              wkSvg(wi.driverId),
              h('span', { className: 'kbmsl-rlabel' }, wi.label),
              rail === 'wk:' + wi.id
                ? h('span', { className: 'kbmsl-rbar', style: { background: wi.accent || '#3b82f6' } })
                : h('span', { className: 'kbmsl-rdot', style: { background: wi.accent || '#3b82f6' } }))
            }),
            // « Mes GPU privés » after the workers (lot 5, 2026-12-13): the person's own GPU models (provider `kybernos-gpu`),
            // with a lock, so the row says the request never leaves their machines before it is picked.
            h('span', { className: 'kbmsl-rdiv' }),
            h('button', {
              type: 'button', className: 'kbmsl-rbtn' + (rail === 'gpu' ? ' on' : ''), 'data-rail': 'gpu',
              'aria-label': kbSelGroupName({ id: KB_SEL_GPU }, lang),
              onMouseEnter: (ev) => showRailTip(kbSelGroupName({ id: KB_SEL_GPU }, lang), say(['Tes GPU : la demande ne sort pas de tes machines', 'Your GPUs: the request never leaves your machines']), ev),
              onFocus: (ev) => showRailTip(kbSelGroupName({ id: KB_SEL_GPU }, lang), say(['Tes GPU : la demande ne sort pas de tes machines', 'Your GPUs: the request never leaves your machines']), ev),
              onClick: () => selectRail('gpu')
            },
            h('svg', { width: '16', height: '16', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }), h('path', { d: 'M8 11V8a4 4 0 0 1 8 0v3' })),
            h('span', { className: 'kbmsl-rlabel' }, kbSelGroupName({ id: KB_SEL_GPU }, lang)),
            rail === 'gpu' ? h('span', { className: 'kbmsl-rbar', style: { background: 'var(--dsw-alias-state-success-primary,#22c55e)' } }) : null),
            h('span', { className: 'kbmsl-rdiv', style: { marginTop: 'auto' } }),
            h('button', {
              type: 'button', className: 'kbmsl-rbtn', 'data-rail': 'add-worker',
              'aria-label': say(['Gérer les workers (Réglages › Workers)', 'Manage workers (Settings › Workers)']),
              onMouseEnter: (ev) => showRailTip(say(['Ajouter / gérer les workers', 'Add / manage workers']), say(['Ouvre Réglages › Workers', 'Opens Settings › Workers']), ev),
              onFocus: (ev) => showRailTip(say(['Ajouter / gérer les workers', 'Add / manage workers']), say(['Ouvre Réglages › Workers', 'Opens Settings › Workers']), ev),
              onClick: () => { setOpen(false); try { kbOpenSettingsPage(['kybernos-workers', 'workers']) } catch (e) { /* aucun panneau */ } }
            }, h('span', { style: { fontSize: '15px', lineHeight: 1, flex: 'none' } }, '+'), h('span', { className: 'kbmsl-rlabel' }, say(['Workers', 'Workers'])))),
          // Middle pane: Search, Cloud band, Models list with inline ★/☆ favorite & ⌘N
          h('div', { className: 'kbmsl-mid' },
            h('div', { className: 'kbmsl-search' },
              h('svg', { width: '14', height: '14', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('path', { d: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM20 20l-4-4' })),
              h('input', { ref: searchRef, type: 'search', className: 'kbmsl-q', 'data-kb': 'model-seat-search', value: query, placeholder: say(['Rechercher modèle ou fournisseur…', 'Search models or providers…']), 'aria-label': say(['Rechercher modèle ou fournisseur', 'Search models or providers']), onChange: (ev) => setQuery(ev.target.value) })),
            rail === 'kybernos' && band.kind !== 'none' ? h('div', { className: 'kbmsl-band', 'data-kb': 'model-seat-band', 'data-kind': band.kind, 'data-door': nativeSignin ? 'shell' : undefined, role: 'note' },
              h('div', { className: 'kbmsl-band-t' }, band.kind === 'signin' ? (nativeSignin ? say(['Connecte-toi pour plus de modèles', 'Sign in for more models']) : say(['Les modèles Kybernos Cloud, avec ton abonnement', 'Kybernos Cloud models, with your membership'])) : say(['Aucun modèle Kybernos sur cette offre', 'No Kybernos model on this plan'])),
              nativeSignin ? null : h('div', { className: 'kbmsl-band-s' }, band.kind === 'signin'
                ? say(['Connecte-toi pour les utiliser : un abonnement Kybernos Cloud est requis.', 'Sign in to use them: a Kybernos Cloud membership is required.'])
                : (nativePlans
                  ? say(['Cette offre n’inclut pas les modèles Kybernos Cloud.', 'This plan does not include Kybernos Cloud models.'])
                  : say(['Cette offre n’inclut pas les modèles Kybernos Cloud. Les offres sont sur la page Modèles des Réglages.', 'This plan does not include Kybernos Cloud models. The plans are on the Models page in Settings.'])) + (band.label !== null ? ' (' + band.label + ')' : '')),
              h('button', { type: 'button', className: 'kbmsl-band-b', 'data-kb': 'model-seat-signin', onClick: () => { setOpen(false); if (nativeSignin) { try { window.location.assign('kybernos://signin') } catch (e) { /* the shell handles the link */ } return } if (nativePlans) { try { window.location.assign('kybernos://plans') } catch (e) { /* the shell handles the link */ } return } try { kbOpenSettingsPage(['kybernos-models', 'models']) } catch (e) { /* aucun panneau */ } } }, band.kind === 'signin' ? say(['Se connecter', 'Sign in']) : say(['Voir les offres', 'See plans']))) : null,
            snap !== null && snap.status === 'loading' ? h('div', { className: 'kbmsl-note' }, say(['Chargement du catalogue…', 'Loading the catalogue…'])) : null,
            err !== '' ? h('div', { className: 'kbmsl-err', role: 'alert' }, say(['Modèle non appliqué : ', 'Model not applied: ']) + err) : null,
            consent !== null ? seatConsent() : activeWorkerRail !== null
              ? h('div', { className: 'kbmsl-groups' },
                h('div', { className: 'kbmsl-g' },
                  h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } }, wkSvg(activeWorkerRail.driverId), activeWorkerRail.label),
                  h('span', { className: 'kbmsl-badge' }, say(['Worker externe', 'External worker']))),
                activeWorkerModels.filter((m) => query.trim() === '' || String(m.label || m.id).toLowerCase().indexOf(query.trim().toLowerCase()) >= 0 || String(m.id || '').toLowerCase().indexOf(query.trim().toLowerCase()) >= 0 || String(activeWorkerRail.label || '').toLowerCase().indexOf(query.trim().toLowerCase()) >= 0 || String(activeWorkerRail.driverId || '').toLowerCase().indexOf(query.trim().toLowerCase()) >= 0).map((wm) => {
                  const fav = isFav('worker', activeWorkerRail.id, wm.id)
                  const isSel = workerSel !== null && workerSel.workerId === activeWorkerRail.id && workerSel.modelId === wm.id
                  rowNum += 1
                  return h('div', {
                    key: wm.id, className: 'kbmsl-rowwrap' + (isSel ? ' is-on' : ''),
                    onMouseEnter: () => setHovered({ kind: 'worker', worker: activeWorkerRail, model: wm })
                  },
                  h('button', {
                    type: 'button', role: 'menuitemradio', 'aria-checked': isSel ? 'true' : 'false',
                    className: 'kbmsl-row' + (isSel ? ' is-on' : ''), 'data-kbmsl-row': 'wk:' + activeWorkerRail.id + '/' + wm.id,
                    onFocus: () => setHovered({ kind: 'worker', worker: activeWorkerRail, model: wm }),
                    onClick: () => selectWorkerModel(activeWorkerRail, wm)
                  },
                  h('span', { className: 'kbmsl-tick', 'aria-hidden': 'true' }, isSel ? h('svg', { width: '14', height: '14', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2.4', strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M5 12l5 5L20 7' })) : wkSvg(activeWorkerRail.driverId)),
                  h('span', { className: 'kbmsl-name' }, wm.label || wm.id),
                  wm.isDefault && !isSel ? h('span', { className: 'kbmsl-def' }, say(['Défaut', 'Default'])) : null),
                  h('button', { type: 'button', className: 'kbmsl-fav' + (fav ? ' is-fav' : ''), 'data-kb': 'model-seat-fav', title: fav ? say(['Retirer des favoris', 'Remove from favorites']) : say(['Ajouter aux favoris', 'Pin to favorites']), 'aria-label': say(['Favori', 'Favorite']), onClick: (ev) => toggleSeatFav('worker', activeWorkerRail.id, wm.id, ev) }, fav ? '★' : '☆'),
                  rowNum <= 9 ? h('span', { className: 'kbmsl-kbd', title: say(['Raccourci', 'Shortcut']) + ' ⌘' + rowNum }, '⌘' + rowNum) : null)
                }),
                h('div', { className: 'kbmsl-wkfoot' },
                  h('span', null, say(['Délégué via ', 'Delegated via ']) + 'subagent_' + String(activeWorkerRail.driverId || '').replace(/-/g, '_')),
                  h('button', { type: 'button', className: 'kbmsl-wklink', 'data-kb': 'model-seat-configure-wk', onClick: () => { setOpen(false); try { kbOpenSettingsPage(['kybernos-workers', 'workers']) } catch (e) { /* optional */ } } }, say(['Configurer →', 'Configure →']))))
              : h(React.Fragment, null,
                railGroups.length === 0 && favWorkerRows.length === 0 && snap !== null && snap.status !== 'loading'
                  ? (rail === 'gpu'
                    ? h('button', {
                      type: 'button', className: 'kbmsl-gpu-invite', 'data-kb': 'model-seat-gpu-invite',
                      onClick: () => { setOpen(false); try { kbOpenSettingsPage(['kybernos-gpu', 'gpu', 'cloud-gpu']) } catch (e) { /* no panel */ } }
                    },
                    h('svg', { width: '13', height: '13', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', 'aria-hidden': 'true' }, h('path', { d: 'M12 5v14M5 12h14' })),
                    h('span', null, say(['Aucun GPU privé · Créer un GPU', 'No private GPU · Create a GPU'])))
                    : h('div', { className: 'kbmsl-note' }, rail === 'fav' ? say(['Aucun favori. Clique ☆ sur un modèle pour l’épingler ici.', 'No favorites yet. Click ☆ on any model to pin it here.']) : say(['Aucun modèle', 'No models'])))
                  : null,
                h('div', { className: 'kbmsl-groups' },
                  favWorkerRows.length > 0 ? h('div', { className: 'kbmsl-group', key: '__fav_workers__' },
                    h('div', { className: 'kbmsl-g' }, h('span', null, say(['Workers favoris', 'Favorite workers']))),
                    favWorkerRows.map((entry) => {
                      const isSel = workerSel !== null && workerSel.workerId === entry.worker.id && workerSel.modelId === entry.model.id
                      rowNum += 1
                      return h('div', {
                        key: entry.worker.id + '/' + entry.model.id, className: 'kbmsl-rowwrap' + (isSel ? ' is-on' : ''),
                        onMouseEnter: () => setHovered({ kind: 'worker', worker: entry.worker, model: entry.model })
                      },
                      h('button', {
                        type: 'button', role: 'menuitemradio', 'aria-checked': isSel ? 'true' : 'false',
                        className: 'kbmsl-row' + (isSel ? ' is-on' : ''), 'data-kbmsl-row': 'wk:' + entry.worker.id + '/' + entry.model.id,
                        onClick: () => selectWorkerModel(entry.worker, entry.model)
                      },
                      h('span', { className: 'kbmsl-tick' }, isSel ? h('svg', { width: '14', height: '14', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2.4', strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M5 12l5 5L20 7' })) : wkSvg(entry.worker.driverId)),
                      h('span', { className: 'kbmsl-name' }, entry.model.label || entry.model.id)),
                      h('button', { type: 'button', className: 'kbmsl-fav is-fav', 'data-kb': 'model-seat-fav', 'aria-label': say(['Favori', 'Favorite']), onClick: (ev) => toggleSeatFav('worker', entry.worker.id, entry.model.id, ev) }, '★'),
                      rowNum <= 9 ? h('span', { className: 'kbmsl-kbd' }, '⌘' + rowNum) : null)
                    })) : null,
                  priced && rail === 'kybernos' ? h('div', { className: 'kbmsl-unit', 'data-kb': 'model-seat-unit' }, say(['Prix par million de jetons : lecture / écriture', 'Price per million tokens: reading / writing'])) : null,
                  railGroups.map((group, gi) => h('div', { className: 'kbmsl-group' + (group.pinned === true ? ' is-pinned' : ''), key: group.pinned === true ? 'pin:' + gi : group.id + (typeof group.tier === 'string' ? ':' + group.tier : ''), 'data-group': group.id, 'data-tier': typeof group.tier === 'string' ? group.tier : undefined },
                    group.pinned === true ? null : h('div', { className: 'kbmsl-g' + (group.tier === 'free' ? ' is-free' : '') },
                      group.id === KB_SEL_GPU ? h('svg', { width: '11', height: '11', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', 'data-kb': 'model-seat-gpu-lock' }, h('rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }), h('path', { d: 'M8 11V8a4 4 0 0 1 8 0v3' })) : null,
                      h('span', null, kbSelTierName(group, lang) !== '' ? kbSelTierName(group, lang) : kbSelGroupName(group, lang)),
                      group.id === KB_SEL_KYBERNOS ? h('span', { className: 'kbmsl-badge' }, 'Cloud') : null,
                      group.id === KB_SEL_GPU ? h('span', { className: 'kbmsl-badge kbmsl-gpu-badge', 'data-kb': 'model-seat-gpu-private' }, say(['Privé', 'Private'])) : null,
                      group.id === KB_SEL_GPU ? h('span', { className: 'kbmsl-gpu-count' }, (Array.isArray(group.models) ? group.models : []).length + ' ' + (((Array.isArray(group.models) ? group.models : []).length) > 1 ? say(['modèles', 'models']) : say(['modèle', 'model']))) : null),
                    (Array.isArray(group.models) ? group.models : []).map((model) => {
                      const isCurrent = current !== null && current.provider === group.id && current.model === model.id
                      const fav = isFav('llm', group.id, model.id)
                      rowNum += 1
                      const idxLabel = rowNum <= 9 ? '⌘' + rowNum : ''
                      return h('div', {
                        key: group.id + '/' + model.id, className: 'kbmsl-rowwrap' + (isCurrent ? ' is-on' : ''),
                        onMouseEnter: () => setHovered({ kind: 'llm', group: kbSelGroupName(group, lang), model })
                      },
                      h('button', {
                        type: 'button', role: 'menuitemradio', 'aria-checked': isCurrent ? 'true' : 'false',
                        className: 'kbmsl-row' + (isCurrent ? ' is-on' : ''), 'data-kbmsl-row': group.id + '/' + model.id, disabled: busy,
                        onFocus: () => setHovered({ kind: 'llm', group: kbSelGroupName(group, lang), model }),
                        onClick: () => { if (group.id === KB_SEL_KYBERNOS) pickCloud(model, kbSelFree(prices[model.id])); else pick(group.id, model.id) },
                      },
                      h('span', { className: 'kbmsl-tick', 'aria-hidden': 'true' }, isCurrent ? h('svg', { width: '14', height: '14', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2.4', strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M5 12l5 5L20 7' })) : null),
                      // under the name, not beside it: a tag and a price on one line left « Clau… » of the recommended model on a phone
                      h('span', { className: 'kbmsl-name' }, group.id === KB_SEL_GPU && typeof model.name === 'string' && model.name.lastIndexOf(' · ') > 0 ? model.name.slice(0, model.name.lastIndexOf(' · ')) : (typeof model.name === 'string' && model.name !== '' ? model.name : model.id),
                        group.id === KB_SEL_KYBERNOS && model.id === recommended ? h('span', { className: 'kbmsl-sub', 'data-kb': 'model-seat-recommended' }, say(['Conseillé', 'Recommended'])) : null,
                        group.id === KB_SEL_GPU && kbSelGpuMeta(model) !== '' ? h('span', { className: 'kbmsl-sub kbmsl-gpu-meta', 'data-kb': 'model-seat-gpu-meta' }, kbSelGpuMeta(model)) : null),
                      group.id === KB_SEL_GPU ? h('span', { className: 'kbmsl-badge kbmsl-gpu-badge', 'data-kb': 'model-seat-gpu-row-private' }, say(['Privé', 'Private'])) : null,
                      group.id === KB_SEL_KYBERNOS && kbSelFree(prices[model.id]) ? h('span', { className: 'kbmsl-price kbmsl-free', 'data-kb': 'model-seat-free' }, say(['Gratuit', 'Free']))
                        : (group.id === KB_SEL_KYBERNOS && kbSelPrice(prices[model.id]) !== '' ? h('span', { className: 'kbmsl-price', 'data-kb': 'model-seat-price' }, kbSelPrice(prices[model.id])) : null)),
                      h('button', {
                        type: 'button', className: 'kbmsl-fav' + (fav ? ' is-fav' : ''), 'data-kb': 'model-seat-fav',
                        title: fav ? say(['Retirer des favoris', 'Remove from favorites']) : say(['Ajouter aux favoris', 'Pin to favorites']),
                        'aria-label': say(['Favori', 'Favorite']), onClick: (ev) => toggleSeatFav('llm', group.id, model.id, ev)
                      }, fav ? '★' : '☆'),
                      idxLabel !== '' ? h('span', { className: 'kbmsl-kbd', title: say(['Raccourci', 'Shortcut']) + ' ' + idxLabel }, idxLabel) : null)
                    })))))),
          // Right pane: T3 Reasoning efforts (for Kybernos LLM OR External Worker models with efforts) + live Hover Model Skills card
          h('div', { className: 'kbmsl-right' },
            wkReasoningPreview !== null ? h('div', { className: 'kbmsl-efforts', 'data-kb': 'model-seat-wk-efforts' },
              h('div', { className: 'kbmsl-rhead' },
                h('span', { className: 'kbmsl-el' }, say(['Raisonnement', 'Reasoning'])),
                h('span', { className: 'kbmsl-rsub', title: wkReasoningPreview.model.label || wkReasoningPreview.model.id }, wkReasoningPreview.model.label || wkReasoningPreview.model.id)),
              wkReasoningPreview.model.efforts.map((ef) => {
                const isCurTarget = workerSel !== null && workerSel.workerId === wkReasoningPreview.worker.id && workerSel.modelId === wkReasoningPreview.model.id
                const isDef = wkReasoningPreview.model.defaultEffort === ef
                const on = isCurTarget ? workerSel.effort === ef : isDef
                const efLabel = KB_EFFORT_LABELS[ef] || ef
                return h('button', {
                  key: ef, type: 'button', className: 'kbmsl-eff' + (on ? ' is-on' : ''), 'aria-pressed': on ? 'true' : 'false',
                  'data-kb': 'model-seat-wk-effort', 'data-effort': ef,
                  onClick: () => selectWorkerModel(wkReasoningPreview.worker, wkReasoningPreview.model, ef)
                }, h('span', { className: 'kbmsl-eff-l' }, h('span', null, efLabel), isDef ? h('span', { className: 'kbmsl-def' }, say(['Défaut', 'Default'])) : null), on ? h('span', null, '✓') : null)
              }))
              : (activeWorkerRail === null && seatEfforts.length > 0 ? h('div', { className: 'kbmsl-efforts' },
                h('div', { className: 'kbmsl-rhead' },
                  h('span', { className: 'kbmsl-el' }, say(['Raisonnement', 'Reasoning'])),
                  h('span', { className: 'kbmsl-rsub', title: currentName }, currentName)),
                seatEfforts.map((level, idx) => {
                  const isDef = level.default === true || (currentModel !== null && currentModel.reasoning && currentModel.reasoning.defaultEffort === level.id) || (idx === 0 && !seatEfforts.some((l) => l.default === true || (currentModel !== null && currentModel.reasoning && currentModel.reasoning.defaultEffort === l.id)))
                  const on = workerSel === null && ((effortName !== '' && effortName === (typeof level.name === 'string' ? level.name : level.id)) || (effortName === '' && current !== null && current.reasoningEffort === level.id))
                  return h('button', {
                    key: level.id, type: 'button', className: 'kbmsl-eff' + (on ? ' is-on' : ''), 'aria-pressed': on ? 'true' : 'false',
                    'data-kb': 'model-seat-effort', 'data-effort': level.id, disabled: busy,
                    onClick: () => { if (current !== null) pick(current.provider, current.model, level.id) },
                  }, h('span', { className: 'kbmsl-eff-l' }, h('span', null, typeof level.name === 'string' && level.name !== '' ? level.name : level.id), isDef ? h('span', { className: 'kbmsl-def' }, say(['Défaut', 'Default'])) : null), on ? h('span', null, '✓') : null)
                })) : null),
            skillPreview !== null && skillPreview.model !== null && skillPreview.model !== undefined ? (() => {
              const sk = extractSkills(skillPreview)
              const hasReasoningAbove = wkReasoningPreview !== null || (activeWorkerRail === null && seatEfforts.length > 0)
              return h('div', { className: 'kbmsl-skills', 'data-kb': 'model-seat-skills', onMouseLeave: () => setSkillTip(null) },
                skillTip !== null ? h('div', { className: 'kbmsl-sk-tip', role: 'tooltip', 'data-kb': 'model-seat-skill-tip' },
                  h('span', { className: 'kbmsl-sk-dot', style: { background: skillTip.on ? skillTip.color : 'var(--dsw-alias-label-tertiary)' } }),
                  h('strong', null, skillTip.label),
                  h('span', null, skillTip.on ? say(['Disponible', 'Supported']) : say(['Non pris en charge', 'Not supported']))) : null,
                h('div', { className: 'kbmsl-sk-top' },
                  h('span', { className: 'kbmsl-sk-k' }, say(['SKILLS', 'SKILLS'])),
                  h('span', { className: 'kbmsl-badge' }, sk.meta)),
                !hasReasoningAbove ? h('div', { className: 'kbmsl-sk-name', title: String(skillPreview.model.name || skillPreview.model.label || skillPreview.model.id) }, String(skillPreview.model.name || skillPreview.model.label || skillPreview.model.id)) : null,
                h('div', { className: 'kbmsl-sk-icons', role: 'list', 'aria-label': say(['Compétences du modèle', 'Model skills']) },
                  sk.badges.map((b) => {
                    const tipText = b.label + ' — ' + (b.on ? say(['Disponible', 'Supported']) : say(['Non pris en charge', 'Not supported']))
                    // Recette 2026-12-12 (U-39): a skill badge says something and does nothing, so it is not a button (it was a Tab stop with no action);
                    // its name is read by a screen reader from the list item, and the tip still follows the pointer.
                    return h('span', {
                      key: b.id, role: 'listitem',
                      className: 'kbmsl-sk-ic' + (b.on ? ' on' : ' off'),
                      'data-kb': 'model-seat-skill-' + b.id,
                      'aria-label': tipText,
                      style: b.on ? { color: b.color, borderColor: 'color-mix(in srgb,' + b.color + ' 34%,transparent)', background: 'color-mix(in srgb,' + b.color + ' 13%,transparent)' } : undefined,
                      onMouseEnter: () => setSkillTip(b),
                      onMouseLeave: () => setSkillTip(null)
                    }, skillIconSvg(b.id))
                  })))
            })() : null)))
      )
    }
    try {
      // Le moteur s'obtient par `ctx.inject([...])`, jamais par `ctx.get` à la pose : la fabrique du sélecteur natif
      // fait exactement cela (`ctx.inject(["slots","modelDirectories"], …)`) parce que la résolution d'un répertoire
      // touche `remote.session` — un accès hors inject échoue (« cannot get property "remote.session" without
      // inject », mesuré le 28/10 : le siège plantait et le composer perdait son contrôle).
      ctx.inject(['slots', 'modelDirectories', 'remote.session'], (scope) => {
        const models = scope.modelDirectories
        if (models === null || models === undefined || typeof models.directoryFor !== 'function') return
        scope.effect(() => scope.slots.inject('conversation.input.model', () => scope.slots.register({
          name: 'conversation.input.model', id: 'kybernos-model-seat', priority: -1,
          // The engine's own seam for a session-scoped composer control: the owner passes `locked` only, and
          // the session id reaches the occupant here (measured on the native picker, same signature).
          inject: (sessionId) => {
            try {
              const dir = models.directoryFor(sessionId)
              return {
                sessionId: typeof sessionId === 'string' ? sessionId : '',
                store: dir !== null && dir !== undefined ? dir.store : null,
                load: () => (dir !== null && dir !== undefined ? dir.load() : Promise.resolve()),
                select: (selection) => (dir !== null && dir !== undefined ? dir.select(selection) : Promise.resolve({ ok: true })),
              }
            } catch (e) { return { sessionId: typeof sessionId === 'string' ? sessionId : '', store: null, load: () => Promise.resolve(), select: () => Promise.resolve({ ok: true }) } }
          },
        }, KbModelSeat)), 'kybers: the composer’s model seat (Kybernos first)')
      })
    } catch (e) { /* moteur sans modelDirectories : le sélecteur natif garde sa place */ }
    // The model seat's rules live in model-seat.css, served by the host (client.js stays under the repository's 4 MB cap); fetched once at start.
    ctx.effect(() => {
      let off = null
      let gone = false
      fetch('/kybernos-technique/model-seat.css', { credentials: 'same-origin' })
        .then((r) => (r.ok === true ? r.text() : ''))
        .then((css) => { if (gone === false && css !== '') off = styles.insert(css) })
        .catch(() => { /* host route missing until DSH restarts: the seat stays unstyled, nothing breaks */ })
      return () => { gone = true; if (off !== null) off() }
    }, 'kybers: styles of the model seat')

  },
}
  } catch (kbBootError) {
    try {
      console.error('[kybernos] load failed — plugin disabled, GUI preserved', kbBootError)
    } catch (e2) { /* console indisponible */ }
    return { apply() { /* plugin desactive apres erreur de chargement */ } }
  }
  },
});
