// termchat — rám aplikace: sidebar, webview, paleta příkazů, stavový řádek
'use strict';

const $ = (s) => document.querySelector(s);
const THEMES = ['phosphor', 'amber', 'cyan', 'synth'];

// Písmo uvnitř služeb. Ikony (ligatury, SVG, data-icon) necháváme být.
const MONO_CSS = `
body, input, textarea, button, select, [contenteditable="true"], p, a, li, td, th, label,
h1, h2, h3, h4, h5, h6,
span:not([data-icon]):not([class*="icon" i]):not([class*="material" i]):not([class*="symbol" i]),
div:not([data-icon]):not([class*="icon" i]):not([class*="material" i]):not([class*="symbol" i]) {
  font-family: 'Cascadia Mono', 'Cascadia Code', 'JetBrains Mono', Consolas, monospace, 'Segoe UI Emoji' !important;
  letter-spacing: 0 !important;
}`;

// Messenger běží od dubna 2026 jen na facebook.com/messages — schováme lištu Facebooku.
const FB_CLEAN_CSS = `
div[role="banner"] { display: none !important; }
:root, .__fb-dark-mode, .__fb-light-mode { --header-height: 0px !important; }`;

const SPIN = ['|', '/', '-', '\\'];

let cfg = null;
let services = []; // { id, url, el, li, unread, loading, cssKeys: [] }
let activeIdx = 0;

// ---------- start ----------
(async function init() {
  cfg = await window.tc.getConfig();
  $('#who').textContent = `${cfg.user}@${cfg.host}`;
  applyTheme(cfg.theme);
  document.body.classList.toggle('crt', !!cfg.crt);
  document.body.classList.toggle('tint', !!cfg.tint);

  cfg.services.forEach(addServiceView);
  const start = Math.max(0, services.findIndex((s) => s.id === cfg.active));
  activate(start);

  boot();
  tickClock();
  setInterval(tickClock, 1000 * 15);
  setInterval(tickSpinners, 120);
  updateNet();
  window.addEventListener('online', updateNet);
  window.addEventListener('offline', updateNet);
  window.tc.onShortcut(onShortcut);
  setupPalette();
  renderSysinfo();
})();

// ---------- služby ----------
function addServiceView({ id, url }) {
  const el = document.createElement('webview');
  el.setAttribute('src', url);
  el.setAttribute('partition', `persist:${id}`); // každá služba má vlastní cookies
  el.setAttribute('allowpopups', '');
  el.setAttribute('webpreferences', 'contextIsolation=yes, spellcheck=yes');
  $('#stack').appendChild(el);

  const s = { id, url, el, li: null, unread: 0, loading: true, cssKeys: [] };
  services.push(s);

  el.addEventListener('page-title-updated', (e) => {
    const m = /\((\d+)\)/.exec(e.title || '');
    s.unread = m ? Number(m[1]) : 0;
    renderLists();
  });
  el.addEventListener('did-start-loading', () => { s.loading = true; renderLists(); });
  el.addEventListener('did-stop-loading', () => { s.loading = false; renderLists(); updatePaneHead(); });
  el.addEventListener('did-navigate-in-page', updatePaneHead);
  el.addEventListener('did-navigate', updatePaneHead);
  el.addEventListener('dom-ready', () => injectCss(s));
  el.addEventListener('did-fail-load', (e) => {
    if (e.errorCode === -3) return; // přerušeno navigací, ignorovat
    flash(`${s.id}: nepodařilo se načíst (${e.errorDescription})`, true);
  });

  renderLists();
  return s;
}

async function injectCss(s) {
  for (const k of s.cssKeys) { try { await s.el.removeInsertedCSS(k); } catch {} }
  s.cssKeys = [];
  try {
    if (cfg.mono) s.cssKeys.push(await s.el.insertCSS(MONO_CSS));
    if (cfg.clean && /facebook\.com/.test(s.el.getURL())) s.cssKeys.push(await s.el.insertCSS(FB_CLEAN_CSS));
  } catch { /* stránka se mezitím přenačetla */ }
}

function activate(i) {
  if (!services.length) return;
  activeIdx = (i + services.length) % services.length;
  services.forEach((s, j) => s.el.classList.toggle('active', j === activeIdx));
  const s = services[activeIdx];
  $('#cwd').textContent = `~/inbox/${s.id}`;
  window.tc.setConfig({ active: s.id });
  renderLists();
  updatePaneHead();
  setTimeout(() => s.el.focus(), 30);
}

function renderLists() {
  const ul = $('#services');
  ul.innerHTML = '';
  const tabs = $('#tabs');
  tabs.innerHTML = '';
  let total = 0;
  services.forEach((s, i) => {
    total += s.unread;
    const li = document.createElement('li');
    li.className = (i === activeIdx ? 'active ' : '') + (s.unread ? 'has-unread' : '');
    li.innerHTML = `<span class="idx">[${i + 1}]</span><span class="name"></span><span class="dots"></span><span class="spin"></span><span class="count"></span>`;
    li.querySelector('.name').textContent = s.id;
    li.querySelector('.count').textContent = s.unread ? s.unread : '·';
    li.addEventListener('click', () => activate(i));
    s.li = li;
    ul.appendChild(li);

    const t = document.createElement('span');
    t.textContent = `${i}:${s.id}${i === activeIdx ? '*' : ''}${s.unread ? `(${s.unread})` : ''}`;
    if (i === activeIdx) t.className = 'on';
    else if (s.unread) t.className = 'u';
    tabs.appendChild(t);
  });
  const ut = $('#unread-total');
  ut.textContent = total ? `✉ ${total} unread` : '✉ 0';
  ut.classList.toggle('has', total > 0);
  window.tc.setUnread(total);
}

let spinFrame = 0;
function tickSpinners() {
  spinFrame = (spinFrame + 1) % SPIN.length;
  services.forEach((s) => {
    const sp = s.li && s.li.querySelector('.spin');
    if (sp) sp.textContent = s.loading ? SPIN[spinFrame] : '';
  });
}

function updatePaneHead() {
  const s = services[activeIdx];
  if (!s) return;
  $('#pane-title').textContent = `┌─[ ${s.id} ]`;
  let url = s.url;
  try { url = s.el.getURL() || s.url; } catch {}
  try { url = new URL(url).host; } catch {}
  $('#pane-url').textContent = `${url} ─┐`;
}

// ---------- vzhled ----------
function applyTheme(name) {
  THEMES.forEach((t) => document.body.classList.remove(`theme-${t}`));
  document.body.classList.add(`theme-${THEMES.includes(name) ? name : 'phosphor'}`);
}

function tickClock() {
  const d = new Date();
  $('#clock').textContent = d.toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' }) +
    '  ' + d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
}

function updateNet() {
  const on = navigator.onLine;
  const n = $('#net');
  n.textContent = on ? '● online' : '○ offline';
  n.classList.toggle('off', !on);
}

function renderSysinfo() {
  $('#sysinfo').textContent = `termchat v${cfg.version}\ntheme: ${cfg.theme}\nmono:${onoff(cfg.mono)} tint:${onoff(cfg.tint)} crt:${onoff(cfg.crt)}`;
}
const onoff = (v) => (v ? 'on' : 'off');

function boot() {
  const log = $('#boot-log');
  const lines = [
    `termchat ${cfg.version} — tty1`,
    '',
    ...services.map((s) => `[<span class="ok"> OK </span>] mounting session <b>${s.id}</b> → ${hostOf(s.url)}`),
    `[<span class="ok"> OK </span>] theme ${cfg.theme} loaded`,
    `[<span class="ok"> OK </span>] reached target <b>inbox.target</b>`,
    '',
    `${cfg.user}@${cfg.host} login: ********`,
  ];
  let i = 0;
  const step = setInterval(() => {
    log.innerHTML += (lines[i] ?? '') + '\n';
    if (++i >= lines.length) { clearInterval(step); setTimeout(endBoot, 350); }
  }, 70);
  const endBoot = () => $('#boot').classList.add('gone');
  window.addEventListener('keydown', endBoot, { once: true });
  $('#boot').addEventListener('click', endBoot);
}
const hostOf = (u) => { try { return new URL(u).host; } catch { return u; } };

// ---------- klávesy ----------
function onShortcut(sc) {
  switch (sc.action) {
    case 'switch': if (sc.index < services.length) activate(sc.index); break;
    case 'next': activate(activeIdx + 1); break;
    case 'prev': activate(activeIdx - 1); break;
    case 'reload': services[activeIdx]?.el.reload(); break;
    case 'palette': openPalette(); break;
  }
}

// ---------- příkazová paleta ----------
const COMMANDS = [
  { c: 'reload', d: 'znovu načíst aktuální službu' },
  { c: 'home', d: 'vrátit službu na úvodní adresu' },
  { c: 'back', d: 'zpět v historii služby' },
  { c: 'theme', a: THEMES, d: 'barevný motiv (bez argumentu přepne další)' },
  { c: 'mono', a: ['on', 'off'], d: 'monospace písmo uvnitř chatů' },
  { c: 'tint', a: ['on', 'off'], d: 'přebarvit chaty do barvy motivu' },
  { c: 'crt', a: ['on', 'off'], d: 'scanlines na rámu okna' },
  { c: 'clean', a: ['on', 'off'], d: 'skrýt lištu Facebooku v Messengeru' },
  { c: 'tray', a: ['on', 'off'], d: 'křížek schová okno do lišty' },
  { c: 'add', d: 'add <název> <https://url> — přidat službu' },
  { c: 'rm', d: 'rm <název> — odebrat službu' },
  { c: 'open', d: 'open — otevřít aktuální stránku v prohlížeči' },
  { c: 'hide', d: 'schovat okno do lišty' },
  { c: 'help', d: 'nápověda' },
  { c: 'q', d: 'ukončit termchat' },
];

let palSel = 0;
let palItems = [];

function setupPalette() {
  const input = $('#pal-input');
  input.addEventListener('input', () => { palSel = 0; renderPalette(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return closePalette();
    if (e.key === 'ArrowDown') { palSel = Math.min(palSel + 1, palItems.length - 1); renderPalette(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { palSel = Math.max(palSel - 1, 0); renderPalette(); e.preventDefault(); }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (palItems[palSel]) { input.value = palItems[palSel].fill; palSel = 0; renderPalette(); }
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const raw = input.value.trim();
      const typedExact = palItems.some((it) => it.fill.trim() === raw);
      run(raw && (typedExact || !palItems[palSel] || raw.includes(' ')) ? raw : palItems[palSel]?.fill.trim() || raw);
    }
  });
  $('#palette').addEventListener('mousedown', (e) => { if (e.target.id === 'palette') closePalette(); });
  window.addEventListener('keydown', (e) => {
    if (e.key === ':' && document.activeElement === document.body) openPalette();
  });
}

function openPalette() {
  document.body.classList.add('cmd');
  $('#mode').textContent = 'COMMAND';
  $('#palette').classList.remove('hidden');
  $('#pal-msg').textContent = '';
  const input = $('#pal-input');
  input.value = '';
  palSel = 0;
  renderPalette();
  input.focus();
}

function closePalette() {
  document.body.classList.remove('cmd');
  $('#mode').textContent = 'NORMAL';
  $('#palette').classList.add('hidden');
  $('#cmdline').textContent = '';
  services[activeIdx]?.el.focus();
}

function candidates() {
  const items = services.map((s, i) => ({ c: s.id, d: `přepnout na ${s.id}  (^${i + 1})`, fill: s.id }));
  for (const cmd of COMMANDS) {
    if (cmd.a) cmd.a.forEach((a) => items.push({ c: `${cmd.c} ${a}`, d: cmd.d, fill: `${cmd.c} ${a}` }));
    else items.push({ c: cmd.c, d: cmd.d, fill: cmd.c + (['add', 'rm'].includes(cmd.c) ? ' ' : '') });
  }
  return items;
}

function renderPalette() {
  const q = $('#pal-input').value.trim().toLowerCase();
  $('#cmdline').textContent = ':' + $('#pal-input').value;
  palItems = candidates().filter((it) => !q || it.c.startsWith(q) || it.c.includes(q)).slice(0, 12);
  const ul = $('#pal-list');
  ul.innerHTML = '';
  palItems.forEach((it, i) => {
    const li = document.createElement('li');
    if (i === palSel) li.className = 'sel';
    li.innerHTML = '<span class="c"></span><span class="d"></span>';
    li.querySelector('.c').textContent = it.c;
    li.querySelector('.d').textContent = it.d;
    li.addEventListener('mousedown', (e) => { e.preventDefault(); run(it.fill.trim()); });
    ul.appendChild(li);
  });
}

function flash(msg, err = false) {
  const m = $('#pal-msg');
  m.textContent = msg;
  m.classList.toggle('err', err);
  if ($('#palette').classList.contains('hidden')) {
    // zpráva mimo paletu → krátce do titulku
    $('#cmdline').textContent = msg;
    setTimeout(() => { if ($('#cmdline').textContent === msg) $('#cmdline').textContent = ''; }, 4000);
  }
}

async function setFlag(key, arg) {
  const val = arg === undefined ? !cfg[key] : arg === 'on';
  cfg = { ...cfg, ...(await window.tc.setConfig({ [key]: val })) };
  return val;
}

async function run(line) {
  if (!line) return closePalette();
  const [cmd, ...rest] = line.split(/\s+/);
  const arg = rest[0];
  const s = services[activeIdx];

  // přepnutí podle čísla nebo názvu
  if (/^\d+$/.test(cmd)) { activate(Number(cmd) - 1); return closePalette(); }
  const byName = services.findIndex((x) => x.id === cmd.toLowerCase());
  if (byName >= 0 && !rest.length) { activate(byName); return closePalette(); }

  switch (cmd) {
    case 'reload': case 'r': s?.el.reload(); return closePalette();
    case 'home': s?.el.loadURL(s.url); return closePalette();
    case 'back': if (s?.el.canGoBack()) s.el.goBack(); return closePalette();
    case 'open': if (s) window.tc.openExternal(s.el.getURL()); return closePalette();
    case 'hide': closePalette(); return window.tc.hide();
    case 'q': case 'quit': case 'exit': return window.tc.quit();

    case 'theme': {
      const next = THEMES.includes(arg) ? arg : THEMES[(THEMES.indexOf(cfg.theme) + 1) % THEMES.length];
      cfg = { ...cfg, ...(await window.tc.setConfig({ theme: next })) };
      applyTheme(next); renderSysinfo();
      return flash(`theme → ${next}`);
    }
    case 'mono': case 'clean': {
      const v = await setFlag(cmd, arg);
      services.forEach(injectCss); renderSysinfo();
      return flash(`${cmd} → ${onoff(v)}`);
    }
    case 'tint': case 'crt': {
      const v = await setFlag(cmd, arg);
      document.body.classList.toggle(cmd, v); renderSysinfo();
      return flash(`${cmd} → ${onoff(v)}`);
    }
    case 'tray': {
      const v = await setFlag('tray', arg);
      return flash(`tray → ${onoff(v)}${v ? ' (křížek schová okno, ukončení přes :q)' : ''}`);
    }
    case 'add': {
      const [name, url] = rest;
      if (!name || !/^https:\/\//.test(url || '')) return flash('použití: add <název> <https://adresa>', true);
      const id = name.toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (services.some((x) => x.id === id)) return flash(`služba ${id} už existuje`, true);
      addServiceView({ id, url });
      await window.tc.setConfig({ services: services.map(({ id, url }) => ({ id, url })) });
      activate(services.length - 1);
      return closePalette();
    }
    case 'rm': {
      const idx = services.findIndex((x) => x.id === (arg || '').toLowerCase());
      if (idx < 0) return flash(`služba „${arg || ''}“ neexistuje`, true);
      if (services.length === 1) return flash('poslední službu odebrat nejde', true);
      services[idx].el.remove();
      services.splice(idx, 1);
      await window.tc.setConfig({ services: services.map(({ id, url }) => ({ id, url })) });
      activate(Math.min(activeIdx, services.length - 1));
      return flash(`odebráno: ${arg} (přihlášení zůstává uložené)`);
    }
    case 'help':
      return flash('^K paleta · ^1-9 přepnout · ^Tab další · ^R reload · F11 fullscreen · Tab doplní · Esc zavře');
    default:
      return flash(`neznámý příkaz: ${cmd} — zkus „help“`, true);
  }
}
