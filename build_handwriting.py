"""Turn CASIA-OLHWDB pen data into the flashcard page's handwriting files.

  python build_handwriting.py Pot1.1Test.zip

Get the .pot zip from https://nlpr.ia.ac.cn/databases/handwriting/Download.html. The samples are for
academic research by the person who downloads them and their copyright stays with the Institute of
Automation, CAS. So flashcards/hand/ is in .gitignore: do not commit it, and keep a page that has it private.

Picks the WRITERS neatest writers and writes flashcards/hand/<n>.json, one per strokes file:
{character: {writer: [[x, y, x, y, ...], ...strokes]}}, coordinates in a 0-255 box, y down.
"""
import json, os, struct, sys, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, "flashcards")
WRITERS = 10


def samples(data):
    """Yield (character, strokes) from one .pot file, which holds one writer."""
    at = 0
    while at + 8 <= len(data):
        size, tag, count = struct.unpack_from("<H4sH", data, at)
        if size < 8:
            return
        body = data[at + 8:at + size]
        pts = struct.unpack(f"<{len(body) // 2}h", body[:len(body) // 2 * 2])
        strokes, cur = [], []
        for x, y in zip(pts[::2], pts[1::2]):
            if (x, y) == (-1, -1):
                break
            if (x, y) == (-1, 0):
                if cur:
                    strokes.append(cur)
                cur = []
            else:
                cur.append((x, y))
        two = tag.rstrip(b"\0")[:2]
        for code in (two[::-1], two):   # the tag is a little-endian number, so the GB bytes come swapped
            try:
                ch = code.decode("gbk")
            except UnicodeDecodeError:
                continue
            if len(ch) == 1 and strokes:
                yield ch, strokes
                break
        at += size


def simplify(p, tol):
    """Douglas-Peucker."""
    if len(p) < 3:
        return p
    (ax, ay), (bx, by) = p[0], p[-1]
    dx, dy = bx - ax, by - ay
    n = (dx * dx + dy * dy) ** .5
    dist = [abs(dy * (x - ax) - dx * (y - ay)) / n if n else ((x - ax) ** 2 + (y - ay) ** 2) ** .5 for x, y in p]
    i = max(range(len(p)), key=dist.__getitem__)
    return [p[0], p[-1]] if dist[i] <= tol else simplify(p[:i + 1], tol)[:-1] + simplify(p[i:], tol)


def fit(strokes):
    xs, ys = [x for s in strokes for x, _ in s], [y for s in strokes for _, y in s]
    side = max(max(xs) - min(xs), max(ys) - min(ys)) or 1
    k, cx, cy = 204 / side, (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    return [[round(v) for x, y in simplify([(128 + (x - cx) * k, 128 + (y - cy) * k) for x, y in s], 1.2) for v in (x, y)] for s in strokes]


def main():
    with open(os.path.join(APP, "chars.json"), encoding="utf-8") as f:
        chunks = json.load(f)
    standard = {}
    for n in range(len(chunks)):
        with open(os.path.join(APP, "strokes", f"{n}.json"), encoding="utf-8") as f:
            standard.update({c: len(d["strokes"]) for c, d in json.load(f).items()})
    writers = {}
    for path in sys.argv[1:]:
        with zipfile.ZipFile(path) as z:
            for name in z.namelist():
                if name.lower().endswith(".pot"):
                    got = {c: s for c, s in samples(z.read(name)) if c in standard}
                    if got:
                        writers[os.path.splitext(os.path.basename(name))[0]] = got
    if not writers:
        sys.exit("No .pot samples found")
    # Neat = writes most characters with about the standard number of strokes instead of joining them.
    neat = lambda w: sum(abs(len(s) - standard[c]) <= 1 for c, s in writers[w].items())
    best = sorted(writers, key=neat, reverse=True)[:WRITERS]
    os.makedirs(os.path.join(APP, "hand"), exist_ok=True)
    total = 0
    for n, chars in enumerate(chunks):
        rows = {c: {w: fit(writers[w][c]) for w in best if c in writers[w]} for c in chars}
        rows = {c: r for c, r in rows.items() if r}
        total += len(rows)
        with open(os.path.join(APP, "hand", f"{n}.json"), "w", encoding="utf-8") as f:
            f.write("{\n" + ",\n".join(json.dumps(c, ensure_ascii=False) + ":" + json.dumps(r, separators=(",", ":")) for c, r in rows.items()) + "\n}\n")
    print(len(writers), "writers read; kept", {w: f"{neat(w)}/{len(writers[w])}" for w in best}, "for", total, "of", len(standard), "characters")


if __name__ == "__main__":
    main()
