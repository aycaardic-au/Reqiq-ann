import type { UiLang } from './config'

/**
 * Entry page of this visit (26 Dec 2026). index.html = Turkish (default); index2.html = English, for participants abroad.
 * index2.html carries data-entry="en" on <html>; both pages load the same application. The entry page sets only the language
 * in which the first screen (K1) opens; the participant can change it there with the language toggle.
 */
export const ENTRY_LANG: UiLang = document.documentElement.dataset.entry === 'en' ? 'en' : 'tr'
