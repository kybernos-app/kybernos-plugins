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
    // Auto Mode answered with another model because a provider refused the person's key: said once per key (the server keeps « told »), in a
    // card that blocks nothing. No answer from the route (Auto Mode not installed): no card.
    const KbKeyRefused = (props) => {
      const told = React.useState(null)
      const count = props.count
      React.useEffect(() => {
        if (told[0] !== null || !(count > 0)) return undefined
        const id = setTimeout(async () => {
          try {
            const j = await (await fetch('/kybernos-auto/refused-keys', { cache: 'no-store' })).json()
            const first = j !== null && typeof j === 'object' && Array.isArray(j.keys) ? j.keys[0] : undefined
            if (first === undefined || typeof first.name !== 'string') return
            told[1](first)
            await fetch('/kybernos-auto/refused-keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ route: first.route }) })
          } catch (e) { /* no card */ }
        }, 1500)
        return () => clearTimeout(id)
      }, [count, told[0]])
      if (told[0] === null || told[0] === false) return null
      const lang = kbNmLang()
      const L = KB_OB_LANGS.find((l) => l.id === lang) || KB_OB_LANGS[0]
      const T = (key, vars) => kbObText(lang, key, vars)
      const title = T('nm.key.t', { name: told[0].name })
      return h('div', { className: 'kbnm', dir: L.rtl ? 'rtl' : 'ltr', lang: L.id, 'data-kb': 'key-refused', role: 'status', 'aria-label': title },
        h('button', { type: 'button', className: 'kbnm-x', 'aria-label': T('close'), onClick: () => told[1](false) }, '\u00d7'),
        h('div', { className: 'kbnm-t' }, title),
        h('div', { className: 'kbnm-s' }, T('nm.key.s', { name: told[0].name })),
        h('div', { className: 'kbnm-row' }, h('button', { type: 'button', className: 'kbnm-btn', 'data-kb': 'key-refused-check', onClick: () => { told[1](false); kbOpenSettingsPage(['kybernos-models', 'models']) } }, T('nm.key.check'))))
    }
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
      if (down === null) return h(KbKeyRefused, { key: sid, count: Array.isArray(nodes) ? nodes.length : 0 })
      if (awayPair[0] === stateKey) return null
      const lang = kbNmLang()
      const L = KB_OB_LANGS.find((l) => l.id === lang) || KB_OB_LANGS[0]
      const T = (key, vars) => kbObText(lang, key, vars)
      const which = down.kind
      const says = { down: [T('nm.down.t.down'), T('nm.down.s.down')], busy: [T('nm.down.t.busy'), T('nm.down.s.busy')], cloud: [T('nm.down.t.cloud'), T('nm.down.s.cloud')], key: [T('nm.down.t.key'), T('nm.down.s.key')], gone: [T('nm.down.t.gone'), T('nm.down.s.gone')], quota: [T('nm.down.t.quota'), T('nm.down.s.quota')] }
      const title = says[which][0]
      const sentence = says[which][1]
      const putBack = () => { try { kbPrefillDraft(down.prompt, 0, sid) } catch (e) { /* the person types it again */ } phasePair[1]('back') }
      // The model selector of this same conversation (two chats can be open side by side).
      const pick = (ev) => { let box = ev.currentTarget; while (box !== null && box.querySelector('.kbmsl-trigger') === null) box = box.parentElement; if (box !== null) box.querySelector('.kbmsl-trigger').click() }
      return h('div', { className: 'kbnm', dir: L.rtl ? 'rtl' : 'ltr', lang: L.id, 'data-kb': 'model-down', 'data-kind': which, role: 'region', 'aria-label': title },
        h('button', { type: 'button', className: 'kbnm-x', 'aria-label': T('close'), onClick: () => awayPair[1](stateKey) }, '\u00d7'),
        h('div', { className: 'kbnm-t' }, title),
        h('div', { className: 'kbnm-s' }, sentence),
        phasePair[0] === 'back' ? h('div', { className: 'kbnm-ok' }, T('nm.resent')) : null,
        h('div', { className: 'kbnm-row' },
          phasePair[0] === 'back' ? null : h('button', { type: 'button', className: 'kbnm-btn kbnm-primary', 'data-kb': 'model-down-resend', onClick: putBack }, T('nm.resend')),
          h('button', { type: 'button', className: 'kbnm-btn', 'data-kb': 'model-down-pick', onClick: pick }, T('nm.down.pick')),
          which === 'key' ? h('button', { type: 'button', className: 'kbnm-btn', 'data-kb': 'model-down-key', onClick: () => kbOpenSettingsPage(['kybernos-models', 'models']) }, T('nm.key.check')) : null))
    }
    ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
      { name: 'conversation.input.dock', id: 'kybernos-model-down', order: 21 }, KbModelDown)), 'kybernos: “the model is not answering” card')
    // Local echo is not a receipt. Only the current open human turn can confirm admission.
    const kbReceiptPhase = (nodes, pending, running) => {
      const waiting = pending ? (running ? 'preparing' : 'sending') : ''
      if (!running || !Array.isArray(nodes)) return waiting
      let phase = 'received'
      for (let i = nodes.length - 1; i >= 0; i--) {
        const node = nodes[i]
        const turn = node?.location?.turn
        if (!turn) continue
        if (turn.status !== 'open') break
        if (node.kind === 'assistant-step' && node.data?.blocks?.some(b => b?.kind === 'text' && b.text?.trim())) return 'text'
        if (node.kind === 'compaction' && node.data?.status === 'running') return 'compacting'
        if (node.kind === 'assistant-step') phase = 'working'
        if (node.kind === 'user') {
          const source = node.data?.source
          return source?.kind === 'user' && (!pending || source.rpcId === pending) ? phase : waiting
        }
      }
      return waiting
    }
    const kbReceiptLabels = {
      fr: { sending: 'Envoi en cours…', preparing: 'Préparation du chat…', compacting: 'Résumé de la conversation en cours…', working: 'Kaby travaille sur ta demande…', received: 'Message reçu par Kaby' },
      en: { sending: 'Sending…', preparing: 'Preparing chat…', compacting: 'Summarizing conversation…', working: 'Kaby is working on your request…', received: 'Kaby received your message' },
    }
    const KbReceipt = ({ useSession, useChat }) => {
      const pending = useSession(s => s.pendingSubmissions?.findLast(x => x.placement === 'transcript')?.requestId)
      const running = useSession(s => s.running)
      const phase = useChat(c => kbReceiptPhase(c.nodes?.valuesCache, pending, running))
      const clock = React.useRef(null)
      React.useEffect(() => {
        try {
          if (pending && clock.current?.id !== pending) clock.current = { id: pending, start: performance.now() }
          const sample = clock.current
          if (!sample) return
          if (!pending && !running) { clock.current = null; return }
          if (phase && phase !== 'sending' && phase !== 'preparing') {
            const measure = name => {
              performance.clearMeasures(name)
              performance.measure(name, { start: sample.start })
            }
            if (!sample.received) { sample.received = true; measure('kaby:submit-to-host-echo') }
            if (phase === 'text') { clock.current = null; measure('kaby:submit-to-first-text') }
          }
        } catch { clock.current = null }
      }, [pending, running, phase])
      if (!phase || phase === 'text') return null
      const label = (kbReceiptLabels[kbNmLang()] || kbReceiptLabels.en)[phase]
      return h('div', { role: 'status', 'data-kb': 'turn-receipt', 'data-phase': phase,
        style: { margin: '0 auto 6px', paddingInline: 12, fontSize: 13, lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary)' } }, label)
    }
    try {
      ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
        { name: 'conversation.input.dock', id: 'kybernos-turn-receipt', order: 20 },
        p => typeof p?.useSession === 'function' && typeof p.useChat === 'function' ? h(KbReceipt, { ...p, key: p.sessionId }) : null)), 'kybernos: turn receipt')
    } catch { /* Older clients keep their native local echo. */ }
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
    // The thinking level of each favorite, keyed like `kb.model.favorites.v1` ('llm|provider|model'). A separate key, so the list stays plain strings.
    const KB_SEL_FAV_LEVELS_KEY = 'kb.model.favoriteLevels.v1'
    /** Reads the favorites' levels; anything that is not a string level is dropped, a broken value reads as none. Pure but for `storage.getItem`. */
    const kbSelReadFavLevels = (storage) => {
      try {
        if (storage === null || storage === undefined || typeof storage.getItem !== 'function') return {}
        const parsed = JSON.parse(storage.getItem(KB_SEL_FAV_LEVELS_KEY) || '{}')
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
        const out = {}
        for (const k of Object.keys(parsed)) if (typeof parsed[k] === 'string' && parsed[k] !== '' && k.split('|').length >= 3) out[k] = parsed[k]
        return out
      } catch (e) { return {} }
    }
    /** The map with `favKey` set to `effort` ('' removes it); the same object when nothing changes, at most 64 entries. Pure. */
    const kbSelSetFavLevel = (levels, favKey, effort) => {
      const prev = levels !== null && typeof levels === 'object' ? levels : {}
      if (typeof favKey !== 'string' || favKey === '') return prev
      const value = typeof effort === 'string' ? effort : ''
      if ((prev[favKey] || '') === value) return prev
      const next = Object.assign({}, prev)
      if (value === '') delete next[favKey]
      else next[favKey] = value
      const keys = Object.keys(next)
      if (keys.length > 64) for (const k of keys.slice(0, keys.length - 64)) if (k !== favKey) delete next[k]
      return next
    }
    // Auto Mode in the picker (lot 2, 2026-12-18): the « A » badge says whether Auto Mode may use a model, the four chips filter the list, and only
    // the list (owner, 2026-12-23: a chip that also set a rule of Auto Mode read as « the filters do not work »; the rules are in AI Routing). The list is the one kybernos-auto already routes among (`autoWhitelist` + `autoScope` in
    // <DSH home>/kybernos/settings.json), read and written through its routes: no second store.
    const KB_SEL_CHIPS = ['free', 'local', 'zdr', 'europe']
    /** The `route/model` key Auto Mode knows a row by; '' for a worker's model (Auto Mode does not route to workers). Pure. */
    const kbSelAutoCle = (row) => row !== null && typeof row === 'object' && row.kind === 'llm' && row.model && typeof row.model.id === 'string' ? row.autoCle || row.owner + '/' + row.model.id : ''
    /** The memory's #privacy rules (lot 4, 2026-12-18) as locks on the chips: a rule that keeps some data on the person's machines locks
     *  « On my machines », one that allows no-retention providers too locks « No data kept · ZDR », one that asks for Europe locks « Hosted in
     *  Europe ». Each lock keeps the notes behind it, to quote them. Pure. */
    const kbSelMemoryLocks = (regles) => {
      const locks = {}
      for (const x of Array.isArray(regles) ? regles : []) {
        if (x === null || typeof x !== 'object' || typeof x.text !== 'string' || x.rule === null || typeof x.rule !== 'object') continue
        const req = Array.isArray(x.rule.require) ? x.rule.require : []
        const keys = []
        if (req.indexOf('local') >= 0) keys.push('local')
        else if (req.indexOf('zdr') >= 0 || req.indexOf('local_or_zdr') >= 0) keys.push('zdr')
        if (req.indexOf('eu') >= 0) keys.push('europe')
        for (const k of keys) (locks[k] = locks[k] || []).push({ text: x.text, when: x.rule.when, check: x.rule.check === true })
      }
      return locks
    }
    /** The answer of /kybernos-auto/seat, checked; null when it does not read (no Auto plugin: no badge, no chip). Pure. */
    const kbSelSeatState = (j) => {
      if (j === null || typeof j !== 'object' || j.ok !== true || !Array.isArray(j.whitelist)) return null
      const strs = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x !== '') : [])
      const c = j.contraintes !== null && typeof j.contraintes === 'object' ? j.contraintes : {}
      const flags = new Map()
      for (const m of Array.isArray(j.models) ? j.models : []) if (m !== null && typeof m === 'object' && typeof m.cle === 'string') flags.set(m.cle, { free: m.free === true, local: m.local === true, zdr: m.zdr === true, europe: m.europe === true })
      return {
        scope: ['all', 'free', 'custom'].indexOf(j.scope) >= 0 ? j.scope : 'all', explicite: strs(j.explicite), exclus: strs(j.exclus), whitelist: strs(j.whitelist),
        max: Number.isInteger(j.max) && j.max > 0 ? j.max : 64,
        contraintes: { free: c.free === true, local: c.local === true, zdr: c.zdr === true, europe: c.europe === true }, flags,
        locks: kbSelMemoryLocks(j.memoire !== null && typeof j.memoire === 'object' ? j.memoire.regles : []),
        // Level 2 (lot 5): the tasks of a chat on a model picked by hand follow Auto Mode, or the chat's model (the default).
        taches: j.taches === 'auto' ? 'auto' : 'same',
        // Who picks the model of a picture, a video or a sound (kybernos-auto keeps it, kybernos-cloud reads it). Null: a host that does not know it.
        creations: kbSelMakeRules(j.creations),
        // The routing's settings as saved, for the priority Auto Mode draws in the panel.
        reglages: j.reglages !== null && typeof j.reglages === 'object' ? j.reglages : null
      }
    }
    // The composer's panel (owner, 2026-12-24): one window for the model of Kaby, its subtasks, the creations of the agents, and the computer each works on.
    // The engine's refusal of a model in a subtask's chat, when the main chat above it is not loaded, or a message waits in the subtask.
    const kbSelAsleep = (result) => result !== null && result !== undefined && result.ok !== true && result.error?.code === 'subagent/model-selection-unavailable'
    const KB_SEL_ASLEEP = ['ce chat est celui d’une sous-tâche, et son modèle ne peut pas changer pour l’instant. Réessaie quand elle a fini, ou choisis le modèle dans le chat principal.', 'this chat belongs to a subtask, and its model cannot change right now. Try again once it has finished, or pick the model in the main chat.']
    const KB_SEL_KINDS = ['image', 'video', 'audio']
    const KB_SEL_ADV_KEY = 'kb.model.advanced.v1'
    /** `{ image: { mode, models, one }, … }` as the host sent it, checked; null when it did not. `models` null: never set, the two best then. Pure. */
    const kbSelMakeRules = (v) => v === null || typeof v !== 'object' ? null : Object.fromEntries(KB_SEL_KINDS.map((k) => {
      const x = v[k] !== null && typeof v[k] === 'object' ? v[k] : {}
      return [k, { mode: ['auto', 'one'].indexOf(x.mode) >= 0 ? x.mode : 'ask', models: Array.isArray(x.models) ? x.models.filter((m) => typeof m === 'string') : null, one: typeof x.one === 'string' ? x.one : '' }]
    }))
    /** The answer of /kybernos-cloud/creations: `{ connected, partial, best, rows }`, each row with its kind and who runs it; null when it does not read. Pure. */
    const kbSelCreations = (j) => {
      if (j === null || typeof j !== 'object' || j.ok !== true) return null
      const rows = KB_SEL_KINDS.flatMap((kind) => (Array.isArray(j[kind]) ? j[kind] : []).filter((m) => m !== null && typeof m === 'object' && typeof m.key === 'string').map((m) => Object.assign({}, m, {
        kind, name: typeof m.name === 'string' && m.name !== '' ? m.name : m.key, by: m.gpu !== true ? 'Kybernos Cloud' : typeof m.where === 'string' && m.where !== '' ? m.where : 'Kybernos GPU'
      })))
      const best = j.best !== null && typeof j.best === 'object' ? j.best : {}
      return { connected: j.connected === true, partial: Array.isArray(j.partial) ? j.partial : [], rows, best: Object.fromEntries(KB_SEL_KINDS.map((k) => [k, Array.isArray(best[k]) ? best[k] : []])) }
    }
    /** Does a creation fit « Only models that are… »? A GPU of the person counts as one of their machines (the host says the same, creations.mjs `fits`). Pure. */
    const kbSelMakeFits = (row, rules) => (rules.free !== true || row.free === true) && (row.gpu === true || (rules.local !== true && (rules.zdr !== true || row.zdr === true) && (rules.europe !== true || row.europe === true)))
    /** The rule of a kind as the panel draws it: what is drafted over what is saved, and the two best while the « A » was never given by hand. Pure. */
    const kbSelMakeRule = (saved, draft, best) => { const x = Object.assign({}, saved, draft); return Object.assign(x, { models: x.models === null ? best : x.models }) }
    /** The models Auto can pick for a kind now. Pure. */
    const kbSelMakePool = (rows, kind, rule, rules) => rows.filter((m) => m.kind === kind && m.off === undefined && kbSelMakeFits(m, rules) && rule.models.indexOf(m.key) >= 0)
    /** Is a kind different from what is saved? Only what its mode uses counts. Pure. */
    const kbSelMakeDirty = (saved, rule, best) => rule.mode !== saved.mode || (rule.mode === 'auto' && !kbSelSameList(rule.models, saved.models === null ? best : saved.models)) || (rule.mode === 'one' && rule.one !== saved.one)
    /** Where Kaby (`kaby`) and its subtasks (`tasks`) work: 'mac' or a computer's id, from the choice of the chat (local, hybrid, cloud). Pure. */
    const kbSelPlaceOf = (run) => {
      const id = run && run.target ? run.target.id : 'mac'
      return { kaby: run && run.mode === 'cloud' ? id : 'mac', tasks: run && run.mode !== 'local' ? id : 'mac' }
    }
    /** Moving one of the two. Kaby on a computer takes the subtasks along; back on this Mac, they go back where they were with it. Pure. */
    const kbSelPlaceNext = (place, saved, role, id) => role === 'tasks' ? (place.kaby !== 'mac' ? place : { kaby: 'mac', tasks: id })
      : id !== 'mac' ? { kaby: id, tasks: id } : place.kaby === 'mac' ? place : { kaby: 'mac', tasks: saved.kaby === 'mac' ? saved.tasks : 'mac' }
    /** The same choice, as the host keeps it. Pure. */
    const kbSelPlaceWrite = (place, machines) => {
      const id = place.tasks
      if (id === 'mac') return { id: null, name: '', mode: 'local' }
      return { id, name: (machines.find((m) => m.id === id) || { name: '' }).name, mode: place.kaby === 'mac' ? 'hybrid' : 'cloud' }
    }
    /** Does a model pass the chips that are on? A model the routing knows nothing of passes none of them. Pure. */
    const kbSelPassChips = (flags, chips) => KB_SEL_CHIPS.every((k) => chips === null || typeof chips !== 'object' || chips[k] !== true || (flags !== null && flags !== undefined && flags[k] === true))
    /** The list Auto Mode would get from a click: `toggle` one key, `add` or `remove` several (« Select all », « Deselect all » on the models
     *  shown). Starts from the typed list, or from what Auto Mode routes among now when it works on « all » or « free » models: the result is
     *  always a typed list. Refused when it would be empty (an empty list means every model to the router) or longer than the host keeps; `draft`
     *  lets an empty list through, the picker then blocks its Confirm and says why. Pure. */
    const kbSelAutoNext = (seat, op, cles, draft) => {
      if (seat === null || typeof seat !== 'object') return { error: 'none' }
      // « Every model » or « the free models »: a click leaves models out (or lets them back in) and the scope stays, so a model connected
      // later still gets its A badge. A typed list of 597 among 598 was refused as over the cap (owner, 2026-12-18: « I cannot turn an A off »).
      if (seat.scope !== 'custom') {
        const ks = (Array.isArray(cles) ? cles : [cles]).filter((x) => typeof x === 'string' && x !== '')
        const ex = Array.isArray(seat.exclus) ? seat.exclus.slice() : []
        const dedans = (k) => seat.whitelist.indexOf(k) >= 0
        let sortir = [], entrer = []
        if (op === 'toggle') { if (ks.length !== 1) return { error: 'none' }; if (dedans(ks[0])) sortir = ks; else entrer = ks }
        else if (op === 'add') entrer = ks
        else if (op === 'remove') sortir = ks
        const exclude = ex.filter((k) => entrer.indexOf(k) < 0).concat(sortir.filter((k, i) => ex.indexOf(k) < 0 && sortir.indexOf(k) === i))
        const reste = seat.whitelist.filter((k) => sortir.indexOf(k) < 0).length + entrer.filter((k) => !dedans(k)).length
        if (reste === 0 && draft !== true) return { error: 'empty' }
        return { exclude }
      }
      const base = (seat.scope === 'custom' ? seat.explicite : seat.whitelist).slice()
      const keys = (Array.isArray(cles) ? cles : [cles]).filter((x) => typeof x === 'string' && x !== '')
      let list = base
      if (op === 'toggle') list = keys.length !== 1 ? base : (base.indexOf(keys[0]) >= 0 ? base.filter((x) => x !== keys[0]) : base.concat(keys))
      else if (op === 'add') list = base.concat(keys.filter((k, i) => base.indexOf(k) < 0 && keys.indexOf(k) === i))
      else if (op === 'remove') list = base.filter((x) => keys.indexOf(x) < 0)
      if (list.length === 0 && draft !== true) return { error: 'empty' }
      if (list.length > seat.max) return { error: 'max' }
      return { list }
    }
    /** How many models Auto Mode may route to (lot 3, the pane's sentence): in the list, known to the routing, and meeting its constraints. */
    const kbSelAutoPool = (seat) => {
      if (seat === null || typeof seat !== 'object' || !Array.isArray(seat.whitelist) || !(seat.flags instanceof Map)) return null
      return new Set(seat.whitelist.filter(c => seat.flags.has(c) && kbSelPassChips(seat.flags.get(c), seat.contraintes || {}))).size
    }
    /** The seat as it would be after `next` (kbSelAutoNext): what the picker draws until Confirm. Pure. */
    const kbSelAutoDraft = (seat, next) => {
      if (next.exclude === undefined) return Object.assign({}, seat, { scope: 'custom', explicite: next.list, whitelist: next.list.slice() })
      const back = seat.exclus.filter((k) => next.exclude.indexOf(k) < 0 && seat.whitelist.indexOf(k) < 0)
      return Object.assign({}, seat, { exclus: next.exclude, whitelist: seat.whitelist.filter((k) => next.exclude.indexOf(k) < 0).concat(back) })
    }
    const kbSelSameList = (a, b) => { const x = new Set(a); const y = new Set(b); return x.size === y.size && [...x].every((k) => y.has(k)) }
    /** « 5 h », « 24 h », « Weekly », « Monthly », else days: a usage window by its length in minutes. Pure. */
    const kbSelWindowName = (minutes, lang) => minutes === 10080 ? kbSelSay(['Semaine', 'Weekly'], lang) : minutes >= 43200 && minutes <= 44640 ? kbSelSay(['Mois', 'Monthly'], lang)
      : minutes % 1440 === 0 && minutes > 1440 ? minutes / 1440 + kbSelSay([' jours', ' days'], lang) : minutes >= 60 ? Math.round(minutes / 60) + ' h' : minutes + ' min'
    /** « 3h 10m », « 2d 19h »: how long until a window starts again; '' when it is not known or past. Pure. */
    const kbSelIn = (at, now, lang) => {
      if (typeof at !== 'number' || !(at > now)) return ''
      const m = Math.max(1, Math.round((at - now) / 60000))
      const d = Math.floor(m / 1440), hh = Math.floor(m % 1440 / 60)
      return d > 0 ? d + kbSelSay(['j ', 'd '], lang) + hh + 'h' : hh > 0 ? hh + 'h ' + String(m % 60).padStart(2, '0') + 'm' : m + ' min'
    }
    /** What is left of each connected plan, for « Usage »: Kybernos Cloud as the server counts it (`/kybernos-cloud/quota`), ChatGPT and Claude as they said
     *  it with their last answer (`/kybernos-models/plan-limits`). A provider that is not connected has no row; one that said nothing yet has no window. Pure. */
    const kbSelUsage = (quota, plan, limits, now) => {
      const out = []
      const q = quota !== null && typeof quota === 'object' ? quota : {}
      if (q.ok === true) {
        const server = typeof q.server_time === 'string' && Number.isFinite(Date.parse(q.server_time)) ? Date.parse(q.server_time) : now
        const windows = (Array.isArray(q.usage) ? q.usage : []).filter((w) => w !== null && typeof w === 'object' && w.empty !== true && Number(w.window_seconds) > 0 && Number.isFinite(w.used_percent)).map((w) => {
          const at = typeof w.resets_at === 'string' ? Date.parse(w.resets_at) : NaN
          return { minutes: Number(w.window_seconds) / 60, leftPct: w.exhausted === true ? 0 : Math.max(0, Math.min(100, Math.round(100 - w.used_percent))), resetAt: w.exhausted === true && at > server ? now + at - server : null, team: w.kind === 'pool', ...(w.exhausted !== true && (w.lifted === true || w.lifted_by_topup === true) ? { lifted: true } : {}) }
        })
        out.push({ id: 'kybernos', name: 'Kybernos Cloud', plan: typeof plan === 'string' ? plan : '', none: q.no_plan === true, windows })
      }
      const names = { chatgpt: ['Abonnement ChatGPT', 'ChatGPT subscription'], claude: ['Abonnement Claude', 'Claude subscription'] }
      for (const x of limits !== null && typeof limits === 'object' && Array.isArray(limits.providers) ? limits.providers : []) {
        if (x === null || typeof x !== 'object' || x.connected !== true || names[x.id] === undefined) continue
        out.push({ id: x.id, name: names[x.id], plan: typeof x.plan === 'string' ? x.plan : '', windows: (Array.isArray(x.windows) ? x.windows : []).filter((w) => w !== null && typeof w === 'object' && Number.isFinite(w.leftPct) && w.minutes > 0) })
      }
      return out
    }
    /** The plan a model draws on; '' for a provider whose limits nobody tells. Pure. */
    const kbSelUsageOf = (row) => row && !row.worker ? { kybernos: 'kybernos', 'openai-codex': 'chatgpt', 'claude-local': 'claude' }[row.owner] || '' : ''
    /** The window with the least left among some plans, or null. Pure. */
    // A window past its limit while an added budget lets calls through (`lifted`) blocks nothing: it raises no alarm (owner's own account, 2026-12-23).
    const kbSelLowest = (usage, only) => usage.filter((u) => !only || u.id === only).reduce((low, u) => u.windows.filter((w) => w.lifted !== true).reduce((l, w) => l === null || w.leftPct < l.leftPct ? { id: u.id, name: u.name, leftPct: w.leftPct } : l, low), null)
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
    // Keep the catalogue identity separate from the displayed provider: two routes can serve the same model.
    const kbSelBrand = (group, model, lang) => {
      if (group && group.id !== KB_SEL_KYBERNOS) return kbSelGroupName(group, lang) || group.id
      const vendor = [model.brand, model.vendor, model.providerName, model.provider].find(v => typeof v === 'string' && v && v !== KB_SEL_KYBERNOS)
      if (vendor) return vendor
      const label = String(model.name || model.label || model.id).toLowerCase()
      const families = [['OpenAI', /gpt|codex|^o[134]/], ['Anthropic', /claude|sonnet|haiku|opus/], ['Google', /gemini|gemma/], ['Mistral', /mistral|ministral|codestral/], ['DeepSeek', /deepseek/], ['Alibaba', /qwen/], ['Moonshot', /kimi/], ['Z.ai', /glm/], ['Meta', /llama/], ['xAI', /grok/], ['MiniMax', /minimax/]]
      const match = families.find(pair => pair[1].test(label))
      return match ? match[0] : group ? 'Kybernos' : ''
    }
    const kbSelChoices = (groups, workers, prices, isFav, scope, filter, query, lang) => {
      const providers = new Map(), rows = [], entries = []
      const term = query.trim().toLowerCase()
      const add = (group, worker, model) => {
        const kind = worker ? 'worker' : 'llm'
        const owner = (worker || group).id
        const fav = isFav(kind, owner, model.id)
        if (scope === 'fav' && !fav) return
        const brand = kbSelBrand(group, model, lang) || worker.label || owner
        if (!worker || scope === 'fav') providers.set(brand, (providers.get(brand) || 0) + 1)
        if (scope !== 'fav' && scope !== (worker ? 'wk:' + owner : 'kybernos')) return
        if (filter && brand !== filter) return
        const name = worker ? model.label || model.id : model.name || model.id
        if (term && ![name, model.id, brand, owner, group?.name, model.provider, worker?.label, worker?.driverId].join(' ').toLowerCase().includes(term)) return
        const free = !worker && owner === KB_SEL_KYBERNOS && kbSelFree(prices[model.id])
        rows.push({ kind, owner, key: JSON.stringify([kind, owner, model.id]), brand, worker, model, name, fav, free })
      }
      for (const group of kbSelOrder(groups)) {
        for (const model of group.models) if (model && model.id && model.visible !== false) add(group, null, model)
      }
      for (const worker of workers) {
        if (!worker || worker.enabled === false) continue
        const models = kbGroupWorkerModels(worker.models).filter(m => m.visible !== false)
        if (scope !== 'fav') entries.push({ worker, count: models.length })
        if (scope === 'fav' || scope === 'wk:' + worker.id) for (const model of models) add(null, worker, model)
      }
      const tier = r => r.worker ? 3 : r.owner === KB_SEL_GPU ? 2 : r.free ? 1 : 0
      const order = new Map([...providers.keys()].map((brand, i) => [brand, i]))
      rows.sort((a, b) => tier(a) - tier(b) || (tier(a) ? 0 : order.get(a.brand) - order.get(b.brand)))
      return { rows, providers, workers: entries }
    }
    // The same model can be reached by an API key and by a coding CLI (« Runs through » in AI Providers): the list shows it once,
    // and the detail pane chooses the way. OpenCode's CLI names its models `opencode/<id>`.
    const KB_SEL_WAYS = [
      { cli: 'gemini-local', api: 'google', names: { cli: 'Gemini CLI', api: 'Google API' } },
      { cli: 'qwen-local', api: 'alibaba', names: { cli: 'Qwen Code', api: 'Alibaba API' } },
      { cli: 'opencode-local', api: 'opencode', names: { cli: 'OpenCode CLI', api: 'OpenCode Zen' } },
      { cli: 'hermes-local', api: '', names: { cli: 'Hermes', api: '' } },
    ]
    const KB_SEL_WAYS_KEY = 'kb.model.ways.v1'
    const kbSelWayOf = (owner) => { const pair = KB_SEL_WAYS.find(w => w.cli === owner || w.api === owner); return pair ? { pair, way: pair.cli === owner ? 'cli' : 'api' } : null }
    // Gemini CLI lists the preview Pro under its « customtools » id, with the model's own name.
    const kbSelWayId = (id) => String(id).toLowerCase().replace(/^(?:models|opencode)\//, '').replace(/-customtools$/, '')
    /** The models with two ways: `<api route>/<id>` → { api, cli }, each { group, model }. Pure. */
    const kbSelTwins = (groups) => {
      const twins = new Map()
      for (const pair of KB_SEL_WAYS) {
        const [api, cli] = [pair.api, pair.cli].map(id => groups.find(g => g && g.id === id))
        if (!api || !cli) continue
        const byId = new Map(cli.models.filter(m => m && m.id && m.visible !== false).map(m => [kbSelWayId(m.id), m]))
        for (const model of api.models) {
          const other = model && model.id && model.visible !== false ? byId.get(kbSelWayId(model.id)) : undefined
          if (other) twins.set(api.id + '/' + kbSelWayId(model.id), { api: { group: api, model }, cli: { group: cli, model: other } })
        }
      }
      return twins
    }
    const kbSelRowTwin = (twins, owner, id) => { const w = kbSelWayOf(owner); return w === null ? null : twins.get(w.pair.api + '/' + kbSelWayId(id)) || null }
    /** One row per model: the way in `keys` (what is being chosen, then what the chat uses), else the remembered one, else the API. Pure. */
    const kbSelMergeWays = (rows, twins, prefs, keys, isFav) => {
      if (twins.size === 0) return rows
      // A provider filter, the favorites or a search may keep one way only: that one is shown then.
      const listed = new Set(rows.map(r => r.key))
      return rows.flatMap(row => {
        const twin = row.worker ? null : kbSelRowTwin(twins, row.owner, row.model.id)
        if (twin === null) return [row]
        const id = twin.api.group.id + '/' + kbSelWayId(twin.api.model.id)
        const keyOf = way => JSON.stringify(['llm', twin[way].group.id, twin[way].model.id])
        const ways = { api: keyOf('api'), cli: keyOf('cli') }
        const both = listed.has(ways.api) && listed.has(ways.cli)
        if (both && row.key !== ways.api) return []
        const way = keys.map(k => k === ways.api ? 'api' : k === ways.cli ? 'cli' : '').find(Boolean) || (both ? (prefs[id] === 'cli' ? 'cli' : 'api') : row.key === ways.cli ? 'cli' : 'api')
        const { group, model } = twin[way]
        // Auto Mode knows the API way only.
        return [Object.assign({}, row, { owner: group.id, model, key: ways[way], name: twin.api.model.name || twin.api.model.id, fav: isFav('llm', group.id, model.id), way, ways, wayId: id, autoCle: twin.api.group.id + '/' + twin.api.model.id })]
      })
    }
    const kbSelReadWays = (storage) => {
      try { const v = JSON.parse(storage.getItem(KB_SEL_WAYS_KEY) || '{}'); return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {} } catch (e) { return {} }
    }
    const kbSelLevels = (row) => {
      if (!row) return []
      const m = row.model
      const values = row.kind === 'worker' && Array.isArray(m.efforts) ? m.efforts.map(id => ({ id })) : kbSelEfforts(m)
      const levels = values.filter((v, i) => v.id && values.findIndex(x => x.id === v.id) === i)
      const def = levels.find(v => v.id === (m.reasoning?.defaultEffort || m.defaultEffort)) || levels.find(v => v.default) || levels[0]
      return levels.map(v => ({ id: v.id, name: v.name || KB_EFFORT_LABELS[v.id] || v.id, default: v === def }))
    }
    /* The rows of the model menu, drawn as they are read: 434 at once, each with four controls, made the sheet late to open and stiff to scroll on a phone (owner, 2026-12-19). Reading further draws
     * the next rows only: the ones already there are kept as they are until the menu itself changes. */
    const KbSeatRows = (props) => {
      const all = props.groups.reduce((n, g) => n + g.items.length, 0)
      const [extra, setExtra] = React.useState(0)
      const made = React.useRef({ by: null, rows: [] })
      const cap = Math.min(all, 30 + extra)
      React.useEffect(() => {
        const list = props.listRef.current
        if (list === null || list === undefined || cap >= all) return
        const on = () => { if (list.scrollTop + list.clientHeight > list.scrollHeight - 1200) setExtra((n) => n + 20) }
        list.addEventListener('scroll', on, { passive: true })
        on()
        return () => list.removeEventListener('scroll', on)
      }, [cap, all])
      if (made.current.by !== props.renderRow) made.current = { by: props.renderRow, rows: [] }
      const kept = made.current.rows
      let at = 0
      return props.groups.map((g) => {
        const out = []
        for (const row of g.items) { if (at >= cap) break; if (kept[at] === undefined) kept[at] = props.renderRow(row, at + 1); out.push(kept[at]); at += 1 }
        return out.length === 0 ? null : h(React.Fragment, { key: g.label }, g.label === '' ? null : h('div', { className: 'section', 'data-kb': 'model-seat-section' }, g.label, h('span', { className: 'push dim' }, g.caption)), out)
      })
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
      const [draft, setDraft] = React.useState(null)
      const [auto, setAuto] = React.useState(false)
      const [saving, setSaving] = React.useState(null)
      const [favError, setFavError] = React.useState(false)
      const [filter, setFilter] = React.useState('')
      const [popup, setPopup] = React.useState(false)
      const listRef = React.useRef(null)
      const filterRef = React.useRef(null)
      const effortMemory = React.useRef(new Map())
      // Everything a person changes in the picker is a draft until Confirm (owner, 2026-12-23: « on a juste besoin de voir les modèles »): who picks (`who`),
      // the model and its level (`draft`), Auto Mode's settings (`patch`) and its list of models (`seatDraft`), who makes a picture, a video or a sound (`make`), the computer
      // (`placeDraft`). Only the favorites are kept at once.
      const [who, setWho] = React.useState({})
      const [patch, setPatch] = React.useState({})
      const [seatDraft, setSeatDraft] = React.useState(null)
      const [ask, setAsk] = React.useState(false)
      // « Advanced mode »: off, the panel is the list of models; on, it shows the subtasks, the computers, the creations and every setting. A choice of display, kept in the browser.
      const [adv, setAdv] = React.useState(() => { try { return window.localStorage.getItem(KB_SEL_ADV_KEY) === '1' } catch (e) { return false } })
      const [roleSel, setRole] = React.useState('kaby')
      // Which line of « Who does what? » is open ('' for none). The plain panel is Kaby's.
      const role = adv ? roleSel : 'kaby'
      // One question at a time: the list of models shows until one is picked (`choosing`); the lists of Auto and of the creations are a page of their own (`page`:
      // 'auto', a kind, or null); the star of a favorite opens its level (`favOpen`); « ? » plays the short help.
      const [choosing, setChoosing] = React.useState(false)
      const [page, setPage] = React.useState(null)
      const [favOpen, setFavOpen] = React.useState('')
      const [help, setHelp] = React.useState(false)
      // Starred or not when the list opened: a row never changes place under the finger. Shape: { '<row key>': was it a favorite }.
      const [wasFav, setWasFav] = React.useState({})
      const [make, setMake] = React.useState({})
      const [creations, setCreations] = React.useState(null)
      const [run, setRun] = React.useState(null)
      const [placeDraft, setPlaceDraft] = React.useState(null)
      const [placeOpen, setPlaceOpen] = React.useState(false)
      const [details, setDetails] = React.useState(false)
      const [placeErr, setPlaceErr] = React.useState('')
      const [provQuery, setProvQuery] = React.useState('')
      const openPlaceRef = React.useRef(() => {})
      const [autoOff, setAutoOff] = React.useState(false)
      const [usage, setUsage] = React.useState(null)
      const [usageOpen, setUsageOpen] = React.useState(false)
      const closeRef = React.useRef(() => {})
      const leavePageRef = React.useRef(() => {})
      const afterRef = React.useRef(null)
      const resetReview = () => { setDraft(null); setWho({}); setPatch({}); setSeatDraft(null); setMake({}); setPlaceDraft(null); setPlaceOpen(false); setPlaceErr(''); setAsk(false); setUsageOpen(false); setChoosing(false); setPage(null); setFavOpen(''); setHelp(false); setErr(''); setAutoErr('') }
      const [workerSel, setWorkerSel] = React.useState(() => kbSelReadLocalWorker(typeof window !== 'undefined' ? window.localStorage : null, sessionId))
      const [favs, setFavs] = React.useState(() => {
        try {
          const raw = window.localStorage.getItem('kb.model.favorites.v1')
          const arr = raw ? JSON.parse(raw) : []
          return Array.isArray(arr) ? arr : []
        } catch (e) { return [] }
      })
      // The thinking level each favorite keeps, beside the list (`kb.model.favorites.v1` stays a plain list of keys: another reader of it, the team
      // member model picker, expects strings). Shape: { 'llm|provider|model': 'high' }. An entry without a level opens on the model's default.
      const [ways, setWays] = React.useState(() => kbSelReadWays(typeof window !== 'undefined' ? window.localStorage : null))
      const [favLevels, setFavLevels] = React.useState(() => kbSelReadFavLevels(typeof window !== 'undefined' ? window.localStorage : null))
      const keepFavLevel = (favKey, effort) => {
        setFavLevels(prev => {
          const next = kbSelSetFavLevel(prev, favKey, effort)
          if (next !== prev) { try { window.localStorage.setItem(KB_SEL_FAV_LEVELS_KEY, JSON.stringify(next)) } catch (e) { /* storage optional */ } }
          return next
        })
      }
      // Auto Mode in the picker: what /kybernos-auto/seat says (null: no Auto plugin), the chips while Auto Mode is off, « A only », a refusal.
      const [autoSeat, setAutoSeat] = React.useState(null)
      const [chips, setChips] = React.useState({ free: false, local: false, zdr: false, europe: false })
      const [aOnly, setAOnly] = React.useState(false)
      const [autoErr, setAutoErr] = React.useState('')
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
      // The room the window has beside the composer, and its side: it grows from the composer, above it when there is room.
      const layout = (rect, anchorRight, vw, vh, x = 0, y = 0, dock, want = 440) => {
        const start = Math.max(x + 10, dock?.left ?? x)
        const end = Math.min(x + vw - 10, dock?.right ?? x + vw)
        const bounded = end - start >= 280
        const width = Math.min(want, bounded ? end - start : vw - 20)
        const above = Math.min(vh - 20, (dock?.top ?? rect?.top) - y - 18)
        const below = Math.min(vh - 20, y + vh - (dock?.bottom ?? rect?.bottom) - 18)
        const right = anchorRight ?? rect?.right ?? x + (vw + width) / 2
        const left = Math.max(bounded ? start : x + 10, Math.min((bounded ? end : x + vw - 10) - width, right - width))
        const up = above >= 450 || !(below >= 450)
        const room = above >= 450 ? above : below >= 450 ? below : vh - 20
        // Always inside the ten pixel gutter, even with the composer partly out of view.
        const top = up ? (above >= 450 ? Math.min((dock?.top ?? rect?.top) - 8, y + vh - 10) - room : y + 10) : Math.max(y + 10, Math.min((dock?.bottom ?? rect?.bottom) + 8, y + vh - 10 - room))
        return { width, left, top, room, up }
      }
      const composerFrame = () => rootRef.current?.closest('[data-composer-card]') || rootRef.current?.closest('[data-composer-dock]')?.parentElement
      const positionMenu = () => {
        const vv = window.visualViewport
        const rect = rootRef.current?.getBoundingClientRect()
        const frame = composerFrame()?.getBoundingClientRect()
        setBox([rect, frame?.right, vv?.width || window.innerWidth, vv?.height || window.innerHeight, vv?.offsetLeft, vv?.offsetTop, frame])
      }
      const openMenu = () => {
        try { load?.()?.catch?.(() => {}) } catch { /* The store reports loading errors. */ }
        positionMenu()
        setFilter('')
        setFavError(false)
        setPopup(false)
        resetReview()
        setRail('kybernos')
        setErr('')
        setQuery('')
        setAOnly(false)
        setChips({ free: false, local: false, zdr: false, europe: false })
        setConsent(null)
        setRole('kaby')
        // « Advanced » starts on the list, whatever is chosen; the plain panel on the model in use (owner, 2026-12-28).
        setChoosing(adv && !auto)
        setWasFav({})
        setOpen(true)
      }
      const switchAdv = (on) => {
        setAdv(on)
        try { window.localStorage.setItem(KB_SEL_ADV_KEY, on ? '1' : '0') } catch (e) { /* storage optional */ }
      }
      openPlaceRef.current = () => { if (p.locked === true) return; if (!open) openMenu(); switchAdv(true); setRole('kaby'); setChoosing(false); setPlaceOpen(true) }
      // Where the work runs is read, kept and written by kybernos-cloud (its RunOn); this panel shows the choice beside the models and takes the place of its button.
      React.useEffect(() => {
        const read = () => { let at = null; try { at = window.__KB_RUN_ON__?.get(sessionId) || null } catch (e) { at = null } setRun(at) }
        const ask = (ev) => { if (ev.detail?.sessionId === sessionId) openPlaceRef.current() }
        read()
        window.addEventListener('kybernos-run-on', read)
        document.addEventListener('kbmsl:open-place', ask)
        return () => { window.removeEventListener('kybernos-run-on', read); document.removeEventListener('kbmsl:open-place', ask) }
      }, [sessionId])
      React.useEffect(() => {
        if (store === null) return undefined
        const tell = () => { try { window.dispatchEvent(new CustomEvent('kybernos-env-selector')) } catch (e) { /* nobody listens */ } }
        window.__KB_SEAT_PLACE__ = true
        tell()
        return () => { delete window.__KB_SEAT_PLACE__; tell() }
      }, [store === null, sessionId])
      // The plain list reads them only to name a model set for a creation (« Set in Advanced: … »).
      const namesMake = adv || (autoSeat?.creations ? KB_SEL_KINDS.some(k => autoSeat.creations[k].mode === 'one') : false)
      React.useEffect(() => {
        if (open !== true || !namesMake) return undefined
        let gone = false
        fetch('/kybernos-cloud/creations', { cache: 'no-store', headers: { accept: 'application/json' } }).then((r) => r.json()).then((j) => { if (!gone) setCreations(kbSelCreations(j) || false) }).catch(() => { if (!gone) setCreations(false) })
        return () => { gone = true }
      }, [open, namesMake])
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
        const getJson = url => fetch(url, { cache: 'no-store', headers: { accept: 'application/json' } }).then(r => r.json()).catch(() => null)
        Promise.all([getJson('/kybernos-cloud/quota'), getJson(['', 'kybernos-models', 'plan-limits'].join('/'))]).then(([quota, limits]) => { if (!gone) setUsage({ quota, limits }) })
        return () => { gone = true }
      }, [open])
      // Read before the menu opens too: the button in the message bar says who picks for the tasks.
      React.useEffect(() => {
        let gone = false
        readAutoSeat(() => gone)
        fetch('/kybernos-auto/routing/session?sessionId=' + encodeURIComponent(sessionId), { cache: 'no-store', headers: { accept: 'application/json' } }).then(r => r.ok ? r.json() : null)
          .then(j => { if (!gone && j && j.ok === true) { setAuto(j.auto === true && j.off !== true); setAutoOff(j.auto !== true) } }).catch(() => { /* optional Auto plugin */ })
        return () => { gone = true }
      }, [open, sessionId])
      const readAutoSeat = (isGone) => fetch('/kybernos-auto/seat', { cache: 'no-store', headers: { accept: 'application/json' } })
        .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
        .then((j) => { if (typeof isGone !== 'function' || isGone() !== true) setAutoSeat(kbSelSeatState(j)) })
        .catch(() => { /* optional Auto plugin: no badge, no chip */ })
      const postAuto = async (path, body) => {
        try {
          const j = await (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) })).json()
          return j !== null && typeof j === 'object' && j.ok !== false
        } catch (e) { return false }
      }
      const changeAutoList = (op, cles) => {
        if (busy) return
        const next = kbSelAutoNext(seat, op, cles, true)
        if (next.error === 'max') { setAutoErr(say(['Auto Mode garde {n} modèles au plus.', 'Auto Mode keeps {n} models at most.']).replace('{n}', String(seat.max))); return }
        if (next.error) return
        setAutoErr('')
        setSeatDraft(kbSelAutoDraft(seatDraft || autoSeat, next))
      }
      const CHIP_SETTING = { free: 'routingFreeOnly', local: 'routingLocalOnlyAuto', zdr: 'routingZdrAll', europe: 'routingEuOnly' }
      // The list and the rules Auto Mode would have with the draft.
      const seat = autoSeat === null ? null : Object.assign({}, seatDraft || autoSeat, { contraintes: Object.fromEntries(KB_SEL_CHIPS.map(k => [k, patch[CHIP_SETTING[k]] ?? autoSeat.contraintes[k]])) })
      // A setting put back to what is saved is no change (`undefined` from the pane).
      const changePatch = change => setPatch(prev => Object.fromEntries(Object.entries(Object.assign({}, prev, change)).filter(([, v]) => v !== undefined)))
      const toggleChip = (k) => setChips(Object.assign({}, chips, { [k]: chips[k] !== true }))
      const remoteFav = (kind, ownerId, modelId) => harness?.favorites?.some(f => f.kind === kind && f.ownerId === ownerId && f.modelId === modelId)
      const toggleSeatFav = async (kind, ownerId, modelId, ev, effort) => {
        ev.stopPropagation()
        if (saving) return
        const key = kind + '|' + ownerId + '|' + modelId
        const add = !isFav(kind, ownerId, modelId)
        setFavError(false)
        if (typeof harness?.revision === 'number' && !!remoteFav(kind, ownerId, modelId) !== add) {
          setSaving({ key, add })
          try {
            const j = await (await fetch('/kybernos-workers/harness/policy', {
              method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify({ kind: 'favorite', targetKind: kind, ownerId, modelId, expectedRevision: harness.revision })
            })).json()
            if (j.harness) setHarness(j.harness)
            if (!j.ok || !j.harness) { setFavError(true); return }
          } catch { setFavError(true); return } finally { setSaving(null) }
        }
        const next = add ? [key, ...favs].slice(0, 64) : favs.filter(x => x !== key)
        setFavs(next)
        try { window.localStorage.setItem('kb.model.favorites.v1', JSON.stringify(next)) } catch { /* optional */ }
        keepFavLevel(key, add ? effort || '' : '')
      }
      React.useEffect(() => {
        const onState = ev => { if (ev.detail && ev.detail.sessionId === sessionId) setAuto(ev.detail.on === true) }
        document.addEventListener('kbmsl:auto-state', onState)
        return () => document.removeEventListener('kbmsl:auto-state', onState)
      }, [sessionId])
      React.useEffect(() => {
        if (open !== true) return undefined
        const onDown = (ev) => {
          const node = rootRef.current
          if (node !== null && ev.target instanceof Node && node.contains(ev.target) !== true) closeRef.current()
        }
        const onKey = (ev) => {
          if (ev.key !== 'Escape' || ev.defaultPrevented || document.querySelector('dialog[open]')) return
          ev.preventDefault()
          ev.stopPropagation()
          if (ask) setAsk(false)
          else if (usageOpen) { setUsageOpen(false); rootRef.current?.querySelector('.usageBtn')?.focus() }
          else if (popup) { setPopup(false); filterRef.current?.focus() }
          else if (placeOpen) { setPlaceOpen(false); rootRef.current?.querySelector('.placeBtn')?.focus() }
          else if (consent) { if (!busy) dismissConsent() }
          else if (help) setHelp(false)
          else if (favOpen) setFavOpen('')
          else if (page !== null) leavePageRef.current()
          else closeRef.current()
        }
        // A link of the Auto Mode pane that leaves the picker (the demo, lot 6) closes it.
        const closeAll = () => setOpen(false)
        document.addEventListener('kbmsl:close', closeAll)
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return () => {
          document.removeEventListener('kbmsl:close', closeAll)
          document.removeEventListener('mousedown', onDown, true)
          document.removeEventListener('keydown', onKey, true)
        }
      }, [open, popup, consent, draft, busy, ask, usageOpen, placeOpen, help, favOpen, page])
      // The consent screen replaces the list: focus its checkbox so a keyboard user does not fall back to the top of the page (C16-PLUG-2).
      React.useEffect(() => {
        if (!open || consent === null) return undefined
        const t = setTimeout(() => rootRef.current?.querySelector('[data-kb="model-seat-consent-ack"]')?.focus({ preventScroll: true }), 0)
        return () => clearTimeout(t)
      }, [open, consent])
      // Once the click that asked is over: it takes the focus away from what was just focused.
      React.useEffect(() => {
        if (!ask) return undefined
        const t = setTimeout(() => rootRef.current?.querySelector('.ask .primary:not(:disabled), .ask .outline')?.focus({ preventScroll: true }), 0)
        return () => clearTimeout(t)
      }, [ask])
      // The search field takes the focus when a list shows, except on a touch screen: the on-screen keyboard would rise at once and cover half of
      // the list (seen on a real phone, 2026-11-07). A person who wants to search taps the field. With no list, the window itself: the keys stay in it.
      React.useEffect(() => {
        if (open !== true) return
        let touch = false
        try { touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches === true } catch (e) { touch = false }
        if (touch === true) return
        try { if (searchRef.current !== null) searchRef.current.focus({ preventScroll: true }); else rootRef.current?.querySelector('.kbmsl-v5')?.focus({ preventScroll: true }) } catch (e) { /* not focusable */ }
      }, [open, choosing, page, help])
      React.useLayoutEffect(() => {
        if (!open) return
        // The top layer keeps fixed coordinates independent of transformed chat ancestors.
        const menu = rootRef.current?.querySelector('.kbmsl-v5')
        if (menu?.showPopover && !menu.matches(':popover-open')) {
          menu.popover = 'manual'
          try { menu.showPopover() } catch { menu.removeAttribute('popover') }
        }
        const resize = positionMenu
        const frame = composerFrame()
        const observer = frame && typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
        observer?.observe(frame)
        const vv = window.visualViewport
        window.addEventListener('resize', resize)
        vv?.addEventListener('resize', resize)
        vv?.addEventListener('scroll', resize)
        return () => {
          observer?.disconnect()
          window.removeEventListener('resize', resize)
          vv?.removeEventListener('resize', resize)
          vv?.removeEventListener('scroll', resize)
        }
      }, [open])
      // What is asked now starts at its top.
      React.useEffect(() => { if (open && listRef.current) listRef.current.scrollTop = 0 }, [open, choosing, page, adv, rail, filter, query, chips, aOnly])
      // The level of a favorite opens under its row: brought into view when that is below the fold.
      React.useEffect(() => {
        const box = favOpen !== '' ? rootRef.current?.querySelector('.favBox') : null, list = listRef.current
        if (box && list) list.scrollTop += Math.max(0, box.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom + 8)
      }, [favOpen])
      // The providers never go past the part that scrolls: their own list scrolls instead.
      React.useLayoutEffect(() => {
        const el = popup ? rootRef.current?.querySelector('.popup') : null
        const room = el ? (el.closest('.scroll') || el.closest('[role=menu]')).getBoundingClientRect().bottom - el.getBoundingClientRect().top - 8 : 0
        if (el) el.style.maxHeight = Math.max(120, Math.min(300, room)) + 'px'
      }, [popup])
      React.useEffect(() => {
        setProvQuery('')
        if (!popup) return
        let touch = false
        try { touch = window.matchMedia('(pointer: coarse)').matches === true } catch (e) { touch = false }
        rootRef.current?.querySelector(touch ? '.popup button' : '.popup input')?.focus({ preventScroll: true })
      }, [popup])
      React.useEffect(() => {
        if (draft && !consent) {
          rootRef.current?.querySelector('.kbmsl-v5 .lvS input:not(:disabled), .confirm .primary')?.focus({ preventScroll: true })
        }
      }, [draft?.key, consent])
      React.useEffect(() => { setOpen(false); resetReview(); effortMemory.current.clear() }, [sessionId])
      const groups = snap !== null && Array.isArray(snap.groups) ? snap.groups : []
      const current = snap !== null && snap.current !== null && typeof snap.current === 'object' ? snap.current : null
      // The current model is looked up in ITS provider's group first: the same id in two groups (« qwen3-coder-30b-a3b » in the Kybernos cloud catalogue and in
      // « Mon GPU ») named the chosen GPU model after the cloud one (2026-12-11).
      const findIn = (list) => list.reduce((found, g) => found !== null ? found : (Array.isArray(g.models) ? g.models : []).reduce((hit, m) => hit !== null ? hit : (m.id === current.model ? m : null), null), null)
      const twins = kbSelTwins(groups)
      const currentModel = current === null ? null : (findIn(groups.filter((g) => g.id === current.provider)) || findIn(groups))
      // One name per model, whichever way it runs: the CLI often only gives the id.
      const currentTwin = current === null ? null : kbSelRowTwin(twins, current.provider, current.model)
      const llmCurrentName = currentTwin !== null && currentTwin.api.model.name ? currentTwin.api.model.name : currentModel !== null && typeof currentModel.name === 'string' && currentModel.name !== '' ? currentModel.name : (current !== null && typeof current.model === 'string' ? current.model : '')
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
      const confirmed = (kind, owner, id, effort) => {
        if (effort) effortMemory.current.set(JSON.stringify([kind, owner, id]), effort)
        if (effort && isFav(kind, owner, id)) keepFavLevel(kind + '|' + owner + '|' + id, effort)
        setAuto(false)
        document.dispatchEvent(new CustomEvent('kbmsl:model-confirmed', { detail: { sessionId } }))
        const after = afterRef.current
        afterRef.current = null
        if (after) after(); else finish()
      }
      const selectWorkerModel = (wi, wm, requestedEffort) => {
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
        confirmed('worker', wi.id, wm.id, ef)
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
      // In a subtask's chat, the engine takes a model only while the main chat above it is loaded, which a restart undoes.
      const wakeMain = async () => {
        try { return (await (await fetch('/kybernos/chat-wake', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ sessionId }) })).json()).ok === true } catch (e) { return false }
      }
      const pick = async (provider, model, reasoningEffort) => {
        if (select === null) return
        setBusy(true)
        setErr('')
        ownPickRef.current = true
        try {
          const selection = { provider, model }
          if (reasoningEffort !== undefined) selection.reasoningEffort = reasoningEffort
          let result = await select(selection)
          if (kbSelAsleep(result) && await wakeMain()) result = await select(selection)
          if (result !== null && result !== undefined && result.ok !== true) {
            const code = result.error !== null && result.error !== undefined && typeof result.error.code === 'string' ? result.error.code : ''
            const message = result.error !== null && result.error !== undefined && typeof result.error.message === 'string' ? result.error.message : say(['refusé', 'refused'])
            setErr(kbSelAsleep(result) ? say(KB_SEL_ASLEEP) : (code !== '' ? code + ' — ' : '') + message)
          } else {
            await commitWorkerSel(null)
            confirmed('llm', provider, model, reasoningEffort)
          }
        } catch (e) {
          setErr(String(e && e.message ? e.message : e))
        } finally { ownPickRef.current = false; setBusy(false) }
      }
      // A free Cloud model: the workspace's agreement first, asked once with one tick (owner decision 2026-12-07). Its provider already accepted, or the
      // list not readable, it is picked at once (the server stays the judge, and its refusal shows as any other).
      const pickCloud = async (model, isFree, reasoningEffort) => {
        if (isFree !== true) { pick(KB_SEL_KYBERNOS, model.id, reasoningEffort); return }
        setBusy(true)
        let body = null
        try { body = await (await fetch('/kybernos-cloud/llm/acceptances', { cache: 'no-store', headers: { accept: 'application/json' } })).json() } catch (e) { body = null }
        setBusy(false)
        const providers = kbSelToAccept(body, model.id)
        if (providers.length === 0) { pick(KB_SEL_KYBERNOS, model.id, reasoningEffort); return }
        setErr('')
        setConsent({ model, providers, reasoningEffort, ack: false })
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
        await pick(KB_SEL_KYBERNOS, chosen.id, consent.reasoningEffort)
      }
      // Leaving the consent screen returns the keyboard focus to the model search instead of dropping it on the body (C16-PLUG-2).
      const dismissConsent = () => { afterRef.current = null; setConsent(null); setErr(''); setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 0) }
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
            h('button', { type: 'button', className: 'kbmsl-consent-b', 'data-kb': 'model-seat-consent-cancel', onClick: dismissConsent }, say(['Annuler', 'Cancel'])),
            h('button', { type: 'button', className: 'kbmsl-consent-b is-main', 'data-kb': 'model-seat-consent-use', disabled: consent.ack !== true || busy, onClick: acceptAndPick }, say(['Utiliser ce modèle', 'Use this model']))),
          h('div', { className: 'kbmsl-consent-n' }, say(['Demandé une seule fois pour cet espace de travail.', 'Asked once for this workspace.'])))
      }
      if (store === null) return null
      const band = open === true ? kbSelBand(groups, cloud) : { kind: 'none' }
      const nativeSignin = band.kind === 'signin' && kbSelShellSignin(typeof navigator !== 'undefined' ? navigator.userAgent : '')
      const nativePlans = band.kind === 'plan' && kbSelShellCap(typeof navigator !== 'undefined' ? navigator.userAgent : '', 'plans')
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
        const seenDrv = new Set(Array.isArray(harness?.instances) ? harness.instances.map(x => x.driverId) : [])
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
        const key = kind + '|' + ownerId + '|' + modelId
        return saving?.key === key ? saving.add : favs.includes(key) || !!remoteFav(kind, ownerId, modelId)
      }
      // Current hosts nest the catalogue under state; keep the older top-level shape.
      const catalogue = (() => {
        const top = cloud !== null && cloud.models !== null && typeof cloud.models === 'object' ? cloud.models : null
        const st = cloud !== null && cloud.state !== null && typeof cloud.state === 'object' && cloud.state.models !== null && typeof cloud.state.models === 'object' ? cloud.state.models : null
        return top !== null ? top : (st !== null ? st : {})
      })()
      const prices = catalogue.prices !== null && typeof catalogue.prices === 'object' ? catalogue.prices : {}
      const extractSkills = (preview) => {
        if (preview === null || preview.model === null || preview.model === undefined) return { badges: [], meta: '' }
        const m = preview.model
        const caps = m.capabilities && typeof m.capabilities === 'object' ? m.capabilities : {}
        const mods = m.modalities && typeof m.modalities === 'object' ? m.modalities : {}
        const inp = Array.isArray(mods.input) ? mods.input : (Array.isArray(m.inputModalities) ? m.inputModalities : [])
        const hasVision = caps.vision ?? m.supportsVision ?? m.vision ?? (inp.length ? inp.includes('image') : null)
        const hasReason = kbSelLevels(preview).length ? true : caps.reasoning ?? (typeof m.reasoning === 'boolean' ? m.reasoning : null)
        const hasTools = caps.tools ?? m.toolCall
        const hasStruct = caps.structuredOutput ?? m.structuredOutput
        const hasCode = caps.code ?? m.code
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
      const currentKey = workerSel ? JSON.stringify(['worker', workerSel.workerId, workerSel.modelId]) : current && JSON.stringify(['llm', current.provider, current.model])
      const chosenKey = draft?.key || currentKey
      const pickChoices = (scope, brand, text) => {
        const found = kbSelChoices(groups, workerInstances, prices, isFav, scope, brand, text, lang)
        return Object.assign(found, { rows: kbSelMergeWays(found.rows, twins, ways, [chosenKey, currentKey], isFav) })
      }
      // A model with two ways counts for one in « All providers ».
      const twice = [...twins.values()].filter(t => rail !== 'fav' || ['api', 'cli'].every(w => isFav('llm', t[w].group.id, t[w].model.id))).length
      const hasAuto = seat !== null
      // Who picks: Auto Mode for the chat (its tasks then follow, `all`), for the tasks only (`tasks`), or the person's model for both (`same`).
      const tasksSaved = hasAuto && autoSeat.taches === 'auto'
      const baseMode = auto ? 'all' : tasksSaved ? 'tasks' : 'same'
      const full = who.kaby ?? auto
      // The page of the models Auto can use: there each model has its « A ».
      const auView = hasAuto && page === 'auto'
      const listing = open && !help && !consent && (auView || (page === null && role === 'kaby' && !full && choosing))
      // The whole list: the models, then the ones of every active worker (Auto Mode does not route to those).
      const choices = (() => {
        if (!listing) return { rows: [], providers: new Map(), workers: [] }
        const found = pickChoices(rail, filter, query)
        if (auView) return Object.assign(found, { rows: found.rows.filter(row => !row.worker), workers: [] })
        return rail !== 'kybernos' || filter ? found : Object.assign(found, { rows: found.rows.concat(workerInstances.flatMap(w => pickChoices('wk:' + w.id, '', query).rows)) })
      })()
      const { providers } = choices
      const tasksAuto = who.tasks ?? tasksSaved
      const mode = full ? 'all' : tasksAuto ? 'tasks' : 'same'
      const inAuto = row => hasAuto && seat.whitelist.indexOf(kbSelAutoCle(row)) >= 0
      // What « N in Auto Mode » counts: the same as the pane's sentence (kbSelAutoPool), so the two numbers agree (owner, 2026-12-18: « 598 in
      // Auto Mode » beside « picks among 569 »): in the list, reachable by the routing, and passing the rules of Auto Mode.
      const countsInAuto = row => { const c = kbSelAutoCle(row); return inAuto(row) && seat.flags.has(c) && kbSelPassChips(seat.flags.get(c), seat.contraintes) }
      const onlyA = auView && aOnly
      const passes = (row, on) => (!KB_SEL_CHIPS.some(k => on[k] === true) || (!row.worker && kbSelPassChips(seat.flags.get(kbSelAutoCle(row)), on))) && (!onlyA || inAuto(row))
      const anyChip = hasAuto && KB_SEL_CHIPS.some(k => chips[k] === true)
      const rows = hasAuto ? choices.rows.filter(row => passes(row, chips)) : choices.rows
      const activeWorker = choices.workers.find(entry => 'wk:' + entry.worker.id === rail)?.worker
      // The chosen model stays chosen when a filter hides its row.
      const findRow = key => rows.find(row => row.key === key) || (key && open ? ['kybernos'].concat(workerInstances.map(w => 'wk:' + w.id)).reduce((hit, scope) => hit || pickChoices(scope, '', '').rows.find(row => row.key === key), undefined) : undefined)
      const selected = open !== true || full ? null : findRow(chosenKey)
      // The Auto Mode settings (lot 3, 2026-12-18) are drawn by kybernos-auto, which owns the routing settings, the triangle and the decision model.
      const AutoPane = typeof window !== 'undefined' && typeof window.__KB_AUTO_PANE__ === 'function' ? window.__KB_AUTO_PANE__ : null
      const levels = kbSelLevels(selected)
      const favLevelOf = row => row && row.fav ? favLevels[row.kind + '|' + row.owner + '|' + row.model.id] || '' : ''
      const saved = selected && (selected.key === currentKey ? workerSel?.effort || current?.reasoningEffort : favLevelOf(selected) || effortMemory.current.get(selected.key))
      const level = levels.find(l => l.id === (draft?.effort || saved)) || levels.find(l => l.default)
      const index = levels.indexOf(level)
      const focusFilter = () => { setPopup(false); filterRef.current?.focus() }
      const savedEffort = workerSel ? workerSel.effort : current?.reasoningEffort
      const modelDirty = !full && !!draft && !!selected && (draft.key !== currentKey || (!!draft.effort && draft.effort !== (savedEffort || levels.find(l => l.default)?.id)))
      const seatDirty = seatDraft !== null && !(seatDraft.scope === autoSeat.scope && kbSelSameList(seatDraft.exclus, autoSeat.exclus) && kbSelSameList(seatDraft.explicite, autoSeat.explicite))
      // Creations: the rule of each kind, with what is drafted.
      const makeSaved = hasAuto ? autoSeat.creations : null
      const makeRows = creations ? creations.rows : []
      const makeBest = (k) => creations ? creations.best[k] : []
      const makeRule = (k) => kbSelMakeRule(makeSaved[k], make[k], makeBest(k))
      const makePool = (k) => kbSelMakePool(makeRows, k, makeRule(k), seat.contraintes)
      const makeDirty = makeSaved === null ? [] : KB_SEL_KINDS.filter(k => make[k] !== undefined && kbSelMakeDirty(makeSaved[k], makeRule(k), makeBest(k)))
      const makeAuto = makeSaved !== null && KB_SEL_KINDS.some(k => makeRule(k).mode === 'auto')
      // The computer: no choice while kybernos-cloud lends none (signed out of it, or another menu of the composer holds it).
      const placeSaved = kbSelPlaceOf(run)
      const place = run === null ? placeSaved : placeDraft || placeSaved
      const placeDirty = place.kaby !== placeSaved.kaby || place.tasks !== placeSaved.tasks
      const usesAuto = mode !== 'same' || makeAuto
      const settingsDirty = usesAuto && (seatDirty || Object.keys(patch).length > 0)
      const whoDirty = full !== auto || tasksAuto !== tasksSaved
      const dirty = whoDirty || modelDirty || settingsDirty || makeDirty.length > 0 || placeDirty
      // Auto Mode with no model left to pick from cannot be confirmed: the router reads an empty list as « every model ».
      const noPool = mode !== 'same' && hasAuto && seat.flags.size > 0 && kbSelAutoPool(seat) === 0 && (whoDirty || settingsDirty)
      const noMake = creations ? KB_SEL_KINDS.find(k => makeSaved !== null && makeRule(k).mode === 'auto' && makePool(k).length === 0 && (makeDirty.includes(k) || settingsDirty)) : undefined
      const cannot = busy || noPool || noMake !== undefined || (!full && !selected && whoDirty && !currentName)
      const finish = () => { setOpen(false); resetReview(); rootRef.current?.querySelector('.kbmsl-trigger')?.focus({ preventScroll: true }) }
      const leave = () => { if (busy) return; if (dirty) { setPopup(false); setUsageOpen(false); setPlaceOpen(false); setAsk(true) } else finish() }
      closeRef.current = leave
      // Confirm: the model first (it can be refused, or ask for the workspace's agreement), then the computer (it can be refused too), who picks and Auto Mode's settings.
      const applyRest = async () => {
        setBusy(true)
        const refused = placeDirty ? await run.save(kbSelPlaceWrite(place, run.machines)) : ''
        if (refused !== '') { setBusy(false); setAsk(false); setErr(refused); return }
        const body = usesAuto ? Object.assign({}, patch) : {}
        if (hasAuto && tasksAuto !== tasksSaved) body.routingTasks = tasksAuto ? 'auto' : 'same'
        if (makeDirty.length > 0) body.routingCreations = Object.fromEntries(makeDirty.map(k => { const x = makeRule(k); return [k, x.mode === 'auto' ? { mode: x.mode, models: x.models } : x.mode === 'one' ? { mode: x.mode, one: x.one } : { mode: x.mode }] }))
        let ok = true
        if (settingsDirty && seatDirty) ok = await postAuto('/kybernos-auto/settings', seatDraft.scope === 'custom' ? { autoWhitelist: seatDraft.explicite, autoScope: 'custom' } : { autoExclude: seatDraft.exclus })
        if (ok && Object.keys(body).length > 0) ok = await postAuto('/kybernos-auto/routing/settings', body)
        // null: back to the default (Auto Mode on); false: off for this chat.
        if (ok && full !== auto) ok = await postAuto('/kybernos-auto/session', { sessionId, on: full ? null : false })
        setBusy(false)
        if (!ok) { setAsk(false); setErr(say(['l’enregistrement a échoué, réessaie.', 'saving failed, try again.'])); return }
        setAuto(full)
        document.dispatchEvent(new CustomEvent('kbmsl:auto-changed'))
        finish()
      }
      const applyAll = () => {
        if (cannot || consent || p.locked) return
        setAsk(false); setErr('')
        if (modelDirty && selected.ways && ways[selected.wayId] !== selected.way) {
          const next = Object.assign({}, ways, { [selected.wayId]: selected.way })
          setWays(next)
          try { window.localStorage.setItem(KB_SEL_WAYS_KEY, JSON.stringify(next)) } catch (e) { /* storage optional */ }
        }
        if (modelDirty) { afterRef.current = applyRest; applyRow(selected, level?.id) } else if (dirty) applyRest(); else finish()
      }
      const browse = (scope, provider = '') => { setRail(scope); setFilter(provider); focusFilter() }
      const clearFilters = () => { setChips({ free: false, local: false, zdr: false, europe: false }); setAOnly(false); setRail('kybernos'); setFilter(''); setQuery(''); setPopup(false); setFavOpen('') }
      // The list, from its start; then a page of its own, and back.
      const choose = () => { clearFilters(); setWasFav({}); setErr(''); setPlaceOpen(false); setChoosing(true) }
      const goPage = next => { clearFilters(); setWasFav({}); setPage(next); setErr(''); setAutoErr('') }
      leavePageRef.current = () => goPage(null)
      const manage = () => { setOpen(false); kbOpenSettingsPage(['kybernos-models']) }
      const applyRow = (row, effort) => {
        if (!row || busy || consent || p.locked) return
        if (row.worker) return selectWorkerModel(row.worker, row.model, effort)
        if (row.owner === KB_SEL_KYBERNOS) return pickCloud(row.model, row.free, effort)
        return pick(row.owner, row.model.id, effort)
      }
      const chooseRow = (row) => {
        if (!row || busy || consent || p.locked) return
        setPopup(false); setUsageOpen(false); setErr('')
        // A favorite comes with the level kept with it.
        const kept = favLevelOf(row)
        setDraft(kept && kbSelLevels(row).some(l => l.id === kept) ? { key: row.key, effort: kept } : { key: row.key })
        clearFilters(); setChoosing(false)
      }
      const pickWho = byAuto => { if (byAuto === full) return; setErr(''); clearFilters(); setWho(Object.assign({}, who, { kaby: byAuto })); setChoosing(!byAuto) }
      // A model Auto cannot use at all, and why; '' when a click on its row gives or takes the « A ».
      const whyNotAuto = row => row.worker ? say(['Auto Mode n’utilise pas les modèles des workers', 'Auto Mode does not use worker models'])
        : !seat.flags.has(kbSelAutoCle(row)) ? say(['Auto Mode ne peut pas l’utiliser : sa route n’est pas connectée', 'Auto Mode cannot use it: its route is not connected'])
          : !kbSelPassChips(seat.flags.get(kbSelAutoCle(row)), seat.contraintes) ? say(['Écarté par tes règles', 'Left out by your rules']) : ''
      const act = row => { if (!row) return; if (!auView) chooseRow(row); else if (whyNotAuto(row) === '') { setErr(''); changeAutoList('toggle', kbSelAutoCle(row)) } }
      const setMakeRule = (k, change) => { if (!busy) { setErr(''); setMake(Object.assign({}, make, { [k]: Object.assign({}, make[k], change) })) } }
      const makeMode = (k, m) => {
        const x = makeRule(k)
        // The « A » is written as shown the first time; « Always one » starts on the model already named, else the first that works.
        if (m === 'auto') setMakeRule(k, x.models.length > 0 || makeSaved[k].models !== null ? { mode: m, models: x.models } : { mode: m })
        else if (m === 'ask') setMakeRule(k, { mode: m })
        else { const one = x.one || (makePool(k)[0] || makeRows.find(row => row.kind === k && row.off === undefined))?.key; if (one) setMakeRule(k, { mode: m, one }) }
      }
      const actMake = row => {
        const x = makeRule(row.kind)
        if (x.mode !== 'auto') { if (row.off === undefined) { setMakeRule(row.kind, { mode: 'one', one: row.key }); goPage(null) } }
        else if (row.off === undefined && kbSelMakeFits(row, seat.contraintes)) setMakeRule(row.kind, { models: x.models.includes(row.key) ? x.models.filter(key => key !== row.key) : x.models.concat(row.key) })
      }
      const goRole = next => { clearFilters(); setRole(next === role ? '' : next); setPlaceOpen(false); setErr('') }
      const goPlace = (id, forRole = role) => { setPlaceErr(''); setPlaceDraft(kbSelPlaceNext(place, placeSaved, forRole, id)); setPlaceOpen(false) }
      const toBasic = () => { setWho(Object.assign({}, who, { tasks: false })); setPlaceDraft({ kaby: 'mac', tasks: 'mac' }); if (makeSaved !== null) setMake(Object.fromEntries(KB_SEL_KINDS.map(k => [k, { mode: 'ask' }]))) }
      const changeLevel = id => { if (!busy) setDraft({ key: selected.key, effort: id }) }
      const dismissOnExit = ev => {
        // A removed row can blur without a focus destination. Let the next control keep focus on Tab.
        if (open && ev.relatedTarget && !ev.currentTarget.contains(ev.relatedTarget)) closeRef.current()
      }
      const move = (ev) => {
        if (ev.key === 'Tab' && ev.shiftKey && ev.target === searchRef.current) {
          ev.preventDefault()
          close()
          return
        }
        if (busy || consent || ask || help || ev.defaultPrevented || ev.target.closest?.('.pageHead, .usage, .place, .kap, select')) return
        const key = ev.key
        if (ev.target.type === 'range') {
          if (key === 'Enter' && !ev.target.closest('.favBox')) { ev.preventDefault(); applyAll() }
          return
        }
        if (popup) {
          if (key === 'ArrowDown' || key === 'ArrowUp') {
            ev.preventDefault()
            const options = [...ev.currentTarget.querySelectorAll('.popup button')]
            options[(options.indexOf(document.activeElement) + (key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus()
          } else if (key === 'Enter' && ev.target.type === 'search') { ev.preventDefault(); if (provQuery.trim() !== '') ev.currentTarget.querySelector('.popup button:not(.manage)')?.click() }
          return
        }
        if ((ev.metaKey || ev.ctrlKey) && /^[1-9]$/.test(key)) {
          const row = ev.currentTarget.querySelectorAll('[data-kbmsl-row]')[Number(key) - 1]
          if (row) { ev.preventDefault(); row.click() }
        } else if (key === '/' && searchRef.current && ev.target !== searchRef.current) {
          ev.preventDefault(); searchRef.current.focus()
        } else if (key === 'Enter' && ev.target === searchRef.current) {
          ev.preventDefault(); ev.currentTarget.querySelector('[data-kbmsl-row]')?.click()
        } else if (key === 'ArrowDown' || key === 'ArrowUp') {
          const buttons = [...ev.currentTarget.querySelectorAll('[data-kbmsl-row]')]
          if (buttons.length === 0) return
          const at = buttons.indexOf(document.activeElement)
          ev.preventDefault()
          buttons[key === 'ArrowDown' ? Math.min(at + 1, buttons.length - 1) : at < 0 ? buttons.length - 1 : Math.max(0, at - 1)]?.focus()
        }
      }
      const paths = {
        wand: 'M3 19 15 7l3 3L6 22zM12 10l3 3M5 3v6M2 6h6M19 2v4m-2-2h4M18 15v6m-3-3h6',
        search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6',
        star: 'm12 2 3 6.5 7 1-5 5 1 7-6-3.5L6 21l1-7-5-5 7-1z',
        grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
        down: 'm6 9 6 6 6-6',
        check: 'm4 12 5 5L20 6',
        help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.4 9.2a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.4-2.6 4M12 17.2h.01',
        back: 'M20 12H4m7-7-7 7 7 7',
        next: 'm9 5 7 7-7 7',
        x: 'M6 6l12 12M6 18 18 6',
        settings: 'M3 5h4m4 0h10M9 2v6m-6 4h11m4 0h3m-5-3v6M3 19h4m4 0h10M9 16v6',
        mac: 'M4 5h16v11H4zM2 19h20',
        cpu: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
        kaby: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16v4M17 18h4',
        team: 'M9 5a3 3 0 1 0 .01 0M3 19a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.5M18 14a6 6 0 0 1 3 5',
        make: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
        image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01',
        video: 'M3 5h18v14H3zM8 5v14M16 5v14M3 12h18',
        audio: 'M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4',
        gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2 0-5-.5-5-2.5S10 2.5 12 7c2-4.5 5-4.5 5-2.5S14 7 12 7',
        zdr: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3v12c0 1.7 3.1 3 7 3 1.5 0 2.9-.2 4-.5M19 6v8M5 12c0 1.7 3.1 3 7 3M3 3l18 18',
        lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
        play: 'M7 4.5v15l12-7.5z',
        pause: 'M8 5v14M16 5v14',
        again: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5',
        gpu: 'M3 7h18v10H3zM8 9.5a2.5 2.5 0 1 0 .01 0M16 9.5a2.5 2.5 0 1 0 .01 0M6 17v3M10 17v3',
      }
      const icon = (id, className) => h('svg', { className, 'aria-hidden': true, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: paths[id] }))
      const logo = (brand, worker) => {
        if (worker) return h('span', { className: 'logo worker', 'aria-hidden': true, style: { color: worker.accent } }, wkSvg(worker.driverId))
        const slug = String(brand).toLowerCase().replace(/[^a-z0-9-]/g, '')
        const id = { moonshot: 'moonshotai', geminicli: 'google', qwencode: 'alibaba', opencodecli: 'opencode', opencodezen: 'opencode' }[slug] || slug
        const local = /^(openai|anthropic|deepseek|google|mistral|meta|alibaba|moonshotai|minimax|xai|zai|ollama-cloud|openrouter|opencode)$/i.test(id)
        const mask = 'url(/kybernos-models/logo?id=' + id + ') center / contain no-repeat'
        return h('span', { className: 'logo ' + (local ? { geminicli: 'Google', qwencode: 'Alibaba' }[slug] || brand.replace(/[^A-Za-z]/g, '') : ''), 'aria-hidden': true }, local
          ? h('span', { style: { width: '100%', height: '100%', mask, WebkitMask: mask, background: 'currentColor' } }) : brand.slice(0, 1).toUpperCase())
      }
      const title = text => ({ title: text, 'aria-label': text })
      const gpuTag = () => h('span', { className: 'gtag', title: say(['Tourne sur un GPU', 'Runs on a GPU']) }, icon('gpu'), 'GPU')
      const name = (row, why) => h('span', { className: 'name', title: row.name + ' · ' + row.brand }, h('b', null, row.name, row.owner === KB_SEL_GPU ? gpuTag() : null), h('small', null, why || row.brand + (row.worker && row.worker.label !== row.brand ? ' · ' + row.worker.label : '') + (row.way === 'cli' ? ' · ' + kbSelWayOf(row.owner).pair.names.cli : '')))
      // The pieces every part of the window is made of: one question (its name, its answer, what the answer means), a choice between a few words, « Change ».
      const tip = (text, ...texts) => h(KbSeatTip, { title: text, texts })
      const line = (label, answer, more) => h('div', { className: 'qr' }, h('span', { className: 'ql' }, ...[].concat(label)), h('div', { className: 'qc' }, ...[].concat(answer), more ? h('div', { className: 'qu' }, more) : null))
      const seg = (kb, options, on, text, big) => h('div', { className: 'seg wide' + (big ? ' big' : ''), role: 'radiogroup', 'aria-label': text }, options.map(([id, word, pick, off]) => h('button', { type: 'button', key: id, role: 'radio', 'aria-checked': on === id, disabled: busy || !!off, title: off || undefined, 'data-kb': kb + id, onClick: pick }, word)))
      const go = (kb, onClick, word) => h('button', { type: 'button', className: 'go', 'data-kb': kb, disabled: busy, onClick }, word || say(['Changer', 'Change']), icon('next'))
      // One sign for each filter, the same in the list, in the rules of Auto and in the help.
      const sign = k => k === 'europe'
        ? h('svg', { className: 'eu', viewBox: '0 0 24 16', 'aria-hidden': true }, h('rect', { width: 24, height: 16, rx: 2.5, fill: '#003399' }), Array.from({ length: 12 }, (_, i) => h('circle', { key: i, cx: (12 + 5.2 * Math.sin(i * Math.PI / 6)).toFixed(2), cy: (8 - 5.2 * Math.cos(i * Math.PI / 6)).toFixed(2), r: 1, fill: '#ffcc00' })))
        : icon({ free: 'gift', local: 'mac', zdr: 'zdr' }[k])
      const inMake = KB_SEL_KINDS.includes(page)
      const onlyOf = kind => makeRows.filter(row => row.kind === kind)
      const all = say(['Tous les fournisseurs', 'All providers'])
      const option = (brand, count, worker) => {
        const active = worker ? activeWorker === worker : !activeWorker && filter === brand
        const label = worker ? worker.label : brand || all
        return h('button', { type: 'button', key: worker ? 'wk:' + worker.id : 'brand:' + brand, className: active ? 'active' : '', 'aria-pressed': active,
          onClick: () => {
            if (worker) browse('wk:' + worker.id)
            else if (rail.startsWith('wk:')) browse('kybernos', brand)
            else { setFilter(brand); focusFilter() }
          } }, worker || brand ? logo(brand, worker) : h('span', { className: 'logo' }, icon('grid')), label, h('span', { className: 'dim push' }, count), active ? icon('check') : null)
      }
      const everyModel = [...providers.values()].reduce((a, b) => a + b, 0) - twice
      const dropdown = () => {
        if (!popup) return null
        const term = provQuery.trim().toLowerCase()
        const hit = label => label.toLowerCase().includes(term)
        const makers = inMake ? [...onlyOf(page).reduce((m, row) => m.set(row.by, (m.get(row.by) || 0) + 1), new Map())] : []
        const brands = (inMake ? makers : [...providers]).filter(([brand]) => hit(brand))
        const wks = inMake ? [] : choices.workers.filter(({ worker }) => hit(worker.label))
        return h('div', { className: 'popup' },
          h('label', { className: 'pqs' }, icon('search'), h('input', { type: 'search', 'data-kb': 'model-seat-provider-search', value: provQuery, placeholder: say(['Rechercher un fournisseur…', 'Search providers…']), 'aria-label': say(['Rechercher un fournisseur', 'Search providers']), onChange: ev => setProvQuery(ev.target.value) })),
          term !== '' ? null : option('', inMake ? onlyOf(page).length : everyModel + choices.workers.reduce((n, w) => n + w.count, 0)), brands.map(([brand, count]) => option(brand, count)),
          wks.length ? h('div', { className: 'section' }, say(['Workers actifs', 'Active workers'])) : null,
          wks.map(({ worker, count }) => option('', count, worker)),
          brands.length + wks.length > 0 ? null : h('p', { className: 'nomatch' }, say(['Aucun fournisseur de ce nom.', 'No provider with this name.'])),
          rail === 'fav' || inMake || auView ? null : h('button', { type: 'button', className: 'manage', 'data-kb': 'model-seat-configure-wk', onClick: manage }, icon('settings'), say(['Gérer les workers', 'Manage workers'])))
      }
      // The « A » in front of a model, drawn only where Auto picks: orange, Auto may use it; grey, never. The whole row gives or takes it.
      const autoBadge = (on, off) => h('span', { className: 'abadge ck' + (on ? ' on' : '') + (off ? ' off' : ''), 'aria-hidden': true }, 'A')
      const autoTip = on => on ? say(['Auto Mode peut utiliser ce modèle. Clique pour l’exclure.', 'Auto Mode may use this model. Click to leave it out.'])
        : say(['Auto Mode n’utilise jamais ce modèle. Clique pour l’autoriser.', 'Auto Mode never uses this model. Click to allow it.'])
      const CHIP_LABELS = {
        free: [say(['Gratuit', 'Free']), say(['Ne coûte rien de plus : modèles gratuits, tes abonnements, tes machines.', 'Costs nothing more: free models, your subscriptions, your machines.']), say(['Gratuit', 'Free'])],
        local: [say(['Sur mes machines', 'On my machines']), say(['Cet ordinateur ou My GPU.', 'This computer or My GPU.']), say(['Mes machines', 'My machines'])],
        zdr: [say(['Aucune donnée gardée', 'No data kept']), say(['Fournisseurs qui ne gardent rien (zero data retention), et tes machines.', 'Providers that keep nothing (zero data retention), and your machines.']), 'ZDR'],
        europe: [say(['Hébergé en Europe', 'Hosted in Europe']), say(['Fournisseurs hébergés dans l’UE ou en Suisse, et tes machines.', 'Providers hosted in the EU or Switzerland, and your machines.']), say(['UE', 'EU'])],
      }
      // The search and one quiet line of filters: the same above every list. They change what is shown, never a setting.
      const filtered = anyChip || rail !== 'kybernos' || filter !== '' || aOnly
      const finder = (count, more) => {
        const text = say(['Rechercher parmi {n} modèles…', 'Search {n} models…']).replace('{n}', String(count))
        return h('div', { className: 'find' },
          h('div', { className: 'query' }, icon('search'),
            h('input', { ref: searchRef, type: 'search', className: 'kbmsl-q', 'data-kb': 'model-seat-search', value: query, placeholder: text, 'aria-label': text, onChange: ev => { setQuery(ev.target.value); setPopup(false) } }),
            query ? h('button', { type: 'button', ...title(say(['Effacer', 'Clear search'])), onClick: () => { setQuery(''); searchRef.current?.focus() } }, icon('x')) : null),
          h('div', { className: 'quiet', role: 'group', 'aria-label': say(['Filtres', 'Filters']) },
            h('button', { type: 'button', className: 'fv', 'data-kb': 'model-seat-favorites', 'aria-pressed': rail === 'fav', ...title(rail === 'fav' ? say(['Voir tous les modèles', 'Show all models']) : say(['Seulement mes favoris', 'Only my favorites'])), onClick: () => { setPopup(false); setRail(rail === 'fav' ? 'kybernos' : 'fav') } }, icon('star')),
            !hasAuto ? null : KB_SEL_CHIPS.map(k => {
              const lock = seat.locks && seat.locks[k]
              // Locked by a #privacy note of the memory: it holds for the messages it covers, whatever the model or the filter; the filter
              // still narrows this list when pressed. The tooltip quotes the note.
              const lockTip = lock ? '\n\n' + say(['Verrouillé par ta mémoire (#privacy) : ', 'Locked by your memory (#privacy): ']) + lock.map(n => '« ' + (n.text.length > 140 ? n.text.slice(0, 139) + '…' : n.text) + ' »').join(' ') +
                say([' Kaby l’applique aux messages concernés, quel que soit le modèle choisi, même filtre éteint. Pour la changer, change la note dans Mémoire.', ' Kaby applies it to the messages it covers, whatever model is picked, even with the filter off. To change it, change the note in Memory.']) : ''
              const on = Object.assign({}, chips, { [k]: true })
              const n = inMake ? onlyOf(page).filter(row => kbSelPassChips(row, on)).length : choices.rows.filter(row => passes(row, on)).length
              return h('button', { type: 'button', key: k, 'data-kb': 'model-seat-chip-' + k, 'data-locked': lock ? 'true' : undefined, 'aria-pressed': chips[k] === true, 'aria-label': CHIP_LABELS[k][0], title: CHIP_LABELS[k][0] + ' (' + n + '). ' + CHIP_LABELS[k][1] + lockTip, onClick: () => toggleChip(k) }, sign(k), CHIP_LABELS[k][2], lock ? icon('lock') : null)
            }),
            h('button', { type: 'button', ref: filterRef, className: 'filter', 'data-kb': 'model-seat-provider', 'aria-expanded': popup, 'aria-pressed': !!(activeWorker || filter), title: say(['Filtrer par fournisseur', 'Filter by provider']), onClick: () => setPopup(!popup) }, h('span', null, activeWorker?.label || filter || say(['Fournisseur', 'Provider'])), icon('down')),
            filtered ? h('button', { type: 'button', className: 'x', 'data-kb': 'model-seat-clear-filters', ...title(say(['Enlever les filtres', 'Clear filters'])), onClick: () => { const text = query; clearFilters(); setQuery(text) } }, icon('x')) : null),
          dropdown(), more)
      }
      // On a page where Auto picks: how many models have the « A », and the « A » for every row shown, given or taken at once.
      const countBar = (n, m, give, take) => h('div', { className: 'cntBar', 'data-kb': 'model-seat-auto-bar' },
        h('span', { className: 'abadge on mini', 'aria-hidden': true }, 'A'), h('b', { 'data-kb': 'model-seat-auto-count' }, say(['{n} sur {m}', '{n} of {m}']).replace('{n}', String(n)).replace('{m}', String(m))), h('span', { className: 'dim' }, say(['Auto peut utiliser', 'Auto can use'])),
        h('button', { type: 'button', className: 'alink', 'data-kb': 'model-seat-a-only', 'aria-pressed': aOnly, title: say(['Ne montrer que les modèles qu’Auto peut utiliser', 'Show only the models Auto may use']), onClick: () => setAOnly(!aOnly) }, say(['Seulement ceux-ci', 'Only these'])),
        h('span', { className: 'push' }),
        h('button', { type: 'button', className: 'alink', 'data-kb': 'model-seat-select-all', disabled: busy || m === 0 || n === m, title: say(['Donner le A à tous les modèles affichés', 'Give the A to every model shown']), onClick: give }, say(['Tout cocher', 'Select all'])),
        h('button', { type: 'button', className: 'alink', 'data-kb': 'model-seat-deselect-all', disabled: busy || n === 0, title: say(['Retirer le A à tous les modèles affichés', 'Take the A from every model shown']), onClick: take }, say(['Tout décocher', 'Deselect all'])))
      const thinking = say(['Niveau de réflexion', 'Thinking level'])
      const favKeyOf = row => row.kind + '|' + row.owner + '|' + row.model.id
      // The star. In a list, the one of a favorite opens the level kept with it; on the chosen model, it adds or removes, with the level shown.
      const starOf = (row, shownLevel, here) => {
        const { fav, key } = row, rowLevels = kbSelLevels(row)
        // A favorite whose level is « off » (or a model without levels) shows the star alone: « ★ Off » read as « the favorite is off » (owner, 2026-12-18).
        const favLevel = fav ? (here ? [shownLevel].filter(Boolean) : rowLevels).find(l => (here || l.id === favLevelOf(row)) && !/^(off|none|minimal)$/i.test(String(l.id)) && !/^(off|none)$/i.test(String(l.name))) || null : null
        const opens = !here && rowLevels.length > 1
        const text = !fav ? say(['Ajouter aux favoris', 'Add to favorites']) : opens ? say(['Changer le niveau de ce favori', 'Change the level of this favorite']) : say(['Retirer des favoris', 'Remove from favorites'])
        return h('button', { type: 'button', className: 'star' + (fav ? ' pinned' : '') + (favLevel ? ' leveled' : ''), 'data-kb': 'model-seat-fav', 'data-level': favLevel ? favLevel.id : undefined, disabled: !!saving, ...title(text + kbfSep() + row.name + (favLevel ? ' · ' + favLevel.name : '')), 'aria-pressed': fav, 'aria-expanded': opens && fav ? favOpen === key : undefined, onClick: ev => {
          if (!(key in wasFav)) setWasFav(Object.assign({}, wasFav, { [key]: fav }))
          if (!fav || !opens) toggleSeatFav(row.kind, row.owner, row.model.id, ev, shownLevel ? shownLevel.id : '')
          if (opens) setFavOpen(favOpen === key ? '' : key)
        } }, icon('star'), favLevel ? h('span', { className: 'lvl' }, favLevel.name) : null)
      }
      const favBox = (row, rowLevels) => h('div', { className: 'favBox', role: 'group', 'data-kb': 'model-seat-fav-level', 'aria-label': say(['Favori : ', 'Favorite: ']) + row.name },
        h('div', { className: 'favT' }, icon('star'), h('b', null, say(['Favori, niveau de réflexion', 'Favorite, thinking level']))),
        h(KbSeatLevels, { levels: rowLevels, value: (rowLevels.find(l => l.id === favLevelOf(row)) || rowLevels.find(l => l.default)).id, label: say(['Niveau de réflexion de ce favori', 'Thinking level of this favorite']), disabled: !!saving, onPick: id => keepFavLevel(favKeyOf(row), id) }),
        h('div', { className: 'favR' }, h('button', { type: 'button', className: 'alink', 'data-kb': 'model-seat-unfav', disabled: !!saving, onClick: ev => { setFavOpen(''); toggleSeatFav(row.kind, row.owner, row.model.id, ev, '') } }, say(['Retirer des favoris', 'Remove from favorites'])),
          h('button', { type: 'button', className: 'outline', 'data-kb': 'model-seat-fav-done', onClick: () => setFavOpen('') }, say(['Terminé', 'Done']))))
      const renderRow = (row, rowNum) => {
        const { worker, owner, model, key, free } = row
        const on = !auView && row.key === chosenKey
        const price = worker ? model.ctx || model.contextWindow || '' : owner !== KB_SEL_KYBERNOS ? '' : free ? say(['Gratuit', 'Free']) : kbSelPrice(prices[model.id])
        const rowLevels = kbSelLevels(row)
        // The level the star keeps: the one shown for this row (selected, current or remembered), else the model's default.
        const shownLevel = row === selected ? level : rowLevels.find(l => l.id === (key === currentKey ? workerSel?.effort || current?.reasoningEffort : favLevelOf(row) || effortMemory.current.get(key))) || rowLevels.find(l => l.default)
        const off = auView ? whyNotAuto(row) : ''
        const given = auView && off === '' && inAuto(row)
        return h(React.Fragment, { key }, h('div', { className: 'model' + (on ? ' selected' : '') + (auView && !given ? ' out' : '') },
          h('button', { type: 'button', role: auView ? 'menuitemcheckbox' : 'menuitemradio', 'aria-checked': auView ? given : on, 'aria-disabled': off !== '' || undefined, title: auView ? off || autoTip(given) : undefined, className: 'pick', 'data-choice': key, 'data-kbmsl-row': (worker ? 'wk:' : '') + owner + '/' + model.id, 'data-auto': auView ? String(given) : undefined, disabled: busy, onClick: () => act(row) },
            auView ? autoBadge(given, off !== '') : null, logo(row.brand), name(row, off), h('span', { className: 'push price' + (free ? ' free' : ''), 'data-kb': free ? 'model-seat-free' : 'model-seat-price' }, price), on ? icon('check', 'current') : null),
          starOf(row, shownLevel, false),
          (adv || auView) && rowNum <= 9 ? h('kbd', null, '⌘' + rowNum) : null),
        favOpen === key && row.fav && rowLevels.length > 1 ? favBox(row, rowLevels) : null)
      }
      // Nothing to show: which filter is the reason, and the way out.
      const noRow = () => {
        const connect = (on, text) => on ? { text, connect: true } : null
        const known = k => choices.rows.some(row => !row.worker && kbSelPassChips(seat?.flags.get(kbSelAutoCle(row)), { [k]: true }))
        const why = rail === 'fav' && !providers.size ? { text: say(['Épingle un modèle pour le retrouver ici.', 'Star a model to see it here.']) }
          : connect(hasAuto && chips.europe === true && !query.trim() && !filter && !known('europe'), say(['Aucun de tes fournisseurs connectés n’est hébergé en Europe. Connectes-en un, comme Mistral ou Scaleway, pour voir ses modèles ici.', 'None of your connected providers is hosted in Europe. Connect one, such as Mistral or Scaleway, to see its models here.']))
          || connect(hasAuto && chips.local === true && !query.trim() && !filter && !known('local'), say(['Aucun modèle sur cet ordinateur ni sur My GPU pour l’instant.', 'No model on this computer or on My GPU yet.']))
          || connect(!filtered && !query.trim() && !everyModel, say(['Aucun modèle pour l’instant. Connecte un fournisseur pour choisir le sien.', 'No model yet. Connect a provider to pick one of its models.']))
          || { text: anyChip ? say(['Aucun modèle ne passe ces filtres : ', 'No model passes these filters: ']) + KB_SEL_CHIPS.filter(k => chips[k]).map(k => CHIP_LABELS[k][0]).join(', ') + '.' : say(['Aucun modèle correspondant.', 'No matching models.']) }
        return h('div', { className: 'empty', 'data-kb': 'model-seat-empty' }, h('p', null, why.text),
          why.connect ? h('button', { type: 'button', className: 'outline', 'data-kb': 'model-seat-connect-provider', onClick: () => { finish(); try { kbOpenSettingsPage(['kybernos-models', 'models']) } catch (e) { /* no settings opener */ } } }, say(['Connecter un fournisseur', 'Connect a provider'])) : null,
          filtered || query ? h('button', { type: 'button', className: 'alink', onClick: clearFilters }, say(['Enlever les filtres', 'Clear filters'])) : null)
      }
      // The favorites come first, where they were when the list opened. A search or a filter shows the groups only.
      const results = () => {
        const top = filtered || query.trim() || auView ? [] : rows.filter(r => wasFav[r.key] ?? r.fav)
        const rest = top.length ? rows.filter(r => !top.includes(r)) : rows
        return h(React.Fragment, null,
          favError ? h('div', { className: 'kbmsl-err', role: 'alert' }, say(['Favori non enregistré. Réessaie.', 'Favorite not saved. Try again.'])) : null,
          snap !== null && snap.status === 'loading' ? h('div', { className: 'kbmsl-note' }, say(['Chargement du catalogue…', 'Loading the catalogue…'])) : null,
          h(KbSeatRows, { key: [page, rail, filter, query, onlyA, KB_SEL_CHIPS.filter(k => chips[k]).join()].join('|'), listRef, renderRow, groups: [
            { label: say(['Favoris', 'Favorites']), items: top },
            { label: say(['Modèles', 'Models']), caption: say(['Lecture / écriture par 1 M de tokens', 'Read / write per 1M tokens']), items: rest.filter(r => !r.worker && !r.free && r.owner !== KB_SEL_GPU) },
            { label: say(['Mes GPU privés', 'My private GPUs']), items: rest.filter(r => r.owner === KB_SEL_GPU) },
            { label: say(['Modèles gratuits', 'Free models']), caption: say(['Quota Cloud applicable', 'Cloud quota applies']), items: rest.filter(r => r.free) },
            { label: say(['Modèles des workers', 'Worker models']), caption: say(['Contexte', 'Context window']), items: rest.filter(r => r.worker) }] }),
          rows.length || snap?.status === 'loading' ? null : noRow())
      }
      const close = leave
      const modelName = selected ? selected.name : currentName
      const through = say(['Passe par', 'Runs through'])
      const levelSays = () => (levels.length === 1 ? say(['Seul niveau disponible pour ce modèle.', 'Only level available for this model.'])
        : (index === 0 ? say(['Réponses plus rapides pour les tâches simples.', 'Faster responses for simple tasks.'])
          : index === levels.length - 1 ? say(['Réflexion approfondie pour les tâches complexes.', 'Deeper thinking for complex tasks.'])
            : say(['Équilibre entre rapidité et profondeur.', 'Balances speed and depth.'])) + ' ' + (level.default ? say(['C’est son niveau par défaut.', 'This is its default.']) : say(['Par défaut : ', 'Default: ']) + (levels.find(l => l.default)?.name || '') + '.'))
      // The model picked by hand, then only what it lets a person set.
      const chosen = () => {
        const w = selected && !selected.worker ? kbSelWayOf(selected.owner) : null
        const says = { api: say(['Kaby répond avec tous ses outils.', 'Kaby answers with all its tools.']), cli: say(['Conversation seulement, sans outil.', 'Conversation only, no tools.']) }
        const skills = adv && selected ? extractSkills(selected) : null
        return h(React.Fragment, null,
          h('div', { className: 'chosenRow', 'data-kb': 'model-seat-chosen' }, selected ? logo(selected.brand, selected.worker) : null,
            selected ? name(selected) : h('span', { className: 'name' }, h('b', null, currentName || say(['Aucun modèle', 'No model'])), h('small', null, snap?.status === 'loading' ? say(['Chargement du catalogue…', 'Loading the catalogue…']) : say(['Plus dans la liste des modèles', 'No longer in the list of models']))),
            selected ? starOf(selected, level, true) : null, go('model-seat-change', choose)),
          selected?.owner !== KB_SEL_GPU ? null : h('p', { className: 'gpuSay', 'data-kb': 'model-seat-gpu' }, icon('gpu'), h('span', null, say(['Va droit à ton GPU. S’il dort, compte environ 3 min.', 'Goes straight to your GPU. If it is asleep, allow about 3 min.'])),
            tip(say(['Où va ton message', 'Where your message goes']),
              say(['Le message entier va droit de l’ordinateur où travaille Kaby au GPU. Le serveur Kybernos ouvre seulement la tâche : il vérifie tes droits et ton solde, et ne voit jamais le texte.', 'Your whole message goes straight from the computer Kaby works on to the GPU. The Kybernos server only opens the task: it checks your rights and your balance, and never sees the text.']),
              say(['Si le GPU est occupé, le message attend son tour, 15 minutes au plus. Il ne passe jamais tout seul à un autre modèle.', 'If the GPU is busy, the message waits in line, 15 minutes at most. It never moves to another model by itself.']),
              say(['Les outils que Kaby utilise, comme une recherche web ou un connecteur, peuvent quand même envoyer des données ailleurs.', 'The tools Kaby uses, such as a web search or a connector, can still send data elsewhere.']))),
          selected && level ? line(thinking, h(KbSeatLevels, { levels, value: level.id, label: thinking, disabled: busy, onPick: changeLevel }), h('span', null, levelSays())) : null,
          w === null || (!selected.ways && w.way === 'api') ? null : h('div', { 'data-kb': 'model-seat-ways' }, line(through, selected.ways
            ? seg('model-seat-way-', ['api', 'cli'].map(way => [way, w.pair.names[way], () => { setErr(''); setDraft({ key: selected.ways[way] }) }]), selected.way, through)
            : h('span', { className: 'val' }, w.pair.names.cli), h('span', null, says[selected.ways ? selected.way : 'cli']))),
          skills === null ? null : h('div', { className: 'caps', 'data-kb': 'model-seat-caps' }, skills.badges.map(b => h('span', { key: b.id, className: b.on === true ? '' : b.on === false ? 'no' : 'dunno', title: b.label + ' · ' + (b.on === true ? say(['Pris en charge', 'Supported']) : b.on === false ? say(['Non pris en charge', 'Not supported']) : say(['Non précisé', 'Not specified'])) }, skillIconSvg(b.id), h('i', null, b.label))), h('small', null, skills.meta)))
      }
      const currentWay = (() => {
        const w = workerSel || !current ? null : kbSelWayOf(current.provider)
        return w !== null && (w.way === 'cli' || currentTwin !== null) ? w.pair.names[w.way] : ''
      })()
      // The words of the panel.
      const AUTO = 'Auto'
      const ASK = say(['Demande-moi', 'Ask me'])
      const SAME = say(['Comme Kaby', 'Same as Kaby'])
      const KIND = { image: say(['Image', 'Image']), video: say(['Vidéo', 'Video']), audio: say(['Audio', 'Audio']) }
      const macName = run !== null ? window.__KB_RUN_ON__.t('runOnModeLocal') : ''
      const placeName = id => id === 'mac' ? macName : run?.machines.find(m => m.id === id)?.name || run?.target?.name || 'Cloud Computer'
      const savedLabel = auto ? AUTO : (currentName || '—') + (displayEffortName ? ' · ' + displayEffortName : '')
      const label = full ? AUTO : (modelName || '—') + (level ? ' · ' + level.name : '')
      const makeName = (k, x) => x.mode === 'ask' ? ASK : x.mode === 'auto' ? AUTO : makeRows.find(row => row.key === x.one)?.name || x.one.split('/').pop()
      const colon = say([' : ', ': '])
      // One line for each part: as drafted, then as saved.
      const said = {
        kaby: [label + (run ? ', ' + placeName(place.kaby) : ''), savedLabel + (run ? ', ' + placeName(placeSaved.kaby) : '')],
        tasks: [(mode === 'same' ? modelName || '—' : AUTO) + (run ? ', ' + placeName(place.tasks) : ''), (baseMode === 'same' ? currentName || '—' : AUTO) + (run ? ', ' + placeName(placeSaved.tasks) : '')],
        make: makeSaved === null ? ['', ''] : [KB_SEL_KINDS.map(k => KIND[k] + colon + makeName(k, makeRule(k))).join(', '), KB_SEL_KINDS.map(k => KIND[k] + colon + makeName(k, makeSaved[k])).join(', ')],
      }
      const roleName = { kaby: 'Kaby', tasks: say(['Sous-tâches', 'Subtasks']), make: say(['Créations', 'Creations']) }
      // The basic setup, which the panel does not show without « Advanced »: subtasks like Kaby, on this Mac, creations that ask first. What differs is said in one line, never lost.
      const beyond = [
        place.kaby !== 'mac' ? 'Kaby' + colon + placeName(place.kaby) : '',
        tasksAuto && !full ? roleName.tasks + colon + AUTO : '',
        place.tasks !== place.kaby ? roleName.tasks + colon + placeName(place.tasks) : '',
      ].concat(makeSaved === null ? [] : KB_SEL_KINDS.map(k => makeRule(k).mode === 'ask' ? '' : KIND[k] + colon + makeName(k, makeRule(k)))).filter(Boolean)
      // What runs a task sent to a cloud computer: it reaches the Kybernos Cloud models only (computerTaskModel, kybernos-cloud).
      const cloudNote = () => {
        if (run === null || place.tasks === 'mac') return null
        const usual = run.taskModel === '' ? '' : (groups.find(g => g.id === KB_SEL_KYBERNOS)?.models.find(m => m.id === run.taskModel)?.name || run.taskModel)
        const follows = !full && (selected ? !selected.worker && selected.owner === KB_SEL_KYBERNOS : workerSel === null && current?.provider === KB_SEL_KYBERNOS)
        if (usual === '' || (mode === 'same' && follows)) return null
        const text = mode === 'same' ? say(['{m} ne marche pas sur {c} : les tâches envoyées là-bas utilisent {u}.', '{m} does not work on {c}: the tasks sent there use {u}.'])
          : full ? say(['Les tâches envoyées sur {c} gardent le modèle choisi par Auto s’il y marche, sinon {u}.', 'The tasks sent to {c} keep the model Auto picked if it works there, else {u}.'])
            : say(['Les tâches envoyées sur {c} utilisent {u}, un modèle rapide et peu cher.', 'The tasks sent to {c} use {u}, a fast and inexpensive model.'])
        return h('div', { className: 'clash', role: 'status', 'data-kb': 'model-seat-cloud-note' }, h('span', null, text.replace('{m}', modelName).replace('{c}', placeName(place.tasks)).replace('{u}', usual)),
          mode === 'same' && placeDirty ? h('button', { type: 'button', 'data-kb': 'model-seat-stay', onClick: () => setPlaceDraft({ kaby: 'mac', tasks: 'mac' }) }, say(['Rester sur ce Mac', 'Stay on this Mac'])) : null)
      }
      // What is left of the connected plans: closed, one button that turns orange then red when a limit is near.
      const spacePlan = cloud?.state?.space_plan
      const plans = usage === null ? [] : kbSelUsage(usage.quota, spacePlan && typeof spacePlan.label === 'string' ? spacePlan.label : '', usage.limits, Date.now())
      const low = kbSelLowest(plans, '')
      const tone = left => left <= 10 ? 'bad' : left <= 25 ? 'warn' : 'ok'
      const ring = left => h('svg', { className: 'ring ' + tone(left), viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': true }, h('circle', { cx: 10, cy: 10, r: 7.5 }), h('circle', { cx: 10, cy: 10, r: 7.5, pathLength: 100, strokeDasharray: left + ' 100' }))
      const usagePanel = () => !usageOpen ? null : h('div', { className: 'usage', role: 'dialog', 'aria-label': say(['Usage de tes abonnements', 'Usage of your plans']), 'data-kb': 'model-seat-usage' },
        h('b', null, 'Usage'),
        plans.length === 0 ? h('p', { className: 'dim' }, usage === null ? '…' : say(['Aucun abonnement connecté pour l’instant.', 'No plan connected yet.'])) : plans.map(u => h('div', { key: u.id, className: 'plan' + (kbSelUsageOf(selected) === u.id ? ' cur' : ''), 'data-kb': 'model-seat-usage-' + u.id },
          h('div', { className: 'plan-n' }, typeof u.name === 'string' ? u.name : say(u.name), h('span', { className: 'dim push' }, u.plan)),
          u.windows.length === 0 ? h('p', { className: 'dim' }, u.none ? say(['Aucune offre active.', 'No active plan.']) : say(['Les limites s’affichent après la première réponse.', 'Limits appear after the first answer.'])) : u.windows.map((w, i) => {
            const back = kbSelIn(w.resetAt, Date.now(), lang)
            return h('div', { key: i, className: 'win' }, h('span', null, kbSelWindowName(w.minutes, lang) + (w.team ? say([' · équipe', ' · team']) : '')),
              h('b', null, w.lifted === true ? say(['Ton budget ajouté paie', 'Your added budget pays']) : w.leftPct > 0 ? w.leftPct + say([' % restants', '% left']) : say(['Limite atteinte', 'Limit reached'])), h('span', { className: 'dim' }, back ? say(['revient dans ', 'resets in ']) + back : ''), w.lifted === true ? null : ring(w.leftPct))
          }))))
      const lowName = low === null ? '' : low.id === 'chatgpt' ? 'ChatGPT' : low.id === 'claude' ? 'Claude' : 'Kybernos Cloud'
      const closeBtn = push => h('button', { type: 'button', className: 'closeBtn' + (push ? ' push' : ''), 'data-kb': 'model-seat-close', ...title(say(['Fermer', 'Close selector'])), onClick: close }, icon('x'))
      const head = () => h('div', { className: 'pageHead' }, h('h2', null, adv ? say(['Qui fait quoi ?', 'Who does what?']) : say(['Quel modèle ?', 'Which model?'])),
        !hasAuto ? null : h('button', { type: 'button', className: 'howAuto', 'data-kb': 'model-seat-help', disabled: !!consent, ...title(say(['Comment ça marche, en 45 secondes', 'How it works, in 45 seconds'])), onClick: () => { setPopup(false); setUsageOpen(false); setHelp(true) } }, icon('help')),
        h('button', { type: 'button', className: 'usageBtn push', 'data-kb': 'model-seat-usage-button', 'aria-label': 'Usage' + (low !== null ? ', ' + lowName + ' ' + low.leftPct + say([' % restants', '% left']) : ''), 'aria-expanded': usageOpen, 'aria-haspopup': 'dialog', title: say(['Ce qu’il reste de tes abonnements connectés', 'What is left of your connected plans']), onClick: () => { setPopup(false); setUsageOpen(!usageOpen) } },
          low !== null && low.leftPct <= 25 ? h('span', { className: 'low ' + tone(low.leftPct) }, h('span', { className: 'whose' }, lowName + ' '), low.leftPct + ' %') : h('span', { className: 'word' }, 'Usage'), low !== null ? ring(low.leftPct) : icon('down')),
        closeBtn(false))
      const pageHead = (text, kb, onBack) => h('div', { className: 'pageHead' }, h('button', { type: 'button', className: 'backBtn', 'data-kb': kb, ...title(say(['Retour', 'Back'])), onClick: onBack }, icon('back')), h('h2', null, text), closeBtn(true))
      // Auto Mode's own settings, drawn by kybernos-auto with this window's pieces.
      const canUse = more => line([say(['Peut utiliser', 'Can use']), tip(say(['Les modèles qu’Auto peut utiliser', 'Models Auto can use']),
        say(['Auto choisit seulement parmi ces modèles. « Choisir » ouvre la liste : un A orange veut dire qu’Auto peut utiliser le modèle.', 'Auto picks only among these models. “Choose” opens the list: an orange A means Auto may use the model.']),
        say(['Une règle réduit encore le choix, par exemple aux modèles gratuits. Un modèle que tu choisis toi-même marche toujours.', 'A rule narrows it further, for example only free models. A model you pick yourself still works.']),
        ...(twins.size > 0 ? [say(['Quand un modèle a deux chemins, Auto passe par l’API : Kaby garde ses outils.', 'When a model has two ways, Auto uses the API: Kaby keeps its tools.'])] : []))],
      [h('span', { className: 'val', 'data-kb': 'model-seat-pool' }, say(['{n} modèles sur {m}', '{n} of {m} models']).replace('{n}', String(kbSelAutoPool(seat) ?? '…')).replace('{m}', String(seat.flags.size))), go('model-seat-auto-choose', () => goPage('auto'), say(['Choisir', 'Choose']))], more)
      const autoSettings = view => AutoPane === null || !hasAuto ? null : h(AutoPane, { key: view + role, view, rules: seat.contraintes, saved: autoSeat.contraintes, start: autoSeat.reglages, patch, full: full && role === 'kaby', sessionId, onChange: changePatch, kit: { line, tip, sign, icon }, use: canUse })
      const bandBox = () => band.kind === 'none' ? null : h('div', { className: 'kbmsl-band', 'data-kb': 'model-seat-band', 'data-kind': band.kind, 'data-door': nativeSignin ? 'shell' : undefined, role: 'note' },
        h('div', { className: 'kbmsl-band-t' }, band.kind === 'signin' ? (nativeSignin ? say(['Connecte-toi pour plus de modèles', 'Sign in for more models']) : say(['Les modèles Kybernos Cloud, avec ton abonnement', 'Kybernos Cloud models, with your membership'])) : say(['Aucun modèle Kybernos sur cette offre', 'No Kybernos model on this plan'])),
        nativeSignin ? null : h('div', { className: 'kbmsl-band-s' }, band.kind === 'signin'
          ? say(['Connecte-toi pour les utiliser : un abonnement Kybernos Cloud est requis.', 'Sign in to use them: a Kybernos Cloud membership is required.'])
          : (nativePlans
            ? say(['Cette offre n’inclut pas les modèles Kybernos Cloud.', 'This plan does not include Kybernos Cloud models.'])
            : say(['Cette offre n’inclut pas les modèles Kybernos Cloud. Les offres sont sur la page Modèles des Réglages.', 'This plan does not include Kybernos Cloud models. The plans are on the Models page in Settings.'])) + (band.label !== null ? ' (' + band.label + ')' : '')),
        h('button', { type: 'button', className: 'kbmsl-band-b', 'data-kb': 'model-seat-signin', onClick: () => { setOpen(false); if (nativeSignin) { try { window.location.assign('kybernos://signin') } catch (e) { /* the shell handles the link */ } return } if (nativePlans) { try { window.location.assign('kybernos://plans') } catch (e) { /* the shell handles the link */ } return } try { kbOpenSettingsPage(['kybernos-models', 'models']) } catch (e) { /* aucun panneau */ } } }, band.kind === 'signin' ? say(['Se connecter', 'Sign in']) : say(['Voir les offres', 'See plans'])))
      // « Works on »: this Mac and the person's cloud computers, then what the choice means once it is a computer. The words are kybernos-cloud's.
      const where = () => {
        if (run === null) return null
        const t = window.__KB_RUN_ON__.t, tasks = role === 'tasks', ON = say(['Travaille sur', 'Works on'])
        if (tasks && place.kaby !== 'mac') return line(ON, h('span', { className: 'val', 'data-kb': 'model-seat-place-with' }, say(['{c}, avec Kaby', '{c}, with Kaby']).replace('{c}', placeName(place.kaby))))
        const at = tasks ? place.tasks : place.kaby
        const how = place.kaby !== 'mac' ? 'Cloud' : place.tasks !== 'mac' ? 'Hybrid' : 'Local'
        const fill = text => text.replace(/\{d\}/g, placeName(place.tasks))
        const row = (id, text, sub, usable) => h('button', { type: 'button', key: id, className: 'op', role: 'radio', 'aria-checked': at === id, disabled: !usable, 'data-kb': 'model-seat-place-row', 'data-place': id, onClick: () => goPlace(id) }, h('i', { 'aria-hidden': true }),
          h('span', { className: 'name' }, h('b', null, text), h('small', null, tasks && id === place.kaby ? SAME : sub)))
        const menu = () => h('div', { className: 'place', role: 'group', 'aria-label': t('runOnTitle'), 'data-kb': 'model-seat-place-menu' },
          h('div', { role: 'radiogroup', 'aria-label': t('runOnTitle') }, row('mac', macName, t('runOnModeLocalSub'), true),
            run.machines.map((m, i, all) => h(React.Fragment, { key: m.id },
              // The environments of the chat's workspace come first, under their own heading (no heading while there is none).
              all[0].env === true && (i === 0 || all[i - 1].env !== m.env) ? h('h4', { 'data-kb': 'model-seat-place-group' }, m.env === true ? say(['Environnements', 'Environments']) + (run.workspace ? ' · ' + run.workspace : '') : say(['Ordinateurs seuls', 'Computers alone'])) : null,
              row(m.id, m.name, m.sub, m.usable)))),
          run.machines.length > 0 ? null : h('p', { className: 'goalh' }, t('runOnNoMachine')),
          h('hr'),
          h('button', { type: 'button', className: 'goal', 'data-kb': 'model-seat-goal', onClick: () => { if (window.__KB_RUN_ON__.prepareGoal(sessionId) === true) { setPlaceOpen(false); leave() } else setPlaceErr(t('runOnGoalBlocked')) } }, t('runOnGoal')),
          h('p', { className: 'goalh' }, t('runOnAutoTitle') + colon + t('runOnGoalHint')),
          placeErr ? h('div', { className: 'kbmsl-err', role: 'alert' }, placeErr) : null)
        const sent = 'cloud:' + placeName(place.tasks)
        const means = () => h(React.Fragment, null, h('span', null, h('b', null, t('runOnMode' + how) + '. '), fill(t('runOn' + how + 'Plain'))), h('span', null, t('runOnExample') + ' ' + fill(t('runOn' + how + 'Example'))),
          h('button', { type: 'button', className: 'alink', 'aria-expanded': details, 'data-kb': 'model-seat-place-details', onClick: () => setDetails(!details) }, t('runOnDetails')),
          details ? h('code', { 'data-kb': 'model-seat-place-dev' }, 'orchestrator=' + (how === 'Cloud' ? sent : 'local') + '\nworkers=' + sent + '\n' + t(how === 'Cloud' ? 'runOnMacNo' : 'runOnMacYes')) : null)
        return line(ON, h('button', { type: 'button', className: 'placeBtn', 'data-kb': 'model-seat-place', disabled: busy, 'aria-expanded': placeOpen, onClick: () => { setPlaceErr(''); setPlaceOpen(!placeOpen) } }, icon(at === 'mac' ? 'mac' : 'cpu'), h('b', null, placeName(at)), icon('down')),
          placeOpen ? menu() : at === 'mac' ? null : means())
      }
      // Kaby's part: the whole plain panel, and the first line of « Who does what? ». Who picks, then only what that answer needs.
      const offAuto = autoOff ? say(['Éteint dans Routage IA', 'Off in AI Routing']) : ''
      const kabyPart = () => consent ? h('div', { className: 'body' }, seatConsent(), err !== '' ? h('div', { className: 'kbmsl-err', role: 'alert' }, say(['Modèle non appliqué : ', 'Model not applied: ']) + err) : null)
        : h('div', { className: 'body' + (listing ? ' choosing' : '') },
          !hasAuto ? null : seg('model-seat-who-', [['all', h(React.Fragment, null, icon('wand'), AUTO), () => pickWho(true), offAuto], ['me', say(['Je choisis', 'I choose']), () => pickWho(false)]], full ? 'all' : 'me', say(['Qui choisit le modèle', 'Who picks the model']), true),
          full ? h(React.Fragment, null, h('p', { className: 'lead' }, say(['Auto choisit le meilleur modèle à chaque message.', 'Auto picks the best model for each message.'])), bandBox(), autoSettings(adv ? '' : 'simple'))
            : listing ? h(React.Fragment, null, finder(everyModel + choices.workers.reduce((n, w) => n + w.count, 0)), rail === 'kybernos' && !query.trim() ? bandBox() : null, h('div', { className: 'short' }, results()))
              : chosen(),
          adv && !listing ? where() : null)
      const tasksPart = () => h('div', { className: 'body' },
        !hasAuto ? null : full ? h('p', { className: 'lead', 'data-kb': 'model-seat-follow' }, say(['Kaby est en Auto : Auto choisit aussi un modèle pour chaque sous-tâche, avec les mêmes réglages.', 'Kaby is on Auto, so Auto also picks a model for each subtask, with the same settings.']))
          : h(React.Fragment, null, line(say(['Modèle', 'Model']), seg('model-seat-tasks-', [['same', SAME, () => setWho(Object.assign({}, who, { tasks: false }))], ['auto', h(React.Fragment, null, icon('wand'), AUTO), () => setWho(Object.assign({}, who, { tasks: true })), offAuto]], tasksAuto ? 'auto' : 'same', say(['Modèle des sous-tâches', 'Model of the subtasks']), true),
            tasksAuto ? null : h('span', { 'data-kb': 'model-seat-follow' }, say(['Chaque agent que Kaby appelle répond avec {m}.', 'Every agent Kaby calls answers with {m}.']).replace('{m}', modelName || '—'))), tasksAuto ? autoSettings('') : null),
        where())
      const MAKE_OFF = {
        acceptance: say(['Fournisseur pas encore accepté pour cet espace', 'Its provider is not accepted yet for this workspace']), plan: say(['Pas dans ton offre', 'Not in your plan']),
        no_route: say(['Pas encore utilisable sur Kybernos Cloud', 'Kybernos Cloud cannot run it yet']), gpu_team: say(['Ton équipe ne l’autorise pas', 'Your team does not allow it']),
        gpu_off: say(['GPU Kybernos indisponible pour le moment', 'The Kybernos GPU is not available now']), gpu_not_served: say(['Aucun GPU ne le fait tourner pour le moment', 'No GPU runs it for now']),
        gpu_credit: say(['Pas assez de crédit GPU', 'Not enough GPU credit']), gpu_paused: say(['Son GPU est en pause', 'Its GPU is paused']),
      }
      const makePrice = row => {
        const money = n => '$' + (n >= 0.1 || n === 0 ? n.toFixed(2) : String(Number(n.toPrecision(2))))
        if (row.gpu) return Number.isFinite(row.centsPerHour) ? say(['dès {p} l’heure', 'from {p} an hour']).replace('{p}', money(row.centsPerHour / 100)) : ''
        const usd = row.usd === null || row.usd === undefined ? NaN : Number(row.usd)
        if (!Number.isFinite(usd)) return ''
        return usd === 0 ? say(['Gratuit', 'Free']) : money(usd) + { image: say([' / image', ' / picture']), second: say([' / seconde', ' / second']), thousand_characters: say([' / 1 000 caractères', ' / 1,000 characters']) }[row.unit]
      }
      const makeLogo = row => row.gpu ? h('span', { className: 'logo gpu', 'aria-hidden': true }, icon('gpu')) : logo(kbSelBrand({ id: KB_SEL_KYBERNOS }, { id: row.id, name: row.name }, lang))
      const makeRow = row => {
        const x = makeRule(row.kind), au = x.mode === 'auto'
        const off = row.off !== undefined ? MAKE_OFF[row.off] || say(['Indisponible pour le moment', 'Not available now']) : au && !kbSelMakeFits(row, seat.contraintes) ? say(['Écarté par tes règles', 'Left out by your rules']) : ''
        const given = au && off === '' && x.models.includes(row.key), on = x.mode === 'one' && x.one === row.key
        const favKey = 'make|' + row.key, fav = favs.includes(favKey)
        const facts = [row.by, row.music ? say(['musique', 'music']) : '', makePrice(row)].filter(Boolean).join(' · ')
        return h('div', { key: row.key, className: 'model' + (on ? ' selected' : '') + (off !== '' || (au && !given) ? ' out' : '') },
          h('button', { type: 'button', className: 'pick', role: au ? 'menuitemcheckbox' : 'menuitemradio', 'aria-checked': au ? given : on, 'aria-disabled': off !== '' || undefined, disabled: busy, title: off || (au ? autoTip(given) : row.name + ' · ' + facts), 'data-kbmsl-row': row.key, 'data-auto': au ? String(given) : undefined, onClick: () => { if (off === '') actMake(row) } },
            au ? autoBadge(given, off !== '') : null, makeLogo(row),
            h('span', { className: 'name' }, h('b', null, row.name, row.gpu ? gpuTag() : null), h('small', null, off || facts)), on ? icon('check', 'current') : null),
          h('button', { type: 'button', className: 'star' + (fav ? ' pinned' : ''), 'aria-pressed': fav, ...title((fav ? say(['Retirer des favoris', 'Remove from favorites']) : say(['Ajouter aux favoris', 'Add to favorites'])) + ': ' + row.name), onClick: () => {
            const next = fav ? favs.filter(k => k !== favKey) : [favKey, ...favs].slice(0, 64)
            setFavs(next)
            try { window.localStorage.setItem('kb.model.favorites.v1', JSON.stringify(next)) } catch (e) { /* optional */ }
          } }, icon('star')))
      }
      const makeNote = () => {
        if (creations === null || (creations && creations.connected && creations.partial.length === 0)) return null
        const text = creations === false ? say(['Les modèles de création n’ont pas pu être lus. Ferme et rouvre ce panneau.', 'The creation models could not be read. Close and open this panel again.'])
          : !creations.connected ? say(['Connecte-toi à Kybernos Cloud pour créer des images, des vidéos et des sons.', 'Sign in to Kybernos Cloud to make pictures, videos and sounds.'])
            : creations.partial.includes('gpu') ? say(['Les modèles des GPU n’ont pas pu être lus.', 'The GPU models could not be read.']) : say(['Les modèles de Kybernos Cloud n’ont pas pu être lus.', 'The Kybernos Cloud models could not be read.'])
        return h('div', { className: 'clash', role: 'status', 'data-kb': 'model-seat-make-note' }, h('span', null, text))
      }
      // The creations: who picks, for each kind. Their models open on a page of their own, only for Auto and « Always one ».
      const makePart = () => h(React.Fragment, null, makeNote(), h('div', { className: 'body' },
        h('div', { className: 'mkHelp' }, h('span', null, say(['Qui choisit le modèle quand Kaby crée quelque chose', 'Who picks the model when Kaby makes something'])), tip(say(['Qui choisit le modèle d’une création', 'Who picks the model of a creation']),
          say(['Demande-moi : Kaby montre les trois meilleurs avec la raison, puis attend. Rien n’est créé ni facturé avant.', 'Ask me: Kaby shows the three best with the reason, and waits. Nothing is made or charged before.']),
          say(['Auto : Kaby choisit parmi les modèles qui ont le A, et dit pourquoi en une ligne.', 'Auto: Kaby picks among the models with the A, and says why in one line.']),
          say(['Toujours le même : le même modèle à chaque fois. Tu peux toujours en nommer un autre dans ton message.', 'Always one: the same model every time. You can still name another one in your message.']))),
        KB_SEL_KINDS.map(k => {
          const x = makeRule(k), one = x.mode === 'one' ? makeRows.find(row => row.key === x.one) : undefined
          return h('div', { key: k, 'data-kb': 'model-seat-make-' + k }, line([icon(k), KIND[k]],
            seg('model-seat-make-' + k + '-', [['ask', ASK, () => makeMode(k, 'ask')], ['auto', AUTO, () => makeMode(k, 'auto')], ['one', say(['Toujours le même', 'Always one']), () => makeMode(k, 'one'), onlyOf(k).some(row => row.off === undefined) ? '' : say(['Aucun modèle utilisable pour le moment', 'No model can be used now'])]], x.mode, say(['Qui choisit le modèle : ', 'Who picks the model: ']) + KIND[k]),
            x.mode === 'ask' ? null : x.mode === 'auto' ? h(React.Fragment, null, h('span', null, say(['Peut utiliser {n} modèles sur {m}', 'Can use {n} of {m} models']).replace('{n}', String(makePool(k).length)).replace('{m}', String(onlyOf(k).length))), go('model-seat-make-choose-' + k, () => goPage(k), say(['Choisir', 'Choose'])))
              : h(React.Fragment, null, h('span', { className: 'oneM' }, one ? makeLogo(one) : null, h('b', null, makeName(k, x)), one ? h('span', null, makePrice(one)) : null), go('model-seat-make-choose-' + k, () => goPage(k)))))
        }),
        makeAuto ? h('div', { className: 'sep' }) : null, makeAuto ? autoSettings('simple') : null))
      // A list of its own: the models Auto can use, or the ones of a creation.
      const listPage = () => {
        const x = inMake ? makeRule(page) : null, au = auView || x.mode === 'auto'
        const shown = !inMake ? [] : onlyOf(page).filter(row => (rail !== 'fav' || favs.includes('make|' + row.key)) && (!filter || row.by === filter) && kbSelPassChips(row, chips) &&
          (!query.trim() || (row.name + ' ' + row.key + ' ' + row.by).toLowerCase().includes(query.trim().toLowerCase())) && (!aOnly || !au || x.models.includes(row.key)))
        const usable = inMake ? shown.filter(row => row.off === undefined && kbSelMakeFits(row, seat.contraintes)).map(row => row.key) : rows.filter(row => whyNotAuto(row) === '').map(kbSelAutoCle)
        const given = inMake ? usable.filter(key => x.models.includes(key)).length : rows.filter(countsInAuto).length
        const text = auView ? say(['Modèles qu’Auto peut utiliser', 'Models Auto can use']) : au ? KIND[page] + colon + say(['modèles qu’Auto peut utiliser', 'models Auto can use']) : KIND[page] + colon + say(['toujours le même modèle', 'always the same model'])
        return h(React.Fragment, null, pageHead(text, 'model-seat-back', () => goPage(null)),
          finder(inMake ? onlyOf(page).length : everyModel, !au ? null : h(React.Fragment, null, countBar(given, usable.length,
            () => { if (inMake) setMakeRule(page, { models: [...new Set(x.models.concat(usable))] }); else changeAutoList('add', usable) },
            () => { if (inMake) setMakeRule(page, { models: x.models.filter(key => !usable.includes(key)) }); else changeAutoList('remove', usable) }),
          autoErr ? h('div', { className: 'kbmsl-err', role: 'alert', 'data-kb': 'model-seat-auto-err' }, autoErr) : null)),
          h('div', { className: 'list', ref: listRef, 'data-kb': 'model-seat-page' }, inMake ? h(React.Fragment, null, shown.map(makeRow), shown.length > 0 ? null : h('p', { className: 'nomatch' }, creations === null ? '…' : onlyOf(page).length > 0 ? say(['Aucun modèle ne passe ces filtres.', 'No model matches these filters.']) : say(['Aucun modèle pour l’instant.', 'No model yet.']))) : results()),
          au ? h('div', { className: 'confirm' }, h('button', { type: 'button', className: 'outline doneBtn', 'data-kb': 'model-seat-page-done', onClick: () => goPage(null) }, say(['Terminé', 'Done']))) : null)
      }
      // Three lines, one open at a time. A closed line says what it is set to.
      const advanced = () => {
        const A = h('em', null, AUTO), at = id => id === 'mac' ? '' : ' · ' + placeName(id)
        const parts = [['kaby', 'kaby', say(['le chat principal', 'the main chat']), h(React.Fragment, null, full ? A : label, run ? at(place.kaby) : ''), kabyPart],
          hasAuto || run ? ['tasks', 'team', say(['les agents que Kaby appelle', 'the agents Kaby calls']), h(React.Fragment, null, tasksAuto && !full ? A : SAME, run && place.tasks !== place.kaby ? at(place.tasks) : ''), tasksPart] : null,
          makeSaved === null ? null : ['make', 'make', say(['images, vidéos, sons', 'images, videos, sounds']), KB_SEL_KINDS.every(k => makeRule(k).mode === 'ask') ? ASK : said.make[0], makePart]].filter(Boolean)
        return h('div', { className: 'acc' }, parts.map(([id, glyph, what, sum, body]) => h('section', { key: id, className: role === id ? 'on' : '' },
          h('button', { type: 'button', className: 'accH', 'data-kb': 'model-seat-role-' + id, 'aria-expanded': role === id, disabled: !!consent, onClick: () => goRole(id) }, icon(glyph), h('b', null, roleName[id]), h('span', { className: 'sum' }, role === id ? what : sum), icon('down', 'chev')),
          role === id ? body() : null)))
      }
      const noModel = () => {
        const fix = (text, to) => h('p', { className: 'noPool', role: 'alert', 'data-kb': 'model-seat-no-pool' }, text + ' ', h('button', { type: 'button', className: 'alink', onClick: () => { setAsk(false); goPage(to) } }, say(['Choisir', 'Choose'])))
        return noPool ? fix(say(['Auto n’a aucun modèle à choisir. Donne le A à au moins un modèle qui respecte ses règles.', 'Auto has no model to pick from. Give the A to at least one that meets its rules.']), 'auto')
          : noMake !== undefined ? fix(say(['Auto n’a aucun modèle à choisir pour « {k} ». Donne le A à au moins un.', 'Auto has no {k} model to pick from. Give the A to at least one.']).replace('{k}', KIND[noMake].toLowerCase()), noMake) : null
      }
      const today = said.kaby[1] + (baseMode === 'tasks' ? say([', tâches en Auto', ', Auto for tasks']) : '')
      // Always in view, and there only when there is something to confirm.
      const confirmBar = () => consent || (!dirty && err === '' && (adv || beyond.length === 0)) ? null : h('div', { className: 'confirm' },
        adv || beyond.length === 0 ? null : h('p', { className: 'sx', 'data-kb': 'model-seat-beyond' }, h('span', null, say(['Réglé dans le mode avancé : ', 'Set in Advanced: ']) + beyond.join(', ')),
          h('button', { type: 'button', className: 'alink', 'data-kb': 'model-seat-basic', disabled: busy, title: say(['Sous-tâches comme Kaby, tout sur ce Mac, et les créations demandent d’abord', 'Subtasks like Kaby, everything on this Mac, and creations ask first']), onClick: toBasic }, say(['Revenir au simple', 'Back to basic']))),
        noModel(),
        err !== '' ? h('div', { className: 'kbmsl-err', role: 'alert' }, say(['Non appliqué : ', 'Not applied: ']) + err) : null,
        !dirty ? null : h('button', { type: 'button', className: 'primary', 'data-kb': 'model-seat-confirm', disabled: cannot, onClick: applyAll }, icon('check'), h('span', { className: 'cl' }, say(['Confirmer', 'Confirm']) + ' · ' + label)),
        !dirty ? null : h('div', { className: 'row' }, h('span', { className: 'dim now', title: today }, say(['Actuel : ', 'Current: ']) + today),
          h('button', { type: 'button', className: 'push cancel', 'data-kb': 'model-seat-cancel', disabled: busy, onClick: finish }, say(['Annuler', 'Cancel']))))
      const askLeave = () => !ask ? null : h('div', { className: 'ask', onMouseDown: ev => { if (ev.target === ev.currentTarget) setAsk(false) },
        onKeyDown: ev => {
          if (ev.key !== 'Tab') return
          const all = [...ev.currentTarget.querySelectorAll('button:not(:disabled)')]
          const at = all.indexOf(document.activeElement)
          ev.preventDefault(); all[(at + (ev.shiftKey ? -1 : 1) + all.length) % all.length]?.focus()
        } },
        h('div', { role: 'alertdialog', 'aria-modal': true, 'aria-label': say(['Appliquer ton choix ?', 'Apply your selection?']), 'data-kb': 'model-seat-ask' },
          h('h2', null, say(['Appliquer ton choix ?', 'Apply your selection?'])),
          h('dl', null, ['kaby', 'tasks', 'make'].filter(id => id === 'kaby' || said[id][0] !== said[id][1]).map(id => h(React.Fragment, { key: id }, h('dt', null, roleName[id]),
            h('dd', null, h('b', null, said[id][0]), said[id][0] === said[id][1] ? null : h('small', null, say(['Aujourd’hui : ', 'Today: ']) + said[id][1]))))),
          settingsDirty || (makeDirty.length > 0 && said.make[0] === said.make[1]) ? h('p', null, say(['Tu as aussi changé ce qu’Auto peut utiliser ou ses réglages.', 'You also changed what Auto may use, or its settings.'])) : null,
          noModel(),
          h('button', { type: 'button', className: 'primary', 'data-kb': 'model-seat-ask-apply', disabled: cannot, onClick: applyAll }, say(['Appliquer', 'Apply'])),
          h('button', { type: 'button', className: 'outline', 'data-kb': 'model-seat-ask-leave', onClick: finish }, say(['Quitter sans changer', 'Leave without changing'])),
          h('button', { type: 'button', className: 'alink', 'data-kb': 'model-seat-ask-stay', onClick: () => { setAsk(false); (searchRef.current || rootRef.current?.querySelector('.kbmsl-v5'))?.focus({ preventScroll: true }) } }, say(['Continuer à regarder', 'Keep looking']))))
      const savedPlace = run !== null && placeSaved.tasks !== 'mac' ? placeName(placeSaved.tasks) : ''
      // Small on purpose; wider for « Who does what? » and the lists. A list keeps its height, so nothing jumps while it is searched.
      const at = open && box !== null ? layout(...box, (adv || page !== null) && !help ? 580 : 440) : null
      const tall = at === null ? 0 : help ? 620 : page !== null ? 640 : listing ? (adv ? 700 : 560) : 0
      const style = at === null ? undefined : Object.assign({ left: at.left, width: at.width, maxHeight: at.room, height: tall ? Math.min(tall, at.room) : 'auto' }, at.up ? { top: 'auto', bottom: window.innerHeight - at.top - at.room } : { top: at.top, bottom: 'auto' })
      return h('div', { className: 'kbmsl', ref: rootRef, onBlur: dismissOnExit },
        h('button', {
          type: 'button', className: 'kbmsl-trigger', 'data-kb': 'model-seat', 'aria-haspopup': 'menu',
          'aria-expanded': open === true ? 'true' : 'false', 'aria-label': aria,
          'data-who': hasAuto ? baseMode : undefined,
          title: hasAuto || run ? 'Kaby: ' + said.kaby[1] + '\n' + roleName.tasks + ': ' + said.tasks[1] : currentName !== '' ? currentName + (displayEffortName !== '' ? ' · ' + displayEffortName : '') : aria,
          disabled: p.locked === true,
          onClick: () => { if (open === true) closeRef.current(); else openMenu() },
        },
        h('span', { className: 'kbmsl-ic', 'aria-hidden': 'true' }, workerSel !== null ? wkSvg(workerSel.driverId) : h('svg', { width: '14', height: '14', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z' }))),
        hasAuto && auto ? icon('wand', 'kbmsl-wand') : null,
        h('span', { className: 'kbmsl-label', ref: labelRef }, hasAuto && auto ? 'Auto Mode' : currentName !== '' ? currentName : say(['Choisir un modèle', 'Select model'])),
        displayEffortName !== '' && !(hasAuto && auto) ? h('span', { className: 'kbmsl-effort' }, displayEffortName) : null,
        currentWay !== '' && !(hasAuto && auto) ? h('span', { className: 'kbmsl-effort', 'data-kb': 'model-seat-way', title: through + ' · ' + currentWay }, currentWay) : null,
        // Who picks for the tasks, and the computer when it is not this Mac, said in the message bar too.
        baseMode === 'tasks' && currentName !== '' ? h('span', { className: 'kbmsl-tasks hot', 'data-kb': 'model-seat-tasks' }, icon('wand'), say(['Tâches : Auto', 'Tasks: Auto'])) : null,
        savedPlace === '' ? null : h('span', { className: 'kbmsl-tasks at', 'data-kb': 'model-seat-at', title: say(['Travaille sur', 'Works on']) + ' ' + savedPlace }, icon('cpu'), h('span', null, (placeSaved.kaby === 'mac' ? say(['Tâches : ', 'Tasks: ']) : '') + savedPlace)),
        h('span', { className: 'kbmsl-chev', 'aria-hidden': 'true' }, h('svg', { width: '12', height: '12', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M6 9l6 6 6-6' })))),
        open !== true ? null : h('div', {
          className: 'kbmsl-menu kbmsl-v5' + (adv && page === null && !help ? ' isAdv' : ''), role: 'menu', tabIndex: -1, 'data-auto-pane': AutoPane !== null ? 'true' : 'false', 'aria-label': say(['Modèles', 'Models']), onKeyDown: move, style,
          onClick: ev => { if (popup && !ev.target.closest('.popup, .filter')) setPopup(false); if (usageOpen && !ev.target.closest('.usage, .usageBtn')) setUsageOpen(false) },
        },
        help ? h(React.Fragment, null, pageHead(say(['Comment ça marche', 'How it works']), 'model-seat-help-back', () => setHelp(false)),
          h(KbSeatHelp, { say, icon, sign, logo, moreHelp: () => { finish(); kbOpenSettingsPage(['kybernos-auto-page']) } }))
          : page !== null ? listPage()
            : h(React.Fragment, null, head(), usagePanel(), h('div', { className: 'scroll', ref: listRef }, consent ? null : cloudNote(), adv ? advanced() : kabyPart()),
              h('div', { className: 'advBar' }, h('button', { type: 'button', className: 'advBox', role: 'switch', 'aria-checked': adv, disabled: !!consent, 'data-kb': 'model-seat-advanced', title: say(['Sous-tâches, ordinateurs, créations et règles d’Auto', 'Subtasks, computers, creations and the Auto rules']), onClick: () => { clearFilters(); setRole('kaby'); setPlaceOpen(false); if (!adv && !full) choose(); switchAdv(!adv) } }, h('i', { 'aria-hidden': true }), say(['Avancé', 'Advanced']))),
              confirmBar()),
        askLeave()))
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
