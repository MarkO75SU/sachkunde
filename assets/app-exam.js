/* Prüfungssimulation: 30 Fragen aus allen 20 Kategorien, Auflösung erst am Ende. */
(function () {
  'use strict';

  const ST = window.ST;
  const state = ST.state;
  const db = ST.db;
  const esc = ST.esc;
  const icon = ST.icon;

  function buildExamIds() {
    const cats = ST.categories().filter((c) => c.questions.length > 0);
    if (state.questions.length < 30 || cats.length < 20) return null;
    const chosen = [];
    const used = new Set();
    const picks = cats.length <= 30 ? ST.shuffle(cats) : ST.shuffle(cats).slice(0, 30);
    for (const c of picks) {
      const q = ST.shuffle(c.questions)[0];
      chosen.push(String(q.id));
      used.add(String(q.id));
    }
    const rest = ST.shuffle(state.questions.filter((q) => !used.has(String(q.id))));
    for (const q of rest) {
      if (chosen.length >= 30) break;
      chosen.push(String(q.id));
    }
    if (chosen.length < 30) return null;
    return ST.shuffle(chosen);
  }

  function renderExamStart() {
    const cats = ST.categories().filter((c) => c.questions.length > 0);
    const canStart = state.questions.length >= 30 && cats.length >= 20;
    let html = '<div class="page-head"><div><span class="eyebrow">Prüfung</span><h1>Prüfungssimulation</h1>' +
      '<p>30 Fragen gemischt aus allen 20 Kategorien – mindestens eine Frage je Kategorie. Die Auflösung erscheint erst nach dem Abgeben.</p></div></div>';
    html += '<div class="grid grid-2">' +
      '<div class="card"><h3>So läuft die Simulation</h3><ul class="list-clean" style="margin-top:.6rem">' +
      '<li><strong>30 Fragen</strong>, zufällig gemischt.</li>' +
      '<li>Aus <strong>allen 20 Kategorien</strong> mindestens eine Frage.</li>' +
      '<li>Mehrfachauswahl möglich; du kannst zwischen den Fragen wechseln und Antworten ändern.</li>' +
      '<li>Eine Frage zählt nur als richtig, wenn <strong>genau</strong> die richtigen Optionen angekreuzt sind.</li>' +
      '<li>Auflösung mit Optionen-Kennzeichnung erst am Ende.</li>' +
      '<li>Kein „bestanden/nicht bestanden“ – Vergleich mit deinem Lernziel von <strong>' + state.settings.target + ' %</strong> (einstellbar unter „Daten“).</li>' +
      '</ul><p class="small muted" style="margin-top:.7rem">Die laufende Simulation wird automatisch gespeichert und nach einem Neuladen fortgesetzt.</p></div>' +
      '<div class="card"><h3>Voraussetzungen</h3>' +
      '<p class="small" style="margin-top:.6rem"><span class="badge ' + (state.questions.length >= 30 ? 'ok' : 'danger') + '">' + icon(state.questions.length >= 30 ? 'check' : 'x') + state.questions.length + ' Fragen (mind. 30)</span> ' +
      '<span class="badge ' + (cats.length >= 20 ? 'ok' : 'danger') + '">' + icon(cats.length >= 20 ? 'check' : 'x') + cats.length + ' Kategorien (mind. 20)</span></p>';
    if (!canStart) {
      html += '<div class="notice warn" style="margin-top:.8rem">' + icon('alert') + '<div><strong>Noch nicht genug Fragen</strong><p>Importiere beide PDFs vollständig (197 Fragen in 20 Kategorien) oder vervollständige die Einträge unter „Verwalten“.</p></div></div>';
    } else {
      html += '<p class="small muted" style="margin-top:.6rem">7 Bildfragen und alle Kategorien werden berücksichtigt, sobald sie importiert sind.</p>';
    }
    html += '<div class="btn-row" style="margin-top:1rem"><button class="btn" type="button" data-action="start-exam"' + (canStart ? '' : ' disabled') + '>' + icon('play') + 'Simulation starten</button>' +
      '<a class="btn btn-secondary" href="#start">Zur Übersicht</a></div></div></div>';

    if (state.history.length) {
      html += '<section class="section"><div class="section-head"><h2>Letzte Ergebnisse</h2></div><div class="table-wrap"><table class="data">' +
        '<thead><tr><th>Datum</th><th class="num">Richtig</th><th class="num">Quote</th><th>Lernziel</th></tr></thead><tbody>' +
        state.history.slice(0, 5).map((h) => {
          const l = ST.historyLine(h);
          return '<tr><td>' + esc(ST.fmtDateTime(h.date)) + '</td><td class="num">' + h.correct + ' / ' + h.total + '</td><td class="num">' + l.pct + ' %</td>' +
            '<td><span class="badge ' + (l.reached ? 'ok' : 'warn') + '">' + esc(l.text) + '</span></td></tr>';
        }).join('') + '</tbody></table></div></section>';
    }
    return html;
  }

  function renderExamSession() {
    const s = state.session;
    const q = state.questionById.get(String(s.questionIds[s.index]));
    if (!q) {
      return '<div class="notice danger">' + icon('alert') + '<div><strong>Frage nicht gefunden</strong><p>Die laufende Simulation verweist auf eine nicht vorhandene Frage.</p></div>' +
        '<button class="btn btn-small" data-action="cancel-session">Sitzung beenden</button></div>';
    }
    const qid = String(q.id);
    const selected = (s.selections && s.selections[qid]) || [];
    const total = s.questionIds.length;
    const answered = s.questionIds.filter((id) => (s.selections[id] || []).length > 0).length;
    const pct = ((s.index + 1) / total) * 100;
    let html = '<div class="session-bar">' +
      '<button class="btn btn-ghost btn-small" type="button" data-action="cancel-session">' + icon('x') + 'Simulation abbrechen</button>' +
      '<span class="badge accent">Prüfungssimulation</span>' +
      '<span class="progress-text">Frage ' + (s.index + 1) + ' von ' + total + ' · ' + answered + ' beantwortet</span>' +
      '<span class="spacer"></span><button class="btn btn-secondary btn-small" type="button" data-action="submit-exam">Abgeben</button></div>' +
      '<div class="session-progress"><span style="width:' + pct.toFixed(1) + '%"></span></div>' +
      '<div class="card question-card">' +
      '<div class="question-meta"><span class="badge">Frage ' + q.nr + '</span><span class="badge">Kat. ' + q.categoryNr + ' · ' + esc(q.categoryName) + '</span>' +
      '<span class="badge accent">Noch keine Auflösung</span></div>' +
      '<h1 class="question-text">' + esc(q.text) + '</h1>' +
      ST.questionImageHTML(q) +
      ST.optionListHTML(q, selected, null) +
      '<div class="session-actions">' +
      '<button class="btn btn-secondary" type="button" data-action="exam-prev"' + (s.index === 0 ? ' disabled' : '') + '>Zurück</button>' +
      (s.index < total - 1
        ? '<button class="btn" type="button" data-action="exam-next">Weiter' + icon('arrow') + '</button>'
        : '<button class="btn btn-accent" type="button" data-action="submit-exam">' + icon('check') + 'Prüfung abgeben</button>') +
      '<span class="small muted">Mehrfachauswahl möglich. Antworten werden erst am Ende ausgewertet.</span></div></div>';

    html += '<div class="card tight" style="margin-top:.9rem"><div class="card-head"><h3>Fragenübersicht</h3><span class="small muted">' + answered + ' von ' + total + ' beantwortet</span></div>' +
      '<div class="exam-nav">' + s.questionIds.map((id, i) => {
        const isAnswered = (s.selections[id] || []).length > 0;
        return '<button type="button" class="exam-dot' + (isAnswered ? ' answered' : '') + (i === s.index ? ' current' : '') + '" data-action="exam-goto" data-index="' + i + '" aria-label="Frage ' + (i + 1) + (isAnswered ? ', beantwortet' : ', unbeantwortet') + '">' + (i + 1) + '</button>';
      }).join('') + '</div></div>';
    return html;
  }

  function afterExam() {
    const s = state.session;
    if (!s || s.mode !== 'exam') return;
    const card = document.querySelector('.question-card');
    if (!card) return;
    const qid = String(s.questionIds[s.index]);
    card.querySelectorAll('input[data-opt]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const sel = [...card.querySelectorAll('input[data-opt]:checked')].map((i) => i.dataset.opt).sort();
        s.selections[qid] = sel;
        card.querySelectorAll('.option').forEach((label) => {
          const inp = label.querySelector('input[data-opt]');
          label.classList.toggle('selected', !!(inp && inp.checked));
        });
        const dot = document.querySelector('.exam-dot[data-index="' + s.index + '"]');
        if (dot) {
          dot.classList.toggle('answered', sel.length > 0);
          dot.setAttribute('aria-label', 'Frage ' + (s.index + 1) + (sel.length ? ', beantwortet' : ', unbeantwortet'));
        }
        const total = s.questionIds.length;
        const answered = s.questionIds.filter((id) => (s.selections[id] || []).length > 0).length;
        const pt = document.querySelector('.session-bar .progress-text');
        if (pt) pt.textContent = 'Frage ' + (s.index + 1) + ' von ' + total + ' · ' + answered + ' beantwortet';
        const ov = document.querySelector('.card.tight .card-head .small');
        if (ov) ov.textContent = answered + ' von ' + total + ' beantwortet';
        try { await ST.persistSession(); } catch (_) { /* Sitzung bleibt im Speicher */ }
      });
    });
  }

  function renderExamResult(rec) {
    const total = rec.total || 0;
    const pct = total ? Math.round((rec.correct / total) * 100) : 0;
    const target = Number.isFinite(rec.target) ? rec.target : 80;
    const reached = total > 0 && (rec.correct / total) * 100 >= target;
    const diff = Math.abs(target - pct);
    let html = '<div class="page-head"><div><span class="eyebrow">Ergebnis</span><h1>Prüfungssimulation abgeschlossen</h1>' +
      '<p>' + esc(ST.fmtDateTime(rec.date)) + ' · ' + rec.correct + ' von ' + total + ' Fragen richtig</p></div></div>';

    html += '<div class="card"><div class="result-hero">' +
      '<div><div class="result-score">' + pct + '<small>%</small></div><p class="small muted">' + rec.correct + ' von ' + total + ' richtig</p></div>' +
      '<div style="flex:1;min-width:230px">' +
      '<div class="notice ' + (reached ? 'ok' : 'warn') + '">' + icon(reached ? 'check' : 'alert') + '<div><strong>' + (reached ? 'Lernziel erreicht' : 'Lernziel nicht erreicht') + '</strong>' +
      '<p>Dein eingestelltes Lernziel sind ' + target + ' %. ' + (reached ? 'Du liegst bei ' + pct + ' % und damit auf oder über deinem Lernziel.' : 'Du liegst bei ' + pct + ' % – ' + diff + ' Prozentpunkte darunter.') + '</p></div></div>' +
      '<p class="small muted" style="margin-top:.55rem">Hinweis: Es gibt keine amtlich festgelegte Fehlerquote. Dies ist kein amtliches Prüfungsergebnis, sondern der Vergleich mit deinem selbst einstellbaren Lernziel.</p>' +
      '</div></div>' +
      '<div class="btn-row" style="margin-top:1rem"><button class="btn" type="button" data-action="start-exam">' + icon('repeat') + 'Neue Simulation</button>' +
      '<a class="btn btn-secondary" href="#fehlertraining">' + icon('repeat') + 'Zum Fehlertraining</a>' +
      '<a class="btn btn-secondary" href="#start">Zur Übersicht</a></div></div>';

    const cats = rec.categories && typeof rec.categories === 'object' ? Object.keys(rec.categories).map((k) => Object.assign({ nr: Number(k) }, rec.categories[k])).sort((a, b) => a.nr - b.nr) : [];
    if (cats.length) {
      html += '<section class="section"><div class="section-head"><h2>Ergebnis je Kategorie</h2></div><div class="table-wrap"><table class="data">' +
        '<thead><tr><th>Kategorie</th><th class="num">Richtig</th><th class="num">Quote</th></tr></thead><tbody>' +
        cats.map((c) => {
          const p = c.total ? Math.round((c.correct / c.total) * 100) : 0;
          return '<tr><td><strong>' + c.nr + '</strong> · ' + esc(c.name) + '</td><td class="num">' + c.correct + ' / ' + c.total + '</td><td class="num">' + p + ' %</td></tr>';
        }).join('') + '</tbody></table></div></section>';
    }

    const details = Array.isArray(rec.details) ? rec.details : [];
    if (details.length) {
      html += '<section class="section"><div class="section-head"><h2>Auflösung je Frage</h2><span class="hint">aufklappen für Details</span></div><div class="stack">';
      for (const d of details) {
        const q = state.questionById.get(String(d.questionId));
        if (!q) continue;
        const img = ST.questionImageHTML(q, true);
        html += '<details class="review-item"><summary>' +
          '<span class="badge ' + (d.correct ? 'ok' : 'bad') + '">' + icon(d.correct ? 'check' : 'x') + (d.correct ? 'Richtig' : 'Falsch') + '</span>' +
          '<strong>Frage ' + q.nr + '</strong><span class="small muted">' + esc(q.categoryName) + '</span>' +
          '<span class="chev">' + icon('arrow') + '</span></summary>' +
          '<div class="review-body">' +
          '<p class="question-text" style="font-size:1.02rem;margin-top:.85rem">' + esc(q.text) + '</p>' + img +
          ST.optionListHTML(q, d.selected || [], { selected: d.selected || [], correct: !!d.correct }) +
          '<p class="small" style="margin-top:.7rem"><strong>Richtige Lösung:</strong> ' + esc((q.solution || []).slice().sort().join(', ')) +
          ' · <strong>Deine Auswahl:</strong> ' + esc(ST.selectedLabel(d.selected || [])) + '</p></div></details>';
      }
      html += '</div></section>';
    }
    return html;
  }

  function renderExam() {
    if (!state.questions.length) return ST.renderNoQuestions('Prüfungssimulation');
    if (state.session && state.session.mode === 'exam') return renderExamSession();
    if (state.lastResult) return renderExamResult(state.lastResult);
    return renderExamStart();
  }

  ST.viewRenderers.exam = renderExam;
  ST.viewAfter.exam = afterExam;

  ST.actions['start-exam'] = async () => {
    const ids = buildExamIds();
    if (!ids) {
      ST.toast('Für die Simulation werden mindestens 30 Fragen aus 20 Kategorien benötigt.', true);
      return;
    }
    await ST.startSession('exam', ids, { target: state.settings.target });
  };

  ST.actions['exam-prev'] = async () => {
    const s = state.session;
    if (!s || s.mode !== 'exam' || s.index <= 0) return;
    s.index--;
    await ST.persistSession();
    ST.render();
    window.scrollTo(0, 0);
  };

  ST.actions['exam-next'] = async () => {
    const s = state.session;
    if (!s || s.mode !== 'exam' || s.index >= s.questionIds.length - 1) return;
    s.index++;
    await ST.persistSession();
    ST.render();
    window.scrollTo(0, 0);
  };

  ST.actions['exam-goto'] = async (el) => {
    const s = state.session;
    if (!s || s.mode !== 'exam') return;
    const idx = parseInt(el.dataset.index, 10);
    if (!Number.isInteger(idx) || idx < 0 || idx >= s.questionIds.length) return;
    s.index = idx;
    await ST.persistSession();
    ST.render();
    window.scrollTo(0, 0);
  };

  ST.actions['submit-exam'] = async () => {
    const s = state.session;
    if (!s || s.mode !== 'exam') return;
    const unanswered = s.questionIds.filter((id) => !(s.selections[id] && s.selections[id].length)).length;
    const ok = await ST.showConfirm({
      title: 'Prüfung abgeben?',
      bodyHTML: unanswered
        ? '<p><strong>' + unanswered + ' Frage(n)</strong> sind noch unbeantwortet. Unbeantwortete Fragen zählen als falsch. Trotzdem abgeben?</p>'
        : '<p>Alle Fragen sind beantwortet. Jetzt auswerten und auflösen?</p>',
      confirmLabel: 'Abgeben und auswerten',
    });
    if (!ok) return;

    const details = [];
    let correctCount = 0;
    const cats = {};
    for (const id of s.questionIds) {
      const q = state.questionById.get(String(id));
      if (!q) continue;
      const selected = (s.selections[id] || []).slice().sort();
      const correct = ST.evalAnswer(q, selected);
      if (correct) correctCount++;
      await ST.recordAnswer(q, selected, correct);
      if (!cats[q.categoryNr]) cats[q.categoryNr] = { name: q.categoryName, total: 0, correct: 0 };
      cats[q.categoryNr].total++;
      if (correct) cats[q.categoryNr].correct++;
      details.push({ questionId: String(q.id), selected, correct });
    }
    const total = details.length;
    const rec = {
      date: new Date().toISOString(),
      mode: 'simulation',
      total,
      correct: correctCount,
      percent: total ? Math.round((correctCount / total) * 1000) / 10 : 0,
      target: Number.isFinite(s.meta && s.meta.target) ? s.meta.target : state.settings.target,
      categories: cats,
      questionIds: s.questionIds.slice(),
      details,
    };
    const saved = await db.put('history', rec);
    if (saved && saved.id != null) rec.id = saved.id;
    state.history.unshift(rec);
    state.history.sort((a, b) => new Date(b.date) - new Date(a.date));
    await ST.clearSession();
    state.lastResult = rec;
    state.studySummary = null;
    ST.render();
    window.scrollTo(0, 0);
  };
})();
