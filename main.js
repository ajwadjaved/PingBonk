// Opens the game window. Everything is read from inside the app: it never goes online.
const { app, BrowserWindow, protocol, net, session, systemPreferences, powerSaveBlocker, Menu } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, 'app');
protocol.registerSchemesAsPrivileged([{ scheme: 'game', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.quit();

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.ttf': 'font/ttf' };
let win;

app.whenReady().then(() => {
  protocol.handle('game', async req => {
    const file = path.normalize(path.join(ROOT, decodeURIComponent(new URL(req.url).pathname)));
    if (!file.startsWith(ROOT + path.sep)) return new Response('', { status: 404 });
    try {
      const r = await net.fetch(pathToFileURL(file).href);
      return new Response(r.body, { headers: { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' } });
    } catch { return new Response('', { status: 404 }); }
  });
  const ses = session.defaultSession;
  ses.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(game|blob|data|devtools|file):/.test(d.url) }));
  ses.setPermissionCheckHandler((_, what) => what === 'media' || what === 'fullscreen');
  ses.setPermissionRequestHandler(async (_, what, answer) => {
    if (what !== 'media') return answer(what === 'fullscreen');
    if (process.platform === 'darwin' && !await systemPreferences.askForMediaAccess('camera')) return answer(false);
    answer(true);
  });

  win = new BrowserWindow({ width: 1280, height: 800, minWidth: 820, minHeight: 540, backgroundColor: '#0c1733', title: 'PingBonk', show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.once('ready-to-show', () => { win.show(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  // Nobody touches the keyboard while playing, so keep the screen from going to sleep.
  let awake = null;
  const stay = on => { if (on && awake === null) awake = powerSaveBlocker.start('prevent-display-sleep'); if (!on && awake !== null) { powerSaveBlocker.stop(awake); awake = null; } };
  win.on('focus', () => stay(true)); win.on('blur', () => stay(false));
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { label: 'View', submenu: [{ role: 'togglefullscreen' }, { type: 'separator' }, { role: 'toggleDevTools' }] }, { role: 'windowMenu' }]));
  win.loadURL('game://play/index.html');
});
app.on('window-all-closed', () => app.quit());
