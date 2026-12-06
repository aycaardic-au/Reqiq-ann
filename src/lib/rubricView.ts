import type { HintMetric, RubricMetric, UiLang } from './config'

/** Shared by the briefing pages and the annotation screen so both show the metric information in the same layout. */
export type Sample = NonNullable<RubricMetric['samples']>[number]

export const sampleText = (s: Sample, lang: UiLang) => (lang === 'en' ? s.text_en ?? null : s.text)
export const sampleReason = (s: Sample, lang: UiLang) => (lang === 'en' ? s.reason_en : s.reason_tr)

/**
 * A scoring-guide sample cell may hold several examples (one per line). If the rationale has the same number of lines,
 * each example is followed by its own rationale; otherwise all examples come first and the rationale follows once.
 */
export function sampleItems(s: Sample, lang: UiLang): { text: string; reason: string }[] {
  const texts = (sampleText(s, lang) ?? '').split('\n').map((x) => x.trim()).filter(Boolean)
  const reasons = (sampleReason(s, lang) ?? '').split('\n').map((x) => x.trim()).filter(Boolean)
  if (texts.length > 1 && reasons.length === texts.length) return texts.map((text, i) => ({ text, reason: reasons[i] }))
  if (texts.length > 1) return texts.map((text, i) => ({ text, reason: i === texts.length - 1 ? reasons.join(' ') : '' }))
  return [{ text: texts[0] ?? '', reason: reasons.join(' ') }]
}

/**
 * Metric guide: the rationale items ("Topic n …:" then a "0 - …" line and a "1 - …" line) are split so that each rationale can be shown
 * under its own example (score 0 under the score-0 example, score 1 under the score-1 example). Returns null when the rationale
 * cannot be matched to the examples (different counts, missing 0/1 line); the caller then keeps the separate rationale section.
 */
export function hintRationales(hint: HintMetric, lang: UiLang): { zero: string; one: string }[] | null {
  const bad = hint.bad?.[lang] ?? []
  const partial = hint.partial?.[lang] ?? []
  const items = hint.rationale?.[lang] ?? []
  if (!items.length || bad.length !== items.length || partial.length !== items.length) return null
  const out: { zero: string; one: string }[] = []
  for (const item of items) {
    const parts: { zero: string[]; one: string[] } = { zero: [], one: [] }
    let cur: string[] | null = null
    for (const line of item.split('\n').map((l) => l.trim()).filter(Boolean)) {
      if (/^0\s*-\s/.test(line)) { cur = parts.zero; cur.push(line) }
      else if (/^1\s*-\s/.test(line)) { cur = parts.one; cur.push(line) }
      else if (cur) cur.push(line) // continuation of the previous rationale line
      // lines before the first "0 -" / "1 -" are the topic heading ("Topic 1 (…):"), which is no longer shown
    }
    if (!parts.zero.length || !parts.one.length) return null
    out.push({ zero: parts.zero.join(' '), one: parts.one.join(' ') })
  }
  return out
}
