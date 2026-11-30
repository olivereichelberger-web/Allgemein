/* Kleiner Webserver für die mobile Baustellen-App.
   Läuft im Firmennetz (WLAN), solange Werkbank auf dem PC geöffnet ist. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { stundenAus, aufmassZeile } = require('../src/core.js');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/manifest+json' };
const uid = () => Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const addDays = (iso, d) => { const x = new Date(iso + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
const hhmm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function createMobilServer({ store, staticDir, tokens, saveTokens, notify, apkPath }) {
  let server = null;
  const fails = new Map();

  // Die Android-App läuft nicht auf diesem Server. Anmeldung über Token im Header, keine Cookies.
  const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
  const apkVorhanden = () => !!apkPath && fs.existsSync(apkPath);

  const json = (res, code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS });
    res.end(JSON.stringify(obj));
  };

  const readBody = req => new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > 20 * 1024 * 1024) { reject(new Error('Datei zu groß')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });

  const settings = () => store.readRaw()?.settings || {};
  const aktiv = () => !!settings().mobil?.aktiv;

  function auth(req) {
    const t = (req.headers.authorization || '').replace(/^Bearer /, '');
    const entry = t && tokens[t];
    if (!entry) return null;
    // Mitarbeiter muss weiterhin existieren und eine PIN haben
    const s = settings();
    if (!(s.mitarbeiter || []).includes(entry.name) || !s.mobil?.pins?.[entry.name]) return null;
    return entry.name;
  }

  function write(fn) {
    const data = store.transact(disk => { fn(disk); return disk; });
    notify(data);
    return data;
  }

  const kundeName = k => k ? (k.firma || [k.vorname, k.nachname].filter(Boolean).join(' ')) : '';

  function datenFuer(name) {
    const db = store.readRaw();
    const heute = today();
    const kunden = new Map(db.kunden.map(k => [k.id, k]));
    const projekte = db.projekte
      .filter(p => ['Anfrage', 'Geplant', 'In Arbeit'].includes(p.status))
      .map(p => {
        const k = kunden.get(p.kundeId) || {};
        return {
          id: p.id, nummer: p.nummer, titel: p.titel, status: p.status, notizen: p.notizen || '',
          kunde: kundeName(k), telefon: k.mobil || k.telefon || '',
          adresse: p.baustelle || [k.strasse, [k.plz, k.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '),
          fotos: (db.fotos || []).filter(f => f.projektId === p.id).length,
          berichte: (db.berichte || []).filter(b => b.projektId === p.id).map(b => ({ id: b.id, datum: b.datum, mitarbeiter: b.mitarbeiter, arbeiten: b.arbeiten, unterzeichner: b.unterzeichner })),
          aufmasse: (db.aufmasse || []).filter(a => a.projektId === p.id).map(a => ({ id: a.id, datum: a.datum, titel: a.titel, zeilen: (a.zeilen || []).length }))
        };
      }).sort((a, b) => a.titel.localeCompare(b.titel));
    const termine = db.termine
      .filter(t => t.datum >= heute && t.datum <= addDays(heute, 14) && (!t.mitarbeiter || t.mitarbeiter === name))
      .sort((a, b) => (a.datum + (a.von || '')).localeCompare(b.datum + (b.von || '')))
      .map(t => ({ id: t.id, datum: t.datum, von: t.von, bis: t.bis, titel: t.titel, ort: t.ort, notiz: t.notiz, projektId: t.projektId }));
    const zeiten = db.zeiten
      .filter(z => z.mitarbeiter === name && z.datum >= addDays(heute, -31))
      .sort((a, b) => (b.datum + b.von).localeCompare(a.datum + a.von))
      .map(z => ({ id: z.id, datum: z.datum, von: z.von, bis: z.bis, pause: z.pause, stunden: z.stunden, taetigkeit: z.taetigkeit, projektId: z.projektId, abgerechnet: !!z.rechnungId }));
    const stempel = (db.stempel || []).find(s => s.mitarbeiter === name) || null;
    return { name, firma: db.settings.firma || 'Werkbank', heute, projekte, termine, zeiten, stempel };
  }

  async function api(req, res, route) {
    if (!aktiv()) return json(res, 503, { fehler: 'Die mobile App ist in Werkbank ausgeschaltet.' });

    if (route === 'ping' && req.method === 'GET') {
      return json(res, 200, { werkbank: true, firma: settings().firma || 'Werkbank', apk: apkVorhanden() });
    }

    if (route === 'mitarbeiter' && req.method === 'GET') {
      const s = settings();
      return json(res, 200, { firma: s.firma || 'Werkbank', mitarbeiter: (s.mitarbeiter || []).filter(n => s.mobil?.pins?.[n]) });
    }

    if (route === 'login' && req.method === 'POST') {
      const ip = req.socket.remoteAddress;
      const f = fails.get(ip) || { n: 0, bis: 0 };
      if (f.bis > Date.now()) return json(res, 429, { fehler: 'Zu viele Fehlversuche. Bitte in 5 Minuten erneut versuchen.' });
      const { name, pin } = await readBody(req);
      const soll = settings().mobil?.pins?.[name];
      if (!soll || String(pin) !== String(soll)) {
        f.n++;
        if (f.n >= 8) { f.bis = Date.now() + 5 * 60e3; f.n = 0; }
        fails.set(ip, f);
        return json(res, 401, { fehler: 'Name oder PIN falsch.' });
      }
      fails.delete(ip);
      const token = crypto.randomBytes(24).toString('hex');
      tokens[token] = { name, erstellt: new Date().toISOString() };
      saveTokens();
      return json(res, 200, { token, name });
    }

    const name = auth(req);
    if (!name) return json(res, 401, { fehler: 'Bitte neu anmelden.' });

    if (route === 'daten' && req.method === 'GET') return json(res, 200, datenFuer(name));

    if (route === 'logout' && req.method === 'POST') {
      delete tokens[(req.headers.authorization || '').replace(/^Bearer /, '')];
      saveTokens();
      return json(res, 200, { ok: true });
    }

    /* Offline gesammelte Einträge der App. Jeder Eintrag hat eine feste Kennung (op.id).
       Bereits verarbeitete Kennungen stehen in db.mobilSync, so kommt nichts doppelt an,
       auch wenn die Verbindung beim Senden abreißt und die App erneut sendet. */
    if (route === 'sync' && req.method === 'POST') {
      const { ops = [] } = await readBody(req);
      const verarbeitet = [];
      const fehler = [];
      write(db => {
        db.mobilSync = db.mobilSync || [];
        const erledigt = new Set(db.mobilSync.map(x => x.id));
        for (const op of ops.slice(0, 200)) {
          if (!op || typeof op.id !== 'string' || !/^[\w-]{6,64}$/.test(op.id)) continue;
          if (erledigt.has(op.id)) { verarbeitet.push(op.id); continue; }
          try {
            wendeAn(db, name, op);
            db.mobilSync.push({ id: op.id, typ: op.typ, mitarbeiter: name, _ts: Date.now() });
            erledigt.add(op.id);
            verarbeitet.push(op.id);
          } catch (e) {
            fehler.push({ id: op.id, fehler: e.message });
          }
        }
        // Liste der verarbeiteten Kennungen begrenzen (180 Tage)
        const grenze = Date.now() - 180 * 864e5;
        db.mobilSync = db.mobilSync.filter(x => x._ts > grenze);
      });
      return json(res, 200, { verarbeitet, fehler, daten: datenFuer(name) });
    }

    if (route === 'zeit' && req.method === 'POST') {
      const b = await readBody(req);
      const stunden = stundenAus(b.von, b.bis, b.pause);
      if (!b.datum || !stunden) return json(res, 400, { fehler: 'Bitte Datum, Beginn und Ende prüfen.' });
      write(db => {
        db.zeiten.push({ id: uid(), datum: b.datum, mitarbeiter: name, projektId: b.projektId || '', von: b.von, bis: b.bis, pause: Number(b.pause) || 0, stunden, taetigkeit: String(b.taetigkeit || '').slice(0, 500), quelle: 'mobil', _ts: Date.now() });
      });
      return json(res, 200, datenFuer(name));
    }

    if (route === 'stempel/start' && req.method === 'POST') {
      const b = await readBody(req);
      write(db => {
        db.geloescht = db.geloescht || {};
        for (const s of (db.stempel || []).filter(x => x.mitarbeiter === name)) db.geloescht[s.id] = Date.now();
        db.stempel = (db.stempel || []).filter(s => s.mitarbeiter !== name);
        db.stempel.push({ id: uid(), mitarbeiter: name, projektId: b.projektId || '', start: new Date().toISOString(), _ts: Date.now() });
      });
      return json(res, 200, datenFuer(name));
    }

    if (route === 'stempel/stop' && req.method === 'POST') {
      const b = await readBody(req);
      let fehler = null;
      write(db => {
        const s = (db.stempel || []).find(x => x.mitarbeiter === name);
        if (!s) { fehler = 'Keine laufende Zeit gefunden.'; return; }
        const start = new Date(s.start);
        const ende = new Date();
        const von = hhmm(start);
        const bis = hhmm(ende);
        const datum = new Date(start.getTime() - start.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
        const stunden = stundenAus(von, bis, b.pause);
        db.stempel = db.stempel.filter(x => x.id !== s.id);
        db.geloescht = db.geloescht || {};
        db.geloescht[s.id] = Date.now();
        if (stunden > 0) {
          db.zeiten.push({ id: uid(), datum, mitarbeiter: name, projektId: s.projektId, von, bis, pause: Number(b.pause) || 0, stunden, taetigkeit: String(b.taetigkeit || '').slice(0, 500), quelle: 'mobil', _ts: Date.now() });
        }
      });
      if (fehler) return json(res, 400, { fehler });
      return json(res, 200, datenFuer(name));
    }

    if (route === 'foto' && req.method === 'POST') {
      const b = await readBody(req);
      const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(b.bild || '');
      if (!m || !b.projektId) return json(res, 400, { fehler: 'Kein gültiges Bild.' });
      const id = uid();
      const datei = `${id}.${m[1] === 'png' ? 'png' : 'jpg'}`;
      const dir = path.join(store.fotoDir, b.projektId.replace(/[^a-z0-9]/gi, ''));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, datei), Buffer.from(m[2], 'base64'));
      write(db => {
        db.fotos = db.fotos || [];
        db.fotos.push({ id, projektId: b.projektId, datei, mitarbeiter: name, datum: today(), notiz: String(b.notiz || '').slice(0, 500), _ts: Date.now() });
      });
      return json(res, 200, datenFuer(name));
    }

    if (route === 'notiz' && req.method === 'POST') {
      const b = await readBody(req);
      const text = String(b.text || '').trim().slice(0, 2000);
      if (!text || !b.projektId) return json(res, 400, { fehler: 'Bitte einen Text eingeben.' });
      write(db => {
        const p = db.projekte.find(x => x.id === b.projektId);
        if (!p) return;
        const d = today().split('-').reverse().join('.');
        p.notizen = `${p.notizen ? p.notizen + '\n' : ''}[${d} ${name}] ${text}`;
        p._ts = Date.now();
      });
      return json(res, 200, datenFuer(name));
    }

    return json(res, 404, { fehler: 'Unbekannte Anfrage' });
  }

  function wendeAn(db, name, op) {
    const text = (v, n) => String(v ?? '').slice(0, n);
    const datumOk = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
    const zeitOk = t => /^\d{2}:\d{2}$/.test(t || '');
    const tomb = id => { db.geloescht = db.geloescht || {}; db.geloescht[id] = Date.now(); };
    switch (op.typ) {
      case 'stempelStart': {
        for (const s of (db.stempel || []).filter(x => x.mitarbeiter === name)) tomb(s.id);
        db.stempel = (db.stempel || []).filter(x => x.mitarbeiter !== name);
        db.stempel.push({ id: op.id, mitarbeiter: name, projektId: text(op.projektId, 40), start: new Date(op.start).toISOString(), _ts: Date.now() });
        return;
      }
      case 'zeit':
      case 'stempelStop': {
        if (!datumOk(op.datum) || !zeitOk(op.von) || !zeitOk(op.bis)) throw new Error('Datum oder Uhrzeit ungültig');
        const stunden = stundenAus(op.von, op.bis, op.pause);
        if (op.typ === 'stempelStop') {
          for (const s of (db.stempel || []).filter(x => x.mitarbeiter === name)) tomb(s.id);
          db.stempel = (db.stempel || []).filter(x => x.mitarbeiter !== name);
        }
        if (stunden > 0 && !db.zeiten.some(z => z.id === op.id)) {
          db.zeiten.push({ id: op.id, datum: op.datum, mitarbeiter: name, projektId: text(op.projektId, 40), von: op.von, bis: op.bis, pause: Number(op.pause) || 0, stunden, taetigkeit: text(op.taetigkeit, 500), quelle: 'mobil', _ts: Date.now() });
        }
        return;
      }
      case 'notiz': {
        const p = db.projekte.find(x => x.id === op.projektId);
        if (!p) throw new Error('Projekt nicht gefunden');
        const d = (datumOk(op.datum) ? op.datum : today()).split('-').reverse().join('.');
        p.notizen = `${p.notizen ? p.notizen + '\n' : ''}[${d} ${name}] ${text(op.text, 2000).trim()}`;
        p._ts = Date.now();
        return;
      }
      case 'foto': {
        const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(op.bild || '');
        if (!m || !op.projektId) throw new Error('Kein gültiges Bild');
        const datei = `${op.id}.${m[1] === 'png' ? 'png' : 'jpg'}`;
        const dir = path.join(store.fotoDir, String(op.projektId).replace(/[^a-z0-9]/gi, ''));
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, datei), Buffer.from(m[2], 'base64'));
        db.fotos = db.fotos || [];
        if (!db.fotos.some(f => f.id === op.id)) {
          db.fotos.push({ id: op.id, projektId: op.projektId, datei, mitarbeiter: name, datum: datumOk(op.datum) ? op.datum : today(), notiz: text(op.notiz, 500), _ts: Date.now() });
        }
        return;
      }
      case 'bericht': {
        if (!db.projekte.some(x => x.id === op.projektId)) throw new Error('Projekt nicht gefunden');
        if (!text(op.arbeiten, 4000).trim()) throw new Error('Bericht ohne Arbeiten');
        const sig = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(op.unterschrift || '') && op.unterschrift.length < 400000 ? op.unterschrift : '';
        db.berichte = db.berichte || [];
        if (!db.berichte.some(b => b.id === op.id)) {
          db.berichte.push({
            id: op.id, projektId: op.projektId, mitarbeiter: name, datum: datumOk(op.datum) ? op.datum : today(),
            arbeiten: text(op.arbeiten, 4000), material: text(op.material, 4000), stunden: Math.max(0, Number(op.stunden) || 0),
            unterzeichner: text(op.unterzeichner, 120), unterschrift: sig, unterschriebenAm: op.unterschriebenAm || null, _ts: Date.now()
          });
        }
        return;
      }
      case 'aufmass': {
        if (!db.projekte.some(x => x.id === op.projektId)) throw new Error('Projekt nicht gefunden');
        const zeilen = (Array.isArray(op.zeilen) ? op.zeilen : []).slice(0, 300).map(z => ({
          bezeichnung: text(z.bezeichnung, 200), ort: text(z.ort, 80), anzahl: text(z.anzahl, 12), l: text(z.l, 12), b: text(z.b, 12), h: text(z.h, 12), abzug: !!z.abzug
        })).filter(z => z.bezeichnung.trim());
        if (!zeilen.length) throw new Error('Aufmaß ohne Zeilen');
        zeilen.forEach(z => { const r = aufmassZeile(z); z.menge = r.menge; z.einheit = r.einheit; });
        db.aufmasse = db.aufmasse || [];
        if (!db.aufmasse.some(a => a.id === op.id)) {
          db.aufmasse.push({ id: op.id, projektId: op.projektId, mitarbeiter: name, datum: datumOk(op.datum) ? op.datum : today(), titel: text(op.titel, 120) || 'Aufmaß', notiz: text(op.notiz, 2000), zeilen, _ts: Date.now() });
        }
        return;
      }
      default:
        throw new Error('Unbekannter Eintrag');
    }
  }

  function handler(req, res) {
    const url = new URL(req.url, 'http://x');
    const p = decodeURIComponent(url.pathname);
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
    if (p === '/werkbank.apk') {
      if (!apkVorhanden()) { res.writeHead(404); res.end('Keine Android-App vorhanden'); return; }
      res.writeHead(200, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': 'attachment; filename="Werkbank.apk"', 'Content-Length': fs.statSync(apkPath).size });
      fs.createReadStream(apkPath).pipe(res);
      return;
    }
    if (p.startsWith('/api/')) {
      api(req, res, p.slice(5)).catch(e => json(res, 500, { fehler: e.message }));
      return;
    }
    const rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
    const file = path.normalize(path.join(staticDir, rel));
    if (!file.startsWith(path.normalize(staticDir) + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('Nicht gefunden'); return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(file).pipe(res);
  }

  return {
    start(port) {
      return new Promise((resolve, reject) => {
        if (server) return resolve();
        server = http.createServer(handler);
        server.once('error', e => { server = null; reject(e); });
        server.listen(port, '0.0.0.0', () => resolve());
      });
    },
    stop() {
      return new Promise(resolve => {
        if (!server) return resolve();
        server.close(() => resolve());
        server.closeAllConnections();
        server = null;
      });
    },
    get running() { return !!server; },
    apkVorhanden,
    get boundPort() { return server ? server.address().port : null; }
  };
}

module.exports = { createMobilServer };
