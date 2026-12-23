/**
 * frontend/diagrams.js — Small UI helpers + the Personal Skill Map diagram
 * shown on the User Profile page (adapts automatically to Light & Dark mode).
 */

(function () {
  function esc(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function initials(name) {
    return String(name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || "")
      .join("")
      .toUpperCase();
  }

  function firstName(name) {
    return String(name || "Student").trim().split(/\s+/)[0];
  }

  function shortLabel(text, maxLen = 15) {
    const s = String(text || "").trim();
    return s.length > maxLen ? s.slice(0, maxLen - 1) + "…" : s;
  }

  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  /** Tiny circular progress ring used next to "92% match". */
  function renderScoreRing(score) {
    const pct = Math.max(0, Math.min(100, Number(score) || 0));
    const r = 8;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - pct / 100);
    const stroke = pct >= 88 ? "var(--teal)" : pct >= 76 ? "var(--cobalt)" : "var(--coral)";
    return `
      <svg class="score-ring" viewBox="0 0 22 22" aria-hidden="true">
        <circle cx="11" cy="11" r="${r}" fill="none" stroke="var(--border-strong)" stroke-width="2.6" opacity="0.55" />
        <circle cx="11" cy="11" r="${r}" fill="none" stroke="${stroke}" stroke-width="2.6"
                stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
                transform="rotate(-90 11 11)" />
      </svg>
    `;
  }

  /**
   * Draw the student's personal skill hub diagram for the Profile tab:
   *   [Can Teach skills]  ←──  (YOU)  ←──  [Want to Learn skills]
   */
  function renderProfileDiagram(user, skills, counts) {
    const teach = (skills?.teach || []).slice(0, 5);
    const learn = (skills?.learn || []).slice(0, 5);
    const maxRows = Math.max(1, teach.length, learn.length);
    const rowGap = 42;
    const padY = 44;
    const height = Math.max(190, padY * 2 + (maxRows - 1) * rowGap + 24);
    const width = 680;
    const cx = width / 2;
    const cy = height / 2 + 6;
    const uid = `pm-${Math.random().toString(36).slice(2, 8)}`;

    const dark = isDark();
    const teal = dark ? "#35C6A3" : "#12856D";
    const tealBg = dark ? "#183630" : "#E4F7F2";
    const coral = dark ? "#F58B59" : "#DD6632";
    const coralBg = dark ? "#3D261B" : "#FDEDE4";
    const labelColor = dark ? "#ADB6AF" : "#58605A";
    const nameColor = dark ? "#F1F3EF" : "#181D1A";
    const ringColor = dark ? "#181E1B" : "#FFFFFF";
    const userColor = user?.avatar_color || "#3157D5";

    const getY = (idx, count) => {
      if (count <= 1) return cy;
      const span = (count - 1) * rowGap;
      return cy - span / 2 + idx * rowGap;
    };

    const pillW = 148;
    const pillH = 30;
    const leftX = 112;
    const rightX = width - 112;

    const teachNodes = teach.length
      ? teach
          .map((s, i) => {
            const y = getY(i, teach.length);
            const sx = cx - 34;
            const ex = leftX + pillW / 2 + 4;
            return `
              <g>
                <path d="M ${sx} ${cy} C ${cx - 88} ${cy}, ${ex + 46} ${y}, ${ex} ${y}"
                      fill="none" stroke="${teal}" stroke-width="2" stroke-linecap="round"
                      opacity="0.72" marker-end="url(#arr-t-${uid})" />
                <rect x="${leftX - pillW / 2}" y="${y - pillH / 2}" width="${pillW}" height="${pillH}"
                      rx="15" fill="${tealBg}" stroke="${teal}" stroke-width="1.4" />
                <text x="${leftX}" y="${y + 4.5}" text-anchor="middle"
                      font-size="12" font-weight="700" fill="${teal}"
                      font-family="Plus Jakarta Sans, sans-serif">${esc(shortLabel(s.name, 16))}</text>
              </g>
            `;
          })
          .join("")
      : `<text x="${leftX}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="600" fill="${labelColor}" font-family="Plus Jakarta Sans, sans-serif">No teach skills yet</text>`;

    const learnNodes = learn.length
      ? learn
          .map((s, i) => {
            const y = getY(i, learn.length);
            const sx = rightX - pillW / 2 - 2;
            const ex = cx + 36;
            return `
              <g>
                <path d="M ${sx} ${y} C ${sx - 46} ${y}, ${cx + 88} ${cy}, ${ex} ${cy}"
                      fill="none" stroke="${coral}" stroke-width="2" stroke-linecap="round"
                      opacity="0.72" marker-end="url(#arr-c-${uid})" />
                <rect x="${rightX - pillW / 2}" y="${y - pillH / 2}" width="${pillW}" height="${pillH}"
                      rx="15" fill="${coralBg}" stroke="${coral}" stroke-width="1.4" />
                <text x="${rightX}" y="${y + 4.5}" text-anchor="middle"
                      font-size="12" font-weight="700" fill="${coral}"
                      font-family="Plus Jakarta Sans, sans-serif">${esc(shortLabel(s.name, 16))}</text>
              </g>
            `;
          })
          .join("")
      : `<text x="${rightX}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="600" fill="${labelColor}" font-family="Plus Jakarta Sans, sans-serif">No learn skills yet</text>`;

    const totalLoops = (counts?.direct_matches || 0) + (counts?.three_way_matches || 0);

    return `
      <svg class="profile-diagram-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Your personal skill map diagram">
        <defs>
          <marker id="arr-t-${uid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,1 L9,5 L0,9 z" fill="${teal}" />
          </marker>
          <marker id="arr-c-${uid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,1 L9,5 L0,9 z" fill="${coral}" />
          </marker>
        </defs>

        <!-- Column headings -->
        <text x="${leftX}" y="22" text-anchor="middle" font-size="11" font-weight="800" letter-spacing="0.06em"
              fill="${teal}" font-family="Plus Jakarta Sans, sans-serif">CAN TEACH (${skills?.teach?.length || 0})</text>
        <text x="${rightX}" y="22" text-anchor="middle" font-size="11" font-weight="800" letter-spacing="0.06em"
              fill="${coral}" font-family="Plus Jakarta Sans, sans-serif">WANT TO LEARN (${skills?.learn?.length || 0})</text>

        ${teachNodes}
        ${learnNodes}

        <!-- Center student node -->
        <circle cx="${cx}" cy="${cy}" r="34" fill="${esc(userColor)}" opacity="0.16" />
        <circle cx="${cx}" cy="${cy}" r="28" fill="${esc(userColor)}" stroke="${ringColor}" stroke-width="3" id="profile-diagram-avatar" />
        <text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="15" font-weight="800"
              fill="#FFFFFF" font-family="Plus Jakarta Sans, sans-serif">${esc(initials(user?.name))}</text>
        <text x="${cx}" y="${cy + 47}" text-anchor="middle" font-size="12.5" font-weight="800"
              fill="${nameColor}" font-family="Plus Jakarta Sans, sans-serif">${esc(firstName(user?.name))}</text>
        <text x="${cx}" y="${cy + 63}" text-anchor="middle" font-size="10.5" font-weight="600"
              fill="${labelColor}" font-family="Plus Jakarta Sans, sans-serif">${totalLoops} loop${totalLoops === 1 ? "" : "s"} found</text>
      </svg>
    `;
  }

  window.LoopDiagrams = { renderScoreRing, renderProfileDiagram, esc, initials, firstName };
})();
