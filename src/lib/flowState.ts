import type { LanguagePref, UiLang } from './config'
import { ENTRY_LANG } from './entry'

/**
 * Flow progress kept in localStorage (D-24):
 * consent (K1) → form (K3) → intro (K4) → annotate (K5) → batch_complete (K6) → thankyou
 * The session row is created when the form is submitted (D-24); see session.ts.
 */
export type Step = 'consent' | 'form' | 'intro' | 'briefing' | 'annotate' | 'batch_complete' | 'thankyou'

export interface BatchSummary { batchCount: number; batchNumber?: number; total: number; canContinue: boolean }

export interface FlowState {
  step: Step
  language: LanguagePref | null
  /** Interface language from the toggle; missing = Turkish (D-86). */
  uiLang?: UiLang
  /** Entry page on which consent was given; missing = Turkish page. */
  entry?: UiLang
  /** Language of the consent form that was accepted; missing = Turkish. */
  consentLang?: UiLang
  summary?: BatchSummary
}

const KEY = 'reqiq_ann_flow'
const STEPS: Step[] = ['consent', 'form', 'intro', 'briefing', 'annotate', 'batch_complete', 'thankyou']
export const INITIAL_FLOW: FlowState = { step: 'consent', language: null, uiLang: ENTRY_LANG }

export function readFlow(): FlowState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return INITIAL_FLOW
    const s = JSON.parse(raw) as FlowState
    if (STEPS.includes(s.step)) return s.uiLang === 'en' ? s : { ...s, uiLang: 'tr' }
  } catch {
    /* storage unavailable or corrupt: start again */
  }
  return INITIAL_FLOW // also covers states saved by the earlier flow (v1.x)
}

export function writeFlow(s: FlowState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* storage unavailable: flow still works for this page load */
  }
}

let resetRequested = false

/**
 * FR-SES-010: the address ".../#/reset" clears this browser's flow state only.
 * The check runs once, when this module loads, so a router that changes the hash
 * later cannot hide the request. The hash is then set back to "#/", so a reload does not reset again.
 */
try {
  if (typeof window !== 'undefined' && window.location.hash.replace(/\/+$/, '') === '#/reset') {
    resetRequested = true
    clearLocal()
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`)
  }
} catch {
  /* storage or history unavailable: no reset */
}

/** True once when the reset was requested; the caller then starts at K1. */
export function consumeResetHash(): boolean {
  if (!resetRequested) return false
  resetRequested = false
  return true
}

export function clearLocal(): void {
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem('reqiq_ann_session')
    localStorage.removeItem('reqiq_ann_drafts')
  } catch {
    /* nothing to clear */
  }
}
