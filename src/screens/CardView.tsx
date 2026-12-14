import { useState, type CSSProperties } from 'react'
import type { RubricContent, RubricMetric, UiLang } from '../lib/config'

/** Level rule: plain lines are paragraphs, consecutive "- " lines form a list, a line ending with ":" is a sub-heading. */
function Rule({ text, more, collapsed }: { text: string; more: string; collapsed: boolean }) {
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
  return <>{nodes[0]}<details className="ex3-more"><summary>{more}</summary>{nodes.slice(1)}</details></>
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
            <div key={`r${k}`} className={`ex3-cell ex3-rule s${k}`} style={{ '--col': col, '--row': 2 } as CSSProperties}><Rule text={metric.card[k as '0'][lang]} more={L.more} collapsed={collapsed} /></div>,
            <div key={`t${k}`} className={`ex3-cell ex3-sub s${k}${showEx ? '' : ' last'}`} style={{ '--col': col, '--row': 3 } as CSSProperties}>
              {collapsed
                ? <button type="button" className="ex3-toggle" aria-expanded={showEx} onClick={() => setShowEx(!showEx)}><span aria-hidden="true">{showEx ? '▼' : '▶'}</span> {L.examples}</button>
                : L.examples}
            </div>,
            ...(showEx ? metric.examples : []).map((group, i) => {
              const x = group.find((e) => e.score === Number(k))!
              return (
                <div key={`${k}-${i}`} className={`ex3-cell s${k}${i === metric.examples.length - 1 ? ' last' : ''}`}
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
