/* kybernos-db screens: the articles of Knowledge. The text is Markdown, the way Kaby writes it: an article opens as it reads, and « Write » shows the text behind it.
   Everything typed is escaped before a single tag is made, and a link only goes to the web, to a mail address or to a place in the page. */
const md = (() => {
  const inline = s => {
    const kept = [], keep = x => `\u0001${kept.push(x) - 1}\u0001`;
    return h(s.replace(/\u0001/g, '')).replace(/`([^`]+)`/g, (_, c) => keep(`<code>${c}</code>`))
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => /^(https?:\/\/|mailto:)/i.test(u) ? keep(`<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`) : m)
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>').replace(/(^|[\s(])_([^_\s][^_]*)_(?=$|[\s).,;:!?])/g, '$1<i>$2</i>').replace(/\u0001(\d+)\u0001/g, (_, i) => kept[+i]);
  };
  const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()));
  return text => {
    const L = String(text || '').replace(/\r/g, '').split('\n'), out = []; let i = 0;
    const take = (re, fn) => { const l = []; while (i < L.length && re.test(L[i])) l.push(fn(L[i++])); return l; };
    while (i < L.length) {
      const l = L[i]; let m;
      if (!l.trim()) i++;
      else if (/^\s*```/.test(l)) { i++; const c = []; while (i < L.length && !/^\s*```/.test(L[i])) c.push(L[i++]); i++; out.push(`<pre><code>${h(c.join('\n'))}</code></pre>`); }
      else if ((m = /^(#{1,6})\s+(.*)/.exec(l))) { const n = Math.min(6, m[1].length + 2); out.push(`<h${n}>${inline(m[2])}</h${n}>`); i++; }
      else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; }
      else if (/^\s*[-*+]\s+/.test(l)) out.push(`<ul>${take(/^\s*[-*+]\s+/, x => `<li>${inline(x.replace(/^\s*[-*+]\s+/, ''))}</li>`).join('')}</ul>`);
      else if ((m = /^\s*(\d+)[.)]\s+/.exec(l))) out.push(`<ol start="${+m[1]}">${take(/^\s*\d+[.)]\s+/, x => `<li>${inline(x.replace(/^\s*\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`);
      else if (/^\s*>/.test(l)) out.push(`<blockquote>${take(/^\s*>/, x => inline(x.replace(/^\s*>\s?/, ''))).join('<br>')}</blockquote>`);
      else if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(L[i + 1] || '')) { const a = cells(l); i += 2; out.push(`<div class="tw"><table class="tb"><thead><tr>${a.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${take(/^\s*\|.*\|\s*$/, x => `<tr>${cells(x).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); }
      else { const p = [l]; i++; while (i < L.length && L[i].trim() && !/^\s*(#{1,6}\s|```|[-*+]\s|\d+[.)]\s|>|\|)/.test(L[i])) p.push(L[i++]); out.push(`<p>${p.map(inline).join('<br>')}</p>`); }
    }
    return out.join('');
  };
})();
let WRITE = '';
PARTS.field['knowledge_article.body'] = (d, f, r) => {
  const text = r[f.n] || '', write = WRITE === r.name || r.name === '*' || !text.trim();
  return `<div class="fd wide art" data-fd="${f.n}"><div class="ah2"><label ${write ? `for="f_${f.n}"` : ''}>${h(f.l)}</label><span class="sp"></span>${r.name === '*' || !text.trim() ? '' : `<span class="seg txt" role="group" aria-label="${h(f.l)}"><button data-a="article:" aria-pressed="${!write}">${T('Read')}</button><button data-a="article:1" aria-pressed="${write}">${T('Write')}</button></span>`}</div>
  ${write ? `<textarea id="f_${f.n}" data-e="${f.n}" data-k="e${f.n}" class="in" placeholder="${T('Write the article here. A heading starts with #, a list with a dash.')}">${h(text)}</textarea>` : `<div class="md">${md(text)}</div>`}</div>`;
};
A.article = w => { WRITE = w ? S.name : ''; draw(); if (w) $('.art textarea')?.focus({ preventScroll: true }); };
