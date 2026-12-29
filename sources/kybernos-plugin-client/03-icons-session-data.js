// ── icônes Lucide (SVG inline, aucune dépendance)
const LUCIDE = {
  // `mic` et `square` viennent de Lucide en `rect` ; la table ne rend que des
  // `path`, donc la capsule et le carré sont écrits en chemin équivalent.
  // `filter/save/layers/clock/mail/pencil/panelRight` étaient utilisés par
  // `Icon(...)` sans exister dans la table : l'icône ne se peignait pas (test
  // « chaque icône littérale existe dans LUCIDE »). Géométrie reprise de
  // `icons.json` (mêmes tracés que Lucide), convertie en `path` comme ci-dessus.
  filter: ['M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z'],
  save: ['M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7', 'M7 3v4a1 1 0 0 0 1 1h7'],
  download: ['M12 3v12', 'm7 10 5 5 5-5', 'M5 21h14'],
  layers: ['M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z', 'M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12', 'M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17'],
  clock: ['M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0z', 'M12 6v6l4 2'],
  mail: ['m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7', 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2z'],
  pencil: ['M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z', 'm15 5 4 4'],
  // globe/terminal/cpu/puzzle : demandées par la section Outils (28/09) et
  // absentes de la table — cercle et rects réécrits en chemins.
  globe: ['M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z', 'M12 2a14.5 14.5 0 0 0 0 20a14.5 14.5 0 0 0 0-20', 'M2 12h20'],
  terminal: ['M12 19h8', 'm4 17 6-6-6-6'],
  // The menu's own glyphs (`kb…`), drawn for Kybernos on the same 24 grid: a thinner line (1.75, set in Icon) and, for the entries that start
  // with `~`, a soft fill of the same colour behind the line. They replace Lucide's bolt / plug / sparkles / waypoints / shapes for the sidebar rows.
  kbBolt: ['~M7 3.5h10A3.5 3.5 0 0 1 20.5 7v10a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 17V7A3.5 3.5 0 0 1 7 3.5z', 'M7 3.5h10A3.5 3.5 0 0 1 20.5 7v10a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 17V7A3.5 3.5 0 0 1 7 3.5z', 'M13.2 7 9 12.7h5.4L10.8 17'],
  kbApps: ['M6.5 4h2A2.5 2.5 0 0 1 11 6.5v2A2.5 2.5 0 0 1 8.5 11h-2A2.5 2.5 0 0 1 4 8.5v-2A2.5 2.5 0 0 1 6.5 4z', 'M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2a2.5 2.5 0 0 1-2.5 2.5h-2A2.5 2.5 0 0 1 13 8.5v-2A2.5 2.5 0 0 1 15.5 4z', 'M6.5 13h2a2.5 2.5 0 0 1 2.5 2.5v2A2.5 2.5 0 0 1 8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2A2.5 2.5 0 0 1 6.5 13z', '~M15.5 13h2a2.5 2.5 0 0 1 2.5 2.5v2a2.5 2.5 0 0 1-2.5 2.5h-2a2.5 2.5 0 0 1-2.5-2.5v-2a2.5 2.5 0 0 1 2.5-2.5z', 'M15.5 13h2a2.5 2.5 0 0 1 2.5 2.5v2a2.5 2.5 0 0 1-2.5 2.5h-2a2.5 2.5 0 0 1-2.5-2.5v-2a2.5 2.5 0 0 1 2.5-2.5z'],
  kbSpark: ['~M10 3.5c.5 4.3 2.2 6 6.5 6.5-4.3.5-6 2.2-6.5 6.5-.5-4.3-2.2-6-6.5-6.5 4.3-.5 6-2.2 6.5-6.5z', 'M10 3.5c.5 4.3 2.2 6 6.5 6.5-4.3.5-6 2.2-6.5 6.5-.5-4.3-2.2-6-6.5-6.5 4.3-.5 6-2.2 6.5-6.5z', 'M18 14c.25 2 1 2.75 3 3-2 .25-2.75 1-3 3-.25-2-1-2.75-3-3 2-.25 2.75-1 3-3z'],
  kbTeam: ['~M12 3.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z', 'M12 3.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z', 'M6 14.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z', 'M18 14.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z', 'M10.8 8.4 7.2 14.6', 'M13.2 8.4l3.6 6.2', 'M8.5 17h7'],
  kbCube: ['~M12 2.8 20 7.3 12 12 4 7.3z', 'M12 2.8 20 7.3v9.4L12 21.2 4 16.7V7.3z', 'M4.3 7.5 12 12l7.7-4.5', 'M12 12v9'],
  kbGlobe: ['~M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z', 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z', 'M3.6 9h16.8', 'M3.6 15h16.8', 'M12 3c2.4 2.3 3.6 5.3 3.6 9s-1.2 6.7-3.6 9c-2.4-2.3-3.6-5.3-3.6-9S9.6 5.3 12 3z'],
  kbDash: ['M4 20.5h16', 'M7 17v-5', 'M12 17V6.5', 'M17 17v-8'],
  kbDoc: ['~M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M14 3v5h5', 'M9 13h6', 'M9 17h4'],
  kbScreen: ['~M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M8 21h8', 'M12 17v4'],
  kbAgent: ['~M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4.5 20a7.5 7.5 0 0 1 15 0', 'M19 3.5v4M17 5.5h4'],
  kbBot: ['~M7 6.5h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3z', 'M7 6.5h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3z', 'M12 3v3.5', 'M9 12v1.5', 'M15 12v1.5'],
  // The Tools cards: one glyph per tool.
  fileCheck: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'm9 15 2 2 4-4'],
  cpu: ['M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', 'M8 9a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z', 'M12 20v2', 'M12 2v2', 'M17 20v2', 'M17 2v2', 'M2 12h2', 'M2 17h2', 'M2 7h2', 'M20 12h2', 'M20 17h2', 'M20 7h2', 'M7 20v2', 'M7 2v2'],
  puzzle: ['M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z'],
  panelRight: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2z', 'M15 3v18'],
  // Dashboards menu row (lucide layout-dashboard, rects written as paths).
  layoutDashboard: ['M4 3h5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M15 3h5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M15 12h5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z', 'M4 16h5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z'],
  phone: ['M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z'],
  mic: ['M12 19v3', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z'],
  volume: ['M11 5 6 9H2v6h4l5 4V5z', 'M15.54 8.46a5 5 0 0 1 0 7.07', 'M19.07 4.93a10 10 0 0 1 0 14.14'],
  play: ['M6 3 20 12 6 21V3z'],
  loader: ['M12 2v4', 'm16.2 7.8 2.9-2.9', 'M18 12h4', 'm16.2 16.2 2.9 2.9', 'M12 18v4', 'm4.9 19.1 2.9-2.9', 'M2 12h4', 'm4.9 4.9 2.9 2.9'],
  square: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z'],
  folder: ['M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 1 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'],
  folderOpen: ['m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2'],
  file: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4'],
  fileText: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M10 9H8', 'M16 13H8', 'M16 17H8'],
  sparkles: ['M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L13.664 8.5A2 2 0 0 0 15.1 9.937l6.135 1.581a.5.5 0 0 1 0 .962L15.1 13.664a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z', 'M20 3v4', 'M22 5h-4', 'M4 17v2', 'M5 18H3'],
  // Icône PAR DÉFAUT de Kybernos (menu « AI Teams » + fiche d'un Kyber sans
  waypoints: ['m10.586 5.414-5.172 5.172', 'm18.586 13.414-5.172 5.172', 'M6 12h12', 'M10 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', 'M10 4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', 'M18 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', 'M2 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z'],
  package: ['M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z', 'M12 22V12', 'm3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7'],
  chart: ['M3 3v16a2 2 0 0 0 2 2h16', 'M18 17V9', 'M13 17V5', 'M8 17v-3'],
  briefcase: ['M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16', 'M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z'],
  heart: ['M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z'],
  // Pouces du captage Quality Score (barre d'actions) — géométrie Lucide,
  // convertie en chemins comme le reste de la table.
  thumbsUp: ['M7 10v12', 'M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z'],
  thumbsDown: ['M17 14V2', 'M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z'],
  // Cadeau (invitation a parrainer). Pose en PATHS seuls : le rendu d'Icon ne
  // sait tracer que des <path>, un rect de la source Lucide ne serait pas peint.
  gift: ['M4 8h16a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z', 'M12 8v13', 'M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7', 'M7.5 8a2.5 2.5 0 0 1 0-5A4.8 4.8 0 0 1 12 8a4.8 4.8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5'],
  users: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
  // The agent sheet's menu (mockup v9, 2026-12-06): Lucide `user`, `user-plus`, `shield`, `alarm-clock`, `send`, `sliders-horizontal`, `activity`, `chart-line`, `phone-call`.
  user: ['M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', 'M20 21a8 8 0 0 0-16 0'],
  userPlus: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M19 8v6', 'M22 11h-6'],
  shield: ['M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z'],
  alarmClock: ['M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M12 9v4l2 2', 'M5 3 2 6', 'm22 6-3-3', 'M6.38 18.7 4 21', 'M17.64 18.67 20 21'],
  send: ['M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z', 'm21.854 2.147-10.94 10.939'],
  sliders: ['M21 4h-7', 'M10 4H3', 'M21 12h-9', 'M8 12H3', 'M21 20h-5', 'M12 20H3', 'M14 2v4', 'M8 10v4', 'M16 18v4'],
  activity: ['M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2'],
  chartLine: ['M3 3v16a2 2 0 0 0 2 2h16', 'm19 9-5 5-4-4-3 3'],
  phoneCall: ['M13 2a9 9 0 0 1 9 9', 'M13 6a5 5 0 0 1 5 5', 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z'],
  plug: ['M12 22v-5', 'M9 8V2', 'M15 8V2', 'M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z'],
  zap: ['M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z'],
  target: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z', 'M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0z'],
  key: ['M2 18v3c0 .6.4 1 1 1h4v-3h3v-3h2l1.4-1.4a6.5 6.5 0 1 0-3.9-3.9L2 18Z', 'M16.5 7.5a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0z'],
  settings: ['M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .07 2.73l.15.14a2 2 0 0 1 0 2.85l-.15.14a2 2 0 0 0-.07 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.07-2.73l-.15-.14a2 2 0 0 0 0-2.85l.15-.14a2 2 0 0 0 .07-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'],
  plus: ['M5 12h14', 'M12 5v14'],
  squarePlus: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8 12h8', 'M12 8v8'],
  refresh: ['M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', 'M8 16H3v5'],
  grid: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M14 14h7v7h-7z', 'M3 14h7v7H3z'],
  // Sliders horizontaux — l'icône du bouton unique filtres/tri/vue (maquette
  // « Kybers épuré »). Elle manquait de la table : le bouton rendait VIDE.
  // Cercles de la maquette posés en arcs (la table ne trace que des <path>).
  'sliders-horizontal': ['M4 7h10', 'M18 7h2', 'M4 17h2', 'M10 17h10', 'M18 7a2 2 0 1 1-4 0a2 2 0 1 1 4 0z', 'M10 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0z'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
  cardLines: ['M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z', 'M8 9h8', 'M8 13h8', 'M8 17h5'],
  eye: ['M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'],
  lock: ['M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z', 'M7 11V7a5 5 0 0 1 10 0v4'],
  video: ['m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5', 'M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z'],
  heading: ['M6 12h12', 'M6 20V4', 'M18 20V4'],
  listBullets: ['M3 12h.01', 'M3 18h.01', 'M3 6h.01', 'M8 12h13', 'M8 18h13', 'M8 6h13'],
  bold: ['M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8'],
  bookOpen: ['M12 7v14', 'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z'],
  externalLink: ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
  share: ['M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M8.59 13.51l6.83 3.98', 'M15.41 6.51l-6.82 3.98'],
  circleHelp: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3', 'M12 17h.01'],
  link: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
  chevronDown: ['m6 9 6 6 6-6'],
  cloud: ['M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z'],
  search: ['m21 21-4.34-4.34', 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z'],
  chevronRight: ['m9 18 6-6-6-6'],
  house: ['M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8', 'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12'],
  folderPlus: ['M12 10v6', 'M9 13h6', 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 1 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'],
  star: ['M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z'],
  // Calendrier — 3e mode de vue de la barre (maquette « Kybers épuré » v2).
  calendar: ['M6.5 5h11A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-10A2.5 2.5 0 0 1 6.5 5z', 'M4 10h16', 'M8.5 3v4', 'M15.5 3v4'],
  gripVertical: ['M9 12h.01', 'M9 5h.01', 'M9 19h.01', 'M15 12h.01', 'M15 5h.01', 'M15 19h.01'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  trash: ['M3 6h18', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6', 'M10 11v6', 'M14 11v6'],
  sun: ['M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', 'M12 1v2', 'M12 21v2', 'M4.22 4.22l1.42 1.42', 'M18.36 18.36l1.42 1.42', 'M1 12h2', 'M21 12h2', 'M4.22 19.78l1.42-1.42', 'M18.36 5.64l1.42-1.42'],
  moon: ['M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z'],
  bell: ['M10.268 21a2 2 0 0 0 3.464 0', 'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8a6 6 0 0 0-12 0c0 4.499-1.411 5.956-2.738 7.326'],
  messageCircle: ['M7.9 20A9 9 0 1 0 4 16.1L2 22Z'],
  messageSquare: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'M8 9h.01', 'M12 9h.01'],
  info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 16v-4', 'M12 8h.01'],
  monitor: ['M8 21h8', 'M12 17v4', 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  gitBranch: ['M6 3v12', 'M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M18 9a9 9 0 0 1-9 9'],
  store: ['M3 9l1.5-6h15L21 9', 'M3 9v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9', 'M3 9h18', 'M9 13h6'],
  shapes: ['M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z', 'M4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z', 'M21 17.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z'],
  library: ['m16 6 4 14', 'M12 6v14', 'M8 8v12', 'M4 4v16'],
  // Ajoutees pour les lecteurs d'artefacts. `image` manquait alors que
  // KB_ART_TYPES l'annonce pour le type Image : le badge rendait une icone vide.
  image: ['M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'M21 15l-5-5L5 21'],
  check: ['M20 6 9 17l-5-5'],
  x: ['M18 6 6 18', 'M6 6l12 12'],
  rotateCcw: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
  maximize2: ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
  minimize2: ['m14 10 7-7', 'M20 10h-6V4', 'm3 21 7-7', 'M4 14h6v6'],
  // Ajoutee pour le retour « Back to workspace » de l'en-tete des Reglages.
  arrowLeft: ['m12 19-7-7 7-7', 'M19 12H5'],
  // Pastille « ID » (cercle + lettres) et copie : le geste « copier l'ID du chat ».
  idBadge: ['M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0', 'M8.5 8.2v7.6', 'M11.5 8.2v7.6h1.6a3.8 3.8 0 0 0 0-7.6z'],
  copy: ['M10.5 8h7A2.5 2.5 0 0 1 20 10.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 8 17.5v-7A2.5 2.5 0 0 1 10.5 8z', 'M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8'],
  // (01/10) icônes dédiées aux bundles Kybernos — section Plugins des Réglages.
  palette: ['M12 22a1 1 0 0 1 0-20 10 9 0 0 1 8 4.29V7a5 5 0 0 1-5 5', 'M8.5 8.5h.01', 'M10 16h.01', 'M14 15h.01'],
  wrench: ['M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z'],
  box: ['M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z', 'm3.3 7 8.7 5 8.7-5', 'M12 22V12'],
  bot: ['M12 8V4H8', 'M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z', 'M2 14h2', 'M20 14h2', 'M15 13v2', 'M9 13v2'],
  presentation: ['M2 3h20', 'M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3', 'm7 21 5-5 5 5'],
  hardDrive: ['M22 12H2', 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z', 'M6 16h.01', 'M10 16h.01'],
  // The Automations board (Columns view, calendar controls, status signs, banner).
  columns: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M9 3v18', 'M15 3v18'],
  map: ['M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z', 'M15 5.764v15', 'M9 3.236v15'],
  chevronLeft: ['m15 18-6-6 6-6'],
  pause: ['M15 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M7 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z'],
  triangleAlert: ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3', 'M12 9v4', 'M12 17h.01'],
  // The three ways to read a workflow (Flow, Text, Code), as quiet icons.
  flowView: ['M3 3h6v6H3z', 'M15 15h6v6h-6z', 'M9 6h4a2 2 0 0 1 2 2v7'],
  textView: ['M4 7V4h16v3', 'M9 20h6', 'M12 4v16'],
  codeView: ['m16 18 6-6-6-6', 'm8 6-6 6 6 6'],
}
// Classic drawings, kept: the modern set (icons-modern.json) is drawn over LUCIDE at start (see polish layer).
const KB_ICONS_CLASSIC = Object.assign({}, LUCIDE)
let kbIconsModern = false
const kbIconSw = (size, own) => (kbIconsModern ? (size <= 14 ? 1.75 : (size > 16 ? 1.5 : 1.6)) : (own ? 1.75 : 2))
// A srcdoc that follows the app's light/dark: data-kb-theme (+ class `dark`) on its root, now and on each kb-theme message; data-kb-lang says the app's language.
const kbThemeNow = () => ((typeof document !== 'undefined' && document.body !== null && document.body.hasAttribute('data-ds-dark-theme')) ? 'dark' : 'light')
const kbThemeDoc = (html) => {
  const js = '<script>(function(){var d=document.documentElement;function s(t){d.setAttribute("data-kb-theme",t);d.classList.toggle("dark",t==="dark")}s("' + kbThemeNow() + '");d.setAttribute("data-kb-lang","' + kbLocaleTag().slice(0, 2) + '");addEventListener("message",function(e){var m=e.data;if(e.source===parent&&m&&m.type==="kb-theme")s(m.theme==="dark"?"dark":"light")})})()<\/script>'
  const t = String(html)
  const m = /<head(\s[^>]*)?>|^\s*<!doctype[^>]*>/i.exec(t)
  return m === null ? js + t : t.slice(0, m.index + m[0].length) + js + t.slice(m.index + m[0].length)
}
const Icon = (name, size) => {
  const d = LUCIDE[name]
  if (d === null || d === undefined) return null
  // The menu's own glyphs (`kb…`) are drawn thinner, and a path that starts with `~` is the soft fill behind the line (no stroke).
  const own = name.charCodeAt(0) === 107 && name.charCodeAt(1) === 98
  // `i` (and `s14`…) are the mockup v9's icon classes: its stylesheet, scoped under `.kb9m`, sizes and strokes them as it drew them.
  const cls = (size === undefined || size === 16) ? 'i' : (size === 14 ? 'i s14' : (size === 18 ? 'i s18' : (size === 20 ? 'i s20' : 'i')))
  const odd = !(size === undefined || size === 16 || size === 14 || size === 18 || size === 20)
  return h('svg', { className: cls, width: size === undefined ? 16 : size, height: size === undefined ? 16 : size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: kbIconSw(size, own), strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', style: odd ? { flex: 'none', width: size + 'px', height: size + 'px' } : { flex: 'none' } },
    d.map((p, i) => (p.charCodeAt(0) === 126 ? h('path', { d: p.slice(1), key: i, fill: 'currentColor', fillOpacity: 0.14, stroke: 'none' }) : h('path', { d: p, key: i }))))
}

// ── Catégories de sessions, pour l'onglet Threads d'un workspace
// Le registre vit chez kybernos-sessions (GET /kybernos-sessions/categories,
let kbWsCatPromise = null
const kbWsCats = () => {
  if (kbWsCatPromise === null) {
    kbWsCatPromise = fetch('/kybernos-sessions/categories').then((r) => r.json())
      .then((j) => (j !== null && j !== undefined && j.categories !== null && typeof j.categories === 'object') ? j.categories : {})
      .catch(() => ({}))
  }
  return kbWsCatPromise
}
// slug (registre) → [icône LUCIDE, accent, libellé]. Les slugs anglais sont
// acceptés en repli ; sans catégorie, une bulle neutre garde la rangée lisible.
const KB_WS_CAT = {
  fonctionnalite: ['wrench', '#8b5cf6', 'Feature'], feature: ['wrench', '#8b5cf6', 'Feature'],
  correctif: ['pencil', '#ef4444', 'Fix'], fix: ['pencil', '#ef4444', 'Fix'],
  ui: ['palette', '#ec4899', 'UI/design'], design: ['palette', '#ec4899', 'UI/design'],
  integration: ['plug', '#06b6d4', 'Integration'],
  documentation: ['fileText', '#3b82f6', 'Documentation'], doc: ['fileText', '#3b82f6', 'Documentation'],
  donnees: ['chart', '#f59e0b', 'Data'], data: ['chart', '#f59e0b', 'Data'],
  nettoyage: ['refresh', '#14b8a6', 'Cleanup'], cleanup: ['refresh', '#14b8a6', 'Cleanup'],
  question: ['circleHelp', '#84cc16', 'Question'],
}
const kbWsCatOf = (slug) => {
  const e = (typeof slug === 'string') ? KB_WS_CAT[slug.toLowerCase()] : undefined
  return e !== undefined ? { icon: e[0], color: e[1], label: e[2], known: true } : { icon: 'messageCircle', color: 'var(--dsw-alias-label-secondary)', label: null, known: false }
}
// L'icône par défaut d'un Kyber vit ici, en UN seul endroit : le menu
// « AI Teams », la fiche d'un Kyber sans icône, la nouvelle équipe et la
// vignette de l'éditeur la lisent tous. Changer cette ligne suffit à changer
// la marque — pas six littéraux « sparkles » à retrouver.
const KB_DEFAULT_ICON = 'waypoints'
const KB_DEFAULT_ICONS = [KB_DEFAULT_ICON, 'sparkles', 'rocket', 'zap', 'target', 'chart-bar', 'users', 'folder', 'file-text', 'settings', 'search', 'star', 'heart', 'bell', 'cloud', 'globe', 'mail', 'calendar', 'clock', 'camera', 'image', 'music', 'video', 'book', 'tag', 'key', 'lock', 'shield', 'wand-sparkles', 'brain', 'bot', 'cpu', 'database', 'terminal', 'code', 'git-branch', 'compass', 'flag', 'briefcase', 'lightbulb', 'palette']
const kbIconCache = {}
// The set of icons (the nodes of every icon) is fetched once. While that is under way, or waiting for a retry, an icon the page does not carry
// itself is drawn blank: drawing the default glyph there made the picker a grid of the same icon, until the page was reloaded.
let kbIconsPending = true
const KbDynIcon = (props) => {
  const name = (props !== null && props !== undefined && typeof props.name === 'string') ? props.name : ''
  const size = (props !== null && props !== undefined && typeof props.size === 'number') ? props.size : 16
  const nodes = kbIconCache[name]
  if (Array.isArray(nodes) === true) {
    return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: kbIconSw(size, false), strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', style: { flex: 'none' } },
      nodes.map((el, i) => h(el[0], Object.assign({ key: i }, el[1]))))
  }
  const own = Icon(name, size)
  if (own !== null) return own
  if (kbIconsPending === true) return h('span', { 'aria-hidden': 'true', style: { display: 'inline-block', width: size, height: size, flex: 'none' } })
  return Icon(KB_DEFAULT_ICON, size)
}
// Menu icon sets (kybernos-theme). The set the person chose draws the menu entries — grey at rest, in the entry's colour on the
// open page; « classic », or no registry yet, keeps the line icons above. The theme plugin announces a change with `kb-icons-change`.
// A dot on the Skills row when something waits for the person: a suggestion of Kaby, or a change it made on its own that nobody has read yet. The count comes from the Skills page's own bundle (window.__KB_LEARNED__: it polls the
// ledger and shares the number); without that bundle there is no dot. Nothing is shown at 0, and the dot never carries the number: the page does.
const KbLearnedDot = () => {
  const store = (typeof window !== 'undefined' && window.__KB_LEARNED__ !== undefined && window.__KB_LEARNED__ !== null) ? window.__KB_LEARNED__ : null
  const pair = React.useState(() => { try { return store !== null ? store.count() : 0 } catch (e) { return 0 } })
  React.useEffect(() => {
    if (store === null || typeof store.subscribe !== 'function') return undefined
    try { pair[1](store.count()) } catch (e) { /* the next change sets it */ }
    return store.subscribe((n) => pair[1](n))
  }, [store])
  if (!(pair[0] > 0)) return null
  const n = pair[0]
  const label = kbt(n === 1 ? 'kbui.skills.suggested.1' : 'kbui.skills.suggested').replace('{n}', String(n))
  return h('span', { className: 'kb4-dot kb-ping', role: 'img', 'aria-label': label, title: label, 'data-kb': 'learned-dot' })
}
// <kb-menu-entries>
// ONE table for the fixed rows of the menu, in their default order: the row id (the id the pages, the templates and the Theme page's arrangement use), the icon-set entry of
// kybernos-theme that draws the row (null: no entry), the line icon of the « classic » set, and the dictionary key of the default name. The rows a plugin declares
// (window.__KB_MENU__) sit right after KB_MENU_DECLARED_AFTER and have no icon-set entry. Which of these rows this install draws is decided in ONE place, `kbMenuFlags` (SalesMenu).
// Pure: no window, no DOM.
const KB_MENU_FIXED = Object.freeze([
  Object.freeze({ id: 'cloudcomputer', icon: 'cloud', classic: 'kbScreen', nameKey: 'kbui.cloudcomputer' }),
  Object.freeze({ id: 'kyber', icon: 'kyber', classic: 'kbBot', nameKey: 'kbui.kyber' }),
  Object.freeze({ id: 'dashboards', icon: 'dash', classic: 'kbDash', nameKey: 'kbui.dashboards' }),
  Object.freeze({ id: 'tasks', icon: 'auto', classic: 'kbBolt', nameKey: 'menu.tasks' }),
  Object.freeze({ id: 'connectors', icon: 'plug', classic: 'kbApps', nameKey: 'kbui.connecteurs' }),
  Object.freeze({ id: 'skills', icon: 'skills', classic: 'kbSpark', nameKey: 'kbui.skills' }),
  Object.freeze({ id: 'aiagents', icon: null, classic: 'kbAgent', nameKey: 'menu.aiagents' }),
  Object.freeze({ id: 'aiteams', icon: 'teams', classic: 'kbTeam', nameKey: 'menu.aiteams' }),
  Object.freeze({ id: 'deliverables', icon: 'creations', classic: 'kbCube', nameKey: 'menu.deliverables' }),
  Object.freeze({ id: 'documents', icon: null, classic: 'kbDoc', nameKey: 'kbui.documents' }),
])
const KB_MENU_DEFAULT_OFF = Object.freeze(['kyber'])
const KB_MENU_DECLARED_AFTER = 'aiteams'
/** The table's line for a row id (a fixed row), or null. */
const kbMenuFixed = (id) => { for (const d of KB_MENU_FIXED) if (d.id === id) return d; return null }
/**
 * The row ids this install draws, in the default order. `present` maps a fixed row id to false when the install does not draw it
 * (a row absent from the map is drawn); `declared` is the ids of the rows plugins declare, placed after KB_MENU_DECLARED_AFTER.
 */
const kbMenuDefaultIds = (present, declared) => {
  const out = []
  const on = present !== null && typeof present === 'object' ? present : {}
  const extra = Array.isArray(declared) ? declared : []
  for (const d of KB_MENU_FIXED) {
    if (on[d.id] !== false) out.push(d.id)
    if (d.id === KB_MENU_DECLARED_AFTER) for (const x of extra) if (typeof x === 'string' && out.indexOf(x) < 0) out.push(x)
  }
  return out
}
/** What the Theme page reads (`window.__KB_MENU_ENTRIES__.list()`): `{ id, icon, name }` (and `off: true` for a row the default menu leaves out), frozen, in the default order; `nameOf(id)` gives the default name in the page language; `off` is the ids of those rows. */
const kbMenuEntryList = (present, declared, nameOf, off) => kbMenuDefaultIds(present, declared).map((id) => {
  const d = kbMenuFixed(id)
  let name = id
  try { const t = nameOf(id); if (typeof t === 'string' && t !== '') name = t } catch (e) { /* the id stays */ }
  // `off: true` = a row the default menu leaves out (a plugin declared it with `defaultShown: false`): the Theme page lists it, switched off.
  return Object.freeze(Array.isArray(off) && off.indexOf(id) >= 0 ? { id, icon: d === null ? null : d.icon, name, off: true } : { id, icon: d === null ? null : d.icon, name })
})
/** The line icon (a name of LUCIDE) of the « classic » set for an icon-set entry id, or null. */
const kbMenuClassicOf = (entry) => {
  for (const d of KB_MENU_FIXED) if (d.icon !== null && d.icon === entry) return d.classic
  return null
}
// </kb-menu-entries>
/** What the person gave Kaby (the kybernos-kaby-customisation bundle): { name, portrait: { url } | null } or null when that bundle is not there. */
const kbKabyMe = () => {
  try {
    const k = window.__KB_KABY__
    const p = k !== undefined && k !== null && typeof k.profile === 'function' ? k.profile() : null
    return p !== null && p !== undefined && typeof p.name === 'string' && p.name !== '' ? p : null
  } catch (e) { return null }
}
/** Kaby's chosen character as the menu row's icon (the one component of the first-run section, lent through `__KB_KABY_FACE__`), or null: the icon stays. */
const kbKabyRowFace = () => {
  try {
    const f = window.__KB_KABY_FACE__
    if (f === undefined || f === null || typeof f.svg !== 'function') return null
    const who = f.who()
    return h('span', { className: 'kb4-kabyface', 'data-kb': 'kb-kaby-row-face', 'data-face': who.face, dangerouslySetInnerHTML: { __html: f.svg(document, who).outerHTML } })
  } catch (e) { return null }
}
const kbMenuIcon = (rowKey, fallback, on) => {
  try {
    const reg = (typeof window !== 'undefined') ? window.__KB_ICONSETS__ : null
    const fixed = kbMenuFixed(rowKey)
    const entry = fixed === null ? null : fixed.icon
    if (entry !== null && reg !== null && reg !== undefined && typeof reg.svg === 'function') {
      const svg = reg.svg(entry, on === true, 16)
      if (typeof svg === 'string') return h('span', { className: 'kb4-isvg', 'data-kb-icons': reg.current(), dangerouslySetInnerHTML: { __html: svg } })
    }
  } catch (e) { /* the line icon stays */ }
  return fallback
}
// The line icons, lent to the theme page so its « classic » card shows the real thing.
try {
  if (typeof window !== 'undefined') {
    window.__KB_MENU_CLASSIC__ = (entry, size) => {
      const name = kbMenuClassicOf(entry)
      const d = name === null ? null : KB_ICONS_CLASSIC[name]
      if (d === null || d === undefined) return null
      const px = typeof size === 'number' ? size : 16
      // Duotone soft-fill paths start with `~` (same convention as Icon()): strip `~` and draw a translucent fill so `<path d>` stays valid SVG (V2-B7).
      return '<svg width="' + px + '" height="' + px + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d.map((q) => (q.charCodeAt(0) === 126 ? '<path d="' + q.slice(1) + '" fill="currentColor" fill-opacity="0.14" stroke="none"/>' : '<path d="' + q + '"/>')).join('') + '</svg>'
    }
  }
} catch (e) { /* outside a browser */ }
// LA palette du produit, en un seul endroit : la fiche d'une AI Team (COLOUR),
// les Projects et les suggestions de conversation la lisent. Un ajout ici
// apparaît partout — c'est ce qui évite trois palettes qui divergent.
// KB-CARDFACE-BEGIN
// The face of a Workspaces / Agent Teams card. The colour a person picked for a project is a PALE GROUND with the glyph drawn in that same
// colour: no solid block, no outline. The glyph is pulled toward the ink only as far as 3:1 on its ground needs, once per scheme (the CSS picks
// `--kb8-pgl` or `--kb8-pgd` by the scheme, so a theme switch never leaves a stale colour). Pure: no React, no DOM.
//  - the ground is the colour at KB_CF_TINT over the card (layer 1 of DSH: white in the light scheme, #232324 in the dark one);
//  - a colour that is not a hex (`#rgb` / `#rrggbb`) is not trusted: the card keeps its neutral grey tile.
const KB_CF_TINT = 0.13
const KB_CF_GROUND = { light: { surface: [255, 255, 255], ink: [15, 17, 21] }, dark: { surface: [35, 35, 36], ink: [249, 250, 251] } }
const kbCfRgb = (hex) => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex === null || hex === undefined ? '' : hex).trim())
  if (m === null) return null
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}
const kbCfLin = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) }
const kbCfLum = (c) => 0.2126 * kbCfLin(c[0]) + 0.7152 * kbCfLin(c[1]) + 0.0722 * kbCfLin(c[2])
const kbCfContrast = (a, b) => { const x = kbCfLum(a); const y = kbCfLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const kbCfMix = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t)
const kbCfHex = (c) => '#' + c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')
/** The glyph colour for a project colour in a scheme ('light' | 'dark'): the colour itself, or the least ink that reaches 3:1 on its ground. */
const kbCfGlyph = (hex, scheme) => {
  const c = kbCfRgb(hex)
  const g = KB_CF_GROUND[scheme]
  if (c === null || g === undefined) return null
  const ground = kbCfMix(g.surface, c, KB_CF_TINT)
  for (const t of [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85]) {
    const x = kbCfMix(c, g.ink, t)
    if (kbCfContrast(x, ground) >= 3) return kbCfHex(x)
  }
  return kbCfHex(g.ink)
}
/** The custom properties a card carries for its colour, or null (neutral card): the colour, and its glyph in each scheme. */
const kbCfVars = (hex) => {
  const c = kbCfRgb(hex)
  if (c === null) return null
  return { '--kb8-pc': kbCfHex(c), '--kb8-pgl': kbCfGlyph(hex, 'light'), '--kb8-pgd': kbCfGlyph(hex, 'dark') }
}
// KB-CARDFACE-END
// The pieces every surface that shows a project or a team shares (React; not part of the pure block): cards, list rows, page headers, the
// avatar preview, the Marketplace and its Preview dialog all draw the same tile and the same quiet figures.
/** The tile, at any size (34 rows, 42 cards, 46 dialog, 56 headers, 96 avatar preview): a neutral grey ground, or the colour as a pale ground (class `col`).
 *  The colour travels on the tile itself, so it works outside a card; `child` is an icon node, or a short text glyph (class `txt`). */
const kbCfTile = (colour, child, size, extra, here) => {
  const v = kbCfVars(colour)
  return h('span', { className: 'kb8-cf-ic s' + size + (v !== null ? ' col' : '') + (typeof child === 'string' ? ' txt' : ''), style: v === null ? undefined : v },
    child, extra === undefined ? null : extra,
    here === true ? h('i', { className: 'kb8-cf-here', title: kbt('kbui.chat.bound'), 'aria-label': kbt('kbui.in.this.chat') }) : null)
}
/** The tile of an icon by name. `extra` is a team picture laid over it; `here` marks the team of the chat (a dot). */
const kbCfIcon = (colour, iconName, extra, here, size) => kbCfTile(colour, h(KbDynIcon, { name: iconName, size: Math.round((size === undefined ? 42 : size) / 2) }), size === undefined ? 42 : size, extra, here)
/** The watermark: the project's glyph, large and very light, still; it only shows while the card is hovered or focused. */
const kbCfWatermark = (iconName) => h('span', { className: 'kb8-cf-wm', 'aria-hidden': 'true' }, h(KbDynIcon, { name: iconName, size: 104 }))
/** One quiet figure (the foot of a card, the end of a row): an icon and a number (or the icon alone); the word shows on hover and is the tooltip and
 *  the accessible name. `extra.className` adds to the figure's classes; `state` is a figure that is a state (« Installed »): its word stays shown. */
const kbCfFig = (iconNode, text, word, title, extra) => h('span', Object.assign({ tabIndex: 0, title, 'aria-label': title }, extra === undefined ? null : extra,
  { className: 'kb8-cf-st' + (text === '0' ? ' zero' : '') + (extra !== undefined && typeof extra.className === 'string' ? ' ' + extra.className : '') }),
  iconNode, text === '' ? null : h('span', { className: 'kb8-cf-n' }, text), h('span', { className: 'kb8-cf-lbl' }, word))
// The roles of a team whose last check failed (the Roles tab's alert, seen from the Agent Teams list). Roles on Automatic are left out: they pick a
// working model each run. The mode is the team's own preference, kept by the Roles tab in localStorage.
const kbTeamFailedRoles = (rootId, k) => {
  const roles = (k !== null && k !== undefined && Array.isArray(k.roles) === true) ? k.roles : []
  let pf = {}
  try { if (typeof localStorage !== 'undefined' && localStorage !== null) { const raw = localStorage.getItem('kbm.team.' + String(rootId) + '.' + String(k.id)); if (raw !== null && raw !== undefined) { const c = JSON.parse(raw); if (c !== null && typeof c === 'object') pf = c } } } catch (e) { /* prefs illisibles : tout en manuel */ }
  if (pf.mode === 'auto') return 0
  const own = (pf.roles !== null && typeof pf.roles === 'object') ? pf.roles : {}
  return roles.filter((r) => r !== null && r !== undefined && r.status === 'fail' && !(pf.mode === 'per-role' && own[String(r.id)] !== undefined && own[String(r.id)] !== null && own[String(r.id)].auto === true)).length
}
const kbTeamFailFig = (n) => (n > 0 ? kbCfFig(Icon('triangleAlert', 13), String(n), n === 1 ? 'role failed' : 'roles failed', n === 1 ? '1 role cannot reach its model: open the Roles tab' : String(n) + ' roles cannot reach their model: open the Roles tab', { className: 'kb-fail', 'data-kb': 'kyber-fail' }) : null)
const KB_SWATCHES = ['#6b7280', '#635bff', '#2f6b54', '#b3402f', '#c4712c', '#3f6b8a', '#7a3f7a', '#0ea5e9', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#ef4444', '#14b8a6', '#f2372a', '#111827']
// Une couleur n'entre dans un état que si c'est un #rrggbb ; sinon chaîne vide
// (l'appelant décide du repli : couleur de l'équipe, puis teinte par rang).
const kbHex = (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) === true) ? v.trim().toLowerCase() : ''
// Les TROIS contrôles de « look » partagés — fiche AI Team, Projects,
// suggestions de conversation : mêmes classes, mêmes libellés, mêmes bornes.
// (Demande utilisateur du 23/09/2026 : harmoniser icône / image / couleur.)
const kbLookColor = (color, onColor, opts) => {
  const o = (opts !== null && opts !== undefined) ? opts : {}
  const cur = kbHex(color)
  return h('div', { className: 'kb8-look' },
    h('div', { className: 'kb8-swatches' }, KB_SWATCHES.map((c) => h('button', {
      type: 'button', key: c, title: c, className: 'kb8-swatch' + (cur === c ? ' on' : ''), style: { background: c }, onClick: () => onColor(c),
    }))),
    h('label', { className: 'kb8-look-libre' },
      h('span', { className: 'kb8-sub' }, o.custom === undefined ? kbt('kbui.custom') : o.custom),
      h('input', { type: 'color', 'aria-label': kbt('kbui.custom'), value: cur !== '' ? cur : KB_SWATCHES[0], onChange: (e) => onColor(e.target.value), className: 'kb8-colorwheel' }),
      h('input', { value: cur, placeholder: '#635bff', onChange: (e) => onColor(e.target.value), className: 'kb8-colorhex' })))
}
// <kb-icon-search>
// The icon pickers match what the person types against the icon's name, its Lucide search words (icon-tags.json) and a table of French and
// English concepts (« musculation », « argent ») that stand for those words (icon-concepts.json): both are served by /kybernos/icon-tags and
// fetched when the person first types. « sport » used to find `sport-shoe` and nothing else (UX audit 2026-10-20). A concept line is
// « words people type | words the icons carry ».
let kbConceptsOf = null
let kbConceptsMap = {}
const kbConcepts = (lines) => {
  if (Array.isArray(lines) === false) return {}
  if (kbConceptsOf === lines) return kbConceptsMap
  const m = {}
  for (const line of lines) {
    const cut = String(line).indexOf('|')
    if (cut < 0) continue
    const terms = String(line).slice(cut + 1).split(' ')
    for (const key of String(line).slice(0, cut).split(' ')) if (key !== '') m[key] = (m[key] || []).concat(terms)
  }
  kbConceptsOf = lines
  kbConceptsMap = m
  return m
}
const kbIconNorm = (s) => String(s === null || s === undefined ? '' : s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim()
// The icons that answer `query`, best first. Every typed word must be found (name, search words, or a concept it stands for).
// Rank: the name itself, its start, one of its words, a word of its search words; a concept counts for less than the word itself.
const kbIconSearch = (query, names, words) => {
  const typed = kbIconNorm(query).split(/\s+/).filter((w) => w.length > 0)
  if (typed.length === 0 || Array.isArray(names) === false) return []
  const bank = (words !== null && words !== undefined && words.tags !== null && typeof words.tags === 'object') ? words.tags : {}
  const concepts = kbConcepts(words !== null && words !== undefined ? words.concepts : null)
  const standFor = (w) => {
    let extra = concepts[w]
    if (extra === undefined && w.length > 3) extra = concepts[w.replace(/[sx]$/, '')]
    if (extra === undefined && w.length >= 4) {
      const hit = []
      for (const k of Object.keys(concepts)) if (k.startsWith(w)) hit.push(...concepts[k])
      if (hit.length > 0) extra = hit
    }
    return extra === undefined ? [] : extra
  }
  const plans = typed.map((w) => ({ w: w, extra: standFor(w) }))
  const scored = []
  for (const n of names) {
    const parts = n.split('-')
    const tw = typeof bank[n] === 'string' ? bank[n].split(' ') : []
    const score = (t, weight) => {
      let s = 0
      if (n === t) s = 100
      else if (n.startsWith(t)) s = 80
      else if (parts.indexOf(t) >= 0) s = 70
      else if (parts.some((p) => p.startsWith(t))) s = 60
      else if (t.length >= 3 && n.indexOf(t) >= 0) s = 50
      else if (tw.indexOf(t) >= 0) s = 40
      else if (t.length >= 2 && tw.some((x) => x.startsWith(t))) s = 30
      return s * weight
    }
    let total = 0
    for (const p of plans) {
      let best = score(p.w, 1)
      // the first concept of a line is its heart (the dumbbell of « musculation »), the others its neighbours
      p.extra.forEach((t, i) => { const v = score(t, i === 0 ? 0.5 : 0.3); if (v > best) best = v })
      if (best === 0) { total = 0; break }
      total += best
    }
    if (total > 0) scored.push([total, n])
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].length - b[1].length || (a[1] < b[1] ? -1 : 1))
  return scored.map((x) => x[1])
}
// </kb-icon-search>
// The search words arrive when the person first types in a picker (about 150 KB: not sent with the list). Until then, or without the route (an
// older host), the names are searched, ranked.
let kbIconTagsData = null
let kbIconTagsAsked = false
const kbIconTagsListeners = []
const kbLoadIconTags = () => {
  if (kbIconTagsAsked === true) return
  kbIconTagsAsked = true
  try {
    fetch(kbApiBase() + '/icon-tags', { cache: 'force-cache' }).then((r) => (r.ok ? r.json() : null)).then((body) => {
      if (body === null || body === undefined || body.tags === null || typeof body.tags !== 'object' || Object.keys(body.tags).length === 0) return
      kbIconTagsData = { tags: body.tags, concepts: Array.isArray(body.concepts) === true ? body.concepts : [] }
      for (const f of kbIconTagsListeners.slice()) { try { f() } catch (e) { /* subscriber gone */ } }
    }).catch(() => { /* the names alone */ })
  } catch (e) { /* no fetch */ }
}
const kbUseIconTags = () => {
  const pair = React.useState(kbIconTagsData)
  React.useEffect(() => {
    const f = () => pair[1](kbIconTagsData)
    kbIconTagsListeners.push(f)
    return () => { const i = kbIconTagsListeners.indexOf(f); if (i >= 0) kbIconTagsListeners.splice(i, 1) }
  }, [])
  return pair[0]
}
const kbLookIcon = (opts) => {
  const o = (opts !== null && opts !== undefined) ? opts : {}
  const all = (Array.isArray(o.icons) === true) ? o.icons : []
  const q = o.query === undefined ? '' : String(o.query)
  const q2 = q.trim().toLowerCase()
  // Liste vide = on montre la sélection courte du produit (sinon la grille est
  // muette tant que `icons.json` n'est pas arrivé).
  const shown = (all.length === 0) ? KB_DEFAULT_ICONS : (q2 === '' ? KB_DEFAULT_ICONS.filter((n) => all.indexOf(n) >= 0) : kbIconSearch(q2, all, o.words).slice(0, 300))
  return h('div', { className: 'kb8-look' },
    h('div', { className: 'kb8-search', style: { height: '40px' } }, Icon('search', 14),
      h('input', { value: q, onChange: (e) => { if (e.target.value.trim() !== '') kbLoadIconTags(); o.onQuery(e.target.value) }, placeholder: kbt('kbui.search') + all.length + kbt('kbui.icons.suffix') })),
    h('div', { className: 'kb8-iconpick' }, shown.map((n) => h('button', {
      // The chosen icon takes the colour that was picked (the pale ground, the glyph in that colour), as on every other tile.
      type: 'button', key: n, title: n, className: 'kb8-iconbtn' + (o.icon === n ? ' on' + (kbCfVars(o.color) !== null ? ' col' : '') : ''), style: (o.icon === n && kbCfVars(o.color) !== null) ? kbCfVars(o.color) : undefined, onClick: () => o.onPick(n),
    }, KbDynIcon({ name: n, size: 20 })))),
    (q2 !== '' && shown.length === 0 ? h('span', { className: 'kb8-sub' }, kbt('kbui.no.icon')) : null))
}
// Le chip d'import d'image : même geste dans la fiche et dans la suggestion
// (3 Mo max comme l'avatar de l'équipe, jamais un octet de plus).
const kbLookImage = (opts) => {
  const o = (opts !== null && opts !== undefined) ? opts : {}
  return h('div', { className: 'kb8-look' },
    h('div', { className: 'kb8-look-chips' },
      h('label', { className: 'kb8-chip kb8-look-upload' }, Icon('upload', 14), ' ' + kbt('kbui.uploadimage'),
        h('input', { type: 'file', accept: o.accept === undefined ? 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml' : o.accept, onChange: o.onFile, style: { display: 'none' } })),
      (o.hasImage === true ? h('button', { type: 'button', className: 'kb8-chip', title: kbt('kbui.remove.image'), onClick: o.onClear }, Icon('trash', 14), ' ' + kbt('kbui.useicon')) : null)),
    (o.hint === undefined ? null : h('span', { className: 'kb8-sub' }, o.hint)))
}
let kbIconsListener = null
const kbBumpIcons = () => { if (typeof kbIconsListener === 'function') { try { kbIconsListener() } catch (e) { /* abonne */ } } }
const kbUseIconsRev = () => {
  const pair = React.useState(0)
  const bump = pair[1]
  React.useEffect(() => {
    kbIconsListener = () => bump((n) => n + 1)
    return () => { if (kbIconsListener !== null) kbIconsListener = null }
  }, [])
  return pair[0]
}
let kbCatalogLoaded = false
const KB_ICON_RETRY_MS = [1500, 4000, 10000, 30000]
let kbIconTries = 0
const kbLoadIconNodes = (names) => {
  if (kbCatalogLoaded === true) return
  // No host to ask (yet): nothing is on its way, an icon the page does not carry is drawn as the default.
  if (kbRemoteOk !== true) { kbIconsPending = false; return }
  kbCatalogLoaded = true
  kbIconsPending = true
  // A refusal (the host restarting, a gateway error), an empty answer or a network error is a failure: the next attempt is scheduled, and after the last one the
  // pending state ends so the default glyph shows (an unknown icon name is then drawn as the default, never left blank).
  const failed = () => {
    kbCatalogLoaded = false
    if (kbIconTries < KB_ICON_RETRY_MS.length) { const wait = KB_ICON_RETRY_MS[kbIconTries]; kbIconTries += 1; setTimeout(() => kbLoadIconNodes(), wait) } else { kbIconsPending = false; kbBumpIcons() }
  }
  try {
    fetch(kbApiBase() + '/icons?nodes=1', { cache: 'force-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (body === null || body === undefined || body.nodes === null || typeof body.nodes !== 'object' || Object.keys(body.nodes).length === 0) { failed(); return }
        for (const n of Object.keys(body.nodes)) {
          if (kbIconCache[n] === undefined) kbIconCache[n] = body.nodes[n]
        }
        kbIconsPending = false
        kbBumpIcons()
      })
      .catch(() => { failed() })
  } catch (e) { failed() }
}
// ── Donnees propres a un projet : cache module, une requete par liste
// Meme contrat que les icones : la lecture est synchrone (cache) et un abonne
// est prevenu quand la reponse arrive, ce qui redessine la page sans recharger
// la charge utile. Le lancement est fait au premier rendu, sous verrou
// `kbProjInflight`, donc jamais deux fois pour la meme liste de threads.
const kbProjCache = {}
const kbProjInflight = {}
let kbProjListener = null
const kbBumpProj = () => { if (kbProjListener !== null) { try { kbProjListener() } catch (e) { /* abonne parti */ } } }
const kbUseProjRev = () => {
  const pair = React.useState(0)
  const bump = pair[1]
  React.useEffect(() => {
    kbProjListener = () => bump((n) => n + 1)
    return () => { if (kbProjListener !== null) kbProjListener = null }
  }, [])
  return pair[0]
}
// ── Connexions Composio reelles : cache module, une requete par jeu d'outils ──
// La route vit dans le plugin `kybernos-composio` (seul proprietaire de la cle) :
// le navigateur ne voit jamais le secret. La lecture est synchrone (cache) et un
// abonne est prevenu quand la reponse arrive.
const kbConnCache = {}
const kbConnBusy = {}
let kbConnListener = null
const kbBumpConn = () => { if (kbConnListener !== null) { try { kbConnListener() } catch (e) { /* abonne parti */ } } }
const kbUseConnRev = () => {
  const pair = React.useState(0)
  const bump = pair[1]
  React.useEffect(() => {
    kbConnListener = () => bump((n) => n + 1)
    return () => { if (kbConnListener !== null) kbConnListener = null }
  }, [])
  return pair[0]
}
const kbComposioConnections = (slugs) => {
  const list = Array.isArray(slugs) ? slugs.filter((x) => typeof x === 'string' && x.length > 0).slice(0, 40) : []
  const key = list.slice().sort().join(',')
  if (kbConnCache[key] !== undefined) return kbConnCache[key]
  if (kbConnBusy[key] !== true && kbRemoteOk === true) {
    kbConnBusy[key] = true
    // Aucun secret ici : la route du plugin Composio resout la cle cote host.
    fetch(kbApiBase() + '/composio/connections?toolkits=' + encodeURIComponent(list.join(',')))
      .then((r) => (r.ok === true ? r.json() : null))
      .then((body) => {
        kbConnCache[key] = (body !== null && body !== undefined && body.ok === true)
          ? body
          : { ok: false, missing: true, configured: false, connections: [] }
        kbBumpConn()
      })
      .catch(() => { kbConnCache[key] = { ok: false, offline: true, configured: false, connections: [] }; kbBumpConn() })
  }
  return null
}
// Activer / desactiver une connexion deja etablie, depuis la page projet : par la
// route d'hote du plugin Composio (`/composio/accounts`), qui seule porte la cle,
// et la meme route de lecture pour le rafraichissement.
const kbConnForget = () => {
  for (const k of Object.keys(kbConnCache)) delete kbConnCache[k]
  // The « busy » flags go too: left set, the re-read never started and the list stayed on « Reading… » until the page was reloaded.
  for (const k of Object.keys(kbConnBusy)) delete kbConnBusy[k]
  kbBumpConn()
}
// Ce que le COMPTE a connecte, vu depuis la page projet. Le MCP exige des noms
// (mesure : « At least one toolkit is required ») : on prend les candidats du
// catalogue local servi par l'hote (100 apps) et on interroge par lots de 40,
// plafond de la route. Seuls les toolkits qui PORTENT un compte sont gardes.
const kbConnScan = () => {
  const cle = '__scan__'
  if (kbConnCache[cle] !== undefined) return kbConnCache[cle]
  if (kbConnBusy[cle] !== true && kbRemoteOk === true) {
    kbConnBusy[cle] = true
    fetch(kbApiBase() + '/composio/catalog')
      .then((r) => (r.ok === true ? r.json() : null))
      .then((cat) => {
        const apps = Array.isArray(cat) === true ? cat : ((cat !== null && cat !== undefined && Array.isArray(cat.apps) === true) ? cat.apps : [])
        const slugs = []
        const vus = {}
        for (const a of apps) {
          const s = (a !== null && a !== undefined && typeof a.s === 'string') ? a.s : ((a !== null && a !== undefined && typeof a.slug === 'string') ? a.slug : '')
          if (s.length === 0 || vus[s] === true) continue
          vus[s] = true
          slugs.push(s)
        }
        if (slugs.length === 0) throw new Error(kbe('catalogue unavailable'))
        const lots = []
        for (let i = 0; i < slugs.length; i += 40) lots.push(slugs.slice(i, i + 40))
        return Promise.all(lots.map((lot) => fetch(kbApiBase() + '/composio/connections?toolkits=' + encodeURIComponent(lot.join(',')))
          .then((r) => (r.ok === true ? r.json() : null))
          .catch(() => null)))
      })
      .then((reponses) => {
        const out = []
        let configure = false
        for (const body of reponses) {
          if (body === null || body === undefined) continue
          if (body.configured === true) configure = true
          for (const c of (Array.isArray(body.connections) === true ? body.connections : [])) {
            if (c !== null && c !== undefined && Array.isArray(c.accounts) === true && c.accounts.length > 0) out.push(c)
          }
        }
        kbConnCache[cle] = { ok: true, configured: configure, connections: out, scan: true }
        kbBumpConn()
      })
      .catch(() => { kbConnCache[cle] = { ok: false, offline: true, configured: false, connections: [], scan: true }; kbBumpConn() })
  }
  return null
}
/**
 * Fusion commune au projet et a la fiche d'equipe : ce que les roles DECLARENT
 * (champ tools: du kyber.yml), puis ce que le COMPTE a connecte en plus, sans
 * doublon de toolkit. `actif` faux => aucun appel reseau (onglet ferme).
 */
/** Outils reclames dans un kyber.yml : `tools:` / `connectors:` (listes en ligne). */
const kbYmlTools = (texte) => {
  const out = []
  let role = ''
  for (const ligne of String(texte === null || texte === undefined ? '' : texte).split('\n')) {
    const rid = /^\s*-\s*id:\s*([^\s#]+)/.exec(ligne)
    if (rid !== null) { role = rid[1]; continue }
    const lst = /^(\s*)(?:tools|connectors):\s*\[([^\]]*)\]/.exec(ligne)
    if (lst === null) continue
    for (const brut of lst[2].split(',')) {
      const nom = brut.trim().replace(/^['"]/, '').replace(/['"]$/, '')
      // Sans indentation, le besoin est celui de l'EQUIPE, pas d'un role.
      if (nom.length > 0) out.push({ nom: nom, role: lst[1].length === 0 ? '' : role })
    }
  }
  return out
}

const kbConnMerge = (slugs, actif) => {
  if (actif !== true) return null
  const declaration = kbComposioConnections(slugs)
  const balayage = kbConnScan()
  // Des outils declares : tant que leur etat est en lecture, on l'annonce — le
  // balayage ne doit pas parler a leur place.
  if (declaration === null && slugs.length > 0) return null
  if (declaration === null) return balayage
  if (balayage === null) return declaration
  const vus = {}
  const out = []
  for (const c of (Array.isArray(declaration.connections) === true ? declaration.connections : [])) { vus[c.toolkit] = true; out.push(c) }
  for (const c of (Array.isArray(balayage.connections) === true ? balayage.connections : [])) if (vus[c.toolkit] !== true) out.push(c)
  // Si la route des outils declares a echoue, c'est le balayage qui porte la
  // verite (et ses drapeaux) : on ne garde pas un « route absente » faux.
  const base = (declaration.missing === true || declaration.offline === true) ? balayage : declaration
  return Object.assign({}, base, { connections: out, scan: balayage.scan === true || declaration.scan === true })
}

// What the Skills page knows of each skill (its description, when to use it, where it lives): read once a minute from the Skills plugin,
// keyed by lower-case name. `null` when that plugin is not loaded or does not answer: the sheet then shows what the project page already knew.
let kbSkillCatCache = { at: 0, p: null }
const kbSkillCatalog = () => {
  const now = Date.now()
  if (kbSkillCatCache.p !== null && now - kbSkillCatCache.at < 60000) return kbSkillCatCache.p
  kbSkillCatCache = {
    at: now,
    p: fetch('/kybernos-skills/skills', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j === null || j === undefined || Array.isArray(j.skills) !== true) return null
        const out = {}
        for (const x of j.skills) { const k = String(x.name === undefined || x.name === null ? '' : x.name).toLowerCase(); if (k !== '' && out[k] === undefined) out[k] = x }
        return out
      })
      .catch(() => null),
  }
  return kbSkillCatCache.p
}
// The Skills plugin writes a date as an ISO string; a number of milliseconds is accepted too.
const kbSkillTime = (v) => (typeof v === 'number' ? v : Date.parse(String(v === undefined || v === null ? '' : v)))
// The words for where a skill comes from.
const kbSkillSourceLabel = (src) => {
  const k = String(src === undefined || src === null ? '' : src)
  if (k === 'user-dsh') return kbe('Kybernos skills folder', 'Dossier de compétences de Kybernos')
  if (k === 'user-agents') return kbe('Agents skills folder', 'Dossier de compétences des agents')
  if (k === 'project') return kbe('This project', 'Ce projet')
  return k
}
// The display name of an app: the catalogue's (« Google Calendar »), made from the slug when the catalogue does not know it (« Microsoft Teams »).
const KB_APP_CASE = { hubspot: 'HubSpot', github: 'GitHub', gitlab: 'GitLab', linkedin: 'LinkedIn', youtube: 'YouTube', whatsapp: 'WhatsApp', quickbooks: 'QuickBooks', clickup: 'ClickUp', docusign: 'DocuSign', paypal: 'PayPal' }
const kbPrettySlug = (slug) => KB_APP_CASE[String(slug).toLowerCase()] || String(slug === undefined || slug === null ? '' : slug).replace(/^(google|microsoft|amazon|adobe|zoho)(?=[a-z])/i, '$1 ').split(/[-_.\s]+/).filter((w) => w !== '').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
const kbAppName = (slug) => {
  let n = null
  try { const s = window.__KB_APP_LOGOS__; if (s !== undefined && s !== null && typeof s.name === 'function') n = s.name(slug) } catch (e) { n = null }
  return (typeof n === 'string' && n !== '') ? n : kbPrettySlug(slug)
}
/** Lignes « connexions » communes : une ligne par compte, puis les declares et les choisis seuls. */
const kbConnRowsOf = (connsReal, declaredTools, hit, attached) => {
  const realBySlug = {}
  const connRows = []
  // The connectors the kybers of the page declare they can call are « selected » for it: they come first and say who uses them.
  const usedBy = {}
  for (const d of declaredTools) {
    const who = String(d.kyber === undefined || d.kyber === null ? '' : d.kyber)
    if (usedBy[d.slug] === undefined) usedBy[d.slug] = []
    if (who !== '' && usedBy[d.slug].indexOf(who) < 0) usedBy[d.slug].push(who)
  }
  if (connsReal !== null && Array.isArray(connsReal.connections) === true) {
    for (const c of connsReal.connections) {
      const slug = String(c.toolkit === null || c.toolkit === undefined ? '' : c.toolkit).toLowerCase()
      const accounts = Array.isArray(c.accounts) === true ? c.accounts : []
      realBySlug[slug] = true
      if (accounts.length === 0) {
        if (hit(slug + ' ' + kbAppName(slug))) connRows.push({ key: 'real/' + slug, name: slug, meta: kbe('Composio · no connected account'), state: String(c.status === null || c.status === undefined ? 'unknown' : c.status).toUpperCase(), real: true, slug: slug, account: null })
        continue
      }
      for (const a of accounts) {
        // Which account it is: its address or name (what the host reads from the account), then the name the owner gave it, and only at last
        // Composio's own id, which says nothing.
        const alias = (typeof a.alias === 'string' && a.alias.length > 0) ? a.alias : ''
        const identity = (typeof a.identity === 'string' && a.identity.length > 0) ? a.identity : ''
        const label = identity !== '' ? identity + (alias !== '' && alias !== identity ? ' · ' + alias : '') : (alias !== '' ? alias : String(a.id))
        if (hit(slug + ' ' + kbAppName(slug) + ' ' + label) === false) continue
        connRows.push({
          key: 'real/' + slug + '/' + String(a.id), name: slug, real: true, slug: slug, account: String(a.id),
          meta: 'Composio · ' + label + (typeof a.accountType === 'string' && a.accountType.length > 0 ? ' · ' + a.accountType : '') + (a.isDefault === true ? kbe(' · default') : ''),
          label: label, isDefault: a.isDefault === true,
          state: String(a.status === null || a.status === undefined ? c.status : a.status).toUpperCase(),
        })
      }
    }
  }
  for (const d of declaredTools) {
    if (realBySlug[d.slug] === true) continue
    if (hit(d.name + ' ' + kbAppName(d.slug) + ' ' + d.kyber) === false) continue
    connRows.push({
      key: 'decl/' + d.key, name: d.name, meta: d.kyber + ' · ' + d.role + kbe(' · declared, not connected'),
      state: connsReal !== null && connsReal.configured === false ? kbe('No key') : kbe('Not connected'),
      real: false, slug: d.slug, account: null,
    })
  }
  // The apps the owner ticked for this project and that the account no longer holds stay listed, so they can be unticked.
  const picked = Array.isArray(attached) === true ? attached.filter((x) => typeof x === 'string' && x !== '') : []
  const pickedSet = {}
  for (const slug of picked) pickedSet[slug] = true
  if (connsReal !== null) {
    for (const slug of picked) {
      if (realBySlug[slug] === true || usedBy[slug] !== undefined) continue
      if (hit(slug + ' ' + kbAppName(slug)) === false) continue
      connRows.push({
        key: 'att/' + slug, name: slug, meta: kbe('Selected for this project · not connected', 'Sélectionné pour ce projet · non connecté'),
        state: connsReal.configured === false ? kbe('No key') : kbe('Not connected'), real: false, slug: slug, account: null,
      })
    }
  }
  const live = (r) => r.state === 'ACTIVE' || r.state === 'READY'
  for (const r of connRows) {
    r.declared = usedBy[r.slug] !== undefined
    r.attached = pickedSet[r.slug] === true
    r.selected = r.declared === true || r.attached === true
    r.usedBy = r.declared === true ? usedBy[r.slug].join(', ') : ''
    r.rank = (r.selected === true ? 0 : 2) + (live(r) === true ? 0 : 1)
  }
  // Selected first, then what is connected, then what needs attention; the order of the account is kept inside each band.
  connRows.sort((a, b) => a.rank - b.rank)
  return { connRows: connRows, realBySlug: realBySlug }
}

// <conn-logo:begin>
/**
 * The tile of a connection row: the app's real logo when kybernos-composio can give it (`window.__KB_APP_LOGOS__`, which holds the
 * embedded SVGs of its catalogue), the two first letters of the app otherwise (bundle absent, catalogue not loaded yet, app without a logo).
 */
// Re-renders its component when the catalogue of kybernos-composio lands (logos and names arrive with it).
const kbUseAppCatalog = () => {
  const [, tick] = React.useState(0)
  React.useEffect(() => {
    let off = null
    try { const s = window.__KB_APP_LOGOS__; if (s !== undefined && s !== null && typeof s.subscribe === 'function') off = s.subscribe(() => tick((n) => n + 1)) } catch (e) { off = null }
    return () => { if (typeof off === 'function') { try { off() } catch (e) { /* already gone */ } } }
  }, [])
}
const KbConnName = (props) => {
  kbUseAppCatalog()
  return h('span', { className: 'kb8-name', 'data-kb': 'conn-name', 'data-slug': String(props.slug === null || props.slug === undefined ? '' : props.slug).toLowerCase() }, kbAppName(props.slug))
}
const KbConnTile = (props) => {
  const slug = String(props.slug === null || props.slug === undefined ? '' : props.slug).toLowerCase()
  const name = String(props.name === null || props.name === undefined ? '' : props.name)
  kbUseAppCatalog()
  let svg = null
  try { const s = window.__KB_APP_LOGOS__; if (slug !== '' && s !== undefined && s !== null && typeof s.svg === 'function') svg = s.svg(slug) } catch (e) { svg = null }
  if (typeof svg === 'string' && svg !== '') {
    return h('span', { className: 'kb8-tile kbcn-logo', 'data-kb': 'conn-logo', 'data-slug': slug, role: 'img', 'aria-label': name, dangerouslySetInnerHTML: { __html: svg } })
  }
  return h('span', { className: 'kb8-tile', 'data-kb': 'conn-initials', style: { background: 'var(--dsw-alias-bg-layer-2)' } }, h('span', { className: 'kb8-parent' }, name.slice(0, 2).toUpperCase()))
}
// <conn-logo:end>

/**
 * Action commune : le PREMIER clic arme seulement (aucun appel, aucune cle
 * requise) ; le second execute — retrait d'un compte, ou lien d'autorisation.
 */
const kbConnActionOf = async (c, arm, setArm, setAction) => {
  if (c === null || typeof c.slug !== 'string' || c.slug.length === 0) return
  const desactiver = (c.real === true && c.account !== null && c.account !== undefined && c.account !== '')
  if (desactiver === true && arm !== c.key) { setArm(c.key); setAction(null); return }
  setArm(null)
  setAction({ key: c.key, etat: 'busy', message: kbt('kbui.conn.doing'), lien: null })
  try {
    const body = desactiver === true ? { action: 'remove', toolkit: c.slug, accountId: c.account } : { action: 'add', toolkit: c.slug }
    const res = await fetch(kbApiBase() + '/composio/accounts', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const j = await res.json().catch(() => null)
    if (res.ok !== true || j === null || j.ok !== true) {
      const code = (j !== null && j !== undefined && j.code !== undefined) ? String(j.code) : 'HTTP ' + res.status
      setAction({ key: c.key, etat: 'err', message: (res.status === 404 && j === null) ? kbt('kbui.conn.hostold') : (code === 'no-credential' ? kbt('kbui.conn.nokey') : kbt('kbui.conn.err') + code), lien: null })
      return
    }
    // L'hote ne rend qu'une adresse http(s) ; elle s'ouvre dans un nouvel onglet.
    const lien = (desactiver === true || typeof j.redirectUrl !== 'string') ? null : j.redirectUrl
    if (lien !== null) { try { window.open(lien, '_blank', 'noopener') } catch (e) { /* ouverture refusee : le lien reste affiche */ } }
    kbConnForget()
    setAction({ key: c.key, etat: 'ok', message: desactiver === true ? kbt('kbui.conn.okoff') : kbt('kbui.conn.okon'), lien: lien })
  } catch (e) {
    setAction({ key: c.key, etat: 'err', message: kbt('kbui.conn.err') + String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e), lien: null })
  }
}


const kbProjectDataEmpty = { active: {}, goals: [], docs: [], warnings: [] }
const kbProjectData = (key, sids) => {
  if (key === '') return kbProjectDataEmpty
  if (kbProjCache[key] !== undefined) return kbProjCache[key]
  if (kbProjInflight[key] !== true && kbRemoteOk === true) {
    kbProjInflight[key] = true
    host.call('kybers/project-data', { sessionIds: sids }).then((res) => {
      kbProjCache[key] = (res !== null && res !== undefined && res.ok === true) ? res : kbProjectDataEmpty
      kbBumpProj()
    }).catch(() => { kbProjCache[key] = kbProjectDataEmpty; kbBumpProj() })
  }
  // Pas encore de reponse : l'appelant montre un etat « lecture » explicite.
  return null
}
// The answer for a project is kept for the whole page visit; a goal is set or changes in a chat meanwhile. Asking again (the page keeps showing the
// old answer until the new one lands) is what the Goals tab does when it opens.
const kbProjRefresh = (key, sids) => {
  if (key === '' || kbRemoteOk !== true || kbProjInflight['r:' + key] === true) return
  kbProjInflight['r:' + key] = true
  host.call('kybers/project-data', { sessionIds: sids }).then((res) => {
    if (res !== null && res !== undefined && res.ok === true) { kbProjCache[key] = res; kbBumpProj() }
  }).catch(() => { /* the answer already shown stays */ }).then(() => { kbProjInflight['r:' + key] = false })
}
const kbArtRawUrl = (path) => {
      try { return kbApiBase() + '/art-raw?path=' + encodeURIComponent(String(path || '')) } catch (e) { return '' }
    }
    const kbAvatarUrl = (rootId, file) => {
  try { return kbApiBase() + '/avatar?rootId=' + encodeURIComponent(rootId) + '&kyberId=' + encodeURIComponent(file) } catch (e) { return '' }
}
// Does this team carry an avatar? The host's listing says so (`ui.avatar`, a path of the avatar store): the pages only ask for the image of a team that has
// one, instead of getting a 404 for each of the others (C-02). The route keeps its 404 for a direct call.
const kbHasAvatar = (ui) => ui !== null && ui !== undefined && typeof ui === 'object' && typeof ui.avatar === 'string' && ui.avatar.indexOf('.kyber-avatars/') === 0
// Visages d'équipe : `members` du sidecar `.kyber-ui.json` (un avatar par rôle)
// et l'URL de lecture d'un visage de membre. Lecture prudente : on ne garde que
// les chemins relatifs du magasin d'avatars, jamais un chemin fabriqué.
const kbMembersOf = (v) => {
  const out = {}
  if (v === null || v === undefined || typeof v !== 'object') return out
  for (const k of Object.keys(v)) {
    const e = v[k]
    if (e === null || e === undefined || typeof e !== 'object') continue
    const rel = typeof e.avatar === 'string' ? e.avatar : null
    if (rel === null || rel.indexOf('.kyber-avatars/') !== 0 || rel.indexOf('..') >= 0) continue
    out[k] = { avatar: rel, avatarAt: typeof e.avatarAt === 'string' ? e.avatarAt : null }
  }
  return out
}
// La planche mémorisée par le host : ce qui a été généré, avec quelles phrases
// et quel modèle. Sert la ligne « persona » des cartes de rôle — rien de plus.
const kbSheetOf = (v) => {
  if (v === null || v === undefined || typeof v !== 'object') return null
  const rel = typeof v.rel === 'string' ? v.rel : null
  const people = []
  if (Array.isArray(v.people) === true) {
    for (const x of v.people) {
      if (x === null || x === undefined || typeof x !== 'object') continue
      const id = typeof x.id === 'string' ? x.id : null
      if (id === null) continue
      people.push({ id: id, look: typeof x.look === 'string' ? x.look : null })
    }
  }
  return {
    rel: (rel !== null && rel.indexOf('.kyber-avatars/') === 0 && rel.indexOf('..') < 0) ? rel : null,
    at: typeof v.at === 'string' ? v.at : null,
    size: typeof v.size === 'string' ? v.size : null,
    model: typeof v.model === 'string' ? v.model : null,
    separator: typeof v.separator === 'number' ? v.separator : null,
    people: people,
  }
}
const kbMemberAvatarUrl = (rootId, kyberId, memberId, version) => {
  try {
    return kbApiBase() + '/member-avatar?rootId=' + encodeURIComponent(rootId) + '&kyberId=' + encodeURIComponent(kyberId) + '&memberId=' + encodeURIComponent(memberId) + (version ? '&v=' + encodeURIComponent(String(version)) : '')
  } catch (e) { return '' }
}
// Description physique par défaut d'un rôle : un POINT DE DÉPART, corrigeable
// dans le panneau avant de générer. Volontairement grossière — le modèle image
// suit mieux une phrase courte qu'une biographie.
const kbLookDeRole = (id, rang) => {
  const k = String(id || '').toLowerCase()
  const n = Number(rang) || 0
  if (/design|ux|ui|maquette|mockup|graphi/.test(k)) return 'a woman designer in her early 30s, creative, hair tied up'
  if (/test|qa|recette|verif/.test(k)) return 'a woman tester in her late 20s, casual sweater'
  if (/business|analyst|analyse|cadr|product|backlog/.test(k)) return 'a man business analyst in his 40s, glasses, shirt'
  if (/manager|orchestr|lead|chief|chef|dirige|pilot|coach/.test(k)) return 'a man manager around 50, grey hair, navy blazer'
  if (/dev|implement|ing[ée]nieur|backend|frontend|fullstack|devops|sre|data|code/.test(k)) return 'a man developer in his 30s, casual shirt'
  if (/scout|cartograph|veille|recherche|research|doc/.test(k)) return 'a man analyst in his 30s, glasses, polo shirt'
  if (/secu|audit|check|controle|contrôle|revue/.test(k)) return 'a man reviewer in his 40s, short beard, dark sweater'
  return (n % 2 === 0 ? 'a man' : 'a woman') + ' in their ' + (30 + (n % 4) * 6) + 's, business casual'
}
// `styles` is injected by the dynamic cordis_define runner, not by the static
// __ModuleLoader__ factory. Re-create the same contract locally: insert(css)
// returns a disposer, matching DynamicCordisStyles.
const styles = (() => {
  const tags = new Set()
  return {
    insert(css) {
      if (typeof css !== 'string') throw new Error('styles.insert(css) needs a CSS string')
      const tag = document.createElement('style')
      tag.dataset.plugin = '@local/kybernos'
      tag.textContent = css
      document.head.append(tag)
      tags.add(tag)
      return () => { tags.delete(tag); tag.remove() }
    },
    get count() { return tags.size },
    dispose() { for (const tag of tags) tag.remove(); tags.clear() },
  }
})()
const str = (v) => (typeof v === 'string' ? v : null)

let parseJson = null
try {
  if (typeof JSON !== 'undefined' && JSON !== null && typeof JSON.parse === 'function') parseJson = JSON.parse
} catch (e) { parseJson = null }

// ── minimal YAML readers (only the fields this view needs)
// KB-KYBER-YAML-BEGIN (the readers below are tested from this marker to KB-KYBER-YAML-END: kybernos-cloud/test-marketplace-kyber.mjs)
// The escapes YAML knows inside a double-quoted scalar. One it does not know is left as written.
const YAML_ESCAPES = { 0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0', L: '\u{2028}', P: '\u{2029}' }
const unescapeYaml = (s) => s.replace(/\\(?:([0abtnvfre\t "\/\\N_LP])|x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8}))/g, (all, one, x, u, big) => {
  if (one !== undefined) return YAML_ESCAPES[one]
  const code = parseInt(x !== undefined ? x : (u !== undefined ? u : big), 16)
  return code <= 0x10ffff ? String.fromCodePoint(code) : all
})
// The value of a scalar the way a YAML parser reads it: a double-quoted one has its escapes decoded (so what the
// marketplace writes, and what the skills and roles writers write, comes back exactly), a single-quoted one has its
// doubled quotes folded, anything else is the text as it is.
const unquote = (v) => {
  const t = String(v).trim()
  if (t.length > 1) {
    const a = t.charAt(0)
    const b = t.charAt(t.length - 1)
    if (a === '"' && b === '"') return unescapeYaml(t.slice(1, -1))
    if (a === "'" && b === "'") return t.slice(1, -1).replace(/''/g, "'")
  }
  return t
}
// The items of a flow list (`[a, "b, c", 'd']`): the text between the commas that are not inside quotes. A quote opens
// a quoted item only at the start of the item (`it's` stays a plain item).
const splitFlow = (inner) => {
  const out = []
  let cur = ''
  let quote = ''
  for (let i = 0; i < inner.length; i += 1) {
    const c = inner.charAt(i)
    cur += c
    if (quote === '"') {
      if (c === '\\' && i + 1 < inner.length) { i += 1; cur += inner.charAt(i) } else if (c === '"') quote = ''
    } else if (quote === "'") {
      if (c === "'") { if (inner.charAt(i + 1) === "'") { i += 1; cur += "'" } else quote = '' }
    } else if (c === ',') {
      out.push(cur.slice(0, -1))
      cur = ''
    } else if ((c === '"' || c === "'") && cur.slice(0, -1).trim() === '') quote = c
  }
  out.push(cur)
  return out
}
const inlineMap = (v) => {
  const t = String(v).trim()
  const out = {}
  if (t.charAt(0) !== '{' || t.charAt(t.length - 1) !== '}') return out
  for (const part of t.slice(1, -1).split(',')) {
    const i = part.indexOf(':')
    if (i < 0) continue
    const k = part.slice(0, i).trim()
    if (k.length === 0) continue
    out[k] = unquote(part.slice(i + 1))
  }
  return out
}
const inlineList = (v) => {
  const t = String(v).trim()
  if (t.charAt(0) === '[' && t.charAt(t.length - 1) === ']') {
    return splitFlow(t.slice(1, -1)).map(unquote).filter((s) => s.length > 0)
  }
  return t.length > 0 ? [unquote(t)] : []
}
const KEY_RE = /^([A-Za-z_][A-Za-z0-9_.-]*):(.*)$/
const parseKyber = (text) => {
  const doc = {
    id: null, specVersion: null, topology: null, elucidation: null, maxDepth: null,
    mission: '', budget: null, stages: [], roles: [], skills: [],
  }
  let section = null
  let cur = null
  let blockIndent = -1
  let capture = null
  let captureApply = null
  const flush = () => {
    if (capture !== null && captureApply !== null) {
      const text = capture.join(' ').slice(0, 600)
      if (text.length > 0) captureApply(text)
    }
    capture = null
    captureApply = null
    blockIndent = -1
  }
  const readBudget = (body) => {
    if (doc.budget === null) doc.budget = { total: null, currency: null, usdEur: null, deadline: null }
    const m = KEY_RE.exec(body)
    if (m === null) return
    const k = m[1]
    const v = unquote(m[2])
    if (k === 'total') doc.budget.total = Number(v)
    else if (k === 'currency') doc.budget.currency = v
    else if (k === 'usdEur') doc.budget.usdEur = Number(v)
    else if (k === 'deadline') doc.budget.deadline = v
  }
  const readStage = (stage, body) => {
    const m = KEY_RE.exec(body)
    if (m === null) return
    const k = m[1]
    const v = m[2].trim()
    if (k === 'id') stage.id = unquote(v)
    else if (k === 'roles') stage.roles = inlineList(v)
    else if (k === 'mode') stage.mode = unquote(v)
    else if (k === 'inputs') stage.inputs = inlineList(v)
    else if (k === 'cap') stage.cap = Number(unquote(v))
    else if (k === 'gate') stage.gate = unquote(v) === 'true'
    else if (k === 'adversarial') stage.adversarial = unquote(v) === 'true'
  }
  const readRole = (role, body) => {
    const m = KEY_RE.exec(body)
    if (m === null) return
    const k = m[1]
    const v = m[2].trim()
    if (k === 'id') role.id = unquote(v)
    else if (k === 'role' || k === 'kind') role.kind = unquote(v)
    else if (k === 'needs') role.needs = inlineMap(v)
    else if (k === 'provider') role.provider = unquote(v)
    else if (k === 'model') role.model = unquote(v)
    else if (k === 'reasoningEffort' || k === 'fallbackReasoningEffort') role[k] = unquote(v)
    else if (k === 'tools' || k === 'connectors') role.tools = inlineList(v)
    else if (k === 'prompt') role.prompt = unquote(v)
  }

  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '')
    if (line.trim().length === 0) continue
    const indent = line.length - line.replace(/^\s+/, '').length
    const body = line.trim()
    if (blockIndent >= 0) {
      if (indent > blockIndent) {
        if (capture !== null) capture.push(body)
        continue
      }
      flush()
    }
    if (body.charAt(0) === '#') continue

    if (indent === 0) {
      cur = null
      section = null
      const m = KEY_RE.exec(body)
      if (m === null) continue
      const k = m[1]
      const v = m[2].trim()
      if (k === 'roles' || k === 'stages' || k === 'budget' || k === 'skills') { section = k; continue }
      if (v.charAt(0) === '>' || v.charAt(0) === '|') {
        blockIndent = indent
        capture = []
        captureApply = k === 'mission' ? (t) => { doc.mission = t } : null
        continue
      }
      if (k === 'id') doc.id = unquote(v)
      else if (k === 'specVersion') doc.specVersion = unquote(v)
      else if (k === 'topology') doc.topology = unquote(v)
      else if (k === 'elucidation') doc.elucidation = unquote(v)
      else if (k === 'maxDepth') doc.maxDepth = Number(unquote(v))
      else if (k === 'mission') doc.mission = unquote(v)
      continue
    }

    if (section === 'budget') {
      if (indent === 2) readBudget(body)
      continue
    }
    if (section === 'skills') {
      const name = unquote(body.replace(/^-\s*/, '').trim())
      if (name.length > 0 && doc.skills.indexOf(name) < 0) doc.skills.push(name)
      continue
    }
    if (section === 'stages') {
      if (indent === 2 && body.charAt(0) === '-') {
        cur = { id: null, roles: [], mode: null, inputs: [], cap: null, gate: false, adversarial: false }
        doc.stages.push(cur)
        const rest = body.replace(/^-\s*/, '')
        if (rest.length > 0) readStage(cur, rest)
        continue
      }
      if (indent === 4 && cur !== null) readStage(cur, body)
      continue
    }
    if (section === 'roles') {
      if (indent === 2 && body.charAt(0) === '-') {
        cur = { id: null, kind: null, needs: {}, provider: null, model: null, tools: [], prompt: null }
        doc.roles.push(cur)
        const rest = body.replace(/^-\s*/, '')
        if (rest.length > 0) readRole(cur, rest)
        continue
      }
      if (indent === 4 && cur !== null) {
        const m = KEY_RE.exec(body)
        if (m !== null) {
          const v = m[2].trim()
          if (v.charAt(0) === '>' || v.charAt(0) === '|') {
            blockIndent = indent
            capture = []
            captureApply = (t) => { cur.prompt = t }
            continue
          }
        }
        readRole(cur, body)
      }
      continue
    }
  }
  flush()
  if (doc.budget !== null && (doc.budget.total === null || Number.isNaN(doc.budget.total))) doc.budget = null
  return doc
}
// KB-KYBER-YAML-END
const buildRole = (role, catalog, probe) => {
  const needs = role.needs !== null && typeof role.needs === 'object' ? role.needs : {}
  const provider = role.provider
  const model = role.model
  const key = String(provider === null ? '' : provider) + '|' + String(model === null ? '' : model)
  const providerKnown = provider !== null && Object.prototype.hasOwnProperty.call(catalog.providers, provider)
  const declaredList = providerKnown ? catalog.providers[provider] : null
  let catModel = null
  if (Array.isArray(declaredList)) {
    for (const m of declaredList) {
      if (m.id === model) { catModel = m; break }
    }
  }
  let probeEntry = null
  if (probe !== null && Object.prototype.hasOwnProperty.call(probe.results, key)) probeEntry = probe.results[key]
  let status = 'absent'
  if (probeEntry !== null) status = probeEntry.ok === true ? 'ok' : 'fail'
  else if (catModel !== null) status = 'declared'
  const needsOut = {}
  if (typeof needs.modality === 'string') needsOut.modality = needs.modality
  if (typeof needs.tier === 'string') needsOut.tier = needs.tier
  if (typeof needs.context === 'string') needsOut.context = needs.context
  return {
    id: role.id === null ? kbt('ui.noid') : role.id,
    kind: role.kind,
    provider,
    model,
    key,
    needs: needsOut,
    status,
    probeOk: probeEntry === null ? null : probeEntry.ok === true,
    probeAttempts: probeEntry === null ? null : probeEntry.attempts,
    probeNote: probeEntry === null ? null : probeEntry.note,
    inCatalog: catModel !== null,
    providerKnown,
    image: catModel === null ? null : catModel.image,
    imageRequired: needs.modality === 'image',
    contextWindow: catModel === null ? null : catModel.contextWindow,
    declared: provider !== null && model !== null,
    tools: Array.isArray(role.tools) === true ? role.tools.slice(0, 12) : [],
    prompt: typeof role.prompt === 'string' && role.prompt.length > 0 ? role.prompt.slice(0, 600) : null,
  }
}
const buildKyber = (doc, dirName, filePath, catalog, probe) => {
  const stages = doc.stages.map((s) => ({
    id: s.id === null ? kbt('ui.noid') : s.id,
    mode: s.mode,
    roles: s.roles,
    inputs: s.inputs,
    cap: typeof s.cap === 'number' && !Number.isNaN(s.cap) ? s.cap : null,
    gate: s.gate === true,
    adversarial: s.adversarial === true,
  }))
  const stageIndex = {}
  for (const stage of stages) {
    for (const rid of stage.roles) {
      if (!Object.prototype.hasOwnProperty.call(stageIndex, rid)) stageIndex[rid] = []
      stageIndex[rid].push(stage.id)
    }
  }
  const roles = doc.roles.map((r) => {
    const built = buildRole(r, catalog, probe)
    built.stages = Object.prototype.hasOwnProperty.call(stageIndex, built.id) ? stageIndex[built.id] : []
    return built
  })
  const cited = {}
  for (const stage of stages) {
    for (const rid of stage.roles) cited[rid] = true
  }
  const stageRolesMissing = []
  for (const rid of Object.keys(cited)) {
    let found = false
    for (const r of roles) {
      if (r.id === rid) { found = true; break }
    }
    if (!found) stageRolesMissing.push(rid)
  }
  return {
    id: doc.id === null ? dirName : doc.id,
    folder: dirName,
    file: filePath,
    specVersion: doc.specVersion,
    topology: doc.topology,
    elucidation: doc.elucidation,
    maxDepth: typeof doc.maxDepth === 'number' && !Number.isNaN(doc.maxDepth) ? doc.maxDepth : null,
    mission: doc.mission,
    budget: doc.budget,
    stages,
    roles,
    stageRolesMissing,
    skillsDeclared: Array.isArray(doc.skills) === true ? doc.skills.slice(0, 24) : [],
  }
}

// ── data layer persistant : remplace les RPC du half dynamique
const joinPath = (a, b) => (String(a).replace(/\/+$/, '') + '/' + String(b).replace(/^\/+/, ''))
const errText = (e) => {
  const t = (e !== null && e !== undefined && typeof e.message === 'string') ? e.message : String(e)
  return t.length > 160 ? t.slice(0, 160) : t
}
let kbCtx = null
let kbSid = null
const kbHostFacts = () => {
  try {
    const rem = (kbCtx !== null && kbCtx !== undefined) ? kbCtx.remote : null
    if (rem === null || rem === undefined) return null
    const facts = (rem.hostFacts !== null && rem.hostFacts !== undefined) ? rem.hostFacts : rem.$host
    return (facts !== null && facts !== undefined) ? facts : null
  } catch (e) { return null }
}
const kbHome = () => {
  const f = kbHostFacts()
  return (f !== null && typeof f.home === 'string' && f.home.length > 0) ? f.home : null
}
const kbScope = (sid) => (typeof sid === 'string' && sid.length > 0) ? sid : kbSid
// DSH 0.4 moved the timer to the standard service namespace.
const kbRcContracts = /^v?0\.4\.0(?:-rc\.|\+|$)/.test(globalThis.window?.__DSH_BOOT__?.release?.version || '')
const kbTimerKey = kbRcContracts ? 'std:timer' : 'timer'
const kbLocation = path => kbRcContracts ? { path } : path
const kbWf = () => ((kbCtx !== null && kbCtx !== undefined && kbCtx.remote !== null && kbCtx.remote !== undefined && kbCtx.remote.workspaceFiles !== null && kbCtx.remote.workspaceFiles !== undefined) ? kbCtx.remote.workspaceFiles : null)

const kbReadText = async (wf, path, limit) => {
  const res = await wf.read(kbScope(kbSid), kbLocation(path), { offset: 1, limit: limit === undefined ? 4000 : limit })
  if (res === null || res === undefined) return ''
  if (typeof res.text === 'string') return res.text
  if (res.value !== null && res.value !== undefined && typeof res.value.text === 'string') return res.value.text
  return ''
}

const kbListDir = async (wf, dir) => {
  const scope = kbScope(kbSid)
  let res = null
  try { res = await wf.list(scope, kbLocation(dir)) } catch (e) { return null }
  if (res === null || res === undefined || res.ok === false) return null
  const val = (res.value !== null && res.value !== undefined) ? res.value : res
  return Array.isArray(val.entries) === true ? val.entries : []
}

// Découverte des kybers sans `list` (confiné au workspace) : on lit le README
// de la racine, qui table chaque kyber installé, puis `.active/<sessionId>`
// pour ceux que la racine a réellement utilisés. `read` autorise les chemins
// hors workspace, `list` non.
const KB_KNOWN_KYBERS = ['default', 'dev-team', 'audit', 'veille', 'socratic']
const kbDiscoverNames = async (wf, rootPath, sid, activeOut) => {
  const names = {}
  const md = await kbReadText(wf, joinPath(rootPath, 'README.md'), 12000)
  if (md !== '') {
    const re = /^\|\s*\*\*`([a-z0-9][a-z0-9-]{1,40})`\*\*/gm
    let m = re.exec(md)
    while (m !== null) { names[m[1]] = true; m = re.exec(md) }
  }
  for (const known of KB_KNOWN_KYBERS) names[known] = true
  if (typeof sid === 'string' && sid.length > 0) {
    const uuid = (/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(sid) || [])[1]
    // Deux conventions de nommage coexistent dans `.active/` : le sessionId
    // complet (recente) et l'uuid seul (historique). On les essaie dans cet
    // ordre, sinon une session liee a une equipe pouvait passer pour vide.
    const activeNames = [sid]
    if (typeof uuid === 'string') {
      if (activeNames.indexOf('session-' + uuid) < 0) activeNames.push('session-' + uuid)
      if (activeNames.indexOf(uuid) < 0) activeNames.push(uuid)
    }
    {
      // format v2 {kybers:[{id,scope,since}],ts} ; le legacy {kyber,ts} reste
      // TOUJOURS accepté et équivaut à une liste d'un élément. Les deux peuvent
      // cohabiter (on n'oublie alors aucun id). `activeOut` (optionnel) reçoit la
      // liste typée pour la vue Crew.
      let raw = ''
      for (const nm of activeNames) {
        if (raw !== '') break
        try { raw = await kbReadText(wf, joinPath(rootPath, '.active/' + nm), 400) } catch (e) { raw = '' }
      }
      let o = null
      try { o = JSON.parse(raw) } catch (e) { o = null }
      if (o !== null && typeof o === 'object' && Array.isArray(o) === false) {
        const entries = []
        if (Array.isArray(o.kybers) === true) {
          for (const e of o.kybers) { if (e !== null && typeof e === 'object') entries.push({ id: e.id, scope: e.scope, since: e.since }) }
        }
        if (o.kyber !== undefined && o.kyber !== null) entries.push({ id: o.kyber, scope: o.scope, since: o.since })
        for (const e of entries) {
          const id = (typeof e.id === 'string') ? e.id.trim().toLowerCase() : ''
          if (id === '') continue
          names[id] = true
          if (activeOut !== null && activeOut !== undefined && Array.isArray(activeOut) === true) {
            activeOut.push({
              id: id,
              scope: (typeof e.scope === 'string' && e.scope.trim() !== '') ? e.scope.trim() : null,
              since: (typeof e.since === 'string' && e.since.trim() !== '') ? e.since.trim() : null,
            })
          }
        }
      }
    }
  }
  return Object.keys(names).sort()
}

// ── Workflow : le traducteur kyber.yml → phrases françaises + graphe
// The workflow translator lives here only (its standalone copy technique/workflow-traducteur.mjs was never loaded by anything and is gone).
const kbWfTraducteur = (() => {
/**
 * workflow-traducteur.mjs — le traducteur bidirectionnel des workflows kyber.
 *
 * Sens 1 (technique → clair) : DÉTERMINISTE. Les 5 formes sont finies, les
 * phrases sont calculées depuis la déclaration — jamais devinées, jamais un
 * LLM. C'est ce texte que l'utilisateur relit : il doit être exact.
 *
 * Sens 2 (clair → technique) n'est PAS ici : il vit dans l'onglet (un appel
 * LLM propose un kyber.yml), mais sa proposition est toujours re-passée par
 * `traduire()` de ce module et montrée côte à côte avant tout « Appliquer ».
 *
 * Format lu : le sous-ensemble `kyber.yml` du schéma kyber-topology —
 *   topology: pool | pipeline | adversarial | mapreduce | loop
 *   stages:
 *     - { id, roles: [...], inputs: [...], mode: once|forEach|untilConverged,
 *         maxRounds: N, adversarial: true }
 * Pur (aucune API Node ni DOM) : tourne en Node pour les tests et tel quel
 * dans la page pour l'onglet Workflow. Ne jamais importer ici.
 */

const FORMES = ['pool', 'pipeline', 'adversarial', 'mapreduce', 'loop']
const MODES = ['once', 'forEach', 'untilConverged']

/* ── Lecture du sous-ensemble YAML
   Tolérant : items en style bloc (`- id: x` + lignes indentées) ET en style
   débit (`- { id: x, roles: [a, b] }`). Commentaires et lignes vides ignorés.
   Rend { topology, stages: [{id, roles, inputs, mode, maxRounds, adversarial}] }. */
function lireKyberYml(texte) {
  const lignes = String(texte).split('\n').map((l) => {
    const i = l.indexOf('#')
    return i >= 0 ? l.slice(0, i) : l
  })
  const racine = { stages: [], roles: [] }
  let section = null // 'stages' | 'roles' | autre | null
  let courant = null
  for (const brut of lignes) {
    const ligne = brut.replace(/\s+$/, '')
    const t = ligne.trim()
    if (t === '') continue
    if (!ligne.startsWith(' ') && !ligne.startsWith('-')) {
      // Clé de racine : les fichiers réels portent id, mission (multi-ligne),
      // memory, skills… — seul topology nous intéresse au premier chef.
      const m = t.match(/^([A-Za-z-]+)\s*:\s*(.*)$/)
      if (!m) { section = null; courant = null; continue }
      if (m[1] === 'topology') racine.topology = m[2].trim()
      section = m[2].trim() === '' ? m[1] : null
      courant = null
      continue
    }
    if (section === 'stages' && t.startsWith('- ')) {
      const suite = t.slice(2).trim()
      const nouvelle = suite.startsWith('{') || /^id\s*:/.test(suite)
      if (nouvelle === true) {
        courant = { roles: [], inputs: [], mode: 'once' }
        racine.stages.push(courant)
        if (suite.startsWith('{')) {
          Object.assign(courant, lireDebit(suite))
          courant = null
        } else {
          const m2 = suite.match(/^id\s*:\s*(.*)$/)
          if (m2) affecter(courant, 'id', m2[1])
        }
      }
      // sinon : item d'une liste imbriquée (definitionOfDone…) — ignoré
      continue
    }
    if (section === 'stages' && courant !== null) {
      const m3 = t.match(/^([A-Za-z-]+)\s*:\s*(.*)$/)
      if (m3) affecter(courant, m3[1], m3[2])
      continue
    }
    if (section === 'roles' && t.startsWith('- ')) {
      // Les rôles réels sont des objets (id, kind, needs, prompt) : on ne
      // collecte que leurs identifiants, pour la validation d'existence.
      const m4 = t.slice(2).trim().match(/^id\s*:\s*(.+)$/)
      if (m4) racine.roles.push(m4[1].trim())
      continue
    }
    // Tout le reste (corps de mission, prompts, DoD) : ignoré.
  }
  return racine
}

function affecter(stage, cle, val) {
  if (cle === 'id') stage.id = val
  else if (cle === 'roles') stage.roles = lireListe(val)
  else if (cle === 'inputs') stage.inputs = lireListe(val)
  else if (cle === 'mode') stage.mode = val
  else if (cle === 'maxRounds') stage.maxRounds = parseInt(val, 10)
  else if (cle === 'adversarial') stage.adversarial = val === 'true'
  else if (cle === 'when' || cle === 'until' || cle === 'loopBack') { let v = String(val).trim(); try { v = v[0] === '"' ? JSON.parse(v) : v.replace(/^'|'$/g, '') } catch (e) { v = v.replace(/^"|"$/g, '') } if (v !== '') stage[cle] = v }
}

function lireListe(val) {
  if (val === '' || val === undefined || val === null) return []
  const corps = val.replace(/^\[/, '').replace(/\]$/, '').trim()
  if (corps === '') return []
  return corps.split(',').map((x) => x.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
}

function lireDebit(objet) {
  const corps = objet.replace(/^\{/, '').replace(/\}$/, '')
  const horsListes = []
  let profondeur = 0, tampon = ''
  for (const c of corps) {
    if (c === '[') profondeur += 1
    if (c === ']') profondeur -= 1
    if (c === ',' && profondeur === 0) { horsListes.push(tampon); tampon = '' } else tampon += c
  }
  if (tampon.trim() !== '') horsListes.push(tampon)
  const res = {}
  for (const morceau of horsListes) {
    const m = morceau.trim().match(/^([A-Za-z-]+)\s*:\s*(.*)$/)
    if (m) affecter(res, m[1].trim(), m[2].trim())
  }
  return res
}

/* ── Validation : les règles du schéma, rendues en erreurs lisibles */
// A sentence of the translator: the English text and its French twin (« tu »), with {name} slots filled from `vars`. Read when the sentence is
// built, so a language switch shows at once.
const say = (en, fr, vars) => {
  let t = kbe(en, fr)
  if (vars !== undefined) for (const k of Object.keys(vars)) t = t.split('{' + k + '}').join(String(vars[k]))
  return t
}
function valider(topo) {
  const erreurs = [], avertissements = []
  const stages = (topo && topo.stages) || []
  if (!topo || FORMES.indexOf(topo.topology) < 0) {
    erreurs.push(say('unknown shape “{shape}” — expected: {list}', 'forme inconnue « {shape} » — attendu : {list}', { shape: (topo && topo.topology) || '—', list: FORMES.join(', ') }))
  }
  const vus = {}
  for (const st of stages) {
    if (!st.id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(st.id)) erreurs.push(say('stage without a kebab-case id: {id}', 'étape sans identifiant kebab-case : {id}', { id: JSON.stringify(st.id || '') }))
    else if (vus[st.id]) erreurs.push(say('duplicate id: {id}', 'identifiant en double : {id}', { id: st.id }))
    vus[st.id] = true
    if (MODES.indexOf(st.mode) < 0) erreurs.push(say('“{id}”: unknown mode “{mode}”', '« {id} » : mode inconnu « {mode} »', { id: st.id, mode: st.mode }))
    if (st.mode === 'untilConverged' && !(st.maxRounds >= 1)) erreurs.push(say('“{id}”: mode untilConverged needs maxRounds ≥ 1', '« {id} » : le mode untilConverged exige maxRounds ≥ 1', { id: st.id }))
    if (!st.roles || st.roles.length === 0) erreurs.push(say('“{id}”: at least one role is required', '« {id} » : au moins un rôle est requis', { id: st.id }))
    if (topo.roles && topo.roles.length > 0) {
      for (const r of st.roles || []) {
        if (topo.roles.indexOf(r) < 0) erreurs.push(say('“{id}”: role “{role}” is not among the roles of the AI Agent Team', '« {id} » : le rôle « {role} » n’est pas dans les rôles de l’équipe d’agents IA', { id: st.id, role: r }))
      }
    }
    for (const entree of st.inputs || []) {
      if (entree === st.id) erreurs.push(say('“{id}” cannot take itself as input', '« {id} » ne peut pas se prendre lui-même en entrée', { id: st.id }))
      else if (!stages.some((x) => x.id === entree)) erreurs.push(say('“{id}” waits for “{input}”, which does not exist', '« {id} » attend « {input} », qui n’existe pas', { id: st.id, input: entree }))
    }
    if (st.adversarial === true) {
      const cible = (st.inputs || [])[0]
      if (!cible) erreurs.push(say('“{id}” is a refutation: it needs a target stage as input', '« {id} » est une réfutation : il lui faut une étape cible en entrée', { id: st.id }))
      else {
        const iCible = stages.map((x) => x.id).lastIndexOf(cible)
        const iMoins = stages.indexOf(st)
        if (iCible > iMoins) erreurs.push(say('“{id}” refutes “{target}” but comes BEFORE it — a refutation always follows its target', '« {id} » réfute « {target} » mais vient AVANT elle — une réfutation suit toujours sa cible', { id: st.id, target: cible }))
      }
    }
    if (st.mode === 'forEach' && (st.roles || []).length > 1) {
      avertissements.push(say('“{id}”: forEach with {n} roles = {n} agents PER item', '« {id} » : forEach avec {n} rôles = {n} agents PAR élément', { id: st.id, n: st.roles.length }))
    }
  }
  if (topo.topology === 'loop' && !stages.some((x) => x.mode === 'untilConverged')) {
    erreurs.push(say('loop shape: at least one stage in untilConverged mode (with maxRounds)', 'forme loop : au moins une étape en mode untilConverged (avec maxRounds)'))
  }
  return { erreurs, avertissements }
}

/* ── Direction 1: the sentence table — computed, never guessed */
const phraseForme = (forme) => {
  switch (forme) {
    case 'pool': return say('Everyone works on the same need at once, in no imposed order — what comes back is kept.', 'Tous travaillent en même temps sur le même besoin, sans ordre imposé — on garde ce qui revient.')
    case 'pipeline': return say('Each stage hands over to the next: the order is the path.', 'Chaque étape passe le relais à la suivante : l’ordre est le chemin.')
    case 'adversarial': return say('One stage produces, another tries to break it; a last one decides between the two.', 'Une étape produit, une autre cherche à la détruire ; une dernière tranche entre les deux.')
    case 'mapreduce': return say('The work is cut into units, one worker per unit, then everything is merged.', 'On découpe en unités, un travailleur par unité, puis tout est fusionné.')
    case 'loop': return say('It starts over until the check passes — the check decides when to stop, not the producer.', 'On recommence jusqu’à ce que le contrôle valide — c’est lui qui décide de s’arrêter, pas le producteur.')
    default: return ''
  }
}
const phraseMode = (mode, max) => {
  if (mode === 'once') return say('once', 'une fois')
  if (mode === 'forEach') return say('one agent PER item received', 'un agent PAR élément reçu')
  if (mode === 'untilConverged') return say('started over until validated, {max} rounds at most', 'recommencé jusqu’à validation, {max} tours au plus', { max: max })
  return mode
}

function traduire(topo) {
  const lignes = [say('Shape “{shape}”: {sentence}', 'Forme « {shape} » : {sentence}', { shape: topo.topology, sentence: phraseForme(topo.topology) })]
  for (const st of topo.stages || []) {
    let phrase = say('“{id}” — {roles}', '« {id} » — {roles}', { id: st.id, roles: (st.roles || []).join(', ') })
    if ((st.inputs || []).length > 0) phrase += say('; receives: {inputs}', ' ; reçoit : {inputs}', { inputs: st.inputs.join(', ') })
    if (st.adversarial === true && (st.inputs || [])[0]) {
      phrase = say('“{id}” takes what “{input}” produced and tries to break it — never in parallel with it', '« {id} » reçoit ce que « {input} » a produit et cherche à le détruire — jamais en parallèle de lui', { id: st.id, input: st.inputs[0] })
    }
    phrase += ' (' + phraseMode(st.mode, String(st.maxRounds || '?')) + ')'
    lignes.push(phrase)
  }
  return lignes.join('\n')
}

/* Carte d'une seule étape — ce que le clic sur une carte du canvas affiche. */
function traduireEtape(topo, id) {
  const st = (topo.stages || []).find((s) => s.id === id)
  if (!st) return null
  return traduire({ topology: topo.topology, stages: [st], roles: topo.roles })
}

/* ── Cartes et liens du canvas : une carte par étape, un lien par entrée (le canvas commun les place) */
function versGraphe(topo) {
  const stages = topo.stages || []
  const noeuds = stages.map((st) => ({ id: st.id, label: st.id, roles: st.roles || [], mode: st.mode, adversarial: st.adversarial === true, maxRounds: st.maxRounds }))
  const aretes = []
  for (const st of stages) {
    for (const entree of st.inputs || []) aretes.push({ from: entree, to: st.id, adversarial: st.adversarial === true })
  }
  return { noeuds, aretes }
}
  return { lireKyberYml: lireKyberYml, valider: valider, traduire: traduire, traduireEtape: traduireEtape, versGraphe: versGraphe }
})()

// Cartes du graphe de l'onglet Workflow (le canvas commun, KbFlowCanvas) : une étape = une carte avec ses
// rôles et son mode ; une réfutation porte le glyphe et la couleur d'écart.
const KB_WF_MODES = {
  once: { k: 'ai', g: '▶', b: 'once' },
  forEach: { k: 'conn', g: '●', b: 'per item' },
  untilConverged: { k: 'act', g: '↻', b: 'converge' },
}
const KB_WF_ADV = { k: 'trg', g: '⇄' }
const kbWfCards = (graphe) => graphe.noeuds.map((d) => {
  const roles = Array.isArray(d.roles) ? d.roles.join(', ') : ''
  const nt = (KB_WF_MODES[String(d.mode)] !== undefined) ? KB_WF_MODES[String(d.mode)] : KB_WF_MODES.once
  const adv = d.adversarial === true
  const mode = String(d.mode === undefined ? 'once' : d.mode) + ((d.mode === 'untilConverged' && d.maxRounds >= 1) ? ' · ' + String(d.maxRounds) : '')
  const label = adv === true ? kbe('adversarial') : kbe(nt.b)
  return { id: String(d.id), trg: false, kind: adv === true ? KB_WF_ADV.k : nt.k, icon: adv === true ? KB_WF_ADV.g : nt.g, title: String(d.label === undefined ? '?' : d.label), kindLabel: label, sub: roles, chips: [roles !== '' ? roles : mode], st: null, desc: mode, cells: [], tip: roles + (roles !== '' ? ' · ' : '') + mode }
})
