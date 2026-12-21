const rcTextPair = (fr, en) => kt(fr, en)
        /* rc:pure-start */
        const rcTICKS = 240000
        const rcMAX_COMMANDS = 20
        const rcTRAILER_MAX = 20 * rcTICKS

        const rcFail = code => { throw Object.assign(new Error(code), { code }) }

        const rcRequireProject = project => {
          if (!project || typeof project !== 'object' || !project.fps ||
            !Array.isArray(project.assets) || !Array.isArray(project.tracks) || !Array.isArray(project.clips)) rcFail('invalid_project')
          return project
        }

        const rcFrameTicks = fps => {
          if (!fps || typeof fps !== 'object' || !Number.isInteger(fps.num) || !Number.isInteger(fps.den) ||
            fps.den < 1 || fps.den > 1001 || fps.num < fps.den || fps.num > fps.den * 240 ||
            (rcTICKS * fps.den) % fps.num !== 0) rcFail('unsupported_rate')
          const frame = rcTICKS * fps.den / fps.num
          if (!Number.isSafeInteger(frame) || frame <= 0) rcFail('unsupported_rate')
          return frame
        }

        const rcMaps = project => ({
          tracks: new Map(project.tracks.map(row => [row.id, row])),
          clips: new Map(project.clips.map(row => [row.id, row])),
          assets: new Map(project.assets.map(row => [row.id, row]))
        })

        const rcFreshId = (used, prefix) => {
          let n = 1
          while (true) {
            const id = 'rc_' + prefix + '_' + n++
            if (!used.has(id)) { used.add(id); return id }
          }
        }

        const rcEditablePair = (clip, maps) => {
          const track = maps.tracks.get(clip.trackId)
          if (!track) rcFail('invalid_project')
          if (track.locked) rcFail('locked')
          if (clip.linkedId === null || clip.linkedId === undefined) return null
          const peer = maps.clips.get(clip.linkedId)
          if (!peer || peer.linkedId !== clip.id) rcFail('invalid_project')
          const peerTrack = maps.tracks.get(peer.trackId)
          if (!peerTrack) rcFail('invalid_project')
          if (peerTrack.locked) rcFail('locked')
          return peer
        }

        /* rc:pure-end */

        /* rc:builders-start */
        const rcPlanDuck = (project, selectedId) => {
          rcRequireProject(project)
          const maps = rcMaps(project)
          const selected = selectedId ? maps.clips.get(selectedId) : null
          if (!selected) rcFail('no_selection')
          const voiceTrack = maps.tracks.get(selected.trackId)
          if (!voiceTrack) rcFail('invalid_project')
          if (voiceTrack.kind === 'audio') {
            if (maps.assets.get(selected.assetId)?.kind !== 'audio') rcFail('voice_required')
          } else if (voiceTrack.kind === 'video') {
            if (!selected.linkedId) rcFail('voice_required')
            const peer = maps.clips.get(selected.linkedId)
            if (!peer || peer.linkedId !== selected.id || maps.tracks.get(peer.trackId)?.kind !== 'audio') rcFail('voice_required')
            if (maps.assets.get(selected.assetId)?.kind !== 'video' || maps.assets.get(peer.assetId)?.kind !== 'audio') rcFail('voice_required')
          } else rcFail('voice_required')

          const start = selected.start
          const end = start + selected.duration
          if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start) rcFail('invalid_project')

          const used = new Set([
            ...project.assets.map(row => row.id),
            ...project.tracks.map(row => row.id),
            ...project.clips.map(row => row.id)
          ])
          const commands = []
          const changes = []
          let cutCount = 0
          const overlapping = project.clips.filter(clip => {
            if (clip.id === selected.id || clip.id === selected.linkedId) return false
            const track = maps.tracks.get(clip.trackId)
            if (!track || track.kind !== 'audio') return false
            return clip.start < end && clip.start + clip.duration > start
          }).sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))

          for (const background of overlapping) {
            const track = maps.tracks.get(background.trackId)
            if (!track) rcFail('invalid_project')
            if (track.muted || track.gain === 0 || background.gain === 0) continue
            if (track.locked) rcFail('locked')
            const peer = rcEditablePair(background, maps)
            const left = Math.max(background.start, start)
            const right = Math.min(background.start + background.duration, end)
            if (!(left < right)) continue

            const boundary = []
            if (background.start < left && left < background.start + background.duration) boundary.push(left)
            if (background.start < right && right < background.start + background.duration && !boundary.includes(right)) boundary.push(right)
            boundary.sort((a, b) => a - b)

            // Check each split piece, then the fades along the sequential cuts the engine will make.
            const minimum = rcTICKS / 48000
            let cursor = background.start
            for (const edge of [...boundary, background.start + background.duration]) {
              if (edge - cursor < minimum) rcFail('cut_too_short')
              cursor = edge
            }
            let runStart = background.start
            let runFadeIn = background.fadeIn
            const runEnd = background.start + background.duration
            const runFadeOut = background.fadeOut
            for (const at of boundary) {
              if (at - runStart < runFadeIn || runEnd - at < runFadeOut) rcFail('cut_in_fade')
              runStart = at
              runFadeIn = 0
            }
            if (peer && boundary.length) {
              const frame = rcFrameTicks(project.fps)
              for (const at of boundary) if ((at - background.start) % frame !== 0) rcFail('linked_cut_not_aligned')
            }

            let active = background.id
            let firstRight = null
            for (const at of boundary) {
              const rightId = rcFreshId(used, 'dsk')
              const command = { type: 'clip.split', id: active, at, rightId }
              if (peer) command.peerRightId = rcFreshId(used, 'dsp')
              commands.push(command)
              active = rightId
              if (firstRight === null) firstRight = rightId
              if (commands.length > rcMAX_COMMANDS) rcFail('too_many_commands')
            }
            const target = boundary.length === 0 || left === background.start ? background.id : firstRight
            commands.push({ type: 'clip.gain', id: target, gain: background.gain / 2 })
            if (commands.length > rcMAX_COMMANDS) rcFail('too_many_commands')
            cutCount += boundary.length
            changes.push({
              clipId: background.id, targetId: target, trackId: background.trackId,
              start: left, end: right, before: background.gain, after: background.gain / 2,
              cuts: boundary.length, linked: Boolean(peer)
            })
          }

          if (changes.length === 0) rcFail('no_music')
          return { kind: 'duck', commands, changes, cutCount, voice: { id: selected.id, start, end }, duration: selected.duration }
        }

        const rcAllocateFrames = (count, originalFrames, maxFrames) => {
          const allocations = new Array(count).fill(0)
          const open = new Set()
          for (let i = 0; i < count; i++) if (originalFrames[i] > 0) open.add(i)
          let remaining = Math.min(maxFrames, originalFrames.reduce((sum, n) => sum + n, 0))
          while (remaining > 0 && open.size > 0) {
            const share = Math.max(1, Math.floor(remaining / open.size))
            let moved = false
            for (const i of [...open]) {
              if (remaining <= 0) break
              const take = Math.min(share, originalFrames[i] - allocations[i], remaining)
              if (take > 0) { allocations[i] += take; remaining -= take; moved = true }
              if (allocations[i] >= originalFrames[i]) open.delete(i)
            }
            if (!moved) break
          }
          return allocations
        }

        const rcPlanTrailer = (project, selectedId, time = 0) => {
          rcRequireProject(project)
          const maps = rcMaps(project)
          const frame = rcFrameTicks(project.fps)
          const videoTrack = project.tracks.find(track => track.kind === 'video')
          if (!videoTrack) rcFail('invalid_project')
          const videos = project.clips
            .filter(clip => clip.trackId === videoTrack.id && maps.assets.get(clip.assetId)?.kind === 'video')
            .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))
          if (videos.length === 0) rcFail('no_video')

          const maxFrames = Math.floor(rcTRAILER_MAX / frame)
          const chosen = videos.slice(0, 5)
          const originalFrames = chosen.map(clip => {
            if (!Number.isSafeInteger(clip.duration) || clip.duration % frame !== 0) rcFail('invalid_project')
            return clip.duration / frame
          })
          const allocations = rcAllocateFrames(chosen.length, originalFrames, maxFrames)
          const chosenById = new Map(chosen.map((clip, i) => [clip.id, allocations[i]]))
          const selectedIds = new Set(chosen.map(clip => clip.id))
          const linkedAudio = new Set(chosen.map(clip => clip.linkedId).filter(Boolean))
          const coveredAudio = new Set()
          const commands = []
          let dropped = 0

          for (const clip of project.clips) {
            const track = maps.tracks.get(clip.trackId)
            if (!track) rcFail('invalid_project')
            if (track.kind !== 'video' || selectedIds.has(clip.id)) continue
            rcEditablePair(clip, maps)
            commands.push({ type: 'clip.lift', id: clip.id })
            dropped += 1 + (clip.linkedId ? 1 : 0)
            if (clip.linkedId) coveredAudio.add(clip.linkedId)
          }
          for (const clip of project.clips) {
            const track = maps.tracks.get(clip.trackId)
            if (!track || track.kind !== 'audio') continue
            if (linkedAudio.has(clip.id) || coveredAudio.has(clip.id)) continue
            rcEditablePair(clip, maps)
            commands.push({ type: 'clip.lift', id: clip.id })
            dropped += 1
          }

          let cursor = 0
          let linkedCount = 0
          const excerpts = []
          chosen.forEach((clip, i) => {
            const duration = allocations[i] * frame
            if (duration <= 0) rcFail('invalid_project')
            rcEditablePair(clip, maps)
            if (clip.linkedId) linkedCount += 1
            if (duration < clip.duration) commands.push({ type: 'clip.trim', id: clip.id, start: clip.start, duration })
            if (cursor !== clip.start) commands.push({ type: 'clip.move', id: clip.id, start: cursor })
            excerpts.push({
              id: clip.id, order: i + 1, start: cursor, end: cursor + duration, duration,
              excerptStart: clip.start, excerptEnd: clip.start + duration,
              sourceEnd: clip.start + clip.duration
            })
            cursor += duration
          })

          if (commands.length === 0) rcFail('no_change')
          if (commands.length <= rcMAX_COMMANDS) {
            return {
              kind: 'trailer', mode: 'trailer', commands, excerpts, duration: cursor,
              dropped, linkedAudio: linkedCount
            }
          }

          // Safe fallback: trim one excerpt in place, with no rearrangement or deletion.
          const selectedVideo = selectedId ? videos.find(clip => clip.id === selectedId) || null : null
          const underTime = videos.find(clip => clip.start <= time && time < clip.start + clip.duration) || null
          const candidates = []
          for (const clip of [selectedVideo, underTime, ...chosen, ...videos]) {
            if (clip && !candidates.includes(clip)) candidates.push(clip)
          }
          let sawLocked = false
          for (const clip of candidates) {
            const totalFrames = clip.duration / frame
            if (!Number.isSafeInteger(totalFrames) || totalFrames <= 0) continue
            const frames = chosenById.has(clip.id)
              ? chosenById.get(clip.id)
              : rcAllocateFrames(1, [totalFrames], maxFrames)[0]
            if (!(frames > 0 && frames < totalFrames)) continue
            try { rcEditablePair(clip, maps) } catch (error) {
              if (error?.code === 'locked') { sawLocked = true; continue }
              throw error
            }
            const duration = frames * frame
            return {
              kind: 'trailer', mode: 'excerpt', commands: [{ type: 'clip.trim', id: clip.id, start: clip.start, duration }],
              duration, dropped: 0, linkedAudio: clip.linkedId ? 1 : 0, excerpts: [],
              excerpt: { id: clip.id, start: clip.start, end: clip.start + duration, duration, sourceEnd: clip.start + clip.duration }
            }
          }
          if (sawLocked) rcFail('locked')
          rcFail('excerpt_unavailable')
        }

        const rcRevisionOf = project => {
          if (!project || typeof project !== 'object') return ''
          const revision = project.rev ?? project.revision ?? project.updatedAt
          if (revision !== undefined && revision !== null) return String(revision)
          return JSON.stringify({
            id: project.id, title: project.title, fps: project.fps,
            assets: (project.assets || []).map(asset => [asset.id, asset.kind, asset.duration]),
            tracks: (project.tracks || []).map(track => [track.id, track.kind, track.locked, track.gain, track.muted]),
            clips: (project.clips || []).map(clip => [clip.id, clip.trackId, clip.assetId, clip.start, clip.offset, clip.duration, clip.linkedId, clip.gain, clip.fadeIn, clip.fadeOut])
          })
        }
        /* rc:builders-end */

        const rcSeconds = (ticks, comma = '.') => {
          const value = Math.round((Number(ticks) || 0) / rcTICKS * 10) / 10
          return String(value).replace('.', comma) + ' s'
        }

        const rcGainText = (gain, comma, translate) => String(Math.round(gain * 1000) / 10).replace('.', comma) + translate(' %', '%')

        const rcMessage = (error, translate) => {
          const rcTextPair = (fr, en) => translate(fr, en)
          const code = typeof error === 'string' ? error : (error?.code || error?.message || '')
          if (code === 'no_selection' || code === 'voice_required') return rcTextPair('Sélectionne une réplique audio sur la timeline, ou une vidéo avec son lié.', 'Select an audio reply on the timeline, or a video with linked audio.')
          if (code === 'no_music') return rcTextPair('Aucun son de fond ne chevauche cette réplique.', 'No background audio overlaps this reply.')
          if (code === 'too_many_commands') return rcTextPair('Cette recette dépasse la limite de 20 commandes. Choisis une réplique plus courte ou moins de pistes à baisser.', 'This recipe exceeds the 20-command limit. Select a shorter reply or fewer audio lanes to lower.')
          if (code === 'no_video') return rcTextPair('Ajoute au moins un clip vidéo sur la timeline pour créer une bande-annonce.', 'Add at least one video clip to the timeline to create a trailer.')
          if (code === 'no_change') return rcTextPair('Le montage correspond déjà à cette recette : rien à modifier.', 'The edit already matches this recipe: nothing to change.')
          if (code === 'excerpt_unavailable') return rcTextPair('La timeline dépasse 20 commandes et aucun extrait ne peut être raccourci sans risque. Raccourcis un plan manuellement, puis réessaie.', 'The timeline needs more than 20 commands and no excerpt can safely be shortened. Trim a clip manually, then try again.')
          if (code === 'locked') return rcTextPair('Une piste concernée est verrouillée. Déverrouille-la puis réessaie.', 'A relevant track is locked. Unlock it, then try again.')
          if (code === 'cut_in_fade') return rcTextPair('Un fondu traverse la limite de la réplique. Ajuste les fondus du son de fond, puis réessaie.', 'A fade crosses the reply boundary. Adjust the background audio fades, then try again.')
          if (code === 'linked_cut_not_aligned') return rcTextPair('Le son lié à une vidéo ne peut pas être coupé exactement sur cette limite sans désaligner les images. Choisis une réplique alignée sur les images.', 'Audio linked to video cannot be cut exactly at this boundary without breaking frame alignment. Select a reply aligned to video frames.')
          if (code === 'cut_too_short') return rcTextPair('La réplique touche le bord d’un son trop près pour une découpe propre. Déplace légèrement la réplique.', 'The reply touches an audio edge too closely for a clean cut. Move the reply slightly.')
          if (code === 'stale_revision' || code === 'revision_changed') return rcTextPair('Le projet a changé depuis l’aperçu. Relance la recette pour recalculer les modifications.', 'The project changed since the preview. Run the recipe again to recalculate the edits.')
          if (code === 'invalid_preview' || code === 'invalid_response' || code === 'preview_unavailable') return rcTextPair('L’aperçu n’est pas disponible pour le moment. Réessaie dans un instant.', 'Preview is not available right now. Try again shortly.')
          if (code === 'commit_refused') return rcTextPair('L’application n’a pas été confirmée : le montage a peut-être changé. Rien n’a été appliqué par cette recette. Relance l’aperçu pour vérifier.', 'The apply was not confirmed: the edit may have changed. This recipe applied nothing. Run the preview again to check.')
          if (code === 'unsupported_command' || code === 'batch_size' || code === 'invalid_fields' || code === 'invalid_time' || code === 'off_frame' || code === 'overlap' || code === 'source_bounds' || code === 'invalid_gain' || code === 'invalid_split_ids') return rcTextPair('Le moteur a refusé cette modification : la timeline a changé ou la structure du projet n’est pas compatible.', 'The engine refused this edit: the timeline changed or the project structure is not compatible.')
          return rcTextPair('La recette n’a pas pu aboutir. Réessaie ou choisis une autre recette.', 'The recipe could not complete. Try again or choose another recipe.')
        }

        const rcStyle = `
          .sv7 .rc-shell{display:grid;gap:12px;min-width:0;background:var(--s-bg);color:var(--s-text);font-size:13px;line-height:1.45}
          .sv7 .rc-shell *{box-sizing:border-box}
          .sv7 .rc-sub{margin:0;color:var(--s-dim);font-size:12px;line-height:1.45;overflow-wrap:anywhere}
          .sv7 .rc-card{appearance:none;border:1px solid var(--s-line);border-radius:12px;background:var(--s-panel);color:var(--s-text);padding:12px;width:100%;min-width:0;display:grid;gap:8px;text-align:left;font:inherit;cursor:pointer}
          .sv7 .rc-card:hover:not(:disabled){background:var(--s-hover);border-color:var(--s-accent)}
          .sv7 .rc-card:disabled,.sv7 .rc-btn:disabled{opacity:.55;cursor:default}
          .sv7 .rc-cardhead{display:flex;align-items:center;gap:8px;min-width:0}
          .sv7 .rc-cardhead svg{flex:none;color:var(--s-accent)}
          .sv7 .rc-cardhead strong{font-size:13px;line-height:1.35;overflow-wrap:anywhere}
          .sv7 .rc-hint{color:var(--s-dim);font-size:11px;line-height:1.4;overflow-wrap:anywhere}
          .sv7 .rc-btn{appearance:none;border:1px solid var(--s-line);border-radius:10px;background:var(--s-panel);color:var(--s-text);font:inherit;font-size:12px;font-weight:600;min-height:36px;padding:7px 11px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:0;white-space:normal;text-align:center}
          .sv7 .rc-btn:hover:not(:disabled){background:var(--s-hover)}
          .sv7 .rc-btn.prime,.sv7 .rc-btn.prime:hover:not(:disabled){background:var(--s-accent);color:var(--s-ink);border-color:transparent}
          .sv7 .rc-btn:focus-visible,.sv7 .rc-card:focus-visible{outline:2px solid var(--s-accent);outline-offset:2px}
          .sv7 .rc-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
          .sv7 .rc-actions .rc-btn{flex:1 1 auto}
          .sv7 .rc-steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
          .sv7 .rc-step{display:grid;gap:5px;justify-items:start;color:var(--s-dim);font-size:11px;line-height:1.25;min-width:0}
          .sv7 .rc-step.on{color:var(--s-text);font-weight:600}
          .sv7 .rc-num{display:grid;place-items:center;border:1px solid var(--s-line);border-radius:999px;width:20px;height:20px;font-size:11px;font-variant-numeric:tabular-nums;color:var(--s-text)}
          .sv7 .rc-step.on .rc-num{border-color:var(--s-accent);color:var(--s-ink);background:var(--s-accent)}
          .sv7 .rc-step.done .rc-num{border-color:var(--s-accent);color:var(--s-accent)}
          .sv7 .rc-summary{display:grid;gap:8px;min-width:0;border:1px solid var(--s-line);border-radius:12px;background:var(--s-panel);padding:12px}
          .sv7 .rc-summary strong{font-size:13px;line-height:1.35;overflow-wrap:anywhere}
          .sv7 .rc-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
          .sv7 .rc-list li{padding-top:8px;border-top:1px solid var(--s-line);min-width:0;overflow-wrap:anywhere;font-size:12px;line-height:1.45;color:var(--s-text)}
          .sv7 .rc-list li:first-child{padding-top:0;border-top:0}
          .sv7 .rc-note{margin:0;padding:10px 11px;border:1px solid var(--s-line);border-radius:10px;background:var(--s-panel);color:var(--s-text);font-size:12px;line-height:1.45;overflow-wrap:anywhere}
          .sv7 .rc-note.err,.sv7 .rc-note.ok{border-color:var(--s-accent)}
        `

        function Recipes ({ project, selected, time, preview, commit, close, busy, compare }) {
          const [phase, setPhase] = useState('idle')
          const [plan, setPlan] = useState(null)
          const [note, setNote] = useState(null)
          const runRef = useRef(0)
          const mounted = useRef(true)
          const applying = useRef(false)
          const latest = useRef({})
          latest.current = { compare, close, busy, project }
          const projectKey = rcRevisionOf(project)
          const keyRef = useRef(projectKey)
          const phaseRef = useRef(phase)
          phaseRef.current = phase
          const activeRef = useRef(false)
          activeRef.current = phase === 'loading' || phase === 'preview'
          const comma = rcTextPair(',', '.')
          const formatTime = ticks => rcSeconds(ticks, comma)
          const gainText = gain => rcGainText(gain, comma, kt)
          const selectedClip = project?.clips?.find(clip => clip.id === selected)
          const selectedTrack = selectedClip ? project?.tracks?.find(track => track.id === selectedClip.trackId) : null
          const voiceReady = Boolean(selectedClip && selectedTrack && (selectedTrack.kind === 'audio' || selectedClip.linkedId))
          const working = phase === 'loading' || phase === 'applying'
          const locked = Boolean(busy || working)

          useEffect(() => {
            mounted.current = true
            return () => {
              mounted.current = false
              runRef.current += 1
              try { latest.current.compare?.(null) } catch { /* parent may be unmounting */ }
            }
          }, [])

          useEffect(() => {
            if (keyRef.current === projectKey) return
            keyRef.current = projectKey
            if (applying.current || phaseRef.current === 'done') return
            const wasPreviewing = activeRef.current
            runRef.current += 1
            setPlan(null)
            setPhase('idle')
            if (wasPreviewing) setNote({ kind: 'info', text: rcMessage('revision_changed', kt) })
            try { latest.current.compare?.(null) } catch { /* parent may be closing */ }
          }, [projectKey])

          const backToRecipes = () => {
            if (phase === 'applying') return
            runRef.current += 1
            setPlan(null)
            setPhase('idle')
            setNote(null)
            try { latest.current.compare?.(null) } catch { /* preview only */ }
          }

          const dismiss = () => {
            if (phase === 'applying') return
            runRef.current += 1
            setPlan(null)
            setPhase('idle')
            setNote(null)
            try { latest.current.compare?.(null) } catch { /* preview only */ }
            if (typeof close === 'function') close()
          }

          const runRecipe = async kind => {
            if (locked) return
            runRef.current += 1
            const token = runRef.current
            let next
            try {
              next = kind === 'duck'
                ? rcPlanDuck(project, selected)
                : rcPlanTrailer(project, selected, typeof time === 'number' ? time : 0)
            } catch (error) {
              setPlan(null)
              setPhase('idle')
              setNote({ kind: 'error', text: rcMessage(error, kt) })
              try { latest.current.compare?.(null) } catch { /* preview only */ }
              return
            }
            const atKey = keyRef.current
            setPlan(next)
            setPhase('loading')
            setNote(null)
            try { latest.current.compare?.(null) } catch { /* preview only */ }
            try {
              if (typeof preview !== 'function') throw new Error('preview_unavailable')
              const proposed = await preview(next.commands)
              if (!mounted.current || runRef.current !== token || keyRef.current !== atKey) return
              if (!proposed || typeof proposed !== 'object' || !Array.isArray(proposed.clips) || !Array.isArray(proposed.tracks)) throw new Error('invalid_preview')
              setPhase('preview')
              try { latest.current.compare?.(proposed) } catch { throw new Error('invalid_preview') }
            } catch (error) {
              if (!mounted.current || runRef.current !== token || keyRef.current !== atKey) return
              setPlan(null)
              setPhase('idle')
              setNote({ kind: 'error', text: rcMessage(error, kt) })
              try { latest.current.compare?.(null) } catch { /* preview only */ }
            }
          }

          const applyRecipe = async () => {
            if (!plan || phase !== 'preview' || busy || applying.current) return
            if (typeof commit !== 'function') {
              setNote({ kind: 'error', text: rcMessage('commit_refused', kt) })
              return
            }
            applying.current = true
            runRef.current += 1
            const token = runRef.current
            const atKey = keyRef.current
            setPhase('applying')
            setNote(null)
            try {
              const accepted = await commit(plan.commands)
              if (!mounted.current || runRef.current !== token) return
              if (accepted === true) {
                setPhase('done')
                setNote({ kind: 'ok', text: rcTextPair('Recette appliquée au projet. Rien n’a été envoyé en ligne.', 'Recipe applied to the project. Nothing was sent online.') })
                try { latest.current.compare?.(null) } catch { /* preview only */ }
                return
              }
              setPlan(null)
              setPhase('idle')
              setNote({ kind: 'error', text: rcMessage(keyRef.current === atKey ? 'commit_refused' : 'stale_revision', kt) })
              try { latest.current.compare?.(null) } catch { /* preview only */ }
            } catch (error) {
              if (!mounted.current || runRef.current !== token) return
              setPlan(null)
              setPhase('idle')
              setNote({ kind: 'error', text: rcMessage(error, kt) })
              try { latest.current.compare?.(null) } catch { /* preview only */ }
            } finally {
              applying.current = false
            }
          }

          const currentStep = phase === 'idle' ? 1 : phase === 'done' ? 4 : phase === 'applying' ? 3 : 2
          const steps = [
            rcTextPair('Choisir', 'Choose'),
            rcTextPair('Vérifier l’aperçu', 'Review preview'),
            rcTextPair('Appliquer', 'Apply')
          ]
          const stepsNode = h('ol', { className: 'rc-steps', 'aria-label': rcTextPair('Étapes de la recette', 'Recipe steps') },
            steps.map((label, i) => h('li', {
              key: i, className: 'rc-step' + (currentStep === i + 1 ? ' on' : '') + (currentStep > i + 1 ? ' done' : ''),
              'aria-current': currentStep === i + 1 ? 'step' : undefined
            }, h('span', { className: 'rc-num', 'aria-hidden': true }, currentStep > i + 1 ? '✓' : String(i + 1)), h('span', null, label))))

          const noteNode = note && h('p', { className: 'rc-note' + (note.kind === 'error' ? ' err' : note.kind === 'ok' ? ' ok' : ''), role: note.kind === 'error' ? 'alert' : 'status' }, note.text)

          let body
          if (phase === 'idle') {
            body = h(React.Fragment, null,
              h('p', { className: 'rc-sub' }, rcTextPair('Deux recettes calculées depuis ton projet. Rien n’est appliqué avant ton accord.', 'Two recipes computed from your project. Nothing is applied before you approve.')),
              noteNode,
              busy && h('p', { className: 'rc-sub', role: 'status' }, rcTextPair('Le montage est occupé. Attends la fin de l’action en cours.', 'The edit is busy. Wait for the current action to finish.')),
              h('button', { type: 'button', className: 'rc-card', disabled: locked, onClick: () => runRecipe('duck') },
                h('span', { className: 'rc-cardhead' }, icon('M4 10v4m4-6v8m4-10v12m4-8v4', 18), h('strong', null, rcTextPair('Baisser la musique sous la réplique', 'Lower the music under the reply'))),
                h('p', { className: 'rc-sub' }, rcTextPair('La musique qui chevauche la réplique passe à moitié. Les bords sont découpés proprement si besoin.', 'Audio overlapping the reply is lowered to half. Edges are split cleanly where needed.')),
                h('span', { className: 'rc-hint' }, voiceReady ? rcTextPair('Réplique sélectionnée. Clique pour calculer l’aperçu.', 'Reply selected. Click to compute the preview.') : rcTextPair('Sélectionne d’abord une réplique audio, ou une vidéo avec son lié.', 'First select an audio reply, or a video with linked audio.'))),
              h('button', { type: 'button', className: 'rc-card', disabled: locked, onClick: () => runRecipe('trailer') },
                h('span', { className: 'rc-cardhead' }, icon('M4 5h16v14H4zM9 9l6 3-6 3z', 18), h('strong', null, rcTextPair('Bande-annonce de 20 s au plus', 'Trailer up to 20 s'))),
                h('p', { className: 'rc-sub' }, rcTextPair('Assemble jusqu’à 5 extraits vidéo à la suite, dans l’ordre de la timeline. Le son lié aux vidéos suit et reste synchronisé.', 'Assembles up to 5 video excerpts back to back, in timeline order. Linked audio follows and stays in sync.')),
                h('span', { className: 'rc-hint' }, rcTextPair('Les autres clips sont écartés de cette version ; historique et annulation restent disponibles.', 'Other clips are left out of this version; history and undo remain available.'))))
          } else {
            let summary = null
            if (plan?.kind === 'duck') {
              const changeItems = plan.changes.map((change, i) => h('li', { key: i },
                rcTextPair('Son de fond ', 'Background audio ') + (i + 1) + ' · ' + formatTime(change.start) + ' → ' + formatTime(change.end),
                h('br'),
                rcTextPair('Niveau du clip : ', 'Clip level: ') + gainText(change.before) + ' → ' + gainText(change.after) +
                  (change.cuts ? rcTextPair(' · découpé autour de la réplique', ' · split around the reply') : '') +
                  (change.linked ? rcTextPair(' · paire liée conservée', ' · linked pair preserved') : '')))
              summary = h('div', { className: 'rc-summary' },
                h('strong', null, rcTextPair('Baisser la musique sous la réplique', 'Lower the music under the reply')),
                h('p', { className: 'rc-sub' }, rcTextPair('Réplique : ', 'Reply: ') + formatTime(plan.voice.start) + ' → ' + formatTime(plan.voice.end)),
                h('ol', { className: 'rc-list' }, changeItems),
                h('p', { className: 'rc-sub' }, plan.commands.length + rcTextPair(' commande(s) · aperçu sans modification', ' command(s) · preview with no changes yet')))
            } else if (plan?.kind === 'trailer' && plan.mode === 'trailer') {
              const excerptItems = plan.excerpts.map(excerpt => h('li', { key: excerpt.id },
                rcTextPair('Extrait ', 'Excerpt ') + excerpt.order + ' · ' + formatTime(excerpt.start) + ' → ' + formatTime(excerpt.end),
                h('br'),
                rcTextPair('Source : ', 'Source: ') + formatTime(excerpt.excerptStart) + ' → ' + formatTime(excerpt.excerptEnd) +
                  (excerpt.duration < excerpt.sourceEnd - excerpt.excerptStart ? rcTextPair(' · raccourci', ' · shortened') : rcTextPair(' · entier', ' · full'))))
              summary = h('div', { className: 'rc-summary' },
                h('strong', null, rcTextPair('Bande-annonce : extraits vidéo', 'Trailer: video excerpts')),
                h('p', { className: 'rc-sub' }, rcTextPair('Durée finale : ', 'Final duration: ') + formatTime(plan.duration) + rcTextPair(' (20 s au plus)', ' (up to 20 s)')),
                h('ol', { className: 'rc-list' }, excerptItems),
                h('p', { className: 'rc-sub' }, (plan.linkedAudio ? rcTextPair('Son lié conservé et synchronisé. ', 'Linked audio kept in sync. ') : '') +
                  rcTextPair('Clips écartés de cette version : ', 'Clips left out of this version: ') + plan.dropped + '.'),
                h('p', { className: 'rc-sub' }, plan.commands.length + rcTextPair(' commande(s) · aperçu sans modification', ' command(s) · preview with no changes yet')))
            } else if (plan?.kind === 'trailer' && plan.mode === 'excerpt') {
              summary = h('div', { className: 'rc-summary' },
                h('strong', null, rcTextPair('Alternative sûre : extrait simple', 'Safe fallback: simple excerpt')),
                h('p', { className: 'rc-sub' }, rcTextPair('La timeline demande plus de 20 commandes pour une bande-annonce complète. Seul un extrait est raccourci, à sa place, sans déplacer ni retirer les autres clips.', 'The timeline needs more than 20 commands for a full trailer. Only one excerpt is shortened in place; other clips stay put.')),
                h('p', { className: 'rc-sub' }, rcTextPair('Extrait : ', 'Excerpt: ') + formatTime(plan.excerpt.start) + ' → ' + formatTime(plan.excerpt.end) + rcTextPair(' · durée ', ' · duration ') + formatTime(plan.excerpt.duration) +
                  (plan.linkedAudio ? rcTextPair(' · son lié synchronisé', ' · linked audio in sync') : '')),
                h('p', { className: 'rc-sub' }, plan.commands.length + rcTextPair(' commande(s) · aperçu sans modification', ' command(s) · preview with no changes yet')))
            }

            const actions = phase === 'done'
              ? h('div', { className: 'rc-actions' },
                h('button', { type: 'button', className: 'rc-btn', onClick: backToRecipes }, rcTextPair('Autre recette', 'Another recipe')),
                h('button', { type: 'button', className: 'rc-btn prime', onClick: dismiss }, rcTextPair('Fermer', 'Close')))
              : h('div', { className: 'rc-actions' },
                h('button', { type: 'button', className: 'rc-btn', disabled: phase === 'applying', onClick: backToRecipes }, rcTextPair('← Autres recettes', '← Other recipes')),
                h('button', { type: 'button', className: 'rc-btn prime', disabled: Boolean(busy) || phase !== 'preview', onClick: applyRecipe },
                  phase === 'applying' ? rcTextPair('Application…', 'Applying…') : phase === 'loading' ? rcTextPair('Calcul de l’aperçu…', 'Computing preview…') : rcTextPair('Appliquer au montage', 'Apply to edit')))

            body = h(React.Fragment, null,
              summary,
              phase === 'loading' && h('p', { className: 'rc-sub', role: 'status' }, rcTextPair('Calcul de l’aperçu sans modifier le projet…', 'Computing the preview without changing the project…')),
              noteNode,
              actions)
          }

          return h(React.Fragment, null,
            h('style', { key: 'rc-style' }, rcStyle),
            h('div', { className: 'rc-shell', 'aria-label': rcTextPair('Recettes locales', 'Local recipes'), 'aria-busy': working }, stepsNode, body))
        }
