// Local dev server + upload API for the admin page (admin.html).
// Runs only on this machine (127.0.0.1). The deployed site stays fully static.
//   npm run dev  →  http://localhost:5173  and  http://localhost:5173/admin.html

const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { spawn, spawnSync } = require("node:child_process");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 5173;
const VIDEOS = path.join(ROOT, "videos");
const INCOMING = path.join(VIDEOS, "_incoming");
const store = require("./lib/storage"); // Cloudinary / R2 / none — see lib/storage.js
// With cloud storage on, your local copies live here (git-ignored) and the site points at cloud URLs.
const CACHE = path.join(ROOT, ".media");
const CACHE_VIDEOS = path.join(CACHE, "videos");
const PROJECTS_FILE = path.join(ROOT, "assets/js/projects.js");
const SITE_FILE = path.join(ROOT, "assets/js/site.js");
const IMG_DIR = path.join(ROOT, "assets/img");
// Find ffmpeg even when the shell's PATH doesn't include where it was installed.
const FFMPEG = [
  process.env.FFMPEG, "ffmpeg",
  path.join(require("node:os").homedir(), ".local/bin/ffmpeg"),
  "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg",
].find((bin) => bin && spawnSync(bin, ["-version"]).status === 0);
const HAS_FFMPEG = Boolean(FFMPEG);

const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon",
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm",
  ".woff2": "font/woff2",
};

/* ---------- helpers ---------- */

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readJson(req, limit = 5e6) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error("Body too large"), { status: 413 });
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "null");
}

// Resolve a site-relative path like "videos/x.mp4" and refuse anything outside `base`.
function safeJoin(base, rel) {
  const p = path.resolve(ROOT, String(rel || "").replace(/^\/+/, ""));
  return p === base || p.startsWith(base + path.sep) ? p : null;
}

function slugify(name) {
  const s = name.normalize("NFKD").toLowerCase()
    .replace(/[^a-z0-9ก-๙]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return s || "clip";
}

function uniqueBase(slug) {
  let base = slug;
  const taken = (b) => fs.existsSync(path.join(VIDEOS, b + ".mp4")) || fs.existsSync(path.join(CACHE_VIDEOS, b + ".mp4"));
  for (let n = 2; taken(base); n++) base = `${slug}-${n}`;
  return base;
}

function run(cmd, args, onStderr) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let err = "";
    p.stderr.on("data", (d) => { err += d; onStderr?.(String(d)); });
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(err) : reject(new Error(err.split("\n").slice(-6).join("\n")))));
  });
}

// No ffprobe needed: parse `ffmpeg -i` output.
async function probe(file) {
  const out = await new Promise((resolve) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-i", file]);
    let s = "";
    p.stderr.on("data", (d) => (s += d));
    p.on("close", () => resolve(s));
    p.on("error", () => resolve(""));
  });
  const dur = out.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const size = out.match(/Stream #[^\n]*Video:[^\n]*?\s(\d{2,5})x(\d{2,5})/);
  const rot = out.match(/rotation of (-?\d+(?:\.\d+)?) degrees|rotate\s*:\s*(-?\d+)/);
  let [w, h] = size ? [Number(size[1]), Number(size[2])] : [0, 0];
  const deg = rot ? Math.abs(Number(rot[1] ?? rot[2])) % 180 : 0;
  if (deg === 90) [w, h] = [h, w];
  return {
    width: w, height: h,
    duration: dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : 0,
    hasVideo: Boolean(size),
  };
}

function aspectOf(w, h) {
  if (!w || !h) return "9:16";
  const r = w / h;
  const options = [["9:16", 9 / 16], ["4:5", 4 / 5], ["1:1", 1], ["16:9", 16 / 9]];
  return options.reduce((best, o) => (Math.abs(Math.log(r / o[1])) < Math.abs(Math.log(r / best[1])) ? o : best))[0];
}

/* ---------- projects.js read / write ---------- */

async function readProjects() {
  const code = await fsp.readFile(PROJECTS_FILE, "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { timeout: 1000 });
  return Array.isArray(sandbox.window.PROJECTS) ? sandbox.window.PROJECTS : [];
}

const FIELD_ORDER = ["title", "client", "year", "category", "role", "tools", "src", "preview", "poster", "aspect", "featured", "link", "description"];

async function writeProjects(list) {
  const clean = list.map((p) => {
    const o = {};
    for (const k of FIELD_ORDER) {
      const v = p[k];
      if (v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && !v.length)) continue;
      o[k] = k === "year" ? Number(v) || v : v;
    }
    return o;
  });
  const body =
    "/* ผลงานทั้งหมด — จัดการผ่านหน้า admin.html (รัน npm run dev) หรือแก้ไฟล์นี้ตรงๆ ก็ได้\n" +
    "   ลำดับในไฟล์ = ลำดับบนเว็บ */\n" +
    `window.PROJECTS = ${JSON.stringify(clean, null, 2)};\n`;
  const tmp = PROJECTS_FILE + ".tmp";
  await fsp.writeFile(tmp, body);
  await fsp.rename(tmp, PROJECTS_FILE); // atomic, so the site never reads a half-written file
}

/* ---------- site.js (profile) read / write ---------- */

async function readSite() {
  const sandbox = { window: {} };
  vm.runInNewContext(await fsp.readFile(SITE_FILE, "utf8"), sandbox, { timeout: 1000 });
  return sandbox.window.SITE || {};
}

async function writeSite(site) {
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const rows = (list, keys) => (Array.isArray(list) ? list : [])
    .map((r) => Object.fromEntries(keys.map((k) => [k, str(r?.[k])])))
    .filter((r) => keys.some((k) => r[k]));
  const clean = {
    name: str(site.name), role: str(site.role), photo: str(site.photo),
    tagline: str(site.tagline), intro: str(site.intro),
    location: str(site.location), email: str(site.email),
    socials: rows(site.socials, ["label", "url"]),
    experience: rows(site.experience, ["period", "role", "company", "detail"]),
    education: rows(site.education, ["period", "degree", "school", "detail"]),
    skills: (Array.isArray(site.skills) ? site.skills : [])
      .map((g) => ({ group: str(g?.group), items: (g?.items || []).map(str).filter(Boolean) }))
      .filter((g) => g.group || g.items.length),
  };
  const body =
    "/* ข้อมูลโปรไฟล์ — แก้ผ่านหน้า admin.html แท็บ \"โปรไฟล์\" (รัน npm run dev) หรือแก้ไฟล์นี้ตรงๆ ก็ได้ */\n" +
    `window.SITE = ${JSON.stringify(clean, null, 2)};\n`;
  await fsp.writeFile(SITE_FILE + ".tmp", body);
  await fsp.rename(SITE_FILE + ".tmp", SITE_FILE);
}

/* ---------- encoding for the web ---------- */

// Tuned for streaming, not archiving: capped bitrate so playback starts fast on phones,
// keyframe every 2s for quick seeking, ≤30fps, AAC audio, moov atom up front.
const WEB_ENCODE = [
  "-c:v", "libx264", "-preset", "medium", "-profile:v", "high",
  "-crf", "26", "-maxrate", "2800k", "-bufsize", "5600k",
  "-fpsmax", "30", "-g", "60",
  "-c:a", "aac", "-b:a", "128k", "-ac", "2",
  "-movflags", "+faststart",
];
const WEB_MAX_KBPS = 3300; // anything above this gets re-encoded by "optimize"

// 6-second silent 540p loop for cards / hero / strip — the full clip only loads in the viewer.
function makePreview(input, output, shape) {
  const scale = shape === "landscape" ? "scale=-2:540" : shape === "square" ? "scale=540:540" : "scale=540:-2";
  return run(FFMPEG, [
    "-hide_banner", "-y", "-ss", "0", "-t", "6", "-i", input,
    "-vf", `${scale},setsar=1,format=yuv420p`, "-an",
    "-c:v", "libx264", "-preset", "medium", "-crf", "30", "-maxrate", "900k", "-bufsize", "1800k",
    "-fpsmax", "30", "-g", "60", "-movflags", "+faststart", output,
  ]);
}

const shapeOf = (w, h) => { const r = w / h; return r > 1.2 ? "landscape" : r >= 0.9 ? "square" : "vertical"; };

/* ---------- upload jobs ---------- */

const jobs = new Map();

// Output frame sizes — every converted clip is exactly one of these.
const FRAME = { vertical: [1080, 1920], square: [1080, 1080], landscape: [1920, 1080] };

async function processUpload(job, tmpFile, originalName, compress, fit) {
  try {
    const info = await probe(tmpFile);
    if (!info.hasVideo) throw new Error("ไฟล์นี้ไม่ใช่วิดีโอ หรือ ffmpeg อ่านไม่ได้");
    const base = uniqueBase(slugify(path.parse(originalName).name));
    const outDir = store.configured() ? CACHE_VIDEOS : VIDEOS;
    await fsp.mkdir(outDir, { recursive: true });
    const outVideo = path.join(outDir, base + ".mp4");
    const outPoster = path.join(outDir, base + ".jpg");
    // Pick the output frame by shape: close to square (≈4:5 … 5:4 is too far) → 1:1.
    const ratio = info.width / info.height;
    const shape = ratio > 1.2 ? "landscape" : ratio >= 0.9 ? "square" : "vertical";
    const [W, H] = FRAME[shape];
    let outW = info.width, outH = info.height;

    job.status = "processing";
    if (compress) {
      // Exactly 1080x1920 or 1920x1080. A clip with a different shape is either
      // letterboxed ("pad", nothing cut) or scaled up and centre-cropped ("crop").
      const frame = fit === "crop"
        ? `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}`
        : `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black`;
      const args = [
        "-hide_banner", "-y", "-i", tmpFile,
        "-vf", `${frame},setsar=1,format=yuv420p`,
        ...WEB_ENCODE,
        "-progress", "pipe:2", "-nostats",
        outVideo,
      ];
      await run(FFMPEG, args, (chunk) => {
        const m = chunk.match(/out_time_us=(\d+)/g);
        if (m && info.duration) {
          const us = Number(m[m.length - 1].split("=")[1]);
          job.progress = Math.min(0.99, us / 1e6 / info.duration);
        }
      });
      await fsp.unlink(tmpFile).catch(() => {});
      [outW, outH] = [W, H];
    } else if (/\.mp4$/i.test(tmpFile)) {
      await fsp.rename(tmpFile, outVideo);
    } else {
      // .mov/.webm etc. without re-encoding: just rewrap into an MP4 container.
      await run(FFMPEG, ["-hide_banner", "-y", "-i", tmpFile, "-c", "copy", "-movflags", "+faststart", outVideo]);
      await fsp.unlink(tmpFile).catch(() => {});
    }

    const at = Math.min(1, info.duration / 3 || 0).toFixed(2);
    await run(FFMPEG, [
      "-hide_banner", "-y", "-ss", at, "-i", outVideo, "-frames:v", "1",
      "-vf", shape === "vertical" ? "scale=-2:1280" : shape === "square" ? "scale=1080:1080" : "scale=1280:-2", "-q:v", "3", outPoster,
    ]).catch(() => {});

    const stat = await fsp.stat(outVideo);
    let src = `videos/${base}.mp4`;
    let poster = fs.existsSync(outPoster) ? `videos/${base}.jpg` : undefined;
    const outPreview = path.join(outDir, base + "-preview.mp4");
    let preview = (await makePreview(outVideo, outPreview, shape).then(() => true, () => false)) ? `videos/${base}-preview.mp4` : undefined;
    if (store.configured()) {
      job.stage = "uploading";
      src = await store.putFile(src, outVideo);
      if (poster) poster = await store.putFile(poster, outPoster);
      if (preview) preview = await store.putFile(preview, outPreview);
    }
    job.status = "done";
    job.progress = 1;
    job.result = {
      src,
      preview,
      poster,
      aspect: aspectOf(outW, outH),
      width: outW, height: outH,
      source: { width: info.width, height: info.height },
      // Only when conversion was skipped and the file isn't one of the standard frames.
      warning: !compress && !Object.values(FRAME).some(([w, h]) => w === outW && h === outH)
        ? `ไฟล์เป็น ${outW}×${outH} ไม่ใช่ 1080×1920 / 1080×1080 / 1920×1080`
        : undefined,
      duration: Math.round(info.duration * 10) / 10,
      bytes: stat.size,
      title: path.parse(originalName).name.replace(/[-_]+/g, " ").trim(),
    };
  } catch (e) {
    job.status = "error";
    job.error = e.message;
    await fsp.unlink(tmpFile).catch(() => {});
  }
}

/* ---------- cloud storage helpers ---------- */

// Where the actual file for a project's src lives on this machine (if anywhere).
function localPathFor(src) {
  const key = store.isRemote(src) ? store.keyFromUrl(src) : src;
  if (!key) return null;
  const inCache = path.resolve(CACHE, key);
  const candidates = [inCache.startsWith(CACHE + path.sep) ? inCache : null, safeJoin(VIDEOS, key)];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

async function migrateToCloud(job) {
  try {
    const pending = (await readProjects()).filter((p) => !store.isRemote(p.src) || (p.poster && !store.isRemote(p.poster)));
    job.total = pending.length;
    for (const p of pending) {
      const moves = {};
      for (const field of ["src", "poster"]) {
        const rel = p[field];
        if (!rel || store.isRemote(rel)) continue;
        const file = safeJoin(VIDEOS, rel);
        if (!file || !fs.existsSync(file)) { job.errors.push(`${p.title}: ไม่พบไฟล์ ${rel}`); continue; }
        job.current = `${p.title} (${field === "src" ? "วิดีโอ" : "ภาพปก"})`;
        moves[rel] = { url: await store.putFile(rel, file), file };
      }
      // Re-read before each write so edits made meanwhile aren't lost.
      const list = await readProjects();
      for (const x of list) {
        if (moves[x.src]) x.src = moves[x.src].url;
        if (x.poster && moves[x.poster]) x.poster = moves[x.poster].url;
      }
      await writeProjects(list);
      // Keep your local copy, just out of the deployed folder.
      await fsp.mkdir(CACHE_VIDEOS, { recursive: true });
      for (const { file } of Object.values(moves)) {
        await fsp.rename(file, path.join(CACHE_VIDEOS, path.basename(file))).catch(() => {});
      }
      job.done++;
      job.progress = job.done / job.total;
    }
    job.status = "done";
    job.progress = 1;
  } catch (e) {
    job.status = "error";
    job.error = e.message;
  }
}

async function optimizeAll(job) {
  try {
    const todo = await readProjects();
    job.total = todo.length;
    const originals = path.join(CACHE, "originals");
    await fsp.mkdir(originals, { recursive: true });

    for (const p of todo) {
      job.current = p.title;
      const file = localPathFor(p.src);
      if (!file) { job.errors.push(`${p.title}: ไม่พบไฟล์ในเครื่อง`); job.done++; continue; }
      const info = await probe(file);
      const shape = shapeOf(info.width, info.height);
      const kbps = info.duration ? (fs.statSync(file).size * 8) / info.duration / 1000 : 0;
      const dir = path.dirname(file);
      const base = path.parse(file).name;
      const update = {};

      // 1) Heavy file → web encode (same size/frame, lower bitrate). Keep the old one as a backup.
      if (kbps > WEB_MAX_KBPS) {
        job.stage = `ย่อไฟล์ (${Math.round(kbps)} kb/s)`;
        const tmp = path.join(dir, `${base}.web-tmp.mp4`);
        await run(FFMPEG, ["-hide_banner", "-y", "-i", file, "-vf", "setsar=1,format=yuv420p", ...WEB_ENCODE, tmp]);
        const before = fs.statSync(file).size, after = fs.statSync(tmp).size;
        if (after < before) {
          await fsp.copyFile(file, path.join(originals, path.basename(file)));
          await fsp.rename(tmp, file);
          job.saved += before - after;
          update.src = true;
        } else {
          await fsp.unlink(tmp);
        }
      }

      // 2) Light preview for cards / hero.
      job.stage = "ทำคลิปพรีวิว";
      const previewFile = path.join(dir, `${base}-preview.mp4`);
      await makePreview(file, previewFile, shape);
      update.preview = true;

      // 3) Publish (cloud → new version URL; local → path in videos/).
      job.stage = "อัปโหลด";
      const key = (f) => `videos/${path.basename(f)}`;
      const urls = {};
      if (store.configured() && store.isRemote(p.src)) {
        if (update.src) urls.src = await store.putFile(key(file), file);
        urls.preview = await store.putFile(key(previewFile), previewFile);
      } else {
        urls.preview = key(previewFile);
      }

      const list = await readProjects(); // re-read so edits made meanwhile aren't lost
      for (const x of list) if (x.src === p.src) Object.assign(x, urls);
      await writeProjects(list);
      job.done++;
      job.progress = job.done / job.total;
    }
    job.status = "done";
    job.progress = 1;
  } catch (e) {
    job.status = "error";
    job.error = e.message;
  }
}

/* ---------- API ---------- */

async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;

  if (route === "GET /api/status") {
    const local = (await readProjects()).filter((p) => !store.isRemote(p.src)).length;
    return send(res, 200, {
      ffmpeg: HAS_FFMPEG,
      storage: { configured: store.configured(), name: store.name, label: store.label(), localProjects: local },
    });
  }

  if (route === "GET /api/storage/check") {
    if (!store.configured()) return send(res, 200, { ok: false, error: "ยังไม่ได้ตั้งค่า .env.local" });
    try { await store.check(); return send(res, 200, { ok: true }); }
    catch (e) { return send(res, 200, { ok: false, error: e.message }); }
  }

  // Re-encode heavy clips for streaming and give every clip a light preview.
  if (route === "POST /api/optimize") {
    if (!HAS_FFMPEG) return send(res, 400, { error: "ต้องมี ffmpeg" });
    const id = crypto.randomUUID();
    const job = { id, status: "processing", progress: 0, done: 0, total: 0, errors: [], saved: 0 };
    jobs.set(id, job);
    optimizeAll(job);
    return send(res, 202, { jobId: id });
  }

  // Move every project still stored in videos/ to cloud storage and point it at the cloud URL.
  if (route === "POST /api/storage/migrate") {
    if (!store.configured()) return send(res, 400, { error: "ยังไม่ได้ตั้งค่าที่เก็บวิดีโอใน .env.local" });
    const id = crypto.randomUUID();
    const job = { id, status: "processing", progress: 0, done: 0, total: 0, errors: [] };
    jobs.set(id, job);
    migrateToCloud(job);
    return send(res, 202, { jobId: id });
  }

  if (route === "GET /api/projects") return send(res, 200, await readProjects());

  if (route === "GET /api/site") return send(res, 200, await readSite());

  if (route === "PUT /api/site") {
    const site = await readJson(req);
    if (!site || typeof site !== "object" || Array.isArray(site)) return send(res, 400, { error: "Expected an object" });
    await writeSite(site);
    return send(res, 200, { ok: true });
  }

  // Profile photo: any image ffmpeg can read → square-ish JPEG, long side ≤ 1200px.
  if (route === "PUT /api/photo") {
    await fsp.mkdir(IMG_DIR, { recursive: true });
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > 30e6) return send(res, 413, { error: "รูปใหญ่เกิน 30MB" });
      chunks.push(c);
    }
    const out = path.join(IMG_DIR, "profile.jpg");
    if (HAS_FFMPEG) {
      const tmp = path.join(IMG_DIR, `_upload-${crypto.randomUUID()}`);
      await fsp.writeFile(tmp, Buffer.concat(chunks));
      try {
        await run(FFMPEG, ["-hide_banner", "-y", "-i", tmp, "-frames:v", "1",
          "-vf", "scale='min(1200,iw)':'min(1200,ih)':force_original_aspect_ratio=decrease", "-q:v", "3", out]);
      } catch {
        return send(res, 400, { error: "อ่านไฟล์รูปไม่ได้ — ใช้ .jpg .png หรือ .webp" });
      } finally {
        await fsp.unlink(tmp).catch(() => {});
      }
    } else {
      await fsp.writeFile(out, Buffer.concat(chunks));
    }
    return send(res, 200, { photo: "assets/img/profile.jpg" });
  }

  if (route === "PUT /api/projects") {
    const list = await readJson(req);
    if (!Array.isArray(list)) return send(res, 400, { error: "Expected an array" });
    await writeProjects(list);
    return send(res, 200, { ok: true, count: list.length });
  }

  // Raw file body (no multipart parsing needed). ?name=original.mov&compress=1
  if (route === "POST /api/upload") {
    const name = url.searchParams.get("name") || "clip.mp4";
    const compress = url.searchParams.get("compress") !== "0";
    const fit = url.searchParams.get("fit") === "crop" ? "crop" : "pad";
    if (!HAS_FFMPEG && !/\.mp4$/i.test(name)) {
      return send(res, 400, { error: "ไม่พบ ffmpeg ในเครื่อง — อัปโหลดได้เฉพาะไฟล์ .mp4" });
    }
    await fsp.mkdir(INCOMING, { recursive: true });
    const tmp = path.join(INCOMING, crypto.randomUUID() + path.extname(name));
    await new Promise((resolve, reject) => {
      const ws = fs.createWriteStream(tmp);
      req.pipe(ws);
      ws.on("finish", resolve);
      ws.on("error", reject);
      req.on("error", reject);
    });
    const id = crypto.randomUUID();
    const job = { id, status: "queued", progress: 0 };
    jobs.set(id, job);
    if (HAS_FFMPEG) processUpload(job, tmp, name, compress, fit);
    else processUploadNoFfmpeg(job, tmp, name);
    return send(res, 202, { jobId: id });
  }

  const jobMatch = url.pathname.match(/^\/api\/jobs\/([\w-]+)$/);
  if (req.method === "GET" && jobMatch) {
    const job = jobs.get(jobMatch[1]);
    return job ? send(res, 200, job) : send(res, 404, { error: "Job not found" });
  }

  // New poster from a frame of the clip. ?for=<src>&t=<seconds>&old=<current poster>
  // Grabbed here with ffmpeg (not a browser canvas) so it also works for clips in the cloud.
  if (route === "PUT /api/poster") {
    const src = url.searchParams.get("for") || "";
    const t = Math.max(0, Number(url.searchParams.get("t")) || 0).toFixed(2);
    const input = localPathFor(src) || (store.isRemote(src) ? src : null);
    if (!input) return send(res, 400, { error: "หาไฟล์วิดีโอไม่เจอ" });
    const base = path.parse(store.keyFromUrl(src) || src).name;
    const remote = store.isRemote(src);
    // Remote posters are cached hard, so a new frame gets a new file name.
    const name = remote ? `${base}-p${Date.now().toString(36)}.jpg` : `${base}.jpg`;
    const dir = remote ? CACHE_VIDEOS : VIDEOS;
    await fsp.mkdir(dir, { recursive: true });
    const out = path.join(dir, name);
    await run(FFMPEG, ["-hide_banner", "-y", "-ss", t, "-i", input, "-frames:v", "1",
      "-vf", "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease", "-q:v", "3", out]);
    if (!remote) return send(res, 200, { poster: `videos/${name}` });
    const poster = await store.putFile(`videos/${name}`, out);
    const old = store.keyFromUrl(url.searchParams.get("old"));
    if (old && old !== `videos/${name}`) store.deleteObject(old).catch(() => {});
    return send(res, 200, { poster });
  }

  // Delete media files belonging to a removed project.
  if (route === "POST /api/delete-media") {
    const { files = [] } = await readJson(req);
    const removed = [];
    for (const f of files) {
      const key = store.keyFromUrl(f);
      if (key) {
        await store.deleteObject(key).catch(() => {});
        await fsp.unlink(path.join(CACHE, key)).catch(() => {});
        removed.push(f);
        continue;
      }
      const p = safeJoin(VIDEOS, f);
      if (p && fs.existsSync(p)) { await fsp.unlink(p); removed.push(f); }
    }
    return send(res, 200, { removed });
  }

  return send(res, 404, { error: "Unknown API route" });
}

async function processUploadNoFfmpeg(job, tmp, name) {
  try {
    const base = uniqueBase(slugify(path.parse(name).name));
    await fsp.rename(tmp, path.join(VIDEOS, base + ".mp4"));
    Object.assign(job, { status: "done", progress: 1, result: { src: `videos/${base}.mp4`, aspect: "9:16", title: path.parse(name).name } });
  } catch (e) {
    Object.assign(job, { status: "error", error: e.message });
  }
}

/* ---------- static files (with Range support so video seeking works in Safari) ---------- */

async function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const file = safeJoin(ROOT, rel);
  if (!file || rel.includes("/.") || rel.startsWith("/server.js")) return send(res, 404, "Not found", "text/plain");

  let stat;
  try { stat = await fsp.stat(file); } catch { return send(res, 404, "Not found", "text/plain"); }
  if (stat.isDirectory()) return send(res, 404, "Not found", "text/plain");

  const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
  const headers = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "no-cache" };
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);

  if (range) {
    let start = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
    if (start >= stat.size || start < 0) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      return res.end();
    }
    end = Math.min(end, stat.size - 1);
    res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }

  res.writeHead(200, { ...headers, "Content-Length": stat.size });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).pipe(res);
}

async function handler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    return await serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    send(res, e.status || 500, { error: e.message });
  }
}

// Keep idle connections open longer than clients do, so an upload never lands on a
// socket the server has just closed (ECONNRESET). No request timeout for big uploads.
function makeServer() {
  const s = http.createServer(handler);
  s.keepAliveTimeout = 65_000;
  s.headersTimeout = 66_000;
  s.requestTimeout = 0;
  return s;
}

// Loopback only (IPv4 + IPv6) — not reachable from other devices on the network.
makeServer().listen(PORT, "::1").on("error", () => {});
makeServer().listen(PORT, "127.0.0.1", () => {
  console.log(`\n  เว็บ:            http://localhost:${PORT}`);
  console.log(`  หน้าจัดการผลงาน: http://localhost:${PORT}/admin.html`);
  console.log(`  ffmpeg:         ${HAS_FFMPEG ? `พร้อม (${FFMPEG})` : "ไม่พบ — อัปโหลดได้เฉพาะ .mp4"}\n`);
});
