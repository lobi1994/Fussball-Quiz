#!/usr/bin/env python3
"""Erzeugt die Listen-JSONs der App aus den Rohdaten in tools/raw.

Aufruf:  python3 -I tools/build_lists.py
Quellen: openfootball/football.json (gemeinfrei), martj42/international_results.
Ausgabe: app/data/<id>.json, app/data/index.json, app/data/names.json
"""
import csv, glob, json, os, re, sys, unicodedata, collections

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)   # nötig, weil "python3 -I" das Skriptverzeichnis nicht automatisch aufnimmt
from wikitables import parse_tables, clean_name, to_int

MIN_NEW = 35      # neue Listen (Spieler, Europapokal, Nationen) brauchen mindestens so viele Einträge ...
MIN_RANKS = 15    # ... und so viele verschiedene Ränge (sonst ist die Ziehung sinnlos)
RAW = os.path.join(ROOT, "raw")
OUT = os.path.join(ROOT, "..", "app", "data")
MAX_LEN = 250

LEAGUES = {
    "de.1": ("BL", "Bundesliga"),
    "en.1": ("PL", "Premier League"),
    "es.1": ("LL", "La Liga"),
    "it.1": ("SA", "Serie A"),
    "fr.1": ("L1", "Ligue 1"),
}


# Vereine heissen in den Rohdaten je nach Saison anders (ab 2020/21 oft mit "FC").
# Alias -> einheitlicher Anzeigename. Fuer en.1 wird zusaetzlich " FC"/" AFC" am Ende entfernt.
ALIASES = {
    "FC Bayern München": "Bayern München",
    "Bayer 04 Leverkusen": "Bayer Leverkusen",
    "Bor. Mönchengladbach": "Borussia Mönchengladbach",
    "1899 Hoffenheim": "TSG Hoffenheim", "TSG 1899 Hoffenheim": "TSG Hoffenheim",
    "SV Werder Bremen": "Werder Bremen",
    "FC St. Pauli 1910": "FC St. Pauli",
    "SpVgg Greuther Fürth 1903": "SpVgg Greuther Fürth",
    "Club Atlético de Madrid": "Atlético Madrid",
    "CD Alavés": "Deportivo Alavés",
    "RC Celta": "Celta Vigo", "RC Celta de Vigo": "Celta Vigo",
    "RCD Espanyol de Barcelona": "Espanyol Barcelona",
    "Rayo Vallecano de Madrid": "Rayo Vallecano",
    "Real Betis Balompié": "Real Betis",
    "Real Madrid CF": "Real Madrid",
    "Real Sociedad de Fútbol": "Real Sociedad",
    "Real Valladolid CF": "Real Valladolid",
    "FC Internazionale Milano": "Inter Mailand", "Inter": "Inter Mailand",
    "Atalanta BC": "Atalanta",
    "Bologna FC 1909": "Bologna FC",
    "Hellas Verona FC": "Hellas Verona",
    "Juventus FC": "Juventus",
    "SS Lazio": "Lazio Rom", "Lazio Roma": "Lazio Rom",
    "Parma Calcio 1913": "Parma", "Parma FC": "Parma",
    "UC Sampdoria": "Sampdoria",
    "US Sassuolo Calcio": "Sassuolo", "Sassuolo Calcio": "Sassuolo",
    "AS Monaco FC": "AS Monaco",
    "Olympique de Marseille": "Olympique Marseille",
    "Paris Saint-Germain FC": "Paris Saint-Germain",
    "RC Strasbourg Alsace": "RC Strasbourg",
    "Racing Club de Lens": "RC Lens",
    "Stade Rennais FC 1901": "Stade Rennais",
}


# Deutsche Laendernamen (Rest bleibt englisch wie im Datensatz)
NATIONS_DE = {
    "Germany": "Deutschland", "West Germany": "Deutschland", "German DR": "DDR", "Brazil": "Brasilien", "Argentina": "Argentinien",
    "France": "Frankreich", "Spain": "Spanien", "Italy": "Italien", "England": "England",
    "Netherlands": "Niederlande", "Belgium": "Belgien", "Switzerland": "Schweiz", "Austria": "Österreich",
    "Poland": "Polen", "Croatia": "Kroatien", "Serbia": "Serbien", "Denmark": "Dänemark",
    "Sweden": "Schweden", "Norway": "Norwegen", "Finland": "Finnland", "Iceland": "Island",
    "Scotland": "Schottland", "Wales": "Wales", "Ireland": "Irland", "Republic of Ireland": "Irland",
    "Northern Ireland": "Nordirland", "Turkey": "Türkei", "Greece": "Griechenland",
    "Czech Republic": "Tschechien", "Czechoslovakia": "Tschechoslowakei", "Slovakia": "Slowakei",
    "Slovenia": "Slowenien", "Hungary": "Ungarn", "Romania": "Rumänien", "Bulgaria": "Bulgarien",
    "Russia": "Russland", "Soviet Union": "Sowjetunion", "Ukraine": "Ukraine", "Yugoslavia": "Jugoslawien",
    "Bosnia and Herzegovina": "Bosnien und Herzegowina", "North Macedonia": "Nordmazedonien",
    "Albania": "Albanien", "Portugal": "Portugal", "Uruguay": "Uruguay", "Paraguay": "Paraguay",
    "Chile": "Chile", "Colombia": "Kolumbien", "Peru": "Peru", "Ecuador": "Ecuador", "Bolivia": "Bolivien",
    "Venezuela": "Venezuela", "Mexico": "Mexiko", "United States": "USA", "Canada": "Kanada",
    "Costa Rica": "Costa Rica", "Honduras": "Honduras", "Jamaica": "Jamaika", "Cuba": "Kuba",
    "Haiti": "Haiti", "Panama": "Panama", "Japan": "Japan", "South Korea": "Südkorea",
    "North Korea": "Nordkorea", "China PR": "China", "Australia": "Australien", "New Zealand": "Neuseeland",
    "Iran": "Iran", "Iraq": "Irak", "Saudi Arabia": "Saudi-Arabien", "Qatar": "Katar", "Egypt": "Ägypten",
    "Morocco": "Marokko", "Algeria": "Algerien", "Tunisia": "Tunesien", "Nigeria": "Nigeria",
    "Cameroon": "Kamerun", "Ghana": "Ghana", "Senegal": "Senegal", "Ivory Coast": "Elfenbeinküste",
    "South Africa": "Südafrika", "DR Congo": "DR Kongo", "Israel": "Israel", "India": "Indien",
    "Thailand": "Thailand", "Indonesia": "Indonesien", "Luxembourg": "Luxemburg", "Malta": "Malta",
    "Cyprus": "Zypern", "Estonia": "Estland", "Latvia": "Lettland", "Lithuania": "Litauen",
    "Belarus": "Weißrussland", "Georgia": "Georgien", "Armenia": "Armenien", "Azerbaijan": "Aserbaidschan",
    "Kazakhstan": "Kasachstan", "Montenegro": "Montenegro", "Kosovo": "Kosovo", "Moldova": "Moldawien",
    "Faroe Islands": "Färöer", "Trinidad and Tobago": "Trinidad und Tobago", "United Arab Emirates": "Vereinigte Arabische Emirate",
    "Syria": "Syrien", "Lebanon": "Libanon", "Jordan": "Jordanien", "Kuwait": "Kuwait",
    "Zambia": "Sambia", "Zimbabwe": "Simbabwe", "Kenya": "Kenia", "Uganda": "Uganda", "Ethiopia": "Äthiopien",
    "Angola": "Angola", "Mali": "Mali", "Guinea": "Guinea", "Togo": "Togo", "Gabon": "Gabun", "Sudan": "Sudan",
    "Libya": "Libyen", "Mozambique": "Mosambik", "Tanzania": "Tansania", "Congo": "Kongo",
    "Burkina Faso": "Burkina Faso", "Cape Verde": "Kap Verde", "El Salvador": "El Salvador",
    "Guatemala": "Guatemala", "Dominican Republic": "Dominikanische Republik", "Uzbekistan": "Usbekistan",
    "Vietnam": "Vietnam", "Philippines": "Philippinen", "Malaysia": "Malaysia", "Singapore": "Singapur",
    "Hong Kong": "Hongkong", "Taiwan": "Taiwan", "Oman": "Oman", "Bahrain": "Bahrain", "Palestine": "Palästina",
    "East Germany": "DDR", "American Samoa": "Amerikanisch-Samoa", "Antigua and Barbuda": "Antigua und Barbuda",
    "Bangladesh": "Bangladesch", "British Virgin Islands": "Britische Jungferninseln", "Cambodia": "Kambodscha",
    "Cayman Islands": "Kaimaninseln", "Central African Republic": "Zentralafrikanische Republik", "Chad": "Tschad",
    "Comoros": "Komoren", "Cook Islands": "Cookinseln", "Djibouti": "Dschibuti", "Equatorial Guinea": "Äquatorialguinea",
    "Eritrea": "Eritrea", "Fiji": "Fidschi", "French Guiana": "Französisch-Guayana", "Kyrgyzstan": "Kirgisistan",
    "Madagascar": "Madagaskar", "Maldives": "Malediven", "Mauritania": "Mauretanien", "Mongolia": "Mongolei",
    "New Caledonia": "Neukaledonien", "Papua New Guinea": "Papua-Neuguinea", "Rwanda": "Ruanda",
    "Saint Kitts and Nevis": "St. Kitts und Nevis", "Saint Lucia": "St. Lucia", "Saint Martin": "Saint-Martin",
    "Saint Vincent and the Grenadines": "St. Vincent und die Grenadinen", "Serbia and Montenegro": "Serbien und Montenegro",
    "Seychelles": "Seychellen", "Sint Maarten": "Sint Maarten", "Solomon Islands": "Salomonen", "South Sudan": "Südsudan",
    "São Tomé and Príncipe": "São Tomé und Príncipe", "Tajikistan": "Tadschikistan", "Turks and Caicos Islands": "Turks- und Caicosinseln",
    "United States Virgin Islands": "Amerikanische Jungferninseln", "Vietnam Republic": "Südvietnam", "Yemen": "Jemen",
    "Yemen DPR": "Südjemen", "Zaire": "Zaire",
}


def nation(n):
    return NATIONS_DE.get(n, n)


def club_name(raw, code):
    n = ALIASES.get(raw, raw)
    if code == "en.1" and n.endswith((" FC", " AFC")):
        n = n.rsplit(" ", 1)[0]
    return n


def ft(match):
    """Endstand [heim, auswaerts] oder None, wenn nicht gespielt."""
    s = match.get("score")
    if isinstance(s, dict):
        s = s.get("ft")
    if isinstance(s, list) and len(s) == 2 and all(isinstance(x, int) for x in s):
        return s
    return None


def rank_entries(values):
    """values: dict name->wert. Gibt sortierte [name, wert, rang] zurueck.
    Gleicher Wert = gleicher Rang, danach Luecke (1,2,3,3,5).
    Auf MAX_LEN gekuerzt; Gleichstand an der Grenze bleibt komplett drin.
    Wert 0 kommt nicht in die Liste."""
    items = sorted(((n, v) for n, v in values.items() if v > 0), key=lambda kv: (-kv[1], kv[0]))
    out, prev, rank = [], None, 0
    for i, (n, v) in enumerate(items, 1):
        if v != prev:
            rank, prev = i, v
        out.append([n, v, rank])
    if len(out) > MAX_LEN:
        border = out[MAX_LEN - 1][1]
        out = [e for e in out if e[1] >= border]
    return out


def league_tables(code):
    """Zählt je Verein über alle Saisons: Punkte, Tore, Gegentore, Siege, Remis, Niederlagen, Heim-/Auswärtssiege."""
    T = {k: collections.Counter() for k in ("pts", "gf", "ga", "w", "d", "l", "hw", "aw")}
    seasons = []
    for f in sorted(glob.glob(os.path.join(RAW, f"{code}-*.json"))):
        season = os.path.basename(f)[len(code) + 1:-5]
        played = 0
        for m in json.load(open(f, encoding="utf-8"))["matches"]:
            r = ft(m)
            if not r:
                continue
            played += 1
            h, a = club_name(m["team1"], code), club_name(m["team2"], code)
            T["gf"][h] += r[0]; T["gf"][a] += r[1]
            T["ga"][h] += r[1]; T["ga"][a] += r[0]
            if r[0] > r[1]:
                T["pts"][h] += 3; T["w"][h] += 1; T["l"][a] += 1; T["hw"][h] += 1
            elif r[0] < r[1]:
                T["pts"][a] += 3; T["w"][a] += 1; T["l"][h] += 1; T["aw"][a] += 1
            else:
                T["pts"][h] += 1; T["pts"][a] += 1; T["d"][h] += 1; T["d"][a] += 1
        if played:
            seasons.append(season)
    return T, seasons


def build_club_lists():
    lists = []
    for code, (comp, name) in LEAGUES.items():
        T, seasons = league_tables(code)
        if not seasons:
            continue
        since = seasons[0].replace("-", "/")
        span = f"{since}–{seasons[-1].replace('-', '/')}"
        common = " Nur Saisons in der höchsten Liga, Spiele der Liga."
        for key, ck, title, diff, what, note in (
            ("punkte", "pts", f"{name}: Tabelle (Punkte) seit {since}", 1, "die meisten Punkte geholt", "3 Punkte pro Sieg, 1 pro Unentschieden."),
            ("tore", "gf", f"{name}: Meiste Tore seit {since}", 2, "die meisten Tore erzielt", "Gezählt werden nur Tore in Spielen dieser Liga."),
            ("siege", "w", f"{name}: Meiste Siege seit {since}", 2, "die meisten Spiele gewonnen", "Gezählt werden nur Spiele dieser Liga."),
            ("gegentore", "ga", f"{name}: Meiste Gegentore seit {since}", 2, "die meisten Gegentore kassiert", "Gezählt werden nur Gegentore in Spielen dieser Liga."),
            ("niederlagen", "l", f"{name}: Meiste Niederlagen seit {since}", 2, "die meisten Spiele verloren", "Gezählt werden nur Spiele dieser Liga."),
            ("remis", "d", f"{name}: Meiste Unentschieden seit {since}", 3, "die meisten Unentschieden gespielt", "Gezählt werden nur Spiele dieser Liga."),
            ("heimsiege", "hw", f"{name}: Meiste Heimsiege seit {since}", 3, "die meisten Heimsiege geholt", "Gezählt werden nur Heimspiele dieser Liga."),
            ("auswaertssiege", "aw", f"{name}: Meiste Auswärtssiege seit {since}", 3, "die meisten Auswärtssiege geholt", "Gezählt werden nur Auswärtsspiele dieser Liga."),
        ):
            lists.append(dict(
                id=f"{comp.lower()}-{key}", title=title, competition=comp,
                difficulty=diff, type="club", unit=key, period=span,
                subject="Verein", ask="Nenne einen Verein.",
                question=f"Welcher Verein hat in der {name} (Saisons {span}) {what}?",
                note=note + common,
                source="openfootball/football.json (gemeinfrei)",
                entries=rank_entries(dict(T[ck]))))
    return lists


def read_csv(name):
    with open(os.path.join(RAW, name), newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def build_national_lists():
    results = read_csv("results.csv")
    goals = read_csv("goalscorers.csv")
    wins, gf = collections.Counter(), collections.Counter()
    wm_gf, wm_wins = collections.Counter(), collections.Counter()
    wm_matches, em_matches = set(), set()
    games, wm_games, em_gf = collections.Counter(), collections.Counter(), collections.Counter()
    wm_years = collections.defaultdict(set)
    for r in results:
        try:
            h, a = int(r["home_score"]), int(r["away_score"])
        except ValueError:
            continue
        t1, t2 = r["home_team"], r["away_team"]
        gf[t1] += h; gf[t2] += a
        games[t1] += 1; games[t2] += 1
        if h > a: wins[t1] += 1
        elif a > h: wins[t2] += 1
        if r["tournament"] == "UEFA Euro":
            em_matches.add((r["date"], t1, t2))
            em_gf[t1] += h; em_gf[t2] += a
        if r["tournament"] == "FIFA World Cup":
            wm_matches.add((r["date"], t1, t2))
            wm_games[t1] += 1; wm_games[t2] += 1
            wm_years[t1].add(r["date"][:4]); wm_years[t2].add(r["date"][:4])
            wm_gf[t1] += h; wm_gf[t2] += a
            if h > a: wm_wins[t1] += 1
            elif a > h: wm_wins[t2] += 1

    # Nur echte Verbandsmannschaften: Teams ohne ein einziges Spiel in WM, WM-Quali, Kontinental- oder Nations-Turnieren
    # (Jersey, Katalonien, Sansibar, CONIFA-Teams ...) fallen heraus.
    keys = ("FIFA World Cup", "UEFA Euro", "African Cup of Nations", "AFC Asian Cup", "Gold Cup", "CONCACAF Championship",
            "Copa América", "Oceania Nations Cup", "OFC Nations Cup", "UEFA Nations League", "CONCACAF Nations League")
    official = set()
    for r in results:
        if any(k in r["tournament"] for k in keys):
            official.add(r["home_team"]); official.add(r["away_team"])

    wm_scorers, em_scorers = collections.Counter(), collections.Counter()
    for g in goals:
        if g["own_goal"] == "TRUE" or not g["scorer"] or g["scorer"] == "NA":
            continue
        key = f'{g["scorer"]}|{nation(g["team"])}'
        mk = (g["date"], g["home_team"], g["away_team"])
        if mk in wm_matches:
            wm_scorers[key] += 1
        if mk in em_matches:
            em_scorers[key] += 1

    # Elfmeterschießen (shootouts.csv): Gewinner je Nation
    so_wins, so_dates = collections.Counter(), []
    for r in read_csv("shootouts.csv"):
        if r["winner"]:
            so_wins[r["winner"]] += 1; so_dates.append(r["date"][:4])

    def players(counter):
        # gleicher Name in mehreren Laendern -> Land in Klammern anhaengen
        names = collections.Counter(k.split("|")[0] for k in counter)
        return {(k.split("|")[0] if names[k.split("|")[0]] == 1
                 else f'{k.split("|")[0]} ({k.split("|")[1]})'): v
                for k, v in counter.items()}

    src = "martj42/international_results (CC0)"

    SUBJ = {"nation": ("Nation", "Nenne eine Nation."), "player": ("Spieler", "Nenne einen Spieler.")}

    def L(id_, title, diff, typ, unit, period, vals, comp, question, note):
        if typ == "nation":
            merged = collections.Counter()
            for k, v in vals.items():
                if k in official:
                    merged[nation(k)] += v
            vals = merged
        return dict(id=id_, title=title, competition=comp, difficulty=diff,
                    type=typ, unit=unit, period=period, source=src,
                    subject=SUBJ[typ][0], ask=SUBJ[typ][1], question=question, note=note,
                    entries=rank_entries(dict(vals)))

    LS = "Alle A-Länderspiele inkl. Freundschaftsspiele; Elfmeterschießen zählt nicht."
    GS = ("Ohne Eigentore, Elfmetertore zählen. Tore laut Datensatz, bei alten Spielen "
          "teils unvollständig. Gleicher Name in mehreren Ländern: Land in Klammern.")
    return [
        L("nat-siege", "Nationalteams: Meiste Länderspielsiege seit 1872", 2, "nation", "siege", "1872–heute", wins, "NAT",
          "Welche Nation hat seit 1872 die meisten Länderspiele gewonnen?", LS),
        L("nat-tore", "Nationalteams: Meiste Länderspieltore seit 1872", 2, "nation", "tore", "1872–heute", gf, "NAT",
          "Welche Nation hat seit 1872 in Länderspielen die meisten Tore erzielt?", LS),
        L("wm-tore-team", "WM: Meiste Tore der Nationen", 2, "nation", "tore", "1930–heute", wm_gf, "WM",
          "Welche Nation hat bei Weltmeisterschaften (1930 bis heute) insgesamt die meisten Tore erzielt?",
          "Nur Endrunden-Spiele, Qualifikation zählt nicht. Tore im Elfmeterschießen zählen nicht."),
        L("wm-siege-team", "WM: Meiste Siege der Nationen", 1, "nation", "siege", "1930–heute", wm_wins, "WM",
          "Welche Nation hat bei Weltmeisterschaften (1930 bis heute) insgesamt die meisten Spiele gewonnen?",
          "Nur Endrunden-Spiele, Qualifikation zählt nicht. Ein Sieg im Elfmeterschießen zählt nicht."),
        L("wm-schuetzen", "WM: Meiste Tore der Spieler", 2, "player", "tore", "1930–heute", players(wm_scorers), "WM",
          "Welcher Spieler hat bei Weltmeisterschaften (1930 bis heute) insgesamt die meisten Tore erzielt?",
          "Nur Endrunden-Spiele. " + GS),
        L("nat-spiele", "Nationalteams: Meiste Länderspiele seit 1872", 2, "nation", "spiele", "1872–heute", games, "NAT",
          "Welche Nation hat seit 1872 die meisten Länderspiele bestritten?", LS),
        L("nat-elfmeter", "Nationalteams: Meiste gewonnene Elfmeterschießen", 3, "nation", "siege",
          f"{min(so_dates)}–heute", so_wins, "NAT",
          f"Welche Nation hat seit {min(so_dates)} in Länderspielen die meisten Elfmeterschießen gewonnen?",
          "Nur Spiele, die im Elfmeterschießen entschieden wurden (Datensatz ab dem ersten erfassten Elfmeterschießen)."),
        L("wm-spiele-team", "WM: Meiste Spiele der Nationen", 2, "nation", "spiele", "1930–heute", wm_games, "WM",
          "Welche Nation hat bei Weltmeisterschaften (1930 bis heute) insgesamt die meisten Spiele bestritten?",
          "Nur Endrunden-Spiele, Qualifikation zählt nicht."),
        L("wm-teilnahmen", "WM: Meiste Teilnahmen der Nationen", 2, "nation", "teilnahmen", "1930–heute",
          {t: len(y) for t, y in wm_years.items()}, "WM",
          "Welche Nation hat an den meisten Weltmeisterschaften (Endrunden, 1930 bis heute) teilgenommen?",
          "Gezählt werden Endrunden, an denen die Nation mindestens ein Spiel bestritten hat. Qualifikation zählt nicht."),
        L("em-tore-team", "EM: Meiste Tore der Nationen", 2, "nation", "tore", "1960–heute", em_gf, "EM",
          "Welche Nation hat bei Europameisterschaften (Endrunden) insgesamt die meisten Tore erzielt?",
          "Nur Endrunden-Spiele, Qualifikation zählt nicht. Tore im Elfmeterschießen zählen nicht."),
        L("em-schuetzen", "EM: Meiste Tore der Spieler", 3, "player", "tore", "1960–heute", players(em_scorers), "EM",
          "Welcher Spieler hat bei Europameisterschaften (Endrunden) insgesamt die meisten Tore erzielt?",
          "Nur Endrunden-Spiele. " + GS),
    ]


SKIPPED = []
MERGED = []


def accept(l):
    """Prüft eine neue Liste auf Mindestlänge und Rangvielfalt; sonst überspringen und melden."""
    n, ranks = len(l["entries"]), len({e[2] for e in l["entries"]})
    if n < MIN_NEW or ranks < MIN_RANKS:
        SKIPPED.append(f'{l["id"]}: {n} Einträge, {ranks} Ränge (Minimum {MIN_NEW}/{MIN_RANKS})')
        return False
    return True


def make(id_, title, comp, diff, typ, unit, period, question, note, source, vals, source_url=None, license_=None):
    subj = {"player": ("Spieler", "Nenne einen Spieler."), "club": ("Verein", "Nenne einen Verein."),
            "nation": ("Nation", "Nenne eine Nation.")}[typ]
    d = dict(id=id_, title=title, competition=comp, difficulty=diff, type=typ, unit=unit, period=period,
             subject=subj[0], ask=subj[1], question=question, note=note, source=source,
             entries=rank_entries(dict(vals)))
    if source_url: d["sourceUrl"] = source_url
    if license_: d["license"] = license_
    return d


# ---------- Wikipedia-Ranglisten ----------
def wiki_table(key, name_h, val_h, rank_h):
    rec = json.load(open(os.path.join(RAW, "wikipedia", key + ".json"), encoding="utf-8"))
    for t in parse_tables(rec["html"]):
        if len(t) < 20:
            continue
        head = [c.strip().lower() for c in t[0]]
        def col(h): return next((i for i, c in enumerate(head) if c == h.lower()), None)
        ni, vi, ri = col(name_h), col(val_h), col(rank_h)
        if None in (ni, vi, ri):
            continue
        vals = {}
        for r in t[1:]:
            name, v = clean_name(r[ni]), to_int(r[vi])
            if name and v is not None:
                vals[name] = max(v, vals.get(name, 0))
        return vals, rec
    raise RuntimeError(f"Keine passende Tabelle in {key}")


def wiki_list(key, id_, title, comp, diff, unit, period, question, note, name_h, val_h, rank_h):
    vals, rec = wiki_table(key, name_h, val_h, rank_h)
    src = (f'Wikipedia ({rec["lang"]}): „{rec["title"]}“, Version {rec["revid"]} vom {rec["retrieved"]}')
    return make(id_, title, comp, diff, "player", unit, period, question, note, src, vals,
                source_url=rec["url"], license_="CC BY-SA 4.0")


def build_wikipedia_lists():
    W = [
        dict(key="de-bl-einsaetze", id_="bl-spieler-spiele", title="Bundesliga: Meiste Einsätze (ewig)", comp="BL", diff=2,
             unit="spiele", period="1963/64–heute",
             question="Welcher Spieler hat in der Fußball-Bundesliga (seit 1963/64) die meisten Spiele bestritten?",
             note="Alle Bundesliga-Einsätze seit 1963/64. Stand siehe Quelle.",
             name_h="Spieler", val_h="Spiele", rank_h="Rang"),
        dict(key="en-ll-tore", id_="ll-spieler-tore", title="La Liga: Meiste Tore (ewig)", comp="LL", diff=3,
             unit="tore", period="1929–heute",
             question="Welcher Spieler hat in der spanischen La Liga (seit 1929) die meisten Tore erzielt?",
             note="Nur Tore in der höchsten spanischen Liga. Stand siehe Quelle.",
             name_h="Player", val_h="Goals", rank_h="Rank"),
        dict(key="en-ll-einsaetze", id_="ll-spieler-spiele", title="La Liga: Meiste Einsätze (ewig)", comp="LL", diff=3,
             unit="spiele", period="1929–heute",
             question="Welcher Spieler hat in der spanischen La Liga (seit 1929) die meisten Spiele bestritten?",
             note="Gelistet sind Spieler mit mindestens 400 Einsätzen. Stand siehe Quelle.",
             name_h="Player", val_h="Apps", rank_h="Rank"),
        dict(key="fr-sa-tore", id_="sa-spieler-tore", title="Serie A: Meiste Tore (ewig)", comp="SA", diff=3,
             unit="tore", period="1929/30–heute",
             question="Welcher Spieler hat in der höchsten italienischen Liga (Serie A, seit 1929/30) die meisten Tore erzielt?",
             note="Nur Tore in der höchsten italienischen Liga. Stand siehe Quelle.",
             name_h="Joueur", val_h="Buts", rank_h="Rang"),
        dict(key="fr-l1-tore", id_="l1-spieler-tore", title="Ligue 1: Meiste Tore (ewig)", comp="L1", diff=3,
             unit="tore", period="1932/33–heute",
             question="Welcher Spieler hat in der höchsten französischen Liga (Ligue 1, seit 1932/33) die meisten Tore erzielt?",
             note="Nur Tore in der höchsten französischen Liga. Stand siehe Quelle.",
             name_h="Joueur", val_h="Buts", rank_h="Rang"),
        dict(key="it-pl-einsaetze", id_="pl-spieler-spiele", title="Premier League: Meiste Einsätze (ewig)", comp="PL", diff=2,
             unit="spiele", period="1992/93–heute",
             question="Welcher Spieler hat in der englischen Premier League (seit 1992/93) die meisten Spiele bestritten?",
             note="Nur Einsätze in der Premier League. Stand siehe Quelle.",
             name_h="Nome", val_h="Pres.", rank_h="Pos."),
        dict(key="it-pl-tore", id_="pl-spieler-tore", title="Premier League: Meiste Tore (ewig)", comp="PL", diff=2,
             unit="tore", period="1992/93–heute",
             question="Welcher Spieler hat in der englischen Premier League (seit 1992/93) die meisten Tore erzielt?",
             note="Nur Tore in der Premier League. Stand siehe Quelle.",
             name_h="Nome", val_h="Reti", rank_h="#"),
        dict(key="en-bl-tore", id_="bl-spieler-tore", title="Bundesliga: Meiste Tore (ewig)", comp="BL", diff=2,
             unit="tore", period="1963/64–heute",
             question="Welcher Spieler hat in der Fußball-Bundesliga (seit 1963/64) die meisten Tore erzielt?",
             note="Gelistet sind Spieler mit mindestens 100 Bundesliga-Toren. Stand siehe Quelle.",
             name_h="Player", val_h="Goals", rank_h="Rank"),
        dict(key="en-cl-tore", id_="cl-spieler-tore", title="Champions League: Meiste Tore der Spieler (ewig)", comp="CL", diff=2,
             unit="tore", period="1955–heute",
             question="Welcher Spieler hat in der Champions League (und im Europapokal der Landesmeister, seit 1955) die meisten Tore erzielt?",
             note="Alle Tore im Landesmeister-Pokal und in der Champions League. Stand siehe Quelle.",
             name_h="Player", val_h="Goals", rank_h="Rank"),
        dict(key="en-int-tore", id_="nat-schuetzen", title="Nationalspieler: Meiste Länderspieltore (alle A-Länderspiele)", comp="NAT", diff=2,
             unit="tore", period="bis heute",
             question="Welcher Spieler hat in A-Länderspielen (Männer) die meisten Tore für sein Nationalteam erzielt?",
             note="Alle A-Länderspiele, auch Freundschaftsspiele. Gelistet sind Spieler mit mindestens 50 Länderspieltoren. Stand siehe Quelle.",
             name_h="Player", val_h="Goals", rank_h="Rank"),
        dict(key="en-int-caps", id_="nat-spieler-spiele", title="Nationalspieler: Meiste Länderspiele", comp="NAT", diff=2,
             unit="spiele", period="bis heute",
             question="Welcher Spieler hat in A-Länderspielen (Männer) die meisten Spiele für sein Nationalteam bestritten?",
             note="Alle A-Länderspiele, auch Freundschaftsspiele. Gelistet sind Spieler mit mindestens 100 Länderspielen. Stand siehe Quelle.",
             name_h="Player", val_h="Caps", rank_h="Rank"),
        dict(key="de-ger-tore", id_="ger-schuetzen", title="Deutsche Nationalmannschaft: Meiste Länderspieltore", comp="NAT", diff=1,
             unit="tore", period="1908–heute",
             question="Welcher Spieler hat für die deutsche Nationalmannschaft (Männer) die meisten Länderspieltore erzielt?",
             note="Alle A-Länderspiele, auch Freundschaftsspiele. Stand siehe Quelle.",
             name_h="Name", val_h="Tore", rank_h="Pos."),
    ]
    return [wiki_list(**w) for w in W]


# ---------- Bundesliga-Tore seit 2010/11 (OpenLigaDB, ODbL) ----------
def norm_key(s):
    s = unicodedata.normalize("NFD", s.lower())
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in s if unicodedata.category(c) != "Mn")).strip()


def build_openliga_lists():
    names = collections.defaultdict(collections.Counter)   # normierter Name -> Schreibweisen
    goals = collections.Counter()
    seasons = []
    for f in sorted(glob.glob(os.path.join(RAW, "openligadb", "bl1-*.json"))):
        seasons.append(int(f[-9:-5]))
        for m in json.load(open(f, encoding="utf-8")):
            for g in m.get("goals", []):
                if g.get("isOwnGoal"):
                    continue
                n = (g.get("goalGetterName") or "").strip()
                if not n:
                    continue
                if "," in n:                       # "Nachname, Vorname" -> "Vorname Nachname"
                    last, first = [x.strip() for x in n.split(",", 1)]
                    n = f"{first} {last}".strip()
                k = norm_key(n)
                names[k][n] += 1
                goals[k] += 1
    display = {k: max(c, key=lambda s: (len(s), c[s])) for k, c in names.items()}
    vals = {display[k]: v for k, v in goals.items()}
    span = f"{seasons[0]}/{str(seasons[0] + 1)[2:]}–{seasons[-1]}/{str(seasons[-1] + 1)[2:]}"
    return [make("bl-spieler-tore", f"Bundesliga: Meiste Tore seit {seasons[0]}/{str(seasons[0] + 1)[2:]}", "BL", 2,
                 "player", "tore", span,
                 f"Welcher Spieler hat in der Fußball-Bundesliga (Saisons {span}) die meisten Tore erzielt?",
                 "Ohne Eigentore, Elfmetertore zählen. Nur Bundesliga, nicht 2. Liga oder Pokal.",
                 "OpenLigaDB (api.openligadb.de), Datenbank unter ODbL", vals,
                 source_url="https://www.openligadb.de/lizenz", license_="ODbL 1.0")]


# ---------- WM-Datenbank von Fjelstul ----------
def build_worldcup_lists():
    d = os.path.join(RAW, "worldcup")
    rd = lambda n: list(csv.DictReader(open(os.path.join(d, n + ".csv"), encoding="utf-8")))
    def pname(r):
        g, f = r["given_name"], r["family_name"]
        parts = [x for x in (g, f) if x and x != "not applicable"]
        return " ".join(parts)
    apps, yellow, red = collections.Counter(), collections.Counter(), collections.Counter()
    for r in rd("player_appearances"):
        if "Men's" in r["tournament_name"]:
            apps[(r["player_id"], pname(r))] += 1
    for b in rd("bookings"):
        if "Men's" not in b["tournament_name"]:
            continue
        key = (b["player_id"], pname(b))
        if b["yellow_card"] == "1" and b["second_yellow_card"] == "0" and b["red_card"] == "0":
            yellow[key] += 1
        if b["sending_off"] == "1":
            red[key] += 1
    team_yellow, team_red = collections.Counter(), collections.Counter()
    for b in rd("bookings"):
        if "Men's" not in b["tournament_name"]:
            continue
        t = nation(b["team_name"])
        if b["yellow_card"] == "1" and b["second_yellow_card"] == "0" and b["red_card"] == "0":
            team_yellow[t] += 1
        if b["sending_off"] == "1":
            team_red[t] += 1
    def by_name(c):                       # gleiche Namen verschiedener Personen kommen praktisch nicht vor
        out = {}
        for (pid, n), v in c.items():
            out[n] = out.get(n, 0) + v
        return out
    src = ("Fjelstul World Cup Database (© 2023 Joshua C. Fjelstul, Ph.D.), "
           "https://github.com/jfjelstul/worldcup, CC BY-SA 4.0; Auswertung durch dieses Projekt")
    kw = dict(source_url="https://github.com/jfjelstul/worldcup", license_="CC BY-SA 4.0")
    men = "Männer-Weltmeisterschaften 1930–2022"
    return [
        make("wm-spieler-spiele", "WM: Meiste Einsätze der Spieler", "WM", 3, "player", "spiele", "1930–2022",
             f"Welcher Spieler hat bei {men} die meisten Spiele bestritten?",
             "Nur Endrunden, nur Männer. Zählt jeder Einsatz, auch als Einwechselspieler.", src, by_name(apps), **kw),
        make("wm-spieler-gelb", "WM: Meiste gelbe Karten der Spieler", "WM", 3, "player", "karten", "1930–2022",
             f"Welcher Spieler hat bei {men} die meisten gelben Karten bekommen?",
             "Nur Endrunden, nur Männer. Die zweite Gelbe eines Gelb-Roten Platzverweises zählt hier nicht.", src, by_name(yellow), **kw),
        make("wm-spieler-rot", "WM: Meiste Platzverweise der Spieler", "WM", 3, "player", "karten", "1930–2022",
             f"Welcher Spieler hat bei {men} die meisten Platzverweise (Rote Karte oder Gelb-Rot) bekommen?",
             "Nur Endrunden, nur Männer. Direkte Rote Karten und Gelb-Rot zählen zusammen.", src, by_name(red), **kw),
        make("wm-team-gelb", "WM: Meiste gelbe Karten der Nationen", "WM", 2, "nation", "karten", "1930–2022",
             f"Welche Nation hat bei {men} insgesamt die meisten gelben Karten bekommen?",
             "Nur Endrunden, nur Männer. Die zweite Gelbe eines Gelb-Roten Platzverweises zählt hier nicht.", src, team_yellow, **kw),
        make("wm-team-rot", "WM: Meiste Platzverweise der Nationen", "WM", 2, "nation", "karten", "1930–2022",
             f"Welche Nation hat bei {men} insgesamt die meisten Platzverweise (Rote Karte oder Gelb-Rot) bekommen?",
             "Nur Endrunden, nur Männer. Direkte Rote Karten und Gelb-Rot zählen zusammen.", src, team_red, **kw),
    ]


# ---------- Europapokal-Vereine (openfootball, gemeinfrei) ----------
EURO_RX = re.compile(r"^\s+(?:\d{2}:\d{2}\s+)?(.+?\(([A-Z]{2,3})\))\s+v\s+(.+?\(([A-Z]{2,3})\))\s+(\d+-\d+.*)$")
EURO_STOP = {"fc", "cf", "sc", "ac", "afc", "fk", "sk", "sv", "ss", "us", "ud", "cd", "rcd", "rc", "club", "de",
             "calcio", "clube", "nk", "bk", "if", "ff", "royale"}


def euro_score(rest):
    """'3-5 pen. 2-3 a.e.t. (..)' -> (2,3); '3-1 a.e.t. (..)' -> (3,1); '0-2 (0-1)' -> (0,2)"""
    nums = re.findall(r"(\d+)-(\d+)", rest.split("(")[0] if "pen." not in rest else rest)
    pick = nums[1] if "pen." in rest and len(nums) > 1 else nums[0]
    return int(pick[0]), int(pick[1])


def euro_display(raw, country):
    n = ALIASES.get(raw, raw)
    if country == "ENG" and n.endswith((" FC", " AFC")):
        n = n.rsplit(" ", 1)[0]
    return n


def euro_key(name, country):
    toks = [t for t in re.split(r"\W+", norm_key(name)) if t and t not in EURO_STOP]
    return country + ":" + " ".join(toks)


def build_europa_lists():
    """Champions, Europa und Conference League. Vereinsnamen werden über alle drei Wettbewerbe gemeinsam
    vereinheitlicht (sonst steht derselbe Verein unter zwei Namen im Auswahlfeld)."""
    spec = {"cl": ("CL", "Champions League", 2), "el": ("EL", "Europa League", 3), "conf": ("CONF", "Conference League", 3)}
    variants = {}                                      # key -> {Schreibweise: letzte Saison}
    data = {}                                          # comp -> (gf, wins, seasons)
    for comp in spec:
        gf, wins, seasons = collections.Counter(), collections.Counter(), []
        for f in sorted(glob.glob(os.path.join(RAW, "europa", f"{comp}-*.txt"))):
            season = os.path.basename(f)[len(comp) + 1:-4]
            seasons.append(season)
            for line in open(f, encoding="utf-8"):
                m = EURO_RX.match(line)
                if not m:
                    continue
                (t1, c1, t2, c2, rest) = m.groups()
                a, b = euro_score(rest)
                teams = []
                for t, c in ((t1, c1), (t2, c2)):
                    raw = re.sub(r"\s*\([A-Z]{2,3}\)$", "", t)
                    disp = euro_display(raw, c)
                    k = euro_key(disp, c)
                    variants.setdefault(k, {})[disp] = max(season, variants.get(k, {}).get(disp, ""))
                    teams.append(k)
                gf[teams[0]] += a; gf[teams[1]] += b
                if a > b: wins[teams[0]] += 1
                elif b > a: wins[teams[1]] += 1
        data[comp] = (gf, wins, seasons)
    show = {k: max(v, key=lambda d: (v[d], -len(d))) for k, v in variants.items()}   # jüngste Schreibweise
    out = []
    for comp, (code, label, diff) in spec.items():
        gf, wins, seasons = data[comp]
        if not seasons:
            continue
        span = f'{seasons[0].replace("-", "/")}–{seasons[-1].replace("-", "/")}'
        src = "openfootball/champions-league (gemeinfrei)"
        note = ("Nur Gruppenphase und K.-o.-Runde, ohne Qualifikation. Spiele nach Verlängerung zählen mit "
                "dem Endstand, ein Elfmeterschießen gilt als Unentschieden.")
        for key, vals, what in (("tore", gf, "die meisten Tore erzielt"), ("siege", wins, "die meisten Spiele gewonnen")):
            out.append(make(f"{comp}-{key}", f"{label}: Meiste {key.capitalize()} ({span})", code, diff, "club", key, span,
                            f"Welcher Verein hat in der {label} (Saisons {span}) {what}?", note, src,
                            {show[k]: v for k, v in vals.items()}))
    return out


# ---------- einheitliche Schreibweise über alle Listen ----------
SUFFIX = re.compile(r"\s*(\([^)]*\))$")


def canonicalize(lists):
    """Gleicher Name nach Normierung (Akzente, Bindestrich, Großschreibung) = gleiche Person bzw. gleicher Verein.
    Alle Listen bekommen dieselbe Schreibweise, damit das Auswahlfeld keine Doppelgänger zeigt und die Antwort
    nicht an der Schreibweise scheitert. Innerhalb einer Liste steht jede Person nur einmal, deshalb bleibt eine
    Gruppe unverändert, wenn zwei ihrer Namen in derselben Liste vorkommen (verschiedene Personen)."""
    groups = collections.defaultdict(lambda: collections.defaultdict(set))   # (typ, key) -> {basis: Listen}
    for l in lists:
        for e in l["entries"]:
            base = SUFFIX.sub("", e[0])
            groups[(l["type"], norm_key(base))][base].add(l["id"])
    canon, merged = {}, []
    for gk, spellings in groups.items():
        if len(spellings) < 2:
            continue
        in_one_list = collections.Counter(i for ids in spellings.values() for i in ids)
        if any(c > 1 for c in in_one_list.values()):
            continue                                  # verschiedene Personen mit ähnlichem Namen
        best = max(spellings, key=lambda b: (sum(ord(c) > 127 for c in b), len(spellings[b]), b.count("-"), len(b), b))
        for b in spellings:
            canon[(gk[0], b)] = best
        merged.append((gk[0], sorted(spellings), best))
    for l in lists:
        for e in l["entries"]:
            m = SUFFIX.search(e[0]); base = SUFFIX.sub("", e[0])
            new = canon.get((l["type"], base))
            if new and new != base:
                e[0] = new + (" " + m.group(1) if m else "")
    return merged


# Letzter Schritt für alle Vereinslisten: ein Verein = ein Name, in der im Deutschen üblichen Schreibweise.
CLUB_NAMES = {
    'Feyenoord': 'Feyenoord Rotterdam',
    'PSV': 'PSV Eindhoven',
    'FC Red Bull Salzburg': 'RB Salzburg',
    'FC Steaua Bucureşti': 'Steaua Bukarest',
    'FCSB': 'Steaua Bukarest',
    'SL Benfica': 'Benfica Lissabon',
    'Sport Lisboa e Benfica': 'Benfica Lissabon',
    'Sporting CP': 'Sporting Lissabon',
    'Sporting Clube de Portugal': 'Sporting Lissabon',
    'GNK Dinamo Zagreb': 'Dinamo Zagreb',
    'Olympiakos Piraeus': 'Olympiakos Piräus',
    'PAE Olympiakos SFP': 'Olympiakos Piräus',
    'Qarabağ Ağdam FK': 'Qarabağ Ağdam',
    'Qarabağ FK': 'Qarabağ Ağdam',
    '1. FC Heidenheim 1846': '1. FC Heidenheim',
    'VfL Bochum 1848': 'VfL Bochum',
    'AFC Ajax': 'Ajax Amsterdam',
    'AC Milan': 'AC Mailand',
    'ACF Fiorentina': 'AC Florenz',
    'AS Roma': 'AS Rom',
    'SSC Napoli': 'SSC Neapel',
    'Juventus': 'Juventus Turin',
    'Torino FC': 'FC Turin',
    'Atalanta': 'Atalanta Bergamo',
    'Bologna FC': 'FC Bologna',
    'Sampdoria': 'Sampdoria Genua',
    'Genoa CFC': 'CFC Genua',
    'Sassuolo': 'US Sassuolo',
    'Parma': 'Parma Calcio',
    'Cagliari Calcio': 'Cagliari',
    'Udinese Calcio': 'Udinese',
    'Empoli FC': 'FC Empoli',
    'Brescia Calcio': 'Brescia',
    'Benevento Calcio': 'Benevento',
    'Calcio Catania': 'Catania',
    'Carpi FC': 'FC Carpi',
    'Delfino Pescara': 'Pescara',
    'Frosinone Calcio': 'Frosinone',
    'Spezia Calcio': 'Spezia',
    'Como 1907': 'Como',
    'SPAL 2013 Ferrara': 'SPAL Ferrara',
    'US Salernitana 1919': 'US Salernitana',
    'Venezia FC': 'FC Venedig',
    'AC Pisa 1909': 'AC Pisa',
    'Athletic Club': 'Athletic Bilbao',
    'Sevilla FC': 'FC Sevilla',
    'Valencia CF': 'FC Valencia',
    'Villarreal CF': 'FC Villarreal',
    'Getafe CF': 'FC Getafe',
    'Girona FC': 'FC Girona',
    'Cádiz CF': 'FC Cádiz',
    'Córdoba CF': 'FC Córdoba',
    'Elche CF': 'FC Elche',
    'Granada CF': 'FC Granada',
    'Málaga CF': 'FC Málaga',
    'Levante UD': 'UD Levante',
    'Lille OSC': 'OSC Lille',
    'Olympique Lyonnais': 'Olympique Lyon',
    'Stade Brestois 29': 'Stade Brest',
    'Stade de Reims': 'Stade Reims',
    'Angers SCO': 'SCO Angers',
    'Clermont Foot 63': 'Clermont Foot',
    'Toulouse FC': 'FC Toulouse',
    'Le Havre AC': 'AC Le Havre',
    'Amiens SC': 'SC Amiens',
    'ESTAC Troyes': 'ES Troyes AC',
    'Dijon FCO': 'FCO Dijon',
    'Évian Thonon Gaillard': 'Évian TG',
    'AS Nancy Lorraine': 'AS Nancy',
    'Celtic FC': 'Celtic Glasgow',
    'Rangers FC': 'Glasgow Rangers',
    'Aberdeen FC': 'FC Aberdeen',
    'AC Sparta Praha': 'Sparta Prag',
    'SK Slavia Praha': 'Slavia Prag',
    'Viktoria Plzeň': 'Viktoria Pilsen',
    'CSKA Moskva': 'ZSKA Moskau',
    'Spartak Moskva': 'Spartak Moskau',
    'Lokomotiv Moskva': 'Lokomotive Moskau',
    'FK Crvena Zvezda': 'Roter Stern Belgrad',
    'Partizan': 'Partizan Belgrad',
    'Dinamo Kiev': 'Dynamo Kiew',
    'FK Shakhtar Donetsk': 'Schachtar Donezk',
    'FC København': 'FC Kopenhagen',
    'Legia Warszawa': 'Legia Warschau',
    'Club Brugge KV': 'FC Brügge',
    'Standard Liège': 'Standard Lüttich',
    'Galatasaray SK': 'Galatasaray Istanbul',
    'Fenerbahçe': 'Fenerbahçe Istanbul',
    'Beşiktaş': 'Beşiktaş Istanbul',
    'FC Basel 1893': 'FC Basel',
    'BSC Young Boys': 'Young Boys Bern',
    'Panathinaikos': 'Panathinaikos Athen',
    'Sporting Braga': 'SC Braga',
}


def unify_clubs(lists):
    """Wendet CLUB_NAMES an. Stand ein Verein unter zwei Namen in derselben Liste, werden die Werte addiert
    (die Rohdaten schreiben ihn je nach Saison anders) und die Ränge neu vergeben."""
    for l in lists:
        if l["type"] != "club":
            continue
        total = collections.Counter()
        for name, value, _ in l["entries"]:
            total[CLUB_NAMES.get(name, name)] += value
        l["entries"] = rank_entries(dict(total))


PLAYER_NAMES = {
    "Andriy Chevtchenko": "Andriy Shevchenko", "Ernst Wilimowski": "Ernst Willimowski", "Ronnie Worm": "Ronald Worm",
    "Myung-bo Hong": "Hong Myung-bo", "Ji-sung Park": "Park Ji-sung",
    "Woon-jae Lee": "Lee Woon-jae", "Young-pyo Lee": "Lee Young-pyo",
}


def unify_players(lists):
    """Entfernt Sprach-Markierungen ("(en)") aus den Quellen und wendet PLAYER_NAMES an."""
    for l in lists:
        if l["type"] != "player":
            continue
        best = {}
        for name, value, _ in l["entries"]:
            name = re.sub(r" \((?:en|de|fr|it|es)\)$", "", name)
            name = PLAYER_NAMES.get(name, name)
            best[name] = max(value, best.get(name, 0))      # dieselbe Person zweimal in einer Liste: nicht addieren
        l["entries"] = rank_entries(best)


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in glob.glob(os.path.join(OUT, "*.json")):
        os.remove(f)
    # build_openliga_lists() ist absichtlich nicht aktiv: OpenLigaDB nennt Torschützen meist nur mit
    # Nachname oder Initiale ("Reus", "A. Kramaric"), das taugt nicht für ein Namensquiz.
    new = (build_wikipedia_lists() + build_worldcup_lists() + build_europa_lists())
    lists = build_club_lists() + [l for l in build_national_lists() + new if accept(l)]
    unify_clubs(lists)
    unify_players(lists)
    MERGED.extend(canonicalize(lists))
    index, pool = [], {"club": set(), "nation": set(), "player": set()}
    for l in lists:
        with open(os.path.join(OUT, l["id"] + ".json"), "w", encoding="utf-8") as fh:
            json.dump(l, fh, ensure_ascii=False, separators=(",", ":"))
        for e in l["entries"]:
            pool[l["type"]].add(e[0])
        index.append({k: v for k, v in l.items() if k != "entries"} | {"length": len(l["entries"])})
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT, "names.json"), "w", encoding="utf-8") as fh:
        json.dump({k: sorted(v) for k, v in pool.items()}, fh, ensure_ascii=False, separators=(",", ":"))
    for i in index:
        print(f'{i["id"]:18} {i["length"]:4}  {i["title"]}')
    for s in SKIPPED:
        print("ÜBERSPRUNGEN", s)
    for typ, variants, best in MERGED:
        print(f"VEREINHEITLICHT ({typ}): {variants} -> {best!r}")


if __name__ == "__main__":
    main()
