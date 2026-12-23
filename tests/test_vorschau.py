"""Prüft, dass die geschützte Vorschau (vorschau/) geschützt bleibt.

Die Seite zeigt ihren Inhalt nur mit dem Schlüssel aus einem privaten Link. Im
Repository liegt der Inhalt ausschließlich verschlüsselt in vorschau/paket.js.
Dieser Test stellt sicher:

- Die Seite soll nicht in Suchmaschinen: noindex, nofollow, kein Referrer, nicht in
  Sitemap, llms.txt oder robots.txt, von keiner anderen Seite verlinkt.
- Ohne Schlüssel steht nur ein kurzer Hinweis da, paket.js enthält nur das Chiffrat.
- Es liegen nur die vier vorgesehenen Dateien im Ordner, also weder Schlüssel noch Klartext.
- Es werden keine fremden Dateien geladen.

Aufruf: python -m unittest discover -s tests
"""
from __future__ import annotations

import base64
import json
import re
import sys
import unittest
from html import unescape
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(WURZEL / "tools"))

import website_bauen  # noqa: E402

ORDNER = WURZEL / "vorschau"
DATEIEN = ["index.html", "oeffnen.js", "paket.js", "seite.css"]
SICHTBAR = (
    "Geschützte Vorschau Die Seite wird geöffnet. Dieser Link ist nicht vollständig. Bitte verwenden Sie den Link "
    "aus unserer E-Mail oder schreiben Sie an info@ing-bassam.de. Diese Seite braucht JavaScript."
)
# Verweise auf den Ordner, nicht auf Bilder wie /vorschau.png.
VERWEIS = re.compile(r"(?<![\w-])/vorschau(?:/|[\"'#?\s<])")


class GeschuetzteVorschau(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (ORDNER / "index.html").read_text(encoding="utf-8")

    def test_nur_vorgesehene_dateien(self):
        self.assertEqual(sorted(p.relative_to(ORDNER).as_posix() for p in ORDNER.rglob("*")), DATEIEN)
        for name in DATEIEN:
            self.assertTrue(website_bauen.zur_website(f"vorschau/{name}"), name)
        self.assertFalse(website_bauen.zur_website("vorschau/schluessel.txt"))

    def test_kein_suchmaschinenindex(self):
        self.assertIn('<meta name="robots" content="noindex, nofollow">', self.html)
        self.assertIn('<meta name="referrer" content="no-referrer">', self.html)
        for wort in ('rel="canonical"', "application/ld+json", 'property="og:', 'name="description"'):
            self.assertNotIn(wort, self.html)

    def test_nirgends_genannt_oder_verlinkt(self):
        funde = []
        for pfad in website_bauen.auswahl():
            if pfad.startswith("vorschau/") or not pfad.endswith((".html", ".js", ".txt", ".xml", ".css")):
                continue
            if VERWEIS.search((WURZEL / pfad).read_text(encoding="utf-8", errors="replace")):
                funde.append(pfad)
        self.assertEqual(funde, [])

    def test_sicherheitsregeln(self):
        csp = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        # blob: braucht die Seite, um das entschlüsselte Skript zu starten.
        for regel in ("default-src 'self'", "script-src 'self' blob:;", "style-src 'self';", "connect-src 'none'",
                      "object-src 'none'", "base-uri 'self'"):
            self.assertIn(regel, csp)
        self.assertNotIn("unsafe", csp)
        self.assertNotRegex(self.html, r'(?:src|href)="(?:https?:)?//')

    def test_ohne_schluessel_nur_hinweis(self):
        rumpf = self.html.split("<body>", 1)[1]
        text = re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", "", rumpf))).strip()
        self.assertEqual(text, SICHTBAR)

    def test_paket_nur_chiffrat(self):
        roh = (ORDNER / "paket.js").read_text(encoding="utf-8")
        treffer = re.fullmatch(r"// [^\n]*\nexport default (\{[^\n]*\});\n", roh)
        self.assertIsNotNone(treffer, "paket.js: nur Kopfkommentar und export default {…}")
        paket = json.loads(treffer.group(1))
        self.assertEqual(set(paket), {"v", "iv", "daten"})
        self.assertEqual(len(base64.b64decode(paket["iv"], validate=True)), 12)
        chiffrat = base64.b64decode(paket["daten"], validate=True)
        self.assertGreater(len(chiffrat), 1000)
        # Verschlüsselte Bytes sehen zufällig aus, lesbarer Text nicht.
        self.assertLess(sum(32 <= b < 127 for b in chiffrat) / len(chiffrat), 0.5)


if __name__ == "__main__":
    unittest.main()
