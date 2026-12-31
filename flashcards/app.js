{
"use strict";
const $ = id => document.getElementById(id), app = $("app");
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const MIN = 6e4, DAY = 864e5;

/* ---------- Words ----------
   words.json rows: [id, hanzi, pinyin, meaning, level, example, translation, synonyms, antonyms] */
let words = [], byId = new Map(), chunkOf = new Map();
const strokeFiles = {};
const getJSON = async url => { const r = await fetch(url); if (!r.ok) throw new Error(url + ": HTTP " + r.status); return r.json(); };
const strokes = async ch => {
  const n = chunkOf.get(ch);
  try { return (await (strokeFiles[n] ??= getJSON("strokes/" + n + ".json")))[ch]; }
  catch (e) { delete strokeFiles[n]; throw e; }
};
// Real handwriting, if this copy of the page has it: hand/<n>.json = {character: {writer: strokes}}, 0-255, y down.
const handFiles = {}, hands = new Map();
const loadHands = chars => Promise.all(chars.map(async ch => {
  const n = chunkOf.get(ch), f = await (handFiles[n] ??= getJSON("hand/" + n + ".json").catch(() => ({})));
  hands.set(ch, f[ch] || {});
  if (f[ch]) $("casia").hidden = false;
}));
// Writers who have every character of the word, so that a word is in one hand.
const writersOf = chars => Object.keys(hands.get(chars[0]) || {}).filter(w => chars.every(c => hands.get(c)?.[w]));
const inkPath = p => { let d = `M${+p[0]} ${+p[1]}`; if (p.length < 4) return d + "h.1"; for (let i = 2; i < p.length - 2; i += 2) d += `Q${+p[i]} ${+p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`; return d + `L${+p[p.length - 2]} ${+p[p.length - 1]}`; };
const inkSvg = (ch, w) => `<svg class="hand" viewBox="0 0 256 256" role="img" aria-label="${esc(ch)}, handwritten"><path d="${hands.get(ch)[w].map(inkPath).join("")}"/></svg>`;

/* ---------- Progress ----------
   One array per word, always replaced whole:
   [started, reading card, known since, writing started, traces done, trace due, writing card, last seen]
   Traces done is RETRACE when a forgotten word must be traced once more.
   Times are ms. A card is an FSRS card packed by pack(). An empty array means a word not started. */
const STARTED = 0, READ = 1, KNOWN = 2, WSTART = 3, TRACES = 4, TDUE = 5, WRITE = 6, SEEN = 7, RETRACE = -1;
const DEFAULTS = { levels: [1, 2, 3, 4], perDay: 10, drawDay: 5, know: 7, traces: 3, hand: 1, ease: 1.4 };
let state = {}, settings = { ...DEFAULTS };
const st = id => (state[id]?.length ? state[id] : null);

const scheduler = FSRS.fsrs({ request_retention: 0.9, enable_fuzz: true });
const pack = c => [+c.due, +c.stability.toFixed(4), +c.difficulty.toFixed(4), c.elapsed_days, c.scheduled_days, c.reps, c.lapses, c.state, c.learning_steps, +c.last_review];
const unpack = a => a ? { due: new Date(a[0]), stability: a[1], difficulty: a[2], elapsed_days: a[3], scheduled_days: a[4], reps: a[5], lapses: a[6], state: a[7], learning_steps: a[8], last_review: new Date(a[9]) } : FSRS.createEmptyCard();
const IN_REVIEW = 2;
const mustTrace = s => s[TRACES] === RETRACE || !s[WRITE] && s[TRACES] < settings.traces;
const isKnown = c => c[7] === IN_REVIEW && c[1] >= settings.know;

/* ---------- Saving ----------
   In Claude: the page's database, in this viewer's private part, so it follows them between devices.
   Words are spread over 32 documents by a hash of their id. Elsewhere: this browser. */
const SHARDS = 32, LOCAL = "hsk-flashcards";
const shard = id => { let h = 0; for (const c of id) h = (h * 31 + c.codePointAt(0)) >>> 0; return "s" + h % SHARDS; };
const note = t => { $("note").textContent = t || ""; $("note").hidden = !t; };
let col = null;
const exists = new Set(), dirty = {}, sending = {}, busy = new Set();
const pending = (doc, key) => key in (dirty[doc] || {}) || key in (sending[doc] || {});

function put(doc, key, value) {
  if (!col) {
    try { localStorage.setItem(LOCAL, JSON.stringify({ state, settings })); } catch { note("This browser is not letting the page save your progress."); }
    return;
  }
  (dirty[doc] ??= {})[key] = value;
  flush(doc);
}
async function flush(doc) {
  if (busy.has(doc) || !dirty[doc]) return;
  busy.add(doc);
  const body = sending[doc] = dirty[doc];
  delete dirty[doc];
  try {
    if (exists.has(doc)) await col.doc(doc).update({ w: body });
    else { await col.doc(doc).set({ w: body }); exists.add(doc); }
    if (!Object.keys(dirty).length) note("");
  } catch (e) {
    dirty[doc] = { ...body, ...dirty[doc] };
    note(e?.code === "quota_exceeded" ? "Your progress could not be saved: this page's storage is full." : "Your last answers are not saved yet. Keep this page open, it will try again.");
    setTimeout(() => flush(doc), 8000);
    return;
  } finally { delete sending[doc]; busy.delete(doc); }
  flush(doc);
}
const saveWord = id => put(shard(id), id, state[id]);
const saveSettings = () => put("settings", "all", settings);

function applyDocs(docs) {
  for (const d of docs) {
    exists.add(d.id);
    for (const [k, v] of Object.entries(d.data()?.w || {})) {
      if (pending(d.id, k)) continue;
      if (d.id === "settings") settings = { ...DEFAULTS, ...v }; else state[k] = v;
    }
  }
}
function connect() {
  const local = why => {
    try { const s = JSON.parse(localStorage.getItem(LOCAL) || "{}"); state = s.state || {}; settings = { ...DEFAULTS, ...s.settings }; } catch {}
    if (why) note(why);
  };
  return new Promise(async ready => {
    if (!window.claude?.use) { local("Progress is saved in this browser only."); return ready(); }
    const slow = setTimeout(() => note("Still waiting for your saved progress…"), 10000);
    const [db, user] = await Promise.all([claude.use("db"), claude.use("user")]);
    const uid = db && user && await user.id();
    if (!uid) { clearTimeout(slow); local("Progress is saved in this browser only. Sign in to Claude to keep it across devices."); return ready(); }
    col = db.collection("data/users/" + uid);
    let first = true;
    col.onSnapshot(snap => {
      if (snap.metadata.fromCache) return;   // wait for the real answer, so nothing newer is overwritten
      applyDocs(snap.docs);
      if (first) { first = false; clearTimeout(slow); note(""); ready(); } else { header(); progress(); if (!cur) next(); }
    }, () => { clearTimeout(slow); note("The connection to your saved progress was lost. Reload the page before you carry on."); if (first) app.innerHTML = `<div class="big"><h2>Your progress didn't load</h2><p>Nothing is lost. Reload the page to try again.</p></div>`; });
  });
}

/* ---------- Choosing the next card ---------- */
const dayStart = (now = Date.now()) => { const d = new Date(now - 4 * 36e5); d.setHours(4, 0, 0, 0); return +d; };   // a study day starts at 4 am
const dayEnd = now => { const d = new Date(dayStart(now)); d.setDate(d.getDate() + 1); return +d; };

// Everything that can be asked now, by kind. `soon` holds cards that come back within minutes.
function queue(now = Date.now()) {
  const q = { again: [], review: [], draw: [], start: [], fresh: [], soon: [] }, today = dayStart(now), end = dayEnd(now);
  let started = 0, wstarted = 0;
  const card = (c, item, list) => { if (c[7] === IN_REVIEW) { if (c[0] < end) list.push(item); } else if (c[0] <= now) q.again.push(item); else if (c[0] < end) q.soon.push(item); };
  const waiting = [];
  for (const w of words) {
    const s = st(w[0]);
    if (!s) { if (settings.levels.includes(w[4])) q.fresh.push({ w, mode: "read" }); continue; }
    if (s[STARTED] >= today) started++;
    if (s[WSTART] >= today) wstarted++;
    if (s[WSTART]) {
      const due = s[TDUE];
      if (s[TRACES] === RETRACE) (due <= now ? q.again : q.soon).push({ w, mode: "trace", due });
      else if (!s[WRITE]) { if (due < end) q.draw.push({ w, mode: mustTrace(s) ? "trace" : "memory", due }); }
      else card(s[WRITE], { w, mode: "memory", due: s[WRITE][0] }, q.draw);
    } else if (s[KNOWN]) waiting.push({ w, mode: "trace", at: s[KNOWN], due: s[READ][0] });
    else card(s[READ], { w, mode: "read", due: s[READ][0] }, q.review);
  }
  // Known words turn into writing cards, oldest first, up to the daily number; one whose review has come due always does.
  waiting.sort((a, b) => a.at - b.at);
  let room = Math.max(0, settings.drawDay - wstarted);
  for (const x of waiting) if (x.due < end || room > 0) { room--; if (now - x.at > 5 * MIN) q.start.push(x); else q.soon.push({ ...x, due: x.at + 5 * MIN }); }
  q.fresh = q.fresh.slice(0, Math.max(0, settings.perDay + extra - started));
  q.again.sort((a, b) => a.due - b.due); q.soon.sort((a, b) => a.due - b.due);
  return q;
}

let cur = null, lastId = null, undo = null, timer = 0;
function choose() {
  const q = queue(), other = l => l.find(x => x.w[0] !== lastId);
  const urgent = other(q.again);
  if (urgent) return urgent;
  // Mix the kinds in proportion to how many of each are left.
  const lists = [q.review, q.draw, q.start, q.fresh].map(l => l.filter(x => x.w[0] !== lastId)).filter(l => l.length);
  let r = Math.random() * lists.reduce((a, l) => a + l.length, 0);
  for (const l of lists) { if (r < l.length) return l[0].at || l[0].due === undefined ? l[0] : l[Math.floor(Math.random() * l.length)]; r -= l.length; }
  return q.again[0] || [q.review, q.draw, q.start, q.fresh].find(l => l.length)?.[0] || other(q.soon) || q.soon[0] || null;
}
function next() {
  stopPad(); clearTimeout(timer);
  cur = choose();
  header(); progress();
  if (!cur) return done();
  cur.shown = false;
  scrollTo(0, 0);
  cur.mode === "read" ? readCard() : drawCard();
  prepareHand();
}
// Reviews show the word in a random person's handwriting. New words stay in print, so you learn the standard shape first.
async function prepareHand() {
  const c = cur, chars = [...c.w[1]];
  loadFonts(c.w);
  if (!settings.hand) return;
  await loadHands(chars);
  if (c !== cur || c.shown || c.finished) return;
  const all = writersOf(chars);
  c.writers = all.sort(() => Math.random() - .5);
  if (c.mode === "read" && st(c.w[0]) && all.length) { c.hand = all[0]; readCard(); }
}
function commit(change) {
  const id = cur.w[0], before = state[id] || [], s = before.length ? [...before] : [0, null, 0, 0, 0, 0, null, 0], now = Date.now();
  change(s, now); s[SEEN] = now;
  state[id] = s; undo = { id, before }; lastId = id;
  saveWord(id); next();
}
$("undo").onclick = () => {
  if (!undo) return;
  const { id, before } = undo; undo = null; lastId = null;
  state[id] = before; saveWord(id);
  const w = byId.get(id), s = st(id);
  stopPad(); clearTimeout(timer); scrollTo(0, 0);
  cur = { w, shown: false, mode: !s || !s[KNOWN] ? "read" : mustTrace(s) ? "trace" : "memory" };
  header(); progress(); cur.mode === "read" ? readCard() : drawCard(); prepareHand();
};

/* ---------- Drawing the cards ---------- */
const GRID = `<svg class="grid" viewBox="0 0 100 100" aria-hidden="true"><rect x="1.5" y="1.5" width="97" height="97"/><path d="M50 2V98M2 50H98M2 2L98 98M98 2L2 98" stroke-dasharray="3 3" stroke-width=".7"/></svg>`;
const gap = ms => { const m = ms / MIN; return m < 59.5 ? Math.max(1, Math.round(m)) + " min" : m < 1410 ? Math.round(m / 60) + " h" : m < 43200 ? Math.round(m / 1440) + " d" : m < 525600 ? +(m / 43800).toFixed(1) + " mo" : +(m / 525600).toFixed(1) + " y"; };
const days = ms => ms === DAY ? "tomorrow" : `in ${Math.round(ms / DAY)} days`;
const example = (w, hide) => {
  const has = w[5].includes(w[1]), z = hide ? (has ? w[5].replaceAll(w[1], "＿".repeat([...w[1]].length)) : "") : w[5];
  return `<div class="ex">${z ? `<p class="z" lang="zh-Hans">${esc(z)}</p>` : ""}<p class="e">${esc(w[6])}</p></div>`;
};
const related = w => [["Synonyms", w[7]], ["Antonyms", w[8]]].filter(x => x[1].length).map(([l, x]) => `<p class="rel">${l} <b lang="zh-Hans">${esc(x.join(" · "))}</b></p>`).join("");
// The same word in other typefaces, shown with the answer. The card itself uses Noto Serif SC.
const FONTS = ["Noto Sans SC", "ZCOOL XiaoWei", "Ma Shan Zheng", "ZCOOL QingKe HuangYou"];
const fontsRow = w => `<div class="fonts" role="group" aria-label="In other fonts" lang="zh-Hans">${FONTS.map(f => `<span title="${f}" style="font-family:'${f}','Noto Serif SC',serif">${esc(w[1])}</span>`).join("")}</div>`;
const loadFonts = w => { for (const f of FONTS) document.fonts?.load(`34px "${f}"`, w[1]).catch(() => {}); };   // ready before the answer is
// The same word in several people's hands, shown with the answer.
const samplesRow = w => { const chars = [...w[1]], ws = (cur.writers || []).filter(x => x !== cur.hand).slice(0, chars.length > 2 ? 2 : chars.length > 1 ? 3 : 5);
  return ws.length ? `<p class="rel">Written by other people</p><div class="hands" lang="zh-Hans">${ws.map(x => `<div>${chars.map(c => inkSvg(c, x)).join("")}</div>`).join("")}</div>` : ""; };
const KEYS = ["Forgot", "Barely", "Knew it", "Easy"];   // FSRS ratings 1 to 4: again, hard, good, easy
function rateRow(packed, best) {   // best: the suggested rating, if there is one
  const now = new Date(), opts = scheduler.repeat(unpack(packed), now);
  cur.opts = opts;
  return `<div class="rate">${KEYS.map((k, i) => `<button data-rate="${i + 1}"${i + 1 === best ? ' class="best"' : ""}>${k}<small>${gap(opts[i + 1].card.due - now)}</small></button>`).join("")}</div>`;
}
const focusMain = () => app.querySelector(".act .main, .act .best")?.focus({ preventScroll: true });

function readCard() {
  const { w, shown } = cur, s = st(w[0]), chars = [...w[1]], n = chars.length;
  app.innerHTML = `<div class="card read">
    <div class="paper"><div class="cells" lang="zh-Hans" style="--n:${n === 4 ? 2 : n};--w:${n === 1 ? "min(38svh,300px)" : "min(30svh,196px)"}">${chars.map(c => `<div class="cell">${GRID}${cur.hand ? inkSvg(c, cur.hand) : `<span>${esc(c)}</span>`}</div>`).join("")}</div>${cur.hand || cur.print ? `<button class="link flip" data-do="flip">${cur.hand ? "Show in print" : "Show handwritten"}</button>` : ""}</div>
    <div class="side"><p class="kind">HSK ${w[4]}, ${s ? "review" : "new word"}</p>
      ${shown ? `<p class="py">${esc(w[2])}</p><p class="en">${esc(w[3])}</p>${fontsRow(w)}${example(w)}${samplesRow(w)}${related(w)}` : `<p class="en">How do you say it, and what does it mean?</p>`}</div>
    <div class="act">${shown ? rateRow(s?.[READ]) : `<button class="main" data-do="show">Show answer</button>`}</div></div>`;
  focusMain();
}
function rateRead(g) {
  commit((s, now) => {
    if (!s[STARTED]) s[STARTED] = now;
    s[READ] = pack(cur.opts[g].card);
    s[KNOWN] = isKnown(s[READ]) ? s[KNOWN] || now : 0;
  });
}

let writer = null, padRun = 0;
function stopPad() { padRun++; try { writer?.cancelQuiz(); } catch {} writer = null; }
function drawCard() {
  const { w, mode } = cur, s = st(w[0]), chars = [...w[1]], trace = mode === "trace";
  Object.assign(cur, { chars, at: 0, missed: new Set(), total: 0, gaveUp: false, finished: false });
  app.innerHTML = `<div class="card draw">
    <div class="side"><p class="kind">HSK ${w[4]}, ${trace ? (s[WRITE] ? "trace it again" : `trace ${s[TRACES] + 1} of ${settings.traces}`) : "write from memory"}</p>
      <p class="py">${esc(w[2])}</p><p class="en">${esc(w[3])}</p><div id="more">${example(w, true)}</div></div>
    <div class="paper"><div class="tiles" lang="zh-Hans"${chars.length < 2 ? " hidden" : ""}>${chars.map(() => `<div class="cell">${GRID}<span></span></div>`).join("")}</div>
      <div class="cell pad" id="pad">${GRID}<div id="ink"></div></div><p id="say" role="status"></p></div>
    <div class="act" id="act">${trace ? `<button data-do="order">Show stroke order</button>` : `<button data-do="give">I don't remember</button>`}<button data-do="restart">Start over</button></div></div>`;
  startChar();
}
const say = t => { const e = $("say"); if (e) e.textContent = t; };
async function startChar(animate) {
  stopPad();
  const run = padRun, c = cur, ch = c.chars[c.at], outline = c.mode === "trace" || c.gaveUp;
  app.querySelectorAll(".tiles .cell").forEach((t, i) => t.classList.toggle("on", i === c.at));
  const ink = $("ink"); ink.replaceChildren(); $("pad").setAttribute("aria-label", "Drawing area");
  let data;
  try { data = await strokes(ch); if (!data) throw 0; }
  catch { if (run === padRun) { say("The strokes for this character didn't load."); $("act").innerHTML = `<button class="main" data-do="reload">Try again</button><button data-do="skip">Skip for now</button>`; } return; }
  if (run !== padRun) return;
  const size = $("pad").clientWidth, n = data.strokes.length;
  c.total += c.counted?.has(c.at) ? 0 : n; (c.counted ??= new Set()).add(c.at);
  writer = HanziWriter.create(ink, ch, { width: size, height: size, padding: size * .06, charDataLoader: () => data,
    showCharacter: false, showOutline: outline, strokeColor: "#241512", outlineColor: "#dcc3ac", drawingColor: "#b3261e", highlightColor: "#d9574c", highlightCompleteColor: "#b3261e",
    drawingWidth: 26, drawingFadeDuration: 200, strokeAnimationSpeed: 1.2, delayBetweenStrokes: 250 });
  if (animate) {
    say("Watch the stroke order.");
    await writer.animateCharacter();
    if (run !== padRun) return;
    await writer.hideCharacter({ duration: 200 });
    if (run !== padRun) return;
  }
  const where = c.chars.length > 1 ? ` in character ${c.at + 1} of ${c.chars.length}` : "";
  say(outline ? `Trace it in order: ${n} stroke${n > 1 ? "s" : ""}${where}.` : `Write it from memory${c.chars.length > 1 ? `: character ${c.at + 1} of ${c.chars.length}` : ""}.`);
  writer.quiz({
    leniency: settings.ease,   // 1.4: against real pen strokes (CASIA), far fewer right strokes refused than at 1, and wrong ones still are
    showHintAfterMisses: outline ? 1 : 3,
    onMistake: d => { c.missed.add(c.at + ":" + d.strokeNum);
      say(d.isBackwards ? `Stroke ${d.strokeNum + 1} goes the other way.` : outline ? `Not yet. Follow stroke ${d.strokeNum + 1}, shown in red.` : `That isn't stroke ${d.strokeNum + 1}. Try again.`); },
    onCorrectStroke: d => say(d.strokesRemaining ? (outline ? `${d.strokesRemaining} to go.` : "Right.") : "Done."),
    onComplete: () => setTimeout(() => {
      if (run !== padRun) return;
      const tile = app.querySelectorAll(".tiles .cell span")[c.at]; if (tile) tile.textContent = ch;
      if (++c.at < c.chars.length) startChar(); else finish();
    }, 700),
  });
}
function finish() {
  const { w, mode } = cur, s = st(w[0]); cur.finished = true;
  $("more").innerHTML = `<p class="zi" lang="zh-Hans">${esc(w[1])}</p>${fontsRow(w)}${example(w)}${samplesRow(w)}${related(w)}`;
  if (mode === "trace") {
    const t = traceResult(s, Date.now());
    say(""); $("act").innerHTML = `<p class="res">${t.lapsed ? "Traced. Next you write it from memory again, in 10 minutes." : t.done >= settings.traces ? `Traced ${t.done} of ${settings.traces}. Next time, from memory, ${days(t.wait)}.` : `Traced ${t.done} of ${settings.traces}. You trace it again ${days(t.wait)}.`}</p><button class="main" data-do="traced">Continue</button>`;
  } else {
    // Suggest a rating from how many strokes needed more than one try. The person can overrule it.
    const m = cur.missed.size, part = m / cur.total;
    const best = cur.gaveUp ? 1 : m === 0 || m === 1 && cur.total >= 8 ? 3 : part <= .3 ? 2 : 1;
    say(""); $("act").innerHTML = `<p class="res">${cur.gaveUp ? "You needed to see it, so it comes back soon." : m === 0 ? "Every stroke right first time." : `${m} of ${cur.total} strokes needed another try.`}</p>` +
      (cur.gaveUp ? (rateRow(s[WRITE], 1), `<button class="main" data-rate="1">Continue</button>`) : rateRow(s[WRITE], best));
  }
  focusMain();
  app.querySelector(".card").classList.add("answered");   // the buttons stay in view at the bottom of a phone
  scrollTo(0, 0);
}
// Tracing is not recall, so it runs on fixed gaps of 1, 2, then 3 days. FSRS takes over at the first writing from memory.
function traceResult(s, now) {
  const done = s[TRACES] + 1, lapsed = !!s[WRITE];
  return { done, lapsed, wait: lapsed ? 10 * MIN : Math.min(done, 3) * DAY };
}
function traced() {
  commit((s, now) => {
    const t = traceResult(s, now);
    if (!s[WSTART]) s[WSTART] = now;
    s[TRACES] = t.lapsed ? settings.traces : t.done;
    s[TDUE] = now + t.wait;
    if (t.lapsed) { s[WRITE] = [...s[WRITE]]; s[WRITE][0] = now + t.wait; }
  });
}
function rateWrite(g) {
  commit((s, now) => {
    if (!s[WSTART]) s[WSTART] = now;
    s[WRITE] = pack(cur.opts[g].card);
    // Forgotten: trace it once more in a minute, then write it from memory again.
    if (g === 1) { s[TRACES] = RETRACE; s[TDUE] = now + MIN; }
  });
}

function done() {
  const q = queue(), end = dayEnd(Date.now()), left = words.some(w => !st(w[0]) && settings.levels.includes(w[4]));
  app.innerHTML = `<div class="big"><h2>${settings.levels.length || Object.keys(state).length ? "Done for today" : "No levels chosen"}</h2><p>${settings.levels.length ? "New cards are ready after 4 am." : "Choose at least one HSK level in Settings."}</p>${left ? `<button class="main" data-do="more">Learn 5 more new words</button>` : ""}</div>`;
  timer = setTimeout(next, Math.min(end - Date.now() + 1000, 30 * MIN));
}

/* ---------- Header and progress ---------- */
function header() {
  const q = queue(), n = { New: q.fresh.length, Review: q.review.length + q.again.filter(x => x.mode === "read").length + q.soon.filter(x => x.mode === "read").length,
    Write: q.draw.length + q.start.length + q.again.filter(x => x.mode !== "read").length + q.soon.filter(x => x.mode !== "read").length };
  $("left").innerHTML = Object.entries(n).map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join("");
  $("undo").hidden = !undo;
}
const STAGES = [["From memory", "#fff3e0"], ["Tracing", "#f2b45c"], ["Known, not written yet", "#e58a74"], ["Learning to read", "#c4675c"]];
const stage = s => !s ? -1 : s[WSTART] ? (s[WRITE] ? 0 : 1) : s[KNOWN] ? 2 : 3;
function progress() {
  const t = {}, all = [0, 0, 0, 0];
  for (const w of words) { const l = t[w[4]] ??= { n: 0, c: [0, 0, 0, 0] }, k = stage(st(w[0])); l.n++; if (k >= 0) { l.c[k]++; all[k]++; } }
  $("keys").innerHTML = STAGES.map(([k, c], i) => `<li style="border-color:${c}"><b>${all[i]}</b>${k}</li>`).join("");
  $("levels").innerHTML = Object.entries(t).map(([l, x]) => `<div class="lv"><span>HSK ${l}</span><div class="bar">${x.c.map((v, i) => `<i style="width:${v / x.n * 100}%;background:${STAGES[i][1]}"></i>`).join("")}</div><span>${x.c.reduce((a, b) => a + b)} of ${x.n}</span></div>`).join("");
  $("prog").hidden = false;
}

/* ---------- Input ---------- */
const actions = {
  show() { cur.shown = true; readCard(); },
  flip() { if (cur.hand) { cur.print = cur.hand; cur.hand = null; } else { cur.hand = cur.print; cur.print = null; } readCard(); },
  order: () => startChar(true), restart: () => startChar(), reload: drawCard,
  skip() { lastId = cur.w[0]; next(); },
  give() { cur.gaveUp = true; const b = app.querySelector("[data-do=give]"); b.dataset.do = "order"; b.textContent = "Show stroke order"; startChar(true); },
  traced,
  more() { extra = Math.max(0, words.filter(w => st(w[0])?.[STARTED] >= dayStart()).length - settings.perDay) + 5; next(); },
};
app.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.rate) (cur.mode === "read" ? rateRead : rateWrite)(+b.dataset.rate); else actions[b.dataset.do]?.();
});
document.addEventListener("keydown", e => {
  if ($("settings").open || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const b = /^[1-4]$/.test(e.key) && app.querySelector(`[data-rate="${e.key}"]`);
  if (b) b.click();
  else if (e.key === " " && !e.target.closest("button")) { const m = app.querySelector(".act .main, .act .best, .act [data-rate='3']"); if (m) { e.preventDefault(); m.click(); } }
  else if (e.key === "u" && undo) $("undo").click();
});
addEventListener("resize", () => { const p = $("pad"); if (writer && p) { const size = p.clientWidth; writer.updateDimensions({ width: size, height: size, padding: size * .06 }); } });
document.addEventListener("visibilitychange", () => { if (!document.hidden && words.length && !cur && ready) next(); });

const PICK = { perDay: [[0, "0"], [5, "5"], [10, "10"], [20, "20"], [30, "30"], [50, "50"], [100, "100"]], drawDay: [[0, "0"], [3, "3"], [5, "5"], [10, "10"], [20, "20"], [50, "50"]],
  know: [[7, "1 week"], [14, "2 weeks"], [21, "3 weeks"], [30, "1 month"]], traces: [[1, "1"], [2, "2"], [3, "3"], [5, "5"], [8, "8"]], hand: [[1, "Yes"], [0, "No"]], ease: [[1, "Strict"], [1.4, "Normal"], [1.8, "Relaxed"]] };
$("open").onclick = () => {
  $("lvs").innerHTML = `<legend>Take new words from</legend>` + [1, 2, 3, 4].map(l => `<label for="l${l}"><input type="checkbox" id="l${l}" value="${l}"${settings.levels.includes(l) ? " checked" : ""}>HSK ${l}</label>`).join("");
  for (const k in PICK) $(k).innerHTML = PICK[k].map(([v, t]) => `<option value="${v}"${settings[k] === v ? " selected" : ""}>${t}</option>`).join("");
  $("settings").showModal();
};
$("settings").addEventListener("change", () => {
  settings = { ...settings, levels: [1, 2, 3, 4].filter(l => $("l" + l).checked) };
  for (const k in PICK) settings[k] = +$(k).value;
  saveSettings();
});
$("close").onclick = () => $("settings").close();
$("settings").addEventListener("close", () => { if (ready && (!cur || cur.mode === "read" && !cur.shown)) next(); else if (ready) { header(); progress(); } });

let ready = false, extra = 0;
(async () => {
  try {
    const [w, c] = await Promise.all([getJSON("words.json"), getJSON("chars.json"), connect()]);
    words = w; byId = new Map(w.map(x => [x[0], x])); c.forEach((s, i) => { for (const ch of s) chunkOf.set(ch, i); });
    ready = true; next();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="big"><h2>The word list didn't load</h2><p>Check your connection, then reload the page.</p></div>`;
  }
})();
}
