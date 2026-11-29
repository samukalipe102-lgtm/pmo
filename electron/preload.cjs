// Bridge mínima e segura para controles de janela (frameless).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pmoWin', {
  min: () => ipcRenderer.send('win:min'),
  max: () => ipcRenderer.send('win:max'),
  close: () => ipcRenderer.send('win:close')
});
