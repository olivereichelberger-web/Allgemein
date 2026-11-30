const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fork } = require('node:child_process');
const { DataStore } = require('../lib/datastore.js');

const leer = () => ({ settings: { _ts: 1, nummern: { rechnung: { prefix: 'RE-{JJJJ}-', next: 1, stellen: 4 } } }, kunden: [], projekte: [], artikel: [], belege: [], zeiten: [], termine: [], geloescht: {} });

test('Zwei PCs auf demselben Ordner verlieren keine Daten', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-ds-'));
  const pc1 = new DataStore(dir, () => {});
  const pc2 = new DataStore(dir, () => {});
  t.after(() => { fs.unwatchFile(pc1.file); });
  pc1.save(leer());
  const a = pc1.readRaw();
  const b = pc2.readRaw();
  a.kunden.push({ id: 'k1', name: 'von PC1', _ts: Date.now() });
  b.kunden.push({ id: 'k2', name: 'von PC2', _ts: Date.now() });
  pc1.save(a);
  const res = pc2.save(b);
  assert.deepEqual(res.kunden.map(k => k.id).sort(), ['k1', 'k2']);
  assert.ok(!fs.existsSync(pc1.lockFile), 'Sperre wird freigegeben');
  assert.ok(fs.readdirSync(pc1.backupDir).length === 1, 'Tagessicherung angelegt');
});

test('Rechnungsnummern bleiben eindeutig, auch bei parallelen Prozessen', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-nr-'));
  const s0 = new DataStore(dir, () => {});
  s0.save(leer());
  s0.close();
  const worker = path.join(dir, 'worker.js');
  fs.writeFileSync(worker, `
    const { DataStore } = require(${JSON.stringify(path.resolve(__dirname, '../lib/datastore.js'))});
    const s = new DataStore(process.argv[2], () => {});
    const out = [];
    for (let i = 0; i < 25; i++) out.push(s.nextNumber('rechnung', '2026', 1).nummer);
    process.send(out);
    process.exit(0);
  `);
  const runs = await Promise.all([1, 2, 3, 4].map(() => new Promise((resolve, reject) => {
    const c = fork(worker, [dir]);
    c.on('message', resolve);
    c.on('error', reject);
  })));
  const alle = runs.flat();
  assert.equal(alle.length, 100);
  assert.equal(new Set(alle).size, 100, 'keine doppelte Nummer');
  assert.ok(alle.includes('RE-2026-0001') && alle.includes('RE-2026-0100'));
});

test('Veraltete Sperre wird nach 15 Sekunden übernommen', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-lock-'));
  const s = new DataStore(dir, () => {});
  t.after(() => fs.unwatchFile(s.file));
  s.save(leer());
  fs.writeFileSync(s.lockFile, 'abgestürzter PC');
  const alt = new Date(Date.now() - 60000);
  fs.utimesSync(s.lockFile, alt, alt);
  assert.equal(s.nextNumber('rechnung', '2026', 1).nummer, 'RE-2026-0001');
});
