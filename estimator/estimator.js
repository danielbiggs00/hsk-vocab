/* Adaptive vocabulary estimator (no page code here, so Node can test it).
 *
 * Every word gets two positions in the list: one if words were learned in HSK order, one if they were
 * learned in order of real-world frequency. A learner is described by three unknowns:
 *   reach  how far down the list they have got
 *   mix    whether their knowledge follows HSK order (1), frequency (0) or something between
 *   edge   how sharply knowledge drops off past that point
 * The chance of knowing a word is a logistic curve in log position. We keep a probability for every
 * combination of the unknowns, update it after each answer (Bayes), and ask next the word whose answer
 * is expected to narrow the estimated total the most.
 */
(function (root) {
  const REACH = [], MIX = [0, 0.25, 0.5, 0.75, 1], EDGE = [1, 1.8, 3, 5, 9, 16];
  const STRAY = 0.4; // how far one level may stray from the curve; set so simulated 90% ranges per level hold about 90%
  const TRUST = 0.6; // count each answer as 60% of one, since no learner fits the curve exactly
  for (let x = 3.2; x < 10.6; x += 0.12) REACH.push(x);
  const TOP = 0.985, LOW = 0.0005; // even known-level words get missed; odd rare words are known
  const pos = rank => Math.log(rank + 50);

  class Estimator {
    /** words: [hanzi, pinyin, meaning, level, frequency][]; random: () => 0..1 */
    constructor(words, random) {
      this.words = words;
      this.random = random || Math.random;
      const n = words.length, idx = [...words.keys()];
      this.byLevel = new Float64Array(n);
      this.byFreq = new Float64Array(n);
      idx.sort((a, b) => words[b][4] - words[a][4] || a - b).forEach((w, r) => { this.byFreq[w] = pos(r + 1); });
      // Words of one level share one position, its middle: nobody learns a level in a known order.
      this.levels = Math.max(...words.map(w => w[3]));
      let start = 0;
      for (let l = 1; l <= this.levels; l++) {
        const own = idx.filter(w => words[w][3] === l);
        for (const w of own) this.byLevel[w] = pos(start + own.length / 2);
        start += own.length;
      }
      this.grid = [];
      for (const reach of REACH) for (const mix of MIX) for (const edge of EDGE) this.grid.push({ reach, mix, edge });
      // Expected words known, per level, for each combination.
      this.total = new Float64Array(this.grid.length);
      this.spread = []; // variance of those counts, since each word is still a coin toss
      this.perLevel = this.grid.map((g, k) => {
        const out = new Float64Array(this.levels + 1), v = this.spread[k] = new Float64Array(this.levels + 1);
        for (let w = 0; w < n; w++) { const p = this.chance(w, g), l = words[w][3]; out[l] += p; v[l] += p * (1 - p); }
        this.total[k] = out.reduce((a, b) => a + b, 0);
        return out;
      });
      this.logTotal = this.total.map(t => Math.log(t + 30));
      this.reset();
    }

    reset() {
      this.answers = [];
      this.asked = new Set();
      this.post = new Float64Array(this.grid.length).fill(1 / this.grid.length);
    }

    chance(w, g) {
      const x = g.mix * this.byLevel[w] + (1 - g.mix) * this.byFreq[w];
      return LOW + (TOP - LOW) / (1 + Math.exp(g.edge * (x - g.reach)));
    }

    answer(w, known) {
      this.answers.push([w, known]);
      this.asked.add(w);
      this._update(w, known);
    }

    undo() {
      const last = this.answers.pop();
      if (!last) return null;
      const keep = this.answers;
      this.reset();
      for (const [w, k] of keep) this.answer(w, k);
      return last[0];
    }

    _update(w, known) {
      let sum = 0;
      for (let k = 0; k < this.post.length; k++) {
        const p = this.chance(w, this.grid[k]);
        sum += this.post[k] *= Math.pow(known ? p : 1 - p, TRUST);
      }
      for (let k = 0; k < this.post.length; k++) this.post[k] /= sum;
    }

    /** Index of the next word: the one of 120 random candidates expected to narrow the total most. */
    next() {
      const live = [];
      for (let k = 0; k < this.post.length; k++) if (this.post[k] > 1e-5) live.push(k);
      let best = -1, bestVar = Infinity;
      // Every fourth card is only roughly at the learner's edge, to catch gaps the curve does not expect.
      const loose = this.answers.length % 4 === 3;
      for (let i = 0; i < 120; i++) {
        // Half the candidates come from common words, so beginners get enough suitable ones.
        const r = this.random();
        const w = Math.floor((i % 2 ? r * r * r : r) * this.words.length);
        if (this.asked.has(w)) continue;
        let a = 0, a1 = 0, a2 = 0, b = 0, b1 = 0, b2 = 0;
        for (const k of live) {
          const p = this.chance(w, this.grid[k]), q = this.post[k], t = this.logTotal[k];
          const y = q * p, m = q - y;
          a += y; a1 += y * t; a2 += y * t * t;
          b += m; b1 += m * t; b2 += m * t * t;
        }
        if (loose && a > 0.1 && a < 0.9) return w;
        const v = (a > 1e-9 ? a2 - a1 * a1 / a : 0) + (b > 1e-9 ? b2 - b1 * b1 / b : 0);
        if (v < bestVar) { bestVar = v; best = w; }
      }
      return best;
    }

    /** Words of one level not asked yet, as [index, chance of knowing it], likeliest first. */
    untested(l) {
      const live = [];
      this.post.forEach((p, k) => { if (p > 5e-4) live.push([p, this.grid[k]]); });
      const all = live.reduce((a, [p]) => a + p, 0), out = [];
      this.words.forEach((w, i) => {
        if (w[3] === l && !this.asked.has(i)) out.push([i, live.reduce((a, [p, g]) => a + p * this.chance(i, g), 0) / all]);
      });
      return out.sort((a, b) => b[1] - a[1]);
    }

    /** 90% range for the words known in one level, as [low, high]. */
    levelRange(l, size) {
      const logit = p => Math.log(p / (1 - p)), rows = [];
      this.post.forEach((p, k) => {
        if (p < 1e-6) return;
        const f = Math.min(0.9999, Math.max(0.0001, this.perLevel[k][l] / size)), odds = size * f * (1 - f);
        // Three doubts: which curve is right (the rows), luck word by word, and the level straying from any curve.
        rows.push([p, logit(f), 1.702 / Math.sqrt(this.spread[k][l] / (odds * odds) + STRAY * STRAY)]);
      });
      const at = q => {
        let lo = -12, hi = 12;
        for (let i = 0; i < 24; i++) {
          const x = (lo + hi) / 2;
          let below = 0;
          for (const [p, m, s] of rows) below += p / (1 + Math.exp(-s * (x - m)));
          if (below < q) lo = x; else hi = x;
        }
        return 1 / (1 + Math.exp(-lo));
      };
      // The curves never quite reach none or all of a level, so let the range do it.
      const low = at(0.05), high = at(0.95);
      return [low < 0.004 ? 0 : low * size, high > 0.985 ? size : high * size];
    }

    /** {words, low, high, levels: [{level, known, low, high, size}], mix}; each low..high is a 90% range. */
    result(withLevels = true) {
      const order = [...this.post.keys()].sort((a, b) => this.total[a] - this.total[b]);
      const at = q => { let s = 0; for (const k of order) if ((s += this.post[k]) >= q) return this.total[k]; return this.total[order[order.length - 1]]; };
      let mean = 0, mix = 0;
      const lv = new Float64Array(this.levels + 1);
      this.post.forEach((p, k) => {
        mean += p * this.total[k]; mix += p * this.grid[k].mix;
        for (let l = 1; l <= this.levels; l++) lv[l] += p * this.perLevel[k][l];
      });
      const size = new Array(this.levels + 1).fill(0);
      for (const w of this.words) size[w[3]]++;
      const levels = [];
      if (withLevels) for (let l = 1; l <= this.levels; l++) {
        const [low, high] = this.levelRange(l, size[l]);
        levels.push({ level: l, known: lv[l], low, high, size: size[l] });
      }
      return { words: mean, low: at(0.05), high: at(0.95), levels, mix };
    }

    /** Stop once the 90% range is within 12% of the estimate (or 25 words) either way. */
    done(min = 25, max = 60) {
      const n = this.answers.length;
      if (n < min) return false;
      const r = this.result(false);
      return n >= max || (r.high - r.low) / 2 <= Math.max(25, 0.12 * r.words);
    }
  }

  /** One test that estimates words and single hanzi together, about one hanzi card for every two words. */
  class Session {
    constructor(words, hanzi, random) {
      this.words = new Estimator(words, random);
      this.hanzi = new Estimator(hanzi, random);
      this.reset();
    }

    reset() { this.words.reset(); this.hanzi.reset(); this.log = []; } // log: {kind, i, known, auto}
    get cards() { return this.log.filter(a => !a.auto); }
    text(a) { return this[a.kind].words[a.i][0]; }
    row(a) { return this[a.kind].words[a.i]; }
    get wordsDone() { return this.words.done(25, 60); }
    get hanziDone() { return this.hanzi.done(15, 30); }
    done() { return this.wordsDone && this.hanziDone; }

    answer(card, known, auto = false) {
      this.log.push({ kind: card.kind, i: card.i, known, auto });
      this[card.kind].answer(card.i, known);
    }

    /** What earlier cards already say about this one: true, false, or undefined if it must be asked. */
    _implied(card) {
      const t = this.text(card);
      for (const a of this.log) {
        if (this.text(a) === t) return a.known;
        // Knowing a word means knowing its hanzi. Missing a word says nothing about them.
        if (card.kind === "hanzi" && a.kind === "words" && a.known && this.text(a).includes(t)) return true;
      }
    }

    /** The next card to show. Anything already answered by an earlier card is filled in without asking. */
    next() {
      for (;;) {
        const w = this.words.answers.length, h = this.hanzi.answers.length;
        let kind = h * 2 < w ? "hanzi" : "words";
        if (this.wordsDone !== this.hanziDone) kind = this.wordsDone ? "hanzi" : this.hanziDone ? "words" : kind;
        const card = { kind, i: this[kind].next() }, known = this._implied(card);
        if (known === undefined) return card;
        this.answer(card, known, true);
        if (this.done()) return null;
      }
    }

    /** Takes back the last card and whatever was filled in after it. Returns {kind, i, known} or null. */
    undo() {
      let last = null;
      while (this.log.length && !last) {
        const a = this.log.pop();
        this[a.kind].undo();
        if (!a.auto) last = a;
      }
      return last;
    }
  }

  root.Estimator = Estimator;
  root.Session = Session;
  if (typeof module !== "undefined") module.exports = { Estimator, Session };
})(typeof self !== "undefined" ? self : globalThis);
