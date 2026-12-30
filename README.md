# Sachkunde-Trainer – Hundehalter NRW

Private, werbefreie und vollständig offline nutzbare Web-App zur Vorbereitung auf den Sachkundenachweis für Hundehalter nach § 11 Abs. 3 LHundG NRW.

- **Die 197 Fragen in 20 Kategorien, 197 Lösungen und 7 Zeichnungen sind fest in der App enthalten** (`assets/seed.json`) und werden beim ersten Start automatisch angelegt. Du musst nichts hochladen.
- **Kein Tracking, keine externen Aufrufe zur Laufzeit.** Die App lädt nur eigene Dateien; die Anmeldung geht an die eigene Serverless-Funktion `/api/login` auf derselben Domain.
- **Zugangsdaten stehen nicht mehr im Client-Code**, sondern als Secrets in Vercel (`user_name`, `user_password`, `user_name2`, `user_password2`).
- Alle Lernstände (Fortschritt, Notizen, Merkliste, Einstellungen, Verlauf, laufende Sitzung) liegen in der IndexedDB deines Browsers – **getrennt pro Nutzerkonto**.
- Optional lassen sich die beiden Original-PDFs unter „Import“ erneut einlesen (z. B. für eine aktualisierte Fassung); die PDF-Verarbeitung läuft komplett lokal (mitgeliefertes pdf.js).

## Funktionen

| Bereich | Inhalt |
|---|---|
| **Start** | Beim ersten Anmelden werden 197 Fragen, 197 Lösungen und die 7 Bilder (Fragen 6, 16, 26, 46, 56, 65, 75) automatisch angelegt. |
| **Import (optional)** | Original-PDFs („Sachkundefragen“ und „Sachkundefragen Lösungen“, Stand ab 01.01.2025) erneut einlesen → Prüfbericht mit Soll/Ist je Kategorie, fehlenden Lösungen/Bildern und Hinweisen (z. B. Frage 28 „28Was…“, Frage 85 „A, B. C“). |
| **Verwalten** | Alle Fragen durchsuchen/filtern und manuell bearbeiten: Fragetext, Kategorie, Antwortoptionen (2–4, A–D), Lösung, Bild, eigene Notiz, Merkliste. Nichts wird automatisch umformuliert oder erfunden. |
| **Lernen** | Nach Kategorie (oder alle gemischt) mit sofortiger Auflösung. Pro Option wird ausgeschrieben, ob sie richtig/falsch und angekreuzt/nicht angekreuzt ist. |
| **Prüfungssimulation** | 30 gemischte Fragen aus allen 20 Kategorien (mindestens eine je Kategorie), Auflösung erst nach dem Abgeben, Fragenübersicht zum Springen. Kein „bestanden/nicht bestanden“, sondern Vergleich mit dem selbst einstellbaren Lernziel (Standard 80 %). |
| **Fehlertraining** | Falsch beantwortete Fragen; als gelernt gilt eine Frage nach **2× richtig in Folge**. |
| **Merkliste** | Selbst markierte Fragen gesammelt oder einzeln üben. |
| **Übersicht** | Gelernt/Unsicher/Offen je Kategorie und gesamt, schwächste Kategorien, Verlauf der Simulationen. |
| **Daten** | Lernziel ändern, „Sicherung speichern“ (JSON mit Datum im Dateinamen und Versionsnummer), „Sicherung laden“ (vollständige Prüfung vor Bestätigung, Ersetzen erst nach Bestätigung), Fortschritt oder alle persönlichen Daten zurücksetzen (mitgelieferte Aufgaben werden danach neu angelegt). |

Bewertung: Eine Frage zählt nur dann als richtig, wenn **genau** die richtigen Optionen angekreuzt sind – keine mehr, keine weniger. Erklärungen gibt es nur als eigenes Notizfeld pro Frage.

## Nutzerkonten und Secrets

Die App enthält **keine** Passwörter im Quellcode. Die Anmeldung prüft die Serverless-Funktion `api/login.js` gegen Umgebungsvariablen (Vercel-Secrets):

| Secret | Bedeutung |
|---|---|
| `user_name` | Nutzername des ersten Kontos |
| `user_password` | Passwort des ersten Kontos |
| `user_name2` | Nutzername des zweiten Kontos (optional) |
| `user_password2` | Passwort des zweiten Kontos (optional) |
| `AUTH_SECRET` | Optionales eigenes Secret zum Signieren des Anmelde-Tokens (sonst wird `user_password` verwendet) |

- Die Namen werden ohne Beachtung der Groß-/Kleinschreibung verglichen. Echte Umlaute usw. werden unverändert als Nutzerkennung für die lokale Datenbank verwendet (klein geschrieben).
- Nach erfolgreicher Anmeldung liefert `/api/login` ein signiertes, 180 Tage gültiges Token. Die App speichert es zusammen mit dem Nutzernamen in `localStorage` (`sachkunde-trainer.auth`), sodass sie danach **auch offline** startet und angemeldet bleibt.
- Beim **ersten Anmelden auf einem Gerät** (oder nach Ablauf/Abmelden) wird Internet für die Serverprüfung benötigt. Schlägt die Prüfung fehl, weil offline, zeigt die App einen Hinweis.
- Jeder Nutzer hat auf demselben Gerät/Browser eine eigene lokale Datenbank (`sachkunde-trainer-<nutzer>`).

> **Sicherheitshinweis:** Der Zugang ist serverseitig geprüft, die Lernstände liegen aber lokal im Browser. Wer Zugriff auf das Gerät/Browserprofil hat, kann die lokalen Daten und das gespeicherte Token einsehen. Für die private Nutzung auf eigenen Geräten ist das ausreichend; ein Schutz gegen Personen mit Zugriff auf das entsperrte Gerät ist es nicht.

## App öffnen – ohne Entwicklerwerkzeuge

### Online (empfohlen für PC und Smartphone)

1. `https://sachkunde.vercel.app` im Browser öffnen (Chrome, Edge, Safari, Firefox).
2. Mit einem der in Vercel eingerichteten Konten anmelden. Beim ersten Öffnen **einmal online** sein – dabei lädt der Service Worker die App samt Aufgaben, pdf.js, CMaps und Schriften in den Offline-Cache.
3. Danach funktioniert die App auch ohne Internet (Lernen, Prüfungssimulation, Fehlertraining, Merkliste, Notizen, Sicherung).
4. Auf dem Smartphone über das Browsermenü „Zum Startbildschirm hinzufügen“ wie eine App ablegen.
5. Auf einem **anderen Gerät** beginnst du mit leeren Lernständen (die Aufgaben sind sofort da). Für den Umzug des Lernstands unter „Daten“ eine Sicherung exportieren und auf dem anderen Gerät laden.

### Lokal entwickeln

Die Anmeldung braucht die Serverless-Funktion, daher funktioniert ein reiner Dateiserver wie `python -m http.server` nicht für den Login. Lokal mit Vercel CLI:

```powershell
vercel link --project sachkunde --scope marko75sus-projects
vercel env pull .env.local        # holt Entwicklungs-Variablen (oder .env.local selbst anlegen)
vercel dev                        # startet App + /api/login lokal
```

Für lokale Tests genügt eine `.env.local` im Projektordner:

```
user_name=markus
user_password=markus
user_name2=karin
user_password2=karin
```

`.env*` und `.vercel` sind in `.gitignore` und `.vercelignore` ausgeschlossen und werden nicht committet oder veröffentlicht.

> Für die **Produktion** ist keine `.env` nötig: Die in Vercel hinterlegten Secrets werden zur Laufzeit in `api/login.js` injiziert.

## Projektstruktur

```
index.html                  App-Oberfläche (Navigation, Login-Container, SVG-Icons)
manifest.webmanifest        PWA-Manifest
sw.js                       Service Worker (Offline-Cache, Version siehe unten)
vercel.json                 Statisches Hosting + Cache-/Sicherheits-Header
api/
  login.js                  Serverless-Funktion: Login-Prüfung gegen Vercel-Secrets, Token
icons/                      App-Icons (192, 512)
assets/
  styles.css                Design-System (hell, warm, mobil-first)
  seed.json                 Mitgelieferte 197 Fragen, Lösungen und 7 Bilder (Data-URLs)
  db.js                     IndexedDB-Schicht (pro Nutzer eine DB)
  parser.js                 PDF-Parser (Fragen, Lösungen, Bildausschnitte) auf Basis pdf.js
  backup.js                 Sicherung erstellen/prüfen/wiederherstellen
  app-core.js               Zustand, Anmeldung, Routing, Übersicht, gemeinsame Helfer
  app-study.js              Lernen, Fehlertraining, Merkliste
  app-exam.js               Prüfungssimulation und Ergebnis
  app-import.js             Optionaler PDF-Import und Prüfbericht
  app-manage.js             Fragenliste und Editor
  app-data.js               Einstellungen, Sicherung, Zurücksetzen
  boot.js                   Startpunkt
vendor/pdfjs/               pdf.js 3.11.174 (min.js, Worker, CMaps, Standard-Schriften, Lizenz)
```

Die beiden Examens-PDFs sind **nicht** Teil des Repositorys und werden über `.vercelignore` auch nicht mit `vercel` hochgeladen. Die App enthält die Aufgaben als `assets/seed.json`; die PDFs werden nur zur Laufzeit lokal importiert, falls gewünscht.

## Offline-Cache aktualisieren

Der Service Worker cached die App komplett (inkl. `assets/seed.json`, pdf.js, CMaps, Schriften). Wenn du Dateien änderst/ergänzt, die im Cache liegen, erhöhe in `sw.js` die `CACHE_VERSION` (z. B. `sachkunde-trainer-v2` → `v3`) und nimm neue Dateien in `CORE_ASSETS` auf. `sw.js` selbst wird mit `Cache-Control: no-cache` ausgeliefert (siehe `vercel.json`).

## Hosting auf Vercel

1. Projekt `sachkunde` im Team `marko75sus-projects` (Produktions-URL `https://sachkunde.vercel.app`).
2. Secrets im Vercel-Dashboard unter Settings → Environment Variables hinterlegen (mindestens `user_name`, `user_password`; optional `user_name2`, `user_password2`, `AUTH_SECRET`).
3. Deployment per Git-Push auf `main` oder im Projektordner `vercel --prod`. Kein Build-Befehl, Framework Preset „Other“.
4. `vercel.json` setzt `Cache-Control: no-cache` für `sw.js` und `index.html` sowie `X-Content-Type-Options`, `Referrer-Policy` und `Permissions-Policy`.

## Datenschutz & Rechtliches

- Keine Analyse, keine Werbung, keine Schriftarten/CDNs von Drittanbietern, keine externen Netzwerkaufrufe. Der einzige Serveraufruf ist `POST /api/login` auf der eigenen Domain; das Passwort wird nur zur Prüfung übertragen, nicht gespeichert und nicht geloggt.
- Importierte PDFs und alle Lernstände verlassen das Gerät nicht.
- pdf.js steht unter Apache-2.0-Lizenz (`vendor/pdfjs/LICENSE`); die mitgelieferten CMaps/Schriften unter ihren jeweiligen Lizenzen (`vendor/pdfjs/standard_fonts/LICENSE_*`).
- Die Prüfungsinhalte stammen von der Tierärztekammer Nordrhein bzw. den zuständigen Stellen; die Rechte daran liegen bei den jeweiligen Herausgebern.
- Kein amtliches Angebot, keine Prüfungsgarantie; die App ist ein privates Lernwerkzeug.
