const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('db:load'),
  save: data => ipcRenderer.invoke('db:save', data),
  dataPath: () => ipcRenderer.invoke('db:path'),
  savePdf: (html, fileName) => ipcRenderer.invoke('pdf:save', { html, fileName }),
  print: html => ipcRenderer.invoke('pdf:print', { html }),
  exportBackup: data => ipcRenderer.invoke('backup:export', data),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  pickImage: () => ipcRenderer.invoke('file:pickImage'),
  saveText: (content, fileName, ext) => ipcRenderer.invoke('file:saveText', { content, fileName, ext }),
  openDataFolder: () => ipcRenderer.invoke('shell:openData')
});
