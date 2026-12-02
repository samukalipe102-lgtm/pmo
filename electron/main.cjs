// Processo principal do Electron em CommonJS (carregado síncronamente pelo Electron).
// O servidor embutido é ESM e é carregado via import() dinâmico — evita a fragilidade
// de ESM-main + ASAR e garante um .exe estável.
const { app, BrowserWindow, Menu, shell, ipcMain, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

// Controles de janela (frameless) acionados pelo topbar laranja.
ipcMain.on('win:min', () => { if (mainWindow) mainWindow.minimize(); });
ipcMain.on('win:max', () => { if (mainWindow) mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize(); });
ipcMain.on('win:close', () => { if (mainWindow) mainWindow.close(); });

// Escala clássica: o portal legado foi desenhado para ~1366x768/1440x900. Em Full HD (1920) aplica
// zoom 1.15 para manter o mesmo peso visual (barras, menus, inputs e botões ocupando a tela cheia).
// Usa o zoom nativo do Chromium (não CSS zoom), que reduz a viewport em px CSS e mantém 100vw/100vh corretos.
function zoomClassico() {
  try {
    const w = screen.getPrimaryDisplay().workAreaSize.width;
    if (w >= 1800) return 1.15;
    if (w >= 1500) return 1.05;
  } catch (_) {}
  return 1.0;
}
function aplicarZoom() {
  if (!mainWindow) return;
  try { mainWindow.webContents.setZoomFactor(zoomClassico()); } catch (_) {}
}

let mainWindow = null;
let serverInfo = null;
const isDev = process.env.PMO_DEV === '1';

function logFile() {
  try { return path.join(app.getPath('userData'), 'startup.log'); } catch { return null; }
}
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try { const f = logFile(); if (f) fs.appendFileSync(f, line); } catch (_) {}
  try { console.log(msg); } catch (_) {}
}

function splashHtml(msg, isError) {
  const color = isError ? '#C62828' : '#D04A02';
  const title = isError ? 'O aplicativo não conseguiu iniciar' : 'Central de Solicitações 0800 — PMO';
  const safe = String(msg || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const logPath = (logFile() || '').replace(/\\/g, '/');
  const body = isError
    ? `<p>Detalhe técnico abaixo. Log salvo em:<br><code>${logPath}</code></p>
       <pre style="background:#fff;border:1px solid #ccc;padding:12px;overflow:auto;max-height:300px;font-size:12px;white-space:pre-wrap;text-align:left">${safe}</pre>`
    : `<p>${safe || 'Iniciando o sistema...'}</p>
       <div class="spin"></div>`;
  return `<!doctype html><meta charset="utf-8"><body style="font-family:Segoe UI,Arial,sans-serif;background:#EAEAEA;margin:0;height:100vh;display:flex;align-items:center;justify-content:center">
  <style>.spin{width:28px;height:28px;border:4px solid #ddd;border-top-color:#E87722;border-radius:50%;margin:14px auto 0;animation:r 1s linear infinite}@keyframes r{to{transform:rotate(360deg)}}</style>
  <div style="background:#fff;border:1px solid #ccc;border-radius:8px;padding:28px 36px;max-width:620px;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,.15)">
  <h2 style="color:${color};margin:0 0 8px">${title}</h2>${body}</div></body>`;
}

function showSplash(msg, isError) {
  if (!mainWindow) return;
  mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(splashHtml(msg, isError)));
}

async function loadServer() {
  const serverPath = path.join(__dirname, '..', 'server', 'index.js');
  log('Carregando servidor de: ' + serverPath);
  const mod = await import(pathToFileURL(serverPath).href);
  return mod.startServer;
}

async function createWindow() {
  // Cria a janela JÁ — com splash — para o usuário nunca ver "nada acontecendo".
  mainWindow = new BrowserWindow({
    width: 1280, height: 820, minWidth: 1024, minHeight: 680,
    backgroundColor: '#EAEAEA',
    title: 'Central de Solicitações 0800 - PMO',
    show: true,
    frame: false,            // sem barra de janela nativa — começa direto na faixa laranja
    transparent: false,      // NUNCA transparente (evita ver o desktop por trás)
    roundedCorners: false,   // sem cantos arredondados nativos (Win11) — tela cheia real
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs')
    }
  });
  Menu.setApplicationMenu(null);
  // Abre MAXIMIZADO ocupando 100% da área útil do monitor (sem bordas/desktop visível).
  try { mainWindow.maximize(); } catch (_) {}
  showSplash('Iniciando o sistema...');

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://127.0.0.1')) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.on('closed', () => { mainWindow = null; });

  try {
    const startServer = await loadServer();
    serverInfo = await startServer({ userDataPath: app.getPath('userData') });
    log('Servidor no ar na porta ' + serverInfo.port);
    await mainWindow.loadURL(`http://127.0.0.1:${serverInfo.port}/`);
    try { if (!mainWindow.isMaximized()) mainWindow.maximize(); } catch (_) {}
    aplicarZoom();
    mainWindow.webContents.on('did-finish-load', aplicarZoom);
    if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });
  } catch (err) {
    const msg = (err && (err.stack || err.message)) ? String(err.stack || err.message) : String(err);
    log('ERRO AO INICIAR: ' + msg);
    showSplash(msg, true); // mostra o erro na janela em vez de fechar calado
  }
}

app.whenReady().then(createWindow).catch(err => {
  log('ERRO FATAL no whenReady: ' + (err && (err.stack || err.message) || err));
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on('before-quit', () => { if (serverInfo && serverInfo.close) serverInfo.close(); });
