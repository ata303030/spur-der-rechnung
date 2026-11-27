/*
 * Handy-Film „Die Spur einer Rechnung – zweiter Bildschirm“ (25 s).
 * Läuft zeitgleich mit dem Film auf der Leinwand: Die Takte (Einträge, Ereignisprotokoll, Spalten,
 * Prozesslandkarte, Schlussfrage) liegen auf denselben Sekunden wie im Leinwandfilm.
 * render(t) ist deterministisch – dieselbe Funktion läuft live auf dem Handy und beim Rendern der Vorschau.
 * Inhalt: nur der fiktive Rechnungsfall aus Tabelle 1 der Arbeit, ohne Bewertung und ohne Kosten.
 */
(function (root) {
  "use strict";
  var W = 360, H = 640, DUR = 25;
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
  var BEATS = [3.0, 3.9, 4.8, 5.7, 11.0, 11.6, 12.2, 17.1];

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
    el("div", "pf-kicker", "Zweiter Bildschirm", title);
    el("div", "pf-h1", "Die Spur einer Rechnung", title);
    el("div", "pf-sub", "Was das System über Beleg 4711 mitschreibt", title);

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
    el("span", "pf-head-k", "Eingang", head1);
    el("span", "pf-head-v", "Systemeinträge zu Beleg 4711", head1);
    var head2 = el("div", "pf-head", null, rootEl);
    el("span", "pf-head-k", "Ereignisprotokoll", head2);
    el("span", "pf-head-v", "verdichtet aus vier Einträgen", head2);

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
    var chipEls = ["Fall", "Aktivität", "Zeitstempel"].map(function (t) { return el("span", "pf-chip", t, chips); });
    var cap2 = el("div", "pf-cap", "Fall · Aktivität · Zeitstempel: daraus wird ein Ereignisprotokoll.", rootEl);

    // Zeitstrahl
    var tl = el("div", "pf-tl", null, rootEl);
    var tlHead = el("div", "pf-tl-head", "Zeitstrahl des Falls", tl);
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
    var cap3 = el("div", "pf-cap", "Die Zeiten zeigen, wo Zeit verbraucht wird.", rootEl);

    // Schluss
    var q = el("div", "pf-q", null, rootEl);
    q.appendChild(document.createTextNode("Und was folgt daraus für die "));
    var mark = el("span", "pf-mark-w", null, q);
    var qbar = el("i", "pf-qbar", null, mark);
    el("span", null, "Steuerung", mark);
    q.appendChild(document.createTextNode("?"));
    var you = el("div", "pf-you", null, rootEl);
    el("div", "pf-you-1", "Das entscheiden heute: Sie.", you);
    var badge = el("div", "pf-badge", null, you);
    el("span", "pf-badge-k", "Controlling-Team", badge);
    el("span", "pf-badge-v", nr ? "Nr. " + nr : "live dabei", badge);
    var look = el("div", "pf-look", null, rootEl);
    var arrow = el("span", "pf-look-ar", "↑", look);
    el("span", null, "Blick nach vorn", look);

    var progress = el("div", "pf-progress", null, rootEl);
    var progFill = el("i", null, null, progress);

    function render(t) {
      t = clamp(t, 0, DUR);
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
      setO(cap2, inout(t, 8.6, 9.2, 13.0, 13.4));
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
      setO(cap3, inout(t, 15.0, 15.6, 19.2, 19.6));
      // Schluss
      var pQ = prog(t, 20.4, 21.5);
      setO(q, pQ);
      q.style.transform = "translateY(" + ((1 - pQ) * 24).toFixed(1) + "px)";
      qbar.style.transform = "scaleX(" + prog(t, 21.7, 22.5).toFixed(3) + ")";
      var pY = prog(t, 22.3, 23.2);
      setO(you, pY);
      you.style.transform = "translateY(" + ((1 - pY) * 20).toFixed(1) + "px)";
      var pL = prog(t, 23.4, 24.0);
      setO(look, pL);
      arrow.style.transform = "translateY(" + (-4 * Math.abs(Math.sin(t * 4))).toFixed(1) + "px)";
      progFill.style.transform = "scaleX(" + (t / DUR).toFixed(4) + ")";
      rec.classList.toggle("blink", Math.floor(t * 2) % 2 === 0);
    }
    function PMpad(n) { return (n < 10 ? "0" : "") + n; }

    render(0);
    return { el: rootEl, render: render, W: W, H: H, DUR: DUR, BEATS: BEATS };
  }

  root.PMFilm = { create: create, W: W, H: H, DUR: DUR, BEATS: BEATS };
})(window);
