import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildEmbeddedFontCss } from "./lib/fonts.mjs";
import { renderIcon } from "./lib/icons.mjs";
import { buildNameGrid } from "./lib/pixel-font.mjs";
import { buildPortraitMatrix } from "./lib/portrait.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(__dirname, "config.json");
const DATA_PATH = path.join(__dirname, "data", "github.json");
const CARDS_DIR = path.join(__dirname, "cards");
const README_PATH = path.join(ROOT, "README.md");

const CYCLE_SEC = 12;

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function shortHash(text) {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 7);
}

function createRng(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text || "").trim().split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  } else if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > maxChars - 1 ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
  }
  return lines;
}

function formatDateRange(start, end) {
  if (!start || !end) return "—";
  const fmt = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${months[(m || 1) - 1]} ${d}, ${y}`;
  };
  return start === end ? fmt(start) : `${fmt(start)} - ${fmt(end)}`;
}

function buildSampleData(config) {
  const rng = createRng(`${config.username}-sample-calendar`);
  const end = new Date("2026-12-15T00:00:00Z");
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 370);
  // Align to Sunday
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());

  const weeks = [];
  const levels = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"];
  let total = 0;

  for (let w = 0; w < 53; w += 1) {
    const contributionDays = [];
    for (let d = 0; d < 7; d += 1) {
      const cur = new Date(start);
      cur.setUTCDate(start.getUTCDate() + w * 7 + d);
      const iso = cur.toISOString().slice(0, 10);
      // Plant a visible 16-day longest streak around weeks 30..32
      const inHighlightStreak = (w === 30 && d >= 2) || w === 31 || (w === 32 && d <= 3);
      let levelIdx = 0;
      if (inHighlightStreak) {
        levelIdx = 2 + Math.floor(rng() * 3);
      } else {
        const r = rng();
        if (r > 0.72) levelIdx = 4;
        else if (r > 0.56) levelIdx = 3;
        else if (r > 0.40) levelIdx = 2;
        else if (r > 0.25) levelIdx = 1;
      }
      const count = levelIdx === 0 ? 0 : levelIdx * 2 + Math.floor(rng() * 2);
      total += count;
      contributionDays.push({
        date: iso,
        contributionCount: count,
        contributionLevel: levels[levelIdx],
      });
    }
    weeks.push({ contributionDays });
  }

  const days = weeks.flatMap((w) => w.contributionDays);
  const longestStart = weeks[30].contributionDays[2].date;
  const longestEnd = weeks[32].contributionDays[3].date;
  const curStart = days[days.length - 5].date;
  const curEnd = days[days.length - 1].date;

  return {
    isSample: true,
    stats: {
      commits: 342,
      prs: 24,
      issues: 11,
      stars: 9,
      repos: 18,
      followers: 12,
    },
    languages: [
      { name: "Python", color: "#3572A5", percent: 41 },
      { name: "TypeScript", color: "#3178C6", percent: 26 },
      { name: "Java", color: "#B07219", percent: 17 },
      { name: "JavaScript", color: "#F1E05A", percent: 10 },
      { name: "Other", color: "#8B949E", percent: 6 },
    ],
    calendar: {
      totalContributions: total,
      weeks,
      currentStreak: { count: 5, start: curStart, end: curEnd },
      longestStreak: { count: 16, start: longestStart, end: longestEnd },
    },
  };
}

function cardHeader(title, subtitle, palette, { x = 36, y = 40, width = 1280, isSample = false } = {}) {
  const accent = "#E1141A";
  const parts = [
    `<rect x="${x}" y="${y - 11}" width="11" height="11" rx="2.5" fill="${accent}"/>`,
    `<text x="${x + 21}" y="${y}" font-size="18" font-weight="700" fill="${palette.text}">${esc(title)}</text>`,
    `<text x="${x + 21 + title.length * 11 + 14}" y="${y}" font-size="14" font-weight="400" fill="${palette.muted}">${esc(subtitle)}</text>`,
  ];
  if (isSample) {
    const badgeW = 104;
    const bx = width - x - badgeW;
    parts.push(
      `<rect x="${bx}" y="${y - 16}" width="${badgeW}" height="22" rx="6" fill="${palette.tile}" stroke="${palette.border}" stroke-width="1"/>`,
      `<text x="${bx + badgeW / 2}" y="${y - 1}" text-anchor="middle" font-size="11" font-weight="400" fill="${palette.muted}">Sample data</text>`
    );
  }
  return parts.join("\n  ");
}

async function wrapSvg({ width, height, label, palette, regularChars, boldChars, extraCss, body }) {
  const fontCss = await buildEmbeddedFontCss(regularChars, boldChars);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}">
  <title>${esc(label)}</title>
  <style>
    ${fontCss}
    text { font-family: 'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace; }
    .sq-pop { transform-box: fill-box; transform-origin: center; animation: sqPop ${CYCLE_SEC}s cubic-bezier(0.22, 1, 0.36, 1) infinite both; }
    @keyframes sqPop {
      0% { opacity: 0; transform: scale(0.5); }
      4% { opacity: 1; transform: scale(1.06); }
      6.5% { opacity: 1; transform: scale(1); }
      81% { opacity: 1; transform: scale(1); }
      86% { opacity: 0; transform: scale(0.65); }
      100% { opacity: 0; transform: scale(0.5); }
    }
    ${extraCss}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  </style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="${palette.card}" stroke="${palette.border}" stroke-width="1"/>
  ${body}
</svg>
`;
}

async function renderHeaderCard(config, portraitMatrix, mode) {
  const palette = config.theme[mode];
  const width = 1280;
  const height = 420;
  const { grid, rows, cols } = buildNameGrid(config.headerName);
  const rng = createRng(`${config.username}-header-${mode}`);

  // Left 40x40 portrait mosaic
  const pX = 36;
  const pY = 30;
  const pPitch = 9;
  const pSize = 7.4;
  const portraitCells = [];
  for (let r = 0; r < 40; r += 1) {
    for (let c = 0; c < 40; c += 1) {
      const x = pX + c * pPitch;
      const y = pY + r * pPitch;
      portraitCells.push(
        `<rect x="${x}" y="${y}" width="${pSize}" height="${pSize}" rx="1.8" fill="${palette.squares[0]}"/>`
      );
      const val = portraitMatrix[r][c];
      if (val > 0) {
        const shadeIdx = mode === "dark" ? val : 7 - val;
        const fill = palette.portrait[shadeIdx];
        const delay = (((r + c) / 78) * 1.25).toFixed(3);
        portraitCells.push(
          `<rect class="sq-pop" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${pSize}" height="${pSize}" rx="1.8" fill="${fill}"/>`
        );
      }
    }
  }

  // Right 5x7 pixel-font name grid
  const availW = 810;
  const pitch = Math.floor(availW / cols);
  const gap = Math.max(3, Math.round(pitch * 0.18));
  const cellSize = pitch - gap;
  const nX = 432;
  const nY = 48;
  const nameColor = mode === "dark" ? "#EA262C" : "#D91B21";
  const nameHighlight = mode === "dark" ? "#FF7578" : "#FF5A5E";

  const nameCells = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = nX + c * pitch;
      const y = nY + r * pitch;
      nameCells.push(
        `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3.2" fill="${palette.squares[0]}"/>`
      );
      // Seeded random contribution squares visible briefly before the name resolves
      const rnd = rng();
      if (rnd > 0.62) {
        const shade = rnd > 0.86 ? palette.squares[2] : palette.squares[1];
        const rDelay = ((c * 0.01 + r * 0.012)).toFixed(3);
        nameCells.push(
          `<rect class="rnd-sq" style="animation-delay:${rDelay}s" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3.2" fill="${shade}"/>`
        );
      }
      if (grid[r][c]) {
        const lDelay = (0.45 + c * 0.028 + r * 0.01).toFixed(3);
        const sDelay = (1.55 + c * 0.025).toFixed(3);
        nameCells.push(
          `<rect class="name-sq" style="animation-delay:${lDelay}s" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3.2" fill="${nameColor}"/>`,
          `<rect class="name-sweep" style="animation-delay:${sDelay}s" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3.2" fill="${nameHighlight}"/>`
        );
      }
    }
  }

  const textY = nY + rows * pitch + 50;
  const roleBlock = `
    <text x="${nX}" y="${textY}" font-size="21" font-weight="700" fill="${palette.text}">${esc(config.role)}</text>
    <rect x="${nX}" y="${textY + 25}" width="10" height="10" rx="2.5" fill="#E1141A"/>
    <text x="${nX + 20}" y="${textY + 35}" font-size="16" font-weight="400" fill="${palette.muted}">${esc(config.location)}</text>
  `;

  const extraCss = `
    .rnd-sq { animation: rndFade ${CYCLE_SEC}s ease-in-out infinite both; }
    @keyframes rndFade {
      0% { opacity: 0.9; }
      7% { opacity: 0.9; }
      14% { opacity: 0; }
      86% { opacity: 0; }
      92% { opacity: 0.9; }
      100% { opacity: 0.9; }
    }
    .name-sq { transform-box: fill-box; transform-origin: center; animation: nameBuild ${CYCLE_SEC}s cubic-bezier(0.22, 1, 0.36, 1) infinite both; }
    @keyframes nameBuild {
      0% { opacity: 0; transform: scale(0.5); }
      5% { opacity: 1; transform: scale(1.06); }
      7.5% { opacity: 1; transform: scale(1); }
      81% { opacity: 1; transform: scale(1); }
      85% { opacity: 0; transform: scale(0.65); }
      100% { opacity: 0; transform: scale(0.5); }
    }
    .name-sweep { animation: lightSweep ${CYCLE_SEC}s ease-in-out infinite both; opacity: 0; }
    @keyframes lightSweep {
      0%, 10% { opacity: 0; }
      14% { opacity: 0.85; }
      20% { opacity: 0.15; }
      80% { opacity: 0.12; }
      85% { opacity: 0; }
      100% { opacity: 0; }
    }
  `;

  return wrapSvg({
    width,
    height,
    label: `${config.headerName} — ${config.role}`,
    palette,
    regularChars: config.location,
    boldChars: config.role,
    extraCss,
    body: `${portraitCells.join("\n  ")}\n  ${nameCells.join("\n  ")}\n  ${roleBlock}`,
  });
}

async function renderAboutCard(config, mode) {
  const palette = config.theme[mode];
  const width = 1280;
  const rows = config.about;
  const rowStep = 44;
  const startY = 92;
  const height = startY + (rows.length - 1) * rowStep + 46;
  const branchX = 58;
  const lineLen = (rows.length - 1) * rowStep;
  const accentBright = mode === "dark" ? "#FF5A5E" : "#E1141A";

  const regularStrings = ["git log --graph", "(HEAD -> main)"];
  const boldStrings = ["about"];

  const commitRows = rows.map((entry, idx) => {
    const y = startY + idx * rowStep;
    const hash = shortHash(`${entry.message}:${entry.date}:${idx}`);
    regularStrings.push(hash, entry.message, entry.date);
    const delay = (idx * 0.22).toFixed(2);
    const node =
      idx === 0
        ? `<circle cx="${branchX}" cy="${y - 5}" r="5.5" fill="${palette.card}" stroke="#E1141A" stroke-width="2.5"/>`
        : `<circle cx="${branchX}" cy="${y - 5}" r="4.5" fill="#E1141A"/>`;

    const headBadge =
      idx === 0
        ? `<text x="164" y="${y}" font-size="14.5" font-weight="400" fill="${accentBright}">(HEAD -&gt; main)</text>`
        : "";
    const msgX = idx === 0 ? 298 : 164;

    return `
    <g class="commit-row" style="animation-delay:${delay}s">
      ${node}
      <text x="84" y="${y}" font-size="14.5" font-weight="400" fill="${palette.muted}">${hash}</text>
      ${headBadge}
      <text x="${msgX}" y="${y}" font-size="14.5" font-weight="400" fill="${palette.text}">${esc(entry.message)}</text>
      <text x="1244" y="${y}" text-anchor="end" font-size="14" font-weight="400" fill="${palette.muted}">${esc(entry.date)}</text>
    </g>`;
  });

  const extraCss = `
    .branch-line { stroke-dasharray: ${lineLen}; stroke-dashoffset: 0; animation: branchDraw ${CYCLE_SEC}s ease-out infinite both; }
    @keyframes branchDraw {
      0% { stroke-dashoffset: ${lineLen}; opacity: 0.3; }
      14% { stroke-dashoffset: 0; opacity: 1; }
      82% { stroke-dashoffset: 0; opacity: 1; }
      87% { stroke-dashoffset: ${lineLen}; opacity: 0; }
      100% { stroke-dashoffset: ${lineLen}; opacity: 0; }
    }
    .commit-row { animation: rowReveal ${CYCLE_SEC}s ease-out infinite both; }
    @keyframes rowReveal {
      0% { opacity: 0; transform: translateX(-8px); }
      4.5% { opacity: 1; transform: translateX(0); }
      82% { opacity: 1; transform: translateX(0); }
      86.5% { opacity: 0; transform: translateX(-4px); }
      100% { opacity: 0; transform: translateX(-8px); }
    }
  `;

  const body = `
    ${cardHeader("about", "git log --graph", palette, { width })}
    <line class="branch-line" x1="${branchX}" y1="${startY - 5}" x2="${branchX}" y2="${startY - 5 + lineLen}" stroke="#E1141A" stroke-width="2.2" stroke-linecap="round"/>
    ${commitRows.join("")}
  `;

  return wrapSvg({
    width,
    height,
    label: "About Kushal Gupta (git log)",
    palette,
    regularChars: regularStrings.join(""),
    boldChars: boldStrings.join(""),
    extraCss,
    body,
  });
}

async function renderStackCard(config, mode) {
  const palette = config.theme[mode];
  const width = 1280;
  const cols = 8;
  const tileW = 137;
  const tileH = 124;
  const gap = 16;
  const startX = 36;
  const startY = 72;
  const rowsCount = Math.ceil(config.stack.length / cols);
  const height = startY + rowsCount * tileH + (rowsCount - 1) * gap + 32;

  const regularStrings = [`ls ~/stack | wc -l  ${config.stack.length}`];
  const tiles = config.stack.map((item, idx) => {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const x = startX + col * (tileW + gap);
    const y = startY + row * (tileH + gap);
    const delay = (idx * 0.085).toFixed(3);
    regularStrings.push(item.name);

    const icon = renderIcon(item.slug, {
      x: x + (tileW - 42) / 2,
      y: y + 24,
      size: 42,
      mode,
      textColor: palette.text,
    });

    return `
    <g class="stack-tile" style="animation-delay:${delay}s">
      <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${palette.tile}" stroke="${palette.border}" stroke-width="1"/>
      ${icon}
      <text x="${x + tileW / 2}" y="${y + 98}" text-anchor="middle" font-size="13" font-weight="400" fill="${palette.text}">${esc(item.name)}</text>
    </g>`;
  });

  const extraCss = `
    .stack-tile { transform-box: fill-box; transform-origin: center; animation: tileFlip ${CYCLE_SEC}s cubic-bezier(0.22, 1, 0.36, 1) infinite both; }
    @keyframes tileFlip {
      0% { opacity: 0; transform: scaleX(0.08); }
      5% { opacity: 1; transform: scaleX(1.03); }
      7.5% { opacity: 1; transform: scaleX(1); }
      81% { opacity: 1; transform: scaleX(1); }
      86% { opacity: 0; transform: scaleX(0.08); }
      100% { opacity: 0; transform: scaleX(0.08); }
    }
  `;

  return wrapSvg({
    width,
    height,
    label: `Tech stack (${config.stack.length} tools)`,
    palette,
    regularChars: regularStrings.join(""),
    boldChars: "stack",
    extraCss,
    body: `${cardHeader("stack", `ls ~/stack | wc -l  ${config.stack.length}`, palette, { width })}\n${tiles.join("")}`,
  });
}

async function renderStatsCard(config, data, mode) {
  const palette = config.theme[mode];
  const width = 630;
  const height = 340;
  const metrics = [
    { label: "Commits", value: data.stats.commits },
    { label: "PRs", value: data.stats.prs },
    { label: "Issues", value: data.stats.issues },
    { label: "Stars", value: data.stats.stars },
    { label: "Repos", value: data.stats.repos },
  ];

  const maxBlocks = 9;
  const maxRef = Math.max(500, ...metrics.map((m) => m.value));
  const blockW = 54;
  const blockH = 15;
  const blockPitch = 19;
  const baseLineY = 278;
  const colPitch = 114;
  const firstCenterX = 87;

  const regularStrings = ["gh api graphql", "Sample data"];
  const boldStrings = ["stats"];
  const towers = [];

  metrics.forEach((m, colIdx) => {
    regularStrings.push(m.label);
    boldStrings.push(String(m.value));
    const cx = firstCenterX + colIdx * colPitch;
    const bx = cx - blockW / 2;
    const count =
      m.value <= 0
        ? 0
        : Math.min(maxBlocks, Math.max(1, Math.round((Math.log10(m.value + 1) / Math.log10(maxRef + 1)) * maxBlocks)));

    if (count === 0) {
      const by = baseLineY - blockH;
      towers.push(
        `<rect x="${bx}" y="${by}" width="${blockW}" height="${blockH}" rx="3.5" fill="none" stroke="${palette.border}" stroke-dasharray="4 3" stroke-width="1.2"/>`
      );
      const valDelay = (colIdx * 0.1 + 0.15).toFixed(3);
      towers.push(
        `<text class="stat-num" style="animation-delay:${valDelay}s" x="${cx}" y="${by - 12}" text-anchor="middle" font-size="16" font-weight="700" fill="${palette.text}">${m.value}</text>`
      );
    } else {
      for (let b = 0; b < count; b += 1) {
        const by = baseLineY - (b + 1) * blockPitch + 4;
        const shadeIdx = Math.min(4, 1 + Math.floor((b / Math.max(1, maxBlocks - 1)) * 3.9));
        const fill = palette.squares[shadeIdx];
        const delay = (colIdx * 0.12 + b * 0.06).toFixed(3);
        towers.push(
          `<rect class="block-drop" style="animation-delay:${delay}s" x="${bx}" y="${by}" width="${blockW}" height="${blockH}" rx="3.5" fill="${fill}"/>`
        );
      }
      const topY = baseLineY - count * blockPitch + 4;
      const valDelay = (colIdx * 0.12 + count * 0.06 + 0.08).toFixed(3);
      towers.push(
        `<text class="stat-num" style="animation-delay:${valDelay}s" x="${cx}" y="${topY - 11}" text-anchor="middle" font-size="16" font-weight="700" fill="${palette.text}">${m.value}</text>`
      );
    }

    towers.push(
      `<text x="${cx}" y="306" text-anchor="middle" font-size="13" font-weight="400" fill="${palette.muted}">${esc(m.label)}</text>`
    );
  });

  const extraCss = `
    .block-drop { transform-box: fill-box; transform-origin: center; animation: blockDrop ${CYCLE_SEC}s cubic-bezier(0.22, 1, 0.36, 1) infinite both; }
    @keyframes blockDrop {
      0% { opacity: 0; transform: translateY(-18px) scale(0.85); }
      4.5% { opacity: 1; transform: translateY(1px) scale(1); }
      6.5% { opacity: 1; transform: translateY(0) scale(1); }
      81% { opacity: 1; transform: translateY(0) scale(1); }
      86% { opacity: 0; transform: translateY(8px) scale(0.85); }
      100% { opacity: 0; transform: translateY(-18px) scale(0.85); }
    }
    .stat-num { animation: numFade ${CYCLE_SEC}s ease-out infinite both; }
    @keyframes numFade {
      0% { opacity: 0; transform: translateY(-6px); }
      4% { opacity: 1; transform: translateY(0); }
      81% { opacity: 1; transform: translateY(0); }
      86% { opacity: 0; }
      100% { opacity: 0; }
    }
  `;

  return wrapSvg({
    width,
    height,
    label: "GitHub stats towers",
    palette,
    regularChars: regularStrings.join(""),
    boldChars: boldStrings.join(""),
    extraCss,
    body: `${cardHeader("stats", "gh api graphql", palette, { x: 28, width, isSample: data.isSample })}\n${towers.join("\n  ")}`,
  });
}

async function renderLanguagesCard(config, data, mode) {
  const palette = config.theme[mode];
  const width = 630;
  const height = 340;
  const langs = data.languages.length
    ? data.languages
    : [{ name: "Code", color: "#E1141A", percent: 100 }];

  // Expand into 100 cells
  const cells = [];
  for (const lang of langs) {
    for (let i = 0; i < lang.percent && cells.length < 100; i += 1) {
      cells.push(lang.color);
    }
  }
  while (cells.length < 100) cells.push(palette.squares[1]);

  const gX = 28;
  const gY = 82;
  const pitch = 22;
  const sqSize = 18;
  const squaresSvg = [];
  for (let i = 0; i < 100; i += 1) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gX + c * pitch;
    const y = gY + r * pitch;
    const delay = (i * 0.013).toFixed(3);
    squaresSvg.push(
      `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="3.5" fill="${palette.squares[0]}"/>`,
      `<rect class="sq-pop" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="3.5" fill="${cells[i]}"/>`
    );
  }

  const regularStrings = ["10x10 · 1% / sq", "Sample data"];
  const boldStrings = ["languages"];
  const legendStartY = 104;
  const rowGap = 38;
  const legendSvg = langs.map((lang, idx) => {
    const ly = legendStartY + idx * rowGap;
    const pctStr = `${lang.percent}%`;
    regularStrings.push(pctStr);
    boldStrings.push(lang.name);
    const delay = (idx * 0.14).toFixed(2);
    return `
    <g class="legend-row" style="animation-delay:${delay}s">
      <rect x="278" y="${ly - 12}" width="14" height="14" rx="3.5" fill="${lang.color}"/>
      <text x="304" y="${ly}" font-size="14.5" font-weight="700" fill="${palette.text}">${esc(lang.name)}</text>
      <text x="602" y="${ly}" text-anchor="end" font-size="14" font-weight="400" fill="${palette.muted}">${pctStr}</text>
    </g>`;
  });

  const extraCss = `
    .legend-row { animation: legFade ${CYCLE_SEC}s ease-out infinite both; }
    @keyframes legFade {
      0% { opacity: 0; transform: translateX(8px); }
      5% { opacity: 1; transform: translateX(0); }
      81% { opacity: 1; transform: translateX(0); }
      86% { opacity: 0; }
      100% { opacity: 0; }
    }
  `;

  return wrapSvg({
    width,
    height,
    label: "Top languages 10x10 breakdown",
    palette,
    regularChars: regularStrings.join(""),
    boldChars: boldStrings.join(""),
    extraCss,
    body: `${cardHeader("languages", "10x10 · 1% / sq", palette, { x: 28, width, isSample: data.isSample })}\n${squaresSvg.join("\n  ")}\n${legendSvg.join("")}`,
  });
}

async function renderStreakCard(config, data, mode) {
  const palette = config.theme[mode];
  const width = 1280;
  const height = 310;
  const weeks = data.calendar.weeks.slice(-53);
  const { totalContributions, currentStreak, longestStreak } = data.calendar;

  const levelMap = {
    NONE: 0,
    FIRST_QUARTILE: 1,
    SECOND_QUARTILE: 2,
    THIRD_QUARTILE: 3,
    FOURTH_QUARTILE: 4,
  };

  const calX = 74;
  const calY = 92;
  const pitch = 16;
  const sqSize = 12.5;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const regularStrings = ["53w · longest highlight", "Sample data", "Mon", "Wed", "Fri", "Less", "More", "Longest streak", ...months];
  const boldStrings = ["streak"];

  const monthLabels = [];
  let prevMonth = -1;
  const cells = [];
  let streakStep = 0;

  weeks.forEach((week, wIdx) => {
    const firstDay = week.contributionDays?.[0];
    if (firstDay?.date) {
      const m = parseInt(firstDay.date.slice(5, 7), 10) - 1;
      if (m !== prevMonth && wIdx < weeks.length - 1) {
        monthLabels.push(
          `<text x="${calX + wIdx * pitch}" y="${calY - 12}" font-size="11" font-weight="400" fill="${palette.muted}">${months[m]}</text>`
        );
        prevMonth = m;
      }
    }

    (week.contributionDays || []).forEach((day, dIdx) => {
      const x = calX + wIdx * pitch;
      const y = calY + dIdx * pitch;
      const lvl = levelMap[day.contributionLevel] ?? 0;
      const fill = palette.squares[lvl];
      const inLongest =
        longestStreak.start &&
        longestStreak.end &&
        day.date >= longestStreak.start &&
        day.date <= longestStreak.end &&
        day.contributionCount > 0;

      cells.push(
        `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${palette.squares[0]}"/>`
      );

      if (lvl > 0) {
        const delay = (wIdx * 0.018 + dIdx * 0.012).toFixed(3);
        cells.push(
          `<rect class="sq-pop" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${fill}"/>`
        );
      }

      if (inLongest) {
        const sDelay = (1.15 + streakStep * 0.055).toFixed(3);
        streakStep += 1;
        const streakColor = mode === "dark" ? "#FF6E72" : "#9A0B10";
        const ringColor = mode === "dark" ? "#FBF3EC" : "#E1141A";
        cells.push(
          `<rect class="streak-hit" style="animation-delay:${sDelay}s" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${streakColor}" stroke="${ringColor}" stroke-width="1"/>`
        );
      }
    });
  });

  const dayLabels = [
    { row: 1, text: "Mon" },
    { row: 3, text: "Wed" },
    { row: 5, text: "Fri" },
  ]
    .map(
      (d) =>
        `<text x="36" y="${calY + d.row * pitch + 10}" font-size="11" font-weight="400" fill="${palette.muted}">${d.text}</text>`
    )
    .join("\n  ");

  const statTiles = [
    {
      title: "Total Contributions",
      value: `${totalContributions}`,
      sub: "last 365 days",
      accent: false,
    },
    {
      title: "Current Streak",
      value: `${currentStreak.count}d`,
      sub: formatDateRange(currentStreak.start, currentStreak.end),
      accent: false,
    },
    {
      title: "Longest Streak",
      value: `${longestStreak.count}d`,
      sub: formatDateRange(longestStreak.start, longestStreak.end),
      accent: true,
    },
  ];

  const tileX = 950;
  const tileW = 294;
  const tileH = 62;
  const statSvg = statTiles.map((st, idx) => {
    const ty = 74 + idx * 72;
    regularStrings.push(st.title, st.sub);
    boldStrings.push(st.value);
    const borderColor = st.accent ? "#E1141A" : palette.border;
    const valColor = st.accent ? (mode === "dark" ? "#FF5A5E" : "#E1141A") : palette.text;
    return `
      <rect x="${tileX}" y="${ty}" width="${tileW}" height="${tileH}" rx="10" fill="${palette.tile}" stroke="${borderColor}" stroke-width="1"/>
      <text x="${tileX + 16}" y="${ty + 24}" font-size="12" font-weight="400" fill="${palette.muted}">${esc(st.title)}</text>
      <text x="${tileX + 16}" y="${ty + 48}" font-size="20" font-weight="700" fill="${valColor}">${esc(st.value)}</text>
      <text x="${tileX + tileW - 16}" y="${ty + 46}" text-anchor="end" font-size="11" font-weight="400" fill="${palette.muted}">${esc(st.sub)}</text>
    `;
  });

  const extraCss = `
    .streak-hit { transform-box: fill-box; transform-origin: center; animation: streakLight ${CYCLE_SEC}s ease-out infinite both; }
    @keyframes streakLight {
      0%, 6% { opacity: 0; transform: scale(0.7); }
      11% { opacity: 1; transform: scale(1.18); }
      15% { opacity: 1; transform: scale(1); }
      80% { opacity: 1; transform: scale(1); }
      85% { opacity: 0; }
      100% { opacity: 0; }
    }
  `;

  const legendY = calY + 7 * pitch + 24;
  const legendSq = palette.squares
    .map(
      (c, idx) =>
        `<rect x="${calX + 40 + idx * 17}" y="${legendY - 10}" width="12.5" height="12.5" rx="2.5" fill="${c}"/>`
    )
    .join("");
  const streakLegendColor = mode === "dark" ? "#FF6E72" : "#9A0B10";
  const streakLegendRing = mode === "dark" ? "#FBF3EC" : "#E1141A";
  const calendarLegend = `
    <text x="${calX}" y="${legendY}" font-size="11" font-weight="400" fill="${palette.muted}">Less</text>
    ${legendSq}
    <text x="${calX + 132}" y="${legendY}" font-size="11" font-weight="400" fill="${palette.muted}">More</text>
    <rect x="${calX + 190}" y="${legendY - 10}" width="12.5" height="12.5" rx="2.5" fill="${streakLegendColor}" stroke="${streakLegendRing}" stroke-width="1"/>
    <text x="${calX + 210}" y="${legendY}" font-size="11" font-weight="400" fill="${palette.muted}">Longest streak</text>
  `;

  return wrapSvg({
    width,
    height,
    label: "Contribution streak calendar",
    palette,
    regularChars: regularStrings.join(""),
    boldChars: boldStrings.join(""),
    extraCss,
    body: `${cardHeader("streak", "53w · longest highlight", palette, { width, isSample: data.isSample })}
    ${dayLabels}
    ${monthLabels.join("\n  ")}
    ${cells.join("\n  ")}
    ${calendarLegend}
    ${statSvg.join("")}`,
  });
}

async function renderProjectsHeadingCard(config, mode) {
  const palette = config.theme[mode];
  const width = 1280;
  const height = 68;
  return wrapSvg({
    width,
    height,
    label: "Featured projects",
    palette,
    regularChars: "ls ~/projects | head -n 4",
    boldChars: "projects",
    extraCss: "",
    body: cardHeader("projects", "ls ~/projects | head -n 4", palette, { width, y: 41 }),
  });
}

async function renderProjectCard(config, project, idx, mode) {
  const palette = config.theme[mode];
  const width = 630;
  const height = 216;
  const lines = wrapText(project.description, 54, 2);
  const regularStrings = [...lines, project.language, ...project.tags, "->"];
  const boldStrings = [project.name];
  const delay = (idx * 0.14).toFixed(2);

  const descSvg = lines
    .map(
      (line, lIdx) =>
        `<text x="28" y="${84 + lIdx * 23}" font-size="14" font-weight="400" fill="${palette.muted}">${esc(line)}</text>`
    )
    .join("\n  ");

  // Layout tag pills right-to-left
  let cursorX = width - 28;
  const tagParts = [];
  for (let t = project.tags.length - 1; t >= 0; t -= 1) {
    const tag = project.tags[t];
    const pillW = Math.max(54, tag.length * 8 + 20);
    cursorX -= pillW;
    tagParts.push(
      `<rect x="${cursorX}" y="156" width="${pillW}" height="26" rx="6" fill="${palette.tile}" stroke="${palette.border}" stroke-width="1"/>`,
      `<text x="${cursorX + pillW / 2}" y="173" text-anchor="middle" font-size="11.5" font-weight="400" fill="${palette.muted}">${esc(tag)}</text>`
    );
    cursorX -= 8;
  }

  const extraCss = `
    .proj-body { animation: projIn ${CYCLE_SEC}s ease-out infinite both; }
    @keyframes projIn {
      0% { opacity: 0; transform: translateY(6px); }
      5% { opacity: 1; transform: translateY(0); }
      82% { opacity: 1; transform: translateY(0); }
      87% { opacity: 0; transform: translateY(4px); }
      100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
    <g class="proj-body" style="animation-delay:${delay}s">
      <rect x="28" y="30" width="11" height="11" rx="2.5" fill="#E1141A"/>
      <text x="49" y="41" font-size="18" font-weight="700" fill="${palette.text}">${esc(project.name)}</text>
      <text x="602" y="41" text-anchor="end" font-size="15" font-weight="400" fill="${palette.muted}">-&gt;</text>
      ${descSvg}
      <circle cx="34" cy="169" r="5.5" fill="${project.languageColor}"/>
      <text x="48" y="174" font-size="13.5" font-weight="400" fill="${palette.text}">${esc(project.language)}</text>
      ${tagParts.join("\n    ")}
    </g>
  `;

  return wrapSvg({
    width,
    height,
    label: `${project.name} repository card`,
    palette,
    regularChars: regularStrings.join(""),
    boldChars: boldStrings.join(""),
    extraCss,
    body,
  });
}

async function renderLinkCard(config, link, idx, mode) {
  const palette = config.theme[mode];
  const width = 300;
  const height = 84;
  const delay = (idx * 0.1).toFixed(2);
  const icon = renderIcon(link.slug, {
    x: 28,
    y: 30,
    size: 24,
    mode,
    textColor: palette.text,
  });

  const extraCss = `
    .link-inner { animation: linkPop ${CYCLE_SEC}s ease-out infinite both; }
    @keyframes linkPop {
      0% { opacity: 0; transform: scale(0.94); }
      5% { opacity: 1; transform: scale(1); }
      82% { opacity: 1; transform: scale(1); }
      87% { opacity: 0; }
      100% { opacity: 0; }
    }
  `;

  const body = `
    <g class="link-inner" style="animation-delay:${delay}s">
      <rect x="16" y="18" width="48" height="48" rx="10" fill="${palette.tile}" stroke="${palette.border}" stroke-width="1"/>
      ${icon}
      <text x="78" y="39" font-size="16" font-weight="700" fill="${palette.text}">${esc(link.label)}</text>
      <text x="78" y="59" font-size="11.5" font-weight="400" fill="${palette.muted}">${esc(link.handle)}</text>
    </g>
  `;

  return wrapSvg({
    width,
    height,
    label: `${link.label} (${link.handle})`,
    palette,
    regularChars: link.handle,
    boldChars: link.label,
    extraCss,
    body,
  });
}

async function renderFooterCard(config, mode) {
  const palette = config.theme[mode];
  const width = 1280;
  const height = 96;
  const cmdText = "git push origin main";
  const statusText = "Everything up-to-date";
  const barCount = 32;
  const startX = 286;
  const pitch = 22;
  const sqSize = 17;
  const sqY = 40;
  const accentBright = mode === "dark" ? "#FF5A5E" : "#E1141A";

  const barSquares = [];
  for (let i = 0; i < barCount; i += 1) {
    const x = startX + i * pitch;
    const shadeIdx = 1 + Math.min(3, Math.floor((i / barCount) * 4));
    const fill = palette.squares[shadeIdx];
    const delay = (0.15 + i * 0.045).toFixed(3);
    barSquares.push(
      `<rect x="${x}" y="${sqY}" width="${sqSize}" height="${sqSize}" rx="3.5" fill="${palette.squares[0]}"/>`,
      `<rect class="sq-pop" style="animation-delay:${delay}s" x="${x}" y="${sqY}" width="${sqSize}" height="${sqSize}" rx="3.5" fill="${fill}"/>`
    );
  }

  const extraCss = `
    .done-msg { animation: donePop ${CYCLE_SEC}s ease-out infinite both; animation-delay: 1.65s; }
    @keyframes donePop {
      0% { opacity: 0; transform: translateX(6px); }
      4% { opacity: 1; transform: translateX(0); }
      72% { opacity: 1; transform: translateX(0); }
      77% { opacity: 0; }
      100% { opacity: 0; }
    }
  `;

  const body = `
    <text x="36" y="54" font-size="15" font-weight="700" fill="#E1141A">$</text>
    <text x="54" y="54" font-size="15" font-weight="400" fill="${palette.text}">${cmdText}</text>
    ${barSquares.join("\n  ")}
    <text class="done-msg" x="1244" y="54" text-anchor="end" font-size="15" font-weight="700" fill="${accentBright}">${statusText}</text>
  `;

  return wrapSvg({
    width,
    height,
    label: "git push origin main — Everything up-to-date",
    palette,
    regularChars: cmdText,
    boldChars: `$${statusText}`,
    extraCss,
    body,
  });
}

function pictureTag(name, alt, widthAttr) {
  return [
    `<picture>`,
    `<source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg">`,
    `<source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg">`,
    `<img src="profile/cards/${name}-dark.svg" alt="${esc(alt)}" width="${widthAttr}">`,
    `</picture>`,
  ].join("");
}

function buildReadme(config) {
  const header = pictureTag("header", `${config.headerName} — ${config.role}`, "100%");
  const about = pictureTag("about", "About Kushal Gupta git log", "100%");
  const stack = pictureTag("stack", `Tech stack (${config.stack.length} tools)`, "100%");
  const stats = pictureTag("stats", "GitHub activity stats", "49%");
  const languages = pictureTag("languages", "Programming languages breakdown", "49%");
  const streak = pictureTag("streak", "Contribution calendar and streak", "100%");
  const projectsHeading = pictureTag("projects-heading", "Featured projects", "100%");

  const projectPair1 = config.projects
    .slice(0, 2)
    .map((p, idx) => `<a href="${esc(p.url)}">${pictureTag(`project-${idx}`, `${p.name}: ${p.description}`, "49%")}</a>`)
    .join(" ");

  const projectPair2 = config.projects
    .slice(2, 4)
    .map((p, idx) => `<a href="${esc(p.url)}">${pictureTag(`project-${idx + 2}`, `${p.name}: ${p.description}`, "49%")}</a>`)
    .join(" ");

  const linksRow = config.links
    .map((l, idx) => `<a href="${esc(l.url)}">${pictureTag(`link-${idx}`, `${l.label}: ${l.handle}`, "23%")}</a>`)
    .join(" ");

  const footer = pictureTag("footer", "git push origin main — Everything up-to-date", "100%");

  return [
    header,
    "",
    about,
    "",
    stack,
    "",
    `<p align="center">${stats} ${languages}</p>`,
    "",
    streak,
    "",
    projectsHeading,
    "",
    `<p align="center">${projectPair1}</p>`,
    "",
    `<p align="center">${projectPair2}</p>`,
    "",
    `<p align="center">${linksRow}</p>`,
    "",
    footer,
    "",
  ].join("\n");
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const onlyCard = onlyArg ? onlyArg.slice("--only=".length).trim() : null;
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
  const avatarAbs = path.join(ROOT, config.avatarPath);
  const portraitMatrix = await buildPortraitMatrix(avatarAbs);

  await fs.mkdir(CARDS_DIR, { recursive: true });

  if (onlyCard === "header") {
    const jobs = [];
    for (const mode of ["dark", "light"]) {
      jobs.push(["header", mode, await renderHeaderCard(config, portraitMatrix, mode)]);
    }
    await Promise.all(
      jobs.map(([name, mode, svg]) =>
        fs.writeFile(path.join(CARDS_DIR, `${name}-${mode}.svg`), svg, "utf8")
      )
    );
    console.log(`Updated ${jobs.length} header SVG cards in profile/cards/`);
    return;
  }

  let data;
  try {
    const raw = JSON.parse(await fs.readFile(DATA_PATH, "utf8"));
    data = { ...raw, isSample: false };
    console.log("Using live GitHub data from profile/data/github.json");
  } catch {
    data = buildSampleData(config);
    console.log("profile/data/github.json not found; rendering with clearly labeled Sample data");
  }

  const jobs = [];
  for (const mode of ["dark", "light"]) {
    jobs.push(["header", mode, await renderHeaderCard(config, portraitMatrix, mode)]);
    jobs.push(["about", mode, await renderAboutCard(config, mode)]);
    jobs.push(["stack", mode, await renderStackCard(config, mode)]);
    jobs.push(["stats", mode, await renderStatsCard(config, data, mode)]);
    jobs.push(["languages", mode, await renderLanguagesCard(config, data, mode)]);
    jobs.push(["streak", mode, await renderStreakCard(config, data, mode)]);
    jobs.push(["projects-heading", mode, await renderProjectsHeadingCard(config, mode)]);

    for (let i = 0; i < config.projects.length; i += 1) {
      jobs.push([`project-${i}`, mode, await renderProjectCard(config, config.projects[i], i, mode)]);
    }
    for (let i = 0; i < config.links.length; i += 1) {
      jobs.push([`link-${i}`, mode, await renderLinkCard(config, config.links[i], i, mode)]);
    }
    jobs.push(["footer", mode, await renderFooterCard(config, mode)]);
  }

  await Promise.all(
    jobs.map(([name, mode, svg]) =>
      fs.writeFile(path.join(CARDS_DIR, `${name}-${mode}.svg`), svg, "utf8")
    )
  );

  await fs.writeFile(README_PATH, buildReadme(config), "utf8");
  console.log(`Generated ${jobs.length} SVG cards in profile/cards/ and updated README.md`);
}

main().catch((err) => {
  console.error("Render failed:", err);
  process.exit(1);
});
