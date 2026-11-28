/* Gemeinsame Helfer für Handy, Bühne und Desk (ohne Abhängigkeiten). */
(function (root) {
  "use strict";

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? "" : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
  }

  var SVGNS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs) {
    var el = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    for (var i = 2; i < arguments.length; i++) if (arguments[i]) el.appendChild(arguments[i]);
    return el;
  }

  /* Gelbe HSPF-Marke als SVG (ohne Inline-Styles, CSP-tauglich) */
  function wing(cls) {
    var s = svgEl("svg", { viewBox: "0 0 12191695 6858000", "aria-hidden": "true", "class": cls || "wing", preserveAspectRatio: "none" });
    s.appendChild(svgEl("path", {
      d: "M0 2213077 L4287819 4080510 L12191695 1394917 L12191695 6858000 L7471071 6858000 L4175656 6235294 L1592235 6858000 L0 6858000 Z",
      fill: "#FDC300"
    }));
    return s;
  }

  /* Kleine Linien-Icons (24er-Raster, Strichstärke 2) */
  var ICONS = {
    check: "M20 6 9 17l-5-5",
    lock: "M7 11V7a5 5 0 0 1 10 0v4 M5 11h14v10H5z",
    play: "M7 4l13 8-13 8z",
    clock: "M12 7v5l3 2 M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
    route: "M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M8 17h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6",
    bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
    search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4",
    sliders: "M4 6h10 M18 6h2 M4 12h4 M12 12h8 M4 18h12 M20 18h0 M14 4v4 M8 10v4 M16 16v4",
    arrowUp: "M12 19V5 M5 12l7-7 7 7",
    users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8",
    list: "M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01",
    radio: "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M16.2 7.8a6 6 0 0 1 0 8.4 M7.8 16.2a6 6 0 0 1 0-8.4 M19.1 4.9a10 10 0 0 1 0 14.2 M4.9 19.1a10 10 0 0 1 0-14.2",
    receipt: "M5 3v18l2-1 2 1 2-1 2 1 2-1 2 1 2-1V3l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z M9 8h6 M9 12h6 M9 16h4",
    stamp: "M9 4h6l-1 7h-4z M5 15h14v3H5z M4 21h16",
    film: "M4 5h16v14H4z M8 5v14 M16 5v14 M4 9h4 M4 15h4 M16 9h4 M16 15h4",
    x: "M18 6 6 18 M6 6l12 12",
    replay: "M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5"
  };
  function icon(name, cls) {
    var s = svgEl("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", "class": "ic " + (cls || ""), fill: "none",
      stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" });
    (ICONS[name] || "").split(" M").forEach(function (d, i) { s.appendChild(svgEl("path", { d: (i ? "M" : "") + d })); });
    return s;
  }

  function qrSvg(text, cls) {
    var wrap = h("div", { "class": cls || "qr", role: "img", "aria-label": "QR-Code: " + text });
    var q = root.QR.encode(text, "M");
    var border = 4, dim = q.size + border * 2;
    var s = svgEl("svg", { viewBox: "0 0 " + dim + " " + dim, "shape-rendering": "crispEdges" });
    s.appendChild(svgEl("rect", { width: dim, height: dim, fill: "#FFFFFF" }));
    var d = [];
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++)
      if (q.modules[y][x]) d.push("M" + (x + border) + "," + (y + border) + "h1v1h-1z");
    s.appendChild(svgEl("path", { d: d.join(""), fill: "#000000" }));
    wrap.appendChild(s);
    return wrap;
  }

  /* Strichcode-Optik aus einer Zeichenkette (nur Dekoration, kein lesbarer Code) */
  function barcode(seed, cls) {
    var s = svgEl("svg", { viewBox: "0 0 200 40", preserveAspectRatio: "none", "class": cls || "barcode", "aria-hidden": "true" });
    var x = 2, hsh = 2166136261;
    for (var i = 0; i < seed.length; i++) { hsh ^= seed.charCodeAt(i); hsh = Math.imul(hsh, 16777619) >>> 0; }
    while (x < 198) {
      hsh = Math.imul(hsh ^ (hsh >>> 13), 1274126177) >>> 0;
      var w = 1 + (hsh % 4), gap = 1 + ((hsh >>> 8) % 3);
      if (x + w > 198) break;
      s.appendChild(svgEl("rect", { x: x, y: 0, width: w, height: 40, fill: "currentColor" }));
      x += w + gap;
    }
    return s;
  }

  /* Sicherheitsdruck (Guilloche) für den Ausweis: feine Wellenlinien, nur Dekoration */
  function guilloche(cls) {
    var s = svgEl("svg", { viewBox: "0 0 400 260", preserveAspectRatio: "none", "class": cls || "badge-guilloche", "aria-hidden": "true" });
    for (var i = 0; i < 22; i++) {
      var y0 = 8 + i * 11.5, amp = 7 + (i % 5) * 1.6, f = 0.021 + (i % 3) * 0.004, ph = i * 0.55, d = [];
      for (var x = 0; x <= 400; x += 8) d.push((x ? "L" : "M") + x + " " + (y0 + amp * Math.sin(x * f + ph) + 3 * Math.sin(x * 0.07 + i)).toFixed(1));
      s.appendChild(svgEl("path", { d: d.join(" ") }));
    }
    return s;
  }

  function fetchJson(url, opts, timeoutMs) {
    opts = opts || {};
    var ctrl = new AbortController();
    var t = setTimeout(function () { ctrl.abort(); }, timeoutMs || 10000);
    opts.signal = ctrl.signal;
    opts.cache = "no-store";
    return fetch(url, opts).then(function (r) {
      clearTimeout(t);
      return r.json().catch(function () { return {}; }).then(function (body) { return { status: r.status, body: body }; });
    }, function (e) { clearTimeout(t); throw e; });
  }

  function store(kind) {
    try {
      var s = kind === "session" ? window.sessionStorage : window.localStorage;
      var k = "__t";
      s.setItem(k, "1"); s.removeItem(k);
      return s;
    } catch (e) {
      var mem = {};
      return { getItem: function (k) { return mem[k] || null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; } };
    }
  }

  function randomToken() {
    var a = new Uint8Array(18);
    (window.crypto || window.msCrypto).getRandomValues(a);
    var s = "";
    for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function pct(n, total) { return total > 0 ? Math.round((n / total) * 100) : 0; }

  /* Serveruhr: Versatz aus mehreren kurzen Messungen (kleinste Laufzeit gewinnt) */
  var clock = {
    offset: 0, rtt: Infinity, synced: false,
    now: function () { return Date.now() + clock.offset; },
    sample: function () {
      var t0 = Date.now();
      return fetchJson("/api/time", {}, 4000).then(function (r) {
        var t1 = Date.now(), rtt = t1 - t0;
        if (r.status === 200 && typeof r.body.now === "number" && rtt <= clock.rtt) {
          clock.rtt = rtt;
          clock.offset = r.body.now - (t0 + t1) / 2;
          clock.synced = true;
        }
      }, function () {});
    },
    sync: function (n) {
      clock.rtt = Infinity;
      var p = Promise.resolve();
      for (var i = 0; i < (n || 5); i++) p = p.then(clock.sample).then(function () { return new Promise(function (r) { setTimeout(r, 120); }); });
      return p;
    },
    /* grobe Korrektur aus einer normalen Antwort (nur falls noch nie gemessen) */
    hint: function (serverNow) { if (!clock.synced && typeof serverNow === "number") clock.offset = serverNow - Date.now(); }
  };

  function two(n) { return (n < 10 ? "0" : "") + n; }
  function fmtTime(ms, withSec) {
    if (!ms) return "–";
    var d = new Date(ms);
    return two(d.getHours()) + ":" + two(d.getMinutes()) + (withSec === false ? "" : ":" + two(d.getSeconds()));
  }
  function fmtDur(ms) {
    if (ms === null || ms === undefined) return "–";
    var s = Math.round(ms / 1000);
    if (s < 60) return s + " s";
    var m = Math.floor(s / 60); s = s % 60;
    if (m < 60) return m + " min" + (s ? " " + two(s) + " s" : "");
    return Math.floor(m / 60) + " h " + two(m % 60) + " min";
  }

  /* Zahl hochzählen (für Ergebnisse) */
  function countUp(el, to, ms, suffix) {
    var t0 = performance.now();
    suffix = suffix || "";
    function step(t) {
      var p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(to * e) + suffix;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  root.PM = {
    h: h, svgEl: svgEl, wing: wing, icon: icon, qrSvg: qrSvg, barcode: barcode, guilloche: guilloche, fetchJson: fetchJson, store: store,
    randomToken: randomToken, pct: pct, clock: clock, fmtTime: fmtTime, fmtDur: fmtDur, countUp: countUp, two: two
  };
})(window);
