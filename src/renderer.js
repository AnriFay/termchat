// termchat — rám aplikace: služby (webview), reskin, F-klávesy, nastavení, paleta, nápověda
'use strict';

const $ = (s, root = document) => root.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  kids.flat().forEach((c) => c != null && n.append(c));
  return n;
};

const THEMES = ['phosphor', 'amber', 'cyan', 'synth'];
const SPIN = ['|', '/', '-', '\\'];
const PRESETS = [
  { name: 'telegram', url: 'https://web.telegram.org/a/' },
  { name: 'discord', url: 'https://discord.com/channels/@me' },
  { name: 'slack', url: 'https://app.slack.com/client' },
  { name: 'instagram', url: 'https://www.instagram.com/direct/inbox/' },
  { name: 'linkedin', url: 'https://www.linkedin.com/messaging/' },
  { name: 'outlook', url: 'https://outlook.live.com/mail/0/' },
  { name: 'teams', url: 'https://teams.live.com/' },
  { name: 'gmail2', url: 'https://mail.google.com/mail/u/1/' },
];

let cfg = null;
const views = new Map(); // id → view
let order = []; // id zapnutých služeb v pořadí
let activeId = null;
let lazyTimer = null;

// ---------- start ----------
(async function init() {
  cfg = await window.tc.getConfig();
  $('#who').textContent = `${cfg.user}@${cfg.host}`;
  applyLook();
  syncViews();
  const startId = order.includes(cfg.active) ? cfg.active : order[0];
  if (startId) activate(startId);
  if (cfg.boot) boot();

  tickClock();
  setInterval(tickClock, 15000);
  setInterval(tick, 120);
  updateNet();
  window.addEventListener('online', updateNet);
  window.addEventListener('offline', updateNet);
  window.tc.onShortcut(onShortcut);
  window.addEventListener('keydown', onLocalKey, true);
  setupPalette();
  renderFkeys();
  renderSysinfo();
})();

// ---------- vzhled rámu ----------
function applyLook() {
  THEMES.forEach((t) => document.body.classList.remove(`theme-${t}`));
  document.body.classList.add(`theme-${THEMES.includes(cfg.theme) ? cfg.theme : 'phosphor'}`);
  document.documentElement.style.setProperty('--fs', `${cfg.fontSize || 13}px`);
  document.body.classList.toggle('crt', !!cfg.crt);
  document.body.classList.toggle('tint', !!cfg.tint);
  $('#st-theme').textContent = cfg.theme;
  const dnd = $('#st-dnd');
  dnd.textContent = cfg.dnd ? 'nerušit' : 'on';
  dnd.className = cfg.dnd ? 'warn' : '';
}

function palette() {
  const cs = getComputedStyle(document.body);
  const p = {};
  ['bg', 'bg2', 'bg3', 'fg', 'dim', 'accent', 'accent2', 'alert'].forEach((k) => { p[k] = cs.getPropertyValue(`--${k}`).trim(); });
  return p;
}

async function save(patch) {
  cfg = { ...cfg, ...(await window.tc.setConfig(patch)) };
  return cfg;
}

// ---------- služby ----------
function svcById(id) { return cfg.services.find((s) => s.id === id); }

function syncViews() {
  const enabled = cfg.services.filter((s) => s.enabled !== false);
  order = enabled.map((s) => s.id);
  // odebrané / vypnuté
  for (const [id, v] of views) {
    if (!order.includes(id)) {
      v.el.remove(); v.loader.remove(); views.delete(id);
    }
  }
  // nové
  for (const s of enabled) {
    if (!views.has(s.id)) createView(s);
    else {
      const v = views.get(s.id);
      v.svc = s;
      applyViewPrefs(v);
    }
  }
  $('#stack .empty')?.remove();
  if (!order.length) $('#stack').append(el('div', { class: 'empty', text: 'žádná zapnutá služba — F9 → služby' }));
  if (!order.includes(activeId) && order.length) activate(order[0]);
  renderLists();
  renderFkeys();
}

function createView(svc) {
  const w = document.createElement('webview');
  w.setAttribute('partition', `persist:${svc.id}`); // vlastní cookies a přihlášení
  w.setAttribute('allowpopups', '');
  w.setAttribute('webpreferences', `contextIsolation=yes, spellcheck=${cfg.spellcheck ? 'yes' : 'no'}, backgroundThrottling=yes`);
  const loader = el('div', { class: 'loader' }, el('pre'));
  $('#stack').append(w, loader);

  const v = {
    id: svc.id, svc, el: w, loader,
    unread: 0, loading: false, started: false, domReady: false, ready: false, error: null,
    steps: { net: 'wait', dom: 'wait', skin: 'wait' }, t0: 0,
  };
  views.set(svc.id, v);

  w.addEventListener('page-title-updated', (e) => {
    const m = /\((\d+)\)/.exec(e.title || '');
    v.unread = m ? Number(m[1]) : 0;
    renderLists();
  });
  w.addEventListener('did-start-loading', () => {
    v.loading = true; v.error = null;
    if (!v.domReady) v.steps.net = 'wait';
    renderLists(); renderLoader(v);
  });
  w.addEventListener('did-navigate', () => { v.steps.net = 'ok'; renderLoader(v); updatePaneHead(); });
  w.addEventListener('did-navigate-in-page', updatePaneHead);
  w.addEventListener('dom-ready', async () => {
    if (v.error) return; // chybová stránka Chromia — nechat hlášku
    v.domReady = true;
    v.steps.net = 'ok';
    v.steps.dom = 'ok';
    renderLoader(v);
    applyViewPrefs(v);
    await applySkin(v);
    v.steps.skin = cfg.skin ? 'ok' : 'skip';
    markReady(v);
  });
  w.addEventListener('did-stop-loading', () => {
    v.loading = false;
    renderLists();
    updatePaneHead();
    if (v.id === activeId) scheduleLazy();
  });
  w.addEventListener('did-fail-load', (e) => {
    if (e.errorCode === -3 || !e.isMainFrame) return; // přerušeno navigací / podrámec
    v.error = e.errorDescription || `chyba ${e.errorCode}`;
    v.steps.net = 'err';
    v.ready = false;
    renderLoader(v);
  });
  w.addEventListener('render-process-gone', () => {
    v.error = 'proces stránky spadl'; v.ready = false; renderLoader(v);
  });
  return v;
}

function loadView(v) {
  if (v.started) return;
  v.started = true;
  v.t0 = performance.now();
  v.el.setAttribute('src', v.svc.url);
  renderLoader(v);
}

// Aktivní služba se načte hned, ostatní postupně po ní → rychlejší start.
function scheduleLazy() {
  if (lazyTimer) return;
  const pending = order.filter((id) => !views.get(id).started);
  if (!pending.length) return;
  let i = 0;
  const next = () => {
    const id = pending[i++];
    if (!id) { lazyTimer = null; return; }
    loadView(views.get(id));
    lazyTimer = setTimeout(next, 1500);
  };
  lazyTimer = setTimeout(next, cfg.lazy ? 800 : 0);
}

function markReady(v) {
  v.ready = true;
  renderLoader(v);
}

function applyViewPrefs(v) {
  if (!v.domReady) return;
  try { v.el.setZoomFactor(Number(v.svc.zoom) || 1); } catch {}
  try { v.el.setAudioMuted(v.svc.sound === false); } catch {}
}

function skinCall(on) {
  const opts = { on, mono: !!cfg.mono, square: !!cfg.square, invertLight: cfg.invertLight !== false };
  return `(${tcSkin.toString()})(${JSON.stringify(palette())}, ${JSON.stringify(opts)})`;
}

async function applySkin(v) {
  if (!v.domReady) return;
  try { await v.el.executeJavaScript(skinCall(!!cfg.skin)); } catch { /* stránka se mezitím přenačetla */ }
}
const reskinAll = () => views.forEach(applySkin);

function renderLoader(v) {
  const show = v.started && (!v.ready || v.error);
  v.loader.classList.toggle('show', show && v.id === activeId);
  if (!show) return;
  const host = hostOf(v.svc.url);
  const mark = (s) => (s === 'ok' ? '<span class="ok">[ OK ]</span>'
    : s === 'err' ? '<span class="err">[FAIL]</span>'
      : s === 'skip' ? '<span class="dim">[SKIP]</span>'
        : `<span class="wait">[ ${SPIN[spinFrame]}  ]</span>`);
  const pad = (s, n) => (s + ' ' + '.'.repeat(60)).slice(0, n);
  const secs = v.t0 ? ((performance.now() - v.t0) / 1000).toFixed(1) : '0.0';
  const lines = [
    `<span class="dim">$</span> termchat connect ${esc(v.svc.name)}`,
    '',
    `${pad(`→ ${host}`, 44)} ${mark(v.steps.net)}`,
    `${pad(`→ session persist:${v.id}`, 44)} ${mark(v.steps.dom)}`,
    `${pad(`→ skin ${cfg.skin ? cfg.theme : 'off'}`, 44)} ${mark(v.steps.skin)}`,
    '',
    v.error
      ? `<span class="err">✗ ${esc(v.error)}</span>\n\n<span class="dim">F5 = zkusit znovu · zkontroluj připojení</span>`
      : `<span class="bar">${progress(v)}</span> <span class="dim">${secs}s</span>`,
  ];
  $('pre', v.loader).innerHTML = lines.join('\n');
}

function progress(v) {
  const done = ['net', 'dom', 'skin'].filter((k) => v.steps[k] === 'ok' || v.steps[k] === 'skip').length;
  const w = 30;
  const fill = Math.min(w, Math.round((done / 3) * w) + (spinFrame % 2));
  return `[${'#'.repeat(fill)}${'.'.repeat(w - fill)}]`;
}

function activate(id) {
  if (!views.has(id)) return;
  activeId = id;
  views.forEach((v, vid) => v.el.classList.toggle('active', vid === id));
  const v = views.get(id);
  loadView(v);
  views.forEach(renderLoader);
  $('#cwd').textContent = `~/inbox/${v.svc.name}`;
  save({ active: id });
  renderLists();
  renderFkeys();
  updatePaneHead();
  if (v.ready) scheduleLazy();
  setTimeout(() => { if (!anyOverlay()) v.el.focus(); }, 30);
}

function step(d) {
  if (!order.length) return;
  const i = order.indexOf(activeId);
  activate(order[(i + d + order.length) % order.length]);
}

function renderLists() {
  const ul = $('#services');
  ul.innerHTML = '';
  const tabs = $('#tabs');
  tabs.innerHTML = '';
  let total = 0;
  order.forEach((id, i) => {
    const v = views.get(id);
    total += v.unread;
    const flags = (v.svc.notify === false ? '🔕' : '') + (v.svc.sound === false ? '🔇' : '');
    const li = el('li', { class: `${id === activeId ? 'active' : ''} ${v.unread ? 'has-unread' : ''}`, onclick: () => activate(id) },
      el('span', { class: 'key', text: i < 4 ? `F${i + 1}` : '·' }),
      el('span', { class: 'name', text: v.svc.name }),
      el('span', { class: 'dots' }),
      flags ? el('span', { class: 'flags', text: flags }) : null,
      el('span', { class: 'spin' }),
      el('span', { class: 'count', text: v.unread ? String(v.unread) : '·' }));
    v.li = li;
    ul.append(li);
    tabs.append(el('span', {
      class: id === activeId ? 'on' : v.unread ? 'u' : '',
      text: `${i}:${v.svc.name}${id === activeId ? '*' : ''}${v.unread ? `(${v.unread})` : ''}`,
    }));
  });
  const ut = $('#unread-total');
  ut.textContent = total ? `✉ ${total} unread` : '✉ 0';
  ut.classList.toggle('has', total > 0);
  const su = $('#st-unread');
  su.textContent = String(total);
  su.className = total ? 'warn' : '';
  window.tc.setUnread(total);
}

let spinFrame = 0;
function tick() {
  spinFrame = (spinFrame + 1) % SPIN.length;
  views.forEach((v) => {
    const sp = v.li && $('.spin', v.li);
    if (sp) sp.textContent = v.loading ? SPIN[spinFrame] : '';
    if (v.id === activeId && v.loader.classList.contains('show')) renderLoader(v);
  });
}

function updatePaneHead() {
  const v = views.get(activeId);
  if (!v) return;
  $('#pane-title').textContent = `┌─[ ${v.svc.name} ]`;
  let url = v.svc.url;
  try { url = v.el.getURL() || url; } catch {}
  $('#pane-url').textContent = `${hostOf(url)} ─┐`;
}

// ---------- F-klávesy ----------
function fkeyDefs() {
  const svc = (i) => (order[i] ? views.get(order[i]).svc.name : '—');
  return [
    ['1', svc(0), () => order[0] && activate(order[0]), !order[0]],
    ['2', svc(1), () => order[1] && activate(order[1]), !order[1]],
    ['3', svc(2), () => order[2] && activate(order[2]), !order[2]],
    ['4', svc(3), () => order[3] && activate(order[3]), !order[3]],
    ['5', 'reload', () => views.get(activeId)?.el.reload()],
    ['6', '‹ před', () => step(-1)],
    ['7', 'další ›', () => step(1)],
    ['8', 'příkazy', () => togglePalette()],
    ['9', 'setup', () => toggleSettings()],
    ['10', 'help', () => toggleHelp()],
    ['11', 'celá', () => window.tc.fullscreen()],
    ['12', 'schovat', () => window.tc.hide()],
  ];
}

function renderFkeys() {
  const bar = $('#fkeys');
  bar.innerHTML = '';
  for (const [n, label, fn, off] of fkeyDefs()) {
    bar.append(el('button', { class: off ? 'off' : '', title: `F${n}`, onclick: fn },
      el('span', { class: 'n', text: n }), el('span', { class: 'l', text: label })));
  }
}

function onShortcut(sc) {
  switch (sc.action) {
    case 'switch': if (order[sc.index]) { closeOverlays(); activate(order[sc.index]); } break;
    case 'next': step(1); break;
    case 'prev': step(-1); break;
    case 'reload': views.get(activeId)?.el.reload(); break;
    case 'hardreload': views.get(activeId)?.el.reloadIgnoringCache(); break;
    case 'palette': togglePalette(); break;
    case 'settings': toggleSettings(); break;
    case 'help': toggleHelp(); break;
  }
}

function onLocalKey(e) {
  if (e.key === 'Escape' && anyOverlay()) { e.preventDefault(); closeOverlays(); }
}

const anyOverlay = () => [...document.querySelectorAll('.overlay')].some((o) => !o.classList.contains('hidden'));
function closeOverlays() {
  document.querySelectorAll('.overlay').forEach((o) => o.classList.add('hidden'));
  document.body.classList.remove('cmd');
  $('#mode').textContent = 'NORMAL';
  $('#cmdline').textContent = '';
  views.get(activeId)?.el.focus();
}
function openOverlay(id, mode) {
  closeOverlays();
  $(id).classList.remove('hidden');
  document.body.classList.add('cmd');
  $('#mode').textContent = mode;
}

// ---------- F10: nápověda ----------
function toggleHelp() {
  if (!$('#help').classList.contains('hidden')) return closeOverlays();
  openOverlay('#help', 'HELP');
  const keys = fkeyDefs().map(([n, l]) => [`F${n}`, l]);
  const body = $('#help-body');
  body.innerHTML = '';
  body.append(
    el('h3', { class: 'accent', text: '## klávesy' }),
    el('div', { class: 'cols' }, keys.map(([k, l]) => el('div', {}, el('span', { class: 'k', text: k }), l))),
    el('div', { class: 'cols', style: 'margin-top:8px' },
      el('div', {}, el('span', { class: 'k', text: 'Shift+F5' }), 'reload bez cache'),
      el('div', {}, el('span', { class: 'k', text: 'Ctrl+Shift+F12' }), 'DevTools služby'),
      el('div', {}, el('span', { class: 'k', text: 'Esc' }), 'zavřít okno'),
      el('div', {}, el('span', { class: 'k', text: 'Ctrl+1…9' }), 'přepnout (záloha)')),
    el('h3', { class: 'accent', style: 'margin-top:18px', text: '## příkazy (F8)' }),
    el('div', { class: 'cols' }, COMMANDS.map((c) => el('div', {}, el('span', { class: 'k', text: c.c }), c.d))),
    el('p', { text: 'Služby F1–F4 jsou první čtyři zapnuté služby v pořadí z nastavení (F9 → služby). Další přepneš přes F6/F7 nebo F8.' }),
  );
}

// ---------- F9: nastavení ----------
const SET_TABS = [
  ['services', 'služby'],
  ['look', 'vzhled'],
  ['notify', 'notifikace'],
  ['startup', 'spouštění'],
  ['perf', 'výkon'],
  ['about', 'o aplikaci'],
];
let setTab = 'services';

function toggleSettings() {
  if (!$('#settings').classList.contains('hidden')) return closeOverlays();
  openOverlay('#settings', 'SETUP');
  renderSettings();
}

function renderSettings() {
  const tabs = $('#set-tabs');
  tabs.innerHTML = '';
  SET_TABS.forEach(([id, label]) => tabs.append(el('li', {
    class: id === setTab ? 'on' : '', text: label, tabindex: 0,
    onclick: () => { setTab = id; renderSettings(); },
    onkeydown: (e) => { if (e.key === 'Enter') { setTab = id; renderSettings(); } },
  })));
  const pane = $('#set-pane');
  pane.innerHTML = '';
  ({ services: paneServices, look: paneLook, notify: paneNotify, startup: paneStartup, perf: panePerf, about: paneAbout })[setTab](pane);
}

function chk(label, on, onChange) {
  return el('button', { class: `chk ${on ? 'on' : ''}`, text: label, onclick: () => onChange(!on) });
}
function row(label, control, hint) {
  return el('div', { class: 'row' }, el('span', { class: 'lbl', text: label }), control, hint ? el('span', { class: 'hint', text: hint }) : null);
}
function flagRow(key, label, hint, after) {
  return row(label, chk(cfg[key] ? 'zapnuto' : 'vypnuto', !!cfg[key], async (val) => {
    await save({ [key]: val });
    if (after) after(val);
    renderSettings(); renderSysinfo();
  }), hint);
}

async function saveServices(services, { rebuild = true } = {}) {
  await save({ services });
  if (rebuild) syncViews();
}

function paneServices(pane) {
  pane.append(el('h3', { text: 'služby' }),
    el('p', { class: 'note', text: 'Pořadí určuje klávesy F1–F4. Přejmenování nemění přihlášení. Vypnutá služba se nenačítá, ale zůstane přihlášená.' }));
  const tbl = el('table', { class: 'svc-table' },
    el('tr', {}, ['', 'zap', 'název', 'adresa', 'notif', 'zvuk', 'zoom', ''].map((h) => el('th', { text: h }))));
  const list = cfg.services;
  const enabledIdx = list.filter((s) => s.enabled !== false).map((s) => s.id);
  list.forEach((s, i) => {
    const upd = async (patch, opts) => {
      const services = cfg.services.map((x) => (x.id === s.id ? { ...x, ...patch } : x));
      await saveServices(services, opts);
      renderSettings();
    };
    const ei = enabledIdx.indexOf(s.id);
    const nameIn = el('input', { class: 'tin', value: s.name, spellcheck: 'false' });
    nameIn.addEventListener('change', () => upd({ name: nameIn.value.trim() || s.id }));
    const urlIn = el('input', { class: 'tin', value: s.url, spellcheck: 'false' });
    urlIn.addEventListener('change', async () => {
      const url = urlIn.value.trim();
      if (!/^https:\/\//.test(url)) { urlIn.value = s.url; return; }
      await upd({ url });
      const v = views.get(s.id);
      if (v && v.started) v.el.loadURL(url);
    });
    const z = Number(s.zoom) || 1;
    const setZoom = (nz) => upd({ zoom: Math.round(Math.min(2, Math.max(0.5, nz)) * 10) / 10 });
    let confirmRm = false;
    let confirmClr = false;
    const rm = el('button', { class: 'btn danger', text: 'odebrat', title: 'Odebrat službu (přihlášení zůstane uložené)' });
    rm.addEventListener('click', async () => {
      if (!confirmRm) { confirmRm = true; rm.textContent = 'opravdu?'; return; }
      await saveServices(cfg.services.filter((x) => x.id !== s.id));
      renderSettings();
    });
    const clr = el('button', { class: 'btn danger', text: 'odhlásit', title: 'Smazat cookies a data služby' });
    clr.addEventListener('click', async () => {
      if (!confirmClr) { confirmClr = true; clr.textContent = 'opravdu?'; return; }
      await window.tc.clearService(s.id);
      const v = views.get(s.id);
      if (v && v.started) v.el.reload();
      clr.textContent = 'odhlášeno';
    });
    const move = async (d) => {
      const arr = [...cfg.services];
      const j = i + d;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      await saveServices(arr);
      renderSettings();
    };
    tbl.append(el('tr', {},
      el('td', { class: 'k', text: ei >= 0 && ei < 4 ? `F${ei + 1}` : '' }),
      el('td', {}, chk('', s.enabled !== false, (val) => upd({ enabled: val }))),
      el('td', { style: 'width:16ch' }, nameIn),
      el('td', {}, urlIn),
      el('td', {}, chk('', s.notify !== false, (val) => upd({ notify: val }, { rebuild: false }))),
      el('td', {}, chk('', s.sound !== false, (val) => upd({ sound: val }))),
      el('td', { class: 'zoom' },
        el('button', { class: 'btn', text: '−', onclick: () => setZoom(z - 0.1) }),
        ` ${Math.round(z * 100)}% `,
        el('button', { class: 'btn', text: '+', onclick: () => setZoom(z + 0.1) })),
      el('td', { class: 'ops' },
        el('button', { class: 'btn', text: '↑', disabled: i === 0, onclick: () => move(-1) }), ' ',
        el('button', { class: 'btn', text: '↓', disabled: i === list.length - 1, onclick: () => move(1) }), ' ',
        clr, ' ', rm)));
  });
  pane.append(tbl);

  // přidání
  pane.append(el('h3', { style: 'margin-top:20px', text: 'přidat službu' }));
  const presets = el('div', { class: 'presets' });
  PRESETS.forEach((p) => presets.append(el('button', { class: 'btn', text: `+ ${p.name}`, onclick: () => addService(p.name, p.url) })));
  pane.append(presets);
  const n = el('input', { class: 'tin', placeholder: 'název', spellcheck: 'false' });
  const u = el('input', { class: 'tin', placeholder: 'https://…', spellcheck: 'false' });
  const msg = el('div', { class: 'note' });
  pane.append(el('div', { class: 'addrow' }, n, u, el('button', {
    class: 'btn', text: 'přidat',
    onclick: async () => { const err = await addService(n.value, u.value); msg.textContent = err || ''; },
  })), msg);
}

async function addService(name, url) {
  name = (name || '').trim();
  url = (url || '').trim();
  if (!name || !/^https:\/\//.test(url)) return 'zadej název a adresu začínající https://';
  let id = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9_-]/g, '') || 'svc';
  let k = 2;
  const base = id;
  while (cfg.services.some((s) => s.id === id)) id = `${base}${k++}`;
  await saveServices([...cfg.services, { id, name, url, enabled: true, notify: true, sound: true, zoom: 1 }]);
  if (!$('#settings').classList.contains('hidden')) renderSettings();
  activate(id);
  return null;
}

function paneLook(pane) {
  pane.append(el('h3', { text: 'vzhled' }));
  const themes = el('div', { class: 'radio' });
  THEMES.forEach((t) => themes.append(chk(t, cfg.theme === t, async () => {
    await save({ theme: t }); applyLook(); reskinAll(); renderSettings(); renderSysinfo();
  })));
  pane.append(row('motiv', themes));
  const fs = el('select', { class: 'sel' });
  [11, 12, 13, 14, 15, 16].forEach((n) => fs.append(el('option', { value: n, text: `${n} px`, selected: (cfg.fontSize || 13) === n })));
  fs.addEventListener('change', async () => { await save({ fontSize: Number(fs.value) }); applyLook(); });
  pane.append(row('velikost písma rámu', fs));

  pane.append(el('h3', { style: 'margin-top:18px', text: 'služby uvnitř' }));
  pane.append(
    flagRow('skin', 'terminálový reskin', 'přebarví WhatsApp, Messenger i Gmail do barev motivu', reskinAll),
    flagRow('mono', 'monospace písmo', 'písmo terminálu i v chatech', reskinAll),
    flagRow('square', 'hranaté rohy', 'bubliny a tlačítka bez zaoblení', reskinAll),
    flagRow('invertLight', 'převrátit světlé stránky', 'světlé weby (např. Gmail ve světlém motivu) převrátí do tmavé, fotky zůstanou', reskinAll),
    flagRow('tint', 'jednobarevný režim', 'všechno včetně fotek v jedné barvě motivu — hardcore terminál', () => applyLook()),
    flagRow('crt', 'CRT scanlines na rámu', null, () => applyLook()),
    flagRow('boot', 'úvodní animace', 'boot log při startu (zdržuje start)'),
  );
  pane.append(el('p', { class: 'note', style: 'margin-top:12px', text: 'Tip: nejlepší výsledek v Gmailu je s tmavým motivem (Gmail → ozubené kolo → Motiv → Tmavý). Kdyby se něco v reskinu rozbilo, vypni ho tady a pošli screenshot.' }));
}

function paneNotify(pane) {
  pane.append(el('h3', { text: 'notifikace' }),
    flagRow('dnd', 'nerušit', 'žádné notifikace ani blikání ikony (platí hned, u některých služeb po F5)', () => applyLook()));
  pane.append(el('h3', { style: 'margin-top:18px', text: 'podle služby' }));
  cfg.services.forEach((s) => {
    const upd = async (patch) => {
      await saveServices(cfg.services.map((x) => (x.id === s.id ? { ...x, ...patch } : x)), { rebuild: !('notify' in patch) });
      renderSettings(); renderLists();
    };
    pane.append(row(s.name, el('div', { class: 'checks' },
      chk('notifikace', s.notify !== false, (v) => upd({ notify: v })),
      chk('zvuk', s.sound !== false, (v) => upd({ sound: v })))));
  });
  pane.append(el('p', { class: 'note', style: 'margin-top:12px', text: 'Služba si o povolení notifikací řekne sama (WhatsApp: banner nahoře v seznamu chatů). Windows: Nastavení → Systém → Oznámení → termchat musí být zapnuté.' }));
}

function paneStartup(pane) {
  pane.append(el('h3', { text: 'spouštění' }),
    flagRow('autostart', 'spustit s Windows', 'termchat se spustí po přihlášení do Windows'),
    flagRow('startHidden', 'při autostartu schovat do lišty', 'okno se neukáže, jen ikona vedle hodin'),
    flagRow('tray', 'křížek = schovat do lišty', 'aplikace dál přijímá zprávy; ukončení přes ikonu v liště nebo F8 → q'));
}

function panePerf(pane) {
  pane.append(el('h3', { text: 'výkon' }),
    flagRow('lazy', 'postupné načítání', 'nejdřív aktivní služba, ostatní po ní (rychlejší start)'),
    flagRow('spellcheck', 'kontrola pravopisu', 'čeština + angličtina; poprvé stáhne slovníky (projeví se po restartu)'));
  pane.append(el('h3', { style: 'margin-top:18px', text: 'stav služeb' }));
  order.forEach((id) => {
    const v = views.get(id);
    const state = v.error ? `chyba: ${v.error}` : !v.started ? 'čeká na načtení' : v.ready ? 'načteno' : 'načítá se';
    pane.append(row(v.svc.name, el('span', { class: v.error ? 'dim' : '', text: state })));
  });
}

function paneAbout(pane) {
  pane.append(el('h3', { text: 'o aplikaci' }),
    row('verze', el('span', { text: cfg.version })),
    row('data', el('span', { text: '%APPDATA%\\termchat' })),
    row('zdrojáky', el('button', { class: 'btn', text: 'github.com/AnriFay/termchat', onclick: () => window.tc.openExternal('https://github.com/AnriFay/termchat') })),
    row('nové verze', el('button', { class: 'btn', text: 'Releases', onclick: () => window.tc.openExternal('https://github.com/AnriFay/termchat/releases') })));
}

// ---------- F8: příkazy ----------
const COMMANDS = [
  { c: 'reload', d: 'znovu načíst službu (F5)' },
  { c: 'home', d: 'vrátit službu na úvodní adresu' },
  { c: 'back', d: 'zpět v historii služby' },
  { c: 'setup', d: 'nastavení (F9)' },
  { c: 'help', d: 'nápověda (F10)' },
  { c: 'theme', a: THEMES, d: 'barevný motiv' },
  { c: 'skin', a: ['on', 'off'], d: 'terminálový reskin služeb' },
  { c: 'mono', a: ['on', 'off'], d: 'monospace písmo v chatech' },
  { c: 'tint', a: ['on', 'off'], d: 'jednobarevný režim' },
  { c: 'crt', a: ['on', 'off'], d: 'scanlines na rámu' },
  { c: 'dnd', a: ['on', 'off'], d: 'nerušit' },
  { c: 'add', d: 'add <název> <https://url>' },
  { c: 'open', d: 'otevřít stránku v prohlížeči' },
  { c: 'q', d: 'ukončit termchat' },
];

let palSel = 0;
let palItems = [];

function setupPalette() {
  const input = $('#pal-input');
  input.addEventListener('input', () => { palSel = 0; renderPalette(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { palSel = Math.min(palSel + 1, palItems.length - 1); renderPalette(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { palSel = Math.max(palSel - 1, 0); renderPalette(); e.preventDefault(); }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (palItems[palSel]) { input.value = palItems[palSel].fill; palSel = 0; renderPalette(); }
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const raw = input.value.trim();
      const exact = palItems.some((it) => it.fill.trim() === raw);
      run(raw && (exact || !palItems[palSel] || raw.includes(' ')) ? raw : palItems[palSel]?.fill.trim() || raw);
    }
  });
  $('#palette').addEventListener('mousedown', (e) => { if (e.target.id === 'palette') closeOverlays(); });
  $('#settings').addEventListener('mousedown', (e) => { if (e.target.id === 'settings') closeOverlays(); });
  $('#help').addEventListener('mousedown', (e) => { if (e.target.id === 'help') closeOverlays(); });
}

function togglePalette() {
  if (!$('#palette').classList.contains('hidden')) return closeOverlays();
  openOverlay('#palette', 'COMMAND');
  $('#pal-msg').textContent = '';
  const input = $('#pal-input');
  input.value = '';
  palSel = 0;
  renderPalette();
  input.focus();
}

function candidates() {
  const items = order.map((id, i) => ({ c: views.get(id).svc.name, d: `přepnout${i < 4 ? `  (F${i + 1})` : ''}`, fill: views.get(id).svc.name }));
  for (const cmd of COMMANDS) {
    if (cmd.a) cmd.a.forEach((a) => items.push({ c: `${cmd.c} ${a}`, d: cmd.d, fill: `${cmd.c} ${a}` }));
    else items.push({ c: cmd.c, d: cmd.d, fill: cmd.c + (cmd.c === 'add' ? ' ' : '') });
  }
  return items;
}

function renderPalette() {
  const q = $('#pal-input').value.trim().toLowerCase();
  $('#cmdline').textContent = ':' + $('#pal-input').value;
  palItems = candidates().filter((it) => !q || it.c.toLowerCase().includes(q)).slice(0, 12);
  const ul = $('#pal-list');
  ul.innerHTML = '';
  palItems.forEach((it, i) => {
    ul.append(el('li', { class: i === palSel ? 'sel' : '', onmousedown: (e) => { e.preventDefault(); run(it.fill.trim()); } },
      el('span', { class: 'c', text: it.c }), el('span', { class: 'd', text: it.d })));
  });
}

function flash(msg, err = false) {
  const m = $('#pal-msg');
  m.textContent = msg;
  m.classList.toggle('err', err);
  if ($('#palette').classList.contains('hidden')) {
    $('#cmdline').textContent = msg;
    setTimeout(() => { if ($('#cmdline').textContent === msg) $('#cmdline').textContent = ''; }, 4000);
  }
}

async function run(line) {
  if (!line) return closeOverlays();
  const [cmd, ...rest] = line.split(/\s+/);
  const arg = rest[0];
  const v = views.get(activeId);
  const byName = order.find((id) => views.get(id).svc.name.toLowerCase() === cmd.toLowerCase());
  if (byName && !rest.length) { closeOverlays(); return activate(byName); }
  if (/^\d+$/.test(cmd) && order[Number(cmd) - 1]) { closeOverlays(); return activate(order[Number(cmd) - 1]); }

  const flag = async (key, after) => {
    const val = arg === undefined ? !cfg[key] : arg === 'on';
    await save({ [key]: val });
    if (after) after();
    renderSysinfo();
    flash(`${cmd} → ${val ? 'on' : 'off'}`);
  };

  switch (cmd) {
    case 'reload': case 'r': v?.el.reload(); return closeOverlays();
    case 'home': v?.el.loadURL(v.svc.url); return closeOverlays();
    case 'back': if (v?.el.canGoBack()) v.el.goBack(); return closeOverlays();
    case 'open': if (v) window.tc.openExternal(v.el.getURL()); return closeOverlays();
    case 'setup': case 'settings': return toggleSettings();
    case 'help': return toggleHelp();
    case 'q': case 'quit': case 'exit': return window.tc.quit();
    case 'theme': {
      const next = THEMES.includes(arg) ? arg : THEMES[(THEMES.indexOf(cfg.theme) + 1) % THEMES.length];
      await save({ theme: next }); applyLook(); reskinAll(); renderSysinfo();
      return flash(`theme → ${next}`);
    }
    case 'skin': case 'mono': return flag(cmd, reskinAll);
    case 'tint': case 'crt': case 'dnd': return flag(cmd, applyLook);
    case 'add': {
      const err = await addService(rest[0], rest[1]);
      if (err) return flash(err, true);
      return closeOverlays();
    }
    default:
      return flash(`neznámý příkaz: ${cmd} — F10 = nápověda`, true);
  }
}

// ---------- drobnosti ----------
function tickClock() {
  const d = new Date();
  $('#clock').textContent = d.toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' }) +
    '  ' + d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
}

function updateNet() {
  const on = navigator.onLine;
  $('#net').textContent = on ? '● online' : '○ offline';
  $('#net').classList.toggle('off', !on);
  $('#st-net').textContent = on ? 'online' : 'offline';
  $('#st-net').className = on ? '' : 'bad';
}

function renderSysinfo() {
  const oo = (x) => (x ? 'on' : 'off');
  $('#sysinfo').textContent = `termchat v${cfg.version}\nskin:${oo(cfg.skin)} mono:${oo(cfg.mono)} crt:${oo(cfg.crt)}\nF9 setup · F10 help`;
  $('#st-theme').textContent = cfg.theme;
}

function boot() {
  const b = $('#boot');
  b.classList.remove('gone');
  const log = $('#boot-log');
  const lines = [
    `termchat ${cfg.version} — tty1`, '',
    ...order.map((id) => `[<span class="ok"> OK </span>] mounting session <b>${esc(views.get(id).svc.name)}</b> → ${hostOf(views.get(id).svc.url)}`),
    `[<span class="ok"> OK </span>] reached target <b>inbox.target</b>`,
  ];
  let i = 0;
  const end = () => b.classList.add('gone');
  const t = setInterval(() => {
    log.innerHTML += (lines[i] ?? '') + '\n';
    if (++i >= lines.length) { clearInterval(t); setTimeout(end, 250); }
  }, 45);
  window.addEventListener('keydown', end, { once: true });
  b.addEventListener('click', end);
}

const hostOf = (u) => { try { return new URL(u).host; } catch { return u; } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
