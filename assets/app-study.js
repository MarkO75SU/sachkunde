/* Lernmodi: Lernen nach Kategorie, Fehlertraining, Merkliste (jeweils mit sofortiger Auflösung). */
(function () {
  'use strict';

  const ST = window.ST;
  const state = ST.state;
  const db = ST.db;
  const esc = ST.esc;
  const icon = ST.icon;

  async function saveNoteText(id, text) {
    const key = String(id);
    const val = String(text || '');
    if (val.trim()) {
      const rec = { questionId: key, text: val, updatedAt: new Date().toISOString() };
      state.notes.set(key, rec);
      await db.put('notes', rec);
    } else {
      state.notes.delete(key);
      await db.del('notes', key);
    }
  }
  ST.saveNoteText = saveNoteText;

  function noteValue(id) {
    const rec = state.notes.get(String(id));
    return rec ? rec.text : '';
  }

  function summaryCard(mode) {
    if (!state.studySummary || state.studySummary.mode !== mode) return '';
    const s = state.studySummary;
    return '<div class="card" style="margin-bottom:1rem"><div class="card-head"><h3>Sitzung abgeschlossen</h3>' +
      '<span class="badge ' + (s.correct === s.total ? 'ok' : 'info') + '">' + s.correct + ' von ' + s.total + ' richtig</span></div>' +
      '<p class="small muted">' + esc(ST.modeLabel(mode)) + ' · ' + esc(ST.fmtDateTime(s.finishedAt)) + '</p></div>';
  }

  /* ---------- Lernen nach Kategorie ---------- */
  function renderLearn() {
    if (!state.questions.length) return ST.renderNoQuestions('Lernen');
    if (state.session && state.session.mode === 'learn') return renderStudySession();
    const cats = ST.categories();
    let html = '<div class="page-head"><div><span class="eyebrow">Lernen</span><h1>Lernen nach Kategorie</h1>' +
      '<p>Wähle eine Kategorie. Nach „Antwort prüfen“ siehst du sofort, welche Optionen richtig waren und was du angekreuzt hattest.</p></div></div>';
    html += summaryCard('learn');
    html += '<div class="card tight" style="margin-bottom:1rem"><div class="btn-row">' +
      '<label class="checkbox-line"><input type="checkbox" id="learn-shuffle"' + (state.learnShuffle ? ' checked' : '') + '> Fragen innerhalb der Kategorie mischen</label>' +
      '<span class="spacer"></span><button class="btn btn-secondary btn-small" data-action="start-learn" data-cat="all">' + icon('play') + 'Alle Kategorien gemischt</button></div></div>';
    html += '<div class="category-list">';
    for (const c of cats) {
      const s = ST.catStats(c);
      html += '<button class="category-card" type="button" data-action="start-learn" data-cat="' + c.nr + '">' +
        '<span class="cat-nr">' + c.nr + '</span><span class="cat-main"><span class="cat-name">' + esc(c.name) + '</span>' +
        '<span class="cat-meta">' + c.questions.length + ' Fragen · ' + s.learned + ' gelernt · ' + s.unsure + ' unsicher · ' + s.open + ' offen</span></span>' +
        '<span class="cat-go">' + icon('arrow') + '</span></button>';
    }
    html += '</div>';
    return html;
  }

  function afterLearn() {
    const cb = document.getElementById('learn-shuffle');
    if (cb) cb.addEventListener('change', () => { state.learnShuffle = cb.checked; });
  }

  /* ---------- Fehlertraining ---------- */
  function renderErrors() {
    if (!state.questions.length) return ST.renderNoQuestions('Fehlertraining');
    if (state.session && state.session.mode === 'errors') return renderStudySession();
    const pool = ST.errorPool();
    let html = '<div class="page-head"><div><span class="eyebrow">Fehlertraining</span><h1>Falsch beantwortete Fragen üben</h1>' +
      '<p>Hier landen Fragen, die du falsch beantwortet hast. Eine Frage gilt nach <strong>zweimal richtig in Folge</strong> als gelernt und verlässt das Fehlertraining.</p></div></div>';
    html += summaryCard('errors');
    if (!pool.length) {
      html += '<div class="card empty"><div class="empty-icon">' + icon('check') + '</div><h2>Keine offenen Fehler</h2>' +
        '<p>Aktuell gibt es keine Fragen im Fehlertraining. Sobald du eine Frage falsch beantwortest, erscheint sie hier automatisch.</p>' +
        '<a class="btn" href="#lernen">' + icon('book') + 'Zum Lernen</a></div>';
      return html;
    }
    html += '<div class="card tight" style="margin-bottom:1rem"><div class="btn-row"><strong>' + pool.length + ' Frage(n) im Fehlertraining</strong><span class="spacer"></span>' +
      '<button class="btn" data-action="start-errors">' + icon('repeat') + 'Fehlertraining starten</button></div></div>';
    html += '<div class="q-list">';
    for (const q of pool) {
      const p = state.progress.get(String(q.id));
      const need = Math.max(0, 2 - ((p && p.streak) || 0));
      html += '<div class="q-row"><div class="q-main"><div class="q-top"><span class="q-num">Frage ' + q.nr + '</span>' +
        '<span class="badge">Kat. ' + q.categoryNr + ' · ' + esc(q.categoryName) + '</span>' +
        '<span class="badge warn">noch ' + need + '× richtig in Folge</span></div>' +
        '<div class="q-text">' + esc(q.text) + '</div></div></div>';
    }
    html += '</div>';
    return html;
  }

  /* ---------- Merkliste ---------- */
  function renderBookmarks() {
    if (!state.questions.length) return ST.renderNoQuestions('Merkliste');
    if (state.session && state.session.mode === 'bookmarks') return renderStudySession();
    const marked = state.questions.filter((q) => state.bookmarks.has(String(q.id)));
    let html = '<div class="page-head"><div><span class="eyebrow">Merkliste</span><h1>Selbst markierte Fragen</h1>' +
      '<p>Merke dir schwierige Fragen mit dem Lesezeichen-Symbol – hier übst du sie gesammelt oder einzeln.</p></div></div>';
    html += summaryCard('bookmarks');
    if (!marked.length) {
      html += '<div class="card empty"><div class="empty-icon">' + icon('bookmark') + '</div><h2>Noch keine Fragen gemerkt</h2>' +
        '<p>Tippe beim Lernen oder in der Auflösung auf „Merken“, um eine Frage hier aufzunehmen.</p>' +
        '<a class="btn" href="#lernen">' + icon('book') + 'Zum Lernen</a></div>';
      return html;
    }
    html += '<div class="card tight" style="margin-bottom:1rem"><div class="btn-row"><strong>' + marked.length + ' gemerkte Frage(n)</strong><span class="spacer"></span>' +
      '<button class="btn" data-action="start-bookmarks">' + icon('play') + 'Merkliste üben</button></div></div>';
    html += '<div class="q-list">';
    for (const q of marked) {
      const url = ST.imageUrl(q.id);
      html += '<div class="q-row">' + (url ? '<img class="q-thumb" src="' + url + '" alt="Zeichnung zu Frage ' + esc(q.nr) + '">' : '') +
        '<div class="q-main"><div class="q-top"><span class="q-num">Frage ' + q.nr + '</span>' +
        '<span class="badge">Kat. ' + q.categoryNr + ' · ' + esc(q.categoryName) + '</span></div>' +
        '<div class="q-text">' + esc(q.text) + '</div></div>' +
        '<div class="q-actions"><button class="btn btn-secondary btn-small" data-action="start-bookmark-one" data-id="' + esc(q.id) + '">' + icon('play') + 'Üben</button>' +
        '<button class="btn btn-secondary btn-small" data-action="bookmark-remove" data-id="' + esc(q.id) + '">' + icon('x') + 'Entfernen</button></div></div>';
    }
    html += '</div>';
    return html;
  }

  /* ---------- Lernsitzung mit sofortiger Auflösung ---------- */
  function renderStudySession() {
    const s = state.session;
    const q = state.questionById.get(String(s.questionIds[s.index]));
    if (!q) {
      return '<div class="notice danger">' + icon('alert') + '<div><strong>Frage nicht gefunden</strong><p>Die laufende Sitzung verweist auf eine nicht vorhandene Frage.</p></div>' +
        '<button class="btn btn-small" data-action="cancel-session">Sitzung beenden</button></div>';
    }
    const qid = String(q.id);
    const res = s.results && s.results[qid] ? s.results[qid] : null;
    const selected = (s.selections && s.selections[qid]) || [];
    const isBook = state.bookmarks.has(qid);
    const total = s.questionIds.length;
    const pct = ((s.index + 1) / total) * 100;
    let html = '<div class="session-bar">' +
      '<button class="btn btn-ghost btn-small" type="button" data-action="cancel-session">' + icon('x') + 'Sitzung beenden</button>' +
      '<span class="badge info">' + esc(ST.modeLabel(s.mode)) + '</span>' +
      '<span class="progress-text">Frage ' + (s.index + 1) + ' von ' + total + '</span><span class="spacer"></span>' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="toggle-bookmark" data-id="' + esc(qid) + '" aria-pressed="' + (isBook ? 'true' : 'false') + '">' +
      icon('bookmark') + (isBook ? 'Gemerkt' : 'Merken') + '</button></div>' +
      '<div class="session-progress"><span style="width:' + pct.toFixed(1) + '%"></span></div>' +
      '<div class="card question-card">' +
      '<div class="question-meta"><span class="badge">Frage ' + q.nr + '</span><span class="badge">Kat. ' + q.categoryNr + ' · ' + esc(q.categoryName) + '</span></div>' +
      '<h1 class="question-text">' + esc(q.text) + '</h1>' +
      ST.questionImageHTML(q) +
      ST.optionListHTML(q, selected, res ? { selected: res.selected, correct: res.correct } : null);

    if (res) {
      html += '<div class="resolution ' + (res.correct ? 'ok' : 'bad') + '" role="status">' +
        '<div class="res-title">' + icon(res.correct ? 'check' : 'x') + (res.correct ? 'Richtig beantwortet' : 'Nicht richtig beantwortet') + '</div>' +
        '<p class="answer-line"><strong>Richtige Lösung:</strong> ' + esc((q.solution || []).slice().sort().join(', ')) + '</p>' +
        '<p><strong>Deine Auswahl:</strong> ' + esc(ST.selectedLabel(res.selected)) + '</p>';
      if (!res.correct) {
        html += '<p class="small">Für „richtig“ müssen genau die richtigen Optionen angekreuzt sein – keine mehr, keine weniger.</p>';
      }
      if (s.mode === 'errors') {
        if (res.correct && res.streakAfter >= 2) {
          html += '<p><strong>Gelernt:</strong> zweimal richtig in Folge – diese Frage verlässt das Fehlertraining.</p>';
        } else if (res.correct) {
          html += '<p><strong>Noch einmal richtig</strong> in Folge, dann gilt die Frage als gelernt.</p>';
        } else {
          html += '<p><strong>Noch nicht gelernt:</strong> Die Frage bleibt im Fehlertraining.</p>';
        }
      }
      html += '</div>';
    }

    html += '<div class="note-box"><label for="note-input">Eigene Notiz zu Frage ' + q.nr + '</label>' +
      '<textarea id="note-input" class="input" data-note-id="' + esc(qid) + '" placeholder="Eigene Erklärung oder Merkhilfe (wird automatisch gespeichert)">' + esc(noteValue(qid)) + '</textarea></div>';

    html += '<div class="session-actions">';
    if (!res) {
      html += '<button class="btn" type="button" data-action="check-answer"' + (selected.length ? '' : ' disabled') + '>' + icon('check') + 'Antwort prüfen</button>' +
        '<span class="small muted">Mehrfachauswahl möglich – genau die richtigen Optionen müssen angekreuzt sein.</span>';
    } else {
      html += '<button class="btn" type="button" data-action="next-question">' + icon(s.index < total - 1 ? 'arrow' : 'check') + (s.index < total - 1 ? 'Nächste Frage' : 'Sitzung abschließen') + '</button>';
    }
    html += '</div></div>';
    return html;
  }

  function afterStudy() {
    const note = document.getElementById('note-input');
    if (note) {
      note.addEventListener('change', async () => {
        try {
          await saveNoteText(note.dataset.noteId, note.value);
          ST.toast('Notiz gespeichert.');
        } catch (err) { ST.toast('Notiz konnte nicht gespeichert werden.', true); }
      });
      note.addEventListener('blur', async () => {
        try { await saveNoteText(note.dataset.noteId, note.value); } catch (_) { /* beim Change wird gemeldet */ }
      });
    }
    const card = document.querySelector('.question-card');
    const s = state.session;
    if (!card || !s) return;
    const qid = String(s.questionIds[s.index]);
    const resolved = !!(s.results && s.results[qid]);
    if (resolved) return;
    card.querySelectorAll('input[data-opt]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const sel = [...card.querySelectorAll('input[data-opt]:checked')].map((i) => i.dataset.opt).sort();
        s.selections[qid] = sel;
        card.querySelectorAll('.option').forEach((label) => {
          const inp = label.querySelector('input[data-opt]');
          label.classList.toggle('selected', !!(inp && inp.checked));
        });
        const btn = document.querySelector('[data-action="check-answer"]');
        if (btn) btn.disabled = sel.length === 0;
        try { await ST.persistSession(); } catch (_) { /* Sitzung bleibt im Speicher */ }
      });
    });
  }

  ST.viewRenderers.learn = renderLearn;
  ST.viewAfter.learn = () => {
    afterLearn();
    if (state.session && state.session.mode === 'learn') afterStudy();
  };
  ST.viewRenderers.errors = renderErrors;
  ST.viewAfter.errors = () => {
    if (state.session && state.session.mode === 'errors') afterStudy();
  };
  ST.viewRenderers.bookmarks = renderBookmarks;
  ST.viewAfter.bookmarks = () => {
    if (state.session && state.session.mode === 'bookmarks') afterStudy();
  };

  /* ---------- Aktionen ---------- */
  ST.actions['start-learn'] = async (el) => {
    const cat = el.dataset.cat;
    let ids;
    if (cat === 'all') ids = state.questions.map((q) => q.id);
    else {
      const c = ST.categories().find((x) => String(x.nr) === String(cat));
      ids = c ? c.questions.map((q) => q.id) : [];
    }
    if (state.learnShuffle) ids = ST.shuffle(ids);
    await ST.startSession('learn', ids, { categoryNr: cat === 'all' ? 'all' : Number(cat), shuffled: state.learnShuffle });
  };

  ST.actions['start-errors'] = async () => {
    const pool = ST.errorPool();
    await ST.startSession('errors', pool.map((q) => q.id), {});
  };

  ST.actions['start-bookmarks'] = async () => {
    const ids = state.questions.filter((q) => state.bookmarks.has(String(q.id))).map((q) => q.id);
    await ST.startSession('bookmarks', ids, {});
  };

  ST.actions['start-bookmark-one'] = async (el) => {
    const id = el.dataset.id;
    if (!state.questionById.has(String(id))) return;
    await ST.startSession('bookmarks', [id], {});
  };

  ST.actions['cancel-session'] = async () => {
    if (!state.session) return;
    const ok = await ST.showConfirm({
      title: 'Sitzung beenden?',
      bodyHTML: '<p>Die laufende Sitzung wird verworfen. Bereits beantwortete Fragen bleiben in deinem Fortschritt gespeichert.</p>',
      confirmLabel: 'Sitzung beenden',
    });
    if (!ok) return;
    await ST.clearSession();
    ST.render();
  };

  ST.actions['toggle-bookmark'] = async (el) => {
    const id = el.dataset.id;
    const active = await ST.toggleBookmark(id);
    ST.toast(active ? 'Zur Merkliste hinzugefügt.' : 'Von der Merkliste entfernt.');
    ST.render();
  };

  ST.actions['bookmark-remove'] = async (el) => {
    const id = el.dataset.id;
    if (state.bookmarks.has(String(id))) await ST.toggleBookmark(id);
    ST.toast('Von der Merkliste entfernt.');
    ST.render();
  };

  async function checkStudyAnswer() {
    const s = state.session;
    if (!s || s.mode === 'exam') return;
    const q = state.questionById.get(String(s.questionIds[s.index]));
    if (!q) return;
    const qid = String(q.id);
    if (s.results && s.results[qid]) return;
    const selected = (s.selections && s.selections[qid]) || [];
    if (!selected.length) return;
    const correct = ST.evalAnswer(q, selected);
    const p = await ST.recordAnswer(q, selected, correct);
    s.results = s.results || {};
    s.results[qid] = { selected: selected.slice().sort(), correct, streakAfter: p.streak };
    await ST.persistSession();
    ST.render();
  }

  async function nextStudyQuestion() {
    const s = state.session;
    if (!s) return;
    if (s.index < s.questionIds.length - 1) {
      s.index++;
      await ST.persistSession();
      ST.render();
      window.scrollTo(0, 0);
    } else {
      const mode = s.mode;
      const total = s.questionIds.length;
      const correct = Object.values(s.results || {}).filter((r) => r.correct).length;
      await ST.clearSession();
      state.studySummary = { mode, total, correct, finishedAt: new Date().toISOString() };
      ST.render();
      window.scrollTo(0, 0);
    }
  }

  ST.actions['check-answer'] = checkStudyAnswer;
  ST.actions['next-question'] = nextStudyQuestion;
})();
