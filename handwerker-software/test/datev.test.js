const test = require('node:test');
const assert = require('node:assert');
const { datevExport, datevBuchungen } = require('../src/datev.js');
const { settings, kunde, rechnung, clone } = require('./fixtures');

const db = () => {
  const bezahlt = clone(rechnung);
  Object.assign(bezahlt, { id: 'r9', nummer: 'RE-2026-0009', status: 'Bezahlt', bezahltAm: '2026-12-03' });
  const entwurf = clone(rechnung);
  Object.assign(entwurf, { id: 'r10', nummer: '', status: 'Entwurf' });
  return { settings, kunden: [kunde], belege: [rechnung, bezahlt, entwurf] };
};

test('Buchungen je Steuersatz, Zahlungen nur im Zeitraum, keine Entwürfe', () => {
  const nov = datevBuchungen(db(), '2026-11-01', '2026-11-30', true);
  assert.equal(nov.length, 4);
  const r1 = nov.filter(b => b.beleg === 'RE-2026-0001');
  assert.deepEqual(r1.map(b => [b.umsatz, b.konto, b.gegenkonto]), [[1445.26, '11001', '8400'], [27.8, '11001', '8300']]);
  const dez = datevBuchungen(db(), '2026-12-01', '2026-12-31', true);
  assert.deepEqual(dez.map(b => [b.umsatz, b.konto, b.gegenkonto, b.datum]), [[1473.06, '1200', '11001', '2026-12-03']]);
});

test('EXTF-Datei: Kopf, Spalten und Zahlenformat', () => {
  const { text, anzahl } = datevExport(db(), '2026-11-01', '2026-11-30', true, new Date(2026, 11, 1, 9, 30, 0));
  const zeilen = text.trim().split('\r\n');
  assert.equal(anzahl, 4);
  const kopf = zeilen[0].split(';');
  assert.equal(kopf[0], '"EXTF"');
  assert.equal(kopf[1], '700');
  assert.equal(kopf[2], '21');
  assert.equal(kopf[5], '20261201093000000');
  assert.equal(kopf[10], '1001');
  assert.equal(kopf[12], '20260101');
  assert.equal(kopf[14], '20261101');
  assert.equal(kopf[26], '"03"');
  assert.match(zeilen[1], /^Umsatz \(ohne Soll\/Haben-Kz\);Soll\/Haben-Kennzeichen/);
  assert.match(zeilen[2], /^1445,26;"S";"EUR";;;"";11001;8400;"";3011;"RE-2026-0001"/);
});

test('Storno-Gutschrift bucht im Haben', () => {
  const st = clone(rechnung);
  Object.assign(st, { id: 'st', nummer: 'RE-2026-0003', art: 'Gutschrift', status: 'Storniert', positionen: rechnung.positionen.map(p => ({ ...p, menge: -(p.menge || 0) })) });
  const b = datevBuchungen({ settings, kunden: [kunde], belege: [st] }, '2026-11-01', '2026-11-30');
  assert.ok(b.every(x => x.sh === 'H' && x.umsatz < 0));
});
