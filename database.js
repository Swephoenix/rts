const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');

const db = new Database(path.join(__dirname, 'rts.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    color TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS buildings (
    id TEXT PRIMARY KEY,
    x REAL NOT NULL,
    y REAL NOT NULL,
    type TEXT NOT NULL,
    owner_id INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (owner_id) REFERENCES users(id)
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS stockpiles (
    id TEXT PRIMARY KEY,
    x REAL NOT NULL,
    y REAL NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )
`);

const insertBuilding = db.prepare('INSERT OR REPLACE INTO buildings (id, x, y, type, owner_id) VALUES (?, ?, ?, ?, ?)');
const deleteBuilding = db.prepare('DELETE FROM buildings WHERE id = ?');
const getAllBuildings = db.prepare('SELECT * FROM buildings');
const clearBuildings = db.prepare('DELETE FROM buildings');

const insertStockpile = db.prepare('INSERT OR REPLACE INTO stockpiles (id, x, y) VALUES (?, ?, ?)');
const deleteStockpile = db.prepare('DELETE FROM stockpiles WHERE id = ?');
const getAllStockpiles = db.prepare('SELECT * FROM stockpiles');
const clearStockpiles = db.prepare('DELETE FROM stockpiles');

const findByUsername = db.prepare('SELECT * FROM users WHERE username = ?');
const insertUser = db.prepare('INSERT INTO users (username, password_hash, color) VALUES (?, ?, ?)');

module.exports = {
  findUser(username) {
    return findByUsername.get(username);
  },

  createUser(username, password) {
    const hash = bcrypt.hashSync(password, 10);
    const colors = ['#ff3333', '#33aaff', '#33ff66', '#ffaa33', '#ff33ff', '#33ffee'];
    const count = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
    const color = colors[count % colors.length];
    insertUser.run(username, hash, color);
    return findByUsername.get(username);
  },

  verifyPassword(user, password) {
    return bcrypt.compareSync(password, user.password_hash);
  },

  getAllBuildings() {
    return getAllBuildings.all();
  },

  addBuilding(id, x, y, type, ownerId) {
    insertBuilding.run(id, x, y, type, ownerId);
  },

  removeBuilding(id) {
    deleteBuilding.run(id);
  },

  getAllStockpiles() {
    return getAllStockpiles.all();
  },

  addStockpile(id, x, y) {
    insertStockpile.run(id, x, y);
  },

  removeStockpile(id) {
    deleteStockpile.run(id);
  },

  resetWorld() {
    clearBuildings.run();
    clearStockpiles.run();
  },

  close() {
    db.close();
  }
};
