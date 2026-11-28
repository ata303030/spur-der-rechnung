# Live-Seite „Process Mining im Controlling“

Kleine Website für den Vortrag: Film auf Leinwand **und** Handys, zwei Live-Runden, Fahrplan des Vortrags und am Ende
die eigene „Spur“ jedes Handys. Sie braucht nur Node.js – keine Pakete, keine Datenbank.

| Seite | Adresse | Wofür |
|---|---|---|
| Handy | `https://spur-der-rechnung.onrender.com/` | Publikum macht anonym mit (kein Login, keine Namen, keine Cookies) |
| Bühne | `…/stage` | Läuft in Chrome im Vollbild neben PowerPoint auf dem Beamer |
| Desk | `…/desk` | Reserve-Steuerung auf deinem Handy, Zähler, „Alle Antworten löschen“ |

**Was die Handys zeigen:** einen gelben Team-Ausweis mit Nummer und Stempelfeld („Einstempeln“), den Film als zweiten
Bildschirm (das Ereignisprotokoll schreibt sich synchron zur Leinwand mit), die zwei Runden zum Antippen („gebucht“),
oben immer eine Fahrplan-Leiste und unter „Verlauf“ die Kernaussagen, die Bilanz als Beleg aus dem Drucker und zum Fazit
die eigene Spur durch den Vortrag – ein Ereignisprotokoll wie im Film, mit Bearbeitungs- und Wartezeit.

**Effekte (helles Design wie die Folien):** Beim Öffnen einer Runde werden Leinwand und alle Handys gleichzeitig für etwa
2 Sekunden gelb („Auftrag 1“). Jede Stimme fliegt auf der Leinwand als Punkt in den Zähler, ein Live-Ereignisprotokoll
läuft mit (nur Uhrzeit und laufende Nummer, keine Wahl). Neue Handys fliegen vom QR-Code in die Team-Wand. Bei der
Auflösung wachsen die Balken nach kurzer Spannung, die passende Antwort bekommt Stempel und Konfetti. Auf der
Prozesslandkarte des Raums laufen Token über die Kanten. Im Hintergrund der Bühne fließt ruhig ein Prozessnetz.
Wer am Gerät „Bewegung reduzieren“ eingestellt hat, sieht alles ohne Effekte.

Ergebnisse verlassen den Server erst bei der Auflösung (Blind-Modus). Vorher zeigen Bühne und Desk nur, **wie viele**
abgestimmt haben. Auch die Kernaussagen im „Verlauf“, die eine Lösung verraten würden, schickt der Server erst nach der Auflösung.

---

## 1. Online stellen (einmalig, ca. 15 Minuten)

### Schritt A – GitHub
1. Auf github.com anmelden. Oben rechts **+** → **New repository**.
2. Name: `spur-der-rechnung`. Sichtbarkeit: **Public** (Render liest das Repository dann ohne Konto-Verknüpfung;
   es enthält nur den Code der Website – keine Arbeit, keinen Sprechtext). **Create repository**.
3. Auf der leeren Seite auf den Link **uploading an existing file** klicken (oder **Add file → Upload files**).
4. Den entpackten Ordner auf dem Mac öffnen, **alle** Dateien und Ordner markieren (Cmd+A) und in das Browserfenster ziehen.
   Wichtig: Ordner nur per Ziehen hochladen – im Auswahldialog lassen sich keine Ordner wählen.
   Oben müssen danach u. a. `server.js`, `package.json`, `cues.json` und der Ordner `public` stehen.
5. Unten **Commit changes** klicken.

### Schritt B – Render (neuer Dienst, die alte Seite bleibt unverändert)
1. Auf render.com mit GitHub anmelden.
2. **New → Web Service** → Reiter **Public Git Repository** → Adresse `https://github.com/DEIN-NAME/spur-der-rechnung`
   eintragen → **Connect**. (Nicht das alte Repository aus der Liste wählen.)
3. Einstellungen:
   - **Name:** `spur-der-rechnung` (genau so – daraus wird die Adresse `spur-der-rechnung.onrender.com`)
   - **Region:** Frankfurt (EU Central)
   - **Branch:** `main`
   - **Language / Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
4. Unter **Environment Variables**: **Add Environment Variable** → Key `ADMIN_KEY`, Value: dein eigener Schlüssel
   (z. B. ein Satz ohne Leerzeichen). Den Schlüssel brauchst du später auf Bühne und Desk. Gib ihn niemandem.
5. **Deploy Web Service** klicken.
6. Warten, bis unter **Events** „**Deploy succeeded**“ steht und in den **Logs** „**Your service is live**“ sowie
   `Live-Seite läuft auf Port … · Schlüssel gesetzt`.

### Schritt C – Prüfen (Prüfliste)
- [ ] Oben links bei Render steht die Adresse **https://spur-der-rechnung.onrender.com**.
      Steht dort etwas anderes (z. B. mit Zusatz wie `-abcd`), war der Name schon vergeben: Schick mir die Adresse,
      dann erneuere ich die QR-Codes in der PowerPoint.
- [ ] Handy: `…/desk` öffnen, Schlüssel eingeben → dort steht „**Cue 0 von 6**“ und „**0 im Team**“ (Desk und Bühne zählen nicht mit).
- [ ] QR-Code auf Folie 1 mit einem zweiten Handy scannen → es zeigt den **Team-Ausweis mit Nr. 001**, der Desk „**1 im Team**“.
- [ ] Laptop: `…/stage` öffnen, **K** drücken, Schlüssel eingeben, **F** für Vollbild → Fußzeile zeigt
      „Nächster Tastendruck → Film starten“.
- [ ] Probe Film: → drücken. Leinwand **und** Handy zählen 3-2-1 herunter, dann läuft der Film auf beiden gleichzeitig.
- [ ] Probe Runden: nach dem Film → (Bühne fragt einmal nach, also zweimal →), auf dem Handy tippen, → (Auflösung) usw.
      Am Ende zeigt das Handy den Beleg; mit → (Cue 6) erscheinen „Ihre Spur“ und die Prozesslandkarte des Raums.
- [ ] Danach alle Test-Tabs schließen und auf dem Desk **Alle Antworten löschen** → **Ja, löschen**.

---

## 2. Im Vortrag

**PowerPoint ändert sich nicht live.** Für den Film (Folie 1) und die Live-Runden (Folien 7 und 9) wechselst du mit
**Cmd+Tab** zur Bühne (Chrome), drückst → und wechselst mit Cmd+Tab zurück.

| Taste auf der Bühne | Wirkung |
|---|---|
| → · Leertaste · PageDown · Enter (Clicker) | nächster Cue |
| ← · PageUp | ein Cue zurück (der Film startet dabei nicht neu) |
| Zahl + Enter | springt zu diesem Cue (z. B. `4` Enter) |
| **R** | Film neu starten (nur im Film-Cue) |
| **K** | Schlüssel eingeben (bleibt nur in diesem Tab) |
| **F** | Vollbild an/aus |

Die Fußzeile der Bühne sagt immer, was der nächste Tastendruck auslöst. **Schutz:** Während des Films und bis 12 s danach
schaltet → nicht sofort weiter, sondern fragt nach (zweites → innerhalb von 4 s). So öffnet ein versehentlicher Clicker-Druck
nach dem Film nicht schon Runde 1.

| Cue | Bühne zeigt | Handys zeigen |
|---|---|---|
| 0 | QR-Code, Team-Wand (jedes Feld ein Handy) | Team-Ausweis, „Einstempeln“ |
| 1 | 3 s Countdown, dann Film (25 s) | Countdown, dann Film als zweiter Bildschirm |
| 2 | 2 s gelbe Einblendung, dann Runde 1: Zähler mit einfliegenden Stimmen, Live-Ereignisprotokoll, Stoppuhr | 2 s gelb, dann Auftrag 1: Beleg 4711, 16 € / 1.168 € / 0 € |
| 3 | Prüfbericht Runde 1 (Spannung, Balken wachsen, Stempel, Rechnung groß) | Ergebnis, eigene Wahl (bei Treffer Konfetti) |
| 4 | 2 s gelbe Einblendung, dann Runde 2 mit „fertig“-Zähler | 2 s gelb, dann Auftrag 2: Befunde I–III |
| 5 | Prüfbericht Runde 2 + Team-Bilanz | Beleg aus dem Drucker mit persönlicher Bilanz („3 / 4“) und Prüfsiegel |
| 6 | Ereignisprotokoll des Raums mit laufenden Token (optional, Fragerunde) | eigene Spur + Prozesslandkarte des Raums |

„Ihre Spur“ schaltet sich auf den Handys auch ohne Cue 6 von selbst frei, sobald laut Zeitplan das Fazit erreicht ist.

---

## 3. Gut zu wissen

- **Schlafmodus:** Der kostenlose Dienst schläft nach ca. 15 Minuten ohne Besucher und braucht dann etwa eine Minute
  zum Aufwachen. Deshalb die Bühne **mindestens 10 Minuten vor dem Vortrag** öffnen (K → Schlüssel, F → Vollbild).
  Solange die Bühne offen ist, bleibt der Dienst wach.
- **„N im Team“** zählt alle Handy-Seiten seit dem letzten Löschen – auch deine Test-Tabs. Also: Test-Tabs schließen
  (auch auf dem Laptop), dann Desk → **Alle Antworten löschen**. Nach jeder Probe wiederholen.
- **Gleichzeitiger Film:** Bühne und Handys rechnen mit der Uhr des Servers; im Test lagen Bühne und zwei Handys
  weniger als 0,1 s auseinander. Wer später beitritt, steigt mitten im Film ein oder sieht ihn danach mit
  „Intro noch einmal ansehen“. Der Film läuft ohne Ton; auf den Handys ist er gezeichnet, nicht geladen (kaum Datenverbrauch).
- **Einstempeln** hält auf vielen Handys den Bildschirm an und lässt Android-Handys bei Film-Einträgen kurz vibrieren.
  Wer nicht einstempelt, macht trotzdem voll mit.
- **Geräte-Limit:** 400 Handys gleichzeitig. Getestet: 400 Geräte treten bei und stimmen ab, jede Team-Nummer kommt
  genau einmal vor, das 401. wird freundlich abgewiesen („Der Raum ist voll“).
- **Gespeicherter Zustand:** Stimmen werden in `data/state.json` gesichert und überstehen einen Neustart des Programms.
  Ein **Update** auf Render (neuer Deploy) oder das Aufwachen aus dem Schlafmodus startet mit **leerem** Zustand – vor
  dem Vortrag sowieso gewollt.
- **Updates:** auf GitHub im Repository **Add file → Upload files**, den Inhalt des neuen Ordners hineinziehen (gleiche
  Namen werden ersetzt) → **Commit changes**. Dann bei Render im Dienst oben rechts **Manual Deploy → Deploy latest commit**
  (bei der Verbindung über „Public Git Repository“ veröffentlicht Render nicht von selbst). Warten bis „Deploy succeeded“,
  danach den Desk prüfen („Cue 0 von 6“) und die Bühne einmal neu laden.
- **Schlüssel vergessen:** Render → dein Dienst → **Environment** → `ADMIN_KEY` ansehen oder ändern (danach startet der Dienst neu).

## 4. Datenschutz
- Keine Anmeldung, keine Namen, keine Cookies. Jedes Handy bekommt nur eine zufällige Geräte-Nummer im eigenen
  Browser-Speicher (damit eine Stimme pro Handy gilt) und eine fortlaufende Team-Nummer.
- Gespeichert werden je Handy nur: Zeitpunkt des Beitritts, die Stimmen mit ihren Zeitpunkten und wie oft umentschieden
  wurde. Daraus entsteht die eigene Spur – **die sieht nur das jeweilige Handy**. Bühne und Desk sehen nur Summen und Mediane.
- Die App speichert **keine IP-Adressen**. Render selbst führt technische Zugriffsprotokolle (Plattform-Betrieb).
- Keine Anfragen an fremde Server: Schriften (Inter und PM Mono, SIL Open Font License, siehe `public/fonts`),
  QR-Generator und Film sind eingebettet.
- „Alle Antworten löschen“ entfernt alles. Die Live-Ergebnisse sind eine **Veranschaulichung im Hörsaal, kein Studienergebnis**.

## 5. Für Technik-Interessierte (optional)
- Lokal starten: `ADMIN_KEY=test node server.js` → `http://localhost:3000`
- Umgebungsvariablen: `ADMIN_KEY` (Pflicht), `PORT`, `MAX_DEVICES` (Standard 400), `DATA_FILE`.
- Dateien: `public/filmphone.js` (Handy-Film, gezeichnet), `public/media/film.mp4` (Leinwand-Film), `public/phone.js`,
  `public/stage.js`, `public/desk.js`, `public/fx.js` (Effekte: Konfetti, Token-Flüge, Einblendung, Zählwerk,
  Prozessfluss – rein dekorativ, ohne fremde Bibliotheken), `cues.json` (Fragen, Cues, Verlauf – erzeugt aus derselben
  Textquelle wie Folien, Ablaufplan und Sprechtext-PDF).
- Tests: `python3 tests/test_live.py` (braucht Python mit Playwright und Chromium; optional OpenCV für den QR-Test).
  17 Tests: Zählen, Blind-Modus mit gesperrtem Verlauf, doppelte Stimmen und Umentscheiden, Rechte, Reset, Neustart,
  Verbindungsabbruch, Geräte-Limit, 400 Geräte, Beleg, eigene Spur und Raum, Film gleichzeitig auf Bühne und zwei Handys,
  Tastatur und Film-Schutz, QR-Codes, keine externen Anfragen/Cookies, Verlauf, Layout bei 320/360/390/430 px
  (auch während der Effekte wird nichts breiter als der Bildschirm).
