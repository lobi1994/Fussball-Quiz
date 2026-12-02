"""Liest Tabellen aus Wikipedia-HTML (action=parse) in einfache Zeilenlisten.
Rowspan/Colspan werden aufgelöst; Fußnoten, Zeilenumbrüche und Zusatzzeichen entfernt."""
import re
from html.parser import HTMLParser


class _Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self.stack = [], []   # stack: offene Tabellen (verschachtelt möglich)
        self.skip = 0                      # Tiefe in <sup>/<style>/<script>

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "table":
            self.stack.append({"rows": [], "row": None, "cell": None})
        elif not self.stack:
            return
        t = self.stack[-1]
        if tag in ("sup", "style", "script"):
            self.skip += 1
        elif tag == "tr":
            t["row"] = []
        elif tag in ("td", "th") and t["row"] is not None:
            t["cell"] = {"text": [], "rs": int(re.sub(r"\D", "", a.get("rowspan", "1")) or 1),
                         "cs": int(re.sub(r"\D", "", a.get("colspan", "1")) or 1), "head": tag == "th"}
        elif tag == "br" and t["cell"] is not None:
            t["cell"]["text"].append(" ")

    def handle_endtag(self, tag):
        if not self.stack:
            return
        t = self.stack[-1]
        if tag in ("sup", "style", "script") and self.skip:
            self.skip -= 1
        elif tag in ("td", "th") and t["cell"] is not None and t["row"] is not None:
            c = t["cell"]; t["cell"] = None
            c["text"] = re.sub(r"\s+", " ", "".join(c["text"])).strip()
            t["row"].append(c)
        elif tag == "tr" and t["row"] is not None:
            t["rows"].append(t["row"]); t["row"] = None
        elif tag == "table":
            self.tables.append(self.stack.pop()["rows"])

    def handle_data(self, data):
        if self.stack and not self.skip and self.stack[-1]["cell"] is not None:
            self.stack[-1]["cell"]["text"].append(data)


def parse_tables(html):
    """-> Liste von Tabellen; Tabelle = Liste von Zeilen; Zeile = Liste von Strings."""
    p = _Parser()
    p.feed(html)
    out = []
    for rows in p.tables:
        grid, pending = [], {}     # pending: Spalte -> (Rest-Zeilen, Text)
        for row in rows:
            cells, col = [], 0
            it = iter(row)
            cur = next(it, None)
            while cur is not None or col in pending:
                if col in pending:
                    left, text = pending[col]
                    cells.append(text)
                    if left > 1: pending[col] = (left - 1, text)
                    else: del pending[col]
                    col += 1
                    continue
                for k in range(cur["cs"]):
                    cells.append(cur["text"])
                    if cur["rs"] > 1: pending[col + k] = (cur["rs"] - 1, cur["text"])
                col += cur["cs"]
                cur = next(it, None)
            grid.append(cells)
        out.append(grid)
    return out


def clean_name(s):
    """Entfernt Fußnoten-Reste und Markierungen: 'Raúl [1] †' -> 'Raúl'."""
    s = re.sub(r"\[[^\]]*\]", "", s)
    s = re.sub(r"[†‡*†‡§#]+", "", s)
    s = re.sub(r"\(\s*\d+\s*\)", "", s)           # '(2)' Mehrfach-Hinweise
    return re.sub(r"\s+", " ", s).strip(" ,;")


def to_int(s):
    """'1 234', '1,234', '1.234', '124*' -> int, sonst None."""
    s = re.sub(r"\[[^\]]*\]", "", s)
    m = re.search(r"\d[\d\s  .,]*", s)
    if not m:
        return None
    digits = re.sub(r"[\s  .,]", "", m.group(0))
    return int(digits) if digits else None
