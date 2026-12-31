"""Build the data files of the flashcard page (flashcards/) from the HSK CSV.

Run from this folder:  python build_flashcards.py [folder of the unpacked hanzi-writer-data npm package]

- flashcards/words.json: one line per word,
  [id, hanzi, pinyin, meaning, level, example, translation, synonyms, antonyms], in study order.
- flashcards/chars.json: which characters are in which strokes file.
- flashcards/strokes/<n>.json: stroke order data. Only rewritten when the package folder is given,
  which is needed once a word brings in a character that has no stroke data yet.

The page saves study progress by word id, so ids must not change. A word's id is its hanzi, or
hanzi|pinyin where the hanzi is listed more than once. Ids already in words.json are kept.
"""
import collections, csv, hashlib, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, "flashcards")
WORDS, CHARS, STROKES = (os.path.join(APP, n) for n in ("words.json", "chars.json", "strokes"))
CHUNK = 50


def dump(path, rows):
    with open(path, "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n")


def load(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return json.load(f)


split = lambda s: [w for w in (s or "").split("，") if w]
with open(os.path.join(HERE, "hsk-words.csv"), encoding="utf-8-sig", newline="") as f:
    rows = list(csv.DictReader(f))

count = collections.Counter(r["Hanzi"] for r in rows)
old = {(w[1], w[2]): w[0] for w in load(WORDS)}
words = []
for r in rows:
    zi, py = r["Hanzi"], r["Pinyin"]
    wid = old.get((zi, py)) or (zi if count[zi] == 1 else f"{zi}|{py}")
    words.append([wid, zi, py, r["Meaning"], int(r["Level"]), r["Example sentence"], r["Example translation"],
                  split(r.get("Synonyms")), split(r.get("Antonyms"))])
if len({w[0] for w in words}) != len(words):
    sys.exit("Two words share an id: " + str([i for i, n in collections.Counter(w[0] for w in words).items() if n > 1]))
# Level by level, in a mixed order that does not move when other words come or go.
words.sort(key=lambda w: (w[4], hashlib.md5(w[0].encode()).hexdigest()))
dump(WORDS, words)

need = sorted({c for w in words for c in w[1]})
if len(sys.argv) > 1:
    os.makedirs(STROKES, exist_ok=True)
    for name in os.listdir(STROKES):
        if name.endswith(".json"):
            os.remove(os.path.join(STROKES, name))
    chunks = ["".join(need[i:i + CHUNK]) for i in range(0, len(need), CHUNK)]
    for n, chars in enumerate(chunks):
        data = {}
        for c in chars:
            with open(os.path.join(sys.argv[1], c + ".json"), encoding="utf-8") as f:
                d = json.load(f)
            data[c] = {"strokes": d["strokes"], "medians": d["medians"]}
        with open(os.path.join(STROKES, f"{n}.json"), "w", encoding="utf-8") as f:
            f.write("{\n" + ",\n".join(json.dumps(c, ensure_ascii=False) + ":" + json.dumps(d, separators=(",", ":"))
                                       for c, d in data.items()) + "\n}\n")
    dump(CHARS, chunks)
missing = set(need) - set("".join(load(CHARS)))
if missing:
    sys.exit("No stroke data for " + "".join(sorted(missing)) + ". Run again with the hanzi-writer-data folder.")
print(len(words), "words,", len(need), "characters,", len(load(CHARS)), "stroke files")
