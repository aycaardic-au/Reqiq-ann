"""Build config/rubric_v1.4.json (file name kept) from the rubric workbook Scoring_Rubric_v1.x.xlsx.

Usage: python scripts/build_rubric.py <Scoring_Rubric.xlsx> [--out config/rubric_v1.4.json]

Mapping (sheet / column -> JSON):
  3_Level_Scale        rows 2-4: A label.tr, E label.en, C definition.tr, F definition.en
  2_Level_Guidance     rows 2-7: C question.tr, E question.en, D guidance.tr, F guidance.en
  Metric-Specific Scoring Anchors rows 2-7: C/D/E anchors 0/1/2 tr, F/G/H anchors 0/1/2 en
  3_Level_Samples      rows 2-7: C/D/E text, G/H/I text_en; F/J "Kısa gerekçe" split on "0:", "1:", "2:" -> reason_tr / reason_en
name_tr, partial_scope_note, name_tr_status are kept from the existing JSON (not in the workbook).
Degerlendirme_Yonerge is not part of this JSON (briefing items are in ui_texts.json).
"""
import argparse, json, re
from pathlib import Path
import openpyxl

ROOT = Path(__file__).resolve().parent.parent
EXISTING = ROOT / "config" / "rubric_v1.4.json"
SPLIT = re.compile(r"(?:^|\s)([012]):\s+")


def end_with_period(text):
    """Workbook keeps ';' at the end of rationale sentences; the tool shows them ending with '.'.
    Only a trailing ';' is replaced; ';' inside a sentence stays. (Same rule: src/lib/rationaleText.ts)"""
    t = str(text).strip()
    return t[:-1].rstrip() + "." if t.endswith(";") else t


def reasons(cell):
    text = str(cell or "").strip()
    parts = SPLIT.split(text)
    out = {}
    for i in range(1, len(parts) - 1, 2):
        out[int(parts[i])] = end_with_period(parts[i + 1])
    if set(out) != {0, 1, 2}:
        raise SystemExit(f"Cannot split rationale into 0/1/2: {text[:80]}")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("workbook", type=Path)
    ap.add_argument("--out", type=Path, default=EXISTING)
    ap.add_argument("--label", default=None, help="version_label (default: from workbook file name, e.g. v1.9)")
    args = ap.parse_args()
    old = json.loads(EXISTING.read_text(encoding="utf-8"))
    keep = {m["id"]: m for m in old["metrics"]}
    wb = openpyxl.load_workbook(args.workbook)
    sc, gd, sm, an = (wb[n] for n in ("3_Level_Scale", "2_Level_Guidance", "3_Level_Samples", "Metric-Specific Scoring Anchors"))
    m = re.search(r"v\d+\.\d+", args.workbook.name)
    label = args.label or (m.group(0) if m else old["version_label"])
    status_src = f"{label} workbook"
    scale = {}
    for r, k in ((2, "0"), (3, "1"), (4, "2")):
        scale[k] = {"label": {"tr": sc.cell(r, 1).value, "en": sc.cell(r, 5).value},
                    "definition": {"tr": sc.cell(r, 3).value, "en": sc.cell(r, 6).value, "en_status": f"{status_src} (EN; reviewed)"}}
    metrics = []
    for r in range(2, 8):
        mid = gd.cell(r, 1).value
        assert an.cell(r, 1).value == mid == sm.cell(r, 1).value, mid
        k = keep[mid]
        rt, re_ = reasons(sm.cell(r, 6).value), reasons(sm.cell(r, 10).value)
        samples = [{"score": s, "text": sm.cell(r, 3 + s).value, "text_en": sm.cell(r, 7 + s).value,
                    "reason_tr": rt[s], "reason_en": re_[s]} for s in (0, 1, 2)]
        met = {"id": mid, "name_en": gd.cell(r, 2).value, "name_tr": k["name_tr"], "partial_scope_note": k["partial_scope_note"],
               "question": {"tr": gd.cell(r, 3).value, "en": gd.cell(r, 5).value, "en_status": f"{status_src} (EN; reviewed)"},
               "guidance": {"tr": gd.cell(r, 4).value, "en": gd.cell(r, 6).value, "en_status": f"{status_src} (EN; reviewed)"},
               "anchors": {str(s): {"tr": an.cell(r, 3 + s).value, "en": an.cell(r, 6 + s).value, "en_status": f"{status_src} (EN; reviewed)"} for s in (0, 1, 2)},
               "samples": samples}
        if "name_tr_status" in k:
            met["name_tr_status"] = k["name_tr_status"]
        metrics.append(met)
    out = {"version_label": label, "source": f"{args.workbook.name} (Drive: 5.Rubrick)",
           "status": f"Synced from {label} workbook: TR verbatim; EN from workbook.", "scale": scale, "metrics": metrics}
    args.out.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Written:", args.out)


if __name__ == "__main__":
    main()
