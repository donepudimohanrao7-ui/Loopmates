/**
 * frontend/app.js — Upgraded interactive frontend for LoopMates.
 *
 * Includes:
 *   - Light / Dark theme toggle (saved in localStorage)
 *   - Interactive landing preview switcher (Direct vs Three-Way)
 *   - Clickable student avatars -> quick profile preview modal
 *   - Confetti celebration when loops unlock or confirm!
 *   - Live progress bars inside Swap Inbox + Escape key modal closing
 */

const { renderScoreRing, renderProfileDiagram, esc, initials, firstName } = window.LoopDiagrams;

const NORMAL_BRANCHES = [
  "Computer Science",
  "Electronics & Communication",
  "Electrical Engineering",
  "Mechanical Engineering",
  "Civil Engineering",
  "Chemical Engineering",
  "Biomedical Engineering",
  "Data Science",
  "Interaction Design",
  "Mathematics & Computing",
  "Other",
];

const DUAL_DEGREE_BRANCHES = [
  "Computer Science (Dual Degree)",
  "Electronics & Communication (Dual Degree)",
  "Electrical Engineering (Dual Degree)",
  "Mechanical Engineering (Dual Degree)",
  "Data Science (Dual Degree)",
  "Mathematics & Computing (Dual Degree)",
  "Physics (Dual Degree)",
  "Economics (Dual Degree)",
];

function isDualDegreeBranch(branch) {
  return String(branch || "").toLowerCase().includes("dual degree");
}

function getYearOptions(branch) {
  return isDualDegreeBranch(branch)
    ? ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year"]
    : ["1st Year", "2nd Year", "3rd Year", "4th Year"];
}

function renderBranchOptions(selectedBranch) {
  const current = String(selectedBranch || "Computer Science").trim();
  const known = [...NORMAL_BRANCHES, ...DUAL_DEGREE_BRANCHES];
  const customOption =
    current && !known.includes(current)
      ? `<optgroup label="Current Branch"><option value="${esc(current)}" selected>${esc(current)}</option></optgroup>`
      : "";

  return `
    ${customOption}
    <optgroup label="4-Year Branches">
      ${NORMAL_BRANCHES.map((b) => `<option value="${esc(b)}" ${b === current ? "selected" : ""}>${esc(b)}</option>`).join("")}
    </optgroup>
    <optgroup label="5-Year Dual Degree Branches">
      ${DUAL_DEGREE_BRANCHES.map((b) => `<option value="${esc(b)}" ${b === current ? "selected" : ""}>${esc(b)}</option>`).join("")}
    </optgroup>
  `;
}

function renderYearOptions(branch, selectedYear) {
  const years = getYearOptions(branch);
  const current = years.includes(selectedYear) ? selectedYear : years[0];
  return years
    .map((y) => `<option value="${esc(y)}" ${y === current ? "selected" : ""}>${esc(y)}</option>`)
    .join("");
}

function getYearHint(branch) {
  return isDualDegreeBranch(branch)
    ? "Dual Degree: 1st to 5th Year available"
    : "Normal branch: 1st to 4th Year only";
}

function syncYearSelect(branchId, yearId, hintId) {
  const branchEl = document.getElementById(branchId);
  const yearEl = document.getElementById(yearId);
  const hintEl = document.getElementById(hintId);
  if (!branchEl || !yearEl) return;

  branchEl.onchange = () => {
    const prev = yearEl.value;
    const years = getYearOptions(branchEl.value);
    const next = years.includes(prev) ? prev : years[years.length - 1];
    yearEl.innerHTML = renderYearOptions(branchEl.value, next);
    if (hintEl) hintEl.textContent = getYearHint(branchEl.value);
  };
}

const state = {
  loading: true,
  theme: localStorage.getItem("loopmates-theme") === "dark" ? "dark" : "light",
  user: null,
  skills: { teach: [], learn: [] },
  counts: { direct_matches: 0, three_way_matches: 0, action_needed: 0, active_swaps: 0 },
  suggestions: { categories: [], skills: [], colors: [] },
  demoAccounts: [],
  explore: { stats: { students: 0, direct_loops: 0, three_way_loops: 0 }, students: [], direct: [], three_way: [] },
  matches: { direct: [], three_way: [] },
  swaps: [],

  activeTab: "matches",
  authMode: "login",
  authError: "",
  previewMode: "three_way", // landing preview toggle: 'three_way' | 'direct'
  matchFilter: "all",
  matchSearch: "",
  exploreSearch: "",
  exploreFilter: "all",
  inboxFilter: "all",
  skillType: "teach",
  openThreads: new Set(),
  modal: null,
};

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  if (state.theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
  else document.documentElement.removeAttribute("data-theme");
  localStorage.setItem("loopmates-theme", state.theme);
  render();
}

function toast(message, kind = "") {
  const root = document.getElementById("toast-root");
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

/** Tiny zero-dependency confetti burst for confirmed swaps & unlocked loops! */
function launchConfetti() {
  const root = document.getElementById("confetti-root");
  if (!root) return;
  const colors = ["#3157D5", "#12856D", "#DD6632", "#F0B849", "#6C8EFF", "#35C6A3"];
  const originX = window.innerWidth * 0.5;
  const originY = window.innerHeight * 0.35;

  for (let i = 0; i < 34; i++) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    const angle = (Math.PI * 2 * i) / 34 + (Math.random() - 0.5) * 0.3;
    const distance = 120 + Math.random() * 240;
    const dx = `${Math.cos(angle) * distance}px`;
    const dy = `${Math.sin(angle) * distance + 140}px`;
    piece.style.left = `${originX}px`;
    piece.style.top = `${originY}px`;
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty("--dx", dx);
    piece.style.setProperty("--dy", dy);
    piece.style.setProperty("--rot", `${Math.random() * 540 - 270}deg`);
    root.appendChild(piece);
    setTimeout(() => piece.remove(), 1000);
  }
}

function themeButtonHtml() {
  return `<button class="theme-btn" id="theme-toggle" title="Switch light / dark mode" aria-label="Toggle theme">${state.theme === "dark" ? "☀️" : "🌙"}</button>`;
}

function avatarHtml(user, sizeClass = "") {
  const color = esc(user?.avatar_color || "#3157D5");
  return `<span class="avatar ${sizeClass}" style="background:${color}">${esc(initials(user?.name))}</span>`;
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr.includes("T") ? dateStr : dateStr.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function statusBadge(status) {
  const labels = { pending: "Pending", accepted: "Confirmed", completed: "Completed", declined: "Declined" };
  return `<span class="badge badge-${esc(status)}">${esc(labels[status] || status)}</span>`;
}

function renderLoopFlow(steps, meId) {
  const ordered = [...steps];
  if (meId != null) {
    const idx = ordered.findIndex((s) => Number(s.fromUser?.id ?? s.fromUserId) === Number(meId));
    if (idx > 0) ordered.push(...ordered.splice(0, idx));
  }

  return `
    <div class="swap-flow">
      ${ordered
        .map((s) => {
          const fromId = s.fromUser?.id ?? s.fromUserId;
          const toId = s.toUser?.id ?? s.toUserId;
          const isMeFrom = Number(fromId) === Number(meId);
          const isMeTo = Number(toId) === Number(meId);
          const fromName = isMeFrom ? "You" : firstName(s.fromUser?.name);
          const toName = isMeTo ? "You" : firstName(s.toUser?.name);
          const toUser = s.toUser || { name: toName, avatar_color: "#58605A" };

          return `
            <div class="swap-flow-row">
              <button class="avatar-click" data-student-id="${esc(fromId || "")}" title="View ${esc(s.fromUser?.name || fromName)}">${avatarHtml(s.fromUser)}</button>
              <span class="swap-flow-name">${esc(fromName)}</span>
              <span class="swap-flow-arrow" aria-hidden="true">→</span>
              <span class="badge badge-teach">${esc(s.skill)}</span>
              <span class="swap-flow-arrow" aria-hidden="true">→</span>
              <span class="swap-flow-name">${esc(toName)}</span>
              ${toId ? `<button class="avatar-click" data-student-id="${esc(toId)}" title="View ${esc(toUser.name || toName)}">${avatarHtml(toUser)}</button>` : ""}
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function swapSummaryText(loop, meId) {
  const ordered = [...loop.steps];
  if (meId != null) {
    const idx = ordered.findIndex((s) => Number(s.fromUser?.id ?? s.fromUserId) === Number(meId));
    if (idx > 0) ordered.push(...ordered.splice(0, idx));
  }
  return ordered
    .map((s) => {
      const from = Number(s.fromUser?.id ?? s.fromUserId) === Number(meId) ? "You" : firstName(s.fromUser?.name);
      const to = Number(s.toUser?.id ?? s.toUserId) === Number(meId) ? "you" : firstName(s.toUser?.name);
      return `<strong>${esc(from)}</strong> ${from === "You" ? "teach" : "teaches"} <strong>${esc(s.skill)}</strong> → ${esc(to)}`;
    })
    .join(" · ");
}

function brandMarkHtml() {
  return `
    <span class="brand-mark" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M17 2l4 4-4 4"></path><path d="M3 11v-1a4 4 0 0 1 4-4h14"></path>
        <path d="M7 22l-4-4 4-4"></path><path d="M21 13v1a4 4 0 0 1-4 4H3"></path>
      </svg>
    </span>
  `;
}

async function boot() {
  try {
    const [sug, demos, explore, me] = await Promise.all([
      api("/api/skills/suggestions"),
      api("/api/auth/demo-accounts"),
      api("/api/explore"),
      api("/api/auth/me"),
    ]);
    state.suggestions = sug;
    state.demoAccounts = demos.accounts || [];
    state.explore = explore;
    if (me.user) {
      state.user = me.user;
      state.skills = me.skills;
      state.counts = me.counts;
      await refreshAuthedData();
    }
  } catch (err) {
    toast(err.message || "Could not load LoopMates.", "error");
  } finally {
    state.loading = false;
    render();
  }
}

async function refreshAuthedData() {
  if (!state.user) return;
  const [me, matches, swaps, explore] = await Promise.all([
    api("/api/auth/me"),
    api("/api/matches"),
    api("/api/swaps"),
    api("/api/explore"),
  ]);
  state.user = me.user;
  state.skills = me.skills;
  state.counts = me.counts;
  state.matches = matches;
  state.swaps = swaps.swaps || [];
  state.explore = explore;
}

async function loginWith(email, password) {
  state.authError = "";
  try {
    await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    const me = await api("/api/auth/me");
    state.user = me.user;
    state.activeTab = "matches";
    await refreshAuthedData();
    toast(`Welcome back, ${firstName(state.user.name)}!`, "success");
    render();
  } catch (err) {
    state.authError = err.message;
    render();
  }
}

async function logout() {
  await api("/api/auth/logout", { method: "POST" });
  state.user = null;
  state.skills = { teach: [], learn: [] };
  state.matches = { direct: [], three_way: [] };
  state.swaps = [];
  state.openThreads.clear();
  state.authMode = "login";
  state.authError = "";
  render();
  toast("Signed out.");
}

async function switchDemoAccount(email) {
  try {
    await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password: "loopmates123" }) });
    const me = await api("/api/auth/me");
    state.user = me.user;
    await refreshAuthedData();
    toast(`Switched to ${state.user.name}!`, "success");
    render();
  } catch (err) {
    toast(err.message, "error");
  }
}

function openProposeModal(loop) {
  state.modal = { type: "propose", loop, message: "", error: "" };
  renderModal();
}

function openStudentModal(studentId) {
  const st = state.explore.students.find((s) => Number(s.id) === Number(studentId));
  if (!st) return;
  state.modal = { type: "student", student: st };
  renderModal();
}

function closeModal() {
  state.modal = null;
  renderModal();
}

async function submitSwapProposal(loop, message) {
  try {
    const res = await api("/api/swaps", {
      method: "POST",
      body: JSON.stringify({
        loop_type: loop.loop_type,
        steps: loop.steps.map((s) => ({
          fromUserId: s.fromUserId ?? s.fromUser.id,
          toUserId: s.toUserId ?? s.toUser.id,
          skill: s.skill,
        })),
        message,
      }),
    });
    closeModal();
    await refreshAuthedData();
    state.activeTab = "inbox";
    state.inboxFilter = "all";
    if (res.swap?.id) state.openThreads.add(res.swap.id);
    toast(
      loop.loop_type === "three_way"
        ? "Three-way swap proposed! Waiting for the other 2 students."
        : "Direct swap request sent!",
      "success"
    );
    render();
  } catch (err) {
    state.modal.error = err.message;
    renderModal();
  }
}

async function respondToSwap(swapId, decision) {
  try {
    const res = await api(`/api/swaps/${swapId}/respond`, {
      method: "POST",
      body: JSON.stringify({ decision }),
    });
    await refreshAuthedData();
    if (res.swap.status === "accepted") {
      launchConfetti();
      toast("Every student accepted — swap confirmed!", "success");
    } else if (decision === "declined") {
      toast("Swap declined.");
    } else {
      toast(`You accepted! (${res.swap.accepted_count}/${res.swap.total_participants} accepted)`, "success");
    }
    render();
  } catch (err) {
    toast(err.message, "error");
  }
}

async function completeSwap(swapId) {
  try {
    await api(`/api/swaps/${swapId}/complete`, { method: "POST" });
    await refreshAuthedData();
    launchConfetti();
    toast("Swap marked as completed! Great learning together.", "success");
    render();
  } catch (err) {
    toast(err.message, "error");
  }
}

async function sendMessage(swapId, body) {
  try {
    await api(`/api/swaps/${swapId}/messages`, { method: "POST", body: JSON.stringify({ body }) });
    await refreshAuthedData();
    state.openThreads.add(swapId);
    render();
    // Scroll latest message into view
    const list = document.querySelector(`#swap-${swapId} .messages-list`);
    if (list) list.scrollTop = list.scrollHeight;
  } catch (err) {
    toast(err.message, "error");
  }
}

// ---------- Components ----------

function renderNavbar() {
  const inboxBadge = state.counts.action_needed > 0 ? `<span class="nav-badge">${state.counts.action_needed}</span>` : "";
  const matchCount = state.counts.direct_matches + state.counts.three_way_matches;

  return `
    <header class="navbar">
      <div class="container navbar-inner">
        <button class="brand" data-tab="matches">${brandMarkHtml()} LoopMates</button>

        <nav class="nav-tabs" aria-label="Main navigation">
          <button class="nav-tab ${state.activeTab === "matches" ? "active" : ""}" data-tab="matches">
            My Loops ${matchCount ? `<span class="nav-badge subtle">${matchCount}</span>` : ""}
          </button>
          <button class="nav-tab ${state.activeTab === "skills" ? "active" : ""}" data-tab="skills">My Skills</button>
          <button class="nav-tab ${state.activeTab === "inbox" ? "active" : ""}" data-tab="inbox">Inbox ${inboxBadge}</button>
          <button class="nav-tab ${state.activeTab === "explore" ? "active" : ""}" data-tab="explore">Explore</button>
        </nav>

        <div class="nav-right">
          ${themeButtonHtml()}
          <button class="user-pill" data-tab="profile" title="Profile & demo switcher">
            ${avatarHtml(state.user)}
            <span class="user-pill-name">${esc(firstName(state.user.name))}</span>
          </button>
          <button class="btn btn-ghost btn-sm" id="logout-btn">Log out</button>
        </div>
      </div>
    </header>
  `;
}

function renderLanding() {
  const stats = state.explore.stats || { students: 0, direct_loops: 0, three_way_loops: 0 };
  const sampleLoop =
    state.previewMode === "direct"
      ? state.explore.direct[0] || state.explore.three_way[0]
      : state.explore.three_way[0] || state.explore.direct[0];

  const ribbonSkills = (state.suggestions.skills || []).map((s) => s.name);
  const doubledRibbon = [...ribbonSkills, ...ribbonSkills];

  return `
    <header class="navbar">
      <div class="container navbar-inner">
        <div class="brand">${brandMarkHtml()} LoopMates</div>
        <div class="nav-right">
          <span class="badge badge-teach">100% Free for Students</span>
          ${themeButtonHtml()}
        </div>
      </div>
    </header>

    <main class="container landing">
      <div class="landing-grid">
        <div class="reveal">
          <div class="eyebrow"><span class="eyebrow-dot"></span> Live campus skill network</div>
          <h1 class="hero-title">
            Trade what you know for what you <span class="hero-gradient">want to learn</span>.
          </h1>
          <p class="hero-sub">
            List skills you can teach and skills you want to learn. LoopMates automatically
            discovers direct swaps and three-way loops — zero tutoring fees, just college students helping each other.
          </p>

          ${sampleLoop ? `
            <div class="hero-preview-card reveal stagger-2">
              <div class="preview-header">
                <div class="preview-toggle">
                  <button class="${state.previewMode === "three_way" ? "active" : ""}" data-preview-mode="three_way">Three-Way Loop</button>
                  <button class="${state.previewMode === "direct" ? "active" : ""}" data-preview-mode="direct">Direct Swap</button>
                </div>
                <span class="badge ${sampleLoop.loop_type === "three_way" ? "badge-three" : "badge-direct"}">
                  ${sampleLoop.loop_type === "three_way" ? "3 Students · 1 Circle" : "2 Students · 1-on-1"}
                </span>
              </div>
              ${renderLoopFlow(sampleLoop.steps, null)}
              <p class="loop-summary-text" style="margin-top:11px">${swapSummaryText(sampleLoop, null)}</p>
            </div>` : ""}

          <div class="campus-stats-strip reveal stagger-3">
            <div class="strip-stat"><strong>${stats.students}</strong><span>Students active</span></div>
            <div class="strip-stat"><strong style="color:var(--cobalt)">${stats.direct_loops}</strong><span>Direct swaps open</span></div>
            <div class="strip-stat"><strong style="color:var(--coral)">${stats.three_way_loops}</strong><span>Three-way loops</span></div>
          </div>

          ${ribbonSkills.length ? `
            <div class="skill-ribbon reveal stagger-4" aria-label="Popular campus skills">
              <div class="skill-ribbon-track">
                ${doubledRibbon.map((name) => `<span class="ribbon-pill">${esc(name)}</span>`).join("")}
              </div>
            </div>` : ""}
        </div>

        <div class="auth-card reveal stagger-2">
          <div class="auth-switch">
            <button class="${state.authMode === "login" ? "active" : ""}" data-auth-mode="login">Sign In</button>
            <button class="${state.authMode === "register" ? "active" : ""}" data-auth-mode="register">Create Account</button>
          </div>
          ${state.authError ? `<div class="form-error">${esc(state.authError)}</div>` : ""}

          ${state.authMode === "login" ? `
            <form id="login-form">
              <div class="field"><label for="login-email">College Email</label><input id="login-email" name="email" type="email" placeholder="alex@campus.edu" required /></div>
              <div class="field"><label for="login-password">Password</label><input id="login-password" name="password" type="password" placeholder="••••••••" required /></div>
              <button type="submit" class="btn btn-primary btn-block">Sign In to LoopMates</button>
            </form>` : `
            <form id="register-form">
              <div class="field"><label for="reg-name">Full Name</label><input id="reg-name" name="name" placeholder="e.g. Jamie Taylor" required /></div>
              <div class="field"><label for="reg-email">College Email</label><input id="reg-email" name="email" type="email" placeholder="jamie@campus.edu" required /></div>
              <div class="field"><label for="reg-password">Password</label><input id="reg-password" name="password" type="password" minlength="6" placeholder="At least 6 characters" required /></div>
              <div class="form-row">
                <div class="field"><label for="reg-major">Branch</label>
                  <select id="reg-major" name="major" required>${renderBranchOptions("Computer Science")}</select>
                </div>
                <div class="field"><label for="reg-year">Year</label>
                  <select id="reg-year" name="year" required>${renderYearOptions("Computer Science", "1st Year")}</select>
                  <small class="field-hint" id="reg-year-hint">${esc(getYearHint("Computer Science"))}</small>
                </div>
              </div>
              <div class="field"><label for="reg-campus">Campus</label><input id="reg-campus" name="campus" value="Main Campus" /></div>
              <button type="submit" class="btn btn-primary btn-block">Create Free Account</button>
            </form>`}

          ${state.demoAccounts.length ? `
            <div class="demo-box">
              <p class="demo-box-title">Quick Demo — Try a 3-Way Loop</p>
              <div class="demo-btn-list">
                ${state.demoAccounts.map((acc) => `
                  <button class="demo-account-btn" data-demo-email="${esc(acc.email)}">
                    <span class="demo-account-left">
                      ${avatarHtml(acc)}
                      <span>
                        <span class="demo-account-name">${esc(acc.name)}</span>
                        <span class="demo-account-meta">${esc(acc.major)} · ${esc(acc.year)}</span>
                      </span>
                    </span>
                    <span class="badge badge-score">Try →</span>
                  </button>`).join("")}
              </div>
              <div class="demo-hint">Password for demo accounts: <code>loopmates123</code></div>
            </div>` : ""}
        </div>
      </div>

      <section class="how-section reveal stagger-4">
        <div class="how-grid">
          <div class="how-card">
            <div class="how-num" style="background:var(--teal-soft);color:var(--teal)">1</div>
            <h3>List your skills</h3>
            <p>Add what you can teach (Python, Guitar, Calculus…) and what you're excited to learn.</p>
          </div>
          <div class="how-card">
            <div class="how-num" style="background:var(--coral-soft);color:var(--coral)">2</div>
            <h3>Spot direct &amp; 3-way loops</h3>
            <p>Even if someone doesn't want what you teach, a third student often closes the circle.</p>
          </div>
          <div class="how-card">
            <div class="how-num" style="background:var(--cobalt-soft);color:var(--cobalt)">3</div>
            <h3>Accept, chat &amp; meet</h3>
            <p>Once everyone accepts, pick a library table in the group chat and swap skills for free.</p>
          </div>
        </div>
      </section>
    </main>
  `;
}

function renderLoopCard(loop, options = {}) {
  const isThree = loop.loop_type === "three_way";
  const isExplore = Boolean(options.isExplore);
  const idx = (options.index ?? 0) % 6;
  const includesMe = state.user && loop.participant_ids?.some((id) => Number(id) === Number(state.user.id));
  const campuses = [...new Set(loop.steps.map((s) => s.fromUser?.campus).filter(Boolean))];
  const existing = loop.existing_swap;

  let actionHtml = "";
  if (isExplore && !includesMe) {
    actionHtml = `<span class="badge badge-score">Campus loop</span>`;
  } else if (existing) {
    actionHtml = `<button class="btn btn-outline btn-sm" data-open-swap="${existing.id}">
      ${existing.status === "accepted" ? "Confirmed — Chat" : existing.status === "completed" ? "Completed" : "View Status"}
    </button>`;
  } else if (includesMe) {
    actionHtml = `<button class="btn ${isThree ? "btn-coral" : "btn-primary"} btn-sm" data-propose-key="${esc(loop.loop_key)}">
      Propose ${isThree ? "3-Way" : "Direct"} Swap
    </button>`;
  }

  return `
    <article class="loop-card reveal stagger-${idx + 1} ${isThree ? "is-three-way" : "is-direct"}">
      <div class="loop-card-head">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="badge ${isThree ? "badge-three" : "badge-direct"}">${isThree ? "Three-Way Loop" : "Direct Swap · 2-Way"}</span>
          ${includesMe && isExplore ? `<span class="badge badge-teach">Includes you</span>` : ""}
        </div>
        <span class="score-chip">${renderScoreRing(loop.score)} ${loop.score}% match</span>
      </div>
      ${renderLoopFlow(loop.steps, state.user?.id)}
      <p class="loop-summary-text">${swapSummaryText(loop, state.user?.id)}</p>
      <div class="loop-meta-row">
        <span>${campuses.length === 1 ? `📍 ${esc(campuses[0])}` : `📍 ${esc(campuses.join(", "))}`}</span>
        <span>${loop.steps.map((s) => `${esc(s.skill)} (${esc(s.teacherLevel)})`).join(" · ")}</span>
      </div>
      <div class="loop-card-footer">
        <span style="font-size:0.8rem;color:var(--ink-soft)">${existing ? statusBadge(existing.status) : "Click any avatar to view profile"}</span>
        ${actionHtml}
      </div>
    </article>
  `;
}

function renderMatchesTab() {
  const all = [...state.matches.direct, ...state.matches.three_way].sort((a, b) => b.score - a.score);
  const query = state.matchSearch.trim().toLowerCase();
  const filtered = all.filter((loop) => {
    if (state.matchFilter !== "all" && loop.loop_type !== state.matchFilter) return false;
    if (!query) return true;
    return [...loop.steps.map((s) => s.skill), ...loop.steps.map((s) => s.fromUser?.name || "")]
      .join(" ")
      .toLowerCase()
      .includes(query);
  });
  const totalSkills = state.skills.teach.length + state.skills.learn.length;

  return `
    <div class="page-header reveal">
      <div>
        <h1 class="page-title">Hey ${esc(firstName(state.user.name))}, here are your loops</h1>
        <p class="page-subtitle">Matches update automatically whenever you edit your teach &amp; learn skills.</p>
      </div>
      <button class="btn btn-outline" data-tab="skills">+ Add / Edit Skills</button>
    </div>

    <div class="stats-grid reveal stagger-1">
      <div class="stat-card accent-cobalt"><div class="stat-label">Direct Swaps (2-way)</div><div class="stat-value cobalt">${state.matches.direct.length}</div></div>
      <div class="stat-card accent-coral"><div class="stat-label">Three-Way Loops</div><div class="stat-value coral">${state.matches.three_way.length}</div></div>
      <div class="stat-card accent-ink"><div class="stat-label">Your Skills Listed</div><div class="stat-value">${totalSkills}</div></div>
      <div class="stat-card accent-teal"><div class="stat-label">Confirmed Swaps</div><div class="stat-value teal">${state.counts.active_swaps}</div></div>
    </div>

    <div class="panel profile-diagram-panel reveal stagger-2">
      <div class="profile-diagram-head">
        <div>
          <h2 class="panel-title" style="margin:0">Your Skill Map</h2>
          <p class="panel-sub" style="margin:2px 0 0">A snapshot of what you teach, what you want to learn, and how many loops you unlock.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <span class="badge badge-teach">${state.skills.teach.length} Teaching</span>
          <span class="badge badge-learn">${state.skills.learn.length} Learning</span>
          <span class="badge badge-direct">${all.length} Loops</span>
        </div>
      </div>
      <div class="profile-diagram-wrap">
        ${renderProfileDiagram(state.user, state.skills, state.counts)}
      </div>
    </div>

    <div class="toolbar reveal stagger-2">
      <div class="filter-pills">
        <button class="pill-btn ${state.matchFilter === "all" ? "active" : ""}" data-match-filter="all">All Loops (${all.length})</button>
        <button class="pill-btn ${state.matchFilter === "direct" ? "active" : ""}" data-match-filter="direct">Direct (${state.matches.direct.length})</button>
        <button class="pill-btn ${state.matchFilter === "three_way" ? "active" : ""}" data-match-filter="three_way">Three-Way (${state.matches.three_way.length})</button>
      </div>
      <input class="search-input" id="match-search" type="search" placeholder="Filter by skill or student…" value="${esc(state.matchSearch)}" />
    </div>

    ${filtered.length
      ? `<div class="cards-grid">${filtered.map((l, i) => renderLoopCard(l, { index: i })).join("")}</div>`
      : totalSkills === 0
      ? `<div class="empty-state reveal"><h3>Add a skill to unlock your first loop</h3><p>List at least one skill you can teach and one you want to learn.</p><button class="btn btn-primary" data-tab="skills">Add My Skills</button></div>`
      : `<div class="empty-state reveal"><h3>No loops match that filter yet</h3><p>Try clearing your search or adding more skills.</p><button class="btn btn-outline" id="clear-match-filter">Reset Filter</button></div>`}
  `;
}

function renderSkillsTab() {
  const renderList = (items, kind) =>
    items.length
      ? `<div class="skill-list">${items.map((s) => `
          <div class="skill-item">
            <div>
              <div class="skill-item-name">${esc(s.name)} <span class="badge ${kind === "teach" ? "badge-teach" : "badge-learn"}">${esc(s.level)}</span></div>
              <div class="skill-item-meta">${esc(s.category)}</div>
              ${s.description ? `<div class="skill-item-desc">${esc(s.description)}</div>` : ""}
            </div>
            <button class="icon-btn" title="Remove skill" data-delete-skill="${s.id}" aria-label="Remove ${esc(s.name)}">×</button>
          </div>`).join("")}</div>`
      : `<div style="font-size:0.86rem;color:var(--ink-soft);padding:14px 0">Nothing added yet — use the form on the left.</div>`;

  return `
    <div class="page-header reveal">
      <div>
        <h1 class="page-title">My Skills</h1>
        <p class="page-subtitle">Every skill you list unlocks new direct and three-way loops across campus.</p>
      </div>
      <button class="btn btn-primary" data-tab="matches">See My Loops (${state.counts.direct_matches + state.counts.three_way_matches})</button>
    </div>

    <div class="skills-layout reveal stagger-1">
      <div class="panel">
        <h2 class="panel-title">Add a skill</h2>
        <p class="panel-sub">Click any popular campus skill below to fill it in quickly.</p>
        <div class="type-toggle">
          <button type="button" class="${state.skillType === "teach" ? "active teach" : ""}" data-skill-type="teach">I Can Teach</button>
          <button type="button" class="${state.skillType === "learn" ? "active learn" : ""}" data-skill-type="learn">Want to Learn</button>
        </div>
        <form id="add-skill-form">
          <div class="field"><label for="skill-name">Skill Name</label><input id="skill-name" name="name" placeholder="e.g. Python, Guitar, Calculus" required /></div>
          <div class="form-row">
            <div class="field"><label for="skill-category">Category</label>
              <select id="skill-category" name="category">${state.suggestions.categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</select>
            </div>
            <div class="field"><label for="skill-level">${state.skillType === "teach" ? "Your Level" : "Current Level"}</label>
              <select id="skill-level" name="level"><option value="Beginner">Beginner</option><option value="Intermediate" selected>Intermediate</option><option value="Advanced">Advanced</option></select>
            </div>
          </div>
          <div class="field"><label for="skill-desc">Short note (optional)</label><textarea id="skill-desc" name="description" placeholder="What topics or goals do you want to cover?"></textarea></div>
          <button type="submit" class="btn ${state.skillType === "teach" ? "btn-teal" : "btn-coral"} btn-block">Add to ${state.skillType === "teach" ? "Can Teach" : "Want to Learn"}</button>
        </form>
        <div style="margin-top:18px">
          <div class="tag-group-label">Quick Add Popular Skills</div>
          <div class="quick-chips">${state.suggestions.skills.map((s) => `<button type="button" class="chip-btn" data-quick-name="${esc(s.name)}" data-quick-cat="${esc(s.category)}">+ ${esc(s.name)}</button>`).join("")}</div>
        </div>
      </div>

      <div class="skill-columns">
        <div class="panel">
          <div style="display:flex;justify-content:space-between;align-items:center"><h2 class="panel-title">Can Teach</h2><span class="badge badge-teach">${state.skills.teach.length}</span></div>
          <p class="panel-sub">Skills you're comfortable sharing.</p>
          ${renderList(state.skills.teach, "teach")}
        </div>
        <div class="panel">
          <div style="display:flex;justify-content:space-between;align-items:center"><h2 class="panel-title">Want to Learn</h2><span class="badge badge-learn">${state.skills.learn.length}</span></div>
          <p class="panel-sub">Skills you'd love someone to teach you.</p>
          ${renderList(state.skills.learn, "learn")}
        </div>
      </div>
    </div>
  `;
}

function renderInboxTab() {
  const filtered = state.swaps.filter((s) => state.inboxFilter === "all" || s.status === state.inboxFilter);
  const labels = { all: "All", pending: "Pending", accepted: "Confirmed", completed: "Completed", declined: "Declined" };

  return `
    <div class="page-header reveal">
      <div>
        <h1 class="page-title">Swap Inbox</h1>
        <p class="page-subtitle">In a 3-way loop, all three students must accept before the swap becomes confirmed.</p>
      </div>
    </div>

    <div class="toolbar reveal stagger-1">
      <div class="filter-pills">
        ${Object.keys(labels).map((key) => {
          const count = key === "all" ? state.swaps.length : state.swaps.filter((s) => s.status === key).length;
          return `<button class="pill-btn ${state.inboxFilter === key ? "active" : ""}" data-inbox-filter="${key}">${labels[key]} (${count})</button>`;
        }).join("")}
      </div>
    </div>

    ${filtered.length
      ? `<div class="swaps-stack">${filtered.map((s) => renderSwapCard(s)).join("")}</div>`
      : `<div class="empty-state reveal"><h3>No swaps in this folder yet</h3><p>Head to My Loops to propose your first direct or three-way swap!</p><button class="btn btn-primary" data-tab="matches">Browse My Loops</button></div>`}
  `;
}

function renderSwapCard(swap) {
  const myPart = swap.participants.find((p) => p.user_id === state.user.id);
  const needsMyResponse = swap.status === "pending" && myPart?.response === "pending";
  const isThreadOpen = state.openThreads.has(swap.id);
  const pct = Math.round((swap.accepted_count / Math.max(1, swap.total_participants)) * 100);
  const steps = swap.participants.map((p) => ({
    fromUserId: p.user_id,
    fromUser: p.user,
    skill: p.teaches_skill,
    status: p.response,
  }));

  return `
    <article class="swap-card reveal ${swap.status === "accepted" ? "is-confirmed" : ""}" id="swap-${swap.id}">
      <div class="loop-card-head" style="margin-bottom:10px">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="badge ${swap.loop_type === "three_way" ? "badge-three" : "badge-direct"}">${swap.loop_type === "three_way" ? "Three-Way Loop" : "Direct Swap"}</span>
          ${statusBadge(swap.status)}
          <span class="badge badge-score">${swap.accepted_count}/${swap.total_participants} accepted</span>
        </div>
        <span style="font-size:0.78rem;color:var(--ink-soft)">Updated ${esc(formatDate(swap.updated_at))}</span>
      </div>

      <div class="progress-track" title="${pct}% accepted">
        <div class="progress-fill" style="width:${swap.status === "declined" ? 0 : pct}%"></div>
      </div>

      <div>
        <p class="loop-summary-text">${swapSummaryText({ steps }, state.user.id)}</p>
        <div class="participant-status-list">
          ${swap.participants.map((p) => `
            <div class="participant-row">
              <div class="participant-row-left">
                <button class="avatar-click" data-student-id="${p.user_id}" title="View ${esc(p.user.name)}'s profile">${avatarHtml(p.user)}</button>
                <div>
                  <div style="font-weight:700">${esc(p.user_id === state.user.id ? `${p.user.name} (You)` : p.user.name)}</div>
                  <div style="font-size:0.77rem;color:var(--ink-muted)">Teaches <strong>${esc(p.teaches_skill)}</strong> · Learns <strong>${esc(p.learns_skill)}</strong></div>
                </div>
              </div>
              ${statusBadge(p.response)}
            </div>`).join("")}
        </div>
      </div>

      <div class="swap-actions-bar">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn btn-outline btn-sm" data-toggle-thread="${swap.id}">${isThreadOpen ? "Hide Chat" : `💬 Messages (${swap.messages.length})`}</button>
          ${swap.status === "accepted" ? `<button class="btn btn-teal btn-sm" data-complete-swap="${swap.id}">✓ Mark Completed</button>` : ""}
        </div>
        ${needsMyResponse ? `
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-danger-outline btn-sm" data-respond-swap="${swap.id}" data-decision="declined">Decline</button>
            <button class="btn btn-teal btn-sm" data-respond-swap="${swap.id}" data-decision="accepted">Accept Swap</button>
          </div>`
          : swap.status === "pending" ? `<span style="font-size:0.84rem;color:var(--ink-muted);font-weight:600">Waiting for everyone else to accept…</span>` : ""}
      </div>

      ${isThreadOpen ? `
        <div class="thread-box">
          <div class="messages-list">
            ${swap.messages.length
              ? swap.messages.map((m) => `
                <div class="msg-bubble ${m.user_id === state.user.id ? "mine" : ""}">
                  <div class="msg-meta">${esc(m.user_id === state.user.id ? "You" : firstName(m.sender_name))} · ${esc(formatDate(m.created_at))}</div>
                  <div>${esc(m.body)}</div>
                </div>`).join("")
              : `<div style="font-size:0.85rem;color:var(--ink-soft)">No messages yet — suggest a time &amp; library spot!</div>`}
          </div>
          <form class="msg-form" data-msg-form="${swap.id}">
            <input type="text" name="body" placeholder="Write a message to coordinate your swap…" required />
            <button type="submit" class="btn btn-primary btn-sm">Send</button>
          </form>
        </div>` : ""}
    </article>
  `;
}

function renderExploreTab() {
  const q = state.exploreSearch.trim().toLowerCase();
  const students = state.explore.students.filter((st) => {
    if (!q) return true;
    return [st.name, st.major, st.campus, ...st.teach.map((s) => s.name), ...st.learn.map((s) => s.name)]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
  const allLoops = [...state.explore.direct, ...state.explore.three_way].filter((l) => {
    if (state.exploreFilter !== "all" && l.loop_type !== state.exploreFilter) return false;
    if (!q) return true;
    return l.steps.map((s) => `${s.skill} ${s.fromUser?.name || ""}`).join(" ").toLowerCase().includes(q);
  });

  return `
    <div class="page-header reveal">
      <div>
        <h1 class="page-title">Explore Campus</h1>
        <p class="page-subtitle">Discover ${state.explore.stats.students} students, ${state.explore.stats.direct_loops} direct swaps, and ${state.explore.stats.three_way_loops} three-way loops.</p>
      </div>
      <input class="search-input" id="explore-search" type="search" placeholder="Search skill, branch, or student…" value="${esc(state.exploreSearch)}" />
    </div>

    <div class="toolbar reveal stagger-1">
      <h2 class="section-heading" style="margin:0">Campus Loop Network</h2>
      <div class="filter-pills">
        <button class="pill-btn ${state.exploreFilter === "all" ? "active" : ""}" data-explore-filter="all">All (${state.explore.direct.length + state.explore.three_way.length})</button>
        <button class="pill-btn ${state.exploreFilter === "direct" ? "active" : ""}" data-explore-filter="direct">Direct (${state.explore.direct.length})</button>
        <button class="pill-btn ${state.exploreFilter === "three_way" ? "active" : ""}" data-explore-filter="three_way">Three-Way (${state.explore.three_way.length})</button>
      </div>
    </div>

    ${allLoops.length
      ? `<div class="cards-grid">${allLoops.map((l, i) => renderLoopCard(l, { isExplore: true, index: i })).join("")}</div>`
      : `<div class="empty-state"><p>No campus loops match your search.</p></div>`}

    <h2 class="section-heading reveal">Students (${students.length})</h2>
    <div class="students-grid">
      ${students.map((st, i) => `
        <article class="student-card reveal stagger-${(i % 6) + 1}" data-student-id="${st.id}">
          <div class="student-card-head">
            ${avatarHtml(st, "lg")}
            <div>
              <h3 class="student-card-name">${esc(st.name)} ${st.id === state.user.id ? `<span class="badge badge-score">You</span>` : ""}</h3>
              <div class="student-card-sub">${esc(st.major)} · ${esc(st.year)} · ${esc(st.campus)}</div>
            </div>
          </div>
          ${st.bio ? `<p class="student-bio">${esc(st.bio)}</p>` : ""}
          <div><div class="tag-group-label">Teaches</div><div class="tag-wrap">${st.teach.length ? st.teach.map((s) => `<span class="badge badge-teach">${esc(s.name)}</span>`).join("") : `<span style="font-size:0.8rem;color:var(--ink-soft)">None yet</span>`}</div></div>
          <div><div class="tag-group-label">Wants to Learn</div><div class="tag-wrap">${st.learn.length ? st.learn.map((s) => `<span class="badge badge-learn">${esc(s.name)}</span>`).join("") : `<span style="font-size:0.8rem;color:var(--ink-soft)">None yet</span>`}</div></div>
          <div style="font-size:0.78rem;color:var(--ink-soft);margin-top:auto">Free: ${esc(st.availability)}</div>
        </article>`).join("")}
    </div>
  `;
}

function renderProfileTab() {
  const u = state.user;
  return `
    <div class="page-header reveal">
      <div><h1 class="page-title">Your Profile</h1><p class="page-subtitle">Keep your campus and schedule updated so matches stay accurate.</p></div>
    </div>

    <div class="profile-layout reveal stagger-1">
      <div class="panel">
        <div style="display:flex;align-items:center;gap:16px;margin-bottom:20px">
          ${avatarHtml(u, "xl")}
          <div><h2 class="panel-title" style="margin:0">${esc(u.name)}</h2><div style="color:var(--ink-muted);font-size:0.88rem">${esc(u.email)}</div></div>
        </div>
        <form id="profile-form">
          <div class="form-row">
            <div class="field"><label for="prof-name">Full Name</label><input id="prof-name" name="name" value="${esc(u.name)}" required /></div>
            <div class="field"><label for="prof-major">Branch</label>
              <select id="prof-major" name="major" required>${renderBranchOptions(u.major)}</select>
            </div>
          </div>
          <div class="form-row">
            <div class="field"><label for="prof-year">Year</label>
              <select id="prof-year" name="year" required>${renderYearOptions(u.major, u.year)}</select>
              <small class="field-hint" id="prof-year-hint">${esc(getYearHint(u.major))}</small>
            </div>
            <div class="field"><label for="prof-campus">Campus</label><input id="prof-campus" name="campus" value="${esc(u.campus)}" /></div>
          </div>
          <div class="field"><label for="prof-avail">When are you usually free?</label><input id="prof-avail" name="availability" value="${esc(u.availability)}" /></div>
          <div class="field"><label for="prof-bio">Short Bio</label><textarea id="prof-bio" name="bio">${esc(u.bio)}</textarea></div>
          <div class="field">
            <label>Avatar Color</label>
            <div class="color-swatches">${state.suggestions.colors.map((hex) => `<button type="button" class="swatch ${u.avatar_color === hex ? "active" : ""}" style="background:${hex}" data-color="${hex}" aria-label="Pick color ${hex}"></button>`).join("")}</div>
            <input type="hidden" name="avatar_color" id="prof-color" value="${esc(u.avatar_color)}" />
          </div>
          <button type="submit" class="btn btn-primary">Save Profile Changes</button>
        </form>
      </div>

      <div class="panel">
        <h2 class="panel-title">Demo Account Switcher</h2>
        <p class="panel-sub">Propose a 3-way swap as Alex, then switch to Maya and Sam to accept and watch confetti fly!</p>
        <div class="demo-btn-list">
          ${state.demoAccounts.map((acc) => `
            <button class="demo-account-btn" data-switch-email="${esc(acc.email)}">
              <span class="demo-account-left">
                ${avatarHtml(acc)}
                <span><span class="demo-account-name">${esc(acc.name)}</span><span class="demo-account-meta">${esc(acc.major)}</span></span>
              </span>
              <span class="badge ${acc.email === u.email ? "badge-teach" : "badge-score"}">${acc.email === u.email ? "Active" : "Switch"}</span>
            </button>`).join("")}
        </div>
      </div>
    </div>
  `;
}

function renderModal() {
  const root = document.getElementById("modal-root");
  if (!state.modal) {
    root.innerHTML = "";
    return;
  }

  if (state.modal.type === "student") {
    const st = state.modal.student;
    root.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-head">
            <div style="display:flex;align-items:center;gap:14px">
              ${avatarHtml(st, "xl")}
              <div>
                <h3 style="margin:0">${esc(st.name)}</h3>
                <div style="font-size:0.86rem;color:var(--ink-muted)">${esc(st.major)} · ${esc(st.year)} · ${esc(st.campus)}</div>
              </div>
            </div>
            <button class="icon-btn" id="modal-close" aria-label="Close">×</button>
          </div>
          ${st.bio ? `<p style="color:var(--ink-muted);margin:0 0 16px">${esc(st.bio)}</p>` : ""}
          <div style="margin-bottom:14px">
            <div class="tag-group-label">Can Teach</div>
            <div class="tag-wrap">
              ${st.teach.length ? st.teach.map((s) => `<span class="badge badge-teach">${esc(s.name)} · ${esc(s.level)}</span>`).join("") : `<span style="font-size:0.84rem;color:var(--ink-soft)">None listed yet</span>`}
            </div>
          </div>
          <div style="margin-bottom:16px">
            <div class="tag-group-label">Wants to Learn</div>
            <div class="tag-wrap">
              ${st.learn.length ? st.learn.map((s) => `<span class="badge badge-learn">${esc(s.name)} · ${esc(s.level)}</span>`).join("") : `<span style="font-size:0.84rem;color:var(--ink-soft)">None listed yet</span>`}
            </div>
          </div>
          <div style="font-size:0.84rem;color:var(--ink-muted);padding:10px 12px;border-radius:12px;background:var(--diagram-bg);border:1px solid var(--border)">
            🕒 Usually free: <strong>${esc(st.availability)}</strong>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-primary" id="modal-cancel">Close</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById("modal-close").onclick = closeModal;
    document.getElementById("modal-cancel").onclick = closeModal;
    document.getElementById("modal-backdrop").onclick = (e) => {
      if (e.target.id === "modal-backdrop") closeModal();
    };
    return;
  }

  const { loop, error } = state.modal;
  const isThree = loop.loop_type === "three_way";

  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div>
            <span class="badge ${isThree ? "badge-three" : "badge-direct"}" style="margin-bottom:6px">${isThree ? "Three-Way Loop Proposal" : "Direct Swap Proposal"}</span>
            <h3>Propose this skill swap</h3>
          </div>
          <button class="icon-btn" id="modal-close" aria-label="Close">×</button>
        </div>
        ${renderLoopFlow(loop.steps, state.user.id)}
        <p class="loop-summary-text" style="margin:12px 0 14px">${swapSummaryText(loop, state.user.id)}</p>
        ${error ? `<div class="form-error">${esc(error)}</div>` : ""}
        <form id="propose-form">
          <div class="field"><label for="propose-msg">Add a quick intro message</label>
            <textarea id="propose-msg" name="message" placeholder="Hey everyone! Would you be up for meeting once a week to swap skills?">${esc(state.modal.message)}</textarea>
          </div>
          <p style="font-size:0.8rem;color:var(--ink-muted);margin:0">
            ${isThree ? "You'll be marked as accepted automatically. Once the other 2 students accept, this loop is confirmed!" : "You'll be marked as accepted automatically. Once they accept, you can coordinate!"}
          </p>
          <div class="modal-actions">
            <button type="button" class="btn btn-outline" id="modal-cancel">Cancel</button>
            <button type="submit" class="btn ${isThree ? "btn-coral" : "btn-primary"}">Send Swap Proposal</button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.getElementById("modal-close").onclick = closeModal;
  document.getElementById("modal-cancel").onclick = closeModal;
  document.getElementById("modal-backdrop").onclick = (e) => {
    if (e.target.id === "modal-backdrop") closeModal();
  };
  document.getElementById("propose-form").onsubmit = (e) => {
    e.preventDefault();
    state.modal.message = e.target.message.value.trim();
    submitSwapProposal(loop, state.modal.message);
  };
}

function render() {
  const root = document.getElementById("app");
  if (state.loading) {
    root.innerHTML = `<div class="loading-screen">Loading LoopMates…</div>`;
    return;
  }
  if (!state.user) {
    root.innerHTML = renderLanding();
    bindLandingEvents();
    return;
  }
  let body = "";
  if (state.activeTab === "matches") body = renderMatchesTab();
  else if (state.activeTab === "skills") body = renderSkillsTab();
  else if (state.activeTab === "inbox") body = renderInboxTab();
  else if (state.activeTab === "explore") body = renderExploreTab();
  else if (state.activeTab === "profile") body = renderProfileTab();

  root.innerHTML = `${renderNavbar()}<main class="container main-content">${body}</main>`;
  bindAppEvents();
  renderModal();
}

function bindCommonEvents() {
  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) themeBtn.onclick = toggleTheme;

  // Clicking any avatar node or student card opens quick profile preview modal
  document.querySelectorAll("[data-student-id]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      openStudentModal(el.getAttribute("data-student-id"));
    });
  });
}

function bindLandingEvents() {
  bindCommonEvents();

  document.querySelectorAll("[data-preview-mode]").forEach((btn) => {
    btn.onclick = () => {
      state.previewMode = btn.dataset.previewMode;
      render();
    };
  });

  document.querySelectorAll("[data-auth-mode]").forEach((btn) => {
    btn.onclick = () => {
      state.authMode = btn.dataset.authMode;
      state.authError = "";
      render();
    };
  });

  document.querySelectorAll("[data-demo-email]").forEach((btn) => {
    btn.onclick = () => loginWith(btn.dataset.demoEmail, "loopmates123");
  });

  const loginForm = document.getElementById("login-form");
  if (loginForm) {
    loginForm.onsubmit = (e) => {
      e.preventDefault();
      loginWith(e.target.email.value.trim(), e.target.password.value);
    };
  }

  const regForm = document.getElementById("register-form");
  if (regForm) {
    syncYearSelect("reg-major", "reg-year", "reg-year-hint");
    regForm.onsubmit = async (e) => {
      e.preventDefault();
      state.authError = "";
      try {
        await api("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            name: e.target.name.value.trim(),
            email: e.target.email.value.trim(),
            password: e.target.password.value,
            major: e.target.major.value.trim() || "Undeclared",
            year: e.target.year.value,
            campus: e.target.campus.value.trim() || "Main Campus",
          }),
        });
        const me = await api("/api/auth/me");
        state.user = me.user;
        state.activeTab = "skills";
        await refreshAuthedData();
        toast("Account created! Add a few skills to unlock loops.", "success");
        render();
      } catch (err) {
        state.authError = err.message;
        render();
      }
    };
  }
}

function bindAppEvents() {
  bindCommonEvents();

  document.querySelectorAll("[data-tab]").forEach((el) => {
    el.onclick = () => {
      state.activeTab = el.dataset.tab;
      render();
      window.scrollTo({ top: 0, behavior: "instant" });
    };
  });
  const logoutBtn = document.getElementById("logout-btn");
  if (logoutBtn) logoutBtn.onclick = logout;

  document.querySelectorAll("[data-match-filter]").forEach((btn) => {
    btn.onclick = () => {
      state.matchFilter = btn.dataset.matchFilter;
      render();
    };
  });
  const matchSearch = document.getElementById("match-search");
  if (matchSearch) {
    matchSearch.oninput = (e) => {
      state.matchSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const next = document.getElementById("match-search");
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    };
  }
  const clearMatch = document.getElementById("clear-match-filter");
  if (clearMatch) {
    clearMatch.onclick = () => {
      state.matchFilter = "all";
      state.matchSearch = "";
      render();
    };
  }

  const allKnownLoops = [...state.matches.direct, ...state.matches.three_way, ...state.explore.direct, ...state.explore.three_way];
  document.querySelectorAll("[data-propose-key]").forEach((btn) => {
    btn.onclick = () => {
      const loop = allKnownLoops.find((l) => l.loop_key === btn.dataset.proposeKey);
      if (loop) openProposeModal(loop);
    };
  });
  document.querySelectorAll("[data-open-swap]").forEach((btn) => {
    btn.onclick = () => {
      const id = Number(btn.dataset.openSwap);
      state.activeTab = "inbox";
      state.inboxFilter = "all";
      state.openThreads.add(id);
      render();
      setTimeout(() => document.getElementById(`swap-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 40);
    };
  });

  document.querySelectorAll("[data-skill-type]").forEach((btn) => {
    btn.onclick = () => {
      state.skillType = btn.dataset.skillType;
      render();
    };
  });
  document.querySelectorAll("[data-quick-name]").forEach((btn) => {
    btn.onclick = () => {
      const nameInput = document.getElementById("skill-name");
      const catSelect = document.getElementById("skill-category");
      if (nameInput) nameInput.value = btn.dataset.quickName;
      if (catSelect) catSelect.value = btn.dataset.quickCat;
      nameInput?.focus();
    };
  });
  const addSkillForm = document.getElementById("add-skill-form");
  if (addSkillForm) {
    addSkillForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const res = await api("/api/skills", {
          method: "POST",
          body: JSON.stringify({
            name: e.target.name.value.trim(),
            category: e.target.category.value,
            level: e.target.level.value,
            description: e.target.description.value.trim(),
            type: state.skillType,
          }),
        });
        await refreshAuthedData();
        if (res.unlocked_loops > 0) {
          launchConfetti();
          toast(
            `Added "${res.skill.name}" — unlocked ${res.unlocked_loops} new loop${res.unlocked_loops > 1 ? "s" : ""}!`,
            "success"
          );
        } else {
          toast(`Added "${res.skill.name}"!`, "success");
        }
        render();
      } catch (err) {
        toast(err.message, "error");
      }
    };
  }
  document.querySelectorAll("[data-delete-skill]").forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(`/api/skills/${btn.dataset.deleteSkill}`, { method: "DELETE" });
        await refreshAuthedData();
        toast("Skill removed.");
        render();
      } catch (err) {
        toast(err.message, "error");
      }
    };
  });

  document.querySelectorAll("[data-inbox-filter]").forEach((btn) => {
    btn.onclick = () => {
      state.inboxFilter = btn.dataset.inboxFilter;
      render();
    };
  });
  document.querySelectorAll("[data-toggle-thread]").forEach((btn) => {
    btn.onclick = () => {
      const id = Number(btn.dataset.toggleThread);
      if (state.openThreads.has(id)) state.openThreads.delete(id);
      else state.openThreads.add(id);
      render();
    };
  });
  document.querySelectorAll("[data-respond-swap]").forEach((btn) => {
    btn.onclick = () => respondToSwap(Number(btn.dataset.respondSwap), btn.dataset.decision);
  });
  document.querySelectorAll("[data-complete-swap]").forEach((btn) => {
    btn.onclick = () => completeSwap(Number(btn.dataset.completeSwap));
  });
  document.querySelectorAll("[data-msg-form]").forEach((form) => {
    form.onsubmit = (e) => {
      e.preventDefault();
      const text = e.target.body.value.trim();
      if (text) sendMessage(Number(form.dataset.msgForm), text);
    };
  });

  document.querySelectorAll("[data-explore-filter]").forEach((btn) => {
    btn.onclick = () => {
      state.exploreFilter = btn.dataset.exploreFilter;
      render();
    };
  });
  const exploreSearch = document.getElementById("explore-search");
  if (exploreSearch) {
    exploreSearch.oninput = (e) => {
      state.exploreSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const next = document.getElementById("explore-search");
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    };
  }

  document.querySelectorAll("[data-color]").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll("[data-color]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("prof-color").value = btn.dataset.color;
      // Live-preview the new avatar color right inside the profile diagram
      const diagramAvatar = document.getElementById("profile-diagram-avatar");
      if (diagramAvatar) diagramAvatar.setAttribute("fill", btn.dataset.color);
    };
  });
  const profileForm = document.getElementById("profile-form");
  if (profileForm) {
    syncYearSelect("prof-major", "prof-year", "prof-year-hint");
    profileForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const res = await api("/api/profile", {
          method: "PUT",
          body: JSON.stringify({
            name: e.target.name.value.trim(),
            major: e.target.major.value.trim(),
            year: e.target.year.value,
            campus: e.target.campus.value.trim(),
            availability: e.target.availability.value.trim(),
            bio: e.target.bio.value.trim(),
            avatar_color: e.target.avatar_color.value,
          }),
        });
        state.user = res.user;
        await refreshAuthedData();
        toast("Profile updated!", "success");
        render();
      } catch (err) {
        toast(err.message, "error");
      }
    };
  }
  document.querySelectorAll("[data-switch-email]").forEach((btn) => {
    btn.onclick = () => switchDemoAccount(btn.dataset.switchEmail);
  });
}

// Close any open modal when pressing Escape
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.modal) closeModal();
});

boot();
