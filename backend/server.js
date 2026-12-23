/**
 * backend/server.js — Main LoopMates web server (REST API + static frontend).
 *
 * Uses only Node's built-in modules (`node:http`, `node:fs`, `node:path`)
 * so there is nothing to install — run from the loopmates/ folder:
 *   npm start
 */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { db, normalizeSkill, publicUser, profileSummary } = require("./db");
const {
  hashPassword,
  verifyPassword,
  createSession,
  deleteSession,
  getTokenFromRequest,
  getCurrentUser,
  makeSessionCookie,
  makeLogoutCookie,
} = require("./auth");
const {
  findMatchesForUser,
  findCampusLoops,
  validateProposedLoop,
} = require("./matcher");
const { seedIfEmpty } = require("./seed");

const PORT = Number(process.env.PORT) || 3000;
const FRONTEND_DIR = path.join(__dirname, "..", "frontend");

// Auto-seed starter college students the first time the server starts
seedIfEmpty();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

const SKILL_CATEGORIES = [
  "Coding",
  "Design",
  "Music",
  "Languages",
  "Academics",
  "Creative",
  "Communication",
  "Career",
  "Hobbies",
  "Sports",
  "Other",
];

const SUGGESTED_SKILLS = [
  { name: "Python", category: "Coding" },
  { name: "JavaScript", category: "Coding" },
  { name: "Figma", category: "Design" },
  { name: "UI Design", category: "Design" },
  { name: "Guitar", category: "Music" },
  { name: "Piano", category: "Music" },
  { name: "Calculus", category: "Academics" },
  { name: "Statistics", category: "Academics" },
  { name: "Excel", category: "Academics" },
  { name: "Spanish", category: "Languages" },
  { name: "French", category: "Languages" },
  { name: "Korean", category: "Languages" },
  { name: "Photography", category: "Creative" },
  { name: "Video Editing", category: "Creative" },
  { name: "Watercolor", category: "Creative" },
  { name: "Public Speaking", category: "Communication" },
  { name: "Resume Writing", category: "Career" },
  { name: "Chess", category: "Hobbies" },
];

const AVATAR_COLORS = [
  "#3157D5",
  "#14826B",
  "#D96B38",
  "#9A3F7A",
  "#5B4BC4",
  "#2C7DA0",
  "#B57C14",
  "#C44545",
];

// ---------- Small HTTP helpers ----------

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function requireAuth(req, res) {
  const user = getCurrentUser(req);
  if (!user) {
    sendJson(res, 401, { error: "Please sign in to continue." });
    return null;
  }
  return user;
}

function getUserSkills(userId) {
  const rows = db
    .prepare("SELECT * FROM skills WHERE user_id = ? ORDER BY type ASC, id DESC")
    .all(userId);
  return {
    teach: rows.filter((r) => r.type === "teach"),
    learn: rows.filter((r) => r.type === "learn"),
  };
}

function getSwapWithDetails(swapId) {
  const swap = db.prepare("SELECT * FROM swap_requests WHERE id = ?").get(swapId);
  if (!swap) return null;

  const participants = db
    .prepare(
      `SELECT sp.*, u.name, u.major, u.year, u.campus, u.avatar_color, u.availability
       FROM swap_participants sp
       JOIN users u ON u.id = sp.user_id
       WHERE sp.swap_id = ?
       ORDER BY sp.id ASC`
    )
    .all(swapId);

  const messages = db
    .prepare(
      `SELECT m.id, m.swap_id, m.user_id, m.body, m.created_at, u.name AS sender_name, u.avatar_color AS sender_color
       FROM swap_messages m
       JOIN users u ON u.id = m.user_id
       WHERE m.swap_id = ?
       ORDER BY m.id ASC`
    )
    .all(swapId);

  // Order participants clockwise around the loop: p0 -> p1 -> p2 -> p0
  const byUserId = new Map(participants.map((p) => [p.user_id, p]));
  const ordered = [];
  if (participants.length > 0) {
    let current = byUserId.get(swap.initiator_id) || participants[0];
    const visited = new Set();
    while (current && !visited.has(current.user_id)) {
      visited.add(current.user_id);
      ordered.push(current);
      current = byUserId.get(current.teaches_to_user_id);
    }
    for (const p of participants) {
      if (!visited.has(p.user_id)) ordered.push(p);
    }
  }

  return {
    ...swap,
    participants: ordered.map((p) => ({
      user_id: p.user_id,
      teaches_to_user_id: p.teaches_to_user_id,
      teaches_skill: p.teaches_skill,
      learns_skill: p.learns_skill,
      response: p.response,
      responded_at: p.responded_at,
      user: {
        id: p.user_id,
        name: p.name,
        major: p.major,
        year: p.year,
        campus: p.campus,
        avatar_color: p.avatar_color,
        availability: p.availability,
      },
    })),
    messages,
    accepted_count: participants.filter((p) => p.response === "accepted").length,
    total_participants: participants.length,
  };
}

function getSwapsForUser(userId) {
  const rows = db
    .prepare(
      `SELECT DISTINCT sr.id
       FROM swap_requests sr
       JOIN swap_participants sp ON sp.swap_id = sr.id
       WHERE sp.user_id = ?
       ORDER BY sr.updated_at DESC, sr.id DESC`
    )
    .all(userId);
  return rows.map((r) => getSwapWithDetails(r.id)).filter(Boolean);
}

// ---------- Static file serving from frontend/ ----------

function serveStatic(req, res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const resolved = path.normalize(path.join(FRONTEND_DIR, safePath));

  // Prevent path traversal outside frontend/
  if (!resolved.startsWith(FRONTEND_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      if (!path.extname(safePath)) {
        const indexHtml = path.join(FRONTEND_DIR, "index.html");
        fs.readFile(indexHtml, (readErr, data) => {
          if (readErr) {
            res.writeHead(404);
            res.end("Not found");
            return;
          }
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(data);
        });
        return;
      }
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

// ---------- REST API routes ----------

async function handleApi(req, res, url) {
  const { pathname } = url;
  const method = req.method;

  if (method === "GET" && pathname === "/api/health") {
    return sendJson(res, 200, { ok: true, app: "LoopMates" });
  }

  if (method === "GET" && pathname === "/api/skills/suggestions") {
    return sendJson(res, 200, {
      categories: SKILL_CATEGORIES,
      skills: SUGGESTED_SKILLS,
      colors: AVATAR_COLORS,
    });
  }

  if (method === "GET" && pathname === "/api/auth/demo-accounts") {
    const emails = ["alex@campus.edu", "maya@campus.edu", "sam@campus.edu"];
    const rows = db
      .prepare(
        `SELECT id, name, email, major, year, avatar_color
         FROM users WHERE email IN (?, ?, ?) ORDER BY id ASC`
      )
      .all(...emails);
    return sendJson(res, 200, { accounts: rows });
  }

  if (method === "GET" && pathname === "/api/auth/me") {
    const user = getCurrentUser(req);
    if (!user) return sendJson(res, 200, { user: null });

    const skills = getUserSkills(user.id);
    const matches = findMatchesForUser(user.id);
    const swaps = getSwapsForUser(user.id);
    const actionNeeded = swaps.filter((s) => {
      if (s.status !== "pending") return false;
      const me = s.participants.find((p) => p.user_id === user.id);
      return me && me.response === "pending";
    }).length;

    return sendJson(res, 200, {
      user,
      skills,
      counts: {
        direct_matches: matches.direct.length,
        three_way_matches: matches.three_way.length,
        action_needed: actionNeeded,
        active_swaps: swaps.filter((s) => s.status === "accepted").length,
      },
    });
  }

  if (method === "POST" && pathname === "/api/auth/register") {
    const body = await readJsonBody(req);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const major = String(body.major || "Computer Science").trim() || "Computer Science";
    const year = String(body.year || "1st Year").trim() || "1st Year";
    const isDualDegree = major.toLowerCase().includes("dual degree");
    const allowedYears = isDualDegree
      ? ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year"]
      : ["1st Year", "2nd Year", "3rd Year", "4th Year"];
    if (!allowedYears.includes(year)) {
      return sendJson(res, 400, {
        error: isDualDegree
          ? "Dual degree year must be between 1st Year and 5th Year."
          : "Normal branch year must be between 1st Year and 4th Year (5th Year is only for Dual Degree).",
      });
    }
    const campus = String(body.campus || "Main Campus").trim() || "Main Campus";
    const bio = String(body.bio || "").trim();
    const availability =
      String(body.availability || "Weekday evenings").trim() || "Weekday evenings";

    if (name.length < 2) {
      return sendJson(res, 400, { error: "Please enter your full name." });
    }
    if (!email.includes("@") || !email.includes(".")) {
      return sendJson(res, 400, { error: "Please enter a valid email address." });
    }
    if (password.length < 6) {
      return sendJson(res, 400, {
        error: "Password must be at least 6 characters long.",
      });
    }

    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      return sendJson(res, 409, {
        error: "An account with this email already exists.",
      });
    }

    const color = AVATAR_COLORS.includes(body.avatar_color)
      ? body.avatar_color
      : AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

    const result = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, major, year, campus, bio, availability, avatar_color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(name, email, hashPassword(password), major, year, campus, bio, availability, color);

    const userId = Number(result.lastInsertRowid);
    const token = createSession(userId);
    const user = publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(userId));

    return sendJson(
      res,
      201,
      { user, token },
      { "Set-Cookie": makeSessionCookie(token) }
    );
  }

  if (method === "POST" && pathname === "/api/auth/login") {
    const body = await readJsonBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    const row = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!row || !verifyPassword(password, row.password_hash)) {
      return sendJson(res, 401, { error: "Invalid email or password." });
    }

    const token = createSession(row.id);
    return sendJson(
      res,
      200,
      { user: publicUser(row), token },
      { "Set-Cookie": makeSessionCookie(token) }
    );
  }

  if (method === "POST" && pathname === "/api/auth/logout") {
    const token = getTokenFromRequest(req);
    if (token) deleteSession(token);
    return sendJson(res, 200, { ok: true }, { "Set-Cookie": makeLogoutCookie() });
  }

  if (method === "PUT" && pathname === "/api/profile") {
    const user = requireAuth(req, res);
    if (!user) return;
    const body = await readJsonBody(req);

    const name = String(body.name ?? user.name).trim();
    const major = String(body.major ?? user.major).trim() || "Computer Science";
    const year = String(body.year ?? user.year).trim() || "1st Year";
    const isDualDegree = major.toLowerCase().includes("dual degree");
    const allowedYears = isDualDegree
      ? ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year"]
      : ["1st Year", "2nd Year", "3rd Year", "4th Year"];
    if (body.year !== undefined || body.major !== undefined) {
      if (year === "5th Year" && !isDualDegree) {
        return sendJson(res, 400, {
          error: "5th Year is only available for Dual Degree branches.",
        });
      }
      if (body.year !== undefined && !allowedYears.includes(year)) {
        return sendJson(res, 400, {
          error: isDualDegree
            ? "Dual degree year must be between 1st Year and 5th Year."
            : "Normal branch year must be between 1st Year and 4th Year.",
        });
      }
    }
    const campus = String(body.campus ?? user.campus).trim() || "Main Campus";
    const bio = String(body.bio ?? user.bio).trim().slice(0, 320);
    const availability =
      String(body.availability ?? user.availability).trim() || "Weekday evenings";
    const avatar_color = AVATAR_COLORS.includes(body.avatar_color)
      ? body.avatar_color
      : user.avatar_color;

    if (name.length < 2) {
      return sendJson(res, 400, { error: "Name must be at least 2 characters." });
    }

    db.prepare(
      `UPDATE users
       SET name = ?, major = ?, year = ?, campus = ?, bio = ?, availability = ?, avatar_color = ?
       WHERE id = ?`
    ).run(name, major, year, campus, bio, availability, avatar_color, user.id);

    const updated = publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(user.id));
    return sendJson(res, 200, { user: updated });
  }

  if (method === "GET" && pathname === "/api/skills") {
    const user = requireAuth(req, res);
    if (!user) return;
    return sendJson(res, 200, getUserSkills(user.id));
  }

  if (method === "POST" && pathname === "/api/skills") {
    const user = requireAuth(req, res);
    if (!user) return;
    const body = await readJsonBody(req);

    const name = String(body.name || "").trim();
    const normalized = normalizeSkill(name);
    const type = body.type === "teach" ? "teach" : body.type === "learn" ? "learn" : null;
    const category = SKILL_CATEGORIES.includes(body.category) ? body.category : "Other";
    const level = ["Beginner", "Intermediate", "Advanced"].includes(body.level)
      ? body.level
      : "Intermediate";
    const description = String(body.description || "").trim().slice(0, 200);

    if (!name || name.length < 2) {
      return sendJson(res, 400, { error: "Please enter a skill name." });
    }
    if (!type) {
      return sendJson(res, 400, {
        error: "Choose whether you want to teach or learn this skill.",
      });
    }

    const duplicate = db
      .prepare(
        "SELECT id FROM skills WHERE user_id = ? AND type = ? AND normalized_name = ?"
      )
      .get(user.id, type, normalized);
    if (duplicate) {
      return sendJson(res, 409, {
        error: `You already listed "${name}" under ${type === "teach" ? "Can Teach" : "Want to Learn"}.`,
      });
    }

    const oppositeType = type === "teach" ? "learn" : "teach";
    const opposite = db
      .prepare(
        "SELECT id FROM skills WHERE user_id = ? AND type = ? AND normalized_name = ?"
      )
      .get(user.id, oppositeType, normalized);
    if (opposite) {
      return sendJson(res, 409, {
        error: `You already have "${name}" under ${oppositeType === "teach" ? "Can Teach" : "Want to Learn"}. Remove it there first.`,
      });
    }

    const beforeMatches = findMatchesForUser(user.id);
    const beforeTotal = beforeMatches.direct.length + beforeMatches.three_way.length;

    const result = db
      .prepare(
        `INSERT INTO skills (user_id, name, normalized_name, category, type, level, description)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(user.id, name, normalized, category, type, level, description);

    const skill = db
      .prepare("SELECT * FROM skills WHERE id = ?")
      .get(Number(result.lastInsertRowid));

    const afterMatches = findMatchesForUser(user.id);
    const afterTotal = afterMatches.direct.length + afterMatches.three_way.length;

    return sendJson(res, 201, {
      skill,
      skills: getUserSkills(user.id),
      unlocked_loops: Math.max(0, afterTotal - beforeTotal),
      match_counts: {
        direct: afterMatches.direct.length,
        three_way: afterMatches.three_way.length,
      },
    });
  }

  const deleteSkillMatch = pathname.match(/^\/api\/skills\/(\d+)$/);
  if (method === "DELETE" && deleteSkillMatch) {
    const user = requireAuth(req, res);
    if (!user) return;
    const skillId = Number(deleteSkillMatch[1]);

    const result = db
      .prepare("DELETE FROM skills WHERE id = ? AND user_id = ?")
      .run(skillId, user.id);

    if (result.changes === 0) {
      return sendJson(res, 404, { error: "Skill not found." });
    }
    return sendJson(res, 200, { ok: true, skills: getUserSkills(user.id) });
  }

  if (method === "GET" && pathname === "/api/matches") {
    const user = requireAuth(req, res);
    if (!user) return;
    return sendJson(res, 200, findMatchesForUser(user.id));
  }

  if (method === "GET" && pathname === "/api/explore") {
    const users = db.prepare("SELECT * FROM users ORDER BY name ASC").all();
    const allSkills = db.prepare("SELECT * FROM skills ORDER BY name ASC").all();

    const students = users.map((u) => {
      const mine = allSkills.filter((s) => s.user_id === u.id);
      return {
        ...profileSummary(u),
        teach: mine.filter((s) => s.type === "teach"),
        learn: mine.filter((s) => s.type === "learn"),
      };
    });

    const campusLoops = findCampusLoops();
    return sendJson(res, 200, {
      stats: campusLoops.stats,
      students,
      direct: campusLoops.direct,
      three_way: campusLoops.three_way,
    });
  }

  if (method === "GET" && pathname === "/api/swaps") {
    const user = requireAuth(req, res);
    if (!user) return;
    return sendJson(res, 200, { swaps: getSwapsForUser(user.id) });
  }

  const swapDetailMatch = pathname.match(/^\/api\/swaps\/(\d+)$/);
  if (method === "GET" && swapDetailMatch) {
    const user = requireAuth(req, res);
    if (!user) return;
    const swap = getSwapWithDetails(Number(swapDetailMatch[1]));
    if (!swap) return sendJson(res, 404, { error: "Swap not found." });
    if (!swap.participants.some((p) => p.user_id === user.id)) {
      return sendJson(res, 403, { error: "You are not part of this swap." });
    }
    return sendJson(res, 200, { swap });
  }

  if (method === "POST" && pathname === "/api/swaps") {
    const user = requireAuth(req, res);
    if (!user) return;
    const body = await readJsonBody(req);

    const loopType = body.loop_type;
    const rawSteps = Array.isArray(body.steps) ? body.steps : [];
    const message = String(body.message || "").trim().slice(0, 500);

    if (loopType !== "direct" && loopType !== "three_way") {
      return sendJson(res, 400, { error: "Invalid swap type." });
    }

    const steps = rawSteps.map((s) => ({
      fromUserId: Number(s.fromUserId),
      toUserId: Number(s.toUserId),
      skill: String(s.skill || "").trim(),
    }));

    if (!steps.some((s) => s.fromUserId === user.id)) {
      return sendJson(res, 403, {
        error: "You can only propose swaps that include you.",
      });
    }

    const validation = validateProposedLoop(loopType, steps);
    if (!validation.valid) {
      return sendJson(res, 400, { error: validation.error });
    }

    const duplicate = db
      .prepare(
        `SELECT id FROM swap_requests
         WHERE loop_key = ? AND status IN ('pending', 'accepted')`
      )
      .get(validation.loopKey);
    if (duplicate) {
      return sendJson(res, 409, {
        error: "A swap request for this exact loop is already active.",
        existing_swap_id: duplicate.id,
      });
    }

    const insertSwap = db
      .prepare(
        `INSERT INTO swap_requests (loop_type, loop_key, initiator_id, status, message)
         VALUES (?, ?, ?, 'pending', ?)`
      )
      .run(loopType, validation.loopKey, user.id, message);
    const swapId = Number(insertSwap.lastInsertRowid);

    const insertParticipant = db.prepare(`
      INSERT INTO swap_participants
        (swap_id, user_id, teaches_to_user_id, teaches_skill, learns_skill, response, responded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (let i = 0; i < validation.steps.length; i++) {
      const step = validation.steps[i];
      const prevStep =
        validation.steps[
          (i - 1 + validation.steps.length) % validation.steps.length
        ];
      const isInitiator = step.fromUserId === user.id;

      insertParticipant.run(
        swapId,
        step.fromUserId,
        step.toUserId,
        step.skill,
        prevStep.skill,
        isInitiator ? "accepted" : "pending",
        isInitiator ? new Date().toISOString() : null
      );
    }

    if (message) {
      db.prepare(
        "INSERT INTO swap_messages (swap_id, user_id, body) VALUES (?, ?, ?)"
      ).run(swapId, user.id, message);
    }

    return sendJson(res, 201, { swap: getSwapWithDetails(swapId) });
  }

  const respondMatch = pathname.match(/^\/api\/swaps\/(\d+)\/respond$/);
  if (method === "POST" && respondMatch) {
    const user = requireAuth(req, res);
    if (!user) return;
    const swapId = Number(respondMatch[1]);
    const body = await readJsonBody(req);
    const decision = body.decision;

    if (decision !== "accepted" && decision !== "declined") {
      return sendJson(res, 400, {
        error: "Decision must be 'accepted' or 'declined'.",
      });
    }

    const swap = db.prepare("SELECT * FROM swap_requests WHERE id = ?").get(swapId);
    if (!swap) return sendJson(res, 404, { error: "Swap not found." });
    if (swap.status !== "pending") {
      return sendJson(res, 400, { error: `This swap is already ${swap.status}.` });
    }

    const participant = db
      .prepare("SELECT * FROM swap_participants WHERE swap_id = ? AND user_id = ?")
      .get(swapId, user.id);
    if (!participant) {
      return sendJson(res, 403, { error: "You are not part of this swap." });
    }

    db.prepare(
      `UPDATE swap_participants
       SET response = ?, responded_at = datetime('now')
       WHERE id = ?`
    ).run(decision, participant.id);

    const allParticipants = db
      .prepare("SELECT response FROM swap_participants WHERE swap_id = ?")
      .all(swapId);

    let newStatus = "pending";
    if (decision === "declined") {
      newStatus = "declined";
    } else if (allParticipants.every((p) => p.response === "accepted")) {
      newStatus = "accepted";
    }

    db.prepare(
      "UPDATE swap_requests SET status = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(newStatus, swapId);

    return sendJson(res, 200, { swap: getSwapWithDetails(swapId) });
  }

  const completeMatch = pathname.match(/^\/api\/swaps\/(\d+)\/complete$/);
  if (method === "POST" && completeMatch) {
    const user = requireAuth(req, res);
    if (!user) return;
    const swapId = Number(completeMatch[1]);

    const swap = db.prepare("SELECT * FROM swap_requests WHERE id = ?").get(swapId);
    if (!swap) return sendJson(res, 404, { error: "Swap not found." });

    const participant = db
      .prepare("SELECT id FROM swap_participants WHERE swap_id = ? AND user_id = ?")
      .get(swapId, user.id);
    if (!participant) {
      return sendJson(res, 403, { error: "You are not part of this swap." });
    }
    if (swap.status !== "accepted") {
      return sendJson(res, 400, {
        error: "Only confirmed swaps can be marked as completed.",
      });
    }

    db.prepare(
      "UPDATE swap_requests SET status = 'completed', updated_at = datetime('now') WHERE id = ?"
    ).run(swapId);

    return sendJson(res, 200, { swap: getSwapWithDetails(swapId) });
  }

  const msgMatch = pathname.match(/^\/api\/swaps\/(\d+)\/messages$/);
  if (method === "POST" && msgMatch) {
    const user = requireAuth(req, res);
    if (!user) return;
    const swapId = Number(msgMatch[1]);
    const body = await readJsonBody(req);
    const text = String(body.body || "").trim().slice(0, 600);

    if (!text) {
      return sendJson(res, 400, { error: "Message cannot be empty." });
    }

    const participant = db
      .prepare("SELECT id FROM swap_participants WHERE swap_id = ? AND user_id = ?")
      .get(swapId, user.id);
    if (!participant) {
      return sendJson(res, 403, { error: "You are not part of this swap." });
    }

    db.prepare(
      "INSERT INTO swap_messages (swap_id, user_id, body) VALUES (?, ?, ?)"
    ).run(swapId, user.id, text);
    db.prepare(
      "UPDATE swap_requests SET updated_at = datetime('now') WHERE id = ?"
    ).run(swapId);

    return sendJson(res, 201, { swap: getSwapWithDetails(swapId) });
  }

  return sendJson(res, 404, { error: `API route not found: ${method} ${pathname}` });
}

// ---------- Start server ----------

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url.pathname);
    }
  } catch (err) {
    console.error("Server error:", err);
    sendJson(res, 500, { error: err.message || "Something went wrong on the server." });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log("");
    console.log("  LoopMates is running!");
    console.log(`  Open: http://localhost:${PORT}`);
    console.log("  Demo login: alex@campus.edu / loopmates123");
    console.log("");
  });
}

module.exports = server;
