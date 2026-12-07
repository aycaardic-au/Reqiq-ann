/**
 * Rationale sentences are kept with a trailing ";" in the Excel workbooks; the tool shows them ending with ".".
 * Only a trailing ";" is replaced; a ";" inside a sentence stays.
 * Applied on every import path: scripts/build_rubric.py, scripts/build_hints.py (same rule) and Admin → İçe aktar.
 */
export const endWithPeriod = (s: string): string => {
  const t = s.trimEnd()
  return t.endsWith(';') ? t.slice(0, -1).trimEnd() + '.' : s
}

const perLine = (s: string): string => s.split('\n').map(endWithPeriod).join('\n')

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

/** Returns a copy of a rubric object with samples[].reason_tr / reason_en normalized. */
export function normalizeRubric(r: Obj): Obj {
  const metrics = r.metrics
  if (!Array.isArray(metrics)) return r
  return {
    ...r,
    metrics: metrics.map((m) => {
      if (!isObj(m) || !Array.isArray(m.samples)) return m
      return {
        ...m,
        samples: m.samples.map((s) => {
          if (!isObj(s)) return s
          const o: Obj = { ...s }
          for (const k of ['reason_tr', 'reason_en']) if (typeof o[k] === 'string') o[k] = endWithPeriod(o[k] as string)
          return o
        }),
      }
    }),
  }
}

/** Returns a copy of a hints object ({ metrics: [...] }) with rationale.{en,tr} items normalized line by line. */
export function normalizeHints(h: Obj): Obj {
  const metrics = h.metrics
  if (!Array.isArray(metrics)) return h
  return {
    ...h,
    metrics: metrics.map((m) => {
      if (!isObj(m) || !isObj(m.rationale)) return m
      const rat: Obj = { ...m.rationale }
      for (const k of ['en', 'tr']) if (Array.isArray(rat[k])) rat[k] = (rat[k] as unknown[]).map((x) => (typeof x === 'string' ? perLine(x) : x))
      return { ...m, rationale: rat }
    }),
  }
}
