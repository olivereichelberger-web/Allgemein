# Werkbank

Handwerker-Software für Windows. Läuft lokal im Büro, ohne Abo und ohne Cloud.

Das ausführliche Handbuch mit Screenshots liegt unter `docs/Werkbank-Handbuch.pdf`.

## Funktionen

Büro
- Übersicht mit Umsatz, offenen Forderungen, überfälligen Rechnungen, Terminen, aktiven Projekten und Mitarbeitern auf der Baustelle
- Kunden mit Kundennummer, Leitweg-ID, DATEV-Debitor und CSV-Export
- Katalog für Leistungen und Material mit Einkaufspreis, Verkaufspreis und Aufschlag
- Projekte mit Baustelle, Notizen, Belegen, Zeiten, Fotos und Terminen
- Wochenkalender mit Filter je Mitarbeiter
- Plantafel: Mitarbeiter und Tage im Raster, Projekte per Ziehen und Ablegen einplanen, Überschneidungen rot markiert
- Arbeitsberichte und Aufmaße aus der App in der Projektakte, als PDF, Bericht direkt in eine Rechnung, Aufmaß direkt in ein Angebot
- Mahnwesen in drei Stufen (Zahlungserinnerung, Mahnung, letzte Mahnung) mit Mahnliste, Fristen und Gebühren
- Import von Großhändler-Katalogen im Format Datanorm 4 mit Rabatt und Aufschlag, schnelle Artikelsuche auch bei großen Katalogen
- Zeiterfassung mit Pausen und Monatsauswertung, offene Stunden per Klick in eine Rechnung
- Angebote, per Klick in eine Rechnung umwandeln
- Rechnungen, Abschlags- und Schlussrechnungen, Festschreiben, Storno mit Gutschrift, Zahlungserinnerung
- Lohnkosten nach § 35a EStG, Kleinunternehmerregelung nach § 19 UStG
- PDF und Druck im Briefformat nach DIN 5008 mit Logo

E-Rechnung
- XRechnung 3.0 (CII) als XML-Datei
- ZUGFeRD 2.3 / Factur-X Profil EN 16931 als PDF mit eingebetteter XML
- Prüfung der Pflichtangaben vor dem Export

Steuerbüro
- DATEV-Export als Buchungsstapel (EXTF 700) für SKR03 und SKR04
- Erlöse je Steuersatz, Zahlungseingänge optional, Kontenzuordnung einstellbar
- Rechnungsausgangsbuch als CSV

Mehrplatzbetrieb
- Mehrere PCs arbeiten mit einem gemeinsamen Datenordner (Netzlaufwerk oder NAS)
- Änderungen anderer PCs erscheinen nach wenigen Sekunden
- Dateisperre und Zusammenführung je Datensatz, keine doppelten Rechnungsnummern

Mobile App für die Baustelle
- Android-App, die immer offline arbeitet, auch im Keller ohne Netz
- Alle Einträge landen zuerst auf dem Handy und gleichen sich automatisch ab, sobald das Handy im Firmen-WLAN ist
- Jeder Eintrag kommt genau einmal im Büro an, auch wenn die Verbindung beim Abgleich abreißt
- Der Büro-PC bietet die Android-App im WLAN zum Download an (QR-Code in den Einstellungen)
- Für iPhones läuft dieselbe App im Browser, offline nur solange die Seite geöffnet bleibt
- Läuft im Browser auf jedem Handy im Firmen-WLAN, keine Installation aus dem App Store
- Anmeldung mit Name und PIN
- Stempeluhr, Zeit nachtragen, eigene Termine, Stundenübersicht
- Projekte mit Adresse, Navigation, Anruf beim Kunden
- Fotos und Notizen direkt ins Projekt
- Arbeitsbericht mit Unterschrift des Kunden auf dem Handy
- Aufmaß mit Länge, Breite, Höhe und Abzügen, Mengen rechnet die App

Datensicherheit
- Tägliche automatische Sicherung im Datenordner (30 Tage)
- Export und Import einer kompletten Sicherung

## Einrichtung

1. Einstellungen öffnen, Firmendaten, Ansprechpartner, Telefon, E-Mail, Steuernummer und IBAN eintragen. Diese Angaben braucht die E-Rechnung.
2. Für mehrere PCs: unter "Mehrplatzbetrieb" auf jedem PC denselben Ordner wählen, zum Beispiel `Z:\Werkbank`.
3. Für die mobile App: Mitarbeiter eintragen, je Mitarbeiter eine PIN vergeben, "Mobile App auf diesem PC bereitstellen" anhaken. Den QR-Code mit dem Handy scannen. Die Windows-Firewall fragt beim ersten Start nach, bitte für private Netzwerke zulassen. Die App ist erreichbar, solange Werkbank auf diesem PC läuft.
4. Für DATEV: Berater- und Mandantennummer sowie die Konten mit dem Steuerbüro abstimmen.

## Daten

Ohne gemeinsamen Ordner liegen alle Daten in `%APPDATA%\Werkbank`.
Im Datenordner liegen `werkbank-daten.json`, der Ordner `sicherungen` und der Ordner `fotos`.

## Installation für Windows

Fertige Datei über GitHub:
1. Im Repository auf "Actions" klicken.
2. Den letzten erfolgreichen Lauf von "Werkbank Windows-Build" öffnen.
3. Unter "Artifacts" die Datei "Werkbank-Windows" laden.
4. Darin liegen ein Installer und eine portable Version ohne Installation.

Selbst bauen auf einem Windows-PC mit Node.js 22:

```
cd handwerker-software
npm install
npm test             # automatische Tests
npm start            # App direkt starten
npm run build:win    # Installer und portable EXE in dist/
```

## Automatische Prüfung

Bei jeder Änderung führt GitHub vier Schritte aus:
1. Automatische Tests (`npm test`)
2. Prüfung von sechs Beispielrechnungen mit dem offiziellen KoSIT-Validator und der aktuellen XRechnung-Konfiguration. Die Prüfberichte liegen danach unter "Artifacts" als "KoSIT-Pruefberichte".
3. Android-App (APK), signiert mit dem festen Schlüssel aus `android/app/werkbank.keystore`, damit Updates die alte App ersetzen
4. Windows-Build mit eingebetteter Android-App, nur wenn alles bestanden ist

## Technik

Electron 33, HTML, CSS und JavaScript. Abhängigkeiten: pdf-lib (ZUGFeRD) und qrcode (QR-Code für die mobile App).
