/* Effekte ohne Abhängigkeiten: Konfetti, Controlling-Emojis, fliegende Token, Vollbild-Einblendung, Zählwerk, „+1“,
   Neigen des Ausweises und ein ruhiger Prozessfluss im Hintergrund der Bühne. Alles rein dekorativ: Fällt ein Effekt aus, läuft die Seite normal weiter.
   Bei „Bewegung reduzieren“ (Systemeinstellung) bleiben die Effekte aus. */
(function (root) {
  "use strict";
  var reduced = false;
  try { reduced = !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { /* egal */ }

  // ------------------------------------------------------------ Teilchen-Ebene (Konfetti und Token)
  var cv = null, cx = null, parts = [], toks = [], raf = 0, last = 0, dpr = 1, W = 0, H = 0;
  var COLORS = ["#FDC300", "#FDC300", "#FFD84D", "#E5AC00", "#16160F", "#FFEFAA", "#CFC9B6"];
  function layer() {
    if (cv) return !!cx;
    try {
      cv = document.createElement("canvas");
      cv.className = "fx-confetti";
      cv.setAttribute("aria-hidden", "true");
      document.body.appendChild(cv);
      cx = cv.getContext("2d");
      size();
      root.addEventListener("resize", size);
    } catch (e) { cx = null; }
    return !!cx;
  }
  function size() {
    if (!cv) return;
    dpr = Math.min(2, root.devicePixelRatio || 1);
    W = document.documentElement.clientWidth || root.innerWidth; H = root.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + "px"; cv.style.height = H + "px";
  }
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function pick(list) { return list[(Math.random() * list.length) | 0]; }

  // Emojis als kleine Bilder (einmal gezeichnet, danach nur noch kopiert – schont auch alte Handys)
  var sprites = {};
  var EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';
  function sprite(ch) {
    if (Object.prototype.hasOwnProperty.call(sprites, ch)) return sprites[ch];
    var c = null;
    try {
      var px = 96;
      c = document.createElement("canvas"); c.width = px; c.height = px;
      var g = c.getContext("2d");
      g.textAlign = "center"; g.textBaseline = "middle";
      g.font = Math.round(px * 0.74) + "px " + EMOJI_FONT;
      g.fillText(ch, px / 2, px / 2 + px * 0.05);
    } catch (e) { c = null; }
    sprites[ch] = c;
    return c;
  }
  function piece(x, y, vx, vy, s, o) {
    var em = o.emoji ? sprite(pick(o.emoji)) : null;
    return { x: x, y: y, vx: vx, vy: vy, w: (5 + Math.random() * 6) * s, h: (8 + Math.random() * 9) * s,
      r: em ? (Math.random() - 0.5) * 0.6 : Math.random() * 6.28, vr: (Math.random() - 0.5) * (em ? 0.05 : 0.35),
      f: Math.random() * 6.28, vf: 0.08 + Math.random() * 0.22,
      c: pick(o.colors || COLORS), round: Math.random() < 0.22, life: 0, max: (o.life || 2.8) * (0.75 + Math.random() * 0.5),
      g: (o.gravity || 0.3) * s, delay: o.stagger ? Math.random() * o.stagger : 0, drift: !!o.drift,
      em: em, size: (o.size || 30) * (0.8 + Math.random() * 0.5) * s };
  }

  /* Konfetti-Stoß an einer Stelle (Bildschirmkoordinaten) */
  function confetti(o) {
    o = o || {};
    if (reduced || !layer()) return;
    var n = o.count || 40, s = o.scale || 1;
    for (var i = 0; i < n; i++) {
      var ang = (o.angle === undefined ? -Math.PI / 2 : o.angle) + (Math.random() - 0.5) * (o.spread === undefined ? 1.6 : o.spread);
      var v = (o.power || 10) * (0.45 + Math.random() * 0.8) * s;
      parts.push(piece(o.x + (Math.random() - 0.5) * (o.jitter || 0) * s, o.y, Math.cos(ang) * v, Math.sin(ang) * v, s, o));
    }
    kick();
  }
  /* Kleiner Stoß aus der Mitte eines Elements */
  function burst(el, o) {
    o = o || {};
    if (!el || !el.getBoundingClientRect) return;
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;
    confetti({ x: r.left + r.width * (o.fx === undefined ? 0.5 : o.fx), y: r.top + r.height * (o.fy === undefined ? 0.5 : o.fy),
      count: o.count || 22, spread: o.spread === undefined ? 6.28 : o.spread, power: o.power || 7, scale: o.scale, life: o.life || 1.7,
      angle: o.angle, gravity: o.gravity, colors: o.colors });
  }
  /* Konfetti-Regen über den ganzen Bildschirm (o.emoji: jedes vierte Teil ist ein Emoji) */
  function rain(o) {
    o = o || {};
    if (reduced || !layer()) return;
    var n = o.count || 90, s = o.scale || 1;
    var opt = { life: o.life || 4.6, gravity: 0.05, stagger: o.stagger || 1.0, drift: true, colors: o.colors };
    var optE = { life: o.life || 4.6, gravity: 0.05, stagger: o.stagger || 1.0, drift: true, emoji: o.emoji, size: o.size || 30 };
    for (var i = 0; i < n; i++) {
      parts.push(piece(Math.random() * W, -20 - Math.random() * 120, (Math.random() - 0.5) * 2.4 * s, (1.5 + Math.random() * 2.5) * s, s,
        o.emoji && i % 4 === 0 ? optE : opt));
    }
    kick();
  }
  /* Controlling-Emojis steigen aus einem Element auf (z. B. nach dem Antippen einer Antwort) */
  var CONTROLLING = ["💶", "📊", "🧾", "🧮", "📈", "💰", "🗂️"];
  function emojis(el, o) {
    o = o || {};
    if (reduced || !el || !el.getBoundingClientRect || !layer()) return;
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;
    var set = o.set || CONTROLLING, n = o.count || 12;
    var x0 = r.left + r.width * (o.fx === undefined ? 0.5 : o.fx), y0 = r.top + r.height * (o.fy === undefined ? 0.5 : o.fy);
    var opt = { life: o.life || 1.9, gravity: o.gravity === undefined ? 0.2 : o.gravity, emoji: set, size: o.size || 30 };
    for (var i = 0; i < n; i++) {
      var ang = -Math.PI / 2 + (Math.random() - 0.5) * (o.spread || 2.0);
      var v = (o.power || 9) * (0.55 + Math.random() * 0.7);
      parts.push(piece(x0 + (Math.random() - 0.5) * r.width * (o.wide === undefined ? 0.6 : o.wide), y0, Math.cos(ang) * v, Math.sin(ang) * v, 1, opt));
    }
    kick();
  }

  /* Token fliegt auf einer Kurve von a nach b (Bildschirmkoordinaten); done() bei Ankunft */
  function fly(a, b, o) {
    o = o || {};
    if (reduced || !layer()) { if (o.done) setTimeout(o.done, (o.delay || 0) * 1000); return; }
    var dx = b.x - a.x, dy = b.y - a.y, bend = o.bend === undefined ? 0.22 : o.bend;
    toks.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, cx: (a.x + b.x) / 2 - dy * bend, cy: (a.y + b.y) / 2 + dx * bend,
      t: -(o.delay || 0), dur: o.dur || 0.9, r: o.r || 7, done: o.done, trail: [], em: o.emoji ? sprite(o.emoji) : null });
    kick();
  }
  function center(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000), k = dt * 60;
    last = now;
    if (W !== (document.documentElement.clientWidth || root.innerWidth) || H !== root.innerHeight) size();
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.clearRect(0, 0, cv.width, cv.height);
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life += dt;
      var drag = Math.pow(p.drift ? 0.99 : 0.982, k);
      p.vx *= drag; p.vy = p.vy * drag + p.g * k;
      p.x += (p.vx + (p.drift ? Math.sin(p.f) * 0.8 : 0)) * k; p.y += p.vy * k;
      p.r += p.vr * k; p.f += p.vf * k;
      if (p.life > p.max || p.y > H + 60) { parts.splice(i, 1); continue; }
      cx.globalAlpha = Math.max(0, Math.min(1, (p.max - p.life) / 0.6));
      cx.setTransform(dpr, 0, 0, dpr, p.x * dpr, p.y * dpr);
      cx.rotate(p.r);
      if (p.em) {
        var grow = Math.min(1, p.life / 0.18);
        var sz = p.size * (0.5 + 0.5 * grow);
        cx.drawImage(p.em, -sz / 2, -sz / 2, sz, sz);
        continue;
      }
      cx.scale(1, Math.cos(p.f));
      cx.fillStyle = p.c;
      if (p.round) { cx.beginPath(); cx.arc(0, 0, p.w * 0.5, 0, 6.2832); cx.fill(); }
      else cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    }
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (var j = toks.length - 1; j >= 0; j--) {
      var q = toks[j];
      q.t += dt;
      if (q.t < 0) continue;
      var u = Math.min(1, q.t / q.dur), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, m1 = 1 - e;
      var x = m1 * m1 * q.ax + 2 * m1 * e * q.cx + e * e * q.bx, y = m1 * m1 * q.ay + 2 * m1 * e * q.cy + e * e * q.by;
      q.trail.push(x, y);
      if (q.trail.length > 18) q.trail.splice(0, 2);
      for (var m = 0; m < q.trail.length - 2; m += 2) {
        var fa = (m + 2) / q.trail.length;
        cx.globalAlpha = 0.28 * fa;
        cx.fillStyle = "#FDC300";
        cx.beginPath(); cx.arc(q.trail[m], q.trail[m + 1], q.r * (0.3 + 0.6 * fa), 0, 6.2832); cx.fill();
      }
      cx.globalAlpha = 0.25;
      cx.fillStyle = "#FDC300";
      cx.beginPath(); cx.arc(x, y, q.r * 2.1, 0, 6.2832); cx.fill();
      cx.globalAlpha = 1;
      if (q.em) {
        var es = q.r * 4.2;
        cx.drawImage(q.em, x - es / 2, y - es / 2, es, es);
      } else {
        cx.beginPath(); cx.arc(x, y, q.r, 0, 6.2832); cx.fill();
        cx.lineWidth = Math.max(1.2, q.r * 0.28); cx.strokeStyle = "#B98A00"; cx.stroke();
      }
      if (u >= 1) {
        toks.splice(j, 1);
        if (q.done) { try { q.done(); } catch (er) { /* egal */ } }
      }
    }
    cx.globalAlpha = 1;
    if (parts.length || toks.length) raf = requestAnimationFrame(frame);
    else { raf = 0; cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cv.width, cv.height); }
  }

  // ------------------------------------------------------------ Vollbild-Einblendung (Rundenstart)
  var WING = "M0 2213077 L4287819 4080510 L12191695 1394917 L12191695 6858000 L7471071 6858000 L4175656 6235294 L1592235 6858000 L0 6858000 Z";
  function takeover(o) {
    o = o || {};
    if (reduced) { if (o.done) setTimeout(o.done, 0); return null; }
    var host = o.host || document.body;
    var wrap = document.createElement("div");
    wrap.className = "fx-takeover" + (o.big ? " big" : "");
    wrap.setAttribute("aria-hidden", "true");
    var circle = document.createElement("div"); circle.className = "fx-to-circle"; wrap.appendChild(circle);
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 12191695 6858000"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("class", "fx-to-wing");
    var path = document.createElementNS(NS, "path"); path.setAttribute("d", WING); svg.appendChild(path); wrap.appendChild(svg);
    var inn = document.createElement("div"); inn.className = "fx-to-in";
    [["fx-to-emoji", o.emoji], ["fx-to-k", o.kicker], ["fx-to-big", o.bigText], ["fx-to-t", o.title], ["fx-to-sub", o.sub]].forEach(function (x) {
      if (!x[1]) return;
      var d = document.createElement("div"); d.className = x[0]; d.textContent = x[1]; inn.appendChild(d);
    });
    var bar = document.createElement("div"); bar.className = "fx-to-bar"; inn.appendChild(bar);
    wrap.appendChild(inn);
    host.appendChild(wrap);
    // lange genug stehen lassen, dass man es lesen kann (Handy 2,6 s, Bühne 3,1 s)
    setTimeout(function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); if (o.done) o.done(); }, o.big ? 3100 : 2600);
    return wrap;
  }

  // ------------------------------------------------------------ Zählwerk mit rollenden Ziffern
  function odometer(el, value) {
    if (!el) return;
    var s = String(value);
    el.setAttribute("aria-label", s);
    if (reduced) { el.textContent = s; return; }
    if (!el.classList.contains("odo") || el.getAttribute("data-len") !== String(s.length)) {
      var old = el.getAttribute("data-v") || "";
      el.classList.add("odo");
      el.textContent = "";
      el.setAttribute("data-len", String(s.length));
      var fresh = [];
      for (var i = 0; i < s.length; i++) {
        var d = document.createElement("span"); d.className = "odo-d"; d.setAttribute("aria-hidden", "true");
        var strip = document.createElement("span"); strip.className = "odo-s";
        for (var k = 0; k <= 9; k++) { var sp = document.createElement("span"); sp.textContent = String(k); strip.appendChild(sp); }
        d.appendChild(strip); el.appendChild(d);
        var oi = old.length - (s.length - i);
        strip.style.transition = "none";
        strip.style.transform = "translateY(" + (-(oi >= 0 ? parseInt(old.charAt(oi), 10) || 0 : 0)) + "em)";
        fresh.push(strip);
      }
      void el.offsetHeight;
      fresh.forEach(function (x) { x.style.transition = ""; });
    }
    var strips = el.querySelectorAll(".odo-s");
    for (var j = 0; j < s.length; j++) strips[j].style.transform = "translateY(" + (-parseInt(s.charAt(j), 10)) + "em)";
    el.setAttribute("data-v", s);
  }

  /* kleine Schrift steigt auf (z. B. „+1“), el braucht position: relative */
  function floatText(el, text, o) {
    if (reduced || !el) return;
    o = o || {};
    var f = document.createElement("span");
    f.className = "fx-float" + (o.cls ? " " + o.cls : "");
    f.textContent = text;
    if (o.left !== undefined) f.style.left = o.left;
    if (o.top !== undefined) f.style.top = o.top;
    el.appendChild(f);
    setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 1200);
  }
  /* kurzer Puls */
  function bump(el) {
    if (reduced || !el) return;
    el.classList.remove("bump");
    void el.offsetWidth;
    el.classList.add("bump");
  }

  // ------------------------------------------------------------ Neigen (Ausweis): Finger, Maus, Lagesensor (ohne Rückfrage)
  var tiltTarget = null, pend = [0, 0], tiltRaf = 0, base = null, orient = false;
  function setTilt(x, y) {
    pend = [x, y];
    if (tiltRaf) return;
    tiltRaf = requestAnimationFrame(function () {
      tiltRaf = 0;
      var t = tiltTarget;
      if (!t || !t.isConnected) return;
      t.style.setProperty("--rx", (-pend[1] * 7).toFixed(2) + "deg");
      t.style.setProperty("--ry", (pend[0] * 9).toFixed(2) + "deg");
      t.style.setProperty("--mx", (50 + pend[0] * 45).toFixed(1) + "%");
      t.style.setProperty("--my", (50 + pend[1] * 45).toFixed(1) + "%");
    });
  }
  function tilt(el) {
    if (reduced || !el) return;
    tiltTarget = el;
    function at(px, py) {
      var r = el.getBoundingClientRect();
      if (!r.width) return;
      setTilt(Math.max(-1, Math.min(1, ((px - r.left) / r.width) * 2 - 1)), Math.max(-1, Math.min(1, ((py - r.top) / r.height) * 2 - 1)));
    }
    el.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse") at(e.clientX, e.clientY); });
    el.addEventListener("pointerleave", function () { setTilt(0, 0); });
    el.addEventListener("touchmove", function (e) { var t = e.touches && e.touches[0]; if (t) at(t.clientX, t.clientY); }, { passive: true });
    el.addEventListener("touchend", function () { setTilt(0, 0); }, { passive: true });
    if (!orient && root.DeviceOrientationEvent && typeof root.DeviceOrientationEvent.requestPermission !== "function") {
      orient = true;
      root.addEventListener("deviceorientation", function (e) {
        if (e.beta === null || e.gamma === null || !tiltTarget || !tiltTarget.isConnected) return;
        if (!base) base = [e.beta, e.gamma];
        base[0] += (e.beta - base[0]) * 0.02; base[1] += (e.gamma - base[1]) * 0.02;
        setTilt(Math.max(-1, Math.min(1, (e.gamma - base[1]) / 18)), Math.max(-1, Math.min(1, (e.beta - base[0]) / 18)));
      }, { passive: true });
    }
  }

  // ------------------------------------------------------------ Prozessfluss im Hintergrund (Bühne)
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
  function flow(canvas, o) {
    o = o || {};
    var ctx = canvas && canvas.getContext && canvas.getContext("2d");
    if (!ctx) return { active: function () {} };
    var Wc = canvas.width, Hc = canvas.height, R = rng(o.seed || 4711);
    var colsX = o.cols || [70, 420, 790, 1140, 1490, 1850];
    var nodes = [], cols = [];
    colsX.forEach(function (x, ci) {
      var n = ci === 0 || ci === colsX.length - 1 ? 3 : 4, col = [];
      for (var i = 0; i < n; i++) {
        var y = 170 + (i + 0.5) * ((Hc - 250) / n) + (R() - 0.5) * 90;
        var node = { x: x + (R() - 0.5) * 70, y: y, out: [], hot: 0 };
        nodes.push(node); col.push(node);
      }
      cols.push(col);
    });
    var edges = [];
    for (var c = 0; c < cols.length - 1; c++) {
      cols[c].forEach(function (a) {
        var next = cols[c + 1].slice().sort(function (p, q) { return Math.abs(p.y - a.y) - Math.abs(q.y - a.y); });
        var k = 1 + (R() < 0.55 ? 1 : 0);
        for (var i = 0; i < k; i++) {
          var b = next[i], dx = (b.x - a.x) * 0.5;
          var e = { a: a, b: b, c1x: a.x + dx, c1y: a.y, c2x: b.x - dx, c2y: b.y, len: Math.hypot(b.x - a.x, b.y - a.y) * 1.08 };
          edges.push(e); a.out.push(e);
        }
      });
      cols[c + 1].forEach(function (b) {
        if (!edges.some(function (e) { return e.b === b; })) {
          var a = cols[c][(R() * cols[c].length) | 0], dx = (b.x - a.x) * 0.5;
          var e2 = { a: a, b: b, c1x: a.x + dx, c1y: a.y, c2x: b.x - dx, c2y: b.y, len: Math.hypot(b.x - a.x, b.y - a.y) * 1.08 };
          edges.push(e2); a.out.push(e2);
        }
      });
    }
    // statischer Teil einmal zeichnen
    var stat = document.createElement("canvas"); stat.width = Wc; stat.height = Hc;
    var sx = stat.getContext("2d");
    sx.lineWidth = 2; sx.strokeStyle = o.line || "rgba(22,22,15,0.075)";
    edges.forEach(function (e) {
      sx.beginPath(); sx.moveTo(e.a.x, e.a.y); sx.bezierCurveTo(e.c1x, e.c1y, e.c2x, e.c2y, e.b.x, e.b.y); sx.stroke();
    });
    function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
    nodes.forEach(function (n) {
      rr(sx, n.x - 9, n.y - 9, 18, 18, 5); sx.fillStyle = "rgba(255,255,255,0.9)"; sx.fill();
      sx.lineWidth = 2; sx.strokeStyle = "rgba(22,22,15,0.10)"; sx.stroke();
    });
    function pt(e, u) {
      var m = 1 - u;
      return { x: m * m * m * e.a.x + 3 * m * m * u * e.c1x + 3 * m * u * u * e.c2x + u * u * u * e.b.x,
        y: m * m * m * e.a.y + 3 * m * m * u * e.c1y + 3 * m * u * u * e.c2y + u * u * u * e.b.y };
    }
    var tokens = [], spawn = 0, on = true, rafId = 0, lastT = 0, acc = 0, maxTok = o.max || 16;
    function newToken() {
      var start = cols[0][(Math.random() * cols[0].length) | 0];
      if (!start.out.length) return;
      tokens.push({ e: start.out[(Math.random() * start.out.length) | 0], u: 0, v: 70 + Math.random() * 70 });
      start.hot = 1;
    }
    function draw(now) {
      rafId = requestAnimationFrame(draw);
      var dt = Math.min(0.1, (now - lastT) / 1000 || 0);
      lastT = now; acc += dt;
      if (acc < 1 / 30 || document.hidden) return;
      dt = acc; acc = 0;
      spawn -= dt;
      if (spawn <= 0 && tokens.length < maxTok) { newToken(); spawn = 0.45 + Math.random() * 0.9; }
      ctx.clearRect(0, 0, Wc, Hc);
      ctx.drawImage(stat, 0, 0);
      nodes.forEach(function (n) {
        if (n.hot <= 0.01) return;
        ctx.globalAlpha = n.hot * 0.9;
        rr(ctx, n.x - 9, n.y - 9, 18, 18, 5); ctx.fillStyle = "#FDC300"; ctx.fill();
        n.hot *= Math.pow(0.12, dt);
      });
      ctx.globalAlpha = 1;
      for (var i = tokens.length - 1; i >= 0; i--) {
        var tk = tokens[i];
        tk.u += tk.v * dt / tk.e.len;
        if (tk.u >= 1) {
          tk.e.b.hot = 1;
          if (!tk.e.b.out.length) { tokens.splice(i, 1); continue; }
          tk.e = tk.e.b.out[(Math.random() * tk.e.b.out.length) | 0]; tk.u = 0;
        }
        var p = pt(tk.e, tk.u);
        ctx.globalAlpha = 0.16; ctx.fillStyle = "#FDC300";
        ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, 6.2832); ctx.fill();
        ctx.globalAlpha = 0.7;
        ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, 6.2832); ctx.fill();
        ctx.lineWidth = 1.6; ctx.strokeStyle = "#C79500"; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    function active(v) {
      if (reduced) v = false;
      if (v && !on) { on = true; lastT = performance.now(); rafId = requestAnimationFrame(draw); }
      else if (!v && on) { on = false; cancelAnimationFrame(rafId); }
    }
    ctx.drawImage(stat, 0, 0);
    if (reduced) on = false;
    else { for (var w = 0; w < 6; w++) { newToken(); if (tokens.length) tokens[tokens.length - 1].u = Math.random(); } lastT = performance.now(); rafId = requestAnimationFrame(draw); }
    return { active: active };
  }

  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* egal */ } }

  root.FX = { reduced: reduced, confetti: confetti, burst: burst, rain: rain, emojis: emojis, CONTROLLING: CONTROLLING, fly: fly,
    center: center, takeover: takeover, odometer: odometer, floatText: floatText, bump: bump, tilt: tilt, flow: flow, buzz: buzz };
})(window);
