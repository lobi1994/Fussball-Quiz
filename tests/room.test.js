// Aufruf: node tests/room.test.js   (Exit-Code 0 = alles grün)
// Simuliert Online-Räume ohne Netzwerk: mehrere "Handys" arbeiten auf demselben Raumobjekt, der Host führt hostStep aus.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const R = require("../app/room.js");
const G = require("../app/game.js");

let n = 0;
function t(name, fn) { fn(); n++; console.log("ok  " + name); }

const list = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "bl-punkte.json"), "utf8"));
const TARGET = list.entries[10][2];
const BEST = list.entries[10][0];          // trifft den gesuchten Rang genau
const NEAR = list.entries[12][0];
const FAR = list.entries[list.entries.length - 1][0];
const lists = { "bl-punkte": list };
const T0 = 1_000_000;

/** Raum mit Host "h" und weiteren Spielern anlegen. */
function lobby(settings, names = ["Anna", "Ben", "Chris"]) {
  let room = R.newRoom({ uid: "h", name: names[0], settings, now: T0 });
  names.slice(1).forEach((nm, i) => {
    const uid = "p" + (i + 1);
    assert.ok(R.canJoin(room, uid, nm).ok);
    room = R.applyPatch(room, R.joinPatch(uid, nm, T0 + 100 * (i + 1)));
  });
  return room;
}
/** Führt aus, was der Host jetzt tun muss, bis nichts mehr zu tun ist. Gibt den neuen Raum zurück. */
function hostRun(room, now, target = TARGET) {
  for (let i = 0; i < 10; i++) {
    const step = R.hostStep(room, now);
    if (!step) return room;
    if (step.type === "startRound") room = R.applyPatch(room, R.startRoundPatch(room, now, { listId: "bl-punkte", target }));
    else if (step.type === "setDeadline") room = R.applyPatch(room, { "round/deadline": step.at });
    else if (step.type === "resolve") room = R.applyPatch(room, R.resolvePatch(room, lists[room.round.listId]));
  }
  throw new Error("Host-Schleife endet nicht");
}
const start = (room, now = T0 + 1000) => R.applyPatch(room, R.startRoundPatch(room, now, { listId: "bl-punkte", target: TARGET }));
const answer = (room, uid, name, now) => { const r = R.tryAnswer(room, uid, name, now); assert.ok(r.ok, `${uid}: ${r.error}`); return R.applyPatch(room, r.patch); };
const readyAll = (room, ids) => R.applyPatch(room, Object.fromEntries(ids.map(id => ["players/" + id + "/ready", true])));

t("Raum anlegen: Einstellungen werden bereinigt", () => {
  const room = R.newRoom({ uid: "h", name: " Anna ", settings: { mode: "quatsch", rounds: 7, limit: 45 }, now: T0 });
  assert.strictEqual(room.settings.mode, "leben");
  assert.strictEqual(room.settings.rounds, 10);
  assert.strictEqual(room.settings.limit, 0);
  assert.strictEqual(room.players.h.name, "Anna");
  assert.strictEqual(room.state, "lobby");
});

t("Beitritt: gleicher Name, volle Lobby, laufendes Spiel", () => {
  let room = lobby({}, ["Anna", "Ben"]);
  assert.strictEqual(R.canJoin(room, "x", "ben").error, "name_taken");
  assert.strictEqual(R.canJoin(room, "x", "  ").error, "bad_name");
  assert.strictEqual(R.canJoin(room, "x", "A".repeat(21)).error, "bad_name");
  for (let i = 0; i < 6; i++) room = R.applyPatch(room, R.joinPatch("q" + i, "Spieler" + i, T0 + 500 + i));
  assert.strictEqual(R.playerIds(room).length, R.MAX_PLAYERS);
  assert.strictEqual(R.canJoin(room, "z", "Neu").error, "full");
  const started = start(lobby({}));
  assert.strictEqual(R.canJoin(started, "z", "Neu").error, "started");
  assert.deepStrictEqual(R.canJoin(started, "p1", "Ben"), { ok: true, rejoin: true });   // zurück nach Abbruch
});

t("Start: Reihenfolge, Leben und Countdown 3, 2, 1", () => {
  const room = start(lobby({ mode: "leben" }));
  assert.strictEqual(room.state, "round");
  assert.deepStrictEqual(room.round.order, ["h", "p1", "p2"]);
  assert.deepStrictEqual(room.scores.p1, { lives: G.LIVES, points: 0 });
  assert.strictEqual(R.phaseFor(room, "p1", T0 + 1000).phase, "countdown");
  assert.strictEqual(R.phaseFor(room, "p1", room.round.startAt - 2500).seconds, 3);
  assert.strictEqual(R.phaseFor(room, "p1", room.round.startAt - 1500).seconds, 2);
  assert.strictEqual(R.phaseFor(room, "p1", room.round.startAt - 500).seconds, 1);
  assert.strictEqual(R.phaseFor(room, "p1", room.round.startAt).phase, "input");
  assert.strictEqual(R.tryAnswer(room, "h", BEST, room.round.startAt - 1).error, "closed");   // vor dem Countdown-Ende keine Eingabe
});

t("Wer zuerst bestätigt, behält den Namen (auch bei Schreibvarianten)", () => {
  let room = start(lobby({}));
  const at = room.round.startAt + 500;
  room = answer(room, "h", BEST, at);
  const second = R.tryAnswer(room, "p1", BEST.toUpperCase(), at + 5);
  assert.strictEqual(second.error, "taken");
  assert.strictEqual(R.tryAnswer(room, "h", NEAR, at + 10).error, "answered");        // nur eine Antwort je Spieler
  assert.ok(R.tryAnswer(room, "p1", NEAR, at + 10).ok);
  assert.strictEqual(R.tryAnswer(room, "zz", NEAR, at).error, "not_in_round");
});

t("Alle geantwortet: sofort auflösen, nur der Entfernteste verliert ein Leben", () => {
  let room = start(lobby({ mode: "leben" }));
  const at = room.round.startAt + 1000;
  room = answer(room, "h", BEST, at); room = answer(room, "p1", NEAR, at + 1); room = answer(room, "p2", FAR, at + 2);
  assert.strictEqual(R.hostStep(room, at + 3).type, "resolve");
  room = hostRun(room, at + 3);
  assert.strictEqual(room.state, "reveal");
  assert.deepStrictEqual(room.result.losers, ["p2"]);
  assert.strictEqual(room.scores.p2.lives, G.LIVES - 1);
  assert.strictEqual(room.scores.h.lives, G.LIVES);
  assert.ok(room.players.h.ready === false);
});

t("Fehlt nur noch einer: 30-Sekunden-Timer, danach zählt er als nicht in der Liste", () => {
  let room = start(lobby({ mode: "leben" }));
  const at = room.round.startAt + 1000;
  room = answer(room, "h", BEST, at); room = answer(room, "p1", NEAR, at + 1);
  const step = R.hostStep(room, at + 2);
  assert.deepStrictEqual(step, { type: "setDeadline", at: at + 2 + R.STRAGGLER_MS });
  room = hostRun(room, at + 2);
  assert.strictEqual(room.round.deadline, at + 2 + R.STRAGGLER_MS);
  assert.strictEqual(R.hostStep(room, at + 20_000), null);                              // noch Zeit
  assert.ok(R.tryAnswer(room, "p2", FAR, at + 29_000).ok);                              // knapp rechtzeitig
  assert.strictEqual(R.tryAnswer(room, "p2", FAR, at + 2 + R.STRAGGLER_MS).error, "closed");
  room = hostRun(room, at + 2 + R.STRAGGLER_MS + R.GRACE_MS);
  assert.strictEqual(room.state, "reveal");
  assert.deepStrictEqual(room.result.losers, ["p2"]);
  const row = room.result.rows.find(x => x.id === "p2");
  assert.strictEqual(row.name, null);
  assert.strictEqual(row.listed, false);
  assert.strictEqual(row.effRank, list.entries.length + 1);
});

t("Zeitlimit: niemand antwortet = alle gleich weit weg, keiner verliert; eine Antwort = die anderen verlieren", () => {
  let room = start(lobby({ mode: "leben", limit: 15 }));
  const end = room.round.endAt;
  assert.strictEqual(end, room.round.startAt + 15_000);
  assert.strictEqual(R.hostStep(room, end - 1000), null);
  const all = hostRun(room, end + R.GRACE_MS);
  assert.strictEqual(all.result.allEqual, true);
  assert.deepStrictEqual(all.result.losers, []);
  assert.strictEqual(all.scores.h.lives, G.LIVES);
  room = answer(room, "h", BEST, room.round.startAt + 2000);
  room = hostRun(room, end + R.GRACE_MS);
  assert.deepStrictEqual(room.result.losers.sort(), ["p1", "p2"]);
  assert.strictEqual(R.phaseFor(start(lobby({ limit: 30 })), "h", T0 + 1000 + R.COUNTDOWN_MS + 5000).left, 25_000);
});

t("Nächste Runde: erst wenn alle Online-Spieler bereit sind; Offline blockiert nicht", () => {
  let room = start(lobby({ mode: "punkte", rounds: 5 }));
  const at = room.round.startAt + 500;
  ["h", "p1", "p2"].forEach((id, i) => { room = answer(room, id, [BEST, NEAR, FAR][i], at + i); });
  room = hostRun(room, at + 5);
  assert.strictEqual(room.state, "reveal");
  assert.strictEqual(R.hostStep(room, at + 100), null);
  room = readyAll(room, ["h", "p1"]);
  assert.strictEqual(R.hostStep(room, at + 200), null);                                // Chris fehlt noch
  const offline = R.applyPatch(room, { "players/p2/online": false });
  assert.deepStrictEqual(R.hostStep(offline, at + 300), { type: "startRound" });       // Offline-Spieler wird nicht abgewartet
  room = readyAll(room, ["p2"]);
  room = hostRun(room, at + 400);
  assert.strictEqual(room.state, "round");
  assert.strictEqual(room.round.n, 2);
  assert.strictEqual(room.round.startAt, at + 400 + R.COUNTDOWN_MS);
  assert.ok(Object.values(room.players).every(p => p.ready === false));
});

t("Punkte-Modus: nach der eingestellten Rundenzahl ist Schluss, die wenigsten Punkte gewinnen", () => {
  let room = start(lobby({ mode: "punkte", rounds: 5 }));
  let now = room.round.startAt + 500;
  for (let r = 1; r <= 5; r++) {
    const guess = { h: list.entries[10 + 3 + r][0], p1: list.entries[10 + r][0], p2: list.entries[list.entries.length - r][0] };
    for (const id of ["h", "p1", "p2"]) room = answer(room, id, guess[id], now);
    room = hostRun(room, now + 10);
    if (r < 5) { assert.strictEqual(room.state, "reveal"); room = readyAll(room, ["h", "p1", "p2"]); room = hostRun(room, now + 20, TARGET); now = room.round.startAt + 500; }
  }
  assert.strictEqual(room.state, "over");
  assert.strictEqual(room.round.n, 5);
  const totals = { h: room.scores.h.points, p1: room.scores.p1.points, p2: room.scores.p2.points };
  assert.ok(totals.p2 > totals.p1, JSON.stringify(totals));
  assert.ok(G.winnersByPoints(totals).length >= 1);
});

t("Leben-Modus: Spiel endet, wenn nur noch einer übrig ist", () => {
  let room = start(lobby({ mode: "leben" }, ["Anna", "Ben"]));
  let now = room.round.startAt + 500;
  let rounds = 0;
  while (room.state !== "over" && rounds < 10) {
    room = answer(room, "h", BEST, now); room = answer(room, "p1", FAR, now + 1);
    room = hostRun(room, now + 5); rounds++;
    if (room.state === "reveal") { room = readyAll(room, ["h", "p1"]); room = hostRun(room, now + 10); now = room.round.startAt + 500; }
  }
  assert.strictEqual(rounds, G.LIVES);
  assert.strictEqual(room.state, "over");
  assert.strictEqual(room.scores.p1.lives, 0);
  assert.strictEqual(room.scores.h.lives, G.LIVES);
  assert.deepStrictEqual(R.activeIds(room), ["h"]);
});

t("Ausgeschiedene spielen nicht mehr mit, sehen aber zu", () => {
  let room = start(lobby({ mode: "leben" }));
  room = R.applyPatch(room, { "scores/p2/lives": 0, state: "reveal" });
  room = readyAll(room, ["h", "p1"]);
  assert.deepStrictEqual(R.hostStep(room, T0 + 99999), { type: "startRound" });
  room = hostRun(room, T0 + 99999);
  assert.deepStrictEqual(room.round.order, ["h", "p1"]);
  assert.strictEqual(R.phaseFor(room, "p2", room.round.startAt + 10).phase, "watching");
});

t("Host-Wechsel: der am längsten dabei ist und online ist, übernimmt", () => {
  let room = lobby({}, ["Anna", "Ben", "Chris"]);
  assert.strictEqual(R.hostCandidate(room), null);
  room = R.applyPatch(room, { "players/h/online": false });
  assert.strictEqual(R.hostCandidate(room), "p1");
  room = R.applyPatch(room, { host: "p1", "players/p1/online": false });
  assert.strictEqual(R.hostCandidate(room), "p2");
  room = R.applyPatch(room, { "players/p2/online": false });
  assert.strictEqual(R.hostCandidate(room), null);                                      // niemand online
});

t("Anzeige-Phasen: Eingabe, Warten mit Restzeit, Auflösung, Ende", () => {
  let room = start(lobby({ mode: "leben", limit: 30 }));
  const at = room.round.startAt + 2000;
  assert.strictEqual(R.phaseFor(room, "h", at).phase, "input");
  assert.strictEqual(R.phaseFor(room, "h", at).left, 28_000);
  room = answer(room, "h", BEST, at);
  const w = R.phaseFor(room, "h", at + 1);
  assert.strictEqual(w.phase, "waiting");
  assert.deepStrictEqual(w.pending.sort(), ["p1", "p2"]);
  room = answer(room, "p1", NEAR, at + 2); room = answer(room, "p2", FAR, at + 3);
  room = hostRun(room, at + 4);
  assert.deepStrictEqual(R.phaseFor(room, "h", at + 5), { phase: "reveal", ready: false });
  assert.deepStrictEqual(R.phaseFor(R.applyPatch(room, { state: "over" }), "h", at + 5), { phase: "over" });
});

t("Host-Wechsel durch ausbleibenden Herzschlag (Handy gesperrt, Verbindung wirkt noch offen)", () => {
  let room = lobby({}, ["Anna", "Ben", "Chris"]);
  room = R.applyPatch(room, { hostBeat: T0 });
  assert.strictEqual(R.hostCandidate(room, T0 + 5000), null);                          // Herzschlag frisch
  assert.strictEqual(R.hostCandidate(room, T0 + R.HOST_STALE_MS), null);               // genau an der Grenze noch nicht
  assert.strictEqual(R.hostCandidate(room, T0 + R.HOST_STALE_MS + 1), "p1");           // ausgeblieben: der Nächste übernimmt
  assert.strictEqual(R.hostCandidate(room), null);                                      // ohne Zeitangabe zählt nur "online"
  const noBeat = R.applyPatch(room, { hostBeat: null });
  assert.strictEqual(R.hostCandidate(noBeat, T0 + 999999), null);                       // noch nie ein Herzschlag: nicht vorschnell
  const p1gone = R.applyPatch(room, { "players/p1/online": false });
  assert.strictEqual(R.hostCandidate(p1gone, T0 + 20000), "p2");                        // Offline-Spieler kommen nicht infrage
  const back = R.applyPatch(room, { hostBeat: T0 + 19000 });
  assert.strictEqual(R.hostCandidate(back, T0 + 20000), null);                          // Host ist zurück: kein Wechsel
});

const T = require("../app/tenable.js");
const tlist = { entries: Array.from({ length: 20 }, (_, i) => ["N" + (i + 1), 100 - i, i + 1]) };
const startT = (match) => {
  const room = lobby({ mode: "tenable" }, ["Anna", "Ben"]);
  return R.applyPatch(room, R.tenableStartPatch(room, T0, tlist, "x", match || null, () => 0));
};
const say = (room, uid, name, at) => R.applyPatch(room, { ["round/answers/" + uid]: { name, at } });
const step = (room, now) => { const p = R.tenableStep(room, tlist, now); return p ? R.applyPatch(room, p) : room; };

t("Tenable-Raum: höchstens zwei Spieler, Modus wird übernommen", () => {
  const room = lobby({ mode: "tenable" }, ["Anna", "Ben"]);
  assert.strictEqual(room.settings.mode, "tenable");
  assert.strictEqual(R.canJoin(room, "x", "Chris").error, "full2");
});

t("Tenable online: Countdown, dann nur wer dran ist; Treffer gibt weiter", () => {
  let room = startT();
  const go = T0 + R.COUNTDOWN_MS;
  assert.strictEqual(room.state, "tenable");
  assert.strictEqual(R.phaseFor(room, "h", T0).phase, "countdown");
  assert.strictEqual(R.phaseFor(room, "h", go).phase, "tenable");
  assert.deepStrictEqual(R.hostStep(room, go), { type: "tenable" });
  room = say(room, "p1", "N1", go + 100);                       // nicht dran
  room = step(room, go + 200);
  assert.strictEqual(room.round, undefined);
  assert.strictEqual(R.tenableGame(room, tlist).found.length, 0);
  room = say(room, "h", "N1", go + 1000);
  room = step(room, go + 1500);
  const g = R.tenableGame(room, tlist);
  assert.strictEqual(g.turn, 1);
  assert.strictEqual(g.left[0], T.TIME_MS - 1000);              // Absendezeit zählt, nicht die Auswertung
  assert.strictEqual(room.tenable.note.res, "treffer");
});

t("Tenable online: Zeitablauf beendet das Spiel, beide bereit = nächstes Spiel, Beginner wechselt", () => {
  let room = startT();
  const go = T0 + R.COUNTDOWN_MS;
  room = step(say(room, "h", "N1", go + 10), go + 20);
  assert.strictEqual(R.tenableStep(room, tlist, go + 5000), null);
  room = step(room, go + 20 + T.TIME_MS + R.GRACE_MS + 10);
  assert.strictEqual(room.state, "tend");
  assert.strictEqual(room.tenable.winner, 0);
  assert.deepStrictEqual(room.tenable.match.wins, [1, 0]);
  assert.strictEqual(room.tenable.match.starter, 1);
  assert.strictEqual(R.hostStep(room, go), null);
  room = R.applyPatch(room, { "players/h/ready": true, "players/p1/ready": true });
  assert.deepStrictEqual(R.hostStep(room, go), { type: "tenableNext" });
  room = R.applyPatch(room, R.tenableStartPatch(room, go + 400000, tlist, "x", room.tenable.match));
  assert.strictEqual(room.tenable.game.turn, 1);
  assert.deepStrictEqual(room.tenable.match.wins, [1, 0]);
});

t("Tenable online: leere Listen fehlen in der Datenbank, der Stand bleibt lesbar", () => {
  const room = startT();
  delete room.tenable.game.found; delete room.tenable.game.misses; delete room.tenable.game.reason; delete room.tenable.game.failed;
  const g = R.tenableGame(room, tlist);
  assert.deepStrictEqual([g.found, g.misses, g.reason, g.failed], [[], [], null, null]);
});

t("Beim Start offline, ab Runde 2 zurück: bekommt Leben bzw. Punktestand, und die Auswertung läuft", () => {
  for (const mode of ["leben", "punkte"]) {
    let room = lobby({ mode });
    room = R.applyPatch(room, { "players/p2/online": false });
    room = start(room);
    assert.deepStrictEqual(room.round.order, ["h", "p1"]);
    let now = T0 + 10000;
    room = answer(room, "h", BEST, now);
    room = answer(room, "p1", NEAR, now);
    room = hostRun(room, now);
    assert.strictEqual(room.state, "reveal");
    room = R.applyPatch(room, { "players/p2/online": true });
    room = readyAll(room, ["h", "p1", "p2"]);
    room = hostRun(room, now + 1000);
    assert.deepStrictEqual(room.round.order, ["h", "p1", "p2"]);
    if (mode === "leben") assert.strictEqual(room.scores.p2.lives, G.LIVES);
    else assert.strictEqual(room.scores.p2.points, room.scores.p1.points);   // kein Vorteil durch Verpassen
    now += 10000;
    room = answer(room, "h", BEST, now);
    room = answer(room, "p1", NEAR, now);
    room = answer(room, "p2", FAR, now);
    room = hostRun(room, now);
    assert.strictEqual(room.state, "reveal");
    if (mode === "leben") assert.strictEqual(room.scores.p2.lives, G.LIVES - 1);
  }
});

t("Hängender Raum ohne Eintrag für einen Mitspieler wird trotzdem aufgelöst", () => {
  let room = start(lobby({ mode: "leben" }));
  room = R.applyPatch(room, { "scores/p2": null });
  const now = T0 + 10000;
  room = answer(room, "h", BEST, now);
  room = answer(room, "p1", NEAR, now);
  room = answer(room, "p2", FAR, now);
  room = hostRun(room, now);
  assert.strictEqual(room.state, "reveal");
  assert.strictEqual(room.scores.p2.lives, G.LIVES - 1);
});

console.log(`\n${n} Tests bestanden`);
