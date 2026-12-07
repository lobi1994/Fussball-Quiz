/* Spielregeln eines Online-Raums, ohne Netzwerk und ohne Oberfläche (testbar mit Node).
 *
 * Ein Raum ist ein einfaches Objekt (so liegt es später auch in der Datenbank):
 *   { created, host, state: "lobby"|"round"|"reveal"|"over",
 *     settings: { mode, rounds, limit, diffs, comps },
 *     players: { uid: { name, joined, online, ready } },
 *     scores:  { uid: { lives, points } },                  // nur der Host schreibt
 *     round:   { n, listId, target, order[], startAt, endAt, deadline, answers{uid:{name,at}}, claims{key:uid} },
 *     result:  { rows[], losers[], allEqual } }
 * Der Host (ein Handy) ruft hostStep() auf und führt die Rückgabe aus. Alle Änderungen sind "Patches":
 * { "pfad/im/raum": wert }, wert null = löschen.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./game.js"), require("./tenable.js"));
  else root.Room = factory(root.Game, root.Tenable);
})(typeof self !== "undefined" ? self : this, function (G, T) {
  const MAX_PLAYERS = 8;
  const MODES = ["leben", "punkte", "tenable"];
  const NAME_MAX = 20;
  const COUNTDOWN_MS = 3500;     // 3, 2, 1 nachdem alle "bereit" gedrückt haben
  const STRAGGLER_MS = 30000;    // fehlt nur noch einer: so lange hat er noch
  const HOST_STALE_MS = 12000;   // so lange darf der Herzschlag des Hosts ausbleiben, bevor ein anderer übernimmt
  const GRACE_MS = 1500;         // Puffer für Verzögerung im Netz, bevor aufgelöst wird
  const LIMITS = [0, 15, 30, 60];
  const ROUNDS = [5, 10, 15, 20];

  /* ---------- Hilfen ---------- */
  const arr = x => (x && typeof x === "object" ? Object.keys(x) : []);
  const playerIds = room => arr(room.players).sort((a, b) =>
    (room.players[a].joined - room.players[b].joined) || (a < b ? -1 : 1));
  const isOnline = (room, id) => !!room.players[id] && room.players[id].online !== false;
  /** Im Leben-Modus: noch Leben übrig. Vor der ersten Runde gibt es noch keine Einträge, dann sind alle dabei. */
  const isAlive = (room, id) => {
    const sc = room.scores && room.scores[id];
    return room.settings.mode !== "leben" || !sc || sc.lives > 0;
  };
  /** Wer in der nächsten Runde mitspielt: online und (im Leben-Modus) noch mit Leben. */
  const activeIds = room => playerIds(room).filter(id => isOnline(room, id) && isAlive(room, id));
  const claimKey = name => G.norm(String(name)).replace(/ /g, "_").slice(0, 60);
  const validName = n => typeof n === "string" && n.trim().length >= 1 && n.trim().length <= NAME_MAX;

  function setPath(obj, path, value) {
    const keys = path.split("/");
    let o = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      if (o[keys[i]] == null || typeof o[keys[i]] !== "object") o[keys[i]] = {};
      o = o[keys[i]];
    }
    const last = keys[keys.length - 1];
    if (value === null || value === undefined) delete o[last]; else o[last] = value;
  }
  /** Wendet einen Patch auf eine Kopie des Raums an (so verhält sich auch die Datenbank). */
  function applyPatch(room, patch) {
    const r = JSON.parse(JSON.stringify(room));
    for (const [k, v] of Object.entries(patch)) setPath(r, k, v === undefined ? null : JSON.parse(JSON.stringify(v)));
    return r;
  }

  /* ---------- Raum anlegen, beitreten ---------- */
  function newRoom({ uid, name, settings, now }) {
    const s = settings || {};
    return {
      created: now, host: uid, state: "lobby",
      settings: {
        mode: MODES.includes(s.mode) ? s.mode : "leben",
        rounds: ROUNDS.includes(s.rounds) ? s.rounds : 10,
        limit: LIMITS.includes(s.limit) ? s.limit : 0,
        diffs: Array.isArray(s.diffs) ? s.diffs : [1, 2, 3],
        comps: Array.isArray(s.comps) ? s.comps : [],
      },
      players: { [uid]: { name: name.trim(), joined: now, online: true, ready: false } },
      scores: {}, round: null, result: null,
    };
  }

  /** Prüft einen Beitritt; Rückgabe { ok } oder { ok:false, error }. */
  function canJoin(room, uid, name) {
    if (room.players && room.players[uid]) return { ok: true, rejoin: true };           // zurück nach Verbindungsabbruch
    if (!validName(name)) return { ok: false, error: "bad_name" };
    if (room.state !== "lobby") return { ok: false, error: "started" };
    if (room.settings.mode === "tenable" && playerIds(room).length >= 2) return { ok: false, error: "full2" };
    if (playerIds(room).length >= MAX_PLAYERS) return { ok: false, error: "full" };
    const n = name.trim().toLowerCase();
    if (playerIds(room).some(id => room.players[id].name.toLowerCase() === n)) return { ok: false, error: "name_taken" };
    return { ok: true };
  }
  const joinPatch = (uid, name, now) => ({ ["players/" + uid]: { name: name.trim(), joined: now, online: true, ready: false } });

  /** Startstand für alle in `ids`, die noch keinen haben (z. B. beim Spielstart kurz offline).
   *  Leben-Modus: volle Leben. Punkte-Modus: so viele Punkte wie der bisher Schlechteste, damit Verpassen nichts bringt. */
  function missingScores(room, ids) {
    const have = room.scores || {};
    const worst = Math.max(0, ...Object.values(have).map(s => s.points || 0));
    return Object.fromEntries(ids.filter(id => !have[id]).map(id => [id, { lives: G.LIVES, points: worst }]));
  }

  /* ---------- Runde starten (Host) ---------- */
  /** pick = { listId, target }, vom Host gewählt (Liste zufällig, Rang mit drawRank). */
  function startRoundPatch(room, now, pick) {
    const ids = activeIds(room);
    const n = (room.round ? room.round.n : 0) + 1;
    const startAt = now + COUNTDOWN_MS, limit = room.settings.limit;
    const patch = {
      state: "round", result: null,
      round: { n, listId: pick.listId, target: pick.target, order: ids, startAt,
               endAt: limit ? startAt + limit * 1000 : null, deadline: null, answers: {}, claims: {} },
    };
    for (const id of playerIds(room)) patch["players/" + id + "/ready"] = false;
    const fresh = missingScores(n === 1 ? { ...room, scores: {} } : room, ids);
    for (const id of Object.keys(fresh)) patch["scores/" + id] = fresh[id];
    return patch;
  }

  /* ---------- Antworten ---------- */
  const pendingIds = room => {
    const r = room.round, a = (r && r.answers) || {};
    return r ? r.order.filter(id => isOnline(room, id) && !a[id]) : [];
  };

  /** Ist die Eingabe gerade offen? (nach dem Countdown, vor Ablauf von Limit bzw. 30-Sekunden-Timer) */
  function isOpen(room, now) {
    const r = room.round;
    if (room.state !== "round" || !r || now < r.startAt) return false;
    if (r.endAt && now >= r.endAt) return false;
    if (r.deadline && now >= r.deadline) return false;
    return true;
  }

  /**
   * Antwort abgeben. Wer zuerst bestätigt, behält den Namen (in der Datenbank eine Transaktion auf claims/<key>).
   * Rückgabe { ok, patch } oder { ok:false, error: "closed" | "not_in_round" | "answered" | "taken" }.
   */
  function tryAnswer(room, uid, name, now) {
    const r = room.round;
    if (!isOpen(room, now)) return { ok: false, error: "closed" };
    if (!r.order.includes(uid)) return { ok: false, error: "not_in_round" };
    if ((r.answers || {})[uid]) return { ok: false, error: "answered" };
    const key = claimKey(name);
    if ((r.claims || {})[key] && r.claims[key] !== uid) return { ok: false, error: "taken" };
    return { ok: true, patch: { ["round/claims/" + key]: uid, ["round/answers/" + uid]: { name: String(name), at: now } } };
  }

  /* ---------- Fußball Tenable online (zu zweit) ----------
   * state "tenable" (Spiel läuft) und "tend" (Spiel vorbei). room.tenable = { listId, order[2], match, game, note, winner }.
   * Wer dran ist, schreibt seine Antwort nach round/answers/<uid>; der Host wertet sie aus und leert "round". */
  const vals = x => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.values(x) : []);

  /** Spielstand aus der Datenbank (leere Listen und null fehlen dort) in die Form von tenable.js bringen. */
  function tenableGame(room, list) {
    const g = room.tenable.game;
    return { ...g, top: list ? T.top10(list) : [], found: vals(g.found).slice(), misses: vals(g.misses).slice(),
             left: vals(g.left).slice(), lives: vals(g.lives).slice(), over: !!g.over, reason: g.reason || null,
             failed: g.failed === undefined ? null : g.failed };
  }
  const stored = g => { const { top, ...rest } = g; return rest; };

  /** Neues Spiel; match = bisheriger Stand (null = neues Match mit zufälligem Beginner). */
  function tenableStartPatch(room, now, list, listId, match, rnd) {
    const order = activeIds(room).slice(0, 2);
    const m = match || T.newMatch((rnd || Math.random)() < 0.5 ? 0 : 1);
    const game = stored(T.create(list, 2, m.starter, now + COUNTDOWN_MS));
    const patch = { state: "tenable", round: null, result: null, scores: null,
                    tenable: { listId, order, match: m, game, note: null, winner: null } };
    for (const id of playerIds(room)) patch["players/" + id + "/ready"] = false;
    return patch;
  }

  /** Host: Antwort auswerten bzw. Zeitablauf feststellen. Rückgabe Patch oder null (nichts zu tun). */
  function tenableStep(room, list, now) {
    if (room.state !== "tenable") return null;
    const t = room.tenable, g = tenableGame(room, list), order = vals(t.order);
    const answers = (room.round && room.round.answers) || null;
    if (now < g.since) return answers ? { round: null } : null;
    const a = answers && answers[order[g.turn]];
    const patch = {};
    if (a) {
      const by = g.turn;
      const res = T.guess(g, String(a.name), Math.min(Math.max(a.at, g.since), now));   // Zeitpunkt des Absendens zählt
      patch["tenable/note"] = { by, name: String(a.name), res };
    } else if (!T.tick(g, now - GRACE_MS)) {                       // kurzer Puffer für Antworten, die noch unterwegs sind
      return answers ? { round: null } : null;
    }
    patch.round = null;
    patch["tenable/game"] = stored(g);
    if (g.over) {
      const w = T.winner(g), m = JSON.parse(JSON.stringify(t.match));
      m.wins = vals(m.wins);
      patch["tenable/match"] = T.addResult(m, w);
      patch["tenable/winner"] = w === null ? -1 : w;
      patch.state = "tend";
      for (const id of playerIds(room)) patch["players/" + id + "/ready"] = false;
    }
    return patch;
  }

  /* ---------- Ablauf, den der Host steuert ---------- */
  /**
   * Was muss der Host jetzt tun? Rückgabe null oder
   *   { type: "startRound" } | { type: "setDeadline", at } | { type: "resolve" }
   */
  function hostStep(room, now) {
    if (room.state === "tenable") return { type: "tenable" };
    if (room.state === "tend") {
      const order = vals(room.tenable.order);
      return order.length === 2 && order.every(id => room.players[id] && isOnline(room, id) && room.players[id].ready)
        ? { type: "tenableNext" } : null;
    }
    if (room.state === "reveal") {
      const act = activeIds(room);
      return act.length >= 2 && act.every(id => room.players[id].ready) ? { type: "startRound" } : null;
    }
    if (room.state !== "round") return null;
    const r = room.round;
    if (now < r.startAt) return null;
    const pend = pendingIds(room);
    if (pend.length === 0) return { type: "resolve" };
    if (r.endAt && now >= r.endAt + GRACE_MS) return { type: "resolve" };
    if (r.deadline && now >= r.deadline + GRACE_MS) return { type: "resolve" };
    if (!r.deadline && pend.length === 1 && r.order.length > 1) {      // nur noch einer fehlt: 30 Sekunden
      const at = now + STRAGGLER_MS;
      return { type: "setDeadline", at: r.endAt ? Math.min(at, r.endAt) : at };
    }
    return null;
  }

  /** Rechnet die Runde aus (gleiche Regeln wie im Ein-Handy-Modus) und liefert den Patch. */
  function resolvePatch(room, list) {
    const r = room.round, a = r.answers || {};
    const guesses = {};
    for (const id of r.order) guesses[id] = (a[id] && a[id].name) || null;     // keine Antwort = nicht in der Liste
    const res = G.resolveRound(list, r.target, guesses);
    const patch = {};
    // ohne Eintrag für jeden Mitspieler bliebe die Auswertung hängen
    const scores = Object.assign(JSON.parse(JSON.stringify(room.scores || {})), missingScores(room, r.order));
    if (room.settings.mode === "leben") {
      const lives = {}; for (const id of Object.keys(scores)) lives[id] = scores[id].lives;
      const next = G.applyLosses(lives, res.losers);
      for (const id of Object.keys(next)) scores[id].lives = next[id];
    } else {
      const totals = {}; for (const id of Object.keys(scores)) totals[id] = scores[id].points;
      const next = G.addPoints(totals, res.rows);
      for (const id of Object.keys(next)) scores[id].points = next[id];
    }
    for (const id of Object.keys(scores)) patch["scores/" + id] = scores[id];
    const over = room.settings.mode === "leben"
      ? Object.keys(scores).filter(id => scores[id].lives > 0).length <= 1
      : r.n >= room.settings.rounds;
    patch.state = over ? "over" : "reveal";
    patch.result = {
      rows: res.rows.map(x => ({ id: x.id, name: x.name, rank: x.rank, value: x.value, listed: x.listed, effRank: x.effRank,
                                 dist: x.dist, points: x.points, loses: !!x.loses })),
      losers: res.losers, allEqual: res.allEqual,
    };
    for (const id of playerIds(room)) patch["players/" + id + "/ready"] = false;
    return patch;
  }

  /** Der Host ist nicht mehr da: offline, oder sein Herzschlag (hostBeat, Serverzeit) blieb aus, z. B. Handy gesperrt
   *  oder App im Hintergrund, obwohl die Verbindung noch offen wirkt. `now` (Serverzeit) ist optional. */
  const hostGone = (room, now) => !isOnline(room, room.host) ||
    (now != null && room.hostBeat > 0 && now - room.hostBeat > HOST_STALE_MS);

  /** Wer soll Host werden? Der am längsten dabeiseiende Spieler, der online ist; null, solange der Host noch da ist. */
  function hostCandidate(room, now) {
    if (!hostGone(room, now)) return null;
    return playerIds(room).find(id => id !== room.host && isOnline(room, id)) || null;
  }

  /* ---------- Was soll die Oberfläche zeigen? ---------- */
  function phaseFor(room, uid, now) {
    const r = room.round;
    if (room.state === "lobby") return { phase: "lobby" };
    if (room.state === "over") return { phase: "over" };
    if (room.state === "tend") return { phase: "tend", ready: !!(room.players[uid] && room.players[uid].ready) };
    if (room.state === "tenable" && room.tenable) {
      const since = room.tenable.game.since, first = !vals(room.tenable.game.found).length && !vals(room.tenable.game.misses).length;
      if (first && now < since) return { phase: "countdown", seconds: Math.ceil((since - now) / 1000) };
      return { phase: "tenable" };
    }
    if (room.state === "reveal") return { phase: "reveal", ready: !!(room.players[uid] && room.players[uid].ready) };
    if (room.state === "round" && r) {
      if (now < r.startAt) return { phase: "countdown", seconds: Math.ceil((r.startAt - now) / 1000) };
      if (!r.order.includes(uid)) return { phase: "watching" };
      const end = [r.endAt, r.deadline].filter(Boolean);
      const left = end.length ? Math.max(0, Math.min(...end) - now) : null;
      if ((r.answers || {})[uid]) return { phase: "waiting", pending: pendingIds(room), left };
      if (!isOpen(room, now)) return { phase: "waiting", pending: pendingIds(room), left: 0, closed: true };   // Zeit abgelaufen, ohne Antwort
      return { phase: "input", left };
    }
    return { phase: "lobby" };
  }

  return {
    MAX_PLAYERS, NAME_MAX, COUNTDOWN_MS, STRAGGLER_MS, GRACE_MS, HOST_STALE_MS, hostGone, LIMITS, ROUNDS,
    playerIds, activeIds, pendingIds, claimKey, validName, applyPatch,
    MODES, newRoom, canJoin, joinPatch, tenableGame, tenableStartPatch, tenableStep, startRoundPatch, isOpen, tryAnswer, hostStep, resolvePatch, hostCandidate, phaseFor,
  };
});
