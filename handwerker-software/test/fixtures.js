const settings = {
  firma: 'Müller Sanitär GmbH', inhaber: 'Max Müller', strasse: 'Hauptstr. 5', plz: '80331', ort: 'München',
  telefon: '089 123456', email: 'info@mueller-sanitaer.de', steuernummer: '143/123/45678', ustid: 'DE123456789',
  bank: 'Stadtsparkasse', iban: 'DE02 1203 0000 0000 2020 51', bic: 'BYLADEM1001',
  nummern: { kunde: { prefix: 'K', next: 1002, stellen: 4 }, rechnung: { prefix: 'RE-{JJJJ}-', next: 2, stellen: 4 } },
  datev: { beraterNr: '1001', mandantNr: '1', kontenrahmen: 'SKR03', sachkontenlaenge: 4, wjBeginn: 1, debitorStart: 10000, erloes19: '8400', erloes7: '8300', erloes0: '8200', erloesKU: '8195', bank: '1200' }
};
const kunde = { id: 'k1', nummer: 'K1001', typ: 'Privat', anrede: 'Frau', vorname: 'Anna', nachname: 'Schmidt', strasse: 'Lindenweg 3', plz: '80333', ort: 'München', email: 'anna@example.org' };
const rechnung = {
  id: 'r1', typ: 'rechnung', art: 'Rechnung', nummer: 'RE-2026-0001', status: 'Offen', datum: '2026-11-30', faellig: '2026-12-14', zahlungsziel: 14,
  kundeId: 'k1', betreff: 'Badsanierung OG', kleinunternehmer: false,
  positionen: [
    { art: 'Text', bezeichnung: 'Demontage' },
    { art: 'Lohn', bezeichnung: 'Arbeitsstunde Geselle', menge: 12.5, einheit: 'Std', preis: 58, mwst: 19 },
    { art: 'Material', bezeichnung: 'Duschwanne 90x90\nAcryl, weiß', menge: 1, einheit: 'Stk', preis: 489.5, mwst: 19 },
    { art: 'Material', bezeichnung: 'Fachbuch & "Pflege"', menge: 2, einheit: 'Stk', preis: 12.99, mwst: 7 }
  ]
};
module.exports = { settings, kunde, rechnung, clone: o => JSON.parse(JSON.stringify(o)) };
