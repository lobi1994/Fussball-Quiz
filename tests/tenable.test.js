// Aufruf: node tests/tenable.test.js   (Exit-Code 0 = alles grün)
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const T = require("../app/tenable.js");

let n = 0;
function t(name, fn) { fn(); n++; console.log("ok  " + name); }

const list = { entries: Array.from({ length: 20 }, (_, i) => ["N" + (i + 1), 100 - i, i + 1]) };
const duel = (starter = 0) => T.create(list, 2, starter, 0);

t("Top 10: nur Listen ohne Gleichstand an Platz 10", () => {
  assert.strictEqual(T.top10(list).length, 10);
  const tie = { entries: [...list.entries.slice(0, 9), ["X", 1, 10], ["Y", 1, 10]] };
  assert.strictEqual(T.top10(tie), null);
  assert.strictEqual(T.create(tie, 1, 0, 0), null);
});

t("Duell: Treffer gibt den Zug weiter, Fehler nicht; nur die eigene Uhr läuft", () => {
  const g = duel();
  assert.strictEqual(T.guess(g, "N15", 5000), "falsch");       // Platz 15 ist nicht in den Top 10
  assert.strictEqual(g.turn, 0);
  assert.strictEqual(g.lives[0], 2);
  assert.strictEqual(T.guess(g, "N3", 10000), "treffer");
  assert.strictEqual(g.turn, 1);
  assert.strictEqual(T.remaining(g, 0, 60000), T.TIME_MS - 10000);   // steht
  assert.strictEqual(T.remaining(g, 1, 60000), T.TIME_MS - 50000);   // läuft
});

t("Schon Genanntes kostet nichts", () => {
  const g = duel();
  T.guess(g, "N1", 1000);
  assert.strictEqual(T.guess(g, "N1", 2000), "doppelt");
  assert.strictEqual(T.guess(g, "Z", 3000), "falsch");
  assert.strictEqual(T.guess(g, "Z", 4000), "doppelt");
  assert.deepStrictEqual(g.lives, [3, 2]);
});

t("Zeit abgelaufen: wer weniger Namen hat, verliert; bei Gleichstand unentschieden", () => {
  let g = duel();
  T.guess(g, "N1", 1000);                                       // 1:0, Spieler 1 dran
  assert.strictEqual(T.tick(g, 1000 + T.TIME_MS - 1), false);
  assert.strictEqual(T.tick(g, 1000 + T.TIME_MS), true);
  assert.strictEqual(g.reason, "zeit");
  assert.strictEqual(g.failed, 1);
  assert.strictEqual(T.winner(g), 0);
  g = duel();
  T.guess(g, "N1", 1000); T.guess(g, "N2", 2000);               // 1:1, Spieler 0 dran
  T.tick(g, 10 ** 7);
  assert.strictEqual(g.failed, 0);
  assert.strictEqual(T.winner(g), null);
});

t("Antwort nach Ablauf der Zeit zählt nicht", () => {
  const g = duel();
  assert.strictEqual(T.guess(g, "N1", T.TIME_MS + 1), "vorbei");
  assert.strictEqual(g.found.length, 0);
});

t("Drittes Leben weg: Spiel vorbei", () => {
  const g = duel(1);
  T.guess(g, "a", 1); T.guess(g, "b", 2);
  assert.strictEqual(g.over, false);
  T.guess(g, "c", 3);
  assert.strictEqual(g.over, true);
  assert.strictEqual(g.reason, "leben");
  assert.strictEqual(g.failed, 1);
  assert.strictEqual(T.guess(g, "N1", 4), "vorbei");
});

t("Alle zehn gefunden: im Duell 5:5 unentschieden, solo 10 Treffer", () => {
  const g = duel();
  for (let i = 1; i <= 10; i++) T.guess(g, "N" + i, i * 1000);
  assert.strictEqual(g.reason, "alle");
  assert.deepStrictEqual(T.counts(g), [5, 5]);
  assert.strictEqual(T.winner(g), null);
  const s = T.create(list, 1, 0, 0);
  for (let i = 1; i <= 10; i++) T.guess(s, "N" + i, i * 1000);
  assert.deepStrictEqual(T.counts(s), [10]);
  assert.strictEqual(s.turn, 0);
});

t("Best of 7: vier Siege beenden das Match, Beginner wechselt, Unentschieden gibt keinen Punkt", () => {
  const m = T.newMatch(1);
  T.addResult(m, null);
  assert.deepStrictEqual(m.wins, [0, 0]);
  assert.strictEqual(m.starter, 0);
  for (let i = 0; i < 3; i++) T.addResult(m, 0);
  assert.strictEqual(T.matchOver(m), false);
  T.addResult(m, 0);
  assert.strictEqual(T.matchOver(m), true);
  assert.strictEqual(T.matchWinner(m), 0);
  const d = T.newMatch(0);
  for (const w of [0, 1, null, null, 0, 1, null]) T.addResult(d, w);
  assert.strictEqual(T.matchOver(d), true);
  assert.strictEqual(T.matchWinner(d), null);
});

t("Menge ohne Reihenfolge: beliebige zehn aus allen richtigen Antworten", () => {
  const set = { set: true, entries: Array.from({ length: 25 }, (_, i) => ["F" + i, "A & B", 1]) };
  const g = T.create(set, 1, 0, 0);
  for (let i = 24; i > 15; i--) assert.strictEqual(T.guess(g, "F" + i, 1000), "treffer");
  assert.strictEqual(g.over, false);
  assert.strictEqual(T.guess(g, "Falsch", 1000), "falsch");
  T.guess(g, "F0", 1000);
  assert.strictEqual(g.over, true);
  assert.strictEqual(g.reason, "alle");
  assert.strictEqual(T.top10({ set: true, entries: set.entries.slice(0, 9) }), null);
});

t("Zusatzlisten: spielbar, ohne Doppelte, Antworten stehen im Vorschlagsbestand", () => {
  const x = JSON.parse(fs.readFileSync(path.join(__dirname, "../app/data/tenable.json")));
  assert.strictEqual(x.lists.length, 5);
  for (const l of x.lists) {
    const top = T.top10(l);
    assert.ok(top, l.id + " hat keine eindeutige Top 10");
    assert.strictEqual(new Set(l.entries.map(e => e[0])).size, l.entries.length, l.id + " doppelt");
    for (const e of top) assert.ok(x.pools[l.pool].includes(e[0]), l.id + ": " + e[0]);
  }
});

t("Uhrenanzeige", () => {
  assert.strictEqual(T.clock(T.TIME_MS), "3:00");
  assert.strictEqual(T.clock(65001), "1:06");
  assert.strictEqual(T.clock(0), "0:00");
});

t("Echte Daten: genug Listen mit eindeutiger Top 10", () => {
  const dir = path.join(__dirname, "../app/data");
  const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json")));
  const ok = index.filter(m => T.top10(JSON.parse(fs.readFileSync(path.join(dir, m.id + ".json")))));
  assert.ok(ok.length >= 40, "nur " + ok.length);
});

console.log(`\n${n} Tests grün`);
