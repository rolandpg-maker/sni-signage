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
  items: [],           // { id, name, type, file, duration, enabled, addedAt }
  settings: { defaultImageSeconds: 10 },
  auth: { passwordHash: null, secret: crypto.randomBytes(32).toString('hex') },
});

let db;
try {
  db = { ...empty(), ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) };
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
