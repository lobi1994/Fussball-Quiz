# Fußball-Quiz

Ein Handy wird reihum weitergegeben. Wer nichts nennt oder nicht in der Liste steht, verliert im Leben-Modus immer und kostet im Punkte-Modus Länge der Liste + 1 Punkte. Pro Runde gibt es eine Rangliste (z. B. „Bundesliga: Meiste Tore seit 2010/11") und einen Zufallsrang. Alle nennen verdeckt einen Namen, wer am weitesten daneben liegt, verliert ein Leben.

## Starten
```bash
python3 -m http.server 8765 --directory app   # dann http://localhost:8765
node tests/game.test.js                        # Spiellogik und Daten testen
```

## Regeln (vom User bestätigt)
- 3 Leben. Es verliert, wer am weitesten vom gesuchten Rang weg ist. Mehrere gleich weit Entfernte verlieren alle.
- Sind **alle** Spieler gleich weit weg (auch zu zweit), verliert niemand.
- Ein Name pro Runde nur einmal. Eingabe verdeckt; wer zuerst bestätigt, behält den Namen.
- Gleichstand im Wert = gleicher Rang, danach Lücke (1, 2, 3, 3, 5). Max. 250 Einträge, Gleichstand an der Grenze bleibt komplett.
- Gezogen werden nur existierende Ränge, 75 % aus 1–120.
- Autovervollständigung: bei Spielern nur über den Nachnamen, Vorschläge aus **allen** Listen desselben Typs (Spieler/Verein/Nation), Akzente egal.
- Namen, die nicht in der Liste stehen (nicht in den Top 250), zählen als **Platz Listenlänge + 1** (bei voller Top-250-Liste Platz 251, bei 34 Vereinen Platz 35).
- **Fußball Tenable:** Die Top 10 einer Rangliste finden. Solo: 3 Minuten und 3 Leben. Zu zweit an einem Handy mit zwei Uhren (je 3 Minuten, 3 Leben): erst ein richtiger Name gibt den Zug weiter; läuft die Zeit ab oder sind die Leben weg, gewinnt, wer mehr Namen hat (gleich viele = Unentschieden). Best of 7. Auch online zu zweit, jeder auf dem eigenen Handy; der Host kann den Spielmodus in der Lobby ändern. Zusatzkategorien (nur Tenable): teuerste Transfers, größte Stadien in Deutschland, Ballon-d'Or-Gewinner, Brüder- und Vater-Sohn-Paare (Quelle: englische Wikipedia, CC BY-SA 4.0; gebaut mit `tools/build_tenable.py`).
- **Zwei Modi:** *Leben* (siehe oben) und *Punkte*: Der Abstand zum gesuchten Platz sind die Punkte, gezählt in Wertstufen (gleicher Wert wie das Ziel = 0, ein Tor weniger = 1, auch wenn dazwischen viele Plätze mit gleichem Wert liegen; gesucht 9, genannt 15 = 6 Punkte, wenn jeder Platz einen eigenen Wert hat). Nach 5/10/15/20 Runden gewinnt, wer die **wenigsten** Punkte hat.
- **Einzelspiel:** 1 Spieler, nur Punkte-Modus, Rekord pro Rundenzahl lokal gespeichert.
- **Fragen** sind strukturiert: Gegenstand (SPIELER/VEREIN/NATION), ausformulierte Frage, Aufgabe („Nenne einen …"), Hinweise zur Wertung. Felder `subject`, `question`, `ask`, `note` entstehen in `tools/build_lists.py`.
- **Fragenübersicht** nur für den Betreiber: `app/fragen.html` (nicht verlinkt, noindex). Zugriffsschutz noch offen.
- **Fragen deaktivieren:** In der Übersicht per Schalter (einzeln oder für die gefilterten). Die Auswahl gilt sofort auf diesem Gerät (localStorage `rq-disabled`). Für alle: „disabled.json herunterladen“ und `app/disabled.json` ersetzen, dann neu veröffentlichen. Die App liest `disabled.json` bei jedem Start (Netz zuerst); eine lokale Auswahl hat Vorrang.
- **Länderspieltore:** Die Torschützen-Daten von martj42 enthalten nur Pflichtspiele (Freundschaftsspiele ohne Torschützen). Deshalb stammt „Meiste Länderspieltore“ aus Wikipedia (alle A-Länderspiele inkl. Freundschaftsspiele, ab 50 Toren). Nationen-Listen (Siege, Tore, Spiele) enthalten Freundschaftsspiele.

## Daten
`python3 -I tools/download_raw.py` (Ligen) und `python3 -I tools/download_sources.py` (Wikipedia, WM-Datenbank, Europapokal) laden nach `tools/raw/`. `python3 -I tools/build_lists.py` erzeugt `app/data/`.
- Vereinslisten ab erster verfügbarer Saison: BL und PL 2010/11, La Liga 2012/13, Serie A 2013/14, Ligue 1 2014/15 (Titel nennen den Start). Sie sind mit 32–41 Vereinen kürzer als 75, mehr gibt die Quelle nicht her.
- Champions League (2011/12–2025/26), Europa League (2020/21–2024/25), Conference League (2021/22–2024/25): Tore und Siege der Vereine, `openfootball/champions-league`.
- Spieler, ewig, aus Wikipedia (CC BY-SA 4.0, Version und Datum stehen in `source`): Bundesliga-Einsätze, La Liga Tore/Einsätze, Serie A Tore, Ligue 1 Tore, Premier League Einsätze.
- Nationalteams, WM, Elfmeterschießen aus `martj42/international_results` (CC0); WM Einsätze und gelbe Karten der Nationen aus der Fjelstul-Datenbank (CC BY-SA 4.0).
- Länderspiel-Spieler (Tore, Spiele) und Torschützen der deutschen Nationalmannschaft aus Wikipedia (alle A-Länderspiele).
- Pro Liga 8 Vereinsstatistiken: Punkte, Tore, Siege, Gegentore, Niederlagen, Unentschieden, Heim- und Auswärtssiege.
- **Regel für Listen:** mindestens 35 Einträge und 15 verschiedene Ränge, sonst überspringt das Skript sie und meldet es. Ausnahme sind die Ligatabellen der Vereine (32–41, mehr Vereine gab es seit 2010 nicht). Die höchste Zufallszahl ist immer die Listenlänge.
- **Nicht möglich (keine freie, tiefe Quelle):** Premier-League-Tore (nur ~45), Champions-/Europa-League-Torschützen (nur 50/20–40), Karten und Vorlagen pro Spieler in den Ligen, WM-Karten pro Spieler (nur 2–6 verschiedene Werte). OpenLigaDB liefert Bundesliga-Torschützen seit 2010, aber meist nur als „Reus“ oder „A. Kramaric“, daher nicht verwendet (`build_openliga_lists` bleibt ausgeschaltet).
- Echte ewige Vereinstabellen (vor 2010) sind noch offen.

## Bestenliste und Teilen
- **Bestenliste (Punkte-Modus):** Top 10 je Rundenzahl (5/10/15/20), weniger Punkte ist besser. Sie liegt nur im Browser des jeweiligen Geräts
  (`localStorage`, Schlüssel `rq-board`), es gibt keine Konten. Der Name ist der, den man beim Spielstart eingibt. Gezählt werden Ein-Handy-Spiele
  (jeder Spieler mit seinem Namen) und das eigene Ergebnis im Online-Modus. In einem Safari-Tab löscht iOS Website-Daten nach etwa 7 Tagen ohne
  Besuch; als App auf dem Home-Bildschirm bleibt sie erhalten.
- **App teilen:** Startseite → „App teilen" zeigt einen QR-Code und „Link teilen" (Teilen-Dialog des Geräts, sonst Link kopieren).
  In der Online-Lobby gibt es denselben QR-Code für den Einladungslink. Die QR-Bibliothek liegt unverändert in `app/vendor/qrcode.js` (MIT, siehe `NOTICE.md`).

## Version
Die Version steht unten auf der Startseite („Version 0.2.0 · Build abc1234“). Die Versionsnummer steht in `app/app.js` (`VERSION`),
die Build-Kennung (Commit) setzt der Workflow beim Veröffentlichen ein; lokal steht dort „lokal“. Bei Fehlern bitte beides nennen.

## Mehrspieler (online, ab Version 0.4.0)
Jeder spielt auf dem eigenen Handy, es muss niemand im selben WLAN sein. Ein Handy ist Host und rechnet die Runde; die Daten laufen
über Firebase (Realtime Database, Region Belgien, kostenloser Tarif, anonyme Anmeldung).
- Startseite → „Online mit Freunden“ → Name eingeben → „Raum erstellen“ (Modus, Runden, Schwierigkeit, Wettbewerbe und Zeitlimit kommen aus den Einstellungen) oder Code eingeben und „Beitreten“. Einladungslink: `?raum=CODE`.
- Ablauf: Lobby, Countdown 3-2-1 (erst wenn alle „Bereit“ drücken), verdeckte Eingabe, „wer zuerst bestätigt“, Zeitlimit, 30 Sekunden für den Letzten, Auflösung, Spielende.
- Der Raum überlebt Neuladen (Tab-ID in `sessionStorage`); fällt der Host weg, übernimmt der Spieler, der am längsten dabei ist.
- Regeln und Zustand: `app/room.js` (`node tests/room.test.js`), Netz: `app/net.js`, Oberfläche: `app/online.js`.
- Entwurf: `docs/mehrspieler-entwurf.md`, Einrichtung: `docs/firebase-einrichtung.md`, Sicherheitsregeln: `database.rules.json`.
- Layout-Vorschau mit Beispieldaten: `?vorschau=lobby` (weitere: `gast`, `countdown`, `eingabe`, `warten`, `aufloesung`, `ende`).

## Offen
- Online-Modus: Test auf echten Handys, Bestenliste (lokal und/oder gemeinsam), Aufräumen alter Räume.
- Deutsche Namen für Nationen sind nur für gängige Länder hinterlegt.
- Recht: keine Logos, „Bundesliga" nicht im App-Namen, Datenbankrecht (§ 87b UrhG).

## Lizenz und Quellen
- Programmcode: MIT (`LICENSE`).
- Ranglisten in `app/data/`: abgeleitete Daten unter CC BY-SA 4.0, Quellen und Änderungen in `NOTICE.md` (die App zeigt sie unter „Quellen und Lizenzen“).
- Privates, nichtkommerzielles Projekt. Keine Logos, kein Liga- oder Vereinsname im App-Namen.

## Veröffentlichen (GitHub Pages)
- Der Workflow `.github/workflows/pages.yml` führt bei jedem Push auf `main` die Tests aus und veröffentlicht `app/` **ohne** `fragen.html` (die Fragenübersicht hat keinen Zugriffsschutz und bleibt lokal).
- Einmalig im Repository: Settings → Pages → Source: „GitHub Actions“. Das Repository muss öffentlich sein (kostenloses Konto).
- Fragen deaktivieren: lokal `fragen.html` öffnen, `disabled.json` herunterladen, in `app/` ersetzen, committen.
- Rohdaten (`tools/raw/`) sind nicht im Repository; mit `tools/download_*.py` neu laden, danach `tools/build_lists.py`.
