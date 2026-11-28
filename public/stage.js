/* Bühne (Beamer): Lobby mit Team-Wand, Countdown + Film synchron zu den Handys, Live-Runden mit Einblendung,
   fliegenden Stimmen (🗳️) und Live-Ereignisprotokoll, Auflösungen, Prozesslandkarte des Raums mit laufenden Token.
   Für Publikum ohne Vorwissen: Lobby mit drei Schritten, Begriffe in einfacher Sprache, „Jetzt auf dem Handy antippen“.
   Steuerung: → / Leertaste / Bild↓ / Enter weiter, ← zurück, Ziffern + Enter springen, F Vollbild, K Schlüssel, R Film neu starten. */
(function () {
  "use strict";
  var h = PM.h, icon = PM.icon;
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $("canvas"), body = $("st-body"), foot = $("st-foot"), cueEl = $("st-cue"), nextEl = $("st-next"), hostEl = $("st-host");
  var teamEl = $("st-team"), teamPill = $("st-teampill");
  var filmEl = $("st-film"), video = $("st-video"), cdEl = $("st-cd"), flashEl = $("st-flash");
  var keyModal = $("keymodal"), keyForm = $("keyform"), keyInput = $("keyinput"), keyErr = $("keyerr");
  var ss = PM.store("session");
  var KEY_NAME = "pm-schluessel";
  var adminKey = ss.getItem(KEY_NAME) || "";
  var view = null, sv = 0, lastKey = "", wallOn = 0, confirmUntil = 0;
  var DUR = 38, END_HOLD = 4;   // DUR wird aus view.film.dur_ms übernommen (eine Quelle: talk.py)
  var HOST = location.host, URL_TEXT = location.origin;
  var flow = FX.flow($("st-flow"));
  hostEl.textContent = HOST;

  function fit() {
    var s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    canvas.style.transform = "translate(" + ((window.innerWidth - 1920 * s) / 2).toFixed(1) + "px," + ((window.innerHeight - 1080 * s) / 2).toFixed(1) + "px) scale(" + s.toFixed(5) + ")";
  }
  function scale() { return canvas.getBoundingClientRect().width / 1920 || 1; }
  window.addEventListener("resize", fit);
  fit();

  PM.clock.sync(5);
  setInterval(function () { PM.clock.sync(3); }, 60000);

  function flash(msg, ms) {
    flashEl.textContent = msg; flashEl.classList.remove("hidden");
    clearTimeout(flash._t); flash._t = setTimeout(function () { flashEl.classList.add("hidden"); }, ms || 2800);
  }

  // ------------------------------------------------------------ Verbindung
  var ctrl = null, backoff = 0;
  function poll() {
    if (ctrl) ctrl.abort();
    var c = new AbortController(); ctrl = c;
    var to = setTimeout(function () { c.abort(); }, 35000);
    fetch("/api/stage?sv=" + sv, { cache: "no-store", signal: c.signal })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        clearTimeout(to);
        if (ctrl !== c) return;
        ctrl = null; backoff = 0;
        if (!(view && d.epoch === view.epoch && d.sv < sv)) apply(d);
        setTimeout(poll, 0);
      })
      .catch(function () {
        clearTimeout(to);
        if (ctrl !== c && ctrl !== null) return;
        ctrl = null;
        backoff = Math.min(4000, backoff ? backoff * 2 : 800);
        nextEl.textContent = "Keine Verbindung zum Server – versuche es erneut …";
        foot.classList.add("warn");
        setTimeout(poll, backoff);
      });
  }

  function apply(d) {
    var prev = view;
    var sameEpoch = prev && prev.epoch === d.epoch;
    view = d; sv = d.sv;
    if (d.film && d.film.dur_ms) DUR = d.film.dur_ms / 1000;
    PM.clock.hint(d.now);
    teamEl.textContent = String(d.devices);
    if (sameEpoch && d.devices > prev.devices) FX.bump(teamPill);
    var cueChanged = !prev || !sameEpoch || prev.cue.id !== d.cue.id;
    render();
    if (prev && sameEpoch && !cueChanged) liveEffects(prev, d);
    if (prev && cueChanged && (d.cue.id === "r1-open" || d.cue.id === "r2-open")) roundIntro();
    updateFooter();
    filmTick();
  }

  // Rundenstart: die ganze Leinwand wird gelb – gleichzeitig mit allen Handys
  function roundIntro() {
    var at = view.cueAt && view.cueAt[view.cue.nr];
    if (!at || PM.clock.now() - at > 8000) return;
    var r1 = view.cue.id === "r1-open", t = view.titles || {};
    FX.takeover({ host: canvas, big: true, emoji: "👆", kicker: "Jetzt sind Sie dran · Runde " + (r1 ? "1" : "2") + " von 2", bigText: r1 ? "1" : "2",
      title: r1 ? (t.r1 || "Was kostet dieser Fall?") : (t.r2 || "Handeln, erst prüfen oder Modell anpassen?"),
      sub: r1 ? "Auf dem Handy antippen – anonym, eine Antwort" : "Drei Befunde – auf dem Handy für jeden einzeln antippen" });
  }

  // Neue Geräte und Stimmen fliegen als Token ein
  function bottomPoint() {
    var r = canvas.getBoundingClientRect();
    return { x: r.left + r.width * (0.08 + Math.random() * 0.6), y: r.bottom + 10 };
  }
  function liveEffects(a, b) {
    var s = scale();
    if (b.cue.id === "lobby" || b.cue.id === "film") return;           // Lobby: siehe patchWall
    if (b.cue.id === "r1-open") {
      var dn = b.votes.q1 - a.votes.q1;
      if (dn > 0) {
        var g = $("g-ring");
        if (g) for (var i = 0; i < Math.min(dn, 16); i++) {
          FX.fly(bottomPoint(), FX.center(g), { delay: i * 0.07, dur: 0.85 + Math.random() * 0.3, r: 9 * s, bend: (Math.random() - 0.5) * 0.5, emoji: "🗳️",
            done: function () { FX.bump($("g-n")); } });
        }
        addTicks(a.votes.q1, b.votes.q1, "Stimme eingegangen");
      }
    } else if (b.cue.id === "r2-open") {
      R2ids().forEach(function (id) {
        var dq = b.votes[id] - a.votes[id], card = $("find-" + id);
        if (dq > 0 && card) for (var j = 0; j < Math.min(dq, 8); j++) {
          FX.fly(bottomPoint(), FX.center(card), { delay: j * 0.08, dur: 0.9, r: 8 * s, bend: (Math.random() - 0.5) * 0.4, emoji: "🗳️",
            done: function () { FX.bump($("c-" + id)); } });
        }
      });
    }
  }

  // ------------------------------------------------------------ Steuerung
  var queue = [], busy = false;
  function admin(b) { queue.push(b); pump(); }
  function pump() {
    if (busy || !queue.length) return;
    if (!adminKey) { queue = []; openKey(); return; }
    busy = true;
    var b = queue.shift();
    PM.fetchJson("/api/admin", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Admin-Key": adminKey }, body: JSON.stringify(b)
    }, 8000).then(function (res) {
      busy = false;
      if (res.status === 200) apply(res.body);
      else if (res.status === 401) { adminKey = ""; ss.removeItem(KEY_NAME); queue = []; openKey("Schlüssel falsch – bitte neu eingeben."); }
      else if (res.status === 503) { queue = []; flash("ADMIN_KEY fehlt beim Server – Steuerung gesperrt."); }
      else if (res.status === 409) flash("R startet den Film neu – nur im Film-Cue.");
      else flash("Das hat nicht geklappt (" + res.status + ").");
      pump();
    }, function () {
      busy = false; queue = [];
      flash("Keine Verbindung – Taste bitte noch einmal drücken.");
    });
  }
  function next() {
    if (view && view.cue.id === "film" && view.filmAt) {
      var t = (PM.clock.now() - view.filmAt) / 1000;
      if (t < DUR + 12 && Date.now() > confirmUntil) {
        confirmUntil = Date.now() + 4000;
        flash(t < DUR ? "Der Film läuft noch. Zurück zu PowerPoint: Cmd+Tab. Für Runde 1: → noch einmal drücken."
          : "Runde 1 jetzt öffnen? Dann → noch einmal drücken. Sonst Cmd+Tab → PowerPoint.", 4000);
        return;
      }
    }
    confirmUntil = 0;
    admin({ action: "next" });
  }
  var digits = "";
  document.addEventListener("keydown", function (e) {
    if (!keyModal.classList.contains("hidden")) { if (e.key === "Escape") closeKey(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key;
    if (/^[0-9]$/.test(k)) { digits += k; flash("Sprung zu Cue " + digits + " … Enter drücken"); e.preventDefault(); return; }
    if (k === "Enter" && digits) { e.preventDefault(); var n = parseInt(digits, 10); digits = ""; admin({ action: "goto", n: n }); return; }
    if (["ArrowRight", " ", "PageDown", "Enter", "ArrowDown"].indexOf(k) >= 0) { e.preventDefault(); digits = ""; next(); return; }
    if (["ArrowLeft", "PageUp", "Backspace", "ArrowUp"].indexOf(k) >= 0) { e.preventDefault(); digits = ""; confirmUntil = 0; admin({ action: "prev" }); return; }
    if (k === "f" || k === "F") { e.preventDefault(); toggleFull(); return; }
    if (k === "k" || k === "K") { e.preventDefault(); openKey(); return; }
    if (k === "r" || k === "R") {
      e.preventDefault();
      if (view && view.cue.id === "film") admin({ action: "film" }); else flash("R startet den Film neu – nur im Film-Cue.");
      return;
    }
    if (k === "Escape") digits = "";
  });
  function toggleFull() {
    try {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(function () {});
      else document.exitFullscreen().catch(function () {});
    } catch (e) { /* egal */ }
  }

  // Schlüssel
  function openKey(msg) {
    keyErr.textContent = msg || "";
    keyInput.value = "";
    keyModal.classList.remove("hidden");
    setTimeout(function () { keyInput.focus(); }, 30);
  }
  function closeKey() { keyModal.classList.add("hidden"); updateFooter(); }
  $("keycancel").addEventListener("click", closeKey);
  keyForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var k = keyInput.value;
    if (!k) { keyErr.textContent = "Bitte Schlüssel eingeben."; return; }
    keyErr.textContent = "Prüfe …";
    PM.fetchJson("/api/admin/check", { headers: { "X-Admin-Key": k } }, 8000).then(function (res) {
      if (res.status === 200) { adminKey = k; ss.setItem(KEY_NAME, k); closeKey(); flash("Schlüssel ok – Steuerung aktiv."); }
      else if (res.status === 503) keyErr.textContent = "Beim Server ist kein ADMIN_KEY gesetzt.";
      else keyErr.textContent = "Schlüssel falsch.";
    }, function () { keyErr.textContent = "Keine Verbindung."; });
  });

  // ------------------------------------------------------------ Fußzeile
  function updateFooter() {
    if (!view) return;
    var c = view.cue;
    cueEl.textContent = "Cue " + c.nr + " von " + c.last + " · " + c.name;
    foot.classList.remove("warn");
    nextEl.textContent = "";
    if (!view.keyConfigured) { foot.classList.add("warn"); nextEl.textContent = "ADMIN_KEY fehlt beim Server – Steuerung gesperrt"; return; }
    if (!adminKey) { foot.classList.add("warn"); nextEl.appendChild(document.createTextNode("Taste ")); nextEl.appendChild(h("kbd", null, "K")); nextEl.appendChild(document.createTextNode("Schlüssel eingeben")); return; }
    if (c.id === "film" && view.filmAt) {
      var t = (PM.clock.now() - view.filmAt) / 1000;
      if (t < DUR + 12) { nextEl.textContent = "Film · danach Cmd+Tab → PowerPoint (→ erst bei Runde 1)"; return; }
    }
    nextEl.appendChild(document.createTextNode("Nächster Tastendruck"));
    nextEl.appendChild(h("kbd", null, "→"));
    nextEl.appendChild(document.createTextNode(c.next));
  }

  // ------------------------------------------------------------ Film + Countdown
  var cdNum = null, cdArc = null, cdPhones = [], CDC = 2 * Math.PI * 200;
  (function buildCountdown() {
    cdArc = PM.svgEl("circle", { cx: 220, cy: 220, r: 200, fill: "none", stroke: "#FDC300", "stroke-width": "18", "stroke-linecap": "round",
      "stroke-dasharray": CDC.toFixed(1), "stroke-dashoffset": "0" });
    var svg = PM.svgEl("svg", { viewBox: "0 0 440 440" }, PM.svgEl("circle", { cx: 220, cy: 220, r: 200, fill: "#FFFFFF", stroke: "#E7E4D8", "stroke-width": "18" }), cdArc);
    cdNum = h("div", { "class": "num" }, "3");
    var phones = h("div", { "class": "phones", "aria-hidden": "true" });
    for (var i = 0; i < 9; i++) { var p = h("i"); cdPhones.push(p); phones.appendChild(p); }
    cdEl.appendChild(h("div", { "class": "emo", "aria-hidden": "true" }, "🎬"));
    cdEl.appendChild(h("div", { "class": "k" }, "Gleichzeitig auf Leinwand und Handy"));
    cdEl.appendChild(h("div", { "class": "ring" }, svg, cdNum));
    cdEl.appendChild(phones);
    cdEl.appendChild(h("div", { "class": "t" }, "Gleich: Die Spur einer Rechnung.", h("br"), "Einfach zuschauen – vorne oder auf Ihrem Handy."));
  })();
  var filmRaf = 0;
  function filmTick() {
    cancelAnimationFrame(filmRaf);
    if (!view || view.cue.id !== "film" || !view.filmAt) {
      cdEl.classList.add("hidden"); filmEl.classList.add("hidden"); canvas.classList.remove("filming");
      if (!video.paused) video.pause();
      flow.active(true);
      return;
    }
    var t = (PM.clock.now() - view.filmAt) / 1000;
    if (t < 0) {
      cdEl.classList.remove("hidden"); filmEl.classList.remove("hidden"); filmEl.classList.remove("ended"); canvas.classList.add("filming");
      flow.active(false);
      if (!video.paused) video.pause();
      if (video.currentTime > 0.05) { try { video.currentTime = 0; } catch (e) { /* egal */ } }
      var n = Math.min(3, Math.ceil(-t)), frac = (-t) - Math.floor(-t);
      if (cdNum.textContent !== String(n)) { cdNum.textContent = String(n); FX.bump(cdNum); }
      cdArc.setAttribute("stroke-dashoffset", (CDC * (1 - frac)).toFixed(1));
      var lit = Math.round((1 - (-t) / 3) * cdPhones.length);
      cdPhones.forEach(function (p, i) { p.classList.toggle("on", i < lit); });
    } else if (t < DUR) {
      cdEl.classList.add("hidden"); filmEl.classList.remove("hidden"); filmEl.classList.remove("ended"); canvas.classList.add("filming");
      flow.active(false);
      if (video.paused) { try { video.currentTime = t; } catch (e) { /* egal */ } var pr = video.play(); if (pr && pr.catch) pr.catch(function () {}); }
      else if (Math.abs(video.currentTime - t) > 0.35) { try { video.currentTime = t; } catch (e) { /* egal */ } }
    } else if (t < DUR + END_HOLD) {
      cdEl.classList.add("hidden"); filmEl.classList.remove("hidden"); filmEl.classList.add("ended"); canvas.classList.add("filming");
      flow.active(false);
      if (!video.paused) video.pause();
      if (video.currentTime < DUR - 0.2) { try { video.currentTime = DUR - 0.05; } catch (e) { /* egal */ } }
    } else {
      cdEl.classList.add("hidden"); filmEl.classList.add("hidden"); canvas.classList.remove("filming");
      flow.active(true);
      if (!video.paused) video.pause();
      if (lastKey.indexOf("film:pre") === 0 || lastKey.indexOf("film:run") === 0) render();
      updateFooter();
      return;
    }
    filmRaf = requestAnimationFrame(filmTick);
  }
  setInterval(function () { if (view && view.cue.id === "film") { updateFooter(); if (!filmRaf || filmEl.classList.contains("hidden")) filmTick(); } }, 1000);

  // ------------------------------------------------------------ Bausteine
  function Q(id) { return view.questions.filter(function (x) { return x.id === id; })[0]; }
  function R2ids() { return view.questions.filter(function (x) { return x.round === 2; }).map(function (x) { return x.id; }); }
  var R2ICON = { handeln: "bolt", pruefen: "search", modell: "sliders" };

  function countTo(el, to, ms, suffix) {
    var t0 = performance.now();
    (function step(t) {
      var p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(to * e) + suffix;
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }
  function qrBlock(cls) { return h("div", { "class": cls || "qr-frame" }, PM.qrSvg(URL_TEXT)); }
  function wall(n) {
    var w = h("div", { "class": "wall", id: "wall", "aria-hidden": "true" });
    for (var i = 0; i < 400; i++) w.appendChild(h("i", { "class": i < n ? "on" : "" }));
    wallOn = Math.min(400, n);
    return w;
  }
  function gauge(n, total, caption) {
    var r = 120, C = 2 * Math.PI * r, frac = total ? Math.min(1, n / total) : 0;
    var arc = PM.svgEl("circle", { cx: 135, cy: 135, r: r, fill: "none", stroke: "#FDC300", "stroke-width": "20", "stroke-linecap": "round",
      "class": "arc", id: "g-arc", "stroke-dasharray": C.toFixed(1), "stroke-dashoffset": (C * (1 - frac)).toFixed(1) });
    var svg = PM.svgEl("svg", { viewBox: "0 0 270 270" }, PM.svgEl("circle", { cx: 135, cy: 135, r: r, fill: "#FFFFFF", stroke: "#EEEBE2", "stroke-width": "20" }), arc);
    return h("div", { "class": "st-panel gauge" },
      h("div", { "class": "timer" }, icon("clock"), h("span", { id: "timer-v" }, "0:00")),
      h("div", { "class": "ring", id: "g-ring" }, svg, h("div", { "class": "mid" }, h("span", { "class": "n", id: "g-n" }, String(n)), h("span", { "class": "of", id: "g-of" }, "von " + total + " im Team"))),
      h("div", { "class": "cap" }, caption));
  }
  function setGauge(n, total) {
    var arc = $("g-arc"), nn = $("g-n"), of = $("g-of");
    if (!arc) return;
    var C = 2 * Math.PI * 120, frac = total ? Math.min(1, n / total) : 0;
    arc.setAttribute("stroke-dashoffset", (C * (1 - frac)).toFixed(1));
    nn.textContent = String(n); of.textContent = "von " + total + " im Team";
  }
  // Live-Ereignisprotokoll der Runde (nur Zähler und Uhrzeit, keine Wahl, keine Team-Nummer)
  function ticker(n) {
    var rows = h("div", { "class": "ticker-rows", id: "ticker-rows" });
    var shown = Math.min(n, 4);
    if (!n) rows.appendChild(h("p", { "class": "tick-empty" }, "Wartet auf die erste Stimme …"));
    for (var i = n; i > n - shown; i--) rows.appendChild(tickRow(i, "Stimme eingegangen", null, false));
    return h("div", { "class": "st-panel ticker" }, h("p", { "class": "label" }, "Ereignisprotokoll · live"), rows);
  }
  function tickRow(i, text, at, fresh) {
    return h("div", { "class": "tick" + (fresh ? " fresh" : "") }, h("span", { "class": "tt" }, at ? PM.fmtTime(at) : "–"),
      h("span", { "class": "ta" }, text), h("span", { "class": "tn" }, "#" + i));
  }
  function addTicks(from, to, text) {
    var rows = $("ticker-rows");
    if (!rows) return;
    var empty = rows.querySelector(".tick-empty");
    if (empty) empty.remove();
    var now = PM.clock.now();
    for (var i = Math.max(from + 1, to - 3); i <= to; i++) rows.insertBefore(tickRow(i, text, now, true), rows.firstChild);
    while (rows.children.length > 4) rows.removeChild(rows.lastChild);
  }
  function stBars(q, res, animate, small) {
    var wrap = h("div", { "class": "st-bars" + (animate ? " suspense" : "") });
    var start = small ? 700 : 900;
    q.options.forEach(function (o, i) {
      var n = res.counts[o.id] || 0, p = PM.pct(n, res.n), exp = o.id === res.expected;
      var fill = h("span", { "class": "fill" }), val = h("span", { "class": "val" }, (animate ? 0 : p) + " %");
      var stamp = exp ? h("span", { "class": "st-stamp" }, small ? "✓" : "✓ passt laut Seminararbeit") : null;
      wrap.appendChild(h("div", { "class": "st-bar" + (exp ? " exp" : "") },
        h("div", { "class": "top" }, h("span", { "class": "lab" }, o.label, stamp), val),
        h("div", { "class": "track" }, fill)));
      if (animate) {
        setTimeout(function () { wrap.classList.remove("suspense"); fill.style.width = p + "%"; countTo(val, p, 1800, " %"); }, start + i * 330);
        if (exp) setTimeout(function () {
          if (!stamp.isConnected) return;
          FX.burst(stamp, { count: small ? 26 : 60, power: small ? 7 : 12, scale: scale() * (small ? 1.6 : 2), life: 2.2,
            spread: 2.6, angle: -Math.PI / 2 });
          FX.emojis(stamp, { set: ["🎉", "✅", "⭐", "💶"], count: small ? 5 : 12, power: small ? 8 : 12, size: (small ? 40 : 58) * scale() * 1.5 });
        }, 2750);
      } else { fill.style.transition = "none"; fill.style.width = p + "%"; }
    });
    return wrap;
  }
  function kicker(text, live, pill) { return h("p", { "class": "st-kicker" }, live ? h("span", { "class": "live-dot" }) : null, text, pill ? h("span", { "class": "pill" }, pill) : null); }
  function late() {
    return h("div", { "class": "st-panel late" }, h("div", { "class": "qr" }, PM.qrSvg(URL_TEXT).firstChild),
      h("p", null, h("b", null, "Noch nicht dabei?"), h("br"), "Scannen – die Runde läuft noch."));
  }

  // ------------------------------------------------------------ Ansichten
  function vLobby(after) {
    var n = view.devices;
    var num = h("span", { "class": "n", id: "lobby-n" });
    FX.odometer(num, n);
    return h("div", { "class": "lobby" },
      h("div", { "class": "lobby-l" },
        kicker(after ? "Gleich · Runde 1 von 2" : "Gleich live · Seminar Controlling", true),
        after ? h("h1", { "class": "st-h1" }, "Gleich sind Sie gefragt: ", h("span", { "class": "hl" }, "Was kostet dieser Fall?"))
          : h("h1", { "class": "st-h1" }, "Werden Sie Teil des ", h("span", { "class": "hl" }, "Controlling-Teams"), "."),
        joinSteps(after),
        h("div", { "class": "lobby-count", id: "lobby-count" }, h("span", { "class": "n-wrap" }, num),
          h("span", { "class": "t" }, "im Team", h("span", null, "jedes Feld ein Handy"))),
        wall(n)),
      h("div", { "class": "lobby-r" }, qrBlock(),
        h("div", { "class": "qr-cap" }, h("div", { "class": "url" }, HOST), h("div", { "class": "sub" }, "Ataberk Güner · Seminar Controlling · HS Pforzheim"))));
  }

  // So machen Sie mit: drei Schritte mit Emoji (Lobby)
  function joinSteps(after) {
    var items = [["📱", "QR-Code scannen", "mit der Handy-Kamera"], ["🔓", "Seite öffnet sich", "anonym, ohne Login"],
      ["👆", "Handy wird gelb?", "Dann antippen."]];
    return h("ol", { "class": "join-steps" + (after ? " after" : "") }, items.map(function (x, i) {
      return h("li", null, h("span", { "class": "js-n" }, String(i + 1)), h("span", { "class": "js-emo", "aria-hidden": "true" }, x[0]),
        h("span", { "class": "js-t" }, h("b", null, x[1]), h("br"), x[2]));
    }));
  }
  // Aufforderung: jetzt auf dem Handy antippen
  function cta(text) { return h("div", { "class": "st-cta" }, h("span", { "class": "emo", "aria-hidden": "true" }, "👆"), h("span", null, text)); }

  function vR1Open() {
    var q = Q("q1"), k = q.kontext, n = view.votes.q1, team = Math.max(view.devices, n);
    var terms = (k.begriffe || []).map(function (b) {
      return h("div", { "class": "st-term" }, h("div", { "class": "tk" }, h("span", null, b[0]), h("b", null, b[1])), h("div", { "class": "td" }, b[2]));
    });
    var ks = k.kostensatz_einfach;
    return h("div", { "class": "round" },
      h("div", { "class": "round-l" },
        kicker("Runde 1 von 2", true, "läuft"),
        h("div", { "class": "st-doc" },
          h("div", { "class": "st-doc-head" }, h("b", null, "Rechnung 4711"), h("span", null, q.kennzeichnung)),
          h("table", null, h("tbody", null, k.tabelle.map(function (r) { return h("tr", null, h("td", null, r[0]), h("td", null, r[1])); }))),
          terms.length ? h("div", { "class": "st-terms" }, terms)
            : h("div", { "class": "st-chips" }, k.abgeleitet.split(" · ").map(function (c) { return h("span", { "class": "st-chip" }, c); }))),
        h("span", { "class": "st-rate" }, "💶 ", k.kostensatz, ks ? h("small", null, " · " + ks[2]) : null),
        h("p", { "class": "st-q" }, q.text),
        h("div", { "class": "st-opts" }, q.options.map(function (o, i) {
          return h("div", { "class": "st-opt" }, h("span", { "class": "key" }, "ABC"[i]), h("span", { "class": "lab" }, o.label));
        })),
        cta("Jetzt auf dem Handy antippen: A, B oder C")),
      h("div", { "class": "round-r" },
        gauge(n, team, [h("span", null, "Stimmen eingegangen"), h("br"), h("b", null, "Ergebnis erst bei der Auflösung")]),
        ticker(n),
        late()));
  }

  function vR1Reveal(animate) {
    var q = Q("q1"), res = view.results.q1;
    return h("div", { "class": "reveal" },
      h("div", null, kicker("Auflösung · Runde 1"), h("p", { "class": "st-h2" }, q.text),
        h("p", { "class": "st-sub" }, "📊 So hat der Raum geantwortet"), stBars(q, res, animate)),
      h("div", null, h("div", { "class": "st-explain" }, res.explain),
        h("p", { "class": "st-meta" }, res.n + (res.n === 1 ? " Stimme · " : " Stimmen · ") + view.hinweis),
        formula(res.explain_short || res.explain, animate)));
  }
  // Rechnung groß zeigen, wenn die Erklärung eine enthält (z. B. „20 min × 48 €/h = 16 €“)
  function formula(text, animate) {
    var m = /(\d+\s*min\s*×\s*\d+\s*€\/h)\s*=\s*(\d+\s*€)/.exec(text || "");
    if (!m) return null;
    var el = h("div", { "class": "st-formula" }, h("div", { "class": "fk" }, "Nur Bearbeitungszeit bindet Personal"),
      h("div", { "class": "fx" }, h("span", null, m[1]), h("span", null, "="), h("b", null, m[2])));
    if (!animate) el.style.animation = "none";
    return el;
  }

  function vR2Open() {
    var ids = R2ids(), team = Math.max(view.devices, view.r2done);
    var q0 = Q(ids[0]);
    var fill = h("span", { "class": "fill", id: "done-fill" });
    fill.style.width = PM.pct(view.r2done, team) + "%";
    return h("div", null,
      kicker("Runde 2 von 2", true, "läuft"),
      h("p", { "class": "st-h2" }, "Drei Befunde – was soll jeweils passieren?"),
      (view.einfach && view.einfach.r2_intro) ? h("p", { "class": "st-lead r2-intro" }, view.einfach.r2_intro) : null,
      h("div", { "class": "r2" }, ids.map(function (id) {
        var q = Q(id);
        return h("div", { "class": "find", id: "find-" + id }, h("span", { "class": "k" }, q.label + " · hypothetisch"), h("p", null, q.text),
          h("div", { "class": "cnt" }, h("b", { id: "c-" + id }, String(view.votes[id])), "Entscheidungen"));
      })),
      h("div", { "class": "r2-foot" },
        h("div", { "class": "legend" }, q0.options.map(function (o) {
          return h("span", null, icon(R2ICON[o.id] || "check"), h("span", { "class": "lg-t" }, h("b", null, o.label), o.hint ? h("small", null, o.hint) : null));
        })),
        h("div", { "class": "st-panel done-bar" }, h("span", { "class": "track" }, fill),
          h("span", { "class": "n", id: "done-n" }, view.r2done + " / " + team + " fertig"))),
      cta("Jetzt auf dem Handy: für jeden Befund eine Antwort antippen"));
  }

  function vR2Reveal(animate) {
    var ids = R2ids();
    return h("div", null,
      kicker("Auflösung · Runde 2"),
      h("div", { "class": "r2r" }, ids.map(function (id) {
        var q = Q(id), res = view.results[id];
        return h("div", { "class": "r2r-col" }, h("span", { "class": "k" }, q.label), h("p", { "class": "txt" }, q.text),
          stBars(q, res, animate, true), h("p", { "class": "why" }, res.explain_short || res.explain));
      })),
      bilanz(animate));
  }
  function bilanz(animate) {
    var d = view.bilanz || [0, 0, 0, 0, 0], max = Math.max.apply(null, d.concat([1])), total = d.reduce(function (a, b) { return a + b; }, 0);
    var histo = h("div", { "class": "histo" }, d.map(function (n, i) {
      var bar = h("div", { "class": "bar" });
      var hgt = Math.round(n / max * 86);
      if (animate) setTimeout(function () { bar.style.height = hgt + "px"; }, 1200 + i * 140);
      else { bar.style.transition = "none"; bar.style.height = hgt + "px"; }
      return h("div", { "class": "col" + (i === 4 ? " top" : "") }, h("span", { "class": "n" }, String(n)), bar, h("span", { "class": "l" }, i + " von 4"));
    }));
    return h("div", { "class": "st-panel bilanz" },
      h("div", null, h("h3", null, "Team-Bilanz"), h("p", null, total + " Handys mit mindestens einer Antwort."),
        h("p", { "class": "bil-cta" }, "🧾 Ihr persönliches Ergebnis steht jetzt auf Ihrem Handy.")),
      histo);
  }

  function vProto() {
    var r = view.raum || { team: 0, r1: 0, r2all: 0, r2any: 0, liveFilm: 0, variants: { "J-R1-R2": 0, "J-R1": 0, "J-R2": 0, J: 0 }, median_r1: null, median_r2: null, umentschieden: { r1: 0, r2: 0 } };
    var V = r.variants, team = Math.max(1, r.team);
    var W = 1080, NW = 180, NY = 200, xs = [0, 300, 600, 900];
    var both = V["J-R1-R2"], onlyR1 = V["J-R1"], onlyR2 = V["J-R2"], none = V.J;
    var nR1 = both + onlyR1, nR2 = both + onlyR2;
    var XL = "http://www.w3.org/1999/xlink";
    function sw(n) { return Math.max(4, Math.min(20, 4 + 16 * n / team)); }
    var svg = PM.svgEl("svg", { viewBox: "0 0 " + W + " 640", "aria-hidden": "true" },
      PM.svgEl("defs", {}, PM.svgEl("marker", { id: "pm-ar", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "26", markerHeight: "26", markerUnits: "userSpaceOnUse", orient: "auto" },
        PM.svgEl("path", { d: "M0 0 L10 5 L0 10 z", fill: "#E5AC00" }))));
    var labels = [], eid = 0;
    // Token laufen die Kanten entlang (wie eine Prozessanimation in Process-Mining-Werkzeugen)
    function tokens(pathId, n, delay, thin) {
      var k = thin ? 1 : Math.max(1, Math.min(3, Math.round(1 + 2 * n / team))), dur = thin ? 3.6 : 1.8;
      for (var i = 0; i < k; i++) {
        var b = (delay + 0.6 + i * dur / k).toFixed(2) + "s";
        var c = PM.svgEl("circle", { r: thin ? "7" : "8", "class": "pm-tok" + (thin ? " thin" : ""), opacity: "0" });
        var am = PM.svgEl("animateMotion", { dur: dur + "s", repeatCount: "indefinite", begin: b, rotate: "auto" });
        var mp = PM.svgEl("mpath", {});
        mp.setAttributeNS(XL, "xlink:href", "#" + pathId);
        mp.setAttribute("href", "#" + pathId);
        am.appendChild(mp);
        c.appendChild(am);
        c.appendChild(PM.svgEl("set", { attributeName: "opacity", to: thin ? "0.8" : "1", begin: b }));
        svg.appendChild(c);
      }
    }
    function edge(d, n, delay, thin) {
      if (!n) return;
      var id = "pm-e" + (eid += 1);
      var p = PM.svgEl("path", { d: d, id: id, "class": "pm-edge pm-draw" + (thin ? " thin" : ""), "stroke-width": thin ? "3" : sw(n).toFixed(1) });
      if (!thin) p.setAttribute("marker-end", "url(#pm-ar)");
      p.style.animationDelay = delay + "s";
      svg.appendChild(p);
      if (!thin) { var f = PM.svgEl("path", { d: d, "class": "pm-flow" }); f.style.animationDelay = delay + "s"; svg.appendChild(f); }
      tokens(id, n, delay, thin);
    }
    function lab(x, y, html, delay) {
      var el = h("div", { "class": "pm-lab" }, html);
      el.style.left = x + "px"; el.style.top = y + "px"; el.style.animationDelay = delay + "s";
      labels.push(el);
    }
    var cy = NY + 62;
    // Hauptpfad
    edge("M" + (xs[0] + NW) + " " + cy + " L" + (xs[1] - 4) + " " + cy, nR1, 0.5);
    edge("M" + (xs[1] + NW) + " " + cy + " L" + (xs[2] - 4) + " " + cy, both, 0.9);
    edge("M" + (xs[2] + NW) + " " + cy + " L" + (xs[3] - 4) + " " + cy, nR2, 1.3);
    if (nR1) lab(xs[0] + NW + 8, cy - 56, [h("b", null, String(nR1))], 0.8);
    if (both) lab(xs[1] + NW + 8, cy - 56, [h("b", null, String(both))], 1.2);
    if (nR2) lab(xs[2] + NW + 8, cy - 56, [h("b", null, String(nR2))], 1.6);
    // Umwege (unten)
    var by = NY + 124;
    if (onlyR2) { edge("M" + (xs[0] + NW / 2) + " " + by + " C" + (xs[0] + NW / 2) + " " + (by + 120) + " " + (xs[2] + NW / 2) + " " + (by + 120) + " " + (xs[2] + NW / 2) + " " + by, onlyR2, 1.6, true);
      lab(xs[1] + 30, by + 96, ["Runde 1 ausgelassen: ", h("b", null, String(onlyR2))], 1.9); }
    if (onlyR1) { edge("M" + (xs[1] + NW / 2) + " " + by + " C" + (xs[1] + NW / 2) + " " + (by + 190) + " " + (xs[3] + NW / 2) + " " + (by + 190) + " " + (xs[3] + NW / 2) + " " + by, onlyR1, 1.8, true);
      lab(xs[2] + 30, by + 150, ["Runde 2 ausgelassen: ", h("b", null, String(onlyR1))], 2.1); }
    if (none) { edge("M" + (xs[0] + NW / 2 - 40) + " " + by + " C" + (xs[0] + NW / 2 - 40) + " " + (by + 270) + " " + (xs[3] + NW / 2 + 40) + " " + (by + 270) + " " + (xs[3] + NW / 2 + 40) + " " + by, none, 2.0, true);
      lab(xs[1] + 120, by + 214, ["ohne Stimme: ", h("b", null, String(none))], 2.3); }
    // Schleifen (Umentscheidungen) oben
    var ty = NY;
    [[1, r.umentschieden.r1], [2, r.umentschieden.r2]].forEach(function (a) {
      if (!a[1]) return;
      var x0 = xs[a[0]] + 50, x1 = xs[a[0]] + NW - 50;
      edge("M" + x1 + " " + ty + " C" + (x1 + 10) + " " + (ty - 110) + " " + (x0 - 10) + " " + (ty - 110) + " " + x0 + " " + ty, Math.max(1, a[1]), 1.5, true);
      lab(xs[a[0]] + 34, ty - 132, [h("b", null, a[1] + "×"), " umentschieden"], 1.8);
    });
    function node(i, k, n, sub, key, delay) {
      var el = h("div", { "class": "pm-node" + (key ? " key" : "") }, h("div", { "class": "k" }, k), h("div", { "class": "n" }, String(n)),
        sub ? h("div", { "class": "st-small" }, sub) : null);
      el.style.left = xs[i] + "px"; el.style.top = NY + "px"; el.style.animationDelay = delay + "s";
      return el;
    }
    var pm = h("div", { "class": "pm" }, svg,
      node(0, "Beitritt", r.team, r.liveFilm ? r.liveFilm + " live beim Film" : null, true, 0.1),
      node(1, "Runde 1", nR1, "Median " + PM.fmtDur(r.median_r1), false, 0.4),
      node(2, "Runde 2", nR2, r.r2all + " komplett · Median " + PM.fmtDur(r.median_r2), false, 0.8),
      node(3, "Bilanz", r.team, "Beleg auf dem Handy", true, 1.2), labels);
    var vrows = [["Beitritt → Runde 1 → Runde 2", both], ["Beitritt → Runde 1", onlyR1], ["Beitritt → Runde 2", onlyR2], ["nur Beitritt", none]];
    var vl = h("div", { "class": "vlist" }, vrows.map(function (x, i) {
      var f = h("span", { "class": "fill" });
      setTimeout(function () { f.style.width = PM.pct(x[1], team) + "%"; }, 900 + i * 200);
      return h("div", { "class": "vrow" }, h("div", { "class": "vk" }, h("span", null, x[0]), h("b", null, String(x[1]))), h("div", { "class": "track" }, f));
    }));
    return h("div", null,
      kicker("Process Mining in eigener Sache"),
      h("p", { "class": "st-h2" }, "Das Ereignisprotokoll dieses Vortrags – erzeugt von Ihnen."),
      h("div", { "class": "proto" }, pm,
        h("div", null, h("div", { "class": "st-panel" }, h("p", { "class": "label" }, "Varianten"), vl),
          h("div", { "class": "kpi-row" },
            h("div", { "class": "st-kpi" }, h("div", { "class": "k" }, "Im Team"), h("div", { "class": "v" }, String(r.team))),
            h("div", { "class": "st-kpi" }, h("div", { "class": "k" }, "Live beim Film"), h("div", { "class": "v" }, String(r.liveFilm))),
            h("div", { "class": "st-kpi" }, h("div", { "class": "k" }, "Umentschieden"), h("div", { "class": "v" }, String(r.umentschieden.r1 + r.umentschieden.r2)))),
          h("p", { "class": "st-meta" }, "Nur Summen und Mediane, keine einzelnen Spuren. " + view.hinweis))));
  }

  // ------------------------------------------------------------ Zeichnen
  function stateKey() {
    var c = view.cue.id, sub = "";
    if (c === "film") {
      var t = view.filmAt ? (PM.clock.now() - view.filmAt) / 1000 : 999;
      sub = t < DUR + END_HOLD ? "run" : "after";
    }
    return c + ":" + sub + ":" + view.epoch;
  }
  function render() {
    if (!view) return;
    var key = stateKey();
    if (key === lastKey) { patch(); return; }
    lastKey = key;
    body.textContent = "";
    var c = view.cue.id;
    canvas.classList.toggle("quiet", c !== "lobby" && c !== "film");
    if (c === "lobby") body.appendChild(vLobby(false));
    else if (c === "film") body.appendChild(vLobby(true));
    else if (c === "r1-open") body.appendChild(vR1Open());
    else if (c === "r1-reveal") body.appendChild(vR1Reveal(true));
    else if (c === "r2-open") body.appendChild(vR2Open());
    else if (c === "r2-reveal") body.appendChild(vR2Reveal(true));
    else if (c === "protokoll") body.appendChild(vProto());
    timerTick();
  }
  // Neue Handys: Token fliegt vom QR-Code in die Team-Wand, dann leuchtet das Feld auf
  function patchWall(n) {
    var w = $("wall");
    if (!w) return;
    var on = Math.min(400, n), cells = w.children, qr = body.querySelector(".qr-frame"), s = scale();
    if (on < wallOn) {
      for (var i = on; i < 400; i++) cells[i].classList.remove("on", "pop");
    } else if (on > wallOn) {
      var animated = 0;
      for (var j = wallOn; j < on; j++) {
        (function (cell, k) {
          if (qr && animated < 24 && !FX.reduced) {
            animated += 1;
            FX.fly(FX.center(qr), FX.center(cell), { delay: k * 0.09, dur: 0.95, r: 8 * s, bend: -0.18, emoji: "📱",
              done: function () { cell.classList.add("on", "pop"); } });
          } else { cell.classList.add("on", "pop"); }
        })(cells[j], j - wallOn);
      }
    }
    wallOn = on;
  }
  function patch() {
    var c = view.cue.id;
    if (c === "lobby" || c === "film") {
      var n = view.devices, el = $("lobby-n"), prevOn = wallOn;
      if (el) FX.odometer(el, n);
      patchWall(n);
      var lc = $("lobby-count");
      var nw = lc && lc.querySelector(".n-wrap");
      if (nw && n > prevOn && prevOn < 400) FX.floatText(nw, "+" + (Math.min(n, 400) - prevOn));
    } else if (c === "r1-open") {
      setGauge(view.votes.q1, Math.max(view.devices, view.votes.q1));
    } else if (c === "r2-open") {
      var team = Math.max(view.devices, view.r2done);
      R2ids().forEach(function (id) { var e = $("c-" + id); if (e) e.textContent = String(view.votes[id]); });
      var f = $("done-fill"), dn = $("done-n");
      if (f) f.style.width = PM.pct(view.r2done, team) + "%";
      if (dn) dn.textContent = view.r2done + " / " + team + " fertig";
    }
  }
  function timerTick() {
    var el = $("timer-v");
    if (!el || !view) return;
    var at = view.cueAt && view.cueAt[view.cue.nr];
    var s = at ? Math.max(0, Math.floor((PM.clock.now() - at) / 1000)) : 0;
    el.textContent = Math.floor(s / 60) + ":" + PM.two(s % 60);
  }
  setInterval(timerTick, 500);

  if (!adminKey) setTimeout(function () { if (!adminKey) openKey(); }, 600);
  poll();
})();
