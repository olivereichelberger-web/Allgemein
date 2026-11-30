const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DataStore } = require('../lib/datastore.js');
const { createMobilServer } = require('../lib/mobil-server.js');

test('Mobile App: Anmeldung, Stempeluhr, Zeit, Notiz, Foto', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-mob-'));
  const store = new DataStore(dir, () => {});
  const heute = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  store.save({
    settings: { _ts: 1, firma: 'Test GmbH', mitarbeiter: ['Max', 'Tom'], mobil: { aktiv: true, port: 0, pins: { Max: '1234' } }, nummern: {} },
    kunden: [{ id: 'k1', firma: 'Kunde AG', strasse: 'Weg 1', plz: '12345', ort: 'Ort', telefon: '0123' }],
    projekte: [{ id: 'p1', nummer: 'P-1', titel: 'Bad', kundeId: 'k1', status: 'In Arbeit' }, { id: 'p2', titel: 'Alt', status: 'Abgerechnet' }],
    termine: [{ id: 't1', datum: heute, von: '08:00', titel: 'Montage', mitarbeiter: 'Max' }, { id: 't2', datum: heute, titel: 'Fremd', mitarbeiter: 'Tom' }],
    zeiten: [], belege: [], artikel: [], geloescht: {}
  });
  const tokens = {};
  let notified = 0;
  const srv = createMobilServer({ store, staticDir: path.join(__dirname, '../src/mobil'), tokens, saveTokens: () => {}, notify: () => notified++ });
  await srv.start(0);
  t.after(() => { srv.stop(); fs.unwatchFile(store.file); });
  const base = `http://127.0.0.1:${srv.boundPort}`;
  let token = '';
  const call = async (p, body) => {
    const r = await fetch(base + '/api/' + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) });
    return { status: r.status, json: await r.json() };
  };

  // Startseite und Schutz vor Pfad-Tricks
  const html = await fetch(base + '/');
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await fetch(base + '/..%2F..%2Fpackage.json')).status, 404);

  // Nur Mitarbeiter mit PIN erscheinen
  assert.deepEqual((await call('mitarbeiter')).json.mitarbeiter, ['Max']);
  assert.equal((await call('daten')).status, 401);
  assert.equal((await call('login', { name: 'Max', pin: '0000' })).status, 401);
  const login = await call('login', { name: 'Max', pin: '1234' });
  assert.equal(login.status, 200);
  token = login.json.token;

  // Daten: nur eigene Termine und aktive Projekte
  let d = (await call('daten')).json;
  assert.deepEqual(d.termine.map(x => x.titel), ['Montage']);
  assert.deepEqual(d.projekte.map(x => x.titel), ['Bad']);
  assert.equal(d.projekte[0].adresse, 'Weg 1, 12345 Ort');

  // Stempeluhr
  d = (await call('stempel/start', { projektId: 'p1' })).json;
  assert.equal(d.stempel.projektId, 'p1');
  const db1 = store.readRaw();
  db1.stempel[0].start = new Date(Date.now() - 2 * 3600e3).toISOString();
  store.transact(() => db1);
  d = (await call('stempel/stop', { pause: 15, taetigkeit: 'Fliesen' })).json;
  assert.equal(d.stempel, null);
  assert.equal(d.zeiten.length, 1);
  assert.ok(Math.abs(d.zeiten[0].stunden - 1.75) <= 0.02, 'zwei Stunden minus 15 Minuten Pause');

  // Zeit nachtragen
  d = (await call('zeit', { datum: heute, von: '07:00', bis: '12:00', pause: 0, projektId: 'p1', taetigkeit: 'Rohbau' })).json;
  assert.equal(d.zeiten.length, 2);
  assert.equal((await call('zeit', { datum: heute, von: '', bis: '' })).status, 400);

  // Notiz und Foto
  d = (await call('notiz', { projektId: 'p1', text: 'Material fehlt' })).json;
  assert.match(d.projekte[0].notizen, /\] Material fehlt$/);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  d = (await call('foto', { projektId: 'p1', bild: png, notiz: 'Wand' })).json;
  assert.equal(d.projekte[0].fotos, 1);
  const f = store.readRaw().fotos[0];
  assert.ok(fs.existsSync(path.join(store.fotoDir, 'p1', f.datei)));

  // Alles landet in der gemeinsamen Datei, der PC wird benachrichtigt
  const end = store.readRaw();
  assert.equal(end.zeiten.length, 2);
  assert.ok(end.zeiten.every(z => z.mitarbeiter === 'Max' && z.quelle === 'mobil' && z._ts));
  assert.ok(notified >= 5);

  // PIN entfernen sperrt das Gerät aus
  const ohnePin = store.readRaw();
  ohnePin.settings.mobil.pins = {};
  store.transact(() => ohnePin);
  assert.equal((await call('daten')).status, 401);
});

test('Login-Sperre nach vielen Fehlversuchen', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-mob2-'));
  const store = new DataStore(dir, () => {});
  store.save({ settings: { _ts: 1, mitarbeiter: ['Max'], mobil: { aktiv: true, pins: { Max: '1234' } }, nummern: {} }, kunden: [], projekte: [], termine: [], zeiten: [], belege: [], artikel: [], geloescht: {} });
  const srv = createMobilServer({ store, staticDir: path.join(__dirname, '../src/mobil'), tokens: {}, saveTokens: () => {}, notify: () => {} });
  await srv.start(0);
  t.after(() => { srv.stop(); fs.unwatchFile(store.file); });
  const login = pin => fetch(`http://127.0.0.1:${srv.boundPort}/api/login`, { method: 'POST', body: JSON.stringify({ name: 'Max', pin }) }).then(r => r.status);
  for (let i = 0; i < 8; i++) assert.equal(await login('9999'), 401);
  assert.equal(await login('1234'), 429, 'auch die richtige PIN wird kurz gesperrt');
});
