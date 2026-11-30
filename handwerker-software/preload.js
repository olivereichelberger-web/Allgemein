const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('db:load'),
  save: data => ipcRenderer.invoke('db:save', data),
  replace: data => ipcRenderer.invoke('db:replace', data),
  nextNumber: (kind, year, clientNext) => ipcRenderer.sendSync('db:nextNumber', { kind, year, clientNext }),
  onExtern: cb => ipcRenderer.on('db:extern', (_e, data) => cb(data)),
  dataPath: () => ipcRenderer.invoke('db:path'),
  chooseFolder: () => ipcRenderer.invoke('db:chooseFolder'),
  resetFolder: () => ipcRenderer.invoke('db:resetFolder'),
  savePdf: (html, fileName) => ipcRenderer.invoke('pdf:save', { html, fileName }),
  print: html => ipcRenderer.invoke('pdf:print', { html }),
  saveXRechnung: (xml, fileName) => ipcRenderer.invoke('erechnung:xml', { xml, fileName }),
  saveZugferd: opts => ipcRenderer.invoke('erechnung:zugferd', opts),
  exportBackup: data => ipcRenderer.invoke('backup:export', data),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  pickImage: () => ipcRenderer.invoke('file:pickImage'),
  openBinary: filters => ipcRenderer.invoke('file:openBinary', filters),
  saveText: (content, fileName, ext, encoding) => ipcRenderer.invoke('file:saveText', { content, fileName, ext, encoding }),
  openDataFolder: () => ipcRenderer.invoke('shell:openData'),
  fotosGet: fotos => ipcRenderer.invoke('fotos:get', fotos),
  fotosAdd: projektId => ipcRenderer.invoke('fotos:add', projektId),
  fotoOpen: f => ipcRenderer.invoke('fotos:open', f),
  fotoDelete: f => ipcRenderer.invoke('fotos:delete', f),
  mobilStatus: (aktiv, port) => ipcRenderer.invoke('mobil:status', { aktiv, port })
});
