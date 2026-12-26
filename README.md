# Gereksinim Kalite Metrikleri Değerlendirme Aracı (ReqIQ-ANN)

Bilingual (EN/TR) web annotation tool for the MSc thesis "Büyük Dil Modelleri Kullanarak Gereksinim
Belirtimlerinin Otomatik Kalite Değerlendirmesi" (Ankara University).
Specification: Drive `TEZ/5.Rubrick/Web_Tool/` — SRS v2.2 + Addendum 01 v0.5 (sampling) + Addendum 02 v1.6 (screens and texts).
Decision register and open work: Drive `TEZ/ReqIQ_Control/` (`annotation_tool.md`, `ToDO.md`). Export dictionary: `TEZ/5.Rubrick/Web_Tool/Data_Output/export_sozlugu.md`.

## Stack
React 19 + Vite + TypeScript · HashRouter · Supabase (PostgreSQL, Auth) · GitHub Pages via GitHub Actions.
`xlsx` is loaded only in the admin panel.

## Layout
```
src/pages/AnnotatorApp.tsx   annotator flow K1–K6 + thank-you (state machine, localStorage resume)
                             K3 information form: InfoForm.tsx (required language and type, optional follow-ups by type)
src/screens/                 ConsentPage, InfoForm, Intro, AnnotateStep, Annotate, Briefing, BatchEnd, SessionChrome
                             (SessionChrome.tsx also holds GuideLink = the "i" icon that opens the user guide)
                             HintLists.tsx = metric-guide lists (examples + labelled rationale), shared by Annotate and Briefing
src/pages/AdminApp.tsx       admin shell (/#/admin): Özet, Oturumlar, Gereksinimler, Parametreler, Dışa aktar, İçe aktar
src/admin/                   admin views; exportData.ts = pure export builder (filters, sanitising)
src/lib/                     config loader, session + RPC client (retry), admin client, error boundary/reporting,
                             rubricView.ts (sample and rationale helpers for the guide panels)
public/                      Degerlendirme_Araci_Kullanim_Kilavuzu.pdf (user guide, Turkish only; opened from the "i" icon;
                             to update it, replace this file and redeploy)
config/                      ui_texts.json (screen texts), rubric_v1.4.json, metric_hints.json
scripts/                     build_rubric.py (rubric workbook -> rubric_v1.4.json), build_hints.py (metric workbook -> metric_hints.json),
                             build_ui_texts_sql.py (versioned config SQL)
supabase/migrations/         0001–0046, forward-only, run in order in the Supabase SQL Editor
                             (0036 was never applied; 0037 supersedes it)
```

## Entry pages
- `index.html` (`…/Reqiq-ann/`) opens in Turkish; `index-en.html` (`…/Reqiq-ann/index-en.html`) opens in English, for participants abroad.
  Both load the same application (`src/lib/entry.ts`). The first screen (K1) has a larger Türkçe | English toggle; the consent form
  follows it, and a language change clears the consent choice.
- Consent version stored with the session: `2.44` for the Turkish form, `2.44-EN` for the English form.
- English consent texts: `consent.en`, `declined.en` in `ui_texts.json` (2.44 or later). Without them in the active configuration
  the K1 toggle is hidden and `index-en.html` does not open: import `ui_texts.json` before deploying.

## Local development
```bash
npm ci
npm run dev        # without .env.local: texts from config/*.json, RPCs replaced by an in-memory stub
npm run build && npm run lint
```
With a real backend: `cp .env.example .env.local` and fill in `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.

## Deployment
Order: database migration → configuration import → code. Code that calls a new database function fails until the
migration has run; old code keeps working after a migration.

1. Run new migrations in order in Supabase → SQL Editor (each file ends with a verify query).
2. Repo secrets `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`; push to `main` → Actions builds and publishes `gh-pages`.
3. Admin account: Supabase → Authentication → Users → Add user (Auto Confirm) → `INSERT INTO admins …` (see 0015) →
   disable "Allow new users to sign up".

## Operations
- Change screen texts / hints / rubric: edit the JSON in `config/`, then admin → İçe aktar (creates a new configuration
  version; older versions stay and can be re-activated). The rubric JSON is generated from the rubric workbook with
  `python scripts/build_rubric.py <Scoring_Rubric_v1.x.xlsx>`, the hints JSON from the metric workbook with
  `python scripts/build_hints.py <6_metrics_for_web_tool.xlsx>`; these two JSON files are not edited by hand.
- Sources of the rubric texts: `config/rubric_v1.4.json` (score-button tooltips = anchors; scoring guide = questions, guidance,
  anchors, samples) is built from the rubric workbook (current: `Puanlama_Karti_EN_TR_V2_20261222.xlsx`, Drive `TEZ/5.Rubrick`);
  `config/metric_hints.json` (metric guide) from `6_metrics_for_web_tool.xlsx` (Drive `TEZ/2.Metrics/Final`). The assessment
  guideline on the intro screen (`intro.tr.items` / `intro.en.items` in `config/ui_texts.json`) is a copy of the workbook sheet
  `Degerlendirme_Yonerge` (items 1–11) and is updated by hand when that sheet changes (ui_texts 2.43 = Kart V2 20261223).
- Hint rationales: in `metric_hints.json` each bad (0) and partial (1) example carries its rationale (workbook columns M/R),
  shown under that example in the metric guide (`HintLists.tsx`) and as "— Rationale: …" after each scoring-guide example
  (Annotate and Briefing, TR and EN). The labels "Gerekçe" / "Rationale" and the headings "… and Rationales (Score=0/1)" are
  set in code (defaults, no `ui_texts.json` key); the leading "0 - " / "1 - " of a metric-guide rationale line is dropped in the
  display. If a hint has no per-example rationales, the old single "Rationale" section is shown instead (headings unchanged).
- Rationale sentences keep a trailing ";" in the workbooks. `build_rubric.py`, `build_hints.py` and the admin JSON import
  (`src/lib/rationaleText.ts`) replace a trailing ";" at the end of each rationale sentence (or line) with "." before saving;
  a ";" inside a sentence is left as is. The workbooks are not changed.
- Score scale (annotation screen, strip above the column headers: "**Score:** 0 Non-Compliant · 1 Partially Compliant · 2 Compliant";
  Turkish "**Puan:** …"): markup in `Annotate.tsx` (`.mt-scale`), label = the Score column title (`col_score`), style in `index.css`.
  The strip and the column headers (`.mt-sticky`) stay under the sticky requirement box while the rows scroll (top offset
  `--req-h`, measured in `Annotate.tsx`; not sticky when the window is lower than 560 px).
- Version label (migration 0045): a new configuration version is named `UI <ui_texts_version> | Rubrik <rubric version_label>`
  from the merged content, so the label does not depend on which file was uploaded last. A label typed in İçe aktar
  overrides it. Hints carry no version, so a hints-only upload keeps the same label (see date and note in the list).
- Load the full requirement pool / reference labels: admin → İçe aktar (Excel/CSV, template provided).
- Back up: admin → Dışa aktar → Excel, regularly and before any reset.
- After the pilot: admin → Parametreler → "Çalışma verilerini sıfırla" (type SIFIRLA). Rater codes restart at R001.
- Rater codes (R001, …) are stored per session (migration 0039) and never renumbered or reused.
- Delete a test session: admin → Oturumlar → "Sil" (only sessions without scores whose last activity is at least 60 minutes old; the server refuses others and the page shows why; last activity = last score save or batch assignment, so reading the briefing or pausing does not refresh it; the Oturumlar column "Son kayıt" shows the same value).
- Withdrawal ("Oturumu sonlandır ve yanıtlarımı sil", migration 0040): all data of the session (scores, items, batches, briefing views, client errors, answers) is deleted; only a minimal record (code, consent version, times, `excluded`) stays.
- Testing as a participant: `/#/reset` clears this browser's state.

## Security
Only the public publishable key is used in the browser. All tables have RLS; annotators have no direct table access and
write only through SECURITY DEFINER functions with input checks. Admins are Supabase Auth users listed in `admins`.
Exports neutralise spreadsheet formulas. No participant data or secrets are committed to this repository.

## Release checklist
When a package goes live, check that this README (migration range, specification versions, operations) is still current.
