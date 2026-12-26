import { ENTRY_LANG } from './entry'
import { supabase } from './supabase'

/** Annotator-facing texts (ADD-02 §7). Source: config/ui_texts.json → rubric_config. */
export type UiLang = 'en' | 'tr'
export type LanguagePref = 'EN' | 'TR' | 'BOTH'
/** 'researcher' is no longer offered (17 Nov 2026); it stays valid only in old stored rows and the admin import. */
export type AnnotatorType = 'student' | 'industry' | 'other'
/** K3 optional background answers (migrations 0038, 0039). 'prefer_not_to_say' is an explicit answer; skipped = null. */
export type RoleCategory = 'requirements_engineer' | 'systems_engineer' | 'test_engineer' | 'project_manager' | 'software_developer' | 'academic_researcher' | 'other' | 'prefer_not_to_say'
export type ExperienceBand = '0-2' | '3-5' | '6-10' | '11-20' | '20+' | 'prefer_not_to_say'
export type StudyLevel = 'bachelor' | 'masters' | 'phd' | 'other' | 'prefer_not_to_say'
/** Class year, asked only for bachelor students (migration 0040). */
export type StudyYear = 1 | 2 | 3 | 4
export const ROLE_CATEGORIES: RoleCategory[] = ['requirements_engineer', 'systems_engineer', 'test_engineer', 'project_manager', 'software_developer', 'academic_researcher', 'other', 'prefer_not_to_say']
export const EXPERIENCE_BANDS: ExperienceBand[] = ['0-2', '3-5', '6-10', '11-20', '20+', 'prefer_not_to_say']
/** Options shown to students; 'prefer_not_to_say' is no longer offered (the question is optional) but stays valid in old rows. */
export const STUDY_LEVELS: StudyLevel[] = ['bachelor', 'masters', 'phd', 'other']
export const STUDY_YEARS: StudyYear[] = [1, 2, 3, 4]
/** Levels for which the school / department field is shown. */
export const SCHOOL_LEVELS: StudyLevel[] = ['bachelor', 'masters', 'phd']

export interface ConsentTexts {
  title: string
  lede: string
  steps: string[]
  form_title: string
  form_sections: { heading: string; paragraphs: string[] }[]
  contact: string
  choice_title: string
  agree: string
  decline: string
  start_button: string
  choice_required: string
}

export interface DeclinedTexts { title: string; body: string; button: string }

export interface FormTexts {
  step: string
  title: string
  lede: string
  language_question: string
  language_hint: string
  language_options: Record<LanguagePref, string>
  type_question: string
  type_options: Record<AnnotatorType, string>
  other_label: string
  other_warning: string
  /* Optional K3 questions (ui_texts 2.29, migration 0038). Missing keys hide the question. */
  role_question?: string
  role_options?: Record<RoleCategory, string>
  experience_question?: string
  experience_options?: Record<ExperienceBand, string>
  study_level_question?: string
  study_level_options?: Record<StudyLevel, string>
  study_year_question?: string
  /** Link that clears an optional single-choice answer (ui_texts 2.35). */
  clear_choice?: string
  school_label?: string
  required_error: string
  button: string
}

export interface IntroTexts { step: string; title: string; items: string[]; button: string }

export interface SessionBarTexts {
  end_link: string
  end_confirm_title: string
  end_confirm_text: string
  opt_pause: string
  opt_pause_hint: string
  opt_end: string
  opt_end_hint: string
  opt_withdraw: string
  opt_withdraw_hint: string
  end_confirm_ok: string
  end_confirm_cancel: string
  end_confirm_simple: string
  paused_title: string
  paused_body: string
  paused_button: string
  ended_title: string
  ended_body: string
  ended_body_unsaved?: string
  withdrawn_body: string
  ended_button: string
}

export interface CommonTexts { save_error: string; saving: string; not_ready: string; retry?: string; session_closed?: string }

export interface AnnotateTexts {
  step: string
  progress: string
  requirement_title: string
  metric_label: string
  details_button: string
  details_hide: string
  requirement_label: string
  requirement_label_lang: string
  lang_names: Record<'EN' | 'TR', string>
  hint_button: string
  hint_hide: string
  hint_rules: string
  hint_bad: string
  hint_partial?: string
  hint_good: string
  hint_rationale?: string
  note_toggle: string
  note_placeholder: string
  prev: string
  next: string
  finish: string
  incomplete: string
  loading: string
  exhausted: string
  max_reached: string
  to_thankyou: string
  shortcut_hint?: string
  draft_restored?: string
  sample_label?: string
  unsaved_hint?: string
}

export interface AnnotateRubricTexts { partial_note: string }

/** Briefing K4b (SRS v1.4 FR-BRF). Stop-gap: min_seconds is read from texts until app_config (migration 0023) exists. */
export interface BriefingTexts {
  step: string
  title: string
  lede: string
  progress: string
  guidance_heading: string
  hints_heading: string
  block_tr: string
  block_en: string
  wait: string
  prev_button: string
  next_button: string
  start_button: string
  min_seconds?: number
}

export interface BatchCompleteTexts { title: string; title_n?: string; body: string; question: string; continue_button: string; stop_button: string }

export interface ThankYouTexts {
  title: string
  body: string
  session_label: string
  session_note?: string
  comment_label: string
  comment_placeholder: string
  comment_max: string
  button: string
  closed: string
}

export interface RubricExample {
  score: number
  text: Record<UiLang, string>
  reason: Record<UiLang, string> | null
}

/** Scoring card of one metric (built by scripts/build_rubric.py from the scoring card workbook). */
export interface RubricMetric {
  id: string
  name_en: string
  name_tr: string
  question: Record<UiLang, string>
  card: Record<'0' | '1' | '2', Record<UiLang, string>>
  tooltip: Record<'0' | '1' | '2', Record<UiLang, string>>
  /** One group per topic: the examples for score 0, 1 and 2. */
  examples: RubricExample[][]
}

export interface RubricContent {
  ui_texts_version: string
  app_name: Record<UiLang, string>
  /** K1 and K2 follow the language toggle; without 'en' the toggle is not shown on K1. */
  consent: { tr: ConsentTexts; en?: ConsentTexts }
  declined: { tr: DeclinedTexts; en?: DeclinedTexts }
  form: { tr: FormTexts; en?: Partial<FormTexts> }
  intro: { tr: IntroTexts; en?: Partial<IntroTexts> }
  annotate: { tr: AnnotateTexts; en?: Partial<AnnotateTexts> }
  annotate_rubric: Record<UiLang, AnnotateRubricTexts>
  briefing?: { tr: BriefingTexts; en?: Partial<BriefingTexts> }
  batch_complete: { tr: BatchCompleteTexts; en?: Partial<BatchCompleteTexts> }
  thankyou: { tr: ThankYouTexts; en?: Partial<ThankYouTexts> }
  session_bar: { tr: SessionBarTexts; en?: SessionBarTexts }
  common: { tr: CommonTexts; en?: CommonTexts }
  scale: Record<'0' | '1' | '2', { label: Record<UiLang, string> }>
  metrics: RubricMetric[]
  [key: string]: unknown
}

/**
 * D-23 (changed 28 Nov 2026, D-86): the interface language is chosen with a toggle from the information form on (default Turkish)
 * and is independent of the requirement language. K1 and K2 stay Turkish. This constant is only the default.
 */
export const UI_LANG: UiLang = 'tr'

/** Rubric language for one requirement (D-23): EN requirement → EN rubric, TR → TR. */
export function rubricLangFor(languageTag: 'EN' | 'TR'): UiLang {
  return languageTag === 'EN' ? 'en' : 'tr'
}

/** True when every metric carries the scoring card fields. Content without them cannot be shown to participants. */
export function hasCards(metrics: unknown): boolean {
  return Array.isArray(metrics) && metrics.length > 0 && (metrics as Partial<RubricMetric>[]).every((m) => m.card && m.tooltip && m.examples?.length)
}

function isValid(c: unknown): c is RubricContent {
  const x = c as RubricContent | null
  return Boolean(
    x?.consent?.tr?.form_sections && x?.declined?.tr && x?.form?.tr?.language_options &&
      x?.intro?.tr?.items && x?.annotate?.tr?.step && x?.annotate_rubric?.en && x?.thankyou?.tr?.closed &&
      x?.session_bar?.tr?.opt_withdraw && x?.common?.tr?.not_ready && hasCards(x?.metrics),
  )
}

/** Picks the Turkish block, or the English block merged over it for English sessions (missing English keys fall back to Turkish). */
export function pickLang<T extends object>(section: { tr: T; en?: Partial<T> }, english: boolean): T {
  return english && section.en ? ({ ...section.tr, ...section.en } as T) : section.tr
}

/** EXT-CFG-001: load the active rubric configuration at startup. */
export async function loadActiveConfig(): Promise<RubricContent> {
  if (!supabase) {
    if (import.meta.env.DEV) {
      // Local development without Supabase credentials: use the source files.
      const [ui, rubric] = await Promise.all([
        import('../../config/ui_texts.json'),
        import('../../config/rubric_v1.4.json'),
      ])
      return { ...(rubric.default as object), ...(ui.default as object) } as unknown as RubricContent
    }
    throw new Error('Supabase is not configured')
  }
  const { data, error } = await supabase
    .from('rubric_config')
    .select('content')
    .eq('is_active', true)
    .limit(1)
    .single()
  if (error) throw error
  if (!isValid(data?.content)) throw new Error('Active rubric_config lacks UI texts or scoring cards (import config/rubric_v1.4.json)')
  // The English page never falls back to the Turkish consent form: without the English texts it does not open.
  if (ENTRY_LANG === 'en' && !(data.content.consent.en?.form_sections && data.content.declined.en)) {
    throw new Error('Active rubric_config lacks the English consent texts (import config/ui_texts.json, 2.44 or later)')
  }
  return data.content
}

/** Replaces {name} placeholders. */
export function fill(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m)
}
