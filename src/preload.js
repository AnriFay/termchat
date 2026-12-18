// Most mezi rámem aplikace (renderer) a hlavním procesem.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tc', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  clearService: (id) => ipcRenderer.invoke('service:clear', id),
  setUnread: (n) => ipcRenderer.send('unread', n),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  quit: () => ipcRenderer.send('app:quit'),
  hide: () => ipcRenderer.send('app:hide'),
  fullscreen: () => ipcRenderer.send('app:fullscreen'),
  onShortcut: (cb) => ipcRenderer.on('shortcut', (_e, sc) => cb(sc)),
});
