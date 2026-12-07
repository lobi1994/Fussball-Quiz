# Quellen und Lizenzen der Daten

Die Ranglisten in `app/data/` sind **Auswertungen** der folgenden Quellen. Sie wurden gekürzt (höchstens 250 Einträge),
zusammengeführt (z. B. Vereinsnamen vereinheitlicht), neu berechnet bzw. neu gerankt und ins Deutsche übertragen.

Wegen der CC BY-SA-Quellen stehen die **abgeleiteten Daten in `app/data/` unter [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode)**.
Der Programmcode steht unter der MIT-Lizenz (`LICENSE`).

| Quelle | Verwendet für | Lizenz |
|---|---|---|
| [Wikipedia](https://de.wikipedia.org) (de, en, fr, it): Ranglisten-Artikel, Version und Abrufdatum stehen im Feld `source` jeder Liste | Spieler: Einsätze und Tore (Bundesliga, La Liga, Serie A, Ligue 1, Premier League, Champions League, Länderspiele, deutsche Nationalmannschaft) | CC BY-SA 4.0, Autoren laut Versionsgeschichte der Artikel |
| [Fjelstul World Cup Database](https://github.com/jfjelstul/worldcup), © 2023 Joshua C. Fjelstul, Ph.D. | WM: Einsätze der Spieler, gelbe Karten der Nationen | CC BY-SA 4.0 |
| [openfootball/football.json](https://github.com/openfootball/football.json) | Vereinsstatistiken der fünf Ligen ab 2010/11 bzw. erster verfügbarer Saison | gemeinfrei (CC0) |
| [openfootball/champions-league](https://github.com/openfootball/champions-league) | Champions, Europa und Conference League (Vereine) | gemeinfrei (CC0) |
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4, © Kazuhiko Arase (`app/vendor/qrcode.js`, unverändert) | QR-Codes zum Teilen | MIT. „QR Code“ ist eine eingetragene Marke von DENSO WAVE |
| [martj42/international_results](https://github.com/martj42/international_results) | Nationalteams: Siege, Tore, Spiele, Elfmeterschießen; WM-/EM-Auswertungen | CC0 |

Änderungen gegenüber den Quellen: siehe `tools/build_lists.py` (reproduzierbar mit `tools/download_*.py`).

## Hinweise

- Dies ist ein privates, nichtkommerzielles Hobbyprojekt. Es ist nicht mit Ligen, Verbänden oder Vereinen verbunden.
- Es werden keine Vereins-, Liga- oder Verbandslogos verwendet.
- Alle Angaben ohne Gewähr. Fehler in den Quellen können übernommen sein.

- Tenable-Zusatzlisten (`app/data/tenable.json`): Auszüge aus der englischen Wikipedia (Transfers, Stadien, Ballon d'Or, Fußballfamilien), CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/
