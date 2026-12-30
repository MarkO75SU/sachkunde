# Sachkunde-Trainer – Hundehalter NRW

Private, werbefreie und vollständig offline nutzbare Web-App zur Vorbereitung auf den Sachkundenachweis für Hundehalter nach § 11 Abs. 3 LHundG NRW.

- **Kein Server, kein Login-Backend, kein Tracking, keine externen Aufrufe zur Laufzeit.**
- **Die App bringt keine Fragen mit.** Du importierst deine beiden PDFs („Sachkundefragen“ und „Sachkundefragen Lösungen“, Stand ab 01.01.2025) direkt im Browser. Die PDF-Verarbeitung läuft komplett lokal (mitgeliefertes pdf.js); es wird nichts hochgeladen.
- Alle Daten (Fragen, Bilder, Fortschritt, Notizen, Merkliste, Einstellungen, Verlauf, laufende Sitzung) liegen in der IndexedDB deines Browsers – **getrennt pro Nutzerkonto** (`markus`, `karin`).

## Funktionen

| Bereich | Inhalt |
|---|---|
| **Import** | Beide PDFs auswählen → Parser erkennt 197 Fragen in 20 Kategorien, 197 Lösungen und die 7 Zeichnungen (Fragen 6, 16, 26, 46, 56, 65, 75). Prüfbericht mit Soll/Ist je Kategorie, fehlenden Lösungen/Bildern und Import-Hinweisen (z. B. Frage 28 „28Was…“, Frage 85 „A, B. C“). |
| **Verwalten** | Alle Fragen durchsuchen/filtern und manuell bearbeiten: Fragetext, Kategorie, Antwortoptionen (2–4, A–D), Lösung, Bild, eigene Notiz, Merkliste. Nichts wird automatisch umformuliert oder erfunden. |
| **Lernen** | Nach Kategorie (oder alle gemischt) mit sofortiger Auflösung. Pro Option wird ausgeschrieben, ob sie richtig/falsch und angekreuzt/nicht angekreuzt ist. |
| **Prüfungssimulation** | 30 gemischte Fragen aus allen 20 Kategorien (mindestens eine je Kategorie), Auflösung erst nach dem Abgeben, Fragenübersicht zum Springen. Kein „bestanden/nicht bestanden“, sondern Vergleich mit dem selbst einstellbaren Lernziel (Standard 80 %). |
| **Fehlertraining** | Falsch beantwortete Fragen; als gelernt gilt eine Frage nach **2× richtig in Folge**. |
| **Merkliste** | Selbst markierte Fragen gesammelt oder einzeln üben. |
| **Übersicht** | Gelernt/Unsicher/Offen je Kategorie und gesamt, schwächste Kategorien, Verlauf der Simulationen. |
| **Daten** | Lernziel ändern, „Sicherung speichern“ (JSON mit Datum im Dateinamen und Versionsnummer), „Sicherung laden“ (vollständige Prüfung vor Bestätigung, Ersetzen erst nach Bestätigung), Fortschritt oder alle Daten zurücksetzen. |

Bewertung: Eine Frage zählt nur dann als richtig, wenn **genau** die richtigen Optionen angekreuzt sind – keine mehr, keine weniger. Erklärungen gibt es nur als eigenes Notizfeld pro Frage.

## Nutzerkonten

Die App ist mit einem rein **clientseitigen** Zugangsschutz versehen:

| Nutzername | Passwort |
|---|---|
| `markus` | `markus` |
| `karin` | `karin` |

Jeder Nutzer hat auf demselben Gerät/Browser eine eigene lokale Datenbank (`sachkunde-trainer-markus` bzw. `sachkunde-trainer-karin`).

> **Hinweis:** Da die App rein statisch im Browser läuft, ist der Passwortschutz nur eine Zugangshürde und **kein echter Schutz** vor technisch versierten Personen mit Zugriff auf Gerät/Browser oder den Quellcode. Für echte Zugangskontrolle wäre ein Server-Login nötig, was der Offline-Anforderung widerspricht.

## App öffnen – ohne Entwicklerwerkzeuge

Die App ist eine reine statische Website (HTML/CSS/JS, kein Build, kein npm nötig).

### Variante A: Online (empfohlen für PC und Smartphone)

1. Die Seite ist als statische Website z. B. bei **Vercel** oder **GitHub Pages** gehostet (Projektordner als Ganzes veröffentlichen).
2. URL auf PC oder Smartphone im Browser öffnen (Chrome, Edge, Safari, Firefox).
3. Beim ersten Öffnen **einmal online sein** – dabei lädt der Service Worker die App samt pdf.js, CMaps und Schriften in den Offline-Cache.
4. Danach funktioniert die Seite auch ohne Internet. Auf dem Smartphone kannst du sie über das Browsermenü „Zum Startbildschirm hinzufügen“ wie eine App ablegen.
5. Auf einem **anderen Gerät** beginnst du leer: Dort anmelden, die beiden PDFs importieren, und wenn du deinen Lernstand mitnehmen willst, unter „Daten“ deine Sicherungsdatei exportieren und auf dem anderen Gerät laden.

### Variante B: Lokal auf dem PC (nur dieses Gerät)

Im Projektordner (dort liegen `index.html` und die beiden PDFs) einen der folgenden Befehle ausführen und `http://localhost:8080` im Browser öffnen:

```powershell
# mit Python (meist vorhanden)
python -m http.server 8080

# oder mit Node.js
npx serve -l 8080
```

Wichtig: nicht per Doppelklick auf `index.html` öffnen (`file://`), weil Browser dort Service Worker/IndexedDB einschränken – über `http://localhost` funktioniert alles.

### Erster Start

1. Anmelden (z. B. `markus` / `markus`).
2. Menü **Import** → „Sachkundefragen“-PDF und „Sachkundefragen Lösungen“-PDF auswählen → **PDFs importieren**.
3. Prüfbericht ansehen: 197 Fragen, 197 Lösungen, 7 Bilder; Hinweise (z. B. Fragen 28, 33, …) kannst du unter **Verwalten** prüfen und mit „Hinweis geprüft“ abhaken.
4. Loslegen mit **Lernen**, **Prüfung**, **Fehlertraining** oder **Merkliste**.

## Projektstruktur

```
index.html                  App-Oberfläche (Navigation, Login-Container, SVG-Icons)
manifest.webmanifest        PWA-Manifest
sw.js                       Service Worker (Offline-Cache, Version siehe unten)
vercel.json                 Statisches Hosting + Cache-/Sicherheits-Header
icons/                      App-Icons (192, 512)
assets/
  styles.css                Design-System (hell, warm, mobil-first)
  db.js                     IndexedDB-Schicht (pro Nutzer eine DB)
  parser.js                 PDF-Parser (Fragen, Lösungen, Bildausschnitte) auf Basis pdf.js
  backup.js                 Sicherung erstellen/prüfen/wiederherstellen
  app-core.js               Zustand, Login, Routing, Übersicht, gemeinsame Helfer
  app-study.js              Lernen, Fehlertraining, Merkliste
  app-exam.js               Prüfungssimulation und Ergebnis
  app-import.js             PDF-Import und Prüfbericht
  app-manage.js             Fragenliste und Editor
  app-data.js               Einstellungen, Sicherung, Zurücksetzen
  boot.js                   Startpunkt
vendor/pdfjs/               pdf.js 3.11.174 (min.js, Worker, CMaps, Standard-Schriften, Lizenz)
```

Die beiden Examens-PDFs sind **nicht** Teil des Repositorys und werden über `.vercelignore` auch nicht mit `vercel` hochgeladen (nur lokal, werden zur Laufzeit importiert). Die App selbst enthält keine Prüfungsfragen.

## Offline-Cache aktualisieren

Der Service Worker cached die App komplett (inkl. pdf.js, CMaps, Schriften). Wenn du Dateien änderst/ergänzt, die im Cache liegen, erhöhe in `sw.js` die `CACHE_VERSION` (z. B. `sachkunde-trainer-v1` → `v2`) und nimm neue Dateien in `CORE_ASSETS` auf. `sw.js` selbst wird mit `Cache-Control: no-cache` ausgeliefert (siehe `vercel.json`).

## Hosting auf Vercel

1. Repository zu GitHub pushen und in Vercel importieren (Framework Preset: „Other“, kein Build-Befehl, Output = Projektwurzel) **oder** im Projektordner `vercel --prod` ausführen (Vercel CLI muss angemeldet sein).
2. `vercel.json` setzt bereits `Cache-Control: no-cache` für `sw.js` und `index.html` sowie `X-Content-Type-Options`, `Referrer-Policy` und `Permissions-Policy`.

## Datenschutz & Rechtliches

- Keine Netzwerkaufrufe zur Laufzeit außer dem Laden der eigenen statischen Dateien; keine Analyse, keine Schriftarten/CDNs von Drittanbietern.
- Importierte PDFs und alle Lernstände verlassen das Gerät nicht.
- pdf.js steht unter Apache-2.0-Lizenz (`vendor/pdfjs/LICENSE`); die mitgelieferten CMaps/Schriften unter ihren jeweiligen Lizenzen (`vendor/pdfjs/standard_fonts/LICENSE_*`).
- Die Prüfungs-PDFs stammen von der Tierärztekammer Nordrhein bzw. den zuständigen Stellen; die Rechte daran liegen bei den jeweiligen Herausgebern.
- Kein amtliches Angebot, keine Prüfungsgarantie; die App ist ein privates Lernwerkzeug.
