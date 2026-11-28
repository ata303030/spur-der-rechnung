/* Desk: Reserve-Steuerung, Zähler und Reset auf dem eigenen Handy. */
(function () {
  "use strict";
  var h = PM.h, icon = PM.icon;
  var app = document.getElementById("desk");
  var keyForm = document.getElementById("deskkey");
  var keyInput = document.getElementById("deskkeyinput");
  var keyMsg = document.getElementById("deskkeymsg");
  var teamEl = document.getElementById("deskteam");
  var ss = PM.store("session");
  var KEY_NAME = "pm-schluessel";
  var adminKey = ss.getItem(KEY_NAME) || "";
  var view = null, sv = 0, confirmReset = false, ctrl = null;

  function poll() {
    if (ctrl) ctrl.abort();
    var c = new AbortController(); ctrl = c;
    var to = setTimeout(function () { c.abort(); }, 35000);
    fetch("/api/stage?sv=" + sv, { cache: "no-store", signal: c.signal }).then(function (r) { return r.json(); }).then(function (d) {
      clearTimeout(to);
      if (ctrl !== c) return;
      ctrl = null;
      if (!(view && d.epoch === view.epoch && d.sv < sv)) { view = d; sv = d.sv; render(); }
      setTimeout(poll, 0);
    }).catch(function () {
      clearTimeout(to);
      if (ctrl !== c && ctrl !== null) return;
      ctrl = null;
      setTimeout(poll, 1500);
    });
  }

  function admin(body) {
    if (!adminKey) { keyForm.classList.remove("hidden"); return; }
    PM.fetchJson("/api/admin", { method: "POST", headers: { "Content-Type": "application/json", "X-Admin-Key": adminKey }, body: JSON.stringify(body) }, 8000)
      .then(function (res) {
        if (res.status === 200) { view = res.body; sv = res.body.sv; render(); }
        else if (res.status === 401) { adminKey = ""; ss.removeItem(KEY_NAME); keyMsg.textContent = "Schlüssel falsch."; render(); }
        else if (res.status === 503) { keyMsg.textContent = "Beim Server ist kein ADMIN_KEY gesetzt."; }
      }, function () { keyMsg.textContent = "Keine Verbindung."; });
  }

  keyForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var k = keyInput.value;
    if (!k) return;
    keyMsg.textContent = "Prüfe …";
    PM.fetchJson("/api/admin/check", { headers: { "X-Admin-Key": k } }, 8000).then(function (res) {
      if (res.status === 200) { adminKey = k; ss.setItem(KEY_NAME, k); keyMsg.textContent = ""; keyInput.value = ""; render(); }
      else if (res.status === 503) keyMsg.textContent = "Beim Server ist kein ADMIN_KEY gesetzt.";
      else keyMsg.textContent = "Schlüssel falsch.";
    }, function () { keyMsg.textContent = "Keine Verbindung."; });
  });

  function kpi(k, v, y) { return h("div", { "class": "kpi" + (y ? " y" : "") }, h("div", { "class": "kpi-k" }, k), h("div", { "class": "kpi-v num" }, v)); }

  function render() {
    keyForm.classList.toggle("hidden", !!adminKey);
    if (!view) return;
    teamEl.textContent = view.devices + " im Team";
    app.textContent = "";
    var c = view.cue;
    var filmInfo = null;
    if (c.id === "film" && view.filmAt) {
      var t = (PM.clock.now() - view.filmAt) / 1000;
      filmInfo = h("p", { "class": "small-note" }, t < 0 ? "Countdown läuft …" : t < view.film.dur_ms / 1000 ? "Film läuft (" + Math.floor(t) + " s von " + Math.round(view.film.dur_ms / 1000) + ")." : "Film beendet.");
    }
    app.appendChild(h("section", { "class": "card desk-now" },
      h("p", { "class": "label" }, "Jetzt"),
      h("h2", null, c.name),
      h("p", { "class": "small-note" }, "Cue " + c.nr + " von " + c.last + " · nächster Schritt: " + c.next),
      filmInfo,
      adminKey ? h("div", { "class": "desk-btns" },
        h("button", { type: "button", "class": "btn", id: "desk-prev", onclick: function () { admin({ action: "prev" }); } }, "‹ Zurück"),
        h("button", { type: "button", "class": "btn primary", id: "desk-next", onclick: function () { admin({ action: "next" }); } }, "Weiter ›")) : null,
      adminKey && c.id === "film" ? h("button", { type: "button", "class": "btn wide", id: "desk-film", onclick: function () { admin({ action: "film" }); } }, icon("replay"), "Film neu starten") : null));
    app.appendChild(h("section", { "class": "card" },
      h("p", { "class": "label" }, "Zähler"),
      h("div", { "class": "desk-kpis" },
        kpi("Im Team", view.devices + " / " + view.maxDevices, true),
        kpi("Runde 1", view.votes.q1 + " Stimmen"),
        kpi("Runde 2 fertig", view.r2done + ""),
        kpi("Befunde I · II · III", view.votes.q2a + " · " + view.votes.q2b + " · " + view.votes.q2c))));
    if (adminKey) {
      app.appendChild(h("section", { "class": "card" },
        h("p", { "class": "label" }, "Ablauf (antippen = springen)"),
        h("ol", { "class": "cue-list" }, view.cues.map(function (x) {
          return h("li", null, h("button", { type: "button", "class": x.nr === c.nr ? "cur" : "", onclick: function () { admin({ action: "goto", n: x.nr }); } },
            h("span", { "class": "nr" }, String(x.nr)), h("span", null, x.name)));
        }))));
      var resetCard = h("section", { "class": "card danger" }, h("p", { "class": "label" }, "Zurücksetzen"));
      if (!confirmReset) {
        resetCard.appendChild(h("p", { "class": "small-note" }, "Löscht alle Stimmen und Geräte und springt auf Cue 0. Vorher alle Test-Tabs schließen."));
        resetCard.appendChild(h("button", { type: "button", "class": "btn danger", id: "desk-reset", onclick: function () { confirmReset = true; render(); } }, "Alle Antworten löschen"));
      } else {
        resetCard.appendChild(h("p", { "class": "big" }, "Wirklich alles löschen?"));
        resetCard.appendChild(h("div", { "class": "row2" },
          h("button", { type: "button", "class": "btn", id: "desk-reset-cancel", onclick: function () { confirmReset = false; render(); } }, "Abbrechen"),
          h("button", {
            type: "button", "class": "btn danger", id: "desk-reset-confirm",
            onclick: function () { confirmReset = false; admin({ action: "reset", confirm: "ALLES LOESCHEN" }); }
          }, "Ja, löschen")));
      }
      app.appendChild(resetCard);
    }
  }
  PM.clock.sync(3);
  setInterval(function () { if (view && view.cue.id === "film") render(); }, 1000);
  poll();
})();
