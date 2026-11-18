# Offene Punkte: myWiki

Von Claude gepflegt. Eine Zeile je Punkt, neue unten anhängen, nichts löschen. Format:
`- #Nr · Status · Datum · Titel. Kurzbeschreibung (Herkunft)`. Status: `offen`, `in Arbeit`,
`erledigt JJJJ-MM-TT (Commit)`, `verworfen (Grund)`.

- #1 · offen · 2026-11-09 · DOI einer Quelle lässt sich nicht leeren. `PATCH /api/ai/sources/{id}` übernimmt Titel, Autoren und Jahr, ignoriert aber `doi: null` und `doi: ""`; bei `C3_Pahl_Beitz_2021_Teil1_S1-579.pdf` (ICED27 Literatur) bleibt deshalb die beim Ablegen falsch zugeordnete DOI 10.1007/b137606 (Auflage 2005) stehen (ICED27-Paper-Session 09.11.).
- #2 · offen · 2026-11-09 · Automatische CrossRef-Zuordnung trifft bei Buchteilen die falsche Auflage. Der erste Teil des geteilten Pahl/Beitz (2021) bekam Titel, Jahr und DOI der Auflage von 2005 mit Herkunft `crossref`; eine Plausibilitätsprüfung (Jahr im Dateinamen gegen CrossRef-Jahr) fehlt (ICED27-Paper-Session 09.11.).
- #3 · erledigt 2026-11-18 (siehe Commit „Write Docling output as UTF-8“) · 2026-11-09 · UTF-8-Korrektur in `tools/docling/convert.py` ist nicht committet. Die Zeile `sys.stdout.reconfigure(encoding="utf-8")` vom 04.11. liegt nur im Arbeitsverzeichnis (ICED27-Paper-Session 04.11.).
