"""Add Synonyms and Antonyms columns to hsk-words.csv from related/*.tsv.

Each .tsv line is: key<TAB>synonyms<TAB>antonyms, with words split by a full-width comma (，).
key is the hanzi, or "hanzi=meaning" when a hanzi appears more than once with different meanings.
Run from this folder:  python add_related.py   (then python build.py)
"""
import csv, glob, os

HERE = os.path.dirname(os.path.abspath(__file__))
CSV = os.path.join(HERE, "hsk-words.csv")

related = {}
for path in sorted(glob.glob(os.path.join(HERE, "related", "*.tsv"))):
    with open(path, encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            line = line.rstrip("\n")
            if not line.strip():
                continue
            parts = (line.split("\t") + ["", ""])[:3]
            key, syn, ant = (p.strip() for p in parts)
            if key in related:
                print(f"duplicate key {key} in {os.path.basename(path)}:{n}")
            related[key] = (syn, ant)

with open(CSV, encoding="utf-8-sig", newline="") as f:
    rows = list(csv.DictReader(f))

used = set()
for r in rows:
    key = r["Hanzi"] + "=" + r["Meaning"]
    if key not in related:
        key = r["Hanzi"]
    syn, ant = related.get(key, ("", ""))
    if key in related:
        used.add(key)
    r["Synonyms"], r["Antonyms"] = syn, ant

unused = set(related) - used
if unused:
    print("keys that match no word:", " ".join(sorted(unused)))

fields = ["Level", "Hanzi", "Pinyin", "Meaning", "Example sentence", "Example translation", "Synonyms", "Antonyms"]
with open(CSV, "w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=fields)
    w.writeheader()
    w.writerows(rows)

filled = sum(1 for r in rows if r["Synonyms"] or r["Antonyms"])
print(f"{filled} of {len(rows)} words have related words")
