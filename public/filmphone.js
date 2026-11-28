/*
 * Handy-Film „Die Spur einer Rechnung“ (38 s).
 * Läuft zeitgleich mit dem Film auf der Leinwand: Die Takte (Einträge, Ereignisprotokoll, Spalten,
 * Prozesslandkarte, Schlussfrage) liegen auf denselben Sekunden wie im Leinwandfilm.
 * Die Bewegungen sind auf einer 25-s-Achse choreografiert; WARP streckt sie wie im Leinwandfilm
 * (build/film/film.html) auf 38 s – lange Lesepausen, Bewegungen nur etwas langsamer.
 * render(t) ist deterministisch – dieselbe Funktion läuft live auf dem Handy und beim Rendern der Vorschau.
 * Inhalt: nur der fiktive Rechnungsfall aus Tabelle 1 der Arbeit, ohne Bewertung und ohne Kosten.
 */
(function (root) {
  "use strict";
  var W = 360, H = 640, DUR = 38;
  var WARP = [[0, 0], [2.6, 1.4], [4.1, 2.7], [9.7, 6.5], [12.7, 7.6], [16.6, 10.6], [17.6, 11.0],
              [21.2, 12.8], [23.0, 13.3], [29.0, 17.9], [32.4, 19.6], [35.4, 22.5], [38, 25]];
  function warp(T) {
    if (T <= 0) return 0;
    for (var i = 1; i < WARP.length; i++) {
      var a = WARP[i - 1], b = WARP[i];
      if (T <= b[0]) return a[1] + (b[1] - a[1]) * (T - a[0]) / (b[0] - a[0]);
    }
    return 25;
  }
  function unwarp(t) {
    for (var i = 1; i < WARP.length; i++) {
      var a = WARP[i - 1], b = WARP[i];
      if (t <= b[1]) return a[0] + (b[0] - a[0]) * (t - a[1]) / (b[1] - a[1]);
    }
    return DUR;
  }
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var ease = function (p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
  var easeOut = function (p) { return 1 - Math.pow(1 - p, 3); };
  var easeBack = function (p) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
  function prog(t, t0, t1, f) { var p = clamp((t - t0) / (t1 - t0), 0, 1); return (f || ease)(p); }
  function lerp(a, b, p) { return a + (b - a) * p; }
  function inout(t, a, b, c, d) { return Math.min(prog(t, a, b), 1 - prog(t, c, d)); }

  var ENTRIES = [
    { src: "WORKFLOW-PROTOKOLL", act: "Prüfung gestartet", row: "Rechnung prüfen", ph: "Start", time: "10.03. 09:00", tin: 3.0 },
    { src: "WORKFLOW-PROTOKOLL", act: "Prüfung beendet", row: "Rechnung prüfen", ph: "Ende", time: "10.03. 09:15", tin: 3.9 },
    { src: "FREIGABE-TABELLE", act: "Freigabe begonnen", row: "Rechnung freigeben", ph: "Start", time: "11.03. 09:15", tin: 4.8 },
    { src: "FREIGABE-TABELLE", act: "freigegeben", row: "Rechnung freigeben", ph: "Ende", time: "11.03. 09:20", tin: 5.7 }
  ];
  // Takte (für kurzes Vibrieren): neue Einträge, Spalten, Wartezeit – in Filmzeit umgerechnet
  var BEATS = [3.0, 3.9, 4.8, 5.7, 11.0, 11.6, 12.2, 17.1].map(function (t) { return Math.round(unwarp(t) * 100) / 100; });

  function el(tag, cls, text, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function setO(e, o) { e.style.opacity = o.toFixed(3); e.style.visibility = o <= 0.002 ? "hidden" : "visible"; }
  function tf(e, x, y, s) { e.style.transform = "translate(" + x.toFixed(2) + "px," + y.toFixed(2) + "px)" + (s !== undefined ? " scale(" + s.toFixed(4) + ")" : ""); }

  function create(host, opts) {
    opts = opts || {};
    var nr = opts.nr ? String(opts.nr) : "";
    while (nr && nr.length < 3) nr = "0" + nr;
    var rootEl = el("div", "pf", null, host);
    el("div", "pf-grid", null, rootEl);
    var glow = el("div", "pf-glow", null, rootEl);

    // Statuszeile im Film
    var bar = el("div", "pf-bar", null, rootEl);
    var rec = el("span", "pf-rec", null, bar);
    el("span", "pf-rec-dot", null, rec);
    el("span", null, "SYSTEM-MITSCHNITT", rec);
    el("span", "pf-tag", "FIKTIVES BEISPIEL", bar);

    // Titel
    var title = el("div", "pf-title", null, rootEl);
    el("div", "pf-kicker", "Kurzfilm · " + DUR + " Sekunden", title);
    el("div", "pf-h1", "Die Spur einer Rechnung", title);
    el("div", "pf-sub", "Was ein System über eine einzige Rechnung notiert. Einfach zuschauen – Sie müssen nichts tun.", title);

    // Hintergrund: viele Tabellen
    var noise = el("div", "pf-noise", null, rootEl);
    var noiseRows = [];
    for (var i = 0; i < 9; i++) {
      var r = el("div", "pf-noise-row", null, noise);
      el("i", null, null, r).style.width = (38 + (i * 37) % 40) + "%";
      el("i", null, null, r).style.width = (18 + (i * 53) % 22) + "%";
      noiseRows.push(r);
    }

    // Kopfzeilen
    var head1 = el("div", "pf-head", null, rootEl);
    el("span", "pf-head-k", "Schritt 1 · Was das System notiert", head1);
    el("span", "pf-head-v", "Einträge zu Rechnung 4711", head1);
    var head2 = el("div", "pf-head", null, rootEl);
    el("span", "pf-head-k", "Schritt 2 · Ereignisprotokoll", head2);
    el("span", "pf-head-v", "Vier Einträge, eine geordnete Liste", head2);

    // Tabellenkopf
    var thead = el("div", "pf-thead", null, rootEl);
    var thCase = el("span", "pf-th c1", "Fall", thead);
    var thAct = el("span", "pf-th c2", "Aktivität", thead);
    var thTime = el("span", "pf-th c3", "Zeitstempel", thead);
    var ul = [el("i", "pf-ul", null, thCase), el("i", "pf-ul", null, thAct), el("i", "pf-ul", null, thTime)];

    // Einträge (Karte -> Zeile)
    var cards = ENTRIES.map(function (e) {
      var c = el("div", "pf-card", null, rootEl);
      var ic = el("div", "pf-card-ic", null, c);
      el("i", null, null, ic); el("i", null, null, ic); el("i", null, null, ic);
      var tx = el("div", "pf-card-tx", null, c);
      el("div", "pf-card-src", e.src, tx);
      el("div", "pf-card-act", e.act, tx);
      var tm = el("div", "pf-card-time", e.time, c);
      var row = el("div", "pf-row", null, rootEl);
      el("span", "pf-td c1", "4711", row);
      var a = el("span", "pf-td c2", e.row + " ", row);
      el("span", "pf-ph", "(" + e.ph + ")", a);
      el("span", "pf-td c3", e.time, row);
      var ping = el("div", "pf-ping", null, rootEl);
      return { c: c, row: row, ping: ping, tm: tm, e: e };
    });

    var chips = el("div", "pf-chips", null, rootEl);
    var chipEls = [["Fall", "welche Rechnung"], ["Aktivität", "welcher Schritt"], ["Zeitstempel", "wann"]].map(function (t) {
      var c = el("span", "pf-chip", null, chips);
      el("b", null, t[0], c); el("span", null, t[1], c);
      return c;
    });
    var cap1 = el("div", "pf-cap", "Jeder Arbeitsschritt wird notiert – an verschiedenen Stellen im System.", rootEl);
    var cap2 = el("div", "pf-cap", "Zusammengeführt wird daraus eine Liste: das Ereignisprotokoll.", rootEl);
    var cap2b = el("div", "pf-cap", "Diese drei Angaben braucht jede Zeile mindestens.", rootEl);

    // Zeitstrahl
    var tl = el("div", "pf-tl", null, rootEl);
    var tlHead = el("div", "pf-tl-head", "Schritt 3 · Ablauf mit Zeiten", tl);
    var axis = el("div", "pf-axis", null, tl);
    var axisFill = el("i", null, null, axis);
    var mTop = el("div", "pf-mark top", null, tl);
    el("b", null, "10.03.", mTop); el("span", null, "09:00", mTop);
    var mBot = el("div", "pf-mark bot", null, tl);
    el("b", null, "11.03.", mBot); el("span", null, "09:20", mBot);
    var b1 = el("div", "pf-blk work b1", null, tl);
    var b1l = el("div", "pf-blk-l b1l", null, tl); el("b", null, "prüfen", b1l); el("span", null, "15 min", b1l);
    var wait = el("div", "pf-blk wait", null, tl);
    var waitFill = el("i", null, null, wait);
    var waitL = el("div", "pf-blk-l waitl", null, tl); el("b", null, "warten", waitL); el("span", null, "24 h", waitL);
    var b2 = el("div", "pf-blk work b2", null, tl);
    var b2l = el("div", "pf-blk-l b2l", null, tl); el("b", null, "freigeben", b2l); el("span", null, "5 min", b2l);
    var kpi = el("div", "pf-kpi", null, tl);
    el("div", "pf-kpi-k", "Durchlaufzeit", kpi);
    var kpiV = el("div", "pf-kpi-v", "0 h 00 min", kpi);
    var kpiA = el("div", "pf-kpi-row", null, kpi); el("i", "y", null, kpiA); el("span", null, "Bearbeitung 20 min", kpiA);
    var kpiB = el("div", "pf-kpi-row", null, kpi); el("i", "g", null, kpiB); el("span", null, "Wartezeit 24 h", kpiB);
    var note = el("div", "pf-note", "schematisch, nicht maßstäblich", tl);
    var cap3 = el("div", "pf-cap", "Software zeichnet daraus automatisch den Ablauf.", rootEl);
    var cap3b = el("div", "pf-cap", "Die Zeiten zeigen, wo im Ablauf Zeit vergeht.", rootEl);

    // Schluss
    var q = el("div", "pf-q", null, rootEl);
    q.appendChild(document.createTextNode("Und was folgt daraus für die "));
    var mark = el("span", "pf-mark-w", null, q);
    var qbar = el("i", "pf-qbar", null, mark);
    el("span", null, "Steuerung", mark);
    q.appendChild(document.createTextNode("?"));
    var you = el("div", "pf-you", null, rootEl);
    el("div", "pf-you-1", "Gleich entscheiden Sie mit – in zwei kurzen Runden.", you);
    var badge = el("div", "pf-badge", null, you);
    el("span", "pf-badge-k", "Controlling-Team", badge);
    el("span", "pf-badge-v", nr ? "Nr. " + nr : "live dabei", badge);
    var look = el("div", "pf-look", null, rootEl);
    var arrow = el("span", "pf-look-ar", "↑", look);
    el("span", null, "Jetzt wieder nach vorn schauen", look);

    var progress = el("div", "pf-progress", null, rootEl);
    var progFill = el("i", null, null, progress);

    function render(T) {
      T = clamp(T, 0, DUR);
      var t = warp(T);   // Bewegungen: 25-s-Choreografie, gestreckt
      // Titel
      var pT = prog(t, 2.0, 2.6);
      setO(title, 1 - pT);
      tf(title, 0, -30 * pT);
      setO(glow, 0.55 + 0.45 * inout(t, 0, 1.2, 1.8, 3.0));
      // Hintergrund
      noiseRows.forEach(function (r, i) {
        var o = Math.min(prog(t, 2.4 + i * 0.07, 3.1 + i * 0.07), 1 - prog(t, 7.6, 8.4)) * 0.85;
        setO(r, o);
        tf(r, 0, (1 - prog(t, 2.4 + i * 0.07, 3.1 + i * 0.07, easeOut)) * 14 - t * 2);
      });
      setO(head1, inout(t, 2.4, 2.9, 7.6, 8.1));
      setO(head2, prog(t, 7.9, 8.5));
      // Einträge
      cards.forEach(function (o, i) {
        var pin = prog(t, o.e.tin, o.e.tin + 0.45, easeBack);
        var f0 = 8.1 + i * 0.55, f1 = f0 + 0.85;
        var pf = prog(t, f0, f1);
        var y0 = 118 + i * 74, y1 = 172 + i * 42;
        var y = lerp(y0 - (1 - pin) * 26, y1, pf);
        tf(o.c, 16, y, lerp(0.94 + 0.06 * pin, 1, pf));
        setO(o.c, Math.min(prog(t, o.e.tin, o.e.tin + 0.25), 1 - prog(t, f1 - 0.3, f1)));
        setO(o.row, prog(t, f1 - 0.35, f1 + 0.05));
        tf(o.row, 16, y1);
        // Ping-Ring beim Eingang
        var pp = prog(t, o.e.tin, o.e.tin + 0.9, easeOut);
        setO(o.ping, pp > 0 && pp < 1 ? (1 - pp) * 0.9 : 0);
        o.ping.style.transform = "translate(45px," + (y0 + 31) + "px) scale(" + (0.4 + pp * 1.6).toFixed(3) + ")";
        o.tm.classList.toggle("hot", t >= o.e.tin && t < o.e.tin + 0.9);
      });
      setO(thead, prog(t, 7.9, 8.5));
      tf(thead, 16, 132);
      [11.0, 11.6, 12.2].forEach(function (a, i) {
        var p = prog(t, a, a + 0.6);
        ul[i].style.transform = "scaleX(" + p.toFixed(3) + ")";
        chipEls[i].classList.toggle("on", t >= a);
      });
      setO(chips, prog(t, 10.6, 11.0) * (1 - prog(t, 13.2, 13.6)));
      // Bildunterschriften: direkt in Filmzeit T (genug Lesezeit)
      setO(cap1, inout(T, 4.8, 5.4, 12.3, 12.7));
      setO(cap2, inout(T, 13.4, 14.0, 17.0, 17.4));
      setO(cap2b, inout(T, 17.5, 17.9, 22.4, 22.8));
      // Tabelle wandert nach oben und tritt zurück
      var pM = prog(t, 13.3, 14.5);
      var tableO = (1 - 0.55 * pM) * (1 - prog(t, 19.6, 20.5));
      var sc = lerp(1, 0.8, pM);
      if (t >= 13.3) thead.style.transform = "translate(16px," + lerp(132, 58, pM).toFixed(1) + "px) scale(" + sc.toFixed(3) + ")";
      setO(thead, prog(t, 7.9, 8.5) * (1 - 0.4 * pM) * (1 - prog(t, 19.6, 20.5)));
      cards.forEach(function (o, i) {
        if (t >= 13.3) o.row.style.transform = "translate(16px," + lerp(172 + i * 42, 88 + i * 32, pM).toFixed(1) + "px) scale(" + sc.toFixed(3) + ")";
        if (t >= 8.1 + i * 0.55 + 0.85) setO(o.row, tableO);
      });
      setO(head2, prog(t, 7.9, 8.5) * (1 - prog(t, 13.3, 13.9)));
      // Zeitstrahl
      setO(tl, prog(t, 13.9, 14.4) * (1 - prog(t, 19.6, 20.5)));
      setO(tlHead, prog(t, 13.9, 14.4));
      axisFill.style.transform = "scaleY(" + prog(t, 13.9, 16.8).toFixed(3) + ")";
      setO(mTop, prog(t, 14.2, 14.6));
      var pb1 = prog(t, 14.5, 14.9, easeOut);
      b1.style.transform = "scaleY(" + pb1.toFixed(3) + ")";
      setO(b1l, prog(t, 14.6, 15.0));
      waitFill.style.transform = "scaleY(" + prog(t, 15.0, 16.2).toFixed(3) + ")";
      setO(waitL, prog(t, 15.6, 16.0));
      var pb2 = prog(t, 16.0, 16.4, easeOut);
      b2.style.transform = "scaleY(" + pb2.toFixed(3) + ")";
      setO(b2l, prog(t, 16.1, 16.5));
      setO(mBot, prog(t, 16.4, 16.8));
      var pk = prog(t, 14.5, 17.0, function (p) { return p; });
      var mins = Math.round(pk * (24 * 60 + 20));
      kpiV.textContent = Math.floor(mins / 60) + " h " + PMpad(mins % 60) + " min";
      setO(kpi, prog(t, 14.4, 14.9));
      setO(kpiA, prog(t, 15.0, 15.4));
      setO(kpiB, prog(t, 16.0, 16.4));
      setO(note, prog(t, 16.6, 17.2));
      var pG = prog(t, 17.1, 17.9);
      var pulse = t > 17.9 ? 0.75 + 0.25 * Math.sin((t - 17.9) * 2.6) : 1;
      wait.classList.toggle("glow", pG > 0);
      wait.style.boxShadow = pG > 0 ? "0 0 " + (22 * pG * pulse).toFixed(1) + "px rgba(253,195,0," + (0.55 * pG * pulse).toFixed(3) + ")" : "none";
      waitL.style.transform = "scale(" + (1 + 0.12 * pG).toFixed(3) + ")";
      kpiB.classList.toggle("hot", pG > 0);
      setO(cap3, inout(T, 24.0, 24.5, 27.4, 27.8));
      setO(cap3b, inout(T, 28.0, 28.5, 31.9, 32.3));
      // Schluss
      var pQ = prog(t, 20.4, 21.5);
      setO(q, pQ);
      q.style.transform = "translateY(" + ((1 - pQ) * 24).toFixed(1) + "px)";
      qbar.style.transform = "scaleX(" + prog(t, 21.7, 22.5).toFixed(3) + ")";
      var pY = prog(T, 34.6, 35.4);
      setO(you, pY);
      you.style.transform = "translateY(" + ((1 - pY) * 20).toFixed(1) + "px)";
      var pL = prog(T, 35.8, 36.4);
      setO(look, pL);
      arrow.style.transform = "translateY(" + (-4 * Math.abs(Math.sin(T * 4))).toFixed(1) + "px)";
      progFill.style.transform = "scaleX(" + (T / DUR).toFixed(4) + ")";
      rec.classList.toggle("blink", Math.floor(T * 2) % 2 === 0);
    }
    function PMpad(n) { return (n < 10 ? "0" : "") + n; }

    render(0);
    return { el: rootEl, render: render, W: W, H: H, DUR: DUR, BEATS: BEATS };
  }

  root.PMFilm = { create: create, W: W, H: H, DUR: DUR, BEATS: BEATS, warp: warp };
})(window);
