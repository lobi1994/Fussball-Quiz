/* Firebase-Anschluss: anonyme Anmeldung und Realtime Database. Das SDK wird erst bei Bedarf von Googles Server geladen.
 * Die Spielregeln selbst stehen in room.js; hier geht es nur ums Lesen, Schreiben und Anwesenheit.
 * Anmeldung: auf echten Geräten dauerhaft (localStorage), damit man nach dem Beenden der App wieder derselbe Spieler ist.
 * Nur auf localhost gilt sie pro Tab (sessionStorage), damit zwei Tabs zwei Spieler darstellen können. */
(function () {
  const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
  const LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ";          // ohne I, O und Q (Verwechslungsgefahr)
  let fb = null, uid = null, offset = 0, code = null, presenceOff = null;

  /** Bricht einen hängenden Schritt nach 15 Sekunden ab und nennt ihn, statt ewig "Verbinde …" zu zeigen. */
  const step = (label, p) => new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error("keine Antwort bei: " + label)), 15000);
    p.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); });
  });

  /** Nur zur Fehlersuche: lässt sich eine Direktverbindung (WebSocket) zur Datenbank überhaupt öffnen? */
  const probe = () => new Promise(done => {
    let ws = null;
    const end = txt => { clearTimeout(t); try { ws.close(); } catch (e) { /* schon zu */ } done(txt); };
    const t = setTimeout(() => end("keine Antwort"), 8000);
    try {
      const host = new URL(window.FIREBASE_CONFIG.databaseURL).host;
      ws = new WebSocket("wss://" + host + "/.ws?v=5&ns=" + host.split(".")[0]);
      ws.onopen = () => end("ja"); ws.onerror = () => end("nein");
    } catch (e) { end("nein"); }
  });
  /** Wie step, ergänzt bei der Datenbank aber, ob die Direktverbindung klappt. */
  const dbStep = (label, p) => step(label, p).catch(async e => {
    if (!/keine Antwort/.test(e.message)) throw e;
    throw new Error(e.message + ", Direktverbindung: " + (await probe()) + ", Handy online: " + (navigator.onLine ? "ja" : "nein"));
  });

  async function init() {
    if (fb) return fb;
    const [A, Au, D] = await step("Firebase laden", Promise.all(["firebase-app.js", "firebase-auth.js", "firebase-database.js"].map(f => import(SDK + f))));
    const app = A.initializeApp(window.FIREBASE_CONFIG);
    const dev = ["localhost", "127.0.0.1"].includes(location.hostname);
    const auth = Au.initializeAuth(app, { persistence: dev ? Au.browserSessionPersistence : Au.browserLocalPersistence });
    await step("gespeicherte Anmeldung lesen", auth.authStateReady());
    if (!auth.currentUser) await step("neu anmelden", Au.signInAnonymously(auth));
    else await step("Anmeldung prüfen", auth.currentUser.getIdToken());
    uid = auth.currentUser.uid;
    // Nach einem einzigen Fehlschlag merkt sich Firebase dauerhaft "keine Direktverbindung"; jedes Mal neu versuchen
    try { localStorage.removeItem("firebase:previous_websocket_failure"); } catch (e) { /* Speicher gesperrt */ }
    const db = D.getDatabase(app);
    D.onValue(D.ref(db, ".info/serverTimeOffset"), s => { offset = s.val() || 0; });
    fb = { db, D };
    return fb;
  }

  const now = () => Date.now() + offset;
  const path = (...p) => ["rooms", code, ...p].join("/");
  const randomCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");

  /** Anwesenheit: online=true, beim Trennen automatisch false (auch nach Verbindungsabbruch wieder true). */
  function startPresence() {
    stopPresence();
    const { db, D } = fb;
    const onlineRef = D.ref(db, path("players", uid, "online"));
    presenceOff = D.onValue(D.ref(db, ".info/connected"), s => {
      if (s.val() === true) { D.onDisconnect(onlineRef).set(false); D.set(onlineRef, true).catch(() => {}); }
    });
  }
  function stopPresence() { if (presenceOff) { presenceOff(); presenceOff = null; } }

  /** Räumt Räume auf, die älter als 24 Stunden sind (Verzeichnis roomIndex; die Regeln erlauben das Löschen alter Räume). */
  async function cleanup() {
    try {
      const { db, D } = fb, snap = await D.get(D.ref(db, "roomIndex")), old = [];
      snap.forEach(ch => { if (now() - ch.val() > 86400000) old.push(ch.key); });
      for (const c of old.slice(0, 20)) {
        await D.remove(D.ref(db, "rooms/" + c)).catch(() => {});
        await D.remove(D.ref(db, "roomIndex/" + c)).catch(() => {});
      }
    } catch (e) { /* ohne Aufräumen weiterspielen */ }
  }

  const Net = {
    init,
    uid: () => uid,
    now,
    code: () => code,

    /** Neuen Raum anlegen. Bei Kollision des Codes (Schreiben abgelehnt) wird ein neuer gewürfelt. */
    async createRoom(settings, name) {
      const { db, D } = await init();
      let lastErr = null;
      for (let i = 0; i < 6; i++) {
        const c = randomCode();
        const room = window.Room.newRoom({ uid, name, settings, now: now() });
        try {
          await dbStep("Datenbank (Raum anlegen)", D.set(D.ref(db, "rooms/" + c), room)); code = c; startPresence();
          D.set(D.ref(db, "roomIndex/" + c), now()).catch(() => {});   // Verzeichnis für das Aufräumen (ältere Regeln kennen es noch nicht)
          cleanup();
          return { ok: true, code: c };
        }
        catch (e) { lastErr = e; if (!/permission/i.test(String(e && e.message))) break; }
      }
      if (/keine Antwort/.test(String(lastErr && lastErr.message))) throw lastErr;
      return { ok: false, error: "create_failed", detail: String(lastErr && lastErr.message) };
    },

    /** Einem Raum beitreten (oder nach Abbruch zurückkehren). */
    async joinRoom(c, name) {
      const { db, D } = await init();
      c = String(c || "").toUpperCase().trim();
      if (!/^[A-Z]{4}$/.test(c)) return { ok: false, error: "bad_code" };
      const snap = await dbStep("Datenbank (Raum lesen)", D.get(D.ref(db, "rooms/" + c)));
      if (!snap.exists()) return { ok: false, error: "not_found" };
      const room = snap.val();
      const chk = window.Room.canJoin(room, uid, name);
      if (!chk.ok) return chk;
      code = c;
      if (!chk.rejoin) await dbStep("Datenbank (beitreten)", D.set(D.ref(db, path("players", uid)), window.Room.joinPatch(uid, name, now())["players/" + uid]));
      startPresence();
      return { ok: true, code: c, rejoin: !!chk.rejoin };
    },

    /** Raum beobachten; cb(room|null). Rückgabe: Abmelde-Funktion. */
    watch(cb) {
      const { db, D } = fb;
      return D.onValue(D.ref(db, "rooms/" + code), s => cb(s.val()), err => cb(null, err));
    },

    /** Mehrere Pfade auf einmal schreiben (nur der Host darf das für Raum, Runde und Ergebnis). */
    update(patch) { const { db, D } = fb; return D.update(D.ref(db, "rooms/" + code), patch); },

    /** Antwort abgeben: erst den Namen beanspruchen (Transaktion, wer zuerst kommt), dann die Antwort speichern. */
    async answer(name) {
      const { db, D } = fb;
      const claimRef = D.ref(db, path("round", "claims", window.Room.claimKey(name)));
      const res = await D.runTransaction(claimRef, cur => (cur === null || cur === undefined ? uid : undefined));
      if (!res.committed && res.snapshot.val() !== uid) return { ok: false, error: "taken" };
      await D.set(D.ref(db, path("round", "answers", uid)), { name: String(name), at: now() });
      return { ok: true };
    },

    /** Tenable: Antwort ablegen; der Host wertet sie aus und löscht sie wieder (dieselben Regeln wie bei Runden-Antworten). */
    guess(name) { const { db, D } = fb; return D.set(D.ref(db, path("round", "answers", uid)), { name: String(name), at: now() }); },

    /** Host-Herzschlag (Serverzeit): zeigt den anderen, dass der Host-Bildschirm noch läuft. */
    beat() { const { db, D } = fb; return D.set(D.ref(db, path("hostBeat")), D.serverTimestamp()); },
    setReady(v) { const { db, D } = fb; return D.set(D.ref(db, path("players", uid, "ready")), !!v); },
    claimHost() { const { db, D } = fb; return D.set(D.ref(db, path("host")), uid); },

    /** Raum verlassen: in der Lobby ganz austragen, sonst nur offline gehen. */
    async leave(inLobby) {
      if (!fb || !code) return;
      const { db, D } = fb;
      stopPresence();
      try {
        if (inLobby) await D.remove(D.ref(db, path("players", uid)));
        else await D.set(D.ref(db, path("players", uid, "online")), false);
      } catch (e) { /* Raum evtl. schon gelöscht */ }
      code = null;
    },
    async removeRoom() {
      const { db, D } = fb; stopPresence(); const c = code; code = null;
      try { await D.remove(D.ref(db, "rooms/" + c)); await D.remove(D.ref(db, "roomIndex/" + c)); } catch (e) { /* egal */ }
    },
  };
  window.Net = Net;
})();
