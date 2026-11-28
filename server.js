"use strict";
/*
 * Live-Seite „Process Mining im Controlling“ – Node.js ohne Abhängigkeiten.
 *
 *   /        Handy: Team-Ausweis, Film als zweiter Bildschirm, Live-Runden, Verlauf, eigene Spur
 *   /stage   Bühne für den Beamer (Steuerung mit Tastatur/Clicker)
 *   /desk    Desk: Reserve-Steuerung per Handy, Zähler, Reset
 *
 * Umgebungsvariablen:
 *   ADMIN_KEY    Präsentationsschlüssel (Pflicht für Steuerung und Reset)
 *   PORT         Port (Render setzt ihn selbst)
 *   MAX_DEVICES  Geräte-Limit (Standard 400)
 *   DATA_FILE    Speicherdatei (Standard ./data/state.json)
 *
 * Datenschutz: keine Namen, keine Cookies, keine IP-Adressen. Je Handy nur eine zufällige Geräte-Nummer
 * (im Browser erzeugt), die Team-Nummer und die Zeitpunkte von Beitritt und Stimmen. Jedes Handy sieht nur
 * seine eigene Spur; Bühne und Desk sehen nur Summen.
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = parseInt(process.env.PORT || "3000", 10);
const ADMIN_KEY = process.env.ADMIN_KEY || "";
const MAX_DEVICES = Math.max(1, parseInt(process.env.MAX_DEVICES || "400", 10));
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data", "state.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const LONGPOLL_MS = parseInt(process.env.LONGPOLL_MS || "25000", 10);

const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, "cues.json"), "utf8"));
const CUES = CONFIG.cues;
const QUESTIONS = CONFIG.questions;
const QMAP = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
const R2 = QUESTIONS.filter((q) => q.round === 2).map((q) => q.id);
const FILM = CONFIG.film;                                   // { lead_ms, dur_ms }
const CUE_NR = Object.fromEntries(CUES.map((c) => [c.id, c.nr]));
const FILM_CUE = CUE_NR.film;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

// ------------------------------------------------------------------ Zustand
function emptyPerQuestion() { return Object.fromEntries(QUESTIONS.map((q) => [q.id, {}])); }
function freshState() {
  return {
    epoch: crypto.randomBytes(8).toString("hex"),
    cue: 0, cueAt: { 0: Date.now() }, filmAt: 0, seq: 0,
    devices: {},                    // token -> { n: Team-Nummer, t: Beitritt (ms) }
    votes: emptyPerQuestion(),      // qid -> token -> Option
    voteAt: emptyPerQuestion(),     // qid -> token -> erste Stimme (ms)
    lastAt: emptyPerQuestion(),     // qid -> token -> letzte Änderung (ms)
    nchg: emptyPerQuestion(),       // qid -> token -> Zahl der Umentscheidungen
  };
}

let state = freshState();
let pubVersion = 1;    // ändert sich bei Cue-Wechsel und Reset (Handys warten darauf)
let stageVersion = 1;  // ändert sich bei jeder Änderung (Bühne und Desk)

const isNum = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (!raw || typeof raw !== "object" || !raw.votes || !raw.devices) return;
    const s = freshState();
    s.epoch = typeof raw.epoch === "string" ? raw.epoch : s.epoch;
    s.cue = Number.isInteger(raw.cue) && raw.cue >= 0 && raw.cue < CUES.length ? raw.cue : 0;
    if (raw.cueAt && typeof raw.cueAt === "object") {
      for (const [k, v] of Object.entries(raw.cueAt)) if (/^\d+$/.test(k) && isNum(v)) s.cueAt[k] = v;
    }
    s.filmAt = isNum(raw.filmAt) ? raw.filmAt : 0;
    let seq = 0;
    for (const [t, d] of Object.entries(raw.devices)) {
      if (!TOKEN_RE.test(t)) continue;
      const n = d && Number.isInteger(d.n) && d.n > 0 ? d.n : ++seq;
      seq = Math.max(seq, n);
      s.devices[t] = { n, t: d && isNum(d.t) ? d.t : 0 };
    }
    s.seq = Math.max(seq, Number.isInteger(raw.seq) ? raw.seq : 0);
    for (const q of QUESTIONS) {
      for (const [t, c] of Object.entries(raw.votes[q.id] || {})) {
        if (!TOKEN_RE.test(t) || !q.options.some((o) => o.id === c)) continue;
        s.votes[q.id][t] = c;
        const va = raw.voteAt && raw.voteAt[q.id] && raw.voteAt[q.id][t];
        const la = raw.lastAt && raw.lastAt[q.id] && raw.lastAt[q.id][t];
        const nc = raw.nchg && raw.nchg[q.id] && raw.nchg[q.id][t];
        if (isNum(va)) s.voteAt[q.id][t] = va;
        if (isNum(la)) s.lastAt[q.id][t] = la;
        if (Number.isInteger(nc) && nc > 0) s.nchg[q.id][t] = nc;
      }
    }
    state = s;
    console.log(`Zustand geladen: Cue ${state.cue}, ${Object.keys(state.devices).length} Geräte`);
  } catch (e) {
    if (e.code !== "ENOENT") console.log("Zustand nicht lesbar, starte leer:", e.message);
  }
}

let saveTimer = null;
let saveWarned = false;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; saveNow(); }, 250);
}
function saveNow() {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const tmp = DATA_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, DATA_FILE);
  } catch (e) {
    if (!saveWarned) { console.log("Speichern nicht möglich:", e.message); saveWarned = true; }
  }
}

const cue = () => CUES[state.cue];
const isOpen = (qid) => cue().open.includes(qid);
const nDevices = () => Object.keys(state.devices).length;

function counts(qid) {
  const c = Object.fromEntries(QMAP[qid].options.map((o) => [o.id, 0]));
  for (const v of Object.values(state.votes[qid])) if (v in c) c[v] += 1;
  return c;
}
function nVotes(qid) { return Object.keys(state.votes[qid]).length; }

function publicQuestion(q) {
  // Ohne Lösung – die steht erst in den Ergebnissen
  const out = { id: q.id, round: q.round, label: q.label, kennzeichnung: q.kennzeichnung, text: q.text, options: q.options };
  if (q.kontext) out.kontext = q.kontext;
  return out;
}

function revealedResults() {
  const res = {};
  for (const qid of cue().reveal) {
    const q = QMAP[qid];
    res[qid] = { counts: counts(qid), n: nVotes(qid), expected: q.expected, explain: q.explain, explain_short: q.explain_short };
  }
  return res;
}

function cueInfo() {
  const c = cue();
  return {
    nr: c.nr, id: c.id, name: c.name, next: c.next, last: CUES.length - 1,
    final: !!c.final, film: !!c.film, protokoll: !!c.protokoll, open: c.open, reveal: c.reveal,
  };
}

// Verlauf: Kernaussagen erst schicken, wenn der Vortrag so weit ist (keine Lösung vor der Auflösung)
function verlaufView() {
  const v = CONFIG.verlauf;
  return {
    sections: v.sections, anchors: v.anchors, spur_ab: v.spur_ab, gesamt: v.gesamt,
    items: v.items.filter((it) => state.cue >= it.unlock).map((it) => ({ nr: it.nr, titel: it.titel, ende: it.ende, live: it.live })),
  };
}

function median(arr) {
  if (!arr.length) return null;
  const a = arr.slice().sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
}

// Eigene Spur eines Handys (nur für dieses Handy)
function ownTrace(token) {
  const d = state.devices[token];
  if (!d) return null;
  const ev = [{ a: "join", t: d.t }];
  if (state.filmAt && d.t && d.t <= state.filmAt + FILM.dur_ms) ev.push({ a: "film", t: Math.max(state.filmAt, d.t) });
  const open1 = state.cueAt[CUE_NR["r1-open"]], open2 = state.cueAt[CUE_NR["r2-open"]];
  if (open1) ev.push({ a: "r1-open", t: open1 });
  if (state.voteAt.q1[token]) ev.push({ a: "q1", t: state.voteAt.q1[token], chg: state.nchg.q1[token] || 0, c: state.votes.q1[token] });
  if (open2) ev.push({ a: "r2-open", t: open2 });
  for (const qid of R2) {
    if (state.voteAt[qid][token]) ev.push({ a: qid, t: state.voteAt[qid][token], chg: state.nchg[qid][token] || 0, c: state.votes[qid][token] });
  }
  const fin = state.cueAt[CUE_NR["r2-reveal"]];
  if (fin) ev.push({ a: "bilanz", t: fin });
  ev.sort((x, y) => x.t - y.t);
  let work = 0;
  if (open1 && state.voteAt.q1[token]) work += Math.max(0, state.lastAt.q1[token] - open1);
  const r2last = R2.map((q) => state.lastAt[q][token] || 0).reduce((a, b) => Math.max(a, b), 0);
  if (open2 && r2last) work += Math.max(0, r2last - open2);
  const start = d.t || (ev[0] && ev[0].t) || 0;
  const end = fin || Date.now();
  const total = Math.max(0, end - start);
  return { nr: d.n, events: ev, bearbeitung: Math.min(work, total), durchlauf: total };
}

// Ereignisprotokoll des ganzen Raums: nur Summen und Mediane
let roomCache = { key: "", val: null };
function roomStats() {
  const key = stageVersion + ":" + state.cue;
  if (roomCache.key === key) return roomCache.val;
  const tokens = Object.keys(state.devices);
  const open1 = state.cueAt[CUE_NR["r1-open"]], open2 = state.cueAt[CUE_NR["r2-open"]];
  const variants = { "J-R1-R2": 0, "J-R1": 0, "J-R2": 0, "J": 0 };
  const t1 = [], t2 = [];
  let liveFilm = 0, r2any = 0, r2all = 0;
  for (const t of tokens) {
    const has1 = !!state.votes.q1[t];
    const n2 = R2.filter((q) => state.votes[q][t]).length;
    if (n2) r2any += 1;
    if (n2 === R2.length) r2all += 1;
    variants[has1 && n2 ? "J-R1-R2" : has1 ? "J-R1" : n2 ? "J-R2" : "J"] += 1;
    if (has1 && open1 && state.voteAt.q1[t]) t1.push(Math.max(0, state.voteAt.q1[t] - open1));
    if (n2 === R2.length && open2) {
      const last = Math.max(...R2.map((q) => state.voteAt[q][t] || 0));
      if (last) t2.push(Math.max(0, last - open2));
    }
    const d = state.devices[t];
    if (state.filmAt && d.t && d.t <= state.filmAt + 2000) liveFilm += 1;
  }
  const chg = {};
  for (const q of QUESTIONS) chg[q.id] = Object.values(state.nchg[q.id]).reduce((a, b) => a + b, 0);
  const val = {
    team: tokens.length, r1: nVotes("q1"), r2any, r2all, liveFilm,
    variants, median_r1: median(t1), median_r2: median(t2),
    umentschieden: { r1: chg.q1, r2: R2.reduce((a, q) => a + chg[q], 0) },
  };
  roomCache = { key, val };
  return val;
}

function phoneView(token, full) {
  const me = {};
  for (const q of QUESTIONS) if (state.votes[q.id][token]) me[q.id] = state.votes[q.id][token];
  const c = cue();
  const relevant = QUESTIONS.filter((q) => c.open.includes(q.id) || c.reveal.includes(q.id));
  const d = state.devices[token];
  const view = {
    epoch: state.epoch, pv: pubVersion, now: Date.now(), cue: cueInfo(), full: !!full, me,
    team: nDevices(), nr: d ? d.n : null, joinedAt: d ? d.t : null,
    cueAt: state.cueAt, filmAt: state.filmAt, film: FILM, chain: CONFIG.chain,
    questions: relevant.map(publicQuestion), results: revealedResults(), hinweis: CONFIG.hinweis,
    titles: { r1: CONFIG.round1_title, r2: CONFIG.round2_title }, einfach: CONFIG.einfach,
    verlauf: verlaufView(),
  };
  if (c.final) {
    let correct = 0, answered = 0;
    for (const q of QUESTIONS) {
      if (me[q.id]) { answered += 1; if (me[q.id] === q.expected) correct += 1; }
    }
    view.summary = { correct, answered, total: QUESTIONS.length };
    view.spur = ownTrace(token);
    view.raum = roomStats();
  }
  return view;
}

function stageView() {
  const votes = {};
  for (const q of QUESTIONS) votes[q.id] = nVotes(q.id);
  let r2done = 0;
  for (const t of Object.keys(state.devices)) if (R2.every((qid) => state.votes[qid][t])) r2done += 1;
  const view = {
    epoch: state.epoch, sv: stageVersion, now: Date.now(), cue: cueInfo(),
    cues: CUES.map((c) => ({ nr: c.nr, name: c.name })),
    devices: nDevices(), maxDevices: MAX_DEVICES, votes, r2done,
    cueAt: state.cueAt, filmAt: state.filmAt, film: FILM, chain: CONFIG.chain,
    questions: QUESTIONS.map(publicQuestion), results: revealedResults(), hinweis: CONFIG.hinweis,
    titles: { r1: CONFIG.round1_title, r2: CONFIG.round2_title }, einfach: CONFIG.einfach,
    keyConfigured: ADMIN_KEY.length > 0,
  };
  if (cue().final) {
    view.raum = roomStats();
    const dist = [0, 0, 0, 0, 0];
    for (const t of Object.keys(state.devices)) {
      let n = 0, any = false;
      for (const q of QUESTIONS) if (state.votes[q.id][t]) { any = true; if (state.votes[q.id][t] === q.expected) n += 1; }
      if (any) dist[n] += 1;
    }
    view.bilanz = dist;
  }
  return view;
}

// ------------------------------------------------------------------ Long-Polling
const phoneWaiters = new Set();
const stageWaiters = new Set();
let stageFlushTimer = null;

function send(res, code, obj, extraHeaders) {
  if (res.writableEnded) return;
  const body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    extraHeaders || {}));
  res.end(body);
}

function bumpPublic() {
  pubVersion += 1;
  for (const w of phoneWaiters) {
    clearTimeout(w.timer);
    phoneWaiters.delete(w);
    send(w.res, 200, phoneView(w.token, w.full));
  }
  bumpStage(true);
}

function bumpStage(immediate) {
  stageVersion += 1;
  if (immediate) { flushStage(); return; }
  if (stageFlushTimer) return;
  stageFlushTimer = setTimeout(flushStage, 150);
}

function flushStage() {
  if (stageFlushTimer) { clearTimeout(stageFlushTimer); stageFlushTimer = null; }
  if (!stageWaiters.size) return;
  const view = stageView();
  for (const w of stageWaiters) {
    clearTimeout(w.timer);
    stageWaiters.delete(w);
    send(w.res, 200, view);
  }
}

// ------------------------------------------------------------------ Hilfen
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new Error("too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); }
      catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

function keyOk(req) {
  if (!ADMIN_KEY) return false;
  const given = String(req.headers["x-admin-key"] || "");
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(ADMIN_KEY).digest();
  return crypto.timingSafeEqual(a, b);
}

function registerDevice(token) {
  if (state.devices[token]) return true;
  if (nDevices() >= MAX_DEVICES) return false;
  state.seq += 1;
  state.devices[token] = { n: state.seq, t: Date.now() };
  scheduleSave();
  bumpStage(false);
  return true;
}

function setCue(n, action) {
  const from = state.cue;
  if (n === from) return false;
  const now = Date.now();
  state.cue = n;
  state.cueAt[n] = now;
  // Film startet nur beim Vorwärtsschritt aus der Lobby (nicht beim Zurückgehen aus Runde 1)
  if (n === FILM_CUE && from < FILM_CUE) state.filmAt = now + FILM.lead_ms;
  console.log(`Cue ${n}: ${CUES[n].name}` + (action ? ` (${action})` : ""));
  scheduleSave();
  bumpPublic();
  return true;
}

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".png": "image/png", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".ico": "image/x-icon", ".mp4": "video/mp4", ".jpg": "image/jpeg",
};
const ROUTES = { "/": "index.html", "/stage": "stage.html", "/desk": "desk.html" };

function serveStatic(req, res, pathname) {
  const rel = ROUTES[pathname] || pathname.replace(/^\/+/, "");
  let file;
  try { file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(rel))); }
  catch (e) { res.writeHead(400); res.end(); return; }
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(404); res.end("Nicht gefunden"); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Nicht gefunden"); return; }
    const ext = path.extname(file).toLowerCase();
    const longCache = [".ttf", ".woff", ".png", ".mp4", ".jpg"].includes(ext);
    const headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": longCache ? "public, max-age=86400" : "no-cache",
      "Accept-Ranges": "bytes",
    };
    // Range-Anfragen (Video in Safari/Chrome)
    const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range && (range[1] !== "" || range[2] !== "")) {
      let start = range[1] === "" ? st.size - parseInt(range[2], 10) : parseInt(range[1], 10);
      let end = range[1] !== "" && range[2] !== "" ? parseInt(range[2], 10) : st.size - 1;
      if (!(start >= 0 && start < st.size)) { res.writeHead(416, { "Content-Range": `bytes */${st.size}` }); res.end(); return; }
      end = Math.min(end, st.size - 1);
      headers["Content-Range"] = `bytes ${start}-${end}/${st.size}`;
      headers["Content-Length"] = end - start + 1;
      res.writeHead(206, headers);
      if (req.method === "HEAD") { res.end(); return; }
      fs.createReadStream(file, { start, end }).pipe(res);
      return;
    }
    headers["Content-Length"] = st.size;
    res.writeHead(200, headers);
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
}

const SECURITY = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; media-src 'self'; style-src 'self'; script-src 'self'; " +
    "connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "X-Frame-Options": "DENY",
};

// ------------------------------------------------------------------ Anfragen
async function handle(req, res) {
  for (const [k, v] of Object.entries(SECURITY)) res.setHeader(k, v);
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;

  if (p === "/healthz") { res.writeHead(200, { "Content-Type": "text/plain" }); res.end("ok"); return; }

  // Uhrzeit des Servers (für den gleichzeitigen Filmstart auf allen Geräten)
  if (p === "/api/time" && req.method === "GET") { send(res, 200, { now: Date.now() }); return; }

  // Handy: Zustand (Long-Polling auf Cue-Wechsel; w = maximale Wartezeit in Sekunden)
  if (p === "/api/state" && req.method === "GET") {
    const token = url.searchParams.get("d") || "";
    if (!TOKEN_RE.test(token)) { send(res, 400, { error: "token" }); return; }
    const full = !registerDevice(token);
    const pv = parseInt(url.searchParams.get("pv") || "0", 10);
    if (pv !== pubVersion || url.searchParams.get("now") === "1") { send(res, 200, phoneView(token, full)); return; }
    const wq = parseInt(url.searchParams.get("w") || "0", 10);
    const wait = wq >= 3 && wq <= 25 ? Math.min(wq * 1000, LONGPOLL_MS) : LONGPOLL_MS;
    const w = { res, token, full };
    w.timer = setTimeout(() => { phoneWaiters.delete(w); send(res, 200, phoneView(token, full)); }, wait);
    phoneWaiters.add(w);
    res.on("close", () => { clearTimeout(w.timer); phoneWaiters.delete(w); });
    return;
  }

  // Handy: Stimme abgeben (änderbar, solange die Runde offen ist)
  if (p === "/api/vote" && req.method === "POST") {
    let body;
    try { body = await readBody(req, 2048); } catch (e) { send(res, 400, { error: "body" }); return; }
    const { d, q, c } = body || {};
    if (!TOKEN_RE.test(String(d || ""))) { send(res, 400, { error: "token" }); return; }
    const question = QMAP[q];
    if (!question || !question.options.some((o) => o.id === c)) { send(res, 400, { error: "option" }); return; }
    if (!registerDevice(d)) { send(res, 403, { error: "full" }); return; }
    if (!isOpen(q)) { send(res, 409, { error: "closed", cue: cueInfo() }); return; }
    const now = Date.now();
    const prev = state.votes[q][d];
    if (prev !== c) {
      if (prev) state.nchg[q][d] = (state.nchg[q][d] || 0) + 1;
      else state.voteAt[q][d] = now;
      state.votes[q][d] = c;
      state.lastAt[q][d] = now;
      scheduleSave();
      bumpStage(false);
    }
    const me = {};
    for (const qq of QUESTIONS) if (state.votes[qq.id][d]) me[qq.id] = state.votes[qq.id][d];
    send(res, 200, { ok: true, me, epoch: state.epoch });
    return;
  }

  // Bühne und Desk: Zähler (ohne Ergebnisse vor der Auflösung)
  if (p === "/api/stage" && req.method === "GET") {
    const sv = parseInt(url.searchParams.get("sv") || "0", 10);
    if (sv !== stageVersion) { send(res, 200, stageView()); return; }
    const w = { res };
    w.timer = setTimeout(() => { stageWaiters.delete(w); send(res, 200, stageView()); }, LONGPOLL_MS);
    stageWaiters.add(w);
    res.on("close", () => { clearTimeout(w.timer); stageWaiters.delete(w); });
    return;
  }

  if (p === "/api/admin/check" && req.method === "GET") {
    if (!ADMIN_KEY) { send(res, 503, { error: "no-key-configured" }); return; }
    if (!keyOk(req)) { setTimeout(() => send(res, 401, { error: "key" }), 400); return; }
    send(res, 200, { ok: true });
    return;
  }

  if (p === "/api/admin" && req.method === "POST") {
    if (!ADMIN_KEY) { send(res, 503, { error: "no-key-configured" }); return; }
    if (!keyOk(req)) { setTimeout(() => send(res, 401, { error: "key" }), 400); return; }
    let body;
    try { body = await readBody(req, 1024); } catch (e) { send(res, 400, { error: "body" }); return; }
    const action = body && body.action;
    if (action === "next" || action === "prev" || action === "goto") {
      let n = state.cue;
      if (action === "next") n = Math.min(CUES.length - 1, n + 1);
      if (action === "prev") n = Math.max(0, n - 1);
      if (action === "goto") {
        const t = parseInt(body.n, 10);
        if (!Number.isInteger(t) || t < 0 || t >= CUES.length) { send(res, 400, { error: "cue" }); return; }
        n = t;
      }
      setCue(n, action);
      send(res, 200, stageView());
      return;
    }
    if (action === "film") {
      // Film neu starten (nur im Film-Cue)
      if (state.cue !== FILM_CUE) { send(res, 409, { error: "not-film" }); return; }
      const now = Date.now();
      state.filmAt = now + FILM.lead_ms;
      state.cueAt[FILM_CUE] = now;
      console.log("Film neu gestartet");
      scheduleSave();
      bumpPublic();
      send(res, 200, stageView());
      return;
    }
    if (action === "reset") {
      if (body.confirm !== "ALLES LOESCHEN") { send(res, 400, { error: "confirm" }); return; }
      state = freshState();
      roomCache = { key: "", val: null };
      console.log("Reset: alle Antworten gelöscht");
      saveNow();
      bumpPublic();
      send(res, 200, stageView());
      return;
    }
    send(res, 400, { error: "action" });
    return;
  }

  if (p.startsWith("/api/")) { send(res, 404, { error: "not found" }); return; }
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); res.end(); return; }
  serveStatic(req, res, p);
}

loadState();
const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.log("Fehler:", e && e.message);
    if (!res.headersSent) send(res, 500, { error: "server" });
  });
});
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.listen(PORT, () => {
  console.log(`Live-Seite läuft auf Port ${PORT} · Geräte-Limit ${MAX_DEVICES} · ` +
    (ADMIN_KEY ? "Schlüssel gesetzt" : "ACHTUNG: ADMIN_KEY fehlt – Steuerung gesperrt"));
});

function shutdown() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  saveNow();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
