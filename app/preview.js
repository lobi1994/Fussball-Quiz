/* Layout-Vorschau der Online-Bildschirme (noch ohne Funktion, nur Beispieldaten).
 * Aufruf: ?vorschau=lobby | gast | countdown | eingabe | warten | aufloesung | ende */
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const SCREENS = [
    ["lobby", "Lobby (Host)"], ["gast", "Lobby (Gast)"], ["countdown", "Countdown"], ["eingabe", "Eingabe"],
    ["warten", "Warten"], ["aufloesung", "Auflösung"], ["ende", "Ende"],
  ];
  const P = [
    { n: "Anna", host: true, on: true, ready: true, lives: 3 },
    { n: "Ben", on: true, ready: true, lives: 2 },
    { n: "Chris", on: true, ready: false, lives: 3 },
    { n: "Dana", on: false, ready: false, lives: 1 },
  ];
  const HEART = "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z";
  const hearts = n => `<span class="hearts" role="img" aria-label="${n} von 3 Leben">${[0, 1, 2].map(i => `<svg viewBox="0 0 24 24" class="${i < n ? "full" : "empty"}" aria-hidden="true"><path d="${HEART}"/></svg>`).join("")}</span>`;
  const trophy = `<svg class="trophy" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v4M8 21h8M10 18h4"/></svg>`;
  const res = (i, name, ans, meta, status, num, cls, tag) => `<li class="result ${cls || ""}" style="--i:${i}"><div class="who2"><div class="nm">${name}${tag ? ' <span class="tagbest">Am nächsten</span>' : ""}</div><div class="ans">${ans}</div><div class="meta">${meta}</div><div class="status">${status}</div></div><div class="dist"><span class="num">${num}</span><span class="cap">Abstand</span></div></li>`;
  const head = () => `<div class="card compact">
      <div class="row" style="justify-content:space-between"><span class="badge">SPIELER</span><span>Gesucht: <strong class="accent">Platz 23</strong></span></div>
      <div class="qtext">Welcher Spieler hat bei Männer-Weltmeisterschaften 1930–2022 die meisten Spiele bestritten?</div></div>`;
  const timer = (s, pct) => `<div class="timer" role="timer" aria-label="Verbleibende Zeit"><div class="bar" style="width:${pct}%"></div><span>${s} s</span></div>`;

  const S = {
    lobby: () => `
      <div class="card center"><div class="muted">Raumcode</div><div class="roomcode">KXQP</div>
        <div class="row two"><button class="btn ghost">Link teilen</button><button class="btn ghost">QR-Code</button></div></div>
      <h2>Spieler (4 von 8)</h2>
      <ul class="plist">${P.map(p => `<li><span class="dot ${p.on ? "on" : ""}"></span>${esc(p.n)}${p.host ? ' <span class="tag">Host</span>' : ""}${p.on ? "" : ' <span class="muted">offline</span>'}</li>`).join("")}</ul>
      <div class="card"><div class="row" style="justify-content:space-between"><strong>Einstellungen</strong><button class="small">Ändern</button></div>
        <div class="muted small-text">Modus: Leben (3) · Zeitlimit: 30 s · 10 Wettbewerbe · Schwierigkeit 1–3</div></div>
      <div class="actionbar"><button class="btn">Spiel starten</button><p class="muted center small-text">Mindestens 2 Spieler. Nur der Host kann starten.</p></div>`,
    gast: () => `
      <div class="card center"><div class="muted">Raum</div><div class="roomcode">KXQP</div><div class="muted">Anna ist Host</div></div>
      <h2>Spieler (4 von 8)</h2>
      <ul class="plist">${P.map(p => `<li><span class="dot ${p.on ? "on" : ""}"></span>${esc(p.n)}${p.host ? ' <span class="tag">Host</span>' : ""}</li>`).join("")}</ul>
      <section class="panel"><h2 class="label">So geht's</h2><ol class="small-text steps">
        <li>Jede Runde nennt die App eine Rangliste und einen Platz, zum Beispiel „Platz 37“.</li>
        <li>Alle tippen gleichzeitig und verdeckt einen Spieler, Verein oder eine Nation, die dort stehen könnte.</li>
        <li>Wer am weitesten daneben liegt, verliert ein Leben. Wer nichts nennt oder nicht in der Liste steht, verliert immer. Wer zuletzt noch Leben hat, gewinnt.</li></ol></section>
      <div class="card center"><div class="spinner" aria-hidden="true"></div><p>Warte, bis Anna das Spiel startet …</p>
        <div class="muted small-text">Modus: Leben (3) · Zeitlimit: 30 s</div></div>
      <div class="actionbar"><button class="btn ghost">Raum verlassen</button></div>`,
    countdown: () => `
      <div class="countdown"><div class="muted">Runde 2 von 10</div><div class="muted">Die Frage erscheint in</div>
        <div class="count" id="count" role="timer" aria-live="assertive" aria-atomic="true">3</div><div class="muted small-text">Alle sind bereit.</div></div>
      <div class="actionbar"><button class="btn ghost" id="replay">Countdown erneut abspielen</button></div>`,
    eingabe: () => `<div class="inputscreen static">${timer(18, 60)}${head()}
      <label class="who">Ben: Nenne einen Spieler.</label>
      <input type="search" value="ron" aria-label="Suche" readonly>
      <button class="btn">Bestätigen</button>
      <p class="muted small-text center" style="margin:6px 0 0">2 von 4 haben geantwortet</p>
      <ul class="sugg"><li><button aria-pressed="true">Cristiano Ronaldo</button></li><li><button>Ronaldinho</button></li><li><button>Ronald Koeman</button></li><li><button>Ronny Ziegler</button></li></ul></div>`,
    warten: () => `
      <div class="card center"><div class="big" style="font-size:2.4rem">✓</div><p>Antwort gespeichert</p>
        <div class="muted small-text">Du hast <strong>Cristiano Ronaldo</strong> genannt. Nur für dich sichtbar.</div></div>
      <div class="card"><div class="muted small-text">Nur noch Dana fehlt. Danach wird aufgelöst:</div>
        ${timer(23, 77)}<ul class="plist">${P.map(p => `<li><span class="dot ${p.n === "Dana" ? "" : "on"}"></span>${esc(p.n)} ${p.n === "Dana" ? '<span class="muted">tippt noch …</span>' : '<span class="ok">✓</span>'}</li>`).join("")}</ul></div>
      <p class="muted center small-text">Wer innerhalb der Zeit nicht antwortet, zählt als „nicht in der Liste“.</p>`,
    aufloesung: () => `${head()}
      <h2 class="label sectionlabel">Auflösung</h2>
      <ol class="results">
        ${res(0, "Chris", "Cristiano Ronaldo", "Platz 5 · 22 Spiele", hearts(3), 18, "best", true)}
        ${res(1, "Anna", "Miroslav Klose", "Platz 3 · 24 Spiele", hearts(3), 20)}
        ${res(2, "Ben", "Pelé", "nicht in der Liste, zählt als Platz 277", hearts(1) + ' <span class="pill">−1 Leben</span>', 254, "lose")}
        ${res(3, "Dana", "–", "keine Antwort (Zeit abgelaufen)", hearts(0) + ' <span class="pill">−1 Leben</span>', 254, "lose")}
      </ol>
      <h2 class="label sectionlabel">Zum Vergleich</h2>
      <table class="sol"><tr class="hit"><td>23.</td><td>Beispielspieler A, Beispielspieler B</td><td>14 Spiele</td></tr></table>
      <div class="actionbar"><div class="readyrow">${P.map(p => `<span class="chipmini ${p.ready ? "yes" : ""}">${p.ready ? "✓" : "…"} ${esc(p.n)}</span>`).join("")}</div>
        <button class="btn">Bereit für die nächste Runde</button>
        <p class="muted center small-text">Die Frage erscheint, sobald alle bereit sind.</p></div>`,
    ende: () => `
      <section class="finale"><div class="trophybox">${trophy}</div><div class="label">Spiel vorbei</div><h2 class="winner">Anna</h2><p class="muted">gewinnt das Spiel</p><button class="btn ghost">Ergebnis teilen</button></section>
      <ol class="results standing" aria-label="Platzierung">
        ${[["Anna", 3], ["Chris", 2], ["Ben", 0], ["Dana", 0]].map(([n, l], i) => `<li class="result ${i === 0 ? "best" : ""}" style="--i:${i}"><span class="place">${i < 3 ? i + 1 : 3}</span><div class="who2"><div class="nm">${n}</div></div><div class="dist">${hearts(l)}</div></li>`).join("")}
      </ol>
      <div class="actionbar"><button class="btn">Nochmal spielen (Host)</button><button class="btn ghost">Raum verlassen</button></div>`,
  };

  window.Vorschau = function (root, name) {
    if (!S[name]) name = "lobby";
    root.innerHTML = `<div class="previewbar"><a href="./" class="back">← App</a>
      <div class="chips">${SCREENS.map(([k, l]) => `<a class="chip" href="?vorschau=${k}" aria-pressed="${k === name}">${l}</a>`).join("")}</div>
      <p class="muted small-text">Layout-Vorschau mit Beispieldaten. Noch ohne Funktion.</p></div>${S[name]()}`;
    if (name === "countdown") {
      const el = root.querySelector("#count"), again = root.querySelector("#replay");
      const run = () => { let n = 3; el.textContent = n; el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop");
        const t = setInterval(() => { n--; if (n === 0) { clearInterval(t); el.textContent = "Los!"; } else el.textContent = n;
          el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); }, 1000); };
      again.onclick = run; run();
    }
  };
})();
