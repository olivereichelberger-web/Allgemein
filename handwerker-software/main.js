const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const DATA_DIR = app.getPath('userData');
const DB_FILE = path.join(DATA_DIR, 'werkbank-daten.json');
const BACKUP_DIR = path.join(DATA_DIR, 'sicherungen');

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function readDb() {
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    const fallback = DB_FILE + '.bak';
    if (fs.existsSync(fallback)) return JSON.parse(fs.readFileSync(fallback, 'utf8'));
    throw e;
  }
}

function writeDb(data) {
  ensureDirs();
  const json = JSON.stringify(data, null, 2);
  if (fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, DB_FILE + '.bak');
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, json, 'utf8');
  fs.renameSync(tmp, DB_FILE);
  dailyBackup(json);
  return true;
}

function dailyBackup(json) {
  const day = new Date().toISOString().slice(0, 10);
  const file = path.join(BACKUP_DIR, `werkbank-${day}.json`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, json, 'utf8');
  const files = fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.json')).sort();
  while (files.length > 30) fs.unlinkSync(path.join(BACKUP_DIR, files.shift()));
}

let win;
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

ipcMain.handle('db:load', () => readDb());
ipcMain.handle('db:save', (_e, data) => writeDb(data));
ipcMain.handle('db:path', () => DATA_DIR);

ipcMain.handle('pdf:save', async (_e, { html, fileName }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'PDF speichern',
    defaultPath: path.join(app.getPath('documents'), fileName),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (canceled || !filePath) return null;
  const pdf = await renderPdf(html);
  fs.writeFileSync(filePath, pdf);
  shell.openPath(filePath);
  return filePath;
});

ipcMain.handle('pdf:print', async (_e, { html }) => {
  const w = await loadHidden(html);
  return new Promise(resolve => {
    w.webContents.print({ silent: false, printBackground: true }, ok => {
      w.close();
      resolve(ok);
    });
  });
});

async function loadHidden(html) {
  const tmp = path.join(os.tmpdir(), `werkbank-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  await w.loadFile(tmp);
  setTimeout(() => fs.unlink(tmp, () => {}), 5000);
  return w;
}

async function renderPdf(html) {
  const w = await loadHidden(html);
  const pdf = await w.webContents.printToPDF({
    pageSize: 'A4',
    printBackground: true,
    preferCSSPageSize: true
  });
  w.close();
  return pdf;
}

ipcMain.handle('backup:export', async (_e, data) => {
  const day = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Datensicherung speichern',
    defaultPath: path.join(app.getPath('documents'), `werkbank-sicherung-${day}.json`),
    filters: [{ name: 'Werkbank Sicherung', extensions: ['json'] }]
  });
  if (canceled || !filePath) return null;
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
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

ipcMain.handle('file:saveText', async (_e, { content, fileName, ext }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('documents'), fileName),
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
  });
  if (canceled || !filePath) return null;
  fs.writeFileSync(filePath, '﻿' + content, 'utf8');
  return filePath;
});

ipcMain.handle('shell:openData', () => shell.openPath(DATA_DIR));

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
