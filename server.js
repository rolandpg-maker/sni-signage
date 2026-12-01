// SNI Signage server.
// - /admin   the phone-friendly control panel (login required)
// - /player  the full-screen page the TV shows (no login, it runs on the box itself)
// - /media   uploaded images and videos
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const store = require('./lib/store');
const auth = require('./lib/auth');

const PORT = Number(process.env.PORT) || 8080;
const MEDIA_DIR = process.env.SIGNAGE_MEDIA_DIR || path.join(__dirname, 'media');
const PUBLIC_DIR = path.join(__dirname, 'public');
fs.mkdirSync(MEDIA_DIR, { recursive: true });

// File types the player can show reliably.
const ALLOWED = {
  'image/jpeg': ['image', '.jpg'],
  'image/png': ['image', '.png'],
  'image/gif': ['image', '.gif'],
  'image/webp': ['image', '.webp'],
  'video/mp4': ['video', '.mp4'],
  'video/webm': ['video', '.webm'],
};

const upload = multer({
  storage: multer.diskStorage({
    destination: MEDIA_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + ALLOWED[file.mimetype][1]),
  }),
  limits: { fileSize: 1024 * 1024 * 1024 }, // 1 GB per file
  fileFilter: (req, file, cb) => {
    if (ALLOWED[file.mimetype]) return cb(null, true);
    const hint = file.mimetype === 'video/quicktime'
      ? ' (.mov files: please export as MP4 first)' : '';
    cb(new UserError(`"${file.originalname}" is not a supported type${hint}. Use JPG, PNG, GIF, WebP, MP4 or WebM.`));
  },
});

class UserError extends Error {}

const app = express();
app.disable('x-powered-by');
app.use(express.json());

// What the player is showing right now, reported by the player itself.
let nowPlaying = null;

// ---------- Login ----------
const loginAttempts = new Map(); // ip -> { count, until }
app.get('/login', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'login.html')));
app.post('/api/login', (req, res) => {
  const ip = req.ip;
  const rec = loginAttempts.get(ip) || { count: 0, until: 0 };
  if (rec.until > Date.now()) return res.status(429).json({ error: 'Too many attempts. Try again in a minute.' });
  if (!store.db().auth.passwordHash) {
    return res.status(503).json({ error: 'No password set yet. On the screen box run: npm run set-password' });
  }
  if (!auth.checkPassword(req.body.password)) {
    rec.count += 1;
    if (rec.count >= 5) { rec.count = 0; rec.until = Date.now() + 60_000; }
    loginAttempts.set(ip, rec);
    return res.status(401).json({ error: 'Wrong password' });
  }
  loginAttempts.delete(ip);
  auth.setCookie(res);
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => { auth.clearCookie(res); res.json({ ok: true }); });

// ---------- Public: player and media ----------
app.use('/player', express.static(path.join(PUBLIC_DIR, 'player')));
app.use('/media', express.static(MEDIA_DIR, { maxAge: '7d' }));
app.use('/shared', express.static(path.join(PUBLIC_DIR, 'shared')));

app.get('/api/player', (req, res) => {
  const db = store.db();
  res.json({
    version: db.version,
    items: db.items.filter(i => i.enabled).map(i => ({
      id: i.id, type: i.type, url: '/media/' + i.file, duration: i.duration,
    })),
  });
});

app.post('/api/player/status', (req, res) => {
  nowPlaying = { itemId: req.body.itemId || null, at: Date.now() };
  res.json({ ok: true });
});

// ---------- Admin (login required from here on) ----------
app.get('/', (req, res) => res.redirect('/admin/'));
app.use('/admin', auth.requireLogin, express.static(path.join(PUBLIC_DIR, 'admin')));
app.use('/api', auth.requireLogin);

app.get('/api/items', (req, res) => {
  const db = store.db();
  const playerOnline = nowPlaying && Date.now() - nowPlaying.at < 60_000;
  res.json({
    items: db.items,
    settings: db.settings,
    nowPlaying: playerOnline ? nowPlaying.itemId : null,
    playerOnline: Boolean(playerOnline),
  });
});

app.post('/api/items', upload.array('files', 20), (req, res) => {
  const db = store.db();
  const added = (req.files || []).map(f => {
    const [type] = ALLOWED[f.mimetype];
    const item = {
      id: path.parse(f.filename).name,
      name: path.parse(f.originalname).name.slice(0, 80),
      type,
      file: f.filename,
      duration: type === 'image' ? db.settings.defaultImageSeconds : null, // videos play to the end
      enabled: true,
      addedAt: new Date().toISOString(),
    };
    db.items.push(item);
    return item;
  });
  store.touch();
  res.json({ added });
});

app.patch('/api/items/:id', (req, res) => {
  const item = store.db().items.find(i => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });
  const { name, duration, enabled } = req.body;
  if (typeof name === 'string' && name.trim()) item.name = name.trim().slice(0, 80);
  if (item.type === 'image' && Number.isFinite(duration)) item.duration = Math.min(Math.max(Math.round(duration), 2), 600);
  if (typeof enabled === 'boolean') item.enabled = enabled;
  store.touch();
  res.json({ item });
});

app.delete('/api/items/:id', (req, res) => {
  const db = store.db();
  const idx = db.items.findIndex(i => i.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  const [item] = db.items.splice(idx, 1);
  fs.rm(path.join(MEDIA_DIR, item.file), { force: true }, () => {});
  store.touch();
  res.json({ ok: true });
});

app.put('/api/order', (req, res) => {
  const db = store.db();
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  const rank = new Map(ids.map((id, n) => [id, n]));
  db.items.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
  store.touch();
  res.json({ ok: true });
});

// ---------- Errors ----------
app.use((err, req, res, next) => {
  if (err instanceof UserError || err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the screen box' });
});

app.listen(PORT, () => {
  console.log(`SNI Signage running: admin http://localhost:${PORT}/admin  player http://localhost:${PORT}/player`);
  if (!store.db().auth.passwordHash) console.log('No admin password yet. Run: npm run set-password');
});
