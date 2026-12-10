#!/usr/bin/env node
/**
 * Generates a print-studio-grade A4 PDF Resume & Video Portfolio
 * (Page 1: Resume, Page 2+: Video Portfolio with posters, roles, and scannable QR codes)
 * Output: assets/TAWAN-UYE-LAR-Resume-Portfolio.pdf
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const QRCode = require("/tmp/pdf-tools/node_modules/qrcode");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE_FILE = path.join(ROOT, "assets/js/site.js");
const PROJECTS_FILE = path.join(ROOT, "assets/js/projects.js");
const PROFILE_IMG = path.join(ROOT, "assets/img/profile.jpg");
const OUT_PDF = path.join(ROOT, "assets/TAWAN-UYE-LAR-Resume-Portfolio.pdf");
const SITE_URL = (process.env.SITE_URL || "https://portfolio-tawan-jade.vercel.app").replace(/\/+$/, "");
const TMP_HTML = "/tmp/tawan-video-portfolio-pdf.html";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function loadJsGlobal(filePath, key) {
  const code = fs.readFileSync(filePath, "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { timeout: 1000 });
  return sandbox.window[key];
}

function esc(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function qrDataUrl(url) {
  if (!url) return "";
  return QRCode.toDataURL(url, {
    margin: 2,
    scale: 8,
    color: { dark: "#000000", light: "#ffffff" },
    errorCorrectionLevel: "L",
  });
}

function defaultRole(p) {
  if (p.role && p.role.trim()) {
    if (p.role.trim().toLowerCase() === "all") return "Director, Video Editor & AI Video Generation";
    return p.role.replace(/\s*,\s*/g, " • ");
  }
  if (p.category === "Music Video") return "วางสคริปต์, ถ่ายทำ, ตัดต่อ";
  if (p.category === "Interview") return "ถ่ายทำ, ตัดต่อ, Motion Graphic";
  if (p.category === "Event / Review") return "ถ่ายทำ, ตัดต่อ, Motion Graphic";
  return "Video Editor & Motion Graphic";
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function build() {
  const site = loadJsGlobal(SITE_FILE, "SITE") || {};
  const projects = loadJsGlobal(PROJECTS_FILE, "PROJECTS") || [];

  const photoBase64 = fs.existsSync(PROFILE_IMG)
    ? `data:image/jpeg;base64,${fs.readFileSync(PROFILE_IMG).toString("base64")}`
    : "";

  const perPage = 6;
  const projectPages = chunk(projects, perPage);
  const totalPages = 1 + projectPages.length;

  // Pre-generate crisp, low-density QR PNGs pointing to the deployed portfolio site deep links
  const siteQr = await qrDataUrl(SITE_URL);
  const qrMap = new Map();
  for (let i = 0; i < projects.length; i++) {
    const targetUrl = `${SITE_URL}/#v/${i + 1}`;
    qrMap.set(i, await qrDataUrl(targetUrl));
  }

  const expHtml = (site.experience || [])
    .map(
      (e, idx) => `
      <li class="tl-item ${idx === 0 ? "first" : ""}">
        <div class="tl-period">${esc(e.period)}</div>
        <div class="tl-role">${esc(e.role)}</div>
        <div class="tl-company">${esc(e.company)}</div>
        ${e.detail ? `<p class="tl-detail">${esc(e.detail)}</p>` : ""}
      </li>`
    )
    .join("");

  const eduHtml = (site.education || [])
    .map(
      (e) => `
      <div class="edu-card">
        <div class="tl-period">${esc(e.period)}</div>
        <div class="tl-role">${esc(e.degree)}</div>
        <div class="tl-company">${esc(e.school)}</div>
        ${e.detail ? `<p class="tl-detail">${esc(e.detail)}</p>` : ""}
      </div>`
    )
    .join("");

  const skillsHtml = (site.skills || [])
    .map(
      (g, idx) => `
      <div class="skill-block ${idx === 0 ? "primary" : ""}">
        <div class="skill-label">${esc(g.group)}</div>
        <div class="pill-wrap">
          ${(g.items || []).map((item) => `<span class="pill">${esc(item)}</span>`).join("")}
        </div>
      </div>`
    )
    .join("");

  const phoneObj = (site.socials || []).find((s) => /tel:|097|โทร/i.test(`${s.url} ${s.label}`));
  const phoneLabel = phoneObj ? phoneObj.label.replace(/📞\s*/, "") : "097-227-5494";

  let globalIdx = 0;
  const portfolioPagesHtml = projectPages
    .map((group, pageIdx) => {
      const pageNum = pageIdx + 2;
      const cardsHtml = group
        .map((p) => {
          const idx = globalIdx++;
          const qr = qrMap.get(idx) || "";
          const roleText = defaultRole(p);
          const metaParts = [p.client && p.client !== "-" ? p.client : null, p.year].filter(Boolean).join(" · ");
          const toolsHtml = (p.tools || [])
            .slice(0, 4)
            .map((t) => `<span class="tool-tag">${esc(t)}</span>`)
            .join("");

          const targetUrl = `${SITE_URL}/#v/${idx + 1}`;
          return `
          <article class="v-card">
            <div class="v-thumb">
              <a href="${esc(targetUrl)}" target="_blank">
                <img src="${esc(p.poster)}" alt="${esc(p.title)}" />
              </a>
              <div class="v-badges">
                ${p.category ? `<span class="v-badge cat">${esc(p.category)}</span>` : ""}
                ${p.aspect ? `<span class="v-badge aspect">${esc(p.aspect)}</span>` : ""}
              </div>
            </div>
            <div class="v-body">
              <div class="v-info">
                <h3 class="v-title"><a href="${esc(targetUrl)}" target="_blank">${esc(p.title)}</a></h3>
                ${metaParts ? `<div class="v-meta">${esc(metaParts)}</div>` : ""}
                <div class="v-role"><strong>หน้าที่:</strong> ${esc(roleText)}</div>
                ${toolsHtml ? `<div class="v-tools">${toolsHtml}</div>` : ""}
              </div>
              <a class="v-qr" href="${esc(targetUrl)}" target="_blank">
                <div class="qr-box">${qr ? `<img src="${qr}" alt="QR Code" />` : ""}</div>
                <span>สแกน / คลิกดูวิดีโอ</span>
              </a>
            </div>
          </article>`;
        })
        .join("");

      return `
      <section class="sheet portfolio-sheet">
        <header class="p-header">
          <div>
            <div class="p-eyebrow">SELECTED VIDEO PORTFOLIO</div>
            <h2 class="p-title">ผลงานวิดีโอและ AI Production</h2>
          </div>
          <div class="p-right">
            <div class="p-name">${esc(site.name || "TAWAN UYE-LAR")}</div>
            <div class="p-hint">สแกน QR Code ที่แต่ละผลงานเพื่อรับชมวิดีโอ</div>
          </div>
        </header>
        <div class="v-grid">${cardsHtml}</div>
        <footer class="sheet-footer">
          <span>${esc(site.name || "TAWAN UYE-LAR")} — Video Portfolio</span>
          <span>หน้า ${String(pageNum).padStart(2, "0")} / ${String(totalPages).padStart(2, "0")}</span>
        </footer>
      </section>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <title>${esc(site.name || "TAWAN UYE-LAR")} — Resume &amp; Video Portfolio</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700;12..96,800&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: "IBM Plex Sans Thai", "Bricolage Grotesque", -apple-system, sans-serif;
      color: #111214;
      background: #ffffff;
    }
    .sheet {
      width: 210mm;
      height: 297mm;
      position: relative;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
      display: flex;
      flex-direction: column;
      background: #ffffff;
    }
    .sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    /* ===== PAGE 1: RESUME ===== */
    .r-hero {
      background: #0b0b0c;
      color: #f2efe9;
      padding: 12mm 14mm 10.5mm;
      border-bottom: 4px solid #d4ff3a;
      display: grid;
      grid-template-columns: 33mm 1fr 25mm;
      gap: 7mm;
      align-items: center;
    }
    .r-site-qr {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      text-decoration: none;
    }
    .r-site-qr .qr-box {
      width: 24mm;
      height: 24mm;
      border-color: #d4ff3a;
      border-width: 1.5px;
    }
    .r-site-qr span {
      font-size: 6.5pt;
      font-weight: 600;
      color: #d4ff3a;
      margin-top: 3px;
      white-space: nowrap;
    }
    .r-photo {
      width: 34mm;
      height: 43mm;
      border-radius: 12px;
      overflow: hidden;
      border: 2px solid #d4ff3a;
      background: #1c1c20;
    }
    .r-photo img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .r-eyebrow {
      font-size: 8.5pt;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #d4ff3a;
      margin-bottom: 3px;
    }
    .r-name {
      font-family: "Bricolage Grotesque", "IBM Plex Sans Thai", sans-serif;
      font-size: 27pt;
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.03em;
      color: #ffffff;
    }
    .r-thainame {
      font-size: 11pt;
      font-weight: 500;
      color: #b7b5b0;
      margin-top: 3px;
    }
    .r-intro {
      font-size: 9.2pt;
      line-height: 1.55;
      color: #dedbd5;
      margin-top: 7px;
      max-width: 138mm;
    }
    .r-contacts {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 14px;
      margin-top: 9px;
      font-size: 8.8pt;
      font-weight: 500;
      color: #d4ff3a;
    }
    .r-contacts span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .r-body {
      flex: 1;
      padding: 10mm 14mm 8mm;
      display: grid;
      grid-template-columns: 1.32fr 0.88fr;
      gap: 10mm;
      align-content: start;
    }
    .sec-title {
      font-family: "Bricolage Grotesque", "IBM Plex Sans Thai", sans-serif;
      font-size: 13pt;
      font-weight: 800;
      color: #0b0b0c;
      letter-spacing: -0.01em;
      padding-bottom: 5px;
      margin-bottom: 10px;
      border-bottom: 2px solid #0b0b0c;
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .sec-title::before {
      content: "";
      width: 8px;
      height: 8px;
      border-radius: 2px;
      background: #91b800;
      display: inline-block;
    }

    /* Timeline */
    .timeline {
      list-style: none;
      padding-left: 14px;
      border-left: 1.5px solid #d7dad5;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .tl-item {
      position: relative;
    }
    .tl-item::before {
      content: "";
      position: absolute;
      left: -19.5px;
      top: 4px;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #ffffff;
      border: 2px solid #7fa300;
    }
    .tl-item.first::before {
      background: #0b0b0c;
      border-color: #0b0b0c;
    }
    .tl-period {
      font-size: 8pt;
      font-weight: 600;
      color: #6b706c;
    }
    .tl-role {
      font-size: 10.5pt;
      font-weight: 700;
      color: #0b0b0c;
      line-height: 1.25;
    }
    .tl-company {
      font-size: 9pt;
      font-weight: 600;
      color: #546e00;
      margin-top: 1px;
    }
    .tl-detail {
      font-size: 8.6pt;
      color: #414542;
      line-height: 1.48;
      margin-top: 3px;
    }

    /* Right column */
    .r-side {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .edu-card {
      background: #f6f7f4;
      border: 1px solid #e2e5df;
      border-radius: 10px;
      padding: 10px 12px;
    }
    .skill-block {
      margin-bottom: 10px;
    }
    .skill-block:last-child { margin-bottom: 0; }
    .skill-label {
      font-size: 8.8pt;
      font-weight: 700;
      color: #0b0b0c;
      margin-bottom: 5px;
    }
    .pill-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .pill {
      font-size: 8pt;
      font-weight: 500;
      padding: 3.5px 9px;
      border-radius: 999px;
      background: #f3f4f1;
      border: 1px solid #dcded9;
      color: #1f2220;
    }
    .skill-block.primary .pill {
      background: #f1f8d6;
      border-color: #c2db5c;
      color: #2c3a00;
      font-weight: 600;
    }
    .highlight-strip {
      background: #0b0b0c;
      color: #f2efe9;
      border-radius: 10px;
      padding: 10px 12px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .stat-num {
      font-family: "Bricolage Grotesque", sans-serif;
      font-size: 16pt;
      font-weight: 800;
      color: #d4ff3a;
      line-height: 1.05;
    }
    .stat-lbl {
      font-size: 7.5pt;
      color: #c5c3be;
      margin-top: 2px;
    }

    /* ===== PAGE 2+: VIDEO PORTFOLIO ===== */
    .portfolio-sheet {
      padding: 11mm 13mm 9mm;
    }
    .p-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding-bottom: 7px;
      margin-bottom: 9px;
      border-bottom: 2px solid #0b0b0c;
    }
    .p-eyebrow {
      font-size: 7.8pt;
      font-weight: 700;
      letter-spacing: 0.14em;
      color: #5a7600;
    }
    .p-title {
      font-family: "Bricolage Grotesque", "IBM Plex Sans Thai", sans-serif;
      font-size: 15.5pt;
      font-weight: 800;
      color: #0b0b0c;
      line-height: 1.15;
    }
    .p-right {
      text-align: right;
    }
    .p-name {
      font-family: "Bricolage Grotesque", sans-serif;
      font-size: 10pt;
      font-weight: 800;
      color: #0b0b0c;
    }
    .p-hint {
      font-size: 7.8pt;
      color: #5b605c;
    }

    .v-grid {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      grid-template-rows: repeat(3, 1fr);
      gap: 6mm;
    }
    .v-card {
      border: 1px solid #dfe2dc;
      border-radius: 12px;
      overflow: hidden;
      background: #ffffff;
      display: flex;
      flex-direction: column;
    }
    .v-thumb {
      position: relative;
      height: 39mm;
      background: #0b0b0c;
      overflow: hidden;
    }
    .v-thumb a {
      display: block;
      width: 100%;
      height: 100%;
    }
    .v-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .v-title a {
      color: inherit;
      text-decoration: none;
    }
    .v-badges {
      position: absolute;
      top: 6px;
      left: 6px;
      display: flex;
      gap: 4px;
    }
    .v-badge {
      font-size: 7pt;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
    }
    .v-badge.cat {
      background: rgba(11, 11, 12, 0.82);
      color: #d4ff3a;
    }
    .v-badge.aspect {
      background: rgba(255, 255, 255, 0.9);
      color: #0b0b0c;
    }
    .v-body {
      flex: 1;
      padding: 6px 8px 6px 10px;
      display: grid;
      grid-template-columns: 1fr 26mm;
      gap: 6px;
      align-items: center;
      background: #fafbf9;
    }
    .v-info {
      min-width: 0;
    }
    .v-title {
      font-size: 9.2pt;
      font-weight: 700;
      color: #0b0b0c;
      line-height: 1.25;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .v-meta {
      font-size: 7.5pt;
      font-weight: 600;
      color: #546e00;
      margin-top: 2px;
    }
    .v-role {
      font-size: 7.6pt;
      color: #3a3f3c;
      line-height: 1.35;
      margin-top: 3px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .v-tools {
      display: flex;
      flex-wrap: wrap;
      gap: 3px;
      margin-top: 4px;
    }
    .tool-tag {
      font-size: 6.6pt;
      padding: 1.5px 6px;
      border-radius: 999px;
      background: #ecefe8;
      color: #2b2f2c;
      font-weight: 500;
    }
    .v-qr {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      text-decoration: none;
    }
    .qr-box {
      width: 24.5mm;
      height: 24.5mm;
      background: #ffffff;
      border: 1px solid #d5d9d1;
      border-radius: 6px;
      padding: 1px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-box img {
      width: 100%;
      height: 100%;
      display: block;
      image-rendering: pixelated;
    }
    .v-qr span {
      font-size: 6.2pt;
      font-weight: 600;
      color: #4f5450;
      margin-top: 2px;
      white-space: nowrap;
    }

    /* Footer */
    .sheet-footer {
      margin-top: 7px;
      padding-top: 5px;
      border-top: 1px solid #e2e5df;
      display: flex;
      justify-content: space-between;
      font-size: 7.5pt;
      color: #6b706c;
    }
    .r-footer {
      padding: 0 14mm 8mm;
    }
  </style>
</head>
<body>
  <!-- PAGE 1: RESUME -->
  <section class="sheet">
    <header class="r-hero">
      <div class="r-photo">
        ${photoBase64 ? `<img src="${photoBase64}" alt="${esc(site.name)}" />` : ""}
      </div>
      <div>
        <div class="r-eyebrow">RESUME &amp; VIDEO PORTFOLIO</div>
        <h1 class="r-name">${esc(site.name || "TAWAN UYE-LAR")}</h1>
        <div class="r-thainame">นายตะวัน อุยหล้า • ${esc(site.role || "Video Producer & AI Video Editor")}</div>
        <p class="r-intro">${esc(site.intro || "")}</p>
        <div class="r-contacts">
          <span>✉ ${esc(site.email || "Tawan.l@windowslive.com")}</span>
          <span>📞 ${esc(phoneLabel)}</span>
          <span>🌐 ${esc(SITE_URL.replace(/^https?:\/\//, ""))}</span>
        </div>
      </div>
      <a class="r-site-qr" href="${esc(SITE_URL)}" target="_blank">
        <div class="qr-box">${siteQr ? `<img src="${siteQr}" alt="Portfolio QR" />` : ""}</div>
        <span>เปิดเว็บ Portfolio</span>
      </a>
    </header>

    <div class="r-body">
      <div>
        <h2 class="sec-title">ประสบการณ์ทำงาน (Work Experience)</h2>
        <ol class="timeline">${expHtml}</ol>
      </div>
      <aside class="r-side">
        <div class="highlight-strip">
          <div>
            <div class="stat-num">5+ ปี</div>
            <div class="stat-lbl">ประสบการณ์ผลิตสื่อและตัดต่อ</div>
          </div>
          <div>
            <div class="stat-num">${projects.length} คลิป</div>
            <div class="stat-lbl">ผลงานคัดสรรพร้อม QR ดูวิดีโอ</div>
          </div>
        </div>

        <div>
          <h2 class="sec-title">การศึกษา (Education)</h2>
          ${eduHtml}
        </div>

        <div>
          <h2 class="sec-title">ความสามารถ (Skills)</h2>
          ${skillsHtml}
        </div>
      </aside>
    </div>

    <div class="r-footer">
      <footer class="sheet-footer">
        <span>${esc(site.name || "TAWAN UYE-LAR")} — Resume &amp; Video Portfolio</span>
        <span>หน้า 01 / ${String(totalPages).padStart(2, "0")}</span>
      </footer>
    </div>
  </section>

  <!-- PAGE 2+: VIDEO PORTFOLIO -->
  ${portfolioPagesHtml}
</body>
</html>`;

  await fsp.writeFile(TMP_HTML, html, "utf8");
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--virtual-time-budget=12000",
      "--print-to-pdf-no-header",
      `--print-to-pdf=${OUT_PDF}`,
      `file://${TMP_HTML}`,
    ],
    { stdio: "inherit" }
  );
  const stat = fs.statSync(OUT_PDF);
  console.log(`Generated ${OUT_PDF} (${(stat.size / 1024 / 1024).toFixed(2)} MB, ${totalPages} pages, ${projects.length} videos)`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
