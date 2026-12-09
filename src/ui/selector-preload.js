// Minimal preload for the area-selection overlay.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('selectorAPI', {
  onInit: (callback) => ipcRenderer.on('selector-init', (_event, data) => callback(data)),
  done: (rect) => ipcRenderer.send('selector-done', rect),
  cancel: () => ipcRenderer.send('selector-done', null)
});
