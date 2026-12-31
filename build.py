"""Update the JSON batches the widget fetches from the HSK CSV, keeping every word in its place.

Run from this folder:  python build.py
Each batch is a list of [hanzi, pinyin, meaning, level, example, translation, synonyms, antonyms],
where synonyms and antonyms are lists of hanzi (often empty).

The widget saves study progress by position (batch * 50 + index), so a position must never pass to
another word. The committed batches are the record of the order, so do not delete them:
- a word already in the batches keeps its position, wherever its row is in the CSV
- a new word goes at the end
- a word removed from the CSV keeps its position and last content, with a ninth item, true, that marks
  it as removed. Adding it back to the CSV clears the mark.
"""
import csv, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "hsk-words.csv")
OUT = os.path.join(HERE, "batches")
INDEX = os.path.join(HERE, "index.json")
BATCH = 50
REMOVED = 8  # where the "removed" mark sits in a word


def unique(words, key):
    """Map key to word number, leaving out keys that more than one word has."""
    found = {}
    for i, w in words:
        found.setdefault(key(w), []).append(i)
    return {k: v[0] for k, v in found.items() if len(v) == 1}


with open(SRC, encoding="utf-8-sig", newline="") as f:
    split = lambda s: [w for w in (s or "").split("，") if w]
    rows = [[r["Hanzi"], r["Pinyin"], r["Meaning"], int(r["Level"]),
             r["Example sentence"], r["Example translation"],
             split(r.get("Synonyms")), split(r.get("Antonyms"))] for r in csv.DictReader(f)]

seen = set()
for r in rows:
    if (r[0], r[1]) in seen:
        sys.exit(f"{r[0]} {r[1]} is in the CSV twice. Nothing was changed.")
    seen.add((r[0], r[1]))

# Read the current order. Stop if any of it is missing, because a new order would scramble saved progress.
try:
    with open(INDEX, encoding="utf-8") as f:
        index = json.load(f)
    words = []
    for b in range(index["batches"]):
        with open(os.path.join(OUT, f"{b}.json"), encoding="utf-8") as f:
            words += json.load(f)
except FileNotFoundError as e:
    sys.exit(f"{e.filename} is missing. Restore it with git, because it records the word order.")
if len(words) != index["count"]:
    sys.exit(f"The batches hold {len(words)} words but index.json says {index['count']}. Restore them with git.")

# Match CSV rows to positions: by hanzi and pinyin first, then what is left by hanzi alone (the pinyin was
# corrected) or by pinyin and meaning (the hanzi was corrected). Only the first can bring back a removed word.
place = {}  # row number -> position
for key, removed_too in ((lambda w: (w[0], w[1]), True), (lambda w: w[0], False), (lambda w: (w[1], w[2]), False)):
    taken = set(place.values())
    old = unique([(p, w) for p, w in enumerate(words)
                  if p not in taken and (removed_too or len(w) <= REMOVED)], key)
    new = unique([(i, r) for i, r in enumerate(rows) if i not in place], key)
    place.update({i: old[k] for k, i in new.items() if k in old})

taken = set(place.values())
for p, w in enumerate(words):
    if p not in taken and len(w) <= REMOVED:
        print(f"removed, position {p} kept: {w[0]} {w[1]}")
        w.append(True)
for i, r in enumerate(rows):
    if i in place:
        p = place[i]
        if words[p][:2] != r[:2]:
            print(f"corrected at position {p}: {words[p][0]} {words[p][1]} -> {r[0]} {r[1]}")
        elif len(words[p]) > REMOVED:
            print(f"brought back at position {p}: {r[0]} {r[1]}")
        words[p] = r
    else:
        print(f"added at position {len(words)}: {r[0]} {r[1]}")
        words.append(r)

n = (len(words) + BATCH - 1) // BATCH
for b in range(n):
    with open(os.path.join(OUT, f"{b}.json"), "w", encoding="utf-8") as f:
        json.dump(words[b * BATCH:(b + 1) * BATCH], f, ensure_ascii=False, separators=(",", ":"))
with open(INDEX, "w", encoding="utf-8") as f:
    json.dump({"count": len(words), "batchSize": BATCH, "batches": n}, f)
print(len(rows), "words in", n, "batches,", len(words) - len(rows), "removed")
