/* Erzeugt typische XRechnungen für die Prüfung mit dem offiziellen KoSIT-Validator.
   Aufruf: node test/kosit-beispiele.js <zielordner> */
const fs = require('fs');
const path = require('path');
const { erzeugeCII, pruefeERechnung } = require('../src/erechnung.js');
const { settings, kunde, rechnung, clone } = require('./fixtures');

const ziel = process.argv[2] || 'kosit-rechnungen';
fs.mkdirSync(ziel, { recursive: true });

const gewerbe = { id: 'k2', nummer: 'K1002', typ: 'Gewerbe', firma: 'Bäckerei Huber KG', vorname: 'Josef', nachname: 'Huber', strasse: 'Marktplatz 12', plz: '85354', ort: 'Freising', email: 'buero@baeckerei-huber.de', ustid: 'DE987654321' };
const behoerde = { id: 'k4', nummer: 'K1004', typ: 'Öffentlich', firma: 'Gemeinde Haar', strasse: 'Kirchenstraße 1', plz: '85540', ort: 'Haar', email: 'bauamt@haar.example', leitwegId: '04011000-12345-34' };

const faelle = [];
const fall = (name, b, ctx) => faelle.push({ name, b, ctx: { settings, kunde, ...ctx } });

fall('01-privat-19-und-7-prozent', rechnung);

const gw = clone(rechnung);
Object.assign(gw, { nummer: 'RE-2026-0010', kundeId: 'k2', leistungVon: '2026-11-02', leistungBis: '2026-11-27' });
fall('02-gewerbe-mit-ustid-und-zeitraum', gw, { kunde: gewerbe });

const ab = clone(rechnung);
Object.assign(ab, { nummer: 'RE-2026-0011', art: 'Abschlagsrechnung', positionen: [{ art: 'Material', bezeichnung: 'Gas-Brennwerttherme 35 kW\ninkl. Abgassystem', menge: 1, einheit: 'Stk', preis: 4890, mwst: 19 }] });
fall('03-abschlagsrechnung', ab, { kunde: gewerbe });

const ku = clone(rechnung);
Object.assign(ku, { nummer: 'RE-2026-0012', kleinunternehmer: true });
fall('04-kleinunternehmer', ku, { settings: { ...settings, ustid: '' } });

const st = clone(rechnung);
Object.assign(st, { nummer: 'RE-2026-0013', art: 'Gutschrift', stornoVon: rechnung.id, positionen: rechnung.positionen.map(p => ({ ...p, menge: p.art === 'Text' ? p.menge : -p.menge })) });
fall('05-storno-gutschrift', st, { original: rechnung });

const bh = clone(rechnung);
Object.assign(bh, { nummer: 'RE-2026-0014', kundeId: 'k4', betreff: 'Wartung Sanitäranlagen Rathaus', positionen: [
  { art: 'Lohn', bezeichnung: 'Wartung Sanitäranlagen', menge: 6, einheit: 'Std', preis: 72, mwst: 19 },
  { art: 'Lohn', bezeichnung: 'Anfahrt', menge: 1, einheit: 'pauschal', preis: 35, mwst: 19 },
  { art: 'Material', bezeichnung: 'Dichtungen', menge: 12, einheit: 'Stk', preis: 1.95, mwst: 19 },
  { art: 'Material', bezeichnung: 'Kupferrohr 22 mm', menge: 3.5, einheit: 'm', preis: 14.8, mwst: 19 }
] });
fall('06-behoerde-mit-leitweg-id', bh, { kunde: behoerde });

let fehler = 0;
for (const { name, b, ctx } of faelle) {
  const fehlt = pruefeERechnung(b, ctx);
  if (fehlt.length) { console.error(`${name}: ${fehlt.join(', ')}`); fehler++; continue; }
  fs.writeFileSync(path.join(ziel, `${name}.xml`), erzeugeCII(b, ctx, 'xrechnung'));
  console.log(`erzeugt: ${name}.xml`);
}
process.exit(fehler ? 1 : 0);
