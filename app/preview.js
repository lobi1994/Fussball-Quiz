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
  const hearts = n => `<span role="img" aria-label="${n} von 3 Leben"><span aria-hidden="true">${"❤".repeat(n)}<span class="muted">${"♡".repeat(3 - n)}</span></span></span>`;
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
      <h2>Auflösung</h2>
      <table><tr><th>Spieler</th><th>Nannte</th><th>Abstand</th></tr>
        <tr><td>Anna<br><span class="hearts">${hearts(3)}</span></td><td>Miroslav Klose<br><span class="muted">Platz 3 · 24 Spiele</span></td><td>20</td></tr>
        <tr><td>Chris<br><span class="hearts">${hearts(3)}</span></td><td>Cristiano Ronaldo<br><span class="muted">Platz 5 · 22 Spiele</span></td><td>18</td></tr>
        <tr class="lose"><td>Ben<br><span class="hearts">${hearts(1)}</span></td><td>Pelé<br><span class="muted">nicht in der Liste, zählt als Platz 277</span></td><td>254<br><span class="pill">−1 ❤</span></td></tr>
        <tr class="lose"><td>Dana<br><span class="hearts">${hearts(0)}</span></td><td>–<br><span class="muted">keine Antwort (Zeit abgelaufen)</span></td><td>254<br><span class="pill">−1 ❤</span></td></tr></table>
      <h2>Zum Vergleich</h2>
      <table class="sol"><tr class="hit"><td>23.</td><td>Beispielspieler A, Beispielspieler B</td><td>14 Spiele</td></tr></table>
      <div class="actionbar"><div class="readyrow">${P.map(p => `<span class="chipmini ${p.ready ? "yes" : ""}">${p.ready ? "✓" : "…"} ${esc(p.n)}</span>`).join("")}</div>
        <button class="btn">Bereit für die nächste Runde</button>
        <p class="muted center small-text">Die Frage erscheint, sobald alle bereit sind.</p></div>`,
    ende: () => `
      <div class="card center"><div class="muted">Spiel vorbei</div><div class="big" style="font-size:2rem">🏆 Anna</div></div>
      <table><tr><th>Platz</th><th>Spieler</th><th>Leben</th></tr>
        <tr><td>1</td><td>Anna</td><td>${hearts(3)}</td></tr><tr><td>2</td><td>Chris</td><td>${hearts(2)}</td></tr>
        <tr><td>3</td><td>Ben</td><td>${hearts(0)}</td></tr><tr><td>3</td><td>Dana</td><td>${hearts(0)}</td></tr></table>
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
