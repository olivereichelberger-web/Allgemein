const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { aufmassZeile, aufmassSummen, naechsteMahnstufe, mahnSumme, MAHNSTUFEN } = require('../src/core.js');
const { parseDatanorm, datanormZuArtikel, dekodiereDatanorm } = require('../src/datanorm.js');
const { DataStore } = require('../lib/datastore.js');
const { createMobilServer } = require('../lib/mobil-server.js');
const { rechnung, clone } = require('./fixtures');

test('Aufmaß: Mengen, Einheiten, Abzüge und Summen', () => {
  assert.deepEqual(aufmassZeile({ anzahl: '', l: '3,5', b: '2,4' }), { menge: 8.4, einheit: 'm²', formel: '3,5 × 2,4' });
  assert.deepEqual(aufmassZeile({ anzahl: '4' }), { menge: 4, einheit: 'Stk', formel: '4' });
  assert.equal(aufmassZeile({ l: '12,5' }).einheit, 'm');
  assert.equal(aufmassZeile({ anzahl: 2, l: 1, b: 2, h: 0.5 }).menge, 2);
  assert.equal(aufmassZeile({ anzahl: 2, l: 1, b: 2, h: 0.5 }).einheit, 'm³');
  assert.equal(aufmassZeile({ l: '0,9', b: '2', abzug: true }).menge, -1.8);
  const s = aufmassSummen([
    { bezeichnung: 'Wandfliesen', ort: 'Bad', l: '3', b: '2,5' },
    { bezeichnung: 'wandfliesen ', ort: 'Bad', l: '2', b: '2,5' },
    { bezeichnung: 'Wandfliesen', ort: 'Tür', l: '0,9', b: '2', abzug: true },
    { bezeichnung: 'Eckventil', anzahl: '3' },
    { bezeichnung: '', l: 5 }
  ]);
  assert.deepEqual(s.map(x => [x.bezeichnung, x.menge, x.einheit]), [['Wandfliesen', 10.7, 'm²'], ['Eckventil', 3, 'Stk']]);
  assert.equal(s[0].formeln[2], 'abzgl. 0,9 × 2 (Tür)');
});

test('Mahnwesen: drei Stufen und Gebühren', () => {
  const b = clone(rechnung);
  assert.equal(naechsteMahnstufe(b), 1);
  b.mahnungen = [{ stufe: 1, gebuehr: 0 }, { stufe: 2, gebuehr: 2.5 }];
  assert.equal(naechsteMahnstufe(b), 3);
  assert.equal(MAHNSTUFEN[3], 'Letzte Mahnung');
  assert.deepEqual(mahnSumme(b, 2.5), { offen: 1473.06, gebuehren: 5, gesamt: 1478.06 });
  b.mahnungen.push({ stufe: 3 });
  assert.equal(naechsteMahnstufe(b), 0);
});

test('Datanorm 4: Codepage 850, Preiseinheit, Löschsätze und Preisänderungen', () => {
  const zeilen = [
    'V 040;Großhandel Test;;;;;;;;;;;;;;;;;;',
    'A;N;100200;00;Eckventil 1/2" verchromt;mit Rosette;1;0;STCK;000001890;R12;SAN;;',
    'A;N;100300;00;Kupferrohr 22 x 1;Stange 5 m;1;2;M;000148000;R20;HZG;;',
    'A;N;100400;00;Rohrschelle für 22 mm;;1;1;ST;000003500;R20;BEF;;',
    'A;N;999999;00;Wird gelöscht;;1;0;ST;000000100;;;;',
    'A;L;999999;00;;;;;;;;;;',
    'P;A;100200;1;000002100;1;0;0;0;100300;1;000150000;1;0;0;0',
    ''
  ].join('\r\n');
  // In Codepage 850 kodieren (ö = 0x94, ü = 0x81, ß = 0xE1)
  const map = { 'ö': 0x94, 'ü': 0x81, 'ß': 0xe1 };
  const bytes = Uint8Array.from([...zeilen].map(c => map[c] ?? c.charCodeAt(0)));
  const { text, kodierung } = dekodiereDatanorm(bytes);
  assert.equal(kodierung, 'CP850');
  assert.match(text, /Großhandel/);
  const { artikel, preisAenderungen } = parseDatanorm(text);
  assert.equal(preisAenderungen, 2);
  assert.deepEqual(artikel.map(a => [a.nummer, a.bezeichnung, a.einheit, a.listenpreis, a.warengruppe]), [
    ['100200', 'Eckventil 1/2" verchromt mit Rosette', 'Stk', 21, 'SAN'],
    ['100300', 'Kupferrohr 22 x 1 Stange 5 m', 'm', 15, 'HZG'],
    ['100400', 'Rohrschelle für 22 mm', 'Stk', 3.5, 'BEF']
  ]);
  const wb = datanormZuArtikel(artikel, { rabatt: 30, aufschlag: 25, mwst: 19, praefix: 'GC', filter: 'HZG' });
  assert.deepEqual(wb.map(a => [a.nummer, a.ek, a.preis, a.typ]), [['GC-100300', 10.5, 13.13, 'Material']]);
});

test('Datanorm in UTF-8 wird erkannt', () => {
  const { text, kodierung } = dekodiereDatanorm(Buffer.from('A;N;1;00;Muffe für Rohr;;1;0;ST;000000250;;;;', 'utf8'));
  assert.equal(kodierung, 'UTF-8');
  assert.equal(parseDatanorm(text).artikel[0].listenpreis, 2.5);
});

test('App: Arbeitsbericht mit Unterschrift und Aufmaß kommen im Büro an', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-13-'));
  const store = new DataStore(dir, () => {});
  store.save({ settings: { _ts: 1, mitarbeiter: ['Max'], mobil: { aktiv: true, pins: { Max: '1234' } }, nummern: {} }, kunden: [], projekte: [{ id: 'p1', titel: 'Bad', status: 'In Arbeit' }], termine: [], zeiten: [], belege: [], artikel: [], geloescht: {} });
  const srv = createMobilServer({ store, staticDir: path.join(__dirname, '../src/mobil'), tokens: {}, saveTokens: () => {}, notify: () => {} });
  await srv.start(0);
  t.after(() => { srv.stop(); store.close(); });
  const base = `http://127.0.0.1:${srv.boundPort}`;
  const { token } = await (await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ name: 'Max', pin: '1234' }) })).json();
  const sync = async ops => (await fetch(base + '/api/sync', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify({ ops }) })).json();
  const sig = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const r = await sync([
    { id: 'op-bericht-1', typ: 'bericht', projektId: 'p1', datum: '2026-11-30', stunden: 3.5, arbeiten: 'Therme in Betrieb genommen', material: '2 Stk Eckventil', unterzeichner: 'J. Huber', unterschrift: sig, unterschriebenAm: '2026-11-30T15:00:00Z' },
    { id: 'op-aufmass-1', typ: 'aufmass', projektId: 'p1', datum: '2026-11-30', titel: 'Bad OG', zeilen: [{ bezeichnung: 'Wandfliesen', l: '3', b: '2,5' }, { bezeichnung: 'Wandfliesen', l: '0,9', b: '2', abzug: true }, { bezeichnung: '' }] },
    { id: 'op-bericht-2', typ: 'bericht', projektId: 'p1', arbeiten: '', unterschrift: 'javascript:alert(1)' },
    { id: 'op-bericht-3', typ: 'bericht', projektId: 'p1', arbeiten: 'x', unterschrift: 'data:image/svg+xml;base64,PHN2Zz4=' }
  ]);
  assert.deepEqual(r.verarbeitet, ['op-bericht-1', 'op-aufmass-1', 'op-bericht-3']);
  assert.deepEqual(r.fehler.map(f => f.id), ['op-bericht-2']);
  const db = store.readRaw();
  assert.equal(db.berichte.length, 2);
  assert.equal(db.berichte[0].unterschrift, sig);
  assert.equal(db.berichte[1].unterschrift, '', 'nur PNG-Unterschriften werden übernommen');
  assert.deepEqual(db.aufmasse[0].zeilen.map(z => [z.menge, z.einheit]), [[7.5, 'm²'], [-1.8, 'm²']]);
  assert.equal(r.daten.projekte[0].berichte.length, 2);
  assert.equal(r.daten.projekte[0].aufmasse[0].zeilen, 2);
});

test('Datanorm: Nettopreis ohne Rabatt, Listenpreis mit Rabatt je Gruppe', () => {
  const text = [
    'A;N;N1;00;Eckventil;;2;0;ST;000001250;R12;SAN;;',
    'A;N;L1;00;Kupferrohr 22;;1;0;M;000001480;R20;HZG;;',
    'A;N;L2;00;Pressfitting;;1;0;ST;000004200;R12;SAN;;',
    'A;N;L3;00;Sonderteil;;1;0;ST;000001000;R99;SAN;;'
  ].join('\n');
  const { artikel } = parseDatanorm(text);
  assert.deepEqual(artikel.map(a => a.preisart), ['netto', 'liste', 'liste', 'liste']);
  const wb = datanormZuArtikel(artikel, { rabatt: 10, rabattGruppen: { R20: 35, R12: 42 }, aufschlag: 20 });
  assert.deepEqual(wb.map(a => [a.nummer, a.ek, a.preis]), [
    ['N1', 12.5, 15],      // Nettopreis: dein Preis, nur Aufschlag
    ['L1', 9.62, 11.54],   // 14,80 minus 35 % (Gruppe R20)
    ['L2', 24.36, 29.23],  // 42,00 minus 42 % (Gruppe R12)
    ['L3', 9, 10.8]        // Gruppe R99 ohne Angabe: allgemeiner Rabatt 10 %
  ]);
});

test('Datanorm: beide Dateien einlesen, Nettopreis hat immer Vorrang', () => {
  const { datanormZusammenfuehren } = require('../src/datanorm.js');
  const nettoDatei = parseDatanorm('A;N;100;00;Eckventil;;2;0;ST;000001250;R12;SAN;;').artikel;
  const listenDatei = parseDatanorm(['A;N;100;00;Eckventil 1/2 Zoll;verchromt;1;0;ST;000002100;R12;SAN;;', 'A;N;200;00;Siphon;;1;0;ST;000001500;R12;SAN;;'].join('\n')).artikel;
  const opt = { rabattGruppen: { R12: 40 }, aufschlag: 20, praefix: 'GC' };

  // Reihenfolge 1: erst Nettopreise, dann Katalog
  const a = [];
  datanormZusammenfuehren(a, datanormZuArtikel(nettoDatei, opt));
  const z = datanormZusammenfuehren(a, datanormZuArtikel(listenDatei, opt));
  assert.deepEqual(z, { angelegt: 1, aktualisiert: 0, nettoBehalten: 1 });
  const ev = a.find(x => x.nummer === 'GC-100');
  assert.deepEqual([ev.ek, ev.preis, ev.preisart, ev.listenpreis, ev.bezeichnung], [12.5, 15, 'netto', 21, 'Eckventil 1/2 Zoll verchromt']);
  assert.deepEqual(a.find(x => x.nummer === 'GC-200').ek, 9, 'Siphon nur im Katalog: Listenpreis minus 40 %');

  // Reihenfolge 2: erst Katalog, dann Nettopreise
  const b = [];
  datanormZusammenfuehren(b, datanormZuArtikel(listenDatei, opt));
  assert.equal(b.find(x => x.nummer === 'GC-100').ek, 12.6);
  datanormZusammenfuehren(b, datanormZuArtikel(nettoDatei, opt));
  const ev2 = b.find(x => x.nummer === 'GC-100');
  assert.deepEqual([ev2.ek, ev2.preis, ev2.preisart, ev2.listenpreis], [12.5, 15, 'netto', 21]);
});
