"""Build words.json and hanzi.json for the vocabulary estimator.

Usage: python build_words.py <pleco-export.xml> <large_zh.msgpack.gz> <cedict.json>

- Pleco export: supplies headwords, pinyin and HSK 3.0 level only (its definitions are not copied).
- large_zh.msgpack.gz: from the PyPI package wordfreq 3.1.1 (data CC BY-SA 4.0, includes SUBTLEX-CH).
- cedict.json: from the npm package cedict-json (CC-CEDICT, CC BY-SA 4.0).

Each output row: [hanzi, pinyin, meaning, level 1-7 (7 = levels 7-9), frequency].
hanzi.json has the same columns for each different hanzi in those words: its level is that of the
first word using it, and its frequency counts every word in wordfreq that contains it.
Frequency is on the Zipf scale x 100: 600 = once per thousand words, 300 = once per million.
"""
import collections, csv, gzip, html, json, math, os, re, statistics, sys
import msgpack

HERE = os.path.dirname(os.path.abspath(__file__))
xml_path, freq_path, cedict_path = sys.argv[1:4]
MARKS = {"a": "āáǎà", "e": "ēéěè", "i": "īíǐì", "o": "ōóǒò", "u": "ūúǔù", "ü": "ǖǘǚǜ"}


def tone(syl, n):
    syl = syl.replace("u:", "ü").replace("v", "ü").replace("U:", "Ü")
    if n not in "1234":
        return syl
    low = syl.lower()
    if "a" in low: i = low.index("a")
    elif "e" in low: i = low.index("e")
    elif "ou" in low: i = low.index("o")
    else:
        v = [k for k, c in enumerate(low) if c in "iouü"]
        if not v: return syl
        i = v[-1]
    m = MARKS[low[i]][int(n) - 1]
    return syl[:i] + (m.upper() if syl[i].isupper() else m) + syl[i + 1:]


def marks(p):
    out = re.sub(r"([A-Za-zü:Ü]+?)([1-5])", lambda m: tone(m[1], m[2]) + "\0", p.replace("//", ""))
    parts = [x for x in out.split("\0") if x]
    s = ""
    for x in parts:
        s += ("'" if s and s[-1].isalpha() and x[0].lower() in "aoeāáǎàōóǒòēéěè" else "") + x
    return s.strip()


key = lambda p: re.sub(r"[^a-zü1-5]", "", p.lower().replace("u:", "ü").replace("v", "ü"))
loose = lambda p: re.sub(r"[1-5]", "", key(p))

words = collections.OrderedDict()
for card in re.findall(r"<card .*?</card>", open(xml_path, encoding="utf8").read(), re.S):
    hw = html.unescape(re.search(r'<headword charset="sc">(.*?)</headword>', card)[1])
    pron = re.search(r"<pron[^>]*>(.*?)</pron>", card, re.S)
    lv = min(int(x) for x in re.findall(r"HSK 3\.0 \(2026\)/Level (\d)", card))
    w = words.setdefault(hw, {"p": [], "l": lv})
    if pron and pron[1] not in w["p"]:
        w["p"].append(html.unescape(pron[1]))
    w["l"] = min(w["l"], lv)

freq = {}
for i, bucket in enumerate(msgpack.load(gzip.open(freq_path), raw=False)[1:]):
    for w in bucket: freq[w] = 900 - i

mine = collections.defaultdict(list)
with open(os.path.join(HERE, "..", "hsk-words.csv"), encoding="utf-8-sig", newline="") as f:
    for r in csv.DictReader(f): mine[r["Hanzi"]].append(r["Meaning"])
ced = collections.defaultdict(list)
for e in json.load(open(cedict_path, encoding="utf8")): ced[e["simplified"]].append(e)


# Words CC-CEDICT lacks, or lists only as a variant of another word.
EXTRA = {"新媒体": "new media", "新能源": "new energy (sources)", "不予": "to not grant; to refuse", "精彩纷呈": "brilliant in every way; full of highlights",
         "居于": "to occupy (a position); to rank", "来之不易": "hard-won; not easily come by", "两翼": "two wings; both flanks", "压轴": "to be the grand finale",
         "致力于": "to devote oneself to", "做主": "to decide; to take charge of a decision",
         "纪录": "record (best result, documentary)", "下功夫": "to put in time and effort", "标识": "to mark; sign; logo", "纯朴": "simple and honest; unsophisticated",
         "得意扬扬": "immensely proud of oneself", "磨炼": "to temper oneself; to steel oneself", "无可厚非": "not to be blamed too harshly; understandable",
         "效仿": "to imitate; to follow the example of", "心急如焚": "burning with anxiety", "星系": "galaxy; star system",
         "揠苗助长": "to spoil things by being too eager (pulling up seedlings to help them grow)", "抑扬顿挫": "(of speech or music) rising and falling; cadenced",
         "做证": "to testify; to give evidence"}


def gloss(hw, prons):
    if hw in EXTRA: return EXTRA[hw]
    if mine.get(hw): return "; ".join(dict.fromkeys(mine[hw]))
    es = ced.get(hw) or (ced.get(hw[:-1]) if hw.endswith("儿") else None) or []
    keys, lo = {key(p) for p in prons}, {loose(p) for p in prons}
    es = [e for e in es if key(e["pinyin"]) in keys] or [e for e in es if loose(e["pinyin"]) in lo] or es
    ds = [d for e in es for d in e["english"]]
    good = [d for d in ds if not re.match(r"(CL:|surname |variant of|old variant|see )", d)] or ds
    good = [re.sub(r"\[[^\]]*\]", "", re.sub(r"(\S+)\|(\S+?)(?=\[|\s|,|\)|$)", r"\2", d)) for d in good]
    out = ""
    for d in dict.fromkeys(good):
        if out and len(out) + len(d) > 90: break
        out += ("; " if out else "") + d
    return out[:160]


missing_f, missing_d, rows = [], [], []
by_level = collections.defaultdict(list)
for hw, w in words.items():
    if hw in freq: by_level[w["l"]].append(freq[hw])
for hw, w in words.items():
    f = freq.get(hw) or (freq.get(hw[:-1]) if hw.endswith("儿") else None)
    if f is None:
        missing_f.append(hw); f = int(statistics.median(by_level[w["l"]]))
    g = gloss(hw, w["p"])
    if not g: missing_d.append(hw)
    rows.append([hw, " / ".join(dict.fromkeys(marks(p) for p in w["p"])), g, w["l"], f])


def save(name, rows):
    with open(os.path.join(HERE, name), "w", encoding="utf8") as f:
        f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n")


save("words.json", rows)
total = collections.Counter()
for w, z in freq.items():
    for c in set(w): total[c] += 10 ** (z / 100)
level = {}
for hw, _, _, lv, _ in rows:
    for c in hw:
        if "\u3400" <= c <= "\u9fff": level[c] = min(lv, level.get(c, 9))
own, hanzi = {r[0]: r for r in rows}, []
for c, lv in level.items():
    if c in own: p, g = own[c][1:3]
    else:
        prons = list(dict.fromkeys(e["pinyin"] for e in ced[c] if not e["pinyin"][0].isupper())) or [e["pinyin"] for e in ced[c]][:1]
        p, g = " / ".join(marks(x) for x in prons), gloss(c, prons)
    hanzi.append([c, p, g, lv, round(100 * math.log10(total[c])) if total[c] else 100])
hanzi.sort(key=lambda r: (r[3], -r[4]))
save("hanzi.json", hanzi)
print(len(hanzi), "hanzi; no pinyin or meaning:", [h[0] for h in hanzi if not h[1] or not h[2]])
print(len(rows), "words; no frequency, level median used:", len(missing_f), missing_f)
print("no meaning:", len(missing_d), missing_d[:80])
