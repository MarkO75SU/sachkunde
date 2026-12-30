/* Sachkunde-Trainer – PDF-Parser (läuft vollständig im Browser mit gebündeltem pdf.js) */
(function (global) {
  'use strict';

  const EXPECTED_IMAGE_NRS = [6, 16, 26, 46, 56, 65, 75];
  const EXPECTED_CATEGORY_COUNTS = { 1: 7, default: 10 };

  function cleanText(s) {
    return (s || '').replace(/\s+/g, ' ').trim();
  }

  /* ---------- Zeilen aus pdf.js-Textitems rekonstruieren ---------- */
  async function extractPageLines(page) {
    const tc = await page.getTextContent();
    const items = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const t = it.transform;
      const h = Math.abs(it.height || t[3] || 0);
      if (h < 6) continue; // Rand-/Seitenzahl-Artefakte
      items.push({ x: t[4], y: t[5], w: it.width || 0, h, str: it.str });
    }
    // Zeilen über Baseline gruppieren (y in PDF-Koordinaten: oben = groß)
    items.sort((a, b) => (Math.abs(b.y - a.y) > 2.2 ? b.y - a.y : a.x - b.x));
    const clusters = [];
    for (const it of items) {
      let line = clusters.find((c) => Math.abs(c.y - it.y) <= 2.2);
      if (!line) {
        line = { y: it.y, items: [] };
        clusters.push(line);
      }
      line.items.push(it);
    }
    clusters.sort((a, b) => b.y - a.y);
    return clusters.map((c) => {
      c.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prevEnd = null;
      let firstX = c.items[0].x;
      let maxH = 0;
      for (const it of c.items) {
        if (prevEnd !== null) {
          const gap = it.x - prevEnd;
          // Wortabstand im PDF ist deutlich > 0; bei sehr kleinem/negativem Abstand kleben
          if (gap > Math.max(0.9, 0.14 * it.h)) text += ' ';
        }
        text += it.str;
        prevEnd = it.x + it.w;
        maxH = Math.max(maxH, it.h);
      }
      return { x: firstX, y: c.y, height: maxH, text: cleanText(text), pageHeight: page.view[3] };
    }).filter((l) => l.text);
  }

  async function extractLines(doc, onProgress, label) {
    const lines = [];
    for (let p = 1; p <= doc.numPages; p++) {
      if (onProgress) onProgress({ phase: label, page: p, pages: doc.numPages });
      const page = await doc.getPage(p);
      const pageLines = await extractPageLines(page);
      for (const l of pageLines) lines.push({ ...l, page: p });
      page.cleanup();
    }
    return lines;
  }

  function joinWrapped(a, b) {
    if (!a) return b;
    if (!b) return a;
    return a + ' ' + b;
  }

  /* ---------- Fragen-PDF ---------- */
  function parseQuestionLines(lines) {
    const questions = [];
    const categories = [];
    const globalWarnings = [];
    let currentCat = null;
    let currentQ = null;
    let currentOpt = null;
    let phase = null;

    function touchQuestion(line) {
      if (!currentQ) return;
      currentQ._bottom = line.pageHeight - line.y + 4;
      currentQ._lastPage = line.page;
    }

    function finalizeQuestion() {
      currentQ = null;
      currentOpt = null;
      phase = null;
    }

    for (const line of lines) {
      // Kategorie-Überschrift: Calibri-Bold 12pt, links bei x~71
      const catMatch = /^(\d{1,2})\s+(\D.*)$/.exec(line.text);
      if (line.height >= 11.5 && line.x < 82 && catMatch) {
        finalizeQuestion(line);
        currentCat = { nr: parseInt(catMatch[1], 10), name: cleanText(catMatch[2]) };
        if (!categories.some((c) => c.nr === currentCat.nr)) categories.push(currentCat);
        continue;
      }

      if (!currentCat) continue;

      // Antwortoption: A. ... (10pt, x~136)
      const optMatch = /^([A-D])\.\s*(.*)$/.exec(line.text);
      if (optMatch && line.height <= 10.7 && line.x > 120 && line.x < 150 && currentQ) {
        const opt = { key: optMatch[1], text: cleanText(optMatch[2]) };
        currentQ.options.push(opt);
        currentOpt = opt;
        phase = 'option';
        touchQuestion(line);
        continue;
      }

      // Neufrage: Nummer am linken Fragenrand (x~97), Schrift 11pt
      let qMatch = null;
      let glued = false;
      if (line.height >= 10.5 && line.x <= 106) {
        qMatch = /^(\d{1,3})\s+(.*)$/.exec(line.text);
        if (!qMatch) {
          const g = /^(\d{1,3})([A-Za-zÄÖÜäöüß].*)$/.exec(line.text);
          if (g) {
            qMatch = [g[0], g[1], g[2]];
            glued = true;
          }
        }
        // Nummer kann allein auf einer Zeile stehen
        if (!qMatch) {
          const n = /^(\d{1,3})\s*$/.exec(line.text);
          if (n) qMatch = [n[0], n[1], ''];
        }
      }
      if (qMatch && line.x <= 106) {
        finalizeQuestion(line);
        const nr = parseInt(qMatch[1], 10);
        const warnings = [];
        if (glued) warnings.push('Fehlendes Leerzeichen nach der Fragennummer ergänzt („' + line.text.slice(0, 18) + '…“).');
        currentQ = {
          nr,
          categoryNr: currentCat.nr,
          categoryName: currentCat.name,
          text: cleanText(qMatch[2]),
          options: [],
          warnings,
          _startPage: line.page,
          _top: line.pageHeight - line.y - line.height,
          _bottom: line.pageHeight - line.y + 4,
          _lastPage: line.page,
        };
        questions.push(currentQ);
        currentOpt = null;
        phase = 'question';
        continue;
      }

      // Fortsetzungszeile der Frage (eingerückt x~111, 11pt) oder Option (x~154, 10pt)
      if (currentQ) {
        if (line.height >= 10.5 && phase === 'question' && line.x < 130) {
          currentQ.text = joinWrapped(currentQ.text, line.text);
          touchQuestion(line);
        } else if (currentOpt && line.height <= 10.7 && line.x > 120) {
          currentOpt.text = joinWrapped(currentOpt.text, line.text);
          touchQuestion(line);
        } else if (phase === 'question' && line.x < 130) {
          currentQ.text = joinWrapped(currentQ.text, line.text);
          touchQuestion(line);
        }
      }
    }
    finalizeQuestion();

    // Pflichtoptionen A–D prüfen (Anzahl darf variieren, z. B. Frage 118 nur A/B)
    for (const q of questions) {
      if (q.options.length < 2) q.warnings.push('Weniger als 2 Antwortoptionen erkannt.');
      const keys = q.options.map((o) => o.key).join('');
      if (keys !== keys.replace(/(.)\1+/g, '$1') || /[^A-D]/.test(keys)) {
        q.warnings.push('Antwortoptionen ungewöhnlich (Schlüssel: ' + keys + ').');
      }
      if (!q.text) q.warnings.push('Frage hat keinen erkannten Fragetext.');
    }
    if (!questions.length) globalWarnings.push('Keine Fragen im PDF erkannt. Ist es die Datei „Sachkundefragen“?');
    return { questions, categories, globalWarnings };
  }

  /* ---------- Lösungs-PDF ---------- */
  function parseSolutionLines(lines) {
    const solutions = {};
    const categories = [];
    const globalWarnings = [];
    let currentCat = null;

    for (const line of lines) {
      if (/^Sachkundefragen\s+Lösungen/i.test(line.text)) continue;
      if (/^Frage\s+Nr\.?/i.test(line.text) || /^Lösung$/i.test(line.text)) continue;

      const catMatch = /^(\d{1,2})\s+(\D.*)$/.exec(line.text);
      if (line.height >= 11.3 && line.x < 80 && catMatch) {
        currentCat = { nr: parseInt(catMatch[1], 10), name: cleanText(catMatch[2]) };
        if (!categories.some((c) => c.nr === currentCat.nr)) categories.push(currentCat);
        continue;
      }

      const row = /^(\d{1,3})\s+(.+)$/.exec(line.text);
      if (!row) {
        // Kann eine Zeile sein, die nur aus Nummer besteht? Dann ist die Lösung verrutscht.
        if (/^\d{1,3}$/.test(line.text)) {
          globalWarnings.push('Lösungszeile ohne erkennbare Lösung: „' + line.text + '“ (Seite ' + line.page + ').');
        }
        continue;
      }
      const nr = parseInt(row[1], 10);
      const raw = cleanText(row[2]);
      // Trennzeichen bereinigen: "A, B. C" → A, B, C; nur Buchstaben A–D zählen
      const letters = [];
      for (const ch of raw.toUpperCase()) {
        if (/[A-D]/.test(ch) && !letters.includes(ch)) letters.push(ch);
      }
      letters.sort();
      const canonical = letters.join(', ');
      if (!letters.length) {
        globalWarnings.push('Lösung zu Frage ' + nr + ' nicht lesbar: „' + raw + '“ (Seite ' + line.page + ').');
        continue;
      }
      const warnings = [];
      if (raw.replace(/\s+/g, '') !== canonical.replace(/\s+/g, '') && raw.replace(/[,\s]/g, '') !== letters.join('')) {
        warnings.push('Lösung bei Frage ' + nr + ' war „' + raw + '“ und wurde als „' + canonical + '“ gelesen.');
      } else if (!/^[A-D](,\s*[A-D])*$/.test(raw)) {
        warnings.push('Lösung bei Frage ' + nr + ' war „' + raw + '“ und wurde als „' + canonical + '“ gelesen.');
      }
      if (solutions[nr]) {
        warnings.push('Doppelte Lösung für Frage ' + nr + ' – letzter Eintrag „' + raw + '“ überschreibt den vorherigen.');
        globalWarnings.push('Doppelte Lösungszeile für Frage ' + nr + ' im Lösungs-PDF.');
      }
      solutions[nr] = {
        keys: letters,
        raw,
        categoryNr: currentCat ? currentCat.nr : null,
        warnings,
      };
    }
    if (!Object.keys(solutions).length) {
      globalWarnings.push('Keine Lösungen im PDF erkannt. Ist es die Datei „Sachkundefragen Lösungen“?');
    }
    return { solutions, categories, globalWarnings };
  }

  /* ---------- Bilder aus dem Fragen-PDF erkennen ---------- */
  async function findImageRects(pdfjsLib, page) {
    const OPS = pdfjsLib.OPS;
    const ops = await page.getOperatorList();
    const rects = [];
    let ctm = [1, 0, 0, 1, 0, 0];
    const stack = [];
    const view = page.view; // [x0,y0,x1,y1] in PDF-Punkten
    const pageHeight = view[3];
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const a = ops.argsArray[i];
      if (fn === OPS.save) stack.push(ctm.slice());
      else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === OPS.transform) ctm = pdfjsLib.Util.transform(ctm, a);
      else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintInlineImageXObject ||
        fn === OPS.paintImageMaskXObject ||
        fn === OPS.paintJpegXObject ||
        fn === OPS.paintImageXObjectRepeat
      ) {
        const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [
          ctm[0] * x + ctm[2] * y + ctm[4],
          ctm[1] * x + ctm[3] * y + ctm[5],
        ]);
        const xs = pts.map((p) => p[0]);
        const ys = pts.map((p) => p[1]);
        const x = Math.min(...xs);
        const x2 = Math.max(...xs);
        const yTop = pageHeight - Math.max(...ys);
        const yBottom = pageHeight - Math.min(...ys);
        const w = x2 - x;
        const h = yBottom - yTop;
        if (w >= 30 && h >= 30) {
          rects.push({ x, y: yTop, w, h, x2, y2: yBottom });
        }
      }
    }
    return rects;
  }

  async function renderImageCrop(pdfjsLib, doc, pageNum, rect, scale) {
    const page = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const pad = 4;
    const sx = Math.max(0, Math.floor((rect.x - pad) * scale));
    const sy = Math.max(0, Math.floor((rect.y - pad) * scale));
    const sw = Math.min(canvas.width - sx, Math.ceil((rect.w + 2 * pad) * scale));
    const sh = Math.min(canvas.height - sy, Math.ceil((rect.h + 2 * pad) * scale));
    const crop = document.createElement('canvas');
    crop.width = sw;
    crop.height = sh;
    crop.getContext('2d').drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    const blob = await new Promise((resolve) => crop.toBlob(resolve, 'image/png'));
    page.cleanup();
    return blob;
  }

  /* ---------- Öffentliche API: PDFs einlesen ---------- */
  function mergeImages(imageMatches, questions) {
    const result = [];
    for (const { page, rect } of imageMatches) {
      const candidates = questions.filter((q) => q._startPage === page);
      if (!candidates.length) continue;
      const center = rect.y + rect.h / 2;
      let best = null;
      let bestScore = Infinity;
      for (const q of candidates) {
        const top = q._top;
        const bottom = q._bottom;
        const overlap = Math.max(0, Math.min(bottom, rect.y2) - Math.max(top, rect.y));
        const dist = center < top ? top - center : center > bottom ? center - bottom : 0;
        const score = overlap > 0 ? -overlap : dist;
        if (score < bestScore) {
          bestScore = score;
          best = q;
        }
      }
      if (best && bestScore < 120) result.push({ questionNr: best.nr, page, rect });
    }
    return result;
  }

  async function importQuestionPdf(pdfjsLib, data, onProgress, options) {
    const opts = options || {};
    const scale = opts.imageScale || 2;
    const doc = await pdfjsLib.getDocument({ ...(opts.pdfOptions || {}), data }).promise;
    const lines = await extractLines(doc, onProgress, 'Fragen-PDF');
    const parsed = parseQuestionLines(lines);
    const pageNums = [...new Set(parsed.questions.map((q) => q._startPage))];
    const imageRects = [];
    for (const p of pageNums) {
      const page = await doc.getPage(p);
      const rects = await findImageRects(pdfjsLib, page);
      for (const rect of rects) imageRects.push({ page: p, rect });
      page.cleanup();
    }
    const matches = mergeImages(imageRects, parsed.questions);
    const images = [];
    for (const m of matches) {
      if (onProgress) onProgress({ phase: 'Bilder ausschneiden', page: m.page, pages: doc.numPages });
      try {
        const blob = await renderImageCrop(pdfjsLib, doc, m.page, m.rect, scale);
        images.push({ questionNr: m.questionNr, blob, page: m.page });
      } catch (err) {
        parsed.globalWarnings.push('Bild zu Frage ' + m.questionNr + ' konnte nicht ausgeschnitten werden: ' + (err && err.message ? err.message : err));
      }
    }
    await doc.destroy();
    return { ...parsed, images };
  }

  async function importSolutionPdf(pdfjsLib, data, onProgress, options) {
    const opts = options || {};
    const doc = await pdfjsLib.getDocument({ ...(opts.pdfOptions || {}), data }).promise;
    const lines = await extractLines(doc, onProgress, 'Lösungs-PDF');
    const parsed = parseSolutionLines(lines);
    await doc.destroy();
    return parsed;
  }

  /* ---------- Zusammenführen + Prüfbericht ---------- */
  function mergeImport(qRes, sRes) {
    const questions = qRes.questions.map((q) => {
      const warnings = [...q.warnings];
      const sol = sRes.solutions[q.nr];
      let solution = [];
      if (sol) {
        solution = sol.keys.slice();
        warnings.push(...sol.warnings);
      } else {
        warnings.push('Keine Lösung im Lösungs-PDF gefunden.');
      }
      // Lösung passt zu den vorhandenen Optionen?
      if (solution.length) {
        const keys = q.options.map((o) => o.key);
        const invalid = solution.filter((k) => !keys.includes(k));
        if (invalid.length) {
          warnings.push('Lösung enthält Option(en) ' + invalid.join(', ') + ', die bei der Frage nicht vorkommen.');
        }
      }
      const image = qRes.images.find((im) => im.questionNr === q.nr) || null;
      return {
        id: String(q.nr),
        nr: q.nr,
        categoryNr: q.categoryNr,
        categoryName: q.categoryName,
        text: q.text,
        options: q.options.map((o) => ({ key: o.key, text: o.text })),
        solution,
        warnings,
        hasImage: !!image,
      };
    });

    // Doppelte Fragennummern markieren
    const counts = {};
    for (const q of questions) counts[q.nr] = (counts[q.nr] || 0) + 1;
    for (const q of questions) {
      if (counts[q.nr] > 1) q.warnings.push('Fragennummer ' + q.nr + ' kommt mehrfach vor – bitte manuell korrigieren.');
    }
    // Lösungen ohne Frage
    const qNrs = new Set(questions.map((q) => q.nr));
    const orphanSolutions = Object.keys(sRes.solutions).map(Number).filter((nr) => !qNrs.has(nr)).sort((a, b) => a - b);

    const categories = [...qRes.categories];
    const globalWarnings = [...qRes.globalWarnings, ...sRes.globalWarnings];
    for (const nr of EXPECTED_IMAGE_NRS) {
      if (!qRes.images.some((im) => im.questionNr === nr)) {
        globalWarnings.push('Bild zu Frage ' + nr + ' fehlt (Bildfrage).');
      }
    }
    const missingSolutions = questions.filter((q) => !q.solution.length).map((q) => q.nr).sort((a, b) => a - b);
    const missingImages = EXPECTED_IMAGE_NRS.filter((nr) => !qRes.images.some((im) => im.questionNr === nr));

    const perCategory = categories.map((c) => {
      const qs = questions.filter((q) => q.categoryNr === c.nr);
      const expected = EXPECTED_CATEGORY_COUNTS[c.nr] || EXPECTED_CATEGORY_COUNTS.default;
      return {
        nr: c.nr,
        name: c.name,
        count: qs.length,
        expected,
        solutions: qs.filter((q) => q.solution.length).length,
        images: qs.filter((q) => q.hasImage).length,
      };
    });

    const report = {
      totalQuestions: questions.length,
      totalSolutions: questions.filter((q) => q.solution.length).length,
      totalImages: qRes.images.length,
      perCategory,
      missingSolutions,
      missingImages,
      orphanSolutions,
      globalWarnings,
    };

    return {
      questions,
      images: qRes.images,
      report,
    };
  }

  const api = {
    EXPECTED_IMAGE_NRS,
    importQuestionPdf,
    importSolutionPdf,
    mergeImport,
    parseQuestionLines,
    parseSolutionLines,
    _extractLines: extractLines,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SachkundeParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
