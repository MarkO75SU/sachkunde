/* Sicherung erstellen, prüfen und wiederherstellen. */
(function (global) {
  'use strict';

  const FORMAT = 'sachkunde-backup';
  const VERSION = 1;
  const STORES = ['questions', 'images', 'progress', 'notes', 'bookmarks', 'settings', 'history', 'session'];

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(fr.error || new Error('Bild konnte nicht gelesen werden.'));
      fr.readAsDataURL(blob);
    });
  }

  function dataUrlToBlob(dataUrl) {
    const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl || '');
    if (!m) throw new Error('Ungültige Bilddaten in der Sicherung.');
    const bin = atob(m[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] });
  }

  function localDateStamp(d) {
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  async function createBackup(dbData) {
    const data = {};
    for (const s of STORES) data[s] = Array.isArray(dbData[s]) ? dbData[s] : [];
    const images = [];
    for (const img of data.images) {
      if (!img || !img.questionId || !img.blob) continue;
      images.push({
        questionId: String(img.questionId),
        type: img.blob.type || 'image/png',
        dataUrl: await blobToDataUrl(img.blob),
      });
    }
    return {
      format: FORMAT,
      version: VERSION,
      app: 'Sachkunde-Trainer',
      exportedAt: new Date().toISOString(),
      data: {
        questions: data.questions,
        images,
        progress: data.progress,
        notes: data.notes,
        bookmarks: data.bookmarks,
        settings: data.settings,
        history: data.history,
        session: data.session,
      },
    };
  }

  function backupFilename(date, user) {
    return 'sachkunde-sicherung-' + (user ? user + '-' : '') + localDateStamp(date || new Date()) + '.json';
  }

  function isObj(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  /* Prüft die Sicherung vollständig, bevor irgendetwas geschrieben wird. */
  function validateBackup(obj) {
    const errors = [];
    const fail = (msg) => errors.push(msg);
    if (!isObj(obj)) return { ok: false, errors: ['Die Datei enthält kein gültiges JSON-Objekt.'] };
    if (obj.format !== FORMAT) fail('Unbekanntes Sicherungsformat (erwartet „' + FORMAT + '“).');
    if (!Number.isInteger(obj.version)) fail('Versionsnummer fehlt oder ist ungültig.');
    else if (obj.version > VERSION) fail('Die Sicherung stammt aus einer neueren App-Version (Version ' + obj.version + ', unterstützt wird ' + VERSION + ').');
    else if (obj.version < 1) fail('Ungültige Versionsnummer.');
    const d = obj.data;
    if (!isObj(d)) {
      fail('Der Datenbereich fehlt.');
      return { ok: false, errors };
    }
    for (const key of ['questions', 'images', 'progress', 'notes', 'bookmarks', 'settings', 'history', 'session']) {
      if (!Array.isArray(d[key])) fail('Datenbereich „' + key + '“ fehlt oder ist keine Liste.');
    }
    if (errors.length) return { ok: false, errors };

    const qIds = new Set();
    const nrs = new Set();
    const questions = [];
    d.questions.forEach((q, i) => {
      const where = 'Frage #' + (i + 1);
      if (!isObj(q)) return fail(where + ': ungültiger Eintrag.');
      if (typeof q.id !== 'string' || !q.id) return fail(where + ': ID fehlt.');
      if (!Number.isInteger(q.nr) || q.nr < 1) return fail(where + ': Fragennummer ungültig.');
      if (!Number.isInteger(q.categoryNr) || q.categoryNr < 1) return fail(where + ': Kategorie ungültig.');
      if (typeof q.categoryName !== 'string' || !q.categoryName.trim()) return fail(where + ': Kategoriename fehlt.');
      if (typeof q.text !== 'string' || !q.text.trim()) return fail(where + ': Fragetext fehlt.');
      if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6) return fail(where + ': Antwortoptionen ungültig.');
      const keys = [];
      if (Array.isArray(q.options)) {
        q.options.forEach((o, j) => {
          if (!isObj(o) || typeof o.key !== 'string' || !/^[A-F]$/.test(o.key) || typeof o.text !== 'string' || !o.text.trim()) {
            fail(where + ': Option ' + (j + 1) + ' ungültig.');
          } else keys.push(o.key);
        });
      }
      if (new Set(keys).size !== keys.length) fail(where + ': doppelte Optionsbuchstaben.');
      if (!Array.isArray(q.solution) || q.solution.length < 1) fail(where + ': Lösung fehlt.');
      else if (q.solution.some((k) => !keys.includes(k))) fail(where + ': Lösung verweist auf unbekannte Option.');
      if (qIds.has(q.id)) fail(where + ': doppelte ID „' + q.id + '“.'); else qIds.add(q.id);
      if (nrs.has(q.nr)) fail(where + ': doppelte Fragennummer ' + q.nr + '.'); else nrs.add(q.nr);
      const warnings = Array.isArray(q.warnings) ? q.warnings.filter((w) => typeof w === 'string') : [];
      questions.push({
        id: q.id,
        nr: q.nr,
        categoryNr: q.categoryNr,
        categoryName: q.categoryName.trim(),
        text: q.text,
        options: Array.isArray(q.options) ? q.options.filter(isObj).map((o) => ({ key: String(o.key), text: String(o.text) })) : [],
        solution: Array.isArray(q.solution) ? q.solution.slice() : [],
        warnings,
        hasImage: q.hasImage === true,
        importedAt: typeof q.importedAt === 'string' ? q.importedAt : null,
        updatedAt: typeof q.updatedAt === 'string' ? q.updatedAt : null,
      });
    });
    if (errors.length) return { ok: false, errors };

    const images = [];
    d.images.forEach((im, i) => {
      if (!isObj(im) || typeof im.questionId !== 'string' || typeof im.dataUrl !== 'string') {
        return fail('Bild #' + (i + 1) + ': ungültiger Eintrag.');
      }
      if (!qIds.has(im.questionId)) return fail('Bild #' + (i + 1) + ': verweist auf unbekannte Frage.');
      try {
        const blob = dataUrlToBlob(im.dataUrl);
        images.push({ questionId: im.questionId, blob, updatedAt: new Date().toISOString() });
      } catch (e) {
        fail('Bild #' + (i + 1) + ': ' + e.message);
      }
    });
    if (errors.length) return { ok: false, errors };

    const progress = [];
    d.progress.forEach((p, i) => {
      if (!isObj(p) || typeof p.questionId !== 'string' || !qIds.has(p.questionId)) return fail('Fortschritt #' + (i + 1) + ': ungültiger Eintrag.');
      const num = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
      const attempts = num(p.attempts), correct = num(p.correct), wrong = num(p.wrong), streak = num(p.streak);
      if (attempts === null || correct === null || wrong === null || streak === null) return fail('Fortschritt #' + (i + 1) + ': Zahlenwerte ungültig.');
      progress.push({
        questionId: p.questionId,
        attempts,
        correct,
        wrong,
        streak,
        lastResult: p.lastResult === 'correct' || p.lastResult === 'wrong' ? p.lastResult : null,
        lastAnsweredAt: typeof p.lastAnsweredAt === 'string' ? p.lastAnsweredAt : null,
      });
    });
    if (errors.length) return { ok: false, errors };

    const notes = [];
    d.notes.forEach((n, i) => {
      if (!isObj(n) || typeof n.questionId !== 'string' || !qIds.has(n.questionId) || typeof n.text !== 'string') return fail('Notiz #' + (i + 1) + ': ungültiger Eintrag.');
      notes.push({ questionId: n.questionId, text: n.text, updatedAt: typeof n.updatedAt === 'string' ? n.updatedAt : null });
    });
    if (errors.length) return { ok: false, errors };

    const bookmarks = [];
    d.bookmarks.forEach((b, i) => {
      if (!isObj(b) || typeof b.questionId !== 'string' || !qIds.has(b.questionId)) return fail('Merkliste #' + (i + 1) + ': ungültiger Eintrag.');
      bookmarks.push({ questionId: b.questionId, createdAt: typeof b.createdAt === 'string' ? b.createdAt : new Date().toISOString() });
    });
    if (errors.length) return { ok: false, errors };

    const settings = [];
    d.settings.forEach((s, i) => {
      if (!isObj(s) || typeof s.key !== 'string' || !('value' in s)) return fail('Einstellung #' + (i + 1) + ': ungültiger Eintrag.');
      if (s.key === 'target') {
        if (typeof s.value !== 'number' || !Number.isFinite(s.value) || s.value < 0 || s.value > 100) return fail('Lernziel in den Einstellungen ist ungültig.');
      }
      settings.push({ key: s.key, value: s.value });
    });
    if (errors.length) return { ok: false, errors };

    const history = [];
    d.history.forEach((h, i) => {
      if (!isObj(h) || typeof h.date !== 'string' || !Number.isFinite(h.total) || !Number.isFinite(h.correct) || h.total < 0 || h.correct < 0 || h.correct > h.total) {
        return fail('Verlauf #' + (i + 1) + ': ungültiger Eintrag.');
      }
      const rec = { date: h.date, mode: typeof h.mode === 'string' ? h.mode : 'simulation', total: h.total, correct: h.correct, target: Number.isFinite(h.target) ? h.target : 80 };
      if (Number.isInteger(h.id)) rec.id = h.id;
      if (isObj(h.categories)) rec.categories = h.categories;
      if (Number.isFinite(h.percent)) rec.percent = h.percent;
      if (Array.isArray(h.questionIds)) rec.questionIds = h.questionIds.map(String);
      if (Array.isArray(h.details)) {
        rec.details = h.details
          .filter((d2) => isObj(d2) && d2.questionId != null)
          .map((d2) => ({ questionId: String(d2.questionId), selected: Array.isArray(d2.selected) ? d2.selected.map(String) : [], correct: d2.correct === true }));
      }
      history.push(rec);
    });
    if (errors.length) return { ok: false, errors };

    const session = [];
    for (const s of d.session) {
      if (!isObj(s) || s.id !== 'current' || typeof s.mode !== 'string' || !Array.isArray(s.questionIds) || !Number.isInteger(s.index)) {
        return { ok: false, errors: ['Laufende Sitzung in der Sicherung ist ungültig.'] };
      }
      if (s.questionIds.some((id) => !qIds.has(String(id)))) return { ok: false, errors: ['Laufende Sitzung verweist auf unbekannte Fragen.'] };
      session.push(s);
    }

    return {
      ok: true,
      errors: [],
      payload: { questions, images, progress, notes, bookmarks, settings, history, session },
      summary: {
        questions: questions.length,
        images: images.length,
        progress: progress.length,
        notes: notes.length,
        bookmarks: bookmarks.length,
        history: history.length,
        exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : null,
      },
    };
  }

  global.SachkundeBackup = { VERSION, FORMAT, createBackup, backupFilename, validateBackup, blobToDataUrl, dataUrlToBlob };
})(typeof window !== 'undefined' ? window : globalThis);
