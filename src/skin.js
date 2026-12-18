// Terminálový reskin služeb.
// Funkce tcSkin se převede na text a spustí uvnitř stránky služby (webview).
// Nepoužívá selektory konkrétních webů: najde CSS proměnné s barvami
// (WhatsApp, Facebook i Gmail staví vzhled na proměnných) a přemapuje je
// do palety motivu podle jasu a sytosti. Světlé weby (Gmail) se při tom převrátí do tmavé.
/* eslint-disable no-var */
function tcSkin(P, opts) {
  var ID = '__tc_skin', ID2 = '__tc_skin_base';
  var root = document.documentElement;
  if (!root) return 'no-dom';

  function drop() {
    var a = document.getElementById(ID); if (a) a.remove();
    var b = document.getElementById(ID2); if (b) b.remove();
  }

  if (!opts || !opts.on) {
    drop();
    if (window.__tcObs) { window.__tcObs.disconnect(); window.__tcObs = null; }
    clearTimeout(window.__tcT);
    return 'off';
  }

  // ---------- barvy ----------
  var probe = document.getElementById('__tc_probe');
  if (!probe) {
    probe = document.createElement('i');
    probe.id = '__tc_probe';
    probe.style.display = 'none';
    root.appendChild(probe);
  }

  function parse(v) {
    if (!v) return null;
    v = String(v).trim();
    if (!v || v.indexOf('var(') >= 0 || v.length > 80) return null;
    // "37, 211, 102" — trojice RGB (WhatsApp je používá jako rgba(var(--x), .5))
    var t = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/.exec(v);
    if (t) return { r: +t[1], g: +t[2], b: +t[3], a: 1, triplet: true };
    if (!/^(#|rgb|hsl|hwb|lab|lch|oklab|oklch|color\(|[a-z]+$)/i.test(v)) return null;
    if (/^(inherit|initial|unset|none|auto|transparent|currentcolor|normal|bold|italic|[a-z]+-[a-z-]+)$/i.test(v)) return null;
    probe.style.color = '';
    probe.style.color = v;
    if (!probe.style.color) return null;
    var m = getComputedStyle(probe).color.match(/[\d.]+/g);
    if (!m || m.length < 3) return null;
    return { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] };
  }

  function hex2(h) { h = h.replace('#', ''); return { r: parseInt(h.substr(0, 2), 16), g: parseInt(h.substr(2, 2), 16), b: parseInt(h.substr(4, 2), 16) }; }
  function hsl(c) {
    var r = c.r / 255, g = c.g / 255, b = c.b / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0;
    if (mx !== mn) {
      var d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return { h: h, s: s, l: l };
  }
  function mix(a, b, t) { return { r: Math.round(a.r + (b.r - a.r) * t), g: Math.round(a.g + (b.g - a.g) * t), b: Math.round(a.b + (b.b - a.b) * t) }; }

  var C = {};
  Object.keys(P).forEach(function (k) { C[k] = hex2(P[k]); });

  function lum(c) { return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255; }

  // Je stránka světlá? Podle pozadí body/html (průhledné = bílé).
  function pageIsLight() {
    var els = [document.body, root];
    for (var i = 0; i < els.length; i++) {
      if (!els[i]) continue;
      var c = parse(getComputedStyle(els[i]).backgroundColor);
      if (c && c.a > 0.5) return lum(c) > 0.5;
    }
    return !window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  var RX_BG = /(background|^--bg|-bg-|-bg$|surface|fill|panel|container|bubble|wash|card|overlay|backdrop|base|canvas|chip|hover|pressed|highlight|scrim|elevation|layer|nav|header|sidebar|toolbar|input|field|popup|menu|modal|tooltip)/i;
  var RX_LINE = /(border|divider|separator|stroke|outline|rule|line)/i;
  var RX_SHADOW = /shadow/i;

  function mapColor(name, c, light) {
    var x = hsl(c);
    var L = light ? 1 - x.l : x.l;
    var vivid = x.s > 0.32 && x.l > 0.14 && x.l < 0.86;
    var out;
    if (RX_SHADOW.test(name)) return { r: 0, g: 0, b: 0, a: c.a };
    if (vivid) {
      var base = (x.h < 18 || x.h > 340) ? C.alert : (x.h >= 38 && x.h <= 68) ? C.accent2 : C.accent;
      if (RX_LINE.test(name)) out = mix(C.bg3, base, 0.55);
      else if (RX_BG.test(name)) out = mix(C.bg, base, 0.22);
      else out = base;
    } else if (RX_LINE.test(name)) {
      out = L < 0.5 ? C.bg3 : C.dim;
    } else if (RX_BG.test(name)) {
      out = L < 0.08 ? C.bg : L < 0.16 ? C.bg2 : L < 0.3 ? C.bg3 : L < 0.6 ? C.dim : C.fg;
    } else {
      out = L < 0.12 ? C.bg : L < 0.26 ? C.bg3 : L < 0.45 ? C.dim : L < 0.68 ? mix(C.dim, C.fg, 0.55) : C.fg;
    }
    out.a = c.a;
    return out;
  }

  function fmt(c, triplet) {
    if (triplet) return c.r + ', ' + c.g + ', ' + c.b;
    return c.a >= 1 ? 'rgb(' + c.r + ',' + c.g + ',' + c.b + ')' : 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + (+c.a.toFixed(3)) + ')';
  }

  // ---------- sběr proměnných ----------
  function collect() {
    var names = {};
    var holders = [root, document.body];
    try {
      var extra = document.querySelectorAll('[class*="dark" i],[class*="light" i],[class*="theme" i],[data-theme],[data-color-mode]');
      for (var i = 0; i < extra.length && i < 40; i++) holders.push(extra[i]);
    } catch (e) {}
    holders.forEach(function (el) {
      if (!el) return;
      var cs = getComputedStyle(el);
      for (var i = 0; i < cs.length; i++) {
        var n = cs[i];
        if (n.charCodeAt(0) === 45 && n.charCodeAt(1) === 45 && !(n in names)) names[n] = cs.getPropertyValue(n);
      }
    });
    // Proměnné ze stylů stejného původu (kdyby je getComputedStyle nevypsal)
    for (var s = 0; s < document.styleSheets.length; s++) {
      var rules;
      try { rules = document.styleSheets[s].cssRules; } catch (e) { continue; }
      if (!rules) continue;
      for (var r = 0; r < rules.length && r < 4000; r++) {
        var st = rules[r].style;
        if (!st) continue;
        for (var k = 0; k < st.length; k++) {
          var nm = st[k];
          if (nm.charCodeAt(0) === 45 && nm.charCodeAt(1) === 45 && !(nm in names)) names[nm] = st.getPropertyValue(nm);
        }
      }
    }
    return names;
  }

  function apply() {
    drop(); // číst původní hodnoty, ne naše přebarvené
    var light = pageIsLight();
    var vars = collect();
    var decl = [];
    // Světlá stránka s barvami napevno (typicky Gmail ve světlém motivu):
    // převrátit celou stránku, fotky/videa převrátit zpět.
    var invert = light && opts.invertLight !== false;
    if (!invert) Object.keys(vars).forEach(function (n) {
      if (n.indexOf('--tc-') === 0) return;
      var c = parse(vars[n]);
      if (!c) return;
      decl.push(n + ':' + fmt(mapColor(n, c, light), c.triplet) + ' !important');
    });

    var mono = "'Cascadia Mono','Cascadia Code','JetBrains Mono',Consolas,monospace,'Segoe UI Emoji'";
    var bg = 'rgb(' + C.bg.r + ',' + C.bg.g + ',' + C.bg.b + ')';
    var base = [
      'html,body{background-color:' + bg + ' !important;color-scheme:dark !important}',
      '::selection{background:' + P.accent + ' !important;color:' + P.bg + ' !important}',
      '*{scrollbar-color:' + P.bg3 + ' transparent !important;scrollbar-width:thin !important}',
      'input,textarea,[contenteditable="true"]{caret-color:' + P.accent + ' !important}',
      ':focus-visible{outline-color:' + P.accent + ' !important}',
    ];
    if (invert) {
      base[0] = 'html{background-color:#fff !important;filter:invert(1) hue-rotate(180deg) !important}';
      base.push('img,video,picture,canvas,iframe,embed,object,[style*="background-image"]{filter:invert(1) hue-rotate(180deg) !important}');
      base.splice(1, 1); // ::selection by se převrátilo
    }
    if (opts.mono) {
      base.push(
        'body,input,textarea,button,select,[contenteditable="true"],p,a,li,td,th,label,h1,h2,h3,h4,h5,h6,' +
        'span:not([data-icon]):not([class*="icon" i]):not([class*="material" i]):not([class*="symbol" i]),' +
        'div:not([data-icon]):not([class*="icon" i]):not([class*="material" i]):not([class*="symbol" i])' +
        '{font-family:' + mono + ' !important;letter-spacing:0 !important}'
      );
    }
    if (opts.square) {
      base.push('*:not(img):not(video):not(canvas):not(svg):not(circle):not([role="progressbar"]):not([role="img"]){border-radius:2px !important}');
    }

    var sel = 'html,body,[class*="dark" i],[class*="light" i],[class*="theme" i],[data-theme],[data-color-mode]';
    var a = document.createElement('style');
    a.id = ID;
    a.textContent = decl.length ? sel + '{' + decl.join(';') + '}' : '';
    var b = document.createElement('style');
    b.id = ID2;
    b.textContent = base.join('\n');
    (document.head || root).appendChild(a);
    (document.head || root).appendChild(b);
    window.__tcRuns = (window.__tcRuns || 0) + 1;
    return { vars: decl.length, light: light, invert: invert };
  }

  var res = apply();

  // Weby si dotahují styly postupně → při nových stylech přepočítat (s brzdou).
  if (window.__tcObs) window.__tcObs.disconnect();
  var count = 0;
  window.__tcObs = new MutationObserver(function (muts) {
    var relevant = muts.some(function (m) {
      for (var i = 0; i < m.addedNodes.length; i++) {
        var n = m.addedNodes[i];
        if (n.id === ID || n.id === ID2 || n.id === '__tc_probe') continue;
        if (n.tagName === 'STYLE' || n.tagName === 'LINK') return true;
      }
      return m.type === 'attributes';
    });
    if (!relevant || count > 40) return;
    clearTimeout(window.__tcT);
    window.__tcT = setTimeout(function () { count++; apply(); }, 600);
  });
  window.__tcObs.observe(document.head || root, { childList: true });
  if (document.body) window.__tcObs.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-theme'] });
  window.__tcObs.observe(root, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-color-mode'] });
  return res;
}
