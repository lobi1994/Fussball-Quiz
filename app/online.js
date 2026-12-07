/* Online-Modus: Bildschirme und Host-Schleife. Spielregeln: room.js, Netz: net.js, Grundgerüst und Stil: app.js. */
(function () {
  const A = window.App, G = window.Game, R = window.Room, N = window.Net, T = window.Tenable, TU = window.TenableUI;
  const esc = A.esc;
  let room = null, off = null, hostTimer = null, tickTimer = null;
  let curKey = null, renderToken = 0, busy = false, myName = "", qrOpen = false, lastScored = null;
  let shareTxt = "", shareCard = null, beatTimer = null, claiming = false, frozen = false, wake = null;
  let last = null;                                         // Liste und Rang der letzten Runde (nur beim Host)
  const used = new Set();                                  // schon gezogene Fragen dieses Spiels (nur beim Host)

  const me = () => N.uid();
  const vals = x => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.values(x) : []);
  const nm = id => (room && room.players && room.players[id] ? room.players[id].name : "?");
  const sess = { set: (code, name) => A.roomStore.setItem("rq-room", JSON.stringify({ code, name, at: Date.now() })), clear: () => A.roomStore.removeItem("rq-room") };

  /** Bildschirm wach halten, solange man im Raum ist (wo der Browser das kann; sonst Hinweis in der Lobby). */
  async function keepAwake(on) {
    try {
      if (on) {
        if (!wake && navigator.wakeLock && document.visibilityState === "visible") {
          wake = await navigator.wakeLock.request("screen");
          wake.addEventListener("release", () => { wake = null; });
        }
      } else if (wake) { const w = wake; wake = null; await w.release(); }
    } catch (e) { wake = null; }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !room) return;
    keepAwake(true);
    if (room.host === me()) N.beat().catch(() => {});          // zurück im Vordergrund: sofort wieder "ich lebe" melden
  });

  /* ---------- Einstieg ---------- */
  async function create(name, settings) {
    const res = await N.createRoom(settings, name);
    if (res.ok) begin(res.code, name);
    return res;
  }
  async function join(code, name) {
    const res = await N.joinRoom(code, name);
    if (res.ok) begin(res.code, name);
    return res;
  }
  async function resume() {
    const s = A.savedRoom();
    if (!s) { sess.clear(); return; }
    const res = await N.joinRoom(s.code, s.name);
    if (res.ok) begin(res.code, s.name); else sess.clear();
  }
  function begin(code, name) {
    myName = name; sess.set(code, name);
    if (location.search) history.replaceState(null, "", location.pathname);   // Einladungslink aus der Adresse entfernen
    room = null; curKey = null; used.clear(); last = null;
    off = N.watch(onRoom);
    hostTimer = setInterval(hostTick, 500);
    tickTimer = setInterval(tick, 250);
    beatTimer = setInterval(() => { if (room && room.host === me() && !frozen) N.beat().catch(() => {}); }, 3000);
    keepAwake(true);
  }
  function stop() {
    if (off) { off(); off = null; }
    clearInterval(hostTimer); clearInterval(tickTimer); clearInterval(beatTimer);
    keepAwake(false); claiming = false;
    room = null; curKey = null; renderToken++; sess.clear();
  }
  function endSession(msg) {
    stop();
    A.S.onlineOpen = true; A.setup();
    const w = document.getElementById("on-warn"); if (w && msg) w.textContent = msg;
  }

  function onRoom(r, err) {
    if (!r) { if (room || err) endSession(err ? "Die Verbindung zum Raum ist abgebrochen." : "Der Raum wurde beendet."); else endSession("Diesen Raum gibt es nicht mehr."); return; }
    room = r;
    takeoverCheck();
    render();
    if (room && room.state === "tenable" && room.host === me() && room.round) hostTick();   // Antwort sofort auswerten
  }

  /* ---------- Host: steuert den Ablauf ---------- */
  function pickList() {
    const s = room.settings;
    const pool = G.filterLists(A.active(), vals(s.diffs), vals(s.comps));
    return G.pickList(pool, used, last && last.meta);
  }
  /** Neues Tenable-Spiel; match = bisheriger Stand oder null (neues Match). */
  async function startTenable(match) {
    const r = await TU.draw(vals(room.settings.diffs), vals(room.settings.comps), used, last && last.meta);
    if (!r) return false;
    last = { meta: r.meta };
    const m = match && { wins: vals(match.wins), draws: match.draws, played: match.played, starter: match.starter };
    await N.update(R.tenableStartPatch(room, N.now(), r.list, r.meta.id, m || null));
    return true;
  }
  async function startRound() {
    if (room.settings.mode === "tenable") return startTenable(null);
    const meta = pickList();
    if (!meta) return false;
    const list = await A.loadList(meta.id);
    const target = G.drawRank(list, null, last && last.target);
    last = { meta, target };
    await N.update(R.startRoundPatch(room, N.now(), { listId: meta.id, target }));
    return true;
  }
  /** Der Host ist weg (offline oder Herzschlag bleibt aus)? Dann übernimmt, wer am längsten dabei ist. */
  function takeoverCheck() {
    if (!room || claiming || frozen || R.hostCandidate(room, N.now()) !== me()) return;
    claiming = true;
    N.claimHost().then(() => N.beat()).catch(() => {}).finally(() => setTimeout(() => { claiming = false; }, 3000));
  }
  async function hostTick() {
    if (!room || frozen) return;
    if (room.host !== me()) { takeoverCheck(); return; }                  // Herzschlag-Prüfung läuft auch ohne neue Daten
    if (busy) return;
    const step = R.hostStep(room, N.now());
    if (!step) return;
    busy = true;
    try {
      if (step.type === "tenable") {
        const patch = R.tenableStep(room, await TU.listById(room.tenable.listId), N.now());
        if (patch) await N.update(patch);
      }
      else if (step.type === "tenableNext") {
        const m = room.tenable.match, wins = vals(m.wins);
        await startTenable(T.matchOver({ wins, played: m.played }) ? null : m);
      }
      else if (step.type === "startRound") await startRound();
      else if (step.type === "setDeadline") await N.update({ "round/deadline": step.at });
      else if (step.type === "resolve") await N.update(R.resolvePatch(room, await A.loadList(room.round.listId)));
    } catch (e) { console.error("Host-Schritt " + step.type, e); } finally { busy = false; }   // nächster Takt versucht es erneut
  }

  /* ---------- Anzeige ---------- */
  const keyOf = ph => ph.phase + ":" + (room.tenable && room.settings.mode === "tenable" ? "t" + room.tenable.match.played : room.round ? room.round.n : 0) + (ph.phase === "waiting" && ph.closed ? "c" : "");
  function show(key, markup, bind) {
    const same = key === curKey; curKey = key;
    A.html(markup, same ? "#keep" : undefined);
    if (bind) bind();
  }
  async function showAsync(key, build, bind) {
    const token = ++renderToken;
    const list = room.round ? await A.loadList(room.round.listId) : null;
    if (token !== renderToken || !room) return;
    show(key, build(list), bind);
  }

  function render() {
    if (!room) return;
    const ph = R.phaseFor(room, me(), N.now());
    const key = keyOf(ph);
    switch (ph.phase) {
      case "lobby": renderToken++; return show("lobby", lobbyHtml(), bindLobby);
      case "countdown":
        if (key !== curKey) {
          renderToken++;
          if (room.state === "tenable") { show(key, tCountdownHtml(), bindLeave); TU.listById(room.tenable.listId).catch(() => {}); }
          else { show(key, countdownHtml(), null); A.loadList(room.round.listId).catch(() => {}); }
        }
        return;
      case "tenable": if (key !== curKey) showTenable(key); else updateTenable(); return;
      case "tend": return void showTenableEnd(key, ph);
      case "input": if (key !== curKey) showAsync(key, inputHtml, bindInput); return;
      case "waiting": case "watching": return void showAsync(key, waitHtml(ph), bindLeave);
      case "reveal": case "over": if (ph.phase === "over") recordOnce(); return void showAsync(key, revealHtml(ph), bindReveal);
    }
  }

  /** Am Spielende im Punkte-Modus das eigene Ergebnis in die Bestenliste dieses Geräts eintragen (einmal je Spiel). */
  function recordOnce() {
    if (room.settings.mode !== "punkte" || !room.round) return;
    const id = room.created + ":" + room.round.startAt, sc = room.scores && room.scores[me()];
    if (lastScored === id || !sc) return;
    lastScored = id;
    A.record({ name: myName, points: sc.points, rounds: room.settings.rounds, online: true, diffs: vals(room.settings.diffs).sort(), comps: vals(room.settings.comps).length });
  }

  /** Läuft alle 250 ms: Countdown-Zahl, Zeitbalken und Phasenwechsel durch Zeit (Countdown zu Ende, Zeit abgelaufen). */
  function tick() {
    if (!room) return;
    const now = N.now(), ph = R.phaseFor(room, me(), now);
    if (ph.phase === "countdown") { const c = document.getElementById("count"); if (c) c.textContent = String(Math.min(3, ph.seconds)); }
    if (keyOf(ph) !== curKey && ["countdown", "input", "waiting", "watching", "tenable"].includes(ph.phase)) render();
    if (ph.phase === "tenable" && tList) tClocks();
    const bar = document.getElementById("tbar");
    if (bar) {
      const r = room.round, left = ph.left;
      if (!r || left === null || left === undefined || !["input", "waiting"].includes(ph.phase)) bar.hidden = true;
      else {
        const dl = r.deadline && (!r.endAt || r.deadline <= r.endAt);
        const total = dl ? R.STRAGGLER_MS : (room.settings.limit || 0) * 1000;
        bar.hidden = false;
        bar.querySelector(".bar").style.width = total ? Math.max(0, Math.min(100, left / total * 100)) + "%" : "0%";
        bar.querySelector("span").textContent = Math.ceil(left / 1000) + " s";
      }
    }
  }

  /* ---------- Bausteine ---------- */
  const compactHeader = (list, target) => `<div class="card compact">
      <div class="row" style="justify-content:space-between"><span class="badge">${esc(list.subject.toUpperCase())}</span>
        <span>Gesucht: <strong class="accent">Platz ${target}</strong></span></div>
      <div class="qtext">${esc(list.question)}</div></div>`;
  const header = (list, r) => `<div class="card">
      <div class="row" style="justify-content:space-between"><span class="badge">${esc(list.subject.toUpperCase())}</span>
        <span class="muted">Runde ${r.n}${room.settings.mode === "punkte" ? " von " + room.settings.rounds : ""}</span></div>
      <div class="cat">${esc(list.question)}</div><div class="muted">${esc(list.ask)}</div>
      <div class="target">Gesucht: <span class="big">Platz ${r.target}</span></div>
      <details><summary class="muted">Hinweise zur Wertung</summary><p class="muted small-text">${esc(list.note)}</p></details></div>`;
  const timerBar = `<div class="timer" id="tbar" role="timer" aria-label="Verbleibende Zeit" hidden><div class="bar"></div><span></span></div>`;
  const leaveBtn = `<button class="btn ghost" id="leave">Raum verlassen</button>`;
  const MODE_LABEL = { leben: "Leben", punkte: "Punkte", tenable: "Tenable" };
  const modeText = () => room.settings.mode === "leben" ? `Leben (${G.LIVES})` : room.settings.mode === "tenable" ? "Tenable, Best of 7" : `Punkte (${room.settings.rounds} Runden)`;
  const limitText = () => room.settings.limit ? room.settings.limit + " s pro Runde" : "ohne Zeitlimit";

  /* ---------- Lobby ---------- */
  function lobbyHtml() {
    const ids = R.playerIds(room), host = room.host === me();
    const s = room.settings, n = G.filterLists(A.active(), vals(s.diffs), vals(s.comps)).length;
    const onlineCount = ids.filter(id => room.players[id].online !== false).length;
    const tenable = s.mode === "tenable";
    const problem = tenable && (onlineCount !== 2 || ids.length !== 2) ? "Tenable geht genau zu zweit."
      : onlineCount < 2 ? "Mindestens 2 Spieler nötig." : n ? "" : "Keine Rangliste passt zur Auswahl.";
    return `<header class="hero"><h1 class="wordmark" data-focus>Raum ${esc(N.code())}</h1></header>
      <section class="panel center"><div class="label">Raumcode</div><div class="roomcode" aria-label="Raumcode ${esc(N.code().split("").join(" "))}">${esc(N.code())}</div>
        <div class="row two"><button class="btn ghost" id="share">Link teilen</button><button class="btn ghost" id="qrbtn" aria-expanded="${qrOpen}">QR-Code</button></div>
        <div class="qrbox" id="qrbox" ${qrOpen ? "" : "hidden"}></div>
        <button class="textbtn" id="copy">Code kopieren</button>
        <p class="muted small-text" id="shared" role="status"></p></section>
      ${host ? `<section class="panel" aria-labelledby="h-md"><h2 class="label" id="h-md">Modus</h2>
        <div class="seg" role="group" aria-label="Modus">${R.MODES.map(m => `<button data-rmode="${m}" aria-pressed="${s.mode === m}">${MODE_LABEL[m]}</button>`).join("")}</div>
        ${s.mode === "punkte" ? `<h3 class="label sub">Runden</h3><div class="seg" role="group" aria-label="Runden">${R.ROUNDS.map(r => `<button data-rrounds="${r}" aria-pressed="${s.rounds === r}">${r}</button>`).join("")}</div>` : ""}</section>` : ""}
      <section class="panel" aria-labelledby="h-pl"><h2 class="label" id="h-pl">Spieler (${ids.length} von ${R.MAX_PLAYERS})</h2>
        <ul class="plist">${ids.map(id => `<li><span class="dot ${room.players[id].online !== false ? "on" : ""}" aria-hidden="true"></span>${esc(nm(id))}${id === room.host ? ' <span class="tag">Host</span>' : ""}${id === me() ? ' <span class="muted">(du)</span>' : ""}${room.players[id].online === false ? ' <span class="muted">offline</span>' : ""}</li>`).join("")}</ul></section>
      <section class="panel" aria-labelledby="h-how"><h2 class="label" id="h-how">So geht's</h2>
        ${tenable ? `<ol class="small-text steps">
          <li>Zu zweit: Findet 10 richtige Antworten, meist die Top 10 einer Rangliste.</li>
          <li>Jeder hat 3 Minuten und 3 Leben. Erst ein richtiger Name gibt den Zug weiter.</li>
          <li>Ist bei einem die Zeit oder das letzte Leben weg, gewinnt, wer mehr Namen hat. Best of 7.</li>
        </ol>` : `<ol class="small-text steps">
          <li>Jede Runde nennt die App eine Rangliste und einen Platz, zum Beispiel „Platz 37“.</li>
          <li>Alle tippen gleichzeitig und verdeckt einen Spieler, Verein oder eine Nation, die dort stehen könnte.</li>
          <li>${room.settings.mode === "punkte" ? "Der Abstand zum gesuchten Platz in Wertstufen gibt Punkte (gleicher Wert = 0). Nicht in der Liste oder keine Antwort: Länge der Liste + 1 Punkte. Wer am Ende die wenigsten hat, gewinnt." : "Wer am weitesten daneben liegt, verliert ein Leben. Wer nichts nennt oder nicht in der Liste steht, verliert immer. Wer zuletzt noch Leben hat, gewinnt."}</li>
        </ol>`}</section>
      <section class="panel"><h2 class="label">Einstellungen</h2>
        <p class="small-text" style="margin:0">Modus: ${esc(modeText())}${tenable ? "" : " · Zeitlimit: " + esc(limitText())}<br>${n} Ranglisten passen zur Auswahl</p>
        ${navigator.wakeLock ? "" : '<p class="muted small-text" style="margin:10px 0 0">Tipp: Dieses Gerät kann den Bildschirm nicht selbst wach halten. Lass es während des Spiels entsperrt, sonst kann die Runde stocken.</p>'}</section>
      <div class="actionbar">
        ${host ? `<p class="warn" id="warn" role="alert">${problem}</p>
          <button class="btn" id="startgame" ${problem ? "disabled" : ""}>Spiel starten</button>`
          : `<p class="muted center small-text">Warte, bis ${esc(nm(room.host))} das Spiel startet …</p>`}
        ${leaveBtn}</div>`;
  }
  function bindLobby() {
    const link = location.origin + location.pathname + "?raum=" + N.code();
    const say = t => { const e = document.getElementById("shared"); if (e) e.textContent = t; };
    const copy = async txt => { try { await navigator.clipboard.writeText(txt); return true; } catch (e) { return false; } };
    document.getElementById("share").onclick = async () => {
      const r = await A.shareLink(link, `Komm in meinen Raum beim Fußball-Quiz (Code ${N.code()}):`);
      say(r === "copied" ? "Link kopiert." : r === "failed" ? link : "");
    };
    document.getElementById("copy").onclick = async () => say((await copy(N.code())) ? "Code kopiert." : "Code: " + N.code());
    const box = document.getElementById("qrbox"), qb = document.getElementById("qrbtn");
    const drawQr = () => A.qrInto(box, link).catch(() => { box.textContent = "QR-Code konnte nicht erstellt werden."; });
    if (qrOpen) drawQr();
    qb.onclick = () => { qrOpen = !qrOpen; box.hidden = !qrOpen; qb.setAttribute("aria-expanded", String(qrOpen)); if (qrOpen) drawQr(); };
    document.querySelectorAll("[data-rmode]").forEach(b => b.onclick = () => N.update({ "settings/mode": b.dataset.rmode }).catch(() => say("Ändern fehlgeschlagen.")));
    document.querySelectorAll("[data-rrounds]").forEach(b => b.onclick = () => N.update({ "settings/rounds": +b.dataset.rrounds }).catch(() => say("Ändern fehlgeschlagen.")));
    const st = document.getElementById("startgame");
    if (st) st.onclick = async () => {
      st.disabled = true;
      try { if (!(await startRound())) st.disabled = false; } catch (e) { st.disabled = false; const w = document.getElementById("warn"); if (w) w.textContent = "Start fehlgeschlagen. Bitte noch einmal."; }
    };
    bindLeave();
  }
  function bindLeave() {
    const b = document.getElementById("leave");
    if (b) b.onclick = leave;
  }
  async function leave() {
    if (room && room.state !== "lobby" && room.state !== "over" && !confirm("Raum wirklich verlassen? Du kannst später wieder beitreten.")) return;
    const inLobby = room && room.state === "lobby", hostNow = room && room.host === me();
    const others = room ? R.playerIds(room).filter(id => id !== me() && room.players[id].online !== false).length : 0;
    const alone = room && others === 0;
    stop();
    if (alone) await N.removeRoom(); else await N.leave(inLobby && !hostNow);
    A.S.onlineOpen = true; A.setup();
  }

  /* ---------- Countdown ---------- */
  const countdownHtml = () => `<div class="countdown"><div class="muted">Runde ${room.round.n}</div><div class="muted">Die Frage erscheint in</div>
      <div class="count pop" id="count" role="timer" aria-live="assertive" aria-atomic="true">${Math.min(3, R.phaseFor(room, me(), N.now()).seconds || 3)}</div>
      <div class="muted small-text">Alle sind bereit.</div></div>`;

  /* ---------- Eingabe ---------- */
  function inputHtml(list) {
    return `<div class="inputscreen">${timerBar}${compactHeader(list, room.round.target)}
      <label class="who" for="q">${esc(myName)}: ${esc(list.ask)}</label>
      <input type="search" id="q" name="rq-suche" placeholder="Tippen zum Suchen …" aria-controls="sugg" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" inputmode="text" data-lpignore="true" data-form-type="other">
      <button class="btn" id="ok" disabled>Bestätigen</button>
      <p class="warn" id="warn" role="alert"></p>
      <ul class="sugg" id="sugg" aria-label="Vorschläge"></ul></div>`;
  }
  function bindInput() {
    const list = A.S.cache[room.round.listId], type = list.type;
    A.fit();
    const q = document.getElementById("q"), sugg = document.getElementById("sugg"), ok = document.getElementById("ok"), warn = document.getElementById("warn");
    let chosen = null, hits = [];
    q.focus();
    const draw = announce => {
      if (!chosen) hits = G.search(A.S.names[type], type, q.value, 8);
      if (announce) A.say(!q.value.trim() ? "" : hits.length ? `${hits.length} Vorschläge` : "Keine Vorschläge");
      sugg.innerHTML = hits.map(n => `<li><button data-n="${esc(n)}" aria-pressed="${n === chosen}">${esc(n)}</button></li>`).join("");
      sugg.querySelectorAll("button").forEach(b => b.onclick = () => { chosen = b.dataset.n; q.value = chosen; warn.textContent = ""; ok.disabled = false; draw(); q.focus(); });
    };
    q.addEventListener("input", e => {
      if (chosen) q.value = e.inputType && e.inputType.startsWith("insert") && e.data ? e.data : "";
      chosen = null; ok.disabled = true; warn.textContent = ""; draw(true);
    });
    const submit = async () => {
      if (!chosen) return;
      if (!R.isOpen(room, N.now())) { render(); return; }
      ok.disabled = true;
      try {
        const res = await N.answer(chosen);
        if (res.ok) { render(); return; }
        warn.textContent = `„${chosen}“ wurde schon genannt. Nimm einen anderen.`; chosen = null; ok.disabled = true; draw();
      } catch (e) { warn.textContent = "Senden fehlgeschlagen. Bitte noch einmal."; ok.disabled = false; }
    };
    ok.onclick = submit;
    q.addEventListener("keydown", e => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (!chosen && hits.length) { chosen = hits[0]; q.value = chosen; ok.disabled = false; draw(); }
      submit();
    });
  }

  /* ---------- Fußball Tenable online ---------- */
  let tList = null;                                     // geladene Liste des laufenden Spiels
  const tOrder = () => vals(room.tenable.order);
  const tNames = () => tOrder().map(nm);
  const tCountdownHtml = () => {
    const m = room.tenable.match;
    return `<div class="countdown"><div class="muted">Spiel ${m.played + 1} von ${T.GAMES} · Stand ${vals(m.wins).join(" : ")}</div>
      <h2 data-focus>${esc(tNames()[room.tenable.game.turn])} fängt an</h2>
      <div class="count pop" id="count" role="timer" aria-live="assertive" aria-atomic="true">${Math.min(3, R.phaseFor(room, me(), N.now()).seconds || 3)}</div></div>
      <div class="actionbar">${leaveBtn}</div>`;
  };
  async function showTenable(key) {
    const token = ++renderToken;
    const list = await TU.listById(room.tenable.listId);
    if (token !== renderToken || !room || room.state !== "tenable") return;
    tList = list; curKey = key;
    A.html(`<div class="inputscreen tenable">
      <div class="tplayers" id="tp"></div>
      <p class="qtext">${esc(list.question)}</p>
      <label class="who" for="q" id="who"></label>
      <input type="search" id="q" name="rq-suche" aria-controls="sugg" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" inputmode="text" data-lpignore="true" data-form-type="other">
      <p class="warn" id="warn" role="alert"></p>
      <ul class="sugg" id="sugg" aria-label="Vorschläge"></ul>
      <ol class="tboard" id="board"></ol>
      <button class="textbtn" id="leave">Raum verlassen</button></div>`);
    A.fit();
    const q = document.getElementById("q"), sugg = document.getElementById("sugg"), screen = document.querySelector(".tenable");
    let hits = [];
    const clear = () => { q.value = ""; hits = []; sugg.innerHTML = ""; screen.classList.remove("typing"); };
    const submit = async name => {
      if (!myTurn()) return;
      clear();
      try { await N.guess(name); }
      catch (e) { const w = document.getElementById("warn"); if (w) w.textContent = "Senden fehlgeschlagen. Bitte noch einmal."; }
    };
    q.addEventListener("input", () => {
      hits = TU.suggestions(list, q.value);
      screen.classList.toggle("typing", !!q.value.trim());
      sugg.innerHTML = hits.map(n => `<li><button data-n="${esc(n)}">${esc(n)}</button></li>`).join("");
      sugg.querySelectorAll("button").forEach(b => b.onclick = () => submit(b.dataset.n));
    });
    q.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (hits.length === 1) submit(hits[0]); } });
    bindLeave();
    updateTenable();
    if (myTurn()) q.focus();
  }
  const myTurn = () => !!room && room.state === "tenable" && tOrder()[room.tenable.game.turn] === me();
  function noteText(note) {
    if (!note) return "";
    const who = tNames()[note.by];
    return note.res === "treffer" ? `${who}: „${note.name}“ ist richtig.`
      : note.res === "falsch" ? `${who}: „${note.name}“ ${tList.set ? "passt nicht" : "ist nicht in den Top 10"}. Ein Leben weg.`
      : note.res === "doppelt" ? `„${note.name}“ wurde schon genannt.` : "";
  }
  function updateTenable() {
    if (!tList || !document.getElementById("tp")) return;
    const g = R.tenableGame(room, tList), mine = myTurn(), q = document.getElementById("q");
    document.getElementById("tp").innerHTML = TU.playersHtml(tNames(), g, true, N.now());
    document.getElementById("board").innerHTML = TU.boardHtml(tList, g);
    document.getElementById("who").textContent = mine ? `Du bist dran. ${tList.ask}` : `${tNames()[g.turn]} ist dran …`;
    q.placeholder = mine ? "Tippen zum Suchen …" : "Warten …";
    const was = q.disabled;
    q.disabled = !mine;
    if (!mine) { q.value = ""; document.getElementById("sugg").innerHTML = ""; document.querySelector(".tenable").classList.remove("typing"); }
    else if (was) q.focus();
    const w = document.getElementById("warn"), note = room.tenable.note;
    w.textContent = noteText(note);
    w.classList.toggle("good", !!note && note.res === "treffer");
  }
  function tClocks() {
    const g = R.tenableGame(room, tList), now = N.now();
    document.querySelectorAll("[data-clk]").forEach(el => {
      const ms = T.remaining(g, +el.dataset.clk, now);
      el.textContent = T.clock(ms);
      el.classList.toggle("low", ms <= 20000);
    });
  }
  async function showTenableEnd(key, ph) {
    const token = ++renderToken;
    const list = await TU.listById(room.tenable.listId);
    if (token !== renderToken || !room || room.state !== "tend") return;
    tList = null;
    const t = room.tenable, g = R.tenableGame(room, list), names = tNames(), wins = vals(t.match.wins);
    const done = T.matchOver({ wins, played: t.match.played }), mw = T.matchWinner({ wins }), counts = T.counts(g);
    const title = done ? (mw === null ? "Unentschieden" : `${names[mw]} gewinnt das Match`) : t.winner < 0 ? "Unentschieden" : `${names[t.winner]} gewinnt`;
    const same = key === curKey; curKey = key;
    const ready = tOrder().map(id => !!(room.players[id] && room.players[id].ready));
    A.html(`<section class="finale"><div class="label">${done ? "Match vorbei" : "Spiel vorbei"}</div>
        <h2 class="winner" data-focus>${esc(title)}</h2>
        <p class="muted">${esc(TU.REASON[g.reason])}${g.failed === null ? "" : " bei " + esc(names[g.failed])} · ${counts[0]} : ${counts[1]} Namen · Stand ${wins.join(" : ")}</p></section>
      ${TU.solutionHtml(list, g, names)}
      <div class="actionbar"><div class="readyrow">${names.map((n, i) => `<span class="chipmini ${ready[i] ? "yes" : ""}">${ready[i] ? "✓" : "…"} ${esc(n)}</span>`).join("")}</div>
        ${tOrder().includes(me()) ? `<button class="btn" id="ready" ${ph.ready ? "disabled" : ""}>${ph.ready ? "Warte auf den anderen …" : done ? "Neues Match" : "Bereit für das nächste Spiel"}</button>` : ""}
        ${room.host === me() ? '<button class="btn ghost" id="again">Zur Lobby (Modus ändern)</button>' : ""}${leaveBtn}</div>`, same ? "#ready" : undefined);
    bindReveal();
  }

  /* ---------- Warten ---------- */
  function waitHtml(ph) {
    return list => {
      const r = room.round, mine = (r.answers || {})[me()], inRound = r.order.includes(me());
      const pend = new Set(ph.pending || []);
      const who = r.order.filter(id => room.players[id]);
      const lead = !inRound ? `<div class="card center"><p style="margin:0">Du schaust zu.</p><div class="muted small-text">${room.settings.mode === "leben" && room.scores && room.scores[me()] && !(room.scores[me()].lives > 0) ? "Du hast keine Leben mehr." : "Du warst beim Start dieser Runde nicht verbunden. Ab der nächsten spielst du mit."}</div></div>`
        : mine ? `<div class="card center"><div class="big" style="font-size:2.4rem" aria-hidden="true">✓</div><p style="margin:0">Antwort gespeichert</p>
              <div class="muted small-text">Du hast <strong>${esc(mine.name)}</strong> genannt. Nur für dich sichtbar.</div></div>`
        : `<div class="card center"><p style="margin:0">Zeit abgelaufen</p><div class="muted small-text">Ohne Antwort zählst du als „nicht in der Liste“.</div></div>`;
      return `${compactHeader(list, r.target)}${lead}
        <section class="panel">${timerBar}<h2 class="label">Antworten</h2>
          <ul class="plist">${who.map(id => `<li><span class="dot ${room.players[id].online !== false ? "on" : ""}" aria-hidden="true"></span>${esc(nm(id))}
            ${(r.answers || {})[id] ? '<span class="ok">✓</span>' : room.players[id].online === false ? '<span class="muted">offline</span>' : '<span class="muted">tippt noch …</span>'}</li>`).join("")}</ul>
          <p class="muted small-text" style="margin-bottom:0">Wer innerhalb der Zeit nicht antwortet, zählt als „nicht in der Liste“.${pend.size === 1 && r.deadline ? " Nur noch einer fehlt: 30 Sekunden." : ""}</p></section>
        <div class="actionbar">${leaveBtn}</div>`;
    };
  }

  /* ---------- Auflösung und Ende ---------- */
  function revealHtml(ph) {
    return list => {
      const r = room.round, res = room.result || { rows: [] }, over = room.state === "over", leben = room.settings.mode === "leben";
      const unit = A.UNIT[list.unit] || "";
      const rows = vals(res.rows).sort((a, b) => a.dist - b.dist);
      const bestDist = rows.length ? rows[0].dist : 0, allEqual = !!res.allEqual;
      const sc = id => room.scores && room.scores[id] || { lives: 0, points: 0 };
      const losers = new Set(vals(res.losers));
      const item = (x, i) => {
        const lost = leben && losers.has(x.id), isBest = rows.length > 1 && !allEqual && x.dist === bestDist;
        return `<li class="result${lost ? " lose" : ""}${isBest ? " best" : ""}" style="--i:${i}"><div class="who2">
          <div class="nm">${esc(nm(x.id))}${isBest ? ' <span class="tagbest">Am nächsten</span>' : ""}</div>
          <div class="ans">${esc(x.name || "–")}</div>
          <div class="meta">${x.listed ? `Platz ${x.rank} · ${x.value} ${unit}` : x.name ? `nicht in der Liste, zählt als schlechter als alle Plätze` : `keine Antwort, zählt als schlechter als alle Plätze`}</div>
          <div class="status">${leben ? A.hearts(sc(x.id).lives) : `<span class="muted">gesamt ${sc(x.id).points}</span>`}${lost ? ' <span class="pill">−1 Leben</span>' : ""}</div></div>
          <div class="dist"><span class="num">${leben ? x.dist : "+" + x.points}</span><span class="cap">${leben ? "Abstand" : "Punkte"}</span></div></li>`;
      };
      const sol = G.solutionGroups(list, r.target, 2, Infinity);
      let top = "", bar;
      if (over) {
        const ids = R.playerIds(room).filter(id => room.scores && room.scores[id]);
        const val = id => leben ? sc(id).lives : -sc(id).points;
        ids.sort((a, b) => val(b) - val(a));
        let place = 0, prev = null;
        const stand = ids.map((id, i) => { if (val(id) !== prev) { place = i + 1; prev = val(id); } return { id, place }; });
        const win = stand.filter(x => x.place === 1).map(x => nm(x.id));
        const title = leben ? (sc(ids[0] || "").lives > 0 ? win.join(" & ") : "Unentschieden") : win.join(" & ");
        top = `<section class="finale" aria-labelledby="winner"><div class="trophybox">${A.TROPHY(44)}</div><div class="label">Spiel vorbei</div>
          <h2 class="winner" id="winner" data-focus>${esc(title)}</h2><p class="muted">${leben ? "gewinnt das Spiel" : win.length > 1 ? "gewinnen" : "gewinnt"}</p>
          <button class="btn ghost" id="share-res">Ergebnis teilen</button><p class="muted small-text" id="share-res-msg" role="status"></p></section>
          <ol class="results standing" aria-label="Platzierung">${stand.map((x, i) => `<li class="result${x.place === 1 ? " best" : ""}" style="--i:${i}"><span class="place">${x.place}</span>
            <div class="who2"><div class="nm">${esc(nm(x.id))}</div></div><div class="dist">${leben ? A.hearts(sc(x.id).lives) : `<span class="num">${sc(x.id).points}</span><span class="cap">Punkte</span>`}</div></li>`).join("")}</ol>
          ${leben ? "" : '<p class="muted small-text center">Dein Ergebnis steht in deiner Bestenliste.</p>'}
          <h2 class="label sectionlabel">Letzte Runde</h2>`;
        shareTxt = G.resultText({ mode: leben ? "leben" : "punkte", rounds: room.settings.rounds || (room.roundNo || 0), names: win, points: sc(ids[0] || "").points, draw: leben && !(sc(ids[0] || "").lives > 0) });
        shareCard = { kind: "multi", leben, rounds: room.settings.rounds, rows: stand.map(x => ({ name: nm(x.id), score: leben ? sc(x.id).lives : sc(x.id).points, place: x.place })) };
        bar = `<div class="actionbar">${room.host === me() ? '<button class="btn" id="again">Nochmal spielen</button>' : '<p class="muted center small-text">Der Host kann eine neue Runde starten.</p>'}${leaveBtn}</div>`;
      } else {
        const act = R.activeIds(room), readyIds = new Set(act.filter(id => room.players[id].ready));
        bar = `<div class="actionbar"><div class="readyrow">${act.map(id => `<span class="chipmini ${readyIds.has(id) ? "yes" : ""}">${readyIds.has(id) ? "✓" : "…"} ${esc(nm(id))}</span>`).join("")}</div>
          ${act.includes(me()) ? `<button class="btn" id="ready" ${ph.ready ? "disabled" : ""}>${ph.ready ? "Warte auf die anderen …" : "Bereit für die nächste Runde"}</button>
            <p class="muted center small-text">Die Frage erscheint, sobald alle bereit sind.</p>` : '<p class="muted center small-text">Du schaust zu.</p>'}${leaveBtn}</div>`;
      }
      return `${top}${header(list, r)}<h2 class="label sectionlabel" id="keep">Auflösung</h2>
        ${allEqual && rows.length > 1 ? '<p class="notice">Alle gleich weit weg: niemand verliert ein Leben.</p>' : ""}
        <ol class="results" aria-label="Antworten dieser Runde">${rows.map(item).join("")}</ol>
        <h2 class="label sectionlabel">Zum Vergleich</h2>
        <table class="sol"><caption class="sr-only">Einträge um den gesuchten Rang</caption>${sol.map(g => `<tr class="${g.hit ? "hit" : ""}"><td>${g.rank}.</td><td>${g.names.map(esc).join(", ")}</td><td>${g.value} ${unit}</td></tr>`).join("")}</table>
        <p class="muted small-text">${esc(list.period)} · Quelle: ${esc(list.source)}${list.license ? " · " + esc(list.license) : ""}</p>${bar}`;
    };
  }
  function bindReveal() {
    const rd = document.getElementById("ready");
    if (rd) rd.onclick = () => { rd.disabled = true; N.setReady(true).catch(() => { rd.disabled = false; }); };
    const sr = document.getElementById("share-res"); if (sr) sr.onclick = () => A.shareResult(shareTxt, shareCard);
    const ag = document.getElementById("again");
    if (ag) ag.onclick = () => {
      const patch = { state: "lobby", round: null, result: null, scores: null, tenable: null };
      for (const id of R.playerIds(room)) patch["players/" + id + "/ready"] = false;
      used.clear(); last = null; N.update(patch);
    };
    bindLeave();
  }

  /** Zustand für Tests und Fehlersuche (zeigt keine Spielinhalte, nur Rollen). */
  const state = () => room ? { code: N.code(), host: room.host, me: me(), state: room.state, round: room.round ? room.round.n : 0,
    beatAge: room.hostBeat ? N.now() - room.hostBeat : null, wake: !!wake, frozen } : null;
  /** Nur für Tests: lässt den Host "einfrieren" (kein Herzschlag, keine Steuerung), wie ein gesperrtes Handy. */
  const freeze = v => { frozen = !!v; };
  window.Online = { create, join, resume, state, freeze };
})();
