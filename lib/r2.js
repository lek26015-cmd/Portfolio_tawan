// Minimal Cloudflare R2 client (S3 API, AWS Signature V4) — no dependencies.
// Credentials come from .env.local (never committed). See README → "เก็บวิดีโอบน Cloudflare R2".

const fs = require("node:fs");
const path = require("node:path");
const https = require("node:https");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");

// Tiny .env.local loader: KEY=value lines, # comments, optional quotes.
function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith("#")) continue;
    const value = m[2].replace(/^(['"])(.*)\1$/, "$2");
    if (!(m[1] in process.env)) process.env[m[1]] = value;
  }
}
loadEnv();

const cfg = {
  accountId: process.env.R2_ACCOUNT_ID || "",
  accessKeyId: process.env.R2_ACCESS_KEY_ID || "",
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
  bucket: process.env.R2_BUCKET || "",
  publicUrl: (process.env.R2_PUBLIC_URL || "").replace(/\/+$/, ""),
};

const configured = () => Boolean(cfg.accountId && cfg.accessKeyId && cfg.secretAccessKey && cfg.bucket && cfg.publicUrl);
const host = () => `${cfg.accountId}.r2.cloudflarestorage.com`;

const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => crypto.createHmac("sha256", key).update(data).digest();
// SigV4 wants RFC 3986 encoding: encodeURIComponent leaves !'()* alone, so encode those too.
const rfc3986 = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const encodeKey = (key) => key.split("/").map(rfc3986).join("/");

// AWS Signature V4. `opts` exists so the signer can be checked against AWS's published example.
function sign(method, urlPath, query = "", opts = {}) {
  const {
    hostName = host(), region = "auto", service = "s3",
    amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, ""), // 20260925T120000Z
    payloadHash = "UNSIGNED-PAYLOAD", // lets us stream large files without hashing them first
    extraHeaders = {},
    accessKeyId = cfg.accessKeyId, secretAccessKey = cfg.secretAccessKey,
  } = opts;
  const date = amzDate.slice(0, 8);
  const headers = { host: hostName, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate, ...extraHeaders };
  const names = Object.keys(headers).map((k) => k.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  const signedHeaders = names.join(";");
  const canonicalHeaders = names.map((k) => `${k}:${lower[k]}\n`).join("");
  const canonicalRequest = [method, urlPath, query, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/${region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonicalRequest)].join("\n");
  const kSigning = [region, service, "aws4_request"].reduce((k, part) => hmac(k, part), hmac(`AWS4${secretAccessKey}`, date));
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  return {
    headers: {
      ...headers,
      authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    signature,
  };
}

function request(method, key, { query = "", body, headers = {} } = {}) {
  const urlPath = `/${rfc3986(cfg.bucket)}${key ? "/" + encodeKey(key) : ""}`;
  return new Promise((resolve, reject) => {
    const req = https.request({
      method, host: host(), path: urlPath + (query ? `?${query}` : ""),
      headers: { ...sign(method, urlPath, query).headers, ...headers },
    }, (res) => {
      let text = "";
      res.on("data", (d) => (text += d));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve({ status: res.statusCode, text });
        const code = text.match(/<Code>([^<]+)<\/Code>/)?.[1] || `HTTP ${res.statusCode}`;
        const msg = text.match(/<Message>([^<]+)<\/Message>/)?.[1] || "";
        reject(new Error(`R2 ${method} ${key || "(bucket)"}: ${code} ${msg}`.trim()));
      });
    });
    req.on("error", reject);
    if (body && typeof body.pipe === "function") body.pipe(req);
    else req.end(body);
  });
}

const MIME = { ".mp4": "video/mp4", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

async function putFile(key, file) {
  const size = fs.statSync(file).size;
  await request("PUT", key, {
    body: fs.createReadStream(file),
    headers: {
      "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "content-length": size,
      "cache-control": "public, max-age=31536000", // file names change when content changes
    },
  });
  return `${cfg.publicUrl}/${encodeKey(key)}`;
}

const deleteObject = (key) => request("DELETE", key);

// Can we list the bucket and write to it? Used by the admin's status line.
async function check() {
  await request("GET", "", { query: "list-type=2&max-keys=1" });
  const probe = `_healthcheck/${Date.now()}.txt`;
  await request("PUT", probe, { body: "ok", headers: { "content-type": "text/plain", "content-length": 2 } });
  await deleteObject(probe);
  return true;
}

// "videos/x.mp4" ↔ "https://pub-….r2.dev/videos/x.mp4"
const isRemote = (src) => /^https?:\/\//.test(src || "");
const keyFromUrl = (url) =>
  url && cfg.publicUrl && url.startsWith(cfg.publicUrl + "/") ? decodeURIComponent(url.slice(cfg.publicUrl.length + 1)) : null;

module.exports = { configured, cfg, putFile, deleteObject, check, isRemote, keyFromUrl, sign };
