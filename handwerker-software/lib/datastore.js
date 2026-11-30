/* Datenspeicher mit Dateisperre und Zusammenführung für den Mehrplatzbetrieb.
   Alle PCs (und die mobile App) schreiben über diese Funktionen in dieselbe Datei. */
const fs = require('fs');
const path = require('path');
const { mergeDb } = require('../src/core.js');

const sleepSync = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

class DataStore {
  constructor(dir, onExternalChange) {
    this.onExternalChange = onExternalChange;
    this.setDir(dir);
  }

  setDir(dir) {
    if (this.file) fs.unwatchFile(this.file);
    this.dir = dir;
    this.file = path.join(dir, 'werkbank-daten.json');
    this.lockFile = path.join(dir, 'werkbank-daten.lock');
    this.backupDir = path.join(dir, 'sicherungen');
    this.fotoDir = path.join(dir, 'fotos');
    fs.mkdirSync(this.backupDir, { recursive: true });
    fs.mkdirSync(this.fotoDir, { recursive: true });
    this.lastMtime = this.mtime();
    // Polling statt fs.watch, weil fs.watch auf Netzlaufwerken unzuverlässig ist
    fs.watchFile(this.file, { interval: 2000 }, () => {
      const m = this.mtime();
      if (m && m !== this.lastMtime) {
        this.lastMtime = m;
        try { this.onExternalChange(this.readRaw()); } catch (e) { /* Datei wird gerade geschrieben */ }
      }
    });
  }

  close() {
    if (this.file) fs.unwatchFile(this.file);
  }

  mtime() {
    try { return fs.statSync(this.file).mtimeMs; } catch { return 0; }
  }

  readRaw() {
    if (!fs.existsSync(this.file)) return null;
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (e) {
      const bak = this.file + '.bak';
      if (fs.existsSync(bak)) return JSON.parse(fs.readFileSync(bak, 'utf8'));
      throw e;
    }
  }

  lock() {
    const start = Date.now();
    for (;;) {
      try {
        const fd = fs.openSync(this.lockFile, 'wx');
        fs.writeSync(fd, `${process.pid}@${require('os').hostname()} ${new Date().toISOString()}`);
        fs.closeSync(fd);
        return;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        try {
          if (Date.now() - fs.statSync(this.lockFile).mtimeMs > 15000) fs.unlinkSync(this.lockFile);
        } catch { /* von anderem PC entfernt */ }
        if (Date.now() - start > 8000) throw new Error('Die Datendatei ist gesperrt. Bitte in einigen Sekunden erneut versuchen.');
        sleepSync(60);
      }
    }
  }

  unlock() {
    try { fs.unlinkSync(this.lockFile); } catch { /* bereits frei */ }
  }

  writeRaw(data) {
    const json = JSON.stringify(data, null, 1);
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
    const tmp = this.file + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, json, 'utf8');
    fs.renameSync(tmp, this.file);
    this.lastMtime = this.mtime();
    this.dailyBackup(json);
  }

  dailyBackup(json) {
    const day = new Date().toISOString().slice(0, 10);
    const f = path.join(this.backupDir, `werkbank-${day}.json`);
    if (!fs.existsSync(f)) fs.writeFileSync(f, json, 'utf8');
    const files = fs.readdirSync(this.backupDir).filter(x => x.endsWith('.json')).sort();
    while (files.length > 30) fs.unlinkSync(path.join(this.backupDir, files.shift()));
  }

  /* Führt eine Änderung unter Sperre aus: lesen, ändern, schreiben */
  transact(fn) {
    this.lock();
    try {
      const disk = this.readRaw();
      const next = fn(disk);
      this.writeRaw(next);
      return next;
    } finally {
      this.unlock();
    }
  }

  /* Stand eines Clients mit dem Stand auf der Platte zusammenführen */
  save(incoming) {
    return this.transact(disk => mergeDb(disk, incoming));
  }

  /* Ersetzt alle Daten (Sicherung einspielen) */
  replace(data) {
    return this.transact(() => data);
  }

  /* Vergibt die nächste Nummer eines Nummernkreises ohne Doppelvergabe */
  nextNumber(kind, year, clientNext) {
    let result;
    this.transact(disk => {
      const n = disk.settings.nummern[kind];
      n.next = Math.max(n.next || 1, clientNext || 1);
      result = { nummer: n.prefix.replace('{JJJJ}', year) + String(n.next).padStart(n.stellen || 0, '0'), next: n.next + 1 };
      n.next++;
      return disk;
    });
    return result;
  }
}

module.exports = { DataStore };
