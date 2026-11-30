const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { erzeugeCII, pruefeERechnung } = require('../src/erechnung.js');
const { settings, kunde, rechnung, clone } = require('./fixtures');

const ctx = { settings, kunde };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-xr-'));

function wohlgeformt(xml) {
  const f = path.join(tmp, Math.random().toString(36).slice(2) + '.xml');
  fs.writeFileSync(f, xml);
  execFileSync('xmllint', ['--noout', f]);
}
const werte = (xml, tag) => [...xml.matchAll(new RegExp(`<ram:${tag}[^>]*>([^<]*)</ram:${tag}>`, 'g'))].map(m => m[1]);
const summe = arr => Math.round(arr.reduce((s, v) => s + Number(v), 0) * 100) / 100;

function pruefeSummen(xml) {
  const lineTotals = werte(xml, 'LineTotalAmount').map(Number);
  const kopfLineTotal = lineTotals.pop();
  assert.equal(summe(lineTotals), kopfLineTotal, 'BR-CO-10 Summe der Positionen');
  const basis = Number(werte(xml, 'TaxBasisTotalAmount')[0]);
  const steuer = Number(werte(xml, 'TaxTotalAmount')[0]);
  const grand = Number(werte(xml, 'GrandTotalAmount')[0]);
  assert.equal(Math.round((basis + steuer) * 100) / 100, grand, 'BR-CO-15 Gesamtbetrag');
  assert.equal(summe(werte(xml, 'CalculatedAmount')), steuer, 'BR-CO-14 Steuersumme');
  assert.equal(summe(werte(xml, 'BasisAmount')), basis, 'Steuerbasis je Kategorie');
}

test('XRechnung 3.0: wohlgeformt, Pflichtangaben und Summen stimmen', () => {
  const xml = erzeugeCII(rechnung, ctx, 'xrechnung');
  wohlgeformt(xml);
  assert.match(xml, /urn:cen\.eu:en16931:2017#compliant#urn:xeinkauf\.de:kosit:xrechnung_3\.0/);
  assert.match(xml, /<ram:TypeCode>380<\/ram:TypeCode>/);
  assert.match(xml, /<ram:BuyerReference>K1001<\/ram:BuyerReference>/);
  assert.match(xml, /<ram:PersonName>Max Müller<\/ram:PersonName>/);
  assert.match(xml, /<ram:URIID schemeID="EM">info@mueller-sanitaer\.de<\/ram:URIID>/);
  assert.match(xml, /<ram:URIID schemeID="EM">anna@example\.org<\/ram:URIID>/);
  assert.match(xml, /<ram:IBANID>DE02120300000000202051<\/ram:IBANID>/);
  assert.match(xml, /<ram:ID schemeID="VA">DE123456789<\/ram:ID>/);
  assert.match(xml, /<ram:DueDateDateTime><udt:DateTimeString format="102">20261214</);
  assert.match(xml, /unitCode="HUR">12\.5000</);
  assert.match(xml, /Fachbuch &amp; &quot;Pflege&quot;/);
  assert.match(xml, /<ram:Description>Acryl, weiß<\/ram:Description>/);
  assert.equal(werte(xml, 'LineID').length, 3, 'Textzeilen sind keine Positionen');
  assert.equal(werte(xml, 'GrandTotalAmount')[0], '1473.06');
  pruefeSummen(xml);
});

test('ZUGFeRD-Profil EN 16931', () => {
  const xml = erzeugeCII(rechnung, ctx, 'zugferd');
  wohlgeformt(xml);
  assert.match(xml, /<ram:ID>urn:cen\.eu:en16931:2017<\/ram:ID>/);
});

test('Kleinunternehmer: Kategorie E mit Befreiungsgrund', () => {
  const b = clone(rechnung);
  b.kleinunternehmer = true;
  const xml = erzeugeCII(b, ctx);
  wohlgeformt(xml);
  assert.match(xml, /<ram:CategoryCode>E<\/ram:CategoryCode>/);
  assert.match(xml, /<ram:ExemptionReason>Kein Ausweis von Umsatzsteuer/);
  assert.doesNotMatch(xml, /<ram:CategoryCode>S</);
  assert.equal(werte(xml, 'TaxTotalAmount')[0], '0.00');
  pruefeSummen(xml);
  // BR-CO-26: auch ohne USt-IdNr. eine Kennung des Verkäufers
  const ohneUstId = erzeugeCII(b, { settings: { ...settings, ustid: '' }, kunde });
  wohlgeformt(ohneUstId);
  assert.match(ohneUstId, /<ram:SellerTradeParty>\s*<ram:ID>143\/123\/45678<\/ram:ID>/);
  const mitHR = erzeugeCII(b, { settings: { ...settings, ustid: '', handelsregister: 'HRB 12345 AG München' }, kunde });
  assert.match(mitHR, /<ram:SpecifiedLegalOrganization><ram:ID>HRB 12345 AG München<\/ram:ID>/);
});

test('Storno als Gutschrift 381 mit positiven Beträgen und Bezug', () => {
  const st = clone(rechnung);
  Object.assign(st, { id: 'r2', nummer: 'RE-2026-0002', art: 'Gutschrift', positionen: rechnung.positionen.map(p => ({ ...p, menge: p.art === 'Text' ? p.menge : -p.menge })) });
  const xml = erzeugeCII(st, { ...ctx, original: rechnung });
  wohlgeformt(xml);
  assert.match(xml, /<ram:TypeCode>381<\/ram:TypeCode>/);
  assert.equal(werte(xml, 'GrandTotalAmount')[0], '1473.06');
  assert.match(xml, /<ram:IssuerAssignedID>RE-2026-0001<\/ram:IssuerAssignedID>/);
  pruefeSummen(xml);
});

test('Abschlagsrechnung 326 und Leistungszeitraum', () => {
  const b = clone(rechnung);
  Object.assign(b, { art: 'Abschlagsrechnung', leistungVon: '2026-11-01', leistungBis: '2026-11-30' });
  const xml = erzeugeCII(b, ctx);
  wohlgeformt(xml);
  assert.match(xml, /<ram:TypeCode>326<\/ram:TypeCode>/);
  assert.match(xml, /<ram:BillingSpecifiedPeriod>/);
  assert.doesNotMatch(xml, /ActualDeliverySupplyChainEvent/);
});

test('Prüfung meldet fehlende Pflichtangaben', () => {
  const fehlt = pruefeERechnung({ positionen: [] }, { settings: {}, kunde: {} });
  assert.ok(fehlt.some(f => f.includes('IBAN')));
  assert.ok(fehlt.some(f => f.includes('Kunde: E-Mail')));
  assert.deepEqual(pruefeERechnung(rechnung, ctx), []);
});
