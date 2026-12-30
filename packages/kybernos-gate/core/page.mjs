// The gate's pages: the sign-in form and the "Kybernos is starting" page.
//
// The text is written into the HTML on the server, so the page reads correctly with scripts off, and the form
// signs in without them (a urlencoded post, answered with a redirect or with this page and the reason). The script
// only adds the interaction (submit without a reload, wrong password, lock countdown, success).
// DSH surfaces and the original Kybernos mark; controls use higher-contrast semantic colours.

const STRINGS = {
  fr: {
    title: 'Accès protégé', sub: 'Saisis tes identifiants pour ouvrir Kybernos.',
    userLabel: 'Identifiant', label: 'Mot de passe', signin: 'Se connecter', signing: 'Connexion…', wait: 'Patiente',
    note: 'Cet appareil restera connecté {days} jours.', noteOne: 'Cet appareil restera connecté 1 jour.', foot: 'Une seule connexion : la porte ouvre aussi DSH pour toi.',
    empty: 'Saisis l’identifiant et le mot de passe.',
    wrongOne: 'Identifiant ou mot de passe incorrect. {n} essai restant.', wrongMany: 'Identifiant ou mot de passe incorrect. {n} essais restants.',
    locked: 'Trop d’essais. Nouvelle tentative possible dans {t}.', failed: 'La connexion a échoué. Réessaie dans un instant.',
    doneTitle: 'Connecté', doneSub: 'Ouverture de Kybernos…', show: 'Afficher le mot de passe', hide: 'Masquer le mot de passe',
    startTitle: 'Kybernos démarre', startSub: 'La page se rouvrira toute seule dans quelques secondes.'
  },
  en: {
    title: 'Protected access', sub: 'Enter your credentials to open Kybernos.',
    userLabel: 'Username', label: 'Password', signin: 'Sign in', signing: 'Signing in…', wait: 'Please wait',
    note: 'This device will stay signed in for {days} days.', noteOne: 'This device will stay signed in for 1 day.', foot: 'One sign-in: the gate also signs you in to DSH.',
    empty: 'Enter the username and the password.',
    wrongOne: 'Wrong username or password. {n} attempt left.', wrongMany: 'Wrong username or password. {n} attempts left.',
    locked: 'Too many attempts. You can try again in {t}.', failed: 'Sign-in failed. Try again in a moment.',
    doneTitle: 'Signed in', doneSub: 'Opening Kybernos…', show: 'Show password', hide: 'Hide password',
    startTitle: 'Kybernos is starting', startSub: 'This page will reopen by itself in a few seconds.'
  }
}

/** `fr` or `en` from an Accept-Language header (French when it asks for French first, English otherwise). */
export function pickLanguage (acceptLanguage) {
  const first = String(acceptLanguage ?? '').split(',')[0].trim().toLowerCase()
  return first.startsWith('fr') ? 'fr' : 'en'
}

/** Only a same-site relative path survives; anything else (absolute URL, `//host`, `/\host`) becomes `/`. */
export function safeNext (value) {
  if (typeof value !== 'string' || value.length > 2048) return '/'
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\u0000-\u001f\u007f]/u.test(value)) return '/'
  return value
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c])
// JSON inside a <script>: `<`, `>` and `&` are written as unicode escapes so the data can never close the tag.
const jsonForScript = (value) => JSON.stringify(value).replace(/[<>&]/gu, (c) => '\\u00' + c.charCodeAt(0).toString(16).padStart(2, '0'))

// The K of the product (apps/app brand-mark.tsx, the favicon of the public site): a red K whose stem carries three white dots.
const K_ART = '<g class="k"><rect width="13" height="36"/><polygon points="21,0 31,0 13,28.3 13,12.6"/><polygon points="13,22 22,36 32.5,36 20.3,16.8 13,16.8"/></g>' +
  '<g class="d"><circle cx="6.5" cy="7.5" r="2.8"/><circle cx="6.5" cy="18" r="2.8"/><circle cx="6.5" cy="28.5" r="2.8"/></g>'

const CSS = `
:root{--kb-red:#f2372a;--kb-accent:#b44b00;--field-edge:#81878d;--font:-apple-system,BlinkMacSystemFont,"Segoe UI","Helvetica Neue",Arial,sans-serif;
--bg-page:#f9fafb;--bg-card:#fff;--text-1:#0f1115;--text-2:#61666b;--border-2:#0000001a;--primary:#0f1115;--primary-text:#fff;
--danger:#c42a21;--warn:#95520e;--warn-bg:#fef5e7;--ok:#157a40;--ok-bg:#e6faed;--track:#ebeef2}
@media (prefers-color-scheme:dark){:root{--bg-page:#151517;--bg-card:#1b1b1c;--text-1:#f9fafb;--text-2:#adb2b8;--border-2:#ffffff1f;
--kb-accent:#ff933f;
--primary:#f9fafb;--primary-text:#0f1115;--danger:#f25a5a;--warn:#f7ad31;--warn-bg:#27241f;--ok:#4ed17e;--ok-bg:#233c2c;--track:#353638}}
*{box-sizing:border-box}html{color-scheme:light dark}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:var(--bg-page);color:var(--text-1);font:15px/1.5 var(--font);-webkit-font-smoothing:antialiased}
main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 16px;gap:20px}
.card{width:100%;max-width:400px;background:var(--bg-card);border:1px solid var(--border-2);border-radius:12px;padding:32px 28px 28px}
.wm{display:inline-flex;align-items:baseline;font-size:34px;font-weight:700;letter-spacing:.01em;line-height:1;margin-bottom:22px}
.wm svg{height:.93em;width:.84em;margin-right:.075em;flex:none}.wm .k{fill:var(--kb-red)}.wm .d{fill:#fff}
h1{margin:0 0 6px;font-size:20px;line-height:1.3;font-weight:600}.sub{margin:0 0 22px;color:var(--text-2);font-size:14px}
label.f{display:block;font-size:13px;font-weight:600;margin-bottom:6px}.field{position:relative}.field.u{margin-bottom:16px}
input{width:100%;height:44px;padding:0 44px 0 14px;font:inherit;font-size:16px;color:var(--text-1);background:var(--bg-card);border:1px solid var(--field-edge);border-radius:10px}
.field.u input{padding-right:14px}
input::placeholder{color:var(--text-2);opacity:1}
input:focus-visible{outline:2px solid var(--kb-accent);outline-offset:2px}
.field.bad input{border-color:var(--danger)}input:disabled{opacity:.55;cursor:not-allowed}
.eye{position:absolute;inset:0 0 0 auto;width:44px;display:grid;place-items:center;background:none;border:0;color:var(--text-2);cursor:pointer;border-radius:0 10px 10px 0}
.eye:hover{color:var(--text-1)}.eye:focus-visible{outline:2px solid var(--kb-accent);outline-offset:-2px}.eye:disabled{cursor:not-allowed;opacity:.5}
.msg{display:flex;gap:8px;align-items:flex-start;margin-top:10px;font-size:13px;min-height:20px}.msg.err{color:var(--danger)}.msg svg{flex:none;margin-top:2px}
.box{margin-top:14px;padding:12px 14px;border-radius:10px;font-size:13px;background:var(--warn-bg);border:1px solid color-mix(in srgb,var(--warn) 40%,transparent)}
.box b{color:var(--warn)}.bar{height:4px;border-radius:2px;background:var(--track);margin-top:10px;overflow:hidden}.bar i{display:block;height:100%;width:100%;background:var(--warn);transform-origin:left}
.btn{width:100%;height:44px;margin-top:16px;display:inline-flex;gap:8px;align-items:center;justify-content:center;font:inherit;font-weight:600;color:var(--primary-text);background:var(--primary);border:0;border-radius:10px;cursor:pointer}
.btn:hover:not(:disabled){filter:brightness(1.12)}.btn:focus-visible{outline:3px solid var(--kb-accent);outline-offset:2px}.btn:disabled{opacity:.55;cursor:not-allowed}
.spin{width:16px;height:16px;border-radius:50%;border:2px solid color-mix(in srgb,var(--primary-text) 35%,transparent);border-top-color:var(--primary-text);animation:r .8s linear infinite}
.spin.big{width:28px;height:28px;border-width:3px;border-color:var(--track);border-top-color:var(--text-2)}
@keyframes r{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.spin{animation:none}.bar i,.ok .bar i{transition:none!important}}
.note{margin:14px 0 0;text-align:center;color:var(--text-2);font-size:12.5px}
.ok{display:grid;place-items:center;text-align:center;gap:10px;padding:8px 0 4px}.ok .tick{width:52px;height:52px;border-radius:50%;background:var(--ok-bg);color:var(--ok);display:grid;place-items:center}
.ok h1{margin:4px 0 0}.ok p{margin:0;color:var(--text-2);font-size:14px}.ok .bar{width:100%;margin-top:14px}.ok .bar i{background:var(--ok);transform:scaleX(0);transition:transform .7s linear}.ok .bar i.go{transform:scaleX(1)}
.foot{color:var(--text-2);font-size:12.5px;text-align:center;max-width:400px}.hide{display:none!important}
.card:has(>.ok:not(.hide)){text-align:center}
`

const wordmark = `<div class="wm" role="img" aria-label="Kybernos"><svg viewBox="0 0 32.5 36" aria-hidden="true">${K_ART}</svg><span>ybernos</span></div>`
const EYE_ON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'
const EYE_OFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.9 17.9A10.9 10.9 0 0 1 12 19c-6.4 0-10-7-10-7a18.7 18.7 0 0 1 4.1-5M9.9 5.2A9.9 9.9 0 0 1 12 5c6.4 0 10 7 10 7a18.6 18.6 0 0 1-2.2 3.2M1 1l22 22"/></svg>'
const ICON_ERR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg>'
const TICK = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'

const shell = ({ lang, nonce, title, body, script, head = '' }) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">${head}
<title>${escapeHtml(title)}</title><style nonce="${nonce}">${CSS}</style></head>
<body><main>${body}</main><script nonce="${nonce}">${script}</script></body></html>`

/** The Content-Security-Policy that goes with these pages (they carry one inline style and one inline script). */
export const pageCsp = (nonce) => `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; img-src data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`

const mmss = (seconds) => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')

/** What the server says when a plain form post (no script) is refused, in the page's own words. `error` is the JSON payload of the refusal. */
function serverMessage (s, error) {
  if (error === undefined || error === null) return { markup: '<div id="msg" role="alert"></div>', bad: false }
  if (error.error === 'locked' && Number.isFinite(error.retryAfter)) {
    const [before, after = ''] = s.locked.split('{t}')
    return { markup: `<div id="msg" class="box" role="alert"><div>${escapeHtml(before)}<b>${mmss(error.retryAfter)}</b>${escapeHtml(after)}</div></div>`, bad: false }
  }
  let text = s.failed
  if (error.error === 'empty') text = s.empty
  else if (error.error === 'invalid' && Number.isFinite(error.triesLeft)) text = (error.triesLeft === 1 ? s.wrongOne : s.wrongMany).replace('{n}', String(error.triesLeft))
  return { markup: `<div id="msg" class="msg err" role="alert">${ICON_ERR}<span>${escapeHtml(text)}</span></div>`, bad: error.error === 'invalid' || error.error === 'empty' }
}

/**
 * The sign-in page. `next` is where to go afterwards (sanitised here as well). The form works without the script: it posts
 * urlencoded to the same route and the server answers with a redirect, or with this page again carrying `error` (the payload of
 * the refusal) and the `user` that was typed.
 */
export function renderLogin ({ lang, nonce, next, sessionDays, error, user = '' }) {
  const s = STRINGS[lang] ?? STRINGS.en
  const note = (sessionDays === 1 ? s.noteOne : s.note).replace('{days}', String(sessionDays))
  const cfg = { next: safeNext(next), dict: { ...s, note } }
  const msg = serverMessage(s, error)
  const bad = msg.bad ? ' bad' : ''
  const body = `<section class="card" aria-labelledby="ttl">${wordmark}
<form id="form" novalidate autocomplete="on" method="post" action="/__gate/login?next=${encodeURIComponent(cfg.next)}">
<h1 id="ttl">${escapeHtml(s.title)}</h1><p class="sub">${escapeHtml(s.sub)}</p>
<label class="f" for="user">${escapeHtml(s.userLabel)}</label>
<div class="field u${bad}" id="ufield"><input id="user" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" autofocus aria-describedby="msg" aria-invalid="${msg.bad}" placeholder="${escapeHtml(s.userLabel)}" value="${escapeHtml(user)}"></div>
<label class="f" for="pw">${escapeHtml(s.label)}</label>
<div class="field${bad}" id="field"><input id="pw" name="password" type="password" autocomplete="current-password" aria-describedby="msg" aria-invalid="${msg.bad}" placeholder="${escapeHtml(s.label)}">
<button type="button" class="eye" id="eye" aria-pressed="false" aria-label="${escapeHtml(s.show)}"><span id="eye-on">${EYE_ON}</span><span id="eye-off" class="hide">${EYE_OFF}</span></button></div>
${msg.markup}
<button class="btn" id="submit" type="submit">${escapeHtml(s.signin)}</button>
<p class="note">${escapeHtml(note)}</p></form>
<div id="done" class="ok hide" role="status"><div class="tick">${TICK}</div><h1>${escapeHtml(s.doneTitle)}</h1><p>${escapeHtml(s.doneSub)}</p><div class="bar" aria-hidden="true"><i id="doneBar"></i></div></div>
</section><p class="foot">${escapeHtml(s.foot)}</p>`
  const script = `(()=>{const C=${jsonForScript(cfg)},D=C.dict,$=(i)=>document.getElementById(i);let timer=null,busy=false
const ERR='${ICON_ERR.replaceAll('\'', '\\\'')}'
const mmss=(s)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
function setBad(u,p){$('ufield').classList.toggle('bad',u);$('field').classList.toggle('bad',p);$('user').setAttribute('aria-invalid',String(u));$('pw').setAttribute('aria-invalid',String(p))}
function lock(on){$('user').disabled=on;$('pw').disabled=on;$('eye').disabled=on;$('submit').disabled=on}
function err(text){const m=$('msg');m.className='msg err';m.innerHTML=ERR;const s=document.createElement('span');s.textContent=text;m.appendChild(s)}
function clearMsg(){const m=$('msg');m.className='';m.textContent='';m.setAttribute('role','alert');setBad(false,false)}
function locked(total){clearInterval(timer);let left=total;lock(true);$('submit').textContent=D.wait
const m=$('msg');m.className='box'
const d=document.createElement('div'),b=document.createElement('b'),bar=document.createElement('div'),i=document.createElement('i')
const parts=D.locked.split('{t}');d.append(parts[0],b,parts[1]||'');bar.className='bar';bar.appendChild(i)
const draw=()=>{b.textContent=mmss(left);i.style.transform='scaleX('+(left/total).toFixed(3)+')'}
draw();m.append(d,bar)
// Announce the initial refusal, not every second of the countdown.
timer=setInterval(()=>{left-=1;if(left<=0){clearInterval(timer);clearMsg();lock(false);$('submit').textContent=D.signin;$('user').focus()}else{m.setAttribute('role','timer');draw()}},1000)}
$('eye').addEventListener('click',()=>{const show=$('pw').type==='password';$('pw').type=show?'text':'password';$('eye').setAttribute('aria-pressed',String(show));$('eye').setAttribute('aria-label',show?D.hide:D.show);$('eye-on').classList.toggle('hide',show);$('eye-off').classList.toggle('hide',!show);$('pw').focus()})
$('form').addEventListener('submit',async(e)=>{e.preventDefault();if(busy)return
const u=$('user').value.trim(),p=$('pw').value
if(u===''||p===''){setBad(u==='',p==='');err(D.empty);(u===''?$('user'):$('pw')).focus();return}
busy=true;clearMsg();lock(true);$('submit').textContent=D.signing
try{const r=await fetch('/__gate/login',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({user:u,password:p,next:C.next})})
let j={};try{j=await r.json()}catch(x){}
if(r.ok&&j.ok){$('form').classList.add('hide');$('done').classList.remove('hide');requestAnimationFrame(()=>$('doneBar').classList.add('go'));setTimeout(()=>location.replace(typeof j.next==='string'?j.next:'/'),700);return}
busy=false;$('pw').value=''
if(r.status===429&&Number.isFinite(j.retryAfter)){locked(j.retryAfter);return}
lock(false);$('submit').textContent=D.signin
if(j.error==='invalid'||j.error==='empty')setBad(true,true)
if(r.status===401&&Number.isFinite(j.triesLeft)){err((j.triesLeft===1?D.wrongOne:D.wrongMany).replace('{n}',String(j.triesLeft)))}else{err(D.failed)}
$('user').focus()}catch(x){busy=false;lock(false);$('submit').textContent=D.signin;err(D.failed)}})
})()`
  return shell({ lang, nonce, title: 'Kybernos', body, script })
}

/** Shown to a signed-in user while DSH is not answering yet. */
export function renderStarting ({ lang, nonce }) {
  const s = STRINGS[lang] ?? STRINGS.en
  const body = `<section class="card">${wordmark}<div class="ok" role="status"><span class="spin big" aria-hidden="true"></span><h1>${escapeHtml(s.startTitle)}</h1><p>${escapeHtml(s.startSub)}</p></div></section>`
  // The refresh header reloads the page whether or not the script runs.
  return shell({ lang, nonce, title: 'Kybernos', body, script: 'setTimeout(()=>location.reload(),3000)', head: '<meta http-equiv="refresh" content="3">' })
}
