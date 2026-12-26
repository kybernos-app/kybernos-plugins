function docIdentity(kind, value, options, h) {
  const person = kind === 'Avatar', size = person ? (options.record ? 64 : options.compact ? 36 : 44) : (options.inline ? 22 : options.record ? 36 : options.compact ? 25 : 32);
  const style = `display:inline-grid;place-items:center;vertical-align:middle;flex:none;width:${size}px;height:${size}px;object-fit:cover;border-radius:${person?'50%':'27%'};margin-right:8px;background:var(--tint);color:var(--tink);font-size:12px`;
  if (person && typeof options.photo === 'string' && options.photo.length <= 350000 && /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(options.photo)) return `<img class="personPhoto" alt="" style="${style}" src="${options.photo}">`;
  const initials = String(value ?? '').trim().split(/\s+/).slice(0,2).map(word => Array.from(word)[0]).join('').toUpperCase();
  const path = options.path;
  const icon = !person && typeof path === 'string' && path.length <= 1024 && /^M[MLHVZCQSTA0-9., +\-]+$/i.test(path);
  return `<span aria-hidden="true" style="${style}">${icon ? `<svg class="orgMark" width="85%" height="85%" viewBox="0 0 32 32" fill="currentColor"><path d="${path}"/></svg>` : h(initials || '?')}</span>`;
}

// Presentation only. Callers supply values, never markup or a path into another record.
function docDisplay(kind, value, options = {}) {
  const missing = '—';
  const number = x => typeof x === 'number' || (typeof x === 'string' && x.trim()) ? Number(x) : NaN;
  const v = number(value);
  switch (kind) {
    case 'Avatar':
    case 'Logo': return docIdentity(kind, value, options, h);
    case 'Temperature': {
      const tone = {hot:'red',warm:'orange',cold:'blue'};
      return value && Object.hasOwn(tone, options.level) ? `<span class="bd ${tone[options.level]}">${h(value)}</span>` : h(value || missing);
    }
    case 'Progress':
      if (!Number.isFinite(v) || v < 0 || v > 100) return missing;
      return `<span class="pc" aria-hidden="true"><i style="width:${v}%"></i></span><small>${v}%</small>`;
    case 'Sparkline': {
      if (!Array.isArray(value) || value.length < 2 || value.length > 256) return missing;
      const a = Array.from(value, number);
      if (!a.every(Number.isFinite)) return missing;
      const min = Math.min(...a), range = Math.max(...a) - min;
      if (!Number.isFinite(range)) return missing;
      const points = a.map((n,i) => `${(2+54*i/(a.length-1)).toFixed(2)},${range ? (27-22*((n-min)/range)).toFixed(2) : 16}`).join(' ');
      return `<svg role="img" aria-label="${h(a.join(', '))}" width="${options.compact ? 32 : 52}" height="25" viewBox="0 0 60 32"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
    }
    case 'Trend': {
      const delta = Number((v - number(options.previous)).toFixed(2));
      if (!Number.isFinite(delta)) return missing;
      return `<span style="color:var(--${delta>0?'green':delta<0?'red':'ink3'})">${delta>0?'↗ +':delta<0?'↘ −':'→ '}${Math.abs(delta)}</span>`;
    }
    default: return h(value);
  }
}

// Only trusted screen definitions can register a formatter. No stored expressions.
function displayedCell(d, r, f) {
  if (f.secret) return null;
  const own = PARTS.show?.(d, r, f);
  if (own != null) return own;
  if (f.n === d.status) return null;
  if (f.t === 'Percent') return docDisplay('Progress', r[f.n]);
  const display = d.displays?.[f.n];
  if (typeof display !== 'function' || !Object.hasOwn(d.displays, f.n)) return null;
  const spec = display(r[f.n], r);
  return spec ? docDisplay(spec.kind, spec.value, spec) : null;
}
