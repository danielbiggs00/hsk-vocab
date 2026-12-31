{
  const $ = id => document.getElementById(id), app = $("app");
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const DRAFT = "hsk-word-estimator-draft"; // {id, at, until, done, answers: [[text, 1|0, "w"|"h", auto]]}, before hanzi cards [[text, 1|0]]
  let est, words, hanzi, view = "load", card = null, open = false, test = null, store = null, past = [], saveNote = "";

  const paper = hanzi => `<div class="word" style="--n:${[...hanzi].length}" lang="zh-CN"><span>${esc(hanzi)}</span></div>`;
  const num = n => n.toLocaleString("en-US");
  const near = n => n < 100 ? Math.round(n) : n < 1000 ? Math.round(n / 10) * 10 : Math.round(n / 50) * 50;
  const hanziReady = () => est.hanzi.answers.length >= 8;
  const pack = () => est.log.map(a => [est.text(a), a.known ? 1 : 0, a.kind[0], a.auto ? 1 : 0]);

  const keep = () => { try { localStorage.setItem(DRAFT, JSON.stringify({ ...test, answers: pack() })); } catch {} };

  function begin() { est.reset(); test = { id: "t" + Date.now(), at: Date.now(), until: 0, done: false }; deal(); }
  function deal() {
    card = est.next(); open = false; // null: the last cards were filled in from earlier answers
    if (!card) { if (!test.until) return finish(); while (!(card = est.next())); }
    view = "test"; draw();
  }

  // A copy of the card flies off while the next word is already showing, so answering never waits on it.
  function swipe(right) {
    const card = document.querySelector(".word"); if (!card || !card.animate) return;
    const box = card.getBoundingClientRect(), copy = card.cloneNode(true), side = right ? 1 : -1;
    copy.classList.add("gone"); copy.setAttribute("aria-hidden", "true");
    Object.assign(copy.style, { left: box.left + "px", top: box.top + "px", width: box.width + "px", height: box.height + "px" });
    document.body.append(copy);
    const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
    const end = still ? { opacity: 0 } : { opacity: 0, transform: `translateX(${side * Math.min(box.width, 420)}px) rotate(${side * 10}deg)` };
    const run = copy.animate([{ opacity: 1, transform: "none" }, end], { duration: 260, easing: "ease-out", fill: "forwards" });
    run.onfinish = run.oncancel = () => copy.remove();
  }

  function reply(known) {
    swipe(known);
    est.answer(card, known); keep();
    if (test.until ? est.cards.length >= test.until : est.done()) finish(); else deal();
  }
  function finish() { view = "result"; test.done = true; keep(); draw(); save(); scrollTo(0, 0); }

  function peek() { open = !open; draw(); }

  // Takes back the last answer; press again to go further back. Also works from the result.
  function back() {
    const last = est.undo(); if (!last) return;
    card = last; open = false; view = "test"; test.done = false; keep(); draw();
    const word = document.querySelector(".word"), side = last.known ? 1 : -1;
    if (word.animate && !matchMedia("(prefers-reduced-motion:reduce)").matches)
      word.animate([{ opacity: 0, transform: `translateX(${side * 160}px) rotate(${side * 6}deg)` }, { opacity: 1, transform: "none" }], { duration: 180, easing: "ease-out" });
  }

  function draw() {
    const n = est.cards.length, testing = view === "test";
    $("count").textContent = testing ? `Card ${n + 1}` : "";
    $("finish").hidden = !testing || n < 15;
    $("missed").hidden = view !== "result";
    $("history").hidden = testing || !past.length;
    if (view === "start") {
      app.innerHTML = `<div class="start">${paper("朋友")}<h2>How many words and hanzi do you know?</h2>
        <p>You will see whole words, with some single hanzi mixed in. Say whether you know each one, and show the definition first if you are not sure. Most tests take 60 to 90 cards.</p>
        <button class="main" id="go">Start the test</button><p>On a keyboard: right arrow for yes, left arrow for no, space for the definition, Q to go back.</p></div>`;
      $("go").onclick = begin;
    } else if (testing) {
      const w = est.row(card), last = est.cards[n - 1], l = last && est.row(last), solo = card.kind === "hanzi";
      app.innerHTML = `<div class="test">${paper(w[0])}
        <div class="back" aria-live="polite">${open ? `<p class="py">${esc(w[1])}</p><p class="en">${esc(w[2])}</p>` : `<p class="en">${solo ? "Do you recognize this <strong>single hanzi</strong>?" : "Do you know this word?"}</p>`}</div>
        <div class="three"><button id="no">No</button><button id="peek" aria-expanded="${open}">${open ? "Hide" : "Show"} definition<kbd>Space</kbd></button><button id="yes" class="main">Yes</button></div>
        ${l ? `<button id="back" class="prev"><span>Last ${last.kind === "hanzi" ? "hanzi" : "word"}: <b lang="zh-CN">${esc(l[0])}</b> ${esc(l[1])}, ${esc(l[2])}</span><u>Undo “${last.known ? "Yes" : "No"}”</u><kbd>Q</kbd></button>` : `<div class="prev"></div>`}</div>`;
      $("no").onclick = () => reply(false); $("yes").onclick = () => reply(true); $("peek").onclick = peek;
      if (l) $("back").onclick = back;
    } else if (view === "result") {
      const r = est.words.result(), c = est.hanzi.result(), ready = hanziReady();
      const seen = new Set(), missed = est.cards.filter(a => !a.known).map(a => est.row(a)).filter(w => !seen.has(w[0]) && seen.add(w[0]));
      const figure = (q, unit, of) => `<div><p class="num">${num(near(q.words))}</p><p class="unit">${unit}</p><p>Most likely between ${num(near(q.low))} and ${num(near(q.high))}, out of ${num(of)}</p></div>`;
      const order = r.mix > 0.7 ? "What you know follows HSK order more than everyday frequency." : r.mix < 0.3 ? "What you know follows everyday frequency more than HSK order." : "";
      app.innerHTML = `<div class="res"><div><p>You know about</p>
        <div class="figs">${figure(r, "HSK words", words.length)}${ready ? figure(c, "hanzi", hanzi.length) : `<div><p class="unit">Hanzi not measured yet</p><p>This takes 15 to 30 more cards.</p></div>`}</div>
        <p style="margin:16px 0 20px">Based on ${n} cards. ${order}</p>
        <div class="acts"><button class="main" id="more">${ready ? "Answer 20 more to sharpen it" : "Estimate my hanzi too"}</button><button id="again">New test</button><button id="back" class="link">Undo last answer</button></div>
        <p id="saved" role="status" style="margin-top:12px;font-size:15px">${esc(saveNote)}</p></div>
        <div><h2>Estimated words known, by HSK level</h2><div class="lvs" id="lvs">${r.levels.map(l => `<div class="lv" data-l="${l.level}" tabindex="0" role="button" aria-expanded="false" aria-controls="tip"><span>${l.level === 7 ? "7–9" : l.level}</span><div class="bar"><i style="width:${100 * l.known / l.size}%"></i><b style="left:${100 * l.low / l.size}%;width:${100 * (l.high - l.low) / l.size}%"></b></div><span>${num(Math.round(l.known))} of ${num(l.size)}<small>${num(Math.round(l.low))} to ${num(Math.round(l.high))}</small></span></div>`).join("")}<div id="tip" role="status" hidden></div></div><p class="key">The line on each bar is the likely range. The true number should fall inside it about 9 times in 10. Hover over a bar, or tap it, for example words.</p></div></div>`;
      $("more").onclick = () => { test.until = ready ? n + 20 : 0; test.done = false; keep(); deal(); scrollTo(0, 0); };
      $("back").onclick = back;
      examples();
      $("again").onclick = () => { saveNote = ""; begin(); };
      $("missList").innerHTML = missed.map(w => `<li><b lang="zh-CN">${esc(w[0])}</b>${esc(w[1])}<span>${esc(w[2])}</span></li>`).join("");
      $("missed").hidden = !missed.length;
    }
  }

  // Popup with four example words for the level under the pointer. The examples change each time it opens.
  function examples() {
    const box = $("lvs"), tip = $("tip"), odds = {}, any = list => list[Math.floor(Math.random() * list.length)];
    let shown = null;
    const hide = () => { if (!shown) return; shown.setAttribute("aria-expanded", "false"); shown = null; tip.hidden = true; };
    const show = row => {
      if (shown === row) return;
      hide(); shown = row; row.setAttribute("aria-expanded", "true");
      const l = +row.dataset.l, asked = est.cards.filter(a => a.kind === "words" && est.row(a)[3] === l);
      const rest = odds[l] ||= est.words.untested(l), part = list => list.slice(0, Math.max(10, Math.ceil(list.length / 4)));
      
      // Where no word is past even odds, the closest ones stand in, and the note says so.
      const pick = (fits, order) => any(part(order.filter(fits))) || any(order.slice(0, 10));
      const likely = pick(x => x[1] >= 0.5, rest), unlikely = pick(x => x[1] < 0.5, [...rest].reverse());
      const said = known => { const a = any(asked.filter(a => a.known === known)); return a && [a.i]; };
      const cell = (title, hit, doubt) => {
        const w = hit && words[hit[0]], p = hit && hit[1], odds = p < 0.01 ? "Under 1" : p > 0.99 ? "Over 99" : Math.round(100 * p);
        return `<div><p>${title}</p>${w ? `<b lang="zh-CN">${esc(w[0])}</b> ${esc(w[1])}<span>${esc(w[2])}</span>${p === undefined ? "" : `<small>${doubt ? `${doubt}, at ${odds.toString().toLowerCase()}%` : `${odds}% chance you know it`}</small>`}` : `<span>None in this level yet</span>`}</div>`;
      };
      tip.innerHTML = cell("A word you confirmed you know", said(true))
        + cell("A word we suspect you will know", likely, likely && likely[1] < 0.5 ? "Unlikely, but the best bet here" : "")
        + cell("A word we suspect you don't know", unlikely, unlikely && unlikely[1] >= 0.5 ? "You may know it, but it's the least sure here" : "")
        + cell("A word you confirmed you don't know", said(false));
      tip.hidden = false;
      // Below the bar, or above it when the window ends first.
      const at = row.getBoundingClientRect(), tall = tip.offsetHeight, up = at.bottom + tall + 8 > innerHeight && at.top > tall + 8;
      tip.style.top = (up ? row.offsetTop - tall - 4 : row.offsetTop + row.offsetHeight + 4) + "px";
    };
    for (const row of box.querySelectorAll(".lv")) {
      row.onpointerenter = e => { if (e.pointerType === "mouse") show(row); };
      row.onfocus = () => { if (row.matches(":focus-visible")) show(row); };
      row.onblur = hide;
      row.onclick = e => { if (e.pointerType === "mouse") return; shown === row ? hide() : show(row); };
      row.onkeydown = e => { if (e.key === "Escape") hide(); else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); shown === row ? hide() : show(row); } };
    }
    box.onpointerleave = e => { if (e.pointerType === "mouse") hide(); };
    app.onclick = e => { if (!e.target.closest(".lv")) hide(); };
  }

  function drawPast() {
    $("pastList").innerHTML = past.map(p => `<li><b>${num(near(+p.words))} words${p.hanzi ? `, ${num(near(+p.hanzi))} hanzi` : ""}</b><span>${num(near(+p.low))} to ${num(near(+p.high))} words${p.hanzi ? ` and ${num(near(+p.hanziLow))} to ${num(near(+p.hanziHigh))} hanzi` : ""}, from ${num(+p.cards)} cards on ${esc(new Date(+p.at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }))}</span><button class="link" data-id="${esc(p.id)}">Remove</button></li>`).join("");
    $("history").hidden = view === "test" || !past.length;
  }
  $("pastList").onclick = async e => {
    const b = e.target.closest("button"); if (!b || !store) return;
    if (b.textContent === "Remove") { b.textContent = "Really remove?"; return; }
    b.disabled = true;
    try { await store.db.doc(`${store.path}/${b.dataset.id}`).delete(); past = past.filter(p => p.id !== b.dataset.id); drawPast(); }
    catch { b.disabled = false; b.textContent = "Could not remove. Try again"; }
  };

  async function save() {
    const say = t => { saveNote = t; if ($("saved")) $("saved").textContent = t; };
    if (!store) return say("This result is kept on this device only, because saving is not available here.");
    const r = est.words.result(), c = est.hanzi.result(), id = test.id;
    const doc = { at: test.at, words: Math.round(r.words), low: Math.round(r.low), high: Math.round(r.high), ...(hanziReady() ? { hanzi: Math.round(c.words), hanziLow: Math.round(c.low), hanziHigh: Math.round(c.high) } : {}),
      cards: est.cards.length, levels: r.levels.map(l => Math.round(l.known)), answers: JSON.stringify(pack()) };
    say("Saving…");
    try {
      await store.db.doc(`${store.path}/${id}`).set(doc);
      past = [{ id, ...doc }, ...past.filter(p => p.id !== id)].sort((a, b) => b.at - a.at); drawPast(); say("Saved to your past results.");
    } catch { say("Could not save this result. It is still kept on this device."); }
  }

  async function connect() {
    try {
      const [db, user] = await Promise.all([claude.use("db"), claude.use("user")]);
      const id = db && user && await user.id(); if (!id) return;
      const path = `data/users/${id}`, snap = await db.collection(path).get();
      past = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at);
      store = { db, path }; drawPast();
      if (view === "result") save();
    } catch {}
  }

  $("finish").onclick = finish;
  addEventListener("keydown", e => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || !est) return;
    const testing = view === "test"; // e.code also works while a Chinese keyboard is on
    if (e.code === "KeyQ" && (testing || view === "result")) back();
    else if (testing && e.code === "ArrowRight") reply(true);
    else if (testing && e.code === "ArrowLeft") reply(false);
    else if (testing && e.code === "Space") peek();
    else return;
    e.preventDefault();
  });

  (async () => {
    try {
      [words, hanzi] = await Promise.all(["words.json", "hanzi.json"].map(async f => { const res = await fetch(f); if (!res.ok) throw 0; return res.json(); }));
    } catch { $("load").textContent = "The word list did not load. Reload the page to try again."; return; }
    await new Promise(r => setTimeout(r, 30));
    est = new Session(words, hanzi);
    const find = list => new Map(list.map((w, i) => [w[0], i])), at = { w: find(words), h: find(hanzi) };
    let d = null; try { d = JSON.parse(localStorage.getItem(DRAFT)); } catch {}
    if (d && Array.isArray(d.answers) && d.answers.length) {
      test = { id: d.id, at: d.at, until: d.until || 0, done: false };
      for (const [t, k, kind = "w", auto] of d.answers) if (at[kind].has(t)) est.answer({ kind: kind === "h" ? "hanzi" : "words", i: at[kind].get(t) }, !!k, !!auto);
      test.done = d.done ?? est.wordsDone; // drafts from before hanzi cards have no "done"
      if (test.done) { view = "result"; draw(); } else deal();
    } else { view = "start"; draw(); }
    connect();
  })();
}
