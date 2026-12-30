/* Anmeldung: prüft Zugangsdaten gegen Vercel-Umgebungsvariablen (Secrets).
 * Keine Zugangsdaten im Client-Code. Konfiguration in Vercel:
 *   user_name / user_password            (Pflicht)
 *   user_name2 / user_password2 ...      (optional, weitere Konten)
 *   AUTH_SECRET                          (optional, sonst wird user_password zum Signieren genutzt)
 */
'use strict';

const crypto = require('crypto');

const TOKEN_TTL_MS = 180 * 24 * 60 * 60 * 1000; // 180 Tage Offline-Zugang nach erfolgreicher Anmeldung
const MAX_BODY_BYTES = 8 * 1024;

function readUsers() {
  const users = [];
  const suffixes = ['', '2', '3', '4', '5', '_2', '_3', '_4', '_5'];
  for (const suffix of suffixes) {
    const rawName = process.env['user_name' + suffix];
    const rawPass = process.env['user_password' + suffix];
    if (!rawName || !rawPass) continue;
    const name = String(rawName).trim().toLowerCase();
    if (!name) continue;
    if (users.some((u) => u.name === name)) continue;
    users.push({ name, pass: String(rawPass) });
  }
  return users;
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a), 'utf8').digest();
  const hb = crypto.createHash('sha256').update(String(b), 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function signToken(user, exp, secret) {
  const payload = Buffer.from(user + '\n' + exp, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return payload + '.' + sig;
}

function readBody(req) {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') return Promise.resolve(JSON.parse(req.body || '{}'));
    if (Buffer.isBuffer(req.body)) return Promise.resolve(JSON.parse(req.body.toString('utf8') || '{}'));
    return Promise.resolve(req.body);
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) { reject(new Error('too_large')); req.destroy(); return; }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { reject(new Error('bad_json')); }
    });
    req.on('error', () => reject(new Error('read_error')));
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: 'Nur POST erlaubt.' }));
    return;
  }

  const users = readUsers();
  if (!users.length) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: 'Anmeldung ist auf dem Server nicht eingerichtet (user_name/user_password fehlen).' }));
    return;
  }

  let body;
  try {
    body = await readBody(req);
  } catch (_) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: 'Ungültige Anfrage.' }));
    return;
  }

  const user = String((body && body.user) || '').trim().toLowerCase();
  const pass = String((body && body.pass) || '');
  if (!user || !pass) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: 'Bitte Nutzername und Passwort eingeben.' }));
    return;
  }

  const match = users.find((u) => u.name === user && safeEqual(u.pass, pass));
  if (!match) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: 'Nutzername oder Passwort ist falsch.' }));
    return;
  }

  const exp = Date.now() + TOKEN_TTL_MS;
  const secret = process.env.AUTH_SECRET || match.pass;
  const token = signToken(match.name, exp, secret);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ ok: true, user: match.name, token, exp }));
};
