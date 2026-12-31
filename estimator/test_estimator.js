// Simulated learners with a known vocabulary take the test.
// Run: node test_estimator.js [runs per learner] [learner 0-3, so the four can run side by side]
const Estimator = require("./estimator.js"), words = require("./words.json");
const runs = +process.argv[2] || 100;
let seed = 11;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const est = new Estimator(words, rnd), N = words.length;
const rank = key => { const r = []; [...words.keys()].sort((a, b) => key(a) - key(b)).forEach((w, i) => r[w] = i); return r; };
const lv = rank(i => words[i][3] * 1e4 - words[i][4]), fr = rank(i => -words[i][4]);
// None of these learners uses the estimator's own curve.
const makers = {
  "HSK in order, random within level": n => { const r = rank(i => words[i][3] + rnd()); return i => r[i] < n; },
  "by frequency, noisy": n => { const r = rank(i => Math.log(fr[i] + 20) + (rnd() - .5) * 1.5); return i => r[i] < n; },
  "HSK plus 30% picked up elsewhere": n => { const r = rank(i => rnd() < .3 ? Math.log(fr[i] + 20) + (rnd() - .5) * 2 : Math.log(lv[i] + 20)); return i => r[i] < n; },
  "very scattered": n => { const r = rank(i => Math.log((fr[i] + lv[i]) / 2 + 20) + (rnd() - .5) * 4); return i => r[i] < n; },
};
console.log("learner | true words | median estimate | median error | 90% of runs within | range held truth | cards");
const only = process.argv[3];
for (const [name, make] of Object.entries(makers).filter((_, i) => only === undefined || i === +only)) for (const n of [50, 200, 500, 1000, 2000, 5000]) {
  const e = [], err = []; let hit = 0, cards = 0;
  for (let r = 0; r < runs; r++) {
    const knows = make(n); est.reset();
    while (!est.done()) { const w = est.next(); est.answer(w, knows(w)); }
    const q = est.result(); e.push(q.words); err.push(Math.abs(q.words - n) / n); cards += est.answers.length;
    if (q.low <= n && n <= q.high) hit++;
  }
  const at = (a, q) => a.sort((x, y) => x - y)[Math.floor(q * (a.length - 1))], pc = x => Math.round(100 * x) + "%";
  console.log([name, n, Math.round(at(e, .5)), pc(at(err, .5)), pc(at(err, .9)), pc(hit / runs), Math.round(cards / runs)].join(" | "));
}
