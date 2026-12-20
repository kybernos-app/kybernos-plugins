const ntTextPair = (fr, en) => kt(fr, en)
      // nt-pure:start
      const NT_TICKS = 240000
      const NT_ASPECTS = ['16:9', '9:16', '1:1']
      const NT_BOX_UNITS = 10000
      const NT_DRAG_EPS = 0.008
      const NT_POINT_BOX = 0.02
      const NT_NOTE_TEXT = 4000
      const NT_CAPTION_TEXT = 1000
      const NT_ID = /^[A-Za-z0-9_-]{1,96}$/
      const ntClamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
      const ntNumeric = value => {
        if (typeof value === 'number') return Number.isFinite(value) ? value : null
        if (typeof value === 'string' && value.trim() !== '') {
          const n = Number(value.trim().replace(',', '.'))
          return Number.isFinite(n) ? n : null
        }
        return null
      }
      const ntTicks = value => {
        const n = ntNumeric(value)
        if (n === null) return 0
        const ticks = Math.round(n)
        return Number.isSafeInteger(ticks) && ticks >= 0 ? ticks : 0
      }
      const ntParseSeconds = value => {
        const n = ntNumeric(value)
        if (n === null || n < 0) return null
        const ticks = Math.round(n * NT_TICKS)
        return Number.isSafeInteger(ticks) ? ticks : null
      }
      const ntSecondsInput = ticks => String(Math.round((ntTicks(ticks) / NT_TICKS) * 1000) / 1000)
      const ntClock = ticks => {
        const tenths = Math.round(ntTicks(ticks) / (NT_TICKS / 10))
        const h = Math.floor(tenths / 36000)
        const m = Math.floor(tenths / 600) % 60
        const s = Math.floor(tenths / 10) % 60
        const t = tenths % 10
        const base = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + t
        return h > 0 ? String(h).padStart(2, '0') + ':' + base : base
      }
      const ntBox = value => {
        if (!Array.isArray(value) || value.length !== 4) return null
        const nums = value.map(ntNumeric)
        if (nums.some(n => n === null)) return null
        const xi = Math.round(ntClamp(nums[0], 0, 1) * NT_BOX_UNITS)
        const yi = Math.round(ntClamp(nums[1], 0, 1) * NT_BOX_UNITS)
        const wi = Math.max(0, Math.min(Math.round(ntClamp(nums[2], 0, 1 - xi / NT_BOX_UNITS) * NT_BOX_UNITS), NT_BOX_UNITS - xi))
        const hi = Math.max(0, Math.min(Math.round(ntClamp(nums[3], 0, 1 - yi / NT_BOX_UNITS) * NT_BOX_UNITS), NT_BOX_UNITS - yi))
        return [xi / NT_BOX_UNITS, yi / NT_BOX_UNITS, wi / NT_BOX_UNITS, hi / NT_BOX_UNITS]
      }
      const ntStrictBox = value => {
        const b = ntBox(value)
        if (!b) return null
        const x = Math.round(b[0] * NT_BOX_UNITS)
        const y = Math.round(b[1] * NT_BOX_UNITS)
        const w = Math.round(b[2] * NT_BOX_UNITS)
        const h = Math.round(b[3] * NT_BOX_UNITS)
        return w > 0 && h > 0 && x + w <= NT_BOX_UNITS && y + h <= NT_BOX_UNITS ? b : null
      }
      const ntSaveBox = (value, size = NT_POINT_BOX) => {
        const b = ntBox(value)
        if (!b) return null
        const tiny = ntClamp(ntNumeric(size) ?? NT_POINT_BOX, 0.0001, 1)
        let [x, y, w, h] = b
        if (w <= 0) {
          w = tiny
          x = ntClamp(x - w / 2, 0, 1 - w)
        }
        if (h <= 0) {
          h = tiny
          y = ntClamp(y - h / 2, 0, 1 - h)
        }
        return ntStrictBox([x, y, w, h])
      }
      const ntUnitPair = point => {
        if (!Array.isArray(point) || point.length < 2) return null
        const x = ntNumeric(point[0])
        const y = ntNumeric(point[1])
        return x === null || y === null ? null : [ntClamp(x, 0, 1), ntClamp(y, 0, 1)]
      }
      const ntPoint = (clientX, clientY, rect) => {
        if (!rect) return null
        const left = ntNumeric(rect.left)
        const top = ntNumeric(rect.top)
        const width = ntNumeric(rect.width)
        const height = ntNumeric(rect.height)
        const x = ntNumeric(clientX)
        const y = ntNumeric(clientY)
        if (left === null || top === null || width === null || height === null || width <= 0 || height <= 0 || x === null || y === null) return null
        return [
          Math.round(ntClamp((x - left) / width, 0, 1) * NT_BOX_UNITS) / NT_BOX_UNITS,
          Math.round(ntClamp((y - top) / height, 0, 1) * NT_BOX_UNITS) / NT_BOX_UNITS
        ]
      }
      const ntGesture = (start, end) => {
        const a = ntUnitPair(start)
        const b = ntUnitPair(end)
        if (!a || !b) return null
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < NT_DRAG_EPS) {
          return ntSaveBox([a[0], a[1], 0, 0])
        }
        return ntSaveBox([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])])
      }
      const ntAspect = value => NT_ASPECTS.includes(value) ? value : '16:9'
      const ntGrade = value => {
        const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
        const one = key => {
          const n = ntNumeric(source[key])
          return n === null ? 100 : Math.round(ntClamp(n, 0, 200))
        }
        return { brightness: one('brightness'), contrast: one('contrast'), saturation: one('saturation') }
      }
      const ntSameGrade = (a, b) => {
        const x = ntGrade(a)
        const y = ntGrade(b)
        return x.brightness === y.brightness && x.contrast === y.contrast && x.saturation === y.saturation
      }
      const ntNote = item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null
        if (typeof item.id !== 'string' || !NT_ID.test(item.id)) return null
        if (typeof item.text !== 'string' || item.text.length === 0 || item.text.length > NT_NOTE_TEXT) return null
        const at = ntTicks(item.at)
        const end = Math.max(at, ntTicks(item.end))
        const clipId = typeof item.clipId === 'string' && item.clipId.length > 0 ? item.clipId : null
        return {
          id: item.id, text: item.text, at, end, clipId,
          box: ntSaveBox(item.box), resolved: item.resolved === true
        }
      }
      const ntCaption = item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null
        if (typeof item.id !== 'string' || !NT_ID.test(item.id)) return null
        if (typeof item.text !== 'string' || item.text.length === 0 || item.text.length > NT_CAPTION_TEXT) return null
        const at = ntTicks(item.at)
        return { id: item.id, text: item.text, at, end: Math.max(at, ntTicks(item.end)) }
      }
      const ntMeta = meta => {
        const source = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {}
        const seenNotes = new Set()
        const notes = (Array.isArray(source.notes) ? source.notes : []).map(ntNote).filter(n => {
          if (!n || seenNotes.has(n.id)) return false
          seenNotes.add(n.id)
          return true
        })
        const seenCaptions = new Set()
        const captions = (Array.isArray(source.captions) ? source.captions : []).map(ntCaption).filter(c => {
          if (!c || seenCaptions.has(c.id)) return false
          seenCaptions.add(c.id)
          return true
        })
        return { notes, captions, grade: ntGrade(source.grade), aspect: ntAspect(source.aspect) }
      }
      const ntMetaKey = meta => JSON.stringify(ntMeta(meta))
      const ntTimedDraft = (draft, maxLength = NT_NOTE_TEXT) => {
        const source = draft && typeof draft === 'object' ? draft : {}
        const text = String(source.text ?? '').trim()
        if (!text) return { ok: false, error: 'text' }
        if (text.length > maxLength) return { ok: false, error: 'long' }
        const at = ntParseSeconds(source.at)
        if (at === null) return { ok: false, error: 'start' }
        const rawEnd = String(source.end ?? '').trim()
        const end = rawEnd === '' ? at : ntParseSeconds(source.end)
        if (end === null) return { ok: false, error: 'end' }
        if (end < at) return { ok: false, error: 'range' }
        return { ok: true, text, at, end }
      }
      const ntDraftFromTimed = item => {
        const at = ntTicks(item?.at)
        return { text: typeof item?.text === 'string' ? item.text : '', at: ntSecondsInput(at), end: ntSecondsInput(Math.max(at, ntTicks(item?.end))) }
      }
      const ntSpanLabel = item => {
        const at = ntTicks(item?.at)
        const end = Math.max(at, ntTicks(item?.end))
        return end > at ? ntClock(at) + ' → ' + ntClock(end) : ntClock(at)
      }
      const ntNextId = (kind, items, now = 0) => {
        const prefix = kind === 'caption' ? 'cap' : 'note'
        const stamp = Number.isFinite(now) && now >= 0 ? Math.trunc(now).toString(36) : '0'
        const used = new Set(Array.isArray(items) ? items.map(item => item?.id).filter(id => typeof id === 'string') : [])
        let n = 1
        while (true) {
          const id = 'nt_' + prefix + '_' + stamp + (n > 1 ? '_' + n : '')
          if (!used.has(id)) return id
          n += 1
        }
      }
      const ntUpsert = (items, item) => {
        const list = Array.isArray(items) ? items : []
        const index = list.findIndex(row => row?.id === item.id)
        return index < 0 ? [...list, item] : list.map((row, i) => i === index ? item : row)
      }
      const ntRemove = (items, id) => (Array.isArray(items) ? items : []).filter(row => row?.id !== id)
      const ntByTime = items => (Array.isArray(items) ? items : []).slice().sort((a, b) => {
        const delta = ntTicks(a?.at) - ntTicks(b?.at)
        if (delta !== 0) return delta
        const x = String(a?.id ?? '')
        const y = String(b?.id ?? '')
        return x < y ? -1 : x > y ? 1 : 0
      })
      const ntClipValues = (selectedId, currentId) => {
        const values = [null]
        if (typeof selectedId === 'string' && selectedId) values.push(selectedId)
        if (typeof currentId === 'string' && currentId && !values.includes(currentId)) values.push(currentId)
        return values
      }
      // nt-pure:end

      const ntCss = `
        .sv7 .nt-root{min-width:0;max-width:100%}
        .sv7 .nt-pane{width:min(295px,100%);max-width:100%;min-width:0;display:grid;gap:11px;color:var(--s-text,#f2f4ed);font-size:13px;line-height:1.45}
        .sv7 .nt-pane *,.sv7 .nt-layer *{box-sizing:border-box}
        .sv7 .nt-stack{display:grid;gap:11px;min-width:0}
        .sv7 .nt-status:empty{display:none}
        .sv7 .nt-card{display:grid;gap:9px;min-width:0;padding:11px;border:1px solid var(--s-line,rgba(255,255,255,.10));border-radius:14px;background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.015)),var(--s-panel,#1a1d19);box-shadow:inset 0 1px 0 rgba(255,255,255,.075),0 6px 18px rgba(0,0,0,.16)}
        .sv7 .nt-top,.sv7 .nt-row,.sv7 .nt-actions,.sv7 .nt-slider-head{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}
        .sv7 .nt-top,.sv7 .nt-slider-head{justify-content:space-between}
        .sv7 .nt-title{font-size:13px;font-weight:700;letter-spacing:-.01em}
        .sv7 .nt-label{display:block;min-width:0;color:var(--s-dim,#9ca391);font-size:11px;font-weight:600;letter-spacing:.02em}
        .sv7 .nt-field{display:grid;gap:4px;min-width:0}
        .sv7 .nt-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:8px;min-width:0}
        .sv7 .nt-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:32px;min-width:0;padding:6px 10px;border:1px solid var(--s-line,rgba(255,255,255,.11));border-radius:999px;color:var(--s-text,#f2f4ed);background:linear-gradient(180deg,rgba(255,255,255,.075),rgba(255,255,255,.02));font:inherit;font-size:12px;font-weight:600;line-height:1.2;cursor:pointer;transition:background .15s ease,border-color .15s ease,transform .15s ease}
        .sv7 .nt-btn:hover:not(:disabled){background:var(--s-hover,rgba(255,255,255,.09));border-color:rgba(255,255,255,.20)}
        .sv7 .nt-btn:active:not(:disabled){transform:translateY(1px)}
        .sv7 .nt-btn.prime{background:linear-gradient(180deg,rgba(255,255,255,.34),rgba(255,255,255,0) 55%),var(--s-accent,#c8f36b);color:var(--s-ink,#161b0f);border-color:transparent;font-weight:700;box-shadow:inset 0 1px 0 rgba(255,255,255,.38),0 5px 14px rgba(180,235,95,.12)}
        .sv7 .nt-btn.prime:hover:not(:disabled){filter:brightness(1.04);background:linear-gradient(180deg,rgba(255,255,255,.34),rgba(255,255,255,0) 55%),var(--s-accent,#c8f36b)}
        .sv7 .nt-mini{min-height:28px;padding:5px 8px;font-size:11px}
        .sv7 .nt-btn:disabled{opacity:.48;cursor:default}
        .sv7 .nt-btn:focus-visible,.sv7 .nt-input:focus-visible,.sv7 .nt-area:focus-visible,.sv7 .nt-range:focus-visible,.sv7 .nt-layer:focus-visible{outline:2px solid var(--s-accent,#c8f36b);outline-offset:2px}
        .sv7 .nt-btn svg{flex:none;display:block}
        .sv7 .nt-input,.sv7 .nt-area{display:block;width:100%;min-width:0;min-height:34px;padding:7px 9px;border:1px solid var(--s-line,rgba(255,255,255,.12));border-radius:9px;background:var(--s-bg,#111411);color:var(--s-text,#f2f4ed);font:inherit;font-size:13px;line-height:1.4;box-shadow:inset 0 1px 2px rgba(0,0,0,.28)}
        .sv7 .nt-input option{background:var(--s-panel,#1a1d19);color:var(--s-text,#f2f4ed)}
        .sv7 .nt-area{min-height:68px;resize:vertical}
        .sv7 .nt-input::placeholder,.sv7 .nt-area::placeholder{color:var(--s-dim,#9ca391);opacity:.8}
        .sv7 .nt-chip{display:inline-flex;align-items:center;gap:4px;min-height:24px;padding:3px 7px;border:1px solid var(--s-line,rgba(255,255,255,.10));border-radius:999px;background:rgba(255,255,255,.035);color:var(--s-dim,#9ca391);font:inherit;font-size:11px;font-weight:600;line-height:1.2}
        .sv7 button.nt-chip{cursor:pointer}
        .sv7 button.nt-chip:hover{background:var(--s-hover,rgba(255,255,255,.09));color:var(--s-text,#f2f4ed)}
        .sv7 .nt-check{display:inline-flex;align-items:center;gap:6px;color:var(--s-dim,#9ca391);font-size:12px;cursor:pointer}
        .sv7 .nt-check input{accent-color:var(--s-accent,#c8f36b);margin:0}
        .sv7 .nt-list{display:grid;gap:8px;margin:0;padding:0;list-style:none;min-width:0;max-height:310px;overflow:auto;scrollbar-width:thin}
        .sv7 .nt-item{display:grid;gap:7px;min-width:0;padding:10px;border:1px solid var(--s-line,rgba(255,255,255,.09));border-radius:12px;background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.012)),var(--s-panel,#1a1d19);box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}
        .sv7 .nt-text{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.45}
        .sv7 .nt-dim{color:var(--s-dim,#9ca391);font-size:12px;margin:0;overflow-wrap:anywhere}
        .sv7 .nt-empty{padding:14px 10px;border:1px dashed var(--s-line,rgba(255,255,255,.14));border-radius:12px;color:var(--s-dim,#9ca391);font-size:12px;text-align:center;line-height:1.5}
        .sv7 .nt-alert,.sv7 .nt-ok{margin:0;padding:8px 10px;border-radius:10px;font-size:12px;line-height:1.4;overflow-wrap:anywhere}
        .sv7 .nt-alert{color:#ffb2a8;background:rgba(255,105,90,.10);border:1px solid rgba(255,130,110,.25)}
        .sv7 .nt-ok{color:var(--s-accent,#c8f36b);background:rgba(200,243,107,.08);border:1px solid rgba(200,243,107,.20)}
        .sv7 .nt-confirm{display:grid;gap:6px;padding:8px;border:1px solid rgba(255,180,120,.25);border-radius:10px;background:rgba(255,170,100,.07)}
        .sv7 .nt-slider-row{display:grid;gap:4px}
        .sv7 .nt-value{color:var(--s-dim,#9ca391);font-size:11px;font-variant-numeric:tabular-nums}
        .sv7 .nt-range{width:100%;min-width:0;height:22px;margin:0;accent-color:var(--s-accent,#c8f36b);cursor:pointer}
        .sv7 .nt-seg{display:flex;gap:6px;min-width:0}
        .sv7 .nt-seg .nt-btn{flex:1 1 0;font-variant-numeric:tabular-nums}
        .sv7 .nt-seg .nt-btn[aria-pressed=true]{background:linear-gradient(180deg,rgba(255,255,255,.30),rgba(255,255,255,0) 55%),var(--s-accent,#c8f36b);color:var(--s-ink,#161b0f);border-color:transparent;font-weight:700}
        .sv7 .nt-layer{position:absolute;inset:0;z-index:2;user-select:none;touch-action:none;border-radius:inherit}
        .sv7 .nt-layer.nt-mark{box-shadow:inset 0 0 0 1.5px var(--s-accent,#c8f36b)}
        .sv7 .nt-box{position:absolute;min-width:2px;min-height:2px;border:1.5px solid var(--s-accent,#c8f36b);border-radius:4px;background:rgba(200,243,107,.13);box-shadow:0 0 0 1px rgba(0,0,0,.35),0 0 14px rgba(200,243,107,.16);pointer-events:none}
        .sv7 .nt-dot{position:absolute;width:12px;height:12px;margin:-6px 0 0 -6px;border:2px solid var(--s-ink,#161b0f);border-radius:50%;background:var(--s-accent,#c8f36b);box-shadow:0 0 0 2px rgba(0,0,0,.35),0 0 14px rgba(200,243,107,.35);pointer-events:none}
        .sv7 .nt-hint{position:absolute;left:10px;bottom:10px;max-width:calc(100% - 20px);padding:4px 8px;border-radius:999px;background:rgba(15,18,14,.80);color:var(--s-text,#f2f4ed);font-size:11px;font-weight:600;line-height:1.3;pointer-events:none;backdrop-filter:blur(6px)}
        @container (max-width:340px){.sv7 .nt-pane{width:100%}}
        @media (max-width:480px){.sv7 .nt-pane{width:100%}.sv7 .nt-input,.sv7 .nt-area{font-size:16px}.sv7 .nt-btn{min-height:36px}.sv7 .nt-mini{min-height:32px}.sv7 .nt-list{max-height:260px}}
      `

      function NoteLayer ({ marking, box, onBox }) {
        const [drag, setDrag] = useState(null)
        const gesture = useRef(null)
        const view = ntBox(box)
        const shown = drag || view
        const at = e => {
          const target = e.currentTarget
          const rect = target && typeof target.getBoundingClientRect === 'function' ? target.getBoundingClientRect() : null
          return ntPoint(e.clientX, e.clientY, rect)
        }
        const release = e => {
          const active = gesture.current
          if (!active || active.pointerId !== e.pointerId) return false
          gesture.current = null
          setDrag(null)
          try { e.currentTarget.releasePointerCapture?.(e.pointerId) } catch { /* capture already released */ }
          return true
        }
        function down (e) {
          if (!marking || (typeof e.button === 'number' && e.button !== 0)) return
          const p = at(e)
          if (!p) return
          e.preventDefault()
          gesture.current = { pointerId: e.pointerId, start: p }
          try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* optional capture */ }
          setDrag([p[0], p[1], 0, 0])
        }
        function move (e) {
          const active = gesture.current
          if (!marking || !active || active.pointerId !== e.pointerId) return
          const p = at(e)
          if (!p) return
          e.preventDefault()
          setDrag(ntGesture(active.start, p))
        }
        function up (e) {
          if (!marking) {
            release(e)
            return
          }
          const active = gesture.current
          if (!active || active.pointerId !== e.pointerId) return
          e.preventDefault()
          const p = at(e) || active.start
          const next = ntGesture(active.start, p)
          release(e)
          if (next) onBox?.(next)
        }
        function cancel (e) {
          if (!release(e)) return
        }
        function lost (e) {
          if (!gesture.current || gesture.current.pointerId !== e.pointerId) return
          gesture.current = null
          setDrag(null)
        }
        function key (e) {
          if (e.key !== 'Escape' || !gesture.current) return
          const active = gesture.current
          gesture.current = null
          setDrag(null)
          try { e.currentTarget.releasePointerCapture?.(active.pointerId) } catch { /* capture already released */ }
        }
        const point = shown && shown[2] === 0 && shown[3] === 0
        const boxStyle = shown ? { left: (shown[0] * 100) + '%', top: (shown[1] * 100) + '%', width: (shown[2] * 100) + '%', height: (shown[3] * 100) + '%' } : undefined
        return h('div', {
          className: 'nt-layer' + (marking ? ' nt-mark' : ''),
          role: marking ? 'group' : undefined,
          'aria-label': marking ? ntTextPair('Zone de repérage : clique pour placer un point ou trace un cadre.', 'Marking area: click to place a point or drag a box.') : undefined,
          tabIndex: marking ? 0 : undefined,
          style: { pointerEvents: marking ? 'auto' : 'none', cursor: marking ? 'crosshair' : 'default' },
          onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: cancel,
          onLostPointerCapture: lost, onKeyDown: key
        },
        h('style', { key: 'nt-style' }, ntCss),
        shown ? (point
          ? h('span', { className: 'nt-dot', style: { left: boxStyle.left, top: boxStyle.top }, 'aria-hidden': true })
          : h('span', { className: 'nt-box', style: boxStyle, 'aria-hidden': true }))
          : null,
        marking && !shown ? h('span', { className: 'nt-hint', 'aria-hidden': true }, ntTextPair('Cliquer ou tracer un cadre', 'Click or drag a box')) : null)
      }

      function ReviewPane ({ panel, project, time, selected, box, seek, saveMeta, busy, close, previewGrade, onBox }) {
        const mode = panel === 'captions' || panel === 'grade' ? panel : 'notes'
        const metaKey = ntMetaKey(project?.meta)
        const [notes, setNotes] = useState(() => ntMeta(project?.meta).notes)
        const [captions, setCaptions] = useState(() => ntMeta(project?.meta).captions)
        const [grade, setGrade] = useState(() => ntMeta(project?.meta).grade)
        const [savedGrade, setSavedGrade] = useState(() => ntMeta(project?.meta).grade)
        const [aspect, setAspect] = useState(() => ntMeta(project?.meta).aspect)
        const [noteDraft, setNoteDraft] = useState(null)
        const [capDraft, setCapDraft] = useState(null)
        const [confirmDelete, setConfirmDelete] = useState(null)
        const [feedback, setFeedback] = useState('')
        const [problem, setProblem] = useState('')
        const [saving, setSaving] = useState(false)
        const lock = useRef(false)
        const alive = useRef(true)
        const gradeRef = useRef(grade)
        const savedGradeRef = useRef(savedGrade)
        const previewRef = useRef(previewGrade)
        gradeRef.current = grade
        savedGradeRef.current = savedGrade
        previewRef.current = previewGrade
        const pending = Boolean(busy || saving)
        const activeBox = ntSaveBox(box)
        const activeBoxKey = activeBox ? activeBox.join(',') : ''
        const noteDraftBox = noteDraft ? ntSaveBox(noteDraft.box) : null
        const selectedId = typeof selected?.id === 'string' && selected.id ? selected.id : null

        useEffect(() => {
          alive.current = true
          return () => {
            alive.current = false
            previewRef.current?.(null)
          }
        }, [])
        useEffect(() => {
          const m = ntMeta(project?.meta)
          setNotes(m.notes)
          setCaptions(m.captions)
          setGrade(m.grade)
          savedGradeRef.current = m.grade
          setSavedGrade(m.grade)
          setAspect(m.aspect)
        }, [project?.id, metaKey])
        useEffect(() => {
          setNoteDraft(null)
          setCapDraft(null)
          setConfirmDelete(null)
          setProblem('')
          setFeedback('')
        }, [project?.id, mode])
        useEffect(() => {
          if (mode !== 'grade') {
            previewRef.current?.(null)
            return
          }
          previewRef.current?.(ntMeta(project?.meta).grade)
          return () => { previewRef.current?.(null) }
        }, [mode, project?.id])
        useEffect(() => {
          if (mode !== 'notes') return
          setNoteDraft(d => d && !d.id ? { ...d, box: activeBox } : d)
        }, [activeBoxKey, mode])

        async function persist (partial) {
          if (lock.current || busy || typeof saveMeta !== 'function') return false
          lock.current = true
          setSaving(true)
          setProblem('')
          setFeedback('')
          let ok = false
          try { ok = (await saveMeta(partial)) === true } catch { ok = false }
          lock.current = false
          if (alive.current) {
            setSaving(false)
            if (!ok) setProblem(ntTextPair('Enregistrement impossible pour le moment. Réessaie.', 'Could not save right now. Try again.'))
          }
          return ok
        }
        function draftProblem (code) {
          if (code === 'text') return ntTextPair('Le texte est vide.', 'The text is empty.')
          if (code === 'long') return ntTextPair('Le texte dépasse la limite autorisée.', 'The text is longer than allowed.')
          if (code === 'start') return ntTextPair('Le début doit être un temps positif en secondes.', 'The start must be a positive time in seconds.')
          if (code === 'end') return ntTextPair('La fin doit être un temps positif en secondes.', 'The end must be a positive time in seconds.')
          if (code === 'range') return ntTextPair('La fin doit se trouver après le début.', 'The end must come after the start.')
          return ntTextPair('Vérifie ce champ.', 'Check this field.')
        }
        function openNewNote () {
          const at = ntTicks(time)
          setConfirmDelete(null)
          setProblem('')
          setFeedback('')
          setNoteDraft({
            text: '', at: ntSecondsInput(at), end: ntSecondsInput(at),
            clipId: selectedId, box: activeBox, resolved: false
          })
        }
        function openEditNote (note) {
          const d = ntDraftFromTimed(note)
          setConfirmDelete(null)
          setProblem('')
          setFeedback('')
          setNoteDraft({
            id: note.id, text: d.text, at: d.at, end: d.end,
            clipId: note.clipId, box: note.box, resolved: note.resolved === true
          })
          onBox?.(note.box)
        }
        async function saveNote () {
          if (!noteDraft || pending) return
          const checked = ntTimedDraft(noteDraft, NT_NOTE_TEXT)
          if (!checked.ok) {
            setFeedback('')
            setProblem(draftProblem(checked.error))
            return
          }
          const editing = Boolean(noteDraft.id)
          const id = noteDraft.id || ntNextId('note', notes, Date.now())
          const nextNote = {
            id, text: checked.text, at: checked.at, end: checked.end,
            clipId: noteDraft.clipId || null, box: ntSaveBox(noteDraft.box), resolved: noteDraft.resolved === true
          }
          const nextNotes = ntUpsert(notes, nextNote)
          const ok = await persist({ notes: nextNotes })
          if (ok && alive.current) {
            setNotes(nextNotes)
            setNoteDraft(null)
            onBox?.(nextNote.box)
            setFeedback(editing ? ntTextPair('Note modifiée.', 'Note updated.') : ntTextPair('Note ajoutée.', 'Note added.'))
          }
        }
        async function removeNote (id) {
          if (pending) return
          const nextNotes = ntRemove(notes, id)
          const ok = await persist({ notes: nextNotes })
          if (ok && alive.current) {
            setNotes(nextNotes)
            setConfirmDelete(null)
            if (noteDraft?.id === id) setNoteDraft(null)
            setFeedback(ntTextPair('Note supprimée.', 'Note removed.'))
          }
        }
        async function toggleResolved (note) {
          if (pending) return
          const nextNotes = ntUpsert(notes, { ...note, resolved: !note.resolved })
          const ok = await persist({ notes: nextNotes })
          if (ok && alive.current) {
            setNotes(nextNotes)
            if (noteDraft?.id === note.id) setNoteDraft(d => d ? { ...d, resolved: !note.resolved } : d)
          }
        }
        async function copyDraft (note) {
          setProblem('')
          setFeedback('')
          try {
            if (typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard')
            const lines = [
              ntTextPair('Brouillon Studio — pour Kaby', 'Studio draft — for Kaby'),
              ntTextPair('Projet : ', 'Project: ') + (project?.title || ntTextPair('Projet sans titre', 'Untitled project')),
              ntTextPair('Moment : ', 'Time: ') + ntSpanLabel(note),
              note.clipId ? ntTextPair('Plan lié : ', 'Linked clip: ') + note.clipId : null,
              '',
              note.text
            ].filter(line => line !== null)
            await navigator.clipboard.writeText(lines.join('\n'))
            if (alive.current) setFeedback(ntTextPair('Brouillon copié. Colle-le dans le chat si tu veux l’envoyer.', 'Draft copied. Paste it into chat if you want to send it.'))
          } catch {
            if (alive.current) setProblem(ntTextPair('Copie impossible dans ce navigateur. Sélectionne le texte et copie-le manuellement.', 'Could not copy in this browser. Select the text and copy it manually.'))
          }
        }
        function openNewCaption () {
          const at = ntTicks(time)
          setConfirmDelete(null)
          setProblem('')
          setFeedback('')
          setCapDraft({ text: '', at: ntSecondsInput(at), end: ntSecondsInput(at + 2 * NT_TICKS) })
        }
        function openEditCaption (caption) {
          const d = ntDraftFromTimed(caption)
          setConfirmDelete(null)
          setProblem('')
          setFeedback('')
          setCapDraft({ id: caption.id, text: d.text, at: d.at, end: d.end })
        }
        async function saveCaption () {
          if (!capDraft || pending) return
          const checked = ntTimedDraft(capDraft, NT_CAPTION_TEXT)
          if (!checked.ok) {
            setFeedback('')
            setProblem(draftProblem(checked.error))
            return
          }
          const editing = Boolean(capDraft.id)
          const id = capDraft.id || ntNextId('caption', captions, Date.now())
          const nextCaption = { id, text: checked.text, at: checked.at, end: checked.end }
          const nextCaptions = ntUpsert(captions, nextCaption)
          const ok = await persist({ captions: nextCaptions })
          if (ok && alive.current) {
            setCaptions(nextCaptions)
            setCapDraft(null)
            setFeedback(editing ? ntTextPair('Sous-titre modifié.', 'Caption updated.') : ntTextPair('Sous-titre ajouté.', 'Caption added.'))
          }
        }
        async function removeCaption (id) {
          if (pending) return
          const nextCaptions = ntRemove(captions, id)
          const ok = await persist({ captions: nextCaptions })
          if (ok && alive.current) {
            setCaptions(nextCaptions)
            setConfirmDelete(null)
            if (capDraft?.id === id) setCapDraft(null)
            setFeedback(ntTextPair('Sous-titre supprimé.', 'Caption removed.'))
          }
        }
        function changeGrade (key, value) {
          if (pending || lock.current) return
          const next = ntGrade({ ...gradeRef.current, [key]: value })
          gradeRef.current = next
          setGrade(next)
          setProblem('')
          setFeedback('')
          previewRef.current?.(next)
        }
        async function commitGrade (next) {
          if (pending || lock.current || ntSameGrade(next, savedGradeRef.current)) return
          const ok = await persist({ grade: next })
          if (ok) {
            const applied = ntGrade(next)
            savedGradeRef.current = applied
            if (alive.current) {
              setSavedGrade(applied)
              setFeedback(ntTextPair('Étalonnage enregistré.', 'Grade saved.'))
            }
          } else {
            const previous = savedGradeRef.current
            gradeRef.current = previous
            if (alive.current) {
              setGrade(previous)
              previewRef.current?.(previous)
            }
          }
        }
        function resetGrade () {
          if (pending || lock.current) return
          const next = ntGrade({ brightness: 100, contrast: 100, saturation: 100 })
          gradeRef.current = next
          setGrade(next)
          previewRef.current?.(next)
          commitGrade(next)
        }
        async function chooseAspect (value) {
          if (pending || value === aspect) return
          const ok = await persist({ aspect: value })
          if (ok && alive.current) {
            setAspect(value)
            setFeedback(ntTextPair('Format enregistré.', 'Aspect saved.'))
          }
        }
        function seekTo (ticks) {
          if (typeof seek === 'function') seek(ticks)
        }
        function jumpToNote (note) {
          seekTo(note.at)
          onBox?.(note.box)
        }
        const plus = icon('M12 5v14M5 12h14', 14)
        const editIcon = icon('M4 20h4L19 9l-4-4L4 16v4Z', 13)
        const copyIcon = icon('M9 9h10v10H9zM5 15V5h10', 13)
        const trashIcon = icon('M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13', 13)
        const checkIcon = icon('M5 12l4 4L19 6', 14)
        const status = h('div', { className: 'nt-status nt-stack', 'aria-live': 'polite' },
          problem ? h('p', { className: 'nt-alert', role: 'alert' }, problem) : null,
          feedback ? h('p', { className: 'nt-ok', role: 'status' }, feedback) : null)

        let content
        if (mode === 'grade') {
          const sliders = [
            { key: 'brightness', fr: 'Luminosité', en: 'Brightness' },
            { key: 'contrast', fr: 'Contraste', en: 'Contrast' },
            { key: 'saturation', fr: 'Saturation', en: 'Saturation' }
          ]
          const defaults = ntGrade(null)
          content = h('div', { className: 'nt-stack' },
            status,
            h('div', { className: 'nt-card nt-stack' },
              sliders.map(row => h('div', { key: row.key, className: 'nt-slider-row' },
                h('div', { className: 'nt-slider-head' },
                  h('label', { className: 'nt-label', htmlFor: 'nt-grade-' + row.key }, ntTextPair(row.fr, row.en)),
                  h('output', { className: 'nt-value', htmlFor: 'nt-grade-' + row.key }, grade[row.key] + ' %')),
                h('input', {
                  id: 'nt-grade-' + row.key, type: 'range', className: 'nt-range', min: 0, max: 200, step: 1,
                  value: grade[row.key], disabled: pending, 'aria-label': ntTextPair(row.fr, row.en),
                  onChange: e => changeGrade(row.key, e.target.value),
                  onPointerUp: () => commitGrade(gradeRef.current),
                  onKeyUp: () => commitGrade(gradeRef.current),
                  onBlur: () => commitGrade(gradeRef.current)
                }))),
              h('p', { className: 'nt-dim' }, ntTextPair('Aperçu en direct ; enregistré au relâchement du curseur.', 'Live preview; saved when you release the slider.')),
              h('div', { className: 'nt-actions' },
                h('button', {
                  type: 'button', className: 'nt-btn', disabled: pending || ntSameGrade(grade, defaults),
                  onClick: resetGrade
                }, ntTextPair('Réinitialiser', 'Reset')))),
            h('div', { className: 'nt-card nt-stack' },
              h('span', { className: 'nt-label' }, ntTextPair('Format de l’image', 'Frame aspect')),
              h('div', { className: 'nt-seg' },
                NT_ASPECTS.map(value => h('button', {
                  key: value, type: 'button', className: 'nt-btn', 'aria-pressed': aspect === value,
                  disabled: pending, onClick: () => chooseAspect(value)
                }, value)))))
        } else if (mode === 'captions') {
          const rows = ntByTime(captions)
          content = h('div', { className: 'nt-stack' },
            status,
            capDraft
              ? h('div', { className: 'nt-card nt-stack', role: 'group', 'aria-label': ntTextPair('Édition du sous-titre', 'Caption editor') },
                h('strong', { className: 'nt-title' }, capDraft.id ? ntTextPair('Modifier le sous-titre', 'Edit caption') : ntTextPair('Nouveau sous-titre', 'New caption')),
                h('label', { className: 'nt-field' },
                  h('span', { className: 'nt-label' }, ntTextPair('Texte', 'Text')),
                  h('textarea', {
                    className: 'nt-area', rows: 2, maxLength: NT_CAPTION_TEXT, value: capDraft.text, disabled: pending,
                    placeholder: ntTextPair('Écris ici le sous-titre…', 'Write the caption here…'),
                    onChange: e => setCapDraft(d => d ? { ...d, text: e.target.value } : d)
                  })),
                h('div', { className: 'nt-grid2' },
                  h('label', { className: 'nt-field' },
                    h('span', { className: 'nt-label' }, ntTextPair('Début (s)', 'Start (s)')),
                    h('input', { className: 'nt-input', type: 'number', min: 0, step: '0.1', inputMode: 'decimal', value: capDraft.at, disabled: pending,
                      onChange: e => setCapDraft(d => d ? { ...d, at: e.target.value } : d) })),
                  h('label', { className: 'nt-field' },
                    h('span', { className: 'nt-label' }, ntTextPair('Fin (s)', 'End (s)')),
                    h('input', { className: 'nt-input', type: 'number', min: 0, step: '0.1', inputMode: 'decimal', value: capDraft.end, disabled: pending,
                      onChange: e => setCapDraft(d => d ? { ...d, end: e.target.value } : d) }))),
                h('div', { className: 'nt-actions' },
                  h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => setCapDraft(d => d ? { ...d, at: ntSecondsInput(time) } : d) },
                    ntTextPair('Début = lecture', 'Start = playhead')),
                  h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => setCapDraft(d => d ? { ...d, end: ntSecondsInput(time) } : d) },
                    ntTextPair('Fin = lecture', 'End = playhead'))),
                h('div', { className: 'nt-actions' },
                  h('button', { type: 'button', className: 'nt-btn prime', disabled: pending, onClick: saveCaption }, checkIcon, saving ? ntTextPair('Enregistrement…', 'Saving…') : capDraft.id ? ntTextPair('Enregistrer', 'Save') : ntTextPair('Ajouter le sous-titre', 'Add caption')),
                  h('button', { type: 'button', className: 'nt-btn', disabled: pending, onClick: () => setCapDraft(null) }, ntTextPair('Annuler', 'Cancel'))))
              : h('div', { className: 'nt-row' },
                h('button', { type: 'button', className: 'nt-btn prime', disabled: pending, onClick: openNewCaption }, plus, ntTextPair('Ajouter un sous-titre', 'Add caption'))),
            rows.length === 0
              ? h('div', { className: 'nt-empty' }, ntTextPair('Aucun sous-titre. Ajoute-en un au moment où tu regardes la vidéo.', 'No captions yet. Add one where you are watching the video.'))
              : h('ul', { className: 'nt-list' }, rows.map(caption => h('li', { key: caption.id, className: 'nt-item' },
                h('div', { className: 'nt-top' },
                  h('button', { type: 'button', className: 'nt-chip', title: ntTextPair('Aller à ce sous-titre', 'Seek to this caption'), onClick: () => seekTo(caption.at) }, ntSpanLabel(caption)),
                  h('div', { className: 'nt-actions' },
                    h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => openEditCaption(caption) }, editIcon, ntTextPair('Modifier', 'Edit')),
                    h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => setConfirmDelete(caption.id) }, trashIcon, ntTextPair('Supprimer', 'Remove')))),
                h('p', { className: 'nt-text', dir: 'auto' }, caption.text),
                confirmDelete === caption.id ? h('div', { className: 'nt-confirm' },
                  h('span', { className: 'nt-dim' }, ntTextPair('Supprimer ce sous-titre ?', 'Remove this caption?')),
                  h('div', { className: 'nt-actions' },
                    h('button', { type: 'button', className: 'nt-btn prime nt-mini', disabled: pending, onClick: () => removeCaption(caption.id) }, ntTextPair('Confirmer', 'Confirm')),
                    h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => setConfirmDelete(null) }, ntTextPair('Annuler', 'Cancel')))) : null))))
        } else {
          const rows = ntByTime(notes)
          const clipChoices = ntClipValues(selectedId, noteDraft?.clipId)
          const clipLabel = id => {
            if (id === null) return ntTextPair('Aucun plan lié', 'No linked clip')
            if (id === selectedId) return selected?.name || selected?.title || ntTextPair('Plan sélectionné', 'Selected clip')
            if (id === noteDraft?.clipId) return ntTextPair('Plan déjà lié', 'Existing linked clip')
            return id
          }
          content = h('div', { className: 'nt-stack' },
            status,
            noteDraft
              ? h('div', { className: 'nt-card nt-stack', role: 'group', 'aria-label': ntTextPair('Édition de la note', 'Note editor') },
                h('strong', { className: 'nt-title' }, noteDraft.id ? ntTextPair('Modifier la note', 'Edit note') : ntTextPair('Nouvelle note', 'New note')),
                h('label', { className: 'nt-field' },
                  h('span', { className: 'nt-label' }, ntTextPair('Note', 'Note')),
                  h('textarea', {
                    className: 'nt-area', rows: 3, maxLength: NT_NOTE_TEXT, value: noteDraft.text, disabled: pending,
                    placeholder: ntTextPair('Écris ta remarque…', 'Write your note…'),
                    onChange: e => setNoteDraft(d => d ? { ...d, text: e.target.value } : d)
                  })),
                h('div', { className: 'nt-grid2' },
                  h('label', { className: 'nt-field' },
                    h('span', { className: 'nt-label' }, ntTextPair('Début (s)', 'Start (s)')),
                    h('input', { className: 'nt-input', type: 'number', min: 0, step: '0.1', inputMode: 'decimal', value: noteDraft.at, disabled: pending,
                      onChange: e => setNoteDraft(d => d ? { ...d, at: e.target.value } : d) })),
                  h('label', { className: 'nt-field' },
                    h('span', { className: 'nt-label' }, ntTextPair('Fin (s)', 'End (s)')),
                    h('input', { className: 'nt-input', type: 'number', min: 0, step: '0.1', inputMode: 'decimal', value: noteDraft.end, disabled: pending,
                      onChange: e => setNoteDraft(d => d ? { ...d, end: e.target.value } : d) }))),
                h('div', { className: 'nt-actions' },
                  h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => setNoteDraft(d => d ? { ...d, at: ntSecondsInput(time) } : d) },
                    ntTextPair('Début = lecture', 'Start = playhead')),
                  h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => setNoteDraft(d => d ? { ...d, end: ntSecondsInput(time) } : d) },
                    ntTextPair('Fin = lecture', 'End = playhead'))),
                h('label', { className: 'nt-field' },
                  h('span', { className: 'nt-label' }, ntTextPair('Plan lié', 'Linked clip')),
                  h('select', { className: 'nt-input', value: noteDraft.clipId || '', disabled: pending,
                    onChange: e => setNoteDraft(d => d ? { ...d, clipId: e.target.value || null } : d) },
                  clipChoices.map(id => h('option', { key: id ?? 'none', value: id || '' }, clipLabel(id))))),
                h('div', { className: 'nt-row' },
                  h('span', { className: 'nt-chip' }, noteDraftBox ? ntTextPair('Cadre associé', 'Box attached') : ntTextPair('Sans cadre', 'No box')),
                  activeBox && (!noteDraftBox || activeBox.join(',') !== noteDraftBox.join(','))
                    ? h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => setNoteDraft(d => d ? { ...d, box: activeBox } : d) }, ntTextPair('Prendre le cadre affiché', 'Use the displayed box'))
                    : null,
                  noteDraftBox
                    ? h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => setNoteDraft(d => d ? { ...d, box: null } : d) }, ntTextPair('Retirer le cadre', 'Remove box'))
                    : null),
                h('label', { className: 'nt-check' },
                  h('input', { type: 'checkbox', checked: noteDraft.resolved, disabled: pending, onChange: e => setNoteDraft(d => d ? { ...d, resolved: e.target.checked } : d) }),
                  ntTextPair('Résolue', 'Resolved')),
                h('div', { className: 'nt-actions' },
                  h('button', { type: 'button', className: 'nt-btn prime', disabled: pending, onClick: saveNote }, checkIcon, saving ? ntTextPair('Enregistrement…', 'Saving…') : noteDraft.id ? ntTextPair('Enregistrer', 'Save') : ntTextPair('Ajouter la note', 'Add note')),
                  h('button', { type: 'button', className: 'nt-btn', disabled: pending, onClick: () => setNoteDraft(null) }, ntTextPair('Annuler', 'Cancel'))))
              : h('div', { className: 'nt-row' },
                h('button', { type: 'button', className: 'nt-btn prime', disabled: pending, onClick: openNewNote }, plus, ntTextPair('Ajouter une note', 'Add note'))),
            rows.length === 0
              ? h('div', { className: 'nt-empty' }, ntTextPair('Aucune note. Ajoute une remarque au moment où tu regardes la vidéo.', 'No notes yet. Add a remark where you are watching the video.'))
              : h('ul', { className: 'nt-list' }, rows.map(note => h('li', { key: note.id, className: 'nt-item' },
                h('div', { className: 'nt-top' },
                  h('div', { className: 'nt-actions' },
                    h('button', { type: 'button', className: 'nt-chip', title: ntTextPair('Aller à cette note', 'Seek to this note'), onClick: () => jumpToNote(note) }, ntSpanLabel(note)),
                    note.clipId ? h('span', { className: 'nt-chip' }, ntTextPair('Plan lié', 'Linked clip')) : null),
                  h('label', { className: 'nt-check' },
                    h('input', { type: 'checkbox', checked: note.resolved, disabled: pending, onChange: () => toggleResolved(note) }),
                    ntTextPair('Résolue', 'Resolved'))),
                h('p', { className: 'nt-text', dir: 'auto' }, note.text),
                h('div', { className: 'nt-actions' },
                  h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => openEditNote(note) }, editIcon, ntTextPair('Modifier', 'Edit')),
                  h('button', { type: 'button', className: 'nt-btn nt-mini', onClick: () => copyDraft(note) }, copyIcon, ntTextPair('Copier', 'Copy')),
                  h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => setConfirmDelete(note.id) }, trashIcon, ntTextPair('Supprimer', 'Remove'))),
                note.box ? h('button', { type: 'button', className: 'nt-chip', title: ntTextPair('Afficher le cadre de cette note', 'Show this note’s box'), onClick: () => onBox?.(note.box) },
                  ntTextPair('Cadre : ', 'Box: ') + note.box.map(v => Math.round(v * 100) + ' %').join(' · ')) : null,
                confirmDelete === note.id ? h('div', { className: 'nt-confirm' },
                  h('span', { className: 'nt-dim' }, ntTextPair('Supprimer cette note ?', 'Remove this note?')),
                  h('div', { className: 'nt-actions' },
                    h('button', { type: 'button', className: 'nt-btn prime nt-mini', disabled: pending, onClick: () => removeNote(note.id) }, ntTextPair('Confirmer', 'Confirm')),
                    h('button', { type: 'button', className: 'nt-btn nt-mini', disabled: pending, onClick: () => setConfirmDelete(null) }, ntTextPair('Annuler', 'Cancel')))) : null))))
        }

        return h('div', { className: 'nt-root' },
          h('style', { key: 'nt-style' }, ntCss),
          h('section', { className: 'nt-pane', 'aria-busy': pending, 'data-nt-panel': mode }, content))
      }
