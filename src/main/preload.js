const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pl', { setUrl: u => ipcRenderer.invoke('pl:set-url', u) });
