// Built by packages/kybernos-adaptive-ui/build.mjs from its src/team.jsx and what that imports. Do not edit.
// src/html.js
var esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
var dash = (k) => k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
var name = (k) => k === "className" ? "class" : /^(stroke|vector|fill)[A-Z]/.test(k) ? dash(k) : k;
var Html = class {
  constructor(text2) {
    this.text = text2;
  }
};
var flat = (v) => Array.isArray(v) ? v.map(flat).join("") : v instanceof Html ? v.text : v === null || v === void 0 || typeof v === "boolean" ? "" : esc(v);
var VOID = ["img", "input"];
var Fragment = /* @__PURE__ */ Symbol("fragment");
function createElement(type, props, ...children) {
  const { children: inside = children, key, ...rest } = props ?? {};
  if (typeof type === "function") return type({ ...rest, children: inside });
  if (type === Fragment) return new Html(flat(inside));
  const attributes = Object.entries(rest).filter(([, v]) => v !== void 0 && v !== null && v !== false).map(([k, v]) => ` ${name(k)}="${esc(k === "style" ? Object.entries(v).map(([p, x]) => `${dash(p)}:${typeof x === "number" ? x + "px" : x}`).join(";") : v)}"`).join("");
  return new Html(`<${type}${attributes}>` + (VOID.includes(type) ? "" : `${flat(inside)}</${type}>`));
}
var toText = (node) => flat(node);
var html_default = { createElement, Fragment };

// src/trade.js
var BUCKETS = ["bar", "line", "table"];
var list = (v) => Array.isArray(v) ? v : [];
var hidden = (f) => f.type === "attachment" || f.type === "relation" || ["sensitive", "secret"].includes(f.protection);
var parts = (view) => [...view.metrics ?? [], view.chart, view.list].filter(Boolean);
var SIZES = ["small", "medium", "large"];
var DAYS = ["older_than", "within_last", "within_next"];
var MOST = 8;
var EVERY = { day: 7, week: 8, month: 6 };
var findDb = (state, want, base) => list(state?.dbs).find((d) => d && typeof d.id === "string" && (base ? d.id === base : d.template === want || list(d.templates).includes(want)));
var objectsOf = (view, db) => [...new Set(parts(view).map((p) => p.object))].filter((k) => list(db?.objects).some((o) => o.key === k));
var dayOf = (v) => /^\d{4}-\d{2}-\d{2}/.test(v ?? "") ? Date.parse(String(v).slice(0, 10)) / 864e5 : NaN;
var test = (values, c, today) => {
  const v = values[c.field];
  if (DAYS.includes(c.op)) {
    const age = dayOf(today) - dayOf(v);
    if (!Number.isFinite(age)) return false;
    return c.op === "older_than" ? age > c.value : c.op === "within_last" ? age >= 0 && age <= c.value : age <= 0 && -age <= c.value;
  }
  if (c.op === "in") return c.value.includes(v);
  if (c.op === "not_in") return !c.value.includes(v);
  const limit = c.than === void 0 ? c.value : values[c.than];
  if (typeof v !== "number" || typeof limit !== "number") return false;
  return c.op === "lte" ? v <= limit : v >= limit;
};
var DAY = 864e5;
var iso = (t) => new Date(t).toISOString().slice(0, 10);
var names = (t, o) => new Date(t).toLocaleDateString("fr-FR", { ...o, timeZone: "UTC" });
var startOf = (every, t) => {
  const d = new Date(t);
  return every === "day" ? t : every === "week" ? t - (d.getUTCDay() + 6) % 7 * DAY : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};
var back = (every, t, n) => every === "month" ? Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() - n, 1) : t - n * DAY * (every === "week" ? 7 : 1);
function overTime(every, rows, valueOf, today) {
  const now = Date.parse(today + "T00:00:00Z");
  const count = EVERY[every];
  const starts = Array.from({ length: count }, (_, i) => back(every, startOf(every, now), count - 1 - i));
  const first = back(every, starts[0], count);
  const points = starts.map((t) => ({
    label: every === "day" ? names(t, { weekday: "narrow" }) : every === "week" ? names(t, { day: "numeric", month: "numeric" }) : names(t, { month: "short" }),
    name: every === "month" ? names(t, { month: "long", year: "numeric" }) : (every === "week" ? "semaine du " : "") + names(t, { day: "numeric", month: "long" }),
    value: 0
  }));
  const from = startOf("month", now);
  const month = { first: iso(from), today: new Date(now).getUTCDate(), values: Array(Math.round((back("month", from, -1) - from) / DAY)).fill(0) };
  let before = 0;
  let none = 0;
  for (const r of rows) {
    const t = Date.parse(valueOf.day(r) + "T00:00:00Z");
    if (Number.isNaN(t)) {
      none++;
      continue;
    }
    if (t > now) continue;
    const at = starts.indexOf(startOf(every, t));
    const amount = valueOf.amount(r);
    if (at >= 0) points[at].value += amount;
    else if (t >= first && t < starts[0]) before += amount;
    if (t >= from) month.values[Math.round((t - from) / DAY)] += amount;
  }
  return { points, before, none, ...every === "day" && { month } };
}
function comingOf(columns, fields, rows, limit, today) {
  const when = columns.find((c) => fields.get(c).type === "date");
  if (!when || !Number.isFinite(dayOf(today))) return {};
  const ahead = rows.filter((r) => dayOf(r[when]) >= dayOf(today)).sort((a, b) => dayOf(a[when]) - dayOf(b[when]));
  return { coming: { rows: ahead.slice(0, limit), total: ahead.length } };
}
function compute(view, state, records) {
  const db = findDb(state, view.db, view.base);
  if (!db) return { status: "missing" };
  const tables = /* @__PURE__ */ new Map();
  for (const key of objectsOf(view, db)) {
    const object = db.objects.find((o) => o.key === key);
    const rows = list(records[key]?.records).filter((r) => r && !r.deleted && r.values);
    tables.set(key, { rows, fields: new Map(list(object.fields).filter((f) => !hidden(f)).map((f) => [f.key, f])) });
  }
  if (!tables.size) return { status: "missing" };
  const all = [...tables.values()].flatMap((t) => t.rows);
  const ids = new Map(all.map((r) => [r.values, r.id]));
  if (!all.length) return { status: "empty" };
  let broken = 0;
  const part = (p, needed, make) => {
    if (!p) return null;
    const t = tables.get(p.object);
    const keys = [...needed, ...list(p.where).flatMap((c) => [c.field, c.than])].filter(Boolean);
    if (!t || !keys.every((k) => t.fields.has(k))) {
      broken++;
      return null;
    }
    return make(t.rows.filter((r) => list(p.where).every((c) => test(r.values, c, state.today))).map((r) => r.values), t.fields);
  };
  const amount = (r, sum2) => !sum2 ? 1 : typeof r[sum2] === "number" ? r[sum2] : 0;
  const metrics = list(view.metrics).map(
    (m) => part(m, [m.sum], (rows, fields) => ({
      label: m.label,
      value: m.sum ? rows.reduce((n, r) => n + amount(r, m.sum), 0) : rows.length,
      field: m.sum ? fields.get(m.sum) : null
    }))
  ).filter(Boolean);
  const chart = part(view.chart, [view.chart?.by, view.chart?.sum], (rows, fields) => {
    const by = fields.get(view.chart.by);
    const { sum: sum2, every, better } = view.chart;
    if (every) {
      if (by.type !== "date" || !Number.isFinite(dayOf(state.today))) {
        broken++;
        return null;
      }
      const time = overTime(every, rows, { day: (r) => String(r[by.key] ?? "").slice(0, 10), amount: (r) => amount(r, sum2) }, state.today);
      return { title: view.chart.title, label: by.label, show: view.chart.show, every, ...better && { better }, ...time, field: sum2 ? fields.get(sum2) : null };
    }
    const free = by.type === "text";
    const options = new Map(list(by.options).map((o) => [o.key, { label: o.label, value: 0 }]));
    let none = 0;
    for (const r of rows) {
      const key = r[by.key];
      if (free && typeof key === "string" && key.trim() && !options.has(key)) options.set(key, { label: key, value: 0 });
      const bucket = options.get(key);
      if (bucket) bucket.value += amount(r, sum2);
      else none++;
    }
    let points = [...options.values()];
    if (free) {
      points.sort((a, b) => b.value - a.value);
      const rest = points.slice(MOST);
      points = points.slice(0, MOST);
      if (rest.length) points.push({ label: "Autres", value: rest.reduce((n, p) => n + p.value, 0) });
    }
    return { title: view.chart.title, label: by.label, show: view.chart.show, points, none, field: sum2 ? fields.get(sum2) : null };
  });
  const table = part(view.list, [...list(view.list?.columns), view.list?.sort], (rows, fields) => {
    const { columns, sort, limit, title, steps, buttons } = view.list;
    const sorted = !sort ? rows : [...rows].sort((a, b) => {
      const x = a[sort] ?? null;
      const y = b[sort] ?? null;
      if (x === null || y === null) return (x === null) - (y === null);
      return x < y ? -1 : x > y ? 1 : 0;
    });
    const by = steps && columns.map((c) => fields.get(c)).find((c) => c.type === "choice");
    const asked = by ? steps.filter((k) => list(by.options).some((o) => o.key === k)) : [];
    return { title, ...sort && { sort }, ...steps && { steps }, ...buttons && asked.length > 1 && { moves: { db: db.id, object: view.list.object, by, steps: asked } }, ids: sorted.slice(0, limit).map((r) => ids.get(r)), columns: columns.map((c) => fields.get(c)), rows: sorted.slice(0, limit), total: rows.length, ...comingOf(columns, fields, rows, limit, state.today) };
  });
  const untouched = (by) => all.filter((r) => r.created?.by === by && (r.modified?.by ?? by) === by).length;
  return {
    status: "ready",
    today: state.today,
    metrics,
    chart,
    list: table,
    broken,
    rows: all.length,
    samples: untouched("template"),
    unknown: untouched("migration"),
    partial: [...tables.keys()].some((k) => records[k].truncated === true)
  };
}
function nextStep(moves, row) {
  const at = moves ? moves.steps.indexOf(row?.[moves.by.key]) : -1;
  if (at < 0 || at === moves.steps.length - 1) return null;
  const to = moves.steps[at + 1];
  return { from: moves.steps[at], to, label: list(moves.by.options).find((o) => o.key === to)?.label ?? to };
}
function shown(field, value, locale3) {
  if (value === void 0 || value === null || value === "") return "\u2013";
  if (field?.type === "choice") return list(field.options).find((o) => o.key === value)?.label ?? String(value);
  if (field?.type === "multichoice") return list(value).map((k) => list(field.options).find((o) => o.key === k)?.label ?? k).join(", ");
  if (field?.type === "checkbox") return value ? "\u2713" : "\u2013";
  if (field?.type === "date") return String(value).slice(0, 10).split("-").reverse().join("/");
  if (field?.type === "money") return value.toLocaleString(locale3, { style: "currency", currency: field.currency || "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return typeof value === "number" ? value.toLocaleString(locale3, { maximumFractionDigits: 2 }) : String(value);
}

// src/app.js
var KINDS = ["home", "board", "gallery", "form"];
var COLUMN = 40;
var SHELF = 120;
var list2 = (v) => Array.isArray(v) ? v : [];
var tablesOf = (page) => [...new Set(page.kind === "home" ? page.widgets.flatMap((w) => [...list2(w.view.metrics), w.view.chart, w.view.list].filter(Boolean).map((p) => p.object)) : [page.object, page.items?.object].filter(Boolean))];
var rowsOf = (records, object) => list2(records[object]?.records).filter((r) => r && !r.deleted && r.values);
var fileHere = (db, q) => "/kybernos-db/file?" + new URLSearchParams({ db, ...q });
var picturesOf = (db, object, row, field, fileUrl = fileHere) => list2(field && row.values[field]).filter((f) => /^image\/(png|jpeg|webp|gif|avif)$/.test(f?.type)).slice(0, 3).map((f) => ({ name: String(f.name ?? ""), url: fileUrl(db.id, { object, id: row.id, field, hash: f.hash }) }));
function readPage(page, base, state, records, fileUrl) {
  const db = findDb(state, void 0, base);
  if (!db) return { status: "missing", what: "" };
  if (page.kind === "home") return { status: "ready", widgets: page.widgets.map((w) => compute({ ...w.view, base }, state, records)) };
  const table = (p, keys) => {
    const object2 = list2(db.objects).find((o) => o.key === p.object);
    const fields2 = keys.map((k) => p[k] && list2(object2?.fields).find((f) => f.key === p[k]));
    const gone = !object2 || keys.some((k, i) => p[k] && !fields2[i]);
    return gone ? null : { label: object2.label, fields: Object.fromEntries(keys.map((k, i) => [k, fields2[i] || null])) };
  };
  const t = table(page, ["title", "by", "amount", "picture", "note"]);
  if (!t) return { status: "missing", what: page.object };
  const cards = (p, fields2) => rowsOf(records, p.object).map((r) => ({
    id: r.id,
    row: r.values,
    title: r.values[p.title],
    note: p.note && r.values[p.note],
    amount: typeof r.values[p.amount] === "number" ? r.values[p.amount] : null,
    pictures: picturesOf(db, p.object, r, p.picture, fileUrl),
    fields: fields2
  }));
  const total = (rows) => rows.reduce((n, r) => n + (r.amount ?? 0), 0);
  if (page.kind === "board") {
    const moves = { db: db.id, object: page.object, by: t.fields.by, steps: page.steps };
    const all = cards(page, t.fields).reverse();
    const steps = page.steps.map((k) => {
      const rows = all.filter((r) => r.row[page.by] === k);
      return { key: k, label: list2(t.fields.by.options).find((o) => o.key === k)?.label ?? k, count: rows.length, total: total(rows), rows: rows.slice(0, COLUMN).map((r) => ({ ...r, next: nextStep(moves, r.row) })) };
    });
    return { status: "ready", table: t, moves, steps, count: steps.reduce((n, s) => n + s.count, 0), total: steps.reduce((n, s) => n + s.total, 0) };
  }
  if (page.kind === "gallery") {
    const rows = cards(page, t.fields);
    return { status: "ready", table: t, rows: rows.slice(0, SHELF), count: rows.length };
  }
  const object = db.objects.find((o) => o.key === page.object);
  const fields = page.fields.map((k) => object.fields.find((f) => f.key === k));
  const items = page.items && table(page.items, ["title", "amount", "picture"]);
  if (fields.some((f) => !f) || page.items && !items) return { status: "missing", what: page.object };
  return {
    status: "ready",
    table: t,
    fields,
    items: items ? cards(page.items, items.fields).filter((r) => r.title).slice(0, 60) : null,
    received: rowsOf(records, page.object).length
  };
}

// src/face.css
var face_default = '/* A widget arranges itself by its own size, not by the one of the window: container queries on the card. Same rules on every screen that draws with a page. */\n.kf-stage { --kf-card: var(--paper); --kf-track: color-mix(in srgb, var(--ink) 9%, var(--kf-card)); --kf-chip: color-mix(in srgb, var(--ink) 5%, var(--kf-card)); --kf-soft: color-mix(in srgb, var(--ink) 68%, var(--kf-card)); --kf-c1: var(--blue); --kf-c2: #f47230; --kf-c3: #00b894; --kf-c4: #f2a600; --kf-good: #17692f; --kf-bad: #a32a1c; display: flex; flex-direction: column; align-items: center; margin-top: 12px; padding: 18px 16px 10px; border-radius: 18px; background: color-mix(in srgb, var(--ink) 7%, var(--paper)); }\nbody[data-ds-dark-theme] .kf-stage { --kf-card: color-mix(in srgb, var(--ink) 9%, var(--paper)); --kf-c2: #e76624; --kf-c3: #00a888; --kf-c4: #d28e05; --kf-good: #5fd68a; --kf-bad: #ff9d8f; background: color-mix(in srgb, #000 45%, var(--paper)); }\n/* Alone on a screen of the Mac: the colours follow the Mac, the surface of the panel when there is one. */\n.kf-stage.kf-bare { --paper: var(--dsw-alias-bg-layer-2, #fff); --ink: var(--dsw-alias-label-primary, #182130); --blue: #257de0; margin: 0; padding: 0; background: none; border-radius: 0; }\n.kf-bare .kf[data-size="small"] { width: 100%; max-width: 170px; }\n.kf-bare .kf { max-width: 364px; box-shadow: none; }\n@media (prefers-color-scheme: dark) { .kf-stage.kf-bare { --paper: var(--dsw-alias-bg-layer-2, #2c2c2e); --ink: var(--dsw-alias-label-primary, #f5f5f7); --kf-card: var(--paper); --blue: #338ced; --kf-c2: #e76624; --kf-c3: #00a888; --kf-c4: #d28e05; --kf-good: #5fd68a; --kf-bad: #ff9d8f; } }\n.kf-mark { margin-top: 7px; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--kf-soft); }\n.kf { container-type: size; box-sizing: border-box; width: 100%; height: 382px; border-radius: 26px; background: var(--kf-card); color: var(--ink); box-shadow: 0 1px 2px rgb(0 0 0 / .05), 0 10px 28px rgb(20 20 40 / .08); font-variant-numeric: tabular-nums; line-height: 1.2; overflow: hidden; text-align: start; overflow-wrap: normal; }\n.kf[data-size="small"] { width: 170px; height: 170px; }\n.kf[data-size="medium"] { max-width: 364px; height: 170px; }\n.kf * { box-sizing: border-box; }\n.kf-in { height: 100%; padding: 16px 17px 13px; display: flex; flex-direction: column; gap: clamp(6px, 3.4cqh, 13px); }\n.kf-h, .kf-f { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: none; white-space: nowrap; }\n.kf-h b { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; }\n.kf-h b:nth-child(2) { font-size: 17px; flex: none; }\n.kf-f { font-size: 10.5px; color: var(--kf-soft); margin-top: auto; gap: 10px; }\n.kf-f { min-height: 13px; }\n.kf-go { flex: none; margin: -6px -4px -4px 0; padding: 7px 13px; border-radius: 99px; background: var(--ink); color: var(--kf-card); font-size: 12px; font-weight: 600; line-height: 1; text-decoration: none; }\n.kf-stage[data-open] { cursor: pointer; }\n.kf .kf-do { flex: none; min-height: 32px; margin: 0; padding: 4px 12px; border: 0; border-radius: 99px; background: var(--ink); color: var(--kf-card); font: inherit; font-size: 12px; font-weight: 600; line-height: 1; white-space: nowrap; cursor: pointer; }\n.kf .kf-do:disabled { opacity: .5; }\n.kf-f .kf-do { margin: -10px -4px -4px 0; }\n.kf-go:focus-visible, .kf .kf-do:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }\n.kf-f span { overflow: hidden; text-overflow: ellipsis; }\n.kf-n { font-size: clamp(22px, 16.5cqmin, 58px); font-weight: 700; letter-spacing: -.035em; line-height: 1.05; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }\n.kf-n[data-long] { font-size: clamp(17px, 11cqmin, 40px); }\n.kf-p { font-size: 11.5px; font-weight: 600; line-height: 1; padding: 5px 8px; border-radius: 99px; white-space: nowrap; flex: none; background: var(--kf-chip); color: var(--ink); }\n.kf-p[data-good="true"] { color: var(--kf-good); background: color-mix(in srgb, var(--kf-good) 12%, var(--kf-card)); }\n.kf-p[data-good="false"] { color: var(--kf-bad); background: color-mix(in srgb, var(--kf-bad) 12%, var(--kf-card)); }\n.kf-s { font-size: 11.5px; color: var(--kf-soft); }\n.kf-ink { color: var(--ink); }\n.kf-t { font-size: 13.5px; font-weight: 600; }\n.kf-b { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; gap: inherit; }\n.kf-r { display: flex; align-items: center; gap: 10px; min-width: 0; }\n.kf-k { display: flex; flex-direction: column; gap: 2px; min-width: 0; }\n.kf-k > *, .kf-r > .kf-s, .kf-r > .kf-t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }\n.kf-g { flex: 1; min-width: 0; }\n.kf-both { justify-content: space-between; }\n.kf-r > .kf-t:last-child { flex: none; max-width: 60%; }\n.kf .kf-wide, .kf .kf-tall, .kf .kf-large, .kf .kf-more { display: none; }\n.kf-row > .kf-plot, .kf-row > .kf-cal { align-self: stretch; }\n/* Rows that do not fit go to a second column, which is cut: a row is there whole or not at all. */\n.kf-fit { flex: 1; min-height: 0; display: flex; flex-flow: column wrap; justify-content: space-between; overflow: hidden; gap: clamp(8px, 3.6cqh, 14px) 40px; padding-bottom: 2px; }\n.kf-fit > * { width: 100%; flex: none; }\n.kf-fit[data-few] { justify-content: flex-start; gap: clamp(8px, 5cqh, 20px) 40px; }\n.kf-seg { display: flex; gap: 2px; height: clamp(18px, 11cqh, 30px); border-radius: 8px; overflow: hidden; flex: none; }\n.kf-seg i, .kf-bar, .kf-bar i { display: block; }\n.kf-bar { height: 5px; border-radius: 5px; background: var(--kf-track); }\n.kf-bar i { height: 5px; border-radius: 5px; background: var(--kf-c1); }\n.kf-dot { width: 7px; height: 7px; border-radius: 9px; flex: none; }\n.kf-a { width: 34px; height: 34px; border-radius: 12px; color: #fff; font-size: 12px; font-weight: 600; display: flex; align-items: center; justify-content: center; flex: none; background: #257de0; }\n.kf-a[data-t="1"] { background: #6a4ce2; } .kf-a[data-t="2"] { background: #0b7a64; } .kf-a[data-t="3"] { background: #a8327d; }\n.kf-pile { gap: 0; }\n.kf-pile .kf-a { width: 38px; height: 38px; border: 2px solid var(--kf-card); margin-left: -9px; }\n.kf-pile .kf-a:first-child { margin-left: 0; }\n.kf-pile .kf-s { margin-left: 6px; }\n.kf-q { width: 34px; height: 34px; border-radius: 99px; display: flex; align-items: center; justify-content: center; flex: none; background: var(--kf-chip); color: var(--kf-soft); font-size: 13px; font-weight: 600; }\n.kf-q svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }\n.kf-q[data-s="done"], .kf-q[data-s="now"] { background: var(--ink); color: var(--kf-card); }\n.kf-walk { flex-direction: row; align-items: center; gap: 6px; }\n.kf-walk .kf-k { align-items: center; gap: 5px; flex: 0 1 auto; text-align: center; }\n.kf-link { flex: 1 1 14px; height: 4px; min-width: 8px; border-radius: 4px; margin-bottom: 19px; background: var(--kf-track); }\n.kf-link[data-on] { background: var(--ink); }\n.kf-down .kf-link { width: 4px; flex: 1 1 8px; max-height: 44px; height: auto; margin: 0 0 0 15px; }\n.kf-down .kf-r { padding: 4px 0; flex: none; }\n.kf-tick { flex: 1; height: 5px; border-radius: 5px; background: var(--kf-track); }\n.kf-tick[data-on] { background: var(--ink); }\n.kf-day { background: var(--kf-chip); border-radius: 15px; width: 52px; height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; flex: none; }\n.kf-day b { font-size: 23px; line-height: 1.1; }\n.kf-post { width: 4px; height: 34px; border-radius: 4px; flex: none; background: var(--kf-track); }\n.kf-post[data-on] { background: var(--kf-c1); }\n.kf-cal { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 4px; flex: 1; min-height: 0; }\n.kf-cal i { border-radius: 7px; display: flex; align-items: center; justify-content: center; font-style: normal; font-size: 0; background: var(--kf-track); }\n.kf-cal i[data-l=""] { background: none; } .kf-cal i[data-l="-"] { background: var(--kf-chip); color: var(--kf-soft); }\n.kf-cal i[data-l="1"] { background: color-mix(in srgb, var(--kf-c1) 26%, var(--kf-card)); } .kf-cal i[data-l="2"] { background: color-mix(in srgb, var(--kf-c1) 50%, var(--kf-card)); } .kf-cal i[data-l="3"] { background: var(--kf-c1); color: #fff; }\n.kf-tiles { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; flex: 1; min-height: 0; }\n.kf-tiles > div { justify-content: center; }\n.kf-tiles > div:nth-child(n+3) { display: none; }\n.kf-tiles .kf-n { font-size: clamp(18px, 9.5cqmin, 34px); }\n.kf-tiles .kf-n[data-mid], .kf-tiles .kf-n[data-long] { font-size: 22px; }\n.kf-line { border-top: 1px solid var(--kf-track); padding-top: 11px; }\n.kf-ring { position: relative; flex: none; height: min(100%, 100cqw - 60px); aspect-ratio: 1; align-self: center; }\n.kf-ring svg { width: 100%; height: 100%; display: block; }\n.kf-ring .kf-n { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }\n.kf-plot { position: relative; flex: 1; min-height: 0; min-width: 0; }\n.kf-plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }\n.kf-top { position: absolute; width: 12px; height: 12px; margin: -6px; border-radius: 9px; background: var(--kf-c1); border: 2.5px solid var(--kf-card); }\n.kf-tip { position: absolute; transform: translate(-50%, -36px); background: var(--ink); color: var(--kf-card); font-size: 12px; font-weight: 600; line-height: 1; padding: 6px 10px; border-radius: 9px; white-space: nowrap; }\n.kf-tip[data-end="1"] { transform: translate(-88%, -36px); } .kf-tip[data-end="0"] { transform: translate(-12%, -36px); }\n.kf-stats { justify-content: center; gap: clamp(8px, 4.4cqh, 18px); flex: 1; }\n@container (max-width: 279px) { .kf .kf-not-narrow { display: none; } }\n@container (min-width: 280px) {\n  .kf .kf-wide, .kf .kf-more { display: flex; } .kf .kf-narrow { display: none; }\n  .kf-row { flex-direction: row; align-items: center; gap: 18px; }\n  .kf-tiles { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .kf-tiles > div:nth-child(n+3) { display: flex; }\n}\n@container (min-height: 280px) {\n  .kf .kf-tall, .kf .kf-more { display: flex; } .kf .kf-short { display: none; }\n  .kf-h b:first-child { font-size: 14px; }\n  .kf-tiles > div { display: flex !important; background: var(--kf-chip); border-radius: 16px; padding: 12px 14px; }\n  .kf-tiles[data-n="3"] > div:last-child { grid-column: 1 / -1; }\n}\n@container (min-width: 280px) and (min-height: 280px) {\n  .kf .kf-large { display: flex; }\n  .kf-row { flex-direction: column; align-items: stretch; gap: 13px; }\n  .kf-plot { margin-top: 26px; }\n  .kf-cal i { font-size: 12px; font-weight: 600; }\n  .kf-ring { height: auto; flex: 1; min-height: 0; }\n  .kf-row > .kf-cap { flex: none; text-align: center; align-items: center; }\n}\n@container (max-width: 279px) and (min-height: 280px) { .kf-row { justify-content: center; } .kf .kf-narrow.kf-tall, .kf .kf-narrow:not(.kf-short) { display: flex; } .kf-row > .kf-cap { flex: none; text-align: center; align-items: center; } .kf-cal { flex: none; height: 72cqw; } }\n@container (min-width: 280px) { .kf .kf-narrow { display: none !important; } }\n@container (max-height: 165px) { .kf-in { padding: 13px 15px 11px; gap: 5px; } }\n@container (min-width: 280px) and (max-height: 279px) { .kf-side { flex: 0 0 auto; min-width: 40%; } .kf-side > .kf-s { width: 0; min-width: 100%; } }\n@container (min-width: 560px) and (min-height: 280px) { .kf-in { padding: 22px 26px 18px; } .kf-h b:first-child { font-size: 16px; } .kf-s { font-size: 13px; } .kf-t { font-size: 15px; } .kf-f { font-size: 12px; } }\n@container (min-width: 560px) and (max-height: 279px) { .kf-tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); } }\n';

// src/face.jsx
var on = (v) => v ? "" : void 0;
var Cell = ({ a, b, className = "" }) => /* @__PURE__ */ html_default.createElement("div", { className: "kf-k " + className }, /* @__PURE__ */ html_default.createElement("span", { className: "kf-t" }, a), b && /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, b));
var Big = ({ text: text2 }) => /* @__PURE__ */ html_default.createElement("span", { className: "kf-n", "data-mid": on(text2.length > 6), "data-long": on(text2.length > 9), title: text2 }, text2);
var Trend = ({ trend }) => trend && /* @__PURE__ */ html_default.createElement("span", { className: "kf-p", "data-good": trend.good ?? void 0 }, trend.text);
var Head = ({ face, right }) => /* @__PURE__ */ html_default.createElement("div", { className: "kf-h" }, /* @__PURE__ */ html_default.createElement("b", { title: face.title }, face.title), right);
var Who = ({ row }) => /* @__PURE__ */ html_default.createElement("span", { className: "kf-a", "data-t": row.tint, "aria-hidden": "true" }, row.initials || "\xB7");
var Nothing = () => /* @__PURE__ */ html_default.createElement("div", { className: "kf-b", style: { justifyContent: "center" } }, /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, "Rien en ce moment."));
function Curve({ face }) {
  const { points, top } = face;
  const high = Math.max(...points.map((p) => p.value), 0);
  const low = Math.min(...points.map((p) => p.value), 0);
  const x = (i) => i * 100 / (points.length - 1);
  const y = (v) => high === low ? 92 : 92 - (v - low) / (high - low) * 80;
  const line = points.map((p, i) => {
    if (!i) return `M0,${y(p.value)}`;
    const m = (x(i - 1) + x(i)) / 2;
    return `C${m},${y(points[i - 1].value)} ${m},${y(p.value)} ${x(i)},${y(p.value)}`;
  }).join(" ");
  return /* @__PURE__ */ html_default.createElement("div", { className: "kf-plot", role: "img", "aria-label": points.map((p) => `${p.name} : ${p.text}`).join(", ") }, /* @__PURE__ */ html_default.createElement("svg", { "aria-hidden": "true", viewBox: "0 0 100 100", preserveAspectRatio: "none" }, /* @__PURE__ */ html_default.createElement("path", { d: `${line} L100,100 L0,100 Z`, fill: "var(--kf-c1)", opacity: ".12" }), /* @__PURE__ */ html_default.createElement("path", { d: line, fill: "none", stroke: "var(--kf-c1)", strokeWidth: "2.6", strokeLinecap: "round", vectorEffect: "non-scaling-stroke" })), top !== null && /* @__PURE__ */ html_default.createElement("i", { className: "kf-top", style: { left: x(top) + "%", top: y(points[top].value) + "%" } }), top !== null && /* @__PURE__ */ html_default.createElement("span", { className: "kf-tip kf-large", "data-end": top === 0 ? 0 : top >= points.length - 1 ? 1 : void 0, style: { left: x(top) + "%", top: y(points[top].value) + "%" } }, points[top].text));
}
var Check = () => /* @__PURE__ */ html_default.createElement("svg", { viewBox: "0 0 20 20", "aria-hidden": "true" }, /* @__PURE__ */ html_default.createElement("path", { d: "M4.5 10.5l3.6 3.6 7.4-8" }));
var Step = ({ step, i }) => /* @__PURE__ */ html_default.createElement("span", { className: "kf-q", "data-s": step.state }, step.state === "done" ? /* @__PURE__ */ html_default.createElement(Check, null) : i + 1);
var Links = ({ steps, item }) => steps.map((s, i) => /* @__PURE__ */ html_default.createElement(html_default.Fragment, { key: i }, i > 0 && /* @__PURE__ */ html_default.createElement("i", { className: "kf-link", "data-on": on(s.state !== "next") }), item(s, i)));
var Do = ({ act, i }) => {
  const to = act?.(i);
  return to ? /* @__PURE__ */ html_default.createElement("button", { type: "button", className: "kf-do", disabled: to.busy, title: to.title, "aria-label": to.title, onClick: to.run }, to.label) : null;
};
var BODY = {
  number: (f) => /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement(Head, { face: f }), /* @__PURE__ */ html_default.createElement("div", { className: "kf-b kf-row" }, /* @__PURE__ */ html_default.createElement("div", { className: "kf-k kf-g", style: { gap: 7, justifyContent: "center" } }, /* @__PURE__ */ html_default.createElement(Big, { text: f.main.text }), f.trend ? /* @__PURE__ */ html_default.createElement("span", { className: "kf-r" }, /* @__PURE__ */ html_default.createElement(Trend, { trend: f.trend }), /* @__PURE__ */ html_default.createElement("span", { className: "kf-s kf-not-narrow" }, f.trend.note)) : f.main.label !== f.title && /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, f.main.label)), f.stats.length > 0 && /* @__PURE__ */ html_default.createElement("div", { className: "kf-k kf-more kf-stats" }, f.stats.map((s, i) => /* @__PURE__ */ html_default.createElement("div", { key: i, className: "kf-r kf-both" }, /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, s.label), /* @__PURE__ */ html_default.createElement("span", { className: "kf-t" }, s.text)))))),
  ring: (f) => /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement(Head, { face: f }), /* @__PURE__ */ html_default.createElement("div", { className: "kf-b kf-row" }, /* @__PURE__ */ html_default.createElement("div", { className: "kf-ring", role: "img", "aria-label": `${f.main.text} ${f.of}` }, /* @__PURE__ */ html_default.createElement("svg", { "aria-hidden": "true", viewBox: "0 0 84 84" }, /* @__PURE__ */ html_default.createElement("circle", { cx: "42", cy: "42", r: "36", fill: "none", stroke: "var(--kf-track)", strokeWidth: "9" }), f.share > 0 && /* @__PURE__ */ html_default.createElement("circle", { cx: "42", cy: "42", r: "36", fill: "none", stroke: "var(--kf-c1)", strokeWidth: "9", strokeLinecap: "round", pathLength: "100", strokeDasharray: `${f.share * 100} 100`, transform: "rotate(-90 42 42)" })), /* @__PURE__ */ html_default.createElement(Big, { text: f.main.text })), /* @__PURE__ */ html_default.createElement(Cell, { className: "kf-more kf-g kf-cap", a: f.note, b: `${f.main.label} \xB7 ${f.of}` }))),
  curve: (f) => /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement(Head, { face: f, right: /* @__PURE__ */ html_default.createElement(Trend, { trend: f.trend }) }), /* @__PURE__ */ html_default.createElement("div", { className: "kf-b kf-row" }, /* @__PURE__ */ html_default.createElement("div", { className: "kf-k kf-side", style: { flexShrink: 0 } }, /* @__PURE__ */ html_default.createElement(Big, { text: f.main.text }), f.trend && /* @__PURE__ */ html_default.createElement("span", { className: "kf-s kf-not-narrow" }, f.trend.note)), /* @__PURE__ */ html_default.createElement(Curve, { face: f }), /* @__PURE__ */ html_default.createElement("div", { className: "kf-large kf-s kf-both" }, f.points.map((p, i) => /* @__PURE__ */ html_default.createElement("span", { key: i }, p.label)))), f.stats.length > 0 && /* @__PURE__ */ html_default.createElement("div", { className: "kf-r kf-line kf-large" }, f.stats.map((s, i) => /* @__PURE__ */ html_default.createElement(Cell, { key: i, className: "kf-g", a: s.text, b: s.label })))),
  split: (f) => {
    const dot = (i) => /* @__PURE__ */ html_default.createElement("i", { className: "kf-dot", style: { background: `var(--kf-c${i + 1})` } });
    return /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement(Head, { face: f }), /* @__PURE__ */ html_default.createElement("div", { className: "kf-b" }, /* @__PURE__ */ html_default.createElement(Big, { text: f.main.text }), /* @__PURE__ */ html_default.createElement("div", { className: "kf-seg", "aria-hidden": "true" }, f.parts.map((p, i) => /* @__PURE__ */ html_default.createElement("i", { key: i, style: { flex: `${p.share} 1 0`, background: `var(--kf-c${i + 1})` } }))), /* @__PURE__ */ html_default.createElement("div", { className: "kf-wide kf-short kf-both", style: { gap: 8 } }, f.parts.map((p, i) => /* @__PURE__ */ html_default.createElement("div", { key: i, className: "kf-k" }, /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, dot(i), " ", p.label), /* @__PURE__ */ html_default.createElement("span", { className: "kf-t" }, p.text)))), /* @__PURE__ */ html_default.createElement("div", { className: "kf-narrow kf-short kf-r" }, dot(0), /* @__PURE__ */ html_default.createElement("span", { className: "kf-s kf-g" }, f.parts[0].label), /* @__PURE__ */ html_default.createElement("span", { className: "kf-t" }, f.parts[0].percent)), /* @__PURE__ */ html_default.createElement("div", { className: "kf-tall kf-fit", "data-few": on(f.parts.length < 4) }, f.parts.map((p, i) => /* @__PURE__ */ html_default.createElement("div", { key: i, className: "kf-r" }, dot(i), /* @__PURE__ */ html_default.createElement("span", { className: "kf-s kf-ink kf-g" }, p.label), /* @__PURE__ */ html_default.createElement("span", { className: "kf-s kf-not-narrow" }, p.percent), /* @__PURE__ */ html_default.createElement("span", { className: "kf-t" }, p.text))))));
  },
  ranking: (f) => /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement(Head, { face: f }), f.parts.length === 0 ? /* @__PURE__ */ html_default.createElement(Nothing, null) : /* @__PURE__ */ html_default.createElement("div", { className: "kf-fit", "data-few": on(f.parts.length < 5) }, f.parts.map((p, i) => /* @__PURE__ */ html_default.createElement("div", { key: i, className: "kf-k", style: { gap: 5 } }, /* @__PURE__ */ html_default.createElement("div", { className: "kf-r kf-both" }, /* @__PURE__ */ html_default.createElement("span", { className: "kf-s kf-ink" }, p.label), /* @__PURE__ */ html_default.createElement("span", { className: "kf-t" }, p.text)), /* @__PURE__ */ html_default.createElement("span", { className: "kf-bar" }, /* @__PURE__ */ html_default.createElement("i", { style: { width: p.share * 100 + "%" } })))))),
  list: (f, act) => /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement(Head, { face: f, right: /* @__PURE__ */ html_default.createElement("b", null, f.total) }), f.rows.length === 0 ? /* @__PURE__ */ html_default.createElement(Nothing, null) : /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement("div", { className: "kf-b kf-narrow kf-short", style: { justifyContent: "center" } }, /* @__PURE__ */ html_default.createElement("div", { className: "kf-r kf-pile" }, f.rows.slice(0, 3).map((r, i) => /* @__PURE__ */ html_default.createElement(Who, { key: i, row: r })), f.total > 3 && /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, "+", f.total - 3)), /* @__PURE__ */ html_default.createElement(Cell, { a: f.rows[0].name, b: [f.rows[0].note, f.rows[0].text].filter(Boolean).join(" \xB7 ") })), /* @__PURE__ */ html_default.createElement("div", { className: "kf-fit kf-wide", "data-few": on(f.rows.length < 5) }, f.rows.map((r, i) => /* @__PURE__ */ html_default.createElement("div", { key: i, className: "kf-r" }, /* @__PURE__ */ html_default.createElement(Who, { row: r }), /* @__PURE__ */ html_default.createElement(Cell, { className: "kf-g", a: r.name, b: r.note }), r.text && /* @__PURE__ */ html_default.createElement("span", { className: "kf-t" }, r.text), /* @__PURE__ */ html_default.createElement(Do, { act, i })))), /* @__PURE__ */ html_default.createElement("div", { className: "kf-fit kf-narrow kf-tall", "data-few": on(f.rows.length < 5) }, f.rows.map((r, i) => /* @__PURE__ */ html_default.createElement("div", { key: i, className: "kf-r" }, /* @__PURE__ */ html_default.createElement(Who, { row: r }), /* @__PURE__ */ html_default.createElement(Cell, { className: "kf-g", a: r.name, b: r.text || r.note }), /* @__PURE__ */ html_default.createElement(Do, { act, i })))))),
  steps: (f) => {
    const [row] = f.rows;
    const now = f.steps.find((s) => s.state === "now");
    return /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement(Head, { face: f, right: f.total > 1 ? /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, "1 sur ", f.total) : null }), !row ? /* @__PURE__ */ html_default.createElement(Nothing, null) : !now ? /* @__PURE__ */ html_default.createElement("div", { className: "kf-b", style: { justifyContent: "center" } }, /* @__PURE__ */ html_default.createElement(Cell, { a: row.name, b: f.state })) : /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement("div", { className: "kf-b kf-narrow kf-short", style: { justifyContent: "center" } }, /* @__PURE__ */ html_default.createElement(Step, { step: now, i: f.steps.indexOf(now) }), /* @__PURE__ */ html_default.createElement(Cell, { a: now.label, b: row.name }), /* @__PURE__ */ html_default.createElement("div", { className: "kf-r", style: { gap: 4 } }, f.steps.map((s, i) => /* @__PURE__ */ html_default.createElement("i", { key: i, className: "kf-tick", "data-on": on(s.state !== "next") })))), /* @__PURE__ */ html_default.createElement("div", { className: "kf-wide kf-short kf-k", style: { flex: "none" } }, /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, [row.name, row.note, row.text].filter(Boolean).join(" \xB7 "))), /* @__PURE__ */ html_default.createElement("div", { className: "kf-b kf-wide kf-short kf-walk" }, /* @__PURE__ */ html_default.createElement(Links, { steps: f.steps, item: (s, i) => /* @__PURE__ */ html_default.createElement("div", { className: "kf-k" }, /* @__PURE__ */ html_default.createElement(Step, { step: s, i }), /* @__PURE__ */ html_default.createElement("span", { className: s.state === "next" ? "kf-s" : "kf-s kf-ink" }, s.label)) })), /* @__PURE__ */ html_default.createElement("div", { className: "kf-tall", style: { flex: "none" } }, /* @__PURE__ */ html_default.createElement(Cell, { a: row.name, b: [row.note, row.text].filter(Boolean).join(" \xB7 ") })), /* @__PURE__ */ html_default.createElement("div", { className: "kf-b kf-tall kf-down", style: { justifyContent: "space-evenly", gap: 0 } }, /* @__PURE__ */ html_default.createElement(Links, { steps: f.steps, item: (s, i) => /* @__PURE__ */ html_default.createElement("div", { className: "kf-r" }, /* @__PURE__ */ html_default.createElement(Step, { step: s, i }), /* @__PURE__ */ html_default.createElement("span", { className: s.state === "next" ? "kf-s" : "kf-t" }, s.label)) }))));
  },
  agenda: (f) => {
    if (!f.day) return /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement(Head, { face: f }), /* @__PURE__ */ html_default.createElement(Nothing, null));
    const day2 = /* @__PURE__ */ html_default.createElement("div", { className: "kf-day" }, /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, f.day.name), /* @__PURE__ */ html_default.createElement("b", null, f.day.number));
    const more = f.total - 1;
    return /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement("div", { className: "kf-b kf-short" }, /* @__PURE__ */ html_default.createElement("div", { className: "kf-r" }, day2, /* @__PURE__ */ html_default.createElement(Cell, { className: "kf-g", a: f.title, b: more > 0 ? `${more} autre${more > 1 ? "s" : ""} ensuite` : "rien d\u2019autre ensuite" })), /* @__PURE__ */ html_default.createElement(Cell, { a: f.rows[0].name, b: f.rows[0].note })), /* @__PURE__ */ html_default.createElement("div", { className: "kf-b kf-tall" }, /* @__PURE__ */ html_default.createElement("div", { className: "kf-r" }, day2, /* @__PURE__ */ html_default.createElement(Cell, { className: "kf-g", a: f.title, b: `${f.total} en tout` })), /* @__PURE__ */ html_default.createElement("div", { className: "kf-fit", "data-few": on(f.rows.length < 4) }, f.rows.map((r, i) => /* @__PURE__ */ html_default.createElement("div", { key: i, className: "kf-r" }, /* @__PURE__ */ html_default.createElement("i", { className: "kf-post", "data-on": on(i === 0) }), /* @__PURE__ */ html_default.createElement(Cell, { className: "kf-g", a: r.name, b: r.note }))))));
  },
  activity: (f) => /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement(Head, { face: f, right: /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, f.month) }), /* @__PURE__ */ html_default.createElement("div", { className: "kf-b kf-row" }, /* @__PURE__ */ html_default.createElement("div", { className: "kf-k kf-wide kf-side", style: { flexShrink: 0 } }, /* @__PURE__ */ html_default.createElement(Big, { text: f.main.text }), f.main.label !== f.title && /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, f.main.label)), /* @__PURE__ */ html_default.createElement("div", { className: "kf-cal", role: "img", "aria-label": `Jours de ${f.month} : ` + f.days.map((d, i) => d === null ? "" : `${i + 1} ${["rien", "peu", "moyen", "beaucoup"][d]}`).filter(Boolean).join(", ") }, Array.from({ length: f.offset }, (_, i) => /* @__PURE__ */ html_default.createElement("i", { key: "o" + i, "data-l": "" })), f.days.map((d, i) => /* @__PURE__ */ html_default.createElement("i", { key: i, "data-l": d ?? "-" }, i + 1))))),
  board: (f) => /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement(Head, { face: f }), /* @__PURE__ */ html_default.createElement("div", { className: "kf-tiles", "data-n": f.stats.length }, f.stats.map((s, i) => /* @__PURE__ */ html_default.createElement("div", { key: i, className: "kf-k" }, /* @__PURE__ */ html_default.createElement(Big, { text: s.text }), /* @__PURE__ */ html_default.createElement("span", { className: "kf-s" }, s.label)))))
};
var Card = ({ face, size, foot, go, act }) => /* @__PURE__ */ html_default.createElement("div", { className: "kf", "data-kb": "kybernos-adaptive-ui-face", "data-style": face.style, "data-size": size }, /* @__PURE__ */ html_default.createElement("div", { className: "kf-in" }, BODY[face.style](face, act), /* @__PURE__ */ html_default.createElement("div", { className: "kf-f" }, /* @__PURE__ */ html_default.createElement("span", null, foot), face.style === "steps" && /* @__PURE__ */ html_default.createElement(Do, { act, i: 0 }), go && /* @__PURE__ */ html_default.createElement("a", { className: "kf-go", href: go.url, target: "_blank", rel: "noopener noreferrer" }, go.text))));
var Face = ({ face, size, age, act, open, sheet = true }) => /* @__PURE__ */ html_default.createElement("div", { className: "kf-stage", "data-open": on(open), onClick: open && ((e) => !e.target.closest("a, button") && open()) }, sheet && /* @__PURE__ */ html_default.createElement("style", null, face_default), /* @__PURE__ */ html_default.createElement(Card, { face, size, foot: [face.foot, age].filter(Boolean).join(" \xB7 "), go: face.go, act }), /* @__PURE__ */ html_default.createElement("span", { className: "kf-mark" }, "Kaby"));

// src/styles.js
var word = (v) => v !== null && typeof v === "object" ? String(v.fr ?? v.en ?? "") : String(v ?? "");
var locale = "fr-FR";
function said(field, v) {
  const size = Math.abs(v);
  if (size < 1e3) return field ? shown(field, v, locale) : v.toLocaleString(locale, { maximumFractionDigits: 2 });
  const money = field?.type === "money" && field.currency ? { style: "currency", currency: field.currency, minimumFractionDigits: 0 } : {};
  return v.toLocaleString(locale, { ...money, maximumFractionDigits: size < 1e6 ? 0 : 1, ...size >= 1e6 && { notation: "compact" } });
}
var sum = (points) => points.reduce((n, p) => n + p.value, 0);
var col = (list3, types) => list3?.columns.find((c) => types.includes(c.type));
var choice = (list3) => col(list3, ["choice"]);
var date = (list3) => col(list3, ["date"]);
var STYLES = {
  number: { fr: "Grand chiffre", use: "one result at a glance", needs: "numbers (the first one is the big one)", fits: (d) => d.metrics.length > 0 || !!d.chart || !!d.list },
  ring: { fr: "Anneau", use: "progress towards a whole", needs: "two numbers: the part, then the whole it belongs to", fits: (d) => d.metrics.length > 1 && d.metrics[1].value > 0 && d.metrics[0].value >= 0 && d.metrics[0].value <= d.metrics[1].value },
  curve: { fr: "Courbe", use: "an evolution over time", needs: "a chart by a date field, with every", fits: (d) => !!d.chart?.every },
  split: { fr: "R\xE9partition", use: "what a total is made of", needs: "a chart by a choice or text field", fits: (d) => !!d.chart && !d.chart.every && sum(d.chart.points) > 0 && d.chart.points.every((p) => p.value >= 0) },
  ranking: { fr: "Classement", use: "the best or the most", needs: "a chart by a choice or text field", fits: (d) => !!d.chart && !d.chart.every && d.chart.points.every((p) => p.value >= 0) },
  list: { fr: "Liste", use: "people or files to follow", needs: "a list, its first column a name", fits: (d) => !!d.list },
  steps: { fr: "\xC9tapes", use: "where one order, quote or parcel stands", needs: "a list with a name and a choice field; its first row is the one shown; steps gives the options in order", fits: (d) => !!d.list && (choice(d.list)?.options?.length ?? 0) > 1 },
  agenda: { fr: "Agenda", use: "what comes next", needs: "a list with a name and a date field, sorted by that date", fits: (d) => !!d.list?.coming },
  activity: { fr: "Activit\xE9", use: "the busy and the quiet days of this month", needs: "a chart by a date field, every day", fits: (d) => !!d.chart?.month },
  board: { fr: "Tableau de bord", use: "two to four figures side by side", needs: "2 to 4 numbers", fits: (d) => d.metrics.length > 1 }
};
var STYLE_NAMES = Object.keys(STYLES);
var fitting = (data) => data?.status === "ready" ? STYLE_NAMES.filter((s) => STYLES[s].fits(data)) : [];
function suits(style, view, fieldOf) {
  const columns = (view.list?.columns ?? []).map((c) => fieldOf(view.list.object, c));
  const every = view.chart?.every;
  return {
    number: true,
    ring: view.metrics?.length > 1,
    board: view.metrics?.length > 1,
    curve: !!every,
    activity: every === "day",
    split: !!view.chart && !every,
    ranking: !!view.chart && !every,
    list: !!view.list,
    steps: columns.some((c) => c?.type === "choice"),
    agenda: columns.some((c) => c?.type === "date")
  }[style] === true;
}
function usual(view, fieldOf) {
  const order = view.chart?.every ? ["curve"] : view.chart ? ["ranking"] : view.list ? ["agenda", "list"] : ["board", "number"];
  return order.find((s) => suits(s, view, fieldOf));
}
var initials = (name2) => {
  const w = name2.match(/\p{L}[\p{L}\p{M}]*/gu) ?? name2.match(/\p{N}+/gu) ?? [];
  return w.slice(0, 2).map((x) => x[0]).join("").toUpperCase();
};
var tint = (name2) => [...name2].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 997, 7) % 4;
var day = (iso2) => /* @__PURE__ */ new Date(iso2 + "T12:00:00Z");
var dated = (iso2, o) => day(iso2).toLocaleDateString(locale, { ...o, timeZone: "UTC" });
var WINDOW = { day: "7 jours", week: "8 semaines", month: "6 mois" };
function trendOf(chart) {
  if (!chart?.every || chart.every !== "day" || !(chart.before > 0)) return null;
  const now = sum(chart.points);
  const gap = now - chart.before;
  const pct = Math.round(gap / chart.before * 100);
  return { text: (pct > 0 ? "+" : pct < 0 ? "\u2212" : "") + Math.abs(pct) + " %", good: gap === 0 ? null : gap > 0 !== (chart.better === "less"), note: gap === 0 ? "comme les 7 jours d\u2019avant" : `${said(chart.field, Math.abs(gap))} de ${gap > 0 ? "plus" : "moins"} que les 7 jours d\u2019avant` };
}
var MEETING = /(^|\.)(meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|whereby\.com|meet\.jit\.si|webex\.com)$/;
function goOf(list3, row) {
  const raw = row?.[col(list3, ["url"])?.key];
  if (typeof raw !== "string" || raw.length > 1500) return {};
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && !u.username && !u.password ? { go: { text: MEETING.test(u.hostname) ? "Rejoindre" : "Ouvrir", url: u.href } } : {};
  } catch {
    return {};
  }
}
function rowsOf2(list3, skip) {
  const { columns } = list3;
  const name2 = columns.find((c) => c.type === "text") ?? columns.find((c) => c !== skip) ?? columns[0];
  const figures = columns.filter((c) => c !== name2 && ["money", "number"].includes(c.type));
  const right = figures.find((c) => c.key === list3.sort) ?? figures.at(-1);
  const rest = columns.filter((c) => c !== name2 && c !== right && c !== skip && c.type !== "url");
  return list3.rows.map((r) => {
    const label = shown(name2, r[name2.key], locale);
    return { name: label, initials: initials(label), tint: tint(label), note: rest.filter((c) => r[c.key] !== void 0 && r[c.key] !== null && r[c.key] !== "").map((c) => (c.type === "number" ? `${c.label} : ` : "") + shown(c, r[c.key], locale)).join(" \xB7 "), text: right && typeof r[right.key] === "number" ? said(right, r[right.key]) : "" };
  });
}
var ROOM = { small: { rows: 3, bars: 3, stats: 0 }, medium: { rows: 2, bars: 3, stats: 3 }, large: { rows: 6, bars: 6, stats: 3 } };
function faceOf(data, { style, title, size } = {}) {
  if (data?.status !== "ready" || !STYLES[style]?.fits(data)) return null;
  const room = ROOM[SIZES.includes(size) ? size : "large"];
  const { metrics, chart, list: list3, today } = data;
  const face = { v: 1, style, title: word(title), foot: "" };
  const figure = (m) => ({ text: said(m.field, m.value), label: word(m.label) });
  const stats = (all) => room.stats ? all.slice(0, room.stats).map(figure) : [];
  const total = () => ({ text: said(chart.field, sum(chart.points)), label: word(chart.title) });
  if (style === "number") {
    const main = metrics[0] ? figure(metrics[0]) : chart ? total() : { text: said(null, list3.total), label: word(list3.title) };
    return { ...face, main, trend: metrics[0] ? null : trendOf(chart), stats: stats(metrics.slice(1)), foot: !metrics[0] && chart?.every ? WINDOW[chart.every] : "" };
  }
  if (style === "ring") {
    const [part, whole2] = metrics;
    const left = whole2.value - part.value;
    return { ...face, main: figure(part), share: part.value / whole2.value, note: left > 0 ? `reste ${said(whole2.field, left)}` : "tout y est", of: `sur ${said(whole2.field, whole2.value)}`, stats: [], foot: "" };
  }
  if (style === "board") return { ...face, stats: metrics.slice(0, size === "small" ? 2 : 4).map(figure) };
  if (style === "curve") {
    const top = chart.points.reduce((best, p, i, all) => p.value > all[best].value ? i : best, 0);
    return { ...face, main: total(), trend: trendOf(chart), points: chart.points.map((p) => ({ label: p.label, name: p.name, value: p.value, text: said(chart.field, p.value) })), top: chart.points[top].value > 0 ? top : null, stats: size === "medium" ? [] : stats(metrics), foot: WINDOW[chart.every] };
  }
  if (style === "split" || style === "ranking") {
    const all = sum(chart.points);
    const sorted = chart.points.filter((p) => p.value > 0).map((p) => ({ ...p, rest: p.label === "Autres" })).sort((a, b) => a.rest - b.rest || b.value - a.value);
    const pct = (v) => all > 0 ? Math.round(v / all * 100) : 0;
    const line = (p) => ({ label: p.label, text: said(chart.field, p.value), percent: pct(p.value) + " %", share: p.value / (style === "split" ? all : sorted[0].value) });
    if (style === "ranking") return { ...face, parts: sorted.filter((p) => !p.rest).slice(0, room.bars).map(line) };
    const rest = sorted.slice(3);
    const parts2 = rest.length > 1 ? [...sorted.slice(0, 3), { label: "Autres", value: sum(rest) }] : sorted;
    return { ...face, main: total(), parts: parts2.map(line) };
  }
  if (style === "activity") {
    const { month } = chart;
    const most = Math.max(...month.values);
    return {
      ...face,
      main: { text: said(chart.field, month.values.reduce((a, b) => a + b, 0)), label: word(chart.title) },
      month: dated(month.first, { month: "long" }),
      // 0 nothing, then three shades: by thirds of the busiest day. A day still to come is null.
      days: month.values.map((v, i) => i >= month.today ? null : v <= 0 || most <= 0 ? 0 : Math.ceil(v / most * 3)),
      offset: (day(month.first).getUTCDay() + 6) % 7,
      foot: "jusqu\u2019au " + month.today
    };
  }
  if (style === "list") return { ...face, rows: rowsOf2(list3).slice(0, room.rows), total: list3.total };
  if (style === "steps") {
    const field = choice(list3);
    const steps = (list3.steps ?? field.options.map((o) => o.key)).map((k) => field.options.find((o) => o.key === k)).filter(Boolean).slice(0, 5);
    const first = list3.rows[0];
    const at = first ? steps.findIndex((o) => o.key === first[field.key]) : -1;
    const [head] = rowsOf2(list3, field);
    return { ...face, ...goOf(list3, first), rows: head ? [head] : [], state: first ? shown(field, first[field.key], locale) : "", steps: at < 0 ? [] : steps.map((o, i) => ({ label: word(o.label), state: i < at ? "done" : i === at ? "now" : "next" })), total: list3.total };
  }
  const when = date(list3);
  const rows = rowsOf2({ ...list3, rows: list3.coming.rows }, when);
  const coming = list3.coming.rows.map((r, i) => ({ ...rows[i], date: r[when.key].slice(0, 10) }));
  const gap = (d) => Math.round((day(d) - day(today)) / 864e5);
  const told = (d) => gap(d) === 0 ? "aujourd\u2019hui" : gap(d) === 1 ? "demain" : dated(d, { weekday: "long", day: "numeric", month: "long" });
  const about = (r) => [told(r.date), r.note, r.text].filter(Boolean).join(" \xB7 ");
  return { ...face, ...goOf(list3, list3.coming.rows[0]), day: coming[0] ? { number: String(Number(coming[0].date.slice(8, 10))), name: dated(coming[0].date, { weekday: "short" }) } : null, rows: coming.slice(0, size === "small" ? 1 : room.rows).map((r) => ({ name: r.name, note: about(r) })), total: list3.coming.total };
}

// src/pages.jsx
var locale2 = "fr-FR";
var ICON = {
  home: "M4 11l8-7 8 7v9H4z",
  board: "M5 4h4v16H5zM11 4h4v10h-4zM17 4h3v6h-3z",
  gallery: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  form: "M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"
};
var Icon = ({ d }) => /* @__PURE__ */ html_default.createElement("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, /* @__PURE__ */ html_default.createElement("path", { d }));
var many = (n, one, more = one + "s") => `${n.toLocaleString(locale2)} ${n > 1 ? more : one}`;
var nameOf = (r) => r.title ?? "Sans nom";
var styleOf = (w, data, db) => w.view.style ?? usual(w.view, (o, k) => db?.objects.find((x) => x.key === o)?.fields.find((f) => f.key === k)) ?? fitting(data)[0];
function Tile({ w, data, db, age, size = w.size, sheet }) {
  const face = faceOf(data, { style: styleOf(w, data, db), title: w.view.name, size }) ?? faceOf(data, { style: fitting(data)[0], title: w.view.name, size });
  if (face) return /* @__PURE__ */ html_default.createElement(Face, { face, size, age, sheet });
  return /* @__PURE__ */ html_default.createElement("div", { className: "kapg-none" }, /* @__PURE__ */ html_default.createElement("b", null, w.view.name.fr), /* @__PURE__ */ html_default.createElement("p", null, data.status === "missing" ? "Je ne trouve plus ses Tables." : "Rien en ce moment."));
}
var Pictures = ({ of }) => of.length > 0 && /* @__PURE__ */ html_default.createElement("div", { className: "kapg-ph" }, of.map((p) => /* @__PURE__ */ html_default.createElement("img", { key: p.url, src: p.url, alt: "", loading: "lazy" })));
var Gone = () => /* @__PURE__ */ html_default.createElement("p", { className: "kapg-empty" }, "Tes Tables n\u2019ont plus ce que cette page lit. Demande \xE0 Kaby de l\u2019adapter.");
function HomePage({ page, read, db, age, fresh, sheet }) {
  return /* @__PURE__ */ html_default.createElement("div", { className: "kapg-bento" }, page.widgets.map((w, i) => /* @__PURE__ */ html_default.createElement("div", { key: i, className: "kapg-w", "data-size": w.size, "data-new": fresh?.includes(i) || void 0 }, /* @__PURE__ */ html_default.createElement(Tile, { w, data: read.widgets[i], db, age, sheet }))));
}
function BoardPage({ read, move }) {
  const { amount, note } = read.table.fields;
  return /* @__PURE__ */ html_default.createElement("div", { className: "kapg-cols" }, read.steps.map((s) => /* @__PURE__ */ html_default.createElement("section", { className: "kapg-col", key: s.key }, /* @__PURE__ */ html_default.createElement("h4", null, s.label, /* @__PURE__ */ html_default.createElement("span", null, amount ? shown(amount, s.total, locale2) : s.count)), s.rows.map((r) => /* @__PURE__ */ html_default.createElement("article", { className: "kapg-card", key: r.id }, /* @__PURE__ */ html_default.createElement(Pictures, { of: r.pictures }), /* @__PURE__ */ html_default.createElement("div", null, /* @__PURE__ */ html_default.createElement("b", null, nameOf(r)), note && r.note !== void 0 && r.note !== null && r.note !== "" && /* @__PURE__ */ html_default.createElement("p", null, shown(note, r.note, locale2)), /* @__PURE__ */ html_default.createElement("div", { className: "kapg-end" }, /* @__PURE__ */ html_default.createElement("span", null, r.amount !== null && amount ? shown(amount, r.amount, locale2) : ""), r.next && move(r))))), s.count === 0 && /* @__PURE__ */ html_default.createElement("p", { className: "kapg-hint" }, "Rien ici."), s.count > s.rows.length && /* @__PURE__ */ html_default.createElement("p", { className: "kapg-hint" }, "Et ", many(s.count - s.rows.length, "autre"), "."))));
}
function GalleryPage({ read, rows = read.rows }) {
  const { amount, note } = read.table.fields;
  return /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, /* @__PURE__ */ html_default.createElement("div", { className: "kapg-shop" }, rows.map((r) => /* @__PURE__ */ html_default.createElement("article", { key: r.id }, /* @__PURE__ */ html_default.createElement("div", { className: "kapg-im", "data-none": r.pictures.length === 0 || void 0 }, r.pictures[0] ? /* @__PURE__ */ html_default.createElement("img", { src: r.pictures[0].url, alt: "", loading: "lazy" }) : /* @__PURE__ */ html_default.createElement("span", { "aria-hidden": "true" }, String(r.title ?? "\xB7").slice(0, 1))), /* @__PURE__ */ html_default.createElement("p", null, /* @__PURE__ */ html_default.createElement("b", null, nameOf(r)), r.amount !== null && amount && /* @__PURE__ */ html_default.createElement("span", null, shown(amount, r.amount, locale2))), note && r.note !== void 0 && r.note !== null && /* @__PURE__ */ html_default.createElement("small", null, ["number", "money"].includes(note.type) ? `${note.label} : ` : "", shown(note, r.note, locale2))))), rows.length === 0 && /* @__PURE__ */ html_default.createElement("p", { className: "kapg-empty" }, read.count ? "Rien ne correspond." : "Cette table est encore vide."), read.count > read.rows.length && /* @__PURE__ */ html_default.createElement("p", { className: "kapg-hint" }, read.rows.length, " sur ", read.count, "."));
}
var SEARCH_FROM = 9;
var subOf = (page, read, today = /* @__PURE__ */ new Date()) => {
  if (read?.status !== "ready") return "";
  const { amount } = read.table?.fields ?? {};
  if (page.kind === "home") return today.toLocaleDateString(locale2, { weekday: "long", day: "numeric", month: "long" });
  if (page.kind === "board") return many(read.count, "ligne") + (amount ? `, ${shown(amount, read.total, locale2)} au total` : "");
  if (page.kind === "gallery") return many(read.count, "ligne");
  return "Tes clients y laissent une demande";
};

// view-check.mjs
var LIMITS = Object.freeze({ files: 6, offered: 18, name: 40, desc: 140, asks: 160, label: 32, metrics: 4, columns: 4, rows: 12, where: 4, values: 12 });
var ID = /^[a-z0-9][a-z0-9-]{0,15}$/;
var DB = /^[a-z0-9][a-z0-9_-]{0,39}$/;
var KEY = /^[a-z][a-z0-9_]{0,39}$/;
var OPS = ["in", "not_in", "lte", "gte", ...DAYS];
var isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var WORDS = /^[\p{L}\p{M}\p{N} '’(),.·–-]+$/u;
function validateView(raw, fileId) {
  const errors = [];
  const no = (where2, why) => {
    errors.push(where2 + ": " + why);
    return void 0;
  };
  const keys = (v, where2, allowed) => {
    if (!isObj(v)) {
      no(where2, "an object");
      return false;
    }
    for (const k of Object.keys(v)) if (!allowed.includes(k)) no(where2, 'unknown key "' + k.slice(0, 40) + '"');
    return true;
  };
  const text2 = (v, where2, max) => {
    if (!keys(v, where2, ["en", "fr"])) return void 0;
    const out = {};
    for (const lang of ["en", "fr"]) {
      const t = v[lang];
      if (typeof t !== "string" || t.trim() === "" || t.trim().length > max || !WORDS.test(t) || /www\./i.test(t)) no(where2 + "." + lang, "plain words, 1 to " + max + " characters");
      else out[lang] = t.trim();
    }
    return out;
  };
  const key = (v, where2) => typeof v === "string" && KEY.test(v) ? v : no(where2, "the key of a table or a field");
  const many2 = (v, where2, min, max) => {
    if (Array.isArray(v) && v.length >= min && v.length <= max) return v;
    no(where2, "a list of " + min + " to " + max);
    return [];
  };
  const where = (v, at) => v === void 0 ? [] : many2(v, at, 0, LIMITS.where).map((c, i) => {
    const here = at + "[" + i + "]";
    if (!keys(c, here, ["field", "op", "value", "than"])) return void 0;
    const out = { field: key(c.field, here + ".field"), op: OPS.includes(c.op) ? c.op : no(here + ".op", "one of " + OPS.join(", ")) };
    if (c.op === "in" || c.op === "not_in") {
      if (c.than !== void 0) no(here, "than goes with lte and gte");
      out.value = many2(c.value, here + ".value", 1, LIMITS.values);
      if (!out.value.every((x) => typeof x === "string" && DB.test(x))) no(here + ".value", "option keys");
    } else if (DAYS.includes(c.op)) {
      if (c.than !== void 0 || !Number.isInteger(c.value) || c.value < 0 || c.value > 3650) no(here, "a number of days in value");
      out.value = c.value;
    } else if (c.than !== void 0 && c.value === void 0) out.than = key(c.than, here + ".than");
    else if (c.than === void 0 && Number.isFinite(c.value)) out.value = c.value;
    else no(here, "a number in value, or a field in than");
    return out;
  });
  try {
    if (!keys(raw, "view", ["id", "name", "desc", "asks", "db", "metrics", "chart", "list", "style"])) return { ok: false, errors };
    const value = { id: typeof raw.id === "string" && ID.test(raw.id) ? raw.id : no("id", 'lower-case letters, digits or "-", 1 to 16') };
    if (value.id !== void 0 && typeof fileId === "string" && fileId !== value.id) no("id", "must be the name of its file");
    value.name = text2(raw.name, "name", LIMITS.name);
    value.desc = text2(raw.desc, "desc", LIMITS.desc);
    if (raw.asks !== void 0) value.asks = text2(raw.asks, "asks", LIMITS.asks);
    value.db = typeof raw.db === "string" && DB.test(raw.db) ? raw.db : no("db", "the id of the template that makes the tables");
    if (raw.metrics !== void 0) {
      value.metrics = many2(raw.metrics, "metrics", 1, LIMITS.metrics).map((m, i) => {
        const at = "metrics[" + i + "]";
        if (!keys(m, at, ["label", "object", "where", "sum"])) return void 0;
        return { label: text2(m.label, at + ".label", LIMITS.label), object: key(m.object, at + ".object"), where: where(m.where, at + ".where"), ...m.sum === void 0 ? {} : { sum: key(m.sum, at + ".sum") } };
      });
    }
    if (raw.chart !== void 0 && keys(raw.chart, "chart", ["title", "object", "by", "sum", "where", "show", "every", "better"])) {
      const show = many2(raw.chart.show, "chart.show", 1, BUCKETS.length);
      if (new Set(show).size !== show.length || !show.every((s) => BUCKETS.includes(s))) no("chart.show", "distinct, among " + BUCKETS.join(", "));
      value.chart = { title: text2(raw.chart.title, "chart.title", LIMITS.name), object: key(raw.chart.object, "chart.object"), by: key(raw.chart.by, "chart.by"), ...raw.chart.sum === void 0 ? {} : { sum: key(raw.chart.sum, "chart.sum") }, where: where(raw.chart.where, "chart.where"), show };
      if (raw.chart.every !== void 0) value.chart.every = Object.hasOwn(EVERY, raw.chart.every) ? raw.chart.every : no("chart.every", "one of " + Object.keys(EVERY).join(", "));
      if (raw.chart.better !== void 0) value.chart.better = ["more", "less"].includes(raw.chart.better) ? raw.chart.better : no("chart.better", "more or less");
    }
    if (raw.list !== void 0 && keys(raw.list, "list", ["title", "object", "where", "columns", "sort", "limit", "steps", "buttons"])) {
      const columns = many2(raw.list.columns, "list.columns", 1, LIMITS.columns).map((c, i) => key(c, "list.columns[" + i + "]"));
      if (new Set(columns).size !== columns.length) no("list.columns", "distinct fields");
      const limit = raw.list.limit ?? 6;
      if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.rows) no("list.limit", "1 to " + LIMITS.rows);
      value.list = { title: text2(raw.list.title, "list.title", LIMITS.name), object: key(raw.list.object, "list.object"), where: where(raw.list.where, "list.where"), columns, ...raw.list.sort === void 0 ? {} : { sort: key(raw.list.sort, "list.sort") }, limit };
      if (raw.list.steps !== void 0) {
        value.list.steps = many2(raw.list.steps, "list.steps", 2, 5);
        if (new Set(value.list.steps).size !== value.list.steps.length || !value.list.steps.every((x) => typeof x === "string" && DB.test(x))) no("list.steps", "distinct option keys");
      }
      if (raw.list.buttons !== void 0) {
        if (raw.list.buttons !== true || raw.list.steps === void 0 || raw.db !== "own") no("list.buttons", "true, with steps, on a widget of the person");
        value.list.buttons = true;
      }
    }
    if (raw.style !== void 0) value.style = STYLE_NAMES.includes(raw.style) ? raw.style : no("style", "one of " + STYLE_NAMES.join(", "));
    if (!value.metrics && !value.chart && !value.list) no("view", "at least metrics, chart or list");
    return errors.length > 0 ? { ok: false, errors: errors.slice(0, 20) } : { ok: true, value };
  } catch (e) {
    return { ok: false, errors: ["the check itself failed"] };
  }
}
var words = (v, max) => {
  const t = String(v ?? "").replace(/€/g, "euros").replace(/%/g, "pour cent").replace(/[^\p{L}\p{M}\p{N} '’(),.·–-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max).trim();
  return { en: t, fr: t };
};

// page-check.mjs
var COLORS = Object.freeze(["clay", "forest", "navy", "plum"]);
var LANGS = Object.freeze(["fr", "en"]);
var MAX_APPS = Object.freeze({ made: 12, drafts: 12, pages: 6, widgets: 6, fields: 8 });
var KEY2 = /^[a-z][a-z0-9_]{0,39}$/;
var OPTION = /^[a-z0-9][a-z0-9_-]{0,39}$/;
var PAGE = /^p[0-9a-f]{6}$/;
var isObj2 = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var arr = (v) => Array.isArray(v) ? v : [];
var text = (v, max) => words(v, max).fr;
var only = (v, must, may = []) => isObj2(v) && must.every((k) => KEY2.test(v[k])) && may.every((k) => v[k] === void 0 || KEY2.test(v[k]));
function soundPage(p) {
  if (!isObj2(p) || !PAGE.test(p.id) || !KINDS.includes(p.kind) || text(p.name, LIMITS.name) === "") return null;
  const base = { id: p.id, kind: p.kind, name: text(p.name, LIMITS.name) };
  const pick = (v, keys) => Object.fromEntries(keys.filter((k) => v[k] !== void 0).map((k) => [k, v[k]]));
  if (p.kind === "home") {
    const widgets = arr(p.widgets).slice(0, MAX_APPS.widgets).map((w) => {
      const v = validateView(w?.view, "w00000000");
      return v.ok && SIZES.includes(w.size) ? { size: w.size, view: v.value } : null;
    });
    return widgets.length > 0 && widgets.every(Boolean) ? { ...base, widgets } : null;
  }
  if (p.kind === "form") {
    const set = Object.entries(isObj2(p.set) ? p.set : {});
    if (!only(p, ["object"], ["title", "into", "total"]) || p.fields?.length < 1 || arr(p.fields).length !== p.fields?.length || p.fields.length > MAX_APPS.fields || !p.fields.every((k) => KEY2.test(k))) return null;
    if (!set.every(([k, v]) => KEY2.test(k) && (typeof v === "boolean" || OPTION.test(v))) || p.items !== void 0 && !only(p.items, ["object", "title"], ["amount", "picture"])) return null;
    return { ...base, ...pick(p, ["object", "title", "into", "total", "fields"]), intro: text(p.intro, LIMITS.desc), shop: text(p.shop, LIMITS.name), lang: LANGS.includes(p.lang) ? p.lang : "fr", color: COLORS.includes(p.color) ? p.color : COLORS[0], labels: Object.fromEntries(Object.entries(isObj2(p.labels) ? p.labels : {}).map(([k, v]) => [k, text(v, LIMITS.desc)]).filter(([k, v]) => p.fields.includes(k) && v !== "")), set: Object.fromEntries(set), ...p.items && { items: pick(p.items, ["object", "title", "amount", "picture"]) } };
  }
  if (!only(p, ["object", "title"], ["amount", "picture", "note"])) return null;
  const shared = pick(p, ["object", "title", "amount", "picture", "note"]);
  if (p.kind === "gallery") return { ...base, ...shared };
  return KEY2.test(p.by) && arr(p.steps).length >= 2 && p.steps.length <= 5 && p.steps.every((s) => OPTION.test(s)) ? { ...base, ...shared, by: p.by, steps: p.steps } : null;
}

// src/team.js
function teamRecipe(p) {
  const page = p?.kind === "form" ? null : soundPage(p);
  const shop = words(p?.shop, LIMITS.name).fr;
  return page && shop ? { ...page, shop } : null;
}
function seenPage(recipe, db) {
  const state = { dbs: [db] };
  if (recipe.kind !== "home") return readPage(recipe, db.id, state, {}).status === "ready" ? recipe : null;
  const records = Object.fromEntries(db.objects.map((o) => [o.key, { records: [{ id: "", values: {} }] }]));
  const widgets = recipe.widgets.filter((w) => {
    const read = readPage({ ...recipe, widgets: [w] }, db.id, state, records).widgets[0];
    return read.status === "ready" && read.broken === 0;
  });
  return widgets.length > 0 ? { ...recipe, widgets } : null;
}
var whole = (recipe, db) => JSON.stringify(seenPage(recipe, db)) === JSON.stringify(recipe);
function movable(recipe, db) {
  const object = db.objects.find((o) => o.key === recipe.object);
  const field = object?.fields.find((f) => f.key === recipe.by);
  return recipe.kind === "board" && Boolean(field) && object.can?.update !== false && (field.access ?? "write") === "write";
}
var oneStep = (recipe, from, to) => recipe.kind === "board" && recipe.steps.includes(from) && recipe.steps.includes(to) && Math.abs(recipe.steps.indexOf(from) - recipe.steps.indexOf(to)) === 1;

// src/team.jsx
var ROWS = "M4 5h16v14H4zM4 10h16M10 10v9";
var Press = ({ at, csrf, row, from, to, undo, children }) => /* @__PURE__ */ html_default.createElement("form", { method: "post", action: at }, Object.entries({ _csrf: csrf, row, from, to, undo }).map(([name2, value]) => value !== void 0 && /* @__PURE__ */ html_default.createElement("input", { key: name2, type: "hidden", name: name2, value })), children);
function lastPress(page, read, moved) {
  const [id, from, to] = String(moved ?? "").split(".");
  const row = page.kind === "board" && read.status === "ready" && oneStep(page, from, to) && read.steps.find((s) => s.key === to)?.rows.find((r) => r.id === id);
  return row ? { text: `${nameOf(row)} : ${read.steps.find((s) => s.key === to).label}`, row: id, from: to, to: from } : null;
}
function teamPage({ pages, page, read, db, to, csrf, today, moved, late = false }) {
  const at = to(page.id);
  const may = movable(page, db);
  const move = (r) => may && /* @__PURE__ */ html_default.createElement(Press, { at, csrf, row: r.id, from: r.next.from, to: r.next.to }, /* @__PURE__ */ html_default.createElement("button", { className: "main", "aria-label": `${nameOf(r)} : passer \xE0 \xAB ${r.next.label} \xBB` }, r.next.label));
  const last = late ? { text: "Cette ligne a chang\xE9 entre-temps : rien n\u2019a \xE9t\xE9 modifi\xE9." } : may ? lastPress(page, read, moved) : null;
  return toText(
    /* @__PURE__ */ html_default.createElement("div", { className: "kapg-full", open: true }, /* @__PURE__ */ html_default.createElement("nav", { className: "kapg-side", "aria-label": `Pages de ${page.shop}` }, /* @__PURE__ */ html_default.createElement("div", { className: "kapg-brand" }, /* @__PURE__ */ html_default.createElement("i", { "aria-hidden": "true" }, page.shop.slice(0, 1).toUpperCase()), /* @__PURE__ */ html_default.createElement("div", null, /* @__PURE__ */ html_default.createElement("b", null, page.shop), /* @__PURE__ */ html_default.createElement("small", null, db.name))), pages.map((p) => /* @__PURE__ */ html_default.createElement("a", { key: p.id, href: to(p.id), "aria-current": p.id === page.id ? "page" : void 0 }, /* @__PURE__ */ html_default.createElement(Icon, { d: ICON[p.kind] }), p.name)), /* @__PURE__ */ html_default.createElement("a", { href: "/", className: "kapg-rows" }, /* @__PURE__ */ html_default.createElement(Icon, { d: ROWS }), "All tables")), /* @__PURE__ */ html_default.createElement("section", { className: "kapg-page" }, /* @__PURE__ */ html_default.createElement("header", null, /* @__PURE__ */ html_default.createElement("div", null, /* @__PURE__ */ html_default.createElement("h1", null, page.name), /* @__PURE__ */ html_default.createElement("p", null, subOf(page, read, /* @__PURE__ */ new Date(today + "T12:00:00Z"))))), read.status !== "ready" ? /* @__PURE__ */ html_default.createElement(Gone, null) : page.kind === "home" ? /* @__PURE__ */ html_default.createElement(HomePage, { page, read, db, sheet: false }) : page.kind === "board" ? /* @__PURE__ */ html_default.createElement(BoardPage, { read, move }) : /* @__PURE__ */ html_default.createElement(html_default.Fragment, null, read.count >= SEARCH_FROM && /* @__PURE__ */ html_default.createElement("input", { className: "kapg-find", type: "search", placeholder: "Search", "aria-label": "Search" }), /* @__PURE__ */ html_default.createElement(GalleryPage, { read }))), last && /* @__PURE__ */ html_default.createElement("div", { className: "kapg-dock", role: "status" }, /* @__PURE__ */ html_default.createElement("p", null, last.text), last.row && /* @__PURE__ */ html_default.createElement(Press, { at, csrf, row: last.row, from: last.from, to: last.to, undo: "1" }, /* @__PURE__ */ html_default.createElement("button", null, "Undo"))))
  ).replaceAll(' style="', ' data-css="');
}
export {
  oneStep,
  readPage,
  seenPage,
  tablesOf,
  teamPage,
  teamRecipe,
  whole
};
