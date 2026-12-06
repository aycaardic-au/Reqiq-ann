import type { HintMetric, UiLang } from '../lib/config'
import { hintRationales } from '../lib/rubricView'

export interface HintLabels { rules: string; bad: string; partial: string; good: string; rationale: string }

/**
 * Metric guide lists (rules, examples per score). The rationale of each example is shown under that example
 * ("0 - …" under the score-0 example, "1 - …" under the score-1 example); the separate rationale section is kept
 * only when the rationale cannot be matched to the examples. Used by the briefing pages and the annotation screen.
 */
export default function HintLists({ hint, lang, labels }: { hint: HintMetric; lang: UiLang; labels: HintLabels }) {
  const rats = hintRationales(hint, lang)
  return (
    <>
      <h4>{labels.rules}</h4>
      <ol>{hint.rules[lang].map((r, i) => <li key={i}>{r}</li>)}</ol>
      <h4>{labels.bad}</h4>
      <ol>{hint.bad[lang].map((r, i) => <li key={i}>{r}{rats && <span className="rat">{rats[i].zero}</span>}</li>)}</ol>
      {hint.partial?.[lang]?.length ? (
        <>
          <h4>{labels.partial}</h4>
          <ol>{hint.partial[lang].map((r, i) => <li key={i}>{r}{rats && <span className="rat">{rats[i].one}</span>}</li>)}</ol>
        </>
      ) : null}
      <h4>{labels.good}</h4>
      <ol>{hint.good[lang].map((r, i) => <li key={i}>{r}</li>)}</ol>
      {!rats && hint.rationale?.[lang]?.length ? (
        <>
          <h4>{labels.rationale}</h4>
          <ol className="rationale">{hint.rationale[lang].map((r, i) => <li key={i}>{r}</li>)}</ol>
        </>
      ) : null}
    </>
  )
}
