// kybernos-vault — what runs inside a page for a learned action (hands-ops-learn.mjs), in Hands' isolated world: the page's own scripts can neither see it nor call it. Text, as it is evaluated.

/** The name of the binding the listener speaks through. It exists in Hands' world only. */
export const BINDING = '__kbLearn'

/** Tells each click and each field the person fills, in the words of the page. What is typed in a password field is never read. */
export const LISTEN = `(() => {
  if (globalThis.__kbOn) return; globalThis.__kbOn = true;
  const say = (o) => { try { globalThis.${BINDING}(JSON.stringify({ ...o, at: Date.now() })) } catch (e) {} };
  const cut = (s, n) => String(s || '').replace(/\\s+/g, ' ').trim().slice(0, n);
  const real = (e) => (e.composedPath && e.composedPath()[0]) || e.target;
  const name = (e) => {
    const by = e.getAttribute && e.getAttribute('aria-labelledby');
    const ref = by ? by.split(/\\s+/).map((i) => { const x = e.getRootNode().getElementById ? e.getRootNode().getElementById(i) : null; return x ? x.innerText : '' }).join(' ') : '';
    const lab = e.labels && e.labels[0] ? Array.from(e.labels[0].childNodes).filter((n) => n !== e && !(n.contains && n.contains(e))).map((n) => n.textContent).join(' ') : '';
    return cut((e.getAttribute && e.getAttribute('aria-label')) || ref || lab || e.placeholder || e.title || e.name || '', 60) };
  addEventListener('click', (ev) => { if (!ev.isTrusted) return; const t = real(ev); if (!t || !t.closest) return;
    const e = t.closest('a,button,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],summary,input[type=submit],input[type=button],label,tr,li') || t;
    if (/^(SELECT|TEXTAREA|OPTION)$/.test(t.tagName) || (t.tagName === 'INPUT' && !/^(submit|button|image)$/.test(t.type))) return;
    const own = cut(e.tagName === 'INPUT' ? e.value : e.innerText, 80);
    say({ k: 'click', label: own.length > 60 ? cut(t.innerText, 60) || own.slice(0, 60) : own || name(e) }) }, true);
  const set = (ev) => { const e = real(ev); if (!e || !/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)) return; if (!ev.isTrusted && e.tagName !== 'SELECT') return;
    if (e.type === 'password') return say({ k: 'set', label: name(e), name: e.name || e.id, secret: true, value: '' });
    if (/^(hidden|file|submit|button)$/.test(e.type)) return;
    const box = /^(checkbox|radio)$/.test(e.type);
    say({ k: 'set', label: name(e), name: cut(e.name || e.id, 80), value: box ? (e.type === 'radio' ? e.value : String(e.checked)) : String(e.value).slice(0, 2000), text: e.tagName === 'SELECT' && e.selectedOptions[0] ? cut(e.selectedOptions[0].text, 80) : undefined }) };
  addEventListener('input', set, true); addEventListener('change', set, true);
  // A form that answers in a new tab would leave from a page nobody watches yet: it answers in this one while a gesture is shown.
  addEventListener('submit', (ev) => { const f = real(ev); if (f && f.tagName === 'FORM' && f.target && !/^_(self|top|parent)$/.test(f.target)) f.target = '_self' }, true);
})()`

const PARSE = `const parse = (html) => { const d = new DOMParser().parseFromString(html, 'text/html'); const t = (e) => (e.textContent || '').replace(/\\s+/g, ' ').trim();
  const pw = !!d.querySelector('input[type=password]'); let best = null, size = 0;
  for (const tb of d.querySelectorAll('table')) { const trs = Array.from(tb.rows); if (trs.length < 2) continue;
    const head = trs.find((r) => r.querySelector('th')) || trs[0]; const names = Array.from(head.cells).map((c, i) => t(c).slice(0, 60) || 'Colonne ' + (i + 1));
    const rows = trs.slice(trs.indexOf(head) + 1).filter((r) => r.cells.length === names.length).slice(0, 500).map((r) => Object.fromEntries(names.map((n, i) => [n, t(r.cells[i]).slice(0, 300)])));
    if (rows.length > 0 && rows.length * names.length > size) { size = rows.length * names.length; best = rows } }
  for (const e of d.querySelectorAll('script,style,noscript,template,nav,header,footer')) e.remove();
  const b = d.body; if (b) for (const e of b.querySelectorAll('p,div,li,tr,h1,h2,h3,h4,br,dt,dd,section,article')) e.append('\\n');
  return { rows: best, text: (b ? b.textContent : '').replace(/[ \\t]+/g, ' ').replace(/\\s*\\n\\s*/g, '\\n').trim().slice(0, 60000), title: d.title, signin: pw } };`
export const READ_HTML = (html) => `(() => { ${PARSE} return parse(${JSON.stringify(html)}) })()`

/** One request from the page, with its session: `{ status, kind, json | rows/text | file }`. A file comes back in base64, at most `max` bytes. */
export const SEND = (r, { credentials = 'include', ms = 20_000, max = 12 * 1024 * 1024 } = {}) => `(async () => { ${PARSE}
  const c = new AbortController(); const timer = setTimeout(() => c.abort(), ${ms}); let sent = false;
  try { sent = true;
    const res = await fetch(${JSON.stringify(r.url)}, { method: ${JSON.stringify(r.method)}, headers: ${JSON.stringify(r.headers)}, ${r.body === undefined ? '' : 'body: ' + JSON.stringify(r.body) + ', '}credentials: ${JSON.stringify(credentials)}, signal: c.signal });
    const type = (res.headers.get('content-type') || '').toLowerCase(), disp = res.headers.get('content-disposition') || '';
    const base = { status: res.status, type, redirected: res.redirected, url: res.url };
    if (/attachment/i.test(disp) || /pdf|zip|spreadsheet|ms-excel|octet-stream|text\\/csv|^image\\//.test(type)) { const b = new Uint8Array(await res.arrayBuffer()); if (b.length > ${max}) return { ...base, error: 'too_large' };
      let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
      const m = /filename\\*?=(?:UTF-8'')?"?([^";]+)/i.exec(disp); return { ...base, kind: 'file', name: m ? m[1] : '', bytes: b.length, data: btoa(s) } }
    const text = (await res.text()).slice(0, 4000000);
    if (/json/.test(type) || /^\\s*[\\[{]/.test(text)) { try { return { ...base, kind: 'json', json: JSON.parse(text) } } catch (e) {} }
    return /html/.test(type) ? { ...base, kind: 'html', ...parse(text) } : { ...base, kind: 'text', text: text.slice(0, 60000) };
  } catch (e) { return { error: e && e.name === 'AbortError' ? 'timeout' : 'network', sent } } finally { clearTimeout(timer) } })()`

/** What the site puts in its pages for the next request (a form's token), by field name. `known`: `{ id, name }`. */
export const TICKETS = (known) => `(() => { const out = {}; const all = Array.from(document.querySelectorAll('input[type=hidden][name],meta[name][content]'));
  const meta = all.find((e) => e.tagName === 'META' && /csrf|xsrf/i.test(e.name)); const ck = /(?:^|;\\s*)(?:XSRF-TOKEN|csrftoken|_csrf)=([^;]+)/i.exec(document.cookie);
  for (const k of ${JSON.stringify(known)}) { const e = all.find((x) => x.name === k.name) || (/csrf|xsrf|authenticity|verification/i.test(k.name) ? meta : null); if (e) out[k.id] = e.tagName === 'META' ? e.content : e.value; else if (/csrf|xsrf/i.test(k.name) && ck) out[k.id] = decodeURIComponent(ck[1]) } return out })()`
export const SIGNIN_SHOWN = `(() => Array.from(document.querySelectorAll('input[type=password]')).some((e) => e.getClientRects().length > 0))()`
/** The links of a home page that lead to its terms, and to an API it offers. */
export const LINKS = `(() => { const l = Array.from(document.querySelectorAll('a[href]')).map((a) => ({ t: (a.innerText || a.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80), u: a.href })).filter((a) => /^https?:/.test(a.u));
  const terms = l.filter((a) => /conditions|\\bCGU\\b|\\bCGV\\b|terms|mentions l/i.test(a.t) || /\\/(cgu|cgv|terms|tos|conditions)/i.test(a.u)).sort((a, b) => (/utilisation|CGU|terms|use/i.test(b.t) ? 1 : 0) - (/utilisation|CGU|terms|use/i.test(a.t) ? 1 : 0));
  const api = l.find((a) => /^(api|developers?|d[ée]veloppeurs?|api (docs|documentation|reference)|documentation api)$/i.test(a.t) || /\\/\\/(developers?|api-docs)\\./i.test(a.u));
  return { title: document.title.slice(0, 80), site: (document.querySelector('meta[property="og:site_name"]') || {}).content || '', terms: terms.slice(0, 2).map((a) => a.u), api: api ? api.u : null } })()`
