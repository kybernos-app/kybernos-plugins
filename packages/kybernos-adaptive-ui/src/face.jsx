import React from "react"
import css from "./face.css"

const on = (v) => (v ? "" : undefined)
const Cell = ({ a, b, className = "" }) => <div className={"kf-k " + className}><span className="kf-t">{a}</span>{b && <span className="kf-s">{b}</span>}</div>
const Big = ({ text }) => <span className="kf-n" data-mid={on(text.length > 6)} data-long={on(text.length > 9)} title={text}>{text}</span>
const Trend = ({ trend }) => trend && <span className="kf-p" data-good={trend.good ?? undefined}>{trend.text}</span>
const Head = ({ face, right }) => <div className="kf-h"><b title={face.title}>{face.title}</b>{right}</div>
const Who = ({ row }) => <span className="kf-a" data-t={row.tint} aria-hidden="true">{row.initials || "·"}</span>
const Nothing = () => <div className="kf-b" style={{ justifyContent: "center" }}><span className="kf-s">Rien en ce moment.</span></div>

function Curve({ face }) {
  const { points, top } = face
  const high = Math.max(...points.map((p) => p.value), 0)
  const low = Math.min(...points.map((p) => p.value), 0)
  const x = (i) => (i * 100) / (points.length - 1)
  const y = (v) => (high === low ? 92 : 92 - ((v - low) / (high - low)) * 80)
  const line = points.map((p, i) => {
    if (!i) return `M0,${y(p.value)}`
    const m = (x(i - 1) + x(i)) / 2
    return `C${m},${y(points[i - 1].value)} ${m},${y(p.value)} ${x(i)},${y(p.value)}`
  }).join(" ")
  return (
    <div className="kf-plot" role="img" aria-label={points.map((p) => `${p.name} : ${p.text}`).join(", ")}>
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d={`${line} L100,100 L0,100 Z`} fill="var(--kf-c1)" opacity=".12" />
        <path d={line} fill="none" stroke="var(--kf-c1)" strokeWidth="2.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {top !== null && <i className="kf-top" style={{ left: x(top) + "%", top: y(points[top].value) + "%" }} />}
      {top !== null && <span className="kf-tip kf-large" data-end={top === 0 ? 0 : top >= points.length - 1 ? 1 : undefined} style={{ left: x(top) + "%", top: y(points[top].value) + "%" }}>{points[top].text}</span>}
    </div>
  )
}

const Check = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.6 3.6 7.4-8" /></svg>
const Step = ({ step, i }) => <span className="kf-q" data-s={step.state}>{step.state === "done" ? <Check /> : i + 1}</span>
const Links = ({ steps, item }) => steps.map((s, i) => <React.Fragment key={i}>{i > 0 && <i className="kf-link" data-on={on(s.state !== "next")} />}{item(s, i)}</React.Fragment>)

/** The button of a row, when the widget has some and the person allowed them. `act(i)` says where row i goes; on a home screen there is no `act`. */
const Do = ({ act, i }) => {
  const to = act?.(i)
  return to ? <button type="button" className="kf-do" disabled={to.busy} title={to.title} aria-label={to.title} onClick={to.run}>{to.label}</button> : null
}

const BODY = {
  number: (f) => (
    <>
      <Head face={f} />
      <div className="kf-b kf-row">
        <div className="kf-k kf-g" style={{ gap: 7, justifyContent: "center" }}>
          <Big text={f.main.text} />
          {f.trend ? <span className="kf-r"><Trend trend={f.trend} /><span className="kf-s kf-not-narrow">{f.trend.note}</span></span> : f.main.label !== f.title && <span className="kf-s">{f.main.label}</span>}
        </div>
        {f.stats.length > 0 && <div className="kf-k kf-more kf-stats">{f.stats.map((s, i) => <div key={i} className="kf-r kf-both"><span className="kf-s">{s.label}</span><span className="kf-t">{s.text}</span></div>)}</div>}
      </div>
    </>
  ),
  ring: (f) => (
    <>
      <Head face={f} />
      <div className="kf-b kf-row">
        <div className="kf-ring" role="img" aria-label={`${f.main.text} ${f.of}`}>
          <svg aria-hidden="true" viewBox="0 0 84 84">
            <circle cx="42" cy="42" r="36" fill="none" stroke="var(--kf-track)" strokeWidth="9" />
            {f.share > 0 && <circle cx="42" cy="42" r="36" fill="none" stroke="var(--kf-c1)" strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray={`${f.share * 100} 100`} transform="rotate(-90 42 42)" />}
          </svg>
          <Big text={f.main.text} />
        </div>
        <Cell className="kf-more kf-g kf-cap" a={f.note} b={`${f.main.label} · ${f.of}`} />
      </div>
    </>
  ),
  curve: (f) => (
    <>
      <Head face={f} right={<Trend trend={f.trend} />} />
      <div className="kf-b kf-row">
        <div className="kf-k kf-side" style={{ flexShrink: 0 }}><Big text={f.main.text} />{f.trend && <span className="kf-s kf-not-narrow">{f.trend.note}</span>}</div>
        <Curve face={f} />
        <div className="kf-large kf-s kf-both">{f.points.map((p, i) => <span key={i}>{p.label}</span>)}</div>
      </div>
      {f.stats.length > 0 && <div className="kf-r kf-line kf-large">{f.stats.map((s, i) => <Cell key={i} className="kf-g" a={s.text} b={s.label} />)}</div>}
    </>
  ),
  split: (f) => {
    const dot = (i) => <i className="kf-dot" style={{ background: `var(--kf-c${i + 1})` }} />
    return (
      <>
        <Head face={f} />
        <div className="kf-b">
          <Big text={f.main.text} />
          <div className="kf-seg" aria-hidden="true">{f.parts.map((p, i) => <i key={i} style={{ flex: `${p.share} 1 0`, background: `var(--kf-c${i + 1})` }} />)}</div>
          <div className="kf-wide kf-short kf-both" style={{ gap: 8 }}>{f.parts.map((p, i) => <div key={i} className="kf-k"><span className="kf-s">{dot(i)} {p.label}</span><span className="kf-t">{p.text}</span></div>)}</div>
          <div className="kf-narrow kf-short kf-r">{dot(0)}<span className="kf-s kf-g">{f.parts[0].label}</span><span className="kf-t">{f.parts[0].percent}</span></div>
          <div className="kf-tall kf-fit" data-few={on(f.parts.length < 4)}>{f.parts.map((p, i) => <div key={i} className="kf-r">{dot(i)}<span className="kf-s kf-ink kf-g">{p.label}</span><span className="kf-s kf-not-narrow">{p.percent}</span><span className="kf-t">{p.text}</span></div>)}</div>
        </div>
      </>
    )
  },
  ranking: (f) => (
    <>
      <Head face={f} />
      {f.parts.length === 0 ? <Nothing /> : <div className="kf-fit" data-few={on(f.parts.length < 5)}>{f.parts.map((p, i) => <div key={i} className="kf-k" style={{ gap: 5 }}><div className="kf-r kf-both"><span className="kf-s kf-ink">{p.label}</span><span className="kf-t">{p.text}</span></div><span className="kf-bar"><i style={{ width: p.share * 100 + "%" }} /></span></div>)}</div>}
    </>
  ),
  list: (f, act) => (
    <>
      <Head face={f} right={<b>{f.total}</b>} />
      {f.rows.length === 0 ? <Nothing /> : (
        <>
          <div className="kf-b kf-narrow kf-short" style={{ justifyContent: "center" }}>
            <div className="kf-r kf-pile">{f.rows.slice(0, 3).map((r, i) => <Who key={i} row={r} />)}{f.total > 3 && <span className="kf-s">+{f.total - 3}</span>}</div>
            <Cell a={f.rows[0].name} b={[f.rows[0].note, f.rows[0].text].filter(Boolean).join(" · ")} />
          </div>
          <div className="kf-fit kf-wide" data-few={on(f.rows.length < 5)}>{f.rows.map((r, i) => <div key={i} className="kf-r"><Who row={r} /><Cell className="kf-g" a={r.name} b={r.note} />{r.text && <span className="kf-t">{r.text}</span>}<Do act={act} i={i} /></div>)}</div>
          <div className="kf-fit kf-narrow kf-tall" data-few={on(f.rows.length < 5)}>{f.rows.map((r, i) => <div key={i} className="kf-r"><Who row={r} /><Cell className="kf-g" a={r.name} b={r.text || r.note} /><Do act={act} i={i} /></div>)}</div>
        </>
      )}
    </>
  ),
  steps: (f) => {
    const [row] = f.rows
    const now = f.steps.find((s) => s.state === "now")
    return (
      <>
        <Head face={f} right={f.total > 1 ? <span className="kf-s">1 sur {f.total}</span> : null} />
        {!row ? <Nothing /> : !now ? <div className="kf-b" style={{ justifyContent: "center" }}><Cell a={row.name} b={f.state} /></div> : (
          <>
            <div className="kf-b kf-narrow kf-short" style={{ justifyContent: "center" }}>
              <Step step={now} i={f.steps.indexOf(now)} />
              <Cell a={now.label} b={row.name} />
              <div className="kf-r" style={{ gap: 4 }}>{f.steps.map((s, i) => <i key={i} className="kf-tick" data-on={on(s.state !== "next")} />)}</div>
            </div>
            <div className="kf-wide kf-short kf-k" style={{ flex: "none" }}><span className="kf-s">{[row.name, row.note, row.text].filter(Boolean).join(" · ")}</span></div>
            <div className="kf-b kf-wide kf-short kf-walk"><Links steps={f.steps} item={(s, i) => <div className="kf-k"><Step step={s} i={i} /><span className={s.state === "next" ? "kf-s" : "kf-s kf-ink"}>{s.label}</span></div>} /></div>
            <div className="kf-tall" style={{ flex: "none" }}><Cell a={row.name} b={[row.note, row.text].filter(Boolean).join(" · ")} /></div>
            <div className="kf-b kf-tall kf-down" style={{ justifyContent: "space-evenly", gap: 0 }}><Links steps={f.steps} item={(s, i) => <div className="kf-r"><Step step={s} i={i} /><span className={s.state === "next" ? "kf-s" : "kf-t"}>{s.label}</span></div>} /></div>
          </>
        )}
      </>
    )
  },
  agenda: (f) => {
    if (!f.day) return <><Head face={f} /><Nothing /></>
    const day = <div className="kf-day"><span className="kf-s">{f.day.name}</span><b>{f.day.number}</b></div>
    const more = f.total - 1
    return (
      <>
        <div className="kf-b kf-short">
          <div className="kf-r">{day}<Cell className="kf-g" a={f.title} b={more > 0 ? `${more} autre${more > 1 ? "s" : ""} ensuite` : "rien d’autre ensuite"} /></div>
          <Cell a={f.rows[0].name} b={f.rows[0].note} />
        </div>
        <div className="kf-b kf-tall">
          <div className="kf-r">{day}<Cell className="kf-g" a={f.title} b={`${f.total} en tout`} /></div>
          <div className="kf-fit" data-few={on(f.rows.length < 4)}>{f.rows.map((r, i) => <div key={i} className="kf-r"><i className="kf-post" data-on={on(i === 0)} /><Cell className="kf-g" a={r.name} b={r.note} /></div>)}</div>
        </div>
      </>
    )
  },
  activity: (f) => (
    <>
      <Head face={f} right={<span className="kf-s">{f.month}</span>} />
      <div className="kf-b kf-row">
        <div className="kf-k kf-wide kf-side" style={{ flexShrink: 0 }}><Big text={f.main.text} />{f.main.label !== f.title && <span className="kf-s">{f.main.label}</span>}</div>
        <div className="kf-cal" role="img" aria-label={`Jours de ${f.month} : ` + f.days.map((d, i) => (d === null ? "" : `${i + 1} ${["rien", "peu", "moyen", "beaucoup"][d]}`)).filter(Boolean).join(", ")}>
          {Array.from({ length: f.offset }, (_, i) => <i key={"o" + i} data-l="" />)}
          {f.days.map((d, i) => <i key={i} data-l={d ?? "-"}>{i + 1}</i>)}
        </div>
      </div>
    </>
  ),
  board: (f) => (
    <>
      <Head face={f} />
      <div className="kf-tiles" data-n={f.stats.length}>{f.stats.map((s, i) => <div key={i} className="kf-k"><Big text={s.text} /><span className="kf-s">{s.label}</span></div>)}</div>
    </>
  ),
}

const Card = ({ face, size, foot, go, act }) => (
  <div className="kf" data-kb="kybernos-adaptive-ui-face" data-style={face.style} data-size={size}>
    <div className="kf-in">
      {BODY[face.style](face, act)}
      <div className="kf-f"><span>{foot}</span>{face.style === "steps" && <Do act={act} i={0} />}{go && <a className="kf-go" href={go.url} target="_blank" rel="noopener noreferrer">{go.text}</a>}</div>
    </div>
  </div>
)

/** A face, at the size of its widget, with the name under it. `age` says when the figures were read; no `sheet` where the page already has the styles. */
export const Face = ({ face, size, age, act, open, sheet = true }) => (
  <div className="kf-stage" data-open={on(open)} onClick={open && ((e) => !e.target.closest("a, button") && open())}>
    {sheet && <style>{css}</style>}
    <Card face={face} size={size} foot={[face.foot, age].filter(Boolean).join(" · ")} go={face.go} act={act} />
    <span className="kf-mark">Kaby</span>
  </div>
)

/** The same card, as a picture without its button, for a screen that writes the bottom line and the name by itself: FOOT stands for that line. */
export const FOOT = "%FOOT%"
export const Bare = ({ face, size }) => <div className="kf-stage kf-bare"><Card face={face} size={size} foot={FOOT} /></div>
