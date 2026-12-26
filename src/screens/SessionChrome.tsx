import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { CommonTexts, SessionBarTexts, UiLang } from '../lib/config'

/**
 * Interface-language toggle (28 Nov 2026, item 6): TR | EN in the top bar.
 * prominent: larger, with full language names, for the first screen (K1; 26 Dec 2026).
 */
export function LangToggle({ value, onChange, prominent = false }: { value: UiLang; onChange: (l: UiLang) => void; prominent?: boolean }) {
  return (
    <div className={`langtoggle${prominent ? ' prominent' : ''}`} role="group" aria-label="Arayüz dili / Interface language">
      <button type="button" lang="tr" aria-pressed={value === 'tr'} aria-label="TR – Türkçe" onClick={() => onChange('tr')}>{prominent ? 'Türkçe' : 'TR'}</button>
      <span className="langsep" aria-hidden="true">|</span>
      <button type="button" lang="en" aria-pressed={value === 'en'} aria-label="EN – English" onClick={() => onChange('en')}>{prominent ? 'English' : 'EN'}</button>
    </div>
  )
}

/** Link to the user guide (PDF, in /public). Opens in a new tab. The guide is in Turkish only. */
export function GuideLink({ uiLang = 'tr', floating = false, wide = false }: { uiLang?: UiLang; floating?: boolean; wide?: boolean }) {
  const label = uiLang === 'en' ? 'User guide (PDF, Turkish)' : 'Kullanım kılavuzu (PDF)'
  return (
    <a className={`guide-link${floating ? ' floating' : ''}${floating && wide ? ' wide' : ''}`} href={`${import.meta.env.BASE_URL}Degerlendirme_Araci_Kullanim_Kilavuzu.pdf`}
      target="_blank" rel="noopener noreferrer" title={label} aria-label={label}>
      <svg width="20" height="20" viewBox="0 0 26 26" aria-hidden="true" focusable="false">
        <circle cx="13" cy="13" r="11.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="13" cy="7.8" r="1.4" fill="currentColor" />
        <path d="M13 11.4 V18.6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </a>
  )
}

/** Top bar with step label, progress (K5) and the interface-language toggle. */
export function TopBar({ appName, step, right, wide, uiLang, onUiLang }: {
  appName: string; step: string; right?: ReactNode; wide?: boolean; uiLang?: UiLang; onUiLang?: (l: UiLang) => void
}) {
  return (
    <header className="top">
      <div className={`top-in${wide ? ' wide' : ''}`}>
        <span className="appname">{appName}</span>
        <span className="stepnow">{step}</span>
        <div className="top-end">
          {right}
          <GuideLink uiLang={uiLang} />
          {uiLang && onUiLang && <LangToggle value={uiLang} onChange={onUiLang} />}
        </div>
      </div>
    </header>
  )
}

export type EndChoice = 'pause' | 'end' | 'withdraw' | 'closed' | 'unsaved'

/**
 * Footer link "Ara ver / Oturumu sonlandır" (NFR-ETH-002, D-32).
 * With a stored session: pause, end and keep answers, or end and delete answers.
 * Before the session exists (K3): a simple confirmation.
 */
export function EndSession({ t, c, hasSession, onChoose }: {
  t: SessionBarTexts; c: CommonTexts; hasSession: boolean; onChoose: (choice: EndChoice) => Promise<void>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [choice, setChoice] = useState<EndChoice | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const open = () => { setChoice(hasSession ? null : 'end'); setError(false); ref.current?.showModal() }
  const confirm = async () => {
    if (!choice) return
    setBusy(true); setError(false)
    try { await onChoose(choice); ref.current?.close() } catch (e) { console.error(e); setError(true) } finally { setBusy(false) }
  }
  const opts: [EndChoice, string, string][] = [
    ['pause', t.opt_pause, t.opt_pause_hint],
    ['end', t.opt_end, t.opt_end_hint],
    ['withdraw', t.opt_withdraw, t.opt_withdraw_hint],
  ]
  return (
    <>
      <div className="foot"><button type="button" className="link" onClick={open}>{t.end_link}</button></div>
      <dialog ref={ref} aria-labelledby="end-title">
        <form method="dialog" className="dlg">
          <h2 id="end-title">{t.end_confirm_title}</h2>
          {hasSession ? (
            <>
              <p className="muted">{t.end_confirm_text}</p>
              {opts.map(([k, label, hint]) => (
                <label key={k} className={`choice${choice === k ? ' on' : ''}${k === 'withdraw' ? ' danger' : ''}`}>
                  <input type="radio" name="endchoice" checked={choice === k} onChange={() => setChoice(k)} />
                  <span><b>{label}</b><br /><span className="muted">{hint}</span></span>
                </label>
              ))}
            </>
          ) : <p>{t.end_confirm_simple}</p>}
          {error && <p className="err" role="alert">{c.save_error}</p>}
          <div className="dlg-actions">
            <button value="cancel" className="btn btn-quiet" disabled={busy}>{t.end_confirm_cancel}</button>
            <button type="button" className={`btn ${choice === 'withdraw' ? 'btn-danger' : 'btn-primary'}`}
              disabled={!choice || busy} onClick={confirm}>{busy ? c.saving : t.end_confirm_ok}</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

export function Ended({ title, body, button, onRestart }: { title: string; body: string; button: string; onRestart: () => void }) {
  useEffect(() => { window.scrollTo(0, 0) }, [])
  return (
    <main className="narrow">
      <section className="panel">
        <h1>{title}</h1>
        <p className="lede">{body}</p>
        <button type="button" className="btn btn-primary" onClick={onRestart}>{button}</button>
      </section>
    </main>
  )
}
