#!/usr/bin/env python3
"""Lädt Wikipedia-Ranglisten, die WM-Datenbank (Fjelstul) und die Europapokal-Spiele
nach tools/raw/. Höflich: Pause zwischen Anfragen, bei HTTP 429 wird gewartet.

Aufruf:  python3 -I tools/download_sources.py
Lizenzen: Wikipedia CC-BY-SA 4.0, Fjelstul World Cup Database CC-BY-SA 4.0,
          openfootball (gemeinfrei/CC0).
"""
import datetime, json, os, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(ROOT, "raw")
UA = {"User-Agent": "rangquiz-private-hobby/0.1 (non-commercial)"}
PAUSE = 4

# (Schlüssel, Sprache, Artikeltitel)
WIKI = [
    ("de-bl-einsaetze", "de", "Liste der Fußballspieler mit den meisten Bundesliga-Einsätzen"),
    ("de-bl-tore", "de", "Liste der erfolgreichsten Torschützen der Fußball-Bundesliga"),
    ("en-ll-tore", "en", "List of La Liga top scorers"),
    ("en-ll-einsaetze", "en", "List of footballers with 400 or more La Liga appearances"),
    ("fr-sa-tore", "fr", "Meilleurs buteurs du championnat d'Italie de football"),
    ("fr-l1-tore", "fr", "Meilleurs buteurs du championnat de France de football"),
    ("fr-eng-tore", "fr", "Meilleurs buteurs du championnat d'Angleterre de football"),
    ("it-pl-einsaetze", "it", "Classifica di presenze in Premier League"),
    ("fr-cl-tore", "fr", "Meilleurs buteurs de la Ligue des champions de l'UEFA"),
    ("fr-el-tore", "fr", "Meilleurs buteurs de la Ligue Europa"),
    ("en-bl-tore", "en", "List of Bundesliga top scorers"),
    ("en-cl-tore", "en", "List of UEFA Champions League top scorers"),
    ("en-el-tore", "en", "List of UEFA Cup and Europa League top scorers"),
    ("en-int-tore", "en", "List of men's footballers with 50 or more international goals"),
    ("de-int-tore", "de", "Liste der Rekordtorschützen in Fußball-Länderspielen"),
    ("de-int-caps", "de", "Liste der Fußball-Rekordnationalspieler"),
    ("en-int-caps", "en", "List of men's footballers with 100 or more international caps"),
    ("de-ger-tore", "de", "Liste der Torschützen der deutschen Fußballnationalmannschaft"),
    ("it-pl-tore", "it", "Classifica dei marcatori della Premier League"),
]
FJELSTUL = ["bookings", "player_appearances", "players", "matches", "goals"]
EURO_SEASONS = [f"{y}-{str(y + 1)[2:]}" for y in range(2011, 2026)]


def get(url):
    for attempt in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                data = r.read()
            time.sleep(PAUSE)
            return data
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code != 429:
                raise
            wait = min(int(e.headers.get("Retry-After", 20)) + 5 * attempt, 90)
            print(f"   429, warte {wait}s")
            time.sleep(wait)
    raise RuntimeError("dauerhaft gedrosselt: " + url)


def wikipedia(only=None):
    out = os.path.join(RAW, "wikipedia")
    os.makedirs(out, exist_ok=True)
    for key, lang, title in WIKI:
        if only and key not in only:
            continue
        q = urllib.parse.urlencode(dict(action="parse", page=title, prop="text|revid",
                                        format="json", redirects=1, disableeditsection=1))
        raw = get(f"https://{lang}.wikipedia.org/w/api.php?{q}")
        d = json.loads(raw)["parse"]
        rec = dict(key=key, lang=lang, title=d["title"], revid=d["revid"],
                   retrieved=datetime.date.today().isoformat(),
                   url=f"https://{lang}.wikipedia.org/wiki/" + urllib.parse.quote(d["title"].replace(" ", "_")),
                   html=d["text"]["*"])
        json.dump(rec, open(os.path.join(out, key + ".json"), "w", encoding="utf-8"), ensure_ascii=False)
        print("wikipedia", key, rec["revid"], len(rec["html"]) // 1000, "KB")


def fjelstul():
    out = os.path.join(RAW, "worldcup")
    os.makedirs(out, exist_ok=True)
    for name in FJELSTUL:
        data = get(f"https://raw.githubusercontent.com/jfjelstul/worldcup/master/data-csv/{name}.csv")
        open(os.path.join(out, name + ".csv"), "wb").write(data)
        print("worldcup", name, len(data) // 1000, "KB")


def europa():
    out = os.path.join(RAW, "europa")
    os.makedirs(out, exist_ok=True)
    for s in EURO_SEASONS:
        for comp in ("cl", "el", "conf"):
            data = get(f"https://raw.githubusercontent.com/openfootball/champions-league/master/{s}/{comp}.txt")
            if data:
                open(os.path.join(out, f"{comp}-{s}.txt"), "wb").write(data)
                print("europa", comp, s, len(data) // 1000, "KB")


if __name__ == "__main__":
    import sys
    if sys.argv[1:]:                  # nur bestimmte Wikipedia-Schlüssel nachladen
        wikipedia(set(sys.argv[1:]))
    else:
        wikipedia()
        fjelstul()
        europa()
