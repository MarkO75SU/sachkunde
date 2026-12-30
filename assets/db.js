/* IndexedDB-Schicht – alle Daten bleiben lokal auf dem Gerät. */
(function (global) {
  'use strict';

  const DB_BASE = 'sachkunde-trainer';
  const DB_VERSION = 1;
  let currentUser = null;
  let currentDbName = null;
  const STORE_DEFS = [
    ['questions', { keyPath: 'id' }],
    ['images', { keyPath: 'questionId' }],
    ['progress', { keyPath: 'questionId' }],
    ['notes', { keyPath: 'questionId' }],
    ['bookmarks', { keyPath: 'questionId' }],
    ['settings', { keyPath: 'key' }],
    ['history', { keyPath: 'id', autoIncrement: true }],
    ['session', { keyPath: 'id' }],
  ];

  let dbPromise = null;

  /* Jeder Nutzer hat eine eigene lokale Datenbank (getrennte Fragen, Bilder, Fortschritte). */
  function configure(user) {
    currentUser = user || null;
    currentDbName = currentUser ? DB_BASE + '-' + currentUser : null;
    dbPromise = null;
  }

  function open() {
    if (!currentUser) return Promise.reject(new Error('Nicht angemeldet.'));
    if (dbPromise) return dbPromise;
    const dbName = currentDbName;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const [name, opts] of STORE_DEFS) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, opts);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB konnte nicht geöffnet werden.'));
      req.onblocked = () => reject(new Error('IndexedDB ist blockiert (anderer Tab geöffnet?).'));
    });
    return dbPromise;
  }

  function reqPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Transaktion fehlgeschlagen.'));
      tx.onabort = () => reject(tx.error || new Error('Transaktion abgebrochen.'));
    });
  }

  async function getAll(store) {
    const db = await open();
    const tx = db.transaction(store, 'readonly');
    return reqPromise(tx.objectStore(store).getAll());
  }

  async function get(store, key) {
    const db = await open();
    const tx = db.transaction(store, 'readonly');
    return reqPromise(tx.objectStore(store).get(key));
  }

  async function put(store, value) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    await txDone(tx);
    return value;
  }

  async function del(store, key) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    await txDone(tx);
  }

  async function getAllData() {
    const db = await open();
    const names = STORE_DEFS.map((s) => s[0]);
    const tx = db.transaction(names, 'readonly');
    const out = {};
    const reqs = names.map((n) => [n, tx.objectStore(n).getAll()]);
    for (const [n, r] of reqs) out[n] = await reqPromise(r);
    await txDone(tx);
    return out;
  }

  /* Alle Stores in einer Transaktion ersetzen; bei Fehler wird alles zurückgerollt. */
  async function replaceAllData(data) {
    const db = await open();
    const names = STORE_DEFS.map((s) => s[0]);
    const tx = db.transaction(names, 'readwrite');
    try {
      for (const n of names) {
        const os = tx.objectStore(n);
        os.clear();
        const rows = data[n] || [];
        for (const row of rows) os.put(row);
      }
      await txDone(tx);
    } catch (err) {
      try { tx.abort(); } catch (_) { /* bereits beendet */ }
      throw err;
    }
  }

  async function clearStores(names) {
    const db = await open();
    const tx = db.transaction(names, 'readwrite');
    for (const n of names) tx.objectStore(n).clear();
    await txDone(tx);
  }

  async function getSetting(key, fallback) {
    const row = await get('settings', key);
    return row ? row.value : fallback;
  }

  async function setSetting(key, value) {
    return put('settings', { key, value });
  }

  /* Nach PDF-Import: Fragen/Bilder ersetzen, laufende Sitzung verwerfen, verwaiste Verknüpfungen entfernen. */
  async function replaceContent(questions, images) {
    const db = await open();
    const validIds = new Set(questions.map((q) => q.id));
    const tx = db.transaction(['questions', 'images', 'progress', 'notes', 'bookmarks', 'session'], 'readwrite');
    try {
      tx.objectStore('questions').clear();
      tx.objectStore('images').clear();
      tx.objectStore('session').clear();
      for (const q of questions) tx.objectStore('questions').put(q);
      for (const im of images) tx.objectStore('images').put(im);
      for (const name of ['progress', 'notes', 'bookmarks']) {
        const os = tx.objectStore(name);
        const keys = await reqPromise(os.getAllKeys());
        for (const key of keys) {
          if (!validIds.has(String(key))) os.delete(key);
        }
      }
      await txDone(tx);
    } catch (err) {
      try { tx.abort(); } catch (_) { /* bereits beendet */ }
      throw err;
    }
  }

  /* Fortschritt zurücksetzen: Antworten, Fehlertraining, Verlauf, laufende Sitzung. Fragen/Notizen/Merkliste/Einstellungen bleiben. */
  async function resetProgress() {
    await clearStores(['progress', 'history', 'session']);
  }

  /* Alles löschen (auch importierte Fragen und Bilder). */
  async function resetAll() {
    await clearStores(STORE_DEFS.map((s) => s[0]));
  }

  global.SachkundeDB = {
    configure,
    getDbName: () => currentDbName,
    open,
    getAll,
    get,
    put,
    del,
    getAllData,
    replaceAllData,
    replaceContent,
    clearStores,
    getSetting,
    setSetting,
    resetProgress,
    resetAll,
    STORE_NAMES: STORE_DEFS.map((s) => s[0]),
  };
})(typeof window !== 'undefined' ? window : globalThis);
