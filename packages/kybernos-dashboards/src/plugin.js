// src/plugin.js: body of the browser factory (assembled by scripts/build.mjs, which pastes model.mjs and chart-core.mjs
// in front of it as `model` and `chart`). In scope: `require` (DSH's module loader), `model`, `chart`.
//
// Sections, in order: css (the stylesheet and its motion), data (language, host access, the source reader), paint (charts
// as SVG strings), widgets (the React components), page (the Dashboards page, the right-pane tab, the MiniApp player),
// main (registration with DSH; the last lines return the plugin).
// ════════════════════════════════════════════════════════════════════════════
// css
// ════════════════════════════════════════════════════════════════════════════
// src/css.js: the stylesheet of the page, the pane and the player (assembled by scripts/build.mjs).
// Colours come from the DSH tokens, with a fallback; the six series hues are the only new colours (validated in both themes).
// Motion: every animation is gated by `[data-inview]` (it starts when the widget scrolls into view) and by
// `prefers-reduced-motion` (nothing moves, everything is at rest). `animation-fill-mode: both` + a paused state keep a
// widget at its start frame until it is in view, and at its final frame once the animation has played.
const CSS = `
.kbdb{--kbdb-bg:var(--dsw-alias-bg-base,#fff);--kbdb-l1:var(--dsw-alias-bg-layer-1,#fff);--kbdb-l2:var(--dsw-alias-bg-layer-2,#f5f6f7);--kbdb-l3:var(--dsw-alias-bg-layer-3,#fff);
  --kbdb-b1:var(--dsw-alias-border-l1,#0000000a);--kbdb-b2:var(--dsw-alias-border-l2,#0000001a);--kbdb-b3:var(--dsw-alias-border-l3,#0000001f);
  --kbdb-t1:var(--dsw-alias-label-primary,#0f1115);--kbdb-t2:var(--dsw-alias-label-secondary,#61666b);--kbdb-t3:var(--dsw-alias-label-tertiary,#81858c);--kbdb-t4:var(--dsw-alias-label-caption,#adb2b8);
  --kbdb-fg:var(--dsw-alias-label-primary-foreground,#fff);--kbdb-brand:var(--dsw-alias-brand-primary,#0f1115);--kbdb-accent:var(--dsw-alias-brand-primary-new-color,#4176e6);
  --kbdb-hover:var(--dsw-alias-interactive-bg-hover,#2631480f);--kbdb-hover2:var(--dsw-alias-interactive-bg-hover-accent,#26314824);
  --kbdb-err:var(--dsw-alias-state-error-primary,#ec1313);--kbdb-warn:var(--dsw-alias-state-warn-primary,#f59e0b);--kbdb-ok:var(--dsw-alias-state-success-primary,#22c55e);
  --kbdb-ok-t:var(--dsw-alias-state-success-tertiary,#e6faed);--kbdb-warn-t:var(--dsw-alias-state-warn-tertiary,#fef5e7);--kbdb-biz-t:var(--dsw-alias-state-business-tertiary,#e4edfd);
  --kbdb-bone:var(--dsw-alias-bg-skeleton,#0000000a);
  --kbdb-s1:#2a78d6;--kbdb-s2:#eb6834;--kbdb-s3:#1baf7a;--kbdb-s4:#eda100;--kbdb-s5:#e87ba4;--kbdb-s6:#4a3aa7;
  --kbdb-ease:cubic-bezier(.2,.9,.25,1);--kbdb-spring:cubic-bezier(.2,.9,.25,1.18);
  color:var(--kbdb-t1);font-size:13px;line-height:1.5;box-sizing:border-box}
body[data-ds-dark-theme] .kbdb,[data-ds-dark-theme] .kbdb{--kbdb-s1:#3987e5;--kbdb-s2:#d95926;--kbdb-s3:#199e70;--kbdb-s4:#c98500;--kbdb-s5:#d55181;--kbdb-s6:#9085e9}
.kbdb *,.kbdb *::before,.kbdb *::after{box-sizing:border-box}
.kbdb button{font:inherit;color:inherit;cursor:pointer}
/* The primary action of the gallery header is the core plugin's (kb8-primary): its colours must win over the line above. */
.kbdb .kb8-primary{color:var(--dsw-alias-label-primary-foreground)}
.kbdb button:focus-visible,.kbdb [tabindex]:focus-visible{outline:2px solid var(--kbdb-accent);outline-offset:2px}
.kbdb .kbdb-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.kbdb .kbdb-mono{font-family:var(--ds-font-family-code,ui-monospace,Menlo,monospace);font-size:11.5px}

/* page header */
.kbdb-page{display:flex;flex-direction:column;gap:14px;padding-bottom:48px;min-width:0}
.kbdb-page[data-kb="dashboards-page"]:not([data-kb-page="dashboards"] *){padding-left:20px;padding-right:20px}
.kbdb-page[data-kb="dashboards-page"]>header h1{font-size:22px;font-weight:500;line-height:1.25;letter-spacing:-.012em;overflow-wrap:anywhere;min-width:0;color:var(--dsw-alias-label-primary)}
.kbdb-crumb{display:flex;align-items:center;gap:6px;color:var(--kbdb-t3);font-size:12px;min-height:18px}
.kbdb-crumb button{border:0;background:none;padding:0;color:inherit;text-decoration:underline;text-underline-offset:3px}
.kbdb-title{margin:0;line-height:1.25;display:flex;align-items:center;gap:8px}
.kbdb-title .kbdb-rel>button{border:0;background:none;padding:0;display:inline-flex;align-items:center;gap:8px;font:inherit;letter-spacing:inherit;color:inherit}
.kbdb-title .kbdb-rel>button svg{color:var(--kbdb-t3)}
.kbdb-sub{margin:2px 0 0;color:var(--kbdb-t2);max-width:70ch}
.kbdb-ph-r{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:1 1 100%;order:3}
.kbdb-ph-r>.kbdb-crumb{margin-inline-end:auto}
.kbdb-built{display:inline-flex;align-items:center;gap:8px;color:var(--kbdb-t2);font-size:12px}
.kbdb-dot{width:8px;height:8px;border-radius:50%;background:var(--kbdb-ok);flex:none;display:inline-block}
.kbdb-dot.warn{background:var(--kbdb-warn)}.kbdb-dot.err{background:var(--kbdb-err)}
.kbdb-dot.idle{background:transparent;border:1.5px solid var(--kbdb-t3)}.kbdb-dot.pause{background:var(--kbdb-t4)}
.kbdb-dot.live{animation:kbdb-breathe 2.4s ease-in-out infinite}
.kbdb-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding-inline:14px;border-radius:16px;border:1px solid var(--kbdb-b2);background:transparent;color:var(--kbdb-t1);white-space:nowrap;transition:background-color .15s,transform .15s,box-shadow .15s}
.kbdb-btn:hover:not(:disabled){background:var(--kbdb-hover)}
.kbdb-btn:active:not(:disabled){transform:scale(.97)}
.kbdb-btn.primary{background:var(--kbdb-brand);color:var(--kbdb-fg);border-color:transparent}
.kbdb-btn.primary:hover:not(:disabled){background:var(--kbdb-brand);opacity:.88}
.kbdb-btn[aria-pressed="true"]{background:var(--kbdb-hover2)}
.kbdb-btn:disabled{opacity:.5;cursor:default}
.kbdb-btn.sm{height:26px;padding-inline:10px;font-size:12px}
.kbdb-btn .kbdb-spin{display:inline-flex}
.kbdb-btn.busy .kbdb-spin{animation:kbdb-spin .7s linear infinite}
.kbdb-ib{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:13px;border:0;background:transparent;color:var(--kbdb-t3);transition:background-color .15s,color .15s,transform .15s}
.kbdb-ib:hover{background:var(--kbdb-hover);color:var(--kbdb-t1)}
.kbdb-ib:active{transform:scale(.9)}
.kbdb-ib[aria-pressed="true"]{background:var(--kbdb-hover2);color:var(--kbdb-t1)}
.kbdb-pill{display:inline-flex;align-items:center;gap:6px;height:22px;padding-inline:8px;border-radius:11px;background:var(--kbdb-hover);color:var(--kbdb-t2);font-size:12px;white-space:nowrap}
.kbdb-pill.def{background:var(--kbdb-hover2);color:var(--kbdb-t1)}
.kbdb-pill.tpl{background:var(--kbdb-biz-t);color:var(--kbdb-t1)}
.kbdb-chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding-inline:12px;border-radius:14px;border:1px solid var(--kbdb-b2);background:transparent;font-size:12px;color:var(--kbdb-t2);white-space:nowrap}
.kbdb-chip:hover{background:var(--kbdb-hover);color:var(--kbdb-t1)}
.kbdb-chip[aria-pressed="true"]{background:var(--kbdb-hover2);color:var(--kbdb-t1)}
.kbdb-banner{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 14px;border-radius:12px;border:1px solid var(--kbdb-b2);background:var(--kbdb-warn-t)}
.kbdb-banner .sp{flex:1;min-width:0}
.kbdb-rel{position:relative;display:inline-block}
.kbdb-pop{position:absolute;z-index:40;top:calc(100% + 6px);left:0;width:min(340px,calc(100vw - 32px));max-height:min(420px,70vh);overflow:auto;padding:6px;border-radius:12px;border:1px solid var(--kbdb-b2);background:var(--kbdb-l3);box-shadow:0 12px 32px #0003;animation:kbdb-pop-in .16s var(--kbdb-ease)}
.kbdb-pop.r{left:auto;right:0}
.kbdb-pop .hd{display:block;padding:8px 8px 4px;color:var(--kbdb-t3);font-size:12px}
.kbdb-pop .o{display:flex;align-items:center;gap:8px;width:100%;padding:7px 8px;border:0;border-radius:8px;background:transparent;text-align:left;font-size:13px}
.kbdb-pop .o:hover,.kbdb-pop .o[aria-current="true"]{background:var(--kbdb-hover)}
.kbdb-pop .o .sub{margin-left:auto;color:var(--kbdb-t3);font-size:12px}
.kbdb-pop .foot{display:block;padding:8px;color:var(--kbdb-t3);font-size:12px;border-top:1px solid var(--kbdb-b1);margin-top:4px}
.kbdb-pop .src{display:flex;align-items:flex-start;gap:8px;padding:7px 8px}
.kbdb-pop .src .tx{min-width:0;flex:1}
.kbdb-pop .src .tx i{display:block;font-style:normal;color:var(--kbdb-t3);font-size:12px}

/* grid + widgets */
.kbdb-grid{container-type:inline-size;container-name:kbdb;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-auto-rows:56px;grid-auto-flow:row dense;gap:10px}
.kbdb-w{grid-column:span var(--w);grid-row:span var(--h);display:flex;flex-direction:column;min-width:0;min-height:0;position:relative;padding:12px 14px 10px;border:1px solid var(--kbdb-b2);border-radius:14px;background:var(--kbdb-l1);
  animation:kbdb-w-in .5s var(--kbdb-ease) both;animation-delay:calc(var(--wi,0) * 45ms);animation-play-state:paused;transition:box-shadow .2s,border-color .2s}
.kbdb-w[data-inview]{animation-play-state:running}
.kbdb-w:hover{border-color:var(--kbdb-b3)}
.kbdb-w.flash{animation:kbdb-w-in .5s var(--kbdb-ease) both,kbdb-ring 1.6s ease-out 1}
.kbdb-w.dragging{opacity:.45}
.kbdb-w.over{box-shadow:0 0 0 2px var(--kbdb-accent)}
.kbdb-w.resizing{box-shadow:0 0 0 2px var(--kbdb-accent);border-color:var(--kbdb-accent)}
.kbdb-wh{display:flex;align-items:center;gap:6px;min-height:26px;flex:none}
.kbdb-wh h3{margin:0;font-size:13px;font-weight:600;min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbdb-wb{flex:1;min-height:0;display:flex;flex-direction:column;margin-top:6px;min-width:0;overflow:hidden}
.kbdb-wf{display:flex;align-items:center;gap:8px;flex:none;margin-top:8px;color:var(--kbdb-t3);font-size:11.5px;min-width:0}
.kbdb-wf .sp{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbdb-wf .rt{border:0;background:none;padding:0;color:var(--kbdb-t2);text-decoration:underline;text-underline-offset:3px;font-size:11.5px}
/* the resize handle: the bottom-right corner of a widget, shown while the page is being edited and in the narrow pane */
.kbdb-resize{display:none;position:absolute;z-index:4;right:0;bottom:0;width:18px;height:18px;padding:0;border:0;border-radius:0 0 13px 0;background:transparent;color:var(--kbdb-t3);cursor:nwse-resize;touch-action:none;opacity:.7}
.kbdb-resize::after{content:"";position:absolute;right:4px;bottom:4px;width:7px;height:7px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;border-radius:0 0 2px 0}
.kbdb-edit .kbdb-resize,.kbdb-w.resizing .kbdb-resize{display:block}
.kbdb-resize:hover,.kbdb-resize:focus-visible{background:var(--kbdb-l2);color:var(--kbdb-t1);opacity:1;outline:none}
.kbdb-we{display:none;position:absolute;z-index:5;right:8px;top:8px;gap:2px;padding:2px;border-radius:14px;background:var(--kbdb-l3);border:1px solid var(--kbdb-b3);box-shadow:0 4px 12px #0002}
.kbdb-edit .kbdb-we{display:flex}
.kbdb-edit .kbdb-w{border-style:dashed;border-color:var(--kbdb-b3)}
.kbdb-edit .kbdb-w .kbdb-tools{visibility:hidden}
.kbdb-edit .kbdb-w{animation:kbdb-wiggle .5s ease-in-out 1}
.kbdb-chart{position:relative;flex:1;min-height:0;width:100%}
.kbdb-chart svg{display:block;overflow:visible}
.kbdb-chart text{fill:var(--kbdb-t2);font-size:11px;font-family:var(--dsw-font-family,inherit)}
.kbdb-chart .gl{stroke:var(--kbdb-b2);stroke-width:1}
.kbdb-chart .halo{paint-order:stroke;stroke:var(--kbdb-l1);stroke-width:3px;stroke-linejoin:round}
.kbdb-chart .hit{fill:transparent}
.kbdb-chart .hit:hover{fill:var(--kbdb-hover)}
.kbdb-legend{display:flex;flex-wrap:wrap;gap:4px 14px;color:var(--kbdb-t2);font-size:12px;margin-bottom:2px}
.kbdb-legend span{display:inline-flex;align-items:center;gap:6px;max-width:100%;white-space:nowrap;animation:kbdb-fade .4s ease both;animation-delay:calc(var(--i,0) * 60ms + 200ms)}
.kbdb-legend em{font-style:normal;min-width:0;overflow:hidden;text-overflow:ellipsis}
.kbdb-legend i{width:10px;height:10px;border-radius:3px;display:inline-block}
.kbdb-s1{fill:var(--kbdb-s1);background:var(--kbdb-s1)}.kbdb-s2{fill:var(--kbdb-s2);background:var(--kbdb-s2)}.kbdb-s3{fill:var(--kbdb-s3);background:var(--kbdb-s3)}
.kbdb-s4{fill:var(--kbdb-s4);background:var(--kbdb-s4)}.kbdb-s5{fill:var(--kbdb-s5);background:var(--kbdb-s5)}.kbdb-s6{fill:var(--kbdb-s6);background:var(--kbdb-s6)}
.kbdb-tone-ok{fill:var(--kbdb-ok);background:var(--kbdb-ok)}.kbdb-tone-err{fill:var(--kbdb-err);background:var(--kbdb-err)}.kbdb-tone-warn{fill:var(--kbdb-warn);background:var(--kbdb-warn)}.kbdb-tone-idle{fill:var(--kbdb-t3);background:var(--kbdb-t3)}.kbdb-tone-mute{fill:var(--kbdb-t4);background:var(--kbdb-t4)}
.kbdb-tonek-ok{stroke:var(--kbdb-ok)}.kbdb-tonek-err{stroke:var(--kbdb-err)}.kbdb-tonek-warn{stroke:var(--kbdb-warn)}.kbdb-tonek-idle{stroke:var(--kbdb-t3)}.kbdb-tonek-mute{stroke:var(--kbdb-t4)}
.kbdb-k1{stroke:var(--kbdb-s1)}.kbdb-k2{stroke:var(--kbdb-s2)}.kbdb-k3{stroke:var(--kbdb-s3)}.kbdb-k4{stroke:var(--kbdb-s4)}.kbdb-k5{stroke:var(--kbdb-s5)}.kbdb-k6{stroke:var(--kbdb-s6)}
.kbdb-tbl{overflow:auto;flex:1;min-height:0}
.kbdb-tbl table{width:100%;border-collapse:collapse}
.kbdb-tbl th{position:sticky;top:0;background:var(--kbdb-l1);text-align:left;font-weight:500;color:var(--kbdb-t3);font-size:12px;padding:5px 8px;border-bottom:1px solid var(--kbdb-b2)}
.kbdb-tbl td{padding:5px 8px;border-bottom:1px solid var(--kbdb-b1);font-variant-numeric:tabular-nums}
.kbdb-w[data-type="flow"] .kbdb-wb{overflow-x:auto}
.kbdb-w[data-type="missionSample"] .kbdb-wb{overflow:auto;container-type:inline-size}
.kbdb-mc{display:flex;flex-direction:column;gap:10px;overflow-wrap:anywhere;line-height:1.45;font-variant-numeric:tabular-nums}
.kbdb-mc .mc-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kbdb-mc .mc-row>span{color:var(--kbdb-t2)}
.kbdb-mc .mc-main{font-size:20px;font-weight:650;letter-spacing:-.02em}
.kbdb-mc .mc-line{display:grid;grid-template-columns:46px minmax(50px,95px) 1fr;gap:10px;border-bottom:1px solid var(--kbdb-b1);padding-bottom:5px}
.kbdb-mc time,.kbdb-mc small{color:var(--kbdb-t2);font-size:12px}
.kbdb-mc .mc-meter{height:10px;background:var(--kbdb-s3);overflow:hidden;border-radius:6px}
.kbdb-mc .mc-meter div{background:var(--kbdb-s1);height:100%}
.kbdb-mc .mc-bars{display:flex;gap:7px;align-items:end;height:68px}
.kbdb-mc .mc-bars div{flex:1;background:var(--kbdb-s1);border-radius:4px 4px 0 0}
.kbdb-mc .mc-bars div:not(:last-child){opacity:.55}
.kbdb-mc .kbdb-btn{height:auto;white-space:normal;min-height:30px;align-self:start;text-align:left}
@container (max-width:380px){.kbdb-mc .mc-line{grid-template-columns:42px 1fr;gap:3px}.kbdb-mc .mc-line span{grid-column:2}}
@container kbdb (max-width:860px){.kbdb-grid .kbdb-w[data-type="missionSample"]{grid-column:span 12;grid-row:span 4}.kbdb-grid .kbdb-w:has([data-mc="briefing"]){grid-row:span 3}.kbdb-grid .kbdb-w:has([data-mc="journal"]){grid-row:span 6}}
${operationsCSS}
.kbdb-w[data-type="flow"] .kbdb-chart{min-width:680px}
.kbdb-note-small{color:var(--kbdb-t3);font-size:11.5px;margin-top:4px}

/* heatmap, table, text card */
.kbdb-hm{transform-box:fill-box;transform-origin:50% 50%;animation:kbdb-pop .45s var(--kbdb-spring) both;animation-delay:calc(var(--c,0) * 14ms);animation-play-state:paused;transition:filter .15s}
[data-inview] .kbdb-hm{animation-play-state:running}
.kbdb-hm:hover{filter:brightness(1.3)}
.kbdb-hm0{fill:color-mix(in srgb,var(--kbdb-t3) 16%,var(--kbdb-l1))}
.kbdb-hm1{fill:color-mix(in srgb,var(--kbdb-s1) 32%,var(--kbdb-l1))}
.kbdb-hm2{fill:color-mix(in srgb,var(--kbdb-s1) 56%,var(--kbdb-l1))}
.kbdb-hm3{fill:color-mix(in srgb,var(--kbdb-s1) 80%,var(--kbdb-l1))}
.kbdb-hm4{fill:var(--kbdb-s1)}
.kbdb-hmkey{display:flex;align-items:center;justify-content:flex-end;gap:4px;margin-top:6px;color:var(--kbdb-t3);font-size:11px}
.kbdb-hmkey i{width:11px;height:11px;border-radius:3px;display:inline-block}
.kbdb-hmkey i.kbdb-hm0{background:color-mix(in srgb,var(--kbdb-t3) 16%,var(--kbdb-l1))}
.kbdb-hmkey i.kbdb-hm1{background:color-mix(in srgb,var(--kbdb-s1) 32%,var(--kbdb-l1))}
.kbdb-hmkey i.kbdb-hm2{background:color-mix(in srgb,var(--kbdb-s1) 56%,var(--kbdb-l1))}
.kbdb-hmkey i.kbdb-hm3{background:color-mix(in srgb,var(--kbdb-s1) 80%,var(--kbdb-l1))}
.kbdb-hmkey i.kbdb-hm4{background:var(--kbdb-s1)}
.kbdb-dt{overflow:auto;flex:1;min-height:0}
.kbdb-dt table{width:100%;border-collapse:collapse;font-size:13px}
.kbdb-dt th{position:sticky;top:0;z-index:1;background:var(--kbdb-l1);text-align:left;font-weight:500;color:var(--kbdb-t3);font-size:12px;padding:6px 8px;border-bottom:1px solid var(--kbdb-b2);white-space:nowrap}
.kbdb-dt th.n,.kbdb-dt td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.kbdb-dt td{padding:7px 8px;border-bottom:1px solid var(--kbdb-b1);animation:kbdb-fade .35s ease both;animation-delay:calc(var(--i,0) * 45ms)}
.kbdb-dt td .lb{display:inline-flex;align-items:center;gap:8px;min-width:0}
.kbdb-dt td .sw{width:10px;height:10px;border-radius:3px;display:inline-block;flex:none}
.kbdb-dt td.bar{background:linear-gradient(90deg,color-mix(in srgb,var(--kbdb-s1) 24%,transparent) var(--p,0%),transparent var(--p,0%))}
/* a table header is a sort button: natural -> ascending -> descending, with the arrow beside the column name */
.kbdb-sort{display:inline-flex;align-items:center;gap:4px;padding:0;border:0;background:none;font:inherit;font-size:inherit;font-weight:inherit;color:inherit;white-space:nowrap;cursor:pointer}
.kbdb-sort:hover{color:var(--kbdb-t1)}
.kbdb-sort:focus-visible{outline:2px solid var(--kbdb-accent);outline-offset:2px;border-radius:4px}
.kbdb-dt th.n .kbdb-sort{flex-direction:row-reverse}
.kbdb-sarrow{font-size:9px;line-height:1;color:var(--kbdb-t2)}
/* the compact table of the narrow pane keeps a header strip above its rows, so a click still sorts by column */
.kbdb-chead{display:flex;gap:2px;overflow-x:auto;margin-bottom:4px;padding-bottom:2px}
.kbdb-chead-c{flex:none}
.kbdb-chead .kbdb-sort{height:24px;padding:0 6px;border-radius:6px;font-size:11.5px;color:var(--kbdb-t3)}
.kbdb-chead .kbdb-sort:hover{background:var(--kbdb-hover);color:var(--kbdb-t1)}
.kbdb-chead .kbdb-sort.on{color:var(--kbdb-t1);background:var(--kbdb-l2)}
.kbdb-tw{display:flex;flex-direction:column;flex:1;min-height:0}
.kbdb-tsearch{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.kbdb-tsearch .kbdb-tin{flex:1;min-width:0;display:flex;align-items:center;gap:8px;height:32px;padding:0 6px 0 10px;border:1px solid var(--kbdb-b2);border-radius:9px;color:var(--kbdb-t3);background:var(--kbdb-l1)}
.kbdb-tsearch .kbdb-tin:focus-within{border-color:var(--kbdb-s1)}
.kbdb-tsearch input{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:13px;color:inherit}
.kbdb-tsearch input::placeholder{color:var(--kbdb-t3)}
.kbdb-tsearch input::-webkit-search-cancel-button{display:none}
.kbdb-tcount{font-size:12px;color:var(--kbdb-t3);white-space:nowrap}
.kbdb-tnores{padding:14px 8px;color:var(--kbdb-t3);font-size:13px}
.kbdb-board{display:flex;flex-direction:column;flex:1;min-height:0}
.kbdb-btools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.kbdb-seg{display:inline-flex;border:1px solid var(--kbdb-b2);border-radius:9px;overflow:hidden;background:var(--kbdb-l1);flex:none}
.kbdb-seg button{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px;border:0;background:transparent;color:var(--kbdb-t3);font:inherit;font-size:13px;cursor:pointer}
.kbdb-seg button.on{background:var(--kbdb-hover2);color:var(--kbdb-t1)}
.kbdb-bsel{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 6px 0 10px;border:1px solid var(--kbdb-b2);border-radius:9px;background:var(--kbdb-l1);color:var(--kbdb-t3);font-size:12px;flex:none}
.kbdb-bsel select{border:0;outline:0;background:transparent;font:inherit;font-size:13px;color:inherit;max-width:150px}
.kbdb-btools .kbdb-tsearch{flex:1;min-width:140px;margin-bottom:0}
.kbdb-bdates{display:block;font-size:11px;color:var(--kbdb-t3);margin-top:3px;font-style:normal}
.kbdb-thumb{width:46px;height:34px;object-fit:cover;border-radius:6px;display:block}
.kbdb-thumb-lg{width:100%;height:88px;object-fit:cover;border-radius:8px;display:block;margin-bottom:6px}
.kbdb-files{display:inline-flex;gap:5px;align-items:center;flex-wrap:wrap}
.kbdb-thumb-tx{color:var(--kbdb-t3);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:180px}
.kbdb-kpi-v.t{font-size:20px;line-height:1.3;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* chart motion */
.kbdb-bar{transform-box:fill-box;transform-origin:50% 100%;animation:kbdb-rise .6s var(--kbdb-spring) both;animation-delay:calc(var(--i,0) * 26ms + var(--s,0) * 45ms);animation-play-state:paused;transition:filter .15s,transform .15s}
[data-inview] .kbdb-bar{animation-play-state:running}
.kbdb-col:hover .kbdb-bar{filter:brightness(1.14)}
.kbdb-hbar{transform-box:fill-box;transform-origin:0 50%;animation:kbdb-grow .7s var(--kbdb-spring) both;animation-delay:calc(var(--i,0) * 55ms);animation-play-state:paused}
[data-inview] .kbdb-hbar{animation-play-state:running}
.kbdb-row:hover .kbdb-hbar{filter:brightness(1.14)}
.kbdb-val{animation:kbdb-fade .35s ease both;animation-delay:calc(var(--i,0) * 55ms + 380ms);animation-play-state:paused}
[data-inview] .kbdb-val{animation-play-state:running}
.kbdb-line{stroke-dasharray:var(--len);stroke-dashoffset:0;animation:kbdb-draw 1s var(--kbdb-ease) both;animation-play-state:paused}
[data-inview] .kbdb-line{animation-play-state:running}
.kbdb-area{animation:kbdb-fade .8s ease both;animation-delay:.45s;animation-play-state:paused}
[data-inview] .kbdb-area{animation-play-state:running}
.kbdb-end{transform-box:fill-box;transform-origin:50% 50%;animation:kbdb-pop .5s var(--kbdb-spring) both;animation-delay:.95s;animation-play-state:paused}
[data-inview] .kbdb-end{animation-play-state:running}
.kbdb-ping{transform-box:fill-box;transform-origin:50% 50%;animation:kbdb-ping 2.6s ease-out 1.5s infinite;animation-play-state:paused;opacity:0}
[data-inview] .kbdb-ping{animation-play-state:running}
.kbdb-cross{stroke:var(--kbdb-t3);stroke-width:1;stroke-dasharray:3 3;opacity:0;transition:opacity .12s}
.kbdb-cursor{opacity:0;transition:opacity .12s}
.kbdb-chart:hover .kbdb-cross,.kbdb-chart:hover .kbdb-cursor{opacity:1}
.kbdb-seg{animation:kbdb-sweep .9s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 90ms);animation-play-state:paused;transition:stroke-width .2s var(--kbdb-spring),filter .15s;fill:none}
[data-inview] .kbdb-seg{animation-play-state:running}
.kbdb-seg:hover{stroke-width:var(--tw-hover);filter:brightness(1.12)}
.kbdb-donut-c{animation:kbdb-fade .5s ease .5s both;animation-play-state:paused}
[data-inview] .kbdb-donut-c{animation-play-state:running}
.kbdb-rib{stroke-dasharray:var(--len);animation:kbdb-draw .9s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 35ms);animation-play-state:paused;fill:none;opacity:.42;transition:opacity .15s}
[data-inview] .kbdb-rib{animation-play-state:running}
.kbdb-rib:hover{opacity:.8}
.kbdb-node{transform-box:fill-box;transform-origin:50% 100%;animation:kbdb-grow-y .6s var(--kbdb-spring) both;animation-delay:calc(var(--i,0) * 40ms);animation-play-state:paused}
[data-inview] .kbdb-node{animation-play-state:running}
.kbdb-fnode{cursor:grab;transform-box:fill-box;transform-origin:50% 50%;animation:kbdb-pop .55s var(--kbdb-spring) both;animation-delay:calc(var(--i,0) * 90ms);animation-play-state:paused}
[data-inview] .kbdb-fnode{animation-play-state:running}
.kbdb-fnode:hover rect.nb{stroke:var(--kbdb-t3)}
.kbdb-fnode rect.nb{fill:var(--kbdb-l2);stroke:var(--kbdb-b3);stroke-width:1;transition:stroke .15s}
.kbdb-fnode .nt{fill:var(--kbdb-t1);font-size:13px;font-weight:600}
.kbdb-fnode .ns{fill:var(--kbdb-t3);font-size:11.5px}
.kbdb-fnode .nk{fill:var(--kbdb-t3);font-size:10.5px;letter-spacing:.05em;text-transform:uppercase}
.kbdb-fnode .st-run{animation:kbdb-breathe 1.6s ease-in-out infinite}
.kbdb-fedge{fill:none;stroke:var(--kbdb-t3);stroke-width:1.6;stroke-dasharray:var(--len);animation:kbdb-draw .8s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 90ms + 200ms);animation-play-state:paused}
[data-inview] .kbdb-fedge{animation-play-state:running}
.kbdb-fedge.f{stroke:var(--kbdb-err);stroke-dasharray:5 4;animation:kbdb-fade .6s ease both;animation-delay:calc(var(--i,0) * 90ms + 300ms)}
.kbdb-fedge.run{stroke-dasharray:6 6;animation:kbdb-march 1s linear infinite}
.kbdb-fport{fill:var(--kbdb-l1);stroke:var(--kbdb-t3);stroke-width:1.5}

/* card */
.kbdb-kpi{display:flex;flex-direction:column;flex:1;min-height:0;min-width:0;overflow:hidden}
.kbdb-kpi-h{display:flex;align-items:center;gap:10px;min-width:0;flex:none}
.kbdb-kpi-h .kbdb-kpi-v{flex:none;max-width:100%;white-space:nowrap}
.kbdb-kpi-h .kbdb-kpi-v.t{flex:0 1 auto;min-width:0}
.kbdb-kpi-g{flex:0 1 96px;min-width:0;margin-left:auto;display:flex;justify-content:flex-end;overflow:hidden}
.kbdb-kpi-g svg{flex:none}
.kbdb-kpi-v{font-size:28px;line-height:1.1;font-weight:650;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.kbdb-grid .kbdb-w[data-type="card"] .kbdb-kpi-v{font-size:24px;line-height:1.05}
.kbdb-grid .kbdb-w[data-type="card"] .kbdb-kpi-s{margin-top:2px}
.kbdb-grid .kbdb-w[data-type="card"] .kbdb-wb{margin-top:4px}
.kbdb-grid .kbdb-w[data-type="card"] .kbdb-wf{margin-top:2px}
.kbdb-kpi-s>span:last-child{min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.kbdb-kpi-s .kbdb-dot{margin-top:.4em}
.kbdb-kpi-s{display:flex;align-items:flex-start;gap:6px;margin-top:4px;line-height:1.2;color:var(--kbdb-t2);font-size:12px;animation:kbdb-rise-text .5s var(--kbdb-ease) .35s both;animation-play-state:paused}
[data-inview] .kbdb-kpi-s{animation-play-state:running}
.kbdb-kpi.warn .kbdb-kpi-v{color:var(--dsw-alias-state-warn-label,var(--kbdb-warn))}
.kbdb-spark{flex:none;overflow:visible}
.kbdb-spark polyline{fill:none;stroke:var(--kbdb-s1);stroke-width:2;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:var(--len);animation:kbdb-draw 1s var(--kbdb-ease) .15s both;animation-play-state:paused}
[data-inview] .kbdb-spark polyline{animation-play-state:running}
.kbdb-spark circle{fill:var(--kbdb-s1);stroke:var(--kbdb-l1);stroke-width:2;transform-box:fill-box;transform-origin:50% 50%;animation:kbdb-pop .5s var(--kbdb-spring) 1s both;animation-play-state:paused}
[data-inview] .kbdb-spark circle{animation-play-state:running}
.kbdb-stale{opacity:.55}
.kbdb-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:var(--kbdb-t3);text-align:center;padding:8px}
.kbdb-err-note{flex:1;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:8px;color:var(--kbdb-t2)}

/* calendar */
.kbdb-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;flex:1;min-height:0}
.kbdb-day{display:flex;flex-direction:column;gap:4px;min-width:0;padding:6px;border-radius:10px;border:1px solid var(--kbdb-b1);overflow:hidden;animation:kbdb-rise-text .45s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 50ms);animation-play-state:paused}
[data-inview] .kbdb-day{animation-play-state:running}
.kbdb-day.today{border-color:var(--kbdb-b3);background:var(--kbdb-hover);animation:kbdb-rise-text .45s var(--kbdb-ease) both,kbdb-today 3.2s ease-in-out 1s infinite;animation-delay:calc(var(--i,0) * 50ms),1s;animation-play-state:paused,paused}
[data-inview] .kbdb-day.today{animation-play-state:running,running}
.kbdb-day h4{margin:0 0 2px;display:flex;align-items:baseline;gap:5px;font-size:12px;font-weight:500;color:var(--kbdb-t2)}
.kbdb-day.today h4 b{color:var(--kbdb-t1)}
.kbdb-day h4 b{font-weight:600;font-size:13px;font-variant-numeric:tabular-nums}
.kbdb-ev{display:flex;align-items:flex-start;gap:6px;min-width:0;padding:4px 6px;border-radius:6px;font-size:11.5px;line-height:1.25;color:var(--kbdb-t1);background:var(--kbdb-l2);animation:kbdb-pop .4s var(--kbdb-spring) both;animation-delay:calc(var(--i,0) * 50ms + var(--e,0) * 70ms + 150ms);animation-play-state:paused;transition:transform .15s,box-shadow .15s}
[data-inview] .kbdb-ev{animation-play-state:running}
.kbdb-ev:hover{transform:translateY(-1px);box-shadow:0 4px 10px #0002}
.kbdb-ev .kbdb-dot{margin-top:4px}
.kbdb-ev .tx{display:flex;flex-direction:column;min-width:0}
.kbdb-ev .t{font-variant-numeric:tabular-nums;color:var(--kbdb-t3);font-size:11px}
.kbdb-ev .nm{overflow:hidden;min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.kbdb-ev.next{background:transparent;border:1px dashed var(--kbdb-b3)}
.kbdb-ev.fail{background:var(--kbdb-warn-t)}
.kbdb-more{font-size:11.5px;color:var(--kbdb-t3);padding-left:4px}
.kbdb-calkey{display:flex;gap:14px;flex-wrap:wrap;color:var(--kbdb-t3);font-size:12px;margin-bottom:8px}
.kbdb-calkey span{display:inline-flex;align-items:center;gap:6px}

/* list, kanban, carousel, notes */
.kbdb-rows{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column}
.kbdb-lrow{display:flex;align-items:flex-start;gap:10px;padding:8px 4px;border-bottom:1px solid var(--kbdb-b1);animation:kbdb-slide-in .4s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 40ms + 120ms);animation-play-state:paused;transition:background-color .15s}
[data-inview] .kbdb-lrow{animation-play-state:running}
.kbdb-lrow:hover{background:var(--kbdb-hover)}
.kbdb-lrow:last-child{border-bottom:0}
.kbdb-lrow .kbdb-dot{margin-top:5px}
.kbdb-lrow .tx{min-width:0;flex:1}
.kbdb-lrow .tx b{display:block;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbdb-lrow .tx i{display:block;font-style:normal;color:var(--kbdb-t3);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbdb-lrow .when{color:var(--kbdb-t3);font-size:12px;white-space:nowrap}
.kbdb-fchips{display:flex;gap:6px;margin-bottom:4px}
.kbdb-logo{flex:none;width:22px;height:22px;border-radius:6px;display:inline-grid;place-items:center;background:var(--kbdb-l2);border:1px solid var(--kbdb-b1);overflow:hidden;font-size:11px;font-weight:600;color:var(--kbdb-t2)}
.kbdb-logo img{width:15px;height:15px;object-fit:contain}
.kbdb-logo.lg{width:34px;height:34px;border-radius:9px}
.kbdb-logo.lg img{width:22px;height:22px}
.kbdb-lrow .kbdb-logo{margin-top:1px}
.kbdb-ap{flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;min-width:0}
.kbdb-ap .kbdb-rail{gap:12px}
.kbdb-apcard{flex:none;width:min(340px,86%);scroll-snap-align:start;display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:12px;border:1px solid var(--kbdb-b2);background:var(--kbdb-l2);animation:kbdb-slide-r .5s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 60ms + 150ms);animation-play-state:paused}
[data-inview] .kbdb-apcard{animation-play-state:running}
.kbdb-apcard .top{display:flex;gap:10px;align-items:center;min-width:0}
.kbdb-apcard .top .tx{min-width:0;flex:1}
.kbdb-apcard .top b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbdb-apcard .top i{display:block;font-style:normal;color:var(--kbdb-t3);font-size:12px}
.kbdb-apcard p{margin:0;color:var(--kbdb-t2);font-size:12.5px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.8em}
.kbdb-apcard .act{display:flex;align-items:center;gap:8px;margin-top:auto}
.kbdb-apcard .act span{color:var(--kbdb-t3);font-size:11.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbdb-apdots{display:flex;gap:5px;justify-content:center}
.kbdb-apdots button{width:6px;height:6px;min-width:0;min-height:0;padding:0;border:0;border-radius:3px;background:var(--kbdb-b3);cursor:pointer;transition:width .2s,background-color .2s}
.kbdb-apdots button[aria-current="true"]{width:16px;background:var(--kbdb-accent)}
.kbdb-apok{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;color:var(--kbdb-t3)}
.kbdb-fchips .kbdb-chip{height:24px;padding-inline:10px}
.kbdb-filters{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin:0 0 12px}
.kbdb-filter{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px}
.kbdb-filter>span{font-size:12px;color:var(--kbdb-t3,var(--kbdb-t2));margin-inline-end:2px}
.kbdb-filter .kbdb-chip{height:24px;padding-inline:10px}
.kbdb-kan{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:8px;flex:1;min-height:0}
.kbdb-kcol{display:flex;flex-direction:column;gap:6px;min-width:0;min-height:0;padding:8px;border-radius:10px;background:var(--kbdb-l2);border:1px solid var(--kbdb-b1);transition:outline-color .15s}
.kbdb-kcol.over{outline:2px dashed var(--kbdb-accent);outline-offset:-2px}
.kbdb-kcol h4{margin:0;display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--kbdb-t2)}
.kbdb-kcol h4 .n{font-weight:500;color:var(--kbdb-t3);font-variant-numeric:tabular-nums}
.kbdb-kcards{display:flex;flex-direction:column;gap:6px;overflow:auto;min-height:0;flex:1}
.kbdb-kcard{padding:7px 9px;border-radius:8px;background:var(--kbdb-l1);border:1px solid var(--kbdb-b2);font-size:12.5px;animation:kbdb-rise-text .4s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 55ms + 150ms);animation-play-state:paused;transition:transform .15s,box-shadow .15s}
[data-inview] .kbdb-kcard{animation-play-state:running}
.kbdb-kcard:hover{transform:translateY(-1px);box-shadow:0 4px 10px #0002}
.kbdb-kcard[draggable="true"]{cursor:grab}
.kbdb-kcard i{display:block;font-style:normal;color:var(--kbdb-t3);font-size:11.5px}
.kbdb-kcard.dragging{opacity:.4}
.kbdb-rail-wrap{position:relative;flex:1;min-height:0;display:flex;min-width:0}
.kbdb-rail{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;flex:1;min-width:0;padding:2px 2px 4px}
.kbdb-rail::-webkit-scrollbar{display:none}
.kbdb-dcard{flex:none;width:200px;scroll-snap-align:start;display:flex;flex-direction:column;gap:8px;padding:8px;border-radius:12px;border:1px solid var(--kbdb-b2);background:var(--kbdb-l2);text-align:left;animation:kbdb-slide-r .5s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 60ms + 150ms);animation-play-state:paused;transition:transform .2s var(--kbdb-spring),border-color .15s,box-shadow .2s}
[data-inview] .kbdb-dcard{animation-play-state:running}
.kbdb-dcard:hover{transform:translateY(-3px) scale(1.02);border-color:var(--kbdb-b3);box-shadow:0 8px 18px #0002}
.kbdb-dcard .kbdb-thumb{height:56px;width:auto;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700;color:var(--kbdb-t2);letter-spacing:.02em;text-transform:uppercase}
.kbdb-dcard b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbdb-dcard i{font-style:normal;color:var(--kbdb-t3);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbdb-w.note{padding-top:10px}
.kbdb-w.note[data-tint="amber"]{background:var(--kbdb-warn-t)}
.kbdb-w.note[data-tint="green"]{background:var(--kbdb-ok-t)}
.kbdb-w.note[data-tint="blue"]{background:var(--kbdb-biz-t)}
.kbdb-w.note[data-tint="pink"]{background:color-mix(in srgb,var(--kbdb-s5) 16%,var(--kbdb-l1))}
.kbdb-ntitle{outline:none;font-weight:600;font-size:14px;min-height:20px}
.kbdb-nbody{outline:none;flex:1;min-height:0;overflow:auto;margin-top:6px;line-height:1.55;white-space:pre-wrap}
.kbdb-ntitle:empty::before,.kbdb-nbody:empty::before{content:attr(data-ph);color:var(--kbdb-t3)}
.kbdb-tint{display:inline-flex;gap:4px;align-items:center;margin-left:auto}
.kbdb-tint button{width:16px;height:16px;border-radius:50%;border:1px solid var(--kbdb-b3);padding:0;transition:transform .15s}
.kbdb-tint button:hover{transform:scale(1.25)}
.kbdb-tint .t0{background:var(--kbdb-l1)}.kbdb-tint .t1{background:var(--kbdb-warn)}.kbdb-tint .t2{background:var(--kbdb-ok)}.kbdb-tint .t3{background:var(--kbdb-accent)}.kbdb-tint .t4{background:var(--kbdb-s5)}
.kbdb-check{display:flex;align-items:flex-start;gap:8px;padding:3px 0}
.kbdb-check button{flex:none;width:18px;height:18px;margin-top:1px;border-radius:5px;border:1.5px solid var(--kbdb-t3);background:transparent;display:flex;align-items:center;justify-content:center;padding:0;color:var(--kbdb-fg);transition:background-color .15s,transform .15s}
.kbdb-check button:active{transform:scale(.85)}
.kbdb-check.done button{background:var(--kbdb-brand);border-color:var(--kbdb-brand)}
.kbdb-check span{outline:none;flex:1;min-width:0;transition:color .2s}
.kbdb-check.done span{color:var(--kbdb-t3);text-decoration:line-through}
.kbdb-addi{align-self:flex-start;border:0;background:none;padding:4px 0;color:var(--kbdb-t2);font-size:12px}
.kbdb-addtile{grid-column:span 3;grid-row:span 2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;border:1px dashed var(--kbdb-b3);border-radius:14px;background:transparent;color:var(--kbdb-t2);text-align:center;padding:8px}
.kbdb-addtile:hover{background:var(--kbdb-hover);color:var(--kbdb-t1)}

/* gallery and states */
.kbdb-sec-h{display:flex;align-items:baseline;gap:10px;margin:14px 0 8px}
.kbdb-sec-h h2{margin:0;font-size:15px;font-weight:650}
.kbdb-sec-h span{color:var(--kbdb-t2);font-size:12px}
.kbdb-sec-h .sp{flex:1}
.kbdb-gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}
.kbdb-gcard{position:relative;display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:14px;border:1px solid var(--kbdb-b2);background:var(--kbdb-l1);text-align:left;min-width:0;animation:kbdb-w-in .45s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 50ms);transition:transform .2s var(--kbdb-spring),border-color .15s,box-shadow .2s}
.kbdb-gcard.link{cursor:pointer}
.kbdb-sug{display:flex;flex-direction:column;gap:6px;margin-bottom:18px;padding:12px 14px;border-radius:14px;border:1px dashed var(--kbdb-b3);background:var(--kbdb-l1)}
.kbdb-sug-h{display:flex;align-items:center;gap:4px;font-size:13px}.kbdb-sug-sub{margin-inline-start:8px;font-size:12px;color:var(--kbdb-t3)}
.kbdb-sug-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--kbdb-b2)}.kbdb-sug-row:first-of-type{border-top:0}
.kbdb-sug-main{flex:1 1 300px;min-width:0}.kbdb-sug-name{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-weight:600;font-size:14px}
.kbdb-sug-desc{font-size:13px;color:var(--kbdb-t2);margin-top:2px;overflow-wrap:anywhere}.kbdb-sug-proof{font-size:12px;color:var(--kbdb-t3);margin-top:2px}.kbdb-sug-act{display:flex;gap:6px;flex:none}
.kbdb-gcard.link:hover{transform:translateY(-2px);border-color:var(--kbdb-b3);box-shadow:0 8px 18px #0002}
.kbdb-gcard.dim{opacity:.65}
.kbdb-gcard .gh{display:flex;align-items:center;gap:8px}
.kbdb-gcard h3{margin:0;font-size:15px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbdb-gcard p{margin:0;color:var(--kbdb-t2);font-size:12.5px}
.kbdb-gmini{display:grid;grid-template-columns:repeat(12,1fr);grid-auto-rows:var(--rh,7px);gap:3px;padding:8px;border-radius:10px;background:var(--kbdb-l2);height:112px;overflow:hidden;align-content:start}
.kbdb-gmini i{grid-column:span var(--w);grid-row:span var(--h);border-radius:4px;background:var(--kbdb-l1);border:1px solid var(--kbdb-b2);overflow:hidden;transition:border-color .2s,transform .25s var(--kbdb-spring)}
.kbdb-gmini i[data-type="note"]{background:var(--kbdb-warn-t);border-color:transparent}
.kbdb-gmini svg{display:block;width:100%;height:100%}
.kbdb-gmini .mi-ink{fill:var(--kbdb-t2)}
.kbdb-gmini .mi-dim{fill:var(--kbdb-t4)}
.kbdb-gmini .mi-line{stroke:var(--kbdb-t4);stroke-width:1;fill:none}
.kbdb-gcard:hover .kbdb-gmini i{border-color:var(--kbdb-t4)}
.kbdb-gcard:hover .kbdb-gmini i:nth-child(odd){transform:translateY(-1px)}
.kbdb-gmeta{display:flex;gap:6px;flex-wrap:wrap}
.kbdb-gcard .acts{display:flex;gap:8px;align-items:center;margin-top:auto}
.kbdb-gempty{padding:28px 16px;border:1px dashed var(--kbdb-b3);border-radius:14px;text-align:center;color:var(--kbdb-t2);display:flex;flex-direction:column;align-items:center;gap:10px}
.kbdb-gempty b{color:var(--kbdb-t1);font-size:15px}
.kbdb-fpop{position:fixed;z-index:9999;width:220px;padding:6px;border-radius:12px;border:1px solid var(--kbdb-b2);background:var(--kbdb-l3);box-shadow:0 12px 32px #0003;animation:kbdb-pop-in .16s var(--kbdb-ease)}
.kbdb-fpop .o{display:flex;align-items:center;gap:8px;width:100%;padding:7px 8px;border:0;border-radius:8px;background:transparent;text-align:left;font-size:13px}
.kbdb-fpop .o:hover{background:var(--kbdb-hover)}
.kbdb-bone{background:var(--kbdb-bone);border-radius:6px;animation:kbdb-shimmer 1.4s ease-in-out infinite}
.kbdb-sk{display:flex;flex-direction:column;gap:10px;flex:1;min-height:0;padding-top:4px}
.kbdb-tip{position:fixed;z-index:10000;pointer-events:none;max-width:240px;padding:6px 10px;border-radius:8px;background:var(--kbdb-l3);border:1px solid var(--kbdb-b3);box-shadow:0 6px 18px #0003;font-size:12px;color:var(--kbdb-t1)}
.kbdb-tip b{display:block;font-weight:600}
.kbdb-tip span{display:flex;align-items:center;gap:6px;color:var(--kbdb-t2)}
.kbdb-tip span i{width:8px;height:8px;border-radius:2px;display:inline-block}
.kbdb-toast{position:fixed;z-index:10001;left:50%;bottom:24px;transform:translateX(-50%);max-width:calc(100% - 32px);padding:8px 14px;border-radius:16px;background:var(--kbdb-brand);color:var(--kbdb-fg);font-size:12px;box-shadow:0 8px 24px #0004;animation:kbdb-pop-in .2s var(--kbdb-ease)}

/* the right pane */
.kbdb-pane{display:flex;flex-direction:column;height:100%;min-height:0}
.kbdb-pane-h{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid var(--kbdb-b1);flex:none}
.kbdb-pane-h .nm{font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbdb-pane-h .sp{flex:1}
.kbdb-pane-b{flex:1;min-height:0;overflow:auto;padding:10px;display:flex;flex-direction:column}
.kbdb-pane .kbdb-cal{grid-template-columns:repeat(7,minmax(92px,1fr));overflow-x:auto}

@container kbdb (max-width:760px){
  .kbdb-grid .kbdb-w{grid-column:span 6}
  .kbdb-grid .kbdb-w[data-w="12"],.kbdb-grid .kbdb-w[data-wide]{grid-column:span 12}
}
.kbdb-grid .kbdb-w[data-strip="1"]{grid-column:span 3}
.kbdb-w[data-strip="1"] .kbdb-wb{padding:0}
.kbdb-w[data-strip="1"] .kbdb-wf{display:none}
.kbdb-w[data-strip="1"] .kbdb-kpi-v{font-size:24px;line-height:1.05}
.kbdb-w[data-strip="1"] .kbdb-kpi-s{font-size:11px;margin-top:2px}
.kbdb-w[data-strip="1"] .kbdb-chart li{font-size:11px;line-height:1.15}
.kbdb-w[data-strip="1"] .kbdb-chart ul{gap:0!important}
@container kbdb (max-width:640px){
  .kbdb-grid .kbdb-w[data-strip="1"]{grid-column:span 3}
  .kbdb-w[data-strip="1"] .kbdb-legend{display:none}
  .kbdb-w[data-strip="1"] .kbdb-kpi-v{font-size:20px}
  .kbdb-w[data-strip="1"] .kbdb-wt{font-size:11px}
}
@container kbdb (max-width:480px){
  .kbdb-grid .kbdb-w,.kbdb-grid .kbdb-w[data-w="12"]{grid-column:span 12}
  .kbdb-grid .kbdb-w[data-type="card"]{grid-column:span 6}
  .kbdb-grid .kbdb-w[data-type="card"] .kbdb-wf{display:none}
  .kbdb-grid .kbdb-w[data-type="card"] .kbdb-kpi-v{font-size:24px}
  .kbdb-grid .kbdb-w[data-type="approvals"]{grid-row:span 4}
  .kbdb-cal{grid-template-columns:repeat(7,minmax(96px,1fr));overflow-x:auto}
  .kbdb-kan{grid-template-columns:repeat(var(--cols),minmax(150px,1fr));overflow-x:auto}
  .kbdb-grid .kbdb-w[data-strip="1"]{grid-column:span 3}
}

/* while a corner drag is under way, the dragged size rules the grid, even for a strip widget normally pinned to three columns */
.kbdb-grid .kbdb-w.resizing{grid-column:span var(--w)}

/* The right pane is a narrow column: one readable column of widgets, cards at the height of what they say, charts and the
   board with the height the person gave them (the resize handle), and a table that stays on one line per cell. These rules
   come after the strip and container rules on purpose: a strip widget is meant for a wide page and must not shrink to a
   quarter of a 400 px panel. */
.kbdb-pane .kbdb-grid{display:flex;flex-direction:column;gap:8px;flex:1;min-height:0;--kbdb-row:56px}
.kbdb-pane .kbdb-viewwrap{display:flex;flex-direction:column;flex:1;min-height:0}
.kbdb-pane .kbdb-grid .kbdb-w,.kbdb-pane .kbdb-grid .kbdb-w[data-w="12"],.kbdb-pane .kbdb-grid .kbdb-w[data-strip="1"]{width:100%;grid-column:auto;grid-row:auto;flex:none;padding:10px 12px 8px}
.kbdb-pane .kbdb-w[data-strip="1"] .kbdb-wf{display:none}
.kbdb-pane .kbdb-w[data-strip="1"] .kbdb-legend{display:flex}
.kbdb-pane .kbdb-w[data-strip="1"] .kbdb-chart ul{gap:4px!important}
.kbdb-pane .kbdb-w[data-strip="1"] .kbdb-chart li{font-size:12px;line-height:1.2}
/* a card is as tall as its title, its number and its line: the pane used to hold it at two 56 px rows with a hole under the number */
.kbdb-pane .kbdb-grid .kbdb-w[data-type="card"]{height:auto;padding:8px 12px 9px}
/* at its two-row default a card stays as tall as its text; dragged taller it follows the row like any widget */
.kbdb-pane .kbdb-grid .kbdb-w[data-type="card"]:not([data-h="2"]){min-height:calc(var(--h) * 50px)}
.kbdb-pane .kbdb-grid .kbdb-w[data-type="card"] .kbdb-wh{min-height:22px}
.kbdb-pane .kbdb-grid .kbdb-w[data-type="card"] .kbdb-wb{margin-top:2px}
.kbdb-pane .kbdb-grid .kbdb-w[data-type="card"] .kbdb-kpi-v,.kbdb-pane .kbdb-w[data-strip="1"] .kbdb-kpi-v{font-size:26px;line-height:1.12}
.kbdb-pane .kbdb-grid .kbdb-w[data-type="card"] .kbdb-kpi-s,.kbdb-pane .kbdb-w[data-strip="1"] .kbdb-kpi-s{font-size:12px;margin-top:2px}
/* charts keep a compact row step (50 px, a phone-like density), which the resize handle changes live */
.kbdb-pane .kbdb-grid .kbdb-w[data-type="chart"],.kbdb-pane .kbdb-grid .kbdb-w[data-type="calendar"],.kbdb-pane .kbdb-grid .kbdb-w[data-type="carousel"],.kbdb-pane .kbdb-grid .kbdb-w[data-type="approvals"]{height:calc(var(--h) * 50px)}
/* the board, the list and the table take the rest of the panel: they are the widgets one scrolls and reads through */
.kbdb-pane .kbdb-grid .kbdb-w[data-type="board"],.kbdb-pane .kbdb-grid .kbdb-w[data-type="list"],.kbdb-pane .kbdb-grid .kbdb-w[data-type="table"]{flex:1 1 0;height:auto;min-height:max(360px,calc(var(--h) * 58px))}
.kbdb-pane .kbdb-resize{display:block;width:24px;height:24px;cursor:ns-resize;opacity:.55}
.kbdb-pane .kbdb-w:hover .kbdb-resize{opacity:1}
.kbdb-pane .kbdb-kan{grid-template-columns:repeat(var(--cols),minmax(168px,1fr));overflow-x:auto}
.kbdb-pane .kbdb-kcol h4{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-pane .kbdb-kcol h4 .n{flex:none;margin-left:auto}
.kbdb-pane .kbdb-btools{gap:6px;margin-bottom:6px}
.kbdb-pane .kbdb-btools .kbdb-seg button{height:28px;padding:0 8px;font-size:12px;white-space:nowrap}
.kbdb-pane .kbdb-bsel{white-space:nowrap}
.kbdb-pane .kbdb-bsel select,.kbdb-pane .kbdb-tsearch .kbdb-tin{height:28px;font-size:12px}
.kbdb-pane .kbdb-btools .kbdb-tsearch{min-width:120px}
.kbdb-pane .kbdb-chead .kbdb-sort{white-space:nowrap}
.kbdb-pane .kbdb-dt table{table-layout:fixed;min-width:520px}
.kbdb-pane .kbdb-dt th,.kbdb-pane .kbdb-dt td{padding:4px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-pane .kbdb-dt th{height:28px}
.kbdb-pane .kbdb-dt td{height:30px}
.kbdb-pane .kbdb-dt col{width:84px}
.kbdb-pane .kbdb-dt col:first-child{width:54px}
.kbdb-pane .kbdb-dt col[data-type="number"]{width:60px}
.kbdb-pane .kbdb-dt col[data-type="files"]{width:56px}
.kbdb-pane .kbdb-dt col[data-type="date"],.kbdb-pane .kbdb-dt col[data-type="time"]{width:88px}
.kbdb-pane .kbdb-dt col.wide{width:auto}
.kbdb-clist{display:flex;flex-direction:column;min-height:0;overflow:auto;flex:1}
.kbdb-clrow{display:flex;align-items:center;gap:8px;padding:6px 4px;border-bottom:1px solid var(--kbdb-b1);min-width:0;animation:kbdb-fade .3s ease both;animation-delay:calc(var(--i,0) * 30ms)}
.kbdb-clrow .tx{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.kbdb-clrow .tx b{font-weight:500;font-size:13px;line-height:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-clrow .tx .mt{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--kbdb-t2);font-size:11.5px;line-height:16px}
.kbdb-clthumb{flex:none;width:40px;height:28px;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:6px;background:var(--kbdb-l2)}
.kbdb-clthumb .kbdb-thumb{max-width:40px;max-height:28px;border-radius:5px}
.kbdb-clthumb .kbdb-thumb-tx{display:none}
.kbdb-pane .kbdb-donut.narrow{flex-direction:column}
.kbdb-pane-note{margin:0 0 8px;padding:6px 9px;border-radius:9px;border:1px solid var(--kbdb-b2);background:var(--kbdb-l2);color:var(--kbdb-t2);font-size:12px}
/* a donut with its key below, when the chart is too narrow for a ring and a column of names side by side */
.kbdb-donut{display:flex;align-items:center;gap:16px}
.kbdb-donut.narrow{flex-direction:column;align-items:stretch;gap:8px}
.kbdb-donut.narrow .kbdb-donut-ring{margin:0 auto}
.kbdb-donut-key{list-style:none;margin:0;padding:0;flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.kbdb-donut-key .kbdb-legend{align-items:flex-start}
.kbdb-donut-key .kbdb-legend>span:first-child{align-items:flex-start}
.kbdb-donut-key .kbdb-legend i{flex:none;margin-top:2px}
.kbdb-donut-key .kbdb-donut-label{min-width:0;white-space:normal;overflow-wrap:anywhere;line-height:1.35}

@keyframes kbdb-w-in{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}
@keyframes kbdb-rise{from{transform:scaleY(0);opacity:.2}to{transform:scaleY(1);opacity:1}}
@keyframes kbdb-grow{from{transform:scaleX(0);opacity:.2}to{transform:scaleX(1);opacity:1}}
@keyframes kbdb-grow-y{from{transform:scaleY(0)}to{transform:scaleY(1)}}
@keyframes kbdb-draw{from{stroke-dashoffset:var(--len)}to{stroke-dashoffset:0}}
@keyframes kbdb-sweep{from{stroke-dasharray:0 var(--circ)}to{stroke-dasharray:var(--seg) var(--circ)}}
@keyframes kbdb-fade{from{opacity:0}to{opacity:1}}
@keyframes kbdb-pop{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:scale(1)}}
@keyframes kbdb-pop-in{from{opacity:0;transform:translateY(-4px) scale(.97)}to{opacity:1;transform:none}}
@keyframes kbdb-ping{0%{opacity:.55;transform:scale(1)}70%,100%{opacity:0;transform:scale(3.2)}}
@keyframes kbdb-rise-text{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes kbdb-slide-in{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
@keyframes kbdb-slide-r{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}
@keyframes kbdb-march{to{stroke-dashoffset:-24}}
@keyframes kbdb-breathe{0%,100%{opacity:1}50%{opacity:.45}}
@keyframes kbdb-today{0%,100%{box-shadow:0 0 0 0 transparent}50%{box-shadow:0 0 0 3px var(--kbdb-hover2)}}
@keyframes kbdb-ring{0%{box-shadow:0 0 0 0 var(--kbdb-accent)}35%{box-shadow:0 0 0 4px var(--kbdb-accent)}100%{box-shadow:0 0 0 0 transparent}}
@keyframes kbdb-spin{to{transform:rotate(360deg)}}
@keyframes kbdb-shimmer{0%,100%{opacity:1}50%{opacity:.55}}
@keyframes kbdb-wiggle{0%,100%{transform:none}30%{transform:rotate(-.35deg)}70%{transform:rotate(.35deg)}}

@media (max-width:600px){
  .kbdb-page[data-kb="dashboards-page"]:not([data-kb-page="dashboards"] *){padding-left:16px;padding-right:16px}
  .kbdb-page[data-kb="dashboards-page"]>header h1{font-size:17px;font-weight:500}
}
@media (prefers-reduced-motion:reduce){
  .kbdb *,.kbdb *::before,.kbdb *::after{animation:none!important;transition:none!important}
  .kbdb-ping{display:none}
}
/* the activity look (kaby-activity): icon chips, ranked channels, journal rows and drawer, run dots, tiles, rules, sample data */
.kbdb-ic{flex:none;width:26px;height:26px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;background:var(--kbdb-l2);color:var(--kbdb-t2)}
.kbdb-ic.t1{background:color-mix(in srgb,var(--kbdb-s1) 16%,transparent);color:var(--kbdb-s1)}
.kbdb-ic.t3{background:color-mix(in srgb,var(--kbdb-s3) 16%,transparent);color:var(--kbdb-s3)}
.kbdb-ic.t4{background:color-mix(in srgb,var(--kbdb-s4) 16%,transparent);color:var(--kbdb-s4)}
.kbdb-ic.terr{background:color-mix(in srgb,var(--kbdb-err) 14%,transparent);color:var(--kbdb-err)}
.kbdb-wh .kbdb-ic{width:24px;height:24px}
.kbdb-chl{display:flex;flex-direction:column;gap:2px;flex:1;min-height:0;overflow:auto}
.kbdb-chr{display:grid;grid-template-columns:26px minmax(64px,auto) minmax(0,1fr) 40px;gap:10px;align-items:center;padding:4px 0}
.kbdb-chr .nm{font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-chr .n{text-align:right;font-variant-numeric:tabular-nums;color:var(--kbdb-t2);font-size:12px}
.kbdb-rbar{height:8px;border-radius:999px;background:var(--kbdb-bone);overflow:hidden}
.kbdb-rbar i{display:block;height:100%;border-radius:999px;background:var(--kbdb-s1);transform-origin:left;animation:kbdb-grow .7s var(--kbdb-ease) both}
.kbdb-qchips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px}
.kbdb-qchips .kbdb-chip{height:24px;padding-inline:10px;font-size:11.5px}
.kbdb-qchips .kbdb-chip small{color:var(--kbdb-t3);font-size:11px}
.kbdb-jr{display:grid;grid-template-columns:44px 26px minmax(0,1fr) auto;gap:10px;align-items:center;padding:7px 6px;border-radius:10px;border:0;background:transparent;text-align:left;width:100%;color:inherit;animation:kbdb-slide-in .4s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 30ms + 100ms);animation-play-state:paused}
[data-inview] .kbdb-jr{animation-play-state:running}
.kbdb-jr+.kbdb-jr{border-top:1px solid var(--kbdb-b1)}
.kbdb-jr:hover{background:var(--kbdb-hover)}
.kbdb-jr .tm{font-size:11.5px;color:var(--kbdb-t3);font-variant-numeric:tabular-nums;white-space:nowrap}
.kbdb-jr .ti{display:block;font-size:13px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-jr .su{display:flex;gap:6px;align-items:center;font-size:11.5px;color:var(--kbdb-t3);margin-top:1px;white-space:nowrap;overflow:hidden}
.kbdb-jr .su .kbdb-logo{width:18px;height:18px;border-radius:5px}
.kbdb-jr .su .kbdb-logo img{width:12px;height:12px}
.kbdb-spill{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;line-height:18px;padding:1px 8px;border-radius:999px;background:var(--kbdb-l2);color:var(--kbdb-t2);white-space:nowrap}
.kbdb-spill::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--kbdb-t3)}
.kbdb-spill.ok::before{background:var(--kbdb-ok)}.kbdb-spill.wait::before{background:var(--kbdb-warn)}.kbdb-spill.bad::before{background:var(--kbdb-err)}
.kbdb-au{display:grid;grid-template-columns:26px minmax(0,1fr) auto;gap:10px;align-items:center;padding:7px 0}
.kbdb-au+.kbdb-au{border-top:1px solid var(--kbdb-b1)}
.kbdb-au .nm{display:block;font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-au .nx{display:block;font-size:11.5px;color:var(--kbdb-t3)}
.kbdb-rdots{display:flex;gap:3px}
.kbdb-rdots i{width:7px;height:14px;border-radius:2px;background:var(--kbdb-ok)}
.kbdb-rdots i.f{background:var(--kbdb-err)}.kbdb-rdots i.wn{background:var(--kbdb-warn)}.kbdb-rdots i.no{background:var(--kbdb-b3)}
.kbdb-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;overflow:auto;min-height:0;align-content:start}
.kbdb-tile{display:flex;gap:8px;align-items:center;padding:8px;border-radius:10px;border:1px solid var(--kbdb-b2);background:var(--kbdb-l2);min-width:0;animation:kbdb-slide-in .4s var(--kbdb-ease) both;animation-delay:calc(var(--i,0) * 35ms + 100ms);animation-play-state:paused}
[data-inview] .kbdb-tile{animation-play-state:running}
.kbdb-tile.dim{opacity:.55}
.kbdb-tile .tx{min-width:0;flex:1}
.kbdb-tile .nm{display:block;font-size:12.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-tile .n{display:block;font-size:11.5px;color:var(--kbdb-t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-av{flex:none;width:28px;height:28px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;font-weight:600;font-size:13px}
.kbdb-rules{display:flex;flex-direction:column;overflow:auto;min-height:0}
.kbdb-rule{display:flex;gap:10px;align-items:flex-start;padding:7px 0;font-size:12.5px;line-height:17px}
.kbdb-rule+.kbdb-rule{border-top:1px solid var(--kbdb-b1)}
.kbdb-rule svg{color:var(--kbdb-ok);flex:none;margin-top:1px}
.kbdb-scrim{position:fixed;inset:0;background:#0003;z-index:60;animation:kbdb-fade .2s both}
.kbdb-drawer{position:fixed;top:0;right:0;bottom:0;width:400px;max-width:92vw;background:var(--kbdb-l1);border-left:1px solid var(--kbdb-b2);z-index:61;display:flex;flex-direction:column;animation:kbdb-drawer-in .28s var(--kbdb-ease) both;box-shadow:-8px 0 24px #0002}
.kbdb-drawer .dh{display:flex;gap:10px;align-items:center;padding:16px 18px;border-bottom:1px solid var(--kbdb-b2)}
.kbdb-drawer .dh h4{margin:0;font-size:14px;flex:1;line-height:19px;min-width:0;overflow-wrap:anywhere}
.kbdb-drawer .db{padding:16px 18px;overflow:auto;display:flex;flex-direction:column;gap:14px}
.kbdb-kv{display:grid;grid-template-columns:120px minmax(0,1fr);gap:6px 10px;font-size:12.5px;margin:0}
.kbdb-kv dt{color:var(--kbdb-t3)}.kbdb-kv dd{margin:0;overflow-wrap:anywhere;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.kbdb-why{font-size:12.5px;line-height:18px;color:var(--kbdb-t2);background:var(--kbdb-l2);border-radius:10px;padding:10px 12px}
.kbdb-sample{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 12px;padding:9px 12px;border-radius:12px;border:1px dashed var(--kbdb-warn);background:var(--kbdb-warn-t);font-size:12.5px;color:var(--kbdb-t1)}
.kbdb-sample b{font-weight:600}
.kbdb-sample span{flex:1;min-width:200px;color:var(--kbdb-t2)}
.kbdb-filters .kbdb-samplechip{margin-inline-start:auto}
.kbdb-samplechip[aria-pressed="true"]{background:var(--kbdb-warn-t);border-color:var(--kbdb-warn)}
/* who does what, live (kaby.flow) and what Kaby saves you (kaby.gain) */
.kbdb-lv,.kbdb-gain{display:flex;flex-direction:column;gap:8px;flex:1;min-height:0}
.kbdb-lvbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
@container kbdb (max-width:480px){.kbdb-lv .kbdb-vseg .l{display:none}}
.kbdb-vseg{display:inline-flex;padding:2px;border-radius:10px;background:var(--kbdb-l2);gap:2px;flex-wrap:wrap}
.kbdb-vseg button{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px;border:0;border-radius:8px;background:transparent;font-size:12px;color:var(--kbdb-t2)}
.kbdb-vseg button:hover{color:var(--kbdb-t1)}
.kbdb-vseg button.on{background:var(--kbdb-l1);color:var(--kbdb-t1);box-shadow:0 1px 2px #0002}
.kbdb-lvcount{flex:1;min-width:0;font-size:11.5px;color:var(--kbdb-t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-lvon{display:inline-flex;align-items:center;gap:6px}
.kbdb-lvsd{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--kbdb-ok);flex:none}
.kbdb-lvsd.wait{background:var(--kbdb-warn)}.kbdb-lvsd.bad{background:var(--kbdb-err)}
.kbdb-lvsd.run{background:var(--kbdb-accent);animation:kbdb-breathe 1.4s infinite}
.kbdb-lvviz{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:10px;flex:1;min-height:260px}
.kbdb-lvscene{position:relative;min-height:260px;border-radius:12px;background:radial-gradient(circle at 50% 45%,var(--kbdb-l1),var(--kbdb-l2));overflow:hidden}
.kbdb-lvcv{position:absolute;inset:0;width:100%;height:100%;display:block}
.kbdb-lvfeed{display:flex;flex-direction:column;gap:2px;min-height:0;overflow:auto;border-radius:12px;background:var(--kbdb-l2);padding:8px}
.kbdb-lvfeed .fh{display:flex;align-items:center;gap:6px;font-size:12px;padding:2px 4px 6px}
.kbdb-lvfeed .fh b{font-weight:600;flex:1}
.kbdb-lvwait{font-size:12px;color:var(--kbdb-t3);padding:6px 4px;line-height:17px}
.kbdb-lvfi{display:grid;grid-template-columns:24px minmax(0,1fr);gap:8px;align-items:start;padding:6px 4px;border-radius:8px}
.kbdb-lvfi .kbdb-ic{width:24px;height:24px}
.kbdb-lvfi.new{animation:kbdb-slide-in .45s var(--kbdb-ease) both;background:var(--kbdb-l1)}
.kbdb-lvfi.bad{background:color-mix(in srgb,var(--kbdb-err) 8%,transparent)}.kbdb-lvfi.wait{background:var(--kbdb-warn-t)}
.kbdb-lvfi .tx{min-width:0}
.kbdb-lvfi .ti{display:block;font-size:12.5px;line-height:17px;overflow-wrap:anywhere}
.kbdb-lvfi .mt{display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:11px;color:var(--kbdb-t3);margin-top:2px}
.kbdb-lvfi .mt .kbdb-logo,.kbdb-lvnd .mb .kbdb-logo{width:16px;height:16px;border-radius:4px}
.kbdb-lvfi .mt .kbdb-logo img,.kbdb-lvnd .mb .kbdb-logo img{width:11px;height:11px}
.kbdb-lvlg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11.5px;color:var(--kbdb-t3)}
.kbdb-lvlg span{display:inline-flex;align-items:center;gap:5px}
.kbdb-lvlg .note{flex-basis:100%}
.kbdb-lvtree{position:relative;display:grid;grid-template-columns:150px minmax(0,1fr) minmax(0,1.15fr);gap:8px 56px;align-items:center;min-height:260px;padding:6px 2px;overflow:auto}
.kbdb-lvlinks{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.kbdb-lvlinks path{fill:none;stroke:var(--kbdb-b3);stroke-width:1.4}
.kbdb-lvroot{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;padding:12px 8px;border-radius:14px;background:var(--kbdb-l1);border:1px solid var(--kbdb-b2)}
.kbdb-lvroot .big{width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--kbdb-accent);color:var(--kbdb-fg);font-weight:700;font-size:18px;box-shadow:0 0 0 6px color-mix(in srgb,var(--kbdb-accent) 16%,transparent)}
.kbdb-lvroot small{font-size:11px;color:var(--kbdb-t3)}
.kbdb-lvcol{position:relative;display:flex;flex-direction:column;gap:6px;min-width:0}
.kbdb-lvnd{display:flex;align-items:center;gap:8px;padding:6px 9px;border-radius:10px;background:var(--kbdb-l1);border:1px solid var(--kbdb-b2);min-width:0}
.kbdb-lvnd .tx{flex:1;min-width:0;display:flex;flex-direction:column}
.kbdb-lvnd.ag{padding:4px 9px}.kbdb-lvnd.ag .tx{flex-direction:row;align-items:center;gap:8px}.kbdb-lvnd.ag .nm{flex:0 1 auto}
.kbdb-lvnd .nm{font-size:12.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-lvnd .mb{display:flex;gap:3px;align-items:center;font-size:11px;color:var(--kbdb-t3);white-space:nowrap;overflow:hidden}
.kbdb-lvnd .ct{font-size:12px;color:var(--kbdb-t2);font-variant-numeric:tabular-nums}
.kbdb-lvnd.tm .kbdb-av{width:26px;height:26px}
.kbdb-gfigs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(140px,100%),1fr));gap:8px}
.kbdb-gfig{padding:10px 12px;border-radius:12px;background:var(--kbdb-l2);min-width:0}
.kbdb-gfig.big{background:var(--kbdb-ok-t)}
.kbdb-gfig .lab{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--kbdb-t2)}
.kbdb-gfig .lab .kbdb-ic{width:22px;height:22px}
.kbdb-gfig .v{font-size:22px;font-weight:600;line-height:30px;margin-top:4px;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbdb-gfig .dl{font-size:11.5px;color:var(--kbdb-t3);line-height:16px}
.kbdb-gcmp{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px 10px;align-items:center;font-size:12px}
.kbdb-gcmp .n{font-variant-numeric:tabular-nums;color:var(--kbdb-t2);text-align:right}
.kbdb-ghyp{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px;align-items:end;padding:10px;border-radius:12px;border:1px dashed var(--kbdb-b3)}
.kbdb-ghyp label{display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--kbdb-t2)}
.kbdb-ghyp input{font:inherit;font-size:13px;height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--kbdb-b3);background:var(--kbdb-l1);color:var(--kbdb-t1)}
.kbdb-gnote{margin:0;font-size:11.5px;color:var(--kbdb-t3);line-height:16px}
.kbdb-gain,.kbdb-lv{overflow:auto}
.kbdb-lvnd.ping,.kbdb-lvroot.ping{animation:kbdb-today .8s var(--kbdb-ease)}
@container kbdb (max-width:640px){.kbdb-lvviz{flex:none;grid-template-rows:300px auto;grid-template-columns:minmax(0,1fr)}.kbdb-lvfeed{max-height:220px}.kbdb-lvtree{grid-template-columns:minmax(0,1fr);gap:8px}.kbdb-lvlinks{display:none}}
@keyframes kbdb-drawer-in{from{transform:translateX(102%)}}
@container kbdb (max-width:480px){.kbdb-jr{grid-template-columns:38px 24px minmax(0,1fr)}.kbdb-jr .kbdb-spill{display:none}.kbdb-chr{grid-template-columns:24px minmax(56px,auto) minmax(0,1fr) 32px}}
`

// ════════════════════════════════════════════════════════════════════════════
// data
// ════════════════════════════════════════════════════════════════════════════
// src/data.js: language, host access and the source reader (assembled by scripts/build.mjs, in scope: `model`, `chart`).
// Every function here is total: a route that fails gives null, a source that cannot be read gives an error state,
// and nothing throws into React.
const R = '/kybernos-dashboards/'

// French is the source, English the pair; French only for a French UI, a translated language is looked up by its French text,
// and every other language (and a language not known yet) reads English.
const lang = () => {
  try { return String(typeof window.__KB_LANG_RESOLVE__ === 'function' ? window.__KB_LANG_RESOLVE__() : (document.documentElement.lang || 'en')) } catch (e) { return 'en' }
}
const kt = (fr, en) => {
  const l = lang()
  if (l === 'kybernos' || l.slice(0, 2) === 'fr') return fr
  if (l === 'en') return en
  try {
    const a = window.__KB_I18N_ACTIVE__
    if (a !== null && a !== undefined && a.dict !== null && typeof a.dict === 'object' && typeof a.dict[fr] === 'string') return a.dict[fr]
  } catch (e) { /* no dictionary: English */ }
  return en
}
/** The page's name: the word the Kybernos menu gives this row in the person's field of work (`window.__KB_DOMAIN__`, published by kybernos-plugin), else « Dashboards ». */
const pageName = () => {
  try {
    const w = window.__KB_DOMAIN__
    const l = w !== null && w !== undefined && typeof w.label === 'function' ? w.label('dashboards') : null
    if (typeof l === 'string' && l.trim() !== '') return l
  } catch (e) { /* no such seam: the default name */ }
  return kt('Tableaux de bord', 'Dashboards')
}
/** What the gallery is for. It is the first line of the « ? » card (`lead`), not a line under the title. */
const galleryLead = () => kt('Tes tableaux de bord sont des fichiers. Pars d’un modèle, ou demande à l’IA d’en construire un.', 'Your dashboards are files. Start from a preset, or ask the AI to build one.')
/** Where the Suite's Help is not there, the description stays under the title, as it always was. */
const subFallback = (cls, text) => {
  try { if (typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help) return null } catch (e) { /* draw it */ }
  return h('p', { className: cls }, text)
}
/** Redraws the page when the saved field changes (the title above follows it). */
const useDomainTick = () => {
  const set = React.useState(0)[1]
  React.useEffect(() => {
    let stop = null
    try { if (window.__KB_DOMAIN__ && typeof window.__KB_DOMAIN__.subscribe === 'function') stop = window.__KB_DOMAIN__.subscribe(() => set((n) => n + 1)) } catch (e) { stop = null }
    return () => { try { if (typeof stop === 'function') stop() } catch (e) { /* gone */ } }
  }, [])
}
/** 'fr' for a French UI, 'en' for every other language: what a date format or a weekday table is keyed by. */
const langBase = () => { const l = lang(); return l === 'kybernos' || l.slice(0, 2) === 'fr' ? 'fr' : 'en' }
const WEEKDAYS = {
  fr: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
}
const reduceMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true } catch (e) { return false } }

let SESSION_ID = ''
let GATE = null // the right-column gate (see KB-TABGATE): the tab closes itself in a chat that has no dashboard
// '' is a real answer too: the chat on screen may have no key yet, and keeping the last one made the previous
// chat's dashboard the current one (person, 2026-10-30).
// KB-PROBE-BEGIN  (the same text in every bundle that asks its host for news; test-probe-pace.mjs compares them)
// Looks for news again and again, and never has two questions in flight: with a fixed timer a slow line (a phone on Kybernos Connect) piled them up until nothing else got
// through (acceptance pass of 2026-12-22, R22-24). `look()` says true when something moved: it then looks every `lively` ms for 15 seconds, else every `rest` ms, and always
// waits four times what the last answer took. While no chat works (`__KB_BUSY__`, said by the core) nothing new can come: it rests five times longer, and looks at once when a chat
// starts or ends. A page nobody sees asks nothing, and looks at once when it is seen again. Returns the stop.
const kbProbe = (look, rest, lively) => {
  let over = false
  let busy = false
  let timer = 0
  let until = 0
  const unseen = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  const resting = () => { try { return window.__KB_BUSY__() === false ? rest * 5 : rest } catch (e) { return rest } }
  const run = async () => {
    timer = 0
    if (over || busy || unseen()) return
    busy = true
    const from = Date.now()
    let moved = false
    let late = 0
    try { moved = await Promise.race([look(), new Promise((resolve) => { late = setTimeout(() => resolve(false), 20000) })]) } catch (e) { moved = false }
    clearTimeout(late)
    busy = false
    if (moved === true) until = Date.now() + 15000
    if (!over) timer = setTimeout(run, Math.max(Date.now() < until ? lively : resting(), 4 * (Date.now() - from)))
  }
  const seen = () => { if (!unseen() && !busy) { clearTimeout(timer); void run() } }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', seen)
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('kybernos:busy', seen)
  void run()
  return () => { over = true; clearTimeout(timer); if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', seen); if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('kybernos:busy', seen) }
}
// KB-PROBE-END
const setSession = (id) => { SESSION_ID = typeof id === 'string' ? id : '' }
const sessionId = () => SESSION_ID
/** The pulse on the Dashboards row of the menu: how many suggestions of Kaby wait. The core plugin draws it from its shared store; without it, nothing happens. */
const publishWaiting = (n) => { try { if (window.__KB_MENU_STATE__ && typeof window.__KB_MENU_STATE__.set === 'function') window.__KB_MENU_STATE__.set('dashboards', { review: Number(n) > 0 ? Number(n) : 0 }) } catch (e) { /* no menu */ } }

/** The host routes of this bundle. Never throws: { status, ok, json }. */
async function api (method, path, body) {
  const url = R + path + (SESSION_ID && method === 'GET' ? (path.includes('?') ? '&' : '?') + 'session=' + encodeURIComponent(SESSION_ID) : '')
  const init = { method, credentials: 'same-origin', headers: {} }
  if (body !== undefined && body !== null) {
    init.headers['content-type'] = 'application/json'
    init.body = JSON.stringify(SESSION_ID && method === 'POST' ? Object.assign({ session: SESSION_ID }, body) : body)
  }
  try {
    const r = await fetch(url, init)
    let json = null
    try { json = await r.json() } catch (e) { json = null }
    return { status: r.status, ok: r.ok && (json === null || json.ok !== false), json: json || {} }
  } catch (e) { return { status: 0, ok: false, json: {} } }
}

// ── sources: the same-origin routes the providers ask for, read once per refresh and shared between widgets ────────────
const ROUTE_TTL = 20000
const routeCache = new Map()
function fetchRoute (req, fresh) {
  const key = req.method + ' ' + req.path + (req.body !== undefined ? JSON.stringify(req.body) : '')
  const hit = routeCache.get(key)
  if (fresh !== true && hit !== undefined && Date.now() - hit.at < ROUTE_TTL) return hit.promise
  const ctl = typeof AbortController === 'function' ? new AbortController() : null
  const timer = setTimeout(() => { try { if (ctl) ctl.abort() } catch (e) { /* settled */ } }, 9000)
  const init = { method: req.method, credentials: 'same-origin', headers: {}, signal: ctl ? ctl.signal : undefined }
  if (req.body !== undefined) { init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(req.body) }
  const promise = fetch(req.path, init)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((j) => { clearTimeout(timer); if (j === null) routeCache.delete(key); return j })
  routeCache.set(key, { at: Date.now(), promise })
  return promise
}
const clearRoutes = () => routeCache.clear()
// The figures of an open dashboard are read again on their own (recette 2026-12-22, R22-58: a row changed from the chat left the old total beside it).
const FIGURES_REFRESH_MS = 20000
const useFreshFigures = (setTick) => useEffect(() => {
  const t = setInterval(() => { if (document.hidden) return; clearRoutes(); setTick((x) => x + 1) }, FIGURES_REFRESH_MS)
  return () => clearInterval(t)
}, [])

/** Read a widget's source: { state: 'ok' | 'error', table, at, partial }. */
async function readSource (source, fresh) {
  const now = Date.now()
  const plan = model.planFor(source, now)
  const parts = {}
  let required = 0
  let failed = 0
  await Promise.all(plan.map(async (req) => {
    if (req.optional !== true) required++
    const j = await fetchRoute(req, fresh)
    if (j === null) { if (req.optional !== true) failed++ } else parts[req.key] = j
  }))
  if (required > 0 && failed >= required) return { state: 'error', table: model.buildTable(source, {}, now), at: now, partial: false }
  // a second round, for the sources whose first answers say what to ask next (the pages after the first, one board per flow); a page that fails leaves the table partial
  let partial = failed > 0
  await Promise.all(model.planNext(source, parts, now).map(async (req) => {
    const j = await fetchRoute(req, fresh)
    if (j === null) partial = true; else parts[req.key] = j
  }))
  return { state: 'ok', table: model.buildTable(source, parts, now), at: now, partial }
}

/** Dollars in the person's language: « 14,67 $ », « $14.67 ». */
function money (n) {
  const v = Number.isFinite(n) ? n : 0
  try { return new Intl.NumberFormat(langBase() === 'fr' ? 'fr-FR' : 'en-US', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' }).format(v) } catch (e) { return '$' + v.toFixed(2) }
}

/** "just now", "5 min ago", "2 h ago", "3 d ago". */
function ago (ms, now) {
  const d = Math.max(0, (now === undefined ? Date.now() : now) - ms)
  const m = Math.floor(d / 60000)
  if (d < 45000) return kt('à l’instant', 'just now')
  if (m < 60) return kt('il y a ' + Math.max(1, m) + ' min', Math.max(1, m) + ' min ago')
  if (m < 1440) return kt('il y a ' + Math.floor(m / 60) + ' h', Math.floor(m / 60) + ' h ago')
  return kt('il y a ' + Math.floor(m / 1440) + ' j', Math.floor(m / 1440) + ' d ago')
}

/** Open a new chat with a ready message (the core listens for this event; nothing is sent until the person sends it). */
function askAI (text) {
  try { window.dispatchEvent(new CustomEvent('kb-open-chat-text', { detail: { text } })); return true } catch (e) { return false }
}
const createMessage = () => "Using the skill 'dashboard-builder', create a dashboard."
const improveMessage = (name, id) => "Using the skill 'dashboard-builder', improve the dashboard '" + name + "' (id: " + id + ')'
const addMessage = (name, id) => "Using the skill 'dashboard-builder', add a widget to the dashboard '" + name + "' (id: " + id + '): '

/** Times are read in the person's working zone: dates and times of day alike ("14 déc. 17:24"), whatever the device's own zone. */
const PARIS_TZ = 'Europe/Paris'
/** Epoch milliseconds of a number, an ISO string or a Date; NaN otherwise. */
function timeMsOf (value) {
  if (typeof value === 'number') return value
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'string' && value !== '') return Date.parse(value)
  return NaN
}
/** An hour in Paris: « 17:24 » (or « 17:24:05 »), whatever the device's own zone; accepts epoch ms, an ISO string or a Date. */
function parisTimeOf (value, withSeconds) {
  const ms = timeMsOf(value)
  if (!Number.isFinite(ms)) return ''
  try {
    return new Intl.DateTimeFormat('fr-FR', Object.assign({ timeZone: PARIS_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, withSeconds === true ? { second: '2-digit' } : {})).format(new Date(ms))
  } catch (e) {
    const d = new Date(ms); const p = (x) => String(x).padStart(2, '0')
    return p(d.getHours()) + ':' + p(d.getMinutes()) + (withSeconds === true ? ':' + p(d.getSeconds()) : '')
  }
}
function tzDay (ms) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: PARIS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms))
    const g = (k) => Number((parts.find((x) => x.type === k) || {}).value)
    if (g('year') > 0) return Date.UTC(g('year'), g('month') - 1, g('day'))
  } catch (e) { /* fall through to the local day */ }
  const d = new Date(ms)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
}
/** A "when" cell: Paris time, in the words of the page ("Today 07:30", "Hier 02:00", "lun. 12 oct. 07:30"). */
function fmtWhen (value, type, now) {
  if (value === '' || value === undefined || value === null) return ''
  if (type !== 'time' && type !== 'date') return String(value)
  // A date-only value is a calendar day, not an instant: parse it at noon UTC so no device timezone (UTC+2 and east) shifts the day.
  const raw = String(value)
  const ms = Date.parse(type === 'date' ? (/^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw + 'T12:00:00Z' : raw + 'T00:00:00') : raw)
  if (!Number.isFinite(ms)) return String(value)
  const d = new Date(ms); const n = new Date(now === undefined ? Date.now() : now)
  const p = (x) => String(x).padStart(2, '0')
  const days = Math.round((tzDay(n.getTime()) - tzDay(ms)) / 86400000)
  let hm = ''
  if (type === 'time') {
    hm = ' ' + parisTimeOf(ms)
  }
  if (days === 0) return kt('Aujourd’hui', 'Today') + hm
  if (days === 1) return kt('Hier', 'Yesterday') + hm
  try { return d.toLocaleDateString(kt('fr-FR', 'en-GB'), { timeZone: PARIS_TZ, weekday: 'short', day: 'numeric', month: 'short' }) + hm } catch (e) { return model.dayKey(ms) + hm }
}

// ════════════════════════════════════════════════════════════════════════════
// paint
// ════════════════════════════════════════════════════════════════════════════
// src/paint.js: charts as SVG strings (assembled by scripts/build.mjs, in scope: `model` and `chart`).
// Pure: data and a size in, markup out, so the visual check and the tests can run them without a browser.
// The motion is in the CSS (css.js): a painter only sets the custom properties the keyframes read (--i, --s, --len, ...).
const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const hue = (k) => (k % 6) + 1
/** The fill class of series/label k: a state keeps its meaning (green done, red failed), anything else cycles the six hues. */
const fillClass = (k, tone) => (tone !== undefined ? 'kbdb-tone-' + tone : 'kbdb-s' + hue(k))
const strokeClass = (k, tone) => (tone !== undefined ? 'kbdb-tonek-' + tone : 'kbdb-k' + hue(k))
const num = (v, f) => model.formatNumber(v, f || 'number')
/** The i-th of n marks, as the multiple of 26 ms the CSS delay reads: even steps, the whole cascade capped (a 60-bar chart is not 1.5 s). */
const stagger = (i, n) => chart.staggerDelay(i, n, 26, 620) / 26

/** An x label: a day key becomes "13 Oct" in the page language, anything else is shown as it is. */
function fmtLabel (key, lang) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key))
  if (m === null) return String(key)
  try { return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short' }) } catch (e) { return String(key) }
}
const svgOpen = (W, H, label) => '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + '">'

function legendHtml (series) {
  if (series.length < 2) return ''
  // one line per name, cut with an ellipsis when the chart is narrow: the whole name is in the tooltip (the title)
  return '<div class="kbdb-legend">' + series.map((s, k) => '<span style="--i:' + k + '" title="' + esc(s.name) + '"><i class="' + fillClass(k, s.tone) + '"></i><em>' + esc(s.name) + '</em></span>').join('') + '</div>'
}

/** Stacked or grouped columns. `data` is model.chartData's answer. */
function paintColumns (data, W, H, o) {
  const opts = o || {}
  const n = data.labels.length
  const L = chart.columnsLayout({ series: data.series.map((s) => s.values), labelCount: n, W, H, mode: data.kind === 'stacked' ? 'stack' : 'group' })
  let g = ''
  for (const t of L.ticks) g += '<line class="gl" x1="' + L.plot.l + '" x2="' + (L.plot.l + L.plot.w) + '" y1="' + t.y + '" y2="' + t.y + '"/><text x="' + (L.plot.l - 6) + '" y="' + (t.y + 4) + '" text-anchor="end">' + esc(num(t.v, 'compact')) + '</text>'
  // two names that would touch are cut to the room they have (« Shortlist sent » next to « Searching » ran together on a phone); the tooltip has them whole
  const gap = L.labels.length > 1 ? L.labels[1].x - L.labels[0].x : L.plot.w
  const room = Math.max(3, Math.floor(gap / 6.4))
  for (const lb of L.labels) g += '<text x="' + lb.x + '" y="' + (H - 5) + '" text-anchor="middle">' + esc(cutText(fmtLabel(data.labels[lb.i].label, opts.lang), room)) + '</text>'
  // one <g> per column, so hovering anywhere in the band lifts its bars
  for (const hit of L.hits) {
    const bars = L.bars.filter((b) => b.i === hit.i)
    const tip = '<b>' + esc(fmtLabel(data.labels[hit.i].label, opts.lang)) + '</b>' + data.series.map((s, k) => '<span><i class="' + fillClass(k, s.tone) + '"></i>' + esc(s.name) + ' ' + esc(num(s.values[hit.i])) + '</span>').join('') + (data.series.length > 1 ? '<span>Total ' + esc(num(data.totals[hit.i])) + '</span>' : '')
    g += '<g class="kbdb-col" data-tip="' + esc(tip) + '"><rect class="hit" x="' + hit.x + '" y="' + L.plot.t + '" width="' + hit.w + '" height="' + L.plot.h + '"/>'
    for (const b of bars) {
      const cls = 'kbdb-bar ' + fillClass(b.s, data.series[b.s].tone)
      const style = ' style="--i:' + stagger(hit.i, n) + ';--s:' + b.s + '"'
      // a stack is square everywhere but at its top; grouped columns are all rounded at their data end
      const rounded = data.kind === 'stacked' ? b.top : true
      g += rounded
        ? '<path class="' + cls + '"' + style + ' d="' + chart.roundedTopPath(b.x, b.y, b.w, b.h, 4) + '"/>'
        : '<rect class="' + cls + '"' + style + ' x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '"/>'
    }
    g += '</g>'
  }
  return svgOpen(W, H, opts.label || 'Columns') + g + '</svg>'
}

/** Ranked horizontal bars with the value at the tip. */
function paintBars (data, W, H, o) {
  const opts = o || {}
  const values = data.series[0].values
  // The words of the rows get the room they need, up to two fifths of the chart: « Hand-poured soy candle » is read whole, not as « Hand-poured s… » (the tooltip had it, the page did not).
  const longest = Math.max(1, ...data.labels.map((l) => String(l.label).length))
  // In a narrow pane the label column takes its share of the width, not a fixed 96 px that left the bars a sliver and their
  // ticks (0, 20, 40, 60) on top of each other.
  const chars = Math.max(6, Math.min(longest, Math.floor((W * 0.4) / 6.2)))
  const labelW = Math.max(44, Math.min(Math.round(W * 0.42), Math.round(chars * 6.2 + 14)))
  const L = chart.hbarsLayout({ values, W, H, labelW })
  let g = ''
  // a tick label needs 30 px of its own: below that, every other one is dropped (the bar values still give the scale)
  let lastTickX = -1e9
  for (const t of L.ticks) {
    g += '<line class="gl" x1="' + t.x + '" x2="' + t.x + '" y1="' + L.plot.t + '" y2="' + (L.plot.t + L.plot.h) + '"/>'
    if (t.x - lastTickX < 30) continue
    lastTickX = t.x
    g += '<text x="' + t.x + '" y="' + (H - 3) + '" text-anchor="middle">' + esc(num(t.v, 'compact')) + '</text>'
  }
  L.bars.forEach((b, i) => {
    const lab = data.labels[i]
    const tip = '<b>' + esc(lab.label) + '</b><span>' + esc(num(b.v)) + (data.unit ? ' ' + esc(data.unit) : '') + '</span>'
    g += '<g class="kbdb-row" data-tip="' + esc(tip) + '"><rect class="hit" x="0" y="' + r(b.y - (L.rowH - b.h) / 2) + '" width="' + W + '" height="' + L.rowH + '"/>'
      + '<text x="' + (L.plot.l - 8) + '" y="' + (b.y + b.h - 3) + '" text-anchor="end" style="fill:var(--kbdb-t1)">' + esc(cutText(lab.label, chars)) + '</text>'
      + (b.w > 0 ? '<path class="kbdb-hbar ' + (lab.tone !== undefined ? fillClass(i, lab.tone) : 'kbdb-s' + (lab.other ? 6 : 1)) + '" style="--i:' + stagger(i, L.bars.length) + '" d="' + chart.roundedRightPath(b.x, b.y, b.w, b.h, 4) + '"/>' : '')
      + '<text class="kbdb-val" style="--i:' + stagger(i, L.bars.length) + ';fill:var(--kbdb-t1)" x="' + r(b.x + b.w + 6) + '" y="' + (b.y + b.h - 3) + '">' + esc(num(b.v, 'compact')) + '</text></g>'
  })
  return svgOpen(W, H, opts.label || 'Bars') + g + '</svg>'
}
const r = (v) => Math.round(v * 10) / 10
const cutText = (s, n) => { const t = String(s); return t.length > n ? t.slice(0, n - 1) + '…' : t }

/** Lines or areas, with an end marker and a crosshair the page moves on hover (data-cx / data-cy). */
function paintLine (data, W, H, area, o) {
  const opts = o || {}
  const n = data.labels.length
  const L = chart.lineLayout({ series: data.series.map((s) => s.values), labelCount: n, W, H })
  let g = ''
  for (const t of L.ticks) g += '<line class="gl" x1="' + L.plot.l + '" x2="' + (L.plot.l + L.plot.w) + '" y1="' + t.y + '" y2="' + t.y + '"/><text x="' + (L.plot.l - 6) + '" y="' + (t.y + 4) + '" text-anchor="end">' + esc(num(t.v, 'compact')) + '</text>'
  for (const lb of L.labels) g += '<text x="' + lb.x + '" y="' + (H - 5) + '" text-anchor="middle">' + esc(fmtLabel(data.labels[lb.i].label, opts.lang)) + '</text>'
  g += '<line class="kbdb-cross" x1="0" x2="0" y1="' + L.plot.t + '" y2="' + L.baseline + '"/>'
  L.lines.forEach((l) => {
    const k = hue(l.s)
    if (area && l.areaD !== '') g += '<path class="kbdb-area kbdb-s' + k + '" fill-opacity=".12" d="' + l.areaD + '"/>'
    if (l.d !== '') g += '<path class="kbdb-line kbdb-k' + k + '" style="--len:' + l.length + '" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="' + l.d + '"/>'
  })
  for (const e of L.end) {
    const k = hue(e.s)
    g += '<circle class="kbdb-ping kbdb-s' + k + '" cx="' + e.x + '" cy="' + e.y + '" r="4"/>'
      + '<circle class="kbdb-end kbdb-s' + k + '" cx="' + e.x + '" cy="' + e.y + '" r="4" stroke-width="2" style="stroke:var(--kbdb-l1)"/>'
      + '<text class="kbdb-val" x="' + (e.x + 10) + '" y="' + (e.y + 4) + '" style="fill:var(--kbdb-t1);font-weight:600">' + esc(num(e.v, 'compact')) + '</text>'
  }
  g += '<circle class="kbdb-cursor kbdb-s1" cx="0" cy="0" r="4.5" stroke-width="2" style="stroke:var(--kbdb-l1)" data-cursor="1"/>'
  for (const hit of L.hits) {
    const tip = '<b>' + esc(fmtLabel(data.labels[hit.i].label, opts.lang)) + '</b>' + data.series.map((s, k) => '<span><i class="kbdb-s' + hue(k) + '"></i>' + esc(s.name) + ' ' + esc(num(s.values[hit.i])) + '</span>').join('')
    const p = L.lines[0].points[hit.i]
    g += '<rect class="hit" x="' + hit.x + '" y="' + L.plot.t + '" width="' + hit.w + '" height="' + L.plot.h + '" data-tip="' + esc(tip) + '" data-cx="' + (p ? p.x : 0) + '" data-cy="' + (p ? p.y : 0) + '"/>'
  }
  return svgOpen(W, H, opts.label || 'Line') + g + '</svg>'
}

/** A donut with the total in the middle (the page counts it up) and slices that move out on hover. */
function paintDonut (data, size, o) {
  const opts = o || {}
  const L = chart.donutLayout({ values: data.series[0].values, size, thickness: Math.max(12, Math.round(size / 9)) })
  let g = ''
  L.segs.forEach((s, k) => {
    const lab = data.labels[s.i]
    const tip = '<b>' + esc(lab.label) + '</b><span>' + esc(num(s.v)) + (data.unit ? ' ' + esc(data.unit) : '') + ' · ' + s.pct + '%</span>'
    g += '<circle class="kbdb-seg ' + (lab.tone !== undefined ? strokeClass(k, lab.tone) : 'kbdb-k' + (lab.other ? 6 : hue(k))) + '" cx="' + L.cx + '" cy="' + L.cy + '" r="' + L.r + '" stroke-width="' + L.thickness + '" '
      + 'stroke-dashoffset="' + (-s.offset) + '" '
      + 'style="--i:' + k + ';--seg:' + s.len + ';--circ:' + L.circ + ';--tw-hover:' + (L.thickness + 4) + 'px" stroke-dasharray="' + s.len + ' ' + L.circ + '" data-tip="' + esc(tip) + '"/>'
  })
  // the first slice starts at 12 o'clock: the circles stroke from 3 o'clock, so the group is turned, not each circle
  g = '<g transform="rotate(-90 ' + L.cx + ' ' + L.cy + ')">' + g + '</g>'
  g += '<text class="kbdb-donut-c" x="' + L.cx + '" y="' + (L.cy + 2) + '" text-anchor="middle" style="fill:var(--kbdb-t1);font-size:' + Math.round(size / 8) + 'px;font-weight:650" data-total="' + L.total + '">' + esc(num(L.total, 'compact')) + '</text>'
    + '<text class="kbdb-donut-c" x="' + L.cx + '" y="' + (L.cy + Math.round(size / 8) + 4) + '" text-anchor="middle" style="font-size:11px">' + esc(opts.caption || '') + '</text>'
  return svgOpen(size, size, opts.label || 'Donut') + g + '</svg>'
}

/** A calendar heatmap: a square per day, a week per column, each pops in from the left. `data` is model.chartData's answer. */
function paintHeatmap (data, W, H, o) {
  const opts = o || {}
  const L = chart.heatmapLayout({ keys: data.labels.map((l) => l.key), values: data.totals, W, H })
  let g = ''
  for (const c of L.cells) {
    const tip = '<b>' + esc(fmtLabel(c.key, opts.lang)) + '</b><span>' + esc(num(c.v)) + (data.unit ? ' ' + esc(data.unit) : '') + '</span>'
    g += '<rect class="kbdb-hm kbdb-hm' + c.level + '" style="--c:' + Math.min(c.col, 60) + '" x="' + c.x + '" y="' + c.y + '" width="' + c.s + '" height="' + c.s + '" rx="' + Math.max(2, Math.round(c.s * 0.2)) + '" data-tip="' + esc(tip) + '"/>'
  }
  return svgOpen(W, Math.max(1, Math.ceil(L.height)), opts.label || 'Heatmap') + g + '</svg>'
}

/** A sankey: ribbons drawn from the left, nodes growing, labels fading in. `sk` is model.sankeyData's answer. */
function paintSankey (sk, W, H, o) {
  const opts = o || {}
  const L = chart.sankeyLayout({ cols: sk.cols, links: sk.links, W, H })
  let g = ''
  L.links.forEach((l, i) => {
    const a = sk.cols[l.a[0]][l.a[1]]; const b = sk.cols[l.b[0]][l.b[1]]
    const tip = '<b>' + esc(a.name) + ' → ' + esc(b.name) + '</b><span>' + esc(num(l.v)) + (opts.unit ? ' ' + esc(opts.unit) : '') + '</span>'
    g += '<path class="kbdb-rib kbdb-k' + hue(l.a[1]) + '" style="--i:' + i + ';--len:' + l.length + '" stroke-width="' + l.w + '" d="' + l.d + '" data-tip="' + esc(tip) + '"/>'
  })
  L.nodes.forEach((n, i) => {
    const left = n.c === 0
    g += '<rect class="kbdb-node kbdb-s' + hue(n.i) + '" style="--i:' + i + '" x="' + n.x + '" y="' + n.y + '" width="' + n.w + '" height="' + n.h + '" rx="2"/>'
      + '<text class="halo kbdb-val" style="--i:' + i + ';fill:var(--kbdb-t1)" x="' + (left ? n.x - 8 : n.x + n.w + 8) + '" y="' + r(n.y + n.h / 2 + 4) + '" text-anchor="' + (left ? 'end' : 'start') + '">' + esc(cutText(n.name, 16)) + ' <tspan style="fill:var(--kbdb-t3)">' + esc(num(n.v, 'compact')) + '</tspan></text>'
  })
  return svgOpen(W, H, opts.label || 'Sankey') + g + '</svg>'
}

/** A flow: nodes pop in one after the other, edges draw themselves, a running step breathes and its edge marches. */
function paintFlow (wd, o) {
  const opts = o || {}
  const byId = {}
  wd.nodes.forEach((n) => { byId[n.id] = n })
  const NW = chart.FLOW_NODE.w; const NH = chart.FLOW_NODE.h
  let g = ''
  wd.edges.forEach((e, i) => {
    const a = byId[e[0]]; const b = byId[e[1]]
    if (a === undefined || b === undefined) return
    const p = chart.flowEdgePath(a, b)
    const running = a.s === 'run' || b.s === 'run'
    g += '<path class="kbdb-fedge' + (e[2] === 'f' ? ' f' : '') + (running && e[2] !== 'f' ? ' run' : '') + '" style="--i:' + i + ';--len:' + p.length + '" d="' + p.d + '"/>'
    if (e[2] === 'f') g += '<text x="' + p.mx + '" y="' + (p.my - 6) + '" text-anchor="middle" style="font-size:11px">' + esc(opts.failLabel || 'on failure') + '</text>'
  })
  wd.nodes.forEach((n, i) => {
    const col = n.s === 'ok' ? 'var(--kbdb-ok)' : n.s === 'warn' ? 'var(--kbdb-warn)' : n.s === 'fail' ? 'var(--kbdb-err)' : n.s === 'run' ? 'var(--kbdb-accent)' : 'var(--kbdb-t3)'
    // the position is an outer group: the entrance animation sets a CSS transform on the node, which would replace a translate()
    g += '<g transform="translate(' + n.x + ',' + n.y + ')"><g class="kbdb-fnode" data-nid="' + esc(n.id) + '" style="--i:' + i + '">'
      + '<rect class="nb" width="' + NW + '" height="' + NH + '" rx="12"/>'
      + '<circle class="kbdb-fport" cx="0" cy="' + NH / 2 + '" r="4.5"/><circle class="kbdb-fport" cx="' + NW + '" cy="' + NH / 2 + '" r="4.5"/>'
      + '<text class="nk" x="14" y="17">' + esc(filterWord(n.k)) + '</text>'
      + '<circle class="' + (n.s === 'run' ? 'st-run' : '') + '" cx="' + (NW - 16) + '" cy="13" r="4" style="fill:' + (n.s === 'idle' ? 'transparent' : col) + ';stroke:' + col + ';stroke-width:1.5"/>'
      + '<text class="nt" x="14" y="35">' + esc(cutText(n.t, 22)) + '</text><text class="ns" x="14" y="50">' + esc(cutText(n.sub, 28)) + '</text></g></g>'
  })
  return '<svg class="kbdb-flowsvg" viewBox="0 0 960 220" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(opts.label || 'Flow') + '">' + g + '</svg>'
}

/** The sparkline of a card: a polyline that draws itself and an end dot that pops. */
function paintSpark (values, w, h) {
  const pts = chart.sparkPoints(values, w, h)
  if (pts.length < 2) return ''
  let len = 0
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
  const last = pts[pts.length - 1]
  return '<svg class="kbdb-spark" width="' + w + '" height="' + h + '" aria-hidden="true"><polyline style="--len:' + Math.ceil(len) + '" points="' + pts.map((p) => p.x + ',' + p.y).join(' ') + '"/><circle cx="' + last.x + '" cy="' + last.y + '" r="4"/></svg>'
}

// ════════════════════════════════════════════════════════════════════════════
// widgets
// ════════════════════════════════════════════════════════════════════════════
// src/widgets.js: the widgets as React components (assembled by scripts/build.mjs, in scope: React, `model`, `chart`, the
// painters of paint.js and the helpers of data.js).
const React = require('react')
const h = React.createElement
const { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } = React

/* ── icons ── */
const ICONS = {
  vtree: '<rect x="2" y="6" width="3.5" height="4" rx="1"/><rect x="10.5" y="2.5" width="3.5" height="3" rx="1"/><rect x="10.5" y="10.5" width="3.5" height="3" rx="1"/><path d="M5.5 8h2.5M8 4v8M8 4h2.5M8 12h2.5"/>',
  vneural: '<circle cx="3" cy="4" r="1.4"/><circle cx="3" cy="12" r="1.4"/><circle cx="8" cy="8" r="1.6"/><circle cx="13" cy="4" r="1.4"/><circle cx="13" cy="12" r="1.4"/><path d="M4.3 4.6 6.6 7.3M4.3 11.4 6.6 8.7M9.4 7.3l2.3-2.7M9.4 8.7l2.3 2.7"/>',
  vflow: '<path d="M2 4c5 0 6 4 12 4M2 12c5 0 6-4 12-4"/><path d="M2 8h12"/>',
  plus: '<path d="M8 3v10M3 8h10"/>', chev: '<path d="M4 6l4 4 4-4"/>', refresh: '<path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3"/>',
  table: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2 6.5h12M6.5 6.5V13"/>', grip: '<path d="M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01" stroke-width="2.4"/>',
  board: '<rect x="2" y="3" width="3.4" height="10" rx="1"/><rect x="6.3" y="3" width="3.4" height="10" rx="1"/><rect x="10.6" y="3" width="3.4" height="10" rx="1"/>',
  calendar: '<rect x="2.5" y="3" width="11" height="10.5" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3M5 9.5h2M9 9.5h2M5 12h2"/>',
  phone: '<path d="M5.5 2.5l1.5 3-1.5 1a7 7 0 0 0 3.5 3.5l1-1.5 3 1.5-.5 2.5A1.5 1.5 0 0 1 11 13.5 10 10 0 0 1 2.5 5a1.5 1.5 0 0 1 1.5-1.5z"/>', monitor: '<rect x="2" y="3" width="12" height="8" rx="1.5"/><path d="M6 14h4M8 11v3"/>', chat: '<path d="M3 3.5h10a1 1 0 0 1 1 1V10a1 1 0 0 1-1 1H7l-3 2.5V11H3a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z"/>',
  x: '<path d="M4 4l8 8M12 4l-8 8"/>', check: '<path d="M3.5 8.5l3 3 6-7"/>', left: '<path d="M10 3l-5 5 5 5"/>', right: '<path d="M6 3l5 5-5 5"/>',
  minus: '<path d="M3.5 8h9"/>', pencil: '<path d="M3 13l.6-2.8 7.2-7.2a1.4 1.4 0 0 1 2 2L5.6 12.2 3 13Z"/>',
  db: '<ellipse cx="8" cy="4" rx="5" ry="2"/><path d="M3 4v4c0 1.1 2.2 2 5 2s5-.9 5-2V4M3 8v4c0 1.1 2.2 2 5 2s5-.9 5-2V8"/>',
  more: '<path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.4"/>', star: '<path d="M8 2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13l.7-4L2.2 6.3l4-.6L8 2Z"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/>',
  archive: '<rect x="2" y="3" width="12" height="3.5" rx="1"/><path d="M3.5 6.5V12a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V6.5M6.5 9h3"/>',
  eyeoff: '<path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4Z"/><circle cx="8" cy="8" r="1.8"/><path d="M3 13L13 3"/>',
  spark: '<path d="M8 2l1.3 3.2L12.5 6.5 9.3 7.8 8 11 6.7 7.8 3.5 6.5l3.2-1.3L8 2ZM12.5 10.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4Z"/>',
  clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>', undo: '<path d="M3.5 6.5h6a3.2 3.2 0 0 1 0 6.4H6M3.5 6.5 6 4M3.5 6.5 6 9"/>',
  ext: '<path d="M9 3h4v4M13 3 7.5 8.5M6 4H4a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-2"/>', menu: '<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>',
  money: '<path d="M10.5 5.2C10 4.4 9.1 4 8 4c-1.5 0-2.5.8-2.5 1.9C5.5 8.6 10.5 7.3 10.5 10c0 1.2-1.1 2-2.5 2-1.2 0-2.2-.5-2.7-1.3M8 2.5V4M8 12v1.5"/>',
  alert: '<path d="M8 2.5 14 13H2L8 2.5Z"/><path d="M8 6.5v3M8 11.3h.01"/>', auto: '<path d="M12.5 6A4.8 4.8 0 0 0 3.6 5.2M3.5 10a4.8 4.8 0 0 0 8.9.8"/><path d="M3.3 2.8v2.6h2.6M12.7 13.2v-2.6h-2.6"/>',
  wa: '<path d="M3 13l.8-2.6A5.2 5.2 0 1 1 5.6 12.2L3 13Z"/><path d="M6.3 6.2c.2 1.5 1.5 2.9 3.2 3.4l.8-.8 1 .5"/>', tg: '<path d="M13.5 3 2.5 7.4l3.8 1.3M13.5 3l-2 10-5.2-4.3M13.5 3 6.3 8.7v3.3l1.8-1.7"/>',
  sun: '<circle cx="8" cy="8" r="2.6"/><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1"/>', cloud: '<path d="M4.5 12.5a3 3 0 0 1-.3-6 4 4 0 0 1 7.7 1A2.5 2.5 0 0 1 11.5 12.5Z"/>',
}
// a channel of the activity sources, as an icon and in the person's words
const CHANNEL_ICON = { chat: 'chat', phone: 'phone', whatsapp: 'wa', telegram: 'tg', automation: 'auto', wake: 'sun', assistant: 'spark', other: 'cloud' }
const channelName = (c) => ({ chat: kt('Chat', 'Chat'), phone: kt('Téléphone', 'Phone'), whatsapp: 'WhatsApp', telegram: 'Telegram', automation: kt('Automatisation', 'Automation'), wake: kt('Réveil de Kaby', 'Kaby wake-up'), assistant: kt('Assistant', 'Assistant'), other: kt('Ordinateur cloud', 'Cloud computer') })[c] || c
const Ic = (name, size) => h('svg', { width: size || 16, height: size || 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: ICONS[name] || '' } })

/* ── hooks ── */

/** True once the element has been on screen; also sets [data-inview], which starts its CSS animations. */
function useInView (ref) {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (el === null || el === undefined) return undefined
    const go = () => { try { el.setAttribute('data-inview', '1') } catch (e) { /* detached */ } setSeen(true) }
    if (reduceMotion() || typeof IntersectionObserver !== 'function') { go(); return undefined }
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { go(); io.disconnect(); break } }, { threshold: 0.12 })
    io.observe(el)
    // a widget nobody scrolls to (a thumbnail, a screenshot, a print) must not stay at its start frame
    const late = setTimeout(() => { go(); io.disconnect() }, 3500)
    return () => { clearTimeout(late); io.disconnect() }
  }, [])
  return seen
}

/** The size of an element, kept up to date. */
function useSize (ref) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (el === null || el === undefined) return undefined
    const read = () => { const w = el.clientWidth; const hh = el.clientHeight; setSize((s) => (s.w === w && s.h === hh ? s : { w, h: hh })) }
    read()
    if (typeof ResizeObserver !== 'function') return undefined
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return size
}

/** A number that counts up from 0 to `target` once `run` is true (immediately the target under reduced motion). */
function useCountUp (target, run, ms) {
  const [v, setV] = useState(reduceMotion() ? target : 0)
  useEffect(() => {
    if (reduceMotion() || run !== true) { setV(target); return undefined }
    let raf = 0
    let t0 = null
    const dur = ms || 900
    const step = (t) => {
      if (t0 === null) t0 = t
      const p = Math.min(1, (t - t0) / dur)
      setV(chart.countUpAt(0, target, p))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    setV(0)
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, run])
  return v
}

/** The table of a source built from the sample data (sample.mjs), never from a route: an empty table, said so, for a source with no sample. */
function sampleTable (source) {
  const now = Date.now()
  const parts = sample.sampleParts(now, langBase() === 'fr')[source.provider]
  if (parts === undefined) return Object.assign(model.buildTable(source, {}, now), { rows: [] })
  return model.buildTable(source, parts, now)
}
/** What a source gives a widget: { state: 'none' | 'loading' | 'refreshing' | 'ok' | 'error', table, at, partial, sample }. With `useSample`, the sample data. */
function useSourceData (source, tick, useSample) {
  const key = source ? JSON.stringify(source) : ''
  const [st, setSt] = useState({ state: source ? 'loading' : 'none', table: null, at: 0, partial: false })
  useEffect(() => {
    if (!source) { setSt({ state: 'none', table: null, at: 0, partial: false }); return undefined }
    if (useSample === true) { setSt({ state: 'ok', table: sampleTable(source), at: Date.now(), partial: false, sample: true }); return undefined }
    let dead = false
    setSt((s) => ({ state: s.table !== null ? 'refreshing' : 'loading', table: s.table, at: s.at, partial: false }))
    let timer
    const read = async () => {
      if (dead) return
      if (!timer || !document.hidden) {
        const r = await readSource(source, false)
        if (dead) return
        setSt({ state: r.state, table: r.table, at: r.at, partial: r.partial })
      }
      // Only mounted monitors refresh. The route cache shares one read across all cards.
      if (source.provider === 'agents.progress') timer = setTimeout(read, 30000)
    }
    read()
    return () => { dead = true; if (timer) clearTimeout(timer) }
  }, [key, tick, useSample === true])
  return st
}

// the numbers on the nodes of a flow: one read per distinct source, the tables indexed by model.flowSources keys
function useFlowData (wd, tick) {
  const list = useMemo(() => (wd.type === 'flow' ? model.flowSources(wd) : []), [wd])
  const key = list.map((x) => x.key).join(';')
  const [st, setSt] = useState({ state: list.length > 0 ? 'loading' : 'none', tables: {}, at: 0, partial: false })
  useEffect(() => {
    if (list.length === 0) { setSt({ state: 'none', tables: {}, at: 0, partial: false }); return undefined }
    let dead = false
    setSt((s) => ({ state: Object.keys(s.tables).length > 0 ? 'refreshing' : 'loading', tables: s.tables, at: s.at, partial: false }))
    Promise.all(list.map((x) => readSource(x.source, false))).then((rs) => {
      if (dead) return
      const tables = {}
      let bad = 0
      rs.forEach((r, i) => { if (r.state === 'ok') tables[list[i].key] = r.table; else bad += 1 })
      setSt({ state: bad === rs.length ? 'error' : 'ok', tables, at: Date.now(), partial: bad > 0 || rs.some((r) => r.partial) })
    })
    return () => { dead = true }
  }, [key, tick])
  return st
}

const bone = (w, hh) => h('div', { className: 'kbdb-bone', style: { width: w, height: hh } })
const Skeleton = ({ type }) => h('div', { className: 'kbdb-sk' }, type === 'card' ? [bone('46%', 28), bone('64%', 12)] : [bone('100%', 12), bone('100%', 12), h('div', { className: 'kbdb-bone', style: { flex: 1, borderRadius: 10 } })])
const Empty = ({ children }) => h('div', { className: 'kbdb-empty' }, children)

const STATE_DOT = { done: '', failed: 'err', queued: 'idle', upcoming: 'idle', paused: 'pause', none: 'idle', warning: 'warn', review: 'err', stopped: 'idle' }
const dotClass = (state) => 'kbdb-dot' + (STATE_DOT[state] ? ' ' + STATE_DOT[state] : '')

/* ── card ── */
function CardBody ({ wd, table, stale, inView, now }) {
  const c = useMemo(() => model.cardData(table, wd.sub ? Object.assign({}, wd, { sub: Object.assign({}, wd.sub, { template: filterWord(wd.sub.template) }) }) : wd), [table, wd])
  const shown = useCountUp(c.value, inView, 900)
  const v = Number.isInteger(c.value) ? Math.round(shown) : shown
  const text = (wd.format === 'money' ? money(v) : model.formatNumber(v, wd.format)) + (wd.unit ? ' ' + filterWord(wd.unit) : '')
  const sparkHtml = useMemo(() => (c.spark ? paintSpark(c.spark, 96, 26) : ''), [c.spark])
  return h('div', { className: 'kbdb-kpi' + (c.st === 'warn' ? ' warn' : '') + (stale ? ' kbdb-stale' : '') },
    h('div', { className: 'kbdb-kpi-h' },
      h('div', { className: 'kbdb-kpi-v' + (c.label !== undefined ? ' t' : ''), 'data-kb': 'dashboards-value', title: c.label !== undefined ? c.label : undefined }, c.label !== undefined ? (c.label === '' ? '—' : c.label) : text),
      sparkHtml !== '' ? h('span', { className: 'kbdb-kpi-g', dangerouslySetInnerHTML: { __html: sparkHtml } }) : null),
    c.sub !== '' ? h('div', { className: 'kbdb-kpi-s', title: c.sub }, h('span', { className: 'kbdb-dot' + (c.st === 'warn' ? ' warn' : (c.st === 'fail' ? ' err' : '')) }), h('span', null, c.sub)) : null)
}

/* ── charts ── */
function chartTableHtml (data) {
  const head = '<tr><th></th>' + data.series.map((s) => '<th>' + esc(s.name) + '</th>').join('') + (data.series.length > 1 ? '<th>Σ</th>' : '') + '</tr>'
  const rows = data.labels.map((l, i) => '<tr><td>' + esc(fmtLabel(l.label, langBase())) + '</td>' + data.series.map((s) => '<td>' + esc(model.formatNumber(s.values[i])) + '</td>').join('') + (data.series.length > 1 ? '<td>' + esc(model.formatNumber(data.totals[i])) + '</td>' : '') + '</tr>').join('')
  return '<table><thead>' + head + '</thead><tbody>' + rows + '</tbody></table>'
}
function ChartBody ({ wd, table, stale, asTable }) {
  const ref = useRef(null)
  const { w, h: ht } = useSize(ref)
  const data = useMemo(() => model.chartData(table, wd), [table, wd])
  const donutInfo = wd.kind === 'donut'
  if (data.empty) return h(Empty, null, kt('Rien à afficher pour cette période.', 'Nothing to show for this period.'))
  // Under 300 px the ring and its key cannot stand side by side: the key goes under the ring, but only when the card is
  // tall enough to hold both. In a short card the ring shrinks beside the key instead of the key being cut off.
  const keyRows = donutInfo ? data.labels.length : 0
  const keyH = data.labels ? keyRows * 18 + Math.max(0, keyRows - 1) * 4 : 0
  const stackDonut = donutInfo && w > 0 && w < 300 && ht >= 48 + 8 + keyH
  if (wd.kind === 'ranks') {
    const max = Math.max(1, ...data.totals)
    const isChannel = wd.x === 'channel'
    return h('div', { className: 'kbdb-chl' + (stale ? ' kbdb-stale' : '') }, data.labels.map((l, i) => h('div', { key: l.key, className: 'kbdb-chr' },
      isChannel ? h('span', { className: 'kbdb-ic' }, Ic(CHANNEL_ICON[l.key] || 'cloud', 14)) : (wd.x === 'app' ? h(AppLogo, { app: l.key }) : h('span', { className: 'kbdb-ic' }, String(l.label).charAt(0).toUpperCase())),
      h('span', { className: 'nm', title: l.label }, isChannel ? channelName(l.key) : (wd.x === 'app' ? appName(l.key) : l.label)),
      h('span', { className: 'kbdb-rbar' }, h('i', { style: { width: Math.max(3, Math.round((data.totals[i] / max) * 100)) + '%', background: 'var(--kbdb-s' + ((i % 6) + 1) + ')', animationDelay: (i * 60) + 'ms' } })),
      h('span', { className: 'n' }, model.formatNumber(data.totals[i], 'compact')))))
  }
  if (asTable) return h('div', { className: 'kbdb-tbl', dangerouslySetInnerHTML: { __html: chartTableHtml(data) } })
  const multi = (wd.kind === 'stacked' || wd.kind === 'columns' || wd.kind === 'line' || wd.kind === 'area') && data.series.length > 1
  let svg = ''
  const donutSize = stackDonut ? Math.max(48, Math.min(w * 0.5, ht - 8 - keyH)) : Math.max(56, Math.min(w * 0.5, ht))
  if (w > 40 && ht > 24) {
    const o = { lang: langBase(), label: wd.title }
    if (wd.kind === 'stacked' || wd.kind === 'columns') svg = paintColumns(data, w, ht, o)
    else if (wd.kind === 'bars') svg = paintBars(data, w, ht, o)
    else if (wd.kind === 'line' || wd.kind === 'area') svg = paintLine(data, w, ht, wd.kind === 'area', o)
    else if (donutInfo) svg = paintDonut(data, donutSize, { label: wd.title, caption: wd.unit || '' })
    else if (wd.kind === 'heatmap') svg = paintHeatmap(data, w, ht, o)
  }
  const onMove = (e) => {
    const t = e.target
    if (!t || !t.getAttribute || !t.getAttribute('data-cx')) return
    const root = ref.current
    const cross = root.querySelector('.kbdb-cross')
    const cur = root.querySelector('[data-cursor]')
    if (cross) { cross.setAttribute('x1', t.getAttribute('data-cx')); cross.setAttribute('x2', t.getAttribute('data-cx')) }
    if (cur) { cur.setAttribute('cx', t.getAttribute('data-cx')); cur.setAttribute('cy', t.getAttribute('data-cy')) }
  }
  if (donutInfo) {
    const total = data.totals.reduce((a, b) => a + b, 0)
    return h('div', { className: 'kbdb-chart kbdb-donut' + (stackDonut ? ' narrow' : '') + (stale ? ' kbdb-stale' : ''), ref },
      h('div', { className: 'kbdb-donut-ring', style: { flex: 'none', width: donutSize, height: donutSize }, dangerouslySetInnerHTML: { __html: w > 40 ? svg : '' } }),
      h('ul', { className: 'kbdb-donut-key' },
        data.labels.map((l, i) => h('li', { key: l.key, className: 'kbdb-legend', style: { margin: 0, flexWrap: 'nowrap', gap: 8 } },
          h('span', { style: { '--i': i, minWidth: 0, flex: 1 }, title: autoName(l.label) }, h('i', { className: l.tone !== undefined ? 'kbdb-tone-' + l.tone : 'kbdb-s' + (l.other ? 6 : ((i % 6) + 1)) }), h('span', { className: 'kbdb-donut-label' }, autoName(l.label))),
          h('span', { style: { color: 'var(--kbdb-t3)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', flex: 'none' } }, total > 0 ? Math.round((data.totals[i] / total) * 100) + '%' : '')))))
  }
  return h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } },
    multi ? h('div', { dangerouslySetInnerHTML: { __html: legendHtml(data.series) } }) : null,
    h('div', { className: 'kbdb-chart' + (stale ? ' kbdb-stale' : ''), ref, onMouseMove: onMove, dangerouslySetInnerHTML: { __html: svg } }),
    wd.kind === 'heatmap' ? h('div', { className: 'kbdb-hmkey', 'aria-hidden': 'true' }, kt('Moins', 'Less'), [0, 1, 2, 3, 4].map((l) => h('i', { key: l, className: 'kbdb-hm' + l })), kt('Plus', 'More')) : null)
}

/* ── table ── */
/** A picture that earns its place: drawn when it loads, the file's own name when it cannot (a path with no way to serve it stays readable text). */
function Thumb ({ src, label, large }) {
  // The failure belongs to one source: a new src tries again, even if the row kept the same React key.
  const [failedSrc, setFailedSrc] = useState(null)
  if (!src) return null
  if (failedSrc === src) return h('span', { className: 'kbdb-thumb-tx', title: label || src }, label || src)
  return h('img', { className: large ? 'kbdb-thumb-lg' : 'kbdb-thumb', src, alt: label || '', loading: 'lazy', onError: () => setFailedSrc(src) })
}
/** Stable keys for rows that may be sorted or filtered: the row's own values, with an occurrence suffix for duplicates. */
const rowSignatures = (rows) => {
  const seen = new Map()
  return rows.map((row) => {
    const values = Array.isArray(row) ? row.map((cl) => (cl !== null && typeof cl === 'object' && 'v' in cl ? cl.v : cl)) : [row]
    const sig = values.map((v) => (typeof v === 'string' ? v : (v === undefined ? '' : JSON.stringify(v)))).join('\u0001')
    const n = (seen.get(sig) || 0) + 1
    seen.set(sig, n)
    return sig + '#' + n
  })
}
const IMG_PATH = /\.(png|jpe?g|webp|gif|avif)(\?.*)?$/i
/** The URL an <img> may load from a text field: http(s), a site path, or a relative picture path that the bundle's capture route serves. Empty when the value is not a picture URL. */
function imageUrlOf (raw) {
  const s = String(raw === undefined || raw === null ? '' : raw).trim()
  if (s === '') return ''
  if (/^https?:\/\//i.test(s) || /^\/(?!\/)/.test(s)) return s
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return '' // javascript:, data:, file:… never reach an <img>
  const rel = s.replace(/^\.\//, '')
  if (!IMG_PATH.test(rel) || rel.split('/').some((x) => x === '' || x === '.' || x === '..')) return ''
  return model.CAPTURE_PREFIX + rel.split('/').map(encodeURIComponent).join('/')
}
/** The pictures a text cell or a board thumbnail holds: one URL, or up to three separated by `;`. */
function imageUrlsOf (v) {
  if (typeof v !== 'string' || v === '') return []
  const parts = v.split(/\s*;\s*/).filter(Boolean)
  if (parts.length === 0 || parts.length > 3) return []
  const urls = parts.map(imageUrlOf)
  return urls.every(Boolean) ? urls.map((src, k) => ({ src, label: parts[k] })) : []
}
/** What a cell draws: files and picture paths become thumbnails (the mini screenshot, not the link), everything else stays text. */
function cellInner (c, v) {
  if (c.type === 'files' && Array.isArray(v)) {
    if (v.length === 0) return ''
    return h('span', { className: 'kbdb-files' }, v.map((f, k) => f.url
      ? h('a', { key: k, href: f.url, target: '_blank', rel: 'noopener', title: f.name, onClick: (e) => e.stopPropagation() }, h(Thumb, { src: f.url, label: f.name }))
      : h('span', { key: k, className: 'kbdb-thumb-tx', title: f.name }, f.name)))
  }
  if (typeof v === 'string' && v !== '') {
    const parts = v.split(/\s*;\s*/).filter(Boolean)
    const pics = imageUrlsOf(v)
    // `format: 'image'` says the text column holds a picture URL; otherwise the extension alone has to prove it (older dashboards).
    if (pics.length > 0 && (c.format === 'image' || (parts.length <= 3 && parts.every((x) => IMG_PATH.test(x))))) {
      // A relative path is not a link away from the page: it becomes a thumbnail, whose src is the bundle's capture route.
      return h('span', { className: 'kbdb-files' }, pics.map((p, k) => /^https?:\/\//i.test(p.label.trim()) || p.label.trim().startsWith('/')
        ? h('a', { key: k, href: p.src, target: '_blank', rel: 'noopener', title: p.label, onClick: (e) => e.stopPropagation() }, h(Thumb, { src: p.src, label: p.label }))
        : h(Thumb, { key: k, src: p.src, label: p.label })))
    }
  }
  return null
}
/** The next state of a column-header click: natural → ascending → descending → natural; another column starts at ascending. */
function nextTableSort (cur, field) {
  if (cur === null || cur === undefined || cur.field !== field) return { field, dir: 'asc' }
  if (cur.dir === 'asc') return { field, dir: 'desc' }
  return null
}

function TableBody ({ wd, table, stale, search, wide, compact }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState(null)
  const needle = q.trim()
  const shownTable = useMemo(() => (needle && table ? Object.assign({}, table, { rows: model.searchRows(table.rows, q) }) : table), [table, q, needle])
  const base = useMemo(() => model.tableData(table, wd), [table, wd])
  const d = useMemo(() => (needle ? model.tableData(shownTable, wd) : base), [shownTable, base, wd, needle])
  // The header click re-orders the rows this widget actually drew (after its where, search and limit), never the raw table.
  const rows = useMemo(() => (sort === null ? d.rows : model.sortTableRows(d.rows, d.columns, sort)), [d, sort])
  const rowKeys = useMemo(() => rowSignatures(rows), [rows])
  if (base.rows.length === 0) return h(Empty, null, kt('Aucune ligne.', 'No rows.'))
  const now = Date.now()
  const show = (c, v) => (c.type === 'number' ? model.formatNumber(Number(v), c.format) : ((c.type === 'time' || c.type === 'date') ? fmtWhen(v, c.type, now) : ownWord(wd, c.field, c.type, v)))
  // A board already searches its own rows above the table: its list view must not grow a second field (the person saw two).
  const searchable = search !== false && base.rows.length > 10
  // The column that names the row takes the room left by the narrow ones; the pane draws them in a fixed layout.
  const wideField = wide || (d.columns[0] && d.columns[0].field)
  const sortState = (field) => (sort !== null && sort.field === field ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none')
  const sortButton = (c) => h('button', {
    type: 'button', className: 'kbdb-sort' + (sort !== null && sort.field === c.field ? ' on' : ''), 'data-sort': c.field,
    title: kt('Trier : croissant, décroissant, ordre naturel', 'Sort: ascending, descending, natural order'),
    onClick: () => setSort((cur) => nextTableSort(cur, c.field)),
  }, h('span', null, colWord(wd, c.label)), sort !== null && sort.field === c.field ? h('span', { className: 'kbdb-sarrow', 'aria-hidden': 'true' }, sort.dir === 'asc' ? '▲' : '▼') : null)
  const searchBar = searchable ? h('div', { className: 'kbdb-tsearch' },
    h('span', { className: 'kbdb-tin' }, Ic('search', 14),
      h('input', { type: 'search', value: q, placeholder: kt('Rechercher (réf, mot du titre…)…', 'Search (ref, word in the title…)'), 'aria-label': kt('Rechercher dans le tableau', 'Search this table'), onChange: (e) => setQ(e.target.value) }),
      q ? h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Effacer la recherche', 'Clear the search'), onClick: () => setQ('') }, Ic('x', 13)) : null),
    needle ? h('span', { className: 'kbdb-tcount' }, rows.length + ' / ' + base.rows.length) : null) : null
  // In the narrow pane the six columns of a board cannot stand side by side without a scroll: each row keeps its title, one
  // line of its other values and its picture, so everything is read without scrolling sideways (the page keeps the table).
  // A compact header row still names the columns: a click sorts there too (the page draws the real table header).
  if (compact === true) {
    const at = new Map(d.columns.map((c, k) => [c.field, k]))
    const titleAt = at.has(wideField) ? at.get(wideField) : 0
    const pics = d.columns.filter((c) => (c.type === 'files' || c.format === 'image') && at.has(c.field))
    return h('div', { className: 'kbdb-tw' }, searchBar,
      rows.length === 0
        ? h('div', { className: 'kbdb-tnores' }, kt('Aucun résultat pour « ', 'No results for “') + needle + kt(' ».', '”.'))
        : h(React.Fragment, null,
          h('div', { className: 'kbdb-chead', role: 'row' }, d.columns.map((c) => h('span', { key: c.field, role: 'columnheader', 'aria-sort': sortState(c.field), className: 'kbdb-chead-c' }, sortButton(c)))),
          h('div', { className: 'kbdb-clist' + (stale ? ' kbdb-stale' : '') }, rows.map((row, i) => {
            const title = d.columns[titleAt] ? show(d.columns[titleAt], row[titleAt].v) : ''
            const pic = pics.length > 0 ? cellInner(pics[0], row[at.get(pics[0].field)].v) : null
            const meta = d.columns.map((c, k) => (k === titleAt || c.type === 'files' || c.format === 'image' ? null : show(c, row[k].v))).filter((v) => v !== null && v !== '')
            const labelled = d.columns.map((c, k) => (k === titleAt || c.type === 'files' || c.format === 'image' ? null : colWord(wd, c.label) + ' ' + show(c, row[k].v))).filter((v) => v !== null && v !== '')
            return h('div', { key: rowKeys[i], className: 'kbdb-clrow', style: { '--i': Math.min(i, 14) } },
              h('span', { className: 'tx' }, h('b', { title }, title || '—'), meta.length > 0 ? h('span', { className: 'mt', title: labelled.join(' · ') }, meta.join(' · ')) : null),
              pic !== null && pic !== '' ? h('span', { className: 'kbdb-clthumb' }, pic) : null)
          }))))
  }
  return h('div', { className: 'kbdb-tw' }, searchBar,
    rows.length === 0
      ? h('div', { className: 'kbdb-tnores' }, kt('Aucun résultat pour « ', 'No results for “') + needle + kt(' ».', '”.'))
      : h('div', { className: 'kbdb-dt' + (stale ? ' kbdb-stale' : '') },
    h('table', null,
      h('colgroup', null, d.columns.map((c) => h('col', { key: c.field, className: c.field === wideField ? 'wide' : '', 'data-type': c.type }))),
      h('thead', null, h('tr', null, d.columns.map((c) => h('th', { key: c.field, className: c.type === 'number' ? 'n' : '', title: colWord(wd, c.label), 'aria-sort': sortState(c.field) }, sortButton(c))))),
      h('tbody', null, rows.map((row, i) => h('tr', { key: rowKeys[i], style: { '--i': Math.min(i, 14) } }, row.map((cl, k) => {
        const c = d.columns[k]
        const pics = cellInner(c, cl.v)
        const text = pics !== null ? pics : show(c, cl.v)
        const inner = k === 0 && wd.swatch ? h('span', { className: 'lb' }, h('i', { className: 'sw kbdb-s' + ((i % 6) + 1) }), text) : text
        const style = c.bar && c.max > 0 ? { '--p': Math.max(2, Math.round((Number(cl.v) / c.max) * 100)) + '%' } : undefined
        return h('td', { key: k, className: (c.type === 'number' ? 'n' : '') + (c.bar ? ' bar' : ''), style, title: pics === null && typeof text === 'string' ? text : undefined }, inner)
      })))))))
}

/* ── calendar ── */
function CalendarBody ({ wd, table, stale }) {
  const days = useMemo(() => model.calendarData(table, wd, Date.now()), [table, wd])
  const dn = WEEKDAYS[langBase()]
  const key = h('div', { className: 'kbdb-calkey' },
    h('span', null, h('span', { className: 'kbdb-dot' }), kt('Fait', 'Done')), h('span', null, h('span', { className: 'kbdb-dot err' }), kt('Échec', 'Failed')),
    h('span', null, h('span', { className: 'kbdb-dot idle' }), kt('À venir', 'Upcoming')), h('span', null, h('span', { className: 'kbdb-dot pause' }), kt('En pause', 'Paused')))
  return h(React.Fragment, null, key, h('div', { className: 'kbdb-cal' + (stale ? ' kbdb-stale' : '') }, days.map((d, i) => {
    const shown = d.events.slice(0, 4); const more = d.events.length - shown.length
    return h('div', { key: d.key, className: 'kbdb-day' + (d.today ? ' today' : ''), style: { '--i': i } },
      h('h4', null, dn[d.dow] + ' ', h('b', null, d.n)),
      shown.map((e, k) => h('div', { key: k, className: 'kbdb-ev' + (e.state === 'failed' ? ' fail' : (e.state === 'upcoming' || e.state === 'paused' ? ' next' : '')), style: { '--i': i, '--e': k }, 'data-tip': '<b>' + esc(autoName(e.title)) + '</b><span>' + esc(d.key + ' ' + e.time) + '</span>' + (e.detail ? '<span>' + esc(e.detail) + '</span>' : '') },
        h('span', { className: dotClass(e.state) }), h('span', { className: 'tx' }, h('span', { className: 't' }, e.time), h('span', { className: 'nm' }, autoName(e.title))))),
      more > 0 ? h('div', { className: 'kbdb-more' }, '+' + more + ' ' + kt('autres', 'more')) : null)
  })))
}

/* ── list ── */
const STATE_PILL = { done: 'ok', queued: 'wait', failed: 'bad', upcoming: '', paused: '', none: '' }
/** The two automations Kybernos makes by itself, by the name they are stored under (a renamed one keeps its name). */
const autoName = (s) => (s === 'Tidy memory & lessons' ? kt('Ranger mémoire et leçons', s) : (s === 'Kaby’s weekly review' || s === "Kaby's weekly review") ? kt('Bilan de la semaine de Kaby', s) : s)
/** A value of one of our own sources in the page's language; a table of the person's data keeps its values as written. */
const OWN_SOURCE = /^(automations|teams|usage|agents|approvals|deliverables|kaby|skills|sessions|log)\./
const ownWord = (wd, field, type, v) => {
  if (!wd || !wd.source || !OWN_SOURCE.test(wd.source.provider)) return String(v)
  if (type === 'state') return stateName(String(v))
  if (field === 'active' || field === 'collision') return v === 'yes' ? kt('Oui', 'Yes') : (v === 'no' ? kt('Non', 'No') : String(v))
  return autoName(String(v))
}
const stateName = (st) => ({ none: kt('Jamais lancée', 'Never run'),  done: kt('Fait', 'Done'), queued: kt('En attente', 'Waiting'), failed: kt('Échec', 'Failed'), upcoming: kt('À venir', 'Upcoming'), paused: kt('En pause', 'Paused') })[st] || st
const hhmm = (v) => { const ms = Date.parse(v); return Number.isFinite(ms) ? parisTimeOf(ms) : '' }
function ListBody ({ wd, table, stale, onOpenRow }) {
  const [chip, setChip] = useState('all')
  const rows = useMemo(() => model.listData(table, wd, chip), [table, wd, chip])
  const counts = useMemo(() => (Array.isArray(wd.chips) ? model.listChipCounts(table, wd) : []), [table, wd])
  const now = Date.now()
  const rich = wd.icon !== undefined || wd.detail === true
  const chips = Array.isArray(wd.chips) && wd.chips.length > 0
    ? h('div', { className: 'kbdb-qchips', role: 'group', 'aria-label': kt('Filtrer la liste', 'Filter the list') },
      h('button', { type: 'button', className: 'kbdb-chip', 'aria-pressed': chip === 'all', onClick: () => setChip('all') }, kt('Tout', 'All'), ' ', h('small', null, String(table.rows.length))),
      wd.chips.map((c, i) => h('button', { key: i, type: 'button', className: 'kbdb-chip', 'aria-pressed': chip === i, onClick: () => setChip(i) }, filterWord(c.label), ' ', h('small', null, String(counts[i] || 0)))))
    : (wd.failedChip ? h('div', { className: 'kbdb-fchips' },
      h('button', { type: 'button', className: 'kbdb-chip', 'aria-pressed': chip === 'all', onClick: () => setChip('all') }, kt('Tout', 'All')),
      h('button', { type: 'button', className: 'kbdb-chip', 'aria-pressed': chip === 'failed', onClick: () => setChip('failed') }, kt('Échecs', 'Failed'))) : null)
  if (rows.length === 0) return h(React.Fragment, null, chips, h(Empty, null, kt('Aucune ligne.', 'No rows.')))
  if (!rich) {
    return h(React.Fragment, null, chips, h('div', { className: 'kbdb-rows' + (stale ? ' kbdb-stale' : '') }, rows.map((r, i) =>
      h('div', { key: i, className: 'kbdb-lrow', style: { '--i': Math.min(i, 12) } },
        wd.state ? h('span', { className: dotClass(r.state) }) : null,
        wd.logo ? h(AppLogo, { app: r.logo }) : null,
        h('div', { className: 'tx' }, h('b', null, autoName(r.title)), r.sub !== '' ? h('i', null, fmtWhen(r.sub, r.subType, now)) : null),
        r.when !== '' ? h('span', { className: 'when' }, fmtWhen(r.when, r.whenType, now)) : null))))
  }
  // the journal look: time, channel icon, what was asked with its channel and apps, a state pill; a row opens the side panel
  return h(React.Fragment, null, chips, h('div', { className: 'kbdb-rows' + (stale ? ' kbdb-stale' : '') }, rows.map((r, i) => {
    const sub = wd.sub === wd.icon && r.icon !== '' ? channelName(r.icon) : (r.sub !== '' ? fmtWhen(r.sub, r.subType, now) : '')
    const inner = [
      h('span', { key: 't', className: 'tm', title: r.when !== '' ? fmtWhen(r.when, r.whenType, now) : undefined }, r.whenType === 'time' ? hhmm(r.when) : fmtWhen(r.when, r.whenType, now)),
      h('span', { key: 'c', className: 'kbdb-ic' }, Ic(CHANNEL_ICON[r.icon] || 'cloud', 14)),
      h('span', { key: 'x', style: { minWidth: 0 } },
        h('span', { className: 'ti', title: autoName(r.title) }, autoName(r.title) || '—'),
        h('span', { className: 'su' }, sub, r.logos.length > 0 ? [h('span', { key: 'd', 'aria-hidden': 'true' }, '·')].concat(r.logos.map((a) => h(AppLogo, { key: a, app: a }))) : null)),
      wd.state ? h('span', { key: 'p', className: 'kbdb-spill ' + (STATE_PILL[r.state] || '') }, stateName(r.state)) : h('span', { key: 'p' }),
    ]
    return wd.detail === true && typeof onOpenRow === 'function'
      ? h('button', { key: i, type: 'button', className: 'kbdb-jr', style: { '--i': Math.min(i, 12) }, onClick: () => onOpenRow({ wd, table, row: r.row }) }, inner)
      : h('div', { key: i, className: 'kbdb-jr', style: { '--i': Math.min(i, 12) } }, inner)
  })))
}

/* ── the side panel of a row ── */
const FIELD_FR = { at: 'Quand', day: 'Jour', hour: 'Heure', channel: 'Canal', kaby: 'Kaby', body: 'Où', asked: 'Demande', session: 'Chat', tools: 'Outils lancés', apps: 'Apps', refused: 'Refusées', state: 'État', turns: 'Demandes' }
function RowDrawer ({ open, onClose }) {
  useEffect(() => {
    if (open === null) return undefined
    const key = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [open])
  if (open === null) return null
  const { wd, table, row } = open
  const now = Date.now()
  const fields = model.rowDetail(table, row).filter((f) => !['day', 'hour', 'turns', 'session'].includes(f.id) && f.id !== wd.label)
  const value = (f) => {
    if (f.id === 'channel') return [h('span', { key: 'i', className: 'kbdb-ic' }, Ic(CHANNEL_ICON[f.value] || 'cloud', 14)), channelName(String(f.value))]
    if (f.id === 'apps') return String(f.value).split(',').filter(Boolean).map((a) => h('span', { key: a, style: { display: 'inline-flex', gap: 6, alignItems: 'center' } }, h(AppLogo, { app: a }), appName(a)))
    if (f.id === 'kaby') return f.value === 'yes' ? kt('Oui', 'Yes') : kt('Non, un autre chat', 'No, another chat')
    if (f.id === 'body') return ({ computer: kt('Cet ordinateur', 'This computer'), cloud: kt('Ordinateur cloud', 'Cloud computer') })[f.value] || String(f.value)
    if (f.type === 'state') return h('span', { className: 'kbdb-spill ' + (STATE_PILL[f.value] || '') }, stateName(String(f.value)))
    if (f.type === 'time' || f.type === 'date') return fmtWhen(f.value, f.type, now)
    if (f.type === 'number') return model.formatNumber(Number(f.value), 'number')
    return String(f.value)
  }
  return h(React.Fragment, null,
    h('div', { className: 'kbdb-scrim', onClick: onClose }),
    h('aside', { className: 'kbdb-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': kt('Détail', 'Detail'), 'data-kb': 'dashboards-drawer' },
      h('div', { className: 'dh' }, row.channel !== undefined ? h('span', { className: 'kbdb-ic' }, Ic(CHANNEL_ICON[row.channel] || 'cloud', 14)) : null,
        h('h4', null, String(row[wd.label] || '—')),
        h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Fermer', 'Close'), onClick: onClose, autoFocus: true }, Ic('x', 14))),
      h('div', { className: 'db' },
        h('dl', { className: 'kbdb-kv' }, fields.map((f) => [h('dt', { key: f.id + 'k' }, langBase() === 'fr' && FIELD_FR[f.id] ? FIELD_FR[f.id] : f.label), h('dd', { key: f.id + 'v' }, value(f))])),
        wd.detailNote ? h('div', { className: 'kbdb-why' }, filterWord(wd.detailNote)) : null,
        row.session ? h('div', null, h('button', { type: 'button', className: 'kbdb-btn sm', onClick: () => { openApproval({ session: row.session }); onClose() } }, Ic('ext', 12), kt('Ouvrir le chat', 'Open the chat'))) : null)))
}

/* ── runs and tiles ── */
const RUN_DOT = { done: '', failed: 'f', queued: 'wn', upcoming: 'no', paused: 'no', none: 'no' }
function RunsBody ({ wd, table, stale }) {
  const rows = useMemo(() => model.runsData(table, wd), [table, wd])
  const now = Date.now()
  if (rows.length === 0) return h(Empty, null, kt('Aucune exécution sur la période.', 'No run in this period.'))
  return h('div', { className: 'kbdb-rows' + (stale ? ' kbdb-stale' : '') }, rows.map((r, i) => h('div', { key: r.label, className: 'kbdb-au' },
    h('span', { className: 'kbdb-ic' + (r.failed > 0 ? ' terr' : '') }, Ic('auto', 14)),
    h('span', { style: { minWidth: 0 } }, h('span', { className: 'nm', title: autoName(r.label) }, autoName(r.label)), h('span', { className: 'nx' }, kt('Dernière : ', 'Last: ') + fmtWhen(r.last, 'time', now))),
    h('span', { className: 'kbdb-rdots', role: 'img', 'aria-label': r.runs.map(stateName).join(', ') }, r.runs.map((st, k) => h('i', { key: k, className: RUN_DOT[st] || '', title: stateName(st) }))))))
}
function TilesBody ({ wd, table, stale }) {
  const tiles = useMemo(() => model.tilesData(table, wd), [table, wd])
  const now = Date.now()
  if (tiles.length === 0) return h(Empty, null, kt('Rien sur la période.', 'Nothing in this period.'))
  return h('div', { className: 'kbdb-tiles' + (stale ? ' kbdb-stale' : '') }, tiles.map((t, i) => h('div', { key: t.label, className: 'kbdb-tile' + (t.dim ? ' dim' : ''), style: { '--i': Math.min(i, 12) }, title: t.sub !== '' ? fmtWhen(t.sub, t.subType, now) : undefined },
    wd.logo ? h(AppLogo, { app: t.label, big: false }) : h('span', { className: 'kbdb-av', style: { background: 'color-mix(in srgb, var(--kbdb-s' + ((i % 6) + 1) + ') 16%, transparent)', color: 'var(--kbdb-s' + ((i % 6) + 1) + ')' } }, t.label.charAt(0).toUpperCase()),
    h('span', { className: 'tx' }, h('span', { className: 'nm' }, wd.logo ? appName(t.label) : t.label),
      h('span', { className: 'n' }, model.formatNumber(t.value, 'compact') + (wd.unit ? ' ' + filterWord(t.value === 1 ? wd.unit.replace(/s$/, '') : wd.unit) : '') + (t.sub !== '' && !wd.logo ? ' · ' + fmtWhen(t.sub, t.subType, now) : ''))))))
}

/* ── app logos and the approvals slider ── */
// a connected app's logo comes from the cloud plugin (same origin, the person's own catalogue); an app it does not know shows its first letter
const APP_NAMES = { gmail: 'Gmail', googlecalendar: 'Google Calendar', googledrive: 'Google Drive', slack: 'Slack', notion: 'Notion', hubspot: 'HubSpot', chat: 'Chat' }
const appName = (app) => (app === 'phone' ? kt('Téléphone', 'Phone') : app === 'computer' ? kt('Ordinateur cloud', 'Cloud computer') : APP_NAMES[app] || (app ? app.charAt(0).toUpperCase() + app.slice(1) : ''))
const KNOWN_LOGOS = { ready: false, loading: false, set: null, subs: new Set() }
const loadKnownLogos = () => {
  if (KNOWN_LOGOS.ready || KNOWN_LOGOS.loading) return
  KNOWN_LOGOS.loading = true
  try {
    fetch('/kybernos-cloud/connections/apps', { credentials: 'same-origin' })
      .then((r) => (r && r.ok ? r.json() : null))
      .then((j) => {
        const s = new Set()
        const apps = j && Array.isArray(j.apps) ? j.apps : (j && Array.isArray(j.catalogue) ? j.catalogue : [])
        for (const item of apps) { if (item && typeof item.slug === 'string' && item.logo === true) s.add(item.slug) }
        KNOWN_LOGOS.set = s
        KNOWN_LOGOS.ready = true
        KNOWN_LOGOS.loading = false
        for (const fn of Array.from(KNOWN_LOGOS.subs)) { try { fn() } catch (e) { /* unmounted */ } }
      })
      .catch(() => { KNOWN_LOGOS.set = new Set(); KNOWN_LOGOS.ready = true; KNOWN_LOGOS.loading = false })
  } catch (e) { KNOWN_LOGOS.set = new Set(); KNOWN_LOGOS.ready = true; KNOWN_LOGOS.loading = false }
}
function AppLogo ({ app, big }) {
  const [failed, setFailed] = useState(false)
  const [, setReadyTick] = useState(0)
  useEffect(() => { setFailed(false) }, [app])
  const a = String(app || '')
  const own = a === '' || a === 'phone' || a === 'computer' || a === 'chat' || !/^[a-z0-9_-]{1,40}$/.test(a)
  useEffect(() => {
    if (own || KNOWN_LOGOS.ready) return
    const fn = () => setReadyTick((n) => n + 1)
    KNOWN_LOGOS.subs.add(fn)
    loadKnownLogos()
    return () => { KNOWN_LOGOS.subs.delete(fn) }
  }, [own])
  const hasLogo = !own && !failed && KNOWN_LOGOS.ready && KNOWN_LOGOS.set !== null && KNOWN_LOGOS.set.has(a)
  return h('span', { className: 'kbdb-logo' + (big ? ' lg' : ''), title: appName(a), 'aria-hidden': 'true' },
    !hasLogo
      ? (a === 'phone' ? Ic('phone', big ? 16 : 12) : a === 'computer' ? Ic('monitor', big ? 16 : 12) : a === 'chat' || a === '' ? Ic('chat', big ? 16 : 12) : a.charAt(0).toUpperCase())
      : h('img', { src: '/kybernos-cloud/connections/logo?slug=' + encodeURIComponent(a), alt: '', loading: 'lazy', onError: () => setFailed(true) }))
}
/** The words of a request card, in the person's language (the source keeps the raw target in `who`). */
function approvalText (c) {
  const to = c.who
  switch (c.kind) {
    case 'email': return { title: kt('E-mail à ', 'E-mail to ') + to, kind: kt('E-mail à envoyer', 'E-mail to send') }
    case 'reply': return { title: kt('Réponse à ', 'Reply to ') + to, kind: kt('Réponse à envoyer', 'Reply to send') }
    case 'call': return { title: kt('Appeler ', 'Call ') + to, kind: kt('Appel à passer', 'Call to make') }
    case 'voice_capture': return { title: kt('Enregistrer une voix pour ', 'Record a voice for ') + to, kind: kt('Voix', 'Voice') }
    case 'spokesperson': return { title: kt('Parler pour toi à ', 'Speak for you to ') + to, kind: kt('Porte-parole', 'Spokesperson') }
    case 'computer': return { title: kt('Ordinateur cloud : ', 'Cloud computer: ') + ({ shell: kt('commande', 'command'), write: kt('fichier à écrire', 'file to write'), edit: kt('fichier à modifier', 'file to edit'), connector: kt('action dans une app', 'app action') }[to] || kt('action', 'action')), kind: kt('Ordinateur cloud', 'Cloud computer') }
    case 'chat': return { title: c.title, kind: c.count > 1 ? c.count + kt(' outils attendent ton accord', ' tools wait for your yes') : kt('Un outil attend ton accord', 'A tool waits for your yes') }
    default: return { title: c.title, kind: c.kind }
  }
}
const clock = (iso) => { const ms = Date.parse(iso); return Number.isFinite(ms) ? parisTimeOf(ms) : '' }
/** Where a request is decided: a chat's own card, or the card every chat shows above the message box. A dashboard never decides. */
function openApproval (a) {
  try {
    const ui = CTX && CTX.get('uiWorkspace')
    if (!ui) return
    // the activity journal keeps a chat's id without DSH's `session-` prefix (kybernos-log); DSH only opens the prefixed id, and it reveals the chat itself
    if (a.session && typeof ui.openSession === 'function') ui.openSession(/^session-/.test(a.session) ? a.session : 'session-' + a.session)
    else if (typeof ui.startSession === 'function') ui.startSession()
  } catch (e) { /* navigation unavailable */ }
}
function ApprovalsBody ({ wd, table, stale, railRef, sample: isSample }) {
  const cards = useMemo(() => model.approvalsData(table, wd).map((c) => Object.assign({ tx: approvalText(c) }, c)), [table, wd])
  const [at, setAt] = useState(0)
  const onScroll = (e) => { const el = e.currentTarget; const first = el.firstChild; if (!first) return; setAt(Math.round(el.scrollLeft / (first.getBoundingClientRect().width + 12))) }
  const go = (i) => { const el = railRef.current; if (el && el.children[i]) el.scrollTo({ left: el.children[i].offsetLeft - el.firstChild.offsetLeft, behavior: 'smooth' }) }
  if (cards.length === 0) return h('div', { className: 'kbdb-apok' }, Ic('check', 14), kt('Rien n’attend ton accord.', 'Nothing waits for your yes.'))
  return h('div', { className: 'kbdb-ap' },
    h('div', { className: 'kbdb-rail-wrap' }, h('div', { className: 'kbdb-rail' + (stale ? ' kbdb-stale' : ''), ref: railRef, onScroll }, cards.map((c, i) =>
      h('div', { key: c.id || i, className: 'kbdb-apcard', style: { '--i': Math.min(i, 10) } },
        h('div', { className: 'top' }, h(AppLogo, { app: c.app, big: true }),
          h('div', { className: 'tx' }, h('b', { title: c.tx.title }, c.tx.title), h('i', null, c.tx.kind))),
        h('p', { title: c.detail }, c.kind === 'chat' ? kt('Dans le chat, la carte de l’outil attend Autoriser ou Refuser.', 'In the chat, the tool card waits for Allow or Deny.') : (c.detail || '\u00a0')),
        h('div', { className: 'act' }, h('span', null, c.at ? (c.session ? kt('Demandé ', 'Asked ') + ago(Date.parse(c.at)) : kt('Expire à ', 'Expires at ') + clock(c.at)) : ''),
          h('button', { type: 'button', className: 'kbdb-btn sm', disabled: isSample === true, title: isSample === true ? kt('Données d’exemple : rien à décider', 'Sample data: nothing to decide') : (c.session ? kt('Ouvre le chat où la demande attend', 'Opens the chat where the request waits') : kt('La carte s’affiche au-dessus de la zone de message', 'The card shows above the message box')), onClick: () => openApproval(c) }, c.session ? kt('Ouvrir le chat', 'Open the chat') : kt('Ouvrir pour décider', 'Open to decide'))))))),
    cards.length > 1 ? h('div', { className: 'kbdb-apdots' }, cards.map((c, i) => h('button', { key: i, type: 'button', 'aria-label': (i + 1) + ' / ' + cards.length, 'aria-current': at === i, onClick: () => go(i) }))) : null)
}

/* ── kanban ── */
function KanbanBody ({ wd, table, stale, onPatch }) {
  const [over, setOver] = useState(-1)
  const [adding, setAdding] = useState(-1)
  const drag = useRef(null)
  const cols = useMemo(() => model.kanbanData(table || { rows: [] }, wd), [table, wd])
  const move = (to) => {
    const d = drag.current
    drag.current = null; setOver(-1)
    if (d === null || to === d.ci || typeof onPatch !== 'function') return
    const next = wd.cols.map((c) => ({ t: c.t, c: c.c.slice() }))
    const [card] = next[d.ci].c.splice(d.ki, 1)
    next[to].c.push(card)
    onPatch({ cols: next })
  }
  const add = (ci, text) => {
    setAdding(-1)
    const t = String(text || '').trim()
    if (t === '' || typeof onPatch !== 'function') return
    const next = wd.cols.map((c) => ({ t: c.t, c: c.c.slice() }))
    next[ci].c.push([t.slice(0, 80), ''])
    onPatch({ cols: next })
  }
  const drop = (ci, ki) => {
    const next = wd.cols.map((c) => ({ t: c.t, c: c.c.slice() }))
    next[ci].c.splice(ki, 1)
    onPatch({ cols: next })
  }
  return h('div', { className: 'kbdb-kan' + (stale ? ' kbdb-stale' : ''), style: { '--cols': cols.length } }, cols.map((c, ci) =>
    h('div', { key: ci, className: 'kbdb-kcol' + (over === ci ? ' over' : ''), onDragOver: wd.manual ? (e) => { e.preventDefault(); if (over !== ci) setOver(ci) } : undefined, onDrop: wd.manual ? (e) => { e.preventDefault(); move(ci) } : undefined, onDragLeave: wd.manual ? () => setOver(-1) : undefined },
      h('h4', null, filterWord(c.title), h('span', { className: 'n' }, c.total)),
      h('div', { className: 'kbdb-kcards' },
        c.cards.map((k, ki) => h('div', { key: ki, className: 'kbdb-kcard', style: { '--i': Math.min(ki, 8) }, draggable: wd.manual === true, onDragStart: wd.manual ? () => { drag.current = { ci, ki } } : undefined, onDragEnd: () => { drag.current = null; setOver(-1) } },
          autoName(k.title), k.sub !== '' ? h('i', null, fmtWhen(k.sub, k.subType, Date.now())) : null,
          wd.manual ? h('button', { type: 'button', className: 'kbdb-ib', style: { width: 18, height: 18, float: 'right', marginTop: -2 }, 'aria-label': kt('Retirer la carte', 'Remove the card'), onClick: () => drop(ci, ki) }, Ic('x', 11)) : null)),
          wd.manual ? (adding === ci
          ? h('input', { autoFocus: true, className: 'kbdb-kcard', style: { width: '100%', font: 'inherit', color: 'inherit' }, placeholder: kt('Nouvelle carte', 'New card'), onKeyDown: (e) => { if (e.key === 'Enter') add(ci, e.target.value); else if (e.key === 'Escape') setAdding(-1) }, onBlur: (e) => add(ci, e.target.value) })
          : h('button', { type: 'button', className: 'kbdb-addi', onClick: () => setAdding(ci) }, '+ ' + kt('Ajouter', 'Add'))) : null))))
}

/* ── board: one CRM-style widget — Pipeline / List / Calendar views, filter selects, search ── */
function BoardBody ({ wd, table, stale, compact }) {
  const [view, setView] = useState(wd.view || 'pipeline')
  const [q, setQ] = useState('')
  const [picks, setPicks] = useState({})
  const safeTable = table || { columns: [], rows: [] }
  const allRows = safeTable.rows || []
  const filteredRows = useMemo(() => model.boardRows(safeTable, wd, picks, q), [safeTable, wd, picks, q])
  const filteredTable = useMemo(() => Object.assign({}, safeTable, { rows: filteredRows }), [safeTable, filteredRows])
  const choices = useMemo(() => {
    const out = {}
    for (const f of wd.filterFields || []) {
      const seen = new Map()
      for (const r of allRows) { const v = r[f]; if (v === undefined || v === null || v === '') continue; if (!seen.has(String(v))) seen.set(String(v), v) }
      out[f] = Array.from(seen.values()).slice(0, 12)
    }
    return out
  }, [safeTable, wd])
  const colOf = (id) => (safeTable.columns || []).find((c) => c.id === id)
  const colLabel = (id) => { const c = colOf(id); return c ? colWord(wd, c.label) : id }
  const colTypeOf = (id) => { const c = colOf(id); return c ? c.type : 'string' }
  const segBtn = (v, icon, label) => h('button', { key: v, type: 'button', className: view === v ? 'on' : '', 'aria-pressed': view === v, onClick: () => setView(v) }, Ic(icon, 13), label)
  const toolbar = h('div', { className: 'kbdb-btools' },
    h('div', { className: 'kbdb-seg', role: 'group', 'aria-label': kt('Vue du panneau', 'Board view') },
      segBtn('pipeline', 'board', kt('Pipeline', 'Pipeline')),
      segBtn('list', 'table', kt('Liste', 'List')),
      segBtn('calendar', 'calendar', kt('Calendrier', 'Calendar'))),
    (wd.filterFields || []).map((f) => h('label', { key: f, className: 'kbdb-bsel' }, colLabel(f),
      h('select', { value: picks[f] || '', 'aria-label': colLabel(f), onChange: (e) => setPicks((p) => Object.assign({}, p, { [f]: e.target.value })) },
        h('option', { value: '' }, kt('Tous', 'All')),
        (choices[f] || []).map((v) => h('option', { key: String(v), value: String(v) }, ownWord(wd, f, colTypeOf(f), v)))))),
    h('div', { className: 'kbdb-tsearch' },
      h('span', { className: 'kbdb-tin' }, Ic('search', 14),
        h('input', { type: 'search', value: q, placeholder: kt('Rechercher (réf, mot du titre…)…', 'Search (ref, word in the title…)'), 'aria-label': kt('Rechercher dans le panneau', 'Search this board'), onChange: (e) => setQ(e.target.value) }),
        q ? h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Effacer la recherche', 'Clear the search'), onClick: () => setQ('') }, Ic('x', 13)) : null)),
    h('span', { className: 'kbdb-tcount' }, filteredRows.length + ' / ' + allRows.length))
  if (allRows.length === 0) return h(React.Fragment, null, toolbar, h(Empty, null, kt('Aucune ligne.', 'No rows.')))
  if (filteredRows.length === 0) return h(React.Fragment, null, toolbar, h('div', { className: 'kbdb-tnores' }, kt('Aucun résultat pour ces filtres.', 'No results for these filters.')))
  let body
  if (view === 'list') {
    const derived = Array.from(new Set([wd.label, wd.sub, wd.groupBy].concat(wd.filterFields || [], ['created', 'updated']))).filter((f) => f && colOf(f)).slice(0, model.LIMITS.tableCols)
    body = h(TableBody, { wd: Object.assign({}, wd, { columns: wd.listColumns && wd.listColumns.length ? wd.listColumns : derived.map((f) => ({ field: f, label: '', format: 'compact' })), limit: 40, where: undefined }), table: filteredTable, stale, search: false, wide: wd.label, compact: compact === true })
  } else if (view === 'calendar') {
    body = h(CalendarBody, { wd: Object.assign({}, wd, { at: wd.at, label: wd.label, state: wd.state || wd.groupBy }), table: filteredTable, stale })
  } else {
    const now = Date.now()
    const dateFields = Array.from(new Set([wd.at, 'created', 'updated'])).filter((f) => f && f !== wd.sub && colOf(f) && !(f === 'created' && colOf('created_at')) && !(f === 'updated' && colOf('updated_at')))
    const thumbField = wd.thumb || ((wd.listColumns || []).find((c) => c.format === 'image') || {}).field || ((safeTable.columns || []).find((c) => c.type === 'files') || {}).id || ''
    const thumbOf = (r) => {
      const v = r[thumbField]
      if (Array.isArray(v)) { const f = v.find((x) => x.url); return f ? { src: f.url, label: f.name } : null }
      if (typeof v === 'string' && v !== '') { const p = v.split(/\s*;\s*/).filter(Boolean); const src = p.length > 0 ? imageUrlOf(p[0]) : ''; if (src !== '') return { src, label: p[0] } }
      return null
    }
    body = h('div', { className: 'kbdb-kan' + (stale ? ' kbdb-stale' : ''), style: { '--cols': wd.columns.length } }, (wd.columns || []).map((c) => {
      const mine = filteredRows.filter((r) => String(r[wd.groupBy] === undefined || r[wd.groupBy] === null ? '' : r[wd.groupBy]).toLowerCase() === String(c.value).toLowerCase())
      const cards = mine.slice(0, wd.limit || 20)
      const cardKeys = rowSignatures(cards)
      return h('div', { key: String(c.value), className: 'kbdb-kcol' },
        h('h4', null, filterWord(c.label), h('span', { className: 'n' }, mine.length)),
        h('div', { className: 'kbdb-kcards' }, cards.map((r, i) => {
          const dates = dateFields.map((f) => (r[f] === undefined || r[f] === null || r[f] === '' ? '' : colLabel(f) + kt(' : ', ': ') + fmtWhen(r[f], colTypeOf(f), now))).filter(Boolean).join(' · ')
          const thumb = thumbField ? thumbOf(r) : null
          return h('div', { key: cardKeys[i], className: 'kbdb-kcard', style: { '--i': Math.min(i, 8) } },
            thumb ? h('a', { href: thumb.src, target: '_blank', rel: 'noopener', title: thumb.label, onClick: (e) => e.stopPropagation() }, h(Thumb, { src: thumb.src, label: thumb.label, large: true })) : null,
            r[wd.label] === undefined || r[wd.label] === null ? '' : ownWord(wd, wd.label, 'string', r[wd.label]),
            wd.sub && r[wd.sub] !== undefined && r[wd.sub] !== null && r[wd.sub] !== '' ? h('i', null, fmtWhen(r[wd.sub], colTypeOf(wd.sub), now)) : null,
            dates ? h('span', { className: 'kbdb-bdates' }, dates) : null)
        })))
    }))
  }
  return h('div', { className: 'kbdb-board' }, toolbar, body)
}

/* ── note ── */
// The text of an editable box, line by line. Enter in a contenteditable leaves <div> and <br> children, and textContent
// glues the lines ("good" + "hello" -> "goodhello"), so the box is read as lines the way the page lays them out: a block
// starts a line, and a <br> ends one unless it is the last child of its parent (that one only marks the end, or the empty
// line of a block) or sits right before a block (the block starts the next line by itself).
const isBlockEl = (n) => n !== undefined && n.nodeType === 1 && /^(DIV|P|LI|H[1-6])$/.test(n.nodeName)
function editableText (root) {
  const lines = ['']
  let started = false
  const walk = (n) => {
    const kids = Array.from(n.childNodes)
    kids.forEach((c, i) => {
      if (c.nodeType === 3) {
        if (c.data !== '') { lines[lines.length - 1] += c.data; started = true }
      } else if (c.nodeName === 'BR') {
        if (i < kids.length - 1 && !isBlockEl(kids[i + 1])) lines.push('')
        started = true
      } else if (c.nodeType === 1) {
        if (isBlockEl(c)) { if (started) lines.push(''); started = true }
        walk(c)
      }
    })
  }
  walk(root)
  return lines.join('\n')
}
// what a box keeps once you leave it: the text, and the box itself rewritten as that text (what you see is what is saved)
function leaveBox (el, oneLine) {
  let t = editableText(el)
  if (oneLine) t = t.replace(/\s*\n\s*/g, ' ').trim()
  if (el.textContent !== t) el.textContent = t
  return t
}
// a paste is plain text: no fonts, colours or blocks from wherever it was copied
const pastePlain = (oneLine) => (e) => {
  const cd = e.clipboardData
  if (!cd) return
  e.preventDefault()
  let t = cd.getData('text/plain')
  if (oneLine) t = t.replace(/\s*\n\s*/g, ' ')
  try { document.execCommand('insertText', false, t) } catch (_) {}
}
// one-line boxes (title, checklist item): Enter validates, it does not start a second line
const enterLeaves = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }

function NoteBody ({ wd, onPatch }) {
  if (wd.rules === true && Array.isArray(wd.check)) return h('div', { className: 'kbdb-rules' }, wd.check.map((c, k) => h('div', { key: k, className: 'kbdb-rule' }, Ic('check', 14), h('span', null, filterWord(c[0])))))
  const has = Array.isArray(wd.check)
  const save = (patch) => { if (typeof onPatch === 'function') onPatch(patch) }
  const setCheck = (i, fn) => { const next = wd.check.map((c) => c.slice()); fn(next[i]); save({ check: next }) }
  return h(React.Fragment, null,
    h('div', { className: 'kbdb-ntitle', contentEditable: true, suppressContentEditableWarning: true, 'data-ph': kt('Titre', 'Title'), onKeyDown: enterLeaves, onPaste: pastePlain(true), onBlur: (e) => save({ title: leaveBox(e.currentTarget, true) }) }, wd.title),
    has
      ? h('div', { className: 'kbdb-nbody', style: { whiteSpace: 'normal' } },
        wd.check.map((c, i) => h('div', { key: i, className: 'kbdb-check' + (c[1] ? ' done' : '') },
          h('button', { type: 'button', 'aria-label': kt('Cocher', 'Toggle'), 'aria-pressed': c[1] === 1, onClick: () => setCheck(i, (row) => { row[1] = row[1] ? 0 : 1 }) }, c[1] ? Ic('check', 12) : null),
          h('span', { contentEditable: true, suppressContentEditableWarning: true, onKeyDown: enterLeaves, onPaste: pastePlain(true), onBlur: (e) => { const t = leaveBox(e.currentTarget, true); setCheck(i, (row) => { row[0] = t }) } }, c[0]))),
        h('button', { type: 'button', className: 'kbdb-addi', onClick: () => save({ check: wd.check.concat([[kt('Nouvel élément', 'New item'), 0]]) }) }, '+ ' + kt('Ajouter un élément', 'Add an item')))
      : h('div', { className: 'kbdb-nbody', contentEditable: true, suppressContentEditableWarning: true, 'data-ph': kt('Écris ici', 'Write something'), onPaste: pastePlain(false), onBlur: (e) => save({ text: leaveBox(e.currentTarget, false) }) }, filterWord(wd.text || '')))
}

/* ── carousel ── */
const KIND_HUE = { slides: 1, pptx: 1, doc: 3, docx: 3, document: 3, md: 3, pdf: 6, 'mini app': 2, json: 2, png: 4, jpg: 4, mp4: 5 }
function CarouselBody ({ wd, table, stale, railRef }) {
  const cards = useMemo(() => model.carouselData(table, wd), [table, wd])
  if (cards.length === 0) return h(Empty, null, kt('Rien à parcourir.', 'Nothing to browse.'))
  return h('div', { className: 'kbdb-rail-wrap' }, h('div', { className: 'kbdb-rail' + (stale ? ' kbdb-stale' : ''), ref: railRef }, cards.map((c, i) => {
    const k = KIND_HUE[String(c.kind).toLowerCase()] || ((i % 6) + 1)
    return h('div', { key: i, className: 'kbdb-dcard', style: { '--i': Math.min(i, 10) } },
      h('span', { className: 'kbdb-thumb', style: { background: 'color-mix(in srgb, var(--kbdb-s' + k + ') 16%, var(--kbdb-l1))' } }, (c.kind || c.title || '?').slice(0, 4)),
      h('b', null, c.title), h('i', null, [c.kind, c.sub].filter((x) => x !== '').join(' · ')))
  })))
}

/* ── flow and sankey ── */
function FlowBody ({ wd, onPatch, edit, flowTables }) {
  const ref = useRef(null)
  const [nodes, setNodes] = useState(wd.nodes)
  useEffect(() => { setNodes(wd.nodes) }, [wd.nodes])
  // drawn with the live numbers; dragging and saving keep to the nodes as written
  const html = useMemo(() => {
    const tables = flowTables || {}
    const shown = nodes.map((n) => {
      const said = Object.assign({}, n, { t: filterWord(n.t) }, n.bind ? { bind: Object.assign({}, n.bind, { template: filterWord(n.bind.template) }) } : {})
      return n.bind ? model.liveNode(said, tables[n.bind.source.provider + '|' + JSON.stringify(n.bind.source.params)]) : said
    })
    return paintFlow(Object.assign({}, wd, { nodes: shown }), { label: wd.title, failLabel: kt('en cas d’échec', 'on failure') })
  }, [wd, nodes, flowTables])
  const onDown = (e) => {
    const g = e.target.closest ? e.target.closest('.kbdb-fnode') : null
    const svg = ref.current ? ref.current.querySelector('svg') : null
    if (g === null || svg === null) return
    const id = g.getAttribute('data-nid')
    const n = nodes.find((x) => x.id === id)
    if (n === undefined) return
    const pt = (ev) => { const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()) }
    const p0 = pt(e); const ox = p0.x - n.x; const oy = p0.y - n.y
    let latest = nodes
    const mv = (ev) => {
      const p = pt(ev)
      latest = nodes.map((x) => (x.id === id ? Object.assign({}, x, { x: Math.round(Math.max(0, Math.min(780, p.x - ox))), y: Math.round(Math.max(0, Math.min(160, p.y - oy))) }) : x))
      setNodes(latest)
    }
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (typeof onPatch === 'function') onPatch({ nodes: latest }) }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up)
    e.preventDefault()
  }
  return h('div', { className: 'kbdb-chart', ref, onPointerDown: onDown, dangerouslySetInnerHTML: { __html: html } })
}
function SankeyBody ({ wd, table, stale }) {
  const ref = useRef(null)
  const { w, h: ht } = useSize(ref)
  const sk = useMemo(() => model.sankeyData(table, wd), [table, wd])
  if (sk.empty) return h(Empty, null, kt('Rien à afficher.', 'Nothing to show.'))
  const svg = w > 60 && ht > 60 ? paintSankey(sk, w, ht, { unit: wd.unit || '', label: wd.title }) : ''
  return h('div', { className: 'kbdb-chart' + (stale ? ' kbdb-stale' : ''), ref, dangerouslySetInnerHTML: { __html: svg } })
}

/* ── who does what, live (kaby.flow) and what Kaby saves you (kaby.gain) ── */
const LIVE_VIEW_NAME = { tree: () => kt('Arbre', 'Tree'), neural: () => kt('Neurones', 'Neurons'), stars: () => kt('Constellation', 'Constellation'), flow: () => kt('Flux', 'Flow') }
const LIVE_VIEW_ICON = { tree: 'vtree', neural: 'vneural', stars: 'spark', flow: 'vflow' }
const LIVE_CH_TONE = { chat: 's1', phone: 's3', whatsapp: 's3', telegram: 's1', automation: 's4', wake: 's5', assistant: 's6', other: 's6' }
const LIVE_TEAM_TONE = ['s6', 's3', 's1', 's4', 's5', 's2']
const readPref = (k) => { try { return window.localStorage.getItem(k) } catch (e) { return null } }
const writePref = (k, v) => { try { window.localStorage.setItem(k, v) } catch (e) { /* private mode: the choice lasts the visit */ } }
const isDarkAt = (el) => { try { return (el && el.closest('[data-ds-dark-theme]') !== null) || document.body.hasAttribute('data-ds-dark-theme') } catch (e) { return false } }
/** the element of a node or of a link, by its exact id (ids hold colons and spaces: no selector escaping needed) */
const byAttr = (root, sel, attr, id) => { if (!root) return null; for (const el of root.querySelectorAll(sel)) if (el.getAttribute(attr) === id) return el; return null }
const liveName = (n) => (n.kind === 'channel' ? channelName(n.label) : (n.kind === 'app' ? appName(n.app) : filterWord(n.label)))
/** the graph with what the page draws: each node's tone, its team's order, its children */
function liveGraph (table) {
  const g = model.flowGraph(table)
  const by = {}
  for (const n of g.nodes) by[n.id] = Object.assign({}, n, { kids: [], parents: [], f: 0 })
  for (const [a, b, w] of g.edges) { if (by[a] && by[b]) { by[a].kids.push(b); by[b].parents.push([a, w]) } }
  const teams = g.nodes.filter((n) => n.kind === 'team').map((n) => n.id)
  for (const n of Object.values(by)) {
    const t = n.kind === 'team' ? n.id : (n.kind === 'agent' ? n.parents.map((p) => p[0])[0] : '')
    n.tone = n.kind === 'app' ? LIVE_TEAM_TONE[(g.nodes.filter((x) => x.kind === 'app').findIndex((x) => x.id === n.id) + 2) % LIVE_TEAM_TONE.length] : n.kind === 'root' ? 'accent' : (n.kind === 'channel' ? (LIVE_CH_TONE[n.label] || 's6') : (t ? LIVE_TEAM_TONE[Math.max(0, teams.indexOf(t)) % LIVE_TEAM_TONE.length] : 's6'))
  }
  return { N: by, E: g.edges, ids: (kind) => g.nodes.filter((n) => n.kind === kind).map((n) => n.id), teams }
}
/** a made-up event of the sample: a member picked by its weight, one of its apps */
function sampleLiveEvent (G) {
  const agents = G.ids('agent').map((id) => G.N[id]).filter((n) => n.count > 0)
  if (agents.length === 0) return null
  let r = Math.random() * agents.reduce((a, n) => a + n.count, 0)
  let a = agents[0]
  for (const n of agents) { r -= n.count; if (r <= 0) { a = n; break } }
  const team = a.parents.length > 0 ? a.parents[0][0] : ''
  const chans = G.ids('channel')
  const ch = chans.length > 0 ? chans[Math.floor(Math.random() * chans.length)] : ''
  const app = a.kids.length > 0 ? a.kids[Math.floor(Math.random() * a.kids.length)] : ''
  const roll = Math.random()
  const tone = roll < 0.1 ? 'wait' : (roll < 0.16 && a.state === 'failed' ? 'bad' : (app ? 'run' : 'ok'))
  return { kind: tone === 'wait' ? 'asked' : (app ? 'call' : 'end'), tone, path: [ch, 'k', team, a.id].concat(app ? [app] : []).filter((x) => x !== ''), channel: ch ? G.N[ch].label : 'chat', app: app ? G.N[app].app : '', tool: '', title: liveName(a), at: Date.now(), who: team ? liveName(G.N[team]) : '' }
}
/** the live events: the activity journal's stream, or with the sample one made-up event every 1.7 s; nothing while paused */
function useLiveEvents (on, sample, G, meta, onEvent) {
  const cb = useRef(onEvent); cb.current = onEvent
  const cur = useRef({ G, meta }); cur.current = { G, meta }
  useEffect(() => {
    if (!on) return undefined
    if (sample) {
      const id = setInterval(() => { if (document.hidden) return; const e = sampleLiveEvent(cur.current.G); if (e) cb.current(e) }, 1700)
      return () => clearInterval(id)
    }
    let es = null
    try { es = new window.EventSource('/kybernos-log/stream') } catch (e) { return undefined }
    es.addEventListener('record', (m) => {
      let rec = null
      try { rec = JSON.parse(m.data) } catch (e) { return }
      const ev = model.liveEvent(rec, cur.current.meta, { nodes: Object.values(cur.current.G.N) })
      if (ev) cb.current(ev)
    })
    return () => { try { es.close() } catch (e) { /* closed */ } }
  }, [on, sample])
}
const liveText = (e) => {
  if (e.kind === 'call') return (e.app ? appName(e.app) : kt('Une app', 'An app')) + (e.tool ? ' · ' + e.tool : '') + (e.title && !e.tool ? ' · ' + e.title : '')
  if (e.kind === 'asked') return kt('Attend ton oui', 'Waits for your yes') + (e.title ? ' · ' + e.title : '')
  if (e.kind === 'decided') return kt('Décidé', 'Decided') + (e.title ? ' · ' + e.title : '')
  if (e.kind === 'start') return kt('Nouvelle demande', 'New request') + (e.title ? ' · ' + e.title : '')
  return (e.tone === 'bad' ? kt('Échec', 'Failed') : kt('Demande terminée', 'Request done')) + (e.title ? ' · ' + e.title : '')
}
const liveWho = (e) => (e.who ? e.who : (e.kaby ? 'Kaby' : (e.channel === 'automation' ? kt('Automatisation', 'Automation') : kt('Un chat', 'A chat'))))

// the canvas views: where each node sits, then one frame
function liveLayout (view, G, W, H, rot) {
  const N = G.N
  const vert = W < 560
  if (view === 'neural') {
    const L = [G.ids('channel'), ['k'], G.ids('team'), G.ids('agent'), G.ids('app')].filter((l) => l.length > 0 && l.every((id) => N[id]))
    L.forEach((ly, i) => ly.forEach((id, j) => {
      const along = (j + 0.5) / ly.length
      const step = L.length > 1 ? i / (L.length - 1) : 0.5
      if (vert) { N[id].x = 16 + along * (W - 32); N[id].y = 30 + step * (H - 60) } else { N[id].x = 96 + step * (W - (G.ids('app').length === 0 ? 250 : 210)); N[id].y = 22 + along * (H - 44) }
    }))
  } else if (view === 'stars') {
    const cx = W / 2; const cy = H / 2; const m = Math.min(W, H); const kx = Math.max(1, Math.min(1.6, (W / 2 - 90) / (0.45 * m)))
    const P = (id, a, r) => { N[id].x = cx + Math.cos(a) * r * m * kx; N[id].y = cy + Math.sin(a) * r * m; N[id].a = a }
    if (N.k) { N.k.x = cx; N.k.y = cy; N.k.a = 0 }
    G.ids('channel').forEach((id, j, l) => P(id, rot * 1.6 + (j / l.length) * 6.283, 0.13))
    const teams = G.ids('team')
    const appAng = {}
    teams.forEach((tid, i) => {
      const a0 = rot + (i / Math.max(1, teams.length)) * 6.283 - 1.57
      P(tid, a0, 0.25)
      const kids = N[tid].kids.filter((k) => N[k].kind === 'agent')
      kids.forEach((aid, k) => { const aa = a0 + (k - (kids.length - 1) / 2) * 0.28; P(aid, aa, 0.37); for (const ap of N[aid].kids) (appAng[ap] = appAng[ap] || []).push(aa) })
    })
    const apps = G.ids('app')
    const st = 6.283 / Math.max(1, apps.length)
    apps.map((id) => [id, (appAng[id] || [0]).reduce((s, a) => s + a, 0) / (appAng[id] || [0]).length]).sort((a, b) => a[1] - b[1]).forEach(([id], i) => P(id, rot - 1.2 + i * st, 0.46))
  } else {
    const cols = [G.ids('channel'), ['k'], G.ids('team'), G.ids('app')].filter((c) => c.every((id) => N[id]))
    const xs = vert ? [18, W * 0.36, W * 0.62, W - 18] : [86, W * 0.34, W * 0.6, W - 110]
    cols.forEach((cl, i) => {
      const tot = cl.reduce((s, id) => s + Math.max(1, N[id].count), 0); const gap = 8
      const sc = (H - 36 - gap * Math.max(0, cl.length - 1)) / Math.max(1, tot)
      let y = 18
      cl.forEach((id) => { const hh = Math.max(6, Math.max(1, N[id].count) * sc); N[id].x = xs[i]; N[id].y = y + hh / 2; N[id].h = hh; y += hh + gap })
    })
  }
}
const liveCurve = (view, a, b, W) => {
  if (view === 'stars') return (u) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u })
  const vert = W < 560 && view === 'neural'
  const p = vert ? [a, { x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 }, b] : [a, { x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }, b]
  return (u) => { const v = 1 - u; return { x: v * v * v * p[0].x + 3 * v * v * u * p[1].x + 3 * v * u * u * p[2].x + u * u * u * p[3].x, y: v * v * v * p[0].y + 3 * v * v * u * p[1].y + 3 * v * u * u * p[2].y + u * u * u * p[3].y } }
}
const liveStroke = (ctx, f, steps) => { ctx.beginPath(); for (let i = 0; i <= steps; i++) { const q = f(i / steps); if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y) } ctx.stroke() }
const LOGO_IMG = new Map()
const logoImg = (app) => {
  if (!/^[a-z0-9_-]{1,40}$/.test(app)) return null
  loadKnownLogos()
  if (!KNOWN_LOGOS.ready || KNOWN_LOGOS.set === null || !KNOWN_LOGOS.set.has(app)) return null
  let im = LOGO_IMG.get(app)
  if (im === undefined) { im = new window.Image(); im.src = '/kybernos-cloud/connections/logo?slug=' + encodeURIComponent(app); LOGO_IMG.set(app, im) }
  return im.complete && im.naturalWidth > 0 ? im : null
}
function liveFrame (cv, E, view, dt, time) {
  const W = cv.clientWidth; const H = cv.clientHeight
  if (W < 10 || H < 10) return
  const dpr = window.devicePixelRatio || 1
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  E.frames = (E.frames || 0) + 1
  const dk = isDarkAt(cv)
  if (dk !== E.dark || E.frames % 30 === 0) { E.dark = dk; E.colors = liveColors(cv) }
  const G = E.G; const N = G.N; const C = E.colors; const D = E.dark
  const ink = D ? '#ffffff' : '#0f1115'
  if (view === 'stars' && E.moving && !E.hover) E.rot += dt * 0.035
  liveLayout(view, G, W, H, E.rot)
  ctx.clearRect(0, 0, W, H)
  if (view === 'stars') {
    if (!E.stars) E.stars = Array.from({ length: 120 }, () => [Math.random(), Math.random(), Math.random() * 1.2 + 0.2, Math.random() * 6])
    ctx.fillStyle = ink
    for (const [x, y, r, ph] of E.stars) { ctx.globalAlpha = (D ? 0.12 : 0.06) + (E.moving ? 0.2 * (1 + Math.sin(time * 1.3 + ph)) / 2 : 0.08); ctx.beginPath(); ctx.arc(x * W, y * H, r, 0, 6.283); ctx.fill() }
    ctx.globalAlpha = 1
  }
  const hv = E.hover && N[E.hover] ? N[E.hover] : null
  const col = (n) => C[n.tone] || C.accent
  const touches = (e) => hv !== null && (e[0] === hv.id || e[1] === hv.id || (hv.kind === 'team' && (N[e[0]].parents.some((p) => p[0] === hv.id) || N[e[1]].parents.some((p) => p[0] === hv.id))))
  ctx.lineCap = 'round'
  if (view === 'flow') {
    const fe = []
    const TP = {}
    for (const [a, b, w] of G.E) {
      if (N[a].kind === 'agent' && N[b].kind === 'app') { const t = N[a].parents.length > 0 ? N[a].parents[0][0] : ''; if (t) TP[t + '|' + b] = (TP[t + '|' + b] || 0) + w } else if (N[b].kind !== 'agent') fe.push([a, b, w])
    }
    for (const k of Object.keys(TP)) { const [a, b] = k.split('|'); fe.push([a, b, TP[k]]) }
    const tot = fe.filter((e) => e[1] === 'k').reduce((s, e) => s + e[2], 0) || 1
    const sc = (H - 90) / tot
    for (const e of fe) {
      const a = N[e[0]]; const b = N[e[1]]
      if (a.x === undefined || b.x === undefined) continue
      const on = touches(e)
      ctx.strokeStyle = col(b.kind === 'app' ? a : b); ctx.globalAlpha = on ? 0.55 : (hv ? 0.07 : 0.2); ctx.lineWidth = Math.max(1.5, Math.min(40, e[2] * sc)); ctx.lineCap = 'butt'
      const f = liveCurve(view, { x: a.x + 5, y: a.y }, { x: b.x - 5, y: b.y }, W)
      liveStroke(ctx, f, 28)
      if (E.moving) { ctx.globalAlpha = 0.5; ctx.fillStyle = ink; const k = Math.max(1, Math.round(e[2] / 4)); for (let i = 0; i < Math.min(k, 6); i++) { const q = f((time * 0.22 + i / k + e[2] * 0.137) % 1); ctx.beginPath(); ctx.arc(q.x, q.y, 1.3, 0, 6.283); ctx.fill() } }
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'round'
  } else {
    for (const e of G.E) {
      const a = N[e[0]]; const b = N[e[1]]
      if (a.x === undefined || b.x === undefined) continue
      const on = touches(e)
      ctx.strokeStyle = on ? col(b) : ink; ctx.globalAlpha = on ? 0.9 : (view === 'stars' ? 0.15 : 0.17); ctx.lineWidth = on ? 2 : 1
      liveStroke(ctx, liveCurve(view, a, b, W), view === 'stars' ? 1 : 18)
    }
    ctx.globalAlpha = 1
  }
  // the pulses: one dot per live event, along its path, each node it reaches lights up
  for (const p of E.pulses) {
    p.u += dt / 0.42
    while (p.u >= 1 && p.i < p.path.length - 1) { p.u -= 1; p.i += 1; const n = N[p.path[p.i]]; if (n) { n.f = 1; E.ripples.push({ x: n.x, y: n.y, t: 0, c: p.c }) } }
    if (p.i >= p.path.length - 1) { p.done = true; continue }
    const a = N[p.path[p.i]]; const b = N[p.path[p.i + 1]]
    if (!a || !b || a.x === undefined || b.x === undefined) { p.done = true; continue }
    const q = liveCurve(view, a, b, W)(Math.min(1, p.u))
    p.trail.push(q); if (p.trail.length > 12) p.trail.shift()
    ctx.fillStyle = p.c
    p.trail.forEach((t, j) => { ctx.globalAlpha = (j / p.trail.length) * 0.5; ctx.beginPath(); ctx.arc(t.x, t.y, 1 + j / 5, 0, 6.283); ctx.fill() })
    ctx.globalAlpha = 1; ctx.shadowBlur = 16; ctx.shadowColor = p.c; ctx.fillStyle = D ? '#ffffff' : p.c; ctx.beginPath(); ctx.arc(q.x, q.y, 3.4, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0
  }
  E.pulses = E.pulses.filter((p) => !p.done)
  for (const r of E.ripples) { r.t += dt; ctx.strokeStyle = r.c; ctx.globalAlpha = Math.max(0, 0.8 - r.t * 1.2); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(r.x, r.y, 8 + r.t * 40, 0, 6.283); ctx.stroke() }
  ctx.globalAlpha = 1
  E.ripples = E.ripples.filter((r) => r.t < 0.7)
  // the nodes and their names
  const vert = W < 560
  ctx.textBaseline = 'middle'
  for (const n of Object.values(N)) {
    if (n.x === undefined) continue
    n.f = Math.max(0, n.f - dt * 1.6)
    const c = col(n)
    const dim = hv !== null && hv.id !== n.id && n.id !== 'k' && !(hv.kind === 'team' && n.parents.some((p) => p[0] === hv.id))
    ctx.globalAlpha = dim ? 0.45 : 1
    if (view === 'flow') {
      ctx.shadowBlur = 6 + n.f * 24; ctx.shadowColor = c; ctx.fillStyle = c; ctx.fillRect(n.x - 5, n.y - n.h / 2, 10, n.h); ctx.shadowBlur = 0
    } else {
      const r = ({ root: 19, team: 11, agent: 7, app: 11, channel: 6 }[n.kind] || 7) * (1 + n.f * 0.35)
      ctx.shadowBlur = 10 + n.f * 26; ctx.shadowColor = c
      ctx.fillStyle = n.kind === 'app' ? '#ffffff' : c
      ctx.beginPath()
      if (n.kind === 'app') { if (typeof ctx.roundRect === 'function') ctx.roundRect(n.x - r, n.y - r, r * 2, r * 2, 5); else ctx.rect(n.x - r, n.y - r, r * 2, r * 2) } else ctx.arc(n.x, n.y, r, 0, 6.283)
      ctx.fill(); ctx.shadowBlur = 0
      if (n.kind === 'app') { ctx.strokeStyle = '#0000001f'; ctx.lineWidth = 1; ctx.stroke() }
      if (n.kind === 'root') { ctx.strokeStyle = c; ctx.globalAlpha = E.moving ? 0.35 + 0.25 * Math.sin(time * 2) : 0.4; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(n.x, n.y, r + 7 + (E.moving ? 2 * Math.sin(time * 2) : 0), 0, 6.283); ctx.stroke(); ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff'; ctx.font = '700 14px Figtree,-apple-system,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('K', n.x, n.y + 1) }
      if (n.kind === 'app') {
        const im = logoImg(n.app)
        if (im !== null) ctx.drawImage(im, n.x - r * 0.68, n.y - r * 0.68, r * 1.36, r * 1.36)
        else { ctx.fillStyle = '#0f1115'; ctx.font = '600 11px Figtree,-apple-system,sans-serif'; ctx.textAlign = 'center'; ctx.fillText((n.app || '?').charAt(0).toUpperCase(), n.x, n.y + 1) }
      }
      if (n.kind === 'agent' && n.state !== 'done') { ctx.strokeStyle = n.state === 'failed' ? C.err : C.warn; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(n.x, n.y, r + 3.5, 0, 6.283); ctx.stroke() }
    }
    const show = !vert || n.kind === 'root' || n.kind === 'team' || view === 'flow'
    const star = view === 'stars' && ((n.kind === 'channel' && (hv === null || hv.id !== n.id)) || (n.kind === 'agent' && (hv === null || (hv.id !== n.id && !n.parents.some((p) => p[0] === hv.id)))))
    if (show && !star) {
      let label = liveName(n)
      ctx.font = (n.kind === 'team' || n.kind === 'root' ? '600 12px ' : '500 11px ') + 'Figtree,-apple-system,sans-serif'
      let x = n.x; let y = n.y; let al = 'center'
      if (view === 'flow') {
        if (n.kind === 'channel') { x -= 10; al = 'right' } else if (n.kind === 'app') { x += 10; al = 'left' } else y -= n.h / 2 + 9
        if (vert && n.kind !== 'root' && n.kind !== 'team') { al = n.kind === 'channel' ? 'left' : 'right'; x = n.kind === 'channel' ? n.x + 9 : n.x - 9 }
      } else if (view === 'neural') {
        // members beside their dot when they are the last layer or too close for a name under each (a team of many members)
        const side = n.kind === 'agent' && !vert && (G.ids('app').length === 0 || H / Math.max(1, G.ids('agent').length) < 30)
        if (n.kind === 'channel' && !vert) { x -= 12; al = 'right' } else if (n.kind === 'app' && !vert) { x += 15; al = 'left' } else if (side) { x += 11; al = 'left'; y += 4 } else y += n.kind === 'root' ? 34 : (n.kind === 'team' ? 22 : 15)
      } else if (n.kind === 'root') y += 36
      else if (n.kind !== 'channel') { const ca = Math.cos(n.a || 0); al = ca > 0.3 ? 'left' : (ca < -0.3 ? 'right' : 'center'); x += ca * 16; y += Math.sin(n.a || 0) * 16 + (al === 'center' ? Math.sign(Math.sin(n.a || 0)) * 6 : 0) } else y += 14
      const room = view === 'neural' && vert && n.kind === 'team' ? W / Math.max(1, G.ids('team').length) - 8 : 0
      if (room > 0 && ctx.measureText(label).width > room) { while (label.length > 2 && ctx.measureText(label + '…').width > room) label = label.slice(0, -1); label += '…' }
      ctx.textAlign = al; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'
      ctx.strokeStyle = D ? '#0a0c10' : '#ffffff'; ctx.globalAlpha = dim ? 0.4 : 0.85; ctx.strokeText(label, x, y)
      ctx.fillStyle = ink; ctx.globalAlpha = dim ? 0.4 : (n.kind === 'agent' || n.kind === 'channel' ? 0.72 : 0.92); ctx.fillText(label, x, y)
    }
    ctx.globalAlpha = 1
  }
  if (hv !== null && hv.x !== undefined) {
    const t1 = liveName(hv)
    const t2 = liveCount(hv) + (hv.state === 'failed' ? kt(' · un échec', ' · a failure') : (hv.state === 'queued' ? kt(' · attend ton oui', ' · waits for your yes') : ''))
    ctx.font = '600 12px Figtree,-apple-system,sans-serif'
    const w = Math.max(ctx.measureText(t1).width, ctx.measureText(t2).width) + 20
    const x = Math.min(W - w - 8, Math.max(8, hv.x + 14)); const y = Math.max(8, Math.min(H - 52, hv.y - 54))
    ctx.shadowBlur = 14; ctx.shadowColor = '#0000002e'; ctx.fillStyle = '#ffffff'; ctx.beginPath()
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, 44, 10); else ctx.rect(x, y, w, 44)
    ctx.fill(); ctx.shadowBlur = 0
    ctx.textAlign = 'left'; ctx.fillStyle = '#0f1115'; ctx.fillText(t1, x + 10, y + 15); ctx.font = '500 11px Figtree,-apple-system,sans-serif'; ctx.fillStyle = '#61666b'; ctx.fillText(t2, x + 10, y + 31)
  }
}
const liveCount = (n) => {
  const v = model.formatNumber(n.count, 'compact')
  if (n.kind === 'app') return n.count === 0 ? kt('prévue pour ce rôle', 'declared for this role') : v + ' ' + (n.count === 1 ? kt('action', 'action') : kt('actions', 'actions'))
  if (n.kind === 'channel' || n.kind === 'root' || n.team === 'self') return v + ' ' + (n.count === 1 ? kt('demande', 'request') : kt('demandes', 'requests'))
  return v + ' ' + (n.count === 1 ? kt('exécution', 'run') : kt('exécutions', 'runs'))
}
const liveColors = (el) => {
  const cs = window.getComputedStyle(el)
  const v = (k, d) => (cs.getPropertyValue(k) || '').trim() || d
  return { accent: v('--kbdb-accent', '#4176e6'), s1: v('--kbdb-s1', '#2a78d6'), s2: v('--kbdb-s2', '#eb6834'), s3: v('--kbdb-s3', '#1baf7a'), s4: v('--kbdb-s4', '#eda100'), s5: v('--kbdb-s5', '#e87ba4'), s6: v('--kbdb-s6', '#4a3aa7'), ok: v('--kbdb-ok', '#22c55e'), warn: v('--kbdb-warn', '#f59e0b'), err: v('--kbdb-err', '#ec1313') }
}
function LiveCanvas ({ engine, view, moving, inView }) {
  const ref = useRef(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return undefined
    const E = engine.current
    E.colors = liveColors(cv); E.dark = isDarkAt(cv); E.moving = moving
    let raf = 0; let last = 0
    const frame = (ts) => {
      const dt = last === 0 ? 0 : Math.min(0.05, (ts - last) / 1000); last = ts
      liveFrame(cv, E, view, dt, ts / 1000)
      if (moving && inView && !document.hidden) raf = requestAnimationFrame(frame); else raf = 0
    }
    raf = requestAnimationFrame(frame)
    E.redraw = () => { if (raf === 0) raf = requestAnimationFrame(frame) }
    const ro = new window.ResizeObserver(() => { E.colors = liveColors(cv); E.dark = isDarkAt(cv); if (E.redraw) E.redraw() })
    ro.observe(cv)
    const vis = () => { if (!document.hidden && E.redraw) E.redraw() }
    document.addEventListener('visibilitychange', vis)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis); E.redraw = null }
  }, [view, moving, inView, engine])
  const pick = (e) => {
    const E = engine.current; const r = e.currentTarget.getBoundingClientRect(); const x = e.clientX - r.left; const y = e.clientY - r.top
    let best = null; let bd = 22
    for (const n of Object.values(E.G.N)) { if (n.x === undefined) continue; const d = Math.hypot(n.x - x, (n.y - y) * (view === 'flow' ? Math.min(1, 20 / (n.h || 20)) : 1)); if (d < bd) { bd = d; best = n.id } }
    return best
  }
  return h('canvas', {
    ref, className: 'kbdb-lvcv', role: 'img', 'aria-label': kt('Qui fait quoi : Kaby, ses canaux, ses équipes et les apps', 'Who does what: Kaby, its channels, its teams and the apps'),
    onMouseMove: (e) => { const E = engine.current; const id = pick(e); if (id !== E.hover) { E.hover = id; if (E.redraw) E.redraw() } },
    onMouseLeave: () => { const E = engine.current; E.hover = null; if (E.redraw) E.redraw() },
  })
}
/** the tree: Kaby, its teams, their members (and the apps each touches), the links drawn once laid out; a live event runs its dot down */
function LiveTree ({ engine, moving }) {
  const box = useRef(null)
  const svg = useRef(null)
  const G = engine.current.G
  const teams = G.ids('team').map((id) => G.N[id])
  const draw = useCallback(() => {
    const b = box.current; const s = svg.current
    if (!b || !s) return
    if (b.clientWidth < 520) { s.innerHTML = ''; return }
    const R = b.getBoundingClientRect()
    const at = (id) => { const el = byAttr(b, '[data-node]', 'data-node', id); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left - R.left, r: r.right - R.left, y: r.top - R.top + r.height / 2 } }
    const curve = (a, c) => { const mx = (a.r + c.l) / 2; return 'M' + a.r + ',' + a.y + ' C' + mx + ',' + a.y + ' ' + mx + ',' + c.y + ' ' + c.l + ',' + c.y }
    const root = at('k')
    let html = ''
    for (const t of teams) {
      const tb = at(t.id); if (!root || !tb) continue
      html += '<path data-seg="' + esc(t.id) + '" d="' + curve(root, tb) + '"/>'
      for (const aid of t.kids) { const ab = at(aid); if (ab) html += '<path data-seg="' + esc(aid) + '" d="' + curve(tb, ab) + '"/>' }
    }
    s.innerHTML = html
  }, [G])
  useLayoutEffect(() => {
    draw()
    const ro = new window.ResizeObserver(() => draw())
    if (box.current) ro.observe(box.current)
    return () => ro.disconnect()
  }, [draw])
  // the dots of live events, moved along the drawn links
  useEffect(() => {
    const E = engine.current
    if (!moving) { E.treeFire = null; return undefined }
    const dots = []
    let raf = 0; let last = 0
    const ping = (id) => { const el = byAttr(box.current, '[data-node]', 'data-node', id); if (el) { el.classList.remove('ping'); void el.offsetWidth; el.classList.add('ping') } }
    const step = (ts) => {
      const dt = last === 0 ? 0 : Math.min(0.05, (ts - last) / 1000); last = ts
      for (const d of dots) {
        d.u += dt / 0.5
        if (d.u >= 1) { d.u = 0; d.i += 1; ping(d.segs[d.i - 1].id) }
        if (d.i >= d.segs.length) { d.el.remove(); d.done = true; continue }
        const p = d.segs[d.i].el
        try { const q = p.getPointAtLength(p.getTotalLength() * d.u); d.el.setAttribute('cx', q.x); d.el.setAttribute('cy', q.y) } catch (e) { d.done = true; d.el.remove() }
      }
      for (let i = dots.length - 1; i >= 0; i--) if (dots[i].done) dots.splice(i, 1)
      raf = dots.length > 0 ? requestAnimationFrame(step) : 0
      if (raf === 0) last = 0
    }
    E.treeFire = (path, color) => {
      const s = svg.current; if (!s) return
      ping('k')
      const segs = path.filter((id) => { const n = E.G.N[id]; return n && (n.kind === 'team' || n.kind === 'agent') }).map((id) => ({ id, el: byAttr(s, 'path[data-seg]', 'data-seg', id) })).filter((x) => x.el !== null)
      if (segs.length === 0) { for (const id of path) ping(id); return }
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      el.setAttribute('r', '4.5'); el.setAttribute('fill', color); el.setAttribute('style', 'filter:drop-shadow(0 0 6px ' + color + ')')
      s.appendChild(el)
      dots.push({ el, segs, i: 0, u: 0 })
      if (raf === 0) raf = requestAnimationFrame(step)
    }
    return () => { cancelAnimationFrame(raf); for (const d of dots) d.el.remove(); E.treeFire = null }
  }, [moving, engine])
  const dot = (st) => h('i', { className: 'kbdb-lvsd ' + (st === 'failed' ? 'bad' : (st === 'queued' ? 'wait' : '')) })
  const total = G.N.k ? G.N.k.count : 0
  return h('div', { className: 'kbdb-lvtree', ref: box },
    h('svg', { className: 'kbdb-lvlinks', ref: svg, 'aria-hidden': 'true' }),
    h('div', { className: 'kbdb-lvroot', 'data-node': 'k' }, h('span', { className: 'big' }, 'K'), h('b', null, 'Kaby'),
      h('small', null, model.formatNumber(total, 'compact') + ' ' + (total === 1 ? kt('demande', 'request') : kt('demandes', 'requests')) + ' · ' + teams.length + ' ' + (teams.length === 1 ? kt('équipe', 'team') : kt('équipes', 'teams')))),
    h('div', { className: 'kbdb-lvcol' }, teams.map((t, i) => h('div', { key: t.id, className: 'kbdb-lvnd tm', 'data-node': t.id, style: { order: i * 10 + 1 } },
      h('span', { className: 'kbdb-av', style: { background: 'color-mix(in srgb,var(--kbdb-' + t.tone + ') 16%,transparent)', color: 'var(--kbdb-' + t.tone + ')' } }, t.team === 'self' ? 'K' : liveName(t).charAt(0).toUpperCase()),
      h('span', { className: 'tx' }, h('span', { className: 'nm' }, liveName(t)), h('span', { className: 'mb' }, t.kids.length + ' ' + (t.kids.length === 1 ? kt('membre', 'member') : kt('membres', 'members')))),
      h('span', { className: 'ct' }, model.formatNumber(t.count, 'compact')), dot(t.state)))),
    h('div', { className: 'kbdb-lvcol' }, teams.map((t, i) => t.kids.map((aid, k) => {
      const a = G.N[aid]
      return h('div', { key: aid, className: 'kbdb-lvnd ag', 'data-node': aid, style: { order: i * 10 + k + 2 }, title: liveCount(a) },
        h('span', { className: 'tx' }, h('span', { className: 'nm' }, liveName(a)), a.kids.length > 0 ? h('span', { className: 'mb' }, a.kids.slice(0, 4).map((p) => h(AppLogo, { key: p, app: G.N[p].app }))) : null),
        h('span', { className: 'ct' }, model.formatNumber(a.count, 'compact')), dot(a.state))
    }))))
}
function LiveBody ({ wd, table, sample, inView }) {
  const vKey = 'kybernos.dashboards.view.' + wd.id
  const [view, setView] = useState(() => { const v = readPref(vKey); return model.LIVE_VIEWS.includes(v) ? v : (wd.view || 'tree') })
  const [on, setOn] = useState(() => !reduceMotion())
  const [feed, setFeed] = useState([])
  const [count, setCount] = useState(0)
  const G = useMemo(() => liveGraph(table), [table])
  const engine = useRef({ G, pulses: [], ripples: [], hover: null, rot: 0, colors: {}, dark: false, moving: false })
  engine.current.G = G
  useEffect(() => { setFeed([]); setCount(0) }, [sample])
  useLiveEvents(on, sample === true, G, table && table.meta, (e) => {
    const E = engine.current
    const tone = E.colors[e.tone === 'bad' ? 'err' : (e.tone === 'wait' ? 'warn' : '')] || (e.path.length > 2 && E.G.N[e.path[2]] ? E.colors[E.G.N[e.path[2]].tone] : E.colors.accent) || '#4176e6'
    const path = e.path.filter((id) => E.G.N[id])
    if (path.length > 1 && !reduceMotion()) { E.pulses.push({ path: view === 'flow' ? path.filter((id) => E.G.N[id].kind !== 'agent') : path, i: 0, u: 0, trail: [], c: tone }); if (E.G.N[path[0]]) E.G.N[path[0]].f = 1; if (E.redraw) E.redraw() }
    if (view === 'tree' && typeof E.treeFire === 'function' && !reduceMotion()) E.treeFire(path, tone)
    setCount((c) => c + 1)
    setFeed((f) => [Object.assign({ key: Date.now() + ':' + Math.random() }, e)].concat(f).slice(0, 8))
  })
  const pickView = (v) => { setView(v); writePref(vKey, v); engine.current.pulses = []; engine.current.hover = null }
  const moving = on && !reduceMotion()
  const blank = G.ids('team').length === 0 && G.ids('channel').length === 0
  const now = Date.now()
  return h('div', { className: 'kbdb-lv' },
    h('div', { className: 'kbdb-lvbar' },
      h('div', { className: 'kbdb-vseg', role: 'group', 'aria-label': kt('Vue', 'View') }, model.LIVE_VIEWS.map((v) => h('button', { key: v, type: 'button', 'aria-pressed': view === v, 'aria-label': LIVE_VIEW_NAME[v](), title: LIVE_VIEW_NAME[v](), className: view === v ? 'on' : '', onClick: () => pickView(v) }, Ic(LIVE_VIEW_ICON[v], 13), h('span', { className: 'l' }, LIVE_VIEW_NAME[v]())))),
      h('span', { className: 'kbdb-lvcount' }, count > 0 ? '+' + count + kt(' depuis l’ouverture', ' since you opened it') : ''),
      h('button', { type: 'button', className: 'kbdb-btn sm kbdb-lvon', 'aria-pressed': on, onClick: () => setOn((x) => !x) }, on ? h('i', { className: 'kbdb-lvsd run' }) : Ic('clock', 13), on ? kt('En direct', 'Live') : kt('En pause', 'Paused'))),
    h('div', { className: 'kbdb-lvviz' },
      blank ? h('div', { className: 'kbdb-lvscene' }, h(Empty, null, kt('Rien sur la période : le schéma se remplit dès que Kaby travaille. Ses actions s’affichent à droite au moment où elles arrivent.', 'Nothing in this period: the map fills in once Kaby works. Its actions show on the right as they happen.'))) : view === 'tree' ? h(LiveTree, { engine, moving }) : h('div', { className: 'kbdb-lvscene' }, h(LiveCanvas, { engine, view, moving, inView: inView !== false })),
      h('aside', { className: 'kbdb-lvfeed', 'aria-live': 'polite' },
        h('div', { className: 'fh' }, on ? h('i', { className: 'kbdb-lvsd run' }) : null, h('b', null, kt('En direct', 'Live')), sample ? h('span', { className: 'kbdb-spill' }, kt('exemple', 'sample')) : null),
        feed.length === 0
          ? h('div', { className: 'kbdb-lvwait' }, on ? kt('Les prochaines actions de Kaby apparaissent ici, au moment où elles arrivent.', 'Kaby’s next actions show up here as they happen.') : kt('Direct en pause.', 'Live is paused.'))
          : feed.map((e, i) => h('div', { key: e.key, className: 'kbdb-lvfi' + (i === 0 ? ' new' : '') + (e.tone === 'bad' ? ' bad' : (e.tone === 'wait' ? ' wait' : '')) },
            h('span', { className: 'kbdb-ic ' + (e.tone === 'bad' ? 'terr' : (e.tone === 'wait' ? 't4' : 't1')) }, Ic(e.tone === 'bad' ? 'alert' : (CHANNEL_ICON[e.channel] || 'chat'), 13)),
            h('span', { className: 'tx' }, h('span', { className: 'ti' }, liveText(e)),
              h('span', { className: 'mt' }, e.app ? h(AppLogo, { app: e.app }) : null, h('span', null, liveWho(e)), '·', h('span', null, parisTimeOf(e.at, true)),
                e.tone === 'wait' ? h('span', { className: 'kbdb-spill wait' }, kt('à valider', 'to approve')) : null, e.tone === 'bad' ? h('span', { className: 'kbdb-spill bad' }, kt('échec', 'failed')) : null)))))),
    h('div', { className: 'kbdb-lvlg' },
      h('span', null, h('i', { className: 'kbdb-lvsd run' }), kt('en cours', 'running')), h('span', null, h('i', { className: 'kbdb-lvsd' }), kt('tout va bien', 'all good')),
      h('span', null, h('i', { className: 'kbdb-lvsd wait' }), kt('attend ton oui', 'waits for your yes')), h('span', null, h('i', { className: 'kbdb-lvsd bad' }), kt('échec à corriger', 'failure to fix')),
      h('span', null, view === 'tree' ? kt('Le chiffre = demandes ou exécutions', 'The number = requests or runs') : kt('Un point lumineux = une action de Kaby, au moment où elle arrive', 'A moving dot = an action of Kaby, as it happens')),
      now > 0 && table && table.meta && table.meta.note ? h('span', { className: 'note' }, filterWord(table.meta.note)) : null))
}

/* what Kaby saves you: the measured AI cost against the person's guesses of the time it would take */
const hoursText = (m) => (m < 6000 ? Math.floor(m / 60) + ' h ' + String(Math.round(m % 60)).padStart(2, '0') : model.formatNumber(Math.round(m / 60), 'number') + ' h')
function GainBody ({ wd, table, sample }) {
  const key = 'kybernos.dashboards.gain.' + wd.id
  const [hyp, setHyp] = useState(() => { try { const v = JSON.parse(readPref(key) || 'null'); if (v && typeof v === 'object') return v } catch (e) { /* none saved */ } return { rate: wd.rate || 35, minutes: {} } })
  const [scale, setScale] = useState(() => (readPref(key + '.scale') in model.GAIN_SCALES ? readPref(key + '.scale') : 'month'))
  const [open, setOpen] = useState(false)
  const save = (next) => { setHyp(next); if (!sample) writePref(key, JSON.stringify(next)) }
  const f = useMemo(() => model.gainFigures(table, hyp, scale), [table, hyp, scale])
  const meta = (table && table.meta) || {}
  if (!table || table.rows.length === 0) return h(Empty, null, kt('Pas encore de demande sur la période : le gain se calcule dès que Kaby travaille.', 'No request in this period yet: the gain shows once Kaby works.'))
  const costKnown = meta.costRead !== false
  const fig = (tone, icon, label, value, sub, big) => h('div', { className: 'kbdb-gfig' + (big ? ' big' : '') }, h('div', { className: 'lab' }, h('span', { className: 'kbdb-ic ' + tone }, Ic(icon, 13)), label), h('div', { className: 'v' }, value), h('div', { className: 'dl' }, sub))
  const kinds = table.rows.map((r) => r.kind)
  const minOf = (k) => (hyp.minutes && typeof hyp.minutes[k] === 'number' ? hyp.minutes[k] : (table.rows.find((r) => r.kind === k) || {}).minutes)
  const humanW = f.human > 0 ? 100 : 0
  const aiW = f.human > 0 ? Math.max(0.8, Math.min(100, (f.ai / f.human) * 100)) : (f.ai > 0 ? 100 : 0)
  return h('div', { className: 'kbdb-gain' },
    h('div', { className: 'kbdb-lvbar' },
      h('div', { className: 'kbdb-vseg', role: 'group', 'aria-label': kt('Période', 'Period') }, [['day', kt('Par jour', 'Per day')], ['month', kt('Par mois', 'Per month')], ['year', kt('Par an', 'Per year')]].map(([k, l]) => h('button', { key: k, type: 'button', 'aria-pressed': scale === k, className: scale === k ? 'on' : '', onClick: () => { setScale(k); writePref(key + '.scale', k) } }, l))),
      h('span', { className: 'kbdb-spill wait' }, kt('Estimation', 'Estimate')),
      h('span', { className: 'kbdb-lvcount' }, kt('rythme des ', 'at the pace of the last ') + f.days + kt(' derniers jours', ' days')),
      h('button', { type: 'button', className: 'kbdb-btn sm', 'aria-expanded': open, onClick: () => setOpen((x) => !x) }, Ic('pencil', 13), kt('Hypothèses', 'Assumptions'))),
    h('div', { className: 'kbdb-gfigs' },
      fig('t4', 'money', kt('Coût IA réel', 'Real AI cost'), costKnown ? money(f.ai) : '—', costKnown ? model.formatNumber(f.tasks, 'number') + ' ' + kt('demandes', 'requests') + ' · ' + money(f.perTask) + kt(' la demande', ' each') + (f.unpriced > 0 ? kt(' · ', ' · ') + f.unpriced + kt(' modèle(s) sans prix public', ' model(s) with no public price') : '') : kt('Usage non lu', 'Usage not read')),
      fig('t1', 'clock', kt('Temps humain évité', 'Human time saved'), hoursText(f.minutes), '≈ ' + model.formatNumber(Math.round((f.minutes / 420) * 10) / 10, 'number') + kt(' journées de 7 h', ' days of 7 h')),
      fig('t3', 'chat', kt('Ce que ça aurait coûté', 'What it would have cost'), money(f.human), kt('à ', 'at ') + money(f.rate) + kt(' de l’heure (ton hypothèse)', ' an hour (your guess)')),
      fig('t3', 'spark', kt('Gain estimé', 'Estimated gain'), costKnown ? money(f.gain) : '—', f.times !== null ? model.formatNumber(f.times, 'number') + kt(' fois moins cher qu’à la main', ' times cheaper than by hand') : kt('Coût IA nul ou non mesuré', 'AI cost zero or not measured'), true)),
    h('div', { className: 'kbdb-gcmp' },
      h('span', null, kt('Une personne', 'A person')), h('span', { className: 'kbdb-rbar' }, h('i', { style: { width: humanW + '%', background: 'var(--kbdb-s5)' } })), h('span', { className: 'n' }, money(f.human)),
      h('span', null, 'Kaby'), h('span', { className: 'kbdb-rbar' }, h('i', { style: { width: aiW + '%', background: 'var(--kbdb-s4)' } })), h('span', { className: 'n' }, costKnown ? money(f.ai) : '—')),
    open ? h('div', { className: 'kbdb-ghyp' },
      h('label', null, kt('Coût d’une heure de travail ($)', 'An hour of work ($)'), h('input', { type: 'number', min: 1, max: 1000, value: f.rate, onChange: (e) => save(Object.assign({}, hyp, { rate: Math.max(0, Number(e.target.value) || 0) })) })),
      kinds.map((k) => h('label', { key: k }, channelName(k) + kt(' (min par demande)', ' (min per request)'), h('input', { type: 'number', min: 0, max: 480, value: minOf(k), onChange: (e) => save(Object.assign({}, hyp, { minutes: Object.assign({}, hyp.minutes, { [k]: Math.max(0, Number(e.target.value) || 0) }) })) }))),
      h('button', { type: 'button', className: 'kbdb-btn sm', onClick: () => save({ rate: wd.rate || 35, minutes: {} }) }, Ic('undo', 13), kt('Valeurs de départ', 'Starting values'))) : null,
    h('p', { className: 'kbdb-gnote' }, kt('Le coût IA est mesuré, aux prix publics des modèles. Le temps humain vient de tes hypothèses, pas d’une mesure : change-les pour qu’elles collent à ton métier.', 'The AI cost is measured, at the models’ public prices. The human time comes from your guesses, not a measure: change them to fit your trade.')))
}

/* ── the shell around every widget ── */
const CARD_TONE = { check: 't3', spark: 't1', money: 't4', alert: 'terr' }
/**
 * The size a corner drag lands on: whole grid steps, clamped to the model's bounds (w 1..12, h 1..8) and to a card's two
 * rows. `pane` is the narrow right tab: its column is one widget wide, so a drag there only changes the height.
 */
function resizeSize (start, dx, dy, step, opts) {
  const o = opts || {}
  const sx = Number(step && step.w) > 0 ? step.w : 40
  const sy = Number(step && step.h) > 0 ? step.h : 56
  const w0 = Math.max(1, Math.min(12, Math.round(Number(start.w) || 1)))
  const h0 = Math.max(1, Math.min(8, Math.round(Number(start.h) || 2)))
  const minH = o.type === 'card' ? 2 : 1
  const w = Math.max(1, Math.min(12, Math.round(w0 + (Number(dx) || 0) / sx)))
  const h = Math.max(minH, Math.min(8, Math.round(h0 + (Number(dy) || 0) / sy)))
  return o.pane ? { w: w0, h } : { w, h }
}

// Dashboard-local state only. The demo has no chat, approval, data or storage adapter.
function MissionSample ({ section, scenario }) {
  const [state, update] = scenario
  const choice = state.choice
  const plan = choice === 'split' ? kt('Portail vendredi, tableau de bord lundi', 'Portal Friday, dashboard Monday') : kt('Livraison complète lundi', 'Full release Monday')
  const action = (id, label, patch) => h('button', { type: 'button', className: 'kbdb-btn sm', 'data-mc-action': id, onClick: () => update(prev => ({ ...prev, ...patch })) }, label)
  const main = text => h('div', { className: 'mc-main' }, text)
  const row = (...children) => h('div', { className: 'mc-row' }, ...children)
  const panel = (...children) => h('div', { className: 'kbdb-mc', 'data-mc': section }, ...children)
  const event = (at, who, text) => h('div', { className: 'mc-line' }, h('time', null, at), h('b', null, who), h('span', null, text))
  switch (section) {
    case 'briefing': return panel(row(main('Studio Forma'), h('b', null, kt('3 missions · 12 tâches terminées en 7 jours', '3 missions · 12 tasks completed in 7 days')), h('span', { role: 'status' }, choice ? plan : kt('Horizon : une décision avant 16 h.', 'Horizon: one decision due by 4 pm.')), action('reset', kt('Rejouer', 'Replay'), { choice: '', rule: false })))
    case 'decision': return choice ? panel(h('b', null, kt('Brouillon · Rien envoyé', 'Draft · Nothing sent')), h('span', null, choice === 'split' ? kt('Le portail ouvrira vendredi pour la formation. Le tableau de bord suivra lundi.', 'The portal opens Friday for training. The dashboard follows on Monday.') : kt('Nous proposons une livraison complète lundi. Pouvons-nous reporter la formation ?', 'We propose a full launch Monday. Can we move the training?')), action('change', kt('Modifier le choix', 'Change choice'), { choice: '' })) : panel(
      h('b', null, kt('Horizon · Que livrer vendredi ?', 'Horizon · What ships Friday?')),
      h('span', null, kt('Formation vendredi. Le tableau de bord ne sera prêt que lundi.', 'Training is Friday. The dashboard will not be ready until Monday.')),
      row(action('split', kt('Portail vendredi', 'Portal Friday'), { choice: 'split' }), action('monday', kt('Tout lundi', 'All Monday'), { choice: 'monday' })))
    case 'business': {
      const sales = [21800, 24200, 23100, 30600, 34200, 38400]
      const months = kt('Juil Août Sept Oct Nov Déc', 'Jul Aug Sep Oct Nov Dec').split(' ')
      const euros = n => new Intl.NumberFormat(langBase() === 'fr' ? 'fr-FR' : 'en-US', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
      return panel(row(main(euros(sales[5])), h('span', null, kt('CA de décembre', 'December sales'))), h('div', { className: 'mc-bars', role: 'img', 'aria-label': sales.map((v, i) => months[i] + ' ' + euros(v)).join(', ') }, sales.map((v, i) => h('div', { key: i, title: months[i] + ' · ' + euros(v), style: { height: 100 * v / Math.max(...sales) + '%' } }))), h('small', null, kt('Juil. → Déc. · 24 clients · 8 devis en attente', 'Jul → Dec · 24 clients · 8 quotes pending')))
    }
    case 'learning': return panel(h('b', null, kt('Une incohérence repérée', 'One mismatch found')), h('span', null, kt('Alix a retiré la date non confirmée. Vérifier les dates avant chaque brouillon ?', 'Alix removed the unconfirmed date. Check dates before drafting?')), action('rule', state.rule ? kt('Règle simulée · Annuler', 'Rule simulated · Undo') : kt('Simuler cette règle', 'Try this rule'), { rule: !state.rule }))
    case 'resources': return panel(row(main(kt('3,40 €', '€3.40')), h('span', null, kt('Estimation IA · 7 jours', 'AI estimate · 7 days'))), h('div', { className: 'mc-meter' }, h('div', { style: { width: 100 * 7 / 12 + '%' } })), row(h('b', null, kt('7 en local', '7 local')), h('span', null, kt('5 dans le cloud', '5 cloud'))), h('small', null, kt('Répartition des tâches, toutes missions confondues.', 'Task split across all missions.')))
    case 'journal': return panel(
      event(choice ? '14:00' : '13:58', 'Kaby', choice ? plan + kt(' · Rien envoyé', ' · Nothing sent') : kt('Horizon · Décision demandée', 'Horizon · Decision requested')),
      event('13:54', 'Alix', kt('Correction du brouillon client', 'Client draft corrected')),
      event('13:48', 'Sami', kt('Tests du tableau de bord reportés à lundi', 'Dashboard tests moved to Monday')),
      event('13:32', 'Lina', kt('Vérification du devis', 'Quote review')),
      event('13:15', 'Maya', kt('Création des visuels', 'Campaign artwork started')))
  }
}

function Widget ({ wd, index, tick, edit, compact, flash, filters, pick, onPatch, onRemove, onMove, onWiden, onResize, onRetry, useSample, onOpenRow, scenario, canRead }) {
  const root = useRef(null)
  const railRef = useRef(null)
  const inView = useInView(root)
  const src = useSourceData(wd.source, tick, useSample)
  // the dashboard's filters narrow the rows of a source that has their column (a filter never empties a widget it does not speak about)
  const shown = useMemo(() => (src.table && filters && filters.length > 0 ? model.filterTable(src.table, filters, pick) : src.table), [src.table, filters, pick])
  const flow = useFlowData(wd, tick)
  const [asTable, setAsTable] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [over, setOver] = useState(false)
  const [draft, setDraft] = useState(null)
  const [resizing, setResizing] = useState(false)
  const resizeFrom = useRef(null)
  const bound = wd.source !== undefined
  const hasTable = wd.type === 'chart'
  const stale = src.state === 'refreshing'
  const label = bound && model.PROVIDERS[wd.source.provider] ? filterWord(model.PROVIDERS[wd.source.provider].label) : ''

  let body
  if (bound && (src.state === 'loading' || src.state === 'none')) body = h(Skeleton, { type: wd.type })
  else if (wd.type === 'flow' && flow.state === 'loading') body = h(Skeleton, { type: 'flow' })
  else if (bound && src.state === 'error') {
    body = h('div', { className: 'kbdb-err-note' }, h('span', null, kt('Cette source n’a pas répondu.', 'This source did not answer.')),
      h('button', { type: 'button', className: 'kbdb-btn sm', onClick: () => { if (typeof onRetry === 'function') onRetry() } }, kt('Réessayer', 'Try again')))
  } else {
    const common = { wd, table: shown, stale, inView, onPatch, edit, compact: compact === true, flowTables: flow.tables, sample: useSample === true }
    switch (wd.type) {
      case 'card': body = h(CardBody, common); break
      case 'chart': body = h(ChartBody, Object.assign({ asTable }, common)); break
      case 'calendar': body = h(CalendarBody, common); break
      case 'table': body = h(TableBody, common); break
      case 'list': body = h(ListBody, Object.assign({ onOpenRow }, common)); break
      case 'runs': body = h(RunsBody, common); break
      case 'tiles': body = h(TilesBody, common); break
      case 'live': body = h(LiveBody, common); break
      case 'gain': body = h(GainBody, common); break
      case 'kanban': body = h(KanbanBody, common); break
      case 'board': body = h(BoardBody, common); break
      case 'carousel': body = h(CarouselBody, Object.assign({ railRef }, common)); break
      case 'approvals': body = h(ApprovalsBody, Object.assign({ railRef }, common)); break
      case 'liveOperations': body = h(LiveOperations, { scenario, canRead, inView }); break
      case 'missionSample': body = wd.section === 'operations' ? h(LiveOperations, { scenario, canRead: false, inView }) : h(MissionSample, { section: wd.section, scenario }); break
      case 'note': body = h(NoteBody, common); break
      case 'flow': body = h(FlowBody, common); break
      case 'sankey': body = h(SankeyBody, common); break
      default: body = null
    }
  }
  const isNote = wd.type === 'note'
  const head = h('div', { className: 'kbdb-wh' },
    wd.type === 'card' && wd.icon ? h('span', { className: 'kbdb-ic ' + (CARD_TONE[wd.icon] || '') }, Ic(wd.icon, 14)) : null,
    isNote && !wd.rules ? null : h('h3', { title: filterWord(wd.title) }, filterWord(wd.title)),
    isNote && !wd.rules
      ? h('span', { className: 'kbdb-tint kbdb-tools' }, ['', 'amber', 'green', 'blue', 'pink'].map((t, i) => h('button', { key: t, type: 'button', className: 't' + i, 'aria-label': t || kt('Sans couleur', 'No colour'), onClick: () => onPatch && onPatch({ tint: t }) })))
      : h('span', { className: 'kbdb-tools', style: { display: 'inline-flex', gap: 2 } },
        wd.type === 'carousel' || wd.type === 'approvals' ? [
          h('button', { key: 'l', type: 'button', className: 'kbdb-ib', 'aria-label': kt('Défiler à gauche', 'Scroll left'), onClick: () => railRef.current && railRef.current.scrollBy({ left: -212, behavior: 'smooth' }) }, Ic('left', 14)),
          h('button', { key: 'r', type: 'button', className: 'kbdb-ib', 'aria-label': kt('Défiler à droite', 'Scroll right'), onClick: () => railRef.current && railRef.current.scrollBy({ left: 212, behavior: 'smooth' }) }, Ic('right', 14))] : null,
        hasTable ? h('button', { type: 'button', className: 'kbdb-ib', 'aria-pressed': asTable, 'aria-label': kt('Voir en tableau', 'Show as a table'), title: kt('Voir en tableau', 'Show as a table'), onClick: () => setAsTable((v) => !v) }, Ic('table', 14)) : null))
  // what the footer reports: the widget's own source, or for a flow the sources of its nodes
  const liveFlow = wd.type === 'flow' && flow.state !== 'none'
  const status = liveFlow ? { state: flow.state, at: flow.at, partial: flow.partial, table: null } : src
  const footLabel = liveFlow
    ? (() => { const ls = Array.from(new Set(model.flowSources(wd).map((x) => (model.PROVIDERS[x.source.provider] ? filterWord(model.PROVIDERS[x.source.provider].label) : x.source.provider)))); return ls.length > 2 ? ls.length + ' ' + kt('sources', 'sources') : ls.join(' + ') })()
    : label
  const noteFoot = ((isNote || !bound) && !liveFlow) ? h('div', { className: 'kbdb-wf' }, h('span', { className: 'sp' }, Ic(wd.rules ? 'check' : 'pencil', 12), ' ', wd.rules ? kt('Ce que Kybernos fait toujours', 'What Kybernos always does') : isNote ? kt('Écrit ici, enregistré dans ce tableau de bord', 'Written here, saved in this dashboard') : (wd.type === 'flow' ? kt('Dessiné ici, enregistré dans ce tableau de bord', 'Drawn here, saved in this dashboard') : kt('Tes cartes, enregistrées dans ce tableau de bord', 'Cards are yours, saved in this dashboard')))) : null
  const foot = wd.type === 'missionSample' ? h('div', { className: 'kbdb-wf' }, kt('Simulation · Données fictives', 'Simulation · Fictional data')) : noteFoot !== null ? noteFoot : h('div', { className: 'kbdb-wf' },
    h('span', { className: 'kbdb-dot' + (status.state === 'error' ? ' err' : (status.partial || status.state === 'refreshing' ? ' warn' : '')) }),
    wd.source?.provider === 'agents.progress' && status.state === 'ok' && !status.sample && status.at ? h('span', { className: 'sp' }, footLabel + ' · ' + new Date(status.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) :
    h('span', { className: 'sp', title: status.table && status.table.meta.note ? status.table.meta.note : '' }, status.sample === true ? footLabel + ' · ' + kt('données d’exemple', 'sample data') : footLabel + ' · ' + (status.state === 'error' ? kt('illisible', 'unreadable') : (status.at ? kt('lu ', 'read ') + ago(status.at) : kt('lecture…', 'reading…'))) + (status.table && status.table.meta.note ? ' · ⓘ' : '')))
  const edit_ = h('div', { className: 'kbdb-we' },
    h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Glisser pour déplacer', 'Drag to move'), title: kt('Glisser pour déplacer', 'Drag to move'), onMouseDown: () => { if (root.current) root.current.setAttribute('draggable', 'true') } }, Ic('grip', 14)),
    h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Plus étroit', 'Narrower'), onClick: () => onWiden(-1) }, Ic('minus', 14)),
    h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Plus large', 'Wider'), onClick: () => onWiden(1) }, Ic('plus', 14)),
    h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Retirer', 'Remove'), onClick: onRemove }, Ic('x', 14)))
  const canResize = typeof onResize === 'function' && (edit || compact)
  const startResize = (e) => {
    if (!canResize) return
    e.preventDefault(); e.stopPropagation()
    if (root.current) root.current.removeAttribute('draggable')
    const grid = root.current ? root.current.parentElement : null
    const gw = grid ? grid.getBoundingClientRect().width : 0
    const row = grid ? Number.parseFloat(getComputedStyle(grid).getPropertyValue('--kbdb-row')) || 56 : 56
    resizeFrom.current = { x: e.clientX, y: e.clientY, w: wd.w, h: wd.h, step: { w: Math.max(12, gw / 12), h: row }, last: { w: wd.w, h: wd.h } }
    setResizing(true)
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch (x) { /* no pointer capture */ }
  }
  const moveResize = (e) => {
    const r = resizeFrom.current
    if (r === null) return
    e.preventDefault()
    r.last = resizeSize(r, e.clientX - r.x, e.clientY - r.y, r.step, { type: wd.type, pane: compact === true })
    setDraft(r.last)
  }
  const endResize = () => {
    const r = resizeFrom.current
    if (r === null) return
    resizeFrom.current = null
    setResizing(false)
    setDraft(null)
    if (r.last.w !== wd.w || r.last.h !== wd.h) onResize(r.last)
  }
  const keyResize = (e) => {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]
    if (d === undefined) return
    e.preventDefault(); e.stopPropagation()
    const next = resizeSize(wd, d[0], d[1], { w: 1, h: 1 }, { type: wd.type, pane: compact === true })
    if (next.w !== wd.w || next.h !== wd.h) onResize(next)
  }
  const resizeHandle = canResize
    ? h('button', {
      type: 'button', className: 'kbdb-resize', tabIndex: 0,
      'aria-label': compact === true ? kt('Changer la hauteur du widget', 'Change this widget’s height') : kt('Redimensionner le widget', 'Resize this widget'),
      title: compact === true ? kt('Glisser vers le haut ou le bas pour la hauteur', 'Drag up or down for the height') : kt('Glisser pour la largeur et la hauteur', 'Drag for the width and the height'),
      onPointerDown: startResize, onPointerMove: moveResize, onPointerUp: endResize, onPointerCancel: endResize, onKeyDown: keyResize,
    })
    : null
  return h('article', {
    ref: root, className: 'kbdb-w' + (isNote ? ' note' : '') + (flash ? ' flash' : '') + (dragging ? ' dragging' : '') + (over ? ' over' : '') + (resizing ? ' resizing' : ''), 'data-id': wd.id, 'data-type': wd.type, 'data-w': draft === null ? wd.w : draft.w, 'data-h': draft === null ? wd.h : draft.h, 'data-strip': wd.strip ? '1' : undefined, 'data-tint': wd.tint || undefined,
    style: { '--w': draft === null ? wd.w : draft.w, '--h': draft === null ? wd.h : draft.h, '--wi': Math.min(index, 14) },
    onDragStart: (e) => { setDragging(true); try { e.dataTransfer.setData('text/plain', wd.id); e.dataTransfer.effectAllowed = 'move' } catch (x) { /* no dataTransfer */ } },
    onDragEnd: () => { setDragging(false); if (root.current) root.current.removeAttribute('draggable') },
    onDragOver: (e) => { if (edit) { e.preventDefault(); if (!over) setOver(true) } },
    onDragLeave: () => setOver(false),
    onDrop: (e) => { setOver(false); if (!edit) return; e.preventDefault(); let from = ''; try { from = e.dataTransfer.getData('text/plain') } catch (x) { from = '' } if (from !== '' && from !== wd.id) onMove(from, wd.id) },
  }, edit_, head, h('div', { className: 'kbdb-wb' }, body), foot, resizeHandle)
}

/* ── the grid: widgets, edit mode, the tooltip ── */
// The words of the shipped presets' filters, in French when the page is (a dashboard the agent writes brings its own words).
const FILTER_FR = {
  'Live Operations': 'Live Operations · Journal',
  'Browse finished chat turns by date and replay them without running actions. Starts with sample data.': 'Consulte les échanges terminés par date et rejoue leur chronologie sans relancer les actions. Démarre en démo.',
  Intelligence: 'Apprentissage',
  'Mission Control · Demo': 'Mission Control · Démo',
  'Studio Forma · Fictional data only. Compare two launch dates without sending a message. Choices reset when you leave.': 'Studio Forma · Données fictives. Compare deux dates de livraison sans envoyer de message. Les choix sont temporaires.',
  'Kaby briefing': 'Briefing de Kaby', 'Live operations': 'Opérations en cours', 'Human decisions': 'Décisions humaines', 'My business': 'Mon activité', 'Resources': 'Ressources', 'Activity journal': 'Journal d’activité',
  'Write what matters here. Notes live in this dashboard.': 'Écris ici ce qui compte. Les notes restent dans ce tableau de bord.',
  'Active': 'Active', 'Last run': 'Dernier résultat',
  Who: 'Qui', Channel: 'Canal', 'All chats': 'Tous les chats', 'Kaby only': 'Kaby seul', 'All channels': 'Tous les canaux', Chat: 'Chat', Automations: 'Automatisations', Phone: 'Téléphone', WhatsApp: 'WhatsApp', Telegram: 'Telegram',
  Added: 'Ajouté le', Changed: 'Modifié le', 'Added at': 'Ajouté le', 'Changed at': 'Modifié le', Title: 'Titre',
  // the kaby-activity preset: its titles, lines and rules
  'Tasks done': 'Tâches faites', 'Done without a hitch': 'Faites sans accroc', 'AI cost': 'Coût IA', Failures: 'Échecs', 'Waiting for your yes': 'À valider', 'Where people reach Kaby': 'Par où on parle à Kaby', 'Live journal': 'Journal en direct',
  Teams: 'Équipes', Models: 'Modèles', 'Where Kaby acts': 'Là où Kaby agit', Governance: 'Gouvernance', Waiting: 'En attente',
  '{v} tools run': '{v} outils lancés', '{v} with no refusal, no failure': '{v} sans refus ni échec', 'at public prices, {v} unpriced': 'aux prix publics, {v} sans prix', '{v} of them automations': 'dont {v} automatisations',
  Requests: 'Demandes', 'Tokens per model': 'Tokens par modèle', 'Automation runs': 'Exécutions des automatisations', 'Lessons per AI Agent Team': 'Leçons par équipe', 'Connector calls': 'Appels aux apps',
  runs: 'exécutions', run: 'exécution', actions: 'actions', action: 'action', tokens: 'tokens',
  'Who does what, live': 'Qui fait quoi, en direct', 'What Kaby saves you': 'Ce que Kaby te fait gagner', 'Who does what': 'Qui fait quoi',
  'Kaby and your chats': 'Kaby et tes chats', 'Kaby itself': 'Kaby lui-même', 'Other chats': 'Autres chats',
  'A team member counts its runs since the team exists; its apps are the ones its role declares.': 'Un membre d’équipe compte ses exécutions depuis la création de l’équipe ; ses apps sont celles que son rôle déclare.',
  'The model and the cost of each task are not measured yet.': 'Le modèle et le coût de chaque tâche ne sont pas encore mesurés.',
  'An e-mail, a reply or a call Kaby prepared waits for your yes': 'Un e-mail, une réponse ou un appel préparé par Kaby attend ton oui',
  'A tool that asks for approval stops the chat until you answer': 'Un outil qui demande l’accord arrête le chat jusqu’à ta réponse',
  'This page never decides: each button opens where you decide': 'Cette page ne décide jamais : chaque bouton ouvre l’endroit où tu décides',
  'The cloud journal keeps 30 days, the first words asked only': 'Le journal du cloud garde 30 jours, seulement les premiers mots demandés',
  // the other shipped presets: their names, their descriptions, the titles and the lines of their widgets (a name the person changed is not here, and stays)
  // the names of the sources, and the kinds of the steps of a flow
  'Tokens per day and model': 'Tokens par jour et modèle', 'Tokens per session': 'Tokens par session', 'Usage totals': 'Totaux d’usage', 'Automations this week': 'Automatisations de la semaine', 'Table rows': 'Lignes de tables', Agents: 'Agents',
  agent: 'agent', agents: 'agents', input: 'entrée', memory: 'mémoire', output: 'sortie', result: 'résultat', trigger: 'déclencheur', waiting: 'en attente', work: 'travail',
  Schedule: 'Horaire', Run: 'Exécution', Succeeded: 'Réussies', Failed: 'En échec', Skills: 'Skills', Lessons: 'Leçons',
  'Usage and tokens': 'Usage et tokens', 'What your own keys and local models use, by day, model and session.': 'Ce que consomment tes clés et tes modèles locaux, par jour, modèle et session.', 'Tokens, 14 days': 'Tokens, 14 jours',
  '{v} output tokens': '{v} tokens en sortie', 'Models used': 'Modèles utilisés', 'in the last 14 days': 'sur les 14 derniers jours', 'Cache read': 'Lu dans le cache', 'tokens served from cache': 'tokens servis par le cache',
  'Sessions': 'Sessions', 'used tokens in 14 days': 'ont utilisé des tokens en 14 jours', 'Tokens per day': 'Tokens par jour', 'By provider': 'Par fournisseur', 'Tokens by model': 'Tokens par modèle',
  'Busiest sessions': 'Sessions les plus actives', 'Automations health': 'Santé des automatisations', 'Runs, failures and what is planned this week.': 'Les exécutions, les échecs et ce qui est prévu cette semaine.',
  'Runs, 14 days': 'Exécutions, 14 jours', '{v} failed': '{v} en échec', '{v} paused': '{v} en pause', 'Failing now': 'En échec maintenant', 'last run failed': 'dernière exécution en échec', 'Never run': 'Jamais lancées',
  'active, no run yet': 'actives, pas encore lancées', 'Runs per day': 'Exécutions par jour', 'Runs by automation': 'Exécutions par automatisation', 'This week': 'Cette semaine', 'Latest runs': 'Dernières exécutions',
  'By last result': 'Par dernier résultat', 'Last run failed': 'En échec', 'Last run done': 'Réussies', 'Paused': 'En pause', 'Automations board': 'Tableau des automatisations', 'AI Agent Teams': 'Équipes d’agents IA',
  'Your AI Agent Teams, what they know and what they learned.': 'Tes équipes d’agents IA, ce qu’elles savent et ce qu’elles ont appris.', 'Teams defined': 'Équipes créées', '{v} declared skills': '{v} skills déclarés',
  'Lessons recorded': 'Leçons enregistrées', '{v} runs in total': '{v} exécutions en tout', 'Skills installed': 'Skills installés', '{v} switched off': '{v} désactivés', 'Roles': 'Rôles', 'across all teams': 'dans toutes les équipes',
  'Lessons per team': 'Leçons par équipe', 'Declared skills per team': 'Skills déclarés par équipe', 'Workspace pulse': 'Pouls de l’espace de travail',
  'Sessions, creations and where the tokens go, at a glance.': 'Les sessions, les créations et où vont les tokens, en un coup d’œil.', 'Sessions with runs': 'Sessions avec exécutions', '{v} runs': '{v} exécutions', 'Creations': 'Créations',
  'files made by your teams': 'fichiers faits par tes équipes', 'Where tokens go, 14 days': 'Où vont les tokens, 14 jours', 'Latest creations': 'Dernières créations', 'Notes': 'Notes', 'Automation pipeline': 'Parcours des automatisations',
  'How a scheduled run travels, from the schedule to the files it makes, with a live number at every step.': 'Le trajet d’une exécution planifiée, de l’horaire aux fichiers qu’elle produit, avec un chiffre en direct à chaque étape.',
  'Active automations': 'Automatisations actives', 'Planned this week': 'Prévues cette semaine', 'runs still to come': 'exécutions à venir', 'From schedule to deliverable': 'De l’horaire au livrable', '{v} active': '{v} actives',
  '{v} runs, 14 days': '{v} exécutions, 14 jours', '{v} succeeded': '{v} réussies', '{v} files made': '{v} fichiers produits', '{v} waiting for a first run': '{v} en attente d’une première exécution',
  'Which automations fail': 'Quelles automatisations échouent', 'When they run': 'Quand elles tournent', 'Latest failures': 'Derniers échecs', 'From skill to deliverable': 'Du skill au livrable',
  'How work travels through Kybernos: skills, AI Agent Teams, sessions and the files they leave, with a live count at each step.': 'Le trajet du travail dans Kybernos : skills, équipes d’agents IA, sessions et fichiers produits, avec un compte en direct à chaque étape.',
  '{v} roles in all': '{v} rôles en tout', 'The path of a piece of work': 'Le trajet d’un travail', '{v} teams': '{v} équipes', '{v} files': '{v} fichiers', '{v} learned': '{v} appris', '{v} scheduled': '{v} planifiées',
  'Where the runs happen': 'Où ont lieu les exécutions', 'What each project produced': 'Ce que chaque projet a produit', 'Token routes': 'Trajet des tokens',
  'Follow your tokens from provider to model to day, and see what the cache and the busiest sessions take.': 'Suis tes tokens du fournisseur au modèle puis au jour, et vois ce que prennent le cache et les sessions les plus actives.',
  'Tokens, 30 days': 'Tokens, 30 jours', 'Providers': 'Fournisseurs', 'used in 30 days': 'utilisés en 30 jours', 'Served from cache': 'Servis par le cache', 'tokens you did not pay twice': 'tokens payés une seule fois',
  'Provider, model, day': 'Fournisseur, modèle, jour', 'Share by model': 'Part par modèle', 'Sessions that used the most': 'Sessions qui ont le plus consommé', 'Usage overview': 'Vue d’ensemble de l’usage',
  'Sessions, tokens, active days and your favourite model at a glance, with a heatmap of the days you worked.': 'Les sessions, les tokens, les jours actifs et ton modèle préféré en un coup d’œil, avec la carte des jours où tu as travaillé.',
  'that used tokens, 120 days': 'qui ont utilisé des tokens, 120 jours', 'Total tokens': 'Total des tokens', 'Active days': 'Jours actifs', 'days with at least one token': 'jours avec au moins un token',
  'different models, 120 days': 'modèles différents, 120 jours', 'Favorite model': 'Modèle préféré', '{v}% of all tokens': '{v} % de tous les tokens', 'Tokens per day, 120 days': 'Tokens par jour, 120 jours',
  'Compared with a short novel': 'Comparé à un court roman', 'more tokens than The Little Prince (about 22,000)': 'fois les tokens du Petit Prince (environ 22 000)', 'Usage by model': 'Usage par modèle',
  'Which models carry your tokens, day by day, with input, output and share for each.': 'Quels modèles portent tes tokens, jour par jour, avec l’entrée, la sortie et la part de chacun.', 'across {v} models': 'sur {v} modèles',
  'Input tokens': 'Tokens en entrée', 'new input, not cached': 'entrée nouvelle, hors cache', 'Output tokens': 'Tokens en sortie', 'written by the models': 'écrits par les modèles', 'Tokens per day, by model': 'Tokens par jour, par modèle',
  'Models, 30 days': 'Modèles, 30 jours', 'Model': 'Modèle', 'In': 'Entrée', 'Out': 'Sortie', 'Share': 'Part', 'Agent progress': 'Avancement des agents',
  'Latest observed turns on this host. Finished turns stay for one hour. A quiet agent may still be working.': 'Les derniers tours vus sur cet ordinateur. Un tour fini reste une heure. Un agent silencieux travaille peut-être encore.',
  'Running agents': 'Agents en cours', 'Quiet ≥ 10 min': 'Silencieux ≥ 10 min', 'Alerts': 'Alertes', 'Tool results': 'Résultats des outils', 'Latest activity': 'Dernière activité', 'Waiting for approval': 'En attente d’accord',
  'Kaby activity': 'Activité de Kaby',
  'What was done on this computer and its cloud computers, by Kaby or in every chat: what waits for your yes, the tasks done by channel, the apps used, the automations, the teams and what the AI cost.': 'Ce qui a été fait sur cet ordinateur et ses ordinateurs cloud, par Kaby ou dans chaque chat : ce qui attend ton oui, les tâches faites par canal, les apps utilisées, les automatisations, les équipes et le coût de l’IA.',
}
const filterWord = (s) => (FILTER_FR[s] !== undefined ? kt(FILTER_FR[s], s) : s)
/** The column names of our own sources, only read for them: a column of the person's data keeps its name. */
const COL_FR = {
  'Day': 'Jour',
  'Provider': 'Fournisseur',
  'Tokens': 'Tokens',
  'Cache read tokens': 'Tokens lus dans le cache',
  'Cache write tokens': 'Tokens écrits dans le cache',
  'Session': 'Session',
  'Last seen': 'Vue le',
  'Share of all tokens (%)': 'Part des tokens (%)',
  'Cost (USD, public price)': 'Coût (USD, prix public)',
  'Priced (yes, no, plan, free)': 'Prix connu',
  'First day measured': 'Premier jour mesuré',
  'Automation': 'Automatisation',
  'Automation id': 'Id de l’automatisation',
  'Started': 'Début',
  'Hour': 'Heure',
  'State': 'État',
  'Error': 'Erreur',
  'Kaby': 'Kaby',
  'Runs': 'Exécutions',
  'Id': 'Id',
  'Last run at': 'Dernière exécution',
  'Runs kept': 'Exécutions gardées',
  'Failed runs kept': 'Échecs gardés',
  'At': 'Quand',
  'AI Agent Team': 'Équipe d’agents IA',
  'Category': 'Catégorie',
  'Mission': 'Mission',
  'Declared skills': 'Skills déclarés',
  'Tools': 'Outils',
  'Last activity': 'Dernière activité',
  'Agent': 'Agent',
  'Last event': 'Dernier évènement',
  'Running': 'En cours',
  'Quiet': 'Sans activité',
  'Kind': 'Type',
  'What': 'Quoi',
  'Detail': 'Détail',
  'App': 'App',
  'To': 'À',
  'When': 'Quand',
  'Where': 'Où',
  'Asked': 'Demande',
  'Tools run': 'Outils lancés',
  'Apps used': 'Apps utilisées',
  'Refused': 'Refusées',
  'Tool': 'Outil',
  'Chat title': 'Titre du chat',
  'Calls': 'Appels',
  'Skill': 'Skill',
  'Description': 'Description',
  'Source': 'Source',
  'Name used twice': 'Nom en double',
  'Session id': 'Id de la session',
  'Folder': 'Dossier',
  'Team tasks': 'Tâches des équipes',
  'Name': 'Nom',
  'Project': 'Projet',
  'Size (KB)': 'Taille (Ko)',
  'Modified': 'Modifié le',
  'Node': 'Point',
  'Comes from': 'Vient de',
  'Count': 'Nombre',
  'Team': 'Équipe',
  'Minutes a person would take (guess)': 'Minutes pour une personne (estimation)',
}
const colWord = (wd, s) => (FILTER_FR[s] === undefined && COL_FR[s] !== undefined && wd && wd.source && OWN_SOURCE.test(wd.source.provider) ? kt(COL_FR[s], s) : filterWord(s))
/** The name of a dashboard: a second copy of a preset carries a number (« Usage and tokens 2 »), kept after the word. */
const shippedName = (s) => { const m = /^(.+?)( \d+)$/.exec(String(s)); return m !== null && FILTER_FR[m[1]] !== undefined ? filterWord(m[1]) + m[2] : filterWord(s) }
/** The choices made on a dashboard's filters, remembered per dashboard and per browser. */
const filterChoices = {
  get (id) { try { const v = JSON.parse(window.localStorage.getItem('kybernos.dashboards.filters.' + id) || '{}'); return v !== null && typeof v === 'object' ? v : {} } catch (e) { return {} } },
  set (id, v) { try { window.localStorage.setItem('kybernos.dashboards.filters.' + id, JSON.stringify(v)) } catch (e) { /* private mode */ } },
}
function FilterBar ({ filters, pick, onPick, sampleChip }) {
  return h('div', { className: 'kbdb-filters', 'data-kb': 'dashboards-filters', role: 'toolbar', 'aria-label': kt('Filtres', 'Filters') },
    filters.map((f) => h('div', { key: f.id, className: 'kbdb-filter', role: 'group', 'aria-label': filterWord(f.label), 'data-filter': f.id },
      h('span', null, filterWord(f.label)),
      f.options.map((o) => h('button', { key: o.value, type: 'button', className: 'kbdb-chip', 'aria-pressed': pick[f.id] === o.value, 'data-value': o.value, onClick: () => onPick(f.id, o.value) }, filterWord(o.label))))),
    sampleChip || null)
}
/** Whether a dashboard shows its sample data, per dashboard and per browser (off unless the person turned it on). */
const sampleChoice = {
  get (id) { try { return window.localStorage.getItem('kybernos.dashboards.sample.' + id) === '1' } catch (e) { return false } },
  set (id, on) { try { if (on) window.localStorage.setItem('kybernos.dashboards.sample.' + id, '1'); else window.localStorage.removeItem('kybernos.dashboards.sample.' + id) } catch (e) { /* private mode */ } },
}

function DashboardView ({ dash, fid, tick, edit, compact, flashIds, onChange, onAsk, onRetry }) {
  const scenario = useState({ choice: '', rule: false })
  const [tip, setTip] = useState(null)
  const filters = Array.isArray(dash.filters) ? dash.filters : []
  const [asked, setAsked] = useState(() => (fid ? filterChoices.get(fid) : {}))
  const pick = useMemo(() => model.filterPick(filters, asked), [filters, asked])
  const onPick = (id, value) => setAsked((a) => { const next = Object.assign({}, a, { [id]: value }); if (fid) filterChoices.set(fid, next); return next })
  // sample data: offered by a dashboard that says so, never mixed with the real numbers (every widget switches together, and the page says it)
  const offersSample = dash.sample === true && !edit
  const [sampleOn, setSampleOn] = useState(() => (offersSample && fid ? sampleChoice.get(fid) : false))
  const useSample = offersSample && sampleOn
  const toggleSample = () => setSampleOn((v) => { const next = !v; if (fid) sampleChoice.set(fid, next); return next })
  const [drawer, setDrawer] = useState(null)
  const sampleChip = offersSample ? h('button', { type: 'button', className: 'kbdb-chip kbdb-samplechip', 'aria-pressed': useSample, 'data-kb': 'dashboards-sample', onClick: toggleSample, title: kt('Montre des données inventées pour voir à quoi ressemble la page', 'Shows made-up data to see what the page looks like') }, Ic('eyeoff', 12), kt('Données d’exemple', 'Sample data')) : null
  const widgets = dash.widgets
  const setW = (id, patch, what) => onChange(Object.assign({}, dash, { widgets: widgets.map((w) => (w.id === id ? Object.assign({}, w, patch) : w)) }), what || 'Edited a widget')
  const remove = (id) => onChange(Object.assign({}, dash, { widgets: widgets.filter((w) => w.id !== id) }), 'Removed a widget')
  const widen = (id, dir) => {
    const w = widgets.find((x) => x.id === id)
    if (w === undefined) return
    const next = Math.max(1, Math.min(12, (Number(w.w) || 6) + dir))
    if (next !== w.w) setW(id, { w: next })
  }
  const move = (from, to) => {
    const a = widgets.findIndex((w) => w.id === from); const b = widgets.findIndex((w) => w.id === to)
    if (a < 0 || b < 0) return
    const next = widgets.slice(); const [it] = next.splice(a, 1); next.splice(b, 0, it)
    onChange(Object.assign({}, dash, { widgets: next }), 'Moved a widget')
  }
  const onMouseMove = (e) => {
    const t = e.target && e.target.closest ? e.target.closest('[data-tip]') : null
    if (t === null) { if (tip !== null) setTip(null); return }
    setTip({ x: e.clientX, y: e.clientY, html: t.getAttribute('data-tip') })
  }
  const place = tip === null ? null : { left: Math.min(tip.x + 14, window.innerWidth - 250), top: Math.min(tip.y + 14, window.innerHeight - 90) }
  return h('div', { className: 'kbdb-viewwrap', onMouseMove, onMouseLeave: () => setTip(null) },
    filters.length > 0 || offersSample ? h(FilterBar, { filters, pick, onPick, sampleChip }) : null,
    useSample ? h('div', { className: 'kbdb-sample', role: 'status', 'data-kb': 'dashboards-sample-banner' }, h('b', null, kt('Données d’exemple', 'Sample data')),
      h('span', null, kt('Rien de tout cela n’est réel : c’est pour voir la page avant qu’elle se remplisse.', 'None of this is real: it shows the page before it fills up.')),
      h('button', { type: 'button', className: 'kbdb-btn sm', onClick: toggleSample }, kt('Voir mes vraies données', 'Show my real data'))) : null,
    h('div', { className: 'kbdb-grid' + (edit ? ' kbdb-edit' : ''), 'data-kb': 'dashboards-grid' },
      widgets.map((w, i) => h(Widget, {
        scenario, canRead: Boolean(fid) && !edit && !useSample,
        key: w.id + ':' + tick + (useSample ? ':s' : ''), wd: w, index: i, tick, edit, compact: compact === true, flash: flashIds && flashIds.has(w.id), onRetry, filters, pick, useSample, onOpenRow: setDrawer,
        onPatch: (patch) => setW(w.id, patch), onRemove: () => remove(w.id), onMove: move, onWiden: (d) => widen(w.id, d),
        // A strip widget is pinned to three columns on the wide page: once the person gives it another width through the
        // corner handle it becomes a normal widget, else the drag would save a width the grid ignores.
        onResize: (size) => setW(w.id, w.strip === true && size.w !== w.w ? { w: size.w, h: size.h, strip: false } : { w: size.w, h: size.h }, 'Resized a widget'),
      })),
      edit && onAsk ? h('button', { type: 'button', className: 'kbdb-addtile', onClick: () => onAsk('add') }, Ic('spark', 20), h('span', null, kt('Demander à l’IA d’ajouter un widget', 'Ask the AI to add a widget'))) : null),
    tip !== null ? h('div', { className: 'kbdb-tip', style: place, dangerouslySetInnerHTML: { __html: tip.html } }) : null,
    h(RowDrawer, { open: drawer, onClose: () => setDrawer(null) }))
}

// ════════════════════════════════════════════════════════════════════════════
// page
// ════════════════════════════════════════════════════════════════════════════
// src/page.js: the Dashboards page, the right-pane tab and the player of the MiniApp door (assembled by scripts/build.mjs).
// In scope: React, `model`, `chart`, the painters, data.js helpers and widgets.js components.

let WANT_LIST = false // the Applications tile asks for the list itself, once: nothing is opened on the person's behalf
let WANT_OPEN_ID = null // set by the pane ("Open full page") for the page to pick up

/** The last dashboard looked at, per browser (a convenience: the host stays the truth). */
const lastOpened = {
  get () { try { return window.localStorage.getItem('kybernos.dashboards.last') } catch (e) { return null } },
  set (id) { try { window.localStorage.setItem('kybernos.dashboards.last', id) } catch (e) { /* private mode */ } },
}

/** Close a popover when the click is outside its wrapper. */
function useOutside (open, onClose) {
  useEffect(() => {
    if (!open) return undefined
    const down = (e) => { if (!(e.target.closest && e.target.closest('.kbdb-rel, .kbdb-fpop'))) onClose() }
    const key = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', down, true)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', down, true); document.removeEventListener('keydown', key, true) }
  }, [open])
}

/** The widget ids that are new or changed from one revision to the next: what flashes when the agent writes. */
function changedIds (before, after) {
  const old = new Map(before.map((w) => [w.id, JSON.stringify(w)]))
  return new Set(after.filter((w) => old.get(w.id) !== JSON.stringify(w)).map((w) => w.id))
}

/** A tiny coloured sketch of one widget for the gallery cards: its kind of chart, a sparkline on a card, the colours the real one uses. */
function miniGlyph (s) {
  const bar = (i, v, c) => '<rect class="kbdb-s' + c + '" x="' + (4 + i * 7) + '" y="' + (27 - v) + '" width="5" height="' + v + '" rx="1"/>'
  switch (s.type) {
    case 'card':
      return '<rect class="mi-ink" x="5" y="6" width="17" height="7" rx="2"/><rect class="mi-dim" x="5" y="17" width="27" height="3" rx="1.5"/>'
        + (s.spark ? '<polyline class="kbdb-k1" points="29,26 33,21 37,23 42,12" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' : '<rect class="kbdb-s2" x="5" y="23" width="10" height="3" rx="1.5"/>')
    case 'chart': {
      const k = s.kind
      if (k === 'stacked') return [10, 16, 12, 19, 14, 21].map((v, i) => bar(i, v, 1) + bar(i, Math.round(v * 0.45), 2)).join('')
      if (k === 'bars') return [[34, 1], [26, 2], [20, 3], [12, 4]].map((r, i) => '<rect class="kbdb-s' + r[1] + '" x="4" y="' + (4 + i * 6) + '" width="' + r[0] + '" height="4" rx="2"/>').join('')
      if (k === 'line') return '<polyline class="kbdb-k1" points="3,22 11,15 18,18 27,8 36,12 45,5" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><polyline class="kbdb-k2" points="3,25 14,21 24,23 34,18 45,19" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity=".8"/>'
      if (k === 'area') return '<path class="kbdb-s1" fill-opacity=".25" d="M3 27 L3 21 L11 15 L18 18 L27 8 L36 12 L45 6 L45 27 Z"/><polyline class="kbdb-k1" points="3,21 11,15 18,18 27,8 36,12 45,6" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>'
      if (k === 'donut') return '<g transform="rotate(-90 24 15)"><circle cx="24" cy="15" r="9" fill="none" stroke-width="5" class="kbdb-k1" stroke-dasharray="30 57"/><circle cx="24" cy="15" r="9" fill="none" stroke-width="5" class="kbdb-k2" stroke-dasharray="15 57" stroke-dashoffset="-30"/><circle cx="24" cy="15" r="9" fill="none" stroke-width="5" class="kbdb-k3" stroke-dasharray="9 57" stroke-dashoffset="-45"/></g>'
      if (k === 'heatmap') {
        const lv = [0, 1, 0, 2, 0, 3, 1, 0, 2, 4, 1, 0, 3, 2, 0, 1, 4, 3, 0, 2, 1, 0, 3, 4]
        return lv.map((l, i) => '<rect class="kbdb-hm' + l + '" x="' + (3 + Math.floor(i / 4) * 7.4) + '" y="' + (3 + (i % 4) * 6.2) + '" width="5.6" height="5" rx="1.2"/>').join('')
      }
      return [8, 14, 10, 18, 12, 21, 15].map((v, i) => bar(i, v, 1)).join('')
    }
    case 'table':
      return '<rect class="mi-dim" x="4" y="4" width="40" height="2.5" rx="1"/>' + [0, 1, 2].map((i) => '<rect class="kbdb-s' + (i + 1) + '" x="4" y="' + (10 + i * 6) + '" width="4" height="4" rx="1"/><rect class="mi-ink" x="11" y="' + (10.5 + i * 6) + '" width="' + (14 - i * 2) + '" height="3" rx="1.5"/><rect class="kbdb-s1" fill-opacity=".45" x="29" y="' + (10.5 + i * 6) + '" width="' + (15 - i * 4) + '" height="3" rx="1.5"/>').join('')
    case 'calendar':
      return [0, 1, 2, 3, 4, 5, 6].map((i) => '<rect class="mi-line" x="' + (3 + i * 6.2) + '" y="3" width="5.2" height="24" rx="1.4" style="fill:var(--kbdb-l2)"/>').join('')
        + '<rect class="kbdb-tone-ok" x="4" y="7" width="3.2" height="3.2" rx="1"/><rect class="kbdb-tone-ok" x="16.4" y="11" width="3.2" height="3.2" rx="1"/><rect class="kbdb-tone-err" x="22.6" y="7" width="3.2" height="3.2" rx="1"/><rect class="kbdb-tone-ok" x="28.8" y="15" width="3.2" height="3.2" rx="1"/><rect class="kbdb-tone-idle" x="35" y="9" width="3.2" height="3.2" rx="1"/>'
    case 'list':
      return [0, 1, 2, 3].map((i) => '<circle class="' + (i === 2 ? 'kbdb-tone-err' : 'kbdb-tone-ok') + '" cx="6" cy="' + (6 + i * 6.2) + '" r="1.7"/><rect class="mi-ink" x="11" y="' + (4.7 + i * 6.2) + '" width="' + (22 - (i % 2) * 6) + '" height="2.6" rx="1.3"/><rect class="mi-dim" x="37" y="' + (4.9 + i * 6.2) + '" width="7" height="2.2" rx="1.1"/>').join('')
    case 'kanban':
      return [0, 1, 2].map((c) => '<rect x="' + (3 + c * 15) + '" y="3" width="13.5" height="24" rx="2" style="fill:var(--kbdb-l2)"/>' + [0, 1, 2].slice(0, 3 - c).map((r) => '<rect class="kbdb-s' + (c + 1) + '" fill-opacity=".85" x="' + (4.5 + c * 15) + '" y="' + (5.5 + r * 7) + '" width="10.5" height="5" rx="1.4"/>').join('')).join('')
    case 'board':
      return [0, 1, 2].map((c) => '<rect x="' + (3 + c * 15) + '" y="3" width="13.5" height="24" rx="2" style="fill:var(--kbdb-l2)"/>' + [0, 1, 2].slice(0, 3 - c).map((r) => '<rect class="kbdb-s' + (c + 1) + '" fill-opacity=".85" x="' + (4.5 + c * 15) + '" y="' + (5.5 + r * 7) + '" width="10.5" height="5" rx="1.4"/>').join('')).join('')
        + '<rect class="mi-dim" x="3" y="25" width="42" height="2" rx="1"/>'
    case 'carousel':
      return [0, 1, 2, 3].map((i) => '<rect x="' + (2 + i * 12) + '" y="5" width="10.5" height="20" rx="2" style="fill:var(--kbdb-l2)"/><rect class="kbdb-s' + ((i % 5) + 1) + '" fill-opacity=".8" x="' + (3 + i * 12) + '" y="6" width="8.5" height="9" rx="1.4"/><rect class="mi-ink" x="' + (3.5 + i * 12) + '" y="18" width="7.5" height="2" rx="1"/>').join('')
    case 'approvals':
      return [0, 1].map((i) => '<rect x="' + (3 + i * 22) + '" y="4" width="20" height="18" rx="2.4" style="fill:var(--kbdb-l2)"/><rect class="kbdb-s' + (i + 1) + '" x="' + (5 + i * 22) + '" y="6" width="5" height="5" rx="1.4"/><rect class="mi-ink" x="' + (12 + i * 22) + '" y="7" width="9" height="2.4" rx="1.2"/><rect class="mi-dim" x="' + (5 + i * 22) + '" y="14" width="15" height="2" rx="1"/>').join('') + '<rect class="kbdb-s1" x="19" y="25" width="6" height="2" rx="1"/><rect class="mi-dim" x="27" y="25" width="2" height="2" rx="1"/>'
    case 'runs':
      return [0, 1, 2].map((i) => '<rect class="mi-ink" x="4" y="' + (5 + i * 8) + '" width="16" height="3" rx="1.5"/>' + [0, 1, 2, 3, 4, 5].map((k) => '<rect class="' + (i === 1 && k === 3 ? 'kbdb-tone-err' : 'kbdb-tone-ok') + '" x="' + (24 + k * 3.6) + '" y="' + (4 + i * 8) + '" width="2.4" height="5" rx=".8"/>').join('')).join('')
    case 'tiles':
      return [0, 1, 2, 3, 4, 5].map((i) => '<rect x="' + (3 + (i % 3) * 14.5) + '" y="' + (4 + Math.floor(i / 3) * 12) + '" width="13" height="10" rx="2" style="fill:var(--kbdb-l2)"/><rect class="kbdb-s' + ((i % 5) + 1) + '" x="' + (4.5 + (i % 3) * 14.5) + '" y="' + (6.5 + Math.floor(i / 3) * 12) + '" width="5" height="5" rx="1.2"/>').join('')
    case 'liveOperations':
      return '<path class="mi-line" d="M4 5Q8 5 13 15L4 15M4 25Q8 25 13 15Q19 15 24 7H31M13 15Q19 15 24 23H31"/>'
        + '<circle class="kbdb-s1" cx="13" cy="15" r="3.5"/>'
        + [[4,5],[4,15],[4,25],[24,7],[31,7],[24,23],[31,23]].map(([x,y],i)=>`<circle class="kbdb-s${i%4+1}" cx="${x}" cy="${y}" r="1.8"/>`).join('')
        + [5,11,17,23].map(y=>`<rect class="mi-dim" x="36" y="${y}" width="10" height="3" rx="1"/>`).join('')
    case 'missionSample':
    case 'note':
      return '<rect class="mi-ink" x="5" y="6" width="26" height="2.6" rx="1.3"/><rect class="mi-dim" x="5" y="12" width="36" height="2.2" rx="1.1"/><rect class="mi-dim" x="5" y="17" width="31" height="2.2" rx="1.1"/><rect class="mi-dim" x="5" y="22" width="20" height="2.2" rx="1.1"/>'
    case 'flow':
      return '<path class="mi-line" d="M15 10 H21 M33 10 H36 M15 10 C19 10 19 21 23 21 M31 21 H36" style="stroke:var(--kbdb-t4)"/>'
        + '<rect class="kbdb-s1" x="3" y="6" width="12" height="8" rx="2.4"/><rect class="kbdb-s2" x="21" y="6" width="12" height="8" rx="2.4"/><rect class="kbdb-tone-ok" x="36" y="6" width="9" height="8" rx="2.4"/><rect class="kbdb-tone-err" x="23" y="17" width="9" height="8" rx="2.4"/>'
    case 'sankey':
      return '<path class="kbdb-s1" fill-opacity=".45" d="M7 4 C22 4 26 6 41 6 L41 14 C26 14 22 13 7 13 Z"/><path class="kbdb-s2" fill-opacity=".45" d="M7 15 C22 15 26 17 41 17 L41 22 C26 22 22 23 7 23 Z"/>'
        + '<rect class="kbdb-s1" x="4" y="4" width="3" height="9" rx="1"/><rect class="kbdb-s2" x="4" y="15" width="3" height="8" rx="1"/><rect class="kbdb-s1" x="41" y="6" width="3" height="8" rx="1"/><rect class="kbdb-s2" x="41" y="17" width="3" height="5" rx="1"/>'
    default:
      return '<rect class="mi-dim" x="4" y="4" width="40" height="22" rx="3"/>'
  }
}
function Mini ({ shape }) {
  const ref = useRef(null)
  const [rh, setRh] = useState(7)
  const key = JSON.stringify(shape || [])
  // the whole dashboard has to fit the box: once the browser has placed the widgets, the row height is what makes the rows fill it
  useLayoutEffect(() => {
    const el = ref.current
    if (el === null || typeof getComputedStyle !== 'function') return
    const rows = getComputedStyle(el).gridTemplateRows.split(' ').filter((x) => x !== '').length
    if (rows === 0) return
    const free = el.clientHeight - 16 - (rows - 1) * 3
    setRh(Math.max(2, Math.min(9, Math.floor((free / rows) * 10) / 10)))
  }, [key])
  return h('span', { className: 'kbdb-gmini', ref, 'aria-hidden': 'true', style: { '--rh': rh + 'px' } }, (shape || []).map((s, i) => h('i', {
    key: i, 'data-type': s.type, 'data-kind': s.kind || undefined, style: { '--w': s.w, '--h': Math.max(1, s.h) },
    dangerouslySetInnerHTML: { __html: '<svg viewBox="0 0 48 30" preserveAspectRatio="' + (s.kind === 'donut' || s.type === 'flow' ? 'xMidYMid meet' : 'none') + '">' + miniGlyph(s) + '</svg>' },
  })))
}

/** The dashboard files the host could not read, named with the reason: a damaged file used to vanish from the gallery without a word. */
function UnreadableNotice ({ items }) {
  if (!Array.isArray(items) || items.length === 0) return null
  const why = (code) => (code === 'invalid-json' ? kt('JSON invalide', 'invalid JSON') : (code === 'not-dashboard' ? kt('ce n’est pas un tableau de bord', 'not a dashboard') : (code === 'too-large' ? kt('fichier trop gros', 'file too large') : kt('fichier illisible', 'file cannot be read'))))
  const shown = items.slice(0, 5).map((d) => String(d.id) + '.miniapp.json (' + why(d.code) + ')').join(', ') + (items.length > 5 ? ' …' : '')
  const lead = items.length === 1 ? kt('Tableau de bord illisible : ', 'Dashboard that cannot be read: ') : kt('Tableaux de bord illisibles : ', 'Dashboards that cannot be read: ')
  return h('div', { className: 'kbdb-banner', role: 'status', 'data-kb': 'dashboards-unreadable' }, h('span', { className: 'kbdb-dot warn' }), h('span', { className: 'sp' }, lead + shown))
}

function DashboardsPage (props) {
  const rootRef = useRef(null)
  const bodyRef = useRef(null) // what « Comment » is about: the dashboard, not its header
  const [list, setList] = useState(null)
  const [presets, setPresets] = useState([])
  const [failed, setFailed] = useState(false)
  useDomainTick()
  const [screen, setScreen] = useState('boot')
  const [dash, setDash] = useState(null) // { id, dashboard, rev, history, isDefault }
  const [edit, setEdit] = useState(false)
  const [tick, setTick] = useState(0)
  useFreshFigures(setTick)
  const [busy, setBusy] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [pop, setPop] = useState('')
  const [menu, setMenu] = useState(null)
  const [toast, setToast] = useState('')
  const [conflict, setConflict] = useState(false)
  const [flash, setFlash] = useState(null)
  const [revs, setRevs] = useState([])
  const dashRef = useRef(null)
  const pending = useRef(null)
  const saveTimer = useRef(0)
  dashRef.current = dash
  useInView(rootRef)
  useOutside(pop !== '' || menu !== null, () => { setPop(''); setMenu(null) })

  const say = (t) => { setToast(t); setTimeout(() => setToast((x) => (x === t ? '' : x)), 2600) }

  const refreshList = useCallback(async () => {
    const [l, p] = await Promise.all([api('GET', 'list'), api('GET', 'presets')])
    if (!l.ok) { setFailed(true); return null }
    setFailed(false)
    setList({ dashboards: l.json.dashboards || [], default: l.json.default || null, unreadable: Array.isArray(l.json.unreadable) ? l.json.unreadable : [] })
    publishWaiting((l.json.dashboards || []).filter((d) => d.suggested === true && !d.archived).length)
    if (p.ok) setPresets(p.json.presets || [])
    return l.json
  }, [])

  const load = useCallback(async (id, opts) => {
    const r = await api('GET', 'dashboard?id=' + encodeURIComponent(id))
    if (!r.ok) { say(kt('Ce tableau de bord est introuvable.', 'This dashboard cannot be found.')); return false }
    const prev = dashRef.current
    const next = { id, dashboard: r.json.dashboard, rev: r.json.rev, history: r.json.history || [], isDefault: r.json.isDefault === true }
    if (opts && opts.flash && prev !== null && prev.id === id) setFlash(changedIds(prev.dashboard.widgets, next.dashboard.widgets))
    else setFlash(null)
    setDash(next)
    return true
  }, [])

  const open = useCallback(async (id) => {
    if (await load(id)) { setScreen('dash'); setEdit(false); setConflict(false); setPop(''); lastOpened.set(id); api('POST', 'open', { id }) }
  }, [load])

  // first load: the default dashboard, else the one looked at last, else the gallery
  useEffect(() => {
    let dead = false
    ;(async () => {
      const l = await refreshList()
      if (dead || l === null) { if (!dead) setScreen('gallery'); return }
      // a suggestion of Kaby waits in its block of the gallery: it is never opened by itself, not even as the only dashboard
      const live = (l.dashboards || []).filter((d) => !d.archived && d.suggested !== true)
      const want = WANT_OPEN_ID; WANT_OPEN_ID = null
      const wantList = WANT_LIST; WANT_LIST = false
      if (wantList && want === null) { setScreen('gallery'); return }
      // the one asked for, the default, the one looked at last, else the only one there is (unless a suggestion waits: then the gallery shows it); with several and no choice, the gallery
      const pick = (want !== null && live.find((d) => d.id === want)) || live.find((d) => d.id === l.default) || live.find((d) => d.id === lastOpened.get()) || (live.length === 1 && !(l.dashboards || []).some((d) => d.suggested === true && !d.archived) ? live[0] : null)
      if (pick) await open(pick.id); else setScreen('gallery')
    })()
    const onWant = () => { const id = WANT_OPEN_ID; WANT_OPEN_ID = null; if (id) { refreshList().then(() => open(id)) } }
    window.addEventListener('kb-dashboards-open', onWant)
    return () => { dead = true; window.removeEventListener('kb-dashboards-open', onWant) }
  }, [])

  // the agent writes through the tool: pick the change up (a new revision) without losing the person's pending edit
  useEffect(() => {
    const t = setInterval(async () => {
      const s = await api('GET', 'state')
      if (!s.ok || !s.json.current) return
      const cur = dashRef.current
      if (cur !== null && s.json.current.id === cur.id && pending.current === null) {
        const r = await api('GET', 'dashboard?id=' + encodeURIComponent(cur.id))
        if (r.ok && r.json.rev > cur.rev && pending.current === null) {
          setFlash(changedIds(cur.dashboard.widgets, r.json.dashboard.widgets))
          setDash({ id: cur.id, dashboard: r.json.dashboard, rev: r.json.rev, history: r.json.history || [], isDefault: r.json.isDefault === true })
          setTick((x) => x + 1)
          refreshList()
        }
      }
    }, 1500)
    return () => clearInterval(t)
  }, [])

  // ── saving: the person's edits go to the host, debounced, with the revision they started from ──
  const flush = useCallback(async () => {
    const job = pending.current
    if (job === null) return
    pending.current = null
    const r = await api('POST', 'save', { id: job.id, dashboard: job.dashboard, what: job.what, expectRev: job.rev })
    if (r.ok) { setDash((d) => (d !== null && d.id === job.id ? Object.assign({}, d, { rev: r.json.rev }) : d)); setConflict(false) }
    else if (r.status === 409) setConflict(true)
    else say(kt('L’enregistrement a échoué.', 'Saving failed.'))
  }, [])
  const change = (next, what) => {
    const cur = dashRef.current
    if (cur === null) return
    setDash(Object.assign({}, cur, { dashboard: next }))
    pending.current = { id: cur.id, dashboard: next, what, rev: cur.rev }
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(flush, 600)
  }
  useEffect(() => () => { clearTimeout(saveTimer.current); flush() }, [])

  const refresh = async () => {
    setBusy(true)
    await flush()
    clearRoutes()
    setTick((x) => x + 1)
    await refreshList()
    setTimeout(() => setBusy(false), 500)
  }
  const toGallery = async () => { await flush(); setScreen('gallery'); setPop(''); refreshList() }
  const act = async (path, body, okText) => {
    const r = await api('POST', path, body)
    if (!r.ok) { say(r.json.message || kt('Action impossible.', 'Could not do that.')); return null }
    await refreshList()
    if (okText) say(okText)
    return r.json
  }
  const usePreset = async (p) => {
    const r = await act('preset', { preset: p.id }, null)
    if (r !== null) { say(kt('Créé depuis le modèle « ', 'Created from the preset “') + filterWord(p.name) + kt(' ».', '”.')); await open(r.id) }
  }

  const items = list === null ? [] : list.dashboards
  // What Kaby suggested waits in its own dashed block (Add / Discard); it is neither in « My dashboards » nor counted as hidden.
  const sug = items.filter((d) => d.suggested === true && !d.archived)
  const mine = items.filter((d) => !d.archived && d.suggested !== true && (!d.hidden || showHidden))
  const archived = items.filter((d) => d.archived)
  const hiddenCount = items.filter((d) => d.hidden && !d.archived && d.suggested !== true).length
  const D = dash !== null ? dash.dashboard : null

  // ── header ──
  const askCreate = () => { if (!askAI(createMessage())) say(kt('Impossible d’ouvrir le chat.', 'Could not open the chat.')) }
  const askImprove = () => { if (D && !askAI(improveMessage(D.name, dash.id))) say(kt('Impossible d’ouvrir le chat.', 'Could not open the chat.')) }
  const askAdd = () => { if (D) askAI(addMessage(D.name, dash.id)) }
  const sources = D ? model.sourcesOf(D) : []

  const header = screen === 'dash' && D !== null
    ? h('header', { className: 'kbdb-ph kb6-headrow' },
      h('div', { className: 'kb6-headcol' },
        h('div', { className: 'kb6-titlerow' }, typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Home ? h(window.__KB_MODULE__.Home) : null, h('h1', { className: 'kb6-title kbdb-title' }, h('span', { className: 'kbdb-rel' },
          h('button', { type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': pop === 'switch', onClick: () => setPop(pop === 'switch' ? '' : 'switch') }, shippedName(D.name), Ic('chev', 16)),
          pop === 'switch' ? h('div', { className: 'kbdb-pop', role: 'listbox' },
            h('span', { className: 'hd' }, kt('Tes tableaux de bord', 'Your dashboards')),
            items.filter((d) => !d.archived && !d.hidden).map((d) => h('button', { key: d.id, type: 'button', className: 'o', role: 'option', 'aria-current': d.id === dash.id, onClick: async () => { await flush(); open(d.id) } }, shippedName(d.name), h('span', { className: 'sub' }, d.widgets + ' ' + kt('widgets', 'widgets')))),
            h('button', { type: 'button', className: 'o', onClick: toGallery }, kt('Tout voir et modèles', 'See all and presets'))) : null))),
        D.desc !== '' ? h('p', { className: 'kbdb-sub' }, filterWord(D.desc)) : null),
      typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Actions ? h(window.__KB_MODULE__.Actions, { id: 'dashboard:' + dash.id, title: kt('Tableau de bord : ', 'Dashboard: ') + D.name, target: bodyRef, ask: askImprove }) : null,
      h('div', { className: 'kbdb-ph-r' },
        h('div', { className: 'kbdb-crumb' }, h('button', { type: 'button', 'data-kb': 'crumb-gallery', onClick: toGallery }, pageName(), sug.length > 0 ? h('i', { className: 'kb-ping', role: 'img', 'aria-label': kt('Suggestions de Kaby à voir', 'Kaby suggestions to review') }) : null), h('span', null, '/'), h('span', null, shippedName(D.name)), dash.isDefault ? h('span', { className: 'kbdb-pill def' }, kt('Par défaut', 'Default')) : null),
        h('span', { className: 'kbdb-built' }, h('span', { className: 'kbdb-dot live' }), kt('Rév. ', 'Rev. ') + dash.rev),
        h('span', { className: 'kbdb-rel' },
          h('button', { type: 'button', className: 'kbdb-btn', 'aria-haspopup': 'dialog', 'aria-expanded': pop === 'sources', onClick: () => setPop(pop === 'sources' ? '' : 'sources') }, Ic('db', 14), kt('Sources', 'Sources'), h('span', { style: { color: 'var(--kbdb-t3)' } }, sources.length)),
          pop === 'sources' ? h('div', { className: 'kbdb-pop r' },
            h('span', { className: 'hd' }, kt('Sources lues par ce tableau de bord', 'Sources this dashboard reads')),
            sources.length === 0 ? h('span', { className: 'foot' }, kt('Aucune : ce tableau de bord ne contient que tes notes.', 'None: this dashboard only holds your notes.')) : sources.map((s) => h('div', { key: s.provider, className: 'src' }, h('span', { className: 'kbdb-dot', style: { marginTop: 6 } }), h('span', { className: 'tx' }, h('b', { style: { fontWeight: 500 } }, filterWord(s.label)), h('i', null, s.provider + ' · ' + s.widgets.length + ' widget' + (s.widgets.length > 1 ? 's' : ''))))),
            h('span', { className: 'foot' }, kt('Les sources sont lues sur cet ordinateur. Un fichier de tableau de bord ne peut lire que ces sources.', 'Sources are read on this computer. A dashboard file can only read these sources.'))) : null),
        h('button', { type: 'button', className: 'kbdb-btn' + (busy ? ' busy' : ''), 'data-act': 'refresh', onClick: refresh }, h('span', { className: 'kbdb-spin' }, Ic('refresh', 14)), kt('Actualiser', 'Refresh')),
        h('span', { className: 'kbdb-rel' },
          h('button', { type: 'button', className: 'kbdb-btn', 'aria-haspopup': 'dialog', 'aria-expanded': pop === 'history', onClick: async () => { if (pop === 'history') { setPop(''); return } await flush(); const r = await api('GET', 'revisions?id=' + encodeURIComponent(dash.id)); setRevs(r.ok ? r.json.revisions : []); setPop('history') } }, Ic('clock', 14), kt('Historique', 'History')),
          pop === 'history' ? h('div', { className: 'kbdb-pop r' },
            h('span', { className: 'hd' }, kt('Révisions', 'Revisions')),
            revs.length === 0 ? h('span', { className: 'foot' }, kt('Aucune révision.', 'No revisions.')) : revs.map((rv) => h('button', { key: rv.r, type: 'button', className: 'o', disabled: rv.r === dash.rev, onClick: async () => { setPop(''); const r = await api('POST', 'restore', { id: dash.id, rev: rv.r }); if (r.ok) { await load(dash.id); setTick((x) => x + 1); say(kt('Révision ', 'Revision ') + rv.r + kt(' restaurée.', ' restored.')) } } },
              'r' + rv.r + ' · ' + (rv.by === 'agent' ? kt('IA', 'AI') : (rv.by === 'preset' ? 'preset' : kt('toi', 'you'))), h('span', { className: 'sub' }, rv.what || '')))) : null),
        h('button', { type: 'button', className: 'kbdb-btn', 'aria-pressed': edit, 'data-act': 'edit', onClick: () => setEdit((v) => !v) }, Ic('pencil', 14), edit ? kt('Terminé', 'Done') : kt('Modifier la mise en page', 'Edit layout'))))
    // The gallery's header is the template of the other listing pages (title and sentence on the left, the primary action on
    // the right at the same height and size): `kb6-*` / `kb8-primary` belong to the core plugin's stylesheet, present in the
    // document where this page mounts. The page has no search, filter or order of its own, so the action stands where the
    // bar's trailing action does elsewhere.
    : h('header', { className: 'kbdb-gal-head kb6-headrow' },
      h('div', { className: 'kb6-headcol' },
        h('div', { className: 'kb6-titlerow' }, typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Home ? h(window.__KB_MODULE__.Home) : null, h('h1', { className: 'kb6-title' }, pageName()), typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-dashboards', lead: galleryLead(), title: pageName() }) : null),
        subFallback('kb8-sub', galleryLead())),
      typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Actions ? h(window.__KB_MODULE__.Actions, { id: 'dashboards', title: pageName() }) : null,
      h('div', { className: 'kb6-headacts' },
        hiddenCount > 0 ? h('button', { type: 'button', className: 'kbdb-btn', 'aria-pressed': showHidden, onClick: () => setShowHidden((v) => !v) }, Ic('eyeoff', 14), kt('Masqués', 'Hidden'), h('span', { style: { color: 'var(--kbdb-t3)' } }, hiddenCount)) : null,
        h('button', { type: 'button', className: 'kb8-primary', 'data-act': 'create', onClick: askCreate }, Ic('spark', 14), kt('Créer un tableau de bord avec l’IA', 'Create a dashboard with AI'))))

  // ── gallery ──
  const card = (d, i) => h('article', { key: d.id, className: 'kbdb-gcard link' + (d.hidden ? ' dim' : ''), style: { '--i': Math.min(i, 8) }, tabIndex: 0, 'data-kb': 'dashboards-card', 'data-id': d.id,
    onClick: (e) => { if (e.target.closest('[data-more]')) return; open(d.id) }, onKeyDown: (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); open(d.id) } } },
    h(Mini, { shape: d.shape }),
    h('div', { className: 'gh' }, h('h3', null, shippedName(d.name)), d.isDefault ? h('span', { className: 'kbdb-pill def' }, kt('Par défaut', 'Default')) : null,
      h('button', { type: 'button', className: 'kbdb-ib', 'data-more': '1', 'aria-label': kt('Actions', 'Actions'), 'aria-haspopup': 'menu', onClick: (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setMenu(menu !== null && menu.id === d.id ? null : { id: d.id, x: Math.max(8, Math.min(window.innerWidth - 228, r.right - 220)), y: r.bottom + 6 }) } }, Ic('more', 16))),
    d.desc !== '' ? h('p', null, filterWord(d.desc)) : null,
    h('span', { className: 'kbdb-gmeta' }, h('span', { className: 'kbdb-pill' }, d.widgets + ' widgets'), h('span', { className: 'kbdb-pill' }, d.sources.length + ' ' + kt('sources', 'sources')), h('span', { className: 'kbdb-pill' }, d.by === 'agent' ? kt('par l’IA', 'by AI') : (d.by === 'preset' ? kt('depuis un modèle', 'from a preset') : kt('par toi', 'by you'))), d.hidden ? h('span', { className: 'kbdb-pill' }, kt('masqué', 'hidden')) : null))
  const presetCard = (p, i) => h('article', { key: p.id, className: 'kbdb-gcard', style: { '--i': Math.min(i, 8) }, 'data-kb': 'dashboards-preset', 'data-id': p.id, 'data-template': p.template ? p.template.id : undefined },
    h(Mini, { shape: p.shape }), h('div', { className: 'gh' }, h('h3', null, filterWord(p.name))), h('p', null, filterWord(p.desc)),
    h('span', { className: 'kbdb-gmeta' }, p.template ? h('span', { className: 'kbdb-pill tpl', 'data-kb': 'preset-template' }, p.template.name) : null, h('span', { className: 'kbdb-pill' }, p.widgets + (p.widgets === 1 ? ' widget' : ' widgets')), h('span', { className: 'kbdb-pill' }, p.id === 'live-operations' ? kt('Lecture seule', 'Read only') : p.sources.length + ' ' + kt('sources', 'sources'))),
    h('div', { className: 'acts' }, h('button', { type: 'button', className: 'kbdb-btn sm', 'data-act': 'use-preset', onClick: () => usePreset(p) }, kt('Utiliser ce modèle', 'Use this preset'))))

  let body
  // A-04: the three grey cards had no label at all — the reader could not tell "empty" from "loading". The waiting label comes
  // first and says what is loading; A-02: the help sits here too, because this is the state where the question « what is a
  // dashboard? » is asked (the gallery header's pill only exists once a dashboard does).
  if (screen === 'boot' || (failed === false && list === null)) body = h('div', null,
    h('div', { className: 'kbdb-sec-h' },
      h('h2', { role: 'status', 'data-kb': 'dashboards-loading' }, kt('Chargement des tableaux de bord…', 'Loading dashboards…')),
      h('span', { className: 'sp' }),
      typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-dashboards' }) : null),
    h('div', { className: 'kbdb-gal', 'aria-busy': 'true' }, [0, 1, 2].map((i) => h('div', { key: i, className: 'kbdb-gcard' }, bone('100%', 96), bone('50%', 16), bone('80%', 12)))))
  else if (failed) body = h('div', { className: 'kbdb-banner' }, h('span', { className: 'kbdb-dot warn' }), h('span', { className: 'sp' }, kt('Le serveur local ne répond pas aux tableaux de bord. Réessaie dans un instant.', 'The local server is not answering for dashboards. Try again in a moment.')), h('button', { type: 'button', className: 'kbdb-btn sm', onClick: () => { setScreen('boot'); refreshList().then(() => setScreen('gallery')) } }, kt('Réessayer', 'Try again')))
  else if (screen === 'gallery') {
    body = h(React.Fragment, null,
      h(UnreadableNotice, { items: list === null ? [] : list.unreadable }),
      sug.length > 0 ? h('div', { className: 'kbdb-sug', 'data-kb': 'suggested-block' },
        h('div', { className: 'kbdb-sug-h' }, h('i', { className: 'kb-ping', 'aria-hidden': 'true' }), h('b', null, kt('Kaby suggère', 'Kaby suggests')), h('span', { className: 'kbdb-sug-sub' }, kt('Rien n’est ajouté avant ton clic.', 'Nothing is added before you click.'))),
        sug.map((d) => h('div', { key: d.id, className: 'kbdb-sug-row', 'data-kb': 'suggested-row', 'data-id': d.id },
          h('div', { className: 'kbdb-sug-main' },
            h('div', { className: 'kbdb-sug-name' }, shippedName(d.name), h('span', { className: 'kbdb-pill' }, d.widgets + ' widgets'), h('span', { className: 'kbdb-pill' }, d.sources.length + ' ' + kt('sources', 'sources'))),
            d.desc !== '' ? h('div', { className: 'kbdb-sug-desc' }, filterWord(d.desc)) : null,
            h('div', { className: 'kbdb-sug-proof' }, kt('Suggéré par Kaby', 'Suggested by Kaby') + (d.proof ? ' · ' + d.proof : ''))),
          h('div', { className: 'kbdb-sug-act' },
            h('button', { type: 'button', className: 'kbdb-btn sm primary', 'data-kb': 'suggested-add', onClick: () => act('flags', { id: d.id, suggested: false }, kt('Ajouté à tes tableaux de bord.', 'Added to your dashboards.')) }, kt('Ajouter', 'Add')),
            h('button', { type: 'button', className: 'kbdb-btn sm', 'data-kb': 'suggested-view', onClick: () => open(d.id) }, kt('Voir', 'Preview')),
            h('button', { type: 'button', className: 'kbdb-btn sm', 'data-kb': 'suggested-discard', onClick: () => act('discard', { id: d.id }, kt('Écarté.', 'Discarded.')) }, kt('Écarter', 'Discard')))))) : null,
      h('div', { className: 'kbdb-sec-h' }, h('h2', null, kt('Mes tableaux de bord', 'My dashboards')), h('span', null, mine.length)),
      mine.length === 0
        ? h('div', { className: 'kbdb-gempty' }, h('b', null, kt('Aucun tableau de bord pour l’instant', 'No dashboard yet')), h('span', null, kt('Demande à l’IA ce que tu veux suivre, ou pars d’un modèle ci-dessous.', 'Ask the AI what you want to follow, or start from a preset below.')), h('button', { type: 'button', className: 'kbdb-btn primary', onClick: askCreate }, Ic('spark', 14), kt('Créer un tableau de bord avec l’IA', 'Create a dashboard with AI')),
          // A-02: the help of the page, in the empty state too — the state where a new reader actually needs it.
          typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-dashboards' }) : null)
        : h('div', { className: 'kbdb-gal' }, mine.map(card)),
      h('div', { className: 'kbdb-sec-h' }, h('h2', null, kt('Modèles', 'Presets')), h('span', null, kt('Des modèles : en utiliser un te donne ta propre copie.', 'Templates: using one gives you your own copy.'))),
      h('div', { className: 'kbdb-gal' }, presets.map(presetCard)),
      archived.length > 0 ? h(React.Fragment, null,
        h('div', { className: 'kbdb-sec-h' }, h('h2', null, kt('Archivés', 'Archived')), h('span', null, archived.length), h('span', { className: 'sp' }), h('button', { type: 'button', className: 'kbdb-chip', 'aria-pressed': showArchived, onClick: () => setShowArchived((v) => !v) }, showArchived ? kt('Masquer', 'Hide') : kt('Afficher', 'Show'))),
        showArchived ? h('div', { className: 'kbdb-gal' }, archived.map((d, i) => h('article', { key: d.id, className: 'kbdb-gcard dim', style: { '--i': Math.min(i, 8) } }, h(Mini, { shape: d.shape }), h('div', { className: 'gh' }, h('h3', null, d.name)), d.desc !== '' ? h('p', null, d.desc) : null, h('div', { className: 'acts' }, h('button', { type: 'button', className: 'kbdb-btn sm', onClick: () => act('flags', { id: d.id, archived: false }, kt('Restauré.', 'Restored.')) }, kt('Restaurer', 'Restore')))))) : null) : null)
  } else if (D !== null) {
    body = h(React.Fragment, null,
      conflict ? h('div', { className: 'kbdb-banner' }, h('span', { className: 'kbdb-dot warn' }), h('span', { className: 'sp' }, kt('Ce tableau de bord a changé ailleurs (l’IA, un autre onglet). Tes dernières retouches ne sont pas enregistrées.', 'This dashboard changed elsewhere (the AI, another tab). Your last edits were not saved.')), h('button', { type: 'button', className: 'kbdb-btn sm', onClick: async () => { await load(dash.id); setTick((x) => x + 1) } }, kt('Recharger', 'Reload'))) : null,
      D.widgets.length === 0 ? h('div', { className: 'kbdb-gempty' }, h('b', null, kt('Ce tableau de bord est vide', 'This dashboard is empty')), h('span', null, kt('Dis à l’IA ce que tu veux y voir.', 'Tell the AI what you want to see here.')), h('button', { type: 'button', className: 'kbdb-btn primary', onClick: askImprove }, Ic('spark', 14), kt('Améliorer avec l’IA', 'Improve with AI')))
        // keyed by the dashboard: widgets of two dashboards share ids (chart-5, card-1…), and a widget that keeps its place between them keeps what it measured (a size from another chart, an unfinished entrance)
        : h(DashboardView, { key: dash.id, fid: dash.id, dash: D, tick, edit, flashIds: flash, onChange: change, onAsk: (kind) => { if (kind === 'add') askAdd() }, onRetry: refresh }))
  } else body = null

  const menuItem = (key, icon, label, fn) => h('button', { key, type: 'button', className: 'o', onClick: async () => { setMenu(null); await fn() } }, Ic(icon, 14), label)
  const menuFor = menu === null ? null : items.find((d) => d.id === menu.id)
  const fpop = menuFor === null || menuFor === undefined ? null : h('div', { className: 'kbdb-fpop', style: { left: menu.x, top: menu.y }, role: 'menu' },
    menuItem('def', 'star', menuFor.isDefault ? kt('Tableau de bord par défaut', 'Default dashboard') : kt('Définir par défaut', 'Set as default'), () => act('flags', { id: menuFor.id, default: !menuFor.isDefault }, menuFor.isDefault ? kt('Plus de tableau de bord par défaut.', 'No default dashboard any more.') : kt('Ouvert en premier depuis le menu.', 'Opens first from the menu.'))),
    menuItem('clone', 'copy', kt('Cloner', 'Clone'), async () => { const r = await act('clone', { id: menuFor.id }, null); if (r !== null) say(kt('Cloné : ', 'Cloned: ') + r.id) }),
    menuItem('arch', 'archive', kt('Archiver', 'Archive'), () => act('flags', { id: menuFor.id, archived: true }, kt('Archivé.', 'Archived.'))),
    menuItem('hide', 'eyeoff', menuFor.hidden ? kt('Afficher à nouveau', 'Show again') : kt('Masquer', 'Hide'), () => act('flags', { id: menuFor.id, hidden: !menuFor.hidden }, menuFor.hidden ? kt('Visible à nouveau.', 'Visible again.') : kt('Masqué. Utilise « Masqués » pour le retrouver.', 'Hidden. Use “Hidden” to bring it back.'))))

  return h('div', { ref: rootRef, className: 'kbdb kbdb-page' + (edit && screen === 'dash' ? ' kbdb-editing' : ''), 'data-kb': 'dashboards-page', 'data-screen': screen },
    header, h('div', { ref: bodyRef, style: { display: 'contents' } }, body), fpop, toast !== '' ? h('div', { className: 'kbdb-toast', role: 'status' }, toast) : null)
}

/* ── the right-pane tab ── */
function DashboardsPane (props) {
  if (GATE !== null) GATE.useEmptyClose(props)
  const rootRef = useRef(null)
  // This pane belongs to the chat it was given (every body of a session-scoped slot gets `sessionId`): it reads THAT chat's dashboard. The cached key is
  // refreshed every few seconds and, right after a change of chat, still named the previous chat, whose dashboard then showed up here for a while.
  useLayoutEffect(() => {
    const id = props !== null && props !== undefined && typeof props.sessionId === 'string' ? props.sessionId : ''
    if (id !== '') setSession(id)
  }, [props])
  const [cur, setCur] = useState(null) // { id, name }
  const [dash, setDash] = useState(null)
  const [tick, setTick] = useState(0)
  useFreshFigures(setTick)
  const [flash, setFlash] = useState(null)
  const [note, setNote] = useState('')
  const dashRef = useRef(null)
  dashRef.current = dash
  const pending = useRef(null)
  const saveTimer = useRef(0)
  const noteTimer = useRef(0)
  const say = (text, ms) => {
    setNote(text)
    clearTimeout(noteTimer.current)
    noteTimer.current = setTimeout(() => setNote((x) => (x === text ? '' : x)), ms || 1600)
  }
  const curId = cur ? cur.id : null
  const loadDash = useCallback(async (id, withFlash) => {
    const r = await api('GET', 'dashboard?id=' + encodeURIComponent(id))
    if (!r.ok) { setDash(null); return }
    const prev = dashRef.current
    if (withFlash && prev !== null && prev.id === id) setFlash(changedIds(prev.dashboard.widgets, r.json.dashboard.widgets)); else setFlash(null)
    setDash({ id, dashboard: r.json.dashboard, rev: r.json.rev })
  }, [])
  // The person resizes a widget right here: the pane writes through the same save route as the page (a user edit, with the
  // revision it started from), so the new size survives a reload and lands in the dashboard's history.
  const flush = useCallback(async () => {
    const job = pending.current
    if (job === null) return
    pending.current = null
    const r = await api('POST', 'save', { id: job.id, dashboard: job.dashboard, what: job.what, expectRev: job.rev })
    if (r.ok) { setDash((d) => (d !== null && d.id === job.id ? Object.assign({}, d, { rev: r.json.rev }) : d)); say(kt('Enregistré', 'Saved')) }
    else if (r.status === 409) { say(kt('Ce tableau de bord a changé ailleurs : la dernière version est affichée.', 'This dashboard changed elsewhere: the latest version is shown.'), 5000); await loadDash(job.id, false) }
    else say(kt('L’enregistrement a échoué.', 'Saving failed.'), 3200)
  }, [loadDash])
  const change = (next, what) => {
    const cur2 = dashRef.current
    if (cur2 === null) return
    setDash(Object.assign({}, cur2, { dashboard: next }))
    pending.current = { id: cur2.id, dashboard: next, what, rev: cur2.rev }
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(flush, 500)
  }
  useEffect(() => () => { clearTimeout(saveTimer.current); clearTimeout(noteTimer.current); flush() }, [])
  useEffect(() => {
    let dead = false
    const probe = async () => {
      // strict: this chat's own dashboard, never « the last one of the last chat that wrote one »
      // (dashboard-host.mjs:367-371 falls back to `lastSession` when strict is not asked for).
      const s = await api('GET', 'state?strict=1')
      if (dead) return
      if (!s.ok || !s.json.current) {
        // the chat on screen has no dashboard: say so, instead of leaving the previous one on screen
        setCur((old) => (old === null ? old : null))
        setDash((old) => (old === null ? old : null))
        dashRef.current = null
        return
      }
      const c = s.json.current
      setCur((old) => (old !== null && old.id === c.id && old.name === c.name ? old : { id: c.id, name: c.name }))
      const d = dashRef.current
      if (d === null || d.id !== c.id) { loadDash(c.id, false); return }
      if (pending.current !== null) return // the person's own change is on its way: a poll must not undo it
      const r = await api('GET', 'dashboard?id=' + encodeURIComponent(c.id))
      if (!dead && r.ok && r.json.rev > d.rev) { setFlash(changedIds(d.dashboard.widgets, r.json.dashboard.widgets)); setDash({ id: c.id, dashboard: r.json.dashboard, rev: r.json.rev }); setTick((x) => x + 1); return true }
    }
    const stop = kbProbe(probe, 3000, 1500)
    return () => { dead = true; stop() }
  }, [])
  const full = () => { try { window.__KB_DASHBOARDS__.open(curId) } catch (e) { /* the page is not available */ } }
  useInView(rootRef)
  if (dash === null) return h('div', { ref: rootRef, className: 'kbdb kbdb-pane', 'data-kb': 'dashboards-pane' }, h('div', { className: 'kbdb-empty', style: { padding: 24 } }, h('b', null, kt('Pas encore de tableau de bord', 'No dashboard yet')), kt('Demandes-en un au chat : il apparaîtra ici.', 'Ask the chat for one: it will show up here.')))
  return h('div', { ref: rootRef, className: 'kbdb kbdb-pane', 'data-kb': 'dashboards-pane' },
    h('div', { className: 'kbdb-pane-h' }, h('span', { className: 'kbdb-dot live' }), h('span', { className: 'nm' }, shippedName(dash.dashboard.name)), h('span', { className: 'sp' }),
      h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Actualiser', 'Refresh'), onClick: () => { clearRoutes(); setTick((x) => x + 1) } }, Ic('refresh', 14)),
      h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Ouvrir en pleine page', 'Open full page'), title: kt('Ouvrir en pleine page', 'Open full page'), onClick: full }, Ic('ext', 14))),
    h('div', { className: 'kbdb-pane-b' },
      note !== '' ? h('div', { className: 'kbdb-pane-note', role: 'status', 'data-kb': 'dashboards-pane-note' }, note) : null,
      h(DashboardView, { key: dash.id, fid: dash.id, dash: dash.dashboard, tick, edit: false, compact: true, flashIds: flash, onChange: change, onRetry: () => { clearRoutes(); setTick((x) => x + 1) } })))
}

/* ── the player of the MiniApp door (Creations page, chat card, popup) ── */
function DashboardPlayer (props) {
  const rootRef = useRef(null)
  useInView(rootRef)
  const parsed = useMemo(() => {
    try {
      const doc = JSON.parse(String(props.text || ''))
      const first = Array.isArray(doc.data) ? doc.data[0] : null
      if (first === null || typeof first !== 'object') return null
      return model.validateDashboard(first.payload && typeof first.payload === 'object' ? first.payload : first).dashboard
    } catch (e) { return null }
  }, [props.text])
  if (parsed === null) return h('div', { className: 'kbdb' }, h('div', { className: 'kbdb-empty' }, kt('Tableau de bord illisible.', 'Unreadable dashboard.')))
  return h('div', { ref: rootRef, className: 'kbdb kbdb-page', 'data-kb': 'dashboards-player', 'data-kb-path': props.path || '' },
    h('h2', { style: { margin: '0 0 8px', fontSize: 16 } }, parsed.name),
    h(DashboardView, { dash: parsed, tick: 0, edit: false, flashIds: null, onChange: () => {} }))
}

/* ── one dashboard inside another page: the CRM's « Dashboard » page shows Kaby's activity (kybernos-plugin, bridge action dash:show) ── */
// It shows the person's own copy of the preset (made the first time, the same one the Dashboards page lists), read-only: a dashboard never decides, the
// approvals card still sends to the chat. `window.__KB_DASHBOARDS__.View` is how the other page draws it.
const EMBED_REFRESH_MS = 60000
const embedCopies = new Map()
function embedCopy (preset) {
  if (!embedCopies.has(preset)) embedCopies.set(preset, api('POST', 'preset-copy', { preset }).finally(() => embedCopies.delete(preset)))
  return embedCopies.get(preset)
}
function DashboardEmbed (props) {
  const preset = props && typeof props.preset === 'string' ? props.preset : ''
  const rootRef = useRef(null)
  const [st, setSt] = useState({ phase: 'loading' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let dead = false
    ;(async () => {
      const c = await embedCopy(preset)
      const r = c.ok ? await api('GET', 'dashboard?id=' + encodeURIComponent(c.json.id)) : c
      if (!dead) setSt(r.ok ? { phase: 'ready', id: c.json.id, dash: r.json.dashboard } : { phase: 'error' })
    })()
    const t = setInterval(() => { clearRoutes(); setTick((x) => x + 1) }, EMBED_REFRESH_MS)
    return () => { dead = true; clearInterval(t) }
  }, [preset])
  useInView(rootRef)
  const refresh = () => { clearRoutes(); setTick((x) => x + 1) }
  const full = () => { try { if (st.id) window.__KB_DASHBOARDS__.open(st.id) } catch (e) { /* the page is not available */ } }
  return h('div', { ref: rootRef, className: 'kbdb kbdb-pane kbdb-embed', 'data-kb': 'dashboards-embed', 'data-preset': preset },
    st.phase !== 'ready'
      ? h('div', { className: 'kbdb-empty', style: { padding: 24 } }, st.phase === 'loading' ? kt('Chargement…', 'Loading…') : kt('Ce tableau de bord ne s’ouvre pas pour l’instant.', 'This dashboard does not open right now.'))
      : [
          h('div', { key: 'h', className: 'kbdb-pane-h' }, h('span', { className: 'kbdb-dot live' }), h('span', { className: 'nm' }, st.dash.name), h('span', { className: 'sp' }),
            h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Actualiser', 'Refresh'), title: kt('Actualiser', 'Refresh'), onClick: refresh }, Ic('refresh', 14)),
            h('button', { type: 'button', className: 'kbdb-ib', 'aria-label': kt('Ouvrir dans Tableaux de bord', 'Open in Dashboards'), title: kt('Ouvrir dans Tableaux de bord', 'Open in Dashboards'), onClick: full }, Ic('ext', 14))),
          h('div', { key: 'b', className: 'kbdb-pane-b' }, h(DashboardView, { key: st.id, fid: st.id, dash: st.dash, tick, edit: false, flashIds: null, onChange: () => {}, onRetry: refresh })),
        ])
}

/* ── one dashboard of the person, by its id: the module Creations of kybernos-db draws it in its own page (sources/kybernos-plugin-client/14l-creation-screens.js) ── */
// `edit` switches the layout tools on, `tick` moves when the figures are asked again, `onRev` hears each revision (saved here, or made elsewhere). Saves like the page does: each
// change through `save`, with the revision it started from; a dashboard changed elsewhere is read again and says so.
const SHOW_CHECK_MS = 6000
function DashboardShow ({ id, edit = false, tick = 0, onRev = null }) {
  const rootRef = useRef(null)
  const [st, setSt] = useState({ phase: 'loading', dash: null, rev: 0 })
  const [fresh, setFresh] = useState(0)
  const [note, setNote] = useState('')
  const [flash, setFlash] = useState(null)
  useFreshFigures(setFresh)
  useInView(rootRef)
  const cur = useRef(st)
  cur.current = st
  const job = useRef(null)
  const timer = useRef(0)
  const told = (rev) => { if (typeof onRev === 'function') onRev(rev) }
  const read = async (quiet) => {
    const r = await api('GET', 'dashboard?id=' + encodeURIComponent(id))
    if (job.current !== null) return // the person's own change is on its way: a reading must not undo it
    if (!r.ok) { if (quiet !== true) setSt({ phase: 'error', dash: null, rev: 0 }); return }
    const was = cur.current
    if (was.phase === 'ready' && was.rev === r.json.rev) return
    setFlash(was.phase === 'ready' ? changedIds(was.dash.widgets, r.json.dashboard.widgets) : null)
    setSt({ phase: 'ready', dash: r.json.dashboard, rev: r.json.rev })
    told(r.json.rev)
  }
  const flush = async () => {
    clearTimeout(timer.current)
    const j = job.current
    if (j === null) return
    const r = await api('POST', 'save', { id, dashboard: j.dash, what: j.what, expectRev: j.rev })
    if (job.current === j) job.current = null
    if (r.ok) { if (job.current !== null) job.current.rev = r.json.rev; setSt((s) => Object.assign({}, s, { rev: r.json.rev })); setNote(''); told(r.json.rev) } else {
      job.current = null
      setNote(r.status === 409 ? kt('Ce tableau de bord a changé ailleurs : la dernière version est affichée.', 'This dashboard changed elsewhere: the latest version is shown.') : kt('L’enregistrement a échoué.', 'Saving failed.'))
      cur.current = Object.assign({}, cur.current, { rev: -1 })
      read(true)
    }
  }
  const change = (next, what) => {
    const s = cur.current
    if (s.phase !== 'ready') return
    job.current = { dash: next, what, rev: s.rev }
    cur.current = Object.assign({}, s, { dash: next })
    setSt(cur.current)
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 500)
  }
  useEffect(() => {
    read(false)
    const t = setInterval(() => { if (document.visibilityState !== 'hidden') read(true) }, SHOW_CHECK_MS)
    return () => { clearInterval(t); flush() }
  }, [id])
  useEffect(() => { if (tick > 0) { clearRoutes(); setFresh((x) => x + 1); read(true) } }, [tick])
  if (st.phase !== 'ready') return h('div', { ref: rootRef, className: 'kbdb kbdb-page', 'data-kb': 'dashboards-show', 'data-id': id }, h('p', { className: 'kbdb-empty', role: 'status', style: { padding: 24 } }, st.phase === 'loading' ? kt('Chargement…', 'Loading…') : kt('Ce tableau de bord ne s’ouvre pas pour l’instant.', 'This dashboard does not open right now.')))
  return h('div', { ref: rootRef, className: 'kbdb kbdb-page' + (edit ? ' kbdb-editing' : ''), 'data-kb': 'dashboards-show', 'data-id': id },
    note !== '' ? h('div', { className: 'kbdb-banner', role: 'status' }, h('span', { className: 'kbdb-dot warn' }), h('span', { className: 'sp' }, note)) : null,
    st.dash.widgets.length === 0
      ? h('div', { className: 'kbdb-gempty' }, h('b', null, kt('Ce tableau de bord est vide', 'This dashboard is empty')), h('span', null, kt('Dis à l’IA ce que tu veux y voir.', 'Tell the AI what you want to see here.')), h('button', { type: 'button', className: 'kbdb-btn primary', onClick: () => askAI(improveMessage(st.dash.name, id)) }, Ic('spark', 14), kt('Améliorer avec l’IA', 'Improve with AI')))
      : h(DashboardView, { key: id, fid: id, dash: st.dash, tick: fresh, edit, flashIds: flash, onChange: change, onAsk: (kind) => { if (kind === 'add') askAI(addMessage(st.dash.name, id)) }, onRetry: () => { clearRoutes(); setFresh((x) => x + 1) } }))
}

// ════════════════════════════════════════════════════════════════════════════
// main
// ════════════════════════════════════════════════════════════════════════════
// src/main.js: registration with DSH (assembled by scripts/build.mjs). The last file of the bundle: it returns the plugin.
const TYPE_ID = 'kybernos-dashboards'
const KIND = 'kybernos-dashboards'
const SLOT_PANE = 'sidebar.right.pane.tab'
const SLOT_PAGE = 'main.kybernos-dashboards'
const STYLE_ID = 'kybernos-dashboards-styles'

let CTX = null
function openTab () {
  try {
    const sb = CTX && CTX.get('sidebarRight')
    if (sb && typeof sb.openTab === 'function') { if (GATE !== null) GATE.open(sb); else sb.openTab(KIND, {}) }
  } catch (e) { /* no chat on screen */ }
}
// <kb-open-guard>
/** A dashboard arrived? The first reading only opens for a fresh write, a reload must not reopen an old one. */
const kbDashArrival = (seenAt, at, now) => seenAt !== at && (seenAt === null ? now - at < 15000 : true)
/** May the panel be (re)opened? Not once the person closed it on this very write. */
const kbDashMayOpen = (wantUntil, dismissedAt, at, now) => wantUntil > now && at > dismissedAt
/** What the open-on-arrival probe remembers. The write it has seen and the write the person closed the panel on are kept PER CHAT: one shared value
 *  made every switch to a chat with an older dashboard look like an arrival, and a close in one chat spoke for the next (person, 2026-11-02).
 *  `wantUntil` is the minute an arrival keeps trying (the tab can only show inside a chat); it belongs to the chat that opened it. */
const kbDashMemo = () => ({ seen: new Map(), dismissed: new Map(), wantUntil: 0, chat: '' })
/** One reading of /state for the chat on screen: open the panel now? `at` is the time of the agent's write in that chat (0: none). */
const kbDashDecide = (memo, chat, at, now, shown) => {
  if (memo.chat !== chat) { memo.chat = chat; memo.wantUntil = 0 }
  if (at === 0) return false
  if (kbDashArrival(memo.seen.has(chat) ? memo.seen.get(chat) : null, at, now)) {
    memo.seen.set(chat, at)
    memo.wantUntil = now + 60000
    return true
  }
  if (!kbDashMayOpen(memo.wantUntil, memo.dismissed.get(chat) || 0, at, now)) return false
  if (shown) { memo.wantUntil = 0; return false }
  return true
}
/** The panel opened and is not on screen a moment later: the person closed it. That write is not reopened. */
const kbDashDismiss = (memo, chat, at) => {
  memo.dismissed.set(chat, Math.max(memo.dismissed.get(chat) || 0, Number(at) || 0))
  memo.wantUntil = 0
}
// </kb-open-guard>
const panelShown = () => { const p = document.querySelector('[data-kb="dashboards-pane"]'); return !!p && p.getClientRects().length > 0 }

/** The door of the Creations page, the chat card and the popup: the "dashboard" player. */
function registerPlayer () {
  try {
    if (window.__KB_MINIAPP__ && typeof window.__KB_MINIAPP__.register === 'function') window.__KB_MINIAPP__.register('dashboard', DashboardPlayer)
    else { window.__KB_MINIAPP_PENDING__ = window.__KB_MINIAPP_PENDING__ || []; window.__KB_MINIAPP_PENDING__.push(['dashboard', DashboardPlayer]) }
  } catch (e) { /* the player is optional */ }
}

// Declares `entries` in one of the core's registries (`window[name]`), which may not be there yet when this plugin is applied (the order is DSH's): asked again until it is.
const declareIn = (name, entries) => () => {
  let offs = []
  let timer = null
  let tries = 0
  const declare = () => {
    timer = null
    try {
      if (window[name] && typeof window[name].register === 'function') { offs = entries().map((e) => window[name].register(e)); return }
    } catch (e) { return }
    tries += 1
    if (tries < 40) timer = setTimeout(declare, 250)
  }
  declare()
  return () => {
    try { if (timer !== null) clearTimeout(timer) } catch (e) { /* no timers */ }
    tries = 40
    for (const off of offs.splice(0)) { try { if (typeof off === 'function') off() } catch (e) { /* already taken back */ } }
  }
}

// The dashboards as a source of Creations (the core's registry, window.__KB_CREATIONS__): one item per dashboard, opened on the Dashboards page. While this is
// declared the core takes the « Dashboards » row out of the menu (`foldsRow`); `home` is the way into the page when there is no dashboard yet.
const creationSource = () => ({
  id: 'dashboards',
  label: { en: 'Dashboards', fr: 'Tableaux de bord' },
  desc: { en: 'Boards that read your data and stay up to date, built by the chat.', fr: 'Des tableaux de bord qui lisent tes données et restent à jour, construits par le chat.' },
  art: 'dashboard',
  order: 10,
  foldsRow: 'dashboards',
  load: async () => {
    const r = await api('GET', 'list')
    const list = r.ok && Array.isArray(r.json.dashboards) ? r.json.dashboards : []
    return list.filter((d) => d !== null && typeof d === 'object').map((d) => ({
      id: d.id,
      title: String(d.name || d.id),
      sub: [typeof d.desc === 'string' ? d.desc : '', Number.isFinite(d.widgets) ? d.widgets + ' widgets' : ''].filter((x) => x !== '').join(' · '),
      mtimeMs: Number.isFinite(d.updatedAt) ? d.updatedAt : null,
    }))
  },
  open: (item) => { if (window.__KB_DASHBOARDS__ && typeof window.__KB_DASHBOARDS__.open === 'function') window.__KB_DASHBOARDS__.open(item.id) },
  home: () => { if (typeof window.__KB_OPEN__ === 'function') window.__KB_OPEN__({ view: 'dashboards' }) },
})
// The way in from the Applications page (the core's registry, window.__KB_LAUNCHER__).
const launcherTile = () => ({ id: 'dashboards', label: { en: 'Dashboards', fr: 'Tableaux de bord' }, art: 'dashboards', group: 4, order: 30, open: () => { WANT_LIST = true; creationSource().home() } })

function apply (ctx) {
  CTX = ctx
  ctx.effect(() => {
    if (document.getElementById(STYLE_ID)) return undefined
    const el = document.createElement('style')
    el.id = STYLE_ID
    el.setAttribute('data-plugin', '@local/kybernos-dashboards')
    el.textContent = CSS
    document.head.appendChild(el)
    return () => { el.remove() }
  }, 'kybernos-dashboards: styles')

  // the page: the child slot the core's menu row opens
  ctx.effect(() => ctx.slots.inject(SLOT_PAGE, () => ctx.slots.register({ name: SLOT_PAGE }, DashboardsPage)), 'kybernos-dashboards: page')

  // Creations lists the dashboards. The registry is the core's and may not be there yet when this plugin is applied (the order is DSH's): asked again until it is.
  ctx.effect(declareIn('__KB_CREATIONS__', () => [creationSource()]), 'kybernos-dashboards: Creations source')
  ctx.effect(declareIn('__KB_LAUNCHER__', () => [launcherTile()]), 'kybernos-dashboards: Applications tiles')

  // The dashboard an installed template ships (kybernos/dashboards#preset) is one of the presets of the gallery: no menu row of its own, the menu is fixed.

  // the right-pane tab
  // The icon of this tab in the « Start » picker of the right sidebar: the engine draws a grey cube for a type that gives none, and nine tabs of the suite looked the same (V-25).
  // A line icon in the ink of the picker, one per plugin; the engine calls it as a component with { size, className }.
  // KB-TABICON-BEGIN
  const KB_TAB_ICON = (props) => { const px = (props !== null && props !== undefined && typeof props.size === 'number') ? props.size : 22; return React.createElement('svg', { width: px, height: px, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', className: (props !== null && props !== undefined) ? props.className : undefined }, ['M4 3h5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M15 3h5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M15 12h5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z', 'M4 16h5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z'].map((d, i) => React.createElement('path', { key: i, d }))) }
  // KB-TABICON-END
  // KB-TABGATE-BEGIN
  // A tool of the right column shows only in a chat that has something for it: its tile of the « Start » page is hidden (a style sheet, no engine patch)
  // and a tab of it left in such a chat closes itself. ONE registry per page (the first bundle to load makes it, the others join it): one poll, one
  // style sheet. `spec.has(sessionId)` answers true, false or null (cannot tell): only false hides or closes anything. An automatic open must not steal
  // the selection: when another page than this tool (and than the Start guide) is already active, it opens in the background.
  const kbTabAutoOptions = (sb, kind) => {
    let cur = null
    try { cur = sb !== null && sb !== undefined && typeof sb.active === 'function' ? sb.active() : null } catch (x) { cur = null }
    const taken = cur !== null && cur !== undefined && typeof cur.kind === 'string' && cur.kind !== '' && cur.kind !== 'guide' && cur.kind !== kind
    return taken ? { openMode: 'background-lazy' } : {}
  }
  const kbTabGate = (spec) => {
    const w = typeof window !== 'undefined' ? window : null
    if (w === null || !w.document) {
      return {
        join: () => () => {},
        useEmptyClose: () => {},
        open: (sb) => {
          if (!sb || typeof sb.openTab !== 'function') return false
          try { sb.openTab(spec.kind, kbTabAutoOptions(sb, spec.kind)); return true } catch (x) { return false }
        },
      }
    }
    const G = w.__KB_TABGATE__ || (w.__KB_TABGATE__ = { kinds: new Map(), hidden: new Set(), cache: new Map(), sid: '', busy: false, timer: 0, style: null })
    const open = (sb) => {
      if (!sb || typeof sb.openTab !== 'function') return false
      try { sb.openTab(spec.kind, kbTabAutoOptions(sb, spec.kind)); return true } catch (x) { return false }
    }
    const key = () => {
      for (const e of G.kinds.values()) {
        try {
          const ui = e.ctx.get('uiSession')
          const k = ui && ui.adapter && ui.adapter.current ? ui.adapter.current.getSnapshot().key : ''
          if (typeof k === 'string' && k !== '') return k
        } catch (x) { /* the next bundle may still answer */ }
      }
      return ''
    }
    const ask = async (kind, sid, fresh) => {
      const e = G.kinds.get(kind)
      if (e === undefined || sid === '') return null
      const ck = kind + '|' + sid
      const c = G.cache.get(ck)
      if (!fresh && c !== undefined && Date.now() - c.at < 4000) return c.v
      let v = null
      try { v = await Promise.race([Promise.resolve(e.has(sid)), new Promise((r) => setTimeout(() => r(null), 3000))]) } catch (x) { v = null }
      v = v === true || v === false ? v : null
      if (G.cache.size > 200) G.cache.clear()
      G.cache.set(ck, { v, at: Date.now() })
      return v
    }
    const paint = () => {
      let el = G.style
      if (el === null || el.parentNode === null) {
        el = w.document.createElement('style')
        el.setAttribute('data-kb-tabgate', '')
        w.document.head.appendChild(el)
        G.style = el
      }
      el.textContent = Array.from(G.hidden).map((k) => '[data-sidebar-right-guide]>div:has([data-sidebar-right-guide-entry="' + k + '"]){display:none!important}').join('\n')
    }
    const refresh = async () => {
      if (G.busy) return
      G.busy = true
      try {
        const sid = key()
        // a new chat: every tool is held back until it has answered, so a tile never shows for a moment and then vanishes
        if (sid !== G.sid) { G.sid = sid; G.hidden = new Set(sid === '' ? [] : G.kinds.keys()); paint() }
        if (sid === '') return
        const kinds = Array.from(G.kinds.keys())
        const answers = await Promise.all(kinds.map((k) => ask(k, sid, false)))
        if (key() !== sid) return // the person went elsewhere while we asked
        G.hidden = new Set(kinds.filter((k, i) => answers[i] === false))
        paint()
      } finally { G.busy = false }
    }
    const tick = () => {
      let tiles = false
      try { tiles = w.document.querySelector('[data-sidebar-right-guide-entry]') !== null } catch (x) { tiles = false }
      if (tiles || key() !== G.sid) refresh()
    }
    const join = () => {
      G.kinds.set(spec.kind, { ctx: spec.ctx, has: spec.has })
      if (G.sid !== '') G.hidden.add(spec.kind)
      if (G.timer === 0) G.timer = setInterval(tick, 1200)
      tick()
      return () => {
        const mine = G.kinds.get(spec.kind)
        if (mine !== undefined && mine.has === spec.has) G.kinds.delete(spec.kind)
        G.hidden.delete(spec.kind)
        if (G.kinds.size === 0) {
          clearInterval(G.timer)
          G.timer = 0
          G.sid = ''
          if (G.style !== null && G.style.parentNode !== null) G.style.parentNode.removeChild(G.style)
          G.style = null
        } else paint()
      }
    }
    // Called by the tab body at every render: a tab of this tool left in a chat that has nothing for it closes itself (two empty answers in a row,
    // so a deck that is still being written never closes its own tab).
    const useEmptyClose = (props) => {
      const p = props !== null && props !== undefined ? props : {}
      const info = typeof p.useTabInfo === 'function' ? p.useTabInfo() : null
      const sid = typeof p.sessionId === 'string' ? p.sessionId : ''
      const close = info !== null && info.tab !== undefined && info.tab.actions !== undefined && typeof info.tab.actions.close === 'function' ? info.tab.actions.close : null
      React.useEffect(() => {
        if (close === null || sid === '') return undefined
        let dead = false
        let misses = 0
        const check = async () => {
          const v = await ask(spec.kind, sid, true)
          if (dead) return
          if (v !== false) { misses = 0; return }
          misses += 1
          if (misses >= 2) { dead = true; try { close() } catch (x) { /* already gone */ } }
        }
        const t0 = setTimeout(check, 1500)
        const t = setInterval(check, 2500)
        return () => { dead = true; clearTimeout(t0); clearInterval(t) }
      }, [sid, close])
    }
    return { join, useEmptyClose, open }
  }
  // KB-TABGATE-END
  GATE = kbTabGate({ ctx, kind: KIND, has: async (sid) => {
    const r = await fetch(R + 'state?strict=1&session=' + encodeURIComponent(sid), { credentials: 'same-origin' })
    if (!r.ok) return null
    const j = await r.json()
    return j !== null && typeof j === 'object' && j.ok !== false ? Boolean(j.current) : null
  } })
  ctx.effect(() => GATE.join(), 'kybernos-dashboards: right tool gate')
  let registre = null
  try { registre = ctx.get('sidebarRightTabs') } catch (e) { registre = null }
  if (registre && typeof registre.register === 'function') {
    ctx.effect(() => registre.register({
      id: TYPE_ID,
      kind: KIND,
      title: () => 'Dashboard',
      guide: [{ title: () => 'Dashboard', description: () => kt('Le tableau de bord sur lequel le chat travaille, mis à jour en direct.', 'The dashboard the chat is working on, updated live.'), icon: KB_TAB_ICON }],
    }), 'kybernos-dashboards: sidebar tab type')
  }
  ctx.effect(() => ctx.slots.inject(SLOT_PANE, () => ctx.slots.register({ name: SLOT_PANE, key: TYPE_ID }, DashboardsPane)), 'kybernos-dashboards: pane body')

  // which chat is on screen
  ctx.effect(() => {
    const t = setInterval(() => {
      try {
        const ui = ctx.get('uiSession')
        const key = ui && ui.adapter && ui.adapter.current ? ui.adapter.current.getSnapshot().key : ''
        setSession(key)
      } catch (e) { /* keep the last known key */ }
    }, 4000)
    return () => clearInterval(t)
  }, 'kybernos-dashboards: session key')

  // open the tab when the agent writes a dashboard (strict: only this chat's own dashboard; the host moves `at` for the agent's writes only,
  // so opening or editing a dashboard on the page never opens it)
  const memo = kbDashMemo()
  ctx.effect(() => {
    // A close is a close: after opening the panel we look once, shortly after, and if it is not on screen the person
    // closed it — that write is then excluded until the next one (see kbDashMayOpen).
    let closeTimer = 0
    const armCloseCheck = (chat, at) => {
      if (closeTimer) return
      closeTimer = setTimeout(() => {
        closeTimer = 0
        // the person went to another chat meanwhile: the panel not being on screen says nothing about this one
        if (panelShown() === true || sessionId() !== chat) return
        kbDashDismiss(memo, chat, at)
      }, 1600)
    }
    const probe = async () => {
      try {
        const ui = ctx.get('uiSession')
        const live = ui && ui.adapter && ui.adapter.current ? ui.adapter.current.getSnapshot().key : null
        if (typeof live === 'string') setSession(live)
      } catch (e) { /* keep the last known key */ }
      const chat = sessionId()
      const s = await api('GET', 'state?strict=1')
      if (s.ok) publishWaiting(s.json.suggested)
      if (sessionId() !== chat) return // the answer is for the chat that was on screen a moment ago
      const at = s.ok && s.json.current ? Number(s.json.current.at) || 0 : 0
      if (kbDashDecide(memo, chat, at, Date.now(), panelShown())) { openTab(); armCloseCheck(chat, at); return true }
    }
    const stop = kbProbe(probe, 3000, 1500)
    return () => { stop(); if (closeTimer) clearTimeout(closeTimer) }
  }, 'kybernos-dashboards: open-on-arrival probe')

  registerPlayer()
  try {
    window.__KB_DASHBOARDS__ = {
      /** The key of the chat on screen (what the host files a dashboard under), for diagnostics and the live check. */
      session: () => sessionId(),
      /** One dashboard drawn inside another page, by preset id (`{ preset: 'kaby-activity' }`): the person's own copy, read-only. */
      View: DashboardEmbed,
      /** One dashboard drawn inside another page, by its id (`{ id, edit, tick, onRev }`): the person can change its layout there. */
      Show: DashboardShow,
      /** The words another page needs: a name we shipped in the person's language, and what a chat starts with. */
      word: (s) => shippedName(s),
      askCreate: () => askAI(createMessage()),
      askImprove: (id, name) => askAI(improveMessage(name, id)),
      /** The dashboard `open` was asked for, once: the page that shows it takes it. */
      wanted: () => { const id = WANT_OPEN_ID; WANT_OPEN_ID = null; return id },
      /** Open the Dashboards page on one dashboard. Returns false when the page cannot be reached. */
      open (id) {
        WANT_OPEN_ID = typeof id === 'string' ? id : null
        let ok = false
        try { ok = typeof window.__KB_OPEN__ === 'function' && window.__KB_OPEN__({ view: 'dashboards' }) === true } catch (e) { ok = false }
        try { window.dispatchEvent(new CustomEvent('kb-dashboards-open')) } catch (e) { /* no window */ }
        return ok
      },
    }
  } catch (e) { /* no window */ }
}

return {
  // `sidebarRightTabs` must be declared: ui-sidebar-right provides it, and without this `apply` could run before.
  // `uiWorkspace` too: an undeclared service is never handed to `ctx.get`, and the approvals card's « Open the chat » did nothing.
  inject: ['slots', 'sidebarRightTabs', 'uiWorkspace'],
  apply,
  __test: { creationSource, launcherTile, DashboardsPage, DashboardEmbed, DashboardShow, DashboardView, FilterBar, filterChoices, model, chart, fmtLabel, paintColumns, paintBars, paintLine, paintDonut, paintHeatmap, miniGlyph, paintSankey, paintFlow, paintSpark, legendHtml, fmtWhen, parisTimeOf, hhmm, clock, rowSignatures, ago, changedIds, createMessage, improveMessage, addMessage, UnreadableNotice, CSS, BoardBody, TableBody, Widget, Thumb, cellInner, nextTableSort, resizeSize },
}
