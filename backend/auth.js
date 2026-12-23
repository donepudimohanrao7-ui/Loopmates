/**
 * backend/auth.js — Simple, secure password hashing and login sessions.
 *
 * Uses Node's built-in `node:crypto` (no bcrypt package needed):
 *   - Password hashing: scrypt + random 16-byte salt
 *   - Sessions: random 32-byte token saved in SQLite `sessions` table
 *   - Cookie: HttpOnly + SameSite=Lax so browser JS can't steal it
 */

const crypto = require("node:crypto");
const { db, publicUser } = require("./db");

const COOKIE_NAME = "loopmates_session";
const SESSION_DAYS = 14;

/** Hash a plain password into "salt:hash" format before saving to SQLite. */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

/** Compare a plain password to the stored "salt:hash" safely. */
function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, originalHex] = storedHash.split(":");
  const attempt = crypto.scryptSync(String(password), salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (attempt.length !== original.length) return false;
  return crypto.timingSafeEqual(attempt, original);
}

/** Save a new session token in SQLite and return it. */
function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(
    Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  db.prepare(
    "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)"
  ).run(token, userId, expiresAt);

  return token;
}

function deleteSession(token) {
  if (!token) return;
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

/** Read session token from either HttpOnly cookie or Authorization: Bearer header. */
function getTokenFromRequest(req) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME] || null;
}

/** Look up the currently signed-in student (or null if logged out/expired). */
function getCurrentUser(req) {
  const token = getTokenFromRequest(req);
  if (!token) return null;

  const row = db
    .prepare(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token);

  if (!row) return null;

  if (new Date(row.expires_at).getTime() < Date.now()) {
    deleteSession(token);
    return null;
  }

  return publicUser(row);
}

function makeSessionCookie(token) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}`;
}

function makeLogoutCookie() {
  return `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}

module.exports = {
  hashPassword,
  verifyPassword,
  createSession,
  deleteSession,
  getTokenFromRequest,
  getCurrentUser,
  makeSessionCookie,
  makeLogoutCookie,
};
