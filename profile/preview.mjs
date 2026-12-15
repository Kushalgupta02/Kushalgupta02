import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, "config.json"), "utf8"));
const PORT = Number(process.env.PORT || 4173);

function renderColumn(mode) {
  const bg = mode === "dark" ? "#0d1117" : "#ffffff";
  const boxBorder = mode === "dark" ? "#30363d" : "#d0d7de";
  const fg = mode === "dark" ? "#e6edf3" : "#1f2328";
  const muted = mode === "dark" ? "#8b949e" : "#656d76";
  const img = (name, w) =>
    `<img src="/profile/cards/${name}-${mode}.svg" alt="${name}" style="width:${w};display:inline-block;vertical-align:top;border-radius:10px;">`;

  const proj1 = CONFIG.projects
    .slice(0, 2)
    .map((p, i) => `<a href="${p.url}" target="_blank" rel="noreferrer">${img(`project-${i}`, "49%")}</a>`)
    .join(" ");
  const proj2 = CONFIG.projects
    .slice(2, 4)
    .map((p, i) => `<a href="${p.url}" target="_blank" rel="noreferrer">${img(`project-${i + 2}`, "49%")}</a>`)
    .join(" ");
  const links = CONFIG.links
    .map((l, i) => `<a href="${l.url}" target="_blank" rel="noreferrer">${img(`link-${i}`, "23%")}</a>`)
    .join(" ");

  return `
    <section class="theme-panel" style="background:${bg};color:${fg};border:1px solid ${boxBorder};">
      <div class="panel-top">
        <span style="font-family:monospace;font-size:12px;">${CONFIG.username} / README.md (${mode})</span>
        <span style="color:${muted};font-size:12px;">GitHub width ~896px</span>
      </div>
      <div class="readme-stack">
        <div>${img("header", "100%")}</div>
        <div>${img("about", "100%")}</div>
        <div>${img("stack", "100%")}</div>
        <div class="row-center">${img("stats", "49%")} ${img("languages", "49%")}</div>
        <div>${img("streak", "100%")}</div>
        <div>${img("projects-heading", "100%")}</div>
        <div class="row-center">${proj1}</div>
        <div class="row-center">${proj2}</div>
        <div class="row-center">${links}</div>
        <div>${img("footer", "100%")}</div>
      </div>
    </section>
  `;
}

const HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${CONFIG.username} Profile Cards Preview</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; background: #111318; color: #eee; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .controls { max-width: 1840px; margin: 0 auto 20px; display: flex; gap: 12px; align-items: center; }
    button { padding: 8px 14px; border-radius: 8px; border: 1px solid #30363d; background: #21262d; color: #f0f6fc; cursor: pointer; font-weight: 600; }
    button.active { background: #e1141a; border-color: #e1141a; }
    .grid { max-width: 1840px; margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(896px, 1fr)); gap: 24px; justify-items: center; }
    .theme-panel { width: 100%; max-width: 936px; border-radius: 10px; padding: 18px 20px; }
    .panel-top { display: flex; justify-content: space-between; margin-bottom: 14px; }
    .readme-stack { display: flex; flex-direction: column; gap: 14px; }
    .row-center { text-align: center; }
    a { text-decoration: none; }
    body.only-dark .panel-light { display: none; }
    body.only-light .panel-dark { display: none; }
  </style>
</head>
<body>
  <div class="controls">
    <strong>GitHub Profile README Preview</strong>
    <button class="active" onclick="setMode('both', this)">Side by Side</button>
    <button onclick="setMode('dark', this)">Dark Mode</button>
    <button onclick="setMode('light', this)">Light Mode</button>
  </div>
  <div class="grid">
    <div class="panel-dark" style="width:100%;max-width:936px;">${renderColumn("dark")}</div>
    <div class="panel-light" style="width:100%;max-width:936px;">${renderColumn("light")}</div>
  </div>
  <script>
    function setMode(mode, btn) {
      document.body.className = mode === 'both' ? '' : 'only-' + mode;
      document.querySelectorAll('.controls button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    }
  </script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  const reqPath = (req.url || "/").split("?")[0];
  if (reqPath === "/" || reqPath === "/index.html") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(HTML);
    return;
  }
  const safePath = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const fullPath = path.join(ROOT, safePath);
  if (fullPath.startsWith(path.join(ROOT, "profile", "cards")) && fs.existsSync(fullPath)) {
    res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8" });
    fs.createReadStream(fullPath).pipe(res);
    return;
  }
  res.writeHead(404);
  res.end("Not found");
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}`);
});
