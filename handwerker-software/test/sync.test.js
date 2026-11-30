const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DataStore } = require('../lib/datastore.js');
const { createMobilServer } = require('../lib/mobil-server.js');
const { mergeDb } = require('../src/core.js');

async function aufbau(t, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-sync-'));
  const store = new DataStore(dir, () => {});
  store.save({
    settings: { _ts: 1, firma: 'Test GmbH', mitarbeiter: ['Max'], mobil: { aktiv: true, pins: { Max: '1234' } }, nummern: {} },
    kunden: [{ id: 'k1', firma: 'Kunde AG' }],
    projekte: [{ id: 'p1', nummer: 'P-1', titel: 'Bad', kundeId: 'k1', status: 'In Arbeit', notizen: '' }],
    termine: [], zeiten: [], belege: [], artikel: [], geloescht: {}
  });
  const srv = createMobilServer({ store, staticDir: path.join(__dirname, '../src/mobil'), tokens: {}, saveTokens: () => {}, notify: () => {}, ...extra });
  await srv.start(0);
  t.after(() => { srv.stop(); store.close(); });
  const base = `http://127.0.0.1:${srv.boundPort}`;
  const login = await (await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ name: 'Max', pin: '1234' }) })).json();
  const sync = async ops => (await fetch(base + '/api/sync', { method: 'POST', headers: { Authorization: 'Bearer ' + login.token }, body: JSON.stringify({ ops }) })).json();
  return { store, base, sync, dir };
}

test('Offline-Einträge kommen genau einmal an, auch bei doppeltem Senden', async t => {
  const { store, sync } = await aufbau(t);
  const ops = [
    { id: 'op-start-001', typ: 'stempelStart', projektId: 'p1', start: '2026-11-30T06:00:00.000Z' },
    { id: 'op-notiz-001', typ: 'notiz', projektId: 'p1', text: 'Keller ohne Netz', datum: '2026-11-30' },
    { id: 'op-stop-0001', typ: 'stempelStop', datum: '2026-11-30', von: '07:00', bis: '15:30', pause: 30, projektId: 'p1', taetigkeit: 'Leitungen' },
    { id: 'op-zeit-0001', typ: 'zeit', datum: '2026-11-29', von: '08:00', bis: '12:00', pause: 0, projektId: 'p1', taetigkeit: 'Nachtrag' }
  ];
  const r1 = await sync(ops);
  assert.deepEqual(r1.verarbeitet, ops.map(o => o.id));
  assert.deepEqual(r1.fehler, []);
  // Verbindung riss ab, die App sendet alles noch einmal
  const r2 = await sync(ops);
  assert.deepEqual(r2.verarbeitet, ops.map(o => o.id));
  const db = store.readRaw();
  assert.equal(db.zeiten.length, 2);
  assert.deepEqual(db.zeiten.map(z => [z.id, z.stunden, z.quelle]).sort(), [['op-stop-0001', 8, 'mobil'], ['op-zeit-0001', 4, 'mobil']]);
  assert.equal((db.projekte[0].notizen.match(/Keller ohne Netz/g) || []).length, 1);
  assert.deepEqual(db.stempel, [], 'Stempeluhr nach Stopp beendet');
  assert.equal(r2.daten.zeiten.length, 2);
  assert.equal(r2.daten.stempel, null);
});

test('Fotos aus der Warteschlange und abgelehnte Einträge', async t => {
  const { store, sync } = await aufbau(t);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const r = await sync([
    { id: 'op-foto-0001', typ: 'foto', projektId: 'p1', bild: png, notiz: 'Wand', datum: '2026-11-30' },
    { id: 'op-notiz-404', typ: 'notiz', projektId: 'gibtsnicht', text: 'x' },
    { id: 'op-zeit-kaputt', typ: 'zeit', datum: 'gestern', von: '7', bis: '8' },
    { id: 'kurz', typ: 'zeit' }
  ]);
  assert.deepEqual(r.verarbeitet, ['op-foto-0001']);
  assert.deepEqual(r.fehler.map(f => f.id), ['op-notiz-404', 'op-zeit-kaputt']);
  const f = store.readRaw().fotos[0];
  assert.equal(f.id, 'op-foto-0001');
  assert.ok(fs.existsSync(path.join(store.fotoDir, 'p1', 'op-foto-0001.png')));
  await sync([{ id: 'op-foto-0001', typ: 'foto', projektId: 'p1', bild: png }]);
  assert.equal(store.readRaw().fotos.length, 1);
});

test('Büro-PC und Handy: Abgleich überschreibt keine Büro-Änderungen', async t => {
  const { store, sync } = await aufbau(t);
  // Büro hat einen älteren Stand im Speicher und speichert danach
  const buero = store.readRaw();
  await sync([{ id: 'op-zeit-0002', typ: 'zeit', datum: '2026-11-30', von: '07:00', bis: '09:00', pause: 0, projektId: 'p1' }]);
  buero.kunden.push({ id: 'k2', firma: 'Neu', _ts: Date.now() });
  store.save(buero);
  const db = store.readRaw();
  assert.equal(db.zeiten.length, 1, 'Zeit vom Handy bleibt erhalten');
  assert.equal(db.kunden.length, 2);
  assert.ok(Array.isArray(mergeDb(buero, db).mobilSync));
});

test('Ping, CORS und Download der Android-App', async t => {
  const apk = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wb-apk-')), 'werkbank.apk');
  fs.writeFileSync(apk, 'APK');
  const { base } = await aufbau(t, { apkPath: apk });
  const ping = await fetch(base + '/api/ping');
  assert.equal(ping.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(await ping.json(), { werkbank: true, firma: 'Test GmbH', apk: true });
  const opt = await fetch(base + '/api/sync', { method: 'OPTIONS' });
  assert.equal(opt.status, 204);
  assert.match(opt.headers.get('access-control-allow-headers'), /Authorization/);
  const dl = await fetch(base + '/werkbank.apk');
  assert.equal(dl.headers.get('content-type'), 'application/vnd.android.package-archive');
  assert.equal(await dl.text(), 'APK');
  assert.equal((await fetch(base + '/api/sync', { method: 'POST', body: '{}' })).status, 401);
});
