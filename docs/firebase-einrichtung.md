# Firebase einrichten (einmalig, ca. 15 Minuten)

Firebase ist der Server im Internet, über den die Handys im Online-Modus miteinander sprechen. Es muss niemand im gleichen WLAN
sein. Der kostenlose Tarif „Spark" reicht, es wird keine Kreditkarte verlangt und es kann nichts berechnet werden.

Du brauchst dafür ein Google-Konto. Alles passiert in der [Firebase-Konsole](https://console.firebase.google.com).

## 1. Projekt anlegen
1. „Projekt erstellen" (oder „Add project"), Name z. B. `fussball-quiz`.
2. Google Analytics: **ausschalten** (nicht nötig, und es erspart einen Datenschutz-Absatz).

## 2. Anonyme Anmeldung einschalten
1. Links **Build → Authentication → Get started**.
2. Tab **Sign-in method** → **Anonymous** → aktivieren → Speichern.
3. Tab **Settings → Authorized domains** → **Add domain** → `lobi1994.github.io` (`localhost` ist schon eingetragen).

Anonym heißt: kein Konto, keine E-Mail. Jedes Handy bekommt nur eine zufällige ID.

## 3. Datenbank anlegen
1. Links **Build → Realtime Database → Create Database**.
2. Standort: **Belgium (europe-west1)**, damit die Daten in Europa liegen.
3. Modus: **Locked mode** (die Regeln setzen wir gleich).

## 4. Regeln einfügen
1. In der Realtime Database den Tab **Rules** öffnen.
2. Den gesamten Inhalt der Datei `database.rules.json` aus dem Repository einfügen und **Publish** drücken.

## 5. Web-App registrieren und Konfiguration kopieren
1. Zahnrad oben links → **Project settings → General → Your apps → Web** (`</>`).
2. App-Name `Fussball-Quiz`, **Firebase Hosting nicht** ankreuzen, „Register app".
3. Es erscheint ein Block `const firebaseConfig = { apiKey: …, authDomain: …, databaseURL: …, projectId: …, appId: … }`.
   Diesen Block (nur die Werte in den geschweiften Klammern) schickst du mir im Chat.

Die Werte sind **kein Geheimnis**: Firebase-Webschlüssel stehen bei jeder Web-App offen im Code. Geschützt wird die Datenbank
durch die Regeln aus Schritt 4. Gib mir bitte trotzdem keine Passwörter und keine Dienstkonto-Dateien.

## Danach
Ich baue den Firebase-Anschluss und die Online-Bildschirme. Beim ersten Test brauchen wir zwei Handys (oder ein Handy und
einen Computer). Die Regeln prüfen wir dabei gemeinsam: In der Konsole unter **Rules → Rules Playground** lassen sich
Zugriffe nachspielen, und ich sage dir, welche.

## Grenzen im kostenlosen Tarif
- Höchstens 100 gleichzeitige Verbindungen (jedes offene Handy zählt eins).
- 1 GB Speicher und 10 GB Datenübertragung pro Monat, für dieses Spiel weit mehr als genug.
- Bei Überschreitung wird gedrosselt, nicht abgerechnet.
