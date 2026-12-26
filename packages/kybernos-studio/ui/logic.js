const logicTextPair = (fr, en) => kt(fr, en)
const hz = 240000
const stepOf = p => hz * p.fps.den / p.fps.num
const endOf = c => c.start + c.duration
const lengthOf = clips => clips.reduce((n, c) => Math.max(n, endOf(c)), 0)
const realId = id => id.replace(/^sound_/, '')
const timeText = t => duration(t).replace(/^00:/, '')
function editorUrl (id, scope, job) {
  if (!id || !scope) throw new Error('workspace_changed')
  return '/kybernos-studio/editor?project=' + encodeURIComponent(id) + '&scope=' + encodeURIComponent(scope) + (job ? '&download=' + encodeURIComponent(job) : '')
}
async function editorCall (id, scope, body, signal) {
  const res = await fetch(editorUrl(id, scope), {
    method: body ? 'POST' : 'GET', signal, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: body ? { 'Content-Type': 'application/json', 'X-Studio-Scope': scope } : {}, body: body ? JSON.stringify(body) : undefined
  })
  if (res.status === 401) throw new Error('unauthorized')
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.ok) throw new Error(data?.error || 'unavailable')
  if (!data.info && !data.job && !data.item && (data.project?.id !== id || !Number.isInteger(data.rev))) throw new Error('invalid_response')
  return data
}
function errorText (code) {
  switch (code) {
    case 'hash_unavailable': return logicTextPair('Vérification indisponible. Ouvre Studio sur cet ordinateur ou en HTTPS.', 'Verification unavailable. Open Studio locally or over HTTPS.')
    case 'portable_too_large': return logicTextPair('Copie trop volumineuse. Limite : 40 Mio avec les médias ou 900 Kio de montage.', 'Backup too large. Limit: 40 MiB including media, or 900 KiB of timeline data.')
    case 'invalid_project': case 'invalid_backup': case 'unsupported_backup': return logicTextPair('Choisis une copie de projet créée avec Studio 0.3.', 'Choose a project backup created with Studio 0.3.')
    case 'restore_failed': case 'portable_corrupt': case 'media_changed': return logicTextPair('Copie incomplète ou endommagée. Vérifie le fichier et les médias.', 'Incomplete or damaged copy. Check the backup and media.')
    case 'invalid_export': return logicTextPair('La plage de rendu doit rester dans les limites du film.', 'The render range must be within the movie.')
    case 'stale_revision': return logicTextPair('Ce montage a changé. Actualise pour reprendre sur la dernière version.', 'This edit has changed. Refresh to open the latest revision.')
    case 'locked': return logicTextPair('Déverrouille d’abord la piste ou celle du clip lié.', 'Unlock the track or its linked track first.')
    case 'overlap': case 'invalid_swap': return logicTextPair('Les clips se chevaucheraient. Choisis un espace libre.', 'Clips would overlap. Choose an empty space.')
    case 'invalid_fade': case 'cut_in_fade': return logicTextPair('Réduis d’abord les fondus de ce clip.', 'Shorten the fades on this clip first.')
    case 'wrong_track': return logicTextPair('Dépose le média sur une piste compatible.', 'Drop the media onto a compatible track.')
    case 'invalid_cut': case 'off_frame': case 'invalid_range': case 'source_bounds': case 'invalid_time': return logicTextPair('Vérifie les limites du clip et sa durée.', 'Check clip boundaries and duration.')
    case 'probe_failed': case 'invalid_asset': return logicTextPair('Durée ou piste illisible. Essaie un autre fichier.', 'Unreadable duration or stream. Try another file.')
    case 'missing_media': case 'media_not_found': return logicTextPair('Original manquant. Réimporte le même fichier dans Assets.', 'Missing original. Reimport the same file in Assets.')
    case 'invalid_meta': return logicTextPair('Vérifie le texte et les repères de temps.', 'Check the text and time markers.')
    case 'ffmpeg_unavailable': return logicTextPair('FFmpeg est requis sur cet ordinateur pour analyser et exporter les médias.', 'FFmpeg is required on this computer to analyze and export media.')
    case 'render_failed': case 'export_failed': return logicTextPair('Le rendu a échoué. Vérifie les médias, les polices et l’espace disponible.', 'Rendering failed. Check source files, fonts and free space.')
    case 'export_busy': case 'probe_busy': return logicTextPair('Un autre traitement est en cours. Réessaie bientôt.', 'Another job is running. Please retry shortly.')
    case 'request_too_large': case 'export_limit': return logicTextPair('Montage trop long ou complexe. Choisis un extrait.', 'Project too long or complex. Choose a shorter section.')
    case 'unchanged': return logicTextPair('Aucune modification.', 'No change.')
    default: return message(code)
  }
}
// Plan one atomic insertion. Keep long, unrelated tracks from pushing video downstream.
function placement (project, item, info, trackId, at, uid = () => crypto.randomUUID()) {
  const commands = [], frame = stepOf(project), visual = item.kind !== 'audio'
  if ((trackId === 'v1') !== visual) throw new Error('wrong_track')
  const available = project.assets.find(a => a.id === item.id)?.duration ?? Math.round(info?.duration * hz)
  const span = item.kind === 'image' ? 24 * 3600 * hz : available
  const len = item.kind === 'image' ? Math.round(5 * hz / frame) * frame : visual ? Math.floor(span / frame) * frame : span
  if (!Number.isSafeInteger(len) || len <= 0 || span > hz * 86400) throw new Error('invalid_asset')
  const start = at == null ? lengthOf(project.clips.filter(c => c.trackId === trackId)) : Math.max(0, Math.round(at / (visual ? frame : 5)) * (visual ? frame : 5))
  const free = lane => !project.tracks.some(t => t.id === lane && t.locked) && !project.clips.some(c => c.trackId === lane && start < endOf(c) && start + len > c.start)
  function place (assetId, kind, lane) {
    if (!project.assets.some(a => a.id === assetId)) commands.push({ type: 'asset.add', id: assetId, kind, duration: span })
    if (!project.tracks.some(t => t.id === lane)) commands.push({ type: 'track.addAudio', id: lane })
    const id = uid()
    commands.push({ type: 'clip.place', id, trackId: lane, assetId, start, duration: len, offset: 0 })
    return id
  }
  const id = place(item.id, item.kind, trackId)
  if (item.kind === 'video' && info?.hasAudio) {
    const lane = ['a1', ...project.tracks.filter(t => t.kind === 'audio' && !['a2', 'a3'].includes(t.id)).map(t => t.id)].find(free) || 'audio_' + uid()
    const otherId = place('sound_' + item.id, 'audio', lane)
    commands.push({ type: 'clip.link', id, otherId })
  }
  return { commands, id, start }
}
