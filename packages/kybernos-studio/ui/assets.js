const libAssetsTextPair = (fr, en) => kt(fr, en)
const libAssetsMediaMime = 'text/x-studio-media'
const libAssetsStarPath = 'M12 3.6l2.7 5.4 5.9.8-4.3 4.2 1 5.9-5.3-2.8-5.3 2.8 1-5.9-4.3-4.2 5.9-.8z'
const libAssetsIcons = {
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  image: 'M4 5h16v14H4zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5-9 9',
  template: 'M4 5h16v14H4zM4 10h16M9 5v5',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  x: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  upload: 'M12 16V3m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
  back: 'M20 12H4m7-7-7 7 7 7',
  spinner: 'M12 3a9 9 0 1 0 9 9'
}
const libAssetsCategories = [
  { id: 'all', fr: 'Tout', en: 'All' },
  { id: 'plans', fr: 'Plans', en: 'Video' },
  { id: 'images', fr: 'Images', en: 'Images' },
  { id: 'audio', fr: 'Audio', en: 'Audio' },
  { id: 'favorites', fr: 'Favoris', en: 'Favorites' }
]

function libAssetsFavorites (project) {
  const raw = project && project.meta && Array.isArray(project.meta.favorites) ? project.meta.favorites : []
  return Array.from(new Set(raw.filter(id => typeof id === 'string' && id.length > 0)))
}

function libAssetsFavoritesKey (project) {
  return JSON.stringify(libAssetsFavorites(project))
}

function libAssetsToggleFavorite (favorites, id) {
  const current = Array.isArray(favorites) ? Array.from(new Set(favorites.filter(value => typeof value === 'string'))) : []
  if (typeof id !== 'string' || id.length === 0) return current
  return current.includes(id) ? current.filter(value => value !== id) : [...current, id]
}

function libAssetsFavoriteCommand (project, favorites) {
  const base = project && project.meta && typeof project.meta === 'object' && !Array.isArray(project.meta) ? project.meta : {}
  const next = Array.isArray(favorites) ? Array.from(new Set(favorites)) : []
  return { type: 'project.meta', id: project ? project.id : undefined, meta: { ...base, favorites: next } }
}

function libAssetsInfo (info, id) {
  const value = info && typeof info === 'object' ? info[id] : null
  return value && typeof value === 'object' ? value : {}
}

function libAssetsTime (seconds) {
  if (seconds === null || seconds === undefined || seconds === '') return ''
  const value = Number(seconds)
  if (!Number.isFinite(value) || value < 0) return ''
  const total = Math.round(value)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const rest = total % 60
  return (hours > 0 ? hours + ':' + String(minutes).padStart(2, '0') : String(minutes)) + ':' + String(rest).padStart(2, '0')
}

function libAssetsDims (entry) {
  const width = Number(entry && entry.width)
  const height = Number(entry && entry.height)
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) return ''
  return Math.round(width) + ' × ' + Math.round(height)
}

function libAssetsPeaks (entry, limit = 34) {
  const raw = entry && Array.isArray(entry.peaks) ? entry.peaks : []
  if (!raw.length) return []
  const count = Math.max(1, Math.min(raw.length, Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 34))
  const step = raw.length / count
  const bars = []
  for (let i = 0; i < count; i++) {
    const value = Number(raw[Math.min(raw.length - 1, Math.floor(i * step))])
    if (!Number.isFinite(value)) { bars.push(0); continue }
    const absolute = Math.abs(value)
    bars.push(Math.max(0, Math.min(1, absolute > 1 ? absolute / 100 : absolute)))
  }
  return bars
}

function libAssetsSearchText (value) {
  return String(value === null || value === undefined ? '' : value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function libAssetsFilter (items, category, query, favorites) {
  const list = Array.isArray(items) ? items.filter(item => item && typeof item === 'object') : []
  const favSet = new Set(Array.isArray(favorites) ? favorites : [])
  const text = libAssetsSearchText(query).trim()
  const kind = category === 'plans' ? 'video' : category === 'images' ? 'image' : category === 'audio' ? 'audio' : ''
  return list.filter(item => {
    if (kind && item.kind !== kind) return false
    if (category === 'favorites' && !favSet.has(item.id)) return false
    if (text && !libAssetsSearchText(item.name).includes(text)) return false
    return true
  })
}

function libAssetsSort (items, sort, info) {
  const list = Array.isArray(items) ? items.slice() : []
  const byName = (a, b) => String(a && a.name || '').localeCompare(String(b && b.name || ''), 'fr', { numeric: true, sensitivity: 'base' })
  if (sort === 'name') return list.sort(byName)
  if (sort === 'duration') {
    const length = item => {
      const value = Number(libAssetsInfo(info, item && item.id).duration)
      return Number.isFinite(value) && value >= 0 ? value : -1
    }
    return list.sort((a, b) => length(b) - length(a) || byName(a, b))
  }
  if (sort === 'size') return list.sort((a, b) => (Number(b && b.size) || 0) - (Number(a && a.size) || 0) || byName(a, b))
  return list.sort((a, b) => (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0))
}

function libAssetsCounts (items, favorites) {
  const list = Array.isArray(items) ? items.filter(item => item && typeof item === 'object') : []
  const favSet = new Set(Array.isArray(favorites) ? favorites : [])
  return {
    all: list.length,
    plans: list.filter(item => item.kind === 'video').length,
    images: list.filter(item => item.kind === 'image').length,
    audio: list.filter(item => item.kind === 'audio').length,
    favorites: list.filter(item => favSet.has(item.id)).length
  }
}

function libAssetsHasFiles (dataTransfer) {
  const types = dataTransfer && dataTransfer.types
  if (!types) return false
  return Array.from(types).some(type => String(type).toLowerCase() === 'files')
}

function libAssetsDefaultTrack (kind) {
  return kind === 'audio' ? 'a1' : 'v1'
}

function libAssetsTrackOptions (kind) {
  if (kind !== 'audio') return []
  return [
    { id: 'a1', label: libAssetsTextPair('Voix', 'Voice'), color: 'voice', css: 'var(--s-voice)' },
    { id: 'a2', label: libAssetsTextPair('Musique', 'Music'), color: 'music', css: 'var(--s-music)' },
    { id: 'a3', label: libAssetsTextPair('Bruitages', 'SFX'), color: 'fx', css: 'var(--s-fx)' }
  ]
}

function libAssetsTrackName (track) {
  if (track === 'a1') return libAssetsTextPair('Voix', 'Voice')
  if (track === 'a2') return libAssetsTextPair('Musique', 'Music')
  if (track === 'a3') return libAssetsTextPair('Bruitages', 'SFX')
  return libAssetsTextPair('Vidéo', 'Video')
}

function libAssetsSource (urlFor, item) {
  try {
    const id = typeof item === 'string' ? item : item && item.id
    const value = typeof urlFor === 'function' ? urlFor(id) : ''
    return typeof value === 'string' ? value : ''
  } catch (error) { return '' }
}

function libAssetsReason (error) {
  const raw = typeof error === 'string' ? error : error && typeof error === 'object'
    ? (typeof error.code === 'string' ? error.code : (typeof error.message === 'string' ? error.message : ''))
    : ''
  const code = raw.trim()
  if (code === 'unsupported_media' || code === 'invalid_media') return libAssetsTextPair('Format non reconnu ou fichier endommagé.', 'Unrecognized format or damaged file.')
  if (code === 'media_too_large') return libAssetsTextPair('Taille maximale : 512 Mio par fichier.', 'Maximum size: 512 MiB per file.')
  if (code === 'media_quota') return libAssetsTextPair('Ce fichier dépasserait la limite de 2 Gio par espace.', 'This file would exceed the 2 GiB workspace limit.')
  if (code === 'invalid_length' || code === 'upload_interrupted') return libAssetsTextPair('Transfert incomplet. Réessaie avec le même fichier.', 'Incomplete transfer. Retry with the same file.')
  if (code === 'too_many_uploads') return libAssetsTextPair('Deux imports sont déjà en cours. Réessaie dans un instant.', 'Two uploads are already running. Try again shortly.')
  if (code === 'invalid_name') return libAssetsTextPair('Renomme ce fichier avant de réessayer.', 'Rename this file and try again.')
  if (code === 'workspace_changed') return libAssetsTextPair('Ton espace a changé. Reviens à la bibliothèque pour actualiser.', 'Your workspace changed. Return to the library to refresh.')
  if (code === 'unauthorized') return libAssetsTextPair('Reconnecte-toi pour accéder à tes médias.', 'Sign back in to access your media.')
  if (code === 'project_not_found') return libAssetsTextPair('Projet introuvable. Reviens à la liste des projets.', 'Project not found. Return to the project list.')
  if (code === 'storage_unavailable' || code === 'sqlite_unavailable') return libAssetsTextPair('Stockage local indisponible. Vérifie l’installation de Studio.', 'Local storage unavailable. Check your Studio installation.')
  if (code === 'stale_revision') return libAssetsTextPair('Ce projet a changé dans une autre fenêtre. Recharge-le avant de continuer.', 'This project changed in another window. Reload it before continuing.')
  return libAssetsTextPair('Action impossible. Vérifie le fichier et réessaie.', 'Could not complete the action. Check the file and try again.')
}

const libAssetsStyle = `
.sv7.lib-page{position:relative;display:flex;flex-direction:column;flex:1 1 auto;height:100%;min-height:0;min-width:0;container-type:inline-size;overflow:hidden;background:var(--s-bg,#19191c);color:var(--s-text,#f6f5f2);font-size:13px;line-height:1.45;-webkit-font-smoothing:antialiased}
.sv7.lib-page *{box-sizing:border-box}
.sv7.lib-page button,.sv7.lib-page input,.sv7.lib-page select{font:inherit;color:inherit}
.sv7.lib-page button{cursor:pointer}
.sv7.lib-page button:disabled{cursor:default;opacity:.42}
.sv7.lib-page :is(button,select,input):focus-visible{outline:2px solid var(--s-accent,#e4fa8b);outline-offset:2px}
.sv7.lib-page .lib-shell{display:grid;grid-template-columns:208px minmax(0,1fr);grid-template-rows:minmax(0,1fr);flex:1 1 auto;min-width:0;min-height:0;background:var(--s-bg,#19191c)}
.sv7.lib-page .lib-rail{display:flex;flex-direction:column;gap:18px;min-width:0;min-height:0;padding:18px 12px 16px;background:var(--s-bg,#19191c);border-right:1px solid var(--s-line,#333338);overflow-y:auto}
.sv7.lib-page .lib-brand{display:flex;align-items:center;gap:10px;padding:0 8px 2px;min-width:0}
.sv7.lib-page .lib-brandmark{width:33px;height:33px;border-radius:10px;display:grid;place-items:center;flex:none;background:var(--s-hover,#2a2a2f);color:var(--s-accent,#e4fa8b)}
.sv7.lib-page .lib-brandtext{display:grid;gap:2px;line-height:1.15;min-width:0}
.sv7.lib-page .lib-brandtext strong{font-size:14px;font-weight:680;letter-spacing:-.01em}
.sv7.lib-page .lib-brandtext span{font-size:11px;color:var(--s-dim,#b6b5bd)}
.sv7.lib-page .lib-nav{display:flex;flex-direction:column;gap:3px;min-width:0}
.sv7.lib-page .lib-navitem{display:flex;align-items:center;gap:9px;width:100%;min-height:36px;padding:7px 10px;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--s-dim,#b6b5bd);text-align:left;font-size:13px;font-weight:540;white-space:nowrap}
.sv7.lib-page .lib-navitem svg{flex:none}
.sv7.lib-page .lib-navitem:hover{background:var(--s-hover,#2a2a2f);color:var(--s-text,#f6f5f2)}
.sv7.lib-page .lib-navitem[aria-pressed=true]{background:var(--s-hover,#2a2a2f);border-color:var(--s-line,#333338);color:var(--s-text,#f6f5f2)}
.sv7.lib-page .lib-navitem[aria-pressed=true] svg{color:var(--s-accent,#e4fa8b)}
.sv7.lib-page .lib-navcount{margin-left:auto;min-width:22px;padding:1px 7px;border-radius:999px;background:var(--s-panel,#202023);color:var(--s-dim,#b6b5bd);font-size:11px;line-height:16px;text-align:center;font-variant-numeric:tabular-nums}
.sv7.lib-page .lib-navitem[aria-pressed=true] .lib-navcount{color:var(--s-text,#f6f5f2)}
.sv7.lib-page .lib-navsep{height:1px;margin:8px 4px;background:var(--s-line,#333338)}
.sv7.lib-page .lib-navitem.lib-navimport{justify-content:center;margin-top:3px;border-color:transparent;background:var(--s-accent,#e4fa8b);color:var(--s-ink,#1a1d0d);font-weight:680}
.sv7.lib-page .lib-navitem.lib-navimport:hover{background:var(--s-accent,#e4fa8b);color:var(--s-ink,#1a1d0d);filter:brightness(1.06)}
.sv7.lib-page .lib-railfoot{margin-top:auto;padding:14px 8px 0;border-top:1px solid var(--s-line,#333338);color:var(--s-dim,#b6b5bd);font-size:11px;line-height:1.5;min-width:0}
.sv7.lib-page .lib-railfoot strong{display:block;margin-bottom:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--s-text,#f6f5f2);font-size:11.5px;font-weight:620}
.sv7.lib-page .lib-main{position:relative;min-width:0;min-height:0;overflow-x:hidden;overflow-y:auto;padding:24px 26px 44px;scrollbar-width:thin;scrollbar-color:var(--s-line,#333338) transparent}
.sv7.lib-page .lib-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:18px}
.sv7.lib-page .lib-headtitle{min-width:0}
.sv7.lib-page .lib-head h2{margin:0;font-size:24px;line-height:1.15;font-weight:680;letter-spacing:-.03em}
.sv7.lib-page .lib-project{display:flex;align-items:center;gap:7px;margin:7px 0 0;color:var(--s-dim,#b6b5bd);font-size:12.5px;min-width:0}
.sv7.lib-page .lib-project:before{content:'';width:6px;height:6px;border-radius:50%;background:var(--s-accent,#e4fa8b);flex:none}
.sv7.lib-page .lib-project span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:44ch}
.sv7.lib-page .lib-back{display:inline-flex;align-items:center;justify-content:center;gap:7px;flex:none;min-height:36px;padding:0 11px;border:1px solid var(--s-line,#333338);border-radius:9px;background:var(--s-panel,#202023);color:var(--s-text,#f6f5f2);font-size:12.5px;font-weight:620;white-space:nowrap}
.sv7.lib-page .lib-back:hover:not(:disabled){background:var(--s-hover,#2a2a2f)}
.sv7.lib-page .lib-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin-bottom:12px}
.sv7.lib-page .lib-search{position:relative;flex:1 1 220px;min-width:0}
.sv7.lib-page .lib-search>svg{position:absolute;left:11px;top:50%;transform:translateY(-50%);color:var(--s-dim,#b6b5bd);pointer-events:none}
.sv7.lib-page .lib-search input{width:100%;height:38px;padding:0 36px 0 35px;border:1px solid var(--s-line,#333338);border-radius:9px;background:var(--s-panel,#202023);color:var(--s-text,#f6f5f2);font-size:12.5px}
.sv7.lib-page .lib-search input::placeholder{color:var(--s-dim,#b6b5bd);opacity:.9}
.sv7.lib-page .lib-search input::-webkit-search-cancel-button{display:none}
.sv7.lib-page .lib-search input:focus{border-color:var(--s-accent,#e4fa8b);outline:0}
.sv7.lib-page .lib-searchclear{position:absolute;right:5px;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:29px;height:29px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--s-dim,#b6b5bd)}
.sv7.lib-page .lib-searchclear:hover{background:var(--s-hover,#2a2a2f);color:var(--s-text,#f6f5f2)}
.sv7.lib-page .lib-selectwrap{position:relative;flex:none}
.sv7.lib-page .lib-selectwrap select{appearance:none;-webkit-appearance:none;height:38px;min-width:126px;padding:0 29px 0 11px;border:1px solid var(--s-line,#333338);border-radius:9px;background:var(--s-panel,#202023);color:var(--s-text,#f6f5f2);font-size:12.5px;font-weight:550;cursor:pointer}
.sv7.lib-page .lib-selectwrap option{background:var(--s-panel,#202023);color:var(--s-text,#f6f5f2)}
.sv7.lib-page .lib-selectwrap::after{content:'';position:absolute;right:12px;top:50%;width:6px;height:6px;border-right:1.5px solid var(--s-dim,#b6b5bd);border-bottom:1.5px solid var(--s-dim,#b6b5bd);transform:translateY(-65%) rotate(45deg);pointer-events:none}
.sv7.lib-page .lib-filter select{min-width:130px}
.sv7.lib-page .lib-import{display:inline-flex;align-items:center;justify-content:center;gap:7px;flex:none;height:38px;padding:0 13px;border:0;border-radius:9px;background:var(--s-accent,#e4fa8b);color:var(--s-ink,#1a1d0d);font-size:12.5px;font-weight:680;white-space:nowrap}
.sv7.lib-page .lib-import:hover:not(:disabled){filter:brightness(1.06)}
.sv7.lib-page .lib-countbar{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:19px;margin:2px 0 14px;color:var(--s-dim,#b6b5bd);font-size:12px}
.sv7.lib-page .lib-clear{padding:2px 5px;border:0;border-radius:6px;background:transparent;color:var(--s-accent,#e4fa8b);font-size:11.5px;font-weight:620}
.sv7.lib-page .lib-clear:hover{text-decoration:underline}
.sv7.lib-page .lib-status{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:0 0 12px;padding:9px 11px;border:1px solid var(--s-line,#333338);border-radius:9px;background:var(--s-panel,#202023);color:var(--s-text,#f6f5f2);font-size:12.5px;overflow-wrap:anywhere}
.sv7.lib-page .lib-status.lib-error{border-color:color-mix(in srgb,var(--s-fx,#f2b28f) 55%,var(--s-line,#333338));background:color-mix(in srgb,var(--s-fx,#f2b28f) 8%,var(--s-panel,#202023))}
.sv7.lib-page .lib-status button{display:grid;place-items:center;flex:none;padding:3px;border:0;border-radius:6px;background:transparent;color:var(--s-dim,#b6b5bd)}
.sv7.lib-page .lib-status button:hover{background:var(--s-hover,#2a2a2f);color:var(--s-text,#f6f5f2)}
.sv7.lib-page .lib-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px 16px;align-items:start}
.sv7.lib-page .lib-card{position:relative;display:flex;flex-direction:column;min-width:0;border-radius:12px}
.sv7.lib-page .lib-card[draggable=true]{cursor:grab}
.sv7.lib-page .lib-card[draggable=true]:active{cursor:grabbing}
.sv7.lib-page .lib-dragging{opacity:.55}
.sv7.lib-page .lib-cardtop{position:relative;min-width:0}
.sv7.lib-page .lib-thumbbtn{display:block;width:100%;min-width:0;padding:0;border:0;border-radius:10px;background:none;text-align:left}
.sv7.lib-page .lib-thumb{position:relative;display:flex;align-items:center;justify-content:center;width:100%;aspect-ratio:16/9;overflow:hidden;border:1px solid var(--s-line,#333338);border-radius:10px;background:linear-gradient(135deg,var(--s-panel,#202023),var(--s-bg,#19191c));color:var(--s-dim,#b6b5bd)}
.sv7.lib-page .lib-card[data-kind=audio] .lib-thumb{background:linear-gradient(135deg,color-mix(in srgb,var(--s-music,#87d8c6) 15%,var(--s-panel,#202023)),var(--s-panel,#202023))}
.sv7.lib-page .lib-thumbbtn:hover .lib-thumb{border-color:color-mix(in srgb,var(--s-text,#f6f5f2) 26%,var(--s-line,#333338))}
.sv7.lib-page .lib-card.lib-selected .lib-thumb{border-color:var(--s-accent,#e4fa8b);box-shadow:0 0 0 1px var(--s-accent,#e4fa8b)}
.sv7.lib-page .lib-thumbicon{display:grid;place-items:center;color:var(--s-dim,#b6b5bd);opacity:.75}
.sv7.lib-page .lib-card[data-kind=audio] .lib-thumbicon{color:var(--s-music,#87d8c6);opacity:.95}
.sv7.lib-page .lib-thumb img,.sv7.lib-page .lib-thumb video{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover}
.sv7.lib-page .lib-wave{display:flex;align-items:center;gap:2px;width:70%;height:46%;overflow:hidden}
.sv7.lib-page .lib-wave i{display:block;flex:1 1 0;min-width:1px;max-width:4px;border-radius:99px;background:var(--s-music,#87d8c6);opacity:.9}
.sv7.lib-page .lib-thumbchip{position:absolute;left:8px;top:8px;z-index:1;max-width:calc(100% - 46px);padding:3px 7px;overflow:hidden;border-radius:6px;background:rgba(16,16,20,.78);color:#fff;font-size:10.5px;font-weight:680;letter-spacing:.02em;line-height:15px;white-space:nowrap;text-overflow:ellipsis;backdrop-filter:blur(8px);font-variant-numeric:tabular-nums}
.sv7.lib-page .lib-quick{position:absolute;right:8px;bottom:8px;z-index:2;display:grid;place-items:center;width:31px;height:31px;padding:0;border:0;border-radius:8px;background:var(--s-accent,#e4fa8b);color:var(--s-ink,#1a1d0d);opacity:0;transform:translateY(3px);transition:opacity .14s,transform .14s,background-color .14s;box-shadow:0 3px 10px rgba(0,0,0,.25)}
.sv7.lib-page .lib-card:hover .lib-quick,.sv7.lib-page .lib-card:focus-within .lib-quick,.sv7.lib-page .lib-quick:focus-visible{opacity:1;transform:none}
.sv7.lib-page .lib-quick:hover:not(:disabled){filter:brightness(1.06)}
.sv7.lib-page .lib-quick.lib-adding{opacity:1;transform:none;background:var(--s-panel,#202023);color:var(--s-accent,#e4fa8b);border:1px solid var(--s-line,#333338)}
.sv7.lib-page .lib-quick.lib-adding,.sv7.lib-page .lib-add.lib-adding{opacity:1}
.sv7.lib-page .lib-quick.lib-adding svg{animation:libspin .8s linear infinite}
.sv7.lib-page .lib-cardfoot{display:flex;align-items:flex-start;gap:6px;min-width:0;padding:8px 2px 0}
.sv7.lib-page .lib-open{display:flex;flex:1 1 auto;flex-direction:column;align-items:flex-start;gap:3px;min-width:0;padding:0;border:0;background:none;color:var(--s-text,#f6f5f2);text-align:left}
.sv7.lib-page .lib-open strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;font-size:13px;font-weight:620;line-height:1.3;letter-spacing:-.005em}
.sv7.lib-page .lib-open:hover strong{color:var(--s-accent,#e4fa8b)}
.sv7.lib-page .lib-sub{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--s-dim,#b6b5bd);font-size:11.5px}
.sv7.lib-page .lib-star{display:grid;place-items:center;flex:none;width:29px;height:29px;margin-top:-2px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--s-dim,#b6b5bd)}
.sv7.lib-page .lib-star:hover:not(:disabled){background:var(--s-hover,#2a2a2f);color:var(--s-text,#f6f5f2)}
.sv7.lib-page .lib-star[aria-pressed=true]{color:var(--s-accent,#e4fa8b)}
.sv7.lib-page .lib-star[aria-pressed=true] svg path{fill:currentColor}
.sv7.lib-page .lib-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:300px;padding:46px 20px;border:1px dashed var(--s-line,#333338);border-radius:14px;background:linear-gradient(180deg,var(--s-panel,#202023),color-mix(in srgb,var(--s-panel,#202023) 55%,var(--s-bg,#19191c)));text-align:center}
.sv7.lib-page .lib-emptyicon{display:grid;place-items:center;width:54px;height:54px;margin-bottom:2px;border-radius:15px;background:var(--s-hover,#2a2a2f);color:var(--s-accent,#e4fa8b)}
.sv7.lib-page .lib-empty h3{margin:0;font-size:16px;font-weight:650;letter-spacing:-.015em}
.sv7.lib-page .lib-empty p{max-width:40ch;margin:0;color:var(--s-dim,#b6b5bd);font-size:12.5px;line-height:1.5}
.sv7.lib-page .lib-emptyactions{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;margin-top:6px}
.sv7.lib-page .lib-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:37px;padding:0 13px;border:1px solid var(--s-line,#333338);border-radius:9px;background:var(--s-panel,#202023);color:var(--s-text,#f6f5f2);font-size:12.5px;font-weight:620;white-space:nowrap}
.sv7.lib-page .lib-btn:hover:not(:disabled){background:var(--s-hover,#2a2a2f)}
.sv7.lib-page .lib-btn.lib-primary{border-color:transparent;background:var(--s-accent,#e4fa8b);color:var(--s-ink,#1a1d0d);font-weight:680}
.sv7.lib-page .lib-btn.lib-primary:hover:not(:disabled){filter:brightness(1.06)}
.sv7.lib-page .lib-detail{position:absolute;top:0;right:0;bottom:0;z-index:6;display:flex;flex-direction:column;gap:14px;width:min(356px,calc(100% - 208px));padding:16px 16px 18px;overflow-y:auto;border-left:1px solid var(--s-line,#333338);background:var(--s-panel,#202023);box-shadow:-18px 0 50px rgba(0,0,0,.28);animation:libdrawer .16s ease-out;scrollbar-width:thin;scrollbar-color:var(--s-line,#333338) transparent}
.sv7.lib-page .lib-detailhead{display:flex;align-items:center;justify-content:space-between;gap:10px}
.sv7.lib-page .lib-eyebrow{color:var(--s-dim,#b6b5bd);font-size:10.5px;font-weight:700;letter-spacing:.11em}
.sv7.lib-page .lib-close{display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--s-dim,#b6b5bd)}
.sv7.lib-page .lib-close:hover{background:var(--s-hover,#2a2a2f);color:var(--s-text,#f6f5f2)}
.sv7.lib-page .lib-detailpreview{width:100%;min-width:0;min-height:120px;overflow:hidden;border:1px solid var(--s-line,#333338);border-radius:10px;background:var(--s-bg,#19191c)}
.sv7.lib-page .lib-detailpreview>*{min-width:0;max-width:100%}
.sv7.lib-page .lib-detailpreview video,.sv7.lib-page .lib-detailpreview img{display:block;width:100%;max-height:230px;object-fit:contain;background:#0b0b0d}
.sv7.lib-page .lib-detailpreview audio{display:block;width:100%;max-width:100%}
.sv7.lib-page .lib-detailname{display:flex;flex-direction:column;gap:4px;min-width:0}
.sv7.lib-page .lib-detailname strong{overflow-wrap:anywhere;font-size:15px;font-weight:650;line-height:1.3;letter-spacing:-.01em}
.sv7.lib-page .lib-detailname span{color:var(--s-dim,#b6b5bd);font-size:11.5px}
.sv7.lib-page .lib-facts{display:flex;flex-direction:column;gap:7px;margin:0;padding:11px 0;border-top:1px solid var(--s-line,#333338);border-bottom:1px solid var(--s-line,#333338);font-size:12px}
.sv7.lib-page .lib-factrow{display:flex;justify-content:space-between;gap:14px;min-width:0}
.sv7.lib-page .lib-factrow dt{flex:none;color:var(--s-dim,#b6b5bd)}
.sv7.lib-page .lib-factrow dd{margin:0;min-width:0;overflow-wrap:anywhere;text-align:right;font-variant-numeric:tabular-nums}
.sv7.lib-page .lib-trackbox{display:flex;flex-direction:column;gap:7px}
.sv7.lib-page .lib-label{color:var(--s-dim,#b6b5bd);font-size:11.5px;font-weight:550}
.sv7.lib-page .lib-trackopts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.sv7.lib-page .lib-track{display:flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:0 6px;border:1px solid var(--s-line,#333338);border-radius:8px;background:transparent;color:var(--s-dim,#b6b5bd);font-size:12px;white-space:nowrap}
.sv7.lib-page .lib-track:hover{background:var(--s-hover,#2a2a2f);color:var(--s-text,#f6f5f2)}
.sv7.lib-page .lib-track.on{border-color:var(--lib-track,var(--s-accent,#e4fa8b));background:color-mix(in srgb,var(--lib-track,var(--s-accent,#e4fa8b)) 13%,transparent);color:var(--s-text,#f6f5f2)}
.sv7.lib-page .lib-track i{width:7px;height:7px;flex:none;border-radius:50%;background:var(--lib-track,var(--s-accent,#e4fa8b))}
.sv7.lib-page .lib-add{display:inline-flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:40px;margin-top:auto;padding:0 14px;border:0;border-radius:9px;background:var(--s-accent,#e4fa8b);color:var(--s-ink,#1a1d0d);font-size:13px;font-weight:680}
.sv7.lib-page .lib-add:hover:not(:disabled){filter:brightness(1.06)}
.sv7.lib-page .lib-add svg{flex:none}
.sv7.lib-page .lib-add.lib-adding svg{animation:libspin .8s linear infinite}
.sv7.lib-page .lib-empty-hint{margin:0;color:var(--s-dim,#b6b5bd);font-size:11.5px}
.sv7.lib-page .lib-drop{position:absolute;inset:10px;z-index:10;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;padding:20px;border:1.5px dashed var(--s-accent,#e4fa8b);border-radius:14px;background:color-mix(in srgb,var(--s-bg,#19191c) 88%,transparent);backdrop-filter:blur(4px);color:var(--s-text,#f6f5f2);text-align:center;pointer-events:none}
.sv7.lib-page .lib-dropicon{display:grid;place-items:center;width:52px;height:52px;border-radius:14px;background:var(--s-accent,#e4fa8b);color:var(--s-ink,#1a1d0d)}
.sv7.lib-page .lib-drop strong{font-size:16px;letter-spacing:-.01em}
.sv7.lib-page .lib-drop span{color:var(--s-dim,#b6b5bd);font-size:12px}
@keyframes libspin{to{transform:rotate(360deg)}}
@keyframes libdrawer{from{opacity:0;transform:translateX(10px)}to{opacity:1;transform:none}}
@keyframes libsheet{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@media(hover:none){.sv7.lib-page .lib-quick{opacity:1;transform:none}}
@container (max-width:940px){
  .sv7.lib-page .lib-main{padding:20px 20px 36px}
  .sv7.lib-page .lib-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
}
@container (max-width:720px){
  .sv7.lib-page .lib-shell{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
  .sv7.lib-page .lib-rail{flex-direction:row;align-items:center;gap:8px;padding:8px 12px;overflow-x:auto;overflow-y:hidden;border-right:0;border-bottom:1px solid var(--s-line,#333338)}
  .sv7.lib-page .lib-brand,.sv7.lib-page .lib-railfoot,.sv7.lib-page .lib-navsep{display:none}
  .sv7.lib-page .lib-nav{flex-direction:row;align-items:center;gap:5px;min-width:max-content}
  .sv7.lib-page .lib-navitem{width:auto;min-height:34px;gap:6px;padding:6px 10px;font-size:12px}
  .sv7.lib-page .lib-navitem .lib-navcount{display:none}
  .sv7.lib-page .lib-navitem.lib-navimport{margin-top:0}
  .sv7.lib-page .lib-main{padding:16px 14px 30px}
  .sv7.lib-page .lib-head{align-items:center;margin-bottom:14px}
  .sv7.lib-page .lib-head h2{font-size:20px}
  .sv7.lib-page .lib-project{margin-top:5px;font-size:11.5px}
  .sv7.lib-page .lib-back{min-height:34px;gap:5px;padding:0 9px;font-size:11.5px}
  .sv7.lib-page .lib-grid{gap:16px 11px}
  .sv7.lib-page .lib-detail{top:auto;left:0;right:0;bottom:0;width:100%;max-height:84%;padding:14px 14px 16px;border-top:1px solid var(--s-line,#333338);border-left:0;border-radius:16px 16px 0 0;box-shadow:0 -18px 50px rgba(0,0,0,.35);animation:libsheet .16s ease-out}
}
@container (max-width:560px){
  .sv7.lib-page .lib-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .sv7.lib-page .lib-import{padding:0 9px}
  .sv7.lib-page .lib-import span{display:none}
  .sv7.lib-page .lib-selectwrap select{min-width:104px;padding-left:9px;padding-right:25px;font-size:12px}
  .sv7.lib-page .lib-filter select{min-width:112px}
  .sv7.lib-page .lib-selectwrap::after{right:10px}
  .sv7.lib-page .lib-open strong{font-size:12.5px}
  .sv7.lib-page .lib-cardfoot{padding-top:7px}
  .sv7.lib-page .lib-thumbchip{left:6px;top:6px;padding:2px 6px;font-size:10px}
  .sv7.lib-page .lib-empty{min-height:260px;padding:34px 16px}
}
@container (max-width:390px){
  .sv7.lib-page .lib-toolbar{gap:6px}
  .sv7.lib-page .lib-search{flex-basis:100%}
  .sv7.lib-page .lib-detail{max-height:88%}
}
`

function Assets ({ project, items, info, urlFor, addMedia, importFiles, commit, busy, back, recipes }) {
  const media = Array.isArray(items) ? items.filter(item => item && typeof item === 'object') : []
  const infoMap = info && typeof info === 'object' ? info : {}
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('recent')
  const [selectedId, setSelectedId] = useState(null)
  const [favorites, setFavorites] = useState(() => libAssetsFavorites(project))
  const [favBusy, setFavBusy] = useState(null)
  const [track, setTrack] = useState('a1')
  const [adding, setAdding] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [draggingId, setDraggingId] = useState(null)
  const [drag, setDrag] = useState(false)
  const filePick = useRef(null)
  const searchRef = useRef(null)
  const dropDepth = useRef(0)
  const live = useRef(true)
  const importLock = useRef(false)
  const addLock = useRef(false)
  const favLock = useRef(false)

  useEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  useEffect(() => {
    setCategory('all')
    setQuery('')
    setSort('recent')
    setSelectedId(null)
    setNotice('')
    setError('')
    setTrack('a1')
  }, [project && project.id])
  const favoriteKey = libAssetsFavoritesKey(project)
  useEffect(() => { setFavorites(libAssetsFavorites(project)) }, [project && project.id, favoriteKey])
  useEffect(() => {
    if (!selectedId) return undefined
    const escape = event => { if (event.key === 'Escape') setSelectedId(null) }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [selectedId])

  const working = !!busy || uploading

  async function runImport (files) {
    if (importLock.current || working || favBusy !== null || adding !== null || !Array.isArray(files) || !files.length) return
    if (typeof importFiles !== 'function') {
      setError(libAssetsTextPair('Import indisponible.', 'Import is unavailable.'))
      return
    }
    importLock.current = true
    setUploading(true)
    setError('')
    setNotice('')
    try {
      const result = await importFiles(files)
      if (!live.current) return
      if (result === false) setError(libAssetsTextPair('Import impossible. Vérifie les fichiers et réessaie.', 'Import failed. Check the files and try again.'))
      else setNotice(libAssetsTextPair('Import terminé.', 'Import complete.'))
    } catch (err) {
      if (live.current) setError(libAssetsReason(err))
    } finally {
      importLock.current = false
      if (live.current) setUploading(false)
    }
  }

  async function addItem (item, target) {
    if (!item || addLock.current || working || favBusy !== null || adding !== null || typeof addMedia !== 'function') return
    addLock.current = true
    setAdding(item.id)
    setError('')
    setNotice('')
    try {
      const ok = await addMedia(item.id, target)
      if (!live.current) return
      if (ok === false) setError(libAssetsTextPair('Impossible d’ajouter ce média à la timeline.', 'Could not add this media to the timeline.'))
      else {
        const prefix = target === 'v1' ? '' : libAssetsTrackName(target) + ' · '
        setNotice(prefix + libAssetsTextPair('« ', '“ ') + item.name + libAssetsTextPair(' » ajouté à la timeline.', '” added to the timeline.'))
      }
    } catch (err) {
      if (live.current) setError(libAssetsReason(err))
    } finally {
      addLock.current = false
      if (live.current) setAdding(null)
    }
  }

  async function toggleFavorite (item) {
    if (!item || favLock.current || working || adding !== null || favBusy !== null || typeof commit !== 'function') return
    favLock.current = true
    const before = favorites
    const next = libAssetsToggleFavorite(before, item.id)
    setFavorites(next)
    setFavBusy(item.id)
    setError('')
    setNotice('')
    try {
      const ok = await commit([libAssetsFavoriteCommand(project, next)])
      if (!live.current) return
      if (ok === false) {
        setFavorites(before)
        setError(libAssetsTextPair('Impossible d’enregistrer les favoris. Réessaie.', 'Could not save favorites. Try again.'))
      }
    } catch (err) {
      if (live.current) {
        setFavorites(before)
        setError(libAssetsReason(err))
      }
    } finally {
      favLock.current = false
      if (live.current) setFavBusy(null)
    }
  }

  const counts = libAssetsCounts(media, favorites)
  const filtered = libAssetsSort(libAssetsFilter(media, category, query, favorites), sort, infoMap)
  const selected = selectedId ? filtered.find(item => item.id === selectedId) || null : null
  const selectedFacts = selected ? libAssetsInfo(infoMap, selected.id) : {}
  const selectedSource = selected ? libAssetsSource(urlFor, selected.id) : ''
  const anyAdding = adding !== null
  const locked = working || anyAdding || favBusy !== null
  const countLabel = libAssetsTextPair(filtered.length > 1 ? 'résultats' : 'résultat', filtered.length === 1 ? 'result' : 'results')
  const hasFilter = query.trim() !== '' || category !== 'all'

  const clearFilters = () => {
    setQuery('')
    setCategory('all')
    setSort('recent')
    setSelectedId(null)
    if (searchRef.current) searchRef.current.focus()
  }
  const changeCategory = value => {
    setCategory(value)
    setSelectedId(null)
  }
  const onDragEnter = event => {
    if (!libAssetsHasFiles(event.dataTransfer) || locked) return
    event.preventDefault()
    dropDepth.current += 1
    setDrag(true)
  }
  const onDragOver = event => {
    if (!libAssetsHasFiles(event.dataTransfer) || locked) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    if (!drag) setDrag(true)
  }
  const onDragLeave = event => {
    if (!libAssetsHasFiles(event.dataTransfer)) return
    dropDepth.current = Math.max(0, dropDepth.current - 1)
    if (!dropDepth.current) setDrag(false)
  }
  const onDrop = event => {
    if (!libAssetsHasFiles(event.dataTransfer)) return
    event.preventDefault()
    event.stopPropagation()
    dropDepth.current = 0
    setDrag(false)
    if (locked) return
    runImport(Array.from(event.dataTransfer.files || []))
  }
  const dismiss = () => { setError(''); setNotice('') }
  const dragged = draggingId && items.find(item => item.id === draggingId)
  const targets = dragged?.kind === 'audio' ? ['a1', 'a2', 'a3'] : ['v1']

  const rail = h('aside', { className: 'lib-rail', 'aria-label': libAssetsTextPair('Navigation de la bibliothèque', 'Library navigation') },
    h('div', { className: 'lib-brand' },
      h('span', { className: 'lib-brandmark' }, film(19)),
      h('span', { className: 'lib-brandtext' }, h('strong', null, 'Assets'), h('span', null, libAssetsTextPair('Médiathèque', 'Media library')))),
    h('nav', { className: 'lib-nav' },
      libAssetsCategories.map(entry => h('button', {
        key: entry.id,
        type: 'button',
        className: 'lib-navitem',
        'aria-pressed': category === entry.id,
        onClick: () => changeCategory(entry.id)
      },
      entry.id === 'plans' ? film(18) : entry.id === 'audio' ? audioIcon(18) : icon(entry.id === 'all' ? libAssetsIcons.grid : entry.id === 'images' ? libAssetsIcons.image : libAssetsStarPath, 18),
      h('span', null, libAssetsTextPair(entry.fr, entry.en)),
      h('span', { className: 'lib-navcount' }, counts[entry.id]))),
      h('div', { className: 'lib-navsep', role: 'separator' }),
      h('button', {
        type: 'button',
        className: 'lib-navitem',
        disabled: locked,
        onClick: () => { if (typeof recipes === 'function') recipes() }
      }, icon(libAssetsIcons.template, 18), h('span', null, libAssetsTextPair('Modèles', 'Templates'))),
      h('button', {
        type: 'button',
        className: 'lib-navitem lib-navimport',
        disabled: locked,
        onClick: () => { if (filePick.current) filePick.current.click() }
      }, uploadIcon(), h('span', null, libAssetsTextPair('Importer', 'Import')))),
    h('div', { className: 'lib-railfoot' },
      h('strong', { dir: 'auto', title: project && project.title || '' }, project && project.title || libAssetsTextPair('Projet', 'Project')),
      libAssetsTextPair('Médias conservés localement', 'Media kept locally')))

  const header = h('header', { className: 'lib-head' },
    h('div', { className: 'lib-headtitle' },
      h('h2', null, libAssetsTextPair('Bibliothèque', 'Library')),
      h('p', { className: 'lib-project' }, h('span', { dir: 'auto' }, project && project.title || libAssetsTextPair('Projet sans nom', 'Untitled project')))),
    h('button', {
      type: 'button',
      className: 'lib-back',
      disabled: locked,
      onClick: () => { if (typeof back === 'function') back() }
    }, icon(libAssetsIcons.back, 17), h('span', null, libAssetsTextPair('Retour au montage', 'Back to editor'))))

  const toolbar = h('div', { className: 'lib-toolbar' },
    h('div', { className: 'lib-search', role: 'search' },
      icon(libAssetsIcons.search, 17),
      h('input', {
        ref: searchRef,
        type: 'search',
        value: query,
        placeholder: libAssetsTextPair('Rechercher un média…', 'Search media…'),
        'aria-label': libAssetsTextPair('Rechercher un média', 'Search media'),
        onChange: event => { setQuery(event.target.value); setSelectedId(null) }
      }),
      query ? h('button', {
        type: 'button',
        className: 'lib-searchclear',
        'aria-label': libAssetsTextPair('Effacer la recherche', 'Clear search'),
        onClick: () => { setQuery(''); setSelectedId(null); if (searchRef.current) searchRef.current.focus() }
      }, icon(libAssetsIcons.x, 15)) : null),
    h('span', { className: 'lib-selectwrap lib-filter' },
      h('select', {
        value: category,
        'aria-label': libAssetsTextPair('Filtrer par type', 'Filter by type'),
        onChange: event => { setCategory(event.target.value); setSelectedId(null) }
      }, libAssetsCategories.map(entry => h('option', { key: entry.id, value: entry.id }, libAssetsTextPair(entry.fr, entry.en))))),
    h('span', { className: 'lib-selectwrap lib-sort' },
      h('select', {
        value: sort,
        'aria-label': libAssetsTextPair('Trier les médias', 'Sort media'),
        onChange: event => setSort(event.target.value)
      },
      h('option', { value: 'recent' }, libAssetsTextPair('Plus récents', 'Newest')),
      h('option', { value: 'name' }, libAssetsTextPair('Nom (A–Z)', 'Name (A–Z)')),
      h('option', { value: 'duration' }, libAssetsTextPair('Durée', 'Duration')))),
    h('button', {
      type: 'button',
      className: 'lib-import',
      disabled: locked,
      title: libAssetsTextPair('Importer des médias', 'Import media'),
      onClick: () => { if (filePick.current) filePick.current.click() }
    }, uploadIcon(), h('span', null, libAssetsTextPair('Importer', 'Import'))))

  const countbar = h('div', { className: 'lib-countbar' },
    h('span', null, filtered.length + ' ' + countLabel),
    hasFilter ? h('button', { type: 'button', className: 'lib-clear', onClick: clearFilters }, libAssetsTextPair('Effacer les filtres', 'Clear filters')) : null)

  const status = uploading
    ? h('div', { className: 'lib-status', role: 'status' }, libAssetsTextPair('Import en cours…', 'Importing…'))
    : error
      ? h('div', { className: 'lib-status lib-error', role: 'alert' },
        h('span', null, error),
        h('button', { type: 'button', onClick: dismiss, 'aria-label': libAssetsTextPair('Masquer le message', 'Dismiss message') }, icon(libAssetsIcons.x, 14)))
      : notice
        ? h('div', { className: 'lib-status', role: 'status' },
          h('span', null, notice),
          h('button', { type: 'button', onClick: dismiss, 'aria-label': libAssetsTextPair('Masquer le message', 'Dismiss message') }, icon(libAssetsIcons.x, 14)))
        : null

  const grid = h('div', { className: 'lib-grid' }, filtered.map(item => {
    const entry = libAssetsInfo(infoMap, item.id)
    const src = libAssetsSource(urlFor, item.id)
    const favorite = favorites.includes(item.id)
    const seconds = Number(entry.duration)
    const time = Number.isFinite(seconds) && seconds > 0 ? libAssetsTime(seconds) : ''
    const dims = libAssetsDims(entry)
    const badge = time || dims || mediaKind(item.kind)
    const audio = item.kind === 'audio'
    const peaks = audio ? libAssetsPeaks(entry, 34) : []
    const selectedNow = selectedId === item.id
    const addingNow = adding === item.id
    const subtitle = [mediaKind(item.kind), bytes(item.size)].filter(Boolean).join(' · ')
    const thumb = audio
      ? peaks.length
        ? h('span', { className: 'lib-wave', 'aria-hidden': true }, peaks.map((value, index) => h('i', { key: index, style: { height: Math.max(8, Math.round(value * 100)) + '%' } })))
        : h('span', { className: 'lib-thumbicon', 'aria-hidden': true }, audioIcon(34))
      : [
          h('span', { className: 'lib-thumbicon', 'aria-hidden': true }, item.kind === 'image' ? icon(libAssetsIcons.image, 30) : film(30)),
          item.kind === 'image'
            ? (src ? h('img', { key: 'media', src, alt: '', loading: 'lazy', draggable: false, onError: event => { event.currentTarget.style.display = 'none' } }) : null)
            : (src ? h('video', { key: 'media', src: src + '#t=0.1', muted: true, playsInline: true, preload: 'metadata', 'aria-hidden': true, onError: event => { event.currentTarget.style.display = 'none' } }) : null)
        ]
    return h('article', {
      key: item.id,
      className: 'lib-card' + (selectedNow ? ' lib-selected' : '') + (draggingId === item.id ? ' lib-dragging' : ''),
      'data-kind': item.kind,
      'data-media-id': item.id,
      draggable: !locked,
      onDragStart: event => {
        if (!event.dataTransfer) return
        event.dataTransfer.effectAllowed = 'copy'
        event.dataTransfer.setData(libAssetsMediaMime, item.id)
        setDraggingId(item.id)
      },
      onDragEnd: () => setDraggingId(null)
    },
    h('div', { className: 'lib-cardtop' },
      h('button', {
        type: 'button',
        className: 'lib-thumbbtn',
        'aria-label': libAssetsTextPair('Aperçu : ', 'Preview: ') + item.name,
        'aria-pressed': selectedNow,
        onClick: () => setSelectedId(item.id)
      }, h('span', { className: 'lib-thumb' },
        thumb,
        h('span', { className: 'lib-thumbchip' + (time ? ' lib-duration' : ''), title: badge }, badge))),
      h('button', {
        type: 'button',
        className: 'lib-quick' + (addingNow ? ' lib-adding' : ''),
        disabled: locked,
        title: audio ? libAssetsTextPair('Ajouter à la piste Voix', 'Add to the Voice track') : libAssetsTextPair('Ajouter à la timeline', 'Add to timeline'),
        'aria-label': (audio ? libAssetsTextPair('Ajouter à la piste Voix : ', 'Add to the Voice track: ') : libAssetsTextPair('Ajouter à la timeline : ', 'Add to timeline: ')) + item.name,
        onClick: () => addItem(item, libAssetsDefaultTrack(item.kind))
      }, icon(addingNow ? libAssetsIcons.spinner : libAssetsIcons.plus, 17))),
    h('div', { className: 'lib-cardfoot' },
      h('button', {
        type: 'button',
        className: 'lib-open',
        'aria-pressed': selectedNow,
        onClick: () => setSelectedId(item.id)
      }, h('strong', { dir: 'auto', title: item.name }, item.name), h('span', { className: 'lib-sub' }, subtitle)),
      h('button', {
        type: 'button',
        className: 'lib-star',
        disabled: locked,
        'aria-pressed': favorite,
        title: favorite ? libAssetsTextPair('Retirer des favoris', 'Remove from favorites') : libAssetsTextPair('Ajouter aux favoris', 'Add to favorites'),
        'aria-label': (favorite ? libAssetsTextPair('Retirer des favoris : ', 'Remove from favorites: ') : libAssetsTextPair('Ajouter aux favoris : ', 'Add to favorites: ')) + item.name,
        onClick: () => toggleFavorite(item)
      }, icon(libAssetsStarPath, 19))))
  }))

  let content
  if (media.length === 0) {
    content = h('div', { className: 'lib-empty' },
      h('span', { className: 'lib-emptyicon' }, icon(libAssetsIcons.upload, 26)),
      h('h3', null, libAssetsTextPair('Commence ta bibliothèque', 'Start your library')),
      h('p', null, libAssetsTextPair('Dépose des vidéos, des images ou des sons ici, ou choisis-les sur ton ordinateur.', 'Drop videos, images or audio here, or choose files from your computer.')),
      h('div', { className: 'lib-emptyactions' },
        h('button', {
          type: 'button',
          className: 'lib-btn lib-primary',
          disabled: locked,
          onClick: () => { if (filePick.current) filePick.current.click() }
        }, uploadIcon(), h('span', null, libAssetsTextPair('Importer des médias', 'Import media'))),
        typeof recipes === 'function' ? h('button', {
          type: 'button',
          className: 'lib-btn',
          disabled: locked,
          onClick: () => recipes()
        }, icon(libAssetsIcons.template, 16), h('span', null, libAssetsTextPair('Partir d’un modèle', 'Start from a template'))) : null))
  } else if (filtered.length === 0) {
    const noFavorites = category === 'favorites' && query.trim() === ''
    const onlyFavorites = noFavorites && media.length > 0
    content = h('div', { className: 'lib-empty' },
      h('span', { className: 'lib-emptyicon' }, icon(noFavorites ? libAssetsStarPath : libAssetsIcons.search, 25)),
      h('h3', null, noFavorites ? libAssetsTextPair('Aucun favori pour l’instant', 'No favorites yet') : libAssetsTextPair('Aucun média trouvé', 'No media found')),
      h('p', null, noFavorites
        ? libAssetsTextPair('Ajoute une étoile à un média pour le retrouver ici.', 'Star a media item to find it here.')
        : libAssetsTextPair('Essaie une autre recherche ou change de filtre.', 'Try another search or change the filter.')),
      h('div', { className: 'lib-emptyactions' },
        h('button', {
          type: 'button',
          className: 'lib-btn',
          onClick: onlyFavorites ? () => changeCategory('all') : clearFilters
        }, noFavorites ? libAssetsTextPair('Voir tous les médias', 'See all media') : libAssetsTextPair('Effacer les filtres', 'Clear filters'))))
  } else {
    content = grid
  }

  let detail = null
  if (selected) {
    const factsRows = []
    const dims = libAssetsDims(selectedFacts)
    const seconds = Number(selectedFacts.duration)
    const time = Number.isFinite(seconds) && seconds > 0 ? libAssetsTime(seconds) : ''
    if (dims) factsRows.push([libAssetsTextPair('Dimensions', 'Dimensions'), dims])
    if (time) factsRows.push([libAssetsTextPair('Durée', 'Duration'), time])
    if (selected.kind === 'video' && typeof selectedFacts.hasAudio === 'boolean') {
      factsRows.push([libAssetsTextPair('Son', 'Sound'), selectedFacts.hasAudio ? libAssetsTextPair('Présent', 'Available') : libAssetsTextPair('Absent', 'None')])
    }
    factsRows.push([libAssetsTextPair('Type', 'Type'), mediaKind(selected.kind)])
    factsRows.push([libAssetsTextPair('Taille', 'Size'), bytes(selected.size)])
    const trackOptions = libAssetsTrackOptions(selected.kind)
    const chosenTrack = selected.kind === 'audio' ? track : 'v1'
    const addingSelected = adding === selected.id
    detail = h('aside', { className: 'lib-detail', 'aria-label': libAssetsTextPair('Détails du média', 'Media details') },
      h('div', { className: 'lib-detailhead' },
        h('span', { className: 'lib-eyebrow' }, libAssetsTextPair('Aperçu', 'Preview')),
        h('button', {
          type: 'button',
          className: 'lib-close',
          title: libAssetsTextPair('Fermer', 'Close'),
          'aria-label': libAssetsTextPair('Fermer l’aperçu', 'Close preview'),
          onClick: () => setSelectedId(null)
        }, icon(libAssetsIcons.x, 18))),
      h('div', { className: 'lib-detailpreview' },
        selectedSource
          ? h(Preview, { key: selected.id, item: selected, src: selectedSource })
          : h('p', { className: 'lib-empty-hint' }, libAssetsTextPair('Aperçu indisponible.', 'Preview unavailable.'))),
      h('div', { className: 'lib-detailname' },
        h('strong', { dir: 'auto' }, selected.name),
        h('span', null, [mediaKind(selected.kind), bytes(selected.size)].filter(Boolean).join(' · '))),
      factsRows.length ? h('dl', { className: 'lib-facts' }, factsRows.map((row, index) => h('div', { className: 'lib-factrow', key: index },
        h('dt', null, row[0]),
        h('dd', null, row[1])))) : null,
      trackOptions.length ? h('div', {
        className: 'lib-trackbox',
        role: 'group',
        'aria-label': libAssetsTextPair('Piste audio cible', 'Target audio track')
      },
      h('span', { className: 'lib-label' }, libAssetsTextPair('Piste audio', 'Audio track')),
      h('div', { className: 'lib-trackopts' }, trackOptions.map(option => h('button', {
        key: option.id,
        type: 'button',
        className: 'lib-track' + (track === option.id ? ' on' : ''),
        'aria-pressed': track === option.id,
        style: { '--lib-track': option.css },
        onClick: () => setTrack(option.id)
      }, h('i', { 'aria-hidden': true }), h('span', null, option.label))))) : null,
      h('button', {
        type: 'button',
        className: 'lib-add' + (addingSelected ? ' lib-adding' : ''),
        disabled: working || anyAdding,
        onClick: () => addItem(selected, chosenTrack)
      }, icon(addingSelected ? libAssetsIcons.spinner : libAssetsIcons.plus, 18),
      h('span', null, addingSelected ? libAssetsTextPair('Ajout en cours…', 'Adding…') : libAssetsTextPair('Ajouter à la timeline', 'Add to timeline'))))
  }

  return h('div', {
    className: 'sv7 lib-page',
    'data-view': 'assets',
    onDragEnter,
    onDragOver,
    onDragLeave,
    onDrop
  },
    h('style', null, libAssetsStyle),
    picker(filePick, runImport),
    h('div', { className: 'lib-shell' },
      rail,
      h('main', {
        className: 'lib-main',
        'aria-busy': uploading || undefined
      },
      header,
      toolbar,
      countbar,
      status,
      content)),
    detail,
    dragged && h('div', { className: 'v-destinations' },
      h('strong', null, libAssetsTextPair('Ajouter en fin de piste', 'Append to track')),
      targets.map(lane => h('button', { type: 'button', key: lane,
        onDragOver: event => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' },
        onDrop: event => {
          event.preventDefault(); event.stopPropagation(); setDraggingId(null)
          if (event.dataTransfer.getData(libAssetsMediaMime) === dragged.id) addItem(dragged, lane)
        }, onClick: () => addItem(dragged, lane)
      }, libAssetsTrackName(lane)))),
    drag ? h('div', { className: 'lib-drop', role: 'status', 'aria-live': 'polite' },
      h('span', { className: 'lib-dropicon' }, icon(libAssetsIcons.upload, 26)),
      h('strong', null, libAssetsTextPair('Dépose tes fichiers ici', 'Drop your files here')),
      h('span', null, libAssetsTextPair('Vidéos, images ou sons · un ou plusieurs fichiers', 'Videos, images or audio · one or more files'))) : null)
}
