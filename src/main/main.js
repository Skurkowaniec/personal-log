// Desktop shell. On the home PC it runs the Personal Log server and shows it in a window.
// On another PC it can instead just open the home PC's address ("connect mode").
const { app, BrowserWindow, Menu, shell, dialog, session } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const configFile = () => path.join(app.getPath('userData'), 'config.json');
const readConfig = () => { try { return JSON.parse(fs.readFileSync(configFile(), 'utf8')); } catch { return {}; } };
const writeConfig = c => { fs.mkdirSync(path.dirname(configFile()), { recursive: true }); fs.writeFileSync(configFile(), JSON.stringify(c, null, 2)); };

let win = null;
let server = null;
const localSecret = crypto.randomBytes(24).toString('hex');

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

async function startHome(config) {
  const { createServer } = require('../server/app');
  const dataDir = config.dataDir || path.join(app.getPath('documents'), 'PersonalLog');
  server = createServer({ dataDir, webDir: path.join(__dirname, '..', '..', 'web', 'dist'), version: app.getVersion(), localSecret });
  try {
    await server.listen();
  } catch (e) {
    dialog.showErrorBox('Personal Log', `Could not start on port ${server.port}. Is Personal Log already running?\n\n${e.message}`);
    app.quit(); return null;
  }
  // Only this window gets the local secret, so it can skip the second sign-in step.
  const origin = `http://localhost:${server.port}`; // 'localhost' (not an IP) so security keys (WebAuthn) work here
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [origin + '/*'] }, (details, cb) => {
    details.requestHeaders['X-PL-Local'] = localSecret; cb({ requestHeaders: details.requestHeaders });
  });
  return origin;
}

async function chooseMode() {
  const r = await dialog.showMessageBox({
    type: 'question', title: 'Personal Log', message: 'Where should your journal live?',
    detail: 'Choose "This is my home PC" to store your encrypted journal on this computer.\nChoose "Connect to my home PC" if your journal is on another computer you can reach (e.g. through Tailscale).',
    buttons: ['This is my home PC', 'Connect to my home PC', 'Cancel'], defaultId: 0, cancelId: 2,
  });
  if (r.response === 2) return null;
  if (r.response === 0) {
    const pick = await dialog.showMessageBox({ type: 'question', message: 'Where should the data folder be?', detail: `Default: ${path.join(app.getPath('documents'), 'PersonalLog')}`, buttons: ['Use default', 'Choose folder…'], defaultId: 0 });
    let dataDir;
    if (pick.response === 1) { const d = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] }); if (!d.canceled) dataDir = d.filePaths[0]; }
    return { mode: 'home', dataDir };
  }
  return { mode: 'connect', url: '' };
}

async function createWindow() {
  let config = readConfig();
  if (!config.mode) { const c = await chooseMode(); if (!c) return app.quit(); config = c; writeConfig(config); }
  let url;
  if (config.mode === 'home') url = await startHome(config);
  else url = config.url || null;
  if (url === null && config.mode === 'home') return;

  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 380, title: 'Personal Log', icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, preload: url ? undefined : path.join(__dirname, 'preload.js') },
  });
  win.webContents.setWindowOpenHandler(({ url: u }) => {
    if (u === 'about:blank' || u === '') return { action: 'allow' }; // print window for recovery key
    if (/^https?:/.test(u)) shell.openExternal(u);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(url || 'file:')) { e.preventDefault(); shell.openExternal(u); } });
  if (url) win.loadURL(url);
  else win.loadFile(path.join(__dirname, 'connect.html'));

  const template = [
    { label: 'File', submenu: [
      { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => win.reload() },
      { label: 'Open data folder', enabled: config.mode === 'home', click: () => shell.openPath(config.dataDir || path.join(app.getPath('documents'), 'PersonalLog')) },
      { label: 'Change mode (home PC / connect)…', click: async () => { writeConfig({}); app.relaunch(); app.exit(0); } },
      { type: 'separator' }, { role: 'quit' },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Connect mode: the small page asks for the home PC address and stores it.
const { ipcMain } = require('electron');
ipcMain.handle('pl:set-url', (e, u) => { const c = readConfig(); c.url = u; writeConfig(c); app.relaunch(); app.exit(0); });

app.whenReady().then(createWindow);
app.on('window-all-closed', async () => { if (server) await server.close(); app.quit(); });
