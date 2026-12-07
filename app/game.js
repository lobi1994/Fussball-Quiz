/* Reine Spiellogik ohne DOM, damit sie mit Node getestet werden kann.
 * Eintrag einer Liste: [name, wert, rang]. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Game = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const LIVES = 3;
  const HEAD_MAX = 120;   // "meist Rang 1-120"
  const HEAD_SHARE = 0.75;

  /** Kleinschreibung, ohne Akzente, ss statt ß. */
  function norm(s) {
    // Buchstaben ohne Zerlegung (ı, ø, ł, đ, ð, æ) vorab ersetzen, sonst fielen sie bei der Suche einfach weg
    return s.toLowerCase().replace(/ß/g, "ss").replace(/ı/g, "i").replace(/ø/g, "o").replace(/ł/g, "l")
      .replace(/[đð]/g, "d").replace(/æ/g, "ae").normalize("NFD")
      .replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  }

  /** Autovervollständigung: Spieler nur über Nachnamen (ab dem 2. Wort, bei
   *  Ein-Wort-Namen über das Wort selbst); Vereine/Nationen über jeden Wortanfang. */
  function search(pool, type, query, limit) {
    const q = norm(query);
    if (!q) return [];
    const hits = [];
    for (const name of pool) {
      const words = norm(name.replace(/\(.*\)$/, "")).split(" ");
      const cands = type === "player" && words.length > 1 ? words.slice(1) : words;
      const idx = cands.findIndex(w => w.startsWith(q));
      // mehrwortige Eingabe ("de bruyne"): gegen das Namensende prüfen
      const tail = type === "player" && words.length > 1 && q.includes(" ")
        && words.slice(1).join(" ").startsWith(q);
      if (idx >= 0 || tail) hits.push({ name, score: idx < 0 ? 0 : idx });
    }
    hits.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name, "de"));
    return hits.slice(0, limit || 8).map(h => h.name);
  }

  /** Rang eines Namens in der Liste oder null, wenn nicht enthalten. */
  function rankOf(list, name) {
    const e = list.entries.find(x => x[0] === name);
    return e ? e[2] : null;
  }

  /** Zone eines Rangs (zur Streuung über die Runden): 1-10, 11-40, 41-120, darüber. */
  function zoneOf(rank) { return rank <= 10 ? 0 : rank <= 40 ? 1 : rank <= HEAD_MAX ? 2 : 3; }

  /** Zufallsrang: nur Ränge, die in der Liste vorkommen. 75 % aus 1-120, sonst aus dem Rest.
   *  prevRank (Rang der letzten Runde, optional): der neue Rang liegt mindestens min(15, 25 % der Liste)
   *  Plätze davon entfernt und in einer anderen Zone (1-10, 11-40, 41-120, darüber), soweit die Liste das hergibt. */
  function drawRank(list, rnd, prevRank) {
    rnd = rnd || Math.random;
    const ranks = [...new Set(list.entries.map(e => e[2]))];
    let cand = ranks;
    if (prevRank) {
      const gap = Math.min(15, Math.ceil(0.25 * Math.max(...ranks)));
      const far = ranks.filter(r => Math.abs(r - prevRank) >= gap);
      const other = far.filter(r => zoneOf(r) !== zoneOf(prevRank));
      cand = other.length ? other : far.length ? far : ranks;
    }
    const head = cand.filter(r => r <= HEAD_MAX), tail = cand.filter(r => r > HEAD_MAX);
    const useHead = tail.length === 0 || (head.length > 0 && rnd() < HEAD_SHARE);
    const bucket = useHead ? head : tail;
    return bucket[Math.floor(rnd() * bucket.length)];
  }

  /** Wählt die nächste Frage. used: schon gespielte Listen-IDs (wird ergänzt, bei leerem Rest zurückgesetzt).
   *  prev: die Liste der letzten Runde (meta). Bevorzugt eine andere Liga/Wettbewerb UND einen anderen Typ
   *  (Verein/Spieler/Nation), sonst nur eine andere Liga, sonst nur anderen Typ, zuletzt egal (aber nie dieselbe Liste). */
  function pickList(pool, used, prev, rnd) {
    rnd = rnd || Math.random;
    if (!pool.length) return null;
    let fresh = pool.filter(l => !used.has(l.id));
    if (!fresh.length) { used.clear(); fresh = pool; }
    const tiers = [
      l => !prev || (l.competition !== prev.competition && l.type !== prev.type),
      l => !prev || l.competition !== prev.competition,
      l => !prev || l.type !== prev.type,
      l => !prev || l.id !== prev.id,
      () => true,
    ];
    let cand = fresh;
    for (const ok of tiers) { const c = fresh.filter(ok); if (c.length) { cand = c; break; } }
    const meta = cand[Math.floor(rnd() * cand.length)];
    used.add(meta.id);
    return meta;
  }

  /** Wer nicht in der Liste steht (oder nichts nennt), zählt als Platz Länge + 1
   *  (bei einer vollen Top-250-Liste also 251). */
  function unlistedRank(list) { return list.entries.length + 1; }

  function effectiveRank(list, name) {
    const r = name ? rankOf(list, name) : null;
    return r === null ? unlistedRank(list) : r;
  }

  const stepCache = new WeakMap();
  /** Wertstufen der Liste: absteigend sortierte, verschiedene Werte -> Stufe (0 = bester Wert). */
  function steps(list) {
    let m = stepCache.get(list);
    if (!m) {
      const vals = [...new Set(list.entries.map(e => e[1]))].sort((a, b) => b - a);
      m = { index: new Map(vals.map((v, i) => [v, i])), n: vals.length };
      stepCache.set(list, m);
    }
    return m;
  }
  /** Stufe einer Antwort; nicht in der Liste (oder keine Antwort) = eine Stufe unter dem letzten Wert. */
  function stepOf(list, name) {
    const m = steps(list), e = name ? list.entries.find(x => x[0] === name) : null;
    return e ? m.index.get(e[1]) : m.n;
  }

  /** Abstand einer Antwort zum gesuchten Rang in Wertstufen (= Strafpunkte im Punkte-Modus).
   *  Gleicher Wert wie das Ziel = 0; ein Tor weniger = 1, egal wie viele Plätze dazwischen liegen.
   *  Nicht in der Liste oder keine Antwort: Anzahl der Stufen + 1. */
  function distance(list, name, target) {
    const m = steps(list), e = name ? list.entries.find(x => x[0] === name) : null;
    if (!e) return m.n + 1;                       // nicht in der Liste / keine Antwort: immer schlechter als jede echte Antwort
    const te = list.entries.find(x => x[2] === target);
    return Math.abs(m.index.get(e[1]) - (te ? m.index.get(te[1]) : m.n));
  }

  /**
   * Wertet eine Runde aus (beide Modi nutzen dieselben Abstände).
   * guesses: { spielerId: name|null }. Rückgabe: Zeilen je Spieler, sortiert (best zuerst).
   * Leben-Modus: Wer nichts nennt oder nicht in der Liste steht, verliert immer (sobald mindestens
   * einer in der Liste steht). Sonst verlieren alle mit dem größten Abstand; sind ALLE gleich weit
   * weg, verliert niemand (gilt auch zu zweit, bei einem einzigen Spieler ebenso).
   * Punkte-Modus: points = Abstand, "nicht in der Liste"/keine Antwort kostet Länge der Liste (in Stufen) + 1, also immer mehr als jede echte Antwort.
   */
  function resolveRound(list, target, guesses) {
    const rows = Object.entries(guesses).map(([id, name]) => {
      const e = name ? list.entries.find(x => x[0] === name) : null;
      return { id, name: name || null, rank: e ? e[2] : null, value: e ? e[1] : null,
               listed: !!e, effRank: effectiveRank(list, name), dist: distance(list, name, target) };
    });
    rows.sort((a, b) => (a.listed ? 0 : 1) - (b.listed ? 0 : 1) || a.dist - b.dist);
    rows.forEach(r => { r.points = r.dist; });
    const max = Math.max(...rows.map(r => r.dist));
    const min = Math.min(...rows.map(r => r.dist));
    const allEqual = max === min;
    // Wer nichts nennt oder nicht in der Liste steht, verliert immer, sobald mindestens einer in der Liste steht.
    const someUnlisted = rows.some(r => !r.listed), someListed = rows.some(r => r.listed);
    rows.forEach(r => { r.loses = someUnlisted && someListed ? !r.listed : !allEqual && r.dist === max; });
    return { rows, losers: rows.filter(r => r.loses).map(r => r.id), allEqual };
  }

  /** Punkte-Modus: addiert die Abstände einer Runde auf die Summen. */
  function addPoints(totals, rows) {
    const next = Object.assign({}, totals);
    rows.forEach(r => { next[r.id] = (next[r.id] || 0) + r.points; });
    return next;
  }

  /** Punkte-Modus: Sieger = wenigste Punkte (bei Gleichstand mehrere). */
  function winnersByPoints(totals) {
    const ids = Object.keys(totals);
    const min = Math.min(...ids.map(id => totals[id]));
    return ids.filter(id => totals[id] === min);
  }

  /** Zieht Leben ab; gibt neue Leben-Map zurück. */
  function applyLosses(lives, losers) {
    const next = Object.assign({}, lives);
    losers.forEach(id => { next[id] = Math.max(0, next[id] - 1); });
    return next;
  }

  /** Wer noch im Spiel ist. */
  function alive(lives) { return Object.keys(lives).filter(id => lives[id] > 0); }

  /** Lösungsanzeige: Einträge mit dem gesuchten Rang plus Nachbarn (je Seite n verschiedene Ränge). */
  function solution(list, target, n) {
    n = n || 2;
    const ranks = [...new Set(list.entries.map(e => e[2]))].sort((a, b) => a - b);
    const i = ranks.indexOf(target);
    const keep = new Set(ranks.slice(Math.max(0, i - n), i + n + 1));
    return list.entries.filter(e => keep.has(e[2]));
  }

  /** Vergleichsanzeige: je Rang eine Zeile mit den ersten Namen (max. maxNames) und der Zahl der übrigen.
   *  Verhindert endlos lange Seiten, wenn sich viele Einträge einen Rang teilen. */
  function solutionGroups(list, target, n, maxNames) {
    n = n || 2; maxNames = maxNames || 5;      // Infinity = alle Namen
    const ranks = [...new Set(list.entries.map(e => e[2]))].sort((a, b) => a - b);
    const i = ranks.indexOf(target);
    const keep = ranks.slice(Math.max(0, i - n), i + n + 1);
    return keep.map(r => {
      const es = list.entries.filter(e => e[2] === r);
      return { rank: r, value: es[0][1], names: es.slice(0, maxNames).map(e => e[0]),
               more: Math.max(0, es.length - maxNames), total: es.length, hit: r === target };
    });
  }

  /* ---------- Bestenliste (Punkte-Modus, nur auf dem eigenen Gerät) ----------
   * Eintrag: { name, points, rounds, date, diffs[], comps (Anzahl), online }. Weniger Punkte ist besser. */
  const BOARD_MAX = 50;      // je Rundenzahl höchstens so viele Einträge

  const byScore = (a, b) => a.points - b.points || a.date - b.date;

  /** Fügt einen Eintrag hinzu, behält je Rundenzahl die besten BOARD_MAX. Rückgabe { list, place } (Platz unter gleicher Rundenzahl, 0 = herausgefallen). */
  function addScore(list, entry) {
    const e = { name: String(entry.name).trim().slice(0, 20), points: Math.round(entry.points), rounds: entry.rounds, date: entry.date,
                diffs: entry.diffs || [], comps: entry.comps || 0, online: !!entry.online };
    const next = (list || []).concat([e]);
    const same = next.filter(x => x.rounds === e.rounds).sort(byScore).slice(0, BOARD_MAX);
    const others = next.filter(x => x.rounds !== e.rounds);
    const place = same.indexOf(e) + 1;
    return { list: others.concat(same), place };
  }
  const topScores = (list, rounds, n) => (list || []).filter(x => x.rounds === rounds).sort(byScore).slice(0, n || 10);
  /** Bestwert (kleinste Punktzahl) eines Namens bei einer Rundenzahl oder null. */
  function bestFor(list, name, rounds) {
    const mine = (list || []).filter(x => x.rounds === rounds && x.name.toLowerCase() === String(name).trim().toLowerCase());
    return mine.length ? Math.min(...mine.map(x => x.points)) : null;
  }

  /** Listen nach Schwierigkeit und Wettbewerb filtern. */
  function filterLists(index, difficulties, competitions) {
    return index.filter(l => difficulties.includes(l.difficulty) && competitions.includes(l.competition));
  }

  /** Text zum Teilen am Spielende. o: { mode, rounds, names (Sieger), points (Punkte des Siegers/Solo), solo, draw } */
  const resultText = o => {
    const n = o.rounds + (o.rounds === 1 ? " Runde" : " Runden");
    if (o.solo) return `Fußball-Quiz: Ich habe ${o.points} Punkte in ${n} geholt (weniger ist besser). Schaffst du das besser?`;
    if (o.draw) return `Fußball-Quiz: Alle sind ausgeschieden, Unentschieden! Wer schlägt das beim nächsten Mal?`;
    const w = o.names.join(" & "), verb = o.names.length > 1 ? "gewinnen" : "gewinnt";
    return o.mode === "punkte"
      ? `Fußball-Quiz: ${w} ${verb} mit ${o.points} Punkten in ${n}. Wer kann das schlagen?`
      : `Fußball-Quiz: ${w} ${verb} das Spiel. Wer kann das schlagen?`;
  };
  return { resultText, LIVES, unlistedRank, norm, search, rankOf, effectiveRank, drawRank, pickList, distance, resolveRound,
           addPoints, winnersByPoints, applyLosses, alive, solution, solutionGroups, filterLists, addScore, topScores, bestFor, BOARD_MAX };
});
