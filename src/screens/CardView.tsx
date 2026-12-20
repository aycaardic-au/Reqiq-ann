import { useState, type CSSProperties } from 'react'
import type { RubricContent, RubricMetric, UiLang } from '../lib/config'

/** Open/closed indicator shared by every toggle (down = closed, up = open). */
export function Chevron({ open }: { open: boolean }) {
  return (
    <svg className="chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path d={open ? 'M2 8 L6 4 L10 8' : 'M2 4 L6 8 L10 4'} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Level rule: plain lines are paragraphs, consecutive "- " lines form a list, a line ending with ":" is a sub-heading. */
function Rule({ text, more, collapsed, open, onToggle }: { text: string; more: string; collapsed: boolean; open: boolean; onToggle: () => void }) {
  const blocks: (string | string[])[] = []
  for (const line of text.split('\n')) {
    if (!line.startsWith('- ')) blocks.push(line)
    else if (Array.isArray(blocks[blocks.length - 1])) (blocks[blocks.length - 1] as string[]).push(line.slice(2))
    else blocks.push([line.slice(2)])
  }
  const nodes = blocks.map((b, i) => Array.isArray(b)
    ? <ul key={i}>{b.map((item, j) => <li key={j}>{item}</li>)}</ul>
    : <p key={i} className={i > 0 && b.endsWith(':') ? 'ex3-lead' : undefined}>{b}</p>)
  // When collapsed, only the first paragraph of the rule stays visible; lists and sub-headings open on demand.
  if (!collapsed || nodes.length < 2) return <>{nodes}</>
  return <>{nodes[0]}<button type="button" className="ex3-toggle ex3-more" aria-expanded={open} onClick={onToggle}>{more}<Chevron open={open} /></button>{open && <div className="ex3-morebody">{nodes.slice(1)}</div>}</>
}

/**
 * Scoring card of one metric: three boxes, one per score, each with its level rule and its examples.
 * The same row holds the same requirement at score 0, 1 and 2. Shared by the briefing pages and the annotation screen.
 */
export default function CardView({ metric, scale, lang, collapsed = false }:
  { metric: RubricMetric; scale: RubricContent['scale']; lang: UiLang; collapsed?: boolean }) {
  const en = lang === 'en'
  // Scoring screen only (collapsed): the examples can be closed; they start open. One switch for all three boxes keeps the rows aligned.
  const [showEx, setShowEx] = useState(true)
  // "Details" is one switch too: opening it in one box opens it in all boxes that have it.
  const [showMore, setShowMore] = useState(false)
  const L = en
    ? { examples: 'Examples', example: 'Example', reason: 'Rationale', more: 'Details' }
    : { examples: 'Örnekler', example: 'Örnek', reason: 'Gerekçe', more: 'Ayrıntılar' }
  return (
    <div className="card-view">
      {/* One box per score. Cells of one topic share a grid row; on narrow screens the three boxes stack. */}
      <div className="ex3">
        {(['0', '1', '2'] as const).map((k) => {
          const col = Number(k) + 1
          return [
            <h5 key={k} className={`ex3-head s${k}`} style={{ '--col': col, '--row': 1 } as CSSProperties}>
              <b>{k}</b> {scale[k].label[lang]}
            </h5>,
            <div key={`r${k}`} className={`ex3-cell ex3-rule s${k}`} style={{ '--col': col, '--row': 2 } as CSSProperties}><Rule text={metric.card[k as '0'][lang]} more={L.more} collapsed={collapsed} open={showMore} onToggle={() => setShowMore(!showMore)} /></div>,
            <div key={`t${k}`} className={`ex3-cell ex3-sub s${k}${showEx ? '' : ' last'}`} style={{ '--col': col, '--row': 3 } as CSSProperties}>
              {collapsed
                ? <button type="button" className="ex3-toggle" aria-expanded={showEx} onClick={() => setShowEx(!showEx)}>{L.examples}<Chevron open={showEx} /></button>
                : L.examples}
            </div>,
            ...(showEx ? metric.examples : []).map((group, i) => {
              const x = group.find((e) => e.score === Number(k))!
              return (
                <div key={`${k}-${i}`} className={`ex3-cell ex3-ex s${k}${i === metric.examples.length - 1 ? ' last' : ''}`}
                  style={{ '--col': col, '--row': i + 4 } as CSSProperties}>
                  <span className="ex3-no">{L.example} {i + 1}</span>
                  <p className="ex3-text">{x.text[lang]}</p>
                  {x.reason && <p className="ex3-why"><span className="sample-label">{L.reason}:</span> {x.reason[lang]}</p>}
                </div>
              )
            }),
          ]
        })}
      </div>
    </div>
  )
}
