#!/usr/bin/env node
/**
 * Generates a dark-mode A4 PDF Resume & Video Portfolio
 * Styled after Netflix (Page 1 Resume), YouTube (Horizontal Video List), and TikTok (Vertical Video Grid)
 * Uses 100% current data from assets/js/site.js & assets/js/projects.js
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
const SITE_URL = (process.env.SITE_URL || "https://portfolio-tawan-tau.vercel.app").replace(/\/+$/, "");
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

function formatRole(p) {
  if (p.role && p.role.trim()) {
    if (p.role.trim().toLowerCase() === "all") {
      return "คิดคอนเทนต์, กำกับ, ตัดต่อ และสร้างวิดีโอด้วย AI";
    }
    return p.role.replace(/\s*,\s*/g, ", ");
  }
  if (p.category === "Music Video") return "คิดคอนเทนต์, วางสคริปต์, ถ่ายทำ และตัดต่อ";
  if (p.category === "Interview") return "ถ่ายทำ, ตัดต่อ และสร้างโมชั่นกราฟิก";
  if (p.category === "Event / Review") return "ถ่ายทำ, ตัดต่อ และสร้างโมชั่นกราฟิก";
  return "ตัดต่อ, โมชั่นกราฟิก และ AI Video Production";
}

function formatDescription(p) {
  const catMap = {
    Ads: "โฆษณาและคอนเทนต์ประชาสัมพันธ์",
    "ความรู้": "คอนเทนต์ให้ความรู้และสร้างการรับรู้แบรนด์",
    "ตัวอย่างหนังสั้น": "ตัวอย่างหนังสั้นและงานเล่าเรื่องด้วยภาพ",
    Interview: "คลิปสัมภาษณ์และประชาสัมพันธ์",
    "Music Video": "มิวสิกวิดีโอประชาสัมพันธ์แบรนด์",
    "Event / Review": "วิดีโอบรรยากาศงานและรีวิวผลิตภัณฑ์",
    "Vlog / Travel": "วิดีโอไลฟ์สไตล์และการเดินทาง",
  };
  const base = catMap[p.category] || "วิดีโอประชาสัมพันธ์และภาพลักษณ์องค์กร";
  const client = p.client && p.client !== "-" ? ` — ${p.client}` : "";
  const year = p.year ? ` (${p.year})` : "";
  return `${base}${client}${year}`;
}

function formatTools(p) {
  if (!Array.isArray(p.tools) || !p.tools.length) return "";
  const cleaned = p.tools.map((t) => (t === "ChayGPT" ? "ChatGPT" : t));
  return cleaned.join(" · ");
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// Crisp monochrome icons inside white rounded app tiles (matching Netflix Resume reference)
const SKILL_TILES = [
  { label: "Pr", sub: "Expert", type: "text" },
  { label: "Ae", sub: "Expert", type: "text" },
  { label: "Ps", sub: "Expert", type: "text" },
  { label: "Ai", sub: "Expert", type: "text" },
  {
    label: "CapCut",
    sub: "Expert",
    type: "svg",
    svg: `<svg viewBox="0 0 40 40" width="28" height="28" fill="none" stroke="#000" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12.5c0-1.4 1.1-2.5 2.5-2.5h11.5l8 10-8 10H11.5c-1.4 0-2.5-1.1-2.5-2.5v-15z" stroke="none"/><path d="M7 13.5l18 13M25 13.5l-18 13"/><path d="M7 13.5V11a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1.2"/><path d="M7 26.5V29a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-1.2"/><path d="M25 13.5l7.5-3.5M25 26.5l7.5 3.5"/></svg>`,
  },
  {
    label: "Flow",
    sub: "Expert",
    type: "badge",
    top: "FLOW",
    bottom: "Google AI",
  },
  {
    label: "Antigravity",
    sub: "Expert",
    type: "badge",
    top: "AGY",
    bottom: "AI Agent",
  },
  {
    label: "AI",
    sub: "Expert",
    type: "badge",
    top: "AI",
    bottom: "GPT·Claude",
  },
];

async function build() {
  const site = loadJsGlobal(SITE_FILE, "SITE") || {};
  const rawProjects = loadJsGlobal(PROJECTS_FILE, "PROJECTS") || [];

  // Keep original 1-based index so every #v/<n> deep link opens the exact video on Vercel
  const projects = rawProjects.map((p, idx) => ({
    ...p,
    origIndex: idx + 1,
    targetUrl: `${SITE_URL}/#v/${idx + 1}`,
  }));

  // Split into Horizontal/Square (YouTube style) vs Vertical 9:16 (TikTok style)
  const horizontalProjects = projects.filter((p) => p.aspect !== "9:16");
  const verticalProjects = projects.filter((p) => p.aspect === "9:16");

  const ytPages = chunk(horizontalProjects, 6);
  const ttPages = chunk(verticalProjects, 8);
  const totalPages = 1 + ytPages.length + ttPages.length;

  const photoBase64 = fs.existsSync(PROFILE_IMG)
    ? `data:image/jpeg;base64,${fs.readFileSync(PROFILE_IMG).toString("base64")}`
    : "";

  // Pre-generate crisp low-density QR PNGs
  const qrMap = new Map();
  for (const p of projects) {
    qrMap.set(p.origIndex, await qrDataUrl(p.targetUrl));
  }

  const phoneObj = (site.socials || []).find((s) => /tel:|097|โทร/i.test(`${s.url} ${s.label}`));
  const phoneLabel = phoneObj ? phoneObj.label.replace(/📞\s*/, "").trim() : "097-227-5494";

  // Page 1: Education
  const eduHtml = (site.education || [])
    .map(
      (e) => `
      <div class="nf-edu-item">
        <div class="nf-edu-degree">${esc(e.degree)}</div>
        <div class="nf-edu-meta">${esc(e.period)}</div>
        <div class="nf-edu-school">${esc(e.school)}</div>
        ${e.detail ? `<p class="nf-edu-desc">${esc(e.detail)}</p>` : ""}
      </div>`
    )
    .join("");

  // Page 1: Skills 4x2 icon tiles
  const skillsGridHtml = SKILL_TILES.map((t) => {
    let inner = "";
    if (t.type === "text") {
      inner = `<span class="tile-letters">${esc(t.label)}</span>`;
    } else if (t.type === "svg") {
      inner = t.svg;
    } else {
      inner = `<span class="tile-top">${esc(t.top)}</span><span class="tile-bot">${esc(t.bottom)}</span>`;
    }
    return `
      <div class="nf-skill-cell">
        <div class="nf-skill-tile">${inner}</div>
        <div class="nf-skill-sub">${esc(t.sub)}</div>
      </div>`;
  }).join("");

  // Page 1: Work Experience Timeline
  const expHtml = (site.experience || [])
    .map(
      (e) => `
      <li class="nf-tl-item">
        <span class="nf-tl-dot"></span>
        <div class="nf-tl-role">${esc(e.role)}</div>
        <div class="nf-tl-period">${esc(e.period)}</div>
        <div class="nf-tl-company">${esc(e.company)}</div>
        ${e.detail ? `<p class="nf-tl-detail">${esc(e.detail)}</p>` : ""}
      </li>`
    )
    .join("");

  // Pages 2..: YouTube Dark Horizontal List
  const ytPagesHtml = ytPages
    .map((group) => {
      const rowsHtml = group
        .map((p) => {
          const qr = qrMap.get(p.origIndex) || "";
          const desc = formatDescription(p);
          const role = formatRole(p);
          const tools = formatTools(p);
          const roleLine = tools ? `${role} (${tools})` : role;
          const isSquare = p.aspect === "1:1";

          return `
          <article class="yt-row">
            <a class="yt-thumb ${isSquare ? "is-square" : ""}" href="${esc(p.targetUrl)}" target="_blank">
              <img src="${esc(p.poster)}" alt="${esc(p.title)}" />
            </a>
            <div class="yt-info">
              <h3 class="yt-title"><a href="${esc(p.targetUrl)}" target="_blank">${esc(p.title)}</a></h3>
              <div class="yt-label">เนื้อหา</div>
              <div class="yt-text">${esc(desc)}</div>
              <div class="yt-label">หน้าที่ในวิดีโอนี้</div>
              <div class="yt-text">${esc(roleLine)}</div>
            </div>
            <a class="qr-card yt-qr" href="${esc(p.targetUrl)}" target="_blank">
              <div class="qr-inner">${qr ? `<img src="${qr}" alt="QR Code" />` : ""}</div>
              <div class="qr-cap">สแกนเพื่อดู</div>
            </a>
          </article>`;
        })
        .join("");

      return `
      <section class="sheet yt-sheet">
        <header class="yt-topbar">
          <div class="yt-brand">
            <svg class="yt-burger" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round">
              <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
            </svg>
            <div class="yt-play-badge">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="#ffffff"><polygon points="9,6 19,12 9,18"/></svg>
            </div>
            <span class="yt-brand-text">Portfolio</span>
          </div>
          <div class="yt-search">
            <div class="yt-search-input">ค้นหา</div>
            <div class="yt-search-btn">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#d4d4d4" stroke-width="2" stroke-linecap="round">
                <circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.5" y2="16.5"/>
              </svg>
            </div>
          </div>
          <div class="yt-actions">
            <div class="yt-mic">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="#d4d4d4">
                <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zm5-3a1 1 0 1 0-2 0 3 3 0 0 1-6 0 1 1 0 1 0-2 0 5 5 0 0 0 4 4.9V19H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-3.1A5 5 0 0 0 17 11z"/>
              </svg>
            </div>
            <div class="yt-avatar">${photoBase64 ? `<img src="${photoBase64}" alt="Avatar" />` : ""}</div>
          </div>
        </header>
        <div class="yt-list">${rowsHtml}</div>
      </section>`;
    })
    .join("");

  // Pages 5..: TikTok Dark Vertical Grid
  const ttPagesHtml = ttPages
    .map((group) => {
      const cardsHtml = group
        .map((p) => {
          const qr = qrMap.get(p.origIndex) || "";
          const desc = formatDescription(p);
          const role = formatRole(p);

          return `
          <article class="tt-card">
            <a class="tt-poster" href="${esc(p.targetUrl)}" target="_blank">
              <img src="${esc(p.poster)}" alt="${esc(p.title)}" />
            </a>
            <div class="tt-meta">
              <h3 class="tt-title"><a href="${esc(p.targetUrl)}" target="_blank">${esc(p.title)}</a></h3>
              <div class="tt-desc">${esc(desc)}</div>
              <div class="tt-role-label">หน้าที่ในวิดีโอนี้</div>
              <div class="tt-role">${esc(role)}</div>
            </div>
            <a class="qr-card tt-qr" href="${esc(p.targetUrl)}" target="_blank">
              <div class="qr-inner">${qr ? `<img src="${qr}" alt="QR Code" />` : ""}</div>
              <div class="qr-cap">สแกนเพื่อดู</div>
            </a>
          </article>`;
        })
        .join("");

      return `
      <section class="sheet tt-sheet">
        <aside class="tt-sidebar">
          <div class="tt-logo">
            <span class="tt-p">P</span><span class="tt-rest">ortfolio</span>
          </div>
          <div class="tt-search">
            <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="#888" stroke-width="2" stroke-linecap="round">
              <circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.5" y2="16.5"/>
            </svg>
            <span>ค้นหา</span>
          </div>
          <nav class="tt-nav">
            <div class="tt-nav-item active">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="#fe2c55"><path d="M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3l9-8z"/></svg>
              <span>สำหรับคุณ</span>
            </div>
            <div class="tt-nav-item">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#ffffff" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><polygon points="10,10 16,8 14,14 8,16" fill="#ffffff" stroke="none"/></svg>
              <span>สำรวจ</span>
            </div>
            <div class="tt-nav-item">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M3 19c0-3.2 2.7-5 6-5s6 1.8 6 5"/><path d="M16 11l2 2 4-4"/></svg>
              <span>กำลังติดตาม</span>
            </div>
            <div class="tt-nav-item">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3.2"/><circle cx="16.5" cy="9" r="2.6"/><path d="M3 19c0-3 2.5-4.8 6-4.8s6 1.8 6 4.8"/><path d="M15.5 14.5c2.4.3 4.5 1.7 4.5 4.5"/></svg>
              <span>เพื่อน</span>
            </div>
            <div class="tt-nav-avatar">${photoBase64 ? `<img src="${photoBase64}" alt="Avatar" />` : ""}</div>
          </nav>
        </aside>
        <main class="tt-grid">${cardsHtml}</main>
      </section>`;
    })
    .join("");

  const sprockets = Array.from({ length: 8 }, () => `<span class="sprocket"></span>`).join("");

  const html = `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <title>${esc(site.name || "TAWAN UYE-LAR")} — Resume &amp; Portfolio</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Kanit:wght@300;400;500;600;700;800&family=Montserrat:wght@600;700;800;900&display=swap" rel="stylesheet" />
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
      font-family: "Kanit", "Montserrat", -apple-system, sans-serif;
      background: #000000;
      color: #ffffff;
    }
    .sheet {
      width: 210mm;
      height: 297mm;
      position: relative;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    /* =====================================================
       PAGE 1: NETFLIX DARK RESUME
       ===================================================== */
    .nf-sheet {
      background: #000000;
      display: flex;
      flex-direction: column;
    }
    .nf-hero {
      position: relative;
      height: 112mm;
      padding: 6mm 11mm 6mm;
      display: flex;
      flex-direction: column;
      background:
        radial-gradient(ellipse at 72% 28%, rgba(229, 9, 20, 0.22) 0%, rgba(20, 20, 24, 0.55) 45%, rgba(0, 0, 0, 0.96) 100%),
        linear-gradient(180deg, #1b1c20 0%, #111215 62%, #000000 100%);
      overflow: hidden;
    }
    /* Subtle cinematic grid/grain texture in hero */
    .nf-hero::before {
      content: "";
      position: absolute;
      inset: 0;
      background:
        linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.12) 45%, #000000 100%),
        repeating-linear-gradient(90deg, rgba(255,255,255,0.015) 0 1px, transparent 1px 18px);
      pointer-events: none;
    }
    .nf-topbar {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 5mm;
    }
    .nf-top-left {
      display: flex;
      align-items: center;
      gap: 7mm;
    }
    .nf-logo {
      font-family: "Montserrat", "Bebas Neue", sans-serif;
      font-size: 22pt;
      font-weight: 900;
      letter-spacing: 0.04em;
      color: #e50914;
      line-height: 1;
      text-shadow: 0 2px 10px rgba(229, 9, 20, 0.35);
    }
    .nf-nav {
      display: flex;
      gap: 5.5mm;
      font-size: 8.5pt;
      font-weight: 400;
      color: #e5e5e5;
    }
    .nf-top-right {
      display: flex;
      align-items: center;
      gap: 3.5mm;
      font-size: 8pt;
      color: #e5e5e5;
    }
    .nf-mini-avatar {
      width: 6.5mm;
      height: 6.5mm;
      border-radius: 3px;
      overflow: hidden;
      border: 1px solid rgba(255,255,255,0.25);
    }
    .nf-mini-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .nf-bell {
      position: relative;
      display: inline-flex;
      align-items: center;
    }
    .nf-bell::after {
      content: "";
      position: absolute;
      top: -1px;
      right: -1px;
      width: 4.5px;
      height: 4.5px;
      border-radius: 50%;
      background: #e50914;
    }

    .nf-hero-main {
      position: relative;
      z-index: 2;
      flex: 1;
      display: grid;
      grid-template-columns: 82mm 1fr;
      gap: 9mm;
      align-items: end;
      padding-bottom: 2mm;
    }
    .nf-hero-left {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    /* Filmstrip photo frame */
    .filmstrip {
      width: 72mm;
      height: 53mm;
      background: #0a0a0a;
      border: 1.5px solid #2a2a2a;
      border-radius: 3px;
      display: grid;
      grid-template-columns: 6.5mm 1fr 6.5mm;
      padding: 2.5mm 0;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.75);
    }
    .film-col {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
      padding: 1mm 0;
    }
    .sprocket {
      width: 3.6mm;
      height: 2.5mm;
      border-radius: 0.7mm;
      background: #3d3e42;
      opacity: 0.85;
    }
    .film-frame {
      width: 100%;
      height: 100%;
      overflow: hidden;
      border-radius: 2px;
      background: #1a1a1d;
    }
    .film-frame img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center 18%;
      display: block;
    }
    .nf-name-red {
      font-family: "Montserrat", sans-serif;
      font-size: 38pt;
      font-weight: 900;
      letter-spacing: 0.04em;
      color: #e50914;
      line-height: 0.95;
      margin-top: 3.5mm;
      text-align: center;
    }
    .nf-surname {
      font-family: "Montserrat", sans-serif;
      font-size: 16pt;
      font-weight: 600;
      color: #ffffff;
      line-height: 1.1;
      margin-top: 1mm;
      text-align: center;
    }

    .nf-hero-right {
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      padding-bottom: 4mm;
    }
    .nf-play-circle {
      width: 10.5mm;
      height: 10.5mm;
      border-radius: 50%;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 3.5mm;
      box-shadow: 0 4px 16px rgba(0,0,0,0.45);
    }
    .nf-role-tag {
      font-size: 9pt;
      font-weight: 600;
      color: #e50914;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      margin-bottom: 1.5mm;
    }
    .nf-intro {
      font-size: 9.6pt;
      font-weight: 300;
      line-height: 1.58;
      color: #f0f0f0;
    }

    /* Lower 2-column body */
    .nf-body {
      flex: 1;
      background: #000000;
      padding: 5mm 11mm 8mm;
      display: grid;
      grid-template-columns: 82mm 1fr;
      gap: 10mm;
      align-content: start;
    }
    .nf-sec-title {
      font-size: 15.5pt;
      font-weight: 700;
      color: #ffffff;
      margin-bottom: 3.5mm;
      letter-spacing: 0.01em;
    }

    /* Left column sections */
    .nf-left {
      display: flex;
      flex-direction: column;
      gap: 7.5mm;
    }
    .nf-edu-degree {
      font-size: 10.2pt;
      font-weight: 600;
      color: #ffffff;
    }
    .nf-edu-meta {
      font-size: 8.6pt;
      font-weight: 300;
      color: #d4d4d4;
      margin-top: 1px;
    }
    .nf-edu-school {
      font-size: 9pt;
      font-weight: 400;
      color: #e5e5e5;
      margin-top: 1px;
    }
    .nf-edu-desc {
      font-size: 8pt;
      font-weight: 300;
      color: #b8b8b8;
      line-height: 1.45;
      margin-top: 2mm;
    }

    /* 4x2 Skills Icon Grid */
    .nf-skill-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 3.5mm 3mm;
    }
    .nf-skill-cell {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .nf-skill-tile {
      width: 15.5mm;
      height: 15.5mm;
      background: #ffffff;
      border-radius: 3.2mm;
      color: #000000;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }
    .tile-letters {
      font-family: "Montserrat", sans-serif;
      font-size: 15.5pt;
      font-weight: 800;
      color: #000000;
      letter-spacing: -0.03em;
    }
    .tile-top {
      font-family: "Montserrat", sans-serif;
      font-size: 10.5pt;
      font-weight: 900;
      color: #000000;
      letter-spacing: -0.02em;
    }
    .tile-bot {
      font-family: "Montserrat", sans-serif;
      font-size: 5.5pt;
      font-weight: 700;
      color: #222222;
      margin-top: 1.5px;
    }
    .nf-skill-sub {
      font-size: 7.4pt;
      font-weight: 300;
      color: #d0d0d0;
      margin-top: 1.5mm;
    }

    /* Core Competencies compact list */
    .nf-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 1.8mm;
      margin-top: 3mm;
    }
    .nf-tag {
      font-size: 7.2pt;
      font-weight: 400;
      color: #e0e0e0;
      background: #161618;
      border: 1px solid #2b2b2f;
      border-radius: 999px;
      padding: 1mm 2.6mm;
    }

    /* Contact list */
    .nf-contact-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 3mm;
    }
    .nf-contact-list li {
      display: flex;
      align-items: center;
      gap: 3mm;
      font-size: 9pt;
      font-weight: 300;
      color: #f0f0f0;
    }
    .nf-contact-list a {
      color: inherit;
      text-decoration: none;
    }
    .nf-contact-ico {
      width: 5mm;
      display: inline-flex;
      justify-content: center;
      flex-shrink: 0;
    }

    /* Right column: Work Experience Timeline */
    .nf-timeline {
      list-style: none;
      position: relative;
      padding-left: 7mm;
      display: flex;
      flex-direction: column;
      gap: 4.8mm;
    }
    .nf-timeline::before {
      content: "";
      position: absolute;
      left: 1.75mm;
      top: 2mm;
      bottom: 2mm;
      width: 0.45mm;
      background: #ffffff;
    }
    .nf-tl-item {
      position: relative;
    }
    .nf-tl-dot {
      position: absolute;
      left: -7mm;
      top: 1.2mm;
      width: 3.9mm;
      height: 3.9mm;
      border-radius: 50%;
      background: #ffffff;
    }
    .nf-tl-role {
      font-size: 11.2pt;
      font-weight: 700;
      color: #e50914;
      line-height: 1.2;
    }
    .nf-tl-period {
      font-size: 8.2pt;
      font-weight: 400;
      color: #ffffff;
      margin-top: 0.5mm;
    }
    .nf-tl-company {
      font-size: 8.6pt;
      font-weight: 500;
      color: #f0f0f0;
      margin-top: 0.3mm;
    }
    .nf-tl-detail {
      font-size: 7.9pt;
      font-weight: 300;
      color: #cccccc;
      line-height: 1.44;
      margin-top: 1mm;
    }

    /* =====================================================
       SHARED QR CODE FRAME (YouTube & TikTok)
       ===================================================== */
    .qr-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-decoration: none;
      border: 1.8px solid #ffffff;
      border-radius: 3mm;
      background: #000000;
      padding: 1.8mm 1.8mm 1.2mm;
      flex-shrink: 0;
    }
    .qr-inner {
      background: #ffffff;
      border-radius: 1.5mm;
      padding: 0.8mm;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-inner img {
      width: 100%;
      height: 100%;
      display: block;
      image-rendering: pixelated;
    }
    .qr-cap {
      font-size: 6.8pt;
      font-weight: 500;
      color: #ffffff;
      margin-top: 1.2mm;
      line-height: 1;
      white-space: nowrap;
    }

    /* =====================================================
       PAGES 2-4: YOUTUBE DARK HORIZONTAL VIDEO LIST
       ===================================================== */
    .yt-sheet {
      background: #0f0f0f;
      padding: 6mm 10mm 7mm;
      display: flex;
      flex-direction: column;
    }
    .yt-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6mm;
      padding-bottom: 4.5mm;
    }
    .yt-brand {
      display: flex;
      align-items: center;
      gap: 2.8mm;
    }
    .yt-play-badge {
      width: 7.5mm;
      height: 7.5mm;
      border-radius: 50%;
      background: #ff0000;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .yt-brand-text {
      font-family: "Montserrat", "Kanit", sans-serif;
      font-size: 16pt;
      font-weight: 700;
      color: #ffffff;
      letter-spacing: -0.02em;
    }
    .yt-search {
      flex: 1;
      max-width: 96mm;
      height: 8.2mm;
      border: 1px solid #303030;
      border-radius: 999px;
      overflow: hidden;
      display: flex;
      align-items: stretch;
      background: #121212;
    }
    .yt-search-input {
      flex: 1;
      display: flex;
      align-items: center;
      padding-left: 4mm;
      font-size: 8.5pt;
      color: #777777;
    }
    .yt-search-btn {
      width: 12mm;
      background: #222222;
      border-left: 1px solid #303030;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .yt-actions {
      display: flex;
      align-items: center;
      gap: 4mm;
    }
    .yt-mic {
      width: 7.5mm;
      height: 7.5mm;
      border-radius: 50%;
      background: #222222;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .yt-avatar {
      width: 8mm;
      height: 8mm;
      border-radius: 50%;
      overflow: hidden;
      border: 1px solid #333333;
    }
    .yt-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .yt-list {
      flex: 1;
      display: flex;
      flex-direction: column;
    }
    .yt-row {
      display: grid;
      grid-template-columns: 58mm 1fr 31mm;
      gap: 5.5mm;
      align-items: center;
      padding: 4.8mm 0;
      border-bottom: 1px solid #262626;
    }
    .yt-row:last-child {
      border-bottom: none;
    }
    .yt-thumb {
      width: 58mm;
      height: 32.6mm;
      border-radius: 2.8mm;
      overflow: hidden;
      background: #000000;
      display: block;
      border: 1px solid #242424;
    }
    .yt-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .yt-thumb.is-square img {
      object-fit: contain;
      background: #000000;
    }
    .yt-info {
      min-width: 0;
    }
    .yt-title {
      font-size: 12pt;
      font-weight: 700;
      color: #ffffff;
      line-height: 1.25;
      margin-bottom: 1.8mm;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .yt-title a {
      color: inherit;
      text-decoration: none;
    }
    .yt-label {
      font-size: 7.2pt;
      font-weight: 400;
      color: #8f8f8f;
      margin-top: 1.2mm;
      line-height: 1.2;
    }
    .yt-text {
      font-size: 8.3pt;
      font-weight: 300;
      color: #e6e6e6;
      line-height: 1.35;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .yt-qr .qr-inner {
      width: 26mm;
      height: 26mm;
    }

    /* =====================================================
       PAGES 5-6: TIKTOK DARK VERTICAL VIDEO GRID
       ===================================================== */
    .tt-sheet {
      background: #000000;
      padding: 6.5mm 6mm 6.5mm 5mm;
      display: grid;
      grid-template-columns: 33mm 1fr;
      gap: 4mm;
    }
    .tt-sidebar {
      display: flex;
      flex-direction: column;
      padding-top: 0.5mm;
    }
    .tt-logo {
      font-family: "Montserrat", sans-serif;
      font-weight: 800;
      line-height: 1;
      margin-bottom: 5mm;
      display: flex;
      align-items: baseline;
    }
    .tt-p {
      font-size: 26pt;
      color: #ffffff;
      text-shadow: -1.8px -1px 0 #25f4ee, 1.8px 1px 0 #fe2c55;
      margin-right: 0.5mm;
    }
    .tt-rest {
      font-size: 13.5pt;
      color: #ffffff;
      letter-spacing: -0.02em;
    }
    .tt-search {
      height: 7mm;
      border-radius: 999px;
      background: #1c1c1e;
      display: flex;
      align-items: center;
      gap: 2mm;
      padding: 0 3mm;
      font-size: 7.4pt;
      color: #777777;
      margin-bottom: 5mm;
    }
    .tt-nav {
      display: flex;
      flex-direction: column;
      gap: 4.5mm;
      padding-left: 1mm;
    }
    .tt-nav-item {
      display: flex;
      align-items: center;
      gap: 2.8mm;
      font-size: 8.2pt;
      font-weight: 500;
      color: #ffffff;
    }
    .tt-nav-item.active {
      color: #fe2c55;
    }
    .tt-nav-avatar {
      width: 6.5mm;
      height: 6.5mm;
      border-radius: 50%;
      overflow: hidden;
      margin-top: 1mm;
      border: 1px solid #333;
    }
    .tt-nav-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .tt-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      grid-auto-rows: min-content;
      gap: 7mm 3.8mm;
      padding-top: 5mm;
      align-content: start;
    }
    .tt-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      min-width: 0;
    }
    .tt-poster {
      width: 100%;
      height: 72mm;
      border-radius: 2.5mm;
      overflow: hidden;
      background: #141416;
      display: block;
      border: 1px solid #222226;
    }
    .tt-poster img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .tt-meta {
      width: 100%;
      min-height: 24.5mm;
      margin-top: 2.2mm;
      margin-bottom: 2.5mm;
      display: flex;
      flex-direction: column;
    }
    .tt-title {
      font-size: 8.2pt;
      font-weight: 700;
      color: #ffffff;
      line-height: 1.25;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .tt-title a {
      color: inherit;
      text-decoration: none;
    }
    .tt-desc {
      font-size: 6.4pt;
      font-weight: 300;
      color: #cccccc;
      line-height: 1.3;
      margin-top: 1mm;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .tt-role-label {
      font-size: 6pt;
      color: #8a8a8a;
      margin-top: 1mm;
    }
    .tt-role {
      font-size: 6.3pt;
      font-weight: 300;
      color: #d8d8d8;
      line-height: 1.28;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .tt-qr {
      width: 33mm;
    }
    .tt-qr .qr-inner {
      width: 28mm;
      height: 28mm;
    }
  </style>
</head>
<body>
  <!-- PAGE 1: NETFLIX DARK RESUME -->
  <section class="sheet nf-sheet">
    <header class="nf-hero">
      <div class="nf-topbar">
        <div class="nf-top-left">
          <div class="nf-logo">RESUME</div>
          <nav class="nf-nav">
            <span>Video Producer</span>
            <span>Video Editor</span>
            <span>AI Video Production</span>
          </nav>
        </div>
        <div class="nf-top-right">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round">
            <circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.5" y2="16.5"/>
          </svg>
          <span>AI</span>
          <span>4K</span>
          <span class="nf-bell">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="#ffffff">
              <path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11a6 6 0 1 0-12 0v5l-2 2v1h16v-1l-2-2z"/>
            </svg>
          </span>
          <div class="nf-mini-avatar">${photoBase64 ? `<img src="${photoBase64}" alt="Avatar" />` : ""}</div>
        </div>
      </div>

      <div class="nf-hero-main">
        <div class="nf-hero-left">
          <div class="filmstrip">
            <div class="film-col">${sprockets}</div>
            <div class="film-frame">
              ${photoBase64 ? `<img src="${photoBase64}" alt="${esc(site.name)}" />` : ""}
            </div>
            <div class="film-col">${sprockets}</div>
          </div>
          <div class="nf-name-red">TAWAN</div>
          <div class="nf-surname">Uye-lar</div>
        </div>

        <div class="nf-hero-right">
          <div class="nf-play-circle">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="#e50914"><polygon points="8,5 20,12 8,19"/></svg>
          </div>
          <div class="nf-role-tag">${esc(site.role || "Video Producer & AI Video Editor")}</div>
          <p class="nf-intro">${esc(site.intro || "")}</p>
        </div>
      </div>
    </header>

    <div class="nf-body">
      <div class="nf-left">
        <div>
          <h2 class="nf-sec-title">ประวัติการศึกษา</h2>
          ${eduHtml}
        </div>

        <div>
          <h2 class="nf-sec-title">ทักษะการทำงาน</h2>
          <div class="nf-skill-grid">${skillsGridHtml}</div>
          <div class="nf-tags">
            <span class="nf-tag">คิดคอนเทนต์ &amp; วางสคริปต์</span>
            <span class="nf-tag">ถ่ายทำวิดีโอ</span>
            <span class="nf-tag">Motion Design</span>
            <span class="nf-tag">AI Workflow &amp; Automation</span>
            <span class="nf-tag">Adobe UXP / MCP</span>
          </div>
        </div>

        <div>
          <h2 class="nf-sec-title">ช่องทางการติดต่อ</h2>
          <ul class="nf-contact-list">
            <li>
              <span class="nf-contact-ico">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="#ffffff"><path d="M2 5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5zm2 .5l8 5.3 8-5.3V5H4v.5zM20 8l-8 5.3L4 8v11h16V8z"/></svg>
              </span>
              <a href="mailto:${esc(site.email || "Tawan.l@windowslive.com")}">${esc(site.email || "Tawan.l@windowslive.com")}</a>
            </li>
            <li>
              <span class="nf-contact-ico">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="#ffffff"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.24c1.1.37 2.3.56 3.6.56a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.6 21 3 13.4 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.56 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z"/></svg>
              </span>
              <a href="tel:0972275494">${esc(phoneLabel)} (ตะวัน)</a>
            </li>
            <li>
              <span class="nf-contact-ico">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#ffffff" stroke-width="2"><circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>
              </span>
              <a href="${esc(SITE_URL)}" target="_blank">${esc(SITE_URL.replace(/^https?:\/\//, ""))}</a>
            </li>
          </ul>
        </div>
      </div>

      <div class="nf-right">
        <h2 class="nf-sec-title">ประวัติการทำงาน</h2>
        <ol class="nf-timeline">${expHtml}</ol>
      </div>
    </div>
  </section>

  <!-- PAGES 2-4: YOUTUBE DARK HORIZONTAL LIST -->
  ${ytPagesHtml}

  <!-- PAGES 5-6: TIKTOK DARK VERTICAL GRID -->
  ${ttPagesHtml}
</body>
</html>`;

  await fsp.writeFile(TMP_HTML, html, "utf8");
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--virtual-time-budget=15000",
      "--print-to-pdf-no-header",
      `--print-to-pdf=${OUT_PDF}`,
      `file://${TMP_HTML}`,
    ],
    { stdio: "inherit" }
  );
  const stat = fs.statSync(OUT_PDF);
  console.log(
    `Generated ${OUT_PDF} (${(stat.size / 1024 / 1024).toFixed(2)} MB, ${totalPages} pages, ${horizontalProjects.length} horizontal + ${verticalProjects.length} vertical = ${projects.length} videos)`
  );
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
