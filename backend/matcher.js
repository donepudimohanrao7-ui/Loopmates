/**
 * backend/matcher.js — The heart of LoopMates!
 *
 * Think of students as dots and "A teaches a skill B wants to learn" as arrows:
 *
 *   A --[Python]--> B     means A teaches Python, and B wants to learn Python.
 *
 * Finding swaps is simply finding closed loops (cycles):
 *   1. Direct swap (2-way):    A --[skill 1]--> B --[skill 2]--> A
 *   2. Three-way swap (3-way): A --[skill 1]--> B --[skill 2]--> C --[skill 3]--> A
 */

const { db, profileSummary } = require("./db");

/** Load all students and skills into fast lookup Maps. */
function loadSkillGraph() {
  const users = db.prepare("SELECT * FROM users ORDER BY id ASC").all();
  const skills = db.prepare("SELECT * FROM skills ORDER BY id ASC").all();

  const usersById = new Map();
  const teachesById = new Map();
  const learnsById = new Map();
  const learnersOf = new Map();

  for (const user of users) {
    usersById.set(user.id, profileSummary(user));
    teachesById.set(user.id, []);
    learnsById.set(user.id, []);
  }

  for (const skill of skills) {
    if (!usersById.has(skill.user_id)) continue;

    if (skill.type === "teach") {
      teachesById.get(skill.user_id).push(skill);
    } else {
      learnsById.get(skill.user_id).push(skill);
      if (!learnersOf.has(skill.normalized_name)) {
        learnersOf.set(skill.normalized_name, []);
      }
      learnersOf.get(skill.normalized_name).push(skill);
    }
  }

  return { users, usersById, teachesById, learnsById, learnersOf };
}

/** Find every outgoing arrow from `fromUserId` (skills they teach that others want). */
function getOutgoingEdges(graph, fromUserId) {
  const myTeaches = graph.teachesById.get(fromUserId) || [];
  const edges = [];

  for (const teachSkill of myTeaches) {
    const matchingLearners =
      graph.learnersOf.get(teachSkill.normalized_name) || [];

    for (const learnSkill of matchingLearners) {
      if (learnSkill.user_id === fromUserId) continue; // Can't swap with yourself!
      edges.push({
        from: fromUserId,
        to: learnSkill.user_id,
        teachSkill,
        learnSkill,
      });
    }
  }

  return edges;
}

/**
 * Create a unique key for a loop no matter which student you start from.
 * Example: A->B->C->A, B->C->A->B, and C->A->B->C all produce the same key!
 */
function buildLoopKey(loopType, steps) {
  const tokens = steps.map(
    (s) => `${s.fromUserId}:${s.skillNormalized}:${s.toUserId}`
  );
  const rotations = [];
  for (let i = 0; i < tokens.length; i++) {
    rotations.push([...tokens.slice(i), ...tokens.slice(0, i)].join("|"));
  }
  rotations.sort();
  return `${loopType}:${rotations[0]}`;
}

/** Simple 55–99 compatibility score based on level, campus, and schedule overlap. */
function scoreMatch(graph, steps) {
  let score = 60;
  const levelPoints = { Beginner: 4, Intermediate: 8, Advanced: 12 };

  for (const step of steps) {
    score += Math.round((levelPoints[step.teacherLevel] || 6) / steps.length);
  }

  const users = steps.map((s) => graph.usersById.get(s.fromUserId));
  const campuses = new Set(users.map((u) => u.campus));
  if (campuses.size === 1) score += 12;

  const wordSets = users.map(
    (u) =>
      new Set(
        String(u.availability || "")
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, "")
          .split(/\s+/)
          .filter((w) => w.length >= 4)
      )
  );
  const sharedWords = [...wordSets[0]].filter((word) =>
    wordSets.every((set) => set.has(word))
  );
  if (sharedWords.length > 0) score += 14;
  if (steps.length === 2) score += 4;

  return Math.min(99, Math.max(55, score));
}

function formatLoop(graph, loopType, edges, existingSwapMap) {
  const steps = edges.map((e) => ({
    fromUserId: e.from,
    toUserId: e.to,
    fromUser: graph.usersById.get(e.from),
    toUser: graph.usersById.get(e.to),
    skill: e.teachSkill.name,
    skillNormalized: e.teachSkill.normalized_name,
    category: e.teachSkill.category,
    teacherLevel: e.teachSkill.level,
    learnerLevel: e.learnSkill.level,
  }));

  const loopKey = buildLoopKey(loopType, steps);
  return {
    loop_key: loopKey,
    loop_type: loopType,
    score: scoreMatch(graph, steps),
    steps,
    participant_ids: steps.map((s) => s.fromUserId),
    existing_swap: existingSwapMap.get(loopKey) || null,
  };
}

function getExistingSwapMap() {
  const rows = db
    .prepare(
      `SELECT id, loop_key, status, initiator_id, created_at
       FROM swap_requests
       WHERE status IN ('pending', 'accepted', 'completed')
       ORDER BY id DESC`
    )
    .all();

  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.loop_key)) map.set(row.loop_key, row);
  }
  return map;
}

/** Find all direct (2-way) and three-way (3-way) loops for one student. */
function findMatchesForUser(userId, options = {}) {
  const maxDirect = options.maxDirect ?? 30;
  const maxThreeWay = options.maxThreeWay ?? 30;

  const graph = loadSkillGraph();
  if (!graph.usersById.has(userId)) {
    return { direct: [], three_way: [] };
  }

  const existingSwapMap = getExistingSwapMap();
  const outgoingCache = new Map();
  const getEdges = (id) => {
    if (!outgoingCache.has(id)) {
      outgoingCache.set(id, getOutgoingEdges(graph, id));
    }
    return outgoingCache.get(id);
  };

  const direct = [];
  const threeWay = [];
  const seenKeys = new Set();
  const seenDirectPeople = new Set();
  const seenThreePeople = new Set();

  const myEdges = getEdges(userId);

  // 1. Direct swaps (Me -> B -> Me)
  for (const e1 of myEdges) {
    const personB = e1.to;
    for (const e2 of getEdges(personB)) {
      if (e2.to !== userId) continue;
      const pairKey = [userId, personB].sort((a, b) => a - b).join("-");
      const formatted = formatLoop(graph, "direct", [e1, e2], existingSwapMap);
      if (seenKeys.has(formatted.loop_key) || seenDirectPeople.has(pairKey)) continue;
      seenKeys.add(formatted.loop_key);
      seenDirectPeople.add(pairKey);
      direct.push(formatted);
    }
  }

  // 2. Three-way swaps (Me -> B -> C -> Me)
  for (const e1 of myEdges) {
    const personB = e1.to;
    for (const e2 of getEdges(personB)) {
      const personC = e2.to;
      if (personC === userId || personC === personB) continue;

      for (const e3 of getEdges(personC)) {
        if (e3.to !== userId) continue;
        const tripleKey = [userId, personB, personC]
          .sort((a, b) => a - b)
          .join("-");
        const formatted = formatLoop(
          graph,
          "three_way",
          [e1, e2, e3],
          existingSwapMap
        );
        if (seenKeys.has(formatted.loop_key) || seenThreePeople.has(tripleKey)) continue;
        seenKeys.add(formatted.loop_key);
        seenThreePeople.add(tripleKey);
        threeWay.push(formatted);
      }
    }
  }

  direct.sort((a, b) => b.score - a.score);
  threeWay.sort((a, b) => b.score - a.score);

  return {
    direct: direct.slice(0, maxDirect),
    three_way: threeWay.slice(0, maxThreeWay),
  };
}

/** Find all direct and three-way loops across the entire campus. */
function findCampusLoops() {
  const graph = loadSkillGraph();
  const existingSwapMap = getExistingSwapMap();
  const outgoingCache = new Map();
  const getEdges = (id) => {
    if (!outgoingCache.has(id)) {
      outgoingCache.set(id, getOutgoingEdges(graph, id));
    }
    return outgoingCache.get(id);
  };

  const direct = [];
  const threeWay = [];
  const seenKeys = new Set();
  const seenDirectGroups = new Set();
  const seenThreeGroups = new Set();

  for (const userA of graph.users) {
    for (const e1 of getEdges(userA.id)) {
      const personB = e1.to;
      for (const e2 of getEdges(personB)) {
        if (e2.to === userA.id) {
          const groupKey = [userA.id, personB].sort((a, b) => a - b).join("-");
          const loop = formatLoop(graph, "direct", [e1, e2], existingSwapMap);
          if (!seenKeys.has(loop.loop_key) && !seenDirectGroups.has(groupKey)) {
            seenKeys.add(loop.loop_key);
            seenDirectGroups.add(groupKey);
            direct.push(loop);
          }
          continue;
        }

        const personC = e2.to;
        if (personC === userA.id || personC === personB) continue;
        if (personB < userA.id || personC < userA.id) continue;

        for (const e3 of getEdges(personC)) {
          if (e3.to !== userA.id) continue;
          const groupKey = [userA.id, personB, personC]
            .sort((a, b) => a - b)
            .join("-");
          const loop = formatLoop(
            graph,
            "three_way",
            [e1, e2, e3],
            existingSwapMap
          );
          if (!seenKeys.has(loop.loop_key) && !seenThreeGroups.has(groupKey)) {
            seenKeys.add(loop.loop_key);
            seenThreeGroups.add(groupKey);
            threeWay.push(loop);
          }
        }
      }
    }
  }

  direct.sort((a, b) => b.score - a.score);
  threeWay.sort((a, b) => b.score - a.score);

  return {
    direct: direct.slice(0, 25),
    three_way: threeWay.slice(0, 25),
    stats: {
      students: graph.users.length,
      direct_loops: direct.length,
      three_way_loops: threeWay.length,
    },
  };
}

/** Verify a proposed loop against live SQLite data (never trust browser input blindly). */
function validateProposedLoop(loopType, steps) {
  if (
    (loopType === "direct" && steps.length !== 2) ||
    (loopType === "three_way" && steps.length !== 3)
  ) {
    return { valid: false, error: "Invalid number of participants for this swap type." };
  }

  const graph = loadSkillGraph();
  const seenUsers = new Set();

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const nextStep = steps[(i + 1) % steps.length];

    if (seenUsers.has(step.fromUserId)) {
      return { valid: false, error: "Each student in a loop must be unique." };
    }
    seenUsers.add(step.fromUserId);

    if (step.toUserId !== nextStep.fromUserId) {
      return { valid: false, error: "The swap arrows must form a closed loop." };
    }

    const match = getOutgoingEdges(graph, step.fromUserId).find(
      (e) =>
        e.to === step.toUserId &&
        e.teachSkill.normalized_name ===
          String(step.skill || "").trim().toLowerCase().replace(/\s+/g, " ")
    );
    if (!match) {
      return {
        valid: false,
        error: `Skill "${step.skill}" no longer matches between these students. Please refresh matches.`,
      };
    }

    step.skill = match.teachSkill.name;
    step.skillNormalized = match.teachSkill.normalized_name;
    step.category = match.teachSkill.category;
    step.teacherLevel = match.teachSkill.level;
    step.learnerLevel = match.learnSkill.level;
  }

  return { valid: true, loopKey: buildLoopKey(loopType, steps), steps };
}

module.exports = {
  loadSkillGraph,
  findMatchesForUser,
  findCampusLoops,
  validateProposedLoop,
  buildLoopKey,
};
