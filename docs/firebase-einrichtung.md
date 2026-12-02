# Firebase einrichten (einmalig, ca. 15 Minuten)

Firebase ist der Server im Internet, über den die Handys im Online-Modus miteinander sprechen. Es muss niemand im gleichen WLAN
sein. Der kostenlose Tarif „Spark" reicht, es wird keine Kreditkarte verlangt und es kann nichts berechnet werden.

Du brauchst dafür ein Google-Konto. Alles passiert in der [Firebase-Konsole](https://console.firebase.google.com).

## 1. Projekt anlegen
1. **Projekt erstellen** („Add project"), Name z. B. `fussball-quiz`.
2. **Google Analytics** ausschalten (nicht nötig, und es erspart einen Datenschutz-Absatz). Falls es angeschaltet blieb: siehe unten.

## 2. Anonyme Anmeldung einschalten
1. Menü **Sicherheit → Authentication** („Build → Authentication"), dort **Jetzt starten** („Get started").
2. Tab **Anmeldemethode** („Sign-in method") → **Anonym** („Anonymous") → **Aktivieren** → **Speichern**.
3. *Optional:* Tab **Einstellungen** („Settings"), dort die Liste der **autorisierten Domains** („Authorized domains") suchen und
   `lobi1994.github.io` hinzufügen (`localhost` ist schon eingetragen). Der Punkt heißt je nach Konsole etwas anders oder steht
   weiter unten. Für die anonyme Anmeldung ist er vermutlich nicht nötig; erst wenn beim Test ein Fehler mit
   „unauthorized-domain" erscheint, holen wir es nach.

Anonym heißt: kein Konto, keine E-Mail. Jedes Handy bekommt nur eine zufällige ID.

## 3. Datenbank anlegen
1. Im Menü die **Realtime Database** öffnen (der Name bleibt englisch; je nach Konsole in einer Gruppe wie „Datenbanken und Speicher")
   und **Datenbank erstellen** („Create database") wählen.
2. Standort: **Belgien (europe-west1)**, damit die Daten in Europa liegen.
3. Modus: **Gesperrter Modus** („Locked mode"), nicht „Testmodus". Die Regeln setzen wir gleich.

## 4. Regeln einfügen
1. In der Realtime Database den Tab **Regeln** („Rules") öffnen.
2. Den gesamten Inhalt der Datei `database.rules.json` aus dem Repository einfügen und **Veröffentlichen** („Publish") drücken.

## 5. Web-App registrieren und Konfiguration kopieren
1. Zahnrad oben links → **Projekteinstellungen → Allgemein → Meine Apps** („Project settings → General → Your apps") →
   Web-Symbol `</>`.
2. App-Name `Fussball-Quiz`, **Firebase Hosting nicht** ankreuzen, **App registrieren** („Register app").
3. Es erscheint ein Block `const firebaseConfig = { apiKey: …, authDomain: …, databaseURL: …, projectId: …, appId: … }`
   (auch unter „SDK-Einrichtung und -Konfiguration" zu finden). Diesen Block (nur die Werte in den geschweiften Klammern)
   schickst du mir im Chat. Ein Feld `measurementId` darf dabei sein, ich nutze es nicht.

Die Werte sind **kein Geheimnis**: Firebase-Webschlüssel stehen bei jeder Web-App offen im Code. Geschützt wird die Datenbank
durch die Regeln aus Schritt 4. Gib mir bitte trotzdem keine Passwörter und keine Dienstkonto-Dateien.

## Google Analytics später ausschalten
Die App lädt das Analytics-Modul nicht, es werden also keine Besucherdaten gemessen, auch wenn Analytics im Projekt an ist.
Zum Trennen: **Projekteinstellungen → Integrationen → Google Analytics** („Project settings → Integrations"). Die Menünamen
der Konsole ändern sich gelegentlich.

## Regeln später aktualisieren
Ändern sich die Regeln (Datei `database.rules.json`), den gesamten Inhalt wie in Schritt 4 erneut einfügen und **Veröffentlichen** drücken. Die App bleibt bis dahin spielbar, neue Funktionen (z. B. die Übernahme bei ausbleibendem Herzschlag) greifen aber erst mit den neuen Regeln.

## Danach
Ich baue den Firebase-Anschluss und die Online-Bildschirme. Beim ersten Test brauchen wir zwei Handys (oder ein Handy und
einen Computer). Die Regeln prüfen wir dabei gemeinsam: In der Konsole unter **Regeln → Regel-Playground** (englisch „Rules Playground") lassen sich
Zugriffe nachspielen, und ich sage dir, welche.

## Grenzen im kostenlosen Tarif
- Höchstens 100 gleichzeitige Verbindungen (jedes offene Handy zählt eins).
- 1 GB Speicher und 10 GB Datenübertragung pro Monat, für dieses Spiel weit mehr als genug.
- Bei Überschreitung wird gedrosselt, nicht abgerechnet.
