import { useEffect, useState } from 'react'
import { adminDb, fetchAll } from '../lib/adminClient'
import { Bars, Stacked } from './Charts'
import type { Ses, Sc, Item, Req } from './exportData'
import { A, PROFILE_LABELS } from './texts'

interface Dash {
  sessions: number; sessions_scored: number; sessions_batch_done: number; sessions_excluded: number
  by_language: Record<string, number>; by_type: Record<string, number>
  batches: number; batches_done: number; items_scored: number; score_rows: number
  requirements: Record<string, number>; coverage_target: number; coverage: Record<string, number>
  score_dist: Record<string, { '0': number; '1': number; '2': number }>
  daily: { day: string; n: number }[]; median_seconds: number | null
}

const METRICS: [string, string][] = [
  ['M_IND_01', 'Uygunluk'], ['M_IND_02', 'Açıklık'], ['M_IND_03', 'Tamlık'],
  ['M_IND_04', 'Tekillik'], ['M_IND_05', 'Doğrulanabilirlik'], ['M_IND_06', 'Biçimsel Uyum'],
]
const TYPES: Record<string, string> = { student: 'Öğrenci', industry: 'Sektör', researcher: 'Akademik (eski)', other: 'Diğer', none: 'Yanıtsız' }
const LANGS: Record<string, string> = { EN: 'İngilizce', TR: 'Türkçe', BOTH: 'Her ikisi', none: 'Yanıtsız' }

export default function Dashboard({ tick }: { tick: number }) {
  const [d, setD] = useState<Dash | null>(null)
  const [st, setSt] = useState<{ ended: number; withdrawn: number; strategy: string; config_version: string; flag_consistency: number; flag_speed: number; client_errors_24h: number } | null>(null)
  const [err, setErr] = useState('')
  const [ses, setSes] = useState<Ses[] | null>(null)
  const [perSet, setPerSet] = useState<number | null>(null) // work items per set, without attention checks
  const [cov, setCov] = useState<{ n: number; TR: number; EN: number }[] | null>(null)
  useEffect(() => {
    fetchAll<Ses>('sessions', 'created_at').then(setSes).catch(() => setSes(null))
    // Raters per requirement (attention-check copies and excluded sessions left out).
    Promise.all([fetchAll<Ses>('sessions', 'created_at'), fetchAll<Item>('batch_items', 'batch_item_id'), fetchAll<Sc>('scores', 'score_id'),
      fetchAll<Req>('requirements', 'req_id')])
      .then(([ss, its, sc, reqs]) => {
        const out = new Set(ss.filter((x) => x.excluded).map((x) => x.session_id))
        const att = new Set(its.filter((i) => i.is_attention_check).map((i) => i.batch_item_id))
        const raters = new Map<string, Set<string>>() // req_id -> sessions that scored it (same rule as req_score_sessions)
        for (const r of sc) {
          if (out.has(r.session_id) || att.has(r.batch_item_id)) continue
          let q = raters.get(r.req_id)
          if (!q) { q = new Set(); raters.set(r.req_id, q) }
          q.add(r.session_id)
        }
        // Eligible requirements by exact number of raters, split by requirement language (28 Dec 2026)
        const by = new Map<number, { n: number; TR: number; EN: number }>()
        for (const q of reqs) {
          if (!q.eligible || (q.language_tag !== 'TR' && q.language_tag !== 'EN')) continue
          const n = raters.get(q.req_id)?.size ?? 0
          const row = by.get(n) ?? { n, TR: 0, EN: 0 }
          row[q.language_tag] += 1
          by.set(n, row)
        }
        setCov([...by.values()].sort((a, b) => a.n - b.n))
      }).catch(() => setCov(null))
    adminDb!.rpc('admin_dashboard').then(({ data, error }) => {
      if (error) setErr(error.message); else setD(data as Dash)
    })
    adminDb!.from('app_config').select('batch_size, attention_check_count').eq('id', 1).single().then(({ data }) => {
      const n = data ? Number(data.batch_size) - Number(data.attention_check_count) : 0
      setPerSet(n > 0 ? n : null)
    })
    adminDb!.rpc('admin_status').then(({ data }) => setSt(data as typeof st))
  }, [tick])
  if (err) return <p className="err">{A.error}{err}</p>
  if (!d) return <p className="muted">{A.loading}</p>

  const reqTotal = Object.values(d.requirements).reduce((a, b) => a + b, 0)
  const covKeys = Object.keys(d.coverage).filter((k) => k !== 'target').sort((a, b) => Number(a) - Number(b))
  // Still needed to reach the coverage target, per requirement language. Sets are a minimum: every set must be full and complete.
  const need = (l: 'TR' | 'EN') => (cov ?? []).filter((c) => c.n < d.coverage_target)
    .reduce((a, c) => ({ reqs: a.reqs + c[l], missing: a.missing + c[l] * (d.coverage_target - c.n) }), { reqs: 0, missing: 0 })
  const left = cov ? { TR: need('TR'), EN: need('EN') } : null
  const sets = (missing: number) => (perSet ? Math.ceil(missing / perSet) : '—')
  return (
    <div className="dash">
      <div className="tiles">
        <Tile label="Oturum (bilgi formunu gönderen)" value={d.sessions} />
        <Tile label="Puan veren oturum" value={d.sessions_scored} />
        <Tile label="En az bir seti bitiren" value={d.sessions_batch_done} />
        <Tile label="Tamamlanan set / Açılan set" value={`${d.batches_done} / ${d.batches}`} />
        <Tile label="Puanlanan öğe (gereksinim × oturum)" value={d.items_scored} />
        <Tile label={`Hedefe (${d.coverage_target} puan) ulaşmayan gereksinim: Türkçe / İngilizce`} value={left ? `${left.TR.reqs} / ${left.EN.reqs}` : '—'} />
        <Tile label="Hedef için gereken en az set: Türkçe / İngilizce" value={left && perSet ? `${sets(left.TR.missing)} / ${sets(left.EN.missing)}` : '—'} />
        <Tile label="Ortanca süre / öğe" value={d.median_seconds == null ? '—' : `${Math.round(d.median_seconds)} sn`} />
        <Tile label={`Kapsama hedefine (${d.coverage_target}) ulaşan gereksinim`} value={`${d.coverage.target ?? 0} / ${reqTotal}`} />
        <Tile label="Dışlanan oturum" value={d.sessions_excluded} />
        <Tile label="Sonlandırılan (yanıtlar saklandı)" value={st?.ended ?? '—'} />
        <Tile label="Yanıtlarını silen" value={st?.withdrawn ?? '—'} />
        <Tile label="Bayrak: tutarlılık / hız" value={st ? `${st.flag_consistency} / ${st.flag_speed}` : '—'} />
        <Tile label="İstemci hatası (son 24 saat)" value={st?.client_errors_24h ?? '—'} />
        <Tile label="Etkin örnekleme stratejisi" value={st ? st.strategy : '—'} />
        <Tile label="Etkin yapılandırma sürümü" value={st?.config_version ?? '—'} />
      </div>
      <div className="grid2">
        <section className="panel">
          <h2>Kaç gereksinim kaç kez puanlandı</h2>
          <p className="muted">Farklı oturum sayısına göre gereksinim sayısı (dikkat soruları ve dışlanan oturumlar hariç).</p>
          {cov ? (
            <>
              <Bars rows={cov.map((c) => ({ label: `${c.n} kez${c.n === d.coverage_target ? ' (hedef)' : ''}`, value: c.TR + c.EN }))} />
              <table className="tbl mt">
                <thead><tr><th>Puan sayısı</th><th>Türkçe</th><th>İngilizce</th><th>Toplam</th></tr></thead>
                <tbody>
                  {cov.map((c) => <tr key={c.n}><td>{c.n} kez</td><td>{c.TR}</td><td>{c.EN}</td><td>{c.TR + c.EN}</td></tr>)}
                </tbody>
              </table>
              {left && (
                <>
                  <h2 className="mt">Hedefe ({d.coverage_target} puan) kalan</h2>
                  <table className="tbl">
                    <thead><tr><th></th><th>Türkçe</th><th>İngilizce</th><th>Toplam</th></tr></thead>
                    <tbody>
                      <tr><td>Hedefe ulaşmayan gereksinim</td><td>{left.TR.reqs}</td><td>{left.EN.reqs}</td><td>{left.TR.reqs + left.EN.reqs}</td></tr>
                      <tr><td>Eksik puan</td><td>{left.TR.missing}</td><td>{left.EN.missing}</td><td>{left.TR.missing + left.EN.missing}</td></tr>
                      <tr><td>Gereken en az set</td><td>{sets(left.TR.missing)}</td><td>{sets(left.EN.missing)}</td><td>{sets(left.TR.missing + left.EN.missing)}</td></tr>
                    </tbody>
                  </table>
                  {perSet && <p className="muted">Bir sette {perSet} gereksinim var (dikkat soruları hariç). Yarım kalan setler nedeniyle gerçek sayı daha yüksek olur. "Her iki dil" setleri iki dile de katkı verdiği için toplam, iki dilin toplamından küçük olabilir.</p>}
                </>
              )}
            </>
          ) : (
            <Bars rows={[...covKeys.map((k) => ({ label: `${k} kez`, value: d.coverage[k] })),
              ...(d.coverage.target ? [{ label: `≥ ${d.coverage_target} kez`, value: d.coverage.target }] : [])]} />
          )}
        </section>
        <section className="panel">
          <h2>Metrik başına puan dağılımı</h2>
          <Stacked rows={METRICS.map(([id, name]) => {
            const s = d.score_dist[id] ?? { '0': 0, '1': 0, '2': 0 }
            return { label: name, parts: [s['0'], s['1'], s['2']] }
          })} />
        </section>
        <section className="panel">
          <h2>Oturumlar: dil tercihi</h2>
          <Bars rows={Object.entries(d.by_language).map(([k, v]) => ({ label: LANGS[k] ?? k, value: v }))} />
          <h2 className="mt">Oturumlar: katılımcı türü</h2>
          <Bars rows={Object.entries(d.by_type).map(([k, v]) => ({ label: TYPES[k] ?? k, value: v }))} />
        </section>
        <section className="panel">
          <h2>Bilgi formu: isteğe bağlı yanıtlar</h2>
          <p className="muted">Boş = sorulmadı, atlandı ya da 0038 öncesi / içe aktarma oturumu.</p>
          {!ses ? <p className="muted">{A.loading}</p> : (
            <>
              <h2 className="mt">Çalışan: rol</h2>
              <Bars rows={countBy(ses.filter((x) => x.annotator_type === 'industry'), 'role_category')} />
              <h2 className="mt">Çalışan: çalışma yılı</h2>
              <Bars rows={countBy(ses.filter((x) => x.annotator_type === 'industry'), 'experience_band')} />
              <h2 className="mt">Öğrenci: seviye</h2>
              <Bars rows={countBy(ses.filter((x) => x.annotator_type === 'student'), 'study_level')} />
            </>
          )}
        </section>
        <section className="panel">
          <h2>Günlere göre yeni oturum</h2>
          <Bars rows={d.daily.map((x) => ({ label: x.day, value: x.n }))} />
          <h2 className="mt">Havuz</h2>
          <Bars rows={Object.entries(d.requirements).map(([k, v]) => ({ label: LANGS[k] ?? k, value: v }))} />
        </section>
      </div>
    </div>
  )
}

/** Counts sessions per answer in the fixed option order of the form (FR-ADM-005). */
function countBy(list: Ses[], field: 'role_category' | 'experience_band' | 'study_level') {
  const labels = PROFILE_LABELS[field]
  const n = new Map<string, number>()
  for (const x of list) { const k = x[field] ?? 'none'; n.set(k, (n.get(k) ?? 0) + 1) }
  return Object.keys(labels).filter((k) => n.has(k)).map((k) => ({ label: labels[k], value: n.get(k)! }))
}

function Tile({ label, value }: { label: string; value: number | string }) {
  return <div className="tile"><span className="tile-val">{value}</span><span className="tile-label">{label}</span></div>
}
