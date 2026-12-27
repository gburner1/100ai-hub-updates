/* 100AI Hub engine: a small local web server the app window talks to.
 * Sends jobs to reAPI, polls them, saves results to the library folder,
 * uploads local files to temporary hosts (reAPI only accepts public links).
 * Runs inside Electron, or on its own with `node engine.js` for testing.
 */
"use strict";
const http = require("http");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");
const os = require("os");
const https = require("https");
const { execFile } = require("child_process");
const { embedInfo } = require("./meta");

const VERSION = "2.9.10";
const ENV = process.env;
const POLL_MS = Number(ENV.HUB_POLL_MS || 6000);
const URLS = {
  litter: ENV.HUB_LITTER_URL || "https://litterbox.catbox.moe/resources/internals/api.php",
  uguu: ENV.HUB_UGUU_URL || "https://uguu.se/upload",
  tmpfiles: ENV.HUB_TMPFILES_URL || "https://tmpfiles.org/api/v1/upload",
  catbox: ENV.HUB_CATBOX_URL || "https://catbox.moe/user/api.php",
  nullpointer: ENV.HUB_0X0_URL || "https://0x0.st",
  doh: (ENV.HUB_DOH_URLS || "https://dns.google/resolve,https://cloudflare-dns.com/dns-query,https://1.1.1.1/dns-query,https://8.8.8.8/resolve,https://dns.quad9.net:5053/dns-query").split(","),
  imgbb: ENV.HUB_IMGBB_URL || "https://api.imgbb.com/1/upload",
};
const UPLOAD_LIMIT_MB = { image: 30, video: 200, audio: 15 };
const DONE = new Set(["completed", "succeeded", "success", "succeed", "finished"]);
const FAILED = new Set(["failed", "error", "cancelled", "canceled", "rejected", "expired", "timeout"]);

class HubError extends Error { constructor(msg, status = 502) { super(msg); this.status = status; } }

// "Fast start" for MP4/MOV: move the moov box (duration, index) in front of the media data, the way
// qt-faststart does. Servers that measure a video from its link can then read its length from the first
// few kilobytes. Returns the original buffer untouched if the file is already fast-start or unusual.
function faststart(buf) {
  try {
    const boxes = []; let off = 0;
    while (off + 8 <= buf.length) {
      let size = buf.readUInt32BE(off); const type = buf.toString("latin1", off + 4, off + 8); let hdr = 8;
      if (size === 1) { if (off + 16 > buf.length) return buf; size = Number(buf.readBigUInt64BE(off + 8)); hdr = 16; }
      else if (size === 0) size = buf.length - off;
      if (size < hdr || off + size > buf.length) return buf;
      boxes.push({ type, off, size }); off += size;
    }
    if (off !== buf.length || !boxes.length || boxes[0].type !== "ftyp") return buf;
    const mi = boxes.findIndex((b) => b.type === "moov"), di = boxes.findIndex((b) => b.type === "mdat");
    if (mi < 0 || di < 0 || mi < di) return buf; // already fast-start (or nothing to do)
    const moov = Buffer.from(buf.subarray(boxes[mi].off, boxes[mi].off + boxes[mi].size));
    const delta = moov.length; const CONT = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf"]);
    let ok = true;
    (function walk(start, end) {
      let p = start;
      while (p + 8 <= end && ok) {
        let size = moov.readUInt32BE(p); const type = moov.toString("latin1", p + 4, p + 8); let hdr = 8;
        if (size === 1) { size = Number(moov.readBigUInt64BE(p + 8)); hdr = 16; } else if (size === 0) size = end - p;
        if (size < hdr || p + size > end) { ok = false; return; }
        if (type === "cmov") { ok = false; return; }
        if (CONT.has(type)) walk(p + hdr, p + size);
        else if (type === "stco") {
          const n = moov.readUInt32BE(p + hdr + 4);
          for (let i = 0; i < n; i++) { const q = p + hdr + 8 + i * 4; const v = moov.readUInt32BE(q) + delta; if (v > 0xffffffff) { ok = false; return; } moov.writeUInt32BE(v, q); }
        } else if (type === "co64") {
          const n = moov.readUInt32BE(p + hdr + 4);
          for (let i = 0; i < n; i++) { const q = p + hdr + 8 + i * 8; moov.writeBigUInt64BE(moov.readBigUInt64BE(q) + BigInt(delta), q); }
        }
        p += size;
      }
    })(8, moov.length);
    if (!ok) return buf;
    const parts = [];
    for (let i = 0; i < boxes.length; i++) {
      if (i === mi) continue;
      if (i === di) parts.push(moov);
      parts.push(buf.subarray(boxes[i].off, boxes[i].off + boxes[i].size));
    }
    return Buffer.concat(parts);
  } catch { return buf; }
}

function createEngine(opts = {}) {
  const dataDir = opts.dataDir || path.join(os.homedir(), ".100ai-hub");
  // UI files come from the first folder that has them (an update's folder, then the installed app's)
  const webDirs = [].concat(opts.webDir || path.join(__dirname, "ui"));
  const webFile = (rel) => { for (const d of webDirs) { const f = within(d, rel); if (f && fs.existsSync(f)) return f; } return null; };
  const hooks = opts.hooks || {};
  fs.mkdirSync(dataDir, { recursive: true });
  const F = { settings: path.join(dataDir, "settings.json"), jobs: path.join(dataDir, "jobs.json"), prompts: path.join(dataDir, "prompts.json"), projects: path.join(dataDir, "projects.json") };

  // ------------------------------------------------------------ storage
  const readJson = (file, def) => {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); }
    catch (e) {
      if (e.code !== "ENOENT") { try { fs.copyFileSync(file, file + ".damaged-" + Date.now()); } catch {} }
      return def;
    }
  };
  const writeJson = (file, data) => {
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  };
  let settings = Object.assign({
    api_key: "", imgbb_key: "", upload_expiry: "24h", sb_url: "", sb_key: "", keys: {},
    base_url: ENV.HUB_REAPI_BASE || "https://reapi.ai",
    library_dir: opts.libraryDir || path.join(os.homedir(), "Documents", "100AI Hub"),
  }, readJson(F.settings, {}));
  if (ENV.HUB_REAPI_BASE) settings.base_url = ENV.HUB_REAPI_BASE;
  let jobs = readJson(F.jobs, []);
  let prompts = readJson(F.prompts, []);
  let projects = readJson(F.projects, []);
  const saveProjects = () => writeJson(F.projects, projects);
  const PROJECT_COLORS = ["#f5c542", "#e2d4ff", "#c46a4f", "#4fd1a1", "#5ea8ff", "#ff6fb5", "#d9ff43", "#ff8a3d", "#a0a0a0"];
  const validProject = (id) => (id && projects.some((p) => p.id === id) ? id : null);
  const saveSettings = () => writeJson(F.settings, settings);
  let saveTimer = null;
  const saveJobs = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => writeJson(F.jobs, jobs), 150); };
  const saveJobsNow = () => { clearTimeout(saveTimer); writeJson(F.jobs, jobs); };
  for (const j of jobs) if (j.retrying) { j.retrying = false; j.status = "failed"; j.error = j.error || "The app closed during an automatic retry. Please try again."; }
  const libDir = () => { fs.mkdirSync(settings.library_dir, { recursive: true }); return settings.library_dir; };
  libDir();

  // ------------------------------------------------------------ stealth mode
  // Hidden generations live in a hidden, system-flagged subfolder and are left out of every API answer
  // unless the caller holds the in-memory unlock token (issued only after the PIN is entered).
  const PRIV = ".100ai-private";
  const privDir = () => {
    const d = path.join(libDir(), PRIV);
    if (!fs.existsSync(d)) { fs.mkdirSync(d, { recursive: true }); if (process.platform === "win32") execFile("attrib", ["+h", "+s", d], () => {}); }
    return d;
  };
  const fileDir = (job) => (job.hidden ? privDir() : libDir());
  let stealthTok = null, stealthExp = 0, pinFails = 0, pinLockUntil = 0;
  const idleMin = () => Math.min(240, Math.max(1, Number((settings.stealth || {}).idle) || 10));
  function unlocked(req) {
    const t = req.headers["x-stealth"] || "";
    if (!stealthTok || !t || Date.now() > stealthExp) return false;
    const a = Buffer.from(String(t)), b = Buffer.from(stealthTok);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    stealthExp = Date.now() + idleMin() * 60000; // activity keeps it open
    return true;
  }
  const hashPin = (pin, salt) => crypto.scryptSync(String(pin), Buffer.from(salt, "hex"), 32).toString("hex");
  function pinOk(pin) {
    const st = settings.stealth || {}; if (!st.hash) return false;
    const a = Buffer.from(hashPin(pin, st.salt), "hex"), b = Buffer.from(st.hash, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const validPin = (p) => /^\d{4,12}$/.test(String(p || ""));
  async function moveFiles(job) { // put a job's files where its hidden flag says they belong
    const want = fileDir(job);
    for (const f of job.files || []) {
      for (const from of [path.join(libDir(), f.name), path.join(privDir(), f.name)]) {
        if (from !== path.join(want, f.name) && fs.existsSync(from)) { try { await fsp.rename(from, path.join(want, f.name)); } catch {} }
      }
    }
  }
  // ---- optional per-project PINs: a locked project's generations stay out of every answer until its PIN is entered
  const projKeys = new Map(); // project id -> token, memory only (gone when the app closes)
  const pubProj = (pr) => ({ id: pr.id, name: pr.name, color: pr.color, created: pr.created, locked: !!pr.pin });
  const lockedProj = (id) => { const pr = id && projects.find((x) => x.id === id); return !!(pr && pr.pin); };
  function projOpen(req, id) {
    const tok = projKeys.get(id); if (!tok) return false;
    const sent = String(req.headers["x-proj-keys"] || "").split(",").map((x) => x.split(":")).find((x) => x[0] === id);
    if (!sent || !sent[1]) return false;
    const a = Buffer.from(sent[1]), b = Buffer.from(tok);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const canSee = (req, job) => (!job.hidden || unlocked(req)) && (!lockedProj(job.project) || projOpen(req, job.project));
  const projPinOk = (pr, pin) => {
    if (!pr.pin || pin === undefined || pin === null) return false;
    const a = Buffer.from(hashPin(pin, pr.pin.salt), "hex"), b = Buffer.from(pr.pin.hash, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  const unlockedQ = (req, u) => unlocked({ headers: { "x-stealth": req.headers["x-stealth"] || u.searchParams.get("k") || "" } });
  const ghostId = (id) => "g" + crypto.createHash("sha1").update(String(id)).digest("hex").slice(0, 11);
  const ghost = (j) => ({ id: ghostId(j.id), ghost: true, kind: j.kind, status: j.status, cost: j.cost, estimate: j.estimate, created: j.created,
    model_name: "Other", model_card: "", project: null, files: [], remote_urls: [], favorite: false });

  // ------------------------------------------------------------ outbound
  async function fetchJson(url, init = {}, timeoutMs = 60000, label = "reAPI") {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    let res, text;
    try {
      res = await fetch(url, { ...init, signal: ac.signal, headers: { "User-Agent": "100AI-Hub/" + VERSION, Accept: "application/json", ...(init.headers || {}) } });
      text = await res.text();
    } catch (e) {
      if (e.name === "AbortError") throw new HubError("The request timed out. Check your internet connection.");
      throw new HubError("Could not reach the server (" + (e.cause && e.cause.code || e.message) + "). Check your internet connection.");
    } finally { clearTimeout(t); }
    let json = null;
    try { json = text ? JSON.parse(text) : {}; } catch { /* not json */ }
    if (!res.ok) { const err = new HubError(friendlyError(res.status, json, text, label), res.status); err.json = json; throw err; }
    if (json === null) throw new HubError("The server sent a response that wasn't valid JSON.");
    return json;
  }
  // Add a plain-English hint to the provider errors people hit most.
  function explain(msg) {
    const m = String(msg);
    if (/green net|80006|safety|content polic|PROHIBITED_CONTENT|PolicyViolation|copyright/i.test(m))
      return "Blocked by the model provider's safety check (prompt, reference or result). Rewording or using a different reference usually helps. " + m;
    if (/couldn't download an input file|download.*input|not publicly accessible/i.test(m))
      return "The model couldn't fetch one of your uploaded files (its temporary link may have expired). Remove the file, add it again and retry. " + m;
    if (/30002|determine input video duration/i.test(m))
      return "reAPI couldn't measure your video's length, usually because it couldn't download the video from the upload service, or the file is unusual. Nothing was charged. Re-adding the video, or exporting it as a normal MP4 (H.264), usually fixes it. " + m;
    if (/image format is not supported|parameter `image`/i.test(m))
      return "The model couldn't read your reference image. Re-add it so the app converts it to a standard JPG/PNG, then retry. " + m;
    return m;
  }
  function friendlyError(code, json, text, label = "reAPI") {
    let detail = "";
    const e = json && (json.error || json.detail || json.message || json.msg);
    if (typeof e === "string") detail = e;
    else if (e && typeof e === "object") detail = [e.code, e.message || e.msg].filter(Boolean).join(": ");
    if (!detail && json && json.data && json.data.message) detail = json.data.message;
    if (!detail && text) detail = String(text).slice(0, 240);
    const base = {
      400: label + " rejected the request", 401: "Your " + label + " key is missing or invalid. Check it in Settings.",
      402: "Your " + label + " balance is too low for this. Top up your " + label + " account.", 403: label + " refused access with this key.",
      404: label + " couldn't find that model or task", 429: label + " is rate-limiting requests. Wait a moment and try again.",
    }[code] || label + " returned an error (HTTP " + code + ")";
    return code === 401 ? base : detail ? base + " (" + detail.replace(/\.$/, "") + ")" : base;
  }
  function reapi(method, p, body, timeoutMs) {
    const key = (settings.api_key || "").trim();
    if (!key) throw new HubError("Add your reAPI key in Settings first.", 400);
    return fetchJson(settings.base_url.replace(/\/$/, "") + p, {
      method, body: body ? JSON.stringify(body) : undefined,
      headers: { Authorization: "Bearer " + key, ...(body ? { "Content-Type": "application/json" } : {}) },
    }, timeoutMs);
  }

  // ------------------------------------------------------------ other providers (the user's own keys for models reAPI doesn't have)
  // Each connector turns the request built in models.js into that provider's API call, and its status
  // answers into the same shape reAPI uses ({status, output:{urls}, error}), so the rest of the app is shared.
  const PROVIDER_NAMES = { krea: "Krea", vivix: "Vivix", wanapi: "Wan API" };
  if (!settings.keys || typeof settings.keys !== "object") settings.keys = {};
  const provKey = (p) => {
    const k = String(settings.keys[p] || "").trim();
    if (!k) throw new HubError("Add your " + PROVIDER_NAMES[p] + " key in Settings → Other providers first.", 400);
    return k;
  };
  const norm = (status, urls, error) => ({ status, output: { urls: urls || [] }, error: error || null });
  const PROV_URL = { krea: ENV.HUB_KREA_URL || "https://api.krea.ai", vivix: ENV.HUB_VIVIX_URL || "https://api.vivix.ai", wanapi: ENV.HUB_WANAPI_URL || "https://api.wanapi.app" };
  const pcall = (p, method, rel, body, timeoutMs = 60000, extraHeaders = {}) => fetchJson(PROV_URL[p] + rel, {
    method, body: body == null ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    headers: { Authorization: "Bearer " + provKey(p), ...(body != null && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...extraHeaders },
  }, timeoutMs, PROVIDER_NAMES[p]);
  // Vivix answers {code, message, data}; code 0 = ok.
  const VIVIX_ERR = { 10001: "Your Vivix key is missing.", 10003: "Your Vivix key is invalid. Check it in Settings → Other providers.", 10004: "Your Vivix billing isn't active.", 10005: "Your Vivix balance is too low. Top up at platform.vivix.ai.",
    10008: "Vivix is rate-limiting requests. Wait a moment and try again.", 20004: "Vivix rejected a setting", 20008: "Vivix couldn't read one of your files (unsupported type).", 30001: "Blocked by Vivix's safety check.", 30009: "Blocked by Vivix's safety check (restricted content).",
    30006: "Too many Vivix jobs at once. Wait for one to finish.", 30008: "Vivix is at capacity right now. Try again shortly." };
  async function vivixCall(method, rel, body, timeoutMs) {
    let j;
    try { j = await pcall("vivix", method, rel, body, timeoutMs); }
    catch (e) { const c = e.json && e.json.code; if (c && VIVIX_ERR[c]) throw new HubError(VIVIX_ERR[c] + (e.json.message ? " (" + e.json.message + ")" : ""), e.status); throw e; }
    if (j && j.code && j.code !== 0) throw new HubError((VIVIX_ERR[j.code] || "Vivix error " + j.code) + (j.message ? " (" + j.message + ")" : ""), 400);
    return j && j.data !== undefined ? j.data : j;
  }
  const sniff = (buf) => {
    const h = buf.subarray(0, 16), a = h.toString("latin1");
    if (h[0] === 0xff && h[1] === 0xd8) return ["image", "image/jpeg", "jpg"];
    if (a.startsWith("\x89PNG")) return ["image", "image/png", "png"];
    if (a.startsWith("RIFF") && a.slice(8, 12) === "WEBP") return ["image", "image/webp", "webp"];
    if (a.startsWith("RIFF") && a.slice(8, 12) === "WAVE") return ["audio", "audio/wav", "wav"];
    if (a.startsWith("ID3") || (h[0] === 0xff && (h[1] & 0xe0) === 0xe0)) return ["audio", "audio/mpeg", "mp3"];
    if (a.startsWith("OggS")) return ["audio", "audio/ogg", "ogg"];
    if (a.slice(4, 8) === "ftyp") { const brand = a.slice(8, 12); if (/M4A /.test(brand)) return ["audio", "audio/mp4", "m4a"]; return brand === "qt  " ? ["video", "video/quicktime", "mov"] : ["video", "video/mp4", "mp4"]; }
    if (h[0] === 0x1a && h[1] === 0x45) return ["video", "video/webm", "webm"];
    return [null, "application/octet-stream", "bin"];
  };
  // Vivix needs every file uploaded to Vivix itself first. We use the copy the app already has (or download the link).
  async function vivixFile(url, meta, cache) {
    if (cache.has(url)) return cache.get(url);
    const it = (Array.isArray(meta.inputs) ? meta.inputs : []).find((x) => x && x.url === url && /^[a-f0-9]{40}$/.test(String(x.key || "")));
    let buf = null;
    if (it) { try { buf = fs.readFileSync(path.join(cacheDir(), it.key)); } catch {} }
    if (!buf) {
      const r = await rawOrFetch(url, { maxBytes: 25 * 1048576, timeoutMs: 120000 }).catch(() => null);
      if (!r || r.status !== 200) throw new HubError("Couldn't read one of your files to send it to Vivix. Remove it, add it again and retry.");
      buf = r.body;
    }
    const [kind, type, ext] = sniff(buf);
    if (!kind) throw new HubError("Vivix only takes JPG/PNG/WebP pictures, MP3/WAV/M4A/OGG audio and MP4/MOV/WebM video.");
    const lim = kind === "video" ? 20 : 10;
    if (buf.length > lim * 1048576) throw new HubError(`Vivix takes ${kind} files up to ${lim} MB. This one is ${(buf.length / 1048576).toFixed(1)} MB.`);
    const f = new FormData(); f.append("file", new Blob([buf], { type }), "upload." + ext);
    const d = await vivixCall("POST", "/v1/files/" + kind + "s", f, 10 * 60 * 1000);
    const out = d && (d.url || (d.data && d.data.url));
    if (!out) throw new HubError("Vivix accepted the file but returned no link.");
    cache.set(url, out); return out;
  }
  const PROVIDERS = {
    krea: {
      async submit(body) {
        const { model, ...rest } = body;
        const j = await pcall("krea", "POST", "/generate/image/krea/" + encodeURIComponent(String(model).replace(/^krea\//, "")).replace("%2F", "/"), rest);
        return j.job_id || j.id || (j.data && (j.data.job_id || j.data.id));
      },
      async poll(id) {
        const j = await pcall("krea", "GET", "/jobs/" + encodeURIComponent(id), null, 30000);
        const st = String(j.status || "").toLowerCase(), urls = (j.result && j.result.urls) || j.urls || [];
        if (st === "completed") return norm("completed", urls);
        if (st === "failed" || st === "cancelled") return norm("failed", [], (j.error && (j.error.message || j.error)) || (j.result && j.result.error) || "Krea reported the job as " + st);
        return norm("processing");
      },
    },
    wanapi: {
      async submit(body) {
        const { model, ...rest } = body;
        const j = await pcall("wanapi", "POST", "/wan/v1/" + encodeURIComponent(model) + "/generation", rest);
        return (j.task_info && j.task_info.id) || j.id || j.task_id;
      },
      async poll(id, job) {
        const j = await pcall("wanapi", "GET", "/wan/v1/" + encodeURIComponent(job.variant) + "/generation/" + encodeURIComponent(id), null, 30000);
        const ti = j.task_info || {}, st = String(ti.status || j.status || "").toLowerCase();
        if (st === "completed") return norm("completed", j.videos || []);
        if (st === "failed") { const e = j.error || ti.error || ti.message; return norm("failed", [], (e && (e.message || e)) || "Wan API reported the job as failed"); }
        return norm("processing");
      },
    },
    vivix: {
      async submit(body, meta) {
        const cache = new Map(), b = JSON.parse(JSON.stringify(body)), job = b.jobs[0];
        for (const k of ["first_frame_image", "last_frame_image"]) if (job[k]) job[k] = await vivixFile(job[k], meta, cache);
        for (const k of ["ref_images", "ref_audios", "ref_videos"]) if (Array.isArray(job[k])) for (const r of job[k]) r.url = await vivixFile(r.url, meta, cache);
        const d = await vivixCall("POST", "/v1/videos/jobs", b);
        const r = (d && Array.isArray(d.results) && d.results[0]) || d || {};
        if (r.error) throw new HubError("Vivix refused the job: " + (r.error.message || JSON.stringify(r.error)));
        return r.job_id || r.id;
      },
      async poll(id) {
        const d = await vivixCall("GET", "/v1/videos/jobs/" + encodeURIComponent(id), null, 30000);
        const st = String(d.status || "").toLowerCase();
        if (st === "succeeded") return norm("completed", d.video_url ? [d.video_url] : []);
        if (st === "failed") { const e = d.error || {}; return norm("failed", [], [e.code, e.message].filter(Boolean).join(": ") || "Vivix reported the job as failed"); }
        return norm("processing");
      },
    },
  };
  const isProv = (p) => Object.prototype.hasOwnProperty.call(PROVIDERS, p);
  // ---- "New on reAPI": read reAPI's public model list once a day and report video/image models this app doesn't have.
  // CATALOG_COVERED = reAPI catalog entries the app already supports. Update it whenever models are added.
  const CATALOG_COVERED = new Set([
    "seedance-2-0", "seedance-2-5", "seedance-2-5-flash", "seedance-2-6", "seedance-2-6-flash", "magi-2", "seedance-2-0-mini", "seedance-2-0-fast",
    "happyhorse-1-0", "happyhorse-1-1", "minimax-h3", "reapi-video-1", "minimax-h3-max", "viduq3", "vidu-q4", "pixverse-v6",
    "pixverse-v6-max", "pixverse-v7", "muse-video", "muse-video-2", "grok-imagine-1-0-video", "grok-imagine-video-1-5", "veo3-1", "gemini-omni",
    "gemini-omni-1-1", "wan-3-0", "wan-3-0-video-prime", "happywan", "happywan-prime", "flux-3", "flux-3-1-video", "kling-3-0",
    "kling-3-0-turbo", "kling-4-0", "kling-4-5-preview", "kling-4-0-flash", "gemini-omni-1-2", "topaz-video-upscaler", "kling-motion-control", "music-video-1-0",
    "gpt-image-2-5", "gpt-image-2-6", "gpt-image-2", "minimax-h3-image", "minimax-h3-image-highspeed", "gemini-2-5-flash-image-preview", "gemini-3-pro-image-preview", "gemini-3-1-flash-image-preview",
    "seedream-5-0-lite", "seedream-5-0-flash", "seedream-5-0-pro", "seedream-5-5", "muse-image", "muse-image-2", "imagen-4-0", "grok-imagine-image-2-0",
    "grok-imagine", "qwen-image-2", "qwen-image-2-1", "qwen-image-3", "nano-banana-2-lite", "nano-banana-2-1", "nano-banana-3", "z-image",
    "z-image-pro", "flux-2", "flux-3-image", "flux-3-1-image", "mai-image-2-6", "mai-image-2-7", "mai-image-2-7-flash", "flux-kontext",
    "flux-2-pro", "kling-image-4-0", "kling-image-4-0-long-image", "midjourney-v7", "midjourney-v8",
  ]);
  const CATALOG_URL = ENV.HUB_CATALOG_URL || "https://reapi.ai/llms.txt";
  let catalog = { at: 0, items: [], error: null };
  function parseCatalog(txt) {
    const items = [], seen = new Set(); let kind = null;
    for (const line of String(txt).split(/\r?\n/)) {
      const hd = /^#{1,4}\s+(.*)/.exec(line);
      if (hd) { const t = hd[1].toLowerCase(); kind = /video/.test(t) ? "video" : /image/.test(t) ? "image" : null; continue; }
      if (!kind) continue;
      const m = /\/models\/([a-z0-9][a-z0-9._-]*)/i.exec(line); if (!m) continue;
      const slug = m[1].toLowerCase().replace(/[.]+$/, ""); if (seen.has(slug)) continue; seen.add(slug);
      const nm = /\[([^\]]+)\]/.exec(line); let name = nm ? nm[1] : slug;
      if (/llms\.txt|^https?:/i.test(name)) name = slug;
      items.push({ slug, name: name.replace(/[*_`]/g, "").trim().slice(0, 60), kind, soon: /not available|coming soon|api unavailable/i.test(line), url: "https://reapi.ai/models/" + slug });
    }
    return items;
  }
  async function checkCatalog() {
    try {
      const r = await rawOrFetch(CATALOG_URL + (CATALOG_URL.includes("?") ? "&" : "?") + "t=" + Date.now(), { timeoutMs: 30000, maxBytes: 4e6 });
      if (r.status !== 200) throw new Error("HTTP " + r.status);
      const items = parseCatalog(r.body.toString("utf8"));
      if (items.length < 5) throw new Error("couldn't read reAPI's model list (its format may have changed)");
      catalog = { at: Date.now(), items, error: null };
    } catch (e) { catalog = { ...catalog, at: catalog.at, error: e.message, tried: Date.now() }; }
    return catalog;
  }
  // Not in the app, not hidden by you, and actually usable (models marked "API not available" wait until they go live).
  const catalogNew = () => { const hidden = new Set(settings.catalog_hidden || []); return catalog.items.filter((i) => !CATALOG_COVERED.has(i.slug) && !hidden.has(i.slug) && !i.soon); };
  setTimeout(checkCatalog, 60000).unref?.(); setInterval(checkCatalog, 24 * 3600000).unref?.();
  // Providers that just told us the balance ran out (Krea and Wan API have no balance API, so this is how we know).
  const provLow = {};
  const LOW_RE = /balance is too low|insufficient|402|top up|10005|10004/i;
  // Check a key with a harmless call: a "not found" answer means the key was accepted.
  async function testProvider(p) {
    if (!isProv(p)) throw new HubError("Unknown provider.", 400);
    provKey(p);
    try {
      if (p === "vivix") { const b = await provBalance("vivix"); return { ok: true, balance: b }; }
      if (p === "krea") await pcall("krea", "GET", "/jobs/00000000-0000-0000-0000-000000000000", null, 20000);
      if (p === "wanapi") await pcall("wanapi", "GET", "/wan/v1/wan3.0-video/generation/task_keycheck", null, 20000);
      return { ok: true };
    } catch (e) {
      if (e.status === 401 || e.status === 403) return { ok: false, error: "The " + PROVIDER_NAMES[p] + " key was refused. Copy it again from " + PROVIDER_NAMES[p] + "'s API settings." };
      if (e.status === 402) { provLow[p] = Date.now(); return { ok: true, low: true, warning: "Key works, but your " + PROVIDER_NAMES[p] + " balance is empty. Top it up first." }; }
      if (e.status && e.status < 500) return { ok: true };
      return { ok: false, error: e.message };
    }
  }
  // Vivix reports W-credit balance (1 W credit = $0.003). Krea and Wan API have no balance API.
  async function provBalance(p) {
    if (p !== "vivix") return null;
    const d = await vivixCall("GET", "/v1/balance?scope=W", null, 20000);
    const w = (d.balances || []).find((b) => b.scope === "W");
    const credits = w ? Number(w.available) : 0;
    return { credits, usd: Math.round(credits * 0.003 * 10000) / 10000, at: Date.now() };
  }

  // ------------------------------------------------------------ account balance (GET /api/v1/balance -> credits, 1 credit = $0.001)
  async function balance() {
    if (!(settings.api_key || "").trim()) return { ok: false, error: "No key saved." };
    try {
      const j = await reapi("GET", "/api/v1/balance", null, 15000);
      const d = j && j.data && typeof j.data === "object" ? j.data : {};
      const raw = [j.balance, j.credits, d.balance, d.credits].find((v) => v !== undefined && v !== null && v !== "" && isFinite(Number(v)));
      if (raw === undefined) return { ok: false, error: "reAPI didn't report a balance." };
      const credits = Number(raw);
      return { ok: true, credits, usd: credits / 1000, at: Date.now() };
    } catch (e) { return { ok: false, error: e.message }; }
  }

  // ------------------------------------------------------------ task parsing (reAPI models answer in a few shapes)
  const MEDIA_RE = /^https?:\/\/\S+$/i;
  function submitId(j) {
    if (!j || typeof j !== "object") return null;
    const d = j.data;
    return j.id || j.task_id || (d && !Array.isArray(d) && (d.id || d.task_id)) || (Array.isArray(d) && d[0] && (d[0].task_id || d[0].id)) || null;
  }
  function taskStatus(j) {
    const s = j.status || (j.data && j.data.status) || "processing";
    return String(s).toLowerCase();
  }
  function collectUrls(j) {
    const out = [];
    const addU = (u) => { if (typeof u === "string" && MEDIA_RE.test(u) && !out.includes(u)) out.push(u); };
    const o = j.output || {};
    const d = j.data && !Array.isArray(j.data) ? j.data : {};
    const r = d.result || {};
    [o.video_urls, o.image_urls, o.urls, r.urls].forEach((a) => Array.isArray(a) && a.forEach(addU));
    [o.video_url, o.image_url, o.url].forEach(addU);
    [r.videos, r.images, o.videos, o.images, d.videos, d.images].forEach((a) => Array.isArray(a) && a.forEach((x) => addU(typeof x === "string" ? x : x && (x.url || x.image_url || x.video_url))));
    if (!out.length) { // last resort: any media-looking link inside output/result
      const scan = (v, depth) => {
        if (depth > 5 || v == null) return;
        if (typeof v === "string") { if (/^https?:\/\/\S+\.(mp4|mov|webm|png|jpe?g|webp|gif)(\?|$)/i.test(v)) addU(v); return; }
        if (Array.isArray(v)) v.forEach((x) => scan(x, depth + 1));
        else if (typeof v === "object") for (const [k, x] of Object.entries(v)) if (!/last_frame|thumb|cover/i.test(k)) scan(x, depth + 1);
      };
      scan(j.output, 0); scan(r, 0);
    }
    return out;
  }
  function taskError(j) {
    const e = j.error || (j.data && (j.data.error || j.data.fail_reason));
    if (!e) return null;
    if (typeof e === "string") return e;
    return [e.code, e.message || e.msg].filter(Boolean).join(": ") || JSON.stringify(e);
  }
  function applyTask(job, j) {
    const st = taskStatus(j);
    const usage = j.usage || (j.data && j.data.usage);
    if (usage && usage.credits != null && !isNaN(usage.credits)) job.cost = Math.round(Number(usage.credits)) / 1000;
    const p = j.progress != null ? j.progress : j.data && j.data.progress;
    if (p != null && !isNaN(p)) job.progress = Number(p);
    const urls = collectUrls(j);
    if (urls.length) job.remote_urls = urls;
    if (FAILED.has(st)) {
      const raw = cleanUpstream(taskError(j)) || "";
      if (!isProv(job.provider) && INPUT_URL_ERR.test(raw) && (job.inputs || []).length && (job.auto_retries || 0) < 1) {
        job.retrying = true; job.status = "processing"; job.progress = null; job.updated = Date.now();
        setImmediate(() => autoRetry(job, raw));
        return;
      }
      job.status = "failed";
      job.error = explain(raw || (isProv(job.provider) ? "The generation failed at " + PROVIDER_NAMES[job.provider] + "." : "The generation failed. reAPI refunds failed tasks."));
    } else if (DONE.has(st)) {
      if (urls.length) job.status = "downloading";
      else { job.status = "failed"; job.error = (isProv(job.provider) ? PROVIDER_NAMES[job.provider] : "reAPI") + " reported success but sent no result link."; }
    } else job.status = "processing";
    job.updated = Date.now();
  }
  // The model couldn't read one of our uploaded files: upload them somewhere else and try once more, automatically.
  const INPUT_URL_ERR = /not point to a valid image|direct image url|couldn't download an input file|failed to download|download.*(input|image|video)|not publicly accessible|cannot access the (url|image)|image format is not supported|unable to (fetch|access|load)|invalid (image|video) url/i;
  async function autoRetry(job, rawErr) {
    const bad = [...new Set(job.inputs.map((x) => x.host).filter(Boolean))];
    learnAvoid(job.vendor, bad);
    try {
      let body = JSON.stringify(job.request); const next = [];
      for (const it of job.inputs) {
        const fp = path.join(cacheDir(), it.key);
        if (!fs.existsSync(fp)) throw new HubError("the original file is no longer cached");
        const up = await upload(it.kind, it.name, fs.readFileSync(fp), undefined, [...new Set([...avoidFor(job.vendor), ...bad])]);
        if (bad.includes(up.host)) throw new HubError("no other upload service worked on this connection");
        body = body.split(JSON.stringify(it.url).slice(1, -1)).join(JSON.stringify(up.url).slice(1, -1));
        next.push({ ...it, url: up.url, host: up.host });
      }
      const reqBody = JSON.parse(body);
      const resp = await reapi("POST", "/api/v1/" + job.endpoint + "/generations", reqBody);
      const taskId = submitId(resp); if (!taskId) throw new HubError("reAPI returned no task id");
      Object.assign(job, { task_id: String(taskId), request: reqBody, inputs: next, auto_retries: (job.auto_retries || 0) + 1, retrying: false,
        status: "processing", error: null, poll_errors: 0, note: (job.vendor || "The model") + " couldn't read " + bad.join("/") + " links, so the app re-uploaded to " + [...new Set(next.map((x) => x.host))].join("/") + " and retried automatically." });
      if (resp.status || resp.data) applyTask(job, resp);
    } catch (e) {
      Object.assign(job, { retrying: false, status: "failed", auto_retries: (job.auto_retries || 0) + 1,
        error: explain(rawErr) + " (Automatic retry with another upload service didn't work: " + e.message + ". Adding a free ImgBB key in Settings fixes this for pictures.)" });
    }
    job.updated = Date.now(); saveJobsNow();
  }
  const cleanUpstream = (e) => e && String(e).replace(/^\s*\d{5}:\s*/, (m) => m); // keep codes; they help when asking reAPI support

  // ------------------------------------------------------------ jobs
  const pub = (j) => ({ ...j, files: (j.files || []).map((f) => ({ ...f, local_url: (j.hidden ? "/private/" : "/library/") + encodeURIComponent(f.name) })) });
  const findJob = (id) => jobs.find((j) => j.id === id);

  async function submit(req) {
    const endpoint = req.endpoint;
    if (!["videos", "images"].includes(endpoint)) throw new HubError("Unknown endpoint.", 400);
    let body = req.body;
    if (!body || typeof body !== "object" || !body.model) throw new HubError("The request is missing a model.", 400);
    const meta = req.meta || {};
    const provider = isProv(req.provider) ? req.provider : null;
    let resp, note = null;
    if (provider) {
      let tid;
      try { tid = await PROVIDERS[provider].submit(body, meta); }
      catch (e) { if (e.status === 402 || LOW_RE.test(e.message)) provLow[provider] = Date.now(); throw e; }
      delete provLow[provider];
      if (!tid) throw new HubError(PROVIDER_NAMES[provider] + " accepted the request but returned no job id.");
      resp = { id: tid };
    } else try { resp = await reapi("POST", "/api/v1/" + endpoint + "/generations", body); }
    catch (e) {
      // 30002: reAPI couldn't download a reference video to measure its length. Re-upload the videos elsewhere and try once more.
      const vids = (Array.isArray(meta.inputs) ? meta.inputs : []).filter((x) => x && x.kind === "video" && /^[a-f0-9]{40}$/.test(String(x.key || "")));
      if (!/30002|determine input video duration/i.test(e.message) || !vids.length) throw e;
      const bad = [...new Set(vids.map((x) => x.host).filter(Boolean))];
      learnAvoid("reAPI", bad);
      let text = JSON.stringify(body); const moved = new Set();
      for (const it of vids) {
        const fp = path.join(cacheDir(), it.key);
        if (!fs.existsSync(fp)) throw new HubError(explain(e.message));
        let up;
        try { up = await upload("video", it.name, fs.readFileSync(fp), undefined, [...new Set([...avoidFor("reAPI"), ...avoidFor(meta.vendor), ...bad])]); }
        catch (e2) { throw new HubError(explain(e.message) + " The app tried another upload service too, but none worked on this connection (" + e2.message + ")."); }
        if (bad.includes(up.host)) throw new HubError(explain(e.message) + " No other upload service worked on this connection.");
        text = text.split(JSON.stringify(it.url).slice(1, -1)).join(JSON.stringify(up.url).slice(1, -1));
        it.url = up.url; it.host = up.host; moved.add(up.host);
      }
      body = JSON.parse(text);
      try { resp = await reapi("POST", "/api/v1/" + endpoint + "/generations", body); }
      catch (e3) { throw new HubError(explain(e3.message)); }
      note = "reAPI couldn't read your video from " + bad.join("/") + ", so the app re-uploaded it to " + [...moved].join("/") + " and retried automatically.";
    }
    const taskId = submitId(resp);
    if (!taskId) throw new HubError("reAPI accepted the request but returned no task id: " + JSON.stringify(resp).slice(0, 300));
    const job = {
      id: crypto.randomBytes(6).toString("hex"), task_id: String(taskId), endpoint, provider: provider || undefined,
      kind: meta.kind || (endpoint === "images" ? "image" : "video"),
      model_card: meta.modelId || "", model_name: meta.modelName || body.model, variant: body.model, mode: meta.mode || "",
      prompt: meta.prompt || "", form: meta.form || null, request: body,
      estimate: typeof meta.estimate === "number" ? meta.estimate : null, cost: null,
      project: validProject(meta.project),
      vendor: String(meta.vendor || "").slice(0, 40),
      inputs: Array.isArray(meta.inputs) ? meta.inputs.filter((x) => x && typeof x.url === "string" && /^[a-f0-9]{40}$/.test(String(x.key || ""))).slice(0, 30)
        .map((x) => ({ url: x.url, key: x.key, host: String(x.host || ""), kind: x.kind === "video" ? "video" : x.kind === "audio" ? "audio" : "image", name: String(x.name || "file").slice(0, 120) })) : [],
      auto_retries: 0, note,
      status: "processing", progress: null, created: Date.now(), updated: Date.now(),
      remote_urls: [], files: [], error: null, favorite: false, poll_errors: 0,
    };
    if (!provider && (resp.status || resp.data)) applyTask(job, resp);
    if (job.status === "downloading") setImmediate(() => download(job.id));
    jobs.unshift(job);
    saveJobsNow();
    return job;
  }

  const extOf = (url, ctype, kind) => {
    const m = /\.(mp4|mov|webm|png|jpe?g|webp|gif)(\?|#|$)/i.exec(url);
    if (m) return m[1].toLowerCase().replace("jpeg", "jpg");
    if (ctype) { const c = ctype.split(";")[0].trim(); const map = { "video/mp4": "mp4", "video/quicktime": "mov", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" }; if (map[c]) return map[c]; }
    return kind === "image" ? "png" : "mp4";
  };
  // What gets written inside each saved file: prompt, model and the settings used (links left out).
  function infoOf(job) {
    const settings = {};
    for (const [k, v] of Object.entries(job.request || {})) {
      if (k === "prompt" || k === "model" || k === "content") continue;
      if (typeof v === "string" && /^https?:\/\//.test(v)) continue;
      if (Array.isArray(v) || (v && typeof v === "object")) continue;
      settings[k] = v;
    }
    return { prompt: job.prompt || (job.request && job.request.prompt) || "", model: (job.model_name || "") + (job.variant ? " (" + job.variant + ")" : ""), created: job.created, version: VERSION, settings };
  }
  const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "x";
  const downloading = new Set();
  async function download(jobId) {
    if (downloading.has(jobId)) return;
    const job = findJob(jobId);
    if (!job || job.status !== "downloading") return;
    downloading.add(jobId);
    try {
      const files = [];
      const stamp = new Date(job.created).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
      for (let i = 0; i < job.remote_urls.length; i++) {
        const url = job.remote_urls[i];
        const ac = new AbortController();
        const t = setTimeout(() => ac.abort(), 10 * 60 * 1000);
        try {
          const res = await fetch(url, { signal: ac.signal });
          if (!res.ok) throw new Error("HTTP " + res.status);
          const ext = extOf(url, res.headers.get("content-type"), job.kind);
          const name = `${stamp}_${slug(job.model_name)}_${job.id}${job.remote_urls.length > 1 ? "_" + (i + 1) : ""}.${ext}`;
          const dest = path.join(fileDir(job), name);
          const buf = embedInfo(Buffer.from(await res.arrayBuffer()), ext, infoOf(job)); // prompt + settings saved inside the file
          await fsp.writeFile(dest + ".part", buf);
          await fsp.rename(dest + ".part", dest);
          files.push({ name, type: /mp4|mov|webm/.test(ext) ? "video" : "image", bytes: buf.length });
        } finally { clearTimeout(t); }
      }
      job.files = files; job.status = "completed"; job.error = null;
      await moveFiles(job); // in case it was hidden or unhidden while downloading
    } catch (e) {
      job.download_attempts = (job.download_attempts || 0) + 1;
      if (job.download_attempts >= 5) { job.status = "completed"; job.error = "Saved online only (couldn't save to your computer: " + e.message + ")"; }
    } finally {
      downloading.delete(jobId);
      job.updated = Date.now();
      saveJobs();
    }
  }

  let polling = false;
  async function pollOnce() {
    if (polling) return; polling = true;
    try {
      for (const job of jobs.filter((j) => (j.status === "processing" && !j.retrying) || j.status === "downloading")) {
        if (job.status === "processing") {
          try {
            const t = isProv(job.provider) ? await PROVIDERS[job.provider].poll(job.task_id, job) : await reapi("GET", "/api/v1/tasks/" + encodeURIComponent(job.task_id), null, 30000);
            job.poll_errors = 0; job.last_poll_error = null;
            applyTask(job, t);
          } catch (e) {
            job.poll_errors = (job.poll_errors || 0) + 1; job.last_poll_error = e.message;
            if ((e.status === 401 || e.status === 404) && job.poll_errors >= 5) { job.status = "failed"; job.error = e.message; }
          }
          saveJobs();
        }
        if (job.status === "downloading") await download(job.id);
      }
    } finally { polling = false; }
  }
  const pollTimer = setInterval(() => pollOnce().catch(() => {}), POLL_MS);

  // ------------------------------------------------------------ uploads
  // Some internet providers block upload sites at the DNS level (the site's address "can't be found").
  // When that happens we look the address up through public DNS-over-HTTPS (Cloudflare / Google / Quad9)
  // and connect to it directly.
  const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) 100AI-Hub/" + VERSION;
  const isDnsErr = (e) => /ENOTFOUND|EAI_AGAIN|EAI_FAIL/.test(String((e && e.cause && e.cause.code) || (e && e.code) || (e && e.message) || ""));
  const dohCache = new Map();
  const KNOWN_IPS = ENV.HUB_DOH_URLS ? {} : { "uguu.se": "167.235.106.19", "d.uguu.se": "167.235.106.19" }; // last resort if every public DNS is unreachable
  async function dohResolve(host) {
    const hit = dohCache.get(host); if (hit && hit.until > Date.now()) return hit.ip;
    for (const base of URLS.doh) {
      const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 8000);
      try {
        const r = await fetch(base + "?name=" + encodeURIComponent(host) + "&type=A", { headers: { Accept: "application/dns-json" }, signal: ac.signal });
        if (!r.ok) continue;
        const j = await r.json(); const a = (j.Answer || []).find((x) => x.type === 1 && /^\d+\.\d+\.\d+\.\d+$/.test(x.data));
        if (a) { dohCache.set(host, { ip: a.data, until: Date.now() + 30 * 60000 }); return a.data; }
      } catch {} finally { clearTimeout(t); }
    }
    return KNOWN_IPS[host] || null;
  }
  // Minimal request that connects to a given IP while keeping the real host name (for TLS and the Host header).
  function rawRequest(url, ip, { method = "GET", headers = {}, body = null, maxBytes = 2e6, timeoutMs = 600000 } = {}) {
    return new Promise((resolve, reject) => {
      const u = new URL(url), mod = u.protocol === "http:" ? http : https;
      const req = mod.request(u, { method, headers: { "User-Agent": UA, ...headers, ...(body ? { "Content-Length": body.length } : {}) }, servername: u.hostname,
        lookup: (h, o, cb) => (o && o.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)) }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) { res.resume(); return resolve(rawOrFetch(new URL(res.headers.location, url).href, { method: "GET", headers, maxBytes, timeoutMs })); }
        const chunks = []; let n = 0;
        res.on("data", (c) => { chunks.push(c); n += c.length; if (n >= maxBytes) { res.destroy(); resolve({ status: res.statusCode, body: Buffer.concat(chunks) }); } });
        res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
        res.on("error", reject);
      });
      req.setTimeout(timeoutMs, () => req.destroy(new Error("timed out")));
      req.on("error", reject);
      if (body) req.write(body); req.end();
    });
  }
  // fetch first; if the address can't be found, retry through DNS-over-HTTPS.
  async function rawOrFetch(url, { method = "GET", headers = {}, body = null, maxBytes = 2e6, timeoutMs = 600000, forceDoh = false } = {}) {
    if (forceDoh) { // skip the computer's own DNS entirely (it may point at a provider's block page)
      const ip = await dohResolve(new URL(url).hostname); if (!ip) throw new Error("no public DNS answer");
      return rawRequest(url, ip, { method, headers, body, maxBytes, timeoutMs });
    }
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(url, { method, headers: { "User-Agent": UA, ...headers }, body, signal: ac.signal, redirect: "follow" });
      const reader = res.body.getReader(); const chunks = []; let n = 0;
      while (n < maxBytes) { const { value, done } = await reader.read(); if (done) break; chunks.push(Buffer.from(value)); n += value.length; }
      ac.abort();
      return { status: res.status, body: Buffer.concat(chunks) };
    } catch (e) {
      if (!isDnsErr(e)) throw e;
      const ip = await dohResolve(new URL(url).hostname);
      if (!ip) throw e;
      return rawRequest(url, ip, { method, headers, body: body ? Buffer.from(await new Response(body).arrayBuffer()) : null, maxBytes, timeoutMs });
    } finally { clearTimeout(t); }
  }
  async function postForm(url, form, timeoutMs = 10 * 60 * 1000) {
    try {
      const enc = new Response(form); const ct = enc.headers.get("content-type"); const body = Buffer.from(await enc.arrayBuffer());
      const r = await rawOrFetch(url, { method: "POST", body, headers: { "Content-Type": ct, Accept: "application/json, text/plain, */*" }, timeoutMs, maxBytes: 1e6 });
      if (r.status < 200 || r.status >= 300) {
        let why = ""; try { const j = JSON.parse(r.body.toString("utf8")); why = (j.error && (j.error.message || j.error)) || j.message || ""; } catch {}
        if (/api v1 key|invalid.*key/i.test(String(why))) why = "ImgBB says the key is invalid. Copy it again from api.imgbb.com (the long code under \"Your API key\")";
        throw new HubError("HTTP " + r.status + (why ? ": " + String(why).slice(0, 160) : ""));
      }
      return r.body.toString("utf8").trim();
    } catch (e) {
      if (e instanceof HubError) throw e;
      throw new HubError(e.name === "AbortError" || /timed out/.test(e.message) ? "timed out" : "can't connect (" + (e.cause && e.cause.code || e.code || e.message) + ")");
    }
  }
  const blobOf = (buf, type) => new Blob([buf], { type: type || "application/octet-stream" });
  const safeName = (n) => (String(n || "file").replace(/[^\w.\-]/g, "_") || "file").slice(0, 100);
  const HOSTS = [
    ["Litterbox", async (name, buf, type) => {
      const f = new FormData(); f.append("reqtype", "fileupload");
      f.append("time", ["1h", "12h", "24h", "72h"].includes(settings.upload_expiry) ? settings.upload_expiry : "24h");
      f.append("fileToUpload", blobOf(buf, type), safeName(name));
      const text = await postForm(URLS.litter, f);
      if (!MEDIA_RE.test(text)) throw new HubError(text.slice(0, 120) || "no link returned");
      return text;
    }],
    ["Catbox", async (name, buf, type) => {
      const f = new FormData(); f.append("reqtype", "fileupload"); f.append("fileToUpload", blobOf(buf, type), safeName(name));
      const text = await postForm(URLS.catbox, f);
      if (!MEDIA_RE.test(text)) throw new HubError(text.slice(0, 120) || "no link returned");
      return text;
    }],
    ["Uguu", async (name, buf, type) => {
      const f = new FormData(); f.append("files[]", blobOf(buf, type), safeName(name));
      const text = await postForm(URLS.uguu, f);
      let url = null; try { url = ((JSON.parse(text).files || [])[0] || {}).url; } catch { url = MEDIA_RE.test(text) ? text : null; }
      if (!url) throw new HubError(text.slice(0, 120) || "no link returned");
      return url;
    }],
    ["0x0.st", async (name, buf, type) => {
      const f = new FormData(); f.append("file", blobOf(buf, type), safeName(name)); f.append("expires", "72");
      const text = await postForm(URLS.nullpointer, f);
      if (!/^https?:\/\//.test(text)) throw new HubError(text.slice(0, 120) || "no link returned");
      return text.split(/\s/)[0];
    }],
    ["tmpfiles.org", async (name, buf, type) => {
      const f = new FormData(); f.append("file", blobOf(buf, type), safeName(name));
      const text = await postForm(URLS.tmpfiles, f);
      let url = null; try { url = (JSON.parse(text).data || {}).url; } catch {}
      if (!url) throw new HubError(text.slice(0, 120) || "no link returned");
      url = url.replace(/^http:\/\/tmpfiles\.org/, "https://tmpfiles.org");
      return url.replace(/^(https?:\/\/[^/]*tmpfiles\.org)\/(?!dl\/)/, "$1/dl/");
    }],
  ];
  const imgbb = async (name, buf) => {
    const f = new FormData(); f.append("image", buf.toString("base64")); f.append("name", path.parse(name).name.slice(0, 80));
    const text = await postForm(URLS.imgbb + "?key=" + encodeURIComponent(settings.imgbb_key.trim()), f, 120000);
    let url = null; try { url = (JSON.parse(text).data || {}).url; } catch {}
    if (!url) throw new HubError(text.slice(0, 120) || "no link returned");
    return url;
  };
  // ---- Supabase: the user's own storage (free plan: 1 GB, 50 MB per file). Files are deleted after 7 days.
  const SB_BUCKET = "hub-uploads";
  const sbOn = () => !!(settings.sb_url && settings.sb_key);
  const sbBase = () => settings.sb_url.replace(/\/+$/, "");
  const sbHeaders = (extra = {}) => {
    const k = settings.sb_key.trim(), h = { apikey: k, ...extra };
    if (/^eyJ/.test(k)) h.Authorization = "Bearer " + k; // older "anon" keys; new publishable keys go in apikey only
    return h;
  };
  function sbWhy(r) {
    let j = {}; try { j = JSON.parse(r.body.toString("utf8")); } catch {}
    const m = String(j.message || j.error || j.msg || "").slice(0, 160);
    if (r.status === 413 || /maximum allowed size|too large/i.test(m)) return "the file is bigger than your Supabase limit (50 MB on the free plan)";
    if (/row-level security|bucket not found|not found/i.test(m)) return "storage isn't set up yet. Run the setup SQL in Supabase → SQL Editor (Settings shows it)";
    if (/jws|jwt|api key|apikey|unauthor|invalid.*key/i.test(m) || r.status === 401) return "Supabase says the key is wrong. Paste the publishable (or anon) key from Project Settings → API Keys";
    return "HTTP " + r.status + (m ? ": " + m : "");
  }
  async function sbCall(method, rel, body, headers, timeoutMs = 10 * 60 * 1000) {
    try { return await rawOrFetch(sbBase() + rel, { method, body, headers: sbHeaders(headers), timeoutMs, maxBytes: 2e6 }); }
    catch (e) { throw new HubError(e.name === "AbortError" || /timed out/.test(e.message) ? "timed out" : "can't connect (" + (e.cause && e.cause.code || e.code || e.message) + ")"); }
  }
  const supabase = async (name, buf, type) => {
    const obj = Date.now().toString(36) + "-" + crypto.createHash("sha1").update(buf).digest("hex").slice(0, 10) + "-" + safeName(name);
    const r = await sbCall("POST", "/storage/v1/object/" + SB_BUCKET + "/" + obj, buf, { "Content-Type": type || "application/octet-stream", "x-upsert": "true", "cache-control": "3600" });
    if (r.status < 200 || r.status >= 300) throw new HubError(sbWhy(r));
    return sbBase() + "/storage/v1/object/public/" + SB_BUCKET + "/" + obj;
  };
  async function sbCleanup() {
    if (!sbOn()) return;
    try {
      const r = await sbCall("POST", "/storage/v1/object/list/" + SB_BUCKET, JSON.stringify({ prefix: "", limit: 1000, offset: 0, sortBy: { column: "created_at", order: "asc" } }), { "Content-Type": "application/json" }, 60000);
      if (r.status !== 200) return;
      const old = JSON.parse(r.body.toString("utf8")).filter((o) => o.name && o.created_at && Date.now() - Date.parse(o.created_at) > 7 * 86400000).map((o) => o.name);
      if (old.length) await sbCall("DELETE", "/storage/v1/object/" + SB_BUCKET, JSON.stringify({ prefixes: old }), { "Content-Type": "application/json" }, 60000);
    } catch {}
  }
  setTimeout(sbCleanup, 20000).unref?.(); setInterval(sbCleanup, 12 * 3600000).unref?.();
  // Fetch the start of a freshly uploaded link and make sure it really is our file. Free hosts sometimes
  // hand back links that serve an error or "please wait" page, which providers then reject as a bad image.
  // Raw file hosts whose links always serve the file itself. If our check from this computer fails for them,
  // it's almost always the local internet provider blocking the download (reAPI's servers abroad can still fetch it).
  const RAW_HOSTS = new Set(["Supabase", "Litterbox", "Catbox", "Uguu", "0x0.st"]);
  async function checkOnce(url, buf, forceDoh) {
    let r;
    try { r = await rawOrFetch(url, { headers: { Range: "bytes=0-63" }, maxBytes: 64, timeoutMs: 20000, forceDoh }); }
    catch (e) { return /timed out|abort/i.test(String(e.message || e.name)) ? "link check timed out" : "link not reachable"; }
    if (r.status !== 200 && r.status !== 206) return "link answered HTTP " + r.status;
    const n = Math.min(16, buf.length);
    if (r.body.length < n || !r.body.subarray(0, n).equals(buf.subarray(0, n))) return "link doesn't serve the file";
    return null;
  }
  async function verifyUrl(url, buf, host) {
    const first = await checkOnce(url, buf, false); if (!first) return true;
    const viaDoh = await checkOnce(url, buf, true); if (!viaDoh) return true; // the computer's DNS was pointing at a block page
    if (RAW_HOSTS.has(host) && !/HTTP 404|HTTP 410/.test(first + viaDoh)) return false; // blocked locally only: use it, unverified
    throw new HubError(first);
  }
  // How long each host keeps files (minus a safety margin). The app re-uploads before a link expires.
  const hostTtlMs = (host) => ({ Litterbox: (parseInt(settings.upload_expiry) || 24) * 3600000 - 1800000, Uguu: 2.5 * 3600000, "tmpfiles.org": 45 * 60000, ImgBB: 30 * 86400000, Supabase: 6 * 86400000, Catbox: 30 * 86400000, "0x0.st": 70 * 3600000 }[host] || 2 * 3600000);
  const cacheDir = () => { const d = path.join(dataDir, "upload-cache"); fs.mkdirSync(d, { recursive: true }); return d; };
  try { const d = cacheDir(); for (const f of fs.readdirSync(d)) { const fp = path.join(d, f); if (Date.now() - fs.statSync(fp).mtimeMs > 14 * 86400000) fs.unlinkSync(fp); } } catch {}
  let lastGoodHost = null;
  // Which upload services each AI company has failed to read (learned from real failures, e.g. Alibaba vs Catbox).
  if (!settings.host_avoid || typeof settings.host_avoid !== "object") settings.host_avoid = { Alibaba: ["Catbox"] }; // seen in real use: Wan can't read Catbox links
  const avoidFor = (vendor) => (vendor && settings.host_avoid && Array.isArray(settings.host_avoid[vendor]) ? settings.host_avoid[vendor] : []);
  function learnAvoid(vendor, hosts) {
    if (!vendor || !hosts.length) return;
    settings.host_avoid = settings.host_avoid && typeof settings.host_avoid === "object" ? settings.host_avoid : {};
    const cur = new Set(avoidFor(vendor)); hosts.forEach((h) => h && h !== "link" && cur.add(h));
    settings.host_avoid[vendor] = [...cur]; saveSettings();
  }
  async function upload(kind, name, buf, type, avoid = []) {
    if (kind === "video") buf = faststart(buf);
    if (!UPLOAD_LIMIT_MB[kind]) throw new HubError("Unsupported file type.", 400);
    if (!buf.length) throw new HubError("The file is empty.", 400);
    if (buf.length > UPLOAD_LIMIT_MB[kind] * 1048576) throw new HubError(`${kind} files must be ${UPLOAD_LIMIT_MB[kind]} MB or smaller.`, 400);
    const tries = [];
    if (sbOn()) tries.push(["Supabase", supabase]);
    if (kind === "image" && settings.imgbb_key.trim()) tries.push(["ImgBB", imgbb]);
    let hosts = [...HOSTS];
    if (lastGoodHost) hosts.sort((a) => (a[0] === lastGoodHost ? -1 : 1));
    const preferred = hosts.filter((h) => !avoid.includes(h[0]));
    hosts = preferred.length ? [...preferred, ...hosts.filter((h) => avoid.includes(h[0]))] : hosts; // avoided services only as a last resort
    tries.splice(0, tries.length, ...tries.filter((t) => !avoid.includes(t[0])), ...hosts);
    const errors = []; let fallback = null; // a link we couldn't check from this computer, used only if nothing better works
    const done = (url, host, verified) => {
      if (host !== "ImgBB" && host !== "Supabase" && verified) lastGoodHost = host;
      const key = crypto.createHash("sha1").update(buf).digest("hex");
      try { const fp = path.join(cacheDir(), key); if (!fs.existsSync(fp)) fs.writeFileSync(fp, buf); else fs.utimesSync(fp, new Date(), new Date()); } catch {}
      return { url, host, key, at: Date.now(), ttl: hostTtlMs(host), verified };
    };
    for (const [host, fn] of tries) {
      try {
        const url = await fn(name, buf, type);
        const verified = await verifyUrl(url, buf, host);
        if (verified) return done(url, host, true);
        if (!fallback) fallback = { url, host };
        errors.push(host + ": uploaded, but this computer can't open the link to check it");
      } catch (e) { errors.push(host + ": " + e.message); }
    }
    if (fallback) return done(fallback.url, fallback.host, false);
    throw new HubError("All upload services failed (" + errors.join("; ") + "). Your internet provider may be blocking them. " +
      (!sbOn() ? "Best fix: connect your own free Supabase storage in Settings → Uploads from your computer. " : "") +
      (kind === "image" && !settings.imgbb_key.trim() ? "Fix: add a free ImgBB key in Settings → Uploads from your computer (images then upload there), or paste a public link instead." : "Try another network (e.g. phone hotspot), or paste a public link instead."));
  }
  async function testHosts() {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAO0lEQVR4Xu3QsQkAMAwDQQVcZP8JMmrwBF+p+8O1BX+Sd5Pezf5ucgCZCJkImQiZCJkImQiZCJkImQh9CNwDDoSn5BsAAAAASUVORK5CYII=", "base64"); // 32x32 test picture (some services reject 1x1)
    const list = [...HOSTS]; if (settings.imgbb_key.trim()) list.unshift(["ImgBB", imgbb]); if (sbOn()) list.unshift(["Supabase", supabase]);
    const out = [];
    for (const [host, fn] of list) {
      const t0 = Date.now();
      // Same steps as a real upload: send the file, then open the returned link and check it's really the file.
      try {
        const url = await fn("hub-test.png", png, "image/png");
        let verified;
        try { verified = await verifyUrl(url, png, host); }
        catch (e) { out.push({ host, ok: false, error: "uploads, but its link doesn't work (" + e.message + ")" }); continue; }
        if (verified) out.push({ host, ok: true, ms: Date.now() - t0 });
        else out.push({ host, ok: false, partial: true, error: "uploads, but your internet provider blocks its links on this PC, so some AI models can't use it" });
      } catch (e) { out.push({ host, ok: false, error: e.message }); }
    }
    return out;
  }

  // ------------------------------------------------------------ http server
  const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".jpg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".woff2": "font/woff2" };
  const sendJson = (res, obj, status = 200) => {
    const data = Buffer.from(JSON.stringify(obj));
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": data.length, "Cache-Control": "no-store" });
    res.end(data);
  };
  const sendErr = (res, msg, status = 400) => sendJson(res, { error: msg }, status);
  const readBody = (req, limit) => new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on("data", (c) => { n += c.length; if (n > limit) { reject(new HubError("Request too large.", 413)); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
  const readJsonBody = async (req) => { const b = await readBody(req, 5 * 1048576); if (!b.length) return {}; try { return JSON.parse(b.toString("utf8")); } catch { throw new HubError("Invalid JSON.", 400); } };
  const within = (base, rel) => { const full = path.resolve(base, rel); return full.startsWith(path.resolve(base) + path.sep) ? full : null; };
  function serveFile(req, res, file, cache) {
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return sendErr(res, "Not found", 404);
      const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
      let start = 0, end = st.size - 1, status = 200;
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
      if (m) {
        if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], st.size - 1); } else if (m[2]) start = Math.max(0, st.size - +m[2]);
        if (start > end || start >= st.size) { res.writeHead(416, { "Content-Range": "bytes */" + st.size }); return res.end(); }
        status = 206;
      }
      const h = { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": end - start + 1, "Cache-Control": cache ? "max-age=3600" : "no-cache" };
      if (status === 206) h["Content-Range"] = `bytes ${start}-${end}/${st.size}`;
      res.writeHead(status, h);
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
    });
  }
  const keyHint = (k) => { k = (k || "").trim(); return !k ? "" : k.length > 10 ? k.slice(0, 4) + "…" + k.slice(-4) : "set"; };

  async function route(req, res) {
    const u = new URL(req.url, "http://127.0.0.1");
    const p = u.pathname;
    const host = (req.headers.host || "").split(":")[0];
    if (!["127.0.0.1", "localhost"].includes(host)) return sendErr(res, "Forbidden", 403);
    const origin = req.headers.origin;
    if (origin && origin !== "null") { try { if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) return sendErr(res, "Forbidden", 403); } catch { return sendErr(res, "Forbidden", 403); } }
    const M = req.method;

    if (M === "GET" || M === "HEAD") {
      if (p === "/" || p === "/index.html") return serveFile(req, res, webFile("index.html"));
      if (p.startsWith("/static/")) { const f = webFile(decodeURIComponent(p.slice(8))); return f ? serveFile(req, res, f) : sendErr(res, "Not found", 404); }
      if (p === "/api/catalog") {
        if (u.searchParams.get("refresh") === "1" || !catalog.at) await checkCatalog();
        return sendJson(res, { checked: catalog.at || null, error: catalog.error, total: catalog.items.length, new: catalogNew() });
      }
      if (p === "/api/provider-status") {
        const out = {};
        for (const pv of Object.keys(PROVIDER_NAMES)) {
          if (!String(settings.keys[pv] || "").trim()) continue;
          out[pv] = { low_at: provLow[pv] || null };
          if (pv === "vivix") { try { out[pv].balance = await provBalance(pv); } catch (e) { out[pv].error = e.message; } }
        }
        return sendJson(res, out);
      }
      if (p === "/api/update") return sendJson(res, hooks.update ? hooks.update.status() : { status: "unavailable", running: VERSION });
      if (p.startsWith("/library/")) { const rel = decodeURIComponent(p.slice(9)); const f = !rel.includes(PRIV) && within(libDir(), rel); return f ? serveFile(req, res, f, true) : sendErr(res, "Not found", 404); }
      if (p.startsWith("/private/")) {
        if (!unlockedQ(req, u)) return sendErr(res, "Not found", 404);
        const f = within(privDir(), decodeURIComponent(p.slice(9))); return f ? serveFile(req, res, f, false) : sendErr(res, "Not found", 404);
      }
      if (p === "/api/stealth") return sendJson(res, { pin_set: !!(settings.stealth || {}).hash, unlocked: unlocked(req), idle: idleMin() });
      if (p === "/api/settings") return sendJson(res, { has_key: !!settings.api_key.trim(), key_hint: keyHint(settings.api_key), has_imgbb: !!settings.imgbb_key.trim(), has_sb: sbOn(), sb_url: settings.sb_url, providers: Object.fromEntries(Object.keys(PROVIDER_NAMES).map((p) => [p, { has: !!String(settings.keys[p] || "").trim(), hint: settings.keys[p] ? keyHint(settings.keys[p]) : "" }])), upload_expiry: settings.upload_expiry, library_dir: settings.library_dir, base_url: settings.base_url, version: VERSION, can_open: !!hooks.openPath, host_avoid: settings.host_avoid || {} });
      if (p === "/api/jobs") return sendJson(res, jobs.map((j) => (canSee(req, j) ? pub(j) : ghost(j))));
      if (p === "/api/prompts") return sendJson(res, prompts);
      if (p === "/api/projects") return sendJson(res, { projects: projects.map(pubProj), colors: PROJECT_COLORS });
      if (p === "/api/balance") return sendJson(res, await balance());
      return sendErr(res, "Not found", 404);
    }
    if (M === "POST" && p === "/api/reupload") { // send a cached file again because its temporary link expired
      const body = await readJsonBody(req);
      const key = String(body.key || ""); if (!/^[a-f0-9]{40}$/.test(key)) return sendErr(res, "Unknown file.", 400);
      const fp = path.join(cacheDir(), key);
      if (!fs.existsSync(fp)) return sendErr(res, "This file is no longer cached. Remove it and add it again.", 410);
      return sendJson(res, await upload(body.kind, String(body.name || "file").slice(0, 120), fs.readFileSync(fp), body.type, [...avoidFor(body.vendor), ...(body.kind === "video" ? avoidFor("reAPI") : [])]));
    }
    if (M === "POST" && p === "/api/check-link") { // is an older link (from before this version) still alive?
      const body = await readJsonBody(req);
      // Only report "expired" when the host itself says the file is gone; a local block can't tell us anything.
      const probe = async (forceDoh) => { try { return (await rawOrFetch(String(body.url), { headers: { Range: "bytes=0-15" }, maxBytes: 16, timeoutMs: 15000, forceDoh })).status; } catch { return 0; } };
      let st = await probe(false); if (st !== 200 && st !== 206) { const s2 = await probe(true); if (s2) st = s2; }
      return sendJson(res, { ok: ![404, 410].includes(st), status: st });
    }
    if (M === "POST" && p === "/api/upload") {
      const kind = u.searchParams.get("kind"); const name = (u.searchParams.get("name") || "file").slice(0, 120);
      const lim = (UPLOAD_LIMIT_MB[kind] || 1) * 1048576;
      if (Number(req.headers["content-length"] || 0) > lim) return sendErr(res, `${kind} files must be ${UPLOAD_LIMIT_MB[kind]} MB or smaller.`);
      const buf = await readBody(req, lim + 1024);
      return sendJson(res, await upload(kind, name, buf, req.headers["content-type"], [...avoidFor(u.searchParams.get("vendor")), ...(kind === "video" ? avoidFor("reAPI") : [])]));
    }
    if (M === "POST") {
      const body = await readJsonBody(req);
      if (p === "/api/settings") {
        for (const k of ["api_key", "imgbb_key", "sb_key"]) if (typeof body[k] === "string") settings[k] = body[k].trim();
        if (body.provider_keys && typeof body.provider_keys === "object") for (const [p, v] of Object.entries(body.provider_keys)) if (isProv(p) && typeof v === "string") settings.keys[p] = v.trim();
        if (typeof body.sb_url === "string") {
          const v = body.sb_url.trim().replace(/\/+$/, "").replace(/\/(rest|storage)\/v1.*$/, "");
          if (v && !/^https:\/\/[^\s/]+$/.test(v) && !(ENV.HUB_ALLOW_HTTP_SB && /^http:\/\/[^\s]+$/.test(v))) return sendErr(res, "That doesn't look like a Supabase Project URL. It should look like https://abcd.supabase.co");
          settings.sb_url = v;
        }
        const jwtRole = (k) => { try { return JSON.parse(Buffer.from(k.split(".")[1], "base64url").toString()).role; } catch { return null; } };
        if (typeof body.sb_key === "string" && (/^sb_secret_/.test(body.sb_key.trim()) || jwtRole(body.sb_key.trim()) === "service_role")) { settings.sb_key = ""; return sendErr(res, "That's the secret admin key. Please use the publishable key (sb_publishable_…) or the anon key instead, which can only upload."); }
        if (["1h", "12h", "24h", "72h"].includes(body.upload_expiry)) settings.upload_expiry = body.upload_expiry;
        if (typeof body.base_url === "string" && /^https?:\/\/[^\s]+$/.test(body.base_url.trim())) settings.base_url = body.base_url.trim().replace(/\/$/, "");
        if (typeof body.library_dir === "string" && body.library_dir.trim()) {
          try { fs.mkdirSync(body.library_dir.trim(), { recursive: true }); settings.library_dir = body.library_dir.trim(); }
          catch (e) { return sendErr(res, "Can't use that folder: " + e.message); }
        }
        saveSettings();
        return sendJson(res, { ok: true });
      }
      if (p === "/api/test-key") {
        try { await reapi("GET", "/api/v1/tasks/hub-connection-test", null, 20000); return sendJson(res, { ok: true }); }
        catch (e) {
          if ([400, 404, 422].includes(e.status)) return sendJson(res, { ok: true });
          return sendJson(res, { ok: false, error: e.message });
        }
      }
      if (p === "/api/generate") return sendJson(res, pub(await submit(body)));
      if (p === "/api/test-uploads") return sendJson(res, await testHosts());
      if (p === "/api/open-library") { if (hooks.openPath) hooks.openPath(libDir()); return sendJson(res, { ok: !!hooks.openPath }); }
      if (p === "/api/choose-library") {
        if (!hooks.chooseFolder) return sendErr(res, "Not available here.");
        const dir = await hooks.chooseFolder(settings.library_dir);
        if (dir) { settings.library_dir = dir; saveSettings(); }
        return sendJson(res, { library_dir: settings.library_dir });
      }
      if (p === "/api/prompts") {
        const text = String(body.text || "").trim();
        if (!text) return sendErr(res, "Prompt is empty.");
        const item = { id: crypto.randomBytes(5).toString("hex"), title: String(body.title || "").trim().slice(0, 80) || text.slice(0, 48), text: text.slice(0, 32000), created: Date.now() };
        prompts.unshift(item); writeJson(F.prompts, prompts);
        return sendJson(res, item);
      }
      if (p === "/api/projects") {
        const name = String(body.name || "").trim().slice(0, 60);
        if (!name) return sendErr(res, "Give the project a name.");
        if (projects.some((x) => x.name.toLowerCase() === name.toLowerCase())) return sendErr(res, "You already have a project with that name.");
        const color = PROJECT_COLORS.includes(body.color) ? body.color : PROJECT_COLORS[projects.length % PROJECT_COLORS.length];
        const item = { id: crypto.randomBytes(5).toString("hex"), name, color, created: Date.now() };
        projects.push(item); saveProjects();
        return sendJson(res, pubProj(item));
      }
      let pk = /^\/api\/projects\/([a-f0-9]+)\/(pin|unlock|lock)$/.exec(p);
      if (pk) {
        const pr = projects.find((x) => x.id === pk[1]); if (!pr) return sendErr(res, "Project not found.", 404);
        if (pk[2] === "lock") { projKeys.delete(pr.id); return sendJson(res, { ok: true }); }
        if (pk[2] === "unlock") {
          if (Date.now() < pinLockUntil) return sendErr(res, "Too many wrong tries. Wait " + Math.ceil((pinLockUntil - Date.now()) / 1000) + " seconds.", 429);
          if (!pr.pin) return sendJson(res, { token: "" });
          if (!projPinOk(pr, body.pin)) { if (++pinFails >= 5) { pinFails = 0; pinLockUntil = Date.now() + 60000; } return sendErr(res, "Wrong PIN.", 403); }
          pinFails = 0; const token = crypto.randomBytes(24).toString("hex"); projKeys.set(pr.id, token);
          return sendJson(res, { token });
        }
        // set, change or remove
        if (pr.pin && !projOpen(req, pr.id) && !projPinOk(pr, body.current)) return sendErr(res, "The current PIN for this project is wrong.", 403);
        if (body.remove) { delete pr.pin; projKeys.delete(pr.id); saveProjects(); return sendJson(res, pubProj(pr)); }
        if (!validPin(body.pin)) return sendErr(res, "Use 4 to 12 digits for the PIN.");
        const salt = crypto.randomBytes(16).toString("hex");
        pr.pin = { salt, hash: hashPin(body.pin, salt) }; saveProjects();
        return sendJson(res, pubProj(pr));
      }
      let pm = /^\/api\/projects\/([a-f0-9]+)$/.exec(p);
      if (pm) {
        const pr = projects.find((x) => x.id === pm[1]); if (!pr) return sendErr(res, "Project not found.", 404);
        if (pr.pin && !projOpen(req, pr.id)) return sendErr(res, "Unlock this project first.", 403);
        if (typeof body.name === "string") {
          const name = body.name.trim().slice(0, 60);
          if (!name) return sendErr(res, "Give the project a name.");
          if (projects.some((x) => x !== pr && x.name.toLowerCase() === name.toLowerCase())) return sendErr(res, "You already have a project with that name.");
          pr.name = name;
        }
        if (PROJECT_COLORS.includes(body.color)) pr.color = body.color;
        saveProjects(); return sendJson(res, pubProj(pr));
      }
      if (p === "/api/provider-test") return sendJson(res, await testProvider(body.provider));
      if (p === "/api/catalog/dismiss") {
        const add = body.all ? catalogNew().map((i) => i.slug) : (Array.isArray(body.slugs) ? body.slugs : []).filter((x) => typeof x === "string");
        settings.catalog_hidden = [...new Set([...(settings.catalog_hidden || []), ...add])]; delete settings.catalog_seen; saveSettings();
        return sendJson(res, { ok: true, new: catalogNew() });
      }
      // ---- backup and restore (one JSON file; generations themselves are the files in the library)
      if (p === "/api/backup/export") {
        const keys = body.include_keys === true;
        const set = { upload_expiry: settings.upload_expiry, base_url: settings.base_url, sb_url: settings.sb_url, host_avoid: settings.host_avoid || {} };
        if (keys) Object.assign(set, { api_key: settings.api_key, imgbb_key: settings.imgbb_key, sb_key: settings.sb_key, keys: settings.keys || {} });
        const data = { app: "100AI Hub", kind: "backup", format: 1, version: VERSION, created: new Date().toISOString(), includes_keys: keys,
          settings: set, projects, ui: body.ui && typeof body.ui === "object" ? body.ui : {} };
        const dir = path.join(libDir(), "Backups"); fs.mkdirSync(dir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 13);
        const file = path.join(dir, "100AI-Hub-backup-" + stamp + (keys ? "-with-keys" : "") + ".json");
        writeJson(file, data);
        if (hooks.openPath) hooks.openPath(dir);
        return sendJson(res, { ok: true, path: file });
      }
      if (p === "/api/backup/import") {
        if (!body || body.app !== "100AI Hub" || body.kind !== "backup") return sendErr(res, "That file isn't a 100AI Hub backup.");
        const s2 = body.settings || {}; const done = [];
        if (["1h", "12h", "24h", "72h"].includes(s2.upload_expiry)) settings.upload_expiry = s2.upload_expiry;
        if (typeof s2.base_url === "string" && /^https?:\/\/\S+$/.test(s2.base_url)) settings.base_url = s2.base_url.replace(/\/$/, "");
        if (typeof s2.sb_url === "string" && (!s2.sb_url || /^https:\/\/\S+$/.test(s2.sb_url))) settings.sb_url = s2.sb_url;
        if (s2.host_avoid && typeof s2.host_avoid === "object") settings.host_avoid = s2.host_avoid;
        done.push("settings");
        let nk = 0;
        for (const k of ["api_key", "imgbb_key", "sb_key"]) if (typeof s2[k] === "string" && s2[k].trim()) { settings[k] = s2[k].trim(); nk++; }
        if (s2.keys && typeof s2.keys === "object") for (const [pv, v] of Object.entries(s2.keys)) if (isProv(pv) && typeof v === "string" && v.trim()) { settings.keys[pv] = v.trim(); nk++; }
        if (nk) done.push(nk + " key" + (nk === 1 ? "" : "s"));
        saveSettings();
        if (Array.isArray(body.projects)) {
          let n = 0;
          for (const pr of body.projects) {
            if (!pr || typeof pr.id !== "string" || typeof pr.name !== "string") continue;
            const i = projects.findIndex((x) => x.id === pr.id);
            if (i >= 0) projects[i] = { ...projects[i], ...pr }; else projects.push(pr);
            n++;
          }
          saveProjects(); if (n) done.push(n + " project" + (n === 1 ? "" : "s"));
        }
        if (body.ui && typeof body.ui === "object") done.push("model and display settings");
        return sendJson(res, { ok: true, ui: body.ui || {}, summary: done.join(", ") });
      }
      if (p === "/api/update/check") return sendJson(res, hooks.update ? await hooks.update.check() : { status: "unavailable", running: VERSION });
      if (p === "/api/update/restart") { if (!hooks.update) return sendErr(res, "Not available", 400); sendJson(res, { ok: true }); setTimeout(() => hooks.update.restart(), 300); return; }
      if (p === "/api/update/ok") { if (hooks.update) hooks.update.ok(); return sendJson(res, { ok: true }); }
      if (p === "/api/jobs/bulk") { // one action on many generations at once
        const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 2000) : [];
        const list = ids.map(findJob).filter((j) => j && canSee(req, j));
        const act = String(body.action || ""); let done = 0; const errors = [];
        if (act === "export") {
          const pick = hooks.chooseFolder || (ENV.HUB_TEST_EXPORT_DIR ? async () => ENV.HUB_TEST_EXPORT_DIR : null);
          if (!pick) return sendErr(res, "Not available here.");
          const dir = await pick(settings.last_export_dir || path.join(os.homedir(), "Downloads"));
          if (!dir) return sendJson(res, { cancelled: true });
          settings.last_export_dir = dir; saveSettings();
          for (const job of list) for (const f of job.files || []) {
            const src = within(fileDir(job), f.name); if (!src || !fs.existsSync(src)) { errors.push(f.name + ": file missing"); continue; }
            try {
              let dest = path.join(dir, f.name); let n = 1; while (fs.existsSync(dest)) { const pp = path.parse(f.name); dest = path.join(dir, pp.name + " (" + n++ + ")" + pp.ext); }
              const data = embedInfo(await fsp.readFile(src), path.extname(f.name).slice(1), infoOf(job));
              await fsp.writeFile(dest, data); done++;
            } catch (e) { errors.push(f.name + ": " + e.message); }
          }
          if (hooks.openPath && done) hooks.openPath(dir);
          return sendJson(res, { done, errors, dir });
        }
        if (act === "hide" && !(settings.stealth || {}).hash) return sendErr(res, "Set a stealth PIN first.", 400);
        if (act === "unhide" && !unlocked(req)) return sendErr(res, "Unlock first.", 403);
        for (const job of list) {
          if (act === "like") job.favorite = true;
          else if (act === "unlike") job.favorite = false;
          else if (act === "move") job.project = validProject(body.project);
          else if (act === "hide" || act === "unhide") { job.hidden = act === "hide"; await moveFiles(job); }
          else if (act === "delete") { for (const f of job.files || []) { const fp = within(fileDir(job), f.name); if (fp) await fsp.unlink(fp).catch(() => {}); } job._delete = true; }
          else return sendErr(res, "Unknown action.");
          done++;
        }
        if (act === "delete") jobs = jobs.filter((j) => !j._delete);
        saveJobsNow();
        return sendJson(res, { done, errors });
      }
      if (p === "/api/stealth/pin") {
        const st = settings.stealth || {};
        if (st.hash && !unlocked(req) && !pinOk(body.current)) return sendErr(res, "Your current PIN is wrong.", 403);
        if (!validPin(body.pin)) return sendErr(res, "Use 4 to 12 digits for your PIN.");
        const salt = crypto.randomBytes(16).toString("hex");
        settings.stealth = { ...st, salt, hash: hashPin(body.pin, salt) }; saveSettings();
        return sendJson(res, { ok: true });
      }
      if (p === "/api/stealth/unlock") {
        if (Date.now() < pinLockUntil) return sendErr(res, "Too many wrong tries. Wait " + Math.ceil((pinLockUntil - Date.now()) / 1000) + " seconds.", 429);
        if (!pinOk(body.pin)) { if (++pinFails >= 5) { pinFails = 0; pinLockUntil = Date.now() + 60000; } return sendErr(res, "Wrong PIN.", 403); }
        pinFails = 0; stealthTok = crypto.randomBytes(24).toString("hex"); stealthExp = Date.now() + idleMin() * 60000;
        return sendJson(res, { token: stealthTok, idle: idleMin() });
      }
      if (p === "/api/stealth/lock") { stealthTok = null; stealthExp = 0; return sendJson(res, { ok: true }); }
      if (p === "/api/stealth/idle") {
        if (!unlocked(req)) return sendErr(res, "Unlock first.", 403);
        settings.stealth = { ...(settings.stealth || {}), idle: Math.min(240, Math.max(1, Number(body.minutes) || 10)) }; saveSettings();
        return sendJson(res, { idle: idleMin() });
      }
      if (p === "/api/stealth/reset") { // forgotten PIN: hidden items are deleted, never revealed
        if (body.confirm !== "DELETE") return sendErr(res, "Type DELETE to confirm.");
        const gone = jobs.filter((j) => j.hidden);
        for (const job of gone) for (const f of job.files || []) { const fp = within(privDir(), f.name); if (fp) fsp.unlink(fp).catch(() => {}); }
        jobs = jobs.filter((j) => !j.hidden); saveJobsNow();
        settings.stealth = {}; saveSettings(); stealthTok = null;
        return sendJson(res, { ok: true, deleted: gone.length });
      }
      let hm = /^\/api\/jobs\/([a-f0-9]+)\/hide$/.exec(p);
      if (hm) {
        const job = findJob(hm[1]); if (!job || !canSee(req, job)) return sendErr(res, "Not found", 404);
        if (!(settings.stealth || {}).hash) return sendErr(res, "Set a stealth PIN first.", 400);
        const want = body.hidden === undefined ? !job.hidden : !!body.hidden;
        if (!want && !unlocked(req)) return sendErr(res, "Unlock first.", 403);
        job.hidden = want; await moveFiles(job); saveJobsNow();
        return sendJson(res, want && !unlocked(req) ? ghost(job) : pub(job));
      }
      pm = /^\/api\/jobs\/([a-f0-9]+)\/project$/.exec(p);
      if (pm) {
        const job = findJob(pm[1]); if (!job || !canSee(req, job)) return sendErr(res, "Not found", 404);
        job.project = validProject(body.project); saveJobsNow();
        return sendJson(res, pub(job));
      }
      const m = /^\/api\/jobs\/([a-f0-9]+)\/(favorite|retry-download|refresh|show)$/.exec(p);
      if (m) {
        const job = findJob(m[1]); if (!job || !canSee(req, job)) return sendErr(res, "Not found", 404);
        if (m[2] === "favorite") job.favorite = !job.favorite;
        if (m[2] === "retry-download" && job.remote_urls.length) { job.status = "downloading"; job.download_attempts = 0; setImmediate(() => download(job.id)); }
        if (m[2] === "refresh" && job.status === "failed" && job.task_id) { job.status = "processing"; job.poll_errors = 0; }
        if (m[2] === "show" && job.files[0] && hooks.showItem) hooks.showItem(path.join(fileDir(job), job.files[0].name));
        saveJobsNow();
        return sendJson(res, pub(job));
      }
      return sendErr(res, "Not found", 404);
    }
    if (M === "DELETE") {
      let m = /^\/api\/jobs\/([a-f0-9]+)$/.exec(p);
      if (m) {
        const job = findJob(m[1]); if (!job || !canSee(req, job)) return sendErr(res, "Not found", 404);
        jobs = jobs.filter((j) => j !== job); saveJobsNow();
        for (const f of job.files || []) { const fp = within(fileDir(job), f.name); if (fp) fsp.unlink(fp).catch(() => {}); }
        return sendJson(res, { ok: true });
      }
      m = /^\/api\/projects\/([a-f0-9]+)$/.exec(p);
      if (m) {
        const prd = projects.find((x) => x.id === m[1]); if (!prd) return sendErr(res, "Project not found.", 404);
        if (prd.pin && !projOpen(req, prd.id)) return sendErr(res, "Unlock this project first.", 403);
        projKeys.delete(prd.id);
        projects = projects.filter((x) => x.id !== m[1]); saveProjects();
        // Its generations aren't deleted: they move to "No project".
        let moved = 0; for (const j of jobs) if (j.project === m[1]) { j.project = null; moved++; }
        saveJobsNow();
        return sendJson(res, { ok: true, moved });
      }
      m = /^\/api\/prompts\/([a-f0-9]+)$/.exec(p);
      if (m) { prompts = prompts.filter((x) => x.id !== m[1]); writeJson(F.prompts, prompts); return sendJson(res, { ok: true }); }
    }
    return sendErr(res, "Not found", 404);
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch((e) => {
      if (res.headersSent) return res.destroy();
      sendErr(res, e.message || "Unexpected error", e.status && e.status >= 400 && e.status < 600 ? e.status : 500);
    });
  });
  function listen(port = Number(ENV.HUB_PORT || 0)) {
    return new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => resolve(server.address().port));
    });
  }
  function close() { clearInterval(pollTimer); saveJobsNow(); server.close(); }
  return { listen, close, pollOnce, _internals: { collectUrls, submitId, taskStatus } };
}

module.exports = { createEngine, VERSION };

if (require.main === module) {
  const eng = createEngine({ dataDir: ENV.HUB_DATA_DIR, libraryDir: ENV.HUB_LIBRARY_DIR });
  eng.listen().then((port) => console.log("100AI Hub engine on http://127.0.0.1:" + port + "/"));
}
