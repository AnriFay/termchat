// termchat — hlavní proces
// WhatsApp Web, Messenger (facebook.com/messages) a Gmail v jednom okně s terminálovým vzhledem.
const {
  app, BrowserWindow, ipcMain, shell, Tray, Menu, nativeImage, nativeTheme, session,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// Weby (Google, WhatsApp) odmítají prohlížeče, které se hlásí jako "Electron".
const CHROME_UA =
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ` +
  `(KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
app.userAgentFallback = CHROME_UA;
app.setAppUserModelId('cz.anrifay.termchat');
nativeTheme.themeSource = 'dark'; // WhatsApp a Facebook se přepnou do tmavého režimu
Menu.setApplicationMenu(null); // bez menu: rychlejší start, F10 neaktivuje lištu

const DEFAULT_SERVICES = [
  { id: 'whatsapp', name: 'whatsapp', url: 'https://web.whatsapp.com/' },
  { id: 'messenger', name: 'messenger', url: 'https://www.facebook.com/messages/' },
  { id: 'gmail', name: 'gmail', url: 'https://mail.google.com/mail/u/0/' },
];

const SERVICE_DEFAULTS = { enabled: true, notify: true, sound: true, zoom: 1 };

const DEFAULT_CONFIG = {
  configVersion: 2,
  services: DEFAULT_SERVICES,
  active: 'whatsapp',
  theme: 'phosphor',
  fontSize: 13,
  skin: true, // terminálový reskin služeb
  mono: true, // monospace písmo uvnitř služeb
  square: true, // hranaté rohy uvnitř služeb
  invertLight: true, // světlé stránky převrátit do tmavé
  tint: false, // jednobarevné přebarvení služeb
  crt: true,
  boot: false, // úvodní animace
  dnd: false, // nerušit: žádné notifikace
  tray: true, // křížek schová okno do lišty
  autostart: false,
  startHidden: false,
  lazy: true, // ostatní služby načítat až po aktivní
  spellcheck: false,
  bounds: { width: 1400, height: 900 },
};

const configPath = () => path.join(app.getPath('userData'), 'config.json');

function normalize(cfg) {
  cfg.services = (cfg.services || DEFAULT_SERVICES).map((s) => ({
    ...SERVICE_DEFAULTS, name: s.name || s.id, ...s,
  }));
  return cfg;
}

function loadConfig() {
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(configPath(), 'utf8')); } catch {}
  const cfg = { ...DEFAULT_CONFIG, ...raw };
  if (!raw.configVersion) { // přechod z 0.1.x: nové výchozí hodnoty pro rychlost
    cfg.boot = false;
    cfg.spellcheck = false;
    cfg.configVersion = 2;
  }
  return normalize(cfg);
}

let config;
let saveTimer = null;
function saveConfig(now = false) {
  const write = () => {
    try {
      fs.mkdirSync(path.dirname(configPath()), { recursive: true });
      fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
    } catch (e) { console.error('config save failed', e); }
  };
  clearTimeout(saveTimer);
  if (now) write(); else saveTimer = setTimeout(write, 300);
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
const overlayFor = (theme) => {
  const [color, symbolColor] = THEME_BG[theme] || THEME_BG.phosphor;
  return { color, symbolColor, height: 32 };
};

function createWindow(hidden) {
  const b = config.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1400,
    height: b.height || 900,
    x: b.x,
    y: b.y,
    minWidth: 860,
    minHeight: 540,
    backgroundColor: overlayFor(config.theme).color,
    title: 'termchat',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: overlayFor(config.theme),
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
  win.once('ready-to-show', () => {
    if (config.maximized) win.maximize();
    if (!hidden) win.show();
  });

  const remember = () => {
    if (!win.isMaximized() && !win.isMinimized() && !win.isFullScreen()) config.bounds = win.getBounds();
    config.maximized = win.isMaximized();
    saveConfig();
  };
  win.on('resize', remember);
  win.on('move', remember);

  win.on('close', (e) => {
    saveConfig(true);
    if (config.tray && !quitting) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('focus', () => win.flashFrame(false));
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'tray.png')));
  tray.setToolTip('termchat');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Otevřít termchat', click: showWindow },
    { label: 'Nastavení', click: () => { showWindow(); win.webContents.send('shortcut', { action: 'settings' }); } },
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

// ---------- F1–F12 ----------
// Musí fungovat i s fokusem uvnitř WhatsAppu/Gmailu, proto se chytají tady.
const FKEYS = {
  F1: { action: 'switch', index: 0 },
  F2: { action: 'switch', index: 1 },
  F3: { action: 'switch', index: 2 },
  F4: { action: 'switch', index: 3 },
  F5: { action: 'reload' },
  F6: { action: 'prev' },
  F7: { action: 'next' },
  F8: { action: 'palette' },
  F9: { action: 'settings' },
  F10: { action: 'help' },
  F11: { action: 'fullscreen' },
  F12: { action: 'hide' },
};

function shortcutFor(input) {
  if (input.type !== 'keyDown') return null;
  if (input.key === 'F12' && input.control && input.shift) return { action: 'devtools' };
  if (FKEYS[input.key] && !input.control && !input.alt && !input.meta) {
    return input.shift && input.key === 'F5' ? { action: 'hardreload' } : FKEYS[input.key];
  }
  // záložní zkratky
  const k = (input.key || '').toLowerCase();
  if (input.control && /^[1-9]$/.test(k)) return { action: 'switch', index: Number(k) - 1 };
  if (input.control && k === 'k') return { action: 'palette' };
  if (input.control && k === 'tab') return { action: input.shift ? 'prev' : 'next' };
  return null;
}

// ---------- oprávnění a notifikace ----------
const ALLOWED = new Set([
  'notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write',
  'fullscreen', 'mediaKeySystem', 'speaker-selection',
]);

function serviceForSession(ses) {
  return config.services.find((s) => session.fromPartition(`persist:${s.id}`) === ses);
}

function permitted(ses, permission) {
  if (!ALLOWED.has(permission)) return false;
  if (permission === 'notifications') {
    if (config.dnd) return false;
    const s = serviceForSession(ses);
    if (s && s.notify === false) return false;
  }
  return true;
}

const configuredSessions = new WeakSet();

// Nastavit session služeb hned na startu: jinak si Chromium hned stahuje slovníky pravopisu.
function configureSessions() {
  session.defaultSession.setSpellCheckerEnabled(false);
  for (const s of config.services) setupSession(session.fromPartition(`persist:${s.id}`));
}

function setupSession(ses) {
  if (configuredSessions.has(ses)) return;
  configuredSessions.add(ses);
  ses.setPermissionRequestHandler((_wc, permission, cb) => cb(permitted(ses, permission)));
  ses.setPermissionCheckHandler((_wc, permission) => permitted(ses, permission));
  ses.setSpellCheckerEnabled(!!config.spellcheck);
  if (config.spellcheck) ses.setSpellCheckerLanguages(['cs', 'en-US']);
}

app.on('web-contents-created', (_e, contents) => {
  contents.on('before-input-event', (event, input) => {
    const sc = shortcutFor(input);
    if (!sc || !win) return;
    event.preventDefault();
    if (sc.action === 'fullscreen') return win.setFullScreen(!win.isFullScreen());
    if (sc.action === 'hide') return win.hide();
    if (sc.action === 'devtools') {
      return contents.getType() === 'webview' ? contents.openDevTools({ mode: 'detach' }) : win.webContents.openDevTools({ mode: 'detach' });
    }
    win.webContents.send('shortcut', sc);
  });

  contents.on('will-attach-webview', (ev, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    if (!/^https:\/\//.test(params.src || 'https://')) ev.preventDefault();
  });

  if (contents.getType() !== 'webview') return;

  setupSession(contents.session);

  // Odkazy z e-mailů a chatů → výchozí prohlížeč.
  contents.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || url.startsWith('blob:')) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#111' } };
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
  defaults: { services: DEFAULT_SERVICES },
}));

ipcMain.handle('config:set', (_e, patch) => {
  config = normalize({ ...config, ...patch });
  if (patch.theme && win) {
    try { win.setTitleBarOverlay(overlayFor(patch.theme)); } catch {}
    win.setBackgroundColor(overlayFor(patch.theme).color);
  }
  if ('autostart' in patch || 'startHidden' in patch) applyLoginItem();
  if (patch.services) configureSessions();
  if ('spellcheck' in patch) {
    for (const s of config.services) {
      const ses = session.fromPartition(`persist:${s.id}`);
      ses.setSpellCheckerEnabled(!!config.spellcheck);
      if (config.spellcheck) ses.setSpellCheckerLanguages(['cs', 'en-US']);
    }
  }
  saveConfig();
  return config;
});

ipcMain.handle('service:clear', async (_e, id) => {
  const ses = session.fromPartition(`persist:${id}`);
  await ses.clearStorageData();
  await ses.clearCache();
  return true;
});

function applyLoginItem() {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  app.setLoginItemSettings({
    openAtLogin: !!config.autostart,
    args: ['--autostart'],
  });
}

ipcMain.on('unread', (_e, total) => {
  const n = Number(total) || 0;
  if (win) {
    win.setTitle(n ? `(${n}) termchat` : 'termchat');
    if (n > lastUnread && !win.isFocused() && !config.dnd) win.flashFrame(true);
  }
  if (tray) tray.setToolTip(n ? `termchat — ${n} nepřečtených` : 'termchat');
  lastUnread = n;
});

ipcMain.on('open-external', (_e, url) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); });
ipcMain.on('app:quit', () => { quitting = true; app.quit(); });
ipcMain.on('app:hide', () => win && win.hide());
ipcMain.on('app:fullscreen', () => win && win.setFullScreen(!win.isFullScreen()));

// ---------- start ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  app.whenReady().then(() => {
    config = loadConfig();
    configureSessions();
    const hidden = process.argv.includes('--hidden') || (config.startHidden && process.argv.includes('--autostart'));
    createWindow(hidden);
    createTray();
  });
  app.on('before-quit', () => { quitting = true; saveConfig(true); });
  app.on('window-all-closed', () => app.quit());
}
