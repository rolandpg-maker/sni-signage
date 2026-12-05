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
    const hint = file.mimetype === 'video/quicktime' ? ' (.mov files: please export as MP4 first)'
      : /heic|heif/.test(file.mimetype) ? ' (iPhone photo: use the main "Add images or videos" button, which converts it)'
      : '';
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

// ---------- What should be on screen right now ----------
// Times and dates use the screen box's own clock (UK time).
const pad = n => String(n).padStart(2, '0');
const localDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMinutes = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

function withinHours(schedule, now) {
  if (!schedule.enabled) return true;
  if (!schedule.days.includes(now.getDay())) return false;
  const mins = now.getHours() * 60 + now.getMinutes();
  const start = toMinutes(schedule.start), end = toMinutes(schedule.end);
  return start <= end ? mins >= start && mins < end : mins >= start || mins < end; // allows overnight
}

function itemLive(item, today) {
  return item.enabled &&
    (!item.startDate || item.startDate <= today) &&
    (!item.endDate || item.endDate >= today);
}

function currentOverride() {
  const db = store.db();
  const ov = db.override;
  if (ov && ((ov.until && ov.until <= Date.now()) || !db.items.some(i => i.id === ov.itemId))) {
    db.override = null; // finished, or its item was deleted
    store.save();
  }
  return db.override;
}

function screenState(now = new Date()) {
  const db = store.db();
  const toPlayer = i => ({ id: i.id, type: i.type, url: '/media/' + i.file, duration: i.duration });
  const ov = currentOverride();
  if (ov) {
    return { mode: 'override', items: [toPlayer(db.items.find(i => i.id === ov.itemId))], until: ov.until };
  }
  if (!withinHours(db.settings.schedule, now)) return { mode: 'off', items: [] };
  const today = localDate(now);
  return { mode: 'playlist', items: db.items.filter(i => itemLive(i, today)).map(toPlayer), noContent: db.items.length === 0 };
}

app.get('/api/player', (req, res) => {
  const state = screenState();
  // A fingerprint lets the player spot any change, including ones caused by the clock.
  state.sig = crypto.createHash('sha1').update(JSON.stringify(state)).digest('hex');
  res.json(state);
});

app.post('/api/player/status', (req, res) => {
  nowPlaying = { itemId: req.body.itemId || null, mode: req.body.mode || null, at: Date.now() };
  res.json({ ok: true });
});

// ---------- Admin (login required from here on) ----------
app.get('/', (req, res) => res.redirect('/admin/'));
app.use('/admin', auth.requireLogin, express.static(path.join(PUBLIC_DIR, 'admin')));
app.use('/api', auth.requireLogin);

app.get('/api/items', (req, res) => {
  const db = store.db();
  const playerOnline = nowPlaying && Date.now() - nowPlaying.at < 60_000;
  const now = new Date();
  const today = localDate(now);
  const state = screenState(now);
  res.json({
    items: db.items,
    liveIds: db.items.filter(i => itemLive(i, today)).map(i => i.id),
    settings: db.settings,
    mode: state.mode,
    override: currentOverride(),
    today,
    nowPlaying: playerOnline ? nowPlaying.itemId : null,
    playerOnline: Boolean(playerOnline),
  });
});

app.put('/api/schedule', (req, res) => {
  const { enabled, days, start, end } = req.body;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (typeof enabled !== 'boolean' || !Array.isArray(days) || !time.test(start) || !time.test(end)) {
    return res.status(400).json({ error: 'Please check the days and times' });
  }
  if (start === end) return res.status(400).json({ error: 'Start and end times must be different' });
  store.db().settings.schedule = {
    enabled,
    days: [...new Set(days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort(),
    start, end,
  };
  store.touch();
  res.json({ schedule: store.db().settings.schedule });
});

app.post('/api/override', (req, res) => {
  const { itemId, minutes } = req.body;
  if (!store.db().items.some(i => i.id === itemId)) return res.status(404).json({ error: 'Not found' });
  const mins = Number(minutes);
  store.db().override = {
    itemId,
    until: Number.isFinite(mins) && mins > 0 ? Date.now() + Math.min(mins, 7 * 24 * 60) * 60_000 : null,
  };
  store.touch();
  res.json({ override: store.db().override });
});

app.delete('/api/override', (req, res) => {
  store.db().override = null;
  store.touch();
  res.json({ ok: true });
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

  // Dates are "YYYY-MM-DD", or empty to clear. Check them before changing anything.
  const dates = { startDate: item.startDate || null, endDate: item.endDate || null };
  for (const key of ['startDate', 'endDate']) {
    if (!(key in req.body)) continue;
    const v = req.body[key];
    if (v === '' || v === null) dates[key] = null;
    else if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) dates[key] = v;
    else return res.status(400).json({ error: 'Dates must look like 2026-12-25' });
  }
  if (dates.startDate && dates.endDate && dates.startDate > dates.endDate) {
    return res.status(400).json({ error: '"From" date is after the "Until" date' });
  }

  Object.assign(item, dates);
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
