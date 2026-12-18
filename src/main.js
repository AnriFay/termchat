// termchat — hlavní proces
// WhatsApp Web, Messenger (facebook.com/messages) a Gmail v jednom okně.
const {
  app, BrowserWindow, ipcMain, shell, Tray, Menu, nativeImage, nativeTheme,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// Weby (hlavně Google a WhatsApp) odmítají prohlížeče, které se hlásí jako
// "Electron". Hlásíme se proto jako běžný Chrome stejné verze, na které běžíme.
const CHROME_UA =
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ` +
  `(KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
app.userAgentFallback = CHROME_UA;
app.setAppUserModelId('cz.anrifay.termchat'); // nutné pro notifikace na Windows

// Weby jako WhatsApp a Facebook se řídí systémovým tématem → tmavý režim.
nativeTheme.themeSource = 'dark';

const DEFAULT_SERVICES = [
  { id: 'whatsapp', url: 'https://web.whatsapp.com/' },
  { id: 'messenger', url: 'https://www.facebook.com/messages/' },
  { id: 'gmail', url: 'https://mail.google.com/mail/u/0/' },
];

const DEFAULT_CONFIG = {
  services: DEFAULT_SERVICES,
  active: 'whatsapp',
  theme: 'phosphor',
  mono: true, // monospace písmo i uvnitř služeb
  tint: false, // přebarvit služby do barvy motivu
  crt: true, // scanlines na rámu aplikace
  clean: true, // skrýt horní lištu Facebooku v Messengeru
  tray: true, // zavření okna = schovat do lišty
  bounds: { width: 1400, height: 900 },
};

const configPath = () => path.join(app.getPath('userData'), 'config.json');

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    return { ...DEFAULT_CONFIG, ...raw };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

let config;
function saveConfig() {
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
  } catch (e) {
    console.error('config save failed', e);
  }
}

let win = null;
let tray = null;
let quitting = false;
let lastUnread = 0;

const THEME_BG = {
  phosphor: ['#070b08', '#33ff99'],
  amber: ['#0d0904', '#ffb000'],
  cyan: ['#050b10', '#5ce1ff'],
  synth: ['#0d0714', '#ff6ad5'],
};

function overlayFor(theme) {
  const [color, symbolColor] = THEME_BG[theme] || THEME_BG.phosphor;
  return { color, symbolColor, height: 32 };
}

function createWindow() {
  const b = config.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1400,
    height: b.height || 900,
    x: b.x,
    y: b.y,
    minWidth: 820,
    minHeight: 520,
    backgroundColor: overlayFor(config.theme).color,
    title: 'termchat',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: overlayFor(config.theme), // nativní tlačítka Windows + snap layouts
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: false,
    },
  });

  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());

  const remember = () => {
    if (!win.isMaximized() && !win.isMinimized()) config.bounds = win.getBounds();
    config.maximized = win.isMaximized();
  };
  win.on('resize', remember);
  win.on('move', remember);
  if (config.maximized) win.maximize();

  win.on('close', (e) => {
    saveConfig();
    if (config.tray && !quitting) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('focus', () => win.flashFrame(false));
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'tray.png'));
  tray = new Tray(img);
  tray.setToolTip('termchat');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Otevřít termchat', click: showWindow },
    { type: 'separator' },
    { label: 'Ukončit', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', showWindow);
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// Klávesové zkratky musí fungovat, i když je fokus uvnitř WhatsAppu/Gmailu
// (webview má vlastní webContents), proto je chytáme tady v hlavním procesu.
function shortcutFor(input) {
  if (input.type !== 'keyDown') return null;
  const ctrl = input.control || input.meta;
  const k = (input.key || '').toLowerCase();
  if (ctrl && /^[1-9]$/.test(k)) return { action: 'switch', index: Number(k) - 1 };
  if (ctrl && !input.shift && k === 'k') return { action: 'palette' };
  if (ctrl && input.shift && k === 'p') return { action: 'palette' };
  if (ctrl && k === 'tab') return { action: input.shift ? 'prev' : 'next' };
  if (ctrl && !input.shift && k === 'r') return { action: 'reload' };
  if (k === 'f11') return { action: 'fullscreen' };
  if (ctrl && input.shift && k === 'i') return { action: 'devtools' };
  return null;
}

const ALLOWED_PERMISSIONS = new Set([
  'notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write',
  'fullscreen', 'mediaKeySystem', 'speaker-selection',
]);

app.on('web-contents-created', (_e, contents) => {
  contents.on('before-input-event', (event, input) => {
    const sc = shortcutFor(input);
    if (!sc || !win) return;
    event.preventDefault();
    if (sc.action === 'fullscreen') return win.setFullScreen(!win.isFullScreen());
    if (sc.action === 'devtools' && contents.getType() === 'webview') return contents.openDevTools();
    win.webContents.send('shortcut', sc);
  });

  // Bezpečnost: webview nesmí dostat Node ani vlastní preload.
  contents.on('will-attach-webview', (ev, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    if (!/^https:\/\//.test(params.src)) ev.preventDefault();
  });

  if (contents.getType() !== 'webview') return;

  contents.session.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(ALLOWED_PERMISSIONS.has(permission));
  });

  // Odkazy z e-mailů a chatů otevřít ve výchozím prohlížeči, ne v aplikaci.
  contents.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || url.startsWith('blob:')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#111' },
      };
    }
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
});

// ---------- IPC ----------
ipcMain.handle('config:get', () => ({
  ...config,
  user: os.userInfo().username,
  host: os.hostname().toLowerCase(),
  version: app.getVersion(),
}));

ipcMain.handle('config:set', (_e, patch) => {
  config = { ...config, ...patch };
  if (patch.theme && win) {
    try { win.setTitleBarOverlay(overlayFor(patch.theme)); } catch {}
    win.setBackgroundColor(overlayFor(patch.theme).color);
  }
  saveConfig();
  return config;
});

ipcMain.on('unread', (_e, total) => {
  const n = Number(total) || 0;
  if (win) {
    win.setTitle(n ? `(${n}) termchat` : 'termchat');
    if (n > lastUnread && !win.isFocused()) win.flashFrame(true);
  }
  if (tray) tray.setToolTip(n ? `termchat — ${n} nepřečtených` : 'termchat');
  lastUnread = n;
});

ipcMain.on('open-external', (_e, url) => {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
});

ipcMain.on('app:quit', () => { quitting = true; app.quit(); });
ipcMain.on('app:hide', () => win && win.hide());

// ---------- start ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  app.whenReady().then(() => {
    config = loadConfig();
    createWindow();
    createTray();
  });
  app.on('before-quit', () => { quitting = true; saveConfig(); });
  app.on('window-all-closed', () => app.quit());
}
