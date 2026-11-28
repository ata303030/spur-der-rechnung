/* Handy: Team-Ausweis, Film als zweiter Bildschirm, Live-Runden mit Einblendung, Verlauf, Beleg und eigene Spur. */
(function () {
  "use strict";
  var h = PM.h, icon = PM.icon;
  var $ = function (id) { return document.getElementById(id); };
  var app = $("app"), net = $("net"), toastEl = $("toast"), filmLayer = $("filmlayer"), teamCount = $("teamcount"), teamPill = $("teampill");
  var story = $("storybar");
  var tabLive = $("tab-live"), tabVerlauf = $("tab-verlauf");
  var ls = PM.store("local");
  var TOKEN_KEY = "pm-geraet";
  var token = ls.getItem(TOKEN_KEY);
  if (!token || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) { token = PM.randomToken(); ls.setItem(TOKEN_KEY, token); }

  var FILMDUR = PMFilm.DUR;
  var view = null, pv = 0, epoch = null;
  var pending = {}, sending = {};
  var r2step = 0;
  var tab = "live";
  var ctrl = null, backoff = 0, timer = null;
  var lastKey = "", freshVote = null, seenItems = 0, verlaufSig = "", spurSig = "";
  var punched = null, wakeLock = null;
  var celebrated = {}, printedFor = null;

  function setNet(ok) { net.classList.toggle("hidden", !!ok); }
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.remove("hidden");
    clearTimeout(toast._t); toast._t = setTimeout(function () { toastEl.classList.add("hidden"); }, 3400);
  }
  function buzz(p) { if (punched) FX.buzz(p); }
  function pad3(n) { n = String(n || 0); while (n.length < 3) n = "0" + n; return n; }

  // ------------------------------------------------------------ Uhr
  PM.clock.sync(5);
  setInterval(function () { PM.clock.sync(3); }, 120000);

  // ------------------------------------------------------------ Verbindung
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(function () { poll(false); }, ms); }
  function poll(now) {
    if (ctrl) ctrl.abort();
    var c = new AbortController(); ctrl = c;
    var shortWait = !view || view.cue.id === "lobby" || view.cue.id === "film";
    var url = "/api/state?d=" + encodeURIComponent(token) + "&pv=" + (now ? 0 : pv) + (now ? "&now=1" : "") + (shortWait ? "&w=6" : "");
    var to = setTimeout(function () { c.abort(); }, 35000);
    fetch(url, { cache: "no-store", signal: c.signal })
      .then(function (r) { return r.json().then(function (b) { return { status: r.status, body: b }; }); })
      .then(function (res) {
        clearTimeout(to);
        if (ctrl !== c) return;
        ctrl = null;
        if (res.status !== 200) throw new Error("status");
        setNet(true); backoff = 0;
        apply(res.body);
        schedule(0);
      })
      .catch(function () {
        clearTimeout(to);
        if (ctrl !== c && ctrl !== null) return;   // bewusst neu gestartet
        ctrl = null;
        setNet(false);
        backoff = Math.min(5000, backoff ? backoff * 2 : 1000);
        schedule(backoff);
      });
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) { poll(true); PM.clock.sync(3); if (punched) lockScreenOn(); }
  });
  window.addEventListener("online", function () { poll(true); flushPending(); });

  function apply(v) {
    var epochChanged = epoch && v.epoch !== epoch;
    if (epochChanged) { pending = {}; r2step = 0; filmCtl.closedFor = 0; seenItems = 0; celebrated = {}; printedFor = null; }
    var prevCue = view ? view.cue.id : null, prevTeam = view && !epochChanged ? view.team : null;
    var cueChanged = !view || prevCue !== v.cue.id || epochChanged;
    PM.clock.hint(v.now);
    var me = Object.assign({}, v.me || {});
    Object.keys(pending).forEach(function (q) { me[q] = pending[q]; });
    v.me = me;
    epoch = v.epoch; pv = v.pv; view = v;
    punched = ls.getItem("pm-stempel-" + epoch);
    teamCount.textContent = v.team + " im Team";
    if (prevTeam !== null && v.team > prevTeam) FX.bump(teamPill);
    var rendered = false;
    if (cueChanged) {
      if (v.cue.id === "r2-open") r2step = firstOpenStep();
      if (["r1-open", "r2-open", "r1-reveal", "r2-reveal", "protokoll"].indexOf(v.cue.id) >= 0 && prevCue !== null) {
        setTab("live", true);
        rendered = true;
        if (v.cue.id === "r1-open" || v.cue.id === "r2-open") {
          if (filmCtl.on) closeFilm(false, false);       // auch eine Wiederholung des Intros macht Platz für die Runde
          buzz([40, 70, 40]);
          roundIntro(v);
        }
      }
      if (v.cue.id === "film") PM.clock.sync(3);
    }
    checkFilm();
    if (!rendered) render();
    updateStory();
    flushPending();
  }

  // Rundenstart: ganzer Bildschirm wird gelb – auf allen Handys im Raum gleichzeitig
  function roundIntro(v) {
    if (v.full || filmCtl.on) return;
    var at = v.cueAt && v.cueAt[v.cue.nr];
    if (!at || PM.clock.now() - at > 8000) return;
    var r1 = v.cue.id === "r1-open", t = v.titles || {};
    FX.takeover({ kicker: r1 ? "Auftrag 1 von 2" : "Auftrag 2 von 2", bigText: r1 ? "1" : "2",
      title: r1 ? (t.r1 || "Was kostet dieser Fall?") : (t.r2 || "Handeln, erst prüfen oder Modell anpassen?") });
  }

  // ------------------------------------------------------------ Abstimmen
  function vote(qid, opt) {
    var isNew = view.me[qid] !== opt;
    if (isNew) freshVote = qid + ":" + opt;
    view.me[qid] = opt;
    pending[qid] = opt;
    render();
    send(qid);
    buzz(18);
    if (isNew) {
      var b = app.querySelector('button.opt[data-q="' + qid + '"][data-o="' + opt + '"]');
      if (b) FX.burst(b, { fx: 0.84, count: 20, power: 6.5, life: 1.3 });
    }
  }
  function flushPending() { Object.keys(pending).forEach(send); }
  function send(qid) {
    if (sending[qid] || !pending[qid]) return;
    var opt = pending[qid];
    sending[qid] = true;
    PM.fetchJson("/api/vote", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ d: token, q: qid, c: opt })
    }, 8000).then(function (res) {
      sending[qid] = false;
      if (res.status === 200) {
        setNet(true);
        if (pending[qid] === opt) delete pending[qid];
        var me = Object.assign({}, res.body.me || {});
        Object.keys(pending).forEach(function (q) { me[q] = pending[q]; });
        if (view) view.me = me;
        render();
        if (pending[qid]) send(qid);
      } else if (res.status === 409) {
        delete pending[qid];
        toast("Diese Runde ist bereits geschlossen.");
        poll(true);
      } else if (res.status === 403) {
        delete pending[qid];
        if (view) view.full = true;
        render();
      } else {
        delete pending[qid];
        toast("Das hat nicht geklappt. Bitte noch einmal tippen.");
        render();
      }
    }, function () {
      sending[qid] = false;
      setNet(false);
      render();
      setTimeout(function () { send(qid); }, 1500);
    });
  }

  // ------------------------------------------------------------ Einstempeln (Vibration + Bildschirm an)
  function lockScreenOn() {
    try {
      if (navigator.wakeLock && !wakeLock) navigator.wakeLock.request("screen").then(function (l) {
        wakeLock = l; l.addEventListener("release", function () { wakeLock = null; });
      }, function () {});
    } catch (e) { /* egal */ }
  }
  function punch() {
    var first = !punched;
    if (first) { punched = String(Date.now()); ls.setItem("pm-stempel-" + epoch, punched); }
    lockScreenOn();
    buzz([30, 50, 30]);
    var field = app.querySelector(".badge-card .stamp-field"), btn = $("punch");
    if (first && field && !field.querySelector(".stamp")) {
      var st = stampEl();
      field.textContent = "";
      field.appendChild(st);
      setTimeout(function () { FX.burst(st, { count: 28, power: 7.5, life: 1.6 }); }, 170);
    }
    if (btn) btn.replaceWith(punchButton());
  }
  function stampEl() { return h("div", { "class": "stamp" }, "EINGESTEMPELT", h("small", null, PM.fmtTime(parseInt(punched, 10), false) + " Uhr")); }
  function punchButton() {
    return punched ? h("button", { type: "button", "class": "btn primary done", id: "punch", onclick: punch }, icon("check"), "Eingestempelt – Bildschirm bleibt an")
      : h("button", { type: "button", "class": "btn primary", id: "punch", onclick: punch }, icon("clock"), "Einstempeln");
  }

  // ------------------------------------------------------------ Film (zweiter Bildschirm)
  var filmCtl = { on: false, mode: null, obj: null, raf: 0, closedFor: 0, beat: 0, t0: 0, cd: null, host: null };
  function filmT() {
    if (filmCtl.mode === "replay") return (performance.now() - filmCtl.t0) / 1000;
    return (PM.clock.now() - view.filmAt) / 1000;
  }
  function wantLiveFilm() {
    return !!(view && !view.full && view.cue.film && view.filmAt && filmCtl.closedFor !== view.filmAt &&
      (PM.clock.now() - view.filmAt) / 1000 < FILMDUR + 0.8);
  }
  function checkFilm() {
    if (filmCtl.mode === "replay") return;
    if (wantLiveFilm()) { if (!filmCtl.on) openFilm("live"); }
    else if (filmCtl.on) closeFilm(false, false);
  }
  setInterval(checkFilm, 400);

  function countdownEl() {
    var r = 88, C = 2 * Math.PI * r;
    var ring = PM.svgEl("circle", { cx: 100, cy: 100, r: r, fill: "none", stroke: "#FDC300", "stroke-width": "10", "stroke-linecap": "round",
      "stroke-dasharray": C.toFixed(1), "stroke-dashoffset": "0" });
    var svg = PM.svgEl("svg", { viewBox: "0 0 200 200" },
      PM.svgEl("circle", { cx: 100, cy: 100, r: r, fill: "#FFFFFF", stroke: "#E7E4D8", "stroke-width": "10" }), ring);
    var num = h("div", { "class": "cd-num" }, "3");
    var el = h("div", { "class": "countdown" },
      h("div", { "class": "cd-k" }, "Gleichzeitig auf Leinwand und Handy"),
      h("div", { "class": "cd-ring" }, svg, num),
      h("div", { "class": "cd-txt" }, "Gleich läuft der Film – Ihr Handy zeigt, was das System mitschreibt."));
    return { el: el, ring: ring, num: num, C: C };
  }
  function fitFilm() {
    if (!filmCtl.host) return;
    var s = Math.min(window.innerWidth / 360, window.innerHeight / 640);
    filmCtl.host.style.width = "360px"; filmCtl.host.style.height = "640px";
    filmCtl.host.style.transform = "scale(" + s.toFixed(4) + ")";
  }
  window.addEventListener("resize", fitFilm);
  function openFilm(mode) {
    filmCtl.mode = mode; filmCtl.on = true;
    filmCtl.t0 = performance.now();
    filmLayer.textContent = "";
    filmCtl.host = h("div", { "class": "film-host" });
    filmCtl.obj = PMFilm.create(filmCtl.host, { nr: view && view.nr });
    filmCtl.cd = countdownEl();
    filmLayer.appendChild(filmCtl.host);
    filmLayer.appendChild(filmCtl.cd.el);
    filmLayer.appendChild(h("button", { type: "button", "class": "film-close", "aria-label": "Film schließen", onclick: function () { closeFilm(true, false); } }, icon("x")));
    filmLayer.classList.remove("hidden");
    fitFilm();
    var t = filmT();
    filmCtl.beat = 0;
    while (filmCtl.beat < PMFilm.BEATS.length && PMFilm.BEATS[filmCtl.beat] < t) filmCtl.beat += 1;
    loop();
  }
  function loop() {
    if (!filmCtl.on) return;
    var t = filmT();
    if (t < 0) {
      filmCtl.cd.el.classList.remove("hidden");
      var n = Math.min(3, Math.ceil(-t));
      if (filmCtl.cd.num.textContent !== String(n)) { filmCtl.cd.num.textContent = String(n); FX.bump(filmCtl.cd.num); buzz(20); }
      var frac = (-t) - Math.floor(-t);
      filmCtl.cd.ring.setAttribute("stroke-dashoffset", (filmCtl.cd.C * (1 - frac)).toFixed(1));
    } else {
      filmCtl.cd.el.classList.add("hidden");
      filmCtl.obj.render(t);
      while (filmCtl.beat < PMFilm.BEATS.length && t >= PMFilm.BEATS[filmCtl.beat]) {
        if (t - PMFilm.BEATS[filmCtl.beat] < 0.3) buzz(25);
        filmCtl.beat += 1;
      }
      if (t >= FILMDUR + 0.6) { closeFilm(false, true); return; }
    }
    filmCtl.raf = requestAnimationFrame(loop);
  }
  function closeFilm(byUser, ended) {
    cancelAnimationFrame(filmCtl.raf);
    if (filmCtl.mode === "live" && view) filmCtl.closedFor = view.filmAt;
    var wasLive = filmCtl.mode === "live";
    filmCtl.on = false; filmCtl.mode = null; filmCtl.host = null;
    filmLayer.classList.add("hidden"); filmLayer.textContent = "";
    if (ended && wasLive) toast("↑ Blick nach vorn – gleich sind Sie gefragt.");
    lastKey = "";
    render();
  }
  function replayFilm() { openFilm("replay"); }

  // ------------------------------------------------------------ Hilfen
  function q(id) { return (view.questions || []).filter(function (x) { return x.id === id; })[0]; }
  function optLabel(question, id) {
    var o = question && question.options.filter(function (x) { return x.id === id; })[0];
    return o ? o.label : "–";
  }
  function r2ids() { return (view.questions || []).filter(function (x) { return x.round === 2; }).map(function (x) { return x.id; }); }
  function firstOpenStep() {
    var ids = r2ids();
    for (var i = 0; i < ids.length; i++) if (!view.me[ids[i]]) return i;
    return ids.length;
  }
  function statusLine(qid) {
    if (pending[qid]) return h("p", { "class": "status wait" }, "Wird gesendet … Ihre Wahl bleibt gespeichert.");
    if (view.me[qid]) return h("p", { "class": "status ok" }, icon("check"), h("span", null, "Gebucht. Bis zum Ende der Runde können Sie noch ändern."));
    return h("p", { "class": "status" }, "Bitte antippen.");
  }
  var R2ICON = { handeln: "bolt", pruefen: "search", modell: "sliders" };

  // Konfetti nur einmal je Auflösung (nicht bei jedem Tab-Wechsel)
  function celebrate(tag, el, hit, big) {
    var key = epoch + ":" + tag;
    if (celebrated[key]) return;
    celebrated[key] = true;
    if (!hit) return;
    setTimeout(function () {
      if (!el.isConnected || tab !== "live") return;
      if (big) FX.rain({ count: 130 });
      else FX.burst(el, { count: 46, power: 10, fy: 0.1, spread: 2.2, angle: -Math.PI / 2, life: 2.3 });
      buzz([30, 40, 70]);
    }, big ? 2150 : 1500);
  }

  function bars(question, result, mine, animate) {
    var total = result.n;
    var list = h("div", { "class": "bars" });
    question.options.forEach(function (o, i) {
      var n = result.counts[o.id] || 0, p = PM.pct(n, total);
      var isExp = o.id === result.expected, isMine = o.id === mine;
      var fill = h("span", { "class": "fill" + (isExp ? " exp" : "") });
      var val = h("span", { "class": "bar-val" }, (animate ? 0 : p) + " % (" + n + ")");
      list.appendChild(h("div", { "class": "bar" },
        h("div", { "class": "bar-top" },
          h("span", { "class": "bar-label" }, o.label, isMine ? h("span", { "class": "mine" }, " · Ihre Wahl") : null), val),
        h("div", { "class": "track" }, fill),
        isExp ? h("div", { "class": "exp-note" }, "✓ im Sinne der Arbeit") : null));
      if (animate) {
        setTimeout(function () {
          fill.style.width = p + "%";
          var t0 = performance.now();
          (function step(t) {
            var k = Math.min(1, (t - t0) / 1300);
            val.textContent = Math.round(p * (1 - Math.pow(1 - k, 3))) + " % (" + n + ")";
            if (k < 1) requestAnimationFrame(step);
          })(t0);
        }, 120 + i * 160);
      } else {
        fill.style.transition = "none"; fill.style.width = p + "%";
      }
    });
    return list;
  }
  function mineLine(question, result) {
    var m = view.me[question.id];
    if (!m) return h("p", { "class": "mine-line no" }, "Sie haben hier nicht getippt.");
    var ok = m === result.expected;
    return h("p", { "class": "mine-line " + (ok ? "ok" : "no") },
      "Ihre Wahl: " + optLabel(question, m) + (ok ? " – im Sinne der Arbeit" : " – laut Arbeit nicht die passende Antwort"));
  }

  // ------------------------------------------------------------ Tabs
  function setTab(t, quiet) {
    tab = t;
    tabLive.classList.toggle("on", t === "live");
    tabVerlauf.classList.toggle("on", t === "verlauf");
    if (!quiet) window.scrollTo(0, 0);
    render();
  }
  tabLive.addEventListener("click", function () { setTab("live"); });
  tabVerlauf.addEventListener("click", function () { setTab("verlauf"); });

  // ------------------------------------------------------------ Darstellung
  function render() {
    if (!view) return;
    var key = tab + ":" + view.cue.id + ":" + view.epoch + ":" + (view.cue.id === "r2-open" ? r2step : "") + ":" + (view.full ? 1 : 0);
    var animate = key !== lastKey;
    lastKey = key;
    if (!animate && tab === "live" && !view.full && patch()) { updateVerlaufDot(); freshVote = null; return; }
    app.classList.toggle("no-anim", !animate);
    var y = window.scrollY;
    app.textContent = "";
    if (view.full) app.appendChild(viewFull());
    else if (tab === "verlauf") app.appendChild(viewVerlauf(animate));
    else {
      var id = view.cue.id;
      if (id === "lobby") app.appendChild(viewLobby());
      else if (id === "film") app.appendChild(viewAfterFilm());
      else if (id === "r1-open") app.appendChild(viewR1Open());
      else if (id === "r1-reveal") app.appendChild(viewR1Reveal(animate));
      else if (id === "r2-open") app.appendChild(viewR2Open());
      else app.appendChild(viewFinal(animate));
    }
    if (!animate) window.scrollTo(0, y);
    updateVerlaufDot();
    freshVote = null;
  }

  // Kleine Aktualisierungen ohne Neuaufbau (keine flackernden Animationen)
  function patch() {
    var id = view.cue.id;
    if (id === "lobby" || id === "film") {
      var tc = app.querySelector(".team-card");
      if (tc) { updateTeam(tc); return true; }
      return false;
    }
    if (id === "r1-open") return patchRound("q1");
    if (id === "r1-reveal") return !!app.querySelector(".bars");
    if (id === "r2-open" && r2step < r2ids().length) return patchRound(r2ids()[r2step]);
    if (view.cue.final) {
      var slot = app.querySelector(".spur-slot");
      if (!slot) return false;
      var sig = spurOpen() ? "open" : "closed";
      if (sig !== spurSig) {
        spurSig = sig;
        var a = spurCard(), b = raumCard(), rs = app.querySelector(".raum-slot");
        if (a) slot.replaceWith(a);
        if (b && rs) rs.replaceWith(b);
      }
      return true;
    }
    return false;
  }
  function patchRound(qid) {
    var btns = app.querySelectorAll('button.opt[data-q="' + qid + '"]');
    if (!btns.length) return false;
    Array.prototype.forEach.call(btns, function (b) {
      var o = b.getAttribute("data-o"), chosen = view.me[qid] === o;
      if (b.classList.contains("chosen") !== chosen) {
        b.classList.toggle("chosen", chosen);
        b.setAttribute("aria-pressed", chosen ? "true" : "false");
        b.removeChild(b.lastChild);
        b.appendChild(chosen ? h("span", { "class": "opt-stamp fresh" }, "GEBUCHT") : h("span", { "class": "opt-go" }, "Buchen"));
      }
    });
    var st = app.querySelector(".status");
    if (st) st.replaceWith(statusLine(qid));
    return true;
  }

  function viewFull() {
    return h("section", { "class": "card center" }, h("h1", null, "Der Raum ist voll"),
      h("p", { "class": "lead" }, "Es können höchstens 400 Geräte mitmachen. Bitte verfolgen Sie die Runden auf der Leinwand."));
  }

  function badge() {
    var nr = pad3(view.nr);
    var card = h("section", { "class": "badge-card", "aria-label": "Team-Ausweis Nummer " + nr },
      PM.guilloche(),
      h("div", { "class": "badge-slot" }),
      h("div", { "class": "badge-band" }, h("span", null, "Controlling-Team · Ausweis"), PM.wing()),
      h("div", { "class": "badge-main" },
        h("div", null, h("div", { "class": "badge-nr-k" }, "Team-Nr."), h("div", { "class": "badge-nr num" }, nr)),
        h("dl", { "class": "badge-dl" },
          h("dt", null, "Einsatz"), h("dd", null, "Process Mining im Controlling"),
          h("dt", null, "Ausgestellt"), h("dd", { "class": "mono" }, PM.fmtTime(view.joinedAt)),
          h("dt", null, "Status"), h("dd", null, "anonym · ohne Login"))),
      h("div", { "class": "badge-foot" },
        h("div", { "class": "badge-code" }, PM.barcode(token), h("span", null, "PM-" + nr + "-4711")),
        h("div", { "class": "stamp-field" }, punched ? stampEl() : h("span", null, "Stempelfeld"))),
      h("div", { "class": "badge-holo" }));
    FX.tilt(card);
    return h("div", { "class": "badge-wrap" }, card);
  }

  function teamTxt(n) {
    return h("div", { "class": "team-txt" }, n === 1 ? "Person im Controlling-Team" : "Personen im Controlling-Team",
      h("small", null, n === 1 ? "Sie sind die erste – die Leinwand zählt mit." : "Die Leinwand zählt mit."));
  }
  function dotsEl(n, prevN) {
    var show = Math.min(n, 60), prev = prevN === null ? show : Math.min(prevN, 60);
    var dots = h("div", { "class": "team-dots", "aria-hidden": "true" });
    for (var i = 1; i <= Math.max(show, 12); i++) {
      var cls = i <= show ? (i === view.nr ? "on me" : "on") : "";
      if (i <= show && i > prev) cls += " pop";
      dots.appendChild(h("i", { "class": cls }));
    }
    if (n > 60) dots.appendChild(h("span", { "class": "more" }, "+" + (n - 60)));
    return dots;
  }
  function teamWall() {
    var n = view.team || 0;
    var num = h("span", { "class": "team-num" });
    FX.odometer(num, n);
    var card = h("section", { "class": "card team-card", "data-n": String(n) },
      h("span", { "class": "team-num-wrap" }, num), teamTxt(n), dotsEl(n, null));
    return card;
  }
  function updateTeam(card) {
    var prevN = parseInt(card.getAttribute("data-n"), 10) || 0, n = view.team || 0;
    if (prevN === n) return;
    FX.odometer(card.querySelector(".team-num"), n);
    card.querySelector(".team-dots").replaceWith(dotsEl(n, prevN));
    card.querySelector(".team-txt").replaceWith(teamTxt(n));
    if (n > prevN) FX.floatText(card, "+" + (n - prevN));
    card.setAttribute("data-n", String(n));
  }

  function stepLi(ic, title, sub) {
    return h("li", null, h("span", { "class": "si" }, icon(ic)), h("div", null, h("b", null, title), h("small", null, sub)));
  }
  function viewLobby() {
    return h("div", null,
      h("div", { "class": "hero" },
        h("p", { "class": "eyebrow" }, h("span", { "class": "live-dot" }), "Live · Seminar Controlling"),
        h("h1", null, "Willkommen im ", h("span", { "class": "hl" }, "Controlling-Team"), ".")),
      badge(),
      punchButton(),
      h("section", { "class": "card" },
        h("p", { "class": "label" }, "So läuft es"),
        h("ol", { "class": "steps3" },
          stepLi("film", "Der Film", "läuft auf der Leinwand – und gleichzeitig hier"),
          stepLi("bolt", "Auftrag 1", "eine Frage · nur Tippen"),
          stepLi("sliders", "Auftrag 2", "drei Befunde · nur Tippen")),
        h("p", { "class": "small-note" }, "Lassen Sie diese Seite offen. Ihr Handy meldet sich, wenn Sie gefragt sind.")),
      teamWall());
  }

  function viewAfterFilm() {
    var running = view.filmAt && (PM.clock.now() - view.filmAt) / 1000 < FILMDUR;
    return h("div", null,
      h("section", { "class": "card" },
        h("p", { "class": "label" }, running ? "Film läuft" : "Film · Die Spur einer Rechnung"),
        h("h2", null, running ? "Der Film läuft gerade auf der Leinwand." : "Gleich: Auftrag 1."),
        h("p", { "class": "lead" }, running ? "Tippen Sie auf „Ansehen“, um den zweiten Bildschirm wieder zu öffnen."
          : "Ihr Handy meldet sich, sobald die Runde startet. Bis dahin finden Sie unter „Verlauf“ den Fahrplan des Vortrags."),
        h("button", { type: "button", "class": "btn wide", id: "replay", onclick: running ? function () { filmCtl.closedFor = 0; checkFilm(); } : replayFilm },
          icon(running ? "play" : "replay"), running ? "Ansehen" : "Intro noch einmal ansehen")),
      badgeMini(),
      teamWall());
  }
  function badgeMini() {
    return h("section", { "class": "card" },
      h("p", { "class": "label" }, "Ihr Ausweis"),
      h("p", { "class": "lead" }, "Team-Nr. ", h("b", { "class": "mono" }, pad3(view.nr)), " · ausgestellt ", h("span", { "class": "mono" }, PM.fmtTime(view.joinedAt))));
  }

  function missionHead(n, tagText) {
    return h("div", { "class": "mission-head" }, h("span", { "class": "live-dot" }), "Auftrag " + n + " von 2",
      h("span", { "class": "tag" }, tagText));
  }

  function optButton(question, o, i, keyContent, onTap) {
    var chosen = view.me[question.id] === o.id;
    return h("button", {
      type: "button", "class": "opt" + (chosen ? " chosen" : ""), "aria-pressed": chosen ? "true" : "false",
      "data-q": question.id, "data-o": o.id, onclick: onTap
    }, h("span", { "class": "opt-key" }, keyContent), h("span", { "class": "opt-label" }, o.label),
      chosen ? h("span", { "class": "opt-stamp" + (freshVote === question.id + ":" + o.id ? " fresh" : "") }, "GEBUCHT")
        : h("span", { "class": "opt-go" }, "Buchen"));
  }

  function viewR1Open() {
    var question = q("q1"), k = question.kontext;
    return h("section", { "class": "card mission" },
      missionHead(1, "Runde läuft"),
      h("div", { "class": "doc" },
        h("div", { "class": "doc-head" }, h("b", null, "Beleg 4711"), h("span", null, question.kennzeichnung)),
        h("table", null, h("tbody", null, k.tabelle.map(function (r) { return h("tr", null, h("td", null, r[0]), h("td", null, r[1])); }))),
        h("div", { "class": "chips" }, k.abgeleitet.split(" · ").map(function (c) { return h("span", { "class": "chip" }, c); }))),
      h("span", { "class": "rate" }, k.kostensatz),
      h("p", { "class": "q" }, question.text),
      h("div", { "class": "opts" }, question.options.map(function (o, i) {
        return optButton(question, o, i, "ABC"[i], function () { vote("q1", o.id); });
      })),
      statusLine("q1"));
  }

  function viewR1Reveal(animate) {
    var question = q("q1"), res = view.results.q1, ml = mineLine(question, res);
    if (animate) celebrate("r1", ml, !!view.me.q1 && view.me.q1 === res.expected, false);
    return h("section", { "class": "card" },
      h("p", { "class": "label" }, "Prüfbericht · Runde 1"),
      h("h2", { "class": "small" }, question.text),
      bars(question, res, view.me.q1, animate),
      h("p", { "class": "explain" }, res.explain),
      ml,
      h("p", { "class": "small-note" }, "Gleich folgt Auftrag 2. " + view.hinweis));
  }

  function viewR2Open() {
    var ids = r2ids();
    var steps = h("div", { "class": "stepper" }, ids.map(function (id, i) {
      var qq = q(id), done = !!view.me[id];
      return h("button", {
        type: "button", "class": "step" + (i === r2step ? " cur" : "") + (done ? " done" : ""),
        "aria-label": qq.label + (done ? " (entschieden)" : ""), onclick: function () { r2step = i; render(); }
      }, ["I", "II", "III"][i], done ? icon("check") : null);
    }));
    var body;
    if (r2step >= ids.length) {
      body = h("div", null,
        h("h2", null, "Danke! Ihre Entscheidungen:"),
        h("ul", { "class": "tips" }, ids.map(function (id, i) {
          var qq = q(id);
          return h("li", null, h("button", { type: "button", onclick: function () { r2step = i; render(); } },
            h("span", null, qq.label), h("b", null, view.me[id] ? optLabel(qq, view.me[id]) : "noch offen")));
        })),
        h("p", { "class": "small-note" }, "Zum Ändern einen Befund antippen. Die Auflösung kommt gleich."),
        Object.keys(pending).length ? h("p", { "class": "status wait" }, "Wird gesendet …") : null);
    } else {
      var id = ids[r2step], qq = q(id);
      body = h("div", null,
        h("div", { "class": "finding" }, h("div", { "class": "finding-k" }, qq.label + " · hypothetischer Befund"), h("p", null, qq.text)),
        h("p", { "class": "subq" }, "Was folgt daraus?"),
        h("div", { "class": "opts" }, qq.options.map(function (o, i) {
          return optButton(qq, o, i, icon(R2ICON[o.id] || "check"), function () {
            vote(id, o.id);
            setTimeout(function () { if (view && view.cue.id === "r2-open") { r2step = Math.min(ids.length, r2step + 1); render(); } }, 520);
          });
        })),
        statusLine(id),
        h("div", { "class": "nav" },
          r2step > 0 ? h("button", { type: "button", "class": "linkish", onclick: function () { r2step -= 1; render(); } }, "‹ Zurück") : h("span"),
          view.me[id] ? h("button", { type: "button", "class": "linkish", onclick: function () { r2step += 1; render(); } }, "Weiter ›") : h("span")));
    }
    return h("section", { "class": "card mission" }, missionHead(2, "Runde läuft"), steps, body);
  }

  // ------------------------------------------------------------ Beleg, eigene Spur, Raum
  function receipt() {
    var s = view.summary || { correct: 0, answered: 0, total: 4 };
    var fresh = printedFor !== epoch;
    printedFor = epoch;
    var lines = (view.questions || []).map(function (qq) {
      var res = view.results[qq.id], m = view.me[qq.id];
      var ok = m && res && m === res.expected;
      return h("div", { "class": "rc-line" },
        h("span", { "class": "lead" }, qq.round === 1 ? "Runde 1" : qq.label),
        h("span", { "class": "fill-dots" }),
        h("span", { "class": "val" }, m ? optLabel(qq, m) : "–"),
        h("span", { "class": "mark " + (m ? (ok ? "ok" : "no") : "none"), "aria-label": m ? (ok ? "passend" : "nicht passend") : "keine Antwort" },
          m ? icon(ok ? "check" : "x") : "·"));
    });
    var big = h("span", { "class": "big num" }, s.correct + " / " + s.total);
    if (fresh && s.correct > 0) {
      big.textContent = "0 / " + s.total;
      var n = 0;
      setTimeout(function tick() {
        n += 1; big.textContent = n + " / " + s.total; FX.bump(big);
        if (n < s.correct) setTimeout(tick, 220);
      }, 1300);
    }
    var rc = h("section", { "class": "receipt" + (fresh ? "" : " no-print"), "aria-label": "Ihre Bilanz" },
      h("div", { "class": "rc-head" }, PM.wing(), h("div", null, h("div", { "class": "rc-title" }, "BELEG"), h("div", { "class": "rc-sub" }, "Ihr Controlling-Bericht"))),
      h("div", { "class": "rc-meta" }, "Team-Nr. " + pad3(view.nr) + " · " + PM.fmtTime(view.cueAt && view.cueAt[5])),
      h("hr", { "class": "rc-sep" }),
      lines,
      h("hr", { "class": "rc-sep" }),
      h("div", { "class": "rc-sum" }, h("span", null, "Ihre Bilanz"), big),
      h("p", { "class": "rc-note" }, s.answered ? "Sie lagen bei " + s.correct + " von " + s.total + " richtig. „Richtig“ heißt: so, wie es die Arbeit nahelegt (Tabelle 1 und die drei Prüffragen)."
        : "Sie haben nicht mitgetippt – kein Problem."),
      h("div", { "class": "rc-code" }, PM.barcode(token + "beleg"), h("span", null, "PM-" + pad3(view.nr) + "-BILANZ")),
      h("p", { "class": "rc-thanks" }, "Danke fürs Mitcontrollen."),
      s.answered ? h("div", { "class": "rc-seal", "aria-hidden": "true" }, h("span", null, "GEPRÜFT"), h("b", null, s.correct + "/" + s.total), h("span", null, "BILANZ")) : null);
    if (fresh) celebrate("bilanz", rc, s.correct > 0, s.answered > 0 && s.correct === s.total);
    return h("div", { "class": "print-wrap" }, h("div", { "class": "printer", "aria-hidden": "true" }, h("span", { "class": "led" })), rc);
  }

  function spurUnlockAt() {
    var v = view.verlauf, at5 = view.cueAt && view.cueAt[5];
    if (!v || !at5) return null;
    return at5 + Math.max(0, v.spur_ab - v.anchors["r2-reveal"]) * 1000;
  }
  function spurOpen() {
    if (view.cue.protokoll) return true;
    var at = spurUnlockAt();
    return at !== null && PM.clock.now() >= at;
  }
  var EV = {
    join: ["Beigetreten", "Team-Ausweis ausgestellt"], film: ["Film gestartet", "live dabei"],
    "r1-open": ["Runde 1 geöffnet", "Systemereignis"], q1: ["Runde 1 gebucht", ""],
    "r2-open": ["Runde 2 geöffnet", "Systemereignis"], q2a: ["Befund I entschieden", ""], q2b: ["Befund II entschieden", ""],
    q2c: ["Befund III entschieden", ""], bilanz: ["Bilanz erhalten", "Beleg gedruckt"]
  };
  function spurCard() {
    var sp = view.spur;
    if (!spurOpen()) {
      var at = spurUnlockAt();
      return h("section", { "class": "card spur-slot" },
        h("p", { "class": "label" }, "Ihre Spur durch diesen Vortrag"),
        h("div", { "class": "lockbox" }, h("div", { "class": "lk" }, icon("lock")),
          h("div", null, h("b", null, "Wird zum Fazit freigeschaltet."),
            h("p", { "class": "small-note" }, "Ihr Handy hat ein Ereignisprotokoll geschrieben – wie die Rechnung im Film." +
              (at ? " Etwa ab " + PM.fmtTime(at, false) + " Uhr." : "")))));
    }
    if (!sp) return null;
    var rows = sp.events.map(function (e, i) {
      var d = EV[e.a] || [e.a, ""], sub = d[1];
      var qq = e.c ? q(e.a) : null;
      if (qq) sub = optLabel(qq, e.c) + (e.chg ? " · " + e.chg + "× umentschieden" : "");
      var sys = e.a === "r1-open" || e.a === "r2-open";
      var tr = h("tr", { "class": sys ? "sys" : "" }, h("td", { "class": "t" }, PM.fmtTime(e.t)),
        h("td", { "class": "a" }, h("b", null, d[0]), sub ? h("small", null, sub) : null));
      tr.style.animationDelay = (0.08 * i).toFixed(2) + "s";
      return tr;
    });
    var work = sp.bearbeitung, total = sp.durchlauf, wait = Math.max(0, total - work);
    var share = total ? Math.max(1.5, Math.min(100, work / total * 100)) : 0;
    var stack = h("div", { "class": "stack", "aria-hidden": "true" }, h("span", { "class": "w" }), h("span", { "class": "g" }));
    stack.firstChild.style.width = share.toFixed(1) + "%";
    return h("section", { "class": "card spur-slot" },
      h("p", { "class": "label" }, "Ihre Spur durch diesen Vortrag"),
      h("h2", null, "Fall Nr. " + pad3(sp.nr) + " – Ihr Ereignisprotokoll"),
      h("table", { "class": "log" }, h("tbody", null, rows)),
      h("div", { "class": "kpis" },
        h("div", { "class": "kpi y" }, h("div", { "class": "kpi-k" }, "Bearbeitung"), h("div", { "class": "kpi-v" }, PM.fmtDur(work))),
        h("div", { "class": "kpi" }, h("div", { "class": "kpi-k" }, "Wartezeit"), h("div", { "class": "kpi-v" }, PM.fmtDur(wait))),
        h("div", { "class": "kpi" }, h("div", { "class": "kpi-k" }, "Durchlauf"), h("div", { "class": "kpi-v" }, PM.fmtDur(total)))),
      stack,
      h("p", { "class": "insight" }, work < wait
        ? "Wie bei der Rechnung: Ihre Durchlaufzeit besteht vor allem aus Wartezeit. Bearbeitet haben Sie nur, solange eine Runde offen war."
        : "Bearbeitung = Zeit von der Öffnung einer Runde bis zu Ihrer letzten Entscheidung; der Rest ist Wartezeit."));
  }

  function toks(n) { return n > 0 ? [h("span", { "class": "tok", "aria-hidden": "true" }), h("span", { "class": "tok", "aria-hidden": "true" })] : null; }
  function raumCard() {
    var r = view.raum;
    if (!r || !spurOpen()) return h("div", { "class": "raum-slot" });
    var total = Math.max(1, r.team);
    var vrows = [["Beitritt → Runde 1 → Runde 2", r.variants["J-R1-R2"]], ["Beitritt → Runde 1", r.variants["J-R1"]],
      ["Beitritt → Runde 2", r.variants["J-R2"]], ["nur Beitritt", r.variants.J]].filter(function (x) { return x[1] > 0; });
    return h("section", { "class": "card raum-slot" },
      h("p", { "class": "label" }, "Der ganze Raum · Prozesslandkarte"),
      h("h2", { "class": "small" }, "So sieht das Ereignisprotokoll dieses Vortrags aus"),
      h("div", { "class": "pmap" },
        h("div", { "class": "pnode start" }, h("span", null, "Beitritt"), h("b", null, String(r.team))),
        h("div", { "class": "pedge" + (r.r1 ? " thick" : "") }, toks(r.r1), h("b", null, r.r1 + " "), "weiter zu Runde 1"),
        h("div", { "class": "pnode" }, h("span", null, "Runde 1 gebucht"), h("b", null, String(r.r1))),
        h("div", { "class": "pedge" + (r.r2all ? " thick" : "") }, toks(r.r2all), "Median bis zur Stimme: ", h("b", null, PM.fmtDur(r.median_r1)),
          r.umentschieden.r1 ? " · " + r.umentschieden.r1 + "× umentschieden" : ""),
        h("div", { "class": "pnode" }, h("span", null, "Runde 2 komplett"), h("b", null, String(r.r2all))),
        h("div", { "class": "pedge" + (r.r2all ? " thick" : "") }, toks(r.r2all), "Median bis zur dritten Entscheidung: ", h("b", null, PM.fmtDur(r.median_r2)),
          r.umentschieden.r2 ? " · " + r.umentschieden.r2 + "× umentschieden" : ""),
        h("div", { "class": "pnode end" }, h("span", null, "Bilanz"), h("b", null, String(r.team)))),
      h("div", { "class": "variants" }, h("p", { "class": "label plain" }, "Varianten"),
        vrows.map(function (x) {
          var fill = h("span", { "class": "fill exp" });
          fill.style.transition = "none"; fill.style.width = PM.pct(x[1], total) + "%";
          return h("div", { "class": "variant" }, h("div", { "class": "vk" }, h("span", null, x[0]), h("span", null, String(x[1]))),
            h("div", { "class": "track" }, fill));
        })),
      h("p", { "class": "small-note" }, view.hinweis + " Nur Summen – niemand sieht Ihre einzelne Spur."));
  }

  function viewFinal(animate) {
    var cards = r2ids().map(function (id) {
      var qq = q(id), res = view.results[id];
      return h("section", { "class": "card" },
        h("p", { "class": "label" }, "Prüfbericht · " + qq.label),
        h("p", { "class": "lead" }, qq.text),
        bars(qq, res, view.me[id], animate),
        h("p", { "class": "explain" }, res.explain),
        mineLine(qq, res));
    });
    var q1 = q("q1"), r1 = view.results.q1;
    var recap = h("section", { "class": "card" },
      h("p", { "class": "label" }, "Runde 1 zum Nachlesen"),
      h("p", { "class": "lead" }, q1.text),
      h("p", { "class": "explain" }, r1.explain_short),
      mineLine(q1, r1));
    spurSig = spurOpen() ? "open" : "closed";
    return h("div", null, receipt(), spurCard() || h("div", { "class": "spur-slot" }), raumCard(), cards, recap);
  }

  // ------------------------------------------------------------ Verlauf
  var ANCHOR_CUES = [["film", 1], ["r1-open", 2], ["r1-reveal", 3], ["r2-open", 4], ["r2-reveal", 5]];
  function planPos() {
    var v = view.verlauf, ca = view.cueAt || {}, n = view.cue.nr;
    if (!v || n < 1 || !view.filmAt) return null;
    var last = null, next = null;
    ANCHOR_CUES.forEach(function (a) {
      var at = a[0] === "film" ? view.filmAt : ca[a[1]];
      if (n >= a[1] && at) last = { plan: v.anchors[a[0]], at: at };
      else if (!next && n < a[1]) next = v.anchors[a[0]];
    });
    if (!last) return null;
    if (view.cue.protokoll) return v.gesamt;
    var p = last.plan + (PM.clock.now() - last.at) / 1000;
    if (next !== null && next !== undefined) p = Math.min(p, next - 0.5);
    return Math.max(0, Math.min(p, v.gesamt));
  }
  function verlaufModel() {
    var v = view.verlauf, p = planPos();
    var items = v.items, states = {}, nowNr = null;
    items.forEach(function (it) {
      var done = p !== null && p >= it.ende;
      if (it.live === "r1") done = view.cue.nr >= 3 && p !== null && p >= it.ende - 1;
      if (it.live === "r2") done = view.cue.nr >= 5 && p !== null && p >= it.ende - 1;
      states[it.nr] = done ? "done" : "open";
    });
    for (var i = 0; i < items.length; i++) if (states[items[i].nr] === "open") { nowNr = items[i].nr; break; }
    if (p === null) nowNr = null;
    return { p: p, states: states, nowNr: nowNr };
  }
  // Fahrplan-Leiste oben (fünf Abschnitte, füllt sich mit dem Vortrag)
  function updateStory() {
    if (!view || !view.verlauf || !story) return;
    var v = view.verlauf, p = planPos(), secs = v.sections || [];
    if (story.children.length !== secs.length) {
      story.textContent = "";
      secs.forEach(function (s) { story.appendChild(h("i", { title: s.name }, h("b"))); });
    }
    var start = 0;
    secs.forEach(function (s, i) {
      var end = s.ende || v.gesamt, seg = story.children[i];
      var f = p === null ? 0 : Math.max(0, Math.min(1, (p - start) / Math.max(1, end - start)));
      seg.firstChild.style.transform = "scaleX(" + f.toFixed(3) + ")";
      seg.classList.toggle("now", f > 0 && f < 1);
      start = end;
    });
  }
  function updateVerlaufDot() {
    if (!view || !view.verlauf) return;
    var m = verlaufModel(), visible = 0;
    view.verlauf.items.forEach(function (it) { if (m.states[it.nr] === "done" || it.nr === m.nowNr) visible += 1; });
    if (tab === "verlauf") seenItems = visible;
    var dot = tabVerlauf.querySelector(".badge-dot");
    if (visible > seenItems && !dot) tabVerlauf.appendChild(h("span", { "class": "badge-dot", "aria-label": "neu" }));
    if (visible <= seenItems && dot) dot.remove();
  }
  var KETTE = { 3: 0, 4: 0, 5: 1, 6: 1, 7: 2, 8: 2, 9: 3, 10: 3, 11: 4, 12: 5, 13: 5, 14: 6, 15: 6 };
  function viewVerlauf(animate) {
    var v = view.verlauf, m = verlaufModel();
    var cur = m.nowNr !== null ? (KETTE[m.nowNr] !== undefined ? KETTE[m.nowNr] : -1) : (m.p !== null ? 6 : -1);
    var names = view.chain || [];
    var chain = h("div", { "class": "chain", "aria-label": "Steuerungskette" }, names.map(function (c, i) {
      return h("span", { "class": cur === 6 ? "cur" : (i < cur ? "done" : (i === cur ? "cur" : "")), title: c }, String(i + 1));
    }));
    var chainNow = h("p", { "class": "chain-now" }, cur >= 0 && cur < 6 ? ["Gerade in der Kette: ", h("b", null, names[cur])]
      : cur === 6 ? "Die ganze Kette ist besprochen." : names.join(" → "));
    var pfill = h("i");
    pfill.style.width = (m.p !== null ? Math.min(100, m.p / v.gesamt * 100) : 0).toFixed(1) + "%";
    var head = h("section", { "class": "card" },
      h("p", { "class": "label" }, "Fahrplan des Vortrags"),
      h("h2", { "class": "small" }, m.p === null ? "Gleich geht es los." : "Vom Befund bis zur Erfolgskontrolle"),
      chain, chainNow,
      h("div", { "class": "pbar" }, pfill),
      h("p", { "class": "small-note" }, "Die Kernaussagen erscheinen hier, sobald sie im Vortrag gezeigt wurden."));
    var tl = h("section", { "class": "card" });
    v.sections.forEach(function (sec) {
      var its = v.items.filter(function (it) { return it.nr >= sec.von && it.nr <= sec.bis; });
      var allDone = its.length && its.every(function (it) { return m.states[it.nr] === "done"; }) && its.length === countSlides(sec);
      var isNow = its.some(function (it) { return it.nr === m.nowNr; });
      tl.appendChild(h("div", { "class": "tl-sec" }, h("span", { "class": "tl-sec-name" }, sec.name),
        h("span", { "class": "tl-sec-state" + (isNow ? " now" : allDone ? " done" : "") }, isNow ? "läuft" : allDone ? "erledigt" : "folgt")));
      var list = h("div", { "class": "tl" });
      var shown = 0;
      its.forEach(function (it) {
        var st = m.states[it.nr], isCur = it.nr === m.nowNr;
        if (st !== "done" && !isCur) return;
        shown += 1;
        var meta = null;
        if (it.live === "r1" && view.me.q1) meta = h("p", { "class": "tl-meta" }, "Ihre Wahl: ", h("b", null, view.me.q1 === "a" ? "16 €" : view.me.q1 === "b" ? "1.168 €" : "0 €"));
        if (it.live === "r2") {
          var n = ["q2a", "q2b", "q2c"].filter(function (k) { return view.me[k]; }).length;
          if (n) meta = h("p", { "class": "tl-meta" }, "Sie haben ", h("b", null, n + " von 3"), " Befunden entschieden");
        }
        if (!meta && isCur) meta = h("p", { "class": "tl-meta" }, "gerade dran");
        list.appendChild(h("div", { "class": "tl-item " + (isCur ? "now" : "done") },
          h("span", { "class": "tl-dot" }, isCur ? null : icon("check")),
          h("div", null, h("p", { "class": "tl-title" }, it.titel), meta)));
      });
      var missing = countSlides(sec) - shown;
      if (missing > 0) list.appendChild(h("div", { "class": "tl-item next" }, h("span", { "class": "tl-dot" }, icon("lock")),
        h("div", null, h("p", { "class": "tl-title" }, missing === 1 ? "1 Kernaussage folgt" : missing + " Kernaussagen folgen"))));
      tl.appendChild(list);
    });
    verlaufSig = JSON.stringify([m.nowNr, m.states, v.items.length]);
    var played = view.filmAt && PM.clock.now() > view.filmAt;
    return h("div", null, head, tl,
      played ? h("button", { type: "button", "class": "btn wide", onclick: replayFilm }, icon("replay"), "Intro noch einmal ansehen") : null);
  }
  function countSlides(sec) {
    var n = 0;
    for (var i = sec.von; i <= sec.bis; i++) if (i !== 2) n += 1;   // Folie 2 ist die ausgeblendete Reserve
    return n;
  }

  // Zeitabhängige Teile (Verlauf, Fahrplan-Leiste, Freischaltung der Spur) regelmäßig prüfen – nur neu zeichnen, wenn sich etwas ändert
  setInterval(function () {
    if (!view) return;
    updateStory();
    if (filmCtl.on) return;
    if (tab === "verlauf") {
      var m = verlaufModel();
      var sig = JSON.stringify([m.nowNr, m.states, view.verlauf.items.length]);
      if (sig !== verlaufSig) render();
    } else if (view.cue.final) {
      if ((spurOpen() ? "open" : "closed") !== spurSig) render();
    }
    updateVerlaufDot();
  }, 2000);

  poll(true);
})();
