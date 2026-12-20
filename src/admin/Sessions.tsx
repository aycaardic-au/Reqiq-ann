import { useEffect, useState } from 'react'
import { adminDb, fetchAll } from '../lib/adminClient'
import { loadAll } from './data'
import { buildSheets, type Row } from './exportData'
import { A, profileSummary } from './texts'

interface ClientError { id: number; session_id: string | null; location: string; message: string; created_at: string }

/** "Son kayıt" column: age of last_active_at, which only changes on score saves, batch assignment/completion and comments.
 *  Briefing/form page views and pausing write nothing to sessions, so a long read looks old here. */
const ACTIVE_MINUTES = 15
function activity(r: Row) {
  if (r.withdrawn_at || r.ended_at || !r.last_active_at) return '—'
  const min = Math.max(0, Math.round((Date.now() - new Date(String(r.last_active_at)).getTime()) / 60000))
  return min < ACTIVE_MINUTES
    ? <span className="badge good" title={`Son kayıt ${min} dk önce`}>son 15 dk</span>
    : <span className="badge" title={`Son kayıt ${min} dk önce`}>{ACTIVE_MINUTES} dk'dan eski ({min >= 120 ? `${Math.round(min / 60)} sa` : `${min} dk`})</span>
}

/** Oturumlar (FR-ADM-003/004, FR-QC-005): list, flags, exclusion toggle; recent client errors (NFR-REL-004). */
export default function Sessions({ tick }: { tick: number }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [errors, setErrors] = useState<ClientError[]>([])
  const [err, setErr] = useState('')
  const [reload, setReload] = useState(0)
  const [delMsg, setDelMsg] = useState('')

  useEffect(() => {
    let alive = true
    loadAll().then((d) => { if (alive) setRows(buildSheets(d).Oturumlar_QC) }).catch((e) => setErr((e as Error).message))
    fetchAll<ClientError>('client_errors', 'id').then((x) => { if (alive) setErrors(x.slice(-50).reverse()) }).catch(() => undefined)
    return () => { alive = false }
  }, [tick, reload])

  // 0039/0040: only sessions without scores and idle for at least 60 minutes can be deleted; the server checks this again.
  // A refusal is shown above the table; it must not replace the whole page (decision of 17 Nov 2026).
  const remove = async (sid: string, rater: string) => {
    if (!window.confirm(`${rater} oturumunu silmek istiyor musunuz? Oturumun puanı yok ve son 60 dakikada etkinlik görülmedi; oturum satırı, setleri ve kayıtları kalıcı olarak silinir. Bu işlem geri alınamaz.`)) return
    setDelMsg('')
    const { error } = await adminDb!.rpc('admin_delete_session', { p_session_id: sid })
    if (!error) { setReload(reload + 1); return }
    setDelMsg(/less than 60 minutes/.test(error.message)
      ? `${rater} oturumunda son 60 dakika içinde etkinlik var; şimdilik silinemez. Daha sonra tekrar deneyiniz.`
      : /has scores/.test(error.message) ? `${rater} oturumunun puanı var; silinemez.` : error.message)
  }

  const toggle = async (sid: string, excluded: boolean) => {
    const { error } = await adminDb!.from('sessions').update({ excluded }).eq('session_id', sid)
    if (error) setErr(error.message); else setReload(reload + 1)
  }

  if (err) return <p className="err">{A.error}{err}</p>
  if (!rows) return <p className="muted">{A.loading}</p>
  return (
    <>
      <section className="panel">
        <h2>Oturumlar ({rows.length})</h2>
        {delMsg && <p className="err" role="alert">{delMsg}</p>}
        <p className="muted">Bayraklar set tamamlanınca sunucuda hesaplanır: tutarlılık = dikkat sorusunda 0↔2 farkı; hız = ortanca süre eşik altında. Bayrak oturumu kendiliğinden dışlamaz. Yalnızca puanı olmayan ve son 60 dakikada etkinliği olmayan oturumlar silinebilir; silinen oturumun kodu yeniden kullanılmaz.</p>
        <div className="scroll">
          <table className="tbl">
            <thead><tr><th>Kod</th><th>Referans</th><th>Başlangıç</th><th>Dil</th><th>Tür</th><th>Profil (K3)</th><th>Set</th><th>Öğe</th><th>Ortanca sn</th><th>Dikkat eşleşme</th><th>Bayrak</th><th>Durum</th><th title="Son puan kaydı veya set atama zamanı. Brifing/form okuma ve ara verme burada görünmez.">Son kayıt</th><th>Analize dahil</th><th>Sil</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.session_id)}>
                  <td title={String(r.session_id)}>{r.rater_code}</td>
                  <td><code>{String(r.session_id).slice(0, 8)}</code></td>
                  <td>{String(r.created_at).slice(0, 16).replace('T', ' ')}</td>
                  <td>{r.language_pref}</td>
                  <td>{r.annotator_type}{r.annotator_type_other ? ` (${r.annotator_type_other})` : ''}</td>
                  <td>{profileSummary(r) || '—'}</td>
                  <td>{r.batches_completed}</td>
                  <td>{r.items_scored}/{r.items_assigned}</td>
                  <td>{r.median_seconds_per_item ?? '—'}</td>
                  <td>{r.attention_exact_match_pct == null ? '—' : `%${r.attention_exact_match_pct}`}</td>
                  <td>
                    {r.flag_consistency && <span className="badge bad">tutarlılık</span>} {r.flag_speed && <span className="badge warn">hız</span>}
                  </td>
                  <td>{r.withdrawn_at ? <span className="badge bad">sildi</span> : r.ended_at ? <span className="badge">bitti</span> : <span className="badge good">açık</span>}</td>
                  <td>{activity(r)}</td>
                  <td><input type="checkbox" aria-label={`${r.rater_code} analize dahil`} checked={!r.excluded} disabled={Boolean(r.withdrawn_at)}
                    onChange={(e) => toggle(String(r.session_id), !e.target.checked)} /></td>
                  <td>{Number(r.items_scored) === 0
                    ? <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(String(r.session_id), String(r.rater_code))}>Sil</button>
                    : <span className="muted" title="Puanı olan oturum silinemez">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel mt">
        <h2>Son istemci hataları</h2>
        {errors.length === 0 ? <p className="muted">Kayıt yok.</p> : (
          <div className="scroll">
            <table className="tbl">
              <thead><tr><th>Zaman</th><th>Yer</th><th>Mesaj</th></tr></thead>
              <tbody>{errors.map((e) => <tr key={e.id}><td>{e.created_at.slice(0, 16).replace('T', ' ')}</td><td>{e.location}</td><td className="muted">{e.message.slice(0, 300)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
