#!/usr/bin/env python3
"""Zusatzlisten nur für Fußball Tenable -> app/data/tenable.json.

Aufruf:  python3 -I tools/build_tenable.py             (aus den gespeicherten Seiten)
         python3 -I tools/build_tenable.py --download  (Seiten vorher neu laden)
Quellen: englische Wikipedia (CC BY-SA 4.0). Vorher tools/build_lists.py laufen lassen (Namensbestand).
"""
import html, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)
import wikitables  # noqa: E402

RAW = os.path.join(ROOT, "raw", "tenable")
DATA = os.path.join(ROOT, "..", "app", "data")

PAGES = {
    "trans": "List of most expensive association football transfers",
    "stadde": "List of football stadiums in Germany",
    "ballon": "Ballon d'Or",
    "fam": "List of association football families",
    "fam_eu": "List of European association football families",
    "fam_en": "List of English association football families",
    "fam_es": "List of Spanish association football families",
    "fam_sa": "List of South American association football families",
    "fam_af": "List of African association football families",
}


def download():
    os.makedirs(RAW, exist_ok=True)
    for key, title in PAGES.items():
        q = urllib.parse.urlencode(dict(format="json", action="parse", page=title, prop="text", redirects=1,
                                        disableeditsection=1))
        req = urllib.request.Request("https://en.wikipedia.org/w/api.php?" + q,
                                     headers={"User-Agent": "fussball-quiz-datenbau/1.0"})
        text = json.load(urllib.request.urlopen(req, timeout=60))["parse"]["text"]["*"]
        with open(os.path.join(RAW, key + ".html"), "w", encoding="utf-8") as fh:
            fh.write(text)
        print("geladen:", title)
        time.sleep(6)                       # Wikipedia drosselt schnelle Abfragen


def page(key):
    with open(os.path.join(RAW, key + ".html"), encoding="utf-8") as fh:
        return fh.read()


def norm(s):
    s = unicodedata.normalize("NFD", s.lower().replace("ß", "ss").replace("ø", "o").replace("ı", "i").replace("ð", "d"))
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in s if not unicodedata.combining(c))).strip()


def ranked(pairs):
    """[(name, wert)] absteigend -> [name, wert, rang] mit gleichem Rang bei gleichem Wert."""
    out, prev, rank = [], None, 0
    for i, (n, v) in enumerate(sorted(pairs, key=lambda p: (-p[1], p[0])), 1):
        if v != prev:
            rank, prev = i, v
        out.append([n, v, rank])
    return out


# ---------- Ranglisten ----------
def transfers():
    best = {}
    for r in wikitables.parse_tables(page("trans"))[0][1:]:
        name = re.sub(r"\s*\(\d+\)$", "", r[1]).strip()
        fee = float(re.sub(r"[^0-9.]", "", r[5]))
        best[name] = max(fee, best.get(name, 0))          # je Spieler zählt der teuerste Wechsel
    return ranked(best.items())


STADIUM_DE = {"Olympiastadion Munich": "Olympiastadion München"}


def stadiums():
    out = {}
    for r in wikitables.parse_tables(page("stadde"))[0][1:]:
        name = re.sub(r"\s*\(.*?\)", "", r[2]).strip()
        cap = int(re.sub(r"\D", "", r[3].split()[0]))
        out[STADIUM_DE.get(name, name)] = cap
    return ranked(out.items())


# ---------- Mengen ohne Reihenfolge ----------
def ballon_winners():
    table = next(t for t in wikitables.parse_tables(page("ballon")) if t and t[0][:2] == ["Player", "Winner"])
    out = []
    for r in table[1:]:
        m = re.match(r"(\d+)\s*\((.*)\)", r[1])
        if m:
            out.append([r[0], m.group(2), 1])
    return out


# (Nachname als Antwort, die beiden Personen). Jedes Paar muss in EINEM Eintrag der Wikipedia-Familienlisten
# vorkommen, sonst fällt es beim Bauen heraus.
BROTHERS = [
    ("Boateng", "Jérôme", "Kevin-Prince"), ("Kroos", "Toni", "Felix"), ("Bender", "Lars", "Sven"),
    ("Förster", "Bernd", "Karlheinz"), ("Allofs", "Klaus", "Thomas"), ("Rummenigge", "Karl-Heinz", "Michael"),
    ("Kremers", "Helmut", "Erwin"), ("Walter", "Fritz", "Ottmar"), ("Altıntop", "Halil", "Hamit"),
    ("Hoeneß", "Uli", "Dieter"), ("Funkel", "Friedhelm", "Wolfgang"), ("Götze", "Mario", "Felix"),
    ("Hazard", "Eden", "Thorgan"), ("Touré", "Yaya", "Kolo"), ("Neville", "Gary", "Phil"),
    ("Charlton", "Bobby", "Jack"), ("de Boer", "Frank", "Ronald"), ("Koeman", "Ronald", "Erwin"),
    ("Laudrup", "Michael", "Brian"), ("Inzaghi", "Filippo", "Simone"), ("Baresi", "Franco", "Giuseppe"),
    ("Cannavaro", "Fabio", "Paolo"), ("Lucarelli", "Cristiano", "Alessandro"), ("Milito", "Diego", "Gabriel"),
    ("Williams", "Iñaki", "Nico"), ("Hernández", "Lucas", "Theo"), ("Pogba", "Paul", "Mathias"),
    ("Lukaku", "Romelu", "Jordan"), ("Bellingham", "Jude", "Jobe"), ("Alcântara", "Thiago", "Rafinha"),
    ("Xhaka", "Granit", "Taulant"), ("Ayew", "André", "Jordan"), ("Higuaín", "Gonzalo", "Federico"),
    ("Ferdinand", "Rio", "Anton"), ("Mac Allister", "Alexis", "Kevin"), ("Donnarumma", "Gianluigi", "Antonio"),
    ("da Silva", "Rafael", "Fábio"), ("Nordahl", "Gunnar", "Knut"), ("Wright-Phillips", "Shaun", "Bradley"),
    ("Doué", "Désiré", "Guéla"), ("Timber", "Jurriën", "Quinten"), ("Thuram", "Marcus", "Khéphren"),
]
FATHER_SON = [
    ("Maldini", "Cesare", "Paolo"), ("Schmeichel", "Peter", "Kasper"), ("Zidane", "Zinedine", "Luca"),
    ("Haaland", "Alf-Inge", "Erling"), ("Klinsmann", "Jürgen", "Jonathan"), ("Thuram", "Lilian", "Marcus"),
    ("Chiesa", "Enrico", "Federico"), ("Simeone", "Diego", "Giovanni"), ("Kluivert", "Patrick", "Justin"),
    ("Blind", "Danny", "Daley"), ("Cruyff", "Johan", "Jordi"), ("Alonso", "Periko", "Xabi"),
    ("Verón", "Juan Ramón", "Juan Sebastián"), ("Forlán", "Pablo", "Diego"), ("Reina", "Miguel", "Pepe"),
    ("Lampard", "Frank Sr", "Frank"), ("Redknapp", "Harry", "Jamie"), ("Hagi", "Gheorghe", "Ianis"),
    ("Larsson", "Henrik", "Jordan"), ("Weah", "George", "Timothy"), ("Gudjohnsen", "Arnór", "Eiður"),
    ("Busquets", "Carles", "Sergio"), ("Sané", "Souleyman", "Leroy"), ("Djorkaeff", "Jean", "Youri"),
    ("Conceição", "Sérgio", "Francisco"), ("Mazzola", "Valentino", "Sandro"), ("Kroos", "Roland", "Toni"),
    ("Koeman", "Martin", "Ronald"), ("Laudrup", "Finn", "Michael"), ("Ayew", "Abedi", "André"),
    ("Hazard", "Thierry", "Eden"), ("Bergkamp", "Dennis", "Mitchel"), ("Sheringham", "Teddy", "Charlie"),
]


def family_entries():
    out = []
    for key in ("fam", "fam_eu", "fam_en", "fam_es", "fam_sa", "fam_af"):
        for li in re.findall(r"<li>((?:(?!<li>).)*?)</li>", page(key), re.S):
            out.append(" " + norm(html.unescape(re.sub(r"<[^>]+>", "", li))) + " ")
    return out


def verified(pairs, entries, label):
    """Behält nur Paare, deren beide Vornamen und der Nachname in einem Quelleneintrag stehen."""
    out, missing = [], []
    for surname, a, b in pairs:
        words = [f" {norm(x)} " for x in (surname, a.replace(" Sr", ""), b)]
        if any(all(w in e for w in words) for e in entries):
            out.append([surname, f"{a} & {b}", 1])
        else:
            missing.append(f"{surname} ({a}/{b})")
    print(f"{label}: {len(out)} bestätigt; nicht in der Quelle bestätigt: {', '.join(missing) or '-'}")
    return out


def main():
    if "--download" in sys.argv:
        download()
    with open(os.path.join(DATA, "names.json"), encoding="utf-8") as fh:
        names = json.load(fh)
    entries = family_entries()
    src = "Wikipedia (englisch), CC BY-SA 4.0"

    def L(id_, title, question, typ, unit, ent, ask, pool, is_set=False):
        d = dict(id=id_, title=title, competition="EXTRA", difficulty=2, type=typ, unit=unit, question=question,
                 ask=ask, source=src, pool=pool, entries=ent)
        if is_set:
            d["set"] = True
        return d

    tr, st = transfers(), stadiums()
    bro, fs = verified(BROTHERS, entries, "Brüder"), verified(FATHER_SON, entries, "Vater/Sohn")
    ballon = ballon_winners()
    lists = [
        L("x-transfers", "Teuerste Transfers", "Welche Spieler waren die teuersten Transfers aller Zeiten?",
          "player", "Mio. €", tr, "Nenne einen Spieler.", "transfers"),
        L("x-stadien", "Größte Stadien in Deutschland", "Welche sind die größten Fußballstadien in Deutschland?",
          "stadium", "Plätze", st, "Nenne ein Stadion.", "stadium"),
        L("x-ballon", "Ballon-d'Or-Gewinner", "Nenne 10 Spieler, die den Ballon d'Or gewonnen haben.",
          "player", "", ballon, "Nenne einen Spieler.", "ballon", True),
        L("x-brueder", "Brüder im Profifußball", "Nenne 10 Brüderpaare im Profifußball (Nachname reicht).",
          "family", "", bro, "Nenne den Nachnamen.", "family", True),
        L("x-vater-sohn", "Vater und Sohn", "Nenne 10 Vater-Sohn-Paare im Profifußball (Nachname reicht).",
          "family", "", fs, "Nenne den Nachnamen.", "family", True),
    ]
    # Vorschlagsbestände: viel größer als die richtigen Antworten, damit die Vorschläge nichts verraten
    players = names["player"]
    surnames = {p.split(" ", 1)[1] if " " in p else p for p in (re.sub(r" \(.*\)$", "", x) for x in players)}
    surnames |= {e[0] for l in (bro, fs) for e in l}
    pools = {
        "transfers": sorted(set(players) | {e[0] for e in tr}),
        "ballon": sorted(set(players) | {e[0] for e in ballon}),
        "stadium": sorted({e[0] for e in st}),
        "family": sorted(surnames),
    }
    with open(os.path.join(DATA, "tenable.json"), "w", encoding="utf-8") as fh:
        json.dump({"lists": lists, "pools": pools}, fh, ensure_ascii=False, separators=(",", ":"))
    for l in lists:
        top = l["entries"] if l.get("set") else [e for e in l["entries"] if e[2] <= 10]
        print(f'{l["id"]:14} {len(l["entries"]):4} Einträge, wertbar {len(top):3}: ' +
              ", ".join(e[0] for e in top[:10]))
    print("Stadion-Bestand:", len(pools["stadium"]))


if __name__ == "__main__":
    main()
