    // ── Shared module frame — generated from kybernos-db/screens/app.js; do not edit here.
    function kabySideRows(rows, launcher) {
      const out = rows.map(x => x.html);
      if (!launcher) return out;
      const home = rows.findIndex(x => x.home);
      if (home < 0) out.unshift(launcher); else out.splice(home + 1, 0, launcher);
      return out;
    }
    function moduleFrameSide(el, { top, rows, launcher, footer }) {
      return [top, el('nav', { key: 'navigation' }, ...kabySideRows(rows, launcher)), footer];
    }
    function moduleFrameHeader(el, { record, menu, leading, icon, crumb, title, count, titleTools, status, extra, actions }) {
      const mark = icon ? el('i', { className: 'hi' }, icon) : null;
      const label = el('span', null, title);
      const badge = count == null || count === '' ? null : el('small', { className: 'ct0' }, count);
      return el('header', { className: record ? 'hd fm' : 'hd' }, menu, leading,
        el('h1', icon ? { className: 'w' } : null, mark, crumb, label, badge, titleTools),
        status, el('span', { className: 'sp' }), extra, actions);
    }
