/* Spielregeln für "Fußball Tenable" (Testmodus), ohne DOM, damit sie mit Node getestet werden können.
 * Alle Zeiten in Millisekunden; die Uhr rechnet mit Zeitstempeln, nicht mit Zählern (Handys pausieren Timer im Hintergrund). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Tenable = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const TIME_MS = 180000, LIVES = 3, SIZE = 10, GAMES = 7, WINS = 4;

  /** Die Top 10 einer Liste, oder null, wenn Platz 10 durch Gleichstand nicht eindeutig ist.
   *  Mengen ohne Reihenfolge (list.set, z. B. Brüderpaare): alle richtigen Antworten, gesucht sind beliebige 10. */
  function top10(list) {
    if (list.set) return list.entries.length >= SIZE ? list.entries : null;
    const top = list.entries.filter(e => e[2] <= SIZE);
    return top.length === SIZE ? top : null;
  }

  /** Neues Spiel. players: 1 (solo) oder 2 (Duell), starter: Index des Beginners. */
  function create(list, players, starter, now) {
    const top = top10(list);
    if (!top) return null;
    return { top, players, turn: starter || 0, since: now, found: [], misses: [],
             left: Array(players).fill(TIME_MS), lives: Array(players).fill(LIVES), over: false, reason: null, failed: null };
  }

  /** Restzeit von Spieler i; nur die Uhr des Spielers, der dran ist, läuft. */
  function remaining(g, i, now) {
    // Math.max: vor dem Start (Countdown) liegt "since" in der Zukunft, dann läuft noch nichts
    return Math.max(0, g.left[i] - (!g.over && i === g.turn ? Math.max(0, now - g.since) : 0));
  }

  function finish(g, reason, now) {
    g.left[g.turn] = remaining(g, g.turn, now);
    g.over = true; g.reason = reason; g.failed = reason === "alle" ? null : g.turn;
  }

  /** Prüft, ob die Zeit abgelaufen ist. Rückgabe: true, wenn dadurch das Spiel endet. */
  function tick(g, now) {
    if (g.over || remaining(g, g.turn, now) > 0) return false;
    finish(g, "zeit", now);
    return true;
  }

  /** Eine Antwort des Spielers, der dran ist.
   *  Rückgabe: "treffer" (Zug geht weiter an den anderen), "falsch" (ein Leben weg, Uhr läuft weiter),
   *  "doppelt" (schon genannt, kostet nichts) oder "vorbei". */
  function guess(g, name, now) {
    if (g.over || tick(g, now)) return "vorbei";
    if (g.found.some(f => f.name === name) || g.misses.includes(name)) return "doppelt";
    if (g.top.some(e => e[0] === name)) {
      g.found.push({ name, by: g.turn });
      if (g.found.length === SIZE) finish(g, "alle", now);
      else if (g.players > 1) {
        g.left[g.turn] = remaining(g, g.turn, now);
        g.turn = 1 - g.turn; g.since = now;
      }
      return "treffer";
    }
    g.misses.push(name);
    g.lives[g.turn]--;
    if (g.lives[g.turn] <= 0) finish(g, "leben", now);
    return "falsch";
  }

  /** Aufgeben: der Spieler am Zug scheidet aus. */
  function giveUp(g, now) { if (!g.over) finish(g, "aufgabe", now); }

  const counts = g => Array.from({ length: g.players }, (_, i) => g.found.filter(f => f.by === i).length);

  /** Sieger eines Duells: wer mehr Namen genannt hat; gleich viele = null (Unentschieden).
   *  Weil der Zug nur nach einem Treffer wechselt, hat der Ausgeschiedene nie mehr Namen als der andere. */
  function winner(g) {
    const [a, b] = counts(g);
    return a > b ? 0 : b > a ? 1 : null;
  }

  /** Best of 7: wer zuerst 4 Spiele gewinnt; nach 7 Spielen sonst wer mehr hat. Unentschieden geben keinen Punkt. */
  function newMatch(starter) { return { wins: [0, 0], draws: 0, played: 0, starter: starter || 0 }; }
  function addResult(m, w) {
    if (w === null) m.draws++; else m.wins[w]++;
    m.played++;
    m.starter = 1 - m.starter;          // der Beginner wechselt jedes Spiel ab
    return m;
  }
  const matchOver = m => Math.max(...m.wins) >= WINS || m.played >= GAMES;
  const matchWinner = m => (m.wins[0] > m.wins[1] ? 0 : m.wins[1] > m.wins[0] ? 1 : null);

  /** "2:05" */
  function clock(ms) {
    const s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }

  return { TIME_MS, LIVES, SIZE, GAMES, WINS, top10, create, remaining, tick, guess, giveUp, counts, winner,
           newMatch, addResult, matchOver, matchWinner, clock };
});
