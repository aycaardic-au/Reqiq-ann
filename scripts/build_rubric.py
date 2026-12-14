"""Build config/rubric_v1.4.json (file name kept) from the scoring card workbook.

Usage: python scripts/build_rubric.py <Puanlama_Karti_*.xlsx> [--out config/rubric_v1.4.json] [--label "..."]

Mapping (sheet -> JSON):
  Kart_Metin_EN / Kart_Metin_TR  B "M_IND_0n <name>", D card: "Q:"/"S:" question, then "0:", "1:", "2:" levels;
                   a level may continue over further lines (sub-headings and "- " list items)
  Ornekler         B metric, D source, E topic, F score, G/H text EN/TR, I/J rationale EN/TR
  3_Level_Scale    rows 2-4: A label.tr, D label.en, C definition.tr, E definition.en
  Tooltip          A metric id, C score, D tooltip TR, E tooltip EN
Degerlendirme_Yonerge is not part of this JSON (the instruction items are in ui_texts.json).
"""
import argparse, json, re
from pathlib import Path
import openpyxl

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "config" / "rubric_v1.4.json"
IDS = [f"M_IND_0{i}" for i in range(1, 7)]
SCORES = ("0", "1", "2")


def fail(msg):
    raise SystemExit(msg)


def txt(v):
    return str(v).strip() if v is not None else ""


def cards(ws, q_prefix):
    """{metric id: (name, {'Q'|'0'|'1'|'2': text})}.
    A line starting with "Q:"/"S:", "0:", "1:" or "2:" opens a part; the lines after it belong to that part."""
    out = {}
    for r in range(2, 8):
        mid, name = txt(ws.cell(r, 2).value).split(" ", 1)
        parts = []
        for line in (l.strip() for l in txt(ws.cell(r, 4).value).split("\n")):
            m = re.match(rf"({q_prefix}|0|1|2):\s*(.*)", line)
            if m:
                parts.append(("Q" if m[1] == q_prefix else m[1], [m[2]]))
            elif line:
                if not parts:
                    fail(f"{ws.title} {mid}: text before the {q_prefix}: line")
                parts[-1][1].append(line)
        if [k for k, _ in parts] != ["Q", *SCORES]:
            fail(f"{ws.title} {mid}: expected {q_prefix}:, 0:, 1:, 2: once each, in this order")
        out[mid] = (name, {k: "\n".join(v) for k, v in parts})
    if list(out) != IDS:
        fail(f"{ws.title}: metric ids {list(out)}")
    return out


def reason(cell, score):
    """Strip the '0 - ' score prefix; a trailing ';' is shown as '.'."""
    t = re.sub(rf"^{score}\s*-\s*", "", txt(cell))
    if t.endswith(";"):
        t = t[:-1].rstrip() + "."
    return t


def examples(ws):
    """{metric id: [group]}; a group is one (source, topic) with its score 0/1/2 examples."""
    groups = {m: {} for m in IDS}
    for r in ws.iter_rows(min_row=2, values_only=True):
        if not r[0]:
            continue
        no, mid, source, topic, score = r[0], txt(r[1]), txt(r[3]), txt(r[4]), int(r[5])
        text = {"en": txt(r[6]), "tr": txt(r[7])}
        why = {"en": reason(r[8], score), "tr": reason(r[9], score)}
        if not all(text.values()) or bool(why["en"]) != bool(why["tr"]):
            fail(f"Ornekler row {no}: missing EN or TR text")
        groups[mid].setdefault((source, topic), []).append(
            {"score": score, "text": text, "reason": why if why["en"] else None})
    out = {}
    for mid, g in groups.items():
        for key, items in g.items():
            if sorted(i["score"] for i in items) != [0, 1, 2]:
                fail(f"Ornekler {mid} {key}: needs exactly one example per score")
        out[mid] = [sorted(items, key=lambda i: i["score"]) for items in g.values()]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("workbook", type=Path)
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--label", default=None, help="version_label (default: 'Kart' + date/version in the file name)")
    args = ap.parse_args()
    wb = openpyxl.load_workbook(args.workbook, data_only=True)
    m = re.search(r"(\d{8}_v\d+)", args.workbook.name)
    label = args.label or (f"Kart {m.group(1)}" if m else fail("Give --label"))
    en, tr = cards(wb["Kart_Metin_EN"], "Q"), cards(wb["Kart_Metin_TR"], "S")
    ex = examples(wb["Ornekler"])
    tips = {}
    for r in wb["Tooltip"].iter_rows(min_row=2, values_only=True):
        if r[0]:
            tips[(txt(r[0]), str(r[2]))] = {"tr": txt(r[3]), "en": txt(r[4])}
    if set(tips) != {(i, s) for i in IDS for s in SCORES} or not all(all(v.values()) for v in tips.values()):
        fail("Tooltip: 6 metrics x 3 scores with TR and EN expected")
    sc = wb["3_Level_Scale"]
    scale = {k: {"label": {"tr": sc.cell(r, 1).value, "en": sc.cell(r, 4).value},
                 "definition": {"tr": sc.cell(r, 3).value, "en": sc.cell(r, 5).value}}
             for r, k in ((2, "0"), (3, "1"), (4, "2"))}
    metrics = [{"id": i, "name_en": en[i][0], "name_tr": tr[i][0],
                "question": {"tr": tr[i][1]["Q"], "en": en[i][1]["Q"]},
                "card": {s: {"tr": tr[i][1][s], "en": en[i][1][s]} for s in SCORES},
                "tooltip": {s: tips[(i, s)] for s in SCORES},
                "examples": ex[i]} for i in IDS]
    out = {"version_label": label, "source": args.workbook.name, "scale": scale, "metrics": metrics}
    args.out.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Written:", args.out, "| examples:", sum(len(g) for x in ex.values() for g in x))


if __name__ == "__main__":
    main()
