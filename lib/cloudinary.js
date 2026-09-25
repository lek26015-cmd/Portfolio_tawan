// Minimal Cloudinary client (Upload API + Admin ping) — no dependencies.
// Configure in .env.local with the one line Cloudinary shows on its dashboard:
//   CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>

require("./env");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const https = require("node:https");
const crypto = require("node:crypto");

function parseConfig() {
  const url = process.env.CLOUDINARY_URL || "";
  const m = url.match(/^cloudinary:\/\/([^:]+):([^@]+)@([^/?#]+)/);
  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || m?.[3] || "",
    apiKey: process.env.CLOUDINARY_API_KEY || m?.[1] || "",
    apiSecret: process.env.CLOUDINARY_API_SECRET || m?.[2] || "",
    folder: (process.env.CLOUDINARY_FOLDER || "portfolio").replace(/^\/+|\/+$/g, ""),
    apiBase: (process.env.CLOUDINARY_API_BASE || "https://api.cloudinary.com").replace(/\/+$/, ""),
  };
}
const cfg = parseConfig();

const configured = () => Boolean(cfg.cloudName && cfg.apiKey && cfg.apiSecret);

// Cloudinary signature: sorted "k=v" pairs joined with "&", secret appended, SHA-1 hex.
function signParams(params, secret = cfg.apiSecret) {
  const toSign = Object.keys(params).filter((k) => params[k] !== undefined && params[k] !== "")
    .sort().map((k) => `${k}=${params[k]}`).join("&");
  return crypto.createHash("sha1").update(toSign + secret).digest("hex");
}

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const resourceTypeOf = (key) => (IMAGE_EXT.has(path.extname(key).toLowerCase()) ? "image" : "video");
// "videos/x.mp4" → public_id "portfolio/videos/x"
const publicIdOf = (key) => [cfg.folder, key.replace(/\.[^./]+$/, "")].filter(Boolean).join("/");

function send(method, urlStr, { headers = {}, body, auth } = {}) {
  const url = new URL(urlStr);
  const lib = url.protocol === "http:" ? http : https;
  return new Promise((resolve, reject) => {
    const req = lib.request({
      method, hostname: url.hostname, port: url.port || undefined, path: url.pathname + url.search,
      headers: { ...headers, ...(auth ? { authorization: "Basic " + Buffer.from(auth).toString("base64") } : {}) },
    }, (res) => {
      let text = "";
      res.on("data", (d) => (text += d));
      res.on("end", () => {
        let json = {};
        try { json = JSON.parse(text); } catch {}
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(json);
        reject(new Error(`Cloudinary: ${json.error?.message || `HTTP ${res.statusCode}`}`));
      });
    });
    req.on("error", reject);
    if (body && typeof body.pipe === "function") body.pipe(req);
    else req.end(body);
  });
}

// Multipart body streamed from disk: text fields first, then the file.
function multipart(fields, fileField, file) {
  const boundary = "----portfolio" + crypto.randomBytes(12).toString("hex");
  const head = Object.entries(fields).map(([k, v]) =>
    `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join("") +
    `--${boundary}\r\nContent-Disposition: form-data; name="${fileField}"; filename="${path.basename(file)}"\r\n` +
    "Content-Type: application/octet-stream\r\n\r\n";
  const tail = `\r\n--${boundary}--\r\n`;
  const length = Buffer.byteLength(head) + fs.statSync(file).size + Buffer.byteLength(tail);
  const { PassThrough } = require("node:stream");
  const stream = new PassThrough();
  stream.write(head);
  const rs = fs.createReadStream(file);
  rs.on("error", (e) => stream.destroy(e));
  rs.on("end", () => stream.end(tail));
  rs.pipe(stream, { end: false });
  return { stream, length, contentType: `multipart/form-data; boundary=${boundary}` };
}

async function putFile(key, file) {
  const type = resourceTypeOf(key);
  const params = { public_id: publicIdOf(key), overwrite: "true", invalidate: "true", timestamp: Math.floor(Date.now() / 1000) };
  const fields = { ...params, api_key: cfg.apiKey, signature: signParams(params) };
  const { stream, length, contentType } = multipart(fields, "file", file);
  const res = await send("POST", `${cfg.apiBase}/v1_1/${cfg.cloudName}/${type}/upload`, {
    headers: { "content-type": contentType, "content-length": length },
    body: stream,
  });
  if (!res.secure_url) throw new Error("Cloudinary: ไม่ได้รับลิงก์ไฟล์กลับมา");
  return res.secure_url;
}

async function deleteObject(key) {
  const params = { public_id: publicIdOf(key), invalidate: "true", timestamp: Math.floor(Date.now() / 1000) };
  const body = new URLSearchParams({ ...params, api_key: cfg.apiKey, signature: signParams(params) }).toString();
  await send("POST", `${cfg.apiBase}/v1_1/${cfg.cloudName}/${resourceTypeOf(key)}/destroy`, {
    headers: { "content-type": "application/x-www-form-urlencoded", "content-length": Buffer.byteLength(body) },
    body,
  });
}

// Checks the credentials without uploading anything.
async function check() {
  await send("GET", `${cfg.apiBase}/v1_1/${cfg.cloudName}/ping`, { auth: `${cfg.apiKey}:${cfg.apiSecret}` });
  return true;
}

const isRemote = (src) => /^https?:\/\//.test(src || "");

// "https://res.cloudinary.com/<cloud>/video/upload/v123/portfolio/videos/x.mp4" → "videos/x.mp4"
function keyFromUrl(url) {
  const m = (url || "").match(/^https?:\/\/res\.cloudinary\.com\/([^/]+)\/(?:video|image)\/upload\/(?:v\d+\/)?(.+)$/);
  if (!m || m[1] !== cfg.cloudName) return null;
  const id = decodeURIComponent(m[2]);
  const prefix = cfg.folder ? cfg.folder + "/" : "";
  return id.startsWith(prefix) ? id.slice(prefix.length) : null;
}

module.exports = {
  name: "Cloudinary",
  configured, cfg, label: () => cfg.cloudName,
  putFile, deleteObject, check, isRemote, keyFromUrl, signParams,
};
