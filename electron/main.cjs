// Processo principal do Electron em CommonJS (carregado síncronamente pelo Electron).
// O servidor embutido é ESM e é carregado via import() dinâmico — evita a fragilidade
// de ESM-main + ASAR e garante um .exe estável.
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
let serverInfo = null;
const isDev = process.env.PMO_DEV === '1';

async function loadServer() {
  const serverPath = path.join(__dirname, '..', 'server', 'index.js');
  const mod = await import(pathToFileURL(serverPath).href);
  return mod.startServer;
}

async function createWindow() {
  const startServer = await loadServer();
  serverInfo = await startServer({ userDataPath: app.getPath('userData') });

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#EAEAEA',
    title: 'Central de Solicitações 0800 - PMO',
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });

  Menu.setApplicationMenu(null);
  await mainWindow.loadURL(`http://127.0.0.1:${serverInfo.port}/`);
  if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://127.0.0.1')) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(createWindow).catch(err => {
  console.error('Falha ao iniciar:', err);
  app.quit();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on('before-quit', () => { if (serverInfo && serverInfo.close) serverInfo.close(); });
