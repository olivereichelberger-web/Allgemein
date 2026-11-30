const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const QRCode = require('qrcode');
const { DataStore } = require('./lib/datastore');
const { zugferdPdf } = require('./lib/zugferd');
const { createMobilServer } = require('./lib/mobil-server');

// Für Tests und portable Installationen: eigener Ordner für die Konfiguration
if (process.env.WERKBANK_HOME) app.setPath('userData', process.env.WERKBANK_HOME);

/* ---------- Konfiguration dieses PCs (nicht geteilt) ---------- */
const CONFIG_FILE = path.join(app.getPath('userData'), 'werkbank-config.json');
function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { return {}; }
}
function writeConfig(c) {
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(c, null, 2), 'utf8');
}
let config = readConfig();
const datenOrdner = () => config.datenOrdner || app.getPath('userData');

let win;
let store;
let mobil;

function sendToRenderer(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

function initStore() {
  try {
    store = new DataStore(datenOrdner(), data => sendToRenderer('db:extern', data));
  } catch (e) {
    dialog.showErrorBox('Datenordner nicht erreichbar', `${datenOrdner()}\n\n${e.message}\n\nWerkbank nutzt vorübergehend den lokalen Ordner.`);
    store = new DataStore(app.getPath('userData'), data => sendToRenderer('db:extern', data));
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'Werkbank',
    backgroundColor: '#f4f5f7',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^mailto:|^tel:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

/* ---------- Daten ---------- */
ipcMain.handle('db:load', () => store.readRaw());
ipcMain.handle('db:save', (_e, data) => store.save(data));
ipcMain.handle('db:replace', (_e, data) => store.replace(data));
ipcMain.on('db:nextNumber', (e, { kind, year, clientNext }) => {
  try { e.returnValue = store.nextNumber(kind, year, clientNext); } catch (err) { e.returnValue = { fehler: err.message }; }
});
ipcMain.handle('db:path', () => ({ ordner: store.dir, lokal: !config.datenOrdner }));
ipcMain.handle('db:chooseFolder', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Gemeinsamen Datenordner wählen (z. B. Netzlaufwerk)',
    properties: ['openDirectory', 'createDirectory']
  });
  if (canceled || !filePaths[0]) return null;
  const ziel = filePaths[0];
  const zielDatei = path.join(ziel, 'werkbank-daten.json');
  const aktuell = store.readRaw();
  if (fs.existsSync(zielDatei)) {
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: ['Vorhandene Daten im Ordner verwenden', 'Meine Daten mit dem Ordner zusammenführen', 'Abbrechen'],
      defaultId: 0, cancelId: 2,
      message: 'Im gewählten Ordner liegen bereits Werkbank-Daten.'
    });
    if (response === 2) return null;
    config.datenOrdner = ziel;
    writeConfig(config);
    initStore();
    if (response === 1 && aktuell) store.save(aktuell);
  } else {
    config.datenOrdner = ziel;
    writeConfig(config);
    initStore();
    if (aktuell) store.replace(aktuell);
  }
  return store.readRaw();
});
ipcMain.handle('db:resetFolder', () => {
  const aktuell = store.readRaw();
  delete config.datenOrdner;
  writeConfig(config);
  initStore();
  if (aktuell) store.save(aktuell);
  return store.readRaw();
});

/* ---------- PDF ---------- */
async function loadHidden(html) {
  const tmp = path.join(os.tmpdir(), `werkbank-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  await w.loadFile(tmp);
  setTimeout(() => fs.unlink(tmp, () => {}), 5000);
  return w;
}

async function renderPdf(html) {
  const w = await loadHidden(html);
  try {
    return await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
  } finally {
    w.close();
  }
}

async function askSave(fileName, name, ext) {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: path.join(config.letzterOrdner || app.getPath('documents'), fileName),
    filters: [{ name, extensions: [ext] }]
  });
  if (canceled || !filePath) return null;
  config.letzterOrdner = path.dirname(filePath);
  writeConfig(config);
  return filePath;
}

ipcMain.handle('pdf:save', async (_e, { html, fileName }) => {
  const filePath = await askSave(fileName, 'PDF', 'pdf');
  if (!filePath) return null;
  fs.writeFileSync(filePath, await renderPdf(html));
  shell.openPath(filePath);
  return filePath;
});

ipcMain.handle('pdf:print', async (_e, { html }) => {
  const w = await loadHidden(html);
  return new Promise(resolve => {
    w.webContents.print({ silent: false, printBackground: true }, ok => { w.close(); resolve(ok); });
  });
});

/* ---------- E-Rechnung ---------- */
ipcMain.handle('erechnung:xml', async (_e, { xml, fileName }) => {
  const filePath = await askSave(fileName, 'XRechnung', 'xml');
  if (!filePath) return null;
  fs.writeFileSync(filePath, xml, 'utf8');
  shell.showItemInFolder(filePath);
  return filePath;
});

ipcMain.handle('erechnung:zugferd', async (_e, { html, xml, fileName, title, author }) => {
  const filePath = await askSave(fileName, 'ZUGFeRD PDF', 'pdf');
  if (!filePath) return null;
  const pdf = await renderPdf(html);
  fs.writeFileSync(filePath, await zugferdPdf(pdf, xml, { title, author }));
  shell.openPath(filePath);
  return filePath;
});

/* ---------- Sicherung und Dateien ---------- */
ipcMain.handle('backup:export', async (_e, data) => {
  const day = new Date().toISOString().slice(0, 10);
  const filePath = await askSave(`werkbank-sicherung-${day}.json`, 'Werkbank Sicherung', 'json');
  if (!filePath) return null;
  fs.writeFileSync(filePath, JSON.stringify(data, null, 1), 'utf8');
  return filePath;
});

ipcMain.handle('backup:import', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Datensicherung laden',
    filters: [{ name: 'Werkbank Sicherung', extensions: ['json'] }],
    properties: ['openFile']
  });
  if (canceled || !filePaths[0]) return null;
  return JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
});

ipcMain.handle('file:pickImage', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Logo wählen',
    filters: [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'svg'] }],
    properties: ['openFile']
  });
  if (canceled || !filePaths[0]) return null;
  const ext = path.extname(filePaths[0]).slice(1).toLowerCase();
  const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'png' ? 'image/png' : 'image/jpeg';
  return `data:${mime};base64,${fs.readFileSync(filePaths[0]).toString('base64')}`;
});

ipcMain.handle('file:openBinary', async (_e, filters) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
  if (canceled || !filePaths[0]) return null;
  return { name: path.basename(filePaths[0]), base64: fs.readFileSync(filePaths[0]).toString('base64') };
});

/* Windows-1252 für DATEV, UTF-8 mit BOM für Excel */
function toCp1252(str) {
  const map = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '–': 0x96, '—': 0x97 };
  const out = Buffer.alloc(str.length);
  let i = 0;
  for (const ch of str) {
    const c = ch.codePointAt(0);
    out[i++] = map[ch] ?? (c < 256 ? c : 0x3f);
  }
  return out.subarray(0, i);
}
ipcMain.handle('file:saveText', async (_e, { content, fileName, ext, encoding }) => {
  const filePath = await askSave(fileName, ext.toUpperCase(), ext);
  if (!filePath) return null;
  fs.writeFileSync(filePath, encoding === 'cp1252' ? toCp1252(content) : '﻿' + content);
  return filePath;
});

ipcMain.handle('shell:openData', () => shell.openPath(store.dir));

/* ---------- Fotos ---------- */
const fotoPfad = f => path.join(store.fotoDir, String(f.projektId).replace(/[^a-z0-9]/gi, ''), path.basename(f.datei));
ipcMain.handle('fotos:get', (_e, fotos) => fotos.map(f => {
  try {
    const p = fotoPfad(f);
    const mime = p.endsWith('.png') ? 'image/png' : 'image/jpeg';
    return { id: f.id, src: `data:${mime};base64,${fs.readFileSync(p).toString('base64')}` };
  } catch { return { id: f.id, src: '' }; }
}));
ipcMain.handle('fotos:add', async (_e, projektId) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Fotos hinzufügen',
    filters: [{ name: 'Bilder', extensions: ['jpg', 'jpeg', 'png'] }],
    properties: ['openFile', 'multiSelections']
  });
  if (canceled) return [];
  const dir = path.join(store.fotoDir, projektId.replace(/[^a-z0-9]/gi, ''));
  fs.mkdirSync(dir, { recursive: true });
  return filePaths.map(src => {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const datei = id + (path.extname(src).toLowerCase() === '.png' ? '.png' : '.jpg');
    fs.copyFileSync(src, path.join(dir, datei));
    return { id, projektId, datei };
  });
});
ipcMain.handle('fotos:open', (_e, f) => shell.openPath(fotoPfad(f)));
ipcMain.handle('fotos:delete', (_e, f) => { try { fs.unlinkSync(fotoPfad(f)); } catch { /* fehlt bereits */ } return true; });

/* ---------- Mobile App ---------- */
function lanAdressen() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal) out.push(n.address);
  }
  return out;
}
ipcMain.handle('mobil:status', async (_e, { aktiv, port }) => {
  let fehler = null;
  try {
    if (aktiv) {
      if (mobil.running && mobil.port !== port) await mobil.stop();
      await mobil.start(port);
      mobil.port = port;
    } else {
      await mobil.stop();
    }
  } catch (e) {
    fehler = e.code === 'EADDRINUSE' ? `Port ${port} ist belegt. Wähle einen anderen Port.` : e.message;
  }
  const urls = mobil.running ? lanAdressen().map(ip => `http://${ip}:${port}`) : [];
  const qr = urls[0] ? await QRCode.toDataURL(urls[0], { margin: 1, width: 220 }) : '';
  const apk = mobil.running && mobil.apkVorhanden();
  const qrApk = apk && urls[0] ? await QRCode.toDataURL(urls[0] + '/werkbank.apk', { margin: 1, width: 220 }) : '';
  return { laeuft: mobil.running, urls, qr, qrApk, apk, adressen: lanAdressen(), port, fehler };
});

/* ---------- Start ---------- */
app.whenReady().then(() => {
  initStore();
  config.mobilTokens = config.mobilTokens || {};
  mobil = createMobilServer({
    store: {
      readRaw: () => store.readRaw(),
      transact: fn => store.transact(fn),
      get fotoDir() { return store.fotoDir; }
    },
    staticDir: path.join(__dirname, 'src', 'mobil'),
    tokens: config.mobilTokens,
    saveTokens: () => writeConfig(config),
    notify: data => sendToRenderer('db:extern', data),
    // Android-App zum Herunterladen im Firmen-WLAN (liegt im Installer unter resources/apk)
    apkPath: app.isPackaged ? path.join(process.resourcesPath, 'apk', 'werkbank.apk') : path.join(__dirname, 'apk', 'werkbank.apk')
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
