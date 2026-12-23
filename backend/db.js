/**
 * backend/db.js — Sets up our SQLite database using Node's built-in `node:sqlite`.
 *
 * No extra npm packages or separate database server needed!
 * All data is stored in a single file: backend/data/loopmates.db
 */

const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const DATA_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "loopmates.db");

// Make sure backend/data/ exists before opening the database file.
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);

// Enable foreign keys so deleting a user also cleans up their skills/sessions.
db.exec("PRAGMA foreign_keys = ON;");
db.exec("PRAGMA journal_mode = WAL;");

/**
 * Our 6 relational tables:
 *   1. users             — student accounts & profile info
 *   2. sessions          — logged-in browser tokens (survive server restarts)
 *   3. skills            — each skill a student can 'teach' or wants to 'learn'
 *   4. swap_requests     — a proposed direct (2-way) or three-way (3-way) swap
 *   5. swap_participants — each student's role & response inside a swap
 *   6. swap_messages     — group chat messages inside a swap
 */
function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      major TEXT NOT NULL DEFAULT 'Undeclared',
      year TEXT NOT NULL DEFAULT 'Sophomore',
      campus TEXT NOT NULL DEFAULT 'Main Campus',
      bio TEXT NOT NULL DEFAULT '',
      availability TEXT NOT NULL DEFAULT 'Weekday evenings',
      avatar_color TEXT NOT NULL DEFAULT '#3157D5',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS skills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Other',
      type TEXT NOT NULL CHECK (type IN ('teach', 'learn')),
      level TEXT NOT NULL DEFAULT 'Intermediate' CHECK (level IN ('Beginner', 'Intermediate', 'Advanced')),
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_skills_user ON skills(user_id);
    CREATE INDEX IF NOT EXISTS idx_skills_lookup ON skills(type, normalized_name);

    CREATE TABLE IF NOT EXISTS swap_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loop_type TEXT NOT NULL CHECK (loop_type IN ('direct', 'three_way')),
      loop_key TEXT NOT NULL,
      initiator_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'completed', 'cancelled')),
      message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (initiator_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS swap_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      swap_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      teaches_to_user_id INTEGER NOT NULL,
      teaches_skill TEXT NOT NULL,
      learns_skill TEXT NOT NULL,
      response TEXT NOT NULL DEFAULT 'pending' CHECK (response IN ('pending', 'accepted', 'declined')),
      responded_at TEXT,
      FOREIGN KEY (swap_id) REFERENCES swap_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (teaches_to_user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(swap_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS swap_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      swap_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (swap_id) REFERENCES swap_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
}

initSchema();

/** Turn "  Python  " into "python" so matching ignores case and extra spaces. */
function normalizeSkill(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/** Safe user info for the logged-in student (NEVER includes password_hash). */
function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    major: user.major,
    year: user.year,
    campus: user.campus,
    bio: user.bio,
    availability: user.availability,
    avatar_color: user.avatar_color,
    created_at: user.created_at,
  };
}

/** Leaner summary for other students' cards (keeps email private). */
function profileSummary(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    major: user.major,
    year: user.year,
    campus: user.campus,
    bio: user.bio,
    availability: user.availability,
    avatar_color: user.avatar_color,
  };
}

module.exports = {
  db,
  DB_PATH,
  normalizeSkill,
  publicUser,
  profileSummary,
};
