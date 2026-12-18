import React from "react"
import { useShared } from "./shared.js"

function Gallery({ node, assets }) {
  return (
    <section className="kx-block" aria-label={node.title}>
      <strong>{node.title}</strong>
      <div className="kx-photos">
        {node.images.map((key, i) => {
          const src = Object.hasOwn(assets, key) && assets[key]
          return (
            <figure key={key}>
              {typeof src === "string" && src.startsWith("data:image/jpeg;base64,") ? (
                <img src={src} alt="" />
              ) : (
                <span>Image indisponible</span>
              )}
              <figcaption>{node.captions[i]}</figcaption>
            </figure>
          )
        })}
      </div>
    </section>
  )
}

function Compare({ node }) {
  return (
    <section className="kx-block" aria-label={node.title}>
      <strong>{node.title}</strong>
      <div className="kx-pair">
        {node.options.map((option, i) => (
          <div className="kx-offer" key={option}>
            <strong>{option}</strong>
            <dl>
              {node.rows.map(([label, ...values], j) => (
                <div key={j}>
                  <dt>{label}</dt>
                  <dd>{typeof values[i] === "number" ? values[i].toLocaleString("fr-FR") : values[i]}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </section>
  )
}

const emptyAnswers = []
function Questionnaire({ node, formStore, versionKey, readonly }) {
  const group = React.useId()
  const [answers, setAnswers] = useShared(formStore, `questionnaire:${versionKey}`, emptyAnswers)
  const count = answers.filter(Boolean).length
  return (
    <section className="kx-block" aria-label={node.title}>
      <strong>{node.title}</strong>
      {node.questions.map(([prompt, ...choices], i) =>
        readonly ? (
          <div key={i}>
            <strong>{prompt}</strong>
            <div>{choices.join(" · ")}</div>
          </div>
        ) : (
          <fieldset className="kx-question" key={i}>
            <legend>{prompt}</legend>
            <div className="kx-choices">
              {choices.map((choice) => (
                <label key={choice}>
                  <input
                    type="radio"
                    name={`${group}-${i}`}
                    value={choice}
                    checked={answers[i] === choice}
                    onChange={() => {
                      const next = answers.slice()
                      next[i] = choice
                      setAnswers(next)
                    }}
                  />
                  {choice}
                </label>
              ))}
            </div>
          </fieldset>
        ),
      )}
      {!readonly && (
        <div className="kx-summary">
          <span aria-live="polite">
            {count} sur {node.questions.length} · Réponses locales, sans envoi
          </span>
          {count > 0 && (
            <button type="button" onClick={() => setAnswers(emptyAnswers)}>
              Effacer mes réponses
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export const components = { Gallery, Compare, Questionnaire }
