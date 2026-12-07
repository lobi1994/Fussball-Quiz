/* Oberfläche für "Fußball Tenable" (Testmodus): solo oder zu zweit an einem Handy, wie eine Schachuhr. */
(() => {
  const A = window.App, T = window.Tenable;
  const { G, S, esc, root } = A;
  let names = [], match = null, game = null, meta = null, list = null, timer = null;
  const used = new Set();
  const EXTRA_SHARE = 0.4;        // so oft kommt eine der Zusatzkategorien (Testmodus)
  let extra = null;               // data/tenable.json: Zusatzlisten und ihre Vorschlagsbestände

  const hearts = n => A.hearts(n);
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } document.removeEventListener("visibilitychange", check); };
  const leave = () => { stop(); game = null; A.setup(); };

  function start(players) {
    names = players;
    used.clear(); meta = null;
    match = names.length === 2 ? T.newMatch(Math.random() < 0.5 ? 0 : 1) : null;
    prepare();
  }

  async function loadExtra() {
    if (!extra) extra = await fetch("data/tenable.json").then(r => r.json()).catch(() => ({ lists: [], pools: {} }));
    return extra;
  }
  /** Nächste Rangliste ziehen; Listen ohne eindeutige Top 10 werden übersprungen. Rückgabe { meta, list } oder null. */
  async function draw(diffs, comps, usedIds, prev) {
    await loadExtra();
    const fresh = extra.lists.filter(l => !usedIds.has(l.id) && (!prev || l.id !== prev.id));
    if (fresh.length && Math.random() < EXTRA_SHARE) {
      const l = fresh[Math.floor(Math.random() * fresh.length)];
      usedIds.add(l.id);
      return { meta: l, list: l };
    }
    let pool = G.filterLists(A.active(), diffs, comps);
    while (pool.length) {
      const m = G.pickList(pool, usedIds, prev);
      const l = await A.loadList(m.id);
      if (T.top10(l)) return { meta: m, list: l };
      pool = pool.filter(x => x.id !== m.id);
    }
    return null;
  }
  async function listById(id) {
    await loadExtra();
    return extra.lists.find(l => l.id === id) || A.loadList(id);
  }
  /** Vorschläge aus einem großen Namensbestand, nie nur aus der Lösung. */
  const suggestions = (l, query) => G.search(l.pool ? extra.pools[l.pool] : S.names[l.type], l.type === "player" ? "player" : "club", query, 8);
  async function pick() {
    const r = await draw(S.cfg.diffs, S.cfg.comps, used, meta);
    if (r) { meta = r.meta; list = r.list; }
    return !!r;
  }

  /** Zwischenbildschirm: Frage verdeckt, bis der Beginner auf "Los" tippt (erst dann läuft die Uhr). */
  async function prepare() {
    stop();
    if (!(await pick())) {
      A.html(`<h2>Fußball Tenable</h2><p class="warn">Keine Rangliste mit eindeutiger Top 10 in deiner Auswahl.</p><button class="btn" id="back">Zurück</button>`);
      root.querySelector("#back").onclick = leave;
      return;
    }
    const who = match ? names[match.starter] : names[0];
    A.html(`
      <section class="finale"><div class="label">Fußball Tenable</div>
        <h2 class="winner">${esc(who)} fängt an</h2>
        <p class="muted">${match ? `Spiel ${match.played + 1} von ${T.GAMES} · Stand ${esc(names[0])} ${match.wins[0]} : ${match.wins[1]} ${esc(names[1])}` : "Finde die Top 10"}</p>
      </section>
      <section class="panel"><p class="small-text">Nenne zehn richtige Antworten, meist die Top 10 einer Rangliste. ${match
        ? "Die Uhr läuft, solange du dran bist. Erst ein richtiger Name gibt den Zug weiter. Wer keine Zeit oder keine Leben mehr hat, beendet das Spiel; wer mehr Namen hat, gewinnt."
        : "Du hast 3 Minuten und 3 Leben."}</p></section>
      <div class="actionbar"><button class="btn" id="go">Los</button><button class="btn ghost" id="back">Abbrechen</button></div>`);
    root.querySelector("#go").onclick = play;
    root.querySelector("#back").onclick = leave;
  }

  function boardHtml(list, game) {
    if (list.set) {             // ohne Reihenfolge: zehn Felder, die sich der Reihe nach füllen
      return Array.from({ length: T.SIZE }, (_, i) => {
        const f = game.found[i], e = f && list.entries.find(x => x[0] === f.name);
        return `<li class="${f ? `hit p${f.by}` : game.over ? "miss" : ""}"><span class="rk">${i + 1}</span><span class="nm">${f ? esc(f.name) : ""}</span>${f && game.over ? `<span class="val">${esc(e[1])}</span>` : ""}</li>`;
      }).join("");
    }
    return T.top10(list).map((e, i) => {
      const f = game.found.find(x => x.name === e[0]);
      const cls = f ? `hit p${f.by}` : game.over ? "miss" : "";
      return `<li class="${cls}"><span class="rk">${e[2]}</span><span class="nm">${f || game.over ? esc(e[0]) : ""}</span>${f || game.over ? `<span class="val">${e[1]}</span>` : ""}</li>`;
    }).join("");
  }

  function playersHtml(names, game, duel, now) {
    return names.map((n, i) => `<div class="tp p${i} ${duel && game.turn === i ? "active" : ""}">
      <span class="nm">${esc(n)}</span><span class="clk" data-clk="${i}">${T.clock(T.remaining(game, i, now))}</span>${hearts(game.lives[i])}</div>`).join("");
  }

  function play() {
    game = T.create(list, names.length, match ? match.starter : 0, Date.now());
    A.html(`<div class="inputscreen tenable">
      <div class="tplayers" id="tp"></div>
      <p class="qtext">${esc(list.question)}</p>
      <label class="who" for="q" id="who"></label>
      <input type="search" id="q" name="rq-suche" placeholder="Tippen zum Suchen …" aria-controls="sugg"
             autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
             enterkeyhint="done" inputmode="text" data-lpignore="true" data-form-type="other">
      <p class="warn" id="warn" role="alert"></p>
      <!-- Tafel und Vorschläge teilen sich den Platz: beim Tippen die Vorschläge, sonst die Tafel (passt über die Tastatur) -->
      <ul class="sugg" id="sugg" aria-label="Vorschläge"></ul>
      <ol class="tboard" id="board"></ol>
      <button class="textbtn" id="giveup">Aufgeben</button>
    </div>`);
    A.fit();
    const q = root.querySelector("#q"), sugg = root.querySelector("#sugg"), warn = root.querySelector("#warn");
    let hits = [];
    const screen = root.querySelector(".tenable");
    const refresh = () => {
      root.querySelector("#tp").innerHTML = playersHtml(names, game, !!match, Date.now());
      root.querySelector("#board").innerHTML = boardHtml(list, game);
      root.querySelector("#who").textContent = `${names[game.turn]}: ${list.ask}`;
    };
    const submit = name => {
      const by = game.turn, res = T.guess(game, name, Date.now());
      if (game.over) return end();
      if (res === "doppelt") warn.textContent = `„${name}“ wurde schon genannt.`;
      else if (res === "falsch") warn.textContent = `„${name}“ ${list.set ? "passt nicht" : "ist nicht in den Top 10"}. ${names[by]} verliert ein Leben.`;
      else warn.textContent = match ? `„${name}“ ist richtig. Jetzt ${names[game.turn]}.` : `„${name}“ ist richtig.`;
      warn.classList.toggle("good", res === "treffer");
      q.value = ""; hits = []; sugg.innerHTML = ""; screen.classList.remove("typing");
      refresh(); q.focus();
    };
    const draw = () => {
      hits = suggestions(list, q.value);
      screen.classList.toggle("typing", !!q.value.trim());
      sugg.innerHTML = hits.map(n => `<li><button data-n="${esc(n)}">${esc(n)}</button></li>`).join("");
      sugg.querySelectorAll("button").forEach(b => b.onclick = () => submit(b.dataset.n));
    };
    q.addEventListener("input", () => { warn.textContent = ""; draw(); });
    q.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (hits.length === 1) submit(hits[0]); } });
    root.querySelector("#giveup").onclick = () => {
      if (!confirm(`${names[game.turn]} gibt auf?`)) return;
      T.giveUp(game, Date.now()); end();
    };
    refresh(); q.focus();
    stop();
    timer = setInterval(check, 200);
    document.addEventListener("visibilitychange", check);
  }

  function check() {
    if (!game || game.over) return;
    const now = Date.now();
    if (T.tick(game, now)) return end();
    root.querySelectorAll("[data-clk]").forEach(el => {
      const ms = T.remaining(game, +el.dataset.clk, now);
      el.textContent = T.clock(ms);
      el.classList.toggle("low", ms <= 20000);
    });
  }

  const REASON = { zeit: "Die Zeit ist abgelaufen", leben: "Keine Leben mehr", aufgabe: "Aufgegeben", alle: "Alle zehn gefunden" };
  /** Tafel mit Lösung für den Endbildschirm (auch online). */
  const solutionHtml = (list, game, names) => `
      <p class="qtext">${esc(list.question)}</p>
      ${names ? `<p class="tlegend small-text"><span class="p0">■ ${esc(names[0])}</span> <span class="p1">■ ${esc(names[1])}</span> <span class="muted">grau = nicht gefunden</span></p>` : ""}
      <ol class="tboard full">${boardHtml(list, game)}</ol>
      ${list.set ? `<h3 class="label sub">Weitere richtige Antworten</h3><p class="muted small-text">${list.entries
        .filter(e => !game.found.some(f => f.name === e[0])).map(e => `${esc(e[0])} (${esc(e[1])})`).join(" · ")}</p>` : ""}
      ${list.source && list.pool ? `<p class="muted small-text">Quelle: ${esc(list.source)}</p>` : ""}`;

  function end() {
    stop();
    const counts = T.counts(game);
    const why = REASON[game.reason];
    let title, sub, again, done = false;
    if (match) {
      const w = T.winner(game);
      T.addResult(match, w);
      done = T.matchOver(match);
      const mw = T.matchWinner(match);
      title = done ? (mw === null ? "Unentschieden" : `${names[mw]} gewinnt das Match`) : w === null ? "Unentschieden" : `${names[w]} gewinnt`;
      sub = `${why}${game.failed === null ? "" : " bei " + names[game.failed]} · ${counts[0]} : ${counts[1]} Namen · Stand ${match.wins[0]} : ${match.wins[1]}`;
      again = done ? "Neues Match" : "Nächstes Spiel";
    } else {
      title = `${counts[0]} von ${T.SIZE}`;
      sub = why;
      again = "Neue Liste";
    }
    A.html(`
      <section class="finale"><div class="label">${done ? "Match vorbei" : "Spiel vorbei"}</div>
        <h2 class="winner">${esc(title)}</h2><p class="muted">${esc(sub)}</p></section>
      ${solutionHtml(list, game, match ? names : null)}
      <div class="actionbar"><button class="btn" id="next">${again}</button><button class="btn ghost" id="back">Zur Startseite</button></div>`);
    root.querySelector("#next").onclick = () => {
      if (done) match = T.newMatch(Math.random() < 0.5 ? 0 : 1);
      prepare();
    };
    root.querySelector("#back").onclick = leave;
  }

  window.TenableUI = { start, draw, listById, suggestions, playersHtml, boardHtml, solutionHtml, REASON };
})();
