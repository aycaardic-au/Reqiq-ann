import type { HintMetric, UiLang } from '../lib/config'
import { hintRationales } from '../lib/rubricView'

export interface HintLabels { rules: string; bad: string; partial: string; good: string; rationale: string; reasonLabel?: string }

/** "… (Score=0)" → "… and Rationales (Score=0)" so the heading says that each example is followed by its rationale. */
function withRationale(heading: string, lang: UiLang): string {
  const add = lang === 'en' ? ' and Rationales' : ' ve Gerekçeleri'
  return /\s*\(Score=/.test(heading) ? heading.replace(/\s*\(Score=/, `${add} (Score=`) : heading + add
}

/** The data lines read "0 - …" / "1 - …"; the score is already given by the section heading, so the prefix is dropped when the label is added. */
const stripScorePrefix = (s: string) => s.replace(/^[01]\s*-\s*/, '')

/**
 * Metric guide lists (rules, examples per score). The rationale of each example is shown under that example
 * ("0 - …" under the score-0 example, "1 - …" under the score-1 example); the separate rationale section is kept
 * only when the rationale cannot be matched to the examples. Used by the briefing pages and the annotation screen.
 */
export default function HintLists({ hint, lang, labels }: { hint: HintMetric; lang: UiLang; labels: HintLabels }) {
  const rats = hintRationales(hint, lang)
  const reasonLabel = labels.reasonLabel ?? (lang === 'en' ? 'Rationale' : 'Gerekçe')
  const rat = (text: string) => <span className="rat"><span className="sample-label">{reasonLabel}:</span> {stripScorePrefix(text)}</span>
  return (
    <>
      <h4>{labels.rules}</h4>
      <ol>{hint.rules[lang].map((r, i) => <li key={i}>{r}</li>)}</ol>
      <h4>{rats ? withRationale(labels.bad, lang) : labels.bad}</h4>
      <ol>{hint.bad[lang].map((r, i) => <li key={i}>{r}{rats && rat(rats[i].zero)}</li>)}</ol>
      {hint.partial?.[lang]?.length ? (
        <>
          <h4>{rats ? withRationale(labels.partial, lang) : labels.partial}</h4>
          <ol>{hint.partial[lang].map((r, i) => <li key={i}>{r}{rats && rat(rats[i].one)}</li>)}</ol>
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
