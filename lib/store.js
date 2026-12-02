// Tiny JSON-file store. Fine for one screen and a few hundred media items.
// Writes go to a temp file first, then get renamed, so a power cut mid-save
// can't leave a half-written file behind.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.SIGNAGE_DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

const empty = () => ({
  version: 1,          // bumps on every change so the player knows to refresh
  items: [],           // { id, name, type, file, duration, enabled, startDate, endDate, addedAt }
  settings: {
    defaultImageSeconds: 10,
    // Screen hours. Off by default so testing in the evening doesn't show a black screen.
    schedule: { enabled: false, days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' },
  },
  override: null,      // { itemId, until } "show this now"; until is a timestamp or null (until stopped)
  auth: { passwordHash: null, secret: crypto.randomBytes(32).toString('hex') },
});

let db;
try {
  const saved = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  const base = empty();
  // Merge settings too, so new settings get their defaults after an update.
  db = { ...base, ...saved, settings: { ...base.settings, ...saved.settings } };
} catch {
  db = empty();
  save();
}

function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

// Call after any change to content the player cares about.
function touch() {
  db.version += 1;
  save();
}

module.exports = { db: () => db, save, touch, DATA_DIR };
