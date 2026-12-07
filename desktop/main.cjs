// Tea & Tiles desktop shell: serves the built game (dist/) from app://game, no dev menu, mic only on request.
const { app, BrowserWindow, Menu, net, protocol, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..', 'dist');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

// tests run it hidden and muted: TT_HIDDEN=1
const hidden = process.env.TT_HIDDEN === '1';
if (hidden) app.commandLine.appendSwitch('mute-audio');

function menu() {
  if (process.platform !== 'darwin') { Menu.setApplicationMenu(null); return; }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ]));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 760, minWidth: 640, minHeight: 360, show: false, backgroundColor: '#1f1612',
    title: 'Tea & Tiles', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'app', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, devTools: !app.isPackaged || hidden, backgroundThrottling: !hidden },
  });
  if (!hidden) win.once('ready-to-show', () => win.show());
  // F11 toggles fullscreen on every platform (macOS also has View > Toggle Full Screen)
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  // links (itch page, credits) open in the real browser
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/.test(url)) void shell.openExternal(url); } });
  void win.loadURL('app://game/index.html' + (hidden ? process.env.TT_QUERY || '' : ''));
  return win;
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(ROOT, rel || 'index.html'));
    if (!file.startsWith(ROOT)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  // voice chat: the game asks for the mic only when the player taps it; nothing else is granted
  const allow = new Set(['media', 'fullscreen', 'clipboard-sanitized-write', 'screen-wake-lock']);
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb, details) => {
    if (perm === 'media') return cb(!(details.mediaTypes || []).includes('video'));
    cb(allow.has(perm));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => allow.has(perm));
  menu();
  if (hidden) app.dock?.hide();
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
