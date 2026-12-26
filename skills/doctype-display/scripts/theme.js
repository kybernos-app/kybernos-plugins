// Same-origin screens share the product listener. Isolated prototypes opt in explicitly.
if (parent === window || frameElement) watchDocTheme();
else {
  const root = document.documentElement;
  let colors = {}, dark = QS.has('ky-dark') ? QS.get('ky-dark') === '1' : matchMedia('(prefers-color-scheme:dark)').matches;
  const paint = () => {
    root.dataset.theme = dark ? 'dark' : 'light';
    for (const key of ['--bg', ...Object.keys(SURFACES)]) root.style.removeProperty(key);
    applyDocPalette(colors);
  };
  const request = () => parent.postMessage({type:'ky-palette-request'}, '*');
  addEventListener('message', e => {
    if (e.source !== parent || !e.data) return;
    if (e.data.type === 'ky-palette-ready') return request();
    if (e.data.type === 'ky-dark' && typeof e.data.on === 'boolean') dark = e.data.on;
    else if (e.data.type === 'ky-palette') {
      colors = {};
      for (const key of ['bg-layer-1','brand-primary','label-primary','label-secondary','label-tertiary']) {
        const v = e.data.colors?.[key];
        if (typeof v === 'string' && v.length < 48 && /^(?:#[a-f\d]{6}|rgb\([\d ,.]+\))$/i.test(v) && CSS.supports('color',v)) colors[key] = v;
      }
    } else return;
    paint();
  });
  paint(); request();
}
