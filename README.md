# LoopMates

**LoopMates** is a free skill-swap web app for college students. Students list skills they **can teach** and skills they **want to learn**, and the app finds:

- **Direct swaps (2 people):** You teach A to someone who teaches B to you.
- **Three-way swaps (3-way loops):** `A → B → C → A` — you teach someone, they teach a third student, and that third student teaches you!

Built with **zero external dependencies** using Node.js built-ins (`node:http`, `node:sqlite`, `node:crypto`), plain HTML/CSS, and vanilla JavaScript.

---

## Folder Structure

```text
loopmates/
├── package.json             # npm start / seed / reset shortcuts
├── README.md                # This guide
├── backend/
│   ├── db.js                # SQLite database setup (6 tables)
│   ├── auth.js              # Password hashing (scrypt) & HttpOnly sessions
│   ├── matcher.js           # Direct (2-way) & three-way (3-way) loop matcher
│   ├── seed.js              # Starter demo students, skills & sample swaps
│   ├── server.js            # HTTP server (/api/... routes + serves frontend/)
│   └── data/                # Auto-created SQLite file (loopmates.db)
└── frontend/
    ├── index.html           # Page skeleton
    ├── styles.css           # Warm campus theme & responsive layout
    ├── diagrams.js          # SVG arrow diagrams for 2-way & 3-way loops
    └── app.js               # Frontend state, fetch() calls, and UI rendering
```

---

## How to Run It

> Requires **Node.js 22.5+** (tested on Node 24).

```powershell
cd c:\Users\donep\Downloads\loopmates
npm start
```

Open `http://localhost:3000` in your browser!

To reset back to the fresh demo data anytime:

```powershell
npm run reset
```

### Demo Accounts (password: `loopmates123`)

- **Alex Rivera** (`alex@campus.edu`) — teaches Python, Excel, Public Speaking; wants Figma, Guitar, Spanish
- **Maya Patel** (`maya@campus.edu`) — teaches Guitar, Calculus, Photography; wants Python, Video Editing, Korean
- **Sam Chen** (`sam@campus.edu`) — teaches Figma, UI Design; wants Guitar, Excel, Public Speaking

**Try the 3-way loop flow:**
1. Sign in as **Alex** (quick demo button on the login screen).
2. Propose `Alex --[Python]--> Maya --[Guitar]--> Sam --[Figma]--> Alex` on **My Loops**.
3. Go to **Profile → Demo Account Switcher**, switch to **Maya**, and click **Accept Swap** in **Inbox** (`2/3`).
4. Switch to **Sam** and click **Accept Swap** (`3/3` → **Confirmed!**).
5. Post a message in the group chat thread to pick a campus meetup spot.
