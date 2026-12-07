import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fill, rubricLangFor, type RubricContent, type RubricMetric, type UiLang } from '../lib/config'
import { isSessionClosed, type BatchItem, type MetricScore } from '../lib/session'
import { sampleItems as sharedSampleItems, sampleText as sharedSampleText, type Sample } from '../lib/rubricView'
import HintLists from './HintLists'

type Draft = Record<string, MetricScore>

/** Longest visible note: this many lines, then the field scrolls. */
const NOTE_MAX_LINES = 2
const PAGE = 10 // numbers shown at once in the number bar
const DRAFT_KEY = 'reqiq_ann_drafts'
const toDraft = (scores: MetricScore[]): Draft => Object.fromEntries(scores.map((s) => [s.metric_id, { ...s }]))
const filled = (d: Draft | undefined) => (d ? Object.values(d).filter((s) => s.score !== null).length : 0)
const sameDraft = (a: Draft | undefined, b: Draft | undefined) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {})
/** First item without a full score set (resume point); the last item when everything is saved. */
const firstOpenIndex = (items: BatchItem[], metricCount: number) => {
  const first = items.findIndex((it) => it.scores.length < metricCount)
  return first === -1 ? items.length - 1 : first
}

/** NFR-REL-005: unsaved selections survive a reload or crash (kept per batch item in localStorage). */
function loadDrafts(): Record<number, Draft> {
  try { return JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}') as Record<number, Draft> } catch { return {} }
}
function storeDrafts(d: Record<number, Draft>): void {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)) } catch { /* storage unavailable */ }
}

/**
 * K5 Değerlendirme (FR-ANN-001..011, D-26, D-28, D-33). Layout B (table with inline note row, 22 Nov 2026).
 * One requirement per page; six metrics as table rows; details and hint panels open under the row; back navigation within the open batch;
 * visible-time measurement (FR-QC-001); draft persistence (NFR-REL-005).
 */
export default function Annotate({
  config, items, uiLang, onSave, onFinish, onProgress, onClosed,
}: {
  config: RubricContent
  items: BatchItem[]
  /** Interface language (top-bar toggle): all texts and metric content; the requirement text keeps its own language. */
  uiLang: UiLang
  onSave: (item: BatchItem, scores: MetricScore[], seconds: number) => Promise<void>
  onFinish: () => Promise<void>
  onProgress: (done: number, total: number) => void
  onClosed: () => void
}) {
  const t = config.annotate.tr
  // All texts follow the interface language (item 6, 28 Nov 2026), independent of the requirement language
  const english = uiLang === 'en'
  const enA = (config.annotate as unknown as { en?: Partial<typeof t> }).en ?? {}
  const ui = (english ? { ...t, ...enA } : t) as typeof t
  const cEn = (config.common as unknown as { en?: Partial<typeof config.common.tr> }).en ?? {}
  const cm = (english ? { ...config.common.tr, ...cEn } : config.common.tr) as typeof config.common.tr
  const metrics = config.metrics
  const lbl = tableLabels(english, ui)
  const [serverDrafts, setServerDrafts] = useState<Record<number, Draft>>(() => Object.fromEntries(items.map((it) => [it.batch_item_id, toDraft(it.scores)])))
  const [drafts, setDrafts] = useState<Record<number, Draft>>(() => {
    const local = loadDrafts()
    const merged: Record<number, Draft> = Object.fromEntries(items.map((it) => [it.batch_item_id, toDraft(it.scores)]))
    for (const it of items) if (local[it.batch_item_id]) merged[it.batch_item_id] = local[it.batch_item_id]
    return merged
  })
  // Items whose unsaved selections were loaded from this browser's stored drafts when the screen opened (page reload / return).
  // Only these get the "selections restored" notice; selections the user has just made on this screen do not.
  const [restoredIds, setRestoredIds] = useState<Set<number>>(() => {
    const local = loadDrafts()
    return new Set(items.filter((it) => {
      const l = local[it.batch_item_id]
      return !!l && filled(l) > 0 && !sameDraft(l, toDraft(it.scores))
    }).map((it) => it.batch_item_id))
  })
  const [saved, setSaved] = useState<Set<number>>(() =>
    new Set(items.filter((it) => it.scores.length === metrics.length).map((it) => it.batch_item_id)))
  const [idx, setIdx] = useState(() => firstOpenIndex(items, metrics.length))
  // Furthest item reached so far: the number bar allows jumps up to it, never beyond (D-28 stays: no skipping unseen items)
  const [frontier, setFrontier] = useState(() => firstOpenIndex(items, metrics.length))
  const pagerRef = useRef<HTMLElement>(null)
  // Number bar shows PAGE numbers at a time; it follows the current item and the arrows peek at the other groups (derived, no effect)
  const [peek, setPeek] = useState<{ page: number; forIdx: number } | null>(null)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const visibleMs = useRef(0)
  const shownAt = useRef<number | null>(null)
  const reqRef = useRef<HTMLElement>(null)

  const item = items[idx]
  // The column headers stick right under the (sticky) requirement box, whose height depends on the text length
  useEffect(() => {
    const el = reqRef.current
    const host = el?.parentElement
    if (!el || !host) return
    const set = () => host.style.setProperty('--req-h', `${el.offsetHeight}px`)
    set()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [item.batch_item_id])
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE))
  const pageNow = peek && peek.forIdx === idx ? peek.page : Math.floor(idx / PAGE)
  const lang = uiLang // rubric content (questions, guidance, hints) follows the interface language
  const reqLang = rubricLangFor(item.language_tag) // only the requirement text keeps its own language
  const draft = drafts[item.batch_item_id] ?? {}
  const dirty = !sameDraft(draft, serverDrafts[item.batch_item_id])
  const restored = restoredIds.has(item.batch_item_id) && dirty && filled(draft) > 0 && !tried

  // FR-QC-001: count only the time the page is visible
  useEffect(() => {
    visibleMs.current = 0
    shownAt.current = document.visibilityState === 'visible' ? performance.now() : null
    const onVis = () => {
      if (document.visibilityState === 'visible') shownAt.current = performance.now()
      else if (shownAt.current !== null) { visibleMs.current += performance.now() - shownAt.current; shownAt.current = null }
    }
    document.addEventListener('visibilitychange', onVis)
    window.scrollTo(0, 0)
    reqRef.current?.focus({ preventScroll: true })
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [idx])

  useEffect(() => { storeDrafts(drafts) }, [drafts])
  // Top bar shows the requirement being worked on (1/N), not the number finished (item 2, 28 Nov 2026)
  useEffect(() => { onProgress(idx + 1, items.length) }, [idx, items.length, onProgress])
  // Keep the current number visible when the number bar scrolls sideways (narrow screens)
  useEffect(() => {
    const nav = pagerRef.current
    const cur = nav?.querySelector<HTMLElement>('[aria-current="step"]')
    if (nav && cur && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = cur.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2
  }, [idx, peek])

  // Warn before leaving with unsaved selections on this item
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const setMetric = useCallback((id: string, patch: Partial<MetricScore>) => {
    // The notice is informational: it goes away as soon as the user changes this item again
    setRestoredIds((r) => {
      if (!r.has(item.batch_item_id)) return r
      const n = new Set(r); n.delete(item.batch_item_id); return n
    })
    setDrafts((d) => {
      const cur = d[item.batch_item_id]?.[id] ?? { metric_id: id, score: null, note: null }
      return { ...d, [item.batch_item_id]: { ...d[item.batch_item_id], [id]: { ...cur, ...patch } } }
    })
  }, [item.batch_item_id])

  const complete = filled(draft) === metrics.length
  const last = idx === items.length - 1
  const finalSave = items.every((it) => it.batch_item_id === item.batch_item_id || saved.has(it.batch_item_id))

  const goTo = (i: number) => {
    if (busy || i === idx || i < 0 || i > frontier) return
    setTried(false)
    setIdx(i)
  }

  const save = async () => {
    setTried(true)
    if (!complete || busy) return
    setBusy(true)
    setError(false)
    try {
      const running = shownAt.current !== null ? performance.now() - shownAt.current : 0
      const seconds = Math.round(((visibleMs.current + running) / 1000) * 10) / 10
      const scores = metrics.map((m) => draft[m.id])
      await onSave(item, scores, seconds)
      setServerDrafts((sd) => ({ ...sd, [item.batch_item_id]: toDraft(scores) }))
      setDrafts((d) => { const n = { ...d }; delete n[item.batch_item_id]; n[item.batch_item_id] = toDraft(scores); return n })
      try { const l = loadDrafts(); delete l[item.batch_item_id]; storeDrafts(l) } catch { /* ignore */ }
      const nextSaved = new Set(saved).add(item.batch_item_id)
      setSaved(nextSaved)
      setTried(false)
      if (nextSaved.size === items.length) {
        try { localStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }
        await onFinish()
        return
      }
      const nextIdx = !last ? idx + 1 : items.findIndex((it) => !nextSaved.has(it.batch_item_id))
      setIdx(nextIdx)
      setFrontier((f) => Math.max(f, nextIdx))
    } catch (e) {
      console.error(e)
      if (isSessionClosed(e)) { onClosed(); return }
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="annotate evaluate">
      <section className="req" aria-labelledby="req-label" ref={reqRef} tabIndex={-1}>
        <div id="req-label" className="req-label">
          <span>{ui.requirement_title}</span>
        </div>
        <p className="req-text" lang={reqLang}>{item.text}</p>
      </section>

      {restored && ui.draft_restored && <p className="notice" role="status">{ui.draft_restored}</p>}

      <div className="mtable" role="group" aria-label={ui.requirement_title}>
        <div className="mt-sticky" aria-hidden="true">
          <div className="mt-scale">
            <b>{lbl.col_score}:</b> {(['0', '1', '2'] as const).map((k) => `${k} ${config.scale[k].label[lang]}`).join(' · ')}
          </div>
          <div className="mt-head">
            <span className="mh-name">{lbl.col_metric}</span>
            <span className="mh-tools" />
            <span className="mh-q">{lbl.col_question}</span>
            <span className="mh-score">{lbl.col_score}</span>
            <span className="mh-note">{lbl.col_note}</span>
          </div>
        </div>
        {metrics.map((m, i) => (
          <MetricRow
            key={`${item.batch_item_id}-${m.id}`}
            n={i + 1}
            m={m}
            lang={lang}
            config={config}
            value={draft[m.id]}
            showError={tried && (draft[m.id]?.score ?? null) === null}
            onChange={(p) => setMetric(m.id, p)}
          />
        ))}
      </div>

      {tried && !complete && <p className="err" role="alert">{ui.incomplete}</p>}
      {error && <p className="err" role="alert">{cm.save_error}</p>}
      <div className="navrow">
        <button type="button" className="btn btn-quiet" disabled={idx === 0 || busy} onClick={() => { setTried(false); setIdx(idx - 1) }}>
          ← {ui.prev}
        </button>
        <nav className="pager" ref={pagerRef} aria-label={lbl.pager_label}>
          {pageCount > 1 && (
            <button type="button" className="pg arrow" disabled={pageNow === 0 || busy} aria-label={lbl.pager_prev}
              onClick={() => setPeek({ page: pageNow - 1, forIdx: idx })}>‹</button>
          )}
          {items.slice(pageNow * PAGE, pageNow * PAGE + PAGE).map((it, k) => {
            const i = pageNow * PAGE + k
            const state = i === idx ? 'cur' : saved.has(it.batch_item_id) ? 'done' : i <= frontier ? 'open' : 'locked'
            return (
              <button key={it.batch_item_id} type="button" className={`pg ${state}`} disabled={i > frontier || busy}
                aria-current={i === idx ? 'step' : undefined} aria-label={fill(lbl.pager_item, { n: String(i + 1) })}
                onClick={() => goTo(i)}>{i + 1}</button>
            )
          })}
          {pageCount > 1 && (
            <button type="button" className="pg arrow" disabled={pageNow >= pageCount - 1 || busy} aria-label={lbl.pager_next}
              onClick={() => setPeek({ page: pageNow + 1, forIdx: idx })}>›</button>
          )}
        </nav>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
          {busy ? cm.saving : finalSave ? ui.finish : ui.next}
        </button>
      </div>
    </main>
  )
}

/** Lit yellow bulb (light rays included), shown on both K5 links. */
/** Open/closed indicator on the guide buttons (down = closed, up = open). */
function Chevron({ open }: { open: boolean }) {
  return (
    <svg className="chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path d={open ? 'M2 8 L6 4 L10 8' : 'M2 4 L6 8 L10 4'} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Bulb() {
  return (
    <svg className="bulb" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <g stroke="#f5b400" strokeWidth="1.6" strokeLinecap="round">
        <line x1="12" y1="0.8" x2="12" y2="2.6" />
        <line x1="2.6" y1="4.4" x2="3.9" y2="5.7" />
        <line x1="21.4" y1="4.4" x2="20.1" y2="5.7" />
        <line x1="0.8" y1="12" x2="2.4" y2="12" />
        <line x1="23.2" y1="12" x2="21.6" y2="12" />
      </g>
      <path d="M12 3a6.5 6.5 0 0 0-3.9 11.7c.7.6 1.1 1.3 1.1 2.2v.6h5.6v-.6c0-.9.4-1.6 1.1-2.2A6.5 6.5 0 0 0 12 3z" fill="#ffd93b" stroke="#c99a06" strokeWidth="1.1" />
      <rect x="9" y="18.4" width="6" height="1.8" rx=".9" fill="#c99a06" />
      <rect x="10" y="21" width="4" height="1.6" rx=".8" fill="#c99a06" />
    </svg>
  )
}

/** Table labels: taken from ui_texts when present (col_* keys), otherwise the built-in defaults (no ui_texts change needed). */
function tableLabels(english: boolean, ui: object) {
  const u = ui as Record<string, string | undefined>
  const d = english
    ? { col_metric: 'Metric', col_question: 'Evaluation question', col_score: 'Score', col_note: 'Note', note_short: '✎ Note', hint_short: 'Metric guide', details_short: 'Scoring guide', close_short: 'Close', reason_label: 'Rationale', pager_label: 'Requirement navigation', pager_item: 'Requirement {n}', pager_prev: 'Previous group of requirements', pager_next: 'Next group of requirements' }
    : { col_metric: 'Metrik', col_question: 'Değerlendirme sorusu', col_score: 'Puan', col_note: 'Not', note_short: '✎ Not', hint_short: 'Metrik rehberi', details_short: 'Puanlama rehberi', close_short: 'Kapat', reason_label: 'Gerekçe', pager_label: 'Gereksinim gezintisi', pager_item: 'Gereksinim {n}', pager_prev: 'Önceki gereksinim grubu', pager_next: 'Sonraki gereksinim grubu' }
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, u[k] ?? v])) as typeof d
}

function MetricRow({
  n, m, lang, config, value, showError, onChange,
}: {
  n: number
  m: RubricMetric
  lang: UiLang
  config: RubricContent
  value: MetricScore | undefined
  showError: boolean
  onChange: (p: Partial<MetricScore>) => void
}) {
  // Panel labels and metric content follow the interface language (item 6, 28 Nov 2026)
  const trT = config.annotate.tr
  const enT = (config.annotate as unknown as { en?: Partial<typeof trT> }).en ?? {}
  const t = (lang === 'en' ? { ...trT, ...enT } : trT) as typeof trT & { hint_heading?: string; details_heading?: string }
  const st = t as typeof trT
  const lbl = tableLabels(lang === 'en', st)
  const hint = useMemo(() => config.hints?.metrics?.find((h) => h.id === m.id), [config, m.id])
  const [hintOpen, setHintOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [noteOpen, setNoteOpen] = useState(Boolean(value?.note))
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const group = `${m.id}-score`
  const sampleText = (s: Sample) => sharedSampleText(s, lang)
  const sampleItems = (s: Sample) => sharedSampleItems(s, lang)
  const noteLen = value?.note?.length ?? 0
  // Note field starts one line high (same height as a metric row) and grows with the text up to NOTE_MAX_LINES lines
  useEffect(() => {
    const el = noteRef.current
    if (!noteOpen || !el) return
    // Up to NOTE_MAX_LINES lines the field grows to fit; beyond that it shows exactly that many lines (no half line cut off) and scrolls
    el.classList.remove('scrolls')
    el.style.height = 'auto'
    const cs = getComputedStyle(el)
    const lh = parseFloat(cs.lineHeight) || 20
    const border = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth)
    const padTop = parseFloat(cs.paddingTop)
    const padBottom = parseFloat(cs.paddingBottom)
    // Count lines (not pixels) so font metric differences between browsers cannot turn a short note into a scrolling one
    const lines = Math.round((el.scrollHeight - padTop - padBottom) / lh)
    const full = el.scrollHeight + border
    const scrolls = lines > NOTE_MAX_LINES
    el.classList.toggle('scrolls', scrolls)
    el.style.height = `${scrolls ? Math.ceil(border + padTop + NOTE_MAX_LINES * lh + 2) : full}px`
    el.style.overflowY = scrolls ? 'auto' : 'hidden'
  }, [noteOpen, value?.note])
  const toggleNote = () => {
    const open = !noteOpen
    setNoteOpen(open)
    if (open) setTimeout(() => noteRef.current?.focus({ preventScroll: true }), 0)
  }

  return (
    <fieldset className={`mrow${showError ? ' missing' : ''}`}>
      <legend className="sr-only">{fill(st.metric_label, { n: String(n) })}: {m.name_tr} / {m.name_en}</legend>
      <div className="mrow-main">
        <div className="mc-name">
          <span className="metric-name">{m.name_en}</span>
          <span className="metric-en">{m.name_tr}</span>
        </div>
        <div className="mc-tools">
          {hint && (
            <button type="button" className="chip chip-metric hint-link" aria-expanded={hintOpen} aria-label={hintOpen ? t.hint_hide : t.hint_button} title={hintOpen ? t.hint_hide : t.hint_button}
              onClick={() => setHintOpen(!hintOpen)}><Bulb />{lbl.hint_short}<Chevron open={hintOpen} /></button>
          )}
          <button type="button" className="chip chip-scoring hint-link" aria-expanded={detailsOpen} aria-label={detailsOpen ? t.details_hide : t.details_button} title={detailsOpen ? t.details_hide : t.details_button}
            onClick={() => setDetailsOpen(!detailsOpen)}><Bulb />{lbl.details_short}<Chevron open={detailsOpen} /></button>
        </div>
        <p className="question" lang={lang}>{m.question[lang]}</p>
        <div className="scores" role="radiogroup" aria-label={`${m.name_tr} / ${m.name_en}`}>
          {(['0', '1', '2'] as const).map((k) => {
            const on = value?.score === Number(k)
            return (
              <label key={k} className={`score s${k}${on ? ' on' : ''}`} title={`${config.scale[k].label[lang]}: ${m.anchors[k][lang]}`}>
                <input type="radio" name={group} checked={on} aria-label={`${k} ${config.scale[k].label[lang]}`}
                  onChange={() => onChange({ score: Number(k) })} />
                <span className="score-head" lang={lang}><b>{k}</b></span>
              </label>
            )
          })}
        </div>
        <button type="button" className={`note-btn${noteLen > 0 ? ' has' : ''}`} aria-expanded={noteOpen} aria-label={st.note_toggle} title={st.note_toggle}
          onClick={toggleNote}>{lbl.note_short}{noteLen > 0 ? ' •' : ''}</button>
      </div>

      {noteOpen && (
        <div className="mrow-note">
          <textarea ref={noteRef} className="note" maxLength={500} rows={1} placeholder={st.note_placeholder} aria-label={`${st.note_placeholder} — ${m.name_tr}`}
            value={value?.note ?? ''} onChange={(e) => onChange({ note: e.target.value })} />
          <span className="note-count" aria-hidden="true">{noteLen}/500</span>
        </div>
      )}

      {hintOpen && hint && (
        <div className="hint-panel" lang={lang}>
          <div className="panel-head">
            <h3 className="panel-title">{t.hint_heading ?? 'Metrik Rehberi'}</h3>
            <button type="button" className="panel-close" onClick={() => setHintOpen(false)} aria-label={t.hint_hide}>{lbl.close_short} ✕</button>
          </div>
          <HintLists hint={hint} lang={lang} labels={{ rules: t.hint_rules, bad: t.hint_bad, partial: t.hint_partial ?? 'Kısmen uyumlu örnekler', good: t.hint_good, rationale: t.hint_rationale ?? 'Puan gerekçeleri (0 ve 1)' }} />
        </div>
      )}

      {detailsOpen && (
        <div className="details-panel" lang={lang}>
          <div className="panel-head">
            <h3 className="panel-title">{t.details_heading ?? 'Puanlama Rehberi'}</h3>
            <button type="button" className="panel-close" onClick={() => setDetailsOpen(false)} aria-label={t.details_hide}>{lbl.close_short} ✕</button>
          </div>
          <p>{m.guidance[lang]}</p>
          <dl>
            {(['0', '1', '2'] as const).map((k) => {
              const sample = m.samples?.find((s) => s.score === Number(k) && sampleText(s))
              return (
                <div key={k}>
                  <dt><b>{k}</b> {config.scale[k].label[lang]}</dt>
                  <dd>{m.anchors[k][lang]}</dd>
                  {sample && (
                    <dd className="sample">
                      {sampleItems(sample).map((it, i) => (
                        <div key={i}>
                          <span className="sample-label">{t.sample_label ?? 'Örnek'}:</span> “{it.text}”
                          {it.reason && <span className="muted"> — <span className="sample-label">{lbl.reason_label}:</span> {it.reason}</span>}
                        </div>
                      ))}
                    </dd>
                  )}
                </div>
              )
            })}
          </dl>
        </div>
      )}
    </fieldset>
  )
}
