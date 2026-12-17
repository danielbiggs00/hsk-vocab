"""Split the HSK CSV into small shuffled JSON batches for the widget to fetch.

Run from this folder:  python build.py
Each batch is a list of [hanzi, pinyin, meaning, level, example, translation, synonyms, antonyms],
where synonyms and antonyms are lists of hanzi (often empty).
"""
import csv, json, os, random

SRC = os.path.join(os.path.dirname(__file__), "hsk-words.csv")
OUT = os.path.join(os.path.dirname(__file__), "batches")
BATCH = 50
SEED = 2026  # fixed so batch contents stay stable between rebuilds

with open(SRC, encoding="utf-8-sig", newline="") as f:
    split = lambda s: [w for w in (s or "").split("，") if w]
    rows = [[r["Hanzi"], r["Pinyin"], r["Meaning"], int(r["Level"]),
             r["Example sentence"], r["Example translation"],
             split(r.get("Synonyms")), split(r.get("Antonyms"))] for r in csv.DictReader(f)]

random.Random(SEED).shuffle(rows)
os.makedirs(OUT, exist_ok=True)
for name in os.listdir(OUT):
    os.remove(os.path.join(OUT, name))
n = (len(rows) + BATCH - 1) // BATCH
for b in range(n):
    with open(os.path.join(OUT, f"{b}.json"), "w", encoding="utf-8") as f:
        json.dump(rows[b * BATCH:(b + 1) * BATCH], f, ensure_ascii=False, separators=(",", ":"))
with open(os.path.join(os.path.dirname(__file__), "index.json"), "w", encoding="utf-8") as f:
    json.dump({"count": len(rows), "batchSize": BATCH, "batches": n}, f)
print(len(rows), "words in", n, "batches")
