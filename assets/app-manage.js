/* Fragen verwalten, manuell korrigieren, Bilder ersetzen. */
(function () {
  'use strict';

  const ST = window.ST;
  const state = ST.state;
  const db = ST.db;
  const esc = ST.esc;
  const icon = ST.icon;
  const LETTERS = ['A', 'B', 'C', 'D'];

  let editorState = null;

  function filteredQuestions() {
    const f = state.manageFilter;
    let list = state.questions.slice();
    if (f.category !== 'all') list = list.filter((q) => String(q.categoryNr) === String(f.category));
    if (f.onlyProblems) list = list.filter(ST.hasProblem);
    const term = f.search.trim().toLowerCase();
    if (term) {
      list = list.filter((q) =>
        String(q.nr).includes(term) ||
        (q.text || '').toLowerCase().includes(term) ||
        (q.categoryName || '').toLowerCase().includes(term) ||
        (q.options || []).some((o) => (o.text || '').toLowerCase().includes(term))
      );
    }
    return list;
  }

  function manageRowHTML(q) {
    const id = String(q.id);
    const url = ST.imageUrl(id);
    const problem = ST.hasProblem(q);
    const badges = ['<span class="q-num">Frage ' + q.nr + '</span>', '<span class="badge">Kat. ' + q.categoryNr + ' · ' + esc(q.categoryName) + '</span>'];
    if (url) badges.push('<span class="badge info">' + icon('image') + 'Bild</span>');
    else if (ST.isImageQuestion(q.nr)) badges.push('<span class="badge danger">' + icon('alert') + 'Bild fehlt</span>');
    if (!q.solution || !q.solution.length) badges.push('<span class="badge danger">ohne Lösung</span>');
    if (q.warnings && q.warnings.length) badges.push('<span class="badge warn">' + icon('alert') + q.warnings.length + ' Hinweis(e)</span>');
    if (state.bookmarks.has(id)) badges.push('<span class="badge info">' + icon('bookmark') + 'Merkliste</span>');
    if (q.options.length !== 4 && q.options.length >= 2) badges.push('<span class="badge">' + q.options.length + ' Optionen</span>');
    let sub = 'Lösung: ' + ((q.solution || []).slice().sort().join(', ') || '–') + ' · ' + q.options.length + ' Optionen';
    if (state.notes.has(id) && state.notes.get(id).text.trim()) sub += ' · Notiz vorhanden';
    let warnHtml = '';
    if (q.warnings && q.warnings.length) {
      warnHtml = '<ul class="list-clean small" style="margin-top:.3rem;color:#7d5200">' + q.warnings.map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul>';
    }
    return '<div class="q-row' + (problem ? ' has-warning' : '') + '">' + (url ? '<img class="q-thumb" src="' + url + '" alt="Zeichnung zu Frage ' + esc(q.nr) + '" loading="lazy">' : '') +
      '<div class="q-main"><div class="q-top">' + badges.join('') + '</div>' +
      '<div class="q-text">' + esc(q.text) + '</div><div class="q-sub">' + esc(sub) + '</div>' + warnHtml + '</div>' +
      '<div class="q-actions">' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="edit-question" data-id="' + esc(id) + '">' + icon('edit') + 'Bearbeiten</button>' +
      (q.warnings && q.warnings.length ? '<button class="btn btn-ghost btn-small" type="button" data-action="clear-warning" data-id="' + esc(id) + '">' + icon('check') + 'Hinweis geprüft</button>' : '') +
      '</div></div>';
  }

  function renderManageList() {
    const box = document.getElementById('manage-list');
    const count = document.getElementById('manage-count');
    if (!box) return;
    const list = filteredQuestions();
    if (count) count.textContent = list.length + ' von ' + state.questions.length + ' Fragen';
    box.innerHTML = list.length ? list.map(manageRowHTML).join('') : '<div class="card tight"><p class="small muted">Keine Fragen für die aktuellen Filter gefunden.</p></div>';
  }

  function renderManage() {
    if (!state.questions.length) return ST.renderNoQuestions('Verwalten');
    const cats = ST.categories();
    const f = state.manageFilter;
    let html = '<div class="page-head"><div><span class="eyebrow">Verwalten</span><h1>Fragen &amp; Lösungen bearbeiten</h1>' +
      '<p>Hier prüfst und korrigierst du importierte Einträge. Änderungen werden direkt lokal gespeichert; erfunden oder automatisch umformuliert wird nichts.</p></div>' +
      '<a class="btn btn-secondary" href="#import">' + icon('upload') + 'Zum Prüfbericht</a></div>';
    html += '<div class="card tight filter-bar" style="margin-bottom:.9rem;box-shadow:none">' +
      '<label class="field grow">Suche<input class="input input-sm" id="manage-search" type="search" placeholder="Fragennummer, Text, Kategorie …" value="' + esc(f.search) + '"></label>' +
      '<label class="field">Kategorie<select class="input input-sm" id="manage-cat"><option value="all"' + (f.category === 'all' ? ' selected' : '') + '>Alle Kategorien</option>' +
      cats.map((c) => '<option value="' + c.nr + '"' + (String(f.category) === String(c.nr) ? ' selected' : '') + '>' + c.nr + ' · ' + esc(c.name) + ' (' + c.questions.length + ')</option>').join('') + '</select></label>' +
      '<label class="checkbox-line"><input type="checkbox" id="manage-problems"' + (f.onlyProblems ? ' checked' : '') + '> Nur Einträge mit Hinweisen/Problemen</label>' +
      '<span class="spacer"></span><span class="small muted" id="manage-count"></span></div>';
    html += '<div class="q-list" id="manage-list"></div>';
    return html;
  }

  function afterManage() {
    const search = document.getElementById('manage-search');
    const cat = document.getElementById('manage-cat');
    const prob = document.getElementById('manage-problems');
    if (search) search.addEventListener('input', () => { state.manageFilter.search = search.value; renderManageList(); });
    if (cat) cat.addEventListener('change', () => { state.manageFilter.category = cat.value; renderManageList(); });
    if (prob) prob.addEventListener('change', () => { state.manageFilter.onlyProblems = prob.checked; renderManageList(); });
    renderManageList();
  }

  ST.viewRenderers.manage = renderManage;
  ST.viewAfter.manage = afterManage;

  ST.actions['clear-warning'] = async (el) => {
    const q = state.questionById.get(String(el.dataset.id));
    if (!q) return;
    q.warnings = [];
    q.updatedAt = new Date().toISOString();
    await db.put('questions', q);
    ST.toast('Hinweis als geprüft markiert.');
    ST.render();
  };

  /* ---------- Editor-Modal ---------- */
  let editorKeyHandler = null;

  function closeEditor() {
    const root = document.getElementById('modal-root');
    if (editorKeyHandler) document.removeEventListener('keydown', editorKeyHandler);
    editorKeyHandler = null;
    editorState = null;
    document.body.style.overflow = '';
    if (root) root.innerHTML = '';
  }

  function openEditor(id) {
    const q = state.questionById.get(String(id));
    if (!q) return;
    const note = state.notes.get(String(id));
    editorState = {
      id: String(q.id),
      original: q,
      nr: String(q.nr),
      categoryNr: String(q.categoryNr),
      text: q.text,
      options: q.options.map((o) => ({ text: o.text, correct: (q.solution || []).includes(o.key) })),
      note: note ? note.text : '',
      bookmarked: state.bookmarks.has(String(id)),
      pendingImage: null,
      pendingPreview: null,
      removeImage: false,
      error: null,
    };
    renderEditorModal();
    editorKeyHandler = (e) => { if (e.key === 'Escape') closeEditor(); };
    document.addEventListener('keydown', editorKeyHandler);
  }

  function editorPreviewUrl() {
    if (editorState.pendingPreview) return editorState.pendingPreview;
    if (!editorState.removeImage && state.images.has(editorState.id)) return ST.imageUrl(editorState.id);
    return null;
  }

  function renderEditorOptions() {
    const box = document.getElementById('ed-options');
    if (!box || !editorState) return;
    box.innerHTML = editorState.options.map((o, i) => {
      const letter = LETTERS[i] || '?';
      return '<div class="edit-opt-row" data-index="' + i + '">' +
        '<div class="opt-letter">' + letter + '.</div>' +
        '<div class="opt-fields"><input class="input input-sm" data-opt-text="' + i + '" value="' + esc(o.text) + '" placeholder="Text der Option ' + letter + '" aria-label="Option ' + letter + '">' +
        '<div class="opt-controls"><label class="checkbox-line"><input type="checkbox" data-opt-correct="' + i + '"' + (o.correct ? ' checked' : '') + '> Richtig (gehört zur Lösung)</label>' +
        (editorState.options.length > 2 ? '<button type="button" class="btn btn-ghost btn-small" data-opt-remove="' + i + '">' + icon('x') + 'Entfernen</button>' : '') +
        '</div></div></div>';
    }).join('');
    const addBtn = document.getElementById('ed-add-opt');
    if (addBtn) addBtn.disabled = editorState.options.length >= 4;
  }

  function renderEditorModal() {
    if (!editorState) return;
    const root = document.getElementById('modal-root');
    const q = editorState.original;
    const cats = ST.categories();
    const catOptions = cats.map((c) => '<option value="' + c.nr + '"' + (String(editorState.categoryNr) === String(c.nr) ? ' selected' : '') + '>' + c.nr + ' · ' + esc(c.name) + '</option>').join('');
    const preview = editorPreviewUrl();
    const hasExisting = state.images.has(editorState.id);
    const imageNote = (ST.isImageQuestion(editorState.nr) && !preview)
      ? '<div class="notice warn" style="margin-top:.5rem">' + icon('alert') + '<div>Für diese Bildfrage ist derzeit kein Bild gespeichert. Bitte ein Bild auswählen.</div></div>'
      : '';
    const warnNote = (q.warnings && q.warnings.length)
      ? '<div class="notice warn">' + icon('alert') + '<div><strong>Hinweise aus dem Import</strong><ul class="list-clean small" style="margin-top:.25rem">' + q.warnings.map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul><p class="small" style="margin-top:.25rem">Beim Speichern gelten die Hinweise als geprüft.</p></div></div>'
      : '';

    root.innerHTML = '<div class="modal-backdrop" data-editor-backdrop><div class="modal" role="dialog" aria-modal="true" aria-labelledby="editor-title">' +
      '<div class="modal-head"><h2 id="editor-title">Frage ' + esc(q.nr) + ' bearbeiten</h2><button class="icon-btn" type="button" data-editor-cancel aria-label="Schließen">' + icon('x') + '</button></div>' +
      '<form id="editor-form" novalidate><div class="modal-body">' +
      (editorState.error ? '<div class="notice danger" role="alert">' + icon('alert') + '<div><strong>Bitte prüfen</strong><p>' + esc(editorState.error) + '</p></div></div>' : '') +
      warnNote +
      '<div class="row">' +
      '<label class="field" style="flex:0 0 130px">Fragennummer<input class="input" id="ed-nr" type="number" min="1" max="999" step="1" value="' + esc(editorState.nr) + '"></label>' +
      '<label class="field grow">Kategorie<select class="input" id="ed-cat">' + catOptions + '</select></label></div>' +
      '<label class="field">Fragetext<textarea class="input" id="ed-text" rows="3">' + esc(editorState.text) + '</textarea></label>' +
      '<div><div class="card-head" style="margin-bottom:.4rem"><span style="font-weight:700">Antwortoptionen</span>' +
      '<button class="btn btn-secondary btn-small" type="button" id="ed-add-opt">+ Option hinzufügen</button></div>' +
      '<div class="edit-options" id="ed-options"></div>' +
      '<p class="small muted" style="margin-top:.4rem">Die Buchstaben A–D ergeben sich aus der Reihenfolge. Eine Frage gilt nur als richtig, wenn genau die als richtig markierten Optionen angekreuzt sind.</p></div>' +
      '<div class="field">Bild zur Frage' +
      (preview ? '<img class="edit-image-preview" src="' + preview + '" alt="Bildvorschau zu Frage ' + esc(editorState.nr) + '">' : '<p class="small muted">Kein Bild gespeichert.</p>') +
      '<div class="btn-row" style="margin-top:.45rem"><input type="file" id="ed-image" accept="image/*" aria-label="Bild zur Frage auswählen">' +
      ((hasExisting || editorState.pendingImage) && !editorState.removeImage ? '<button class="btn btn-secondary btn-small" type="button" id="ed-remove-image">' + icon('x') + 'Bild entfernen</button>' : '') +
      '</div>' + (editorState.removeImage && hasExisting ? '<p class="small" style="color:#96292a;margin-top:.3rem">Das vorhandene Bild wird beim Speichern entfernt.</p>' : '') + imageNote + '</div>' +
      '<label class="field">Eigene Notiz<textarea class="input" id="ed-note" rows="3" placeholder="Eigene Erklärung oder Merkhilfe">' + esc(editorState.note) + '</textarea></label>' +
      '<label class="checkbox-line"><input type="checkbox" id="ed-bookmark"' + (editorState.bookmarked ? ' checked' : '') + '> Auf der Merkliste</label>' +
      '</div><div class="modal-foot"><button class="btn btn-secondary" type="button" id="ed-cancel">Abbrechen</button>' +
      '<button class="btn" type="submit">' + icon('check') + 'Speichern</button></div></form></div></div>';

    document.body.style.overflow = 'hidden';
    renderEditorOptions();

    const box = document.getElementById('ed-options');
    box.addEventListener('input', (e) => {
      const inp = e.target.closest('[data-opt-text]');
      if (!inp) return;
      const i = parseInt(inp.dataset.optText, 10);
      if (editorState && editorState.options[i]) editorState.options[i].text = inp.value;
    });
    box.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-opt-correct]');
      if (!cb) return;
      const i = parseInt(cb.dataset.optCorrect, 10);
      if (editorState && editorState.options[i]) editorState.options[i].correct = cb.checked;
    });
    box.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-opt-remove]');
      if (!btn || !editorState) return;
      syncEditorFields();
      const i = parseInt(btn.dataset.optRemove, 10);
      if (editorState.options.length > 2 && i >= 0 && i < editorState.options.length) {
        editorState.options.splice(i, 1);
        editorState.error = null;
        renderEditorModal();
      }
    });

    document.getElementById('ed-add-opt').addEventListener('click', () => {
      if (!editorState || editorState.options.length >= 4) return;
      syncEditorFields();
      editorState.options.push({ text: '', correct: false });
      editorState.error = null;
      renderEditorModal();
      const inputs = document.querySelectorAll('#ed-options [data-opt-text]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    });

    document.getElementById('ed-image').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || !editorState) return;
      syncEditorFields();
      const fr = new FileReader();
      fr.onload = () => {
        if (!editorState) return;
        editorState.pendingImage = file;
        editorState.pendingPreview = fr.result;
        editorState.removeImage = false;
        editorState.error = null;
        renderEditorModal();
      };
      fr.readAsDataURL(file);
    });

    const removeImg = document.getElementById('ed-remove-image');
    if (removeImg) removeImg.addEventListener('click', () => {
      if (!editorState) return;
      syncEditorFields();
      editorState.pendingImage = null;
      editorState.pendingPreview = null;
      editorState.removeImage = true;
      editorState.error = null;
      renderEditorModal();
    });

    document.querySelector('[data-editor-backdrop]').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeEditor();
    });
    root.querySelectorAll('[data-editor-cancel], #ed-cancel').forEach((b) => b.addEventListener('click', closeEditor));
    document.getElementById('editor-form').addEventListener('submit', (e) => {
      e.preventDefault();
      saveEditor();
    });
    const title = document.getElementById('editor-title');
    if (title) title.focus && title.focus();
  }

  function syncEditorFields() {
    if (!editorState) return;
    const nr = document.getElementById('ed-nr');
    const cat = document.getElementById('ed-cat');
    const text = document.getElementById('ed-text');
    const note = document.getElementById('ed-note');
    const book = document.getElementById('ed-bookmark');
    if (nr) editorState.nr = nr.value;
    if (cat) editorState.categoryNr = cat.value;
    if (text) editorState.text = text.value;
    if (note) editorState.note = note.value;
    if (book) editorState.bookmarked = book.checked;
    document.querySelectorAll('#ed-options [data-opt-text]').forEach((inp) => {
      const i = parseInt(inp.dataset.optText, 10);
      if (editorState.options[i]) editorState.options[i].text = inp.value;
    });
    document.querySelectorAll('#ed-options [data-opt-correct]').forEach((cb) => {
      const i = parseInt(cb.dataset.optCorrect, 10);
      if (editorState.options[i]) editorState.options[i].correct = cb.checked;
    });
  }

  async function saveEditor() {
    if (!editorState) return;
    syncEditorFields();
    const e = editorState;
    const fail = (msg) => { e.error = msg; renderEditorModal(); };
    const nr = parseInt(e.nr, 10);
    if (!Number.isInteger(nr) || nr < 1 || nr > 999) return fail('Bitte eine gültige Fragennummer (1–999) angeben.');
    if (state.questions.some((x) => String(x.id) !== e.id && x.nr === nr)) return fail('Die Fragennummer ' + nr + ' ist bereits einer anderen Frage zugeordnet.');
    const text = (e.text || '').trim();
    if (!text) return fail('Bitte einen Fragetext angeben.');
    const options = e.options.map((o, i) => ({ key: LETTERS[i], text: (o.text || '').trim(), correct: !!o.correct }));
    if (options.length < 2 || options.length > 4) return fail('Es sind 2 bis 4 Antwortoptionen zulässig.');
    if (options.some((o) => !o.text)) return fail('Bitte alle Antwortoptionen mit Text ausfüllen oder überzählige entfernen.');
    if (!options.some((o) => o.correct)) return fail('Bitte mindestens eine Option als richtig markieren.');
    const oldQ = e.original;
    const cat = ST.categories().find((c) => String(c.nr) === String(e.categoryNr));
    const now = new Date().toISOString();
    const willHaveImage = !!e.pendingImage || (!e.removeImage && state.images.has(e.id));
    const updated = {
      id: e.id,
      nr,
      categoryNr: cat ? cat.nr : oldQ.categoryNr,
      categoryName: cat ? cat.name : oldQ.categoryName,
      text,
      options: options.map((o) => ({ key: o.key, text: o.text })),
      solution: options.filter((o) => o.correct).map((o) => o.key),
      warnings: [],
      hasImage: willHaveImage,
      importedAt: oldQ.importedAt || null,
      updatedAt: now,
    };
    try {
      await db.put('questions', updated);
      if (e.pendingImage) {
        await db.put('images', { questionId: e.id, blob: e.pendingImage, updatedAt: now });
        const oldUrl = state.imageUrls.get(e.id);
        if (oldUrl) { try { URL.revokeObjectURL(oldUrl); } catch (_) { /* egal */ } state.imageUrls.delete(e.id); }
        state.images.set(e.id, e.pendingImage);
      } else if (e.removeImage) {
        await db.del('images', e.id);
        const oldUrl = state.imageUrls.get(e.id);
        if (oldUrl) { try { URL.revokeObjectURL(oldUrl); } catch (_) { /* egal */ } state.imageUrls.delete(e.id); }
        state.images.delete(e.id);
      }
      if ((e.note || '').trim()) {
        const rec = { questionId: e.id, text: e.note, updatedAt: now };
        await db.put('notes', rec);
        state.notes.set(e.id, rec);
      } else {
        await db.del('notes', e.id);
        state.notes.delete(e.id);
      }
      if (e.bookmarked) {
        if (!state.bookmarks.has(e.id)) {
          const rec = { questionId: e.id, createdAt: now };
          await db.put('bookmarks', rec);
          state.bookmarks.set(e.id, rec);
        }
      } else if (state.bookmarks.has(e.id)) {
        await db.del('bookmarks', e.id);
        state.bookmarks.delete(e.id);
      }
      const idx = state.questions.findIndex((x) => String(x.id) === e.id);
      if (idx >= 0) state.questions[idx] = updated;
      state.questions.sort((a, b) => a.categoryNr - b.categoryNr || a.nr - b.nr);
      state.questionById.set(e.id, updated);
      closeEditor();
      ST.toast('Frage ' + nr + ' gespeichert.');
      ST.render();
    } catch (err) {
      e.error = 'Speichern fehlgeschlagen: ' + (err && err.message ? err.message : err);
      renderEditorModal();
    }
  }

  ST.actions['edit-question'] = (el) => { openEditor(el.dataset.id); };
})();
