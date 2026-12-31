// Simulated learners with a known vocabulary take the test.
// Run: node test_estimator.js [runs per learner] [learner 0-4, to run them side by side]
const { Session } = require("./estimator.js"), words = require("./words.json"), hanziList = require("./hanzi.json");
const runs = +process.argv[2] || 100;
let seed = 11;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const est = new Session(words, hanziList, rnd), N = words.length;
const rank = key => { const r = []; [...words.keys()].sort((a, b) => key(a) - key(b)).forEach((w, i) => r[w] = i); return r; };
const lv = rank(i => words[i][3] * 1e4 - words[i][4]), fr = rank(i => -words[i][4]);
// None of these learners uses the estimator's own curve.
const makers = {
  "HSK in order, random within level": n => { const r = rank(i => words[i][3] + rnd()); return i => r[i] < n; },
  "by frequency, noisy": n => { const r = rank(i => Math.log(fr[i] + 20) + (rnd() - .5) * 1.5); return i => r[i] < n; },
  "HSK plus 30% picked up elsewhere": n => { const r = rank(i => rnd() < .3 ? Math.log(fr[i] + 20) + (rnd() - .5) * 2 : Math.log(lv[i] + 20)); return i => r[i] < n; },
  "very scattered": n => { const r = rank(i => Math.log((fr[i] + lv[i]) / 2 + 20) + (rnd() - .5) * 4); return i => r[i] < n; },
  // Knows hanzi, not words: a word is known if all its hanzi are.
  "hanzi first": n => {
    const first = {}; [...words.keys()].sort((a, b) => fr[a] - fr[b]).forEach((w, i) => { for (const c of words[w][0]) if (!(c in first)) first[c] = Math.log(i + 20) + (rnd() - .5) * 1.5; });
    const r = rank(i => Math.max(...[...words[i][0]].map(c => first[c]))); const f = i => r[i] < n; f.need = first; return f; },
};
// Hanzi known: those in the words known. The "hanzi first" learner also knows hanzi of words not yet known.
const hanzi = knows => { const s = new Set(); words.forEach((w, i) => { if (knows(i)) for (const c of w[0]) s.add(c); }); if (knows.need) { const top = Math.max(...[...s].map(c => knows.need[c])); for (const c in knows.need) if (knows.need[c] <= top) s.add(c); } return s; };
console.log("learner | true words | median estimate | median error | 90% of runs within | range held truth | cards || hanzi: true | median estimate | median error | 90% within | range held truth || per level 1 to 7-9: range held truth (its average width)");
const only = process.argv[3];
for (const [name, make] of Object.entries(makers).filter((_, i) => only === undefined || i === +only)) for (const n of [50, 200, 500, 1000, 2000, 5000]) {
  const e = [], err = [], ht = [], he = [], herr = []; let hit = 0, cards = 0, hhit = 0; const lhit = Array(8).fill(0), width = Array(8).fill(0);
  for (let r = 0; r < runs; r++) {
    const knows = make(n), known = hanzi(knows); est.reset();
    while (!est.done()) { const c = est.next(); if (c) est.answer(c, c.kind === "words" ? knows(c.i) : known.has(est.text(c))); }
    const q = est.words.result(); e.push(q.words); err.push(Math.abs(q.words - n) / n); cards += est.cards.length;
    if (q.low <= n && n <= q.high) hit++;
    const real = Array(8).fill(0); words.forEach((w, i) => { if (knows(i)) real[w[3]]++; });
    for (const l of q.levels) { if (Math.round(l.low) <= real[l.level] && real[l.level] <= Math.round(l.high)) lhit[l.level]++; width[l.level] += (l.high - l.low) / l.size / runs; }
    const h = hanziList.filter(x => known.has(x[0])).length, c = est.hanzi.result();
    ht.push(h); he.push(c.words); herr.push(Math.abs(c.words - h) / h); if (c.low <= h && h <= c.high) hhit++;
  }
  const at = (a, q) => a.sort((x, y) => x - y)[Math.floor(q * (a.length - 1))], pc = x => Math.round(100 * x) + "%";
  console.log([name, n, Math.round(at(e, .5)), pc(at(err, .5)), pc(at(err, .9)), pc(hit / runs), Math.round(cards / runs)].join(" | ") + " || " + [at(ht, .5), Math.round(at(he, .5)), pc(at(herr, .5)), pc(at(herr, .9)), pc(hhit / runs)].join(" | ") + " || " + lhit.slice(1).map((x, i) => pc(x / runs) + " (" + pc(width[i + 1]) + ")").join(" "));
}
