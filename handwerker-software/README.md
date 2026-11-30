# Werkbank

Handwerker-Software für Windows. Läuft lokal, ohne Abo und ohne Cloud.

## Funktionen

- Übersicht mit Umsatz, offenen Forderungen, überfälligen Rechnungen, Terminen und aktiven Projekten
- Kundenverwaltung mit Kundennummern, Privat- und Gewerbekunden, CSV-Export
- Katalog für Leistungen und Material mit Einkaufspreis, Verkaufspreis und Aufschlag
- Projekte mit Baustellenadresse, Status, Notizen, Belegen, Zeiten und Terminen
- Wochenkalender für Termine mit Filter nach Mitarbeiter
- Zeiterfassung mit Pausen, Monatsauswertung je Mitarbeiter und CSV-Export
- Offene Stunden eines Projekts mit einem Klick in eine Rechnung übernehmen
- Angebote mit Positionen, Textzeilen, Katalogartikeln, Gültigkeit und Status
- Angebot mit einem Klick in eine Rechnung umwandeln
- Rechnungen, Abschlags- und Schlussrechnungen, Festschreiben mit fortlaufender Nummer
- Storno mit automatischer Stornorechnung
- Zahlungserinnerung als PDF
- Ausweis der Lohnkosten nach § 35a EStG für Privatkunden
- Kleinunternehmerregelung nach § 19 UStG
- Mehrere Steuersätze (19 %, 7 %, 0 %)
- PDF-Export und Druck im Briefformat nach DIN 5008 mit Logo, Bank- und Steuerdaten
- Rechnungsausgangsbuch als CSV für Steuerbüro
- Frei einstellbare Nummernkreise und Textvorlagen
- Automatische tägliche Sicherung (30 Tage) plus manueller Export und Import

## Daten

Alle Daten liegen in `%APPDATA%\Werkbank\werkbank-daten.json`.
Tägliche Sicherungen liegen im Unterordner `sicherungen`.

## Installation für Windows

Variante 1, fertige Datei über GitHub:
1. Im Repository auf "Actions" klicken.
2. Den letzten Lauf von "Werkbank Windows-Build" öffnen.
3. Unter "Artifacts" die Datei "Werkbank-Windows" laden.
4. Darin liegen ein Installer (`Werkbank Setup 1.0.0.exe`) und eine portable Version ohne Installation.

Variante 2, selbst bauen auf einem Windows-PC mit Node.js 22:

```
cd handwerker-software
npm install
npm start            # App direkt starten
npm run build:win    # Installer und portable EXE in dist/
```

## Technik

Electron 33, reines HTML, CSS und JavaScript ohne weitere Abhängigkeiten.
