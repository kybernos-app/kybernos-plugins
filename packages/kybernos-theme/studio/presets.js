const Library = (() => {
  'use strict';

  const MAX_IMPORT_BYTES = 320 * 1024;
  const MAX_NAME_LENGTH = 60;
  const STYLE_ID = 'kaby-library-styles';
  const TITLE_ID = 'libDialogTitle';
  const DESC_ID = 'libDialogDesc';
  const DRAFT_KEYS = ['id', 'accent', 'font', 'mode', 'density', 'round', 'trade', 'wall', 'icon', 'items', 'anim', 'shadow', 'order', 'extra', 'symbols', 'paint'];
  const MODE_NAMES = [studioFr.app_427, studioFr.app_428, 'Auto'];

  const presets = [];
  let nextUid = 1;
  let dialog = null;
  let card = null;
  let lastFocus = null;
  let activeView = '';
  let activeAlert = null;
  let backdropPress = false;

  const STYLE_TEXT = `
.libDialog {
  position: fixed;
  inset: 0;
  margin: auto;
  padding: 0;
  width: min(720px, calc(100vw - 32px));
  max-width: none;
  height: fit-content;
  max-height: calc(100vh - 32px);
  max-height: calc(100dvh - 32px);
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--ink, #21232a);
  font: 14px/1.45 Fig, system-ui, -apple-system, "Segoe UI", sans-serif;
  overflow: visible;
}
.libDialog.libCompact { width: min(480px, calc(100vw - 32px)); }
.libDialog:not([open]) { display: none; }
.libDialog::backdrop { background: rgba(11, 17, 28, 0.46); backdrop-filter: blur(3px); }
.libDialog * { box-sizing: border-box; }
.libDialog [hidden] { display: none !important; }
.libDialog .libDialogCard {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: calc(100vh - 32px);
  max-height: calc(100dvh - 32px);
  overflow: hidden;
  border: 1px solid var(--border, #dde2ea);
  border-radius: 18px;
  background: var(--paper, #fff);
  color: var(--ink, #21232a);
  box-shadow: 0 24px 70px rgba(8, 14, 26, 0.24), 0 2px 8px rgba(8, 14, 26, 0.08);
  animation: libDialogIn 160ms ease-out both;
}
.libDialog[open]::backdrop { animation: libBackdropIn 160ms ease-out both; }
.libDialog .libHead {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  flex: none;
  padding: 20px 18px 15px 22px;
  border-bottom: 1px solid var(--border, #dde2ea);
}
.libDialog .libHeadText { flex: 1 1 auto; min-width: 0; }
.libDialog .libTitle {
  margin: 0;
  color: var(--ink, #21232a);
  font-size: 18px;
  font-weight: 680;
  line-height: 1.25;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}
.libDialog .libDesc {
  margin: 5px 0 0;
  color: var(--muted, #626976);
  font-size: 12.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.libDialog .libClose {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  margin: 0;
  padding: 0 0 2px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--muted, #626976);
  font: 400 22px/1 Fig, system-ui, sans-serif;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease;
}
.libDialog .libClose:hover { background: var(--soft, #f5f7fa); color: var(--ink, #21232a); }
.libDialog .libForm { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.libDialog .libBody {
  display: flex;
  flex-direction: column;
  gap: 14px;
  flex: 1 1 auto;
  min-height: 0;
  padding: 18px 22px 20px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.libDialog .libFoot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex: none;
  flex-wrap: wrap;
  padding: 13px 22px;
  border-top: 1px solid var(--border, #dde2ea);
  background: var(--paper, #fff);
}
.libDialog .libFootNote {
  margin: 0 auto 0 0;
  color: var(--muted, #626976);
  font-size: 12px;
  line-height: 1.35;
}
.libDialog .libBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  margin: 0;
  padding: 0 15px;
  border: 1px solid var(--border, #dde2ea);
  border-radius: 10px;
  background: var(--paper, #fff);
  color: var(--ink, #21232a);
  font: inherit;
  font-size: 13px;
  font-weight: 620;
  line-height: 1;
  letter-spacing: -0.005em;
  text-align: center;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease, color 140ms ease, transform 90ms ease;
}
.libDialog .libBtn:hover { background: var(--soft, #f5f7fa); border-color: var(--muted, #626976); }
.libDialog .libBtn:active { transform: translateY(1px); }
.libDialog .libBtnSm { min-height: 32px; padding: 0 11px; border-radius: 9px; font-size: 12.5px; }
.libDialog .libBtnPrimary {
  border-color: var(--ink, #21232a);
  background: var(--ink, #21232a);
  color: var(--paper, #fff);
}
.libDialog .libBtnPrimary:hover {
  border-color: var(--brand, #335ed9);
  background: var(--ink, #21232a);
  color: var(--paper, #fff);
  opacity: 0.9;
}
.libDialog .libBtnQuietDanger {
  color: #b42318;
  color: color-mix(in srgb, #c92a1d 70%, var(--ink, #21232a));
}
.libDialog .libBtnQuietDanger:hover {
  border-color: #d92d20;
  background: var(--soft, #f5f7fa);
  color: #b42318;
  color: color-mix(in srgb, #c92a1d 70%, var(--ink, #21232a));
}
.libDialog .libBtnDanger { border-color: #b42318; background: #b42318; color: #fff; }
.libDialog .libBtnDanger:hover { border-color: #941b12; background: #941b12; color: #fff; }
.libDialog :focus-visible { outline: 2px solid var(--brand, #335ed9); outline-offset: 2px; }
.libDialog .libField { display: flex; flex-direction: column; gap: 6px; }
.libDialog .libLabel { color: var(--ink, #21232a); font-size: 12.5px; font-weight: 650; line-height: 1.4; }
.libDialog .libInput {
  width: 100%;
  height: 42px;
  margin: 0;
  padding: 0 12px;
  border: 1px solid var(--border, #dde2ea);
  border-radius: 10px;
  background: var(--paper, #fff);
  color: var(--ink, #21232a);
  font: inherit;
  line-height: 1.4;
}
.libDialog .libInput::placeholder { color: var(--muted, #626976); opacity: 0.72; }
.libDialog .libInput:focus { border-color: var(--brand, #335ed9); outline: 2px solid var(--brand, #335ed9); outline-offset: 2px; }
.libDialog .libHint { margin: 0; color: var(--muted, #626976); font-size: 12px; line-height: 1.45; }
.libDialog .libErrorText { margin: 0; color: #b42318; font-size: 12.5px; line-height: 1.45; overflow-wrap: anywhere; }
.libDialog .libAlert {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--border, #dde2ea);
  border-radius: 10px;
  background: var(--soft, #f5f7fa);
  color: var(--ink, #21232a);
  font-size: 12.5px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.libDialog .libAlert.isError {
  border-color: #e3a49e;
  background: #fdf3f2;
  background: color-mix(in srgb, #d92d20 7%, var(--paper, #fff));
  color: #8f1c12;
  color: color-mix(in srgb, #b42318 72%, var(--ink, #21232a));
}
.libDialog .libToolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.libDialog .libCount { margin: 0; color: var(--muted, #626976); font-size: 12.5px; line-height: 1.4; }
.libDialog .libList { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.libDialog .libItem {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 12px;
  margin: 0;
  padding: 11px 12px;
  border: 1px solid var(--border, #dde2ea);
  border-radius: 13px;
  background: var(--paper, #fff);
}
.libDialog .libSwatch {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  background: var(--lib-swatch, var(--brand, #335ed9));
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}
.libDialog .libSwatch::after {
  content: "";
  width: 14px;
  height: 14px;
  border-radius: 5px;
  background: var(--paper, #fff);
  opacity: 0.86;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
}
.libDialog .libInfo { min-width: 0; }
.libDialog .libName {
  margin: 0;
  color: var(--ink, #21232a);
  font-size: 13.5px;
  font-weight: 670;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.libDialog .libMeta {
  margin: 3px 0 0;
  color: var(--muted, #626976);
  font-size: 12px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.libDialog .libActions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px; }
.libDialog .libEmpty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  padding: 28px 18px;
  border: 1px dashed var(--border, #dde2ea);
  border-radius: 14px;
  background: var(--soft, #f5f7fa);
  text-align: center;
}
.libDialog .libEmptyTitle { margin: 0; color: var(--ink, #21232a); font-size: 14px; font-weight: 660; line-height: 1.35; }
.libDialog .libEmptyText {
  margin: 0;
  max-width: 40ch;
  color: var(--muted, #626976);
  font-size: 12.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.libDialog .libSnapshot {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
  margin: 0;
  padding: 11px 12px;
  border: 1px solid var(--border, #dde2ea);
  border-radius: 12px;
  background: var(--soft, #f5f7fa);
}
.libDialog .libSnapshot .libSwatch { width: 32px; height: 32px; border-radius: 9px; }
.libDialog .libSnapshotText { min-width: 0; }
.libDialog .libSnapshotTitle {
  margin: 0;
  color: var(--ink, #21232a);
  font-size: 13px;
  font-weight: 650;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.libDialog .libSnapshot .libMeta { margin-top: 2px; }
.libDialog .libText { margin: 0; color: var(--ink, #21232a); font-size: 13px; line-height: 1.55; overflow-wrap: anywhere; }
@keyframes libDialogIn {
  from { opacity: 0; transform: translateY(6px) scale(0.995); }
  to { opacity: 1; transform: none; }
}
@keyframes libBackdropIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@media (max-width: 700px) {
  .libDialog { width: calc(100vw - 24px); max-height: calc(100vh - 24px); max-height: calc(100dvh - 24px); }
  .libDialog.libCompact { width: calc(100vw - 24px); }
  .libDialog .libDialogCard { max-height: calc(100vh - 24px); max-height: calc(100dvh - 24px); border-radius: 16px; }
  .libDialog .libHead { padding: 17px 14px 13px 18px; }
  .libDialog .libBody { gap: 12px; padding: 16px 18px 18px; }
  .libDialog .libFoot { padding: 12px 18px; }
  .libDialog .libItem { grid-template-columns: auto minmax(0, 1fr); gap: 9px 10px; padding: 10px; }
  .libDialog .libActions { grid-column: 1 / -1; justify-content: flex-start; }
  .libDialog .libBtnSm { min-height: 36px; }
  .libDialog .libInput { height: 44px; font-size: 16px; }
}
@media (max-width: 440px) {
  .libDialog .libHead { padding: 15px 10px 12px 14px; }
  .libDialog .libBody { padding: 14px 14px 16px; }
  .libDialog .libFoot { padding: 11px 14px; }
  .libDialog .libFootNote { display: none; }
  .libDialog .libActions { gap: 5px; }
  .libDialog .libBtnSm { padding: 0 9px; font-size: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .libDialog .libDialogCard, .libDialog[open]::backdrop { animation: none; }
  .libDialog .libBtn, .libDialog .libClose { transition: none; }
}
`;

  function getThemes() {
    try {
      if (typeof themes !== 'undefined' && Array.isArray(themes)) return themes;
    } catch (error) { /* unavailable */ }
    try {
      if (typeof window !== 'undefined' && Array.isArray(window.themes)) return window.themes;
    } catch (error) { /* unavailable */ }
    return [];
  }

  function getTrades() {
    try {
      if (typeof trades !== 'undefined' && trades && typeof trades === 'object' && !Array.isArray(trades)) return trades;
    } catch (error) { /* unavailable */ }
    try {
      if (typeof window !== 'undefined' && window.trades && typeof window.trades === 'object' && !Array.isArray(window.trades)) return window.trades;
    } catch (error) { /* unavailable */ }
    return null;
  }

  function getNotice() {
    try {
      if (typeof notice === 'function') return notice;
    } catch (error) { /* unavailable */ }
    try {
      if (typeof window !== 'undefined' && typeof window.notice === 'function') return window.notice;
    } catch (error) { /* unavailable */ }
    return null;
  }

  function getLoadPreset() {
    try {
      if (typeof loadPreset === 'function') return loadPreset;
    } catch (error) { /* unavailable */ }
    try {
      if (typeof window !== 'undefined' && typeof window.loadPreset === 'function') return window.loadPreset;
    } catch (error) { /* unavailable */ }
    return null;
  }

  function notify(text) {
    const show = getNotice();
    if (!show) return;
    try { show(text); } catch (error) { /* ignore */ }
  }

  function themeName(id) {
    const names = getThemes();
    const name = names && typeof names[id] === 'string' ? names[id].trim() : '';
    return name || studioFr.presets_323 + (id + 1);
  }

  function tradeName(key) {
    const map = getTrades();
    const label = map && typeof map[key] === 'string' ? map[key].trim() : '';
    return label || String(key);
  }

  function modeName(mode) {
    return MODE_NAMES[mode] || '—';
  }

  function draftMeta(draft) {
    return themeName(draft.id) + ' · ' + tradeName(draft.trade) + ' · ' + modeName(draft.mode);
  }

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function isPlainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto === null || proto === Object.prototype) return true;
    const constructor = Object.prototype.hasOwnProperty.call(proto, 'constructor') ? proto.constructor : null;
    return typeof constructor === 'function' &&
      Function.prototype.toString.call(constructor) === Function.prototype.toString.call(Object);
  }

  function isIntInRange(value, min, max) {
    return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
  }

  function draftError(value) {
    if (!isPlainObject(value)) return studioFr.presets_324;
    if(!hasOwn(value,'symbols'))value.symbols=emptySymbols();
    if(!hasOwn(value,'paint'))value.paint=emptyPaint();
    if(!validSymbols(value.symbols)||!value.paint||Object.keys(value.paint).length!==paletteKeys.length||!paletteKeys.every(k=>value.paint[k]===''||hex8(value.paint[k])))return studioFr.presets_325;
    if(!hasOwn(value,'order')&&Array.isArray(value.items))value.order=[...value.items,...Array.from({length:8},(_,i)=>i).filter(i=>!value.items.includes(i))];
    if(!Array.isArray(value.order)||value.order.length!==8||new Set(value.order).size!==8||!value.order.every(i=>isIntInRange(i,0,7)))return 'ordre du menu invalide';
    if(!hasOwn(value,'extra'))value.extra=defaults();
    if(!validExtra(value.extra))return studioFr.presets_326;
    const keys = Object.keys(value);
    if (keys.length !== DRAFT_KEYS.length || !DRAFT_KEYS.every((key) => hasOwn(value, key))) {
      return studioFr.presets_327;
    }
    if (!isIntInRange(value.id, 0, 9)) return studioFr.presets_328;
    if (typeof value.accent !== 'string' || !/^#[0-9a-f]{6}$/i.test(value.accent)) return studioFr.presets_329;
    if (!isIntInRange(value.font, 0, 14)) return studioFr.presets_330;
    if (!isIntInRange(value.mode, 0, 2)) return studioFr.presets_331;
    if (!isIntInRange(value.density, 0, 2)) return studioFr.presets_332;
    if (!isIntInRange(value.round, 0, 30)) return studioFr.presets_333;
    const tradeMap = getTrades();
    if (!tradeMap) return studioFr.presets_334;
    if (typeof value.trade !== 'string' || !hasOwn(tradeMap, value.trade)) return studioFr.presets_335;
    if (!isIntInRange(value.wall, 0, 3)) return studioFr.presets_336;
    if (!isIntInRange(value.icon, 0, 2)) return studioFr.presets_337;
    if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 8) {
      return studioFr.presets_338;
    }
    const seen = new Set();
    for (let index = 0; index < value.items.length; index += 1) {
      const item = value.items[index];
      if (!isIntInRange(item, 0, 7) || seen.has(item)) {
        return studioFr.presets_339;
      }
      seen.add(item);
    }
    if (!isIntInRange(value.anim, 0, 35)) return studioFr.presets_340;
    if (typeof value.shadow !== 'boolean') return studioFr.presets_341;
    return '';
  }

  function copyDraft(draft) {
    return {
      id: draft.id,
      accent: draft.accent.toLowerCase(),
      font: draft.font,
      mode: draft.mode,
      density: draft.density,
      round: draft.round,
      trade: draft.trade,
      wall: draft.wall,
      icon: draft.icon,
      items: draft.items.slice(), order: draft.order.slice(), paint:{...draft.paint},symbols:draft.symbols.map(s=>({...s})),
      anim: draft.anim,
      shadow: draft.shadow, extra: JSON.parse(JSON.stringify(draft.extra))
    };
  }

  function normalizeName(value) {
    return String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function nameError(name) {
    if (!name) return studioFr.presets_342;
    if (name.length > MAX_NAME_LENGTH) return studioFr.presets_489 + MAX_NAME_LENGTH + studioFr.presets_343;
    return '';
  }

  function importNameFromFile(file) {
    let name = file && typeof file.name === 'string' ? file.name : '';
    name = normalizeName(name.replace(/\.json$/i, ''));
    if (!name) name = studioFr.presets_344;
    if (name.length > MAX_NAME_LENGTH) name = name.slice(0, MAX_NAME_LENGTH).trim();
    return name;
  }

  window.studioError = draftError;
  window.studioLibrary = rows => {
    if (!Array.isArray(rows)) return;
    for (const row of rows) if (row && typeof row.name === 'string' && !nameError(row.name) && !draftError(row.draft)) {
      presets.push({uid: nextUid++,name:row.name,draft:copyDraft(row.draft)});
    }
  };
  function storePreset(name, draft) {
    const entry = { uid: nextUid, name: name, draft: copyDraft(draft) };
    nextUid += 1;
    presets.push(entry);sendStudio('save',presets);
    return entry;
  }

  function findPreset(uid) {
    return presets.find((entry) => entry.uid === uid) || null;
  }

  function el(tag, options, children) {
    const node = document.createElement(tag);
    const opts = options || {};
    if (opts.className) node.className = opts.className;
    if (opts.id) node.id = opts.id;
    if (opts.text !== undefined && opts.text !== null) node.textContent = String(opts.text);
    if (opts.attrs) {
      Object.keys(opts.attrs).forEach((name) => {
        const value = opts.attrs[name];
        if (value === false || value === null || value === undefined) return;
        node.setAttribute(name, value === true ? '' : String(value));
      });
    }
    if (children) {
      children.forEach((child) => {
        if (child === null || child === undefined) return;
        node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
      });
    }
    return node;
  }

  function makeButton(label, className, onClick, attrs) {
    const button = el('button', { className: className, text: label, attrs: attrs });
    button.type = 'button';
    if (onClick) button.addEventListener('click', onClick);
    return button;
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE_TEXT;
    const host = document.head || document.documentElement || document.body;
    if (host) host.appendChild(style);
  }

  function ensureDialog() {
    injectStyles();
    if (dialog) return;
    dialog = el('dialog', { className: 'libDialog', attrs: { 'aria-modal': 'true' } });
    card = el('div', { className: 'libDialogCard' });
    dialog.appendChild(card);
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      closeDialog();
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        closeDialog();
      }
    });
    dialog.addEventListener('pointerdown', (event) => {
      backdropPress = event.target === dialog;
    });
    dialog.addEventListener('click', (event) => {
      const fromBackdrop = backdropPress && event.target === dialog;
      backdropPress = false;
      if (fromBackdrop) closeDialog();
    });
    const host = document.body || document.documentElement;
    if (host) host.appendChild(dialog);
  }

  function restoreLastFocus() {
    const target = lastFocus;
    lastFocus = null;
    if (!target || typeof target.focus !== 'function') return;
    const connected = target.isConnected === undefined ? document.contains(target) : target.isConnected;
    if (!connected) return;
    try {
      target.focus({ preventScroll: true });
    } catch (error) {
      try { target.focus(); } catch (fallbackError) { /* ignore */ }
    }
  }

  function closeDialog(options) {
    const opts = options || {};
    if (!dialog) return;
    const wasOpen = Boolean(dialog.open);
    activeView = '';
    activeAlert = null;
    if (!wasOpen) return;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    if (opts.restoreFocus !== false) restoreLastFocus();
  }

  function renderView(build) {
    ensureDialog();
    const wasOpen = Boolean(dialog.open);
    if (!wasOpen) {
      const active = document.activeElement;
      lastFocus = active && typeof active.focus === 'function' ? active : null;
    }
    const view = build();
    activeView = view.name || '';
    activeAlert = view.alert || null;
    dialog.classList.toggle('libCompact', Boolean(view.compact));
    while (card.firstChild) card.removeChild(card.firstChild);
    view.children.forEach((child) => {
      if (child) card.appendChild(child);
    });
    if (!wasOpen) {
      try {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      } catch (error) {
        dialog.setAttribute('open', '');
      }
    }
    if (view.focus && typeof view.focus.focus === 'function') {
      try {
        view.focus.focus({ preventScroll: true });
      } catch (error) {
        try { view.focus.focus(); } catch (fallbackError) { /* ignore */ }
      }
      if (view.focus.tagName === 'INPUT' && typeof view.focus.select === 'function') {
        try { view.focus.select(); } catch (error) { /* ignore */ }
      }
    }
  }

  function setAlert(message, tone) {
    const isError = tone === 'error';
    if (!activeAlert || !activeAlert.isConnected) {
      if (isError) notify(message);
      return;
    }
    activeAlert.textContent = message;
    activeAlert.hidden = false;
    activeAlert.setAttribute('role', isError ? 'alert' : 'status');
    activeAlert.classList.toggle('isError', isError);
    activeAlert.classList.toggle('isOk', !isError);
  }

  function reportImportError(message) {
    const text = studioFr.presets_490 + message;
    if (dialog && dialog.open && activeView === 'list' && activeAlert && activeAlert.isConnected) setAlert(text, 'error');
    else notify(text);
  }

  function buildHeader(title, description) {
    const closeButton = makeButton('×', 'libClose', () => closeDialog(), { 'aria-label': studioFr.picker_145, title: studioFr.presets_345 });
    const heading = el('h2', { id: TITLE_ID, className: 'libTitle', text: title });
    const textBlock = el('div', { className: 'libHeadText' }, [
      heading,
      description ? el('p', { id: DESC_ID, className: 'libDesc', text: description }) : null
    ]);
    const node = el('div', { className: 'libHead' }, [textBlock, closeButton]);
    dialog.setAttribute('aria-labelledby', TITLE_ID);
    if (description) dialog.setAttribute('aria-describedby', DESC_ID);
    else dialog.removeAttribute('aria-describedby');
    return { node: node, closeButton: closeButton };
  }

  function buildSnapshot(draft, title) {
    const swatch = el('span', { className: 'libSwatch', attrs: { 'aria-hidden': 'true' } });
    swatch.style.setProperty('--lib-swatch', draft.accent);
    return el('div', { className: 'libSnapshot' }, [
      swatch,
      el('div', { className: 'libSnapshotText' }, [
        el('p', { className: 'libSnapshotTitle', text: title }),
        el('p', { className: 'libMeta', text: draftMeta(draft) })
      ])
    ]);
  }

  function openNameView(mode, payload) {
    const isSave = mode === 'save';
    const entry = payload && payload.entry ? payload.entry : null;
    const draft = isSave ? payload.draft : entry.draft;
    renderView(() => {
      const header = buildHeader(
        isSave ? studioFr.presets_346 : studioFr.presets_347,
        isSave
          ? studioFr.presets_348
          : studioFr.presets_349
      );
      const form = el('div', { className: 'libForm', attrs: { role: 'form' } });
      const body = el('div', { className: 'libBody' });
      if (isSave) body.appendChild(buildSnapshot(draft, studioFr.presets_491));
      const label = el('label', { className: 'libLabel', attrs: { for: 'libNameInput' }, text: studioFr.presets_350 });
      const input = el('input', {
        id: 'libNameInput',
        className: 'libInput',
        attrs: {
          type: 'text',
          maxlength: MAX_NAME_LENGTH,
          placeholder: studioFr.presets_351,
          autocomplete: 'off',
          spellcheck: 'false',
          'aria-required': 'true',
          'aria-describedby': 'libNameHint'
        }
      });
      input.value = isSave ? '' : entry.name;
      const hint = el('p', {
        id: 'libNameHint',
        className: 'libHint',
        text: studioFr.presets_352 + MAX_NAME_LENGTH + studioFr.presets_353
      });
      const error = el('p', { id: 'libNameError', className: 'libErrorText', attrs: { role: 'alert', hidden: true } });
      body.appendChild(el('div', { className: 'libField' }, [label, input, hint, error]));
      const cancelButton = makeButton(studioFr.app_43, 'libBtn', () => closeDialog());
      const submitButton = makeButton(isSave ? studioFr.presets_354 : studioFr.presets_355, 'libBtn libBtnPrimary', null);
      submitButton.type = 'button';
      const foot = el('div', { className: 'libFoot' }, [cancelButton, submitButton]);
      form.appendChild(body);
      form.appendChild(foot);

      function showError(message) {
        error.textContent = message;
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', 'libNameHint libNameError');
        input.focus({ preventScroll: true });
      }

      function clearError() {
        if (error.hidden) return;
        error.hidden = true;
        error.textContent = '';
        input.removeAttribute('aria-invalid');
        input.setAttribute('aria-describedby', 'libNameHint');
      }

      input.addEventListener('input', clearError);
      // The isolated editor intentionally has no permission to submit forms.
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault();
          submitButton.click();
        }
      });
      submitButton.addEventListener('click', (event) => {
        event.preventDefault();
        const name = normalizeName(input.value);
        const problem = nameError(name);
        if (problem) {
          showError(problem);
          return;
        }
        if (isSave) {
          const saved = storePreset(name, draft);
          closeDialog({ restoreFocus: false });
          restoreLastFocus();
          notify(studioFr.presets_356 + saved.name + studioFr.presets_357);
          return;
        }
        const target = findPreset(entry.uid);
        if (!target) {
          closeDialog({ restoreFocus: false });
          restoreLastFocus();
          notify(studioFr.presets_358);
          return;
        }
        target.name = name;
        sendStudio('save', presets);
        showList({
          focusUid: target.uid,
          focusAction: 'rename',
          notice: studioFr.presets_359 + name + studioFr.presets_535,
          noticeTone: 'ok'
        });
      });
      return { name: isSave ? 'save' : 'rename', compact: true, children: [header.node, form], focus: input, alert: null };
    });
  }

  function openConfirmView(entry) {
    renderView(() => {
      const header = buildHeader(studioFr.presets_360, studioFr.presets_361);
      const body = el('div', { className: 'libBody' }, [
        buildSnapshot(entry.draft, studioFr.presets_362),
        el('p', { className: 'libText' }, [
          studioFr.presets_363,
          el('strong', { text: entry.name }),
          studioFr.presets_364
        ])
      ]);
      const cancelButton = makeButton(studioFr.app_43, 'libBtn', () => showList({ focusUid: entry.uid, focusAction: 'delete' }));
      const confirmButton = makeButton(studioFr.presets_365, 'libBtn libBtnDanger', () => {
        const index = presets.findIndex((item) => item.uid === entry.uid);
        if (index === -1) {
          showList({ notice: studioFr.presets_366, noticeTone: 'error' });
          return;
        }
        presets.splice(index, 1);sendStudio('save',presets);
        const nextEntry = presets[index] || presets[index - 1] || null;
        showList({
          focusUid: nextEntry ? nextEntry.uid : null,
          focusAction: 'preview',
          notice: studioFr.presets_534 + entry.name + studioFr.presets_367,
          noticeTone: 'ok'
        });
      });
      const foot = el('div', { className: 'libFoot' }, [cancelButton, confirmButton]);
      return { name: 'confirm', compact: true, children: [header.node, body, foot], focus: cancelButton, alert: null };
    });
  }

  function previewEntry(entry) {
    const problem = draftError(entry.draft);
    if (problem) {
      setAlert(studioFr.presets_368 + problem, 'error');
      return;
    }
    const load = getLoadPreset();
    if (!load) {
      setAlert(studioFr.presets_369, 'error');
      return;
    }
    try {
      load(copyDraft(entry.draft));
    } catch (error) {
      setAlert(studioFr.presets_370, 'error');
      return;
    }
    closeDialog();
    notify(studioFr.presets_371 + entry.name + studioFr.presets_372);
  }

  function showList(options) {
    const opts = options || {};
    renderView(() => {
      const count = presets.length;
      const description = count
        ? studioFr.presets_373
        : studioFr.presets_374;
      const header = buildHeader(studioFr.presets_375, description);
      const body = el('div', { className: 'libBody' });
      const alert = el('div', { className: 'libAlert', attrs: { role: opts.noticeTone === 'error' ? 'alert' : 'status' } });
      if (opts.notice) {
        alert.textContent = opts.notice;
        alert.classList.add(opts.noticeTone === 'error' ? 'isError' : 'isOk');
      } else {
        alert.hidden = true;
      }
      body.appendChild(alert);

      if (!count) {
        const empty = el('div', { className: 'libEmpty' }, [
          el('p', { className: 'libEmptyTitle', text: studioFr.presets_376 }),
          el('p', {
            className: 'libEmptyText',
            text: studioFr.presets_377
          })
        ]);
        body.appendChild(empty);
        const importButton = makeButton(studioFr.presets_492, 'libBtn libBtnPrimary', () => importFromFile());
        const closeButton = makeButton(studioFr.picker_145, 'libBtn', () => closeDialog());
        const foot = el('div', { className: 'libFoot' }, [closeButton, importButton]);
        return { name: 'list', compact: false, children: [header.node, body, foot], focus: importButton, alert: alert };
      }

      const importButton = makeButton(studioFr.presets_492, 'libBtn libBtnSm', () => importFromFile());
      body.appendChild(el('div', { className: 'libToolbar' }, [
        el('p', { className: 'libCount', text: count === 1 ? studioFr.presets_378 : count + studioFr.presets_379 }),
        importButton
      ]));

      const list = el('ul', { className: 'libList', attrs: { 'aria-label': studioFr.presets_380 } });
      const focusByUid = new Map();
      presets.forEach((entry) => {
        const swatch = el('span', { className: 'libSwatch', attrs: { 'aria-hidden': 'true' } });
        swatch.style.setProperty('--lib-swatch', entry.draft.accent);
        const previewButton = makeButton(studioFr.presets_381, 'libBtn libBtnPrimary libBtnSm', () => previewEntry(entry), {
          'aria-label': studioFr.presets_371 + entry.name + studioFr.presets_499
        });
        const renameButton = makeButton(studioFr.presets_355, 'libBtn libBtnSm', () => openNameView('rename', { entry: entry }), {
          'aria-label': studioFr.presets_382 + entry.name + studioFr.presets_499
        });
        const exportButton = makeButton(studioFr.presets_493, 'libBtn libBtnSm', () => {
          const result = downloadDraft(entry.draft);
          if (result.ok) setAlert(studioFr.presets_494 + entry.name + studioFr.presets_383, 'ok');
          else setAlert(studioFr.presets_495 + result.error, 'error');
        }, { 'aria-label': studioFr.presets_496 + entry.name + studioFr.presets_499 });
        const deleteButton = makeButton(studioFr.presets_365, 'libBtn libBtnSm libBtnQuietDanger', () => openConfirmView(entry), {
          'aria-label': studioFr.presets_363 + entry.name + studioFr.presets_499
        });
        focusByUid.set(entry.uid, {
          preview: previewButton,
          rename: renameButton,
          export: exportButton,
          delete: deleteButton
        });
        const info = el('div', { className: 'libInfo' }, [
          el('p', { className: 'libName', text: entry.name }),
          el('p', { className: 'libMeta', text: draftMeta(entry.draft) })
        ]);
        const actions = el('div', { className: 'libActions' }, [previewButton, renameButton, exportButton, deleteButton]);
        list.appendChild(el('li', { className: 'libItem' }, [swatch, info, actions]));
      });
      body.appendChild(list);
      const note = el('p', { className: 'libFootNote', text: studioFr.presets_384 });
      const closeButton = makeButton(studioFr.picker_145, 'libBtn', () => closeDialog());
      const foot = el('div', { className: 'libFoot' }, [note, closeButton]);

      let focusTarget = null;
      if (opts.focusUid !== null && opts.focusUid !== undefined) {
        const targetButtons = focusByUid.get(opts.focusUid);
        if (targetButtons) focusTarget = targetButtons[opts.focusAction] || targetButtons.preview;
      }
      if (!focusTarget) {
        const firstButtons = focusByUid.get(presets[0].uid);
        focusTarget = firstButtons ? firstButtons.preview : (importButton || closeButton);
      }
      return { name: 'list', compact: false, children: [header.node, body, foot], focus: focusTarget, alert: alert };
    });
  }

  function downloadDraft(draft) {
    const problem = draftError(draft);
    if (problem) return { ok: false, error: problem };
    const clean = copyDraft(draft);
    const filename = 'theme-kaby-' + clean.id + '.json';
    let blobUrl = '';
    try {
      const blob = new Blob([JSON.stringify(clean, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
      blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      link.rel = 'noopener';
      link.style.display = 'none';
      (document.body || document.documentElement).appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      if (blobUrl) {
        try { URL.revokeObjectURL(blobUrl); } catch (revokeError) { /* ignore */ }
      }
      return { ok: false, error: studioFr.presets_385 };
    }
    if (blobUrl) {
      setTimeout(() => {
        try { URL.revokeObjectURL(blobUrl); } catch (error) { /* ignore */ }
      }, 1000);
    }
    return { ok: true, filename: filename };
  }

  function readFileText(file) {
    if (file && typeof file.text === 'function') return file.text();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error(studioFr.presets_497));
      reader.readAsText(file);
    });
  }

  function utf8Size(text) {
    try {
      if (typeof TextEncoder === 'function') return new TextEncoder().encode(text).byteLength;
    } catch (error) { /* fallback */ }
    try {
      if (typeof Blob === 'function') return new Blob([text]).size;
    } catch (error) { /* fallback */ }
    return text.length;
  }

  async function handleImportFile(file) {
    try {
      if (file && typeof file.size === 'number' && file.size > MAX_IMPORT_BYTES) {
        reportImportError(studioFr.presets_386);
        return null;
      }
      const text = await readFileText(file);
      if (utf8Size(text) > MAX_IMPORT_BYTES) {
        reportImportError(studioFr.presets_386);
        return null;
      }
      let parsed;
      try {
        parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
      } catch (error) {
        reportImportError(studioFr.presets_387);
        return null;
      }
      const problem = draftError(parsed);
      if (problem) {
        reportImportError(studioFr.presets_388 + problem + ').');
        return null;
      }
      const entry = storePreset(importNameFromFile(file), parsed);
      if (dialog && dialog.open && activeView === 'list') {
        showList({
          focusUid: entry.uid,
          focusAction: 'preview',
          notice: studioFr.presets_534 + entry.name + studioFr.presets_389,
          noticeTone: 'ok'
        });
      } else {
        notify(studioFr.presets_534 + entry.name + studioFr.presets_390);
      }
      return entry;
    } catch (error) {
      reportImportError(studioFr.presets_391);
      return null;
    }
  }

  function importFromFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.hidden = true;
    input.setAttribute('aria-hidden', 'true');
    input.tabIndex = -1;
    let cleaned = false;
    function cleanup() {
      if (cleaned) return;
      cleaned = true;
      if (input.parentNode) input.parentNode.removeChild(input);
    }
    input.addEventListener('change', () => {
      const file = input.files && input.files.length ? input.files[0] : null;
      cleanup();
      if (file) handleImportFile(file);
    });
    input.addEventListener('cancel', cleanup);
    (document.body || document.documentElement).appendChild(input);
    try {
      input.click();
    } catch (error) {
      cleanup();
      notify(studioFr.presets_392);
      return false;
    }
    return true;
  }

  function savePreset(draft) {
    const problem = draftError(draft);
    if (problem) {
      notify(studioFr.presets_393 + problem);
      return false;
    }
    const clean = copyDraft(draft);
    openNameView('save', { draft: clean });
    return true;
  }

  function openLibrary() {
    showList();
    return true;
  }

  function exportDraft(draft) {
    const result = downloadDraft(draft);
    if (!result.ok) {
      notify(studioFr.presets_498 + result.error);
      return false;
    }
    notify(studioFr.presets_394 + result.filename + '.');
    return true;
  }

  return {
    save: savePreset,
    open: openLibrary,
    importFile: importFromFile,
    exportFile: exportDraft
  };
})();

if (typeof globalThis !== 'undefined') {
  try { globalThis.Library = Library; } catch (error) { /* ignore */ }
}
