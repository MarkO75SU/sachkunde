# Sachkunde-Trainer – Agent Instructions

## Quick start
- Reine statische Web-App (Vanilla JS/HTML/CSS, kein Build, kein npm im Projekt). Kein Lint/Typecheck/Test-Skript vorhanden.
- Lokal starten: `python -m http.server 8080` im Projektordner, dann `http://127.0.0.1:8080` öffnen (nicht per `file://`).
- Externe E2E-Prüfung (Playwright, nicht im Repo): `C:\Users\markuso\AppData\Local\Temp\pwtest\e2e.js` (Chromium 1255, 89 Prüfungen); setzt laufenden Server auf Port 8123 voraus.
- Die beiden Prüfungs-PDFs sind per `.gitignore` vom öffentlichen Repo ausgeschlossen und nur lokal vorhanden.

## Architecture
- `index.html`: App-Shell, SVG-Icon-Sprite, Login-Container (`#login-screen`), Header mit `#user-box`, Navigation (`#main-nav` mit `data-nav` = `dashboard|learn|exam|errors|bookmarks|import|manage|data`), `#view`, `#toast`, `#modal-root`.
- Skript-Reihenfolge (global, kein Bundling): `vendor/pdfjs/pdf.min.js` → `assets/db.js` (`SachkundeDB`) → `assets/parser.js` (`SachkundeParser`) → `assets/backup.js` (`SachkundeBackup`) → `assets/app-core.js` (Namespace `window.ST`) → `app-study.js` → `app-exam.js` → `app-import.js` → `app-manage.js` → `app-data.js` → `boot.js`.
- `assets/app-core.js`: Zustand (`ST.state`), Login-Gate (`markus/markus`, `karin/karin`, sessionStorage `sachkunde-trainer.user`), Routing über Hash (`#start`, `#lernen`, `#pruefung`, `#fehlertraining`, `#merkliste`, `#import`, `#verwalten`, `#daten`), Übersicht, Fortschritt/Sitzungen, globale `data-action`-Delegation (`ST.actions`), `ST.viewRenderers`/`ST.viewAfter`.
- `assets/db.js`: eine IndexedDB `sachkunde-trainer-<user>` pro Nutzer; Stores `questions`(id), `images`(questionId, Blob), `progress`(questionId), `notes`(questionId), `bookmarks`(questionId), `settings`(key; `target`), `history`(id autoIncrement), `session`(id=`current`).
- `assets/parser.js`: pdf.js-basiert; erkennt Fragen an Schriftgröße/Position, Lösungen spaltenweise, Bildausschnitte über `paintImageXObject`-Rects + Seiten-Render (Scale 2 → PNG-Blob). `EXPECTED_IMAGE_NRS=[6,16,26,46,56,65,75]` (alle in Kategorie 1); Fragennummern sind nicht kategorieweise fortlaufend (z. B. Q1, Q31, Q41 in Kategorie 2).
- `assets/backup.js`: Format `{format:'sachkunde-backup', version:1, exportedAt, data}`; Bilder als Data-URLs; `validateBackup` prüft vollständig vor jedem Schreiben; Dateiname `sachkunde-sicherung-<user>-YYYY-MM-DD.json`; Verlauf behält `details`, `percent`, `categories`, `questionIds`.
- Fortschritt: `streak>=2` = gelernt; `attempts>0 && streak<2` = unsicher; Fehlerpool = `wrong>0 && streak<2`. Bewertung nur exakt (Set-Gleichheit) richtig. Keine bestanden/nicht-bestanden-Aussage, nur Lernziel-Vergleich (Standard 80 %).
- PWA: `manifest.webmanifest`, `icons/icon-{192,512}.png`, `sw.js` (Cache `sachkunde-trainer-v1`, `CORE_ASSETS` inkl. aller CMaps/Standard-Schriften unter `vendor/pdfjs/`; Navigation network-first mit Fallback `./index.html`, übrige same-origin GETs cache-first).
- `vercel.json`: no-cache für `sw.js`/`index.html`, Sicherheitsheader. Kein Server, keine externen Aufrufe zur Laufzeit.

## Key quirks
- Nach Änderungen an gecachten Dateien in `sw.js`: `CACHE_VERSION` erhöhen und ggf. `CORE_ASSETS` ergänzen.
- Neue Ansicht/Aktion: Renderer in `ST.viewRenderers.<view>` + ggf. `ST.viewAfter.<view>` registrieren, Aktionen in `ST.actions[name]` für `data-action`. `render()` rendert nur `#view`; Event-Listener dort in `viewAfter` neu binden (DOM wird ersetzt).
- Lernsitzungen (learn/errors/bookmarks) und Prüfung nutzen dasselbe `state.session`-Objekt; nach jeder Änderung `ST.persistSession()`. Der Modus `learn` braucht in `viewAfter.learn` ebenfalls `afterStudy()` (sonst bleiben Optionen/Notiz ohne Listener).
- `app-study.js` `nextStudy`-Analysen: Nach `next-question`/`exam-goto` wird erst nach `await persistSession()` neu gerendert – Automatisierung muss auf neue Frage warten (DOM-Karte enthält alte Checkboxen bis zum Render).
- PDF-Eigenheiten: verklebte Fragennummern (Q28, 33, 38, 43, 53, 58, 95) werden mit Hinweis getrennt; Lösung Q85 „A, B. C“ → `A,B,C` mit Hinweis; Q118 hat nur Optionen A/B.
- `hasImage` wird beim Laden aus dem `images`-Store neu berechnet; `solution`/`options` werden nur bei manueller Bearbeitung geändert, nie automatisch umformuliert.
- Login ist rein clientseitig (statische App) und kein echter Zugriffsschutz; IndexedDB-Daten bleiben pro Nutzer getrennt.
- UI-Sprache Deutsch; CSS-Klassen in `assets/styles.css` (u. a. `.notice.ok/.warn/.danger/.info`, `.badge.*`, `.option.is-correct/.is-wrong-selected/...`, `.btn-small`, `.modal-narrow`, `label.field`).
- Git: Remote `https://github.com/MarkO75SU/sachkunde` (öffentlich). PDFs und `.vercel` sind ignoriert. Für Vercel zusätzlich `.vercelignore` (PDFs, AGENTS.md, links.txt), damit die PDFs nicht öffentlich gehostet werden.
- Vercel-Projekt `projekt_sachkunde` (Team `marko75sus-projects`), Produktions-URL `https://projektsachkunde.vercel.app`; Deployment-URLs sind durch Vercel-Schutz nicht öffentlich, das Alias schon.

## Important files
| Pfad | Zweck |
|---|---|
| `index.html` | App-Shell, Skript-Reihenfolge, Icon-Sprite |
| `assets/app-core.js` | Kern: Zustand, Login, Routing, Übersicht, Sitzungen |
| `assets/app-study.js` | Lernen, Fehlertraining, Merkliste |
| `assets/app-exam.js` | Prüfungssimulation + Ergebnisdarstellung |
| `assets/app-import.js` | PDF-Import, Prüfbericht |
| `assets/app-manage.js` | Fragenliste + Editor-Modal |
| `assets/app-data.js` | Lernziel, Sicherung, Zurücksetzen |
| `assets/parser.js`, `assets/db.js`, `assets/backup.js` | Datenverarbeitung/Persistenz |
| `assets/styles.css` | komplettes Design-System |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline/PWA |
| `vercel.json`, `README.md` | Hosting, Nutzungsanleitung |
| `Sachkundefragen-*.pdf` (lokal, ignoriert) | Prüfungsfragen + Lösungen (58 S. / 10 S.) |
| `links.txt` | Quellen-URL Tierärztekammer |

## Verification
- E2E (Playwright) deckt ab: Login-Gate/Falschpasswort, PDF-Import (197/197/7, 20 Kategorien, Q28/Q85/Q118, Bilder), Bildanzeige, Auflösung mit Text-Flags, exakte Bewertung, Fehlertraining 2×-Streak, Merkliste, Prüfungssimulation (30 Fragen/20 Kategorien, 28/30, kein bestanden-Urteil, Verlauf), Editor, Lernziel, Reload-Persistenz, laufende Sitzung, Sicherung exportieren → alles löschen → importieren, ungültige Sicherung, Reset-Varianten, Nutzertrennung markus/karin, Mobilansicht 390 px, Service-Worker-Cache, Offline-Reload, Offline-Lernen, Offline-PDF-Import, keine externen Requests/Konsolenfehler.
- Nach Änderungen: `node --check assets/*.js sw.js` und E2E neu ausführen (Server auf 127.0.0.1:8123 im Projektordner starten).
- Nicht automatisiert geprüft: echte Smartphone-Browser (iOS Safari/Android Chrome), Vercel-Deployment, Push-Benachrichtigungen o. Ä. (nicht Teil der App).
