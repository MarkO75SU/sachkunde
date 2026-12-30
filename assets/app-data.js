/* Daten & Einstellungen: Lernziel, Sicherung exportieren/importieren, Zurücksetzen. */
(function () {
  'use strict';

  const ST = window.ST;
  const state = ST.state;
  const db = ST.db;
  const backup = ST.backup;
  const esc = ST.esc;
  const icon = ST.icon;

  function renderData() {
    const target = state.settings.target;
    const bs = state.backupState;
    let html = '<div class="page-head"><div><span class="eyebrow">Daten</span><h1>Daten &amp; Einstellungen</h1>' +
      '<p>Die 197 Aufgaben und 7 Bilder sind fest in der App enthalten und stehen jedem Nutzer sofort zur Verfügung. Dein Lernstand wird automatisch lokal in IndexedDB gespeichert – getrennt pro Nutzerkonto in diesem Browser. Für ein anderes Gerät nutzt du die Sicherung.</p></div></div>';

    html += '<div class="grid grid-2">' +
      '<section class="card"><div class="card-head"><h2>Lernziel</h2><span class="badge accent">' + target + ' %</span></div>' +
      '<p class="small muted">Es gibt keine amtlich festgelegte Fehlerquote. Die App zeigt deshalb kein „bestanden/nicht bestanden“, sondern vergleicht dein Ergebnis mit diesem selbst einstellbaren Lernziel (Vorgabe 80 %).</p>' +
      '<label class="field" style="max-width:220px;margin-top:.7rem">Lernziel in Prozent<input class="input" id="target-input" type="number" min="0" max="100" step="1" value="' + esc(target) + '"></label>' +
      '<p class="small muted" style="margin-top:.35rem">Gilt für neue Auswertungen und die Anzeige „Lernziel erreicht/verfehlt“.</p></section>' +

      '<section class="card"><div class="card-head"><h2>Sicherung speichern</h2>' + icon('download') + '</div>' +
      '<p class="small muted">Exportiert <strong>alle</strong> Daten dieses Nutzers in eine JSON-Datei: Fragen, Bilder, Fortschritt, Notizen, Merkliste, Einstellungen, Verlauf und eine laufende Sitzung. Der Dateiname enthält das Datum, der Inhalt eine Versionsnummer (' + backup.VERSION + ').</p>' +
      '<p class="small" style="margin-top:.5rem"><strong>Dateiname:</strong> ' + esc(backup.backupFilename(new Date(), state.user)) + '</p>' +
      '<div class="btn-row" style="margin-top:.8rem"><button class="btn" type="button" data-action="backup-save">' + icon('download') + 'Sicherung speichern</button>' +
      '<span class="small muted">' + state.questions.length + ' Fragen · ' + state.images.size + ' Bilder</span></div></section>' +
      '</div>';

    html += '<section class="card" style="margin-top:.9rem"><div class="card-head"><h2>Sicherung laden</h2>' + icon('upload') + '</div>' +
      '<p class="small muted">Wähle eine zuvor exportierte JSON-Sicherung. Die Datei wird <strong>zuerst vollständig geprüft</strong>; erst nach deiner Bestätigung werden die aktuellen Daten dieses Nutzers ersetzt. Eine fehlerhafte Datei verändert keine vorhandenen Daten.</p>' +
      '<div class="btn-row" style="margin-top:.7rem;align-items:flex-end"><label class="field grow" style="max-width:420px">Sicherungsdatei (.json)<input class="input" id="backup-file" type="file" accept="application/json,.json"></label></div>';

    if (bs && bs.type === 'error') {
      const errs = bs.errors || [];
      html += '<div class="notice danger" style="margin-top:.8rem" role="alert">' + icon('alert') + '<div><strong>Sicherung ungültig' + (bs.filename ? ' (' + esc(bs.filename) + ')' : '') + '</strong>' +
        '<p>Die Datei wurde abgelehnt. Deine vorhandenen Daten sind unverändert.</p><ul class="list-clean small">' +
        errs.slice(0, 12).map((e) => '<li>' + esc(e) + '</li>').join('') + (errs.length > 12 ? '<li>… und ' + (errs.length - 12) + ' weitere Fehler</li>' : '') + '</ul></div></div>';
    }
    if (bs && bs.type === 'ready') {
      const s = bs.summary;
      html += '<div class="notice warn" style="margin-top:.8rem" role="status">' + icon('alert') + '<div style="flex:1"><strong>Sicherung geprüft – überschreiben bestätigen</strong>' +
        '<p>Datei: ' + esc(bs.filename) + ' · Version ' + esc(bs.version) + (s.exportedAt ? ' · exportiert am ' + esc(ST.fmtDateTime(s.exportedAt)) : '') + '</p>' +
        '<p>Inhalt: ' + s.questions + ' Fragen, ' + s.images + ' Bilder, ' + s.progress + ' Fortschrittseinträge, ' + s.notes + ' Notizen, ' + s.bookmarks + ' Merkzettel, ' + s.history + ' Verlaufseinträge.</p>' +
        '<p><strong>Achtung:</strong> Alle aktuell gespeicherten Daten des Nutzers „' + esc(state.user) + '“ auf diesem Gerät werden vollständig ersetzt.</p>' +
        '<div class="btn-row" style="margin-top:.6rem"><button class="btn btn-accent" type="button" data-action="backup-confirm">' + icon('check') + 'Daten ersetzen und laden</button>' +
        '<button class="btn btn-secondary" type="button" data-action="backup-cancel">Abbrechen</button></div></div></div>';
    }
    html += '</section>';

    html += '<section class="card" style="margin-top:.9rem"><div class="card-head"><h2>Zurücksetzen</h2>' + icon('repeat') + '</div>' +
      '<div class="grid grid-2">' +
      '<div><h3>Nur Fortschritt zurücksetzen</h3><p class="small muted" style="margin-top:.3rem">Löscht Antworten, Fehlertraining, Verlauf der Prüfungssimulationen und die laufende Sitzung. Fragen, Bilder, Notizen, Merkliste und Einstellungen bleiben erhalten.</p>' +
      '<button class="btn btn-secondary" type="button" data-action="reset-progress" style="margin-top:.6rem">' + icon('repeat') + 'Fortschritt zurücksetzen</button></div>' +
      '<div><h3>Alle Daten löschen</h3><p class="small muted" style="margin-top:.3rem">Löscht alle persönlichen Daten dieses Nutzers: Fortschritt, Notizen, Merkliste, Einstellungen, Verlauf, laufende Sitzung sowie eigene Änderungen an Fragen und Bildern. Anschließend werden die 197 mitgelieferten Aufgaben und 7 Bilder neu angelegt.</p>' +
      '<button class="btn btn-danger" type="button" data-action="reset-all" style="margin-top:.6rem">' + icon('x') + 'Alle Daten löschen</button></div>' +
      '</div></section>';

    html += '<section class="section"><div class="card tight"><div class="card-head"><h3>Offline &amp; Speicherung</h3>' + icon('info') + '</div>' +
      '<ul class="list-clean small muted">' +
      '<li>Die App ist nach dem ersten Laden online als PWA zwischengespeichert und funktioniert danach ohne Internet. Fragen, Bilder, Lernen, Speichern und Sichern laufen komplett lokal.</li>' +
      '<li>Es gibt keinen Server, kein Login-Konto, kein Tracking und keine externen Aufrufe zur Laufzeit; pdf.js wird mitgeliefert.</li>' +
      '<li>Jeder Nutzer (markus/karin) hat in diesem Browser eine eigene lokale Datenbank. Auf einem anderen Gerät oder nach dem Löschen der Browserdaten brauchst du eine Sicherungsdatei.</li>' +
      '<li>Der Passwortschutz ist rein clientseitig umgesetzt (statische Offline-App) und dient als Zugangshürde, nicht als Schutz vor technisch versierten Personen mit Gerätezugriff.</li>' +
      '</ul></div></section>';
    return html;
  }

  function afterData() {
    const target = document.getElementById('target-input');
    if (target) {
      target.addEventListener('change', async () => {
        let v = Number(String(target.value).replace(',', '.'));
        if (!Number.isFinite(v)) v = state.settings.target;
        v = Math.max(0, Math.min(100, Math.round(v)));
        try {
          await db.setSetting('target', v);
          state.settings.target = v;
          target.value = String(v);
          ST.toast('Lernziel auf ' + v + ' % gesetzt.');
          ST.render();
        } catch (err) {
          ST.toast('Lernziel konnte nicht gespeichert werden.', true);
        }
      });
    }
    const bf = document.getElementById('backup-file');
    if (bf) {
      bf.addEventListener('change', async () => {
        const file = bf.files && bf.files[0];
        if (!file) return;
        let result;
        try {
          const text = await file.text();
          let obj;
          try { obj = JSON.parse(text); }
          catch (_) { throw new Error('Die Datei enthält kein gültiges JSON.'); }
          const check = backup.validateBackup(obj);
          if (!check.ok) {
            state.backupState = { type: 'error', filename: file.name, errors: check.errors };
          } else {
            state.backupState = { type: 'ready', filename: file.name, version: obj.version, summary: check.summary, payload: check.payload };
          }
        } catch (err) {
          state.backupState = { type: 'error', filename: file.name, errors: [err && err.message ? err.message : String(err)] };
        }
        ST.render();
      });
    }
  }

  ST.viewRenderers.data = renderData;
  ST.viewAfter.data = afterData;

  ST.actions['backup-save'] = async () => {
    try {
      const data = await db.getAllData();
      const obj = await backup.createBackup(data);
      const filename = backup.backupFilename(new Date(), state.user);
      const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      ST.toast('Sicherung gespeichert: ' + filename);
    } catch (err) {
      ST.toast('Sicherung fehlgeschlagen: ' + (err && err.message ? err.message : err), true);
    }
  };

  ST.actions['backup-confirm'] = async () => {
    const bs = state.backupState;
    if (!bs || bs.type !== 'ready' || !bs.payload) return;
    try {
      await db.replaceAllData(bs.payload);
      await ST.loadState();
      state.backupState = null;
      state.studySummary = null;
      state.lastResult = null;
      ST.toast('Sicherung geladen: ' + state.questions.length + ' Fragen, ' + state.images.size + ' Bilder.');
      ST.render();
      window.scrollTo(0, 0);
    } catch (err) {
      state.backupState = { type: 'error', filename: bs.filename, errors: ['Laden fehlgeschlagen: ' + (err && err.message ? err.message : err) + ' – die vorhandenen Daten wurden nicht ersetzt.'] };
      ST.render();
    }
  };

  ST.actions['backup-cancel'] = () => {
    state.backupState = null;
    ST.render();
  };

  ST.actions['reset-progress'] = async () => {
    const ok = await ST.showConfirm({
      title: 'Fortschritt zurücksetzen?',
      bodyHTML: '<p>Antworten, Fehlertraining, Verlauf der Prüfungssimulationen und die laufende Sitzung werden gelöscht. Fragen, Bilder, Notizen, Merkliste und Einstellungen bleiben erhalten.</p><p><strong>Das lässt sich nicht rückgängig machen.</strong></p>',
      confirmLabel: 'Fortschritt zurücksetzen',
      danger: true,
    });
    if (!ok) return;
    await db.resetProgress();
    await ST.loadState();
    state.studySummary = null;
    state.lastResult = null;
    ST.toast('Fortschritt zurückgesetzt.');
    ST.render();
  };

  ST.actions['reset-all'] = async () => {
    const ok = await ST.showConfirm({
      title: 'Wirklich alle Daten löschen?',
      bodyHTML: '<p>Es werden <strong>alle persönlichen Daten des Nutzers „' + esc(state.user) + '“</strong> auf diesem Gerät gelöscht: Fortschritt, Notizen, Merkliste, Einstellungen, Verlauf, laufende Sitzung sowie eigene Änderungen an Fragen und Bildern.</p><p>Anschließend werden die <strong>197 mitgelieferten Aufgaben und 7 Bilder</strong> neu angelegt.</p><p><strong>Das lässt sich nicht rückgängig machen.</strong> Eine vorhandene Sicherungsdatei bleibt davon unberührt.</p>',
      confirmLabel: 'Alle Daten löschen',
      danger: true,
    });
    if (!ok) return;
    await db.resetAll();
    await ST.loadState();
    state.importFiles = { questions: null, solutions: null };
    state.importBusy = false;
    state.importError = null;
    state.importProgress = null;
    state.backupState = null;
    state.studySummary = null;
    state.lastResult = null;
    let reseeded = false;
    try { reseeded = await ST.ensureSeed(); } catch (err) { ST.toast('Mitgelieferte Aufgaben konnten nicht neu angelegt werden: ' + (err && err.message ? err.message : err), true); }
    if (reseeded) ST.toast('Alle persönlichen Daten gelöscht – mitgelieferte Aufgaben neu angelegt.');
    ST.navigate('#start');
  };
})();
