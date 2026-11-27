/* Bühne (Beamer): Lobby mit Team-Wand, Countdown + Film synchron zu den Handys, Live-Runden, Prüfberichte,
   Ereignisprotokoll des Raums. Steuerung: → / Leertaste / Bild↓ / Enter weiter, ← zurück, Ziffern + Enter springen,
   F Vollbild, K Schlüssel, R Film neu starten. */
(function () {
  "use strict";
  var h = PM.h, icon = PM.icon;
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $("canvas"), body = $("st-body"), foot = $("st-foot"), cueEl = $("st-cue"), nextEl = $("st-next"), hostEl = $("st-host"), teamEl = $("st-team");
  var filmEl = $("st-film"), video = $("st-video"), cdEl = $("st-cd"), flashEl = $("st-flash");
  var keyModal = $("keymodal"), keyForm = $("keyform"), keyInput = $("keyinput"), keyErr = $("keyerr");
  var ss = PM.store("session");
  var KEY_NAME = "pm-schluessel";
  var adminKey = ss.getItem(KEY_NAME) || "";
  var view = null, sv = 0, lastKey = "", wallOn = 0, confirmUntil = 0;
  var DUR = 25, END_HOLD = 4;
  var HOST = location.host, URL_TEXT = location.origin;
  hostEl.textContent = HOST;

  function fit() {
    var s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    canvas.style.transform = "translate(" + ((window.innerWidth - 1920 * s) / 2).toFixed(1) + "px," + ((window.innerHeight - 1080 * s) / 2).toFixed(1) + "px) scale(" + s.toFixed(5) + ")";
  }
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
    view = d; sv = d.sv;
    PM.clock.hint(d.now);
    teamEl.textContent = String(d.devices);
    render();
    updateFooter();
    filmTick();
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
    cdArc = PM.svgEl("circle", { cx: 220, cy: 220, r: 200, fill: "none", stroke: "#FDC300", "stroke-width": "16", "stroke-linecap": "round",
      "stroke-dasharray": CDC.toFixed(1), "stroke-dashoffset": "0" });
    var svg = PM.svgEl("svg", { viewBox: "0 0 440 440" }, PM.svgEl("circle", { cx: 220, cy: 220, r: 200, fill: "none", stroke: "#2B2C23", "stroke-width": "16" }), cdArc);
    cdNum = h("div", { "class": "num" }, "3");
    var phones = h("div", { "class": "phones", "aria-hidden": "true" });
    for (var i = 0; i < 9; i++) { var p = h("i"); cdPhones.push(p); phones.appendChild(p); }
    cdEl.appendChild(h("div", { "class": "k" }, "Gleichzeitig auf Leinwand und Handy"));
    cdEl.appendChild(h("div", { "class": "ring" }, svg, cdNum));
    cdEl.appendChild(phones);
    cdEl.appendChild(h("div", { "class": "t" }, "Gleich: Die Spur einer Rechnung.", h("br"), "Ihr Handy zeigt dazu, was das System mitschreibt."));
  })();
  var filmRaf = 0;
  function filmTick() {
    cancelAnimationFrame(filmRaf);
    if (!view || view.cue.id !== "film" || !view.filmAt) {
      cdEl.classList.add("hidden"); filmEl.classList.add("hidden"); canvas.classList.remove("filming");
      if (!video.paused) video.pause();
      return;
    }
    var t = (PM.clock.now() - view.filmAt) / 1000;
    if (t < 0) {
      cdEl.classList.remove("hidden"); filmEl.classList.remove("hidden"); filmEl.classList.remove("ended"); canvas.classList.add("filming");
      if (!video.paused) video.pause();
      if (video.currentTime > 0.05) { try { video.currentTime = 0; } catch (e) { /* egal */ } }
      var n = Math.min(3, Math.ceil(-t)), frac = (-t) - Math.floor(-t);
      if (cdNum.textContent !== String(n)) cdNum.textContent = String(n);
      cdArc.setAttribute("stroke-dashoffset", (CDC * (1 - frac)).toFixed(1));
      var lit = Math.round((1 - (-t) / 3) * cdPhones.length);
      cdPhones.forEach(function (p, i) { p.classList.toggle("on", i < lit); });
    } else if (t < DUR) {
      cdEl.classList.add("hidden"); filmEl.classList.remove("hidden"); filmEl.classList.remove("ended"); canvas.classList.add("filming");
      if (video.paused) { try { video.currentTime = t; } catch (e) { /* egal */ } var pr = video.play(); if (pr && pr.catch) pr.catch(function () {}); }
      else if (Math.abs(video.currentTime - t) > 0.35) { try { video.currentTime = t; } catch (e) { /* egal */ } }
    } else if (t < DUR + END_HOLD) {
      cdEl.classList.add("hidden"); filmEl.classList.remove("hidden"); filmEl.classList.add("ended"); canvas.classList.add("filming");
      if (!video.paused) video.pause();
      if (video.currentTime < DUR - 0.2) { try { video.currentTime = DUR - 0.05; } catch (e) { /* egal */ } }
    } else {
      cdEl.classList.add("hidden"); filmEl.classList.add("hidden"); canvas.classList.remove("filming");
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
    var r = 150, C = 2 * Math.PI * r, frac = total ? Math.min(1, n / total) : 0;
    var arc = PM.svgEl("circle", { cx: 165, cy: 165, r: r, fill: "none", stroke: "#FDC300", "stroke-width": "18", "stroke-linecap": "round",
      "class": "arc", id: "g-arc", "stroke-dasharray": C.toFixed(1), "stroke-dashoffset": (C * (1 - frac)).toFixed(1) });
    var svg = PM.svgEl("svg", { viewBox: "0 0 330 330" }, PM.svgEl("circle", { cx: 165, cy: 165, r: r, fill: "none", stroke: "#2B2C23", "stroke-width": "18" }), arc);
    return h("div", { "class": "st-panel gauge" },
      h("div", { "class": "ring" }, svg, h("div", { "class": "mid" }, h("span", { "class": "n", id: "g-n" }, String(n)), h("span", { "class": "of", id: "g-of" }, "von " + total + " im Team"))),
      h("div", { "class": "cap" }, caption));
  }
  function setGauge(n, total) {
    var arc = $("g-arc"), nn = $("g-n"), of = $("g-of");
    if (!arc) return;
    var C = 2 * Math.PI * 150, frac = total ? Math.min(1, n / total) : 0;
    arc.setAttribute("stroke-dashoffset", (C * (1 - frac)).toFixed(1));
    nn.textContent = String(n); of.textContent = "von " + total + " im Team";
  }
  function stBars(q, res, animate, small) {
    var wrap = h("div", { "class": "st-bars" });
    q.options.forEach(function (o, i) {
      var n = res.counts[o.id] || 0, p = PM.pct(n, res.n), exp = o.id === res.expected;
      var fill = h("span", { "class": "fill" }), val = h("span", { "class": "val" }, (animate ? 0 : p) + " %");
      wrap.appendChild(h("div", { "class": "st-bar" + (exp ? " exp" : "") },
        h("div", { "class": "top" }, h("span", { "class": "lab" }, o.label, exp ? h("span", { "class": "st-stamp" }, small ? "✓" : "✓ im Sinne der Arbeit") : null), val),
        h("div", { "class": "track" }, fill)));
      if (animate) setTimeout(function () { fill.style.width = p + "%"; countTo(val, p, 1800, " %"); }, 350 + i * 380);
      else { fill.style.transition = "none"; fill.style.width = p + "%"; }
    });
    return wrap;
  }
  function kicker(text, live) { return h("p", { "class": "st-kicker" }, live ? h("span", { "class": "live-dot" }) : null, text); }
  function late() {
    return h("div", { "class": "st-panel late" }, h("div", { "class": "qr" }, PM.qrSvg(URL_TEXT).firstChild),
      h("p", null, h("b", null, "Noch nicht dabei?"), h("br"), "Scannen – die Runde läuft noch."));
  }

  // ------------------------------------------------------------ Ansichten
  function vLobby(after) {
    var n = view.devices;
    return h("div", { "class": "lobby" },
      h("div", { "class": "lobby-l" },
        kicker(after ? "Gleich · Auftrag 1 von 2" : "Gleich live · Seminar Controlling", true),
        h("h1", { "class": "st-h1" }, after ? "Gleich sind Sie gefragt: Was kostet dieser Fall?" : "Werden Sie Teil des Controlling-Teams."),
        h("p", { "class": "st-lead" }, after ? "Noch nicht im Team? Jetzt scannen – Ihr Handy meldet sich, sobald die Runde startet."
          : "QR-Code scannen – anonym, ohne Login. Gleich läuft der Film auf der Leinwand und gleichzeitig auf Ihrem Handy."),
        h("div", { "class": "lobby-count" }, h("span", { "class": "n", id: "lobby-n" }, String(n)),
          h("span", { "class": "t" }, "im Team", h("span", null, "jedes Feld ein Handy"))),
        wall(n)),
      h("div", { "class": "lobby-r" }, qrBlock(),
        h("div", { "class": "qr-cap" }, h("div", { "class": "url" }, HOST), h("div", { "class": "sub" }, "Ataberk Güner · Seminar Controlling · HS Pforzheim"))));
  }

  function vR1Open() {
    var q = Q("q1"), k = q.kontext, n = view.votes.q1, team = Math.max(view.devices, n);
    return h("div", { "class": "round" },
      h("div", { "class": "round-l" },
        kicker("Auftrag 1 von 2 · Runde läuft", true),
        h("div", { "class": "st-doc" },
          h("div", { "class": "st-doc-head" }, h("b", null, "Beleg 4711"), h("span", null, q.kennzeichnung)),
          h("table", null, h("tbody", null, k.tabelle.map(function (r) { return h("tr", null, h("td", null, r[0]), h("td", null, r[1])); }))),
          h("div", { "class": "st-chips" }, k.abgeleitet.split(" · ").map(function (c) { return h("span", { "class": "st-chip" }, c); }))),
        h("span", { "class": "st-rate" }, k.kostensatz),
        h("p", { "class": "st-q" }, q.text),
        h("div", { "class": "st-opts" }, q.options.map(function (o, i) {
          return h("div", { "class": "st-opt" }, h("span", { "class": "key" }, "ABC"[i]), h("span", { "class": "lab" }, o.label));
        }))),
      h("div", { "class": "round-r" },
        gauge(n, team, h("span", null, "Stimmen eingegangen · ", h("b", null, "Ergebnis erst bei der Auflösung"))),
        h("div", { "class": "st-panel timer" }, icon("clock"), h("span", { id: "timer-v" }, "0:00")),
        late()));
  }

  function vR1Reveal(animate) {
    var q = Q("q1"), res = view.results.q1;
    return h("div", { "class": "reveal" },
      h("div", null, kicker("Prüfbericht · Runde 1"), h("p", { "class": "st-h2" }, q.text), stBars(q, res, animate)),
      h("div", null, h("div", { "class": "st-explain" }, res.explain),
        h("p", { "class": "st-meta" }, res.n + (res.n === 1 ? " Stimme · " : " Stimmen · ") + view.hinweis)));
  }

  function vR2Open() {
    var ids = R2ids(), team = Math.max(view.devices, view.r2done);
    var q0 = Q(ids[0]);
    var fill = h("span", { "class": "fill", id: "done-fill" });
    fill.style.width = PM.pct(view.r2done, team) + "%";
    return h("div", null,
      kicker("Auftrag 2 von 2 · Runde läuft", true),
      h("p", { "class": "st-h2" }, "Was folgt aus diesen drei Befunden? Entscheiden Sie für jeden einzeln."),
      h("div", { "class": "r2" }, ids.map(function (id) {
        var q = Q(id);
        return h("div", { "class": "find" }, h("span", { "class": "k" }, q.label + " · hypothetisch"), h("p", null, q.text),
          h("div", { "class": "cnt" }, h("b", { id: "c-" + id }, String(view.votes[id])), "Entscheidungen"));
      })),
      h("div", { "class": "r2-foot" },
        h("div", { "class": "legend" }, q0.options.map(function (o) { return h("span", null, icon(R2ICON[o.id] || "check"), o.label); })),
        h("div", { "class": "st-panel done-bar" }, h("span", { "class": "track" }, fill),
          h("span", { "class": "n", id: "done-n" }, view.r2done + " / " + team + " fertig"))));
  }

  function vR2Reveal(animate) {
    var ids = R2ids();
    return h("div", null,
      kicker("Prüfbericht · Runde 2"),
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
      var hgt = Math.round(n / max * 92);
      if (animate) setTimeout(function () { bar.style.height = hgt + "px"; }, 600 + i * 120);
      else { bar.style.transition = "none"; bar.style.height = hgt + "px"; }
      return h("div", { "class": "col" + (i === 4 ? " top" : "") }, h("span", { "class": "n" }, String(n)), bar, h("span", { "class": "l" }, i + " von 4"));
    }));
    return h("div", { "class": "st-panel bilanz" },
      h("div", null, h("h3", null, "Team-Bilanz"), h("p", null, total + " Handys mit mindestens einer Antwort. Ihre persönliche Bilanz steht jetzt als Beleg auf Ihrem Handy.")),
      histo);
  }

  function vProto() {
    var r = view.raum || { team: 0, r1: 0, r2all: 0, r2any: 0, liveFilm: 0, variants: { "J-R1-R2": 0, "J-R1": 0, "J-R2": 0, J: 0 }, median_r1: null, median_r2: null, umentschieden: { r1: 0, r2: 0 } };
    var V = r.variants, team = Math.max(1, r.team);
    var W = 1080, NW = 210, NY = 200, xs = [0, 290, 580, 870];
    var both = V["J-R1-R2"], onlyR1 = V["J-R1"], onlyR2 = V["J-R2"], none = V.J;
    var nR1 = both + onlyR1, nR2 = both + onlyR2;
    function sw(n) { return Math.max(3, Math.min(18, 3 + 15 * n / team)); }
    var svg = PM.svgEl("svg", { viewBox: "0 0 " + W + " 640", "aria-hidden": "true" },
      PM.svgEl("defs", {}, PM.svgEl("marker", { id: "pm-ar", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "26", markerHeight: "26", markerUnits: "userSpaceOnUse", orient: "auto" },
        PM.svgEl("path", { d: "M0 0 L10 5 L0 10 z", fill: "#FDC300" }))));
    var labels = [];
    function edge(d, n, delay, thin) {
      if (!n) return;
      var p = PM.svgEl("path", { d: d, "class": "pm-edge pm-draw" + (thin ? " thin" : ""), "stroke-width": sw(n).toFixed(1) });
      if (!thin) p.setAttribute("marker-end", "url(#pm-ar)");
      p.style.animationDelay = delay + "s";
      svg.appendChild(p);
    }
    function lab(x, y, html, delay) {
      var el = h("div", { "class": "pm-lab" }, html);
      el.style.left = x + "px"; el.style.top = y + "px"; el.style.animationDelay = delay + "s";
      labels.push(el);
    }
    var cy = NY + 62;
    // Hauptpfad
    edge("M" + (xs[0] + NW) + " " + cy + " L" + xs[1] + " " + cy, nR1, 0.5);
    edge("M" + (xs[1] + NW) + " " + cy + " L" + xs[2] + " " + cy, both, 0.9);
    edge("M" + (xs[2] + NW) + " " + cy + " L" + xs[3] + " " + cy, nR2, 1.3);
    if (nR1) lab(xs[0] + NW + 8, cy - 52, [h("b", null, String(nR1))], 0.8);
    if (both) lab(xs[1] + NW + 8, cy - 52, [h("b", null, String(both))], 1.2);
    if (nR2) lab(xs[2] + NW + 8, cy - 52, [h("b", null, String(nR2))], 1.6);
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
      lab(xs[a[0]] + 34, ty - 128, ["↺ ", h("b", null, a[1] + "×"), " umentschieden"], 1.8);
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
    if (c === "lobby") body.appendChild(vLobby(false));
    else if (c === "film") body.appendChild(vLobby(true));
    else if (c === "r1-open") body.appendChild(vR1Open());
    else if (c === "r1-reveal") body.appendChild(vR1Reveal(true));
    else if (c === "r2-open") body.appendChild(vR2Open());
    else if (c === "r2-reveal") body.appendChild(vR2Reveal(true));
    else if (c === "protokoll") body.appendChild(vProto());
    timerTick();
  }
  function patch() {
    var c = view.cue.id;
    if (c === "lobby" || c === "film") {
      var n = view.devices, el = $("lobby-n"), w = $("wall");
      if (el) el.textContent = String(n);
      if (w) {
        var on = Math.min(400, n), cells = w.children;
        for (var i = 0; i < 400; i++) {
          var lit = i < on;
          if (lit && !cells[i].classList.contains("on")) { cells[i].classList.add("on"); cells[i].classList.add("pop"); }
          if (!lit && cells[i].classList.contains("on")) cells[i].classList.remove("on", "pop");
        }
        wallOn = on;
      }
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
