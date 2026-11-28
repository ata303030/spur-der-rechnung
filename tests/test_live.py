# -*- coding: utf-8 -*-
"""
Automatische Tests der Live-Seite mit mehreren unabhängigen Browser-Sitzungen (Playwright).

Start:   python3 tests/test_live.py
Braucht: Node.js, Python 3, Playwright für Python mit Chromium, optional OpenCV für den QR-Test.
Jeder Test startet einen eigenen Server mit eigener Speicherdatei.
"""
import json, os, socket, subprocess, sys, tempfile, time, threading, traceback, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SERVER = os.path.join(ROOT, "server.js")
KEY = "test-schluessel-123"
SHOTS = os.path.join(HERE, "screenshots")
CONFIG = json.load(open(os.path.join(ROOT, "cues.json"), encoding="utf-8"))
CUE = {c["id"]: c["nr"] for c in CONFIG["cues"]}
LEAD = CONFIG["film"]["lead_ms"] / 1000

from playwright.sync_api import sync_playwright, expect


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


class Server:
    def __init__(self, env_extra=None, data_file=None, port=None):
        self.port = port or free_port()
        self.data = data_file or os.path.join(tempfile.mkdtemp(), "state.json")
        env = dict(os.environ, ADMIN_KEY=KEY, PORT=str(self.port), DATA_FILE=self.data, LONGPOLL_MS="5000")
        env.update(env_extra or {})
        self.proc = subprocess.Popen(["node", SERVER], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        for _ in range(100):
            try:
                if urllib.request.urlopen(self.url("/healthz"), timeout=1).read() == b"ok":
                    return
            except Exception:
                time.sleep(0.05)
        raise RuntimeError("Server startet nicht")

    def url(self, p="/"):
        return f"http://127.0.0.1:{self.port}{p}"

    def stop(self):
        self.proc.terminate()
        try:
            self.proc.wait(timeout=5)
        except Exception:
            self.proc.kill()

    def req(self, method, path, body=None, headers=None):
        data = json.dumps(body).encode() if body is not None else None
        h = {"Content-Type": "application/json"}
        h.update(headers or {})
        r = urllib.request.Request(self.url(path), data=data, headers=h, method=method)
        try:
            with urllib.request.urlopen(r, timeout=10) as resp:
                return resp.status, json.loads(resp.read() or b"{}"), dict(resp.headers)
        except urllib.error.HTTPError as e:
            raw = e.read()
            try:
                return e.code, json.loads(raw or b"{}"), dict(e.headers)
            except Exception:
                return e.code, {}, dict(e.headers)

    def admin(self, action, key=KEY, **kw):
        return self.req("POST", "/api/admin", dict(action=action, **kw), {"X-Admin-Key": key} if key is not None else {})

    def stage(self):
        return self.req("GET", "/api/stage?sv=0")[1]

    def goto(self, n):
        st, b, _ = self.admin("goto", n=n)
        assert st == 200, (st, b)
        return b

    def state(self, tok):
        return self.req("GET", f"/api/state?d={tok}&now=1")[1]

    def vote(self, tok, q, c):
        return self.req("POST", "/api/vote", {"d": tok, "q": q, "c": c})


# ------------------------------------------------------------------ Browser-Helfer
class B:
    pw = None
    browser = None


def browser():
    if B.browser is None:
        B.pw = sync_playwright().start()
        B.browser = B.pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    return B.browser


def phone(srv, width=390, height=844):
    ctx = browser().new_context(viewport={"width": width, "height": height}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    pg.goto(srv.url("/"))
    expect(pg.locator("#app")).not_to_have_text("Verbinde …", timeout=8000)
    return ctx, pg


def stage(srv, unlock=True):
    ctx = browser().new_context(viewport={"width": 1920, "height": 1080})
    pg = ctx.new_page()
    pg.goto(srv.url("/stage"))
    expect(pg.locator("#st-cue")).to_contain_text("Cue", timeout=8000)
    if unlock:
        expect(pg.locator("#keymodal")).to_be_visible(timeout=5000)
        pg.fill("#keyinput", KEY)
        pg.keyboard.press("Enter")
        expect(pg.locator("#keymodal")).to_be_hidden(timeout=5000)
    return ctx, pg


def tap(pg, opt):
    pg.locator(f"button.opt[data-o='{opt}']").click()


def see(pg, text, timeout=8000):
    expect(pg.locator("#app")).to_contain_text(text, timeout=timeout)


def answer_r2(pg, opts):
    """Runde 2: Befund für Befund antippen (das Handy springt nach jeder Wahl selbst weiter)."""
    for label, o in zip(["Befund I von III", "Befund II von III", "Befund III von III"], opts):
        expect(pg.locator(".finding-k")).to_contain_text(label, timeout=6000)
        tap(pg, o)
    see(pg, "Danke! Ihre Entscheidungen")


def close_film(pg):
    """Film-Ebene auf dem Handy schließen (falls offen)."""
    if pg.locator("#filmlayer:not(.hidden)").count():
        pg.locator(".film-close").click()


def tok(i):
    return f"geraet{i:04d}xxxxxxxxxxxxxx"


# ------------------------------------------------------------------ Tests
def test_zaehlen_und_aufloesung():
    srv = Server()
    try:
        sctx, sp = stage(srv)
        phones = [phone(srv) for _ in range(6)]
        expect(sp.locator("#st-team")).to_have_text("6", timeout=8000)
        srv.goto(CUE["r1-open"])
        choices = ["a", "a", "a", "b", "c", "a"]
        for (ctx, pg), c in zip(phones, choices):
            see(pg, "Welche Personalkosten")
            tap(pg, c)
            expect(pg.locator(".status.ok")).to_be_visible(timeout=5000)
            expect(pg.locator(".opt.chosen .opt-stamp")).to_have_text("✓ GEWÄHLT")
            expect(pg.locator("#now")).to_contain_text("Ihre Wahl:")             # Jetzt-Karte bestätigt die Wahl
        expect(sp.locator("#g-n")).to_have_text("6", timeout=5000)
        srv.goto(CUE["r1-reveal"])
        expect(sp.locator(".st-bar.exp .val")).to_have_text("67 %", timeout=6000)   # 4 von 6
        st = srv.stage()
        assert st["results"]["q1"]["counts"] == {"a": 4, "b": 1, "c": 1}
        for ctx, pg in phones:
            see(pg, "Auflösung · Runde 1")
            expect(pg.locator("#journey li.cur")).to_contain_text("Runde 1")
            ctx.close()
        sctx.close()
    finally:
        srv.stop()


def test_blind_modus_und_gesperrter_verlauf():
    srv = Server()
    try:
        t = tok(1)
        srv.state(t)
        for cue in ["lobby", "film", "r1-open"]:
            srv.goto(CUE[cue])
            v = srv.state(t)
            raw = json.dumps(v)
            assert v["results"] == {} and '"expected"' not in raw, cue
            nrs = [i["nr"] for i in v["verlauf"]["items"]]
            assert 8 not in nrs and 10 not in nrs, (cue, nrs)          # Kernaussagen mit Lösung gesperrt
            s = srv.stage()
            assert s["results"] == {} and '"expected"' not in json.dumps(s), cue
            assert "summary" not in v and "spur" not in v and "raum" not in v and "bilanz" not in s
        srv.goto(CUE["r1-reveal"])
        v = srv.state(t)
        assert "q1" in v["results"] and 8 in [i["nr"] for i in v["verlauf"]["items"]]
        assert 10 not in [i["nr"] for i in v["verlauf"]["items"]]
        srv.goto(CUE["r2-open"])
        v = srv.state(t)
        assert set(v["results"]) == {"q1"} and 10 not in [i["nr"] for i in v["verlauf"]["items"]]
        srv.goto(CUE["r2-reveal"])
        v = srv.state(t)
        assert set(v["results"]) == {"q1", "q2a", "q2b", "q2c"} and 10 in [i["nr"] for i in v["verlauf"]["items"]]
    finally:
        srv.stop()


def test_doppelte_stimmen_und_umentscheiden():
    srv = Server()
    try:
        t = tok(2)
        srv.goto(CUE["r1-open"])
        for c in ["a", "a", "b", "a"]:
            assert srv.vote(t, "q1", c)[0] == 200
        st = srv.stage()
        assert st["votes"]["q1"] == 1
        srv.goto(CUE["r1-reveal"])
        assert srv.stage()["results"]["q1"]["counts"] == {"a": 1, "b": 0, "c": 0}
        srv.goto(CUE["r2-reveal"])
        v = srv.state(t)
        ev = [e for e in v["spur"]["events"] if e["a"] == "q1"][0]
        assert ev["chg"] == 2 and ev["c"] == "a", ev
        assert v["raum"]["umentschieden"]["r1"] == 2
    finally:
        srv.stop()


def test_rechte():
    srv = Server()
    try:
        assert srv.admin("next", key=None)[0] == 401
        assert srv.admin("next", key="falsch")[0] == 401
        assert srv.req("GET", "/api/admin/check", headers={"X-Admin-Key": KEY})[0] == 200
        assert srv.vote(tok(3), "q1", "a")[0] == 409             # Runde noch zu
        assert srv.vote("kurz", "q1", "a")[0] == 400
        assert srv.vote(tok(3), "q1", "zzz")[0] == 400
        assert srv.admin("film")[0] == 409                        # nur im Film-Cue
        assert srv.admin("reset")[0] == 400                       # ohne Bestätigung
        assert srv.admin("goto", n=99)[0] == 400
    finally:
        srv.stop()
    srv = Server(env_extra={"ADMIN_KEY": ""})
    try:
        assert srv.admin("next")[0] == 503
        assert srv.stage()["keyConfigured"] is False
    finally:
        srv.stop()


def test_reset_ueber_desk():
    srv = Server()
    try:
        srv.goto(CUE["r1-open"])
        srv.state(tok(4)); srv.vote(tok(4), "q1", "a")
        ctx = browser().new_context(viewport={"width": 390, "height": 844})
        pg = ctx.new_page(); pg.goto(srv.url("/desk"))
        pg.fill("#deskkeyinput", KEY); pg.keyboard.press("Enter")
        expect(pg.locator("#desk-reset")).to_be_visible(timeout=5000)
        pg.click("#desk-reset"); pg.click("#desk-reset-confirm")
        expect(pg.locator("#deskteam")).to_have_text("0 im Team", timeout=5000)
        st = srv.stage()
        assert st["devices"] == 0 and st["votes"]["q1"] == 0 and st["cue"]["nr"] == 0
        # Weiter-Taste auf dem Desk
        pg.click("#desk-next")
        expect(pg.locator(".desk-now h2")).to_contain_text("Film", timeout=5000)
        expect(pg.locator("#desk-film")).to_be_visible()
        ctx.close()
    finally:
        srv.stop()


def test_neustart_behaelt_zustand():
    srv = Server()
    port, data = srv.port, srv.data
    try:
        srv.state(tok(5))
        srv.goto(CUE["film"])
        film_at = srv.stage()["filmAt"]
        srv.goto(CUE["r1-open"]); srv.vote(tok(5), "q1", "b")
    finally:
        srv.stop()
    srv = Server(data_file=data, port=port)
    try:
        st = srv.stage()
        assert st["cue"]["nr"] == CUE["r1-open"] and st["votes"]["q1"] == 1 and st["devices"] == 1
        assert st["filmAt"] == film_at
        v = srv.state(tok(5))
        assert v["nr"] == 1 and v["me"] == {"q1": "b"}
        assert srv.state(tok(6))["nr"] == 2                       # Nummern laufen weiter
    finally:
        srv.stop()


def test_verbindungsabbruch():
    srv = Server()
    try:
        ctx, pg = phone(srv)
        srv.goto(CUE["r1-open"])
        see(pg, "Welche Personalkosten")
        ctx.set_offline(True)
        tap(pg, "c")
        expect(pg.locator(".status.wait")).to_be_visible(timeout=5000)
        expect(pg.locator("#net")).to_be_visible(timeout=8000)
        ctx.set_offline(False)
        expect(pg.locator(".status.ok")).to_be_visible(timeout=12000)
        assert srv.stage()["votes"]["q1"] == 1
        ctx.close()
    finally:
        srv.stop()


def test_geraete_limit():
    srv = Server(env_extra={"MAX_DEVICES": "3"})
    try:
        for i in range(3):
            assert srv.state(tok(10 + i))["full"] is False
        v = srv.state(tok(20))
        assert v["full"] is True and v["nr"] is None
        srv.goto(CUE["r1-open"])
        assert srv.vote(tok(20), "q1", "a")[0] == 403
        ctx, pg = phone(srv)
        see(pg, "Der Raum ist voll")
        ctx.close()
    finally:
        srv.stop()


def test_400_geraete_gleichzeitig():
    srv = Server()
    try:
        srv.goto(CUE["r1-open"])
        errors = []

        def run(i):
            t = tok(1000 + i)
            try:
                c1 = srv.req("GET", f"/api/state?d={t}&now=1")[0]
                c2 = srv.vote(t, "q1", "abc"[i % 3])[0]
                if c1 != 200 or c2 != 200:
                    errors.append((i, c1, c2))
            except Exception as e:
                errors.append((i, str(e)))
        ths = [threading.Thread(target=run, args=(i,)) for i in range(400)]
        t0 = time.time()
        for t in ths:
            t.start()
        for t in ths:
            t.join()
        assert not errors, errors[:5]
        st = srv.stage()
        assert st["devices"] == 400 and st["votes"]["q1"] == 400
        assert srv.vote(tok(9999), "q1", "a")[0] == 403
        nrs = sorted(srv.state(tok(1000 + i))["nr"] for i in range(400))
        assert nrs == list(range(1, 401))                          # jede Team-Nummer genau einmal
        srv.goto(CUE["r1-reveal"])
        assert sum(srv.stage()["results"]["q1"]["counts"].values()) == 400
        print(f"      400 Geräte beigetreten und abgestimmt in {time.time() - t0:.1f} s")
    finally:
        srv.stop()


def test_persoenliche_bilanz_als_beleg():
    srv = Server()
    try:
        ctx, pg = phone(srv)
        srv.goto(CUE["r1-open"]); see(pg, "Welche Personalkosten"); tap(pg, "a")
        expect(pg.locator(".status.ok")).to_be_visible(timeout=5000)
        srv.goto(CUE["r2-open"]); see(pg, "Befund I")
        answer_r2(pg, ["pruefen", "modell", "handeln"])
        srv.goto(CUE["r2-reveal"])
        expect(pg.locator(".receipt")).to_contain_text("4 / 4", timeout=8000)
        expect(pg.locator(".receipt")).to_contain_text("Team-Nr. 001")
        see(pg, "Wird zum Fazit freigeschaltet")
        ctx.close()
    finally:
        srv.stop()


def test_eigene_spur_und_raum():
    srv = Server()
    try:
        ctx, pg = phone(srv)
        other = tok(30)
        srv.state(other)
        srv.goto(CUE["r1-open"]); see(pg, "Welche Personalkosten")
        tap(pg, "b"); pg.wait_for_timeout(300); tap(pg, "a")
        expect(pg.locator(".status.ok")).to_be_visible(timeout=5000)
        srv.vote(other, "q1", "c")
        srv.goto(CUE["r2-open"]); see(pg, "Befund I")
        answer_r2(pg, ["pruefen", "modell", "handeln"])
        srv.goto(CUE["r2-reveal"])
        see(pg, "Wird zum Fazit freigeschaltet")
        srv.goto(CUE["protokoll"])
        see(pg, "Ihr Ereignisprotokoll", timeout=8000)
        log = pg.locator(".log").inner_text()
        for word in ["Beigetreten", "Runde 1 beantwortet", "1× umentschieden", "Befund III entschieden", "Bilanz erhalten"]:
            assert word in log, (word, log)
        expect(pg.locator(".kpis")).to_contain_text("Bearbeitung")
        see(pg, "So sieht das Ereignisprotokoll dieses Vortrags aus")
        # Die eigene Spur enthält nur eigene Stimmen
        v_other = srv.state(other)
        assert [e for e in v_other["spur"]["events"] if e["a"] == "q1"][0]["c"] == "c"
        assert not [e for e in v_other["spur"]["events"] if e["a"] == "q2a"]
        r = v_other["raum"]
        assert r["team"] == 2 and r["r1"] == 2 and r["variants"]["J-R1-R2"] == 1 and r["variants"]["J-R1"] == 1
        sctx, sp = stage(srv)
        expect(sp.locator(".pm")).to_contain_text("Beitritt", timeout=6000)
        sp.screenshot(path=os.path.join(SHOTS, "buehne_6_ereignisprotokoll.png"))
        sctx.close(); ctx.close()
    finally:
        srv.stop()


def test_film_gleichzeitig_auf_buehne_und_handys():
    srv = Server()
    try:
        sctx, sp = stage(srv)
        a = phone(srv); b = phone(srv)
        sp.keyboard.press("ArrowRight")                            # Film starten (Countdown)
        for ctx, pg in (a, b):
            expect(pg.locator(".countdown")).to_be_visible(timeout=4000)
        expect(sp.locator("#st-cd")).to_be_visible(timeout=4000)
        time.sleep(LEAD + 4.0)                                     # mitten im Film
        js_phone = "() => { const i = document.querySelector('.pf-progress i'); const m = /scaleX\\(([0-9.]+)\\)/.exec(i.style.transform); return [parseFloat(m[1]) * PMFilm.DUR, Date.now()]; }"
        js_stage = "() => [document.getElementById('st-video').currentTime, Date.now()]"
        vals = []
        for _ in range(3):
            for name, pg, js in (("A", a[1], js_phone), ("B", b[1], js_phone), ("Bühne", sp, js_stage)):
                t_film, wall = pg.evaluate(js)
                vals.append((name, t_film - wall / 1000))
        base = {}
        for name, v in vals:
            base.setdefault(name, []).append(v)
        med = {k: sorted(v)[1] for k, v in base.items()}
        spread = max(med.values()) - min(med.values())
        print(f"      Abweichung zwischen Bühne und zwei Handys: {spread * 1000:.0f} ms")
        assert spread < 0.45, med
        assert not sp.evaluate("document.getElementById('st-video').paused")
        # Filmlänge: Handy-Film, Leinwand-Video und Cue-Liste stimmen überein (eine Quelle: talk.py)
        assert a[1].evaluate("PMFilm.DUR") * 1000 == CONFIG["film"]["dur_ms"]
        dur_v = sp.evaluate("document.getElementById('st-video').duration")
        assert abs(dur_v - CONFIG["film"]["dur_ms"] / 1000) < 0.1, dur_v
        # Film-Adresse trägt die Länge als Version – so lädt kein Laptop einen alten Film aus dem Zwischenspeicher
        src = sp.evaluate("document.getElementById('st-video').getAttribute('src')")
        assert src.endswith("?v=%ds" % (CONFIG["film"]["dur_ms"] // 1000)), src
        # → während des Films schaltet nicht weiter (Schutz), zweites → schon
        sp.keyboard.press("ArrowRight"); time.sleep(0.6)
        assert srv.stage()["cue"]["nr"] == CUE["film"]
        sp.keyboard.press("ArrowRight"); time.sleep(0.8)
        assert srv.stage()["cue"]["nr"] == CUE["r1-open"]
        for ctx, pg in (a, b):
            see(pg, "Welche Personalkosten")
            expect(pg.locator("#filmlayer")).to_be_hidden()
            ctx.close()
        sctx.close()
    finally:
        srv.stop()


def test_buehne_tasten_und_fusszeile():
    srv = Server()
    try:
        sctx, sp = stage(srv, unlock=False)
        expect(sp.locator("#keymodal")).to_be_visible(timeout=5000)
        sp.fill("#keyinput", "falsch"); sp.keyboard.press("Enter")
        expect(sp.locator("#keyerr")).to_have_text("Schlüssel falsch.", timeout=5000)
        sp.fill("#keyinput", KEY); sp.keyboard.press("Enter")
        expect(sp.locator("#keymodal")).to_be_hidden(timeout=5000)
        expect(sp.locator("#st-cue")).to_have_text("Cue 0 von 6 · Warten (QR-Code, Team-Wand)")
        expect(sp.locator("#st-next")).to_contain_text("Film starten")
        sp.keyboard.press("ArrowRight")
        expect(sp.locator("#st-cue")).to_contain_text("Cue 1 von 6", timeout=5000)
        f1 = srv.stage()["filmAt"]
        time.sleep(0.3)
        sp.keyboard.press("r")                                     # Film neu starten
        time.sleep(0.6)
        assert srv.stage()["filmAt"] > f1
        sp.keyboard.press("ArrowLeft")
        expect(sp.locator("#st-cue")).to_contain_text("Cue 0 von 6", timeout=5000)
        sp.keyboard.press("4"); sp.keyboard.press("Enter")
        expect(sp.locator("#st-cue")).to_contain_text("Cue 4 von 6", timeout=5000)
        assert srv.stage()["cue"]["id"] == "r2-open"
        sp.keyboard.press("ArrowLeft")
        expect(sp.locator("#st-cue")).to_contain_text("Cue 3 von 6", timeout=5000)
        # Zurück in den Film-Cue startet den Film nicht neu
        f2 = srv.stage()["filmAt"]
        srv.goto(CUE["r1-open"]); srv.goto(CUE["film"])
        assert srv.stage()["filmAt"] == f2
        sctx.close()
    finally:
        srv.stop()


def test_qr_codes():
    try:
        import cv2, numpy as np
    except Exception:
        print("      (übersprungen: OpenCV fehlt)")
        return
    srv = Server()
    try:
        sctx, sp = stage(srv)
        expect(sp.locator(".qr-frame svg")).to_be_visible(timeout=5000)
        png = sp.locator(".qr-frame").screenshot()
        img = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR)
        val = cv2.QRCodeDetector().detectAndDecode(img)[0] or cv2.QRCodeDetectorAruco().detectAndDecode(img)[0]
        assert val == srv.url("/").rstrip("/"), val
        srv.goto(CUE["r1-open"])
        expect(sp.locator(".late svg")).to_be_visible(timeout=5000)
        expect(sp.locator(".fx-takeover")).to_have_count(0, timeout=6000)   # gelbe Einblendung zum Rundenstart ist vorbei
        png = sp.locator(".late .qr").screenshot()
        img = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR)
        img = cv2.copyMakeBorder(cv2.resize(img, None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST), 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=(255, 255, 255))
        val = cv2.QRCodeDetector().detectAndDecode(img)[0] or cv2.QRCodeDetectorAruco().detectAndDecode(img)[0]
        assert val == srv.url("/").rstrip("/"), val
        sctx.close()
    finally:
        srv.stop()


def test_keine_externen_anfragen_keine_cookies():
    srv = Server()
    try:
        origin = srv.url("/").rstrip("/")
        ctx = browser().new_context()
        seen = []
        ctx.on("request", lambda r: seen.append(r.url))
        set_cookie = []
        ctx.on("response", lambda r: set_cookie.append(r.url) if "set-cookie" in {k.lower() for k in r.headers} else None)
        for path in ["/", "/stage", "/desk"]:
            pg = ctx.new_page(); pg.goto(srv.url(path)); pg.wait_for_timeout(900)
        srv.goto(CUE["film"]); time.sleep(1.5)
        assert all(u.startswith(origin) or u.startswith("data:") for u in seen), [u for u in seen if not u.startswith(origin)]
        assert ctx.cookies() == [] and not set_cookie
        code, _, headers = srv.req("GET", "/api/stage?sv=0")
        assert "default-src 'self'" in headers.get("Content-Security-Policy", "")
        with urllib.request.urlopen(srv.url("/")) as r:
            assert r.headers.get("Set-Cookie") is None
        ctx.close()
        s = socket.create_connection(("127.0.0.1", srv.port))
        s.sendall(b"GET /../server.js HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")
        resp = s.recv(200).decode("latin1"); s.close()
        assert " 404 " in resp.split("\r\n")[0], resp
        # Film kommt in Teilen (Range), damit Safari ihn abspielt
        r = urllib.request.Request(srv.url("/media/film.mp4"), headers={"Range": "bytes=0-99"})
        with urllib.request.urlopen(r) as resp:
            assert resp.status == 206 and len(resp.read()) == 100
        # Website zeigt keine Arbeit und keinen Sprechtext
        pub = os.listdir(os.path.join(ROOT, "public"))
        assert not [f for f in pub if f.lower().endswith((".pdf", ".docx", ".pptx"))]
    finally:
        srv.stop()


def test_verlauf_auf_dem_handy():
    srv = Server()
    try:
        ctx, pg = phone(srv)
        pg.click("#tab-verlauf")
        see(pg, "Gleich geht es los.")
        srv.goto(CUE["film"])
        expect(pg.locator(".countdown")).to_be_visible(timeout=5000)
        close_film(pg)
        pg.click("#tab-verlauf")
        see(pg, "Film: Die Spur einer Rechnung")
        expect(pg.locator(".tl-item.now")).to_contain_text("Film", timeout=5000)
        srv.goto(CUE["r1-open"])
        see(pg, "Welche Personalkosten")                          # Runde holt das Handy zurück auf „Live“
        tap(pg, "a"); expect(pg.locator(".status.ok")).to_be_visible(timeout=5000)
        srv.goto(CUE["protokoll"])
        pg.click("#tab-verlauf")
        expect(pg.locator(".tl-sec-state.done")).to_have_count(5, timeout=6000)
        see(pg, "Ihre Wahl: 16 €")
        see(pg, "Die ganze Kette ist besprochen.")
        ctx.close()
    finally:
        srv.stop()


def test_layout_handy_groessen():
    os.makedirs(SHOTS, exist_ok=True)
    srv = Server()
    try:
        sizes = [320, 360, 390, 430]
        ph = {w: phone(srv, width=w, height=720) for w in sizes}
        sctx, sp = stage(srv)

        def check(tag, tab=None):
            for w, (ctx, pg) in ph.items():
                if tab:
                    pg.click("#tab-" + tab)
                pg.wait_for_timeout(300)
                m = pg.evaluate("""() => {
                  const de = document.documentElement;
                  const bad = [];
                  document.querySelectorAll('button').forEach(b => {
                    const r = b.getBoundingClientRect();
                    if (r.width && getComputedStyle(b).visibility !== 'hidden' && (r.height < 44 || r.right > window.innerWidth + 1 || r.left < -1))
                      bad.push(b.textContent.trim().slice(0, 30) + ' ' + Math.round(r.height));
                  });
                  return { sw: de.scrollWidth, iw: window.innerWidth, bad };
                }""")
                assert m["sw"] <= m["iw"] and m["iw"] == w, (tag, w, m)   # nichts verbreitert das Layout (auch keine Effekte)
                assert not m["bad"], (tag, w, m["bad"])
                pg.screenshot(path=os.path.join(SHOTS, f"handy_{w}px_{tag}.png"), full_page=True)
                if tab:
                    pg.click("#tab-live")
            sp.screenshot(path=os.path.join(SHOTS, f"buehne_{tag}.png"))

        for w, (ctx, pg) in ph.items():
            see(pg, "Team-Nr.")
        sp.wait_for_timeout(600)
        check("0_ausweis")
        for w, (ctx, pg) in ph.items():
            pg.click("#punch")
        check("0b_eingestempelt")
        sp.keyboard.press("ArrowRight")
        time.sleep(LEAD + 6.0)
        for w, (ctx, pg) in ph.items():
            pg.screenshot(path=os.path.join(SHOTS, f"handy_{w}px_1_film.png"))
        sp.screenshot(path=os.path.join(SHOTS, "buehne_1_film.png"))
        for w, (ctx, pg) in ph.items():
            close_film(pg)
        check("1b_verlauf", tab="verlauf")
        srv.goto(CUE["r1-open"])
        for w, (ctx, pg) in ph.items():
            see(pg, "Welche Personalkosten"); tap(pg, "b" if w == 320 else "a")
            expect(pg.locator(".status.ok")).to_be_visible(timeout=5000)
        check("2_runde1")
        sp.keyboard.press("ArrowRight")
        for w, (ctx, pg) in ph.items():
            see(pg, "Auflösung · Runde 1")
        sp.wait_for_timeout(3000)
        check("3_aufloesung1")
        sp.keyboard.press("ArrowRight")
        for w, (ctx, pg) in ph.items():
            see(pg, "Befund I")
        check("4_runde2")
        for w, (ctx, pg) in ph.items():
            answer_r2(pg, ["pruefen", "modell", "handeln"])
        check("4b_runde2_fertig")
        sp.keyboard.press("ArrowRight")
        for w, (ctx, pg) in ph.items():
            expect(pg.locator(".receipt")).to_be_visible(timeout=8000)
        sp.wait_for_timeout(3000)
        check("5_beleg")
        sp.keyboard.press("ArrowRight")
        for w, (ctx, pg) in ph.items():
            see(pg, "Ihr Ereignisprotokoll")
        sp.wait_for_timeout(3000)
        check("6_spur")
        check("6b_verlauf_ende", tab="verlauf")
        for ctx, _ in ph.values():
            ctx.close()
        sctx.close()
    finally:
        srv.stop()


TESTS = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]

if __name__ == "__main__":
    only = sys.argv[1:]
    ok = 0
    run = [t for t in TESTS if not only or any(o in t.__name__ for o in only)]
    t_all = time.time()
    for t in run:
        t0 = time.time()
        try:
            t()
            ok += 1
            print(f"OK    {t.__name__}  ({time.time() - t0:.1f} s)")
        except Exception:
            print(f"FEHLER {t.__name__}")
            traceback.print_exc()
    if B.browser:
        B.browser.close(); B.pw.stop()
    print(f"\n{ok} von {len(run)} Tests bestanden ({time.time() - t_all:.0f} s)")
    sys.exit(0 if ok == len(run) else 1)
