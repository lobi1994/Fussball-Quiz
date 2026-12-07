// Aufruf: node tests/game.test.js   (Exit-Code 0 = alles grün)
const assert = require("assert");
const G = require("../app/game.js");
const fs = require("fs");
const path = require("path");

let n = 0;
function t(name, fn) { fn(); n++; console.log("ok  " + name); }

const list = { entries: [["A", 10, 1], ["B", 9, 2], ["C", 8, 3], ["D", 8, 3], ["E", 6, 5], ["F", 5, 6]] };

t("Akzente und ß werden ignoriert", () => {
  assert.strictEqual(G.norm("Müller"), "muller");
  assert.strictEqual(G.norm("Weiß"), "weiss");
  assert.strictEqual(G.norm("Mbappé"), "mbappe");
});

t("Suche: Vorname findet keine Spieler, Nachname schon", () => {
  const pool = ["Michael Ballack", "Michael Owen", "Gerd Müller", "Thomas Müller", "Pelé", "Kevin De Bruyne"];
  assert.deepStrictEqual(G.search(pool, "player", "Michael"), []);
  assert.deepStrictEqual(G.search(pool, "player", "ball"), ["Michael Ballack"]);
  assert.deepStrictEqual(G.search(pool, "player", "muller"), ["Gerd Müller", "Thomas Müller"]);
  assert.deepStrictEqual(G.search(pool, "player", "pel"), ["Pelé"]);
  assert.deepStrictEqual(G.search(pool, "player", "de bruyne"), ["Kevin De Bruyne"]);
  assert.deepStrictEqual(G.search(pool, "player", "bruy"), ["Kevin De Bruyne"]);
});

t("Suche: Vereine über jeden Wortanfang", () => {
  const pool = ["Bayern München", "Borussia Dortmund", "Borussia Mönchengladbach"];
  assert.deepStrictEqual(G.search(pool, "club", "mun"), ["Bayern München"]);
  assert.deepStrictEqual(G.search(pool, "club", "bor"), ["Borussia Dortmund", "Borussia Mönchengladbach"]);
  assert.deepStrictEqual(G.search(pool, "club", ""), []);
});

t("Abstand in Wertstufen: nicht in Liste (oder keine Antwort) = Stufen der Liste + 1", () => {
  // Werte 10, 9, 8, 6, 5 -> 5 Stufen; Ziel Platz 5 (Wert 6) = Stufe 3; nicht genannt = 6
  assert.strictEqual(G.distance(list, "B", 5), 2);
  assert.strictEqual(G.distance(list, "Z", 5), 6);
  assert.strictEqual(G.distance(list, null, 5), 6);
  assert.strictEqual(G.effectiveRank(list, "Z"), 7);
  const full = { entries: Array.from({ length: 250 }, (_, i) => ["N" + i, 1000 - i, i + 1]) };
  assert.strictEqual(G.effectiveRank(full, "Fremd"), 251);
});

t("Punkte-Modus: Beispiel Platz 9 gesucht, Platz 15 = 6 Punkte, Platz 6 = 3 Punkte", () => {
  const l = { entries: Array.from({ length: 30 }, (_, i) => ["N" + (i + 1), 100 - i, i + 1]) };
  const r = G.resolveRound(l, 9, { a: "N15", b: "N6" });
  assert.deepStrictEqual(r.rows.map(x => [x.id, x.points]), [["b", 3], ["a", 6]]);
  let totals = G.addPoints({}, r.rows);
  const r2 = G.resolveRound(l, 20, { a: "N20", b: "N30" });
  totals = G.addPoints(totals, r2.rows);
  assert.deepStrictEqual(totals, { a: 6, b: 13 });
  assert.deepStrictEqual(G.winnersByPoints(totals), ["a"]);
});

t("Punkte-Modus: wenigste Punkte gewinnt, bei Gleichstand mehrere Sieger", () => {
  assert.deepStrictEqual(G.winnersByPoints({ a: 10, b: 4, c: 9 }), ["b"]);
  assert.deepStrictEqual(G.winnersByPoints({ a: 4, b: 4, c: 9 }).sort(), ["a", "b"]);
});

t("Einzelspieler: Abstand zählt, niemand verliert im Leben-Modus", () => {
  const r = G.resolveRound(list, 3, { solo: "F" });
  assert.strictEqual(r.rows[0].points, 2);
  assert.deepStrictEqual(r.losers, []);
});

t("Abstand: viele Spieler mit gleichem Wert zählen nicht Platz für Platz (ein Tor weniger = 1 Punkt)", () => {
  // Platz 1: 16 Tore; Plätze 2-111: je 2 Tore; Plätze 112-176: je 1 Tor ... (hier verkürzt: 60 Spieler mit 2, 65 mit 1)
  const entries = [["Top", 16, 1]];
  for (let i = 0; i < 60; i++) entries.push(["Z" + i, 2, 2]);
  for (let i = 0; i < 65; i++) entries.push(["E" + i, 1, 62]);
  const l = { entries };
  assert.strictEqual(G.distance(l, "E3", 2), 1);
  assert.strictEqual(G.distance(l, "Z3", 2), 0);
  assert.strictEqual(G.distance(l, "Top", 62), 2);
  assert.strictEqual(G.distance(l, "Fremd", 62), 4);   // 3 Stufen + 1
  const r = G.resolveRound(l, 62, { a: "Z1", b: "Top" });
  assert.deepStrictEqual(r.rows.map(x => [x.id, x.points]), [["a", 1], ["b", 2]]);
});

t("Gleichstand im Rang: beide Einträge sind richtig", () => {
  assert.strictEqual(G.distance(list, "C", 3), 0);
  assert.strictEqual(G.distance(list, "D", 3), 0);
});

t("Nur der Entfernteste verliert", () => {
  const r = G.resolveRound(list, 3, { p1: "C", p2: "B", p3: "F" });
  assert.deepStrictEqual(r.losers, ["p3"]);
  assert.strictEqual(r.rows[0].id, "p1");
});

t("Mehrere gleich weit weg und am weitesten: alle verlieren", () => {
  // Ziel 3: A (Rang 1) und F (Rang 6) sind beide 2 Wertstufen weg, C trifft
  const r = G.resolveRound(list, 3, { p1: "C", p2: "A", p3: "F" });
  assert.deepStrictEqual(r.losers.sort(), ["p2", "p3"]);
});

t("Zu zweit gleich weit weg: keiner verliert", () => {
  const r = G.resolveRound(list, 3, { p1: "A", p2: "F" });
  assert.strictEqual(r.allEqual, true);
  assert.deepStrictEqual(r.losers, []);
});

t("Zu zweit, einer besser: der andere verliert", () => {
  const r = G.resolveRound(list, 3, { p1: "B", p2: "A" });
  assert.deepStrictEqual(r.losers, ["p2"]);
});

t("Alle gleich weit weg (auch bei mehr als zwei): keiner verliert", () => {
  const r = G.resolveRound(list, 3, { p1: "A", p2: "F", p3: "A" });
  assert.deepStrictEqual(r.losers, []);
});

t("Zu fünft: die letzten beiden gleich weit weg verlieren beide", () => {
  const r = G.resolveRound(list, 3, { p1: "C", p2: "D", p3: "B", p4: "A", p5: "F" });
  assert.deepStrictEqual(r.losers.sort(), ["p4", "p5"]);
});

t("Nicht-Antwort und Name außerhalb der Liste sind gleich schlecht (Platz Länge + 1)", () => {
  const r = G.resolveRound(list, 3, { p1: "C", p2: null, p3: "Z" });
  assert.deepStrictEqual(r.losers.sort(), ["p2", "p3"]);
  assert.strictEqual(r.rows[1].listed, false);
});

t("Name außerhalb der Liste schlägt einen Treffer weit hinten nicht", () => {
  // Liste mit 250 Plätzen, Ziel 10: Platz 250 (Abstand 240) ist besser als unlisted (Abstand 241)
  const big = { entries: Array.from({ length: 250 }, (_, i) => ["N" + i, 1000 - i, i + 1]) };
  const r = G.resolveRound(big, 10, { a: "N249", b: "Fremd" });
  assert.deepStrictEqual(r.losers, ["b"]);
});

t("Nicht in der Liste oder keine Antwort verliert immer, auch wenn das Ziel weit hinten liegt", () => {
  const big = { entries: Array.from({ length: 250 }, (_, i) => ["N" + i, 1000 - i, i + 1]) };
  // Ziel Platz 240; a nennt Platz 1 (weit weg, aber in der Liste), b nennt nichts, c einen Fremden
  const r = G.resolveRound(big, 240, { a: "N0", b: null, c: "Fremd" });
  assert.deepStrictEqual(r.losers.sort(), ["b", "c"]);
  assert.strictEqual(r.rows[0].id, "a");
  // Alle nicht in der Liste: gleich schlecht, keiner verliert
  const all = G.resolveRound(big, 240, { a: null, b: "Fremd" });
  assert.deepStrictEqual(all.losers, []);
  assert.strictEqual(all.allEqual, true);
});

t("Punkte-Modus: nicht in der Liste oder keine Antwort kostet Stufen der Liste + 1, immer mehr als jede echte Antwort", () => {
  // Werte 10, 9, 8, 6, 5 = 5 Stufen -> 6 Punkte, egal welches Ziel
  const r = G.resolveRound(list, 5, { a: "E", b: "Z", c: null });
  assert.deepStrictEqual(Object.fromEntries(r.rows.map(x => [x.id, x.points])), { a: 0, b: 6, c: 6 });
  // Liste mit 60 Stufen, Ziel Platz 55: weitester echter Tipp (Platz 1) kostet 54, nicht genannt 61
  const l = { entries: Array.from({ length: 60 }, (_, i) => ["N" + (i + 1), 100 - i, i + 1]) };
  const r2 = G.resolveRound(l, 55, { a: "N1", b: "Fremd", c: "N30" });
  assert.deepStrictEqual(Object.fromEntries(r2.rows.map(x => [x.id, x.points])), { a: 54, b: 61, c: 25 });
  assert.strictEqual(r2.rows[r2.rows.length - 1].id, "b");
});

t("Listenwahl: nie zweimal dieselbe Liga und denselben Typ hintereinander, wenn es Alternativen gibt", () => {
  const pool = [
    { id: "a1", competition: "BL", type: "club" }, { id: "a2", competition: "BL", type: "player" },
    { id: "b1", competition: "PL", type: "club" }, { id: "b2", competition: "PL", type: "player" },
    { id: "c1", competition: "WM", type: "nation" },
  ];
  for (let i = 0; i < 300; i++) {
    const used = new Set(), prev = pool[i % pool.length];
    const m = G.pickList(pool, used, prev);
    assert.notStrictEqual(m.competition, prev.competition);
    assert.notStrictEqual(m.type, prev.type);
    assert.ok(used.has(m.id));
  }
  // nur eine Liga zur Auswahl: andere Liste, wenn möglich
  const one = [{ id: "x", competition: "BL", type: "club" }, { id: "y", competition: "BL", type: "club" }];
  for (let i = 0; i < 50; i++) assert.strictEqual(G.pickList(one, new Set(), one[0]).id, "y");
  // nach dem Zurücksetzen nie dieselbe Liste wie zuvor, auch wenn alle gespielt sind
  const used = new Set(["x", "y"]);
  assert.strictEqual(G.pickList(one, used, one[1]).id, "x");
  assert.strictEqual(G.pickList([], new Set(), null), null);
});

t("Rangziehung: Abstand zum letzten Rang und andere Zone", () => {
  const l = { entries: Array.from({ length: 200 }, (_, i) => ["N" + (i + 1), 1000 - i, i + 1]) };
  for (let i = 0; i < 500; i++) {
    const prev = 1 + Math.floor(Math.random() * 200), r = G.drawRank(l, null, prev);
    assert.ok(Math.abs(r - prev) >= 15, `Rang ${r} zu nah an ${prev}`);
  }
  // kurze Liste (20 Ränge): Mindestabstand 5 (25 %)
  const s = { entries: Array.from({ length: 20 }, (_, i) => ["N" + (i + 1), 100 - i, i + 1]) };
  for (let i = 0; i < 200; i++) assert.ok(Math.abs(G.drawRank(s, null, 10) - 10) >= 5);
  // Liste mit nur einem Rang: trotzdem ein Ergebnis
  assert.strictEqual(G.drawRank({ entries: [["A", 5, 1], ["B", 5, 1]] }, null, 1), 1);
});

t("Namen: keine Doppelgänger bei Vereinen und Spielern", () => {
  const names = JSON.parse(fs.readFileSync(path.join(__dirname, "../app/data/names.json")));
  const old = ["Feyenoord", "PSV", "SL Benfica", "Sport Lisboa e Benfica", "Sporting CP", "Sporting Clube de Portugal",
    "FC Red Bull Salzburg", "GNK Dinamo Zagreb", "PAE Olympiakos SFP", "Olympiakos Piraeus", "Qarabağ FK", "FC Bayern München"];
  for (const n of old) assert.ok(!names.club.includes(n), "alter Vereinsname: " + n);
  assert.ok(!names.player.some(n => /\((en|de|fr|it|es)\)$/.test(n)), "Sprach-Markierung im Namen");
  for (const n of ["Andriy Chevtchenko", "Ji-sung Park", "Ronnie Worm"]) assert.ok(!names.player.includes(n), n);
});

t("Suche findet Namen mit ı, ø, ł auch ohne Sonderzeichen", () => {
  assert.deepStrictEqual(G.search(["Altıntop", "Ødegaard", "Błaszczykowski"], "club", "altint"), ["Altıntop"]);
  assert.deepStrictEqual(G.search(["Ødegaard"], "club", "odeg"), ["Ødegaard"]);
  assert.deepStrictEqual(G.search(["Jakub Błaszczykowski"], "player", "blasz"), ["Jakub Błaszczykowski"]);
});

t("Leben und Ausscheiden", () => {
  let lives = { a: 3, b: 1 };
  lives = G.applyLosses(lives, ["b"]);
  assert.deepStrictEqual(lives, { a: 3, b: 0 });
  assert.deepStrictEqual(G.alive(lives), ["a"]);
  assert.strictEqual(G.applyLosses({ a: 0 }, ["a"]).a, 0);
});

t("Zufallsrang: nur vorhandene Ränge, Rang 4 gibt es nicht", () => {
  for (let i = 0; i < 500; i++) {
    const r = G.drawRank(list);
    assert.ok([1, 2, 3, 5, 6].includes(r), "Rang " + r);
  }
});

t("Zufallsrang: ca. 75 % aus Rang 1-120", () => {
  const big = { entries: Array.from({ length: 250 }, (_, i) => ["N" + i, 1000 - i, i + 1]) };
  let head = 0; const N = 4000;
  for (let i = 0; i < N; i++) if (G.drawRank(big) <= 120) head++;
  const share = head / N;
  assert.ok(share > 0.70 && share < 0.80, "Anteil " + share);
});

t("Lösung zeigt gesuchten Rang plus Nachbarn", () => {
  const s = G.solution(list, 3, 1).map(e => e[0]);
  assert.deepStrictEqual(s, ["B", "C", "D", "E"]);
});

t("Echte Daten: Ränge stimmen, sortiert, Namen eindeutig, Grenze 250", () => {
  const dir = path.join(__dirname, "..", "app", "data");
  const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  assert.ok(index.length >= 20);
  for (const meta of index) {
    const l = JSON.parse(fs.readFileSync(path.join(dir, meta.id + ".json"), "utf8"));
    for (const k of ["subject", "ask", "question", "note", "period", "source"]) {
      assert.ok(l[k] && l[k].length > 3, `${meta.id}: Feld ${k} fehlt`);
    }
    assert.ok(["Spieler", "Verein", "Nation"].includes(l.subject), meta.id + ": Gegenstand");
    assert.ok(l.question.endsWith("?"), meta.id + ": Frage ohne Fragezeichen");
    assert.strictEqual(l.subject, { player: "Spieler", club: "Verein", nation: "Nation" }[l.type], meta.id + ": Typ/Gegenstand");
    const names = new Set(l.entries.map(e => e[0]));
    assert.strictEqual(names.size, l.entries.length, meta.id + ": doppelte Namen");
    l.entries.forEach((e, i) => {
      const expected = l.entries.findIndex(x => x[1] === e[1]) + 1;
      assert.strictEqual(e[2], expected, `${meta.id}: Rang ${e[2]} statt ${expected}`);
      if (i > 0) assert.ok(l.entries[i - 1][1] >= e[1], meta.id + ": nicht sortiert");
    });
    if (l.entries.length > 250) {
      // Überlänge nur erlaubt, wenn die Einträge ab Position 250 den Wert des 250. teilen
      const border = l.entries[249][1];
      assert.ok(l.entries.slice(249).every(e => e[1] === border), meta.id + ": Grenze verletzt");
    }
  }
});

t("Alle Listen: mindestens 35 Einträge, Fragenpool zwischen 60 und 80", () => {
  const dir = path.join(__dirname, "..", "app", "data");
  const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  assert.ok(index.length >= 60 && index.length <= 80, `Fragenpool hat ${index.length} Fragen`);
  // Ligatabellen sind durch die Zahl der Vereine seit 2010 begrenzt (32-41) und bewusst ausgenommen
  const leagueClubs = /^(bl|pl|ll|sa|l1)-(punkte|tore|siege|gegentore|niederlagen|remis|heimsiege|auswaertssiege)$/;
  for (const m of index) {
    if (leagueClubs.test(m.id)) { assert.ok(m.length >= 30, `${m.id}: nur ${m.length} Einträge`); continue; }
    assert.ok(m.length >= 35, `${m.id}: nur ${m.length} Einträge`);
  }
});

t("disabled.json ist eine Liste bekannter Frage-IDs", () => {
  const dis = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "disabled.json"), "utf8"));
  assert.ok(Array.isArray(dis));
  const ids = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "index.json"), "utf8")).map(m => m.id));
  dis.forEach(id => assert.ok(ids.has(id), "unbekannte ID in disabled.json: " + id));
});

t("Länderspieltore-Frage nennt Freundschaftsspiele; es gibt keine zweite, widersprüchliche Länderspieltore-Liste", () => {
  const dir = path.join(__dirname, "..", "app", "data");
  const l = JSON.parse(fs.readFileSync(path.join(dir, "nat-schuetzen.json"), "utf8"));
  assert.ok(/Freundschaftsspiele/.test(l.note) && /A-Länderspiel/.test(l.question));
  assert.strictEqual(l.entries[0][0], "Cristiano Ronaldo");
});

t("Quellen: CC-BY-SA-Daten tragen Lizenz und Link; Wikipedia nennt Version", () => {
  const dir = path.join(__dirname, "..", "app", "data");
  const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  for (const m of index) {
    if (/Wikipedia|Fjelstul/.test(m.source)) {
      assert.strictEqual(m.license, "CC BY-SA 4.0", m.id + ": Lizenz");
      assert.ok(/^https:\/\//.test(m.sourceUrl), m.id + ": Link");
    }
    if (/Wikipedia/.test(m.source)) assert.ok(/Version \d+ vom \d{4}-\d{2}-\d{2}/.test(m.source), m.id + ": Version");
  }
});

t("Vereins-, Nations- und Spielernamen: keine Dopplungen derselben Person durch Varianten (Stichprobe)", () => {
  const names = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "names.json"), "utf8"));
  const clubs = new Set(names.club);
  assert.ok(clubs.has("Bayern München") && !clubs.has("FC Bayern München"));
  assert.ok(clubs.has("Manchester City") && !clubs.has("Manchester City FC"));
  assert.ok(clubs.has("Real Madrid") && !clubs.has("Real Madrid CF"));
  assert.ok(names.nation.includes("Deutschland") && !names.nation.includes("Germany"));
});

t("Nationenlisten: keine englischen Namen und keine Nicht-Verbands-Teams", () => {
  const names = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "names.json"), "utf8"));
  for (const bad of ["Germany", "East Germany", "Cayman Islands", "Antigua and Barbuda", "Jersey", "Guernsey", "Catalonia", "Zanzibar", "Padania", "Abkhazia", "Sealand"])
    assert.ok(!names.nation.includes(bad), bad + " darf nicht vorkommen");
  for (const good of ["Kaimaninseln", "Amerikanisch-Samoa", "Gibraltar", "Kosovo", "Palästina"])
    assert.ok(names.nation.includes(good), good + " fehlt");
});

t("resultText: Solo, Mehrspieler Punkte, Leben, Unentschieden", () => {
  assert.ok(/12 Punkte in 10 Runden/.test(G.resultText({ solo: true, points: 12, rounds: 10, mode: "punkte", names: ["A"] })));
  assert.ok(/Anna & Ben gewinnen mit 8 Punkten/.test(G.resultText({ mode: "punkte", rounds: 5, names: ["Anna", "Ben"], points: 8 })));
  assert.ok(/Anna gewinnt das Spiel/.test(G.resultText({ mode: "leben", rounds: 5, names: ["Anna"] })));
  assert.ok(/Unentschieden/.test(G.resultText({ mode: "leben", rounds: 5, names: [], draw: true })));
  assert.ok(/1 Runde\b/.test(G.resultText({ solo: true, points: 3, rounds: 1, mode: "punkte", names: ["A"] })));
});

t("Keine Schreibvarianten derselben Person/desselben Vereins im Auswahlfeld", () => {
  // Gleicher Name nach Normierung (Akzente, Bindestrich, Groß-/Kleinschreibung) darf pro Typ nur einmal vorkommen.
  const names = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "names.json"), "utf8"));
  for (const [typ, list] of Object.entries(names)) {
    const seen = new Map();
    for (const n of list) {
      const base = n.replace(/\s*\([^)]*\)$/, "");
      const k = G.norm(base);
      assert.ok(!seen.has(k) || seen.get(k) === n, `${typ}: Variante "${n}" und "${seen.get(k)}"`);
      seen.set(k, n);
    }
  }
  const names2 = names.club;
  assert.ok(names2.includes("Galatasaray Istanbul") && !names2.includes("Galatasaray SK") && !names2.includes("Galatasaray"));
  assert.ok(names.player.includes("Eusébio") && !names.player.includes("Eusebio"));
});

t("Vergleichsanzeige: viele Einträge mit gleichem Rang werden gekürzt", () => {
  const entries = [["A", 9, 1], ["B", 8, 2]];
  for (let i = 0; i < 120; i++) entries.push(["T" + i, 3, 3]);        // 120 teilen Rang 3
  entries.push(["Z", 1, 123]);
  const g = G.solutionGroups({ entries }, 3, 1, 5);
  assert.deepStrictEqual(g.map(x => x.rank), [2, 3, 123]);
  const hit = g.find(x => x.hit);
  assert.strictEqual(hit.names.length, 5);
  assert.strictEqual(hit.more, 115);
  assert.strictEqual(hit.total, 120);
  assert.deepStrictEqual(g[0].names, ["B"]);
  assert.strictEqual(g[0].more, 0);
});

t("Echte Daten: Vergleichsanzeige bleibt kurz (höchstens 5 Namen je Rang, 5 Ränge)", () => {
  const dir = path.join(__dirname, "..", "app", "data");
  const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  for (const m of index) {
    const l = JSON.parse(fs.readFileSync(path.join(dir, m.id + ".json"), "utf8"));
    for (const r of new Set(l.entries.map(e => e[2]))) {
      const g = G.solutionGroups(l, r, 2, 5);
      assert.ok(g.length <= 5 && g.every(x => x.names.length <= 5), `${m.id}: Rang ${r}`);
      assert.ok(g.some(x => x.hit), `${m.id}: gesuchter Rang ${r} fehlt`);
    }
  }
});

t("Vergleichsanzeige: mit unbegrenzter Namenszahl erscheinen alle Namen eines Rangs", () => {
  const entries = [["A", 9, 1]];
  for (let i = 0; i < 120; i++) entries.push(["T" + i, 3, 2]);
  const g = G.solutionGroups({ entries }, 2, 1, Infinity);
  const hit = g.find(x => x.hit);
  assert.strictEqual(hit.names.length, 120);
  assert.strictEqual(hit.more, 0);
});

t("Version: Semver in app.js, Build-Platzhalter für den Workflow vorhanden", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
  assert.ok(/const VERSION = "\d+\.\d+\.\d+";/.test(src), "VERSION fehlt");
  assert.ok(src.includes('const BUILD = "__BUILD__";'), "Build-Platzhalter fehlt (Workflow ersetzt ihn)");
  const wf = fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", "pages.yml"), "utf8");
  assert.ok(wf.includes("__BUILD__"), "Workflow ersetzt den Platzhalter nicht");
  assert.ok(wf.includes("rm -f _site/fragen.html"), "fragen.html muss aus dem Deployment entfernt werden");
});

t("Online-Bereich: Name, Erstellen, Beitreten und Zeitlimit sind in der Startseite, Module vorhanden", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
  assert.ok(/id="on-create"/.test(src) && /id="on-join"/.test(src) && /id="on-name"/.test(src) && /id="on-code"/.test(src));
  assert.ok(/data-limit=/.test(src), "Zeitlimit-Auswahl fehlt");
  assert.ok(/\["firebase-config\.js", "room\.js", "net\.js", "online\.js"\]/.test(src), "Lade-Reihenfolge der Online-Module");
  for (const f of ["preview.js", "firebase-config.js", "room.js", "net.js", "online.js"]) assert.ok(fs.existsSync(path.join(__dirname, "..", "app", f)), f);
  assert.ok(/Datenschutz/.test(src));
});

t("Firebase-Konfiguration: öffentliche Werte vorhanden, Analytics wird nicht geladen", () => {
  const cfg = fs.readFileSync(path.join(__dirname, "..", "app", "firebase-config.js"), "utf8");
  for (const k of ["apiKey", "authDomain", "databaseURL", "projectId", "appId"]) assert.ok(new RegExp(k + ":").test(cfg), k);
  assert.ok(/europe-west1/.test(cfg), "Datenbank in Europa");
  assert.ok(!/measurementId/.test(cfg));
  const net = fs.readFileSync(path.join(__dirname, "..", "app", "net.js"), "utf8");
  assert.ok(!/firebase-analytics/.test(net), "Analytics-Modul darf nicht geladen werden");
  assert.ok(/browserSessionPersistence/.test(net));
});

t("Barrierefreiheit: keine Live-Region auf <main>, Ansage-Bereich, Meta-Angaben und Symbole vorhanden", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "app", "index.html"), "utf8");
  assert.ok(!/<main[^>]*aria-live/.test(html), "<main> darf keine Live-Region sein");
  assert.ok(/id="live"[^>]*role="status"/.test(html), "Ansage-Bereich fehlt");
  assert.ok(/name="color-scheme" content="dark"/.test(html));
  assert.ok(/rel="apple-touch-icon" href="apple-touch-icon.png"/.test(html));
  assert.ok(fs.existsSync(path.join(__dirname, "..", "app", "apple-touch-icon.png")), "PNG-Symbol fehlt");
  const png = fs.readFileSync(path.join(__dirname, "..", "app", "apple-touch-icon.png"));
  assert.strictEqual(png.readUInt32BE(16), 180); assert.strictEqual(png.readUInt32BE(20), 180);
});

t("Barrierefreiheit im Code: Warnungen als Alert, Herzen mit Text, Eingabetaste, Beenden mit Rückfrage", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
  assert.ok((src.match(/class="warn"[^>]*role="alert"/g) || []).length >= 2, "Warnungen ohne role=alert");
  assert.ok(/aria-label="\$\{n\} von \$\{G\.LIVES\} Leben"/.test(src), "Herzen ohne Textalternative");
  assert.ok(/e\.key !== "Enter"/.test(src), "Eingabetaste nicht belegt");
  assert.ok(/confirm\("Spiel wirklich beenden/.test(src), "Beenden ohne Rückfrage");
  assert.ok(/<label class="who" for="q">/.test(src), "Eingabefeld ohne Label");
  assert.ok(!/aria-label="Entfernen"/.test(src));
});

t("Kontraste (WCAG): Text mind. 4,5:1, Ränder von Bedienelementen mind. 3:1", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "app", "style.css"), "utf8");
  const v = n => (css.match(new RegExp("--" + n + ":\\s*(#[0-9a-fA-F]{6})")) || [])[1];
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [fg, bg, min] of [["text", "bg", 4.5], ["muted", "bg", 4.5], ["muted", "card", 4.5], ["accent", "bg", 4.5],
                               ["accent-text", "accent", 4.5], ["bad", "bg", 4.5], ["warn", "bg", 4.5], ["field", "bg", 3], ["field", "card", 3]]) {
    const r = cr(v(fg), v(bg));
    assert.ok(r >= min, `${fg} auf ${bg}: ${r.toFixed(2)}:1 (mind. ${min}:1)`);
  }
});

t("Eingabe: angetippter Vorschlag wird ins Eingabefeld übernommen, Löschen leert das Feld", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
  assert.ok(/chosen = b\.dataset\.n; q\.value = chosen;/.test(src), "Auswahl wird nicht ins Feld übernommen");
  assert.ok(/e\.inputType/.test(src) && /startsWith\("insert"\)/.test(src), "Eingabe nach Auswahl ersetzt den Namen nicht");
});

t("Auflösung: Ergebnis-Karten, Herzen als SVG, keine Emoji in der Oberfläche", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
  assert.ok(/<ol class="results"/.test(src) && /class="result/.test(src), "Ergebnis-Karten fehlen");
  assert.ok(/Am nächsten/.test(src) && /−1 Leben/.test(src));
  assert.ok(/class="\$\{i < n \? "full" : "empty"\}"/.test(src), "Herzen sind keine SVG");
  assert.ok(!/[\u2764\u2661\u{1F3C6}]/u.test(src), "Emoji (Herz/Pokal) in app.js");
  assert.ok(/function finale/.test(src) && /TROPHY\(/.test(src));
});

t("Auflösung: Verlust-Darstellung nur im Leben-Modus", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
  assert.ok(/const lost = leben && x\.loses;/.test(src), "Verlierer-Markierung hängt nicht am Leben-Modus");
  assert.ok(!/\$\{x\.loses \?/.test(src), "x.loses wird noch ungeschützt verwendet");
});

t("Firebase-Regeln: gültiges JSON, keine Schreibrechte außerhalb von rooms", () => {
  const rules = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "database.rules.json"), "utf8")).rules;
  assert.strictEqual(rules[".read"], false);
  assert.strictEqual(rules[".write"], false);
  assert.deepStrictEqual(Object.keys(rules).filter(k => !k.startsWith(".")).sort(), ["roomIndex", "rooms"]);
  const room = rules.rooms.$code;
  assert.ok(/auth != null/.test(room[".read"]), "Lesen nur angemeldet");
  assert.ok(/!data\.exists\(\)/.test(room.round.claims.$key[".write"]), "Namen nur einmal beanspruchbar");
  assert.ok(/auth\.uid === \$uid/.test(room.round.answers.$uid[".write"]), "Antwort nur für sich selbst");
});

t("Bestenliste: sortiert nach Punkten, je Rundenzahl getrennt, Platz und Bestwert", () => {
  let list = [];
  const add = (name, points, rounds, date) => { const r = G.addScore(list, { name, points, rounds, date }); list = r.list; return r.place; };
  assert.strictEqual(add("Anna", 120, 10, 1), 1);
  assert.strictEqual(add("Ben", 90, 10, 2), 1);
  assert.strictEqual(add("Chris", 150, 10, 3), 3);
  assert.strictEqual(add("Anna", 90, 10, 4), 2);                 // gleicher Wert: der frühere bleibt vorn
  assert.strictEqual(add("Dana", 40, 5, 5), 1);                  // andere Rundenzahl, eigene Liste
  assert.deepStrictEqual(G.topScores(list, 10).map(e => e.name), ["Ben", "Anna", "Anna", "Chris"]);
  assert.deepStrictEqual(G.topScores(list, 5).map(e => e.name), ["Dana"]);
  assert.strictEqual(G.bestFor(list, "anna", 10), 90);            // Name ohne Beachtung der Großschreibung
  assert.strictEqual(G.bestFor(list, "Anna", 5), null);
  assert.strictEqual(G.topScores(list, 10, 2).length, 2);
});

t("Bestenliste: Länge begrenzt, Namen gekürzt, schlechte Ergebnisse fliegen raus", () => {
  let list = [];
  for (let i = 0; i < G.BOARD_MAX + 5; i++) list = G.addScore(list, { name: "S" + i, points: 100 + i, rounds: 10, date: i }).list;
  assert.strictEqual(G.topScores(list, 10, 999).length, G.BOARD_MAX);
  const r = G.addScore(list, { name: "x".repeat(40), points: 9999, rounds: 10, date: 99999 });
  assert.strictEqual(r.place, 0, "zu schlecht: kein Platz");
  assert.strictEqual(G.addScore([], { name: "x".repeat(40), points: 1, rounds: 5, date: 1 }).list[0].name.length, 20);
});

t("Bestenliste und Teilen: Oberfläche und QR-Bibliothek vorhanden", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
  assert.ok(/function boardScreen/.test(src) && /id="open-board"/.test(src) && /id="open-share"/.test(src));
  assert.ok(/function shareScreen/.test(src) && /navigator\.share/.test(src) && /vendor\/qrcode\.js/.test(src));
  assert.ok(!/rq-best-/.test(src), "alte Rekord-Ablage entfernt");
  const lib = fs.readFileSync(path.join(__dirname, "..", "app", "vendor", "qrcode.js"), "utf8");
  assert.ok(/Kazuhiko Arase/.test(lib) && /MIT license/.test(lib));
  assert.ok(!/XMLHttpRequest|fetch\(|eval\(/.test(lib), "QR-Bibliothek darf nichts nachladen");
  assert.ok(/QR/.test(fs.readFileSync(path.join(__dirname, "..", "NOTICE.md"), "utf8")), "Lizenzhinweis im NOTICE");
  const online = fs.readFileSync(path.join(__dirname, "..", "app", "online.js"), "utf8");
  assert.ok(/id="qrbtn"/.test(online) && /A\.record\(/.test(online));
});

t("QR-Code: die Bibliothek erzeugt für den App-Link eine gültige Matrix", () => {
  const qr = require("../app/vendor/qrcode.js");
  const q = (typeof qr === "function" ? qr : qr.qrcode || global.qrcode)(0, "M");
  q.addData("https://lobi1994.github.io/Fussball-Quiz/");
  q.make();
  const n = q.getModuleCount();
  assert.ok(n >= 25 && n <= 41, "Größe " + n);
  let dark = 0; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) dark++;
  assert.ok(dark > n * n * 0.3 && dark < n * n * 0.7, "Anteil dunkler Module " + dark);
  assert.ok(/<svg/.test(q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })));
});

t("Zuverlässigkeit: Host-Übernahme per Herzschlag, Raumverzeichnis, dauerhafte Anmeldung, Bildschirm wach", () => {
  const rules = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "database.rules.json"), "utf8")).rules;
  const host = rules.rooms.$code.host[".write"];
  assert.ok(/online'\)\.val\(\) === false/.test(host) && /hostBeat/.test(host) && /now - 12000/.test(host), "Host-Übernahme über Herzschlag");
  assert.ok(/hostBeat'\)\.exists\(\)/.test(host), "kein Vergleich mit leerem Herzschlag");
  assert.ok(/now - 86400000/.test(rules.rooms.$code[".write"]), "alte Räume dürfen aufgeräumt werden");
  assert.ok(/now - 86400000/.test(rules.roomIndex.$code[".write"]) && /auth != null/.test(rules.roomIndex[".read"]));
  const net = fs.readFileSync(path.join(__dirname, "..", "app", "net.js"), "utf8");
  assert.ok(/browserLocalPersistence/.test(net) && /dev \? Au\.browserSessionPersistence/.test(net), "dauerhaft auf Geräten, pro Tab nur auf localhost");
  assert.ok(/beat\(\)/.test(net) && /serverTimestamp/.test(net) && /async function cleanup/.test(net) && /roomIndex/.test(net));
  const on = fs.readFileSync(path.join(__dirname, "..", "app", "online.js"), "utf8");
  assert.ok(/navigator\.wakeLock\.request\("screen"\)/.test(on) && /visibilitychange/.test(on), "Bildschirm wach halten");
  assert.ok(/takeoverCheck\(\)/.test(on) && /R\.hostCandidate\(room, N\.now\(\)\)/.test(on), "Übernahme prüft die Zeit");
  assert.ok(/A\.roomStore/.test(on) && /A\.savedRoom\(\)/.test(on), "Wiedereintritt über dauerhaften Speicher");
  const app = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
  assert.ok(/12 \* 3600e3/.test(app), "gemerkter Raum läuft nach 12 Stunden ab");
});

console.log(`\n${n} Tests bestanden`);
