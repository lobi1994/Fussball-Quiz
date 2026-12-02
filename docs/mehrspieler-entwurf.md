# Entwurf: Mehrspieler auf getrennten Handys (Firebase)

Stand: Entwurf, noch nichts gebaut. Ziel: Jeder Spieler nutzt sein eigenes Handy und tritt einem Raum per Code bei.
Alle Regeln bleiben wie im Einzel-Handy-Modus (Leben- und Punkte-Modus, verdeckte gleichzeitige Eingabe,
„wer zuerst bestätigt, behält den Namen“, Platz Länge+1 für nicht gelistete Namen, fester Knopf „Nächste Runde“).

## 1. Grundidee

- **Kein eigener Server.** Die App liegt weiter statisch auf GitHub Pages. Ein Handy ist der **Host** des Raums und rechnet
  die Runde mit demselben Code (`game.js`) aus, den es schon gibt. Die anderen Handys schicken nur ihre Antwort und zeigen an.
- **Firebase Realtime Database** (kostenloser Spark-Tarif) überträgt den Zustand in Echtzeit an alle Handys im Raum.
- **Anonyme Anmeldung** (Firebase Authentication, „Anonymous"): jeder bekommt eine zufällige ID, kein Konto, keine E-Mail.
- Räume haben einen **kurzen Code** (z. B. `KXQP`) und einen Link `…/Fussball-Quiz/?raum=KXQP`, optional als QR-Code.

## 2. Ablauf

1. **Lobby:** Host legt Raum an, wählt Modus (Leben/Punkte), Rundenzahl, Schwierigkeit, Wettbewerbe. Andere treten per Code
   oder Link bei und geben ihren Anzeigenamen ein. Host startet.
2. **Runde:** Host zieht Frage und Zufallsrang (wie bisher mit `drawRank`) und schreibt sie in die Datenbank.
   Alle sehen gleichzeitig die Frage und tippen ihre Antwort (Suchfeld mit Vorschlägen, wie jetzt).
3. **Antwort bestätigen:** Der Name wird per **Transaktion** für diese Runde „beansprucht". Wer zuerst bestätigt, behält ihn,
   der andere bekommt „schon genannt" und wählt neu. Die Antworten der anderen sind für niemanden in der Oberfläche sichtbar,
   bis alle fertig sind.
4. **Auflösung:** Sobald alle aktiven Spieler geantwortet haben (oder das Zeitlimit abläuft), rechnet der Host mit
   `resolveRound` und schreibt Ergebnis, Leben und Punkte. Alle Handys zeigen dieselbe Auflösung.
5. **Nächste Runde:** Host drückt den festen Knopf. Am Ende: Siegerbildschirm, Raum wird aufgeräumt.

## 3. Datenmodell (Realtime Database)

```
räume/{CODE}
  erstellt:      <Zeitstempel>
  host:          <uid>
  zustand:       "lobby" | "runde" | "auflösung" | "ende"
  einstellungen: { modus, runden, schwierigkeiten[], wettbewerbe[], leben }
  spieler/{uid}: { name, beigetreten, online, leben, punkte }
  runde:
    nr, listenId, zielrang, start (Serverzeit), limit (optional)
    antworten/{uid}:  { name, um }            // erst nach "Bestätigen"
    belegt/{normierterName}: <uid>            // Transaktion = "wer zuerst bestätigt"
  ergebnis:      { zeilen[], verlierer[], alleGleich }  // vom Host nach der Runde geschrieben
```

Die Ranglisten selbst bleiben statische Dateien in der App. Die Datenbank enthält nur Spielzustand, keine Listen.

## 4. Sicherheitsregeln (Entwurf)

- Nur angemeldete (auch anonyme) Nutzer dürfen lesen und schreiben.
- Ein Spieler schreibt nur in seinen eigenen Knoten `spieler/{uid}` und `antworten/{uid}`.
- Nur der Host (`host == auth.uid`) ändert `zustand`, `runde` und `ergebnis`.
- `belegt/{name}` darf nur geschrieben werden, wenn der Eintrag noch nicht existiert (`!data.exists()`).
- Längen- und Formatprüfung (Name höchstens 20 Zeichen, Raumcode 4 Zeichen).
- Beitritt nur, wenn `zustand == "lobby"`; maximal 8 Spieler.

## 5. Grenzen des kostenlosen Tarifs (Spark)

- **100 gleichzeitige Verbindungen**: jedes offene Handy zählt eine. Reicht für ca. 15 Räume mit je 6 Spielern gleichzeitig.
- 1 GB Speicher, 10 GB Datenübertragung pro Monat: für diesen Zweck weit mehr als genug (ein Raum braucht wenige KB).
- **Keine Kosten-Falle:** Spark kann nichts berechnen. Bei Überschreitung wird der Dienst gedrosselt, nicht abgerechnet.
- Cloud Functions (eigener Servercode) gibt es erst im bezahlten Blaze-Tarif. Deshalb der Host als Rechenstelle.

## 6. Grenzen und Risiken

1. **Verdeckte Eingabe ist nur „auf Ehrenwort".** Wer die Browser-Entwicklerwerkzeuge öffnet, kann die Daten der anderen Spieler
   in der Datenbank lesen. Unter Freunden vertretbar. Später möglich: Antworten erst als Hash senden und erst nach Rundenende
   aufdecken (Commit-Reveal). Das verträgt sich nicht ganz mit „wer zuerst bestätigt, behält den Namen", deshalb nicht im ersten Schritt.
2. **Host verlässt das Spiel oder sein Handy sperrt sich.** Der Host schreibt alle 3 Sekunden einen Herzschlag (`hostBeat`, Serverzeit). Bleibt er länger als 12 Sekunden aus, oder ist der Host offline, übernimmt der Spieler, der am längsten dabei ist (alle Handys können rechnen). Zusätzlich halten die Handys den Bildschirm wach (Screen Wake Lock), wo der Browser es erlaubt.
3. **Verbindungsabbruch.** Das Handy meldet sich bei Rückkehr an und holt den Zustand. Wer zu lange offline ist, wird in der
   Runde übersprungen (Punkte-Modus: Höchststrafe; Leben-Modus: wie keine Antwort, also Platz Länge+1).
4. **Missbrauch von außen.** Der Firebase-Schlüssel steht im öffentlichen Code (das ist bei Firebase normal). Der Schutz liegt in den
   Regeln. Optional: App Check, damit nur die echte Seite zugreifen darf.
5. **Datenschutz.** Firebase (Google) verarbeitet IP-Adresse und Anzeigenamen. Kurzer Hinweis in der App („Quellen und Lizenzen"-Bereich).
   Räume werden gelöscht, wenn der letzte Spieler geht. Alte Räume (älter als 24 h) räumt jeder auf, der einen neuen Raum anlegt: Dafür gibt es das Verzeichnis `roomIndex/<Code>` (nur Zeitstempel). Die Raumliste selbst ist nicht lesbar.

## 7. Technische Umsetzung (ohne Build-Werkzeug)

- Neues Modul `app/net.js` kapselt Firebase hinter einer kleinen Schnittstelle (Raum anlegen, beitreten, Antwort senden,
  Zustand beobachten). Dieselbe Schnittstelle gibt es als **Test-Attrappe im Speicher**, damit Ablauf und Host-Wechsel mit
  den vorhandenen Node-Tests geprüft werden können, ohne Firebase.
- Die Firebase-Bibliothek wird per Link von Googles Server geladen (`gstatic.com`). Vorteil: kein Build. Nachteil: Google sieht
  den Seitenaufruf. Alternative später: Dateien selbst ins Repository legen.
- `app.js` wird in zwei Spielarten geteilt: **lokal** (ein Handy, wie jetzt) und **online**. Gemeinsam bleiben Frage, Eingabe-
  Bildschirm, Auflösung und `game.js`.
- Der Service Worker bleibt „Netz zuerst". Mehrspieler funktioniert offline nicht, der lokale Modus weiter.

## 8. Arbeitspakete

| Paket | Inhalt | Wer |
|---|---|---|
| 0 | Firebase-Projekt anlegen: Realtime Database (Region Europa), „Anonymous"-Anmeldung, Domain `lobi1994.github.io` freigeben, Regeln einfügen | du (ca. 15 Min.), ich liefere die Schritte und die Regeln |
| 1 | Schnittstelle `net.js`, Test-Attrappe, Datenmodell, Regeln | ich |
| 2 | Lobby: Raum anlegen, Code/Link/QR, beitreten, Spielerliste, Start | ich |
| 3 | Online-Runde: gleichzeitige Eingabe, „wer zuerst", Auflösung, Leben/Punkte, Spielende | ich |
| 4 | Robustheit: Verbindungsabbruch, Host-Wechsel, Zeitlimit, Aufräumen | ich |
| 5 | Test auf mehreren echten Handys | du, ich werte aus |

## 9. Entscheidungen (02.12.2026)

1. **Host rechnet, Eingabe auf Ehrenwort:** ja.
2. **Zeitlimit pro Runde einstellbar** (ohne, 15, 30, 60 s). Wer nicht innerhalb des Limits antwortet, zählt als „nicht in der Liste"
   (Platz Länge+1).
3. **Auch ohne Zeitlimit:** Haben alle bis auf einen geantwortet, läuft für den Letzten ein **30-Sekunden-Timer**.
4. **Nächste Runde:** Jeder drückt selbst „Bereit". Die Frage erscheint erst, wenn **alle** bereit sind, davor läuft ein
   **Countdown 3, 2, 1**, weil es auf Zeit geht.
5. **Maximal 8 Spieler.**
6. **Datenschutzhinweis in der App:** ja.
7. **Versionsnummer** in der App (mit Build-Kennung), damit sich bei Problemen die Fassung prüfen lässt.
8. **Vorgehen:** Erst Layout abstimmen. Knöpfe und Felder für den Online-Modus sind schon in der App, aber blind geschaltet.
   Die Layout-Vorschau (`?vorschau=lobby`) zeigt die Bildschirme mit Beispieldaten.
