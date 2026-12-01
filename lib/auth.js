// Password login with a signed cookie. One shared admin password for now;
// separate volunteer logins come in a later phase.
const crypto = require('crypto');
const store = require('./store');

const COOKIE = 'sni_session';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // stay logged in for 30 days

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function checkPassword(password) {
  const stored = store.db().auth.passwordHash;
  if (!stored || typeof password !== 'string') return false;
  const [salt, hash] = stored.split(':');
  const attempt = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(attempt, Buffer.from(hash, 'hex'));
}

function sign(value) {
  return crypto.createHmac('sha256', store.db().auth.secret).update(value).digest('hex');
}

function makeToken() {
  const expires = String(Date.now() + MAX_AGE_MS);
  return `${expires}.${sign(expires)}`;
}

function validToken(token) {
  if (!token) return false;
  const [expires, sig] = token.split('.');
  if (!expires || !sig || Number(expires) < Date.now()) return false;
  const expected = sign(expires);
  return sig.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

function readCookie(req) {
  const header = req.headers.cookie || '';
  const match = header.split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='));
  return match ? decodeURIComponent(match.slice(COOKIE.length + 1)) : null;
}

function setCookie(res) {
  res.setHeader('Set-Cookie',
    `${COOKIE}=${encodeURIComponent(makeToken())}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${MAX_AGE_MS / 1000}`);
}

function clearCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

function requireLogin(req, res, next) {
  if (validToken(readCookie(req))) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Please log in' });
  res.redirect('/login');
}

module.exports = { hashPassword, checkPassword, setCookie, clearCookie, requireLogin, isLoggedIn: req => validToken(readCookie(req)) };
