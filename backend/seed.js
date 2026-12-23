/**
 * backend/seed.js — Adds starter college students, skills, and sample swaps.
 *
 * Run manually anytime from the loopmates/ folder:
 *   npm run seed    (only seeds if database is empty)
 *   npm run reset   (wipes all data and re-seeds fresh demo data)
 *
 * Note: backend/server.js also calls seedIfEmpty() automatically on first startup.
 */

const { db, normalizeSkill } = require("./db");
const { hashPassword } = require("./auth");
const { buildLoopKey } = require("./matcher");

const DEMO_PASSWORD = "loopmates123";

const STUDENTS = [
  {
    name: "Alex Rivera",
    email: "alex@campus.edu",
    major: "Computer Science",
    year: "Junior",
    campus: "Main Campus",
    bio: "Building my first web apps and hoping to finally play a full song on acoustic guitar before finals.",
    availability: "Weekday evenings & Sunday afternoons",
    avatar_color: "#3157D5",
    teach: [
      { name: "Python", category: "Coding", level: "Advanced", description: "Basics, loops, scripts, and intro data analysis." },
      { name: "Excel", category: "Academics", level: "Intermediate", description: "Pivot tables, VLOOKUP/XLOOKUP, and charts." },
      { name: "Public Speaking", category: "Communication", level: "Intermediate", description: "Slide pacing, class presentations, and confidence." },
    ],
    learn: [
      { name: "Figma", category: "Design", level: "Beginner", description: "Wireframing and clean UI layouts." },
      { name: "Guitar", category: "Music", level: "Beginner", description: "Open chords and strumming patterns." },
      { name: "Spanish", category: "Languages", level: "Beginner", description: "Everyday conversation practice." },
    ],
  },
  {
    name: "Maya Patel",
    email: "maya@campus.edu",
    major: "Biomedical Engineering",
    year: "Senior",
    campus: "Main Campus",
    bio: "Played acoustic guitar for 6 years and shoot campus events on the side. Ready to automate my lab sheets with Python!",
    availability: "Weekday evenings & Saturday mornings",
    avatar_color: "#14826B",
    teach: [
      { name: "Guitar", category: "Music", level: "Advanced", description: "Chords, fingerpicking, and songwriting basics." },
      { name: "Calculus", category: "Academics", level: "Advanced", description: "Derivatives, integrals, and exam prep." },
      { name: "Photography", category: "Creative", level: "Intermediate", description: "Portrait lighting, composition, and Lightroom." },
    ],
    learn: [
      { name: "Python", category: "Coding", level: "Beginner", description: "First scripts and working with CSV files." },
      { name: "Video Editing", category: "Creative", level: "Beginner", description: "Cuts, transitions, and color grading for reels." },
      { name: "Korean", category: "Languages", level: "Beginner", description: "Hangul reading and basic phrases." },
    ],
  },
  {
    name: "Sam Chen",
    email: "sam@campus.edu",
    major: "Interaction Design",
    year: "Sophomore",
    campus: "Main Campus",
    bio: "Product design nerd obsessed with clean interfaces. Looking for someone patient to jam with on guitar!",
    availability: "Tuesday/Thursday evenings & weekends",
    avatar_color: "#D96B38",
    teach: [
      { name: "Figma", category: "Design", level: "Advanced", description: "Auto-layout, components, and interactive prototypes." },
      { name: "UI Design", category: "Design", level: "Intermediate", description: "Color systems, typography, and layout hierarchy." },
    ],
    learn: [
      { name: "Guitar", category: "Music", level: "Beginner", description: "Switching chords smoothly without buzzing." },
      { name: "Excel", category: "Academics", level: "Intermediate", description: "Formulas for budget tracking and surveys." },
      { name: "Public Speaking", category: "Communication", level: "Beginner", description: "Presenting design critiques clearly." },
    ],
  },
  {
    name: "Priya Nair",
    email: "priya@campus.edu",
    major: "Pre-Med Biology",
    year: "Junior",
    campus: "Main Campus",
    bio: "Grew up speaking Spanish and English at home. Love tutoring organic chem and learning practical tech skills.",
    availability: "Weekday evenings & Fridays",
    avatar_color: "#9A3F7A",
    teach: [
      { name: "Spanish", category: "Languages", level: "Advanced", description: "Conversational Spanish, grammar, and travel slang." },
      { name: "Organic Chemistry", category: "Academics", level: "Intermediate", description: "Reaction mechanisms and synthesis review." },
    ],
    learn: [
      { name: "Python", category: "Coding", level: "Beginner", description: "Simple scripts for bio research data." },
      { name: "Photography", category: "Creative", level: "Beginner", description: "Getting off auto mode on a DSLR." },
    ],
  },
  {
    name: "Jordan Brooks",
    email: "jordan@campus.edu",
    major: "Film & Media",
    year: "Senior",
    campus: "West Campus",
    bio: "Editor for the campus media club. Happy to teach Premiere/CapCut in exchange for help polishing talks or math.",
    availability: "Weekday evenings & Sundays",
    avatar_color: "#5B4BC4",
    teach: [
      { name: "Video Editing", category: "Creative", level: "Advanced", description: "Story pacing, J-cuts, sound mixing, and captions." },
      { name: "Skateboarding", category: "Sports", level: "Intermediate", description: "Cruising, balance, and landing your first ollie." },
    ],
    learn: [
      { name: "Public Speaking", category: "Communication", level: "Beginner", description: "Pitching short film ideas to groups." },
      { name: "Calculus", category: "Academics", level: "Intermediate", description: "Catching up on integrals and series." },
    ],
  },
  {
    name: "Elena Gomez",
    email: "elena@campus.edu",
    major: "Data Science",
    year: "Sophomore",
    campus: "Main Campus",
    bio: "French minor and weekend watercolor painter. Trying to level up my visual portfolio this semester.",
    availability: "Monday/Wednesday evenings & weekends",
    avatar_color: "#2C7DA0",
    teach: [
      { name: "French", category: "Languages", level: "Advanced", description: "Pronunciation, reading, and casual conversation." },
      { name: "Watercolor", category: "Creative", level: "Intermediate", description: "Washes, layering, and simple botanical sketches." },
    ],
    learn: [
      { name: "UI Design", category: "Design", level: "Beginner", description: "Designing readable dashboards and portfolios." },
      { name: "Statistics", category: "Academics", level: "Intermediate", description: "Hypothesis testing and regression intuition." },
    ],
  },
  {
    name: "Marcus Lee",
    email: "marcus@campus.edu",
    major: "Economics",
    year: "Senior",
    campus: "West Campus",
    bio: "Stats TA and chess club captain. Looking to practice conversational French and learn portrait photography.",
    availability: "Weekday evenings & Saturday afternoons",
    avatar_color: "#B57C14",
    teach: [
      { name: "Statistics", category: "Academics", level: "Advanced", description: "Probability, p-values, and regression models." },
      { name: "Chess", category: "Hobbies", level: "Advanced", description: "Openings, tactics, and endgame fundamentals." },
    ],
    learn: [
      { name: "French", category: "Languages", level: "Beginner", description: "Ordering food and everyday chat." },
      { name: "Photography", category: "Creative", level: "Beginner", description: "Framing street shots and natural light." },
    ],
  },
  {
    name: "Chloe Kim",
    email: "chloe@campus.edu",
    major: "Psychology",
    year: "Freshman",
    campus: "Main Campus",
    bio: "Worked at the campus career center editing resumes. Would love to trade Korean practice or resume reviews for art or chess!",
    availability: "Weekend afternoons & Thursday evenings",
    avatar_color: "#C44545",
    teach: [
      { name: "Resume Writing", category: "Career", level: "Intermediate", description: "Bullet points, ATS formatting, and internship prep." },
      { name: "Korean", category: "Languages", level: "Advanced", description: "Reading Hangul, speaking, and cultural phrases." },
    ],
    learn: [
      { name: "Watercolor", category: "Creative", level: "Beginner", description: "Mixing colors and relaxing landscape sketches." },
      { name: "Chess", category: "Hobbies", level: "Beginner", description: "Basic piece strategy and avoiding blunders." },
    ],
  },
];

function resetDatabase() {
  db.exec(`
    DELETE FROM swap_messages;
    DELETE FROM swap_participants;
    DELETE FROM swap_requests;
    DELETE FROM skills;
    DELETE FROM sessions;
    DELETE FROM users;
    DELETE FROM sqlite_sequence;
  `);
}

function seedDatabase() {
  const passwordHash = hashPassword(DEMO_PASSWORD);
  const userIds = new Map();

  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, major, year, campus, bio, availability, avatar_color)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertSkill = db.prepare(`
    INSERT INTO skills (user_id, name, normalized_name, category, type, level, description)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const s of STUDENTS) {
    const result = insertUser.run(
      s.name,
      s.email,
      passwordHash,
      s.major,
      s.year,
      s.campus,
      s.bio,
      s.availability,
      s.avatar_color
    );
    const id = Number(result.lastInsertRowid);
    userIds.set(s.email, id);

    for (const skill of s.teach) {
      insertSkill.run(
        id,
        skill.name,
        normalizeSkill(skill.name),
        skill.category,
        "teach",
        skill.level,
        skill.description
      );
    }

    for (const skill of s.learn) {
      insertSkill.run(
        id,
        skill.name,
        normalizeSkill(skill.name),
        skill.category,
        "learn",
        skill.level,
        skill.description
      );
    }
  }

  // Sample accepted direct swap (Alex <-> Priya) with starter messages
  const alexId = userIds.get("alex@campus.edu");
  const priyaId = userIds.get("priya@campus.edu");
  const sampleKey = buildLoopKey("direct", [
    { fromUserId: alexId, skillNormalized: "python", toUserId: priyaId },
    { fromUserId: priyaId, skillNormalized: "spanish", toUserId: alexId },
  ]);

  const swapResult = db
    .prepare(
      `INSERT INTO swap_requests (loop_type, loop_key, initiator_id, status, message)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(
      "direct",
      sampleKey,
      alexId,
      "accepted",
      "Hey Priya! I'd love to trade Python basics for conversational Spanish once a week at the library."
    );
  const swapId = Number(swapResult.lastInsertRowid);

  const insertParticipant = db.prepare(`
    INSERT INTO swap_participants (swap_id, user_id, teaches_to_user_id, teaches_skill, learns_skill, response, responded_at)
    VALUES (?, ?, ?, ?, ?, 'accepted', datetime('now'))
  `);
  insertParticipant.run(swapId, alexId, priyaId, "Python", "Spanish");
  insertParticipant.run(swapId, priyaId, alexId, "Spanish", "Python");

  const insertMsg = db.prepare(
    "INSERT INTO swap_messages (swap_id, user_id, body) VALUES (?, ?, ?)"
  );
  insertMsg.run(
    swapId,
    priyaId,
    "Sounds awesome, Alex! Want to meet at the 2nd floor study tables on Wednesday at 6pm?"
  );
  insertMsg.run(
    swapId,
    alexId,
    "Wednesday at 6pm works great! I'll bring a short Python notebook and we can split the hour 30/30."
  );

  // Sample pending campus direct swap (Elena <-> Marcus)
  const elenaId = userIds.get("elena@campus.edu");
  const marcusId = userIds.get("marcus@campus.edu");
  const emKey = buildLoopKey("direct", [
    { fromUserId: elenaId, skillNormalized: "french", toUserId: marcusId },
    { fromUserId: marcusId, skillNormalized: "statistics", toUserId: elenaId },
  ]);

  const emSwap = db
    .prepare(
      `INSERT INTO swap_requests (loop_type, loop_key, initiator_id, status, message)
       VALUES (?, ?, ?, 'pending', ?)`
    )
    .run(
      "direct",
      emKey,
      elenaId,
      "Hi Marcus! Would you trade regression prep for weekly French conversation practice?"
    );
  const emSwapId = Number(emSwap.lastInsertRowid);
  db.prepare(
    `INSERT INTO swap_participants (swap_id, user_id, teaches_to_user_id, teaches_skill, learns_skill, response, responded_at)
     VALUES (?, ?, ?, ?, ?, 'accepted', datetime('now'))`
  ).run(emSwapId, elenaId, marcusId, "French", "Statistics");
  db.prepare(
    `INSERT INTO swap_participants (swap_id, user_id, teaches_to_user_id, teaches_skill, learns_skill, response)
     VALUES (?, ?, ?, ?, ?, 'pending')`
  ).run(emSwapId, marcusId, elenaId, "Statistics", "French");
}

function seedIfEmpty() {
  const { count } = db.prepare("SELECT COUNT(*) AS count FROM users").get();
  if (count === 0) {
    seedDatabase();
    return true;
  }
  return false;
}

if (require.main === module) {
  if (process.argv.includes("--reset")) {
    resetDatabase();
    seedDatabase();
    console.log("LoopMates database reset and seeded with 8 demo students.");
  } else {
    const didSeed = seedIfEmpty();
    console.log(
      didSeed
        ? "Seeded LoopMates with 8 demo students (password: loopmates123)."
        : "Database already has students. Use `npm run reset` to start fresh."
    );
  }
}

module.exports = { seedIfEmpty, seedDatabase, resetDatabase, DEMO_PASSWORD };
