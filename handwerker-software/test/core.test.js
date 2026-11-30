const test = require('node:test');
const assert = require('node:assert');
const { calc, num, mergeDb, einheitCode, stundenAus } = require('../src/core.js');
const { rechnung, clone } = require('./fixtures');

test('num liest deutsche und englische Zahlen', () => {
  assert.equal(num('1.234,56'), 1234.56);
  assert.equal(num('12,5'), 12.5);
  assert.equal(num('12.5'), 12.5);
  assert.equal(num(''), 0);
  assert.equal(num('abc'), 0);
});

test('calc rechnet Steuergruppen und Lohnanteil', () => {
  const c = calc(rechnung);
  assert.equal(c.netto, 1240.48);
  assert.deepEqual(c.steuern.map(s => [s.rate, s.basis, s.betrag]), [[19, 1214.5, 230.76], [7, 25.98, 1.82]]);
  assert.equal(c.mwst, 232.58);
  assert.equal(c.brutto, 1473.06);
  assert.equal(c.lohnBrutto, 862.75);
});

test('calc für Kleinunternehmer ohne Steuer', () => {
  const b = clone(rechnung);
  b.kleinunternehmer = true;
  const c = calc(b);
  assert.equal(c.mwst, 0);
  assert.equal(c.brutto, c.netto);
  assert.deepEqual(c.gruppen.map(g => g.rate), [0]);
});

test('Einheiten nach UN/ECE Rec 20', () => {
  assert.equal(einheitCode('Std'), 'HUR');
  assert.equal(einheitCode('m²'), 'MTK');
  assert.equal(einheitCode('pauschal'), 'LS');
  assert.equal(einheitCode('Stk'), 'H87');
  assert.equal(einheitCode('Kiste'), 'C62');
});

test('stundenAus mit Pause und über Mitternacht', () => {
  assert.equal(stundenAus('07:00', '16:00', 30), 8.5);
  assert.equal(stundenAus('22:00', '02:00', 0), 4);
});

const T = Date.now();
test('mergeDb: neuerer Datensatz gewinnt, Löschungen bleiben gelöscht, Zähler laufen nie zurück', () => {
  const basis = { settings: { _ts: T + 1, nummern: { rechnung: { prefix: 'RE', next: 5 } } }, kunden: [{ id: 'a', name: 'alt', _ts: T + 1 }, { id: 'b', _ts: T + 1 }], geloescht: {} };
  const pc1 = clone(basis);
  const pc2 = clone(basis);
  pc1.kunden[0] = { id: 'a', name: 'PC1', _ts: T + 10 };
  pc1.kunden.push({ id: 'c', _ts: T + 11 });
  pc1.settings.nummern.rechnung.next = 7;
  pc2.kunden = pc2.kunden.filter(k => k.id !== 'b');
  pc2.geloescht.b = T + 12;
  pc2.kunden.push({ id: 'd', _ts: T + 13 });
  pc2.settings = { _ts: T + 20, firma: 'neu', nummern: { rechnung: { prefix: 'RE', next: 6 } } };
  const m = mergeDb(mergeDb(basis, pc1), pc2);
  assert.deepEqual(m.kunden.map(k => k.id).sort(), ['a', 'c', 'd']);
  assert.equal(m.kunden.find(k => k.id === 'a').name, 'PC1');
  assert.equal(m.settings.firma, 'neu');
  assert.equal(m.settings.nummern.rechnung.next, 7);
});
