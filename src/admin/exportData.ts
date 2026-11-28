/** Builds the export sheets from raw table rows (D-26, D-31). Pure functions; no I/O. */

export interface Req { req_id: string; base_id: string | null; language_tag: string; project_id: string; text_en: string | null; text_tr: string | null; eligible: boolean; source_meta?: Record<string, unknown> }
export interface Ses { session_id: string; rater_code?: string | null; annotator_type: string | null; annotator_type_other: string | null; role_category?: string | null; role_other?: string | null; experience_band?: string | null; study_level?: string | null; study_level_other?: string | null; study_year?: number | null; school_dept?: string | null; ui_lang?: string | null; language_pref: string; batches_completed: number; comment: string | null; excluded: boolean; consent_version: string | null; created_at: string; last_active_at: string; ended_at?: string | null; withdrawn_at?: string | null; flag_consistency?: boolean; flag_speed?: boolean }
export interface Bat { batch_id: string; session_id: string; created_at: string; completed_at: string | null; config_id?: number | null; ac_pairs?: number | null; ac_mismatches?: number | null; ac_max_diff?: number | null; median_seconds?: number | null; sampling_strategy?: string | null }
export interface Cfg { config_id: number; version_label: string; uploaded_at: string; is_active: boolean; note?: string | null }
export interface Item { batch_item_id: number; batch_id: string; req_id: string; position: number; is_attention_check: boolean; attention_check_original_req_id: string | null; time_seconds: number | null; round: number }
export interface Sc { session_id: string; batch_item_id: number; req_id: string; metric_id: string; score: number; note: string | null; annotation_language: string; round: number; created_at: string }
export interface Ref { base_id: string; metric_id: string; llm_score: number; llm_model: string }
/** FR-BRF-006 / FR-BRF-009: one briefing page record per session × batch × metric (migration 0023; read by 0026). */
export interface Brf { session_id: string; batch_id: string; metric_id: string; language_shown: string; visible_seconds: number; completed_at: string | null; created_at: string; config_id: number | null }

export interface RawData { reqs: Req[]; sessions: Ses[]; batches: Bat[]; items: Item[]; scores: Sc[]; refs: Ref[]; cfg: Record<string, unknown>; rubricVersion: string; configs?: Cfg[]; briefing?: Brf[] }

/** K3 optional answers (migration 0038). Empty for sessions created before 0038 and for import sessions. */
export function profileCols(se: Ses | undefined): Row {
  return {
    role_category: se?.role_category ?? null, role_other: se?.role_other ?? null,
    experience_band: se?.experience_band ?? null,
    study_level: se?.study_level ?? null, study_level_other: se?.study_level_other ?? null,
    study_year: se?.study_year ?? null, school_dept: se?.school_dept ?? null,
    ui_lang: se?.ui_lang ?? null,
  }
}

/** FR-ADM-008: export filters. */
export interface ExportFilter {
  includeExcluded: boolean
  includeFlagged: boolean
  language: 'ALL' | 'EN' | 'TR'
  round: 'ALL' | '1' | '2' | '3+'
  coverageMetOnly: boolean
}
export const DEFAULT_FILTER: ExportFilter = { includeExcluded: false, includeFlagged: true, language: 'ALL', round: 'ALL', coverageMetOnly: false }

/** Applies the filters to the raw rows (sessions and scores); requirements stay complete for reference. */
export function applyFilter(d: RawData, f: ExportFilter): RawData {
  const sessions = d.sessions.filter((s) => (f.includeExcluded || !s.excluded) && (f.includeFlagged || !(s.flag_consistency || s.flag_speed)))
  const keep = new Set(sessions.map((s) => s.session_id))
  let scores = d.scores.filter((s) => keep.has(s.session_id))
  if (f.language !== 'ALL') scores = scores.filter((s) => s.annotation_language === f.language)
  if (f.round !== 'ALL') scores = scores.filter((s) => (f.round === '3+' ? s.round >= 3 : s.round === Number(f.round)))
  if (f.coverageMetOnly) {
    const target = Number(d.cfg.coverage_target ?? 3)
    const items = new Map(d.items.map((i) => [i.batch_item_id, i]))
    const raters = new Map<string, Set<string>>()
    for (const s of d.scores) {
      if (items.get(s.batch_item_id)?.is_attention_check || !keep.has(s.session_id)) continue
      raters.set(s.req_id, (raters.get(s.req_id) ?? new Set()).add(s.session_id))
    }
    scores = scores.filter((s) => (raters.get(s.req_id)?.size ?? 0) >= target)
  }
  const briefing = (d.briefing ?? []).filter((b) => keep.has(b.session_id))
  return { ...d, sessions, scores, briefing }
}

/** NFR-SEC-005: neutralise spreadsheet formulas in exported text (CSV/Excel injection). */
export function sanitizeCell(v: Row[string]): Row[string] {
  return typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
}
export const sanitizeRows = (rows: Row[]) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sanitizeCell(v)])) as Row)

export type Row = Record<string, string | number | boolean | null>
export const METRIC_IDS = ['M_IND_01', 'M_IND_02', 'M_IND_03', 'M_IND_04', 'M_IND_05', 'M_IND_06']

const median = (a: number[]) => {
  if (!a.length) return null
  const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
const sd = (a: number[]) => {
  if (a.length < 2) return null
  const m = mean(a)!; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1))
}
const r3 = (v: number | null) => (v == null ? null : Math.round(v * 1000) / 1000)

/** QC_ONERI rules (draft for admin confirmation, sözlük §8). Thresholds live here only; Export.tsx writes the same rule as an Excel formula. */
export const QC_RULES = { failAttentionItems: 2, reviewAttentionItems: 1, reviewFastItems5: 2, reviewFastPct10: 20, reviewUniformPct: 50 }
/** Suggestion only; the final decision is an admin decision. Empty when the session has no scored items. */
export function qcOneri(v: { items_scored: number; dikkat_hatasi_sayisi: number; cok_hizli_oge_sayisi: number; hizli_oge_yuzde: number | null; tekduze_puan_yuzde: number | null; speed_flag: boolean }): string {
  if (!v.items_scored) return ''
  if (v.dikkat_hatasi_sayisi >= QC_RULES.failAttentionItems) return 'QC Fail'
  const review = v.dikkat_hatasi_sayisi >= QC_RULES.reviewAttentionItems || v.cok_hizli_oge_sayisi >= QC_RULES.reviewFastItems5
    || (v.hizli_oge_yuzde ?? 0) >= QC_RULES.reviewFastPct10 || (v.tekduze_puan_yuzde ?? 0) >= QC_RULES.reviewUniformPct || v.speed_flag
  return review ? 'Admin incelemesi' : 'QC Pass'
}

export function buildSheets(d: RawData, filterNote = ''): Record<string, Row[]> {
  const reqBy = new Map(d.reqs.map((r) => [r.req_id, r]))
  const sesBy = new Map(d.sessions.map((s) => [s.session_id, s]))
  const batBy = new Map(d.batches.map((b) => [b.batch_id, b]))
  const itemBy = new Map(d.items.map((i) => [i.batch_item_id, i]))
  const refBy = new Map(d.refs.map((r) => [`${r.base_id}|${r.metric_id}`, r]))
  const cfgLabel = new Map((d.configs ?? []).map((c) => [c.config_id, c.version_label]))
  const target = Number(d.cfg.coverage_target ?? 3)
  const speedSec = Number(d.cfg.speed_flag_threshold_sec ?? 20)

  // Rater codes R001… in order of session creation
  const sesSorted = [...d.sessions].sort((a, b) => a.created_at.localeCompare(b.created_at))
  // 0039: stable code stored per session; the computed number is only a fallback for rows without one
  const code = new Map(sesSorted.map((s, i) => [s.session_id, s.rater_code ?? `R${String(i + 1).padStart(3, '0')}`]))
  // Batch number per session
  const batchNo = new Map<string, number>()
  const perSes = new Map<string, Bat[]>()
  for (const b of d.batches) perSes.set(b.session_id, [...(perSes.get(b.session_id) ?? []), b])
  for (const list of perSes.values()) list.sort((a, b) => a.created_at.localeCompare(b.created_at)).forEach((b, i) => batchNo.set(b.batch_id, i + 1))
  // 0033 / review item 4: batch_number repeats across raters, so the export also carries a unique key
  const batchKey = (batchId: string | null | undefined) => {
    if (!batchId) return null
    const sid = batBy.get(batchId)?.session_id
    return sid ? `${code.get(sid) ?? '?'}-${batchNo.get(batchId) ?? '?'}` : null
  }

  // 1. Raw scores, long format
  const raw: Row[] = d.scores.map((s) => {
    const it = itemBy.get(s.batch_item_id); const r = reqBy.get(s.req_id); const se = sesBy.get(s.session_id)
    return {
      rater_code: code.get(s.session_id) ?? null, session_id: s.session_id,
      annotator_type: se?.annotator_type ?? null, annotator_type_other: se?.annotator_type_other ?? null,
      ...profileCols(se),
      language_pref: se?.language_pref ?? null, session_excluded: se?.excluded ?? null,
      batch_number: it ? batchNo.get(it.batch_id) ?? null : null, batch_key: it ? batchKey(it.batch_id) : null, position: it?.position ?? null,
      batch_item_id: s.batch_item_id, is_attention_check: it?.is_attention_check ?? null,
      req_id: s.req_id, base_id: r?.base_id ?? null, project_id: r?.project_id ?? null, language_tag: s.annotation_language,
      requirement_text: (s.annotation_language === 'EN' ? r?.text_en : r?.text_tr) ?? null, text_en: r?.text_en ?? null, text_tr: r?.text_tr ?? null,
      config_version: it ? cfgLabel.get(batBy.get(it.batch_id)?.config_id ?? -1) ?? null : null,
      metric_id: s.metric_id, score: s.score, note: s.note,
      round: s.round, time_seconds_item: it?.time_seconds ?? null, created_at: s.created_at,
      sampling_strategy: it ? batBy.get(it.batch_id)?.sampling_strategy ?? '(0033 öncesi)' : null,
    }
  }).sort((a, b) => String(a.rater_code).localeCompare(String(b.rater_code)) || Number(a.batch_number) - Number(b.batch_number)
    || Number(a.position) - Number(b.position) || String(a.metric_id).localeCompare(String(b.metric_id)))

  // Analysis rows: no attention-check duplicates, no excluded sessions
  const valid = d.scores.filter((s) => !itemBy.get(s.batch_item_id)?.is_attention_check && !sesBy.get(s.session_id)?.excluded)

  // 2. Wide matrices per metric: rows = requirement, columns = rater (score; blank = not scored by that rater)
  const raters = sesSorted.filter((s) => !s.excluded).map((s) => s.session_id)
  const matrices: Record<string, Row[]> = {}
  for (const m of METRIC_IDS) {
    const cell = new Map<string, number | string>()
    const reqIds = new Set<string>()
    for (const s of valid.filter((x) => x.metric_id === m)) {
      reqIds.add(s.req_id); cell.set(`${s.req_id}|${s.session_id}`, s.score)
    }
    matrices[`Matris_${m}`] = [...reqIds].sort().map((rid) => {
      const r = reqBy.get(rid)
      const row: Row = { req_id: rid, base_id: r?.base_id ?? null, language_tag: r?.language_tag ?? null }
      for (const sid of raters) row[code.get(sid)!] = cell.get(`${rid}|${sid}`) ?? null
      return row
    })
  }

  // 3. Requirement summary per metric (+ reference score)
  const summary: Row[] = []
  for (const r of [...d.reqs].sort((a, b) => a.req_id.localeCompare(b.req_id))) {
    const nSes = new Set(valid.filter((s) => s.req_id === r.req_id).map((s) => s.session_id)).size
    for (const m of METRIC_IDS) {
      const rows = valid.filter((s) => s.req_id === r.req_id && s.metric_id === m)
      const vals = rows.map((s) => s.score)
      const ref = refBy.get(`${r.base_id ?? r.req_id}|${m}`)
      const mu = mean(vals)
      summary.push({
        req_id: r.req_id, base_id: r.base_id, language_tag: r.language_tag, project_id: r.project_id, eligible: r.eligible,
        metric_id: m, n_raters: nSes, n_scores: vals.length,
        n0: vals.filter((v) => v === 0).length, n1: vals.filter((v) => v === 1).length, n2: vals.filter((v) => v === 2).length,
        mean: r3(mu), median: median(vals), sd: r3(sd(vals)),
        reference_score: ref ? ref.llm_score : null,
        reference_model: ref?.llm_model ?? null,
        mean_minus_reference: ref && mu != null ? r3(mu - ref.llm_score) : null,
        coverage_met: nSes >= target,
      })
    }
  }

  // 4. Sessions + quality control
  const sessions: Row[] = sesSorted.map((se) => {
    const sItems = d.items.filter((i) => batBy.get(i.batch_id)?.session_id === se.session_id)
    const times = sItems.map((i) => i.time_seconds).filter((t): t is number => t != null)
    const scoresOf = (itemId: number) => new Map(d.scores.filter((s) => s.batch_item_id === itemId).map((s) => [s.metric_id, s]))
    let acPairs = 0, acSame = 0, acMax = 0, acBad = 0
    for (const ac of sItems.filter((i) => i.is_attention_check)) {
      const orig = sItems.find((i) => i.batch_id === ac.batch_id && !i.is_attention_check && i.req_id === ac.req_id)
      if (!orig) continue
      const a = scoresOf(ac.batch_item_id), o = scoresOf(orig.batch_item_id)
      let rowBad = false
      for (const m of METRIC_IDS) {
        const x = a.get(m), y = o.get(m)
        if (!x || !y) continue
        acPairs++
        if (x.score === y.score) acSame++
        else rowBad = true
        acMax = Math.max(acMax, Math.abs(x.score - y.score))
      }
      if (rowBad) acBad++
    }
    const med = median(times)
    // 0033 review items 6 and 7: fast items and uniform scoring (flags for review only, no automatic exclusion)
    const workTimes = sItems.filter((i) => !i.is_attention_check).map((i) => i.time_seconds).filter((t): t is number => t != null)
    const fastOver = (lim: number) => (workTimes.length ? Math.round((100 * workTimes.filter((t) => t < lim).length) / workTimes.length) : null)
    let fullItems = 0, uniformItems = 0
    for (const it of sItems.filter((i) => !i.is_attention_check)) {
      const vals = [...scoresOf(it.batch_item_id).values()].map((x) => x.score)
      if (vals.length === METRIC_IDS.length) { fullItems++; if (new Set(vals).size === 1) uniformItems++ }
    }
    const row: Row = {
      rater_code: code.get(se.session_id)!, session_id: se.session_id, language_pref: se.language_pref,
      annotator_type: se.annotator_type, annotator_type_other: se.annotator_type_other, ...profileCols(se), consent_version: se.consent_version,
      created_at: se.created_at, last_active_at: se.last_active_at, batches_completed: se.batches_completed,
      items_assigned: sItems.length, items_scored: new Set(d.scores.filter((s) => s.session_id === se.session_id).map((s) => s.batch_item_id)).size,
      median_seconds_per_item: r3(med), speed_flag: med != null && med < speedSec,
      attention_metric_pairs: acPairs, attention_exact_match_pct: acPairs ? Math.round((100 * acSame) / acPairs) : null,
      attention_max_abs_diff: acPairs ? acMax : null,
      dikkat_hatasi_sayisi: acBad,
      cok_hizli_oge_sayisi: workTimes.filter((t) => t < 5).length,
      hizli_oge_yuzde: fastOver(10),
      tekduze_puan_yuzde: fullItems ? Math.round((100 * uniformItems) / fullItems) : null,
      flag_consistency: se.flag_consistency ?? null, flag_speed: se.flag_speed ?? null, ended_at: se.ended_at ?? null, withdrawn_at: se.withdrawn_at ?? null,
      excluded: se.excluded, comment: se.comment,
    }
    row.QC_ONERI = qcOneri({
      items_scored: Number(row.items_scored), dikkat_hatasi_sayisi: acBad, cok_hizli_oge_sayisi: Number(row.cok_hizli_oge_sayisi),
      hizli_oge_yuzde: fastOver(10), tekduze_puan_yuzde: row.tekduze_puan_yuzde as number | null, speed_flag: med != null && med < speedSec,
    })
    return row
  })

  // Batch_QC (review item 4): one row per batch, attention and speed evidence per batch; decision stays at session level
  const scoresByItem = new Map<number, Sc[]>()
  for (const s of d.scores) scoresByItem.set(s.batch_item_id, [...(scoresByItem.get(s.batch_item_id) ?? []), s])
  const batchQc: Row[] = d.batches.map((b) => {
    const bItems = d.items.filter((i) => i.batch_id === b.batch_id)
    const work = bItems.filter((i) => !i.is_attention_check)
    const ac = bItems.filter((i) => i.is_attention_check)
    const wTimes = work.map((i) => i.time_seconds).filter((t): t is number => t != null)
    let uniform = 0, full = 0
    for (const it of work) {
      const vals = (scoresByItem.get(it.batch_item_id) ?? []).map((x) => x.score)
      if (vals.length === METRIC_IDS.length) { full++; if (new Set(vals).size === 1) uniform++ }
    }
    let acBad = 0
    for (const a of ac) {
      const orig = work.find((i) => i.req_id === a.req_id)
      if (!orig) continue
      const x = new Map((scoresByItem.get(a.batch_item_id) ?? []).map((q) => [q.metric_id, q.score]))
      const y = new Map((scoresByItem.get(orig.batch_item_id) ?? []).map((q) => [q.metric_id, q.score]))
      if (METRIC_IDS.some((m) => x.has(m) && y.has(m) && x.get(m) !== y.get(m))) acBad++
    }
    const sid = b.session_id
    return {
      batch_key: `${code.get(sid) ?? '?'}-${batchNo.get(b.batch_id) ?? '?'}`, rater_code: code.get(sid) ?? null,
      batch_number: batchNo.get(b.batch_id) ?? null, session_id: sid, batch_id: b.batch_id,
      sampling_strategy: b.sampling_strategy ?? '(0033 öncesi)', created_at: b.created_at, completed_at: b.completed_at,
      session_excluded: sesBy.get(sid)?.excluded ?? null,
      items_work: work.length, items_attention: ac.length,
      dikkat_hatasi_sayisi: acBad,
      attention_metric_pairs: b.ac_pairs ?? null, attention_metric_mismatches: b.ac_mismatches ?? null, attention_max_abs_diff: b.ac_max_diff ?? null,
      median_seconds_per_item: r3(median(wTimes)),
      hizli_oge_yuzde: wTimes.length ? Math.round((100 * wTimes.filter((t) => t < 10).length) / wTimes.length) : null,
      tekduze_puan_yuzde: full ? Math.round((100 * uniform) / full) : null,
    }
  }).sort((a, b) => String(a.batch_key).localeCompare(String(b.batch_key)))

  const info: Row[] = [
    { key: 'exported_at', value: new Date().toISOString() },
    { key: 'rubric_version', value: d.rubricVersion },
    { key: 'filter', value: filterNote || 'none' },
    { key: 'analysis_rows', value: 'Matris_* and Gereksinim_Metrik_Ozeti exclude attention-check duplicates and excluded sessions; Puanlar_Ham includes everything.' },
    { key: 'matrix_cells', value: '0/1/2 = score, empty = not scored by that rater.' },
    { key: 'flags', value: 'flag_consistency / flag_speed are computed by the server at batch completion (FR-QC-003/004).' },
    { key: 'config_version', value: 'Configuration (rubric + texts) version active when the batch was assigned (FR-CFG-VER-002).' },
    ...Object.entries(d.cfg).map(([k, v]) => ({
      key: k === 'dist_dimensions' ? 'app_config.dist_dimensions (kullanılmıyor: DIST yalnızca sentence_bin kullanır)' : `app_config.${k}`,
      value: typeof v === 'object' ? JSON.stringify(v) : (v as string | number),
    })),
    { key: '--- SAYFA AÇIKLAMALARI ---', value: '' },
    { key: 'Bilgi', value: 'Bu sayfa: dışa aktarım bilgisi, yapılandırma değerleri ve sayfa açıklamaları.' },
    { key: 'Briefing', value: 'Briefing görünme süreleri. rater_code ve batch_key ile eşleştirin (batch_number tek başına benzersiz değil).' },
    { key: 'Puanlar_Ham', value: 'Her değerlendirici × öğe × metrik için tek satır. Dışlanan oturumlar dahil (session_excluded). sampling_strategy: batch oluşturulurken geçerli strateji.' },
    { key: 'Matris_M_IND_01..06', value: 'Metrik başına öğe × değerlendirici tablosu. Boş = puanlanmadı. Yalnızca dahil oturumlar.' },
    { key: 'Gereksinim_Metrik_Ozeti', value: 'Öğe × metrik özeti: n_raters, n0/n1/n2, ortalama, medyan, referans farkı, coverage_met.' },
    { key: 'Alpha_Girdi', value: 'Krippendorff alfa için uzun biçim: birim = req_id × metric_id, değerlendirici = rater_code. Yalnızca dahil oturumlar, dikkat soruları hariç.' },
    { key: 'Oturumlar_QC', value: 'Oturum kalitesi. Bayraklar yalnızca inceleme içindir, otomatik dışlama yapmaz. QC_ONERI: sütun kurallarından türetilen öneri (QC Pass / Admin incelemesi / QC Fail); nihai karar admin tarafından verilir.' },
    { key: 'rater_code', value: 'Oturum oluşturulurken bir kez atanır ve değişmez (migration 0039). Filtreler ve silinen oturumlar kodları kaydırmaz; silinen oturumun kodu yeniden kullanılmaz.' },
    { key: 'K3 profil sütunları', value: 'Puanlar_Ham ve Oturumlar_QC: role_category, role_other, experience_band, study_level, study_level_other, study_year, school_dept, ui_lang (K3 isteğe bağlı yanıtlar, migration 0038; öğrenim düzeyi ve sınıf 0040: study_level = bachelor / masters / phd / other (prefer_not_to_say yalnızca eski satırlarda), study_year = lisans sınıfı 1–4, school_dept = serbest metin okul / bölüm, en fazla 100 karakter; 0039 sürümündeki bachelor_1_2 ve bachelor_3_4 değerleri 0040 ile bachelor olur). Boş = sorulmadı, atlandı ya da 0038 öncesi veya içe aktarma oturumu; prefer_not_to_say = "Belirtmek istemiyorum". experience_band: industry için çalışma yılı (researcher yalnızca 0040 öncesi satırlarda ve içe aktarmada görülür). ui_lang: oturumda en son seçilen arayüz dili (tr / en; migration 0044; gereksinim dilinden bağımsız). Boş = 0044 öncesi, içe aktarma, geri çekilmiş oturum ya da kayıt yazılamadı.' },
    { key: 'Batch_QC', value: 'Batch bazlı kalite kanıtı: dikkat sorusu sonuçları, medyan süre, hızlı öğe ve tekdüze puan oranları. Karar oturum düzeyindedir; bu sayfa yalnızca incelemeye yardımcıdır.' },
  ]

  // 5. Briefing (FR-BRF-009): one row per session × batch × metric. Briefing time is never added to item time (FR-BRF-007).
  const briefing: Row[] = (d.briefing ?? []).map((b) => ({
    rater_code: code.get(b.session_id) ?? null, session_id: b.session_id,
    batch_number: batchNo.get(b.batch_id) ?? null, batch_key: batchKey(b.batch_id), batch_id: b.batch_id, metric_id: b.metric_id,
    language_shown: b.language_shown, visible_seconds: r3(b.visible_seconds), completed_at: b.completed_at,
    created_at: b.created_at, config_version: cfgLabel.get(b.config_id ?? -1) ?? null,
    session_excluded: sesBy.get(b.session_id)?.excluded ?? null,
  })).sort((a, b) => String(a.rater_code).localeCompare(String(b.rater_code)) || Number(a.batch_number) - Number(b.batch_number)
    || String(a.metric_id).localeCompare(String(b.metric_id)))

  const alpha: Row[] = valid.map((s) => {
    const it = itemBy.get(s.batch_item_id); const r = reqBy.get(s.req_id)
    return { rater_code: code.get(s.session_id) ?? null, req_id: s.req_id, base_id: r?.base_id ?? null, language_tag: s.annotation_language,
      metric_id: s.metric_id, score: s.score, round: s.round, batch_key: it ? batchKey(it.batch_id) : null }
  }).sort((a, b) => String(a.metric_id).localeCompare(String(b.metric_id)) || String(a.req_id).localeCompare(String(b.req_id)) || String(a.rater_code).localeCompare(String(b.rater_code)))

  return { Bilgi: info, Briefing: briefing, Puanlar_Ham: raw, ...matrices, Gereksinim_Metrik_Ozeti: summary, Oturumlar_QC: sessions, Batch_QC: batchQc, Alpha_Girdi: alpha }
}
