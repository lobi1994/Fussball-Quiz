/* Oberfläche: Ein Handy wird reihum weitergegeben, Eingaben bleiben verdeckt. */
(() => {
  const VERSION = "0.13.0";
  const BUILD = "__BUILD__";   // wird beim Veröffentlichen durch die Commit-Kennung ersetzt (siehe .github/workflows/pages.yml)
  const buildLabel = BUILD.startsWith("__") ? "lokal" : BUILD;
  const G = window.Game;
  const root = document.getElementById("app");
  const UNIT = { punkte: "Punkte", tore: "Tore", siege: "Siege", gegentore: "Gegentore", niederlagen: "Niederlagen",
                 remis: "Unentschieden", heimsiege: "Heimsiege", auswaertssiege: "Auswärtssiege", spiele: "Spiele",
                 karten: "Karten", teilnahmen: "Teilnahmen" };
  const COMPS = [["BL", "Bundesliga"], ["PL", "Premier League"], ["LL", "La Liga"], ["SA", "Serie A"],
                 ["L1", "Ligue 1"], ["CL", "Champions League"], ["EL", "Europa League"],
                 ["CONF", "Conference League"], ["NAT", "Nationalteams"], ["WM", "WM"], ["EM", "EM"]];
  const DIFFS = [[1, "1 · leicht"], [2, "2 · mittel"], [3, "3 · schwer"]];
  const ROUNDS = [5, 10, 15, 20];
  const LIMITS = [0, 15, 30, 60];

  const S = {
    index: [], names: null, cache: {}, disabled: new Set(),
    adjustOpen: false, onlineOpen: false, infoOpen: false,
    cfg: { players: ["", ""], diffs: [1, 2, 3], comps: COMPS.map(c => c[0]), mode: "leben", rounds: 10, limit: 0 },
    players: [], mode: "leben", rounds: 10, lives: {}, totals: {}, roundNo: 0, used: new Set(), round: null,
  };

  /** Logo: Podest mit Ball (flach, einfarbig in der Akzentfarbe). */
  const logoSvg = size => `<svg class="logo" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <rect x="8" y="34" width="14" height="22" rx="3"/><rect x="25" y="22" width="14" height="34" rx="3"/><rect x="42" y="40" width="14" height="16" rx="3"/>
    <circle cx="32" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="3"/><polygon points="32,7.8 35,10 33.9,13.5 30.1,13.5 29,10"/>
    <g class="logo-num"><text x="15" y="49" text-anchor="middle">2</text><text x="32" y="37" text-anchor="middle">1</text><text x="49" y="52" text-anchor="middle">3</text></g></svg>`;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const HEART = "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z";
  /** Leben als Herzen (SVG, gefüllt = übrig); Screenreader bekommen "n von 3 Leben". */
  const hearts = n => `<span class="hearts" role="img" aria-label="${n} von ${G.LIVES} Leben">${
    Array.from({ length: G.LIVES }, (_, i) => `<svg viewBox="0 0 24 24" class="${i < n ? "full" : "empty"}" aria-hidden="true" focusable="false"><path d="${HEART}"/></svg>`).join("")}</span>`;
  const TROPHY = size => `<svg class="trophy" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v4M8 21h8M10 18h4"/></svg>`;
  const say = msg => { const el = document.getElementById("live"); if (el) el.textContent = msg; };   // Ansage für Screenreader
  let vvCleanup = null;
  /** Rendert einen Bildschirm. Mit `keep` (Selektor) bleiben Scrollposition und Fokus beim Umschalten erhalten,
   *  sonst geht es nach oben und der Fokus auf die Überschrift (damit Screenreader den neuen Bildschirm ansagen). */
  const html = (h, keep) => {
    if (vvCleanup) { vvCleanup(); vvCleanup = null; }
    const y = window.scrollY;
    root.innerHTML = h;
    if (keep) {
      window.scrollTo(0, y);
      const el = root.querySelector(keep);
      if (el) el.focus({ preventScroll: true });
      return;
    }
    window.scrollTo(0, 0);
    const f = root.querySelector("[data-focus], h1, h2");
    if (f) { f.tabIndex = -1; f.focus({ preventScroll: true }); }
  };

  /** Hält die Eingabeansicht im sichtbaren Bereich über der Handy-Tastatur (visualViewport). */
  function fitToKeyboard() {
    const v = window.visualViewport;
    if (!v) return null;
    const st = document.documentElement.style;
    const set = () => { st.setProperty("--vvh", v.height + "px"); st.setProperty("--vvtop", v.offsetTop + "px"); };
    set(); v.addEventListener("resize", set); v.addEventListener("scroll", set);
    return () => {
      v.removeEventListener("resize", set); v.removeEventListener("scroll", set);
      st.removeProperty("--vvh"); st.removeProperty("--vvtop");
    };
  }
  /** Bestenliste (Punkte-Modus): liegt nur in diesem Browser (localStorage), je Gerät getrennt. */
  const board = {
    load() { try { const v = JSON.parse(localStorage.getItem("rq-board")); return Array.isArray(v) ? v : []; } catch (e) { return []; } },
    save(l) { try { localStorage.setItem("rq-board", JSON.stringify(l)); } catch (e) { /* Speicher voll oder gesperrt */ } },
  };
  /** Trägt ein Ergebnis ein. Rückgabe: Platz, bisheriger Bestwert dieses Namens und ob es ein neuer Rekord ist. */
  function record({ name, points, rounds, online, diffs, comps }) {
    const list = board.load(), prev = G.bestFor(list, name, rounds);
    const res = G.addScore(list, { name, points, rounds, online, date: Date.now(), diffs: diffs || [...S.cfg.diffs].sort(), comps: comps != null ? comps : S.cfg.comps.length });
    board.save(res.list);
    return { place: res.place, prev, isRecord: prev === null || points < prev };
  }

  /** Fragen, die der Betreiber nicht deaktiviert hat. */
  const active = () => S.index.filter(l => !S.disabled.has(l.id));

  async function loadList(id) {
    if (!S.cache[id]) S.cache[id] = await (await fetch(`data/${id}.json`)).json();
    return S.cache[id];
  }

  /** Zuletzt eingetragene Spielernamen (nur in diesem Browser gespeichert). */
  const savePlayers = () => { try { localStorage.setItem("rq-players", JSON.stringify(S.cfg.players)); } catch (e) { /* Speicher gesperrt */ } };
  function loadPlayers() {
    try {
      const v = JSON.parse(localStorage.getItem("rq-players"));
      if (Array.isArray(v) && v.length && v.length <= 8 && v.every(n => typeof n === "string")) S.cfg.players = v.map(n => n.slice(0, 20));
    } catch (e) { /* ignorieren */ }
  }
  const namedPlayers = () => S.cfg.players.map(p => p.trim()).filter(Boolean);
  const hasDup = nm => new Set(nm.map(n => n.toLowerCase())).size !== nm.length;

  /* ---------- Einstellungen ---------- */
  const startHint = (nm, dup, n) => dup ? "Namen müssen verschieden sein." : nm.length < 1 ? "Gib mindestens einen Spielernamen ein."
    : !n ? "Keine Rangliste passt zu deiner Auswahl." : "";

  function setup(keep) {
    const c = S.cfg;
    const solo = namedPlayers().length === 1;
    if (solo && c.mode === "leben" && !S.onlineOpen) c.mode = "punkte";   // Leben-Modus braucht Gegner
    const eligible = G.filterLists(active(), c.diffs, c.comps);
    const nm = namedPlayers(), dup = hasDup(nm);
    const adjSummary = `${eligible.length} Ranglisten · ${c.comps.length === COMPS.length ? "alle Wettbewerbe" : `${c.comps.length} von ${COMPS.length} Wettbewerben`} · ${c.diffs.length === DIFFS.length ? "alle Stufen" : c.diffs.length ? "Stufe " + [...c.diffs].sort().join(", ") : "keine Stufe"}`;
    const online = S.onlineOpen, tenable = c.mode === "tenable";
    const tooMany = tenable && !online && nm.length > 2;
    const info = { leben: `${G.LIVES} Leben. Wer am weitesten vom gesuchten Platz weg ist, verliert eins. Wer nichts nennt oder nicht in der Liste steht, verliert immer. Wer zuletzt übrig ist, gewinnt.`,
      punkte: "Der Abstand zum gesuchten Platz sind deine Punkte. Gezählt werden Wertstufen: Gleicher Wert wie der gesuchte Platz = 0, jeder andere Wert dazwischen zählt 1. Nicht in der Liste oder keine Antwort kostet die Länge der Liste + 1. Wer am Ende die wenigsten Punkte hat, gewinnt.",
      tenable: "Finde 10 richtige Antworten, meist die Top 10 einer Rangliste. Allein: 3 Minuten und 3 Leben. Zu zweit mit zwei Uhren: erst ein richtiger Name gibt den Zug weiter. Ist bei einem die Zeit oder das letzte Leben weg, gewinnt, wer mehr Namen hat. Best of 7." }[c.mode];
    const filtered = c.comps.length !== COMPS.length || c.diffs.length !== DIFFS.length || c.limit;
    html(`
      <header class="hero">
        ${logoSvg(60)}
        <h1 class="wordmark">Fußball-Quiz</h1>
      </header>

      <div class="topbar">
        <div class="seg" role="group" aria-label="Spielort">
          <button data-where="off" aria-pressed="${!online}">Offline</button>
          <button data-where="on" aria-pressed="${online}">Online</button>
        </div>
        <button class="iconbtn${filtered ? " set" : ""}" id="filter" aria-expanded="${S.adjustOpen}" aria-label="Filter: ${esc(adjSummary)}">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 5h16l-6 7v6l-4 2v-8z"/></svg></button>
      </div>

      <section class="panel" id="filterbox" aria-label="Filter" ${S.adjustOpen ? "" : "hidden"}>
        <p class="muted small-text" style="margin:0">${adjSummary}</p>
        <h3 class="label sub">Schwierigkeit</h3>
        <div class="chips">${DIFFS.map(([d, l]) => `<button class="chip" data-diff="${d}" aria-pressed="${c.diffs.includes(d)}">${l}</button>`).join("")}</div>
        <div class="sectionhead"><h3 class="label sub">Wettbewerbe</h3>
          <div class="row"><button class="small" data-all="1">Alle</button><button class="small" data-all="0">Keine</button></div></div>
        <div class="chips">${COMPS.map(([k, l]) => `<button class="chip" data-comp="${k}" aria-pressed="${c.comps.includes(k)}">${l}</button>`).join("")}</div>
        <h3 class="label sub">Zeitlimit pro Runde <span class="soon">nur online</span></h3>
        <div class="chips">${LIMITS.map(l => `<button class="chip" data-limit="${l}" aria-pressed="${c.limit === l}">${l ? l + "&nbsp;s" : "Ohne"}</button>`).join("")}</div>
        <p class="muted small-text">Auch ohne Limit: Haben alle bis auf einen geantwortet, hat der Letzte 30 Sekunden. Für Tenable gelten feste 3 Minuten.</p>
      </section>

      <div class="modehead"><h2 class="label" id="h-mode">Modus</h2>
        <button class="infobtn" id="info" aria-expanded="${!!S.infoOpen}" aria-controls="infobox" aria-label="Erklärung zum Modus">i</button></div>
      <p class="notice" id="infobox" ${S.infoOpen ? "" : "hidden"}>${info}</p>
      <div class="tiles" role="group" aria-labelledby="h-mode">
        ${[["leben", "Leben", HEART], ["punkte", "Punkte", "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"],
           ["tenable", "Tenable", "M5 6h2M5 12h2M5 18h2M11 6h8M11 12h8M11 18h8"]].map(([k, l, d]) => `
          <button class="tile" data-mode="${k}" aria-pressed="${c.mode === k}" ${k === "leben" && solo && !online ? "disabled" : ""}>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}"/></svg>${l}</button>`).join("")}
      </div>
      ${c.mode === "punkte" ? `<h3 class="label sub">Runden</h3><div class="seg" role="group" aria-label="Runden">${ROUNDS.map(n => `<button data-rounds="${n}" aria-pressed="${c.rounds === n}">${n}</button>`).join("")}</div>` : ""}

      ${online ? `
      <section class="panel" aria-labelledby="h-online">
        <h2 class="label" id="h-online">Dein Name</h2>
        <input id="on-name" type="text" maxlength="20" value="${esc(savedName() || namedPlayers()[0] || "")}" aria-label="Dein Name" placeholder="z. B. Anna …" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" data-lpignore="true" data-form-type="other">
        <h3 class="label sub">Raum beitreten</h3>
        <div class="row two" style="margin-top:0">
          <input id="on-code" type="text" placeholder="Raumcode" aria-label="Raumcode" maxlength="4" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" data-lpignore="true" data-form-type="other">
          <button class="btn ghost" id="on-join">Beitreten</button>
        </div>
        ${tenable ? '<p class="muted small-text" style="margin-bottom:0">Tenable online geht zu zweit.</p>' : ""}
      </section>` : `
      <section class="panel" aria-labelledby="h-players">
        <h2 class="label" id="h-players">Spieler</h2>
        <div id="players">${c.players.map((p, i) => `
          <div class="row" style="margin-bottom:8px">
            <input type="text" data-i="${i}" value="${esc(p)}" placeholder="Spieler ${i + 1}" aria-label="Spieler ${i + 1}" maxlength="20"
                   autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" data-lpignore="true" data-form-type="other">
            ${c.players.length > 1 ? `<button class="small" data-del="${i}" aria-label="Spieler ${i + 1} entfernen">✕</button>` : ""}
          </div>`).join("")}
        </div>
        ${c.players.length < 8 ? `<button class="textbtn" id="add">+ Spieler hinzufügen</button>` : ""}
        <p class="muted small-text" id="solo-hint">${solo ? "Ein Spieler = Einzelspiel." : ""}</p>
      </section>`}

      <div class="row two pair">
        <button class="btn ghost" id="open-board">Bestenliste</button>
        <button class="btn ghost" id="open-share">App teilen</button>
      </div>

      <div class="actionbar">
        ${online ? `<p class="warn" id="on-warn" role="alert"></p><button class="btn" id="on-create">Raum erstellen</button>`
          : `<p class="warn" id="warn" role="alert">${tooMany ? "Tenable geht nur allein oder zu zweit." : startHint(nm, dup, eligible.length)}</p>
        <button class="btn" id="start" ${nm.length < 1 || dup || !eligible.length || tooMany ? "disabled" : ""}>Spiel starten</button>`}
      </div>
      ${sourcesBlock()}
      ${privacyBlock()}
      <p class="muted small-text center versionline">Version ${VERSION} · Build ${esc(buildLabel)}</p>`, keep);
    root.querySelector("#filter").onclick = () => { S.adjustOpen = !S.adjustOpen; setup("#filter"); };
    root.querySelector("#info").onclick = () => { S.infoOpen = !S.infoOpen; setup("#info"); };
    root.querySelectorAll("[data-where]").forEach(b => b.onclick = () => { S.onlineOpen = b.dataset.where === "on"; setup(`[data-where="${b.dataset.where}"]`); });
    root.querySelectorAll("[data-limit]").forEach(b => b.onclick = () => { c.limit = +b.dataset.limit; setup(`[data-limit="${b.dataset.limit}"]`); });
    if (online) bindOnline();
    root.querySelector("#open-board").onclick = () => boardScreen();
    root.querySelector("#open-share").onclick = shareScreen;

    root.querySelectorAll("input[data-i]").forEach(inp => inp.addEventListener("input", () => {
      const wasSolo = namedPlayers().length === 1;
      c.players[+inp.dataset.i] = inp.value;
      savePlayers();
      const n2 = namedPlayers(), d = hasDup(n2);
      if ((n2.length === 1) !== wasSolo) { const pos = inp.selectionStart, i = inp.dataset.i; setup(`input[data-i="${i}"]`);
        const again = root.querySelector(`input[data-i="${i}"]`); again.focus(); again.setSelectionRange(pos, pos); return; }
      const many = c.mode === "tenable" && n2.length > 2;
      root.querySelector("#start").disabled = n2.length < 1 || d || !eligible.length || many;
      root.querySelector("#warn").textContent = many ? "Tenable geht nur allein oder zu zweit." : startHint(n2, d, eligible.length);
    }));
    root.querySelectorAll("[data-del]").forEach(b => b.onclick = () => { c.players.splice(+b.dataset.del, 1); savePlayers(); setup("#add"); });
    const add = root.querySelector("#add"); if (add) add.onclick = () => { c.players.push(""); setup(`input[data-i="${c.players.length - 1}"]`); };
    const toggle = (arr, v) => { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); };
    root.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { c.mode = b.dataset.mode; setup(`[data-mode="${b.dataset.mode}"]`); });
    root.querySelectorAll("[data-rounds]").forEach(b => b.onclick = () => { c.rounds = +b.dataset.rounds; setup(`[data-rounds="${b.dataset.rounds}"]`); });
    root.querySelectorAll("[data-diff]").forEach(b => b.onclick = () => { toggle(c.diffs, +b.dataset.diff); setup(`[data-diff="${b.dataset.diff}"]`); });
    root.querySelectorAll("[data-comp]").forEach(b => b.onclick = () => { toggle(c.comps, b.dataset.comp); setup(`[data-comp="${b.dataset.comp}"]`); });
    root.querySelectorAll("[data-all]").forEach(b => b.onclick = () => {
      c.comps = b.dataset.all === "1" ? COMPS.map(x => x[0]) : []; setup(`[data-all="${b.dataset.all}"]`); });
    const st = root.querySelector("#start"); if (st) st.onclick = startGame;   // online gibt es stattdessen "Raum erstellen"
  }

  /** Quellen und Lizenzen aller Ranglisten (Namensnennung für CC-BY-SA/ODbL-Daten). */
  function sourcesBlock() {
    const seen = new Map();
    for (const l of S.index) if (!seen.has(l.source)) seen.set(l.source, l);
    const items = [...seen.values()].map(l => {
      const lic = l.license ? ` · Lizenz: ${esc(l.license)}` : "";
      const name = l.sourceUrl ? `<a href="${esc(l.sourceUrl)}" target="_blank" rel="noopener">${esc(l.source)}</a>` : esc(l.source);
      return `<li>${name}${lic}</li>`;
    }).join("");
    return `<details class="sources"><summary class="muted">Quellen und Lizenzen</summary>
      <p class="muted small-text">Die Ranglisten wurden aus den folgenden Quellen zusammengestellt und ausgewertet.
      Wikipedia-Inhalte und die WM-Datenbank stehen unter CC BY-SA 4.0
      (<a href="https://creativecommons.org/licenses/by-sa/4.0/legalcode" target="_blank" rel="noopener">Lizenztext</a>);
      die Auswertungen hier sind entsprechend ebenfalls unter CC BY-SA 4.0 nutzbar. Änderungen: Werte wurden
      gekürzt, zusammengeführt und neu gerankt.</p>
      <ul class="small-text muted">${items}<li>QR-Codes: qrcode-generator von Kazuhiko Arase · Lizenz: MIT</li></ul></details>`;
  }

  /** Merkt sich den Raum für den Wiedereintritt: auf echten Geräten dauerhaft (12 Stunden gültig), auf localhost pro Tab. */
  const roomStore = ["localhost", "127.0.0.1"].includes(location.hostname) ? sessionStorage : localStorage;
  const savedRoom = () => {
    try { const v = JSON.parse(roomStore.getItem("rq-room")); return v && v.code && Date.now() - (v.at || 0) < 12 * 3600e3 ? v : null; } catch (e) { return null; }
  };
  const savedName = () => localStorage.getItem("rq-name") || "";

  /** Lädt Firebase-Anschluss und Online-Bildschirme erst, wenn sie gebraucht werden. */
  let onlineP = null;
  function loadOnline() {
    if (!onlineP) {
      const load = src => new Promise((ok, err) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => err(new Error(src)); document.head.appendChild(sc); });
      onlineP = ["firebase-config.js", "room.js", "net.js", "online.js"].reduce((p, f) => p.then(() => load(f)), Promise.resolve()).then(() => window.Online)
        .catch(e => { onlineP = null; throw e; });
    }
    return onlineP;
  }

  function bindOnline() {
    const warn = root.querySelector("#on-warn"), nameEl = root.querySelector("#on-name"), codeEl = root.querySelector("#on-code");
    const msgs = { bad_name: "Gib einen Namen ein (höchstens 20 Zeichen).", bad_code: "Der Raumcode hat 4 Buchstaben.", not_found: "Diesen Raum gibt es nicht.",
      started: "Das Spiel in diesem Raum läuft schon.", full: "Der Raum ist voll (8 Spieler).", full2: "Der Raum spielt Tenable und ist schon voll (2 Spieler).", name_taken: "Dieser Name ist im Raum schon vergeben.",
      create_failed: "Raum konnte nicht angelegt werden. Sind die Firebase-Regeln veröffentlicht?" };
    const go = async (kind) => {
      const name = nameEl.value.trim();
      warn.textContent = "";
      if (!R_validName(name)) { warn.textContent = msgs.bad_name; nameEl.focus(); return; }
      localStorage.setItem("rq-name", name);
      const btns = root.querySelectorAll("#on-create, #on-join"); btns.forEach(b => { b.disabled = true; });
      warn.textContent = "Verbinde …";
      try {
        const O = await loadOnline();
        const res = kind === "create" ? await O.create(name, { mode: S.cfg.mode, rounds: S.cfg.rounds, limit: S.cfg.limit, diffs: S.cfg.diffs, comps: S.cfg.comps })
                                      : await O.join(codeEl.value, name);
        if (res && !res.ok) { warn.textContent = (msgs[res.error] || "Das hat nicht geklappt.") + (res.detail ? " (" + res.detail + ")" : ""); btns.forEach(b => { b.disabled = false; }); }
      } catch (e) {
        warn.textContent = "Keine Verbindung zum Server. Bitte später noch einmal versuchen." + (e && e.message ? " (" + e.message + ")" : "");
        btns.forEach(b => { b.disabled = false; });
      }
    };
    root.querySelector("#on-create").onclick = () => go("create");
    root.querySelector("#on-join").onclick = () => go("join");
    codeEl.addEventListener("input", () => { codeEl.value = codeEl.value.toUpperCase().replace(/[^A-Z]/g, ""); });
    codeEl.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go("join"); } });
    nameEl.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); (codeEl.value.length === 4 ? go("join") : codeEl.focus()); } });
  }
  const R_validName = n => typeof n === "string" && n.length >= 1 && n.length <= 20;

  /* ---------- Bestenliste ---------- */
  function boardScreen(rounds) {
    S.boardRounds = ROUNDS.includes(rounds) ? rounds : (S.boardRounds || 10);
    const r = S.boardRounds, list = G.topScores(board.load(), r, 10);
    const fmt = ts => new Date(ts).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
    const diffText = e => e.diffs && e.diffs.length && e.diffs.length < DIFFS.length ? "Stufe " + e.diffs.join(", ") : "alle Stufen";
    html(`<header class="hero"><h1 class="wordmark" data-focus>Bestenliste</h1>
        <p class="tagline">Punkte-Modus · weniger ist besser · nur auf diesem Gerät</p></header>
      <div class="seg" role="group" aria-label="Rundenzahl">${ROUNDS.map(n => `<button data-br="${n}" aria-pressed="${n === r}">${n} Runden</button>`).join("")}</div>
      ${list.length ? `<ol class="results board" aria-label="Beste Ergebnisse bei ${r} Runden">${list.map((e, i) => `
        <li class="result${i === 0 ? " best" : ""}" style="--i:${i}"><span class="place">${i + 1}</span>
          <div class="who2"><div class="nm">${esc(e.name)}</div><div class="meta">${fmt(e.date)} · ${diffText(e)} · ${e.online ? "Online" : "Ein Handy"}</div></div>
          <div class="dist"><span class="num">${e.points}</span><span class="cap">Punkte</span></div></li>`).join("")}</ol>`
        : `<p class="notice" style="margin-top:14px">Noch keine Ergebnisse bei ${r} Runden. Spiele im Punkte-Modus, dann erscheinen sie hier.</p>`}
      <p class="muted small-text">Die Liste gehört zu diesem Gerät und diesem Browser. Der Name ist der, den du beim Spielstart eingibst.</p>
      <div class="actionbar"><button class="btn" id="board-back">Zurück</button>
        ${board.load().length ? '<button class="btn ghost" id="board-clear">Bestenliste löschen</button>' : ""}</div>`);
    root.querySelectorAll("[data-br]").forEach(b => b.onclick = () => boardScreen(+b.dataset.br));
    root.querySelector("#board-back").onclick = () => setup();
    const cl = root.querySelector("#board-clear");
    if (cl) cl.onclick = () => { if (confirm("Alle gespeicherten Ergebnisse auf diesem Gerät löschen?")) { board.save([]); boardScreen(r); } };
  }

  /* ---------- App teilen, QR-Code ---------- */
  const appUrl = () => location.origin + location.pathname;
  let qrP = null;
  const loadQr = () => qrP || (qrP = new Promise((ok, err) => {
    const sc = document.createElement("script"); sc.src = "vendor/qrcode.js"; sc.onload = ok;
    sc.onerror = () => { qrP = null; err(new Error("qrcode")); }; document.head.appendChild(sc);
  }));
  /** Zeichnet einen QR-Code (SVG) in ein Element. */
  async function qrInto(el, text) {
    await loadQr();
    const q = window.qrcode(0, "M"); q.addData(text); q.make();
    el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    el.setAttribute("role", "img"); el.setAttribute("aria-label", "QR-Code zum Scannen für " + text);
  }
  async function shareLink(url, text) {
    if (navigator.share) { try { await navigator.share({ title: "Fußball-Quiz", text, url }); return "shared"; } catch (e) { if (e && e.name === "AbortError") return "aborted"; } }
    try { await navigator.clipboard.writeText(text ? text + " " + url : url); return "copied"; } catch (e) { return "failed"; }
  }
  /** Ergebnis-Knopf am Spielende: teilt den Text samt App-Link und meldet das Ergebnis in #share-res-msg. */
  async function shareResult(text, card) {
    const m = document.getElementById("share-res-msg"), say = t => { if (m) m.textContent = t; };
    try {   // erst mit Bild, wo das Gerät Dateien teilen kann
      const blob = card && window.Card ? await window.Card.render(card) : null;
      if (blob && navigator.canShare) {
        const file = new File([blob], "fussball-quiz.png", { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], text: text + " " + appUrl() }); return; }
          catch (e) { if (e && e.name === "AbortError") return; }
        }
      }
    } catch (e) { /* ohne Bild weiter */ }
    const r = await shareLink(appUrl(), text);
    say(r === "copied" ? "Text und Link kopiert." : r === "failed" ? "Teilen nicht möglich." : "");
  }
  function shareScreen() {
    const url = appUrl();
    html(`<header class="hero"><h1 class="wordmark" data-focus>App teilen</h1><p class="tagline">Scannen oder Link schicken</p></header>
      <section class="panel center"><div class="qrbox" id="qr"><span class="muted small-text">QR-Code wird erstellt …</span></div>
        <p class="muted small-text" style="overflow-wrap:anywhere">${esc(url)}</p>
        <button class="btn" id="do-share">Link teilen</button><button class="btn ghost" id="do-copy">Link kopieren</button>
        <p class="muted small-text" id="share-msg" role="status"></p></section>
      <div class="actionbar"><button class="btn ghost" id="share-back">Zurück</button></div>`);
    const msg = t => { const e = root.querySelector("#share-msg"); if (e) e.textContent = t; };
    qrInto(root.querySelector("#qr"), url).catch(() => { root.querySelector("#qr").textContent = "QR-Code konnte nicht erstellt werden."; });
    root.querySelector("#do-share").onclick = async () => { const r = await shareLink(url, "Fußball-Quiz: Wer liegt am nächsten am gesuchten Platz?"); msg(r === "copied" ? "Link kopiert." : r === "failed" ? "Teilen nicht möglich: " + url : ""); };
    root.querySelector("#do-copy").onclick = async () => { try { await navigator.clipboard.writeText(url); msg("Link kopiert."); } catch (e) { msg(url); } };
    root.querySelector("#share-back").onclick = () => setup();
  }

  /** Kurzer Datenschutzhinweis (Stand 02.12.2026). */
  function privacyBlock() {
    return `<details class="sources"><summary class="muted">Datenschutz</summary>
      <div class="small-text muted">
        <p><strong>Ein-Handy-Modus:</strong> Die App läuft in deinem Browser. Eingaben und Spielstand verlassen dein Gerät nicht.
        Auf dem Gerät gespeichert werden nur die zuletzt eingetragenen Spielernamen, deine Bestenliste (Name, Punkte, Datum, Rundenzahl) und, falls du sie nutzt, ausgeschaltete Fragen. Das lässt sich in den Browser-Einstellungen löschen, die Bestenliste auch in der App.
        Es gibt keine Konten, keine Werbung und kein Tracking.</p>
        <p><strong>Hosting:</strong> Die Seite liegt bei GitHub Pages. Beim Aufruf verarbeitet GitHub technisch notwendig deine
        IP-Adresse (siehe Datenschutzerklärung von GitHub).</p>
        <p><strong>Online-Modus:</strong> Dafür wird Firebase von Google genutzt. Gespeichert werden dein
        gewählter Anzeigename, eine zufällige anonyme Nutzer-ID und die Spielzüge im Raum; Google verarbeitet dabei deine
        IP-Adresse. Räume werden nach dem Spiel gelöscht, spätestens nach 24 Stunden.</p>
        <p>Privates, nicht kommerzielles Hobbyprojekt. Kontakt: GitHub-Profil <em>lobi1994</em>.</p>
      </div></details>`;
  }

  function startGame() {
    if (S.cfg.mode === "tenable") return window.TenableUI.start(namedPlayers());
    S.players = namedPlayers().map((name, i) => ({ id: "p" + (i + 1), name }));
    S.mode = S.players.length === 1 ? "punkte" : S.cfg.mode;
    S.rounds = S.cfg.rounds;
    S.lives = Object.fromEntries(S.players.map(p => [p.id, G.LIVES]));
    S.totals = Object.fromEntries(S.players.map(p => [p.id, 0]));
    S.roundNo = 0;
    S.used = new Set();
    S.round = null;
    newRound();
  }

  /* ---------- Runde ---------- */
  async function newRound() {
    const pool = G.filterLists(active(), S.cfg.diffs, S.cfg.comps);
    const prev = S.round;
    const meta = G.pickList(pool, S.used, prev && prev.meta);
    const list = await loadList(meta.id);
    S.roundNo++;
    S.round = { meta, list, target: G.drawRank(list, null, prev && prev.target), order: S.mode === "leben" ? G.alive(S.lives) : S.players.map(p => p.id),
                pos: 0, guesses: {}, taken: new Set() };
    handover();
  }

  const nameOf = id => S.players.find(p => p.id === id).name;

  /** Klar strukturierte Frage: Gegenstand, Frage, Aufgabe, gesuchter Platz, Hinweise. */
  function header(quit = true) {
    const r = S.round, m = r.list;
    const prog = S.mode === "punkte" ? `Runde ${S.roundNo} von ${S.rounds}` : `Runde ${S.roundNo}`;
    return `<div class="card">
      <div class="row" style="justify-content:space-between">
        <span class="badge">${esc(m.subject.toUpperCase())}</span>
        <span class="head-actions"><span class="muted">${prog}</span>${quit ? `<button class="small quit" data-quit>Beenden</button>` : ""}</span>
      </div>
      <div class="cat">${esc(m.question)}</div>
      <div class="muted">${esc(m.ask)}</div>
      <div class="target">Gesucht: <span class="big">Platz ${r.target}</span></div>
      <details><summary class="muted">Hinweise zur Wertung</summary><p class="muted small-text">${esc(m.note)}</p></details>
    </div>`;
  }

  /** Platzsparender Kopf für die Eingabe: Etikett, gesuchter Platz und die Frage in kleiner Schrift. */
  function compactHeader() {
    const m = S.round.list;
    return `<div class="card compact">
      <div class="row" style="justify-content:space-between">
        <span class="badge">${esc(m.subject.toUpperCase())}</span>
        <span>Gesucht: <strong class="accent">Platz ${S.round.target}</strong></span>
      </div>
      <div class="qtext">${esc(m.question)}</div>
    </div>`;
  }

  const status = id => S.mode === "leben"
    ? hearts(S.lives[id])
    : `<span class="muted">${S.totals[id]} Punkte bisher</span>`;

  /** "Beenden": zurück zu den Einstellungen, mit Rückfrage, weil der Spielstand verloren geht. */
  function bindQuit() {
    root.querySelectorAll("[data-quit]").forEach(b => b.onclick = () => {
      if (confirm("Spiel wirklich beenden? Der Spielstand geht verloren.")) setup();
    });
  }

  function handover() {
    const r = S.round, id = r.order[r.pos];
    html(`${header()}
      <div class="card center" data-focus>
        <p class="muted">${S.players.length === 1 ? "Du bist dran" : "Handy übergeben an"}</p>
        <div class="big" style="font-size:2.2rem">${esc(nameOf(id))}</div>
        <p>${status(id)}</p>
      </div>
      <button class="btn" id="go">Ich bin bereit</button>
      ${S.players.length > 1 ? `<p class="muted center">Die anderen schauen weg.</p>` : ""}`);
    root.querySelector("#go").onclick = () => input(id);
    bindQuit();
  }

  function input(id) {
    const r = S.round, type = r.list.type;
    let chosen = null;
    html(`<div class="inputscreen">
      ${compactHeader()}
      <label class="who" for="q">${esc(nameOf(id))}: ${esc(r.list.ask)}</label>
      <!-- type=search + neutrale Beschriftung: Safari bietet dort kein "Kontakt ausfüllen" und keine Namensvorschläge an -->
      <input type="search" id="q" name="rq-suche" placeholder="Tippen zum Suchen …" aria-controls="sugg"
             autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
             enterkeyhint="done" inputmode="text" data-lpignore="true" data-form-type="other">
      <button class="btn" id="ok" disabled>Bestätigen</button>
      <p class="warn" id="warn" role="alert"></p>
      <ul class="sugg" id="sugg" aria-label="Vorschläge"></ul>
    </div>`);
    vvCleanup = fitToKeyboard();
    const q = root.querySelector("#q"), sugg = root.querySelector("#sugg"),
          ok = root.querySelector("#ok"), warn = root.querySelector("#warn");
    q.focus();
    let hits = [];
    const draw = announce => {
      if (!chosen) hits = G.search(S.names[type], type, q.value, 8);   // nach einer Auswahl bleibt die Trefferliste stehen
      if (announce) say(!q.value.trim() ? "" : hits.length ? `${hits.length} Vorschläge` : "Keine Vorschläge");
      sugg.innerHTML = hits.map(n => `<li><button data-n="${esc(n)}" aria-pressed="${n === chosen}">${esc(n)}</button></li>`).join("");
      sugg.querySelectorAll("button").forEach(b => b.onclick = () => {
        chosen = b.dataset.n; q.value = chosen;                 // Auswahl springt ins Eingabefeld
        warn.textContent = ""; ok.disabled = false; draw(); q.focus();
      });
    };
    q.addEventListener("input", e => {
      if (chosen) {   // nach einer Auswahl ersetzt die nächste Eingabe den ganzen Namen (Löschen leert das Feld)
        q.value = e.inputType && e.inputType.startsWith("insert") && e.data ? e.data : "";
      }
      chosen = null; ok.disabled = true; warn.textContent = ""; draw(true);
    });
    // Eingabetaste: ersten Vorschlag nehmen (falls noch keiner gewählt) und bestätigen, spart den Tipp auf "Bestätigen"
    q.addEventListener("keydown", e => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (!chosen && hits.length) { chosen = hits[0]; q.value = chosen; ok.disabled = false; draw(); }
      if (chosen) ok.click();
    });
    ok.onclick = () => {
      if (!chosen) return;
      if (r.taken.has(chosen)) {
        warn.textContent = `„${chosen}“ wurde schon genannt. Nimm einen anderen.`;
        chosen = null; ok.disabled = true; draw(); return;
      }
      r.taken.add(chosen); r.guesses[id] = chosen; r.pos++;
      r.pos < r.order.length ? handover() : reveal();
    };
  }

  /* ---------- Auflösung ---------- */
  function reveal() {
    const r = S.round;
    const res = G.resolveRound(r.list, r.target, r.guesses);
    const unit = UNIT[r.meta.unit] || "";
    const sol = G.solutionGroups(r.list, r.target, 2, Infinity);   // alle Namen eines Rangs anzeigen (fester Knopf unten genügt)
    let over, note = "";
    if (S.mode === "leben") {
      S.lives = G.applyLosses(S.lives, res.losers);
      over = G.alive(S.lives).length <= 1;
      if (res.allEqual && S.players.length > 1) note = "Alle gleich weit weg: niemand verliert ein Leben.";
    } else {
      S.totals = G.addPoints(S.totals, res.rows);
      over = S.roundNo >= S.rounds;
    }
    const bestDist = res.rows[0].dist;
    const unitLabel = S.mode === "leben" ? "Abstand" : "Punkte";
    const item = (x, i) => {
      const leben = S.mode === "leben";
      const isBest = res.rows.length > 1 && !res.allEqual && x.dist === bestDist;
      const lost = leben && x.loses;   // Leben gibt es nur im Leben-Modus
      return `<li class="result${lost ? " lose" : ""}${isBest ? " best" : ""}" style="--i:${i}">
        <div class="who2">
          <div class="nm">${esc(nameOf(x.id))}${isBest ? ` <span class="tagbest">Am nächsten</span>` : ""}</div>
          <div class="ans">${esc(x.name || "–")}</div>
          <div class="meta">${x.listed ? `Platz ${x.rank} · ${x.value} ${unit}` : `nicht in der Liste, zählt als schlechter als alle Plätze`}</div>
          <div class="status">${leben ? hearts(S.lives[x.id]) : `<span class="muted">gesamt ${S.totals[x.id]}</span>`}${lost ? ` <span class="pill">−1 Leben</span>` : ""}</div>
        </div>
        <div class="dist"><span class="num">${leben ? x.dist : "+" + x.points}</span><span class="cap">${unitLabel}</span></div>
      </li>`;
    };
    const fin = over ? finale() : null;
    html(`${fin ? fin.top : ""}${header(!over)}
      <h2 class="label sectionlabel">Auflösung</h2>
      ${note ? `<p class="notice">${note}</p>` : ""}
      <ol class="results" aria-label="Antworten dieser Runde">${res.rows.map(item).join("")}</ol>
      <h2 class="label sectionlabel">Zum Vergleich</h2>
      <table class="sol"><caption class="sr-only">Einträge um den gesuchten Rang</caption>${sol.map(g => `<tr class="${g.hit ? "hit" : ""}"><td>${g.rank}.</td>
        <td>${g.names.map(esc).join(", ")}${g.more ? ` <span class="muted">und ${g.more} weitere</span>` : ""}</td>
        <td>${g.value} ${unit}</td></tr>`).join("")}</table>
      <p class="muted small-text">${esc(r.meta.period)} · Quelle: ${esc(r.list.source)}${r.list.license ? " · " + esc(r.list.license) : ""}</p>
      ${fin ? fin.bar : `<div class="actionbar"><button class="btn" id="next">Nächste Runde</button></div>`}`);
    const nx = root.querySelector("#next"); if (nx) nx.onclick = newRound;
    const sr = root.querySelector("#share-res"); if (sr && fin) sr.onclick = () => shareResult(fin.text, fin.card);
    const again = root.querySelector("#again"); if (again) again.onclick = startGame;
    const menu = root.querySelector("#menu"); if (menu) menu.onclick = () => setup();
    const ob = root.querySelector("#open-board"); if (ob) ob.onclick = () => boardScreen(S.rounds);
    bindQuit();
  }

  /** Spielende: Pokal, Sieger und Platzierung. */
  function finale() {
    const solo = S.players.length === 1;
    let title, sub = "", ids, val, label, rec0 = null;
    if (S.mode === "leben") {
      const out = G.alive(S.lives);
      ids = Object.keys(S.lives).sort((a, b) => S.lives[b] - S.lives[a]);
      title = out.length ? nameOf(out[0]) : "Unentschieden";
      sub = out.length ? "gewinnt das Spiel" : "Alle sind ausgeschieden";
      val = id => S.lives[id]; label = id => hearts(S.lives[id]);
    } else {
      ids = Object.keys(S.totals).sort((a, b) => S.totals[a] - S.totals[b]);
      val = id => -S.totals[id]; label = id => `<span class="num">${S.totals[id]}</span><span class="cap">Punkte</span>`;
      const rec = {};
      for (const id of Object.keys(S.totals)) rec[id] = record({ name: nameOf(id), points: S.totals[id], rounds: S.rounds, online: false });
      if (solo) {
        const r = rec0 = rec[ids[0]];
        title = `${S.totals[ids[0]]} Punkte`;
        sub = r.isRecord ? "Neuer Rekord!" : `Dein Rekord (${S.rounds} Runden): ${r.prev} · Platz ${r.place} der Bestenliste`;
      } else {
        const win = G.winnersByPoints(S.totals);
        title = win.map(nameOf).join(" & ");
        sub = `${win.length > 1 ? "gewinnen" : "gewinnt"} mit ${S.totals[win[0]]} Punkten`;
      }
    }
    let place = 0, prev = null;
    const rows = ids.map((id, i) => { if (val(id) !== prev) { place = i + 1; prev = val(id); } return { id, place }; });
    const top = `<section class="finale" aria-labelledby="winner">
        <div class="trophybox">${TROPHY(44)}</div>
        <div class="label">Spiel vorbei</div>
        <h2 class="winner" id="winner" data-focus>${esc(title)}</h2>
        <p class="muted">${esc(sub)}</p>
        <button class="btn ghost" id="share-res">Ergebnis teilen</button>
        <p class="muted small-text" id="share-res-msg" role="status"></p>
      </section>
      ${solo ? "" : `<ol class="results standing" aria-label="Platzierung">${rows.map((x, i) => `
        <li class="result${x.place === 1 ? " best" : ""}" style="--i:${i}"><span class="place">${x.place}</span>
          <div class="who2"><div class="nm">${esc(nameOf(x.id))}</div></div><div class="dist">${label(x.id)}</div></li>`).join("")}</ol>`}
      <h2 class="label sectionlabel">Letzte Runde</h2>`;
    const bar = `<div class="actionbar">
        ${S.mode === "punkte" ? '<button class="textbtn" id="open-board">Bestenliste ansehen</button>' : ""}
        <button class="btn" id="again">Nochmal (gleiche Einstellungen)</button>
        <button class="btn ghost" id="menu">Einstellungen</button>
      </div>`;
    const text = G.resultText(S.mode === "leben"
      ? { mode: "leben", rounds: S.rounds, names: G.alive(S.lives).length ? [nameOf(ids[0])] : [], draw: !G.alive(S.lives).length }
      : { mode: "punkte", rounds: S.rounds, solo, names: G.winnersByPoints(S.totals).map(nameOf), points: S.totals[ids[0]] });
    const win = G.winnersByPoints(S.totals);
    const card = solo
      ? { kind: "solo", points: S.totals[ids[0]], rounds: S.rounds, record: !!(rec0 && rec0.isRecord) }
      : { kind: "multi", leben: S.mode === "leben", rounds: S.rounds, rows: rows.map(x => ({ name: nameOf(x.id), score: S.mode === "leben" ? S.lives[x.id] : S.totals[x.id], place: x.place })) };
    return { top, bar, text, card };
  }

  /* ---------- Start ---------- */
  window.App = { appUrl: () => appUrl(), shareResult, roomStore, savedRoom, qrInto, shareLink, record, root, html, esc, hearts, TROPHY, logoSvg, UNIT, S, G, active, loadList, fit: () => { vvCleanup = fitToKeyboard(); }, setup: () => setup(), say, savedName, DIFFS, COMPS };

  async function init() {
    const vp = new URLSearchParams(location.search).get("vorschau");
    if (vp !== null) {                              // Layout-Vorschau der Online-Bildschirme (nur Beispieldaten)
      const sc = document.createElement("script");
      sc.src = "preview.js";
      sc.onload = () => window.Vorschau(root, vp);
      sc.onerror = () => html(`<p class="warn">Vorschau konnte nicht geladen werden.</p>`);
      document.head.appendChild(sc);
      return;
    }
    try {
      [S.index, S.names] = await Promise.all(["index", "names"].map(f => fetch(`data/${f}.json`).then(r => r.json())));
      // Deaktivierte Fragen: lokale Auswahl (aus fragen.html) hat Vorrang vor der veröffentlichten disabled.json
      const server = await fetch("disabled.json", { cache: "no-store" }).then(r => r.ok ? r.json() : []).catch(() => []);
      let local = null;
      try { local = JSON.parse(localStorage.getItem("rq-disabled")); } catch (e) { /* ignorieren */ }
      S.disabled = new Set(Array.isArray(local) ? local : server);
      loadPlayers();
      setup();
      const q = new URLSearchParams(location.search);
      const invite = (q.get("raum") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
      if (invite.length === 4) {                              // Einladungslink: Online-Bereich öffnen, Code eintragen
        S.onlineOpen = true; setup();
        root.querySelector("#on-code").value = invite; root.querySelector(savedName() ? "#on-join" : "#on-name").focus();
      } else if (savedRoom()) {                                  // App neu geöffnet mitten im Online-Spiel: wieder eintreten
        loadOnline().then(O => O.resume()).catch(() => {});
      }
    } catch (e) {
      html(`<h1>Fußball-Quiz</h1><p class="warn">Daten konnten nicht geladen werden. Bitte Seite neu laden.</p>`);
    }
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }
  init();
})();
