/* Sachkunde-Trainer – Kern: Zustand, Zugang, Routing, Übersicht. Alles lokal im Browser. */
(function () {
  'use strict';

  const db = window.SachkundeDB;
  const backup = window.SachkundeBackup;
  const parser = window.SachkundeParser;
  const pdfjsLib = window.pdfjsLib;
  const ST = (window.ST = window.ST || {});

  /* Anmeldung über die Serverless-Funktion /api/login. Zugangsdaten stehen nur als Vercel-Secrets
     auf dem Server, nicht im Client-Code. Nach erfolgreicher Anmeldung wird ein signiertes Token
     lokal gespeichert, damit die App auch offline startet. */
  const AUTH_KEY = 'sachkunde-trainer.auth';
  const LEGACY_SESSION_KEY = 'sachkunde-trainer.user';
  const IMAGE_QUESTIONS = parser.EXPECTED_IMAGE_NRS;

  const HASH_VIEW = {
    '#start': 'dashboard', '': 'dashboard',
    '#lernen': 'learn',
    '#pruefung': 'exam',
    '#fehlertraining': 'errors',
    '#merkliste': 'bookmarks',
    '#import': 'import',
    '#verwalten': 'manage',
    '#daten': 'data',
  };
  const VIEW_HASH = {
    dashboard: '#start', learn: '#lernen', exam: '#pruefung', errors: '#fehlertraining',
    bookmarks: '#merkliste', import: '#import', manage: '#verwalten', data: '#daten',
  };
  const MODE_LABEL = { learn: 'Lernen', exam: 'Prüfungssimulation', errors: 'Fehlertraining', bookmarks: 'Merkliste' };

  const state = (ST.state = {
    user: null,
    currentView: 'dashboard',
    questions: [],
    questionById: new Map(),
    images: new Map(),
    imageUrls: new Map(),
    progress: new Map(),
    notes: new Map(),
    bookmarks: new Map(),
    settings: { target: 80 },
    history: [],
    session: null,
    importFiles: { questions: null, solutions: null },
    importBusy: false,
    importError: null,
    importProgress: null,
    backupState: null,
    manageFilter: { search: '', category: 'all', onlyProblems: false },
    learnShuffle: false,
    studySummary: null,
    lastResult: null,
    loginError: null,
    loginUser: '',
    loginBusy: false,
  });

  ST.db = db;
  ST.backup = backup;
  ST.parser = parser;
  ST.pdfjs = pdfjsLib;
  ST.IMAGE_QUESTIONS = IMAGE_QUESTIONS;
  ST.HASH_VIEW = HASH_VIEW;
  ST.VIEW_HASH = VIEW_HASH;
  ST.MODE_LABEL = MODE_LABEL;
  ST.viewRenderers = {};
  ST.viewAfter = {};
  ST.actions = {};

  /* ---------- Helfer ---------- */
  ST.esc = function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  ST.icon = function icon(name, extra) {
    return '<svg class="icon' + (extra ? ' ' + extra : '') + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"/></svg>';
  };
  const esc = ST.esc;
  const icon = ST.icon;

  ST.shuffle = function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  ST.fmtDateTime = function fmtDateTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '–';
    return d.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
  };

  ST.fmtDate = function fmtDate(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '–';
    return d.toLocaleDateString('de-DE', { dateStyle: 'medium' });
  };

  ST.modeLabel = (mode) => MODE_LABEL[mode] || mode;

  let toastTimer = null;
  ST.toast = function toast(msg, isError) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = 'toast' + (isError ? ' error' : ''); }, 3600);
  };

  ST.showConfirm = function showConfirm(opts) {
    const o = Object.assign({ title: 'Bestätigen', bodyHTML: '', confirmLabel: 'Bestätigen', cancelLabel: 'Abbrechen', danger: false }, opts || {});
    return new Promise((resolve) => {
      const root = document.getElementById('modal-root');
      root.innerHTML = '<div class="modal-backdrop" data-confirm-backdrop><div class="modal modal-narrow" role="dialog" aria-modal="true" aria-labelledby="confirm-title">' +
        '<div class="modal-head"><h2 id="confirm-title">' + esc(o.title) + '</h2><button class="icon-btn" type="button" data-confirm-cancel aria-label="Schließen">' + icon('x') + '</button></div>' +
        '<div class="modal-body">' + o.bodyHTML + '</div>' +
        '<div class="modal-foot"><button class="btn btn-secondary" type="button" data-confirm-cancel>' + esc(o.cancelLabel) + '</button>' +
        '<button class="btn ' + (o.danger ? 'btn-danger' : '') + '" type="button" data-confirm-ok>' + esc(o.confirmLabel) + '</button></div></div></div>';
      document.body.style.overflow = 'hidden';
      let settled = false;
      function done(val) {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKey);
        document.body.style.overflow = '';
        root.innerHTML = '';
        resolve(val);
      }
      function onKey(e) { if (e.key === 'Escape') done(false); }
      document.addEventListener('keydown', onKey);
      root.querySelector('[data-confirm-ok]').addEventListener('click', () => done(true));
      root.querySelectorAll('[data-confirm-cancel]').forEach((b) => b.addEventListener('click', () => done(false)));
      root.querySelector('[data-confirm-backdrop]').addEventListener('click', (e) => { if (e.target === e.currentTarget) done(false); });
      root.querySelector('[data-confirm-ok]').focus();
    });
  };

  /* ---------- Daten laden ---------- */
  ST.loadState = async function loadState() {
    const data = await db.getAllData();
    state.questions = data.questions.slice().sort((a, b) => a.categoryNr - b.categoryNr || a.nr - b.nr);
    state.questionById = new Map(state.questions.map((q) => [String(q.id), q]));
    for (const url of state.imageUrls.values()) {
      try { URL.revokeObjectURL(url); } catch (_) { /* egal */ }
    }
    state.images = new Map();
    state.imageUrls = new Map();
    for (const im of data.images) {
      if (im && im.blob) state.images.set(String(im.questionId), im.blob);
    }
    for (const q of state.questions) q.hasImage = state.images.has(String(q.id));
    state.progress = new Map(data.progress.map((p) => [String(p.questionId), p]));
    state.notes = new Map(data.notes.map((n) => [String(n.questionId), n]));
    state.bookmarks = new Map(data.bookmarks.map((b) => [String(b.questionId), b]));
    const targetRow = data.settings.find((s) => s.key === 'target');
    state.settings.target = targetRow && Number.isFinite(targetRow.value) && targetRow.value >= 0 && targetRow.value <= 100 ? targetRow.value : 80;
    state.history = data.history.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
    state.session = data.session.find((s) => s.id === 'current') || null;
  };

  /* Mitgelieferte Aufgaben (197 Fragen + 7 Bilder) beim ersten Start automatisch anlegen. */
  let seedPromise = null;
  ST.ensureSeed = async function ensureSeed() {
    if (state.questions.length) return false;
    if (!seedPromise) {
      seedPromise = (async () => {
        const res = await fetch(new URL('assets/seed.json', document.baseURI).href, { cache: 'force-cache' });
        if (!res.ok) throw new Error('seed.json konnte nicht geladen werden (' + res.status + ').');
        const seed = await res.json();
        if (!seed || !Array.isArray(seed.questions) || !seed.questions.length) throw new Error('Die Aufgabendatei enthält keine Fragen.');
        const now = new Date().toISOString();
        const questions = seed.questions.map((q) => ({
          id: String(q.id),
          nr: q.nr,
          categoryNr: q.categoryNr,
          categoryName: q.categoryName,
          text: q.text,
          options: (q.options || []).map((o) => ({ key: o.key, text: o.text })),
          solution: (q.solution || []).slice(),
          warnings: (q.warnings || []).slice(),
          hasImage: q.hasImage === true,
          importedAt: now,
          updatedAt: now,
        }));
        const ids = new Set(questions.map((q) => q.id));
        const images = (seed.images || [])
          .filter((im) => im && ids.has(String(im.questionId)) && im.dataUrl)
          .map((im) => ({ questionId: String(im.questionId), blob: backup.dataUrlToBlob(im.dataUrl), updatedAt: now }));
        await db.replaceContent(questions, images);
        await ST.loadState();
        return true;
      })();
    }
    try {
      return await seedPromise;
    } finally {
      seedPromise = null;
    }
  };

  ST.imageUrl = function imageUrl(id) {
    const key = String(id);
    if (!state.images.has(key)) return null;
    if (!state.imageUrls.has(key)) state.imageUrls.set(key, URL.createObjectURL(state.images.get(key)));
    return state.imageUrls.get(key);
  };

  ST.categories = function categories() {
    const map = new Map();
    for (const q of state.questions) {
      if (!map.has(q.categoryNr)) map.set(q.categoryNr, { nr: q.categoryNr, name: q.categoryName, questions: [] });
      map.get(q.categoryNr).questions.push(q);
    }
    return [...map.values()].sort((a, b) => a.nr - b.nr);
  };

  ST.catStats = function catStats(cat) {
    let learned = 0, unsure = 0, open = 0, attempts = 0, correct = 0;
    for (const q of cat.questions) {
      const p = state.progress.get(String(q.id));
      if (!p || !p.attempts) open++;
      else if (p.streak >= 2) learned++;
      else unsure++;
      if (p) { attempts += p.attempts || 0; correct += p.correct || 0; }
    }
    return { learned, unsure, open, attempts, correct, total: cat.questions.length };
  };

  ST.overallStats = function overallStats() {
    let learned = 0, unsure = 0, open = 0, attempts = 0, correct = 0;
    for (const q of state.questions) {
      const p = state.progress.get(String(q.id));
      if (!p || !p.attempts) open++;
      else if (p.streak >= 2) learned++;
      else unsure++;
      if (p) { attempts += p.attempts || 0; correct += p.correct || 0; }
    }
    return { total: state.questions.length, learned, unsure, open, attempts, correct };
  };

  ST.errorPool = function errorPool() {
    return state.questions.filter((q) => {
      const p = state.progress.get(String(q.id));
      return p && p.wrong > 0 && p.streak < 2;
    });
  };

  ST.isImageQuestion = (nr) => IMAGE_QUESTIONS.includes(Number(nr));

  ST.hasProblem = function hasProblem(q) {
    return (q.warnings && q.warnings.length > 0) || !q.solution || !q.solution.length ||
      (ST.isImageQuestion(q.nr) && !state.images.has(String(q.id))) ||
      !q.options || q.options.length < 2 || !q.text;
  };

  ST.computeReport = function computeReport() {
    const cats = ST.categories();
    const perCategory = cats.map((c) => {
      const expected = c.nr === 1 ? 7 : 10;
      return {
        nr: c.nr,
        name: c.name,
        count: c.questions.length,
        expected,
        solutions: c.questions.filter((q) => q.solution && q.solution.length).length,
        images: c.questions.filter((q) => state.images.has(String(q.id))).length,
      };
    });
    const missingSolutions = state.questions.filter((q) => !q.solution || !q.solution.length).map((q) => q.nr).sort((a, b) => a - b);
    const missingImages = IMAGE_QUESTIONS.filter((nr) => {
      const q = state.questions.find((x) => x.nr === nr);
      return !q || !state.images.has(String(q.id));
    });
    const warningQuestions = state.questions.filter((q) => q.warnings && q.warnings.length > 0);
    const problemQuestions = state.questions.filter(ST.hasProblem);
    return {
      totalQuestions: state.questions.length,
      totalSolutions: state.questions.filter((q) => q.solution && q.solution.length).length,
      totalImages: state.questions.filter((q) => state.images.has(String(q.id))).length,
      perCategory, missingSolutions, missingImages, warningQuestions, problemQuestions,
    };
  };

  /* ---------- Antworten, Sitzungen ---------- */
  ST.evalAnswer = function evalAnswer(q, selected) {
    const sol = new Set(q.solution || []);
    const sel = new Set(selected || []);
    if (sol.size !== sel.size) return false;
    for (const k of sol) if (!sel.has(k)) return false;
    return true;
  };

  ST.selectedLabel = function selectedLabel(keys) {
    if (!keys || !keys.length) return 'keine Auswahl';
    return keys.slice().sort().join(', ');
  };

  ST.recordAnswer = async function recordAnswer(q, selected, correct) {
    const id = String(q.id);
    const old = state.progress.get(id) || { questionId: id, attempts: 0, correct: 0, wrong: 0, streak: 0, lastResult: null, lastAnsweredAt: null };
    const p = Object.assign({}, old);
    p.attempts = (p.attempts || 0) + 1;
    if (correct) { p.correct = (p.correct || 0) + 1; p.streak = (p.streak || 0) + 1; p.lastResult = 'correct'; }
    else { p.wrong = (p.wrong || 0) + 1; p.streak = 0; p.lastResult = 'wrong'; }
    p.lastAnsweredAt = new Date().toISOString();
    state.progress.set(id, p);
    await db.put('progress', p);
    return p;
  };

  ST.toggleBookmark = async function toggleBookmark(id) {
    const key = String(id);
    if (state.bookmarks.has(key)) {
      state.bookmarks.delete(key);
      await db.del('bookmarks', key);
      return false;
    }
    const rec = { questionId: key, createdAt: new Date().toISOString() };
    state.bookmarks.set(key, rec);
    await db.put('bookmarks', rec);
    return true;
  };

  ST.persistSession = async function persistSession() {
    if (state.session) await db.put('session', state.session);
  };

  ST.clearSession = async function clearSession() {
    state.session = null;
    await db.del('session', 'current');
  };

  ST.startSession = async function startSession(mode, ids, meta) {
    if (!ids || !ids.length) { ST.toast('Keine Fragen für diese Sitzung verfügbar.', true); return; }
    if (state.session) {
      const ok = await ST.showConfirm({
        title: 'Laufende Sitzung ersetzen?',
        bodyHTML: '<p>Es läuft bereits eine Sitzung („' + esc(ST.modeLabel(state.session.mode)) + '“). Wenn du neu startest, wird die laufende Sitzung verworfen. Bereits beantwortete Fragen bleiben im Fortschritt erhalten.</p>',
        confirmLabel: 'Neu starten',
      });
      if (!ok) return;
    }
    state.session = {
      id: 'current', mode, questionIds: ids.map(String), index: 0,
      selections: {}, results: {}, startedAt: new Date().toISOString(), meta: meta || {},
    };
    state.studySummary = null;
    state.lastResult = null;
    await ST.persistSession();
    ST.navigate(VIEW_HASH[mode === 'learn' ? 'learn' : mode === 'exam' ? 'exam' : mode === 'errors' ? 'errors' : 'bookmarks']);
  };

  ST.resumeSession = function resumeSession() {
    const s = state.session;
    if (!s) return;
    const map = { learn: '#lernen', exam: '#pruefung', errors: '#fehlertraining', bookmarks: '#merkliste' };
    ST.navigate(map[s.mode] || '#start');
  };

  /* Optionen als HTML (interaktiv oder aufgelöst mit Text-Flags) */
  ST.optionListHTML = function optionListHTML(q, selected, result) {
    const sol = new Set(q.solution || []);
    const sel = new Set(selected || []);
    const out = ['<div class="options" role="group" aria-label="Antwortoptionen">'];
    for (const o of q.options || []) {
      const chosen = sel.has(o.key);
      const isSol = sol.has(o.key);
      let cls = 'option';
      let flags = '';
      if (result) {
        if (isSol && chosen) cls += ' selected is-correct';
        else if (isSol && !chosen) cls += ' is-correct-unselected';
        else if (!isSol && chosen) cls += ' selected is-wrong-selected';
        else cls += ' is-wrong-unselected';
        cls += ' disabled';
        flags = '<span class="opt-flags">' +
          '<span class="flag ' + (isSol ? 'ok' : 'bad') + '">' + icon(isSol ? 'check' : 'x') + (isSol ? 'Richtig' : 'Falsch') + '</span>' +
          '<span class="flag ' + (chosen ? 'pick' : 'neutral') + '">' + icon(chosen ? 'check' : 'x') + (chosen ? 'angekreuzt' : 'nicht angekreuzt') + '</span>' +
          '</span>';
      } else {
        if (chosen) cls += ' selected';
      }
      out.push('<label class="' + cls + '"><input type="checkbox" data-opt="' + esc(o.key) + '"' + (chosen ? ' checked' : '') + (result ? ' disabled' : '') + '>' +
        '<span class="opt-key">' + esc(o.key) + '.</span><span class="opt-body"><span class="opt-text">' + esc(o.text) + '</span>' + flags + '</span></label>');
    }
    out.push('</div>');
    return out.join('');
  };

  ST.questionImageHTML = function questionImageHTML(q, small) {
    const url = ST.imageUrl(q.id);
    if (!url) return '';
    return '<figure class="question-image' + (small ? ' small' : '') + '"><img src="' + url + '" alt="Zeichnung zu Frage ' + esc(q.nr) + '" loading="lazy"></figure>';
  };

  ST.renderNoQuestions = function renderNoQuestions(feature) {
    return '<div class="page-head"><div><span class="eyebrow">' + esc(feature || 'Übersicht') + '</span><h1>Fragen konnten nicht geladen werden</h1></div></div>' +
      '<div class="card empty"><div class="empty-icon">' + icon('alert') + '</div>' +
      '<h2>Die mitgelieferten Aufgaben fehlen in diesem Browser noch</h2>' +
      '<p>Eigentlich enthält die App 197 Fragen in 20 Kategorien und 7 Bilder. Sie werden beim ersten Start automatisch angelegt. Lade die Seite neu (beim allerersten Mal bitte online, damit der Offline-Cache gefüllt wird) – oder lies die beiden PDFs unter „Import“ ein.</p>' +
      '<div class="btn-row" style="justify-content:center"><button class="btn" type="button" data-action="retry-seed">' + icon('repeat') + 'Nochmal laden</button>' +
      '<a class="btn btn-secondary" href="#import">' + icon('upload') + 'Zum PDF-Import</a></div></div>';
  };

  ST.historyLine = function historyLine(rec) {
    const total = rec.total || 0;
    const pct = total ? Math.round((rec.correct / total) * 100) : 0;
    const target = Number.isFinite(rec.target) ? rec.target : 80;
    const reached = total > 0 && (rec.correct / total) * 100 >= target;
    return { pct, target, reached, text: reached ? 'Lernziel ' + target + ' % erreicht' : 'Lernziel ' + target + ' % verfehlt (' + pct + ' %)' };
  };

  /* ---------- Übersicht ---------- */
  function renderDashboard() {
    if (!state.questions.length) {
      return '<div class="page-head"><div><span class="eyebrow">Start</span><h1>Prüfungsvorbereitung Sachkundenachweis</h1>' +
        '<p>Für Hundehalter nach § 11 Abs. 3 LHundG NRW – privat, werbefrei und vollständig offline nutzbar.</p></div></div>' +
        '<div class="card empty"><div class="empty-icon">' + icon('alert') + '</div><h2>Mitgelieferte Aufgaben konnten nicht geladen werden</h2>' +
        '<p>Die App enthält 197 Fragen in 20 Kategorien und 7 Bilder. Sie wurden in diesem Browser noch nicht angelegt – meistens hilft ein Neuladen der Seite (beim ersten Mal online, damit der Offline-Cache gefüllt wird). Alternativ kannst du die beiden PDFs unter „Import“ einlesen.</p>' +
        '<div class="btn-row" style="justify-content:center"><button class="btn" type="button" data-action="retry-seed">' + icon('repeat') + 'Nochmal laden</button>' +
        '<a class="btn btn-secondary" href="#import">' + icon('upload') + 'Zum PDF-Import</a></div>' +
        '<p class="small muted" style="margin-top:.9rem">Deine Fortschritte und Notizen bleiben ausschließlich in diesem Browser auf diesem Gerät.</p></div>' +
        '<section class="section"><div class="grid grid-3">' +
        '<div class="card tight"><div class="card-head"><h3>Lernen</h3>' + icon('book') + '</div><p class="small muted">Nach Kategorie mit sofortiger Auflösung.</p></div>' +
        '<div class="card tight"><div class="card-head"><h3>Prüfungssimulation</h3>' + icon('clipboard') + '</div><p class="small muted">30 gemischte Fragen, mindestens eine je Kategorie.</p></div>' +
        '<div class="card tight"><div class="card-head"><h3>Fehlertraining</h3>' + icon('repeat') + '</div><p class="small muted">Falsch beantwortete Fragen, bis zweimal richtig in Folge.</p></div>' +
        '</div></section>';
    }

    const stats = ST.overallStats();
    const cats = ST.categories();
    const total = stats.total || 1;
    const learnedPct = (stats.learned / total) * 100;
    const unsurePct = (stats.unsure / total) * 100;
    const openPct = (stats.open / total) * 100;
    const errorCount = ST.errorPool().length;
    const bookmarkCount = state.bookmarks.size;
    const report = ST.computeReport();
    const problems = report.problemQuestions.length;

    const weak = cats.map((c) => {
      const s = ST.catStats(c);
      return { c, s, acc: s.attempts ? s.correct / s.attempts : null };
    }).filter((x) => x.acc !== null).sort((a, b) => a.acc - b.acc || b.s.attempts - a.s.attempts).slice(0, 3);

    let html = '<div class="page-head"><div><span class="eyebrow">Start</span><h1>Dein Lernstand</h1>' +
      '<p>' + state.questions.length + ' Fragen in ' + cats.length + ' Kategorien' + (state.user ? ' · angemeldet als ' + esc(state.user) : '') + '</p></div>' +
      '<a class="btn btn-secondary" href="#lernen">' + icon('play') + 'Weiterlernen</a></div>';

    if (state.session) {
      const s = state.session;
      const n = s.questionIds.length;
      const pos = Math.min((s.index || 0) + 1, n);
      html += '<div class="notice info" style="margin-bottom:.9rem">' + icon('clock') + '<div><strong>Laufende Sitzung: ' + esc(ST.modeLabel(s.mode)) + '</strong>' +
        '<p>Frage ' + pos + ' von ' + n + ' – dein Stand ist gespeichert und wird nach dem Neuladen fortgesetzt.</p></div>' +
        '<button class="btn btn-small" data-action="resume-session">Fortsetzen</button></div>';
    }
    if (problems > 0) {
      html += '<div class="notice warn" style="margin-bottom:.9rem">' + icon('alert') + '<div><strong>Prüfbericht: ' + problems + ' Eintrag/Einträge prüfen</strong>' +
        '<p>' + (report.missingSolutions.length ? report.missingSolutions.length + ' ohne Lösung · ' : '') +
        (report.missingImages.length ? report.missingImages.length + ' fehlendes Bild · ' : '') +
        (report.warningQuestions.length ? report.warningQuestions.length + ' mit Hinweis aus dem Import' : '') + '</p></div>' +
        '<a class="btn btn-small btn-secondary" href="#import">Prüfbericht</a></div>';
    }

    html += '<div class="grid grid-4">' +
      '<div class="stat"><span class="stat-label">Fragen gesamt</span><span class="stat-value">' + stats.total + '</span><span class="stat-sub">' + cats.length + ' Kategorien</span></div>' +
      '<div class="stat ok"><span class="stat-label">Gelernt</span><span class="stat-value">' + stats.learned + '</span><span class="stat-sub">2× richtig in Folge</span></div>' +
      '<div class="stat warn"><span class="stat-label">Unsicher</span><span class="stat-value">' + stats.unsure + '</span><span class="stat-sub">geübt, noch nicht gelernt</span></div>' +
      '<div class="stat"><span class="stat-label">Noch offen</span><span class="stat-value">' + stats.open + '</span><span class="stat-sub">noch nicht beantwortet</span></div></div>';

    html += '<div class="card" style="margin-top:.9rem"><div class="card-head"><h3>Lernfortschritt</h3><span class="badge">' + stats.learned + ' / ' + stats.total + ' gelernt</span></div>' +
      '<div class="bar" role="img" aria-label="Gelernt ' + stats.learned + ', unsicher ' + stats.unsure + ', offen ' + stats.open + '">' +
      '<span class="seg-learned" style="width:' + learnedPct.toFixed(1) + '%"></span><span class="seg-unsure" style="width:' + unsurePct.toFixed(1) + '%"></span><span class="seg-open" style="width:' + openPct.toFixed(1) + '%"></span></div>' +
      '<div class="legend"><span><i style="background:#2f7d5b"></i>Gelernt (' + stats.learned + ')</span><span><i style="background:#c48a1c"></i>Unsicher (' + stats.unsure + ')</span><span><i style="background:#d9d0be"></i>Offen (' + stats.open + ')</span></div></div>';

    html += '<section class="section"><div class="section-head"><h2>Loslegen</h2></div><div class="quick-grid">' +
      '<a class="quick-card" href="#lernen"><span class="quick-icon">' + icon('book') + '</span><strong>Lernen nach Kategorie</strong><span>Sofortige Auflösung nach jeder Frage</span></a>' +
      '<a class="quick-card accent" href="#pruefung"><span class="quick-icon">' + icon('clipboard') + '</span><strong>Prüfungssimulation</strong><span>30 Fragen · 20 Kategorien · Auflösung am Ende</span></a>' +
      '<a class="quick-card" href="#fehlertraining"><span class="quick-icon">' + icon('repeat') + '</span><strong>Fehlertraining</strong><span>' + (errorCount ? errorCount + ' Frage(n) warten auf dich' : 'Keine offenen Fehler') + '</span></a>' +
      '<a class="quick-card" href="#merkliste"><span class="quick-icon">' + icon('bookmark') + '</span><strong>Merkliste</strong><span>' + (bookmarkCount ? bookmarkCount + ' gemerkte Frage(n)' : 'Noch keine Fragen gemerkt') + '</span></a></div></section>';

    html += '<section class="section"><div class="section-head"><h2>Schwächste Kategorien</h2><span class="hint">alle beantworteten Fragen</span></div>';
    if (!weak.length) {
      html += '<div class="card tight"><p class="small muted">Noch keine auswertbaren Antworten. Sobald du Fragen beantwortest, erscheinen hier die Kategorien mit der niedrigsten Trefferquote.</p></div>';
    } else {
      html += '<div class="grid grid-3">' + weak.map((w) =>
        '<div class="card tight"><div class="card-head"><span class="badge">Kat. ' + w.c.nr + '</span><span class="badge ' + (w.acc < 0.6 ? 'danger' : w.acc < 0.8 ? 'warn' : 'ok') + '">' + Math.round(w.acc * 100) + ' %</span></div>' +
        '<h3>' + esc(w.c.name) + '</h3><p class="small muted">' + w.s.correct + ' von ' + w.s.attempts + ' Antworten richtig</p></div>').join('') + '</div>';
    }
    html += '</section>';

    html += '<section class="section"><div class="section-head"><h2>Übersicht je Kategorie</h2><a class="btn btn-small btn-secondary" href="#lernen">Lernen starten</a></div>' +
      '<div class="table-wrap"><table class="data"><thead><tr><th>Kategorie</th><th class="num">Fragen</th><th class="num">Gelernt</th><th class="num">Unsicher</th><th class="num">Offen</th></tr></thead><tbody>' +
      cats.map((c) => {
        const s = ST.catStats(c);
        return '<tr><td><strong>' + c.nr + '</strong> · ' + esc(c.name) + '</td><td class="num">' + s.total + '</td><td class="num">' + s.learned + '</td><td class="num">' + s.unsure + '</td><td class="num">' + s.open + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';

    html += '<section class="section"><div class="section-head"><h2>Verlauf der Prüfungssimulationen</h2></div>';
    if (!state.history.length) {
      html += '<div class="card tight"><p class="small muted">Noch keine Simulation abgeschlossen. Ergebnisse erscheinen hier – ohne „bestanden/nicht bestanden“, stattdessen im Vergleich zu deinem Lernziel (' + state.settings.target + ' %).</p></div>';
    } else {
      html += '<div class="table-wrap"><table class="data"><thead><tr><th>Datum</th><th class="num">Richtig</th><th class="num">Quote</th><th>Lernziel</th></tr></thead><tbody>' +
        state.history.slice(0, 8).map((h) => {
          const l = ST.historyLine(h);
          return '<tr><td>' + esc(ST.fmtDateTime(h.date)) + '</td><td class="num">' + h.correct + ' / ' + h.total + '</td><td class="num">' + l.pct + ' %</td>' +
            '<td><span class="badge ' + (l.reached ? 'ok' : 'warn') + '">' + icon(l.reached ? 'check' : 'alert') + esc(l.text) + '</span></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    html += '</section>';
    return html;
  }

  /* ---------- Rendern / Navigation ---------- */
  function render() {
    if (!state.user) return;
    const el = document.getElementById('view');
    const renderer = ST.viewRenderers[state.currentView] || ST.viewRenderers.dashboard;
    el.innerHTML = renderer ? renderer() : '';
    document.querySelectorAll('#main-nav a').forEach((a) => {
      if (a.dataset.nav === state.currentView) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    const after = ST.viewAfter[state.currentView];
    if (after) after();
  }
  ST.render = render;

  ST.navigate = function navigate(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  };

  function onHashChange(initial) {
    if (!state.user) return;
    const v = HASH_VIEW[location.hash] || 'dashboard';
    const changed = v !== state.currentView;
    state.currentView = v;
    render();
    if (initial || changed) window.scrollTo(0, 0);
  }

  function renderUserBox() {
    const box = document.getElementById('user-box');
    if (!box) return;
    if (!state.user) { box.innerHTML = ''; return; }
    box.innerHTML = '<span class="user-chip">' + icon('info') + 'Nutzer: ' + esc(state.user) + '</span>' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="logout">Abmelden</button>';
  }

  /* ---------- Anmeldung ---------- */
  function readAuth() {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      if (!raw) return null;
      const a = JSON.parse(raw);
      if (!a || !a.user || !a.token) return null;
      if (!a.exp || Number(a.exp) <= Date.now()) { localStorage.removeItem(AUTH_KEY); return null; }
      return a;
    } catch (_) { return null; }
  }

  function saveAuth(auth) {
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(auth)); } catch (_) { /* egal */ }
  }

  function clearAuth() {
    try { localStorage.removeItem(AUTH_KEY); } catch (_) { /* egal */ }
    try { sessionStorage.removeItem(LEGACY_SESSION_KEY); } catch (_) { /* egal */ }
  }

  function renderLogin() {
    const root = document.getElementById('login-screen');
    root.hidden = false;
    root.innerHTML = '<div class="login-card" role="main">' +
      '<div class="login-brand"><svg viewBox="0 0 32 32" width="42" height="42" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#1f5c46"/><path d="M8 22c2-5 5-7 8-7s6 2 8 7" fill="none" stroke="#f7f3ea" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="11" r="2" fill="#f7f3ea"/><circle cx="20" cy="11" r="2" fill="#f7f3ea"/></svg>' +
      '<div><strong>Sachkunde-Trainer</strong><small>Hundehalter NRW · privat &amp; offline</small></div></div>' +
      '<h1>Anmeldung</h1><p>Geschützter Zugang für die eingerichteten Nutzerkonten. Jeder Nutzer hat auf diesem Gerät eigene Fortschritte und Notizen.</p>' +
      '<form class="login-form" id="login-form" novalidate autocomplete="off">' +
      (state.loginError ? '<div class="login-error" role="alert">' + esc(state.loginError) + '</div>' : '') +
      '<label class="field">Nutzername<input class="input" id="login-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" value="' + esc(state.loginUser || '') + '" required></label>' +
      '<label class="field">Passwort<input class="input" id="login-pass" name="password" type="password" autocomplete="current-password" required></label>' +
      '<button class="btn btn-wide" type="submit"' + (state.loginBusy ? ' disabled' : '') + '>' + (state.loginBusy ? 'Anmeldung läuft …' : 'Anmelden') + '</button></form>' +
      '<p class="login-foot">Die Zugangsdaten werden auf dem Server geprüft und nicht in der App gespeichert. Nach erfolgreicher Anmeldung funktioniert die App auch ohne Internet.</p></div>';
    const form = document.getElementById('login-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.loginBusy) return;
      const u = (document.getElementById('login-user').value || '').trim().toLowerCase();
      const p = document.getElementById('login-pass').value || '';
      state.loginUser = u;
      if (!u || !p) {
        state.loginError = 'Bitte Nutzername und Passwort eingeben.';
        renderLogin();
        return;
      }
      state.loginBusy = true;
      state.loginError = null;
      const btn = form.querySelector('button[type=submit]');
      if (btn) { btn.disabled = true; btn.textContent = 'Anmeldung läuft …'; }
      try {
        const res = await fetch(new URL('api/login', document.baseURI).href, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ user: u, pass: p }),
        });
        let data = null;
        try { data = await res.json(); } catch (_) { data = null; }
        if (!res.ok || !data || !data.ok) {
          state.loginError = res.status === 401
            ? 'Nutzername oder Passwort ist falsch.'
            : ((data && data.error) ? data.error : 'Anmeldung fehlgeschlagen (HTTP ' + res.status + ').');
          state.loginBusy = false;
          renderLogin();
          const pass = document.getElementById('login-pass');
          if (pass) pass.focus();
          return;
        }
        saveAuth({ user: data.user, token: data.token, exp: data.exp });
        await enterApp(data.user);
      } catch (err) {
        console.error(err);
        clearAuth();
        state.user = null;
        state.loginError = 'Anmeldung derzeit nicht möglich (keine Verbindung zum Anmeldeserver). Beim ersten Anmelden auf einem Gerät wird einmal Internet benötigt.';
        state.loginBusy = false;
        renderLogin();
      } finally {
        state.loginBusy = false;
      }
    });
    const userInput = document.getElementById('login-user');
    const passInput = document.getElementById('login-pass');
    if (state.loginUser) passInput.focus(); else userInput.focus();
  }

  function showLogin() {
    document.body.classList.add('locked');
    document.getElementById('view').innerHTML = '';
    const box = document.getElementById('user-box');
    if (box) box.innerHTML = '';
    renderLogin();
  }

  async function enterApp(user) {
    state.user = user;
    state.currentView = HASH_VIEW[location.hash] || 'dashboard';
    db.configure(user);
    await ST.loadState();
    try {
      await ST.ensureSeed();
    } catch (err) {
      console.error(err);
      setTimeout(() => ST.toast('Mitgelieferte Aufgaben konnten nicht geladen werden: ' + (err && err.message ? err.message : err), true), 300);
    }
    document.getElementById('login-screen').hidden = true;
    document.getElementById('login-screen').innerHTML = '';
    document.body.classList.remove('locked');
    renderUserBox();
    window.removeEventListener('hashchange', hashHandler);
    window.addEventListener('hashchange', hashHandler);
    onHashChange(true);
  }

  function hashHandler() { onHashChange(false); }

  async function logout() {
    clearAuth();
    state.user = null;
    state.loginBusy = false;
    state.loginError = null;
    state.questions = [];
    state.questionById = new Map();
    state.images = new Map();
    for (const url of state.imageUrls.values()) { try { URL.revokeObjectURL(url); } catch (_) { /* egal */ } }
    state.imageUrls = new Map();
    state.progress = new Map();
    state.notes = new Map();
    state.bookmarks = new Map();
    state.history = [];
    state.session = null;
    state.studySummary = null;
    state.lastResult = null;
    state.currentView = 'dashboard';
    state.importFiles = { questions: null, solutions: null };
    state.importBusy = false;
    state.importError = null;
    state.importProgress = null;
    state.backupState = null;
    db.configure(null);
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
    document.body.style.overflow = '';
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) { /* egal */ }
    showLogin();
  }

  /* ---------- Globale Klick-Aktionen ---------- */
  document.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    const fn = ST.actions[action];
    if (!fn) return;
    try {
      await fn(target, e);
    } catch (err) {
      console.error(err);
      ST.toast('Fehler: ' + (err && err.message ? err.message : err), true);
    }
  });

  ST.actions.logout = async () => { await logout(); };
  ST.actions['resume-session'] = () => ST.resumeSession();
  ST.actions['retry-seed'] = async () => {
    try {
      await ST.ensureSeed();
      ST.render();
    } catch (err) {
      ST.toast('Laden fehlgeschlagen: ' + (err && err.message ? err.message : err), true);
    }
  };

  ST.pdfOptions = function pdfOptions() {
    const base = document.baseURI;
    return {
      cMapUrl: new URL('vendor/pdfjs/cmaps/', base).href,
      cMapPacked: true,
      standardFontDataUrl: new URL('vendor/pdfjs/standard_fonts/', base).href,
    };
  };

  ST.boot = async function boot() {
    if (pdfjsLib) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.js', document.baseURI).href;
    }
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* Offline-Cache optional */ });
    }
    const auth = readAuth();
    if (auth) {
      try {
        await enterApp(auth.user);
        return;
      } catch (err) {
        console.error(err);
        clearAuth();
      }
    }
    showLogin();
  };

  ST.viewRenderers.dashboard = renderDashboard;
})();
