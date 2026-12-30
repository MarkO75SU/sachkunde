/* PDF-Import und Prüfbericht. */
(function () {
  'use strict';

  const ST = window.ST;
  const state = ST.state;
  const db = ST.db;
  const parser = ST.parser;
  const pdfjsLib = ST.pdfjs;
  const esc = ST.esc;
  const icon = ST.icon;

  const EXPECTED = { questions: 197, solutions: 197, images: 7 };

  function fmtSize(bytes) {
    if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  function countBadge(actual, expected) {
    const ok = actual === expected;
    return '<span class="badge ' + (ok ? 'ok' : 'danger') + '">' + icon(ok ? 'check' : 'alert') + actual + ' / ' + expected + '</span>';
  }

  function fileText(file) {
    return file ? 'Ausgewählt: ' + esc(file.name) + ' (' + fmtSize(file.size) + ')' : 'Noch keine Datei ausgewählt.';
  }

  function reportHTML() {
    const r = ST.computeReport();
    let html = '<section class="section" id="report"><div class="section-head"><h2>Prüfbericht</h2><span class="hint">Stand der aktuell gespeicherten Daten</span></div>';
    html += '<div class="grid grid-3">' +
      '<div class="stat"><span class="stat-label">Fragen</span><span class="stat-value">' + r.totalQuestions + '</span><span class="stat-sub">' + countBadge(r.totalQuestions, EXPECTED.questions) + ' erwartet</span></div>' +
      '<div class="stat"><span class="stat-label">Lösungen</span><span class="stat-value">' + r.totalSolutions + '</span><span class="stat-sub">' + countBadge(r.totalSolutions, EXPECTED.solutions) + ' erwartet</span></div>' +
      '<div class="stat"><span class="stat-label">Bilder</span><span class="stat-value">' + r.totalImages + '</span><span class="stat-sub">' + countBadge(r.totalImages, EXPECTED.images) + ' erwartet</span></div></div>';

    html += '<div class="table-wrap" style="margin-top:.9rem"><table class="data report-table"><thead><tr><th class="num">Nr.</th><th>Kategorie</th><th class="num">Fragen (Soll)</th><th class="num">Lösungen</th><th class="num">Bilder</th></tr></thead><tbody>';
    for (const c of r.perCategory) {
      const dev = c.count !== c.expected;
      html += '<tr' + (dev ? ' class="row-warn"' : '') + '><td class="num">' + c.nr + '</td><td class="cat-name">' + esc(c.name) + '</td>' +
        '<td class="num">' + c.count + ' / ' + c.expected +
        (dev ? ' <span class="badge danger">' + icon('alert') + 'Abweichung</span>' : ' <span class="badge ok">' + icon('check') + 'ok</span>') + '</td>' +
        '<td class="num">' + c.solutions + ' / ' + c.count + '</td><td class="num">' + c.images + '</td></tr>';
    }
    html += '</tbody></table></div>';

    if (r.missingSolutions.length) {
      html += '<div class="notice warn" style="margin-top:.9rem">' + icon('alert') + '<div><strong>Fehlende Lösungen (' + r.missingSolutions.length + ')</strong><p>Fragen Nr.: ' + esc(r.missingSolutions.join(', ')) + ' – bitte unter „Verwalten“ ergänzen.</p></div></div>';
    }
    if (r.missingImages.length) {
      html += '<div class="notice warn" style="margin-top:.9rem">' + icon('image') + '<div><strong>Fehlende Bilder (' + r.missingImages.length + ')</strong><p>Bildfragen Nr.: ' + esc(r.missingImages.join(', ')) + ' – bitte unter „Verwalten“ ein Bild zuweisen.</p></div></div>';
    }

    if (!r.problemQuestions.length) {
      html += '<div class="notice ok" style="margin-top:.9rem">' + icon('check') + '<div><strong>Keine Auffälligkeiten</strong><p>Alle Fragen haben Lösungen, die 7 Bildfragen haben Bilder und es gibt keine offenen Import-Hinweise.</p></div></div>';
    } else {
      html += '<div style="margin-top:.9rem" class="stack"><h3>Zu prüfende Einträge (' + r.problemQuestions.length + ')</h3>';
      for (const q of r.problemQuestions) {
        const problems = [];
        if (!q.solution || !q.solution.length) problems.push('Keine Lösung vorhanden.');
        if (ST.isImageQuestion(q.nr) && !state.images.has(String(q.id))) problems.push('Bild fehlt (Bildfrage).');
        if (!q.options || q.options.length < 2) problems.push('Weniger als 2 Antwortoptionen.');
        if (!q.text) problems.push('Kein Fragetext.');
        if (q.warnings && q.warnings.length) problems.push(...q.warnings);
        html += '<div class="q-row has-warning"><div class="q-main"><div class="q-top"><span class="q-num">Frage ' + q.nr + '</span>' +
          '<span class="badge">Kat. ' + q.categoryNr + ' · ' + esc(q.categoryName) + '</span>' +
          '<span class="badge warn">' + icon('alert') + problems.length + ' Hinweis(e)</span></div>' +
          '<div class="q-text">' + esc(q.text) + '</div><ul class="list-clean small" style="margin-top:.35rem">' +
          problems.map((p) => '<li>' + esc(p) + '</li>').join('') + '</ul></div>' +
          '<div class="q-actions"><button class="btn btn-secondary btn-small" type="button" data-action="edit-question" data-id="' + esc(q.id) + '">' + icon('edit') + 'Bearbeiten</button>' +
          (q.warnings && q.warnings.length ? '<button class="btn btn-ghost btn-small" type="button" data-action="clear-warning" data-id="' + esc(q.id) + '">' + icon('check') + 'Hinweis geprüft</button>' : '') +
          '</div></div>';
      }
      html += '</div>';
    }
    html += '</section>';
    return html;
  }

  function renderImport() {
    const f = state.importFiles;
    const busy = state.importBusy;
    let html = '<div class="page-head"><div><span class="eyebrow">Import</span><h1>PDFs erneut einlesen <span class="badge">optional</span></h1>' +
      '<p>Die 197 Aufgaben inklusive Lösungen und der 7 Zeichnungen sind bereits fest in der App enthalten – du musst nichts hochladen. Hier kannst du die beiden Original-PDFs nur dann erneut einlesen, wenn du eine aktualisierte Fassung hast oder die Einträge zurücksetzen möchtest. Die Verarbeitung passiert vollständig lokal in deinem Browser.</p></div></div>';
    if (state.questions.length) {
      html += '<div class="notice info" style="margin-bottom:.9rem">' + icon('info') + '<div><strong>Aktuell sind ' + state.questions.length + ' Fragen und ' + state.images.size + ' Bilder gespeichert</strong>' +
        '<p>Ein erneuter PDF-Import ersetzt alle vorhandenen Fragen und Bilder. Fortschritt, Notizen und Merkliste bleiben erhalten, sofern die Fragennummern gleich bleiben; eine laufende Sitzung wird beendet.</p></div></div>';
    }
    html += '<div class="grid grid-2">' +
      '<div class="drop-zone' + (f.questions ? ' has-file' : '') + '" id="dz-q"><div class="dz-title">' + icon('book') + 'Sachkundefragen (Fragen-PDF)</div>' +
      '<p class="small muted">Enthält die 197 Fragen in 20 Kategorien und die 7 Zeichnungen zu den Bildfragen.</p>' +
      '<input type="file" id="file-q" accept="application/pdf,.pdf" aria-label="Fragen-PDF auswählen">' +
      '<div class="dz-file" id="file-q-text">' + fileText(f.questions) + '</div></div>' +
      '<div class="drop-zone' + (f.solutions ? ' has-file' : '') + '" id="dz-s"><div class="dz-title">' + icon('list') + 'Sachkundefragen Lösungen (Lösungs-PDF)</div>' +
      '<p class="small muted">Enthält den Lösungsschlüssel (Frage Nr. → Lösung) zu allen Fragen.</p>' +
      '<input type="file" id="file-s" accept="application/pdf,.pdf" aria-label="Lösungs-PDF auswählen">' +
      '<div class="dz-file" id="file-s-text">' + fileText(f.solutions) + '</div></div></div>';

    if (state.importError) {
      html += '<div class="notice danger" style="margin-top:.9rem" role="alert">' + icon('alert') + '<div><strong>Import nicht möglich</strong><p>' + esc(state.importError) + '</p></div></div>';
    }
    if (busy) {
      const p = state.importProgress;
      const label = p ? p.phase + (p.pages ? ' · Seite ' + p.page + ' von ' + p.pages : '') : 'Bitte warten …';
      const pct = p && p.pages ? Math.round((p.page / p.pages) * 100) : 5;
      html += '<div class="card tight" style="margin-top:.9rem" aria-live="polite"><div id="import-progress-label" class="small"><strong>Import läuft:</strong> ' + esc(label) + '</div>' +
        '<div class="progress-line"><span id="import-progress-bar" style="width:' + pct + '%"></span></div></div>';
    }
    html += '<div class="btn-row" style="margin-top:1rem">' +
      '<button class="btn" type="button" id="run-import-btn" data-action="run-import"' + (busy || !f.questions || !f.solutions ? ' disabled' : '') + '>' + icon('upload') + (busy ? 'Wird eingelesen …' : 'PDFs einlesen und übernehmen') + '</button>' +
      '<span class="small muted">Erwartet: 197 Fragen, 197 Lösungen, 7 Bilder</span></div>';

    if (state.questions.length) html += reportHTML();
    return html;
  }

  function updateImportFileUI() {
    const f = state.importFiles;
    const qz = document.getElementById('dz-q'), sz = document.getElementById('dz-s');
    const qt = document.getElementById('file-q-text'), st = document.getElementById('file-s-text');
    const btn = document.getElementById('run-import-btn');
    if (qz) qz.classList.toggle('has-file', !!f.questions);
    if (sz) sz.classList.toggle('has-file', !!f.solutions);
    if (qt) qt.textContent = f.questions ? 'Ausgewählt: ' + f.questions.name + ' (' + fmtSize(f.questions.size) + ')' : 'Noch keine Datei ausgewählt.';
    if (st) st.textContent = f.solutions ? 'Ausgewählt: ' + f.solutions.name + ' (' + fmtSize(f.solutions.size) + ')' : 'Noch keine Datei ausgewählt.';
    if (btn) btn.disabled = state.importBusy || !f.questions || !f.solutions;
  }

  function updateImportProgressUI() {
    const p = state.importProgress;
    if (!p) return;
    const lbl = document.getElementById('import-progress-label');
    const bar = document.getElementById('import-progress-bar');
    if (lbl) lbl.innerHTML = '<strong>Import läuft:</strong> ' + esc(p.phase + (p.pages ? ' · Seite ' + p.page + ' von ' + p.pages : ''));
    if (bar) bar.style.width = (p.pages ? Math.max(5, Math.round((p.page / p.pages) * 100)) : 5) + '%';
  }

  function afterImport() {
    const fq = document.getElementById('file-q');
    const fs = document.getElementById('file-s');
    if (fq) fq.addEventListener('change', () => {
      const file = fq.files && fq.files[0];
      if (!file) return;
      state.importFiles.questions = file;
      state.importError = null;
      updateImportFileUI();
    });
    if (fs) fs.addEventListener('change', () => {
      const file = fs.files && fs.files[0];
      if (!file) return;
      state.importFiles.solutions = file;
      state.importError = null;
      updateImportFileUI();
    });
  }

  ST.viewRenderers.import = renderImport;
  ST.viewAfter.import = afterImport;

  ST.actions['run-import'] = async () => {
    if (state.importBusy) return;
    const qFile = state.importFiles.questions;
    const sFile = state.importFiles.solutions;
    if (!qFile || !sFile) {
      state.importError = 'Bitte beide PDF-Dateien auswählen: „Sachkundefragen“ und „Sachkundefragen Lösungen“.';
      ST.render();
      return;
    }
    if (state.questions.length) {
      const ok = await ST.showConfirm({
        title: 'Vorhandene Fragen und Bilder ersetzen?',
        bodyHTML: '<p>Die aktuell gespeicherten Fragen und Bilder werden durch den neuen Import ersetzt. Fortschritt, Notizen und Merkliste bleiben erhalten, sofern die Fragennummern gleich bleiben. Eine laufende Sitzung wird beendet.</p>',
        confirmLabel: 'Ersetzen und importieren',
      });
      if (!ok) return;
    }
    state.importBusy = true;
    state.importError = null;
    state.importProgress = { phase: 'PDFs werden gelesen', page: 0, pages: 0 };
    ST.render();
    const onProgress = (p) => {
      state.importProgress = p;
      updateImportProgressUI();
    };
    try {
      const qBuf = await qFile.arrayBuffer();
      const sBuf = await sFile.arrayBuffer();
      const opts = { pdfOptions: ST.pdfOptions(), imageScale: 2 };
      const qRes = await parser.importQuestionPdf(pdfjsLib, qBuf, onProgress, opts);
      if (!qRes.questions.length) {
        throw new Error('Im Fragen-PDF wurden keine Fragen erkannt. Bitte prüfen, ob die Dateien richtig zugeordnet sind.');
      }
      const sRes = await parser.importSolutionPdf(pdfjsLib, sBuf, onProgress, opts);
      if (!Object.keys(sRes.solutions).length) {
        throw new Error('Im Lösungs-PDF wurden keine Lösungen erkannt. Bitte prüfen, ob die Dateien richtig zugeordnet sind (evtl. vertauscht?).');
      }
      const merged = parser.mergeImport(qRes, sRes);
      const now = new Date().toISOString();
      const imageIds = new Set(merged.images.map((im) => String(im.questionNr)));
      const qRecords = merged.questions.map((q) => ({
        ...q,
        hasImage: imageIds.has(String(q.id)),
        importedAt: now,
        updatedAt: now,
      }));
      const validIds = new Set(qRecords.map((q) => q.id));
      const imageRecords = merged.images
        .filter((im) => validIds.has(String(im.questionNr)))
        .map((im) => ({ questionId: String(im.questionNr), blob: im.blob, updatedAt: now }));
      await db.replaceContent(qRecords, imageRecords);
      await ST.loadState();
      state.importBusy = false;
      state.importProgress = null;
      state.importError = null;
      state.studySummary = null;
      state.lastResult = null;
      ST.toast('Import abgeschlossen: ' + qRecords.length + ' Fragen, ' + imageRecords.length + ' Bilder.');
      ST.render();
      window.scrollTo(0, 0);
    } catch (err) {
      state.importBusy = false;
      state.importProgress = null;
      state.importError = 'Import fehlgeschlagen: ' + (err && err.message ? err.message : String(err)) + ' Bereits gespeicherte Daten wurden nicht verändert.';
      ST.render();
    }
  };
})();
