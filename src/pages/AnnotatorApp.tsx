import { useCallback, useEffect, useState } from 'react'
import { fill, loadActiveConfig, pickLang, type RubricContent, type UiLang } from '../lib/config'
import { ENTRY_LANG } from '../lib/entry'
import { clearLocal, consumeResetHash, INITIAL_FLOW, readFlow, writeFlow, type FlowState } from '../lib/flowState'
import { createSession, endSession, finishSession, readSession, saveBackground, saveUiLang, withdrawSession } from '../lib/session'
import ConsentPage from '../screens/ConsentPage'
import InfoForm from '../screens/InfoForm'
import Intro from '../screens/Intro'
import AnnotateStep from '../screens/AnnotateStep'
import Briefing from '../screens/Briefing'
import { BatchComplete, ThankYou } from '../screens/BatchEnd'
import { Ended, EndSession, GuideLink, LangToggle, TopBar, type EndChoice } from '../screens/SessionChrome'

/**
 * Annotator flow (D-24):
 * K1 Giriş + Onam → K3 Bilgi formu → K4 Yönerge → K5 Değerlendirme → K6 Set tamamlandı → Teşekkürler
 * Implemented: K1–K6 and Teşekkürler. Texts all from rubric_config (FR-CFG-TXT-001). The interface language, K1 and K2 included, follows
 * the language toggle (default: language of the entry page, index.html Turkish, index-en.html English; D-86) and is independent of the requirement language chosen in K3.
 */
export default function AnnotatorApp() {
  const [config, setConfig] = useState<RubricContent | null>(null)
  const [failed, setFailed] = useState(false)
  const [loadTick, setLoadTick] = useState(0)
  const [ended, setEnded] = useState<EndChoice | null>(null)
  const [flow, setFlow] = useState<FlowState>(() => {
    if (consumeResetHash()) return INITIAL_FLOW // /#/reset: start again at K1 (FR-SES-010)
    const f = readFlow()
    // Consent given on the other entry page but no session yet: show the consent form of this page.
    if (f.step === 'form' && !readSession() && (f.entry ?? 'tr') !== ENTRY_LANG) return INITIAL_FLOW
    // Steps after the form need the stored session; without it, start again (FR-SES-004).
    return f.step !== 'consent' && f.step !== 'form' && !readSession() ? INITIAL_FLOW : f
  })
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const onProgress = useCallback((done: number, total: number) => setProgress({ done, total }), [])

  useEffect(() => {
    loadActiveConfig().then(setConfig).catch((e) => {
      console.error(e)
      setFailed(true)
    })
  }, [loadTick])

  // /#/reset typed in a tab that is already open only changes the hash: no reload, so handle it here too.
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.replace(/\/+$/, '') !== '#/reset') return
      clearLocal()
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`)
      setEnded(null)
      setProgress(null)
      setFlow(INITIAL_FLOW)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const uiLang: UiLang = flow.uiLang === 'en' ? 'en' : 'tr'
  const english = uiLang === 'en'
  const pick = <T extends object>(section: { tr: T; en?: Partial<T> }) => pickLang(section, english)

  useEffect(() => {
    if (!config) return
    document.documentElement.lang = uiLang
    document.title = config.app_name[uiLang]
  }, [config, uiLang])

  const update = (s: FlowState) => {
    writeFlow(s)
    setFlow(s)
    window.scrollTo(0, 0)
  }

  if (failed) {
    // FR-CFG-TXT-002: the only hard-coded text — shown when the configuration cannot be loaded.
    return (
      <main className="narrow">
        <section className="panel" role="alert">
          <p lang="tr">Araç şu anda yüklenemiyor. Lütfen daha sonra tekrar deneyin.</p>
          <p lang="en">The tool cannot be loaded at the moment. Please try again later.</p>
          <button type="button" className="btn btn-primary" onClick={() => { setFailed(false); setLoadTick(loadTick + 1) }}>Tekrar dene / Try again</button>
        </section>
      </main>
    )
  }
  if (!config) return <main className="narrow" aria-busy="true"><div className="spinner" /></main>

  const bar = pick(config.session_bar)
  const common = pick(config.common)
  const appName = config.app_name[uiLang]
  const changeUiLang = (l: UiLang) => {
    if (l === uiLang) return
    const s = { ...flow, uiLang: l }
    if (flow.step !== 'consent') writeFlow(s) // K1: not stored, so each entry page opens in its own language
    setFlow(s)
    const sid = readSession()?.session_id
    if (sid) saveUiLang(sid, l) // best effort; no effect on the flow when it fails
  }
  const choose = async (choice: EndChoice) => {
    const sid = readSession()?.session_id
    if (choice === 'pause') { setEnded('pause'); return }
    if (sid) await (choice === 'withdraw' ? withdrawSession(sid) : endSession(sid))
    clearLocal(); setFlow({ ...INITIAL_FLOW, uiLang }); setEnded(!sid && choice === 'end' ? 'unsaved' : choice) // A15: no session yet, nothing was saved
  }
  const end = <EndSession t={bar} c={common} hasSession={Boolean(readSession())} onChoose={choose} />

  if (ended === 'pause') return <><GuideLink floating uiLang={uiLang} /><Ended title={bar.paused_title} body={bar.paused_body} button={bar.paused_button} onRestart={() => setEnded(null)} /></>
  if (ended) {
    return <><GuideLink floating uiLang={uiLang} /><Ended title={bar.ended_title}
      body={ended === 'withdraw' ? bar.withdrawn_body : ended === 'closed' ? (common.session_closed ?? bar.ended_body) : ended === 'unsaved' ? (bar.ended_body_unsaved ?? bar.ended_body) : bar.ended_body}
      button={bar.ended_button} onRestart={() => setEnded(null)} /></>
  }

  switch (flow.step) {
    case 'consent':
      // key: a language change starts K1 again, so consent is always given on the text that is shown
      return (
        <ConsentPage key={uiLang} t={pick(config.consent)} d={pick(config.declined)}
          top={<>
            {config.consent.en && config.declined.en && <LangToggle prominent value={uiLang} onChange={changeUiLang} />}
            <GuideLink uiLang={uiLang} />
          </>}
          onAgree={() => update({ ...flow, step: 'form', uiLang, entry: ENTRY_LANG, consentLang: config.consent.en ? uiLang : 'tr' })} />
      )
    case 'form':
      return (
        <>
          <TopBar appName={appName} step={pick(config.form).step} uiLang={uiLang} onUiLang={changeUiLang} />
          <InfoForm
            t={pick(config.form)}
            c={common}
            onSubmit={async (lang, background) => {
              // Consent version records which consent text was accepted: "2.44" Turkish, "2.44-EN" English
              const s = await createSession(lang, flow.consentLang === 'en' ? `${config.ui_texts_version}-EN` : config.ui_texts_version)
              await saveBackground(s.session_id, background)
              saveUiLang(s.session_id, uiLang) // best effort (migration 0044)
              update({ step: 'intro', language: lang, uiLang, entry: flow.entry, consentLang: flow.consentLang })
            }}
          />
          {end}
        </>
      )
    case 'intro':
      return (
        <>
          <TopBar appName={appName} step={pick(config.intro).step} uiLang={uiLang} onUiLang={changeUiLang} />
          <Intro t={pick(config.intro)} config={config} english={english} onStart={() => update({ ...flow, step: 'briefing' })} />
          {end}
        </>
      )
    case 'briefing':
      // K4b (SRS FR-BRF): one page per metric before the first item of every batch
      return (
        <>
          <TopBar appName={appName} step={(config.briefing ? pick(config.briefing).step : undefined) ?? (english ? 'Step 3 / 4: Metric briefing' : 'Adım 3 / 4: Metrik bilgilendirmesi')} wide uiLang={uiLang} onUiLang={changeUiLang} />
          <Briefing config={config} sessionId={readSession()!.session_id} language={flow.language} uiLang={uiLang}
            onDone={() => update({ ...flow, step: 'annotate' })}
            onEnded={() => { clearLocal(); setFlow({ ...INITIAL_FLOW, uiLang }); setEnded('closed') }} />
          {end}
        </>
      )
    case 'annotate': {
      const t = pick(config.annotate)
      return (
        <>
          <TopBar appName={appName} step={t.step} wide uiLang={uiLang} onUiLang={changeUiLang}
            right={progress && (
              <span className="progress" aria-live="polite">
                <span className="bar"><span style={{ width: `${(100 * progress.done) / Math.max(1, progress.total)}%` }} /></span>
                {fill(t.progress, { done: String(progress.done), total: String(progress.total) })}
              </span>
            )} />
          <AnnotateStep
            config={config}
            sessionId={readSession()!.session_id}
            uiLang={uiLang}
            onProgress={onProgress}
            onBatchDone={(r) => update({ ...flow, step: 'batch_complete',
              summary: { batchCount: r.batch_count, batchNumber: r.batch_number, total: r.total, canContinue: r.can_continue } })}
            onNoMore={() => update({ ...flow, step: 'thankyou' })}
            onEnded={() => { clearLocal(); setFlow({ ...INITIAL_FLOW, uiLang }); setEnded('closed') }}
          />
          {end}
        </>
      )
    }
    case 'batch_complete':
      return (<>
        <GuideLink floating uiLang={uiLang} />
        <BatchComplete
          t={pick(config.batch_complete)}
          batchCount={flow.summary?.batchCount ?? 0}
          batchNumber={flow.summary?.batchNumber}
          total={flow.summary?.total ?? 0}
          canContinue={flow.summary?.canContinue ?? false}
          onContinue={() => { setProgress(null); update({ ...flow, step: 'briefing' }) }}
          onStop={() => update({ ...flow, step: 'thankyou' })}
        />
      </>)
    case 'thankyou': {
      const sid = readSession()!.session_id
      return (<>
        <GuideLink floating uiLang={uiLang} />
        <ThankYou
          t={pick(config.thankyou)}
          c={common}
          total={flow.summary?.total ?? 0}
          sessionId={sid}
          onSubmit={async (comment) => { await finishSession(sid, comment); clearLocal() }}
        />
      </>)
    }
  }
}
