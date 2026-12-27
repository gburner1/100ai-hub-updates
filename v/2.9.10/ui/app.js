/* 100AI Hub - interface logic. Talks only to the local engine. */
(() => {
"use strict";

// ================================================================ helpers
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "html") el.innerHTML = v; // static markup only
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const I = {
  down: '<svg viewBox="0 0 24 24"><path d="M12 4v12M7 11l5 5 5-5M4 20h16"/></svg>',
  remix: '<svg viewBox="0 0 24 24"><path d="M4 4v6h6M20 20v-6h-6"/><path d="M5.5 15a7 7 0 0 0 12.3 2M18.5 9A7 7 0 0 0 6.2 7"/></svg>',
  use: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeoff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.700 9.700 0 0 0 4.4-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  again: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  img: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
  vid: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/></svg>',
  aud: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  res: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15V9l3 3 3-3v6M16 9v6"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9a4 4 0 0 1 0 6"/></svg>',
  layers: '<svg viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/></svg>',
  stack: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="12" height="12" rx="2"/><path d="M8 20h10a2 2 0 0 0 2-2V8"/></svg>',
  tier: '<svg viewBox="0 0 24 24"><path d="M12 3l3 6 6 .9-4.5 4.3 1 6.3L12 17.6 6.5 20.5l1-6.3L3 9.9 9 9z"/></svg>',
};
const iconBtn = (icon, label, onclick, cls = "") => { const b = h("button", { class: "act " + cls, title: label, onclick }); b.innerHTML = I[icon]; if (label) b.append(h("span", { text: label })); return b; };
const store = {
  get(k, d) { try { const v = localStorage.getItem("hub." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("hub." + k, JSON.stringify(v)); } catch {} },
};
const money = (n) => { n = Number(n) || 0; return "$" + n.toFixed(n > 0 && n < 0.01 ? 4 : n < 1 ? 3 : 2).replace(/(\.\d\d\d?)0+$/, "$1"); };
const ago = (t) => { const s = (Date.now() - t) / 1000; if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + "m ago"; if (s < 86400) return Math.floor(s / 3600) + "h ago"; return new Date(t).toLocaleDateString(); };
const clock = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
let _u = 0; const uid = () => Date.now().toString(36) + (++_u).toString(36) + Math.random().toString(36).slice(2, 6);
const isUrl = (u) => /^https?:\/\/\S+$/i.test(String(u || "").trim());
const stealth = { pin_set: false, token: null, idle: 10, last: Date.now() }; // token lives in memory only
const projKeys = {}; // project id -> unlock token for PIN-protected projects (memory only)
async function api(method, path, body) {
  let res;
  const hd = body ? { "Content-Type": "application/json" } : {}; if (stealth.token) hd["X-Stealth"] = stealth.token;
  const pk = Object.entries(projKeys).map(([k, v]) => k + ":" + v).join(","); if (pk) hd["X-Proj-Keys"] = pk;
  try { res = await fetch(path, { method, headers: hd, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error("Lost connection to the 100AI Hub engine. Try restarting the app."); }
  let data = null; try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error((data && data.error) || "Request failed (" + res.status + ")");
  return data;
}
function toast(msg, kind = "") {
  const t = h("div", { class: "toast " + kind, text: msg });
  $("#toasts").append(t);
  const ms = kind === "bad" ? 7000 : 3200;
  setTimeout(() => { t.style.transition = "opacity .3s"; t.style.opacity = "0"; }, ms);
  setTimeout(() => t.remove(), ms + 350);
}
function copyText(t) {
  const done = () => toast("Copied");
  if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, () => fallback());
  else fallback();
  function fallback() { const ta = h("textarea"); ta.value = t; document.body.append(ta); ta.select(); try { document.execCommand("copy"); done(); } catch {} ta.remove(); }
}
const escapeHtml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const vendorColor = (v) => { let x = 0; for (const ch of v) x = (x * 31 + ch.charCodeAt(0)) >>> 0; const hue = x % 360; return `linear-gradient(135deg,hsl(${hue} 70% 55%),hsl(${(hue + 40) % 360} 75% 45%))`; };
const initials = (s) => s.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "AI";

// ================================================================ catalog
const MODELS = window.HUB_MODELS, CATS = window.HUB_CATEGORIES, TAGS = window.HUB_TAG_STYLES;
const byId = Object.fromEntries(MODELS.map((m) => [m.id, m]));
const MODE_TAG = { text: "Text", image: "Image", frames: "Frames", ref: "Reference", edit: "Edit", extend: "Extend", motion: "Motion", upscale: "Upscale", keys: "Keyframes" };

// ================================================================ state
const defMem = (m) => ({ variant: m.variants[0].id, mode: m.modes[0].key, p: Object.fromEntries(m.params.map((p) => [p.key, p.def])), idOverride: "", extra: "" });
const emptyMedia = () => ({ slots: {}, refs: [], src: null });
let S = Object.assign({
  kind: "video", model: { video: "wan-3", image: "gpt-image-2" }, mm: {},
  prompt: { video: "", image: "" }, media: { video: emptyMedia(), image: emptyMedia() },
  batch: { video: 1, image: 1 }, feedFilter: "all", libFilter: "all", view: "home", favModels: [], project: null, budget: null, wsRatio: 1.98, lowBal: 1,
  layout: { mode: "original", size: 2, fields: { model: false, prompt: false, cost: false, date: false } },
  lf: { type: "all", status: "all", liked: false, model: "" },
}, store.get("state", {}));
for (const k of ["video", "image"]) {
  if (!byId[S.model[k]]) S.model[k] = k === "video" ? "wan-3" : "gpt-image-2";
  S.media[k] = Object.assign(emptyMedia(), S.media[k] || {});
}
S.layout = Object.assign({ mode: "original", size: 2 }, S.layout); S.layout.fields = Object.assign({ model: false, prompt: false, cost: false, date: false }, S.layout.fields);
S.lf = Object.assign({ type: "all", status: "all", liked: false, model: "" }, S.lf);
const pending = new Map(); // media id -> {file, preview, error}
const save = () => {
  const clean = JSON.parse(JSON.stringify(S, (k, v) => (k === "preview" ? undefined : v)));
  for (const k of ["video", "image"]) { // never persist items whose upload hadn't finished
    const md = clean.media[k];
    md.refs = md.refs.filter((r) => r.url);
    for (const s of Object.keys(md.slots)) if (!md.slots[s] || !md.slots[s].url) delete md.slots[s];
    if (md.src && !md.src.url) md.src = null;
  }
  store.set("state", clean);
};
const curModel = () => byId[S.model[S.kind]];
function mem(m = curModel()) {
  let x = S.mm[m.id];
  if (!x) x = S.mm[m.id] = defMem(m);
  if (!m.variants.some((v) => v.id === x.variant)) x.variant = m.variants[0].id;
  if (!m.modes.some((md) => md.key === x.mode)) x.mode = m.modes[0].key;
  const md = m.modes.find((y) => y.key === x.mode);
  if (md.onlyVariants && !md.onlyVariants.includes(x.variant)) x.variant = md.onlyVariants[0];
  for (const p of m.params) {
    if (!(p.key in x.p)) x.p[p.key] = p.def;
    // saved values from older versions that this model no longer accepts fall back to the default
    if (p.options && x.p[p.key] !== "" && x.p[p.key] !== undefined && !p.options.some((o) => o.v === x.p[p.key])) x.p[p.key] = p.def;
    if (p.type === "duration") { const v = Number(x.p[p.key]); if (!(v >= p.min && v <= p.max)) x.p[p.key] = p.def; }
  }
  return x;
}
// Some tiers don't support every mode: switching one adjusts the other.
function pickMode(m, key) {
  const x = mem(m), md = m.modes.find((y) => y.key === key);
  x.mode = key;
  if (md.onlyVariants && !md.onlyVariants.includes(x.variant)) {
    x.variant = md.onlyVariants[0];
    toast(md.label + " needs the " + m.variants.find((v) => v.id === x.variant).label + " tier, so I switched to it.");
  }
}
function pickVariant(m, id) {
  const x = mem(m); x.variant = id;
  const md = m.modes.find((y) => y.key === x.mode);
  if (md.onlyVariants && !md.onlyVariants.includes(id)) {
    const ok = m.modes.find((y) => !y.onlyVariants || y.onlyVariants.includes(id));
    x.mode = ok.key;
    toast("That tier doesn't support " + md.label + ", so I switched to " + ok.label + ".");
  }
}
const curMode = (m = curModel()) => m.modes.find((x) => x.key === mem(m).mode) || m.modes[0];
const media = () => S.media[S.kind];
let jobs = [], settings = { has_key: false };
let projects = [], projColors = [];
const shown = (j) => !j.ghost && !j.hidden;
const inProject = (j) => shown(j) && (j.project || null) === (S.project || null);

// ================================================================ navigation
function go(view) {
  if (view === "video" || view === "image") { S.kind = view; S.view = view; }
  else S.view = view;
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === S.view));
  $("#btnSettings").classList.toggle("active", S.view === "settings");
  const createView = S.view === "video" || S.view === "image";
  if (view === "hidden" && !stealth.token) S.view = "home";
  const viewId = createView ? "create" : (S.view === "liked" || S.view === "hidden") ? "library" : S.view;
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + viewId));
  closePop();
  if (createView) { renderComposer(); applyFeedLayout(); renderFeed(true); }
  if (S.view === "home") renderHome();
  if (selecting && !["library", "liked", "hidden"].includes(S.view)) { selecting = false; sel.clear(); $("#btnSelect").classList.remove("on"); }
  if (S.view === "library" || S.view === "liked" || S.view === "hidden") renderLibrary(true);
  if (S.view === "models") renderModelsPage();
  if (S.view === "settings") renderSettings();
  save();
}
$$(".tab").forEach((t) => t.addEventListener("click", () => go(t.dataset.view)));
$("#btnSettings").addEventListener("click", () => go("settings"));
document.addEventListener("click", (e) => { const o = e.target.closest("[data-open]"); if (o) go(o.dataset.open); });

// ================================================================ composer
const promptEl = $("#prompt");
function renderComposer() {
  const m = curModel(), x = mem(m), mode = curMode(m);
  $("#createTitle").textContent = S.kind === "video" ? "Create video" : "Create image";
  $("#noKey").hidden = !!settings.has_key;
  const av = $("#modelAvatar"); av.textContent = initials(m.vendor); av.style.background = vendorColor(m.vendor);
  $("#modelName").textContent = mName(m);
  $("#modelVariant").textContent = (mName(m) !== m.name ? m.name + " · " : "") + m.vendor + (m.variants.length > 1 ? " · " + m.variants.find((v) => v.id === x.variant).label : "");
  { const p = route(m, ctxFor(m, x, media(), S.prompt[S.kind]), x).provider; const mv = $("#modelVariant"); mv.prepend(pdot(p), document.createTextNode(PROV[p].name + " · ")); }
  $("#basicTag").hidden = !m.basic;
  const modes = $("#modes"); modes.textContent = "";
  if (m.modes.length > 1) for (const md of m.modes) modes.append(h("button", { class: md.key === mode.key ? "active" : "", text: md.label, title: md.onlyVariants ? "Tiers: " + md.onlyVariants.map((id) => m.variants.find((v) => v.id === id).label).join(", ") : "", onclick: () => { pickMode(m, md.key); renderComposer(); save(); } }));
  modes.hidden = m.modes.length < 2;
  if (promptEl.value !== S.prompt[S.kind]) promptEl.value = S.prompt[S.kind];
  promptEl.placeholder = mode.noPrompt ? "No prompt needed for this mode" : mode.key === "ref" ? "Describe the result. Type @ to tag your references…" : "Describe what you want to create…";
  promptEl.disabled = !!mode.noPrompt;
  autoGrow();
  renderMedia(); renderChips(); renderMarks(); updateCost();
  requestAnimationFrame(sizeSpacer);
}
function sizeSpacer() { const d = $("#dock"); if (d) $("#dockSpacer").style.height = d.offsetHeight + 40 + "px"; }
new ResizeObserver(sizeSpacer).observe($("#dock"));
function autoGrow() { promptEl.style.height = "auto"; promptEl.style.height = Math.min(190, Math.max(52, promptEl.scrollHeight + 2)) + "px"; $("#pmark").style.height = promptEl.style.height; }
promptEl.addEventListener("input", () => { S.prompt[S.kind] = promptEl.value; autoGrow(); renderMarks(); updateCost(); updateMention(); save(); });
promptEl.addEventListener("scroll", () => { $("#pmark").scrollTop = promptEl.scrollTop; });

// ---------------------------------------------------------------- chips
function paramVisible(p, x) { return !p.needs || !!x.p[p.needs]; }
function optLabel(p, v) { const o = (p.options || []).find((o) => String(o.v) === String(v)); return o ? o.l : String(v); }
function renderChips() {
  const m = curModel(), x = mem(m), box = $("#chips"); box.textContent = "";
  const chip = (icon, label, onclick, cls = "") => { const b = h("button", { class: "chip " + cls, onclick }); if (icon) b.innerHTML = icon; b.append(h("span", { text: label })); return b; };
  if (m.alts) {
    const c = ctxFor(m, x, media(), S.prompt[S.kind]), rs = routes(m, c), cur = route(m, c, x), auto = (x.via || "auto") === "auto";
    const note = (r) => (r.cost != null ? " · ≈" + money(r.cost) : "") + (r.why ? " · " + r.why : !provOn(r.provider) ? " · turned off" : !hasKey(r.provider) ? " · add key in Settings" : "");
    const opts = [{ v: "auto", l: "Cheapest available" }, ...rs.map((r) => ({ v: "prefer:" + r.provider, l: "Prefer " + PROV[r.provider].name + " (falls back)" + note(r) })), ...rs.map((r) => ({ v: r.provider, l: "Only " + PROV[r.provider].name + note(r) }))];
    const via = x.via || "auto", tag = auto ? " · cheapest" : via.startsWith("prefer:") ? (via.slice(7) === cur.provider ? " · preferred" : " · fallback") : " only";
    const b = chip(null, PROV[cur.provider].name + tag, (e) => openMenu(e.currentTarget, "Run it through", opts, x.via || "auto", (v) => { x.via = v; renderComposer(); save(); }), "prov");
    b.prepend(pdot(cur.provider)); b.title = "Which account runs this. Cheapest picks the lowest price among providers you've added a key for."; box.append(b);
  }
  if (m.variants.length > 1) box.append(chip(I.tier, m.variants.find((v) => v.id === x.variant).label, (e) => openMenu(e.currentTarget, "Tier", m.variants.map((v) => ({ v: v.id, l: v.label })), x.variant, (v) => { pickVariant(m, v); renderComposer(); save(); })));
  for (const p of m.params.filter((p) => p.chip && paramVisible(p, x))) {
    if (p.chip === "aspect") {
      const v = x.p[p.key]; const b = chip(null, optLabel(p, v), (e) => openMenu(e.currentTarget, p.label, p.options, x.p[p.key], (nv) => setP(p, nv)));
      b.prepend(arIcon(v)); box.append(b);
    } else if (p.chip === "dur") {
      const v = x.p[p.key];
      box.append(chip(I.clock, Number(v) === -1 ? "Auto" : v + "s", (e) => p.type === "duration" ? openDuration(e.currentTarget, p) : openMenu(e.currentTarget, p.label, p.options, x.p[p.key], (nv) => setP(p, nv))));
    } else if (p.chip === "audio") {
      box.append(chip(I.sound, x.p[p.key] ? "Audio on" : "Audio off", () => setP(p, !x.p[p.key]), x.p[p.key] ? "on" : ""));
    } else if (p.chip === "count") {
      box.append(chip(I.stack, x.p[p.key] + (S.kind === "image" ? " img" : ""), (e) => openMenu(e.currentTarget, p.label, p.options, x.p[p.key], (nv) => setP(p, nv))));
    } else {
      box.append(chip(I.res, optLabel(p, x.p[p.key]), (e) => openMenu(e.currentTarget, p.label, p.options, x.p[p.key], (nv) => setP(p, nv))));
    }
  }
  box.append(chip(I.layers, "×" + S.batch[S.kind], (e) => openMenu(e.currentTarget, "Run this many times", [1, 2, 3, 4].map((n) => ({ v: n, l: n + (n === 1 ? " generation" : " generations") })), S.batch[S.kind], (v) => { S.batch[S.kind] = Number(v); renderComposer(); save(); })));
  const g = chip(I.gear, "", (e) => openSettingsPanel(e.currentTarget)); g.title = "More settings"; box.append(g);
}
function arIcon(v) {
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(v) || /^(\d+)x(\d+)$/.exec(v);
  let w = 14, hh = 14;
  if (m) { const r = Number(m[1]) / Number(m[2]); if (r >= 1) { w = 16; hh = Math.max(6, Math.round(16 / r)); } else { hh = 16; w = Math.max(6, Math.round(16 * r)); } }
  return h("span", { class: "ar", style: `width:${w}px;height:${hh}px;${m ? "" : "border-style:dashed"}` });
}
function setP(p, v) {
  const x = mem();
  if (p.type === "select" && p.options && typeof p.options[0].v === "number") v = Number(v);
  x.p[p.key] = v; renderComposer(); save();
}

// ---------------------------------------------------------------- popovers
const pop = $("#popover"); let popAnchor = null;
function placePop(anchor) {
  pop.hidden = false;
  const r = anchor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = Math.min(Math.max(8, r.left), innerWidth - pw - 8);
  let top = r.top - ph - 8; if (top < 8) top = Math.min(innerHeight - ph - 8, r.bottom + 8);
  pop.style.left = left + "px"; pop.style.top = top + "px";
  popAnchor = anchor; anchor.classList.add("open");
}
function closePop() { pop.hidden = true; pop.className = "popover"; pop.textContent = ""; if (popAnchor) popAnchor.classList.remove("open"); popAnchor = null; }
document.addEventListener("mousedown", (e) => { if (!pop.hidden && !pop.contains(e.target) && !(popAnchor && popAnchor.contains(e.target))) closePop(); });
function openMenu(anchor, title, options, value, onPick) {
  if (popAnchor === anchor) return closePop();
  closePop(); pop.append(h("div", { class: "ttl", text: title }));
  for (const o of options) {
    pop.append(h("button", { class: "opt" + (String(o.v) === String(value) ? " sel" : ""), onclick: () => { closePop(); onPick(o.v); } },
      h("span", { text: o.l }), o.sub ? h("small", { text: o.sub }) : null, String(o.v) === String(value) ? h("span", { class: "ck", text: "✓" }) : null));
  }
  placePop(anchor);
}
function openDuration(anchor, p) {
  if (popAnchor === anchor) return closePop();
  closePop(); pop.className = "popover panel";
  const x = mem(); const isAuto = Number(x.p[p.key]) === -1;
  const val = h("span", { class: "range-val", text: isAuto ? "Auto" : x.p[p.key] + "s" });
  const r = h("input", { type: "range", min: p.min, max: p.max, step: 1, value: isAuto ? p.def : x.p[p.key] });
  r.disabled = isAuto;
  r.addEventListener("input", () => { x.p[p.key] = Number(r.value); val.textContent = r.value + "s"; renderChips(); updateCost(); save(); });
  pop.append(h("div", { class: "fld" }, h("label", { text: "Duration" }), h("div", { class: "range-row" }, h("small", { text: p.min + "s" }), r, h("small", { text: p.max + "s" }), val)));
  if (p.hint) pop.append(h("div", { class: "hint", text: p.hint }));
  if (p.auto !== undefined) {
    const cb = h("input", { type: "checkbox" }); cb.checked = isAuto;
    cb.addEventListener("change", () => { x.p[p.key] = cb.checked ? p.auto : Number(r.value); r.disabled = cb.checked; val.textContent = cb.checked ? "Auto" : r.value + "s"; renderChips(); updateCost(); save(); });
    pop.append(h("label", { class: "tog" }, cb, h("span", { class: "sw" }), h("span", { text: "Let the model choose (billed as the maximum)" })));
  }
  placePop(anchor);
}
function field(p, x, onChange) {
  const v = x.p[p.key];
  if (p.type === "toggle") {
    const cb = h("input", { type: "checkbox" }); cb.checked = !!v;
    cb.addEventListener("change", () => onChange(cb.checked));
    return h("label", { class: "tog" }, cb, h("span", { class: "sw" }), h("span", {}, p.label, p.hint ? h("small", { text: p.hint }) : null));
  }
  let input;
  if (p.type === "select") {
    input = h("select", {}, ...p.options.map((o) => h("option", { value: o.v, text: o.l })));
    input.value = String(v); input.addEventListener("change", () => onChange(input.value));
  } else if (p.type === "duration") {
    input = h("input", { type: "number", min: p.min, max: p.max, value: v });
    input.addEventListener("change", () => onChange(Math.min(p.max, Math.max(p.min, Number(input.value) || p.def))));
  } else if (p.type === "number") {
    input = h("input", { type: "number", min: p.min, max: p.max, placeholder: p.placeholder || "", value: v });
    input.addEventListener("input", () => onChange(input.value));
  } else {
    input = h("textarea", { rows: 2, maxlength: p.max || "", placeholder: p.label });
    input.value = v || ""; input.addEventListener("input", () => onChange(input.value));
  }
  return h("div", { class: "fld" }, h("label", { text: p.label }), input, p.hint ? h("div", { class: "h", text: p.hint }) : null);
}
function openSettingsPanel(anchor) {
  if (popAnchor === anchor) return closePop();
  closePop(); pop.className = "popover panel";
  const m = curModel(), x = mem(m);
  const draw = () => {
    pop.textContent = "";
    pop.append(h("div", { class: "ttl", text: mName(m) + " settings" }));
    const nm = h("input", { type: "text", placeholder: m.name, value: S.modelNames[m.id] || "", spellcheck: "false", maxlength: 40 });
    nm.addEventListener("change", () => { const v = nm.value.trim(); if (v && v !== m.name) S.modelNames[m.id] = v; else delete S.modelNames[m.id]; save(); renderComposer(); renderAll(); });
    pop.append(h("div", { class: "fld" }, h("label", { text: "Name shown in the app" }), nm, h("div", { class: "h", text: "Leave empty to use the real name (" + m.name + ")." })));
    for (const p of m.params.filter((p) => paramVisible(p, x))) {
      pop.append(field(p, x, (nv) => {
        if (p.type === "select" && typeof p.options[0].v === "number") nv = Number(nv);
        x.p[p.key] = nv; save(); renderChips(); updateCost();
        if (m.params.some((q) => q.needs === p.key)) draw();
      }));
    }
    const adv = h("div", { class: "adv" });
    const idIn = h("input", { type: "text", placeholder: x.variant, value: x.idOverride || "", spellcheck: "false" });
    idIn.addEventListener("input", () => { x.idOverride = idIn.value.trim(); save(); });
    const ex = h("textarea", { placeholder: '{"any_field": "value"}', spellcheck: "false" }); ex.value = x.extra || "";
    const exErr = h("div", { class: "h" });
    ex.addEventListener("input", () => { x.extra = ex.value; save(); try { if (ex.value.trim()) JSON.parse(ex.value); exErr.textContent = ""; } catch { exErr.textContent = "Not valid JSON yet"; } });
    const pre = h("pre", { class: "reqpre", hidden: true });
    adv.append(h("div", { class: "ttl", text: "Advanced" }),
      h("div", { class: "fld" }, h("label", { text: "Model ID sent to reAPI" }), idIn, h("div", { class: "h", text: "Only change this if reAPI renames the model." })),
      h("div", { class: "fld" }, h("label", { text: "Extra parameters (JSON)" }), ex, exErr, h("div", { class: "h", text: "Merged into the request. Use for any option from reAPI's docs." })),
      h("button", { class: "btn ghost", text: "View API request", onclick: () => { try { const r = buildRequest(); pre.textContent = "POST " + settings.base_url + "/api/v1/" + (m.kind === "video" ? "videos" : "images") + "/generations\n\n" + JSON.stringify(r.body, null, 2); } catch (e) { pre.textContent = "⚠ " + e.message; } pre.hidden = false; } }), pre,
      h("button", { class: "btn ghost", text: "Reset this model's settings", onclick: () => { S.mm[m.id] = defMem(m); save(); closePop(); renderComposer(); } }));
    pop.append(adv);
  };
  draw(); placePop(anchor);
}

// ---------------------------------------------------------------- media (slots / references / source video)
const KIND_OF_FILE = (f) => {
  const t = (f.type || "").toLowerCase(), n = (f.name || "").toLowerCase();
  if (/^image\//.test(t) || /\.(png|jpe?g|webp|bmp|gif|heic|tiff?)$/.test(n)) return "image";
  if (/^video\//.test(t) || /\.(mp4|mov|webm|mkv|m4v)$/.test(n)) return "video";
  if (/^audio\//.test(t) || /\.(mp3|wav|m4a|aac|ogg)$/.test(n)) return "audio";
  return null;
};
const KIND_OF_URL = (u) => { const p = u.split(/[?#]/)[0].toLowerCase(); return /\.(mp4|mov|webm|m4v)$/.test(p) ? "video" : /\.(mp3|wav|m4a|aac|ogg)$/.test(p) ? "audio" : "image"; };
const LIMIT_MB = { image: 30, video: 200, audio: 15 };
function mediaDuration(src, kind) {
  return new Promise((resolve) => {
    const el = document.createElement(kind === "audio" ? "audio" : "video"); let done = false;
    const fin = (v) => { if (done) return; done = true; el.removeAttribute("src"); try { el.load(); } catch {} resolve(v); };
    el.preload = "metadata"; el.muted = true;
    el.onloadedmetadata = () => fin(isFinite(el.duration) ? Math.round(el.duration * 10) / 10 : 0);
    el.onerror = () => fin(0); setTimeout(() => fin(0), 8000); el.src = src;
  });
}
async function uploadFile(file, kind) {
  let res;
  try { res = await fetch("/api/upload?kind=" + kind + "&name=" + encodeURIComponent(file.name || kind) + "&vendor=" + encodeURIComponent((curModel() || {}).vendor || ""), { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file }); }
  catch { throw new Error("Lost connection to the engine."); }
  let d = null; try { d = await res.json(); } catch {}
  if (!res.ok || !d || !d.url) throw new Error((d && d.error) || "Upload failed (" + res.status + ")");
  return d;
}
// Every reference picture is turned into a plain JPG or PNG that all providers accept (no WebP/BMP/TIFF/AVIF,
// nothing over ~9.5 MB or 4096 px), because several models reject anything else with "image format not supported".
async function normalizeImage(file) {
  const t = (file.type || "").toLowerCase(), n = (file.name || "").toLowerCase();
  if (/heic|heif/.test(t) || /\.(heic|heif)$/.test(n)) throw new Error("iPhone HEIC photos can't be used. Save it as JPG (or set the iPhone camera to \"Most Compatible\") and add it again.");
  let bmp; try { bmp = await createImageBitmap(file); } catch { throw new Error("This picture couldn't be opened. Save it as JPG or PNG and add it again."); }
  const MAXD = 4096, MAXB = 9.5 * 1048576, w = bmp.width, hgt = bmp.height;
  const isPng = /image\/png/.test(t) || /\.png$/.test(n), isJpg = /image\/jpe?g/.test(t) || /\.jpe?g$/.test(n);
  if ((isPng || isJpg) && file.size <= MAXB && Math.max(w, hgt) <= MAXD) { bmp.close(); return file; }
  const k = Math.min(1, MAXD / Math.max(w, hgt)), cw = Math.round(w * k), ch = Math.round(hgt * k);
  const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch; const g = cv.getContext("2d");
  const enc = (type, q) => new Promise((r) => cv.toBlob(r, type, q));
  const base = (file.name || "image").replace(/\.[^.]+$/, "");
  if (isPng) { g.drawImage(bmp, 0, 0, cw, ch); const b = await enc("image/png"); if (b && b.size <= MAXB) { bmp.close(); return new File([b], base + ".png", { type: "image/png" }); } g.clearRect(0, 0, cw, ch); }
  g.fillStyle = "#fff"; g.fillRect(0, 0, cw, ch); g.drawImage(bmp, 0, 0, cw, ch); bmp.close();
  let q = 0.92, b = await enc("image/jpeg", q);
  while (b && b.size > MAXB && q > 0.5) { q -= 0.1; b = await enc("image/jpeg", q); }
  if (!b) throw new Error("This picture couldn't be converted. Save it as JPG and add it again.");
  return new File([b], base + ".jpg", { type: "image/jpeg" });
}
const TEMP_HOST = /(uguu\.se|catbox\.moe|tmpfiles\.org)/i;
// Before sending, re-upload any file whose temporary link has expired (or is about to).
const usedItems = (mode) => { const md = media(); return [...(mode.refs ? md.refs : []), ...(mode.slots ? Object.values(md.slots) : []), ...(mode.video && md.src ? [md.src] : [])].filter((it) => it && it.url); };
async function freshenMedia(mode) {
  const md = media(); const vendor = (curModel() || {}).vendor || ""; const avoid = (settings.host_avoid || {})[vendor] || [];
  const used = [...(mode.refs ? md.refs : []), ...(mode.slots ? Object.values(md.slots) : []), ...(mode.video && md.src ? [md.src] : [])].filter((it) => it && it.url);
  let n = 0;
  for (const it of used) {
    if (it.key && it.at) {
      // re-upload if the link is about to expire, or if this AI company is known not to read that upload service
      if (Date.now() - it.at < (it.ttl || 7200000) && !avoid.includes(it.host)) continue;
      const d = await api("POST", "/api/reupload", { key: it.key, kind: it.kind, name: it.name, vendor });
      Object.assign(it, { url: d.url, host: d.host, at: d.at, ttl: d.ttl }); n++;
    } else if (TEMP_HOST.test(it.url)) { // added before this version: check whether the link still works
      const r = await api("POST", "/api/check-link", { url: it.url });
      if (!r.ok) throw new Error(it.name + ": its upload link has expired. Remove it and add it again (new uploads refresh themselves).");
    }
  }
  if (n) { save(); renderMedia(); toast("Refreshed " + n + " expired upload link" + (n > 1 ? "s" : ""), "ok"); }
}
const revokeLater = (u) => { if (u) setTimeout(() => URL.revokeObjectURL(u), 6000); };
function startUpload(item) {
  const p = pending.get(item.id); if (!p) return;
  p.error = null; renderMedia();
  uploadFile(p.file, item.kind).then((d) => {
    Object.assign(item, { url: d.url, host: d.host, key: d.key, at: d.at, ttl: d.ttl }); pending.delete(item.id); renderMedia(); renderMarks(); updateCost(); save(); revokeLater(p.preview);
  }, (e) => {
    if (!pending.has(item.id)) return;
    p.error = e.message; renderMedia(); toast(item.name + ": " + e.message, "bad");
  });
}
async function makeItem(file) {
  const kind = KIND_OF_FILE(file);
  if (!kind) { toast(file.name + ": unsupported file type.", "bad"); return null; }
  if (kind === "image") { try { file = await normalizeImage(file); } catch (e) { toast(file.name + ": " + e.message, "bad"); return null; } }
  if (file.size > LIMIT_MB[kind] * 1048576) { toast(`${file.name}: ${kind} files must be ${LIMIT_MB[kind]} MB or smaller.`, "bad"); return null; }
  const preview = URL.createObjectURL(file);
  const secs = kind === "image" ? 0 : await mediaDuration(preview, kind);
  const item = { id: uid(), kind, url: "", name: file.name, secs };
  pending.set(item.id, { file, preview });
  return item;
}
const refsOf = (kind) => media().refs.filter((r) => r.kind === kind);
const tagOf = (r) => "@" + r.kind + (refsOf(r.kind).indexOf(r) + 1);
function previewEl(item, small) {
  const src = (pending.get(item.id) || {}).preview || item.url;
  if (item.kind === "image") { const i = h("img", { src, alt: "", loading: "lazy" }); i.onerror = () => i.replaceWith(h("span", { html: I.img })); return i; }
  if (item.kind === "video" && !small && src) { const v = h("video", { src, muted: true, playsinline: true, preload: "metadata" }); v.muted = true; v.onmouseenter = () => v.play().catch(() => {}); v.onmouseleave = () => v.pause(); return v; }
  return h("span", { html: item.kind === "video" ? I.vid : I.aud });
}
function busyEl(item) {
  const p = pending.get(item.id); if (!p) return null;
  if (p.error) return h("div", { class: "busy err", title: p.error }, h("b", { text: "Upload failed" }), h("button", { text: "Retry", onclick: (e) => { e.stopPropagation(); startUpload(item); } }));
  return h("div", { class: "busy" }, h("div", { class: "ring" }), "Uploading…");
}
function renderMedia() {
  const box = $("#media"), mode = curMode(); box.textContent = "";
  const md = media();
  let any = false;
  for (const s of mode.slots || []) {
    any = true;
    const it = md.slots[s.id];
    const el = h("div", { class: "slot" + (it ? "" : " empty") + (s.required ? " req" : "") });
    const th = h("div", { class: "thumb", title: it ? (it.name || it.url) : "Add image", onclick: () => pickFiles("image/*", false, (files) => setSlot(s.id, files[0])) });
    if (it) th.append(previewEl(it)); else th.innerHTML = I.plus;
    el.append(th, h("div", { class: "cap", text: s.label }));
    if (it) { el.append(h("button", { class: "rx", text: "×", title: "Remove", onclick: () => { clearItem(md.slots[s.id]); delete md.slots[s.id]; renderMedia(); updateCost(); save(); } })); const b = busyEl(it); if (b) el.append(b); }
    dropTarget(el, (files, url) => { if (files) setSlot(s.id, files[0]); else if (url) { md.slots[s.id] = { id: uid(), kind: "image", url, name: "" }; renderMedia(); save(); } });
    box.append(el);
  }
  if (mode.video) {
    any = true;
    const it = md.src;
    const el = h("div", { class: "slot" + (it ? "" : " empty") + (mode.video.required ? " req" : "") });
    const th = h("div", { class: "thumb", title: it ? (it.name || it.url) : "Add video", onclick: () => pickFiles("video/*", false, (files) => setSrc(files[0])) });
    if (it) th.append(previewEl(it)); else th.innerHTML = I.vid;
    el.append(th, h("div", { class: "cap" }, h("span", { text: mode.video.label }), it && it.secs ? h("span", { class: "secs", text: it.secs + "s" }) : null));
    if (it) { el.append(h("button", { class: "rx", text: "×", onclick: () => { clearItem(md.src); md.src = null; renderMedia(); updateCost(); save(); } })); const b = busyEl(it); if (b) el.append(b); }
    dropTarget(el, (files, url) => { if (files) setSrc(files[0]); else if (url) setSrcUrl(url); });
    box.append(el);
  }
  if (mode.refs) {
    any = true;
    const lim = mode.refs;
    for (const r of md.refs) {
      const over = !lim[r.kind] || refsOf(r.kind).indexOf(r) >= lim[r.kind];
      const tag = tagOf(r);
      const el = h("div", { class: "ref", title: (r.name || r.url) + (over ? " (not used by this mode)" : ""), style: over ? "opacity:.4" : "" },
        h("div", { class: "thumb", onclick: () => insertAtCursor(tag + " ") }, previewEl(r)),
        h("div", { class: "cap" }, h("span", { class: "tagchip", text: tag, title: "Insert " + tag + " into the prompt", onclick: () => insertAtCursor(tag + " ") }), r.secs ? h("span", { class: "secs", text: r.secs + "s" }) : null),
        h("button", { class: "rx", text: "×", title: "Remove " + tag, onclick: () => removeRef(r.id) }));
      const b = busyEl(r); if (b) el.append(b);
      box.append(el);
    }
    const kinds = ["image", "video", "audio"].filter((k) => lim[k]);
    const accept = kinds.map((k) => k + "/*").join(",");
    const add = h("button", { class: "addref", onclick: () => pickFiles(accept, true, addRefFiles) }); add.innerHTML = I.plus; add.append(h("span", { text: mode.refsLabel ? "Add" : "Add " + kinds.join(" / ") }));
    dropTarget(add, (files, url) => { if (files) addRefFiles(files); else if (url) addRefUrl(url); });
    box.append(add);
    const limText = mode.refsLabel || "Up to " + kinds.map((k) => lim[k] + " " + k + (lim[k] > 1 ? "s" : "")).join(", ");
    const u = h("input", { type: "url", placeholder: "…or paste a public link and press Enter" });
    u.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (isUrl(u.value)) { addRefUrl(u.value.trim()); u.value = ""; } else toast("Paste a link starting with https://", "bad"); } });
    box.append(h("div", { class: "media-url" }, u, h("div", { class: "lim", text: limText + ". Type @ in the prompt to tag them." })));
  } else if (any) {
    const u = h("input", { type: "url", placeholder: "…or paste a public link and press Enter" });
    u.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return; e.preventDefault();
      const v = u.value.trim(); if (!isUrl(v)) return toast("Paste a link starting with https://", "bad");
      if (mode.video && KIND_OF_URL(v) === "video") setSrcUrl(v);
      else { const s = (mode.slots || []).find((s) => !md.slots[s.id]) || (mode.slots || [])[0]; if (s) { md.slots[s.id] = { id: uid(), kind: "image", url: v, name: "" }; renderMedia(); save(); } }
      u.value = "";
    });
    box.append(h("div", { class: "media-url" }, u, h("div", { class: "lim", text: "Images: PNG/JPG/WEBP. Videos: MP4/MOV." })));
  }
  box.hidden = !any;
  sizeSpacer();
}
function clearItem(it) { if (!it) return; const p = pending.get(it.id); pending.delete(it.id); if (p) revokeLater(p.preview); }
function dropTarget(el, cb) {
  el.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); el.style.borderColor = "var(--a1)"; });
  el.addEventListener("dragleave", () => { el.style.borderColor = ""; });
  el.addEventListener("drop", (e) => {
    e.preventDefault(); e.stopPropagation(); el.style.borderColor = "";
    if (e.dataTransfer.files.length) return cb(Array.from(e.dataTransfer.files));
    const u = (e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain") || "").trim();
    if (isUrl(u)) cb(null, u);
  });
}
const fileInput = $("#filePick"); let fileCb = null;
function pickFiles(accept, multiple, cb) { fileInput.value = ""; fileInput.accept = accept; fileInput.multiple = multiple; fileCb = cb; fileInput.click(); }
fileInput.addEventListener("change", () => { if (fileCb && fileInput.files.length) fileCb(Array.from(fileInput.files)); });
async function setSlot(id, file) {
  const it = await makeItem(file); if (!it) return;
  if (it.kind !== "image") { clearItem(it); return toast("Frames must be images.", "bad"); }
  clearItem(media().slots[id]); media().slots[id] = it; renderMedia(); startUpload(it);
}
async function setSrc(file) {
  const it = await makeItem(file); if (!it) return;
  if (it.kind !== "video") { clearItem(it); return toast("Pick a video file (MP4/MOV).", "bad"); }
  clearItem(media().src); media().src = it; renderMedia(); updateCost(); startUpload(it);
}
async function setSrcUrl(url) { const secs = await mediaDuration(url, "video"); media().src = { id: uid(), kind: "video", url, name: "", secs }; renderMedia(); updateCost(); save(); }
async function addRefFiles(files) {
  const lim = curMode().refs || {};
  for (const f of files) {
    const k = KIND_OF_FILE(f);
    if (k && !lim[k]) { toast(`This mode doesn't take ${k} references.`, "bad"); continue; }
    if (k && refsOf(k).length >= lim[k]) { toast(`Up to ${lim[k]} ${k} reference${lim[k] > 1 ? "s" : ""} for this model.`, "bad"); continue; }
    const it = await makeItem(f); if (!it) continue;
    media().refs.push(it); renderMedia(); startUpload(it);
  }
  renderMarks(); updateCost();
}
async function addRefUrl(url, forcedKind) {
  const k = forcedKind || KIND_OF_URL(url), lim = curMode().refs || {};
  if (!lim[k]) return toast(`This mode doesn't take ${k} references.`, "bad");
  if (refsOf(k).length >= lim[k]) return toast(`Up to ${lim[k]} ${k} references for this model.`, "bad");
  const secs = k === "image" ? 0 : await mediaDuration(url, k);
  const it = { id: uid(), kind: k, url, name: "", secs };
  media().refs.push(it); renderMedia(); renderMarks(); updateCost(); save();
  toast("Added as " + tagOf(it));
}
function removeRef(id) {
  const md = media(), r = md.refs.find((x) => x.id === id); if (!r) return;
  const idx = refsOf(r.kind).indexOf(r) + 1;
  let mentioned = false;
  S.prompt[S.kind] = S.prompt[S.kind].replace(new RegExp("@" + r.kind + "\\s?(\\d{1,2})\\b", "gi"), (m0, n) => {
    n = Number(n); if (n === idx) { mentioned = true; return "@" + r.kind + "?"; } return n > idx ? "@" + r.kind + (n - 1) : m0;
  });
  clearItem(r); md.refs = md.refs.filter((x) => x !== r);
  renderComposer(); save();
  if (mentioned) toast(`Removed @${r.kind}${idx}. Your prompt still mentions it (now @${r.kind}?), so update that part.`, "bad");
}
// Drop anywhere on the dock
dropTarget($("#dock"), (files, url) => {
  const mode = curMode();
  if (mode.refs) return files ? addRefFiles(files) : addRefUrl(url);
  if (files && mode.video && KIND_OF_FILE(files[0]) === "video") return setSrc(files[0]);
  if (url && mode.video && KIND_OF_URL(url) === "video") return setSrcUrl(url);
  const s = (mode.slots || []).find((s) => !media().slots[s.id]) || (mode.slots || [])[0];
  if (s) { if (files) setSlot(s.id, files[0]); else { media().slots[s.id] = { id: uid(), kind: "image", url, name: "" }; renderMedia(); save(); } }
  else toast("Switch to a mode that takes files (like Image or Reference).", "bad");
});

// ---------------------------------------------------------------- @tags: highlight, autocomplete, conversion
const TAG_RE = /@(image|video|audio)\s?(\d{1,2})\b|@(image|video|audio)\?/gi;
function tagProblems(prompt = S.prompt[S.kind]) {
  const mode = curMode(), out = [], seen = new Set(); const re = new RegExp(TAG_RE.source, "gi"); let m;
  while ((m = re.exec(prompt))) {
    const key = m[0].toLowerCase().replace(/\s/g, ""); if (seen.has(key)) continue; seen.add(key);
    if (m[3]) { out.push(`@${m[3]}? points to a removed ${m[3]}. Change it to a real tag.`); continue; }
    const k = m[1].toLowerCase(), n = Number(m[2]);
    if (!mode.refs) { out.push(`Tags like ${m[0]} only work in a mode with references.`); continue; }
    const have = Math.min(refsOf(k).length, mode.refs[k] || 0);
    if (n < 1 || n > have) out.push(`${m[0]} doesn't exist. You have ${have || "no"} ${k}${have === 1 ? "" : "s"} for this mode.`);
  }
  return out;
}
function renderMarks() {
  const text = S.prompt[S.kind], mode = curMode(); const re = new RegExp(TAG_RE.source, "gi"); let html = "", last = 0, m;
  while ((m = re.exec(text))) {
    html += escapeHtml(text.slice(last, m.index));
    let ok = false;
    if (!m[3] && mode.refs) { const n = Number(m[2]), k = m[1].toLowerCase(); ok = n >= 1 && n <= Math.min(refsOf(k).length, mode.refs[k] || 0); }
    html += '<mark class="' + (ok ? "" : "bad") + '">' + escapeHtml(m[0]) + "</mark>";
    last = m.index + m[0].length;
  }
  $("#pmark").innerHTML = html + escapeHtml(text.slice(last)) + "\n";
  $("#pmark").scrollTop = promptEl.scrollTop;
  const p = tagProblems(); $("#tagWarn").hidden = !p.length; $("#tagWarn").textContent = p[0] || "";
}
function convertTags(prompt, model) {
  const fmt = TAGS[model.tagStyle] || TAGS.plain;
  return prompt.replace(/@(image|video|audio)\s?(\d{1,2})\b/gi, (m0, k, n) => fmt(k.toLowerCase(), Number(n)));
}
function insertAtCursor(text) {
  const el = promptEl; if (el.disabled) return;
  const s = el.selectionStart ?? el.value.length, e = el.selectionEnd ?? s;
  const before = el.value.slice(0, s), pad = before && !/\s$/.test(before) ? " " : "";
  el.value = before + pad + text + el.value.slice(e);
  const pos = s + pad.length + text.length; el.focus(); el.setSelectionRange(pos, pos);
  S.prompt[S.kind] = el.value; autoGrow(); renderMarks(); save();
}
const mention = $("#mention"); let ms = null;
function updateMention() {
  const pos = promptEl.selectionStart; if (pos !== promptEl.selectionEnd) return closeMention();
  const mm = /(^|[\s(\[{,.;:"'])@([a-z]*\d{0,2})$/i.exec(promptEl.value.slice(0, pos)); if (!mm) return closeMention();
  const q = mm[2].toLowerCase(), mode = curMode();
  const all = mode.refs ? media().refs.filter((r) => mode.refs[r.kind] && refsOf(r.kind).indexOf(r) < mode.refs[r.kind]).map((r) => ({ r, tag: tagOf(r) })) : [];
  const items = all.filter((x) => x.tag.slice(1).startsWith(q) || x.r.kind.startsWith(q));
  mention.textContent = "";
  if (!all.length) mention.append(h("div", { class: "none", text: mode.refs ? "Add files above to get tags like @image1." : "Switch to a Reference mode to use @tags." }));
  else if (!items.length) mention.append(h("div", { class: "none", text: "No tag matches “@" + q + "”." }));
  const sel = ms && ms.items.length === items.length ? Math.min(ms.sel, items.length - 1) : 0;
  items.forEach((x, i) => mention.append(h("button", { class: "row" + (i === sel ? " sel" : ""), onmousedown: (e) => { e.preventDefault(); pickMention(i); } },
    h("span", { class: "mt" }, previewEl(x.r, true)), h("span", { class: "tg", text: x.tag }), h("span", { class: "nm", text: x.r.name || x.r.url }))));
  ms = { start: pos - q.length - 1, items, sel: Math.max(0, sel) };
  mention.hidden = false;
}
function closeMention() { mention.hidden = true; ms = null; }
function pickMention(i) {
  if (!ms || !ms.items[i]) return closeMention();
  const tag = ms.items[i].tag + " ", v = promptEl.value, end = promptEl.selectionStart;
  promptEl.value = v.slice(0, ms.start) + tag + v.slice(end).replace(/^ /, "");
  const pos = ms.start + tag.length; promptEl.setSelectionRange(pos, pos);
  S.prompt[S.kind] = promptEl.value; closeMention(); autoGrow(); renderMarks(); save();
}
promptEl.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); generate(); return; }
  if (mention.hidden || !ms || !ms.items.length) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = ms.items.length; ms.sel = (ms.sel + (e.key === "ArrowDown" ? 1 : n - 1)) % n; $$(".row", mention).forEach((r, i) => r.classList.toggle("sel", i === ms.sel)); }
  else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pickMention(ms.sel); }
  else if (e.key === "Escape") { e.preventDefault(); closeMention(); }
});
promptEl.addEventListener("blur", () => setTimeout(closeMention, 120));
promptEl.addEventListener("click", updateMention);

// ---------------------------------------------------------------- providers: which account runs a model
// reAPI is the main provider (grey). Others use the user's own keys and each has a fixed colour used everywhere.
const PROV_DEF = { reapi: { name: "reAPI", color: "#878787" }, krea: { name: "Krea", color: "#7F77DD" }, vivix: { name: "Vivix", color: "#D85A30" }, wanapi: { name: "Wan API", color: "#1D9E75" } };
const PROV = {}, PROV_NAME = {};
// Your own names and colours for providers (Settings → Providers). They change only what you see.
function applyProvCustom() {
  S.provCustom = S.provCustom && typeof S.provCustom === "object" ? S.provCustom : {};
  for (const [p, d] of Object.entries(PROV_DEF)) {
    const c = S.provCustom[p] || {};
    PROV[p] = { name: (c.name || "").trim() || d.name, color: /^#[0-9a-f]{6}$/i.test(c.color || "") ? c.color : d.color };
    if (p !== "reapi") PROV_NAME[p] = PROV[p].name;
  }
}
const provOn = (p) => !((S.provCustom || {})[p] || {}).off;
// Your own model names (⚙ → Name shown in the app). The real name stays visible underneath.
S.modelNames = S.modelNames && typeof S.modelNames === "object" ? S.modelNames : {};
const mName = (m) => (S.modelNames[m.id] || "").trim() || m.name;
const jName = (j) => { const m = byId[j.model_card]; return m && (S.modelNames[m.id] || "").trim() ? S.modelNames[m.id].trim() : j.model_name; };
applyProvCustom();
const provOf = (m) => m.provider || "reapi";
const provsOf = (m) => [provOf(m), ...(m.alts || []).map((a) => a.provider)];
const jobProv = (j) => (j.provider && PROV[j.provider] ? j.provider : "reapi");
const hasKey = (p) => (p === "reapi" ? !!settings.has_key : !!((settings.providers || {})[p] || {}).has);
const pdot = (p) => h("span", { class: "pdot", style: "background:" + PROV[p].color, title: PROV[p].name });
// Every way this model can run with these settings, with its price and whether it's usable right now.
function routes(m, c) {
  const all = [{ provider: provOf(m), build: m.build, price: m.price, why: null }, ...(m.alts || []).map((a) => ({ provider: a.provider, build: a.build, price: a.price, why: a.why ? a.why(c) : null }))];
  return all.map((r) => { let v = null; try { v = r.price(c); } catch {} return { ...r, cost: typeof v === "number" && isFinite(v) ? v : null, ready: hasKey(r.provider) && provOn(r.provider) && !r.why }; });
}
// The one that will be used: the user's pick, or (default) the cheapest one that's set up.
function route(m, c, x = S.mm[m.id] || {}) {
  const rs = routes(m, c);
  if (rs.length === 1) return rs[0];
  const want = x.via || "auto";
  if (want.startsWith("prefer:")) { const pr = rs.find((r) => r.provider === want.slice(7)); if (pr && pr.ready) return pr; }
  else if (want !== "auto") return rs.find((r) => r.provider === want) || rs[0];
  const ok = rs.filter((r) => r.ready);
  if (!ok.length) return rs[0];
  return ok.reduce((a, b) => ((b.cost ?? Infinity) < (a.cost ?? Infinity) ? b : a));
}

// ---------------------------------------------------------------- request building & cost
function ctxFor(m, x, md, prompt) {
  const mode = m.modes.find((y) => y.key === x.mode) || m.modes[0];
  const refs = { image: [], video: [], audio: [] }; let refVideoSecs = 0;
  if (mode.refs) for (const k of ["image", "video", "audio"]) {
    const list = md.refs.filter((r) => r.kind === k).slice(0, mode.refs[k] || 0);
    refs[k] = list.map((r) => r.url).filter(Boolean);
    if (k === "video") refVideoSecs = list.reduce((a, r) => a + (Number(r.secs) || 0), 0);
  }
  const slots = {}; for (const s of mode.slots || []) if (md.slots[s.id] && md.slots[s.id].url) slots[s.id] = md.slots[s.id].url;
  return { variant: x.variant, mode: mode.key, modeDef: mode, p: { ...x.p }, prompt: convertTags(prompt || "", m).trim(), slots, refs,
    video: mode.video && md.src ? md.src.url : "", refVideoSecs: Math.ceil(refVideoSecs), sourceVideoSecs: mode.video && md.src ? Math.ceil(md.src.secs || 0) : 0 };
}
function buildRequest(m = curModel()) {
  const x = mem(m), c = ctxFor(m, x, media(), S.prompt[S.kind]);
  const r = route(m, c, x);
  let body = r.build(c);
  if (x.idOverride && r.provider === provOf(m)) body.model = x.idOverride;
  if (x.extra && x.extra.trim()) {
    let extra; try { extra = JSON.parse(x.extra); } catch { throw new Error("Extra parameters aren't valid JSON (⚙ → Advanced)."); }
    if (!extra || typeof extra !== "object" || Array.isArray(extra)) throw new Error("Extra parameters must be a JSON object like {\"key\": \"value\"}.");
    body = { ...body, ...extra };
  }
  for (const k of Object.keys(body)) if (body[k] === undefined || body[k] === "") delete body[k];
  return { body, ctx: c, provider: r.provider === "reapi" ? undefined : r.provider };
}
function estimate(m, c) {
  let v = null;
  try { v = route(m, c).price(c); } catch {}
  return typeof v === "number" && isFinite(v) ? v : null;
}
function fromLabel(m) { if (!m.fromPrice) return ""; return "from " + money(m.fromPrice.v) + "/" + ({ s: "s", image: "image", clip: "clip", gen: "gen" }[m.fromPrice.u] || m.fromPrice.u); }
function updateCost() {
  const m = curModel(), x = mem(m), c = ctxFor(m, x, media(), S.prompt[S.kind]);
  const est = estimate(m, c), n = S.batch[S.kind];
  $("#cost").textContent = est == null ? "—" : "≈" + money(est * n);
  const bits = [];
  if (est == null) bits.push(fromLabel(m) || "price shown after it runs");
  else { const d = m.params.find((p) => p.chip === "dur"); if (d && m.kind === "video") bits.push((Number(x.p[d.key]) === -1 ? "auto" : x.p[d.key] + "s") + (c.refVideoSecs ? " + " + c.refVideoSecs + "s ref" : "")); const r = m.params.find((p) => p.chip === "res"); if (r) bits.push(optLabel(r, x.p[r.key])); if (n > 1) bits.push("×" + n); if (m.fromPrice) bits.push("est."); }
  if (m.alts) {
    const r = route(m, c, x); bits.unshift("via " + PROV[r.provider].name);
    const dearer = routes(m, c).filter((o) => o.provider !== r.provider && o.cost != null && r.cost != null && o.cost > r.cost).sort((a, b) => b.cost - a.cost)[0];
    if (dearer && est != null) bits.splice(1, 0, "saves " + money((dearer.cost - r.cost) * n) + " vs " + PROV[dearer.provider].name);
  }
  $("#costSub").textContent = bits.join(" · ");
  $("#genLabel").textContent = n > 1 ? "Generate ×" + n : "Generate";
}
function validate(m, c) {
  const r = route(m, c);
  const via = mem(m).via || "auto", only = via !== "auto" && !via.startsWith("prefer:");
  if (r.why && only) return PROV[r.provider].name + " can't do this: " + r.why + ". Pick another provider from the provider button.";
  if (!provOn(r.provider)) return PROV[r.provider].name + " is turned off in Settings → Providers.";
  if (!hasKey(r.provider)) return r.provider === "reapi" ? "Add your reAPI key in Settings first." : "This runs through your own " + PROV[r.provider].name + " key. Add it in Settings → Other providers.";
  const mode = c.modeDef;
  for (const it of [...media().refs, ...Object.values(media().slots), media().src].filter(Boolean)) {
    const p = pending.get(it.id);
    const used = (mode.refs && media().refs.includes(it)) || (mode.slots && Object.values(media().slots).includes(it)) || (mode.video && it === media().src);
    if (p && used) return p.error ? "A file failed to upload. Retry it or remove it." : "Wait for your files to finish uploading.";
  }
  for (const s of mode.slots || []) if (s.required && !c.slots[s.id]) return "Add the " + s.label.toLowerCase() + ".";
  if (mode.video && mode.video.required && !c.video) return "Add the " + mode.video.label.toLowerCase() + ".";
  if (mode.refs && !c.refs.image.length && !c.refs.video.length && !c.refs.audio.length) return "Add at least one file for this mode.";
  if (mode.refs) for (const k of ["image", "video", "audio"]) if (refsOf(k).length > (mode.refs[k] || 0) && refsOf(k).length) return `This mode takes up to ${mode.refs[k] || 0} ${k} file(s). Remove the faded ones.`;
  if (!mode.noPrompt && mode.key === "text" && !c.prompt) return "Write a prompt first.";
  const tp = tagProblems(); if (tp.length) return tp[0];
  if (m.check) { const w = m.check(c); if (w) return w; }
  return null;
}
let submitting = false;
// Safety blocks are never moved to another provider. (Matched by wording: providers reuse the same numbers for different things, e.g. 30001.)
const SAFETY_RE = /safety|moderation|content polic|80006|sensitive|nsfw|prohibited|restricted content|green net/i;
// Another provider that can run this model with these settings, cheapest first (only for models with more than one).
function otherRoute(m, c, notProv) { return routes(m, c).filter((r) => r.ready && r.provider !== notProv).sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity))[0] || null; }
async function generate() {
  if (submitting) return;
  const m = curModel(), x = mem(m);
  let req; try { req = buildRequest(m); } catch (e) { return toast(e.message, "bad"); }
  const pre = validate(m, req.ctx); if (pre) { toast(pre, "bad"); if (!settings.has_key) go("settings"); return; }
  try { $("#btnGen").disabled = true; await freshenMedia(req.ctx.modeDef); req = buildRequest(m); }
  catch (e) { return toast(e.message, "bad"); } finally { $("#btnGen").disabled = false; }
  const problem = validate(m, req.ctx);
  if (problem) { toast(problem, "bad"); if (!settings.has_key) go("settings"); return; }
  const est = estimate(m, req.ctx);
  if (!req.provider && provOf(m) === "reapi" && bal && est != null && est * S.batch[S.kind] > bal.usd) toast("Heads up: this costs about " + money(est * S.batch[S.kind]) + " but your reAPI balance is " + money(bal.usd) + ". reAPI may refuse it.", "bad");
  submitting = true; $("#btnGen").disabled = true;
  const md = media();
  const form = { modelId: m.id, variant: x.variant, mode: x.mode, via: x.via || "auto", p: { ...x.p }, idOverride: x.idOverride, extra: x.extra, prompt: S.prompt[S.kind],
    media: { slots: Object.fromEntries(Object.entries(md.slots).filter(([, v]) => v && v.url).map(([k, v]) => [k, { kind: v.kind, url: v.url, name: v.name, secs: v.secs, key: v.key, host: v.host, at: v.at, ttl: v.ttl }])),
      refs: md.refs.filter((r) => r.url).map((r) => ({ kind: r.kind, url: r.url, name: r.name, secs: r.secs, key: r.key, host: r.host, at: r.at, ttl: r.ttl })), src: md.src && md.src.url ? { kind: "video", url: md.src.url, name: md.src.name, secs: md.src.secs, key: md.src.key, host: md.src.host, at: md.src.at, ttl: md.src.ttl } : null } };
  let ok = 0;
  try {
    let cur = { body: req.body, provider: req.provider, est };
    for (let i = 0; i < S.batch[S.kind]; i++) {
      try {
        const send = (r) => api("POST", "/api/generate", { endpoint: m.kind === "video" ? "videos" : "images", body: r.body, provider: r.provider,
          meta: { modelId: m.id, modelName: m.name, kind: m.kind, mode: x.mode, estimate: r.est, prompt: S.prompt[S.kind], form, project: S.project,
            vendor: m.vendor || "", inputs: usedItems(req.ctx.modeDef).filter((it) => it.key).map((it) => ({ url: it.url, key: it.key, host: it.host, kind: it.kind, name: it.name })) } });
        let job;
        try { job = await send(cur); }
        catch (e) {
          // This provider refused it (no balance, outage, busy, bad key). If the model also runs elsewhere, send it there instead.
          const v = x.via || "auto", flex = v === "auto" || v.startsWith("prefer:");
          const alt = m.alts && flex && !SAFETY_RE.test(e.message) ? otherRoute(m, req.ctx, cur.provider || "reapi") : null;
          if (!alt) throw e;
          const was = PROV[cur.provider || "reapi"].name;
          let body = alt.build(req.ctx); for (const k of Object.keys(body)) if (body[k] === undefined || body[k] === "") delete body[k];
          cur = { body, provider: alt.provider === "reapi" ? undefined : alt.provider, est: alt.cost };
          job = await send(cur);
          toast(was + " refused it (" + e.message.slice(0, 90) + "), so it was sent via " + PROV[alt.provider].name + " instead.", "ok");
        }
        job._fresh = true; upsert(job); ok++;
      } catch (e) { toast(e.message, "bad"); break; }
    }
    if (ok) toast(ok > 1 ? ok + " generations started" : "Started. It'll appear in your feed when ready.", "ok");
    if (m.alts || m.provider) loadProvStatus();
  } finally { submitting = false; $("#btnGen").disabled = false; renderAll(); }
}
$("#btnGen").addEventListener("click", generate);
$("#modelChip").addEventListener("click", () => openPicker());

// ================================================================ feed
const cards = new Map();
const upsert = (j) => { const i = jobs.findIndex((x) => x.id === j.id); if (i >= 0) jobs[i] = Object.assign(j, { _fresh: jobs[i]._fresh || j._fresh }); else jobs.unshift(j); };
const sig = (j) => [j.status, (j.files || []).length, j.favorite, j.error, j.cost, (j.remote_urls || []).length, j.poll_errors > 1].join("|");
const fileUrl = (u) => (u && u.startsWith("/private/") ? u + "?k=" + encodeURIComponent(stealth.token || "") : u);
const srcs = (j) => (j.files && j.files.length ? j.files.map((f) => ({ url: fileUrl(f.local_url), type: f.type, name: f.name })) : (j.remote_urls || []).map((u) => ({ url: u, type: /\.(png|jpe?g|webp|gif)(\?|$)/i.test(u) || j.kind === "image" ? "image" : "video" })));
const jobCost = (j) => (j.cost != null ? j.cost : j.estimate);
const active = (j) => j.status === "processing" || j.status === "downloading";
function mediaFor(j, big) {
  const box = h("div", { class: "cm" });
  const list = srcs(j);
  if (j.status === "completed" && list.length) {
    const shown = big ? list : list.slice(0, 4);
    if (shown.length > 1) box.classList.add("multi");
    for (const s of shown) {
      if (s.type === "video") { const v = h("video", { src: s.url, muted: true, loop: true, playsinline: true, preload: "metadata" }); v.muted = true; box.addEventListener("mouseenter", () => v.play().catch(() => {})); box.addEventListener("mouseleave", () => v.pause()); box.append(v); }
      else box.append(h("img", { src: s.url, alt: "", loading: "lazy" }));
    }
    if (list.length > 4) box.append(h("span", { class: "play", text: "+" + (list.length - 4) }));
    box.addEventListener("click", () => openLight(j));
  } else if (j.status === "failed") {
    box.append(h("div", { class: "failed", title: j.error || "", onclick: () => openLight(j) }, h("b", { text: "Generation failed" }), h("p", { text: j.error || "Unknown error" }), h("small", { text: "Click for details" })));
  } else {
    box.append(h("div", { class: "rendering" }, h("img", { class: "loader", src: "/static/loader.webp", alt: "" }), h("b", { text: j.status === "downloading" ? "Saving to your library…" : "Generating" + (j.progress ? " " + j.progress + "%" : "…") }), h("small", { class: "elapsed", "data-since": j.created, text: clock((Date.now() - j.created) / 1000) })));
  }
  return box;
}
function deleteBtn(j, label) {
  const b = iconBtn("trash", label || "", null, "danger"); b.title = "Delete"; let armed = false, t;
  b.addEventListener("click", () => {
    if (!armed) { armed = true; b.classList.add("armed"); const s = b.querySelector("span") || b.appendChild(h("span")); s.textContent = "Sure?"; t = setTimeout(() => { armed = false; b.classList.remove("armed"); s.textContent = label || ""; }, 3000); }
    else { clearTimeout(t); delJob(j); }
  });
  return b;
}
function downloadBtn(j, idx = 0, label = "") {
  const s = srcs(j)[idx]; if (!s) return null;
  const a = h("a", { class: "act", href: s.url, download: s.name || "", title: "Download", target: s.name ? null : "_blank", rel: "noopener" });
  a.innerHTML = I.down; if (label) a.append(h("span", { text: label })); return a;
}
function buildCard(j) {
  const m = byId[j.model_card];
  const card = h("article", { class: "card st-" + j.status + (j._fresh ? " new" : "") + (isTall(j) ? " tall" : ""), "data-id": j.id }); j._fresh = false;
  card.append(mediaFor(j));
  const r = j.request || {};
  const res = r.resolution || r.mode || (r.settings && r.settings.resolution) || r.quality || "";
  const meta = h("div", { class: "meta" }, h("span", { class: "mname", text: jName(j) }));
  if (jobProv(j) !== "reapi") meta.querySelector(".mname").prepend(pdot(jobProv(j)));
  const add = (t) => { if (t) meta.append(h("span", { class: "sep", text: "·" }), h("span", { text: t })); };
  if (m && m.variants.length > 1) { const v = m.variants.find((v) => v.id === j.variant); add(v ? v.label : j.variant); }
  add(MODE_TAG[j.mode]); add(String(res)); if (r.duration && r.duration !== -1 && j.kind === "video") add(r.duration + "s");
  const c = jobCost(j); if (c != null) meta.append(h("span", { class: "sep", text: "·" }), h("span", { class: "cost-tag" + (j.cost != null ? " real" : ""), title: j.cost != null ? "Charged by " + PROV[jobProv(j)].name : "Estimate from " + PROV[jobProv(j)].name + "'s price list", text: (j.cost != null ? "" : "≈") + money(c) }));
  meta.append(h("span", { class: "when", text: ago(j.created) }));
  const body = h("div", { class: "cb" }, meta, h("p", { class: "ptxt" + (j.prompt ? "" : " none"), text: j.prompt || "No prompt", onclick: () => openLight(j) }));
  if (j.status === "completed" && j.error) body.append(h("div", { class: "note", text: j.error }));
  if (j.status === "processing" && j.poll_errors > 1) body.append(h("div", { class: "note", text: "Having trouble checking status. Still trying…" }));
  const acts = h("div", { class: "acts" });
  if (j.status === "completed") acts.append(downloadBtn(j), iconBtn("remix", "Remix", () => remix(j)), iconBtn("use", "Use", (e) => useMenu(e.currentTarget, j)));
  else if (j.status === "failed") { const rv = retryOption(j); acts.append(iconBtn("again", "Retry", () => runAgain(j))); if (rv) acts.append(iconBtn("again", "Retry via " + PROV[rv].name, () => retryVia(j, rv))); acts.append(iconBtn("remix", "Edit", () => remix(j))); if (j.task_id) acts.append(iconBtn("again", "", () => jobAction(j, "refresh"))); }
  else acts.append(iconBtn("remix", "Remix", () => remix(j)));
  acts.append(h("span", { class: "grow" }));
  if (j.prompt) acts.append(iconBtn("copy", "", () => copyText(j.prompt)));
  const fav = iconBtn("heart", "", () => toggleFav(j), "like" + (j.favorite ? " on" : "")); fav.title = j.favorite ? "Unlike" : "Like";
  const hide = iconBtn("eyeoff", "", () => toggleHidden(j)); hide.title = "Hide (stealth)";
  acts.append(fav, hide, deleteBtn(j));
  body.append(acts); card.append(body);
  return card;
}
// Portrait results take two rows in the grid
function isTall(j) {
  if (j.status !== "completed") return false;
  const r = j.request || {};
  const a = String(r.size || r.aspect_ratio || r.ratio || (r.settings && r.settings.aspect_ratio) || "");
  const m = /^(\d+(?:\.\d+)?)[:x](\d+(?:\.\d+)?)$/.exec(a);
  return !!m && Number(m[1]) < Number(m[2]);
}
function feedJobs() {
  return jobs.filter((j) => j.kind === S.kind && inProject(j) && (S.feedFilter === "all" || (S.feedFilter === "fav" && j.favorite) || (S.feedFilter === "active" && active(j))));
}
function renderFeed(force) {
  const feed = $("#feed"); const list = feedJobs();
  if (force) { feed.textContent = ""; cards.clear(); }
  const ids = new Set(list.map((j) => j.id));
  for (const [id, c] of cards) if (!ids.has(id)) { c.el.remove(); cards.delete(id); }
  let prev = null;
  for (const j of list) {
    let c = cards.get(j.id); const s = sig(j);
    if (!c || c.sig !== s) { const el = buildCard(j); if (c) c.el.replaceWith(el); c = { el, sig: s }; cards.set(j.id, c); }
    const want = prev ? prev.nextSibling : feed.firstChild;
    if (c.el !== want) feed.insertBefore(c.el, want);
    prev = c.el;
  }
}
$$("#feedFilter button").forEach((b) => b.addEventListener("click", () => { S.feedFilter = b.dataset.f; $$("#feedFilter button").forEach((x) => x.classList.toggle("active", x === b)); renderFeed(true); save(); }));

// ---------------------------------------------------------------- job actions
function restoreForm(f, kind) {
  const m = byId[f.modelId]; if (!m) return toast("That model isn't in this version of the app.", "bad");
  S.kind = kind; S.model[kind] = m.id;
  const x = mem(m); x.variant = m.variants.some((v) => v.id === f.variant) ? f.variant : m.variants[0].id;
  x.mode = m.modes.some((y) => y.key === f.mode) ? f.mode : m.modes[0].key;
  mem(m);
  x.p = Object.assign({}, defMem(m).p, f.p || {}); x.idOverride = f.idOverride || ""; x.extra = f.extra || "";
  S.prompt[kind] = f.prompt || "";
  const md = S.media[kind]; for (const it of [...md.refs, ...Object.values(md.slots), md.src].filter(Boolean)) clearItem(it);
  const fm = f.media || {};
  S.media[kind] = { slots: Object.fromEntries(Object.entries(fm.slots || {}).map(([k, v]) => [k, { id: uid(), ...v }])), refs: (fm.refs || []).map((r) => ({ id: uid(), ...r })), src: fm.src ? { id: uid(), ...fm.src } : null };
}
function remix(j) { if (!j.form) return toast("No saved settings for this one.", "bad"); restoreForm(j.form, j.kind); closeModal(); go(j.kind); promptEl.focus(); toast("Settings loaded. Edit and generate."); }
// Run a failed job again through a different provider (only for models available from more than one).
function retryVia(j, prov) {
  if (!j.form) return toast("No saved settings for this one.", "bad");
  const prevBatch = S.batch[j.kind]; restoreForm(j.form, j.kind); S.batch[j.kind] = 1;
  const m = byId[j.form.modelId], x = mem(m), prevVia = x.via; x.via = prov; go(j.kind);
  generate().finally(() => { x.via = prevVia || "auto"; S.batch[j.kind] = prevBatch; renderChips(); updateCost(); save(); });
}
function retryOption(j) {
  const m = j.form && byId[j.form.modelId];
  if (!m || !m.alts || j.status !== "failed" || SAFETY_RE.test(j.error || "")) return null;
  const used = jobProv(j);
  const r = routes(m, ctxFor(m, { ...defMem(m), ...j.form, p: { ...defMem(m).p, ...(j.form.p || {}) } }, j.form.media ? { slots: j.form.media.slots || {}, refs: j.form.media.refs || [], src: j.form.media.src } : emptyMedia(), j.prompt || "")).filter((r) => r.ready && r.provider !== used)[0];
  return r ? r.provider : null;
}
function runAgain(j) { if (!j.form) return toast("No saved settings for this one.", "bad"); const prevBatch = S.batch[j.kind]; restoreForm(j.form, j.kind); S.batch[j.kind] = 1; go(j.kind); generate().finally(() => { S.batch[j.kind] = prevBatch; renderChips(); updateCost(); }); }
async function toggleFav(j) {
  try { const r = await api("POST", "/api/jobs/" + j.id + "/favorite"); upsert(r); Object.assign(j, { favorite: r.favorite }); renderAll(); renderLibrary(true); toast(r.favorite ? "Added to Liked ♥" : "Removed from Liked"); }
  catch (e) { toast(e.message, "bad"); }
}
async function delJob(j) { try { await api("DELETE", "/api/jobs/" + j.id); jobs = jobs.filter((x) => x.id !== j.id); closeModal(); renderAll(); } catch (e) { toast(e.message, "bad"); } }
async function jobAction(j, a) { try { upsert(await api("POST", "/api/jobs/" + j.id + "/" + a)); renderAll(); if (a === "refresh") toast("Checking again…"); } catch (e) { toast(e.message, "bad"); } }
function useMenu(anchor, j, idx = 0) {
  const url = (j.remote_urls || [])[idx]; if (!url) return toast("This result has no online link to reuse.", "bad");
  const isVid = srcs(j)[idx] && srcs(j)[idx].type === "video";
  const opts = isVid ? [{ v: "src", l: "As source video (edit / extend / upscale)" }, { v: "vref", l: "As reference video" }]
    : [{ v: "frame", l: "As start frame for a video" }, { v: "vref", l: "As reference in a video" }, { v: "iref", l: "As reference for a new image" }];
  openMenu(anchor, "Use this " + (isVid ? "video" : "image"), opts, null, (v) => useAs(v, url, isVid ? "video" : "image", j));
}
function useAs(how, url, kind, j) {
  const target = how === "iref" ? "image" : "video";
  const m = byId[S.model[target]], x = mem(m);
  const secs = kind === "video" ? Number((j.request || {}).duration) || 0 : 0;
  const findMode = (pred) => m.modes.find(pred);
  let mode;
  if (how === "frame") mode = findMode((y) => (y.slots || []).some((s) => s.id === "first"));
  else if (how === "src") mode = findMode((y) => y.video);
  else mode = findMode((y) => y.refs && y.refs[kind]);
  if (!mode) return toast(`${m.name} can't take that. Pick a model that supports it, then try again.`, "bad");
  pickMode(m, mode.key); S.kind = target;
  const md = S.media[target], it = { id: uid(), kind, url, name: (j.model_name || "result") + " " + j.id, secs };
  if (how === "frame") md.slots.first = it;
  else if (how === "src") md.src = it;
  else md.refs.push(it);
  closeModal(); go(target);
  toast(how === "frame" ? "Set as start frame." : how === "src" ? "Set as source video." : "Added as " + tagOf(it) + ".");
}

// ================================================================ lightbox
const lightbox = $("#lightbox");
function openLight(j, start = 0) {
  const list = srcs(j); let i = Math.min(start, Math.max(0, list.length - 1));
  const lm = $("#lightMedia"), side = $("#lightSide");
  const drawMedia = () => {
    lm.textContent = "";
    if (j.status !== "completed" || !list.length) { lm.append(mediaFor(j, true)); lm.firstChild.style.cssText = "width:100%;height:100%;aspect-ratio:auto"; return; }
    const s = list[i];
    lm.append(s.type === "video" ? h("video", { src: s.url, controls: true, autoplay: true, loop: true, playsinline: true }) : h("img", { src: s.url, alt: "" }));
    if (list.length > 1) {
      lm.append(h("button", { class: "nav l", text: "‹", onclick: () => { i = (i + list.length - 1) % list.length; drawMedia(); drawSide(); } }),
        h("button", { class: "nav r", text: "›", onclick: () => { i = (i + 1) % list.length; drawMedia(); drawSide(); } }), h("span", { class: "count", text: (i + 1) + " / " + list.length }));
    }
  };
  const drawSide = () => {
    side.textContent = "";
    side.append(h("h4", { text: "Prompt" }), h("p", { class: "full", text: j.prompt || "No prompt" }));
    if (j.status === "failed") side.append(h("h4", { text: "Error" }), h("p", { class: "full", text: j.error || "" }));
    const kv = h("div", { class: "kv" }); const add = (k, v) => { if (v != null && v !== "") kv.append(h("span", { text: k }), h("span", { text: String(v) })); };
    const r = j.request || {};
    add("Model", jName(j) + (jName(j) !== j.model_name ? " (" + j.model_name + ")" : "")); add("Provider", PROV[jobProv(j)].name); add("Model ID", j.variant); add("Mode", MODE_TAG[j.mode]); add("Status", j.status);
    for (const k of ["resolution", "duration", "size", "aspect_ratio", "ratio", "quality", "mode", "n", "seed"]) if (r[k] != null && typeof r[k] !== "object") add(k.replace(/_/g, " "), r[k]);
    const c = jobCost(j); add("Cost", c == null ? "" : (j.cost != null ? money(c) + " (charged)" : "≈" + money(c) + " (estimate)"));
    add("Created", new Date(j.created).toLocaleString()); add("File", (j.files[i] || {}).name); add("Task", j.task_id);
    side.append(h("h4", { text: "Details" }), kv);
    const acts = h("div", { class: "acts" });
    if (j.status === "completed") {
      const d = downloadBtn(j, i, "Download"); if (d) acts.append(d);
      if (j.files.length && settings.can_open) acts.append(iconBtn("folder", "Show in folder", () => jobAction(j, "show")));
      if (j.remote_urls[i]) { const a = h("a", { class: "act", href: j.remote_urls[i], target: "_blank", rel: "noopener" }); a.innerHTML = I.link; a.append(h("span", { text: "Open online link" })); acts.append(a); }
      if (!j.files.length && j.remote_urls.length) acts.append(iconBtn("down", "Save to library again", () => jobAction(j, "retry-download")));
      acts.append(iconBtn("use", "Use as input…", (e) => useMenu(e.currentTarget, j, i)));
    }
    acts.append(iconBtn("remix", "Remix", () => remix(j)), iconBtn("again", "Run again", () => { closeModal(); runAgain(j); }));
    if (j.prompt) acts.append(iconBtn("copy", "Copy prompt", () => copyText(j.prompt)));
    acts.append(iconBtn("folder", "Move to project…", (e) => openMenu(e.currentTarget, "Move to project",
      [{ v: "", l: "No project" }, ...projects.map((p) => ({ v: p.id, l: p.name }))], j.project || "", (v) => moveJob(j, v || null))));
    acts.append(iconBtn("heart", j.favorite ? "Liked" : "Like", () => { toggleFav(j).then(drawSide); }, "like" + (j.favorite ? " on" : "")),
      iconBtn(j.hidden ? "eye" : "eyeoff", j.hidden ? "Unhide" : "Hide", () => { closeModal(); toggleHidden(j); }), deleteBtn(j, "Delete"));
    side.append(acts);
    const det = h("details", {}, h("summary", { text: "Request sent to reAPI" }), h("pre", { class: "reqpre", text: JSON.stringify(j.request, null, 2) }));
    side.append(det);
  };
  drawMedia(); drawSide();
  lightbox.hidden = false;
}
function closeModal() {
  for (const md of $$(".modal")) { if (md.hidden) continue; md.hidden = true; $$("video", md).forEach((v) => { v.pause(); v.removeAttribute("src"); v.load(); }); }
}
$$(".modal [data-close]").forEach((el) => el.addEventListener("click", closeModal));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closePop(); closeModal(); } });

// ================================================================ library
// Library + Liked share one view. Filters and layout are remembered.
$("#libSearch").addEventListener("input", () => renderLibrary(true));
const SIZES = [150, 200, 260, 330, 420];
const libJobs = () => {
  const q = $("#libSearch").value.trim().toLowerCase(), f = S.lf, liked = S.view === "liked" || f.liked, hid = S.view === "hidden";
  return jobs.filter((j) => {
    if (hid ? !(j.hidden && !j.ghost) : !inProject(j)) return false;
    if (liked && !j.favorite) return false;
    if (f.type !== "all" && j.kind !== f.type) return false;
    if (f.status === "done" && j.status !== "completed") return false;
    if (f.status === "active" && !active(j)) return false;
    if (f.status === "failed" && j.status !== "failed") return false;
    if (f.model && j.model_name !== f.model) return false;
    if (f.provider && jobProv(j) !== f.provider) return false;
    if (q && !((j.prompt || "") + " " + (j.model_name || "")).toLowerCase().includes(q)) return false;
    return true;
  });
};
const filterCount = () => (S.lf.type !== "all") + (S.lf.status !== "all") + !!S.lf.model + !!S.lf.provider;
function renderLibrary(force) {
  if (S.view !== "library" && S.view !== "liked" && S.view !== "hidden") return;
  const isLiked = S.view === "liked", isHid = S.view === "hidden";
  $("#libTitle").textContent = isHid ? "Hidden" : isLiked ? "Liked" : "Library";
  $("#btnLockNow").hidden = !isHid; $("#btnOpenLib").hidden = isHid;
  $("#libSub").textContent = isHid ? "Only visible while unlocked. Locks automatically after " + stealth.idle + " min of inactivity, or press Ctrl+Shift+H." : isLiked ? "Generations you've liked" + (curProject() ? " in " + curProject().name : "") + ". Tap ♥ on anything to add it here." : "Everything you've generated, saved on your computer.";
  $("#likedToggle").hidden = isLiked; $("#likedToggle").classList.toggle("on", S.lf.liked);
  const n = filterCount(); $("#filterCount").hidden = !n; $("#filterCount").textContent = n; $("#filtersBtn").classList.toggle("on", !!n);
  const list = libJobs(), L = S.layout;
  const grid = $("#libGrid"), want = [selecting, [...sel].join(), L.mode, L.size, JSON.stringify(L.fields), S.view, list.map((j) => j.id + sig(j)).join()].join("|");
  if (!force && grid.dataset.sig === want) return;
  grid.dataset.sig = want; grid.textContent = "";
  grid.className = "lib-grid lay-" + L.mode; grid.style.setProperty("--sz", SIZES[L.size] + "px");
  const showFields = L.mode === "row" || Object.values(L.fields).some(Boolean);
  for (const j of list) {
    const s = srcs(j)[0];
    const t = h("div", { class: "tile" + (showFields ? " with-meta" : "") + (sel.has(j.id) ? " picked" : ""), "data-id": j.id });
    const mb = h("button", { class: "tmedia", onclick: (e) => (selecting ? pickTile(j.id, e) : openLight(j)) });
    if (selecting) t.append(h("span", { class: "tcheck", html: sel.has(j.id) ? "✓" : "" }));
    if (j.status === "completed" && s) {
      if (s.type === "video") { const v = h("video", { src: s.url, muted: true, loop: true, playsinline: true, preload: "metadata" }); v.muted = true; mb.onmouseenter = () => v.play().catch(() => {}); mb.onmouseleave = () => v.pause(); mb.append(v); }
      else mb.append(h("img", { src: s.url, alt: "", loading: "lazy" }));
    } else mb.append(h("div", { class: "ph" }, j.status === "failed" ? h("b", { text: "Failed", style: "color:var(--bad)" }) : "Generating…"));
    { const bd = h("span", { class: "badge", text: (j.kind === "video" ? "▶ " : "") + jName(j) + (srcs(j).length > 1 ? " · " + srcs(j).length : "") }); if (jobProv(j) !== "reapi") bd.prepend(pdot(jobProv(j))); mb.append(bd); }
    if (L.mode !== "row") mb.append(h("div", { class: "tcap" }, h("span", { text: j.prompt || "No prompt" })));
    t.append(mb);
    const heart = h("button", { class: "theart" + (j.favorite ? " on" : ""), title: j.favorite ? "Unlike" : "Like", html: I.heart, onclick: (e) => { e.stopPropagation(); toggleFav(j); } });
    t.append(heart, h("button", { class: "thide" + (j.hidden ? " on" : ""), title: j.hidden ? "Unhide" : "Hide (stealth)", html: j.hidden ? I.eye : I.eyeoff, onclick: (e) => { e.stopPropagation(); toggleHidden(j); } }));
    if (showFields) {
      const F = L.mode === "row" ? { model: true, prompt: true, cost: true, date: true } : L.fields;
      const meta = h("div", { class: "tmeta" });
      if (F.prompt) meta.append(h("p", { class: "tp", text: j.prompt || "No prompt" }));
      const chips = h("div", { class: "tchips" });
      if (F.model) chips.append(h("span", { text: jName(j) }));
      if (L.mode === "row") chips.append(h("span", { text: j.kind === "video" ? "Video" : "Image" }), h("span", { class: "st-" + j.status, text: { completed: "Finished", failed: "Failed", processing: "Rendering", downloading: "Saving" }[j.status] || j.status }));
      const c = jobCost(j); if (F.cost && c != null) chips.append(h("span", { text: (j.cost != null ? "" : "≈") + money(c) }));
      if (F.date) chips.append(h("span", { text: ago(j.created) }));
      if (chips.childNodes.length) meta.append(chips);
      if (L.mode === "row" && j.status === "completed") { const acts = h("div", { class: "tacts" }); const d = downloadBtn(j, 0, "Download"); if (d) acts.append(d); acts.append(iconBtn("remix", "Remix", () => remix(j))); meta.append(acts); }
      t.append(meta);
    }
    grid.append(t);
  }
  libOrder = list.map((j) => j.id); updateBulk();
  const empty = !list.length; $("#libEmpty").hidden = !empty;
  if (empty) {
    const nothingLiked = isLiked && !jobs.some((j) => inProject(j) && j.favorite);
    if (isHid) { $("#libEmptyT").textContent = "Nothing hidden"; $("#libEmptyP").textContent = "Tap the eye on any generation to hide it here."; return; }
    $("#libEmptyT").textContent = nothingLiked ? "No liked generations yet" : "Nothing here";
    $("#libEmptyP").textContent = nothingLiked ? "Hover over anything you've made and tap ♥ to save it here." : "Try another filter or search.";
  }
}
// ---- bulk selection: pick many generations, then save copies / move / like / hide / delete them together
let selecting = false, lastPick = null, libOrder = [];
const sel = new Set();
function setSelecting(on) { selecting = on; if (!on) { sel.clear(); lastPick = null; } $("#btnSelect").classList.toggle("on", on); renderLibrary(true); }
function pickTile(id, e) {
  if (e && e.shiftKey && lastPick && libOrder.includes(lastPick)) { // shift-click selects a range
    const a = libOrder.indexOf(lastPick), b = libOrder.indexOf(id);
    for (const x of libOrder.slice(Math.min(a, b), Math.max(a, b) + 1)) sel.add(x);
  } else if (sel.has(id)) sel.delete(id); else sel.add(id);
  lastPick = id; renderLibrary(true);
}
function updateBulk() {
  const bar = $("#bulkBar"); bar.hidden = !selecting;
  if (!selecting) return;
  for (const id of [...sel]) if (!libOrder.includes(id)) sel.delete(id); // drop items filtered out of view
  const n = sel.size; $("#bulkCount").textContent = n + " selected";
  const isHid = S.view === "hidden";
  $("#bbHide").textContent = isHid ? "Unhide" : "Hide";
  $("#bbAll").textContent = n && n === libOrder.length ? "Clear" : "Select all";
  for (const b of ["bbExport", "bbMove", "bbLike", "bbUnlike", "bbHide", "bbDelete"]) $("#" + b).disabled = !n;
  if (!n) { $("#bbDelete").textContent = "Delete"; delete $("#bbDelete").dataset.arm; }
}
async function bulk(action, extra = {}) {
  const ids = [...sel]; if (!ids.length) return;
  try {
    const r = await api("POST", "/api/jobs/bulk", { ids, action, ...extra });
    if (r.cancelled) return;
    await refresh(); renderAll(); renderLibrary(true);
    const word = { like: "Liked", unlike: "Unliked", move: "Moved", hide: "Hidden", unhide: "Unhidden", delete: "Deleted", export: "Saved" }[action];
    toast(word + " " + r.done + (action === "export" ? " file" + (r.done === 1 ? "" : "s") + (r.dir ? " to " + r.dir : "") : " item" + (r.done === 1 ? "" : "s")) + (r.errors && r.errors.length ? " (" + r.errors.length + " couldn't be saved)" : ""), r.errors && r.errors.length ? "bad" : "ok");
    if (["delete", "hide", "unhide", "move"].includes(action)) sel.clear();
    renderLibrary(true);
  } catch (e) { toast(e.message, "bad"); }
}
$("#btnSelect").addEventListener("click", () => setSelecting(!selecting));
$("#bbClose").addEventListener("click", () => setSelecting(false));
$("#bbAll").addEventListener("click", () => { if (sel.size === libOrder.length) sel.clear(); else libOrder.forEach((id) => sel.add(id)); renderLibrary(true); });
$("#bbExport").addEventListener("click", () => bulk("export"));
$("#bbLike").addEventListener("click", () => bulk("like"));
$("#bbUnlike").addEventListener("click", () => bulk("unlike"));
$("#bbHide").addEventListener("click", () => {
  if (S.view === "hidden") return bulk("unhide");
  if (!stealth.pin_set) return pinDialog("setup", () => bulk("hide"));
  bulk("hide");
});
$("#bbDelete").addEventListener("click", (e) => { // two clicks, so nothing is deleted by accident
  const b = e.currentTarget;
  if (!b.dataset.arm) { b.dataset.arm = "1"; b.textContent = "Delete " + sel.size + "? Click again"; setTimeout(() => { if (b.dataset.arm) { delete b.dataset.arm; b.textContent = "Delete"; } }, 4000); return; }
  delete b.dataset.arm; b.textContent = "Delete"; bulk("delete");
});
$("#bbMove").addEventListener("click", (e) => {
  if (popAnchor === e.currentTarget) return closePop(); closePop();
  pop.className = "popover fpop movepop"; pop.textContent = "";
  pop.append(h("div", { class: "fp-ttl", text: "Move " + sel.size + " to" }));
  const opts = [{ id: null, name: "No project", color: "" }, ...projects.filter((p) => !p.locked || projKeys[p.id])];
  for (const p of opts) pop.append(h("button", { class: "mv-row", onclick: () => { closePop(); bulk("move", { project: p.id }); } },
    h("span", { class: "pdot" + (p.id ? "" : " none"), style: p.color ? "background:" + p.color : "" }), h("span", { text: p.name })));
  pop.hidden = false; const r = e.currentTarget.getBoundingClientRect();
  pop.style.left = Math.min(r.left, innerWidth - pop.offsetWidth - 8) + "px"; pop.style.top = (r.top - pop.offsetHeight - 8) + "px";
  popAnchor = e.currentTarget; e.currentTarget.classList.add("open");
});
document.addEventListener("keydown", (e) => {
  if (!selecting || !["library", "liked", "hidden"].includes(S.view) || /input|textarea/i.test((e.target || {}).tagName || "")) return;
  if (e.key === "Escape") setSelecting(false);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") { e.preventDefault(); libOrder.forEach((id) => sel.add(id)); renderLibrary(true); }
});
$("#likedToggle").addEventListener("click", () => { S.lf.liked = !S.lf.liked; save(); renderLibrary(true); });
// ---- Filters panel
function chipRow(opts, value, onPick) {
  const row = h("div", { class: "fp-chips" });
  for (const o of opts) row.append(h("button", { class: "fp-chip" + (o.v === value ? " on" : ""), html: (o.i ? I[o.i] : "") , onclick: (e) => { e.stopPropagation(); onPick(o.v); } }, o.l));
  return row;
}
function filtersPanel(anchor) {
  pop.className = "popover fpop"; pop.textContent = "";
  const f = S.lf, redraw = () => { save(); renderLibrary(true); filtersPanel(anchor); };
  pop.append(h("div", { class: "fp-lbl", text: "TYPE" }), chipRow([{ v: "all", l: "All", i: "layers" }, { v: "image", l: "Image", i: "img" }, { v: "video", l: "Video", i: "vid" }], f.type, (v) => { f.type = v; redraw(); }));
  pop.append(h("div", { class: "fp-lbl", text: "STATUS" }), chipRow([{ v: "all", l: "All" }, { v: "done", l: "Finished" }, { v: "active", l: "Rendering" }, { v: "failed", l: "Failed" }], f.status, (v) => { f.status = v; redraw(); }));
  const models = [...new Set(jobs.filter(inProject).filter((j) => f.type === "all" || j.kind === f.type).map((j) => j.model_name))].sort();
  const provs = [...new Set(jobs.filter(inProject).map(jobProv))];
  if (provs.length > 1 || f.provider) pop.append(h("div", { class: "fp-lbl", text: "PROVIDER" }), chipRow([{ v: "", l: "All" }, ...Object.keys(PROV).filter((p) => provs.includes(p) || f.provider === p).map((p) => ({ v: p, l: PROV[p].name }))], f.provider || "", (v) => { f.provider = v; redraw(); }));
  if (models.length) pop.append(h("div", { class: "fp-lbl", text: "MODEL" }), chipRow([{ v: "", l: "All models" }, ...models.map((m) => ({ v: m, l: m }))], f.model, (v) => { f.model = v; redraw(); }));
  if (filterCount()) pop.append(h("button", { class: "fp-reset", text: "Clear filters", onclick: (e) => { e.stopPropagation(); Object.assign(f, { type: "all", status: "all", model: "", provider: "" }); redraw(); } }));
  placePopBelow(anchor);
}
$("#filtersBtn").addEventListener("click", (e) => { if (popAnchor === e.currentTarget) return closePop(); closePop(); filtersPanel(e.currentTarget); });
// ---- Layout panel (shared by the feed and the library)
const LAYOUT_ICONS = {
  row: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  original: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="10" rx="1.5"/><rect x="13" y="4" width="7" height="6" rx="1.5"/><rect x="4" y="16" width="7" height="4" rx="1.5"/><rect x="13" y="12" width="7" height="8" rx="1.5"/></svg>',
  square: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
};
function layoutPanel(anchor, where) {
  pop.className = "popover fpop lpop"; pop.textContent = "";
  const L = S.layout, redraw = () => { save(); applyFeedLayout(); renderLibrary(true); layoutPanel(anchor, where); };
  pop.append(h("div", { class: "fp-ttl", text: "Creations layout" }));
  const seg = h("div", { class: "lp-modes" });
  for (const [k, l] of [["row", "Row"], ["original", "Original"], ["square", "Square"]])
    seg.append(h("button", { class: "lp-mode" + (L.mode === k ? " on" : ""), html: LAYOUT_ICONS[k], onclick: (e) => { e.stopPropagation(); L.mode = k; redraw(); } }, h("span", { text: l })));
  pop.append(seg);
  const bar = h("div", { class: "lp-bar" }); for (let i = 0; i < SIZES.length; i++) bar.append(h("i", { class: i <= L.size ? "on" : "", onclick: (e) => { e.stopPropagation(); L.size = i; redraw(); } }));
  pop.append(h("div", { class: "lp-row" }, h("span", { text: "Size" }),
    h("div", { class: "lp-size" }, h("button", { text: "−", onclick: (e) => { e.stopPropagation(); L.size = Math.max(0, L.size - 1); redraw(); } }), bar, h("button", { text: "+", onclick: (e) => { e.stopPropagation(); L.size = Math.min(SIZES.length - 1, L.size + 1); redraw(); } }))));
  if (where === "lib" && L.mode !== "row") {
    const fr = h("div", { class: "fp-chips" });
    for (const [k, l] of [["prompt", "Prompt"], ["model", "Model"], ["cost", "Cost"], ["date", "Date"]])
      fr.append(h("button", { class: "fp-chip" + (L.fields[k] ? " on" : ""), text: l, onclick: (e) => { e.stopPropagation(); L.fields[k] = !L.fields[k]; redraw(); } }));
    pop.append(h("div", { class: "lp-row lp-top" }, h("span", { text: "Fields" }), fr));
  }
  placePopBelow(anchor);
}
function placePopBelow(anchor) {
  pop.hidden = false;
  const r = anchor.getBoundingClientRect(), pw = pop.offsetWidth;
  pop.style.left = Math.min(Math.max(8, r.right - pw), innerWidth - pw - 8) + "px"; pop.style.top = (r.bottom + 8) + "px";
  popAnchor = anchor; anchor.classList.add("open");
}
$("#layoutBtn").addEventListener("click", (e) => { if (popAnchor === e.currentTarget) return closePop(); closePop(); layoutPanel(e.currentTarget, "lib"); });
$("#feedLayoutBtn").addEventListener("click", (e) => { if (popAnchor === e.currentTarget) return closePop(); closePop(); layoutPanel(e.currentTarget, "feed"); });
function applyFeedLayout() {
  const f = $("#feed"); f.classList.remove("lay-row", "lay-original", "lay-square"); f.classList.add("lay-" + S.layout.mode);
  f.style.setProperty("--sz", SIZES[S.layout.size] + "px");
}
const openLib = () => api("POST", "/api/open-library").then((r) => { if (!r.ok) toast("Your library folder: " + settings.library_dir); }).catch((e) => toast(e.message, "bad"));
$("#btnOpenLib").addEventListener("click", openLib); $("#btnOpenLib2").addEventListener("click", openLib);

// ================================================================ models (page + picker)
function modelCard(m, onPick, cur) {
  const card = h("button", { class: "mcard" + (cur ? " cur" : ""), onclick: () => onPick(m) });
  const av = h("span", { class: "mav", text: initials(m.vendor), style: "background:" + vendorColor(m.vendor) });
  card.append(h("div", { class: "mh" }, av, h("div", {}, h("b", { text: mName(m) }), h("small", { text: (mName(m) !== m.name ? m.name + " · " : "") + m.vendor + (m.variants.length > 1 ? " · " + m.variants.length + " tiers" : "") }))));
  card.append(h("div", { class: "mprov" }, ...provsOf(m).map((p) => h("span", {}, pdot(p), PROV[p].name))));
  if (!provsOf(m).some(hasKey)) { card.classList.add("locked"); card.title = "Add your " + PROV[provOf(m)].name + " key in Settings → Other providers to use this"; }
  if (m.basic) card.append(h("span", { class: "mbadge basic", text: "Basic", title: "Little public documentation; generic controls" }));
  else if (m.badge) card.append(h("span", { class: "mbadge", text: m.badge }));
  card.append(h("p", { text: m.desc }));
  const foot = h("div", { class: "mf" }, ...m.modes.map((md) => h("span", { class: "mtag", text: MODE_TAG[md.key] || md.label })));
  let price = (S.modelSort || "rec") !== "rec" ? sortedLabel(m) : fromLabel(m);
  if (!price) { const c = ctxFor(m, defMem(m), emptyMedia(), "x"); const e = estimate(m, c); if (e != null) price = "≈" + money(e) + (m.kind === "video" ? " default clip" : "/image"); }
  if (!provsOf(m).some(hasKey)) foot.append(h("span", { class: "mlock", text: "Add " + PROV[provOf(m)].name + " key" }));
  else if (price) foot.append(h("span", { class: "mprice", text: price }));
  card.append(foot);
  return card;
}
function catList(navEl, kindFilter, current, onSel) {
  navEl.textContent = "";
  for (const kind of ["video", "image"]) {
    if (kindFilter && kindFilter !== kind) continue;
    navEl.append(h("h4", { text: kind === "video" ? "Video" : "Image" }));
    for (const c of CATS.filter((c) => c.kind === kind)) {
      const n = MODELS.filter((m) => m.kind === kind && (c.id.startsWith("all") || m.cats.includes(c.id))).length;
      if (!n) continue;
      navEl.append(h("button", { class: c.id === current ? "active" : "", onclick: () => onSel(c.id) }, h("span", { text: c.label }), h("small", { text: n })));
    }
  }
  navEl.append(h("h4", { text: "Saved" }), h("button", { class: current === "fav" ? "active" : "", onclick: () => onSel("fav") }, h("span", { text: "Favourite models" }), h("small", { text: S.favModels.length })));
}
function provList(navEl, kindFilter, onChange) {
  const box = h("div", { class: "provnav" }); box.append(h("h4", { text: "Provider" }));
  const pool = MODELS.filter((m) => !kindFilter || m.kind === kindFilter);
  for (const p of ["all", ...Object.keys(PROV)]) {
    const n = p === "all" ? pool.filter((m) => provsOf(m).some(provOn)).length : pool.filter((m) => provsOf(m).includes(p)).length;
    if ((!n || !provOn(p)) && p !== "all") continue;
    box.append(h("button", { class: (S.provFilter || "all") === p ? "active" : "", onclick: () => { S.provFilter = p; save(); onChange(); } },
      h("span", {}, p === "all" ? "" : pdot(p), p === "all" ? "All providers" : PROV[p].name), h("small", { text: n })));
  }
  box.append(h("label", { class: "onlykeys" }, h("input", { type: "checkbox", checked: !!S.onlyKeys, onchange: (e) => { S.onlyKeys = e.target.checked; save(); onChange(); } }), h("span", { text: "Only models I have keys for" })));
  navEl.prepend(box);
}
function filterModels(cat, q) {
  q = (q || "").trim().toLowerCase();
  return MODELS.filter((m) => {
    if (S.provFilter && S.provFilter !== "all" && !provsOf(m).includes(S.provFilter)) return false;
    if (!provsOf(m).some(provOn)) return false;
    if (S.onlyKeys && !provsOf(m).some((p) => hasKey(p) && provOn(p))) return false;
    if (cat === "fav") { if (!S.favModels.includes(m.id)) return false; }
    else { const c = CATS.find((x) => x.id === cat); if (c && m.kind !== c.kind) return false; if (c && !c.id.startsWith("all") && !m.cats.includes(c.id)) return false; }
    if (q && !(m.name + " " + mName(m) + " " + m.vendor + " " + m.desc + " " + m.variants.map((v) => v.id + " " + v.label).join(" ")).toLowerCase().includes(q)) return false;
    return true;
  });
}
// ---- price sorting: compare every model on the same footing (cheapest 5-second clip, or cheapest single image)
const sortCache = {};
function sortPrice(m) {
  if (m.id in sortCache) return sortCache[m.id];
  let best = Infinity;
  const res = m.params.find((p) => p.chip === "res"), dur = m.params.find((p) => p.chip === "dur"), cnt = m.params.find((p) => p.chip === "count");
  for (const v of m.variants) {
    const md = m.modes.find((y) => !y.onlyVariants || y.onlyVariants.includes(v.id)) || m.modes[0];
    for (const r of res ? res.options.map((o) => o.v) : [null]) {
      const x = defMem(m); x.variant = v.id; x.mode = md.key;
      if (r != null) x.p[res.key] = r;
      if (dur && m.kind === "video") x.p[dur.key] = dur.options ? dur.options.map((o) => o.v).filter((n) => n > 0).sort((a, b) => Math.abs(a - 5) - Math.abs(b - 5))[0] : Math.min(Math.max(5, dur.min), dur.max);
      if (cnt) x.p[cnt.key] = 1;
      const c = ctxFor(m, x, emptyMedia(), "x"); if (md.video) c.sourceVideoSecs = 5;
      let e = estimate(m, c);
      if (e != null && e > 0) {
        const secs = m.kind === "video" && dur ? Number(x.p[dur.key]) || 5 : 5;
        if (m.kind === "video") e = e / secs * 5; // normalise to a 5-second clip
        best = Math.min(best, e);
      }
    }
  }
  if (m.fromPrice && m.fromPrice.u === "s") best = Math.min(best, m.fromPrice.v * 5);
  if (m.fromPrice && m.kind === "image" && ["image", "gen"].includes(m.fromPrice.u)) best = Math.min(best, m.fromPrice.v);
  return (sortCache[m.id] = isFinite(best) ? best : null);
}
function sortModels(list) {
  const mode = S.modelSort || "rec"; if (mode === "rec") return list;
  const dir = mode === "asc" ? 1 : -1;
  return list.map((m, i) => ({ m, i, p: sortPrice(m) })).sort((a, b) => (a.p == null) - (b.p == null) || (a.p == null ? a.i - b.i : (a.p - b.p) * dir || a.i - b.i)).map((o) => o.m);
}
function sortedLabel(m) { const p = sortPrice(m); return p == null ? "price not listed" : "from ≈" + money(p) + (m.kind === "video" ? " / 5s" : " / image"); }
function syncSortSelects() { $$(".msort").forEach((el) => { el.value = S.modelSort || "rec"; }); }
$$(".msort").forEach((el) => el.addEventListener("change", () => { S.modelSort = el.value; save(); syncSortSelects(); if (!$("#pickerModal").hidden) drawPicker(); if (S.view === "models") renderModelsPage(); }));

function selectModel(m) { S.model[m.kind] = m.id; mem(m); closeModal(); go(m.kind); toast(mName(m) + " selected"); }
let pageCat = "all-video";
function renderModelsPage() {
  catList($("#catNav"), null, pageCat, (c) => { pageCat = c; renderModelsPage(); }); provList($("#catNav"), null, renderModelsPage);
  const c = CATS.find((x) => x.id === pageCat);
  $("#catTitle").textContent = pageCat === "fav" ? "Favourite models" : c ? c.label : "Models";
  const list = sortModels(filterModels(pageCat, $("#modelSearch").value)); syncSortSelects();
  $("#catSub").textContent = list.length + " model" + (list.length === 1 ? "" : "s") + (S.provFilter && S.provFilter !== "all" ? " on " + PROV[S.provFilter].name : "");
  const g = $("#modelGrid"); g.textContent = "";
  for (const m of list) {
    const card = modelCard(m, selectModel, S.model[m.kind] === m.id);
    const star = h("span", { class: "mtag", text: S.favModels.includes(m.id) ? "★ Saved" : "☆ Save", style: "cursor:pointer", onclick: (e) => { e.stopPropagation(); toggleFavModel(m.id); renderModelsPage(); } });
    card.querySelector(".mf").prepend(star);
    g.append(card);
  }
}
function toggleFavModel(id) { S.favModels = S.favModels.includes(id) ? S.favModels.filter((x) => x !== id) : [...S.favModels, id]; save(); }
$("#modelSearch").addEventListener("input", renderModelsPage);
let pickCat = null;
function openPicker() {
  pickCat = pickCat && CATS.find((c) => c.id === pickCat && c.kind === S.kind) ? pickCat : "all-" + S.kind;
  $("#pickerSearch").value = ""; drawPicker(); $("#pickerModal").hidden = false; setTimeout(() => $("#pickerSearch").focus(), 30);
}
function drawPicker() {
  catList($("#pickerCats"), S.kind, pickCat, (c) => { pickCat = c; drawPicker(); }); provList($("#pickerCats"), S.kind, drawPicker);
  const g = $("#pickerGrid"); g.textContent = "";
  const list = sortModels(filterModels(pickCat, $("#pickerSearch").value).filter((m) => m.kind === S.kind)); syncSortSelects();
  for (const m of list) g.append(modelCard(m, selectModel, S.model[S.kind] === m.id));
  if (!list.length) g.append(h("p", { class: "hint", text: "No models match." }));
}
$("#pickerSearch").addEventListener("input", drawPicker);

// ================================================================ settings
async function loadSettings() {
  try { settings = await api("GET", "/api/settings"); } catch (e) { toast(e.message, "bad"); }
  for (const k of Object.keys(sortCache)) delete sortCache[k]; // cheapest provider depends on which keys are set
  $("#keyDot").classList.toggle("ok", !!settings.has_key); $("#noKey").hidden = !!settings.has_key;
}
function renderSettings() {
  renderProvidersCard();
  const ks = $("#keyStatus"); ks.className = "status" + (settings.has_key ? " ok" : ""); ks.textContent = settings.has_key ? "Key saved (" + settings.key_hint + ")" : "No key saved yet.";
  for (const p of Object.keys(PROV_NAME)) {
    const st = (settings.providers || {})[p] || {}, el = $("#pk-" + p + " .status");
    if (el && !/Testing|works|refused|empty/.test(el.textContent)) { const ps = provStatus[p] || {}; el.className = "status" + (st.has ? (provIsLow(p) ? " warn" : " ok") : ""); el.textContent = st.has ? "Key saved (" + st.hint + ")" + (ps.balance ? " · balance ≈" + money(ps.balance.usd) : "") + (ps.low_at ? " · balance ran out: top up at " + PROV_TOPUP[p] : "") : "Not set."; }
  }
  $("#sbStatus").className = "status" + (settings.has_sb ? " ok" : ""); $("#sbStatus").textContent = settings.has_sb ? "Connected: all uploads go to your Supabase storage first (" + settings.sb_url.replace(/^https?:\/\//, "") + "). Press Test uploads to check." : "Not connected.";
  if (settings.sb_url && document.activeElement !== $("#sbUrl")) $("#sbUrl").value = settings.sb_url;
  $("#imgbbStatus").className = "status" + (settings.has_imgbb ? " ok" : ""); $("#imgbbStatus").textContent = settings.has_imgbb ? "ImgBB key saved: images go to ImgBB." : "Not set: all uploads use the free temporary hosts.";
  $$("#expirySeg button").forEach((b) => b.classList.toggle("active", b.dataset.v === settings.upload_expiry));
  $("#libPath").textContent = settings.library_dir || ""; $("#baseUrl").value = settings.base_url || ""; $("#ver").textContent = settings.version ? "v" + settings.version : "";
  $("#btnChooseLib").hidden = !settings.can_open; $("#btnOpenLib2").hidden = !settings.can_open;
  renderProjectPins();
  $("#btnPinSet").textContent = stealth.pin_set ? "Change PIN" : "Set up PIN"; $("#idleIn").value = stealth.idle; $("#btnStealthReset").hidden = !stealth.pin_set; $("#budgetIn").value = S.budget || ""; $("#lowBalIn").value = lowLimit(); $("#wsRatioIn").value = S.wsRatio || 1.98;
}
$("#btnShowKey").addEventListener("click", () => { const i = $("#apiKey"); i.type = i.type === "password" ? "text" : "password"; $("#btnShowKey").textContent = i.type === "password" ? "Show" : "Hide"; });
$("#btnSaveKey").addEventListener("click", async () => {
  const k = $("#apiKey").value.trim(); if (!k) return toast("Paste your key first.", "bad"); if (/\s/.test(k)) return toast("The key shouldn't contain spaces.", "bad");
  try { await api("POST", "/api/settings", { api_key: k }); $("#apiKey").value = ""; await loadSettings(); renderSettings(); testKey(); loadBalance(); } catch (e) { toast(e.message, "bad"); }
});
async function testKey() {
  const ks = $("#keyStatus"); if (!settings.has_key) { ks.className = "status bad"; ks.textContent = "Save a key first."; return; }
  ks.className = "status"; ks.textContent = "Testing…";
  try { const r = await api("POST", "/api/test-key"); ks.className = "status " + (r.ok ? "ok" : "bad"); ks.textContent = r.ok ? "Connected to reAPI. Key accepted (" + settings.key_hint + ")." : r.error; }
  catch (e) { ks.className = "status bad"; ks.textContent = e.message; }
}
$("#btnTestKey").addEventListener("click", testKey);
$$("#expirySeg button").forEach((b) => b.addEventListener("click", async () => { try { await api("POST", "/api/settings", { upload_expiry: b.dataset.v }); await loadSettings(); renderSettings(); } catch (e) { toast(e.message, "bad"); } }));
function renderProvidersCard() {
  const box = $("#provList"); if (!box) return; box.textContent = "";
  const SW = ["#878787", "#7F77DD", "#D85A30", "#1D9E75", "#378ADD", "#D4537E", "#BA7517", "#639922", "#E24B4A", "#d8ff3c"];
  for (const p of Object.keys(PROV_DEF)) {
    const c = S.provCustom[p] = S.provCustom[p] || {};
    const upd = () => { applyProvCustom(); save(); for (const k of Object.keys(sortCache)) delete sortCache[k]; renderProvidersCard(); renderAll(); renderProvWarn(); };
    const name = h("input", { type: "text", value: c.name || "", placeholder: PROV_DEF[p].name, maxlength: 24, spellcheck: "false" });
    name.addEventListener("change", () => { c.name = name.value.trim(); upd(); });
    const col = h("input", { type: "color", value: PROV[p].color, title: "Any colour" });
    col.addEventListener("change", () => { c.color = col.value; upd(); });
    const sw = h("div", { class: "swatches" }, ...SW.map((v) => h("button", { class: "sw" + (PROV[p].color.toLowerCase() === v.toLowerCase() ? " on" : ""), style: "background:" + v, title: v, onclick: () => { c.color = v; upd(); } })));
    const on = h("button", { class: "tgl" + (provOn(p) ? " on" : ""), title: provOn(p) ? "On: its models are shown and can be used" : "Off: its models are hidden and never used", onclick: () => {
      if (provOn(p) && p === "reapi" && !confirmOff) { confirmOff = true; toast("reAPI runs most models. Click again to turn it off.", "bad"); setTimeout(() => (confirmOff = false), 4000); return; }
      c.off = provOn(p); upd(); } }, h("i"));
    const reset = h("button", { class: "btn ghost sm", text: "Reset", onclick: () => { delete S.provCustom[p]; upd(); } });
    const keyNote = p === "reapi" ? (settings.has_key ? "key saved" : "no key") : hasKey(p) ? "key saved" : "no key yet";
    box.append(h("div", { class: "provrow" + (provOn(p) ? "" : " off") }, h("span", { class: "pdot big", style: "background:" + PROV[p].color }), name, sw, col, h("small", { text: PROV_DEF[p].name + " · " + keyNote }), on, reset));
  }
}
let confirmOff = false;
async function testProv(p) {
  const el = $("#pk-" + p + " .status"); if (!((settings.providers || {})[p] || {}).has) { el.className = "status bad"; el.textContent = "Save a key first."; return; }
  el.className = "status"; el.textContent = "Testing…";
  try {
    const r = await api("POST", "/api/provider-test", { provider: p });
    el.className = "status " + (r.ok ? (r.low ? "warn" : "ok") : "bad");
    el.textContent = r.ok ? (r.warning || "Key works.") + (r.balance ? " Balance ≈" + money(r.balance.usd) + "." : "") : r.error;
    loadProvStatus();
  } catch (e) { el.className = "status bad"; el.textContent = e.message; }
}
document.querySelectorAll(".pkey").forEach((row) => {
  const p = row.id.slice(3), inp = row.querySelector("input");
  row.querySelector("[data-a=save]").addEventListener("click", async () => {
    const v = inp.value.trim(); if (!v) return toast("Paste the key first", "bad");
    try { await api("POST", "/api/settings", { provider_keys: { [p]: v } }); inp.value = ""; await loadSettings(); renderSettings(); testProv(p); } catch (e) { toast(e.message, "bad"); }
  });
  const testBtn = h("button", { class: "btn ghost", text: "Test", onclick: () => testProv(p) }); row.querySelector("[data-a=save]").after(testBtn);
  row.querySelector("[data-a=clear]").addEventListener("click", async () => {
    try { await api("POST", "/api/settings", { provider_keys: { [p]: "" } }); await loadSettings(); renderSettings(); } catch (e) { toast(e.message, "bad"); }
  });
});
$("#btnBackupExport").addEventListener("click", async () => {
  const keys = $("#bkKeys").checked;
  const ui = JSON.parse(JSON.stringify({ mm: S.mm, favModels: S.favModels, budget: S.budget, lowBal: S.lowBal, wsRatio: S.wsRatio, layout: S.layout, batch: S.batch, model: S.model, provCustom: S.provCustom, modelNames: S.modelNames, modelSort: S.modelSort, provFilter: S.provFilter, onlyKeys: S.onlyKeys }));
  try { const r = await api("POST", "/api/backup/export", { include_keys: keys, ui }); $("#bkStatus").className = "status ok"; $("#bkStatus").textContent = "Saved: " + r.path + (keys ? " (contains your API keys: keep it private)" : ""); }
  catch (e) { $("#bkStatus").className = "status bad"; $("#bkStatus").textContent = e.message; }
});
$("#btnBackupImport").addEventListener("click", () => $("#bkFile").click());
$("#bkFile").addEventListener("change", async () => {
  const f = $("#bkFile").files[0]; $("#bkFile").value = ""; if (!f) return;
  let data; try { data = JSON.parse(await f.text()); } catch { return toast("That file isn't a 100AI Hub backup.", "bad"); }
  try {
    const r = await api("POST", "/api/backup/import", data);
    if (r.ui && typeof r.ui === "object") { for (const [k, v] of Object.entries(r.ui)) if (v !== undefined && v !== null) S[k] = v; save(); }
    $("#bkStatus").className = "status ok"; $("#bkStatus").textContent = "Restored: " + r.summary + ". Reloading…";
    setTimeout(() => location.reload(), 1200);
  } catch (e) { $("#bkStatus").className = "status bad"; $("#bkStatus").textContent = e.message; }
});
$("#btnSaveSb").addEventListener("click", async () => {
  const url = $("#sbUrl").value.trim(), key = $("#sbKey").value.trim();
  if (!url) return toast("Paste the Project URL first", "bad");
  if (!key && !settings.has_sb) return toast("Paste the publishable or anon key too", "bad");
  try { await api("POST", "/api/settings", key ? { sb_url: url, sb_key: key } : { sb_url: url }); $("#sbKey").value = ""; await loadSettings(); renderSettings(); toast("Saved. Testing…", "ok"); $("#btnTestUploads").click(); } catch (e) { toast(e.message, "bad"); }
});
$("#btnClearSb").addEventListener("click", async () => { try { await api("POST", "/api/settings", { sb_url: "", sb_key: "" }); $("#sbUrl").value = ""; $("#sbKey").value = ""; await loadSettings(); renderSettings(); } catch (e) { toast(e.message, "bad"); } });
$("#btnCopySql").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("#sbSql").textContent); toast("Copied", "ok"); } catch { toast("Select the text and copy it", "bad"); } });
$("#btnSaveImgbb").addEventListener("click", async () => { try { await api("POST", "/api/settings", { imgbb_key: $("#imgbbKey").value.trim() }); $("#imgbbKey").value = ""; await loadSettings(); renderSettings(); toast("Saved", "ok"); } catch (e) { toast(e.message, "bad"); } });
$("#btnClearImgbb").addEventListener("click", async () => { try { await api("POST", "/api/settings", { imgbb_key: "" }); await loadSettings(); renderSettings(); } catch (e) { toast(e.message, "bad"); } });
$("#btnSaveBase").addEventListener("click", async () => { try { await api("POST", "/api/settings", { base_url: $("#baseUrl").value.trim() }); await loadSettings(); renderSettings(); toast("Saved", "ok"); } catch (e) { toast(e.message, "bad"); } });
$("#btnChooseLib").addEventListener("click", async () => { try { await api("POST", "/api/choose-library"); await loadSettings(); renderSettings(); } catch (e) { toast(e.message, "bad"); } });
$("#btnTestUploads").addEventListener("click", async () => {
  const b = $("#btnTestUploads"), out = $("#uploadTest"); b.disabled = true; out.textContent = "Testing each upload service (up to a minute)…";
  try {
    const res = await api("POST", "/api/test-uploads"); out.textContent = "";
    for (const r of res) out.append(h("div", { class: r.ok ? "ok" : r.partial ? "warn" : "bad", text: (r.ok ? "✓ " : r.partial ? "! " : "✗ ") + r.host + (r.ok ? " works (" + (r.ms / 1000).toFixed(1) + "s)" : ": " + r.error) }));
    const okImg = res.some((r) => r.ok), imgbbOk = res.some((r) => r.ok && r.host === "ImgBB"), okVid = res.some((r) => r.ok && r.host !== "ImgBB");
    out.append(h("div", { text: okVid ? "The first fully working service is used automatically." :
      imgbbOk ? "Pictures will work (ImgBB). No service works fully for videos on this connection: paste a direct link (e.g. Dropbox with dl=1) or try another network." :
      okImg ? "The first fully working service is used automatically." : "No service works fully on this connection. Pictures: fix your ImgBB key. Videos: paste a direct link (e.g. Dropbox with dl=1) or try a phone hotspot." }));
  } catch (e) { out.textContent = e.message; } finally { b.disabled = false; }
});

// ================================================================ home
const DAY = 86400000;
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const catModels = (cat) => MODELS.filter((m) => (m.cats || []).includes(cat));
const HOME_NODES = [
  { id: "video", title: "Make a video", sub: () => MODELS.filter((m) => m.kind === "video").length + " models", grad: "m7", match: (j) => j.kind === "video" && (j.mode === "text" || !j.mode), run: () => go("video") },
  { id: "image", title: "Make an image", sub: () => MODELS.filter((m) => m.kind === "image").length + " models", grad: "m3", match: (j) => j.kind === "image", run: () => go("image") },
  { id: "edit", title: "Edit a video", sub: () => "Edit & extend", grad: "m5", match: (j) => j.mode === "edit" || j.mode === "extend", run: () => launch("edit", ["edit", "extend"]) },
  { id: "upscale", title: "Upscale", sub: () => { const n = catModels("upscale").length; return n + (n === 1 ? " model" : " models"); }, grad: "m6", match: (j) => j.mode === "upscale", run: () => launch("upscale", ["upscale"]) },
  { id: "recent", title: "Recent work", sub: () => { const n = jobs.filter((j) => inProject(j) && j.created >= startOfDay(Date.now())).length; return n ? n + " today" : "Your library"; }, grad: "m9", match: () => true, run: () => go("library") },
  { id: "motion", title: "Copy a motion", sub: () => "Motion control", grad: "m4", match: (j) => j.mode === "motion", run: () => launch("motion", ["motion"]) },
  { id: "animate", title: "Animate a photo", sub: () => "Image → video", grad: "m2", match: (j) => j.kind === "video" && (j.mode === "image" || j.mode === "frames"), run: () => launch("i2v", ["image", "frames"]) },
];
// Open the video tool with a model that can do the job, keeping the current one when it already can.
function launch(cat, modeKeys) {
  const can = (m) => m.kind === "video" && (m.cats || []).includes(cat) && m.modes.some((md) => modeKeys.includes(md.key));
  let m = byId[S.model.video];
  if (!m || !can(m)) m = MODELS.find(can);
  if (!m) return go("video");
  S.model.video = m.id;
  const key = modeKeys.find((k) => m.modes.some((md) => md.key === k));
  pickMode(m, key);
  go("video");
  toast(m.name + " · " + m.modes.find((md) => md.key === key).label);
}
function thumbOf(j) {
  const s = srcs(j)[0]; if (!s) return null;
  if (s.type === "video") { const v = h("video", { src: s.url + "#t=0.5", muted: true, playsinline: true, preload: "metadata" }); v.muted = true; return v; }
  return h("img", { src: s.url, alt: "", loading: "lazy" });
}
let homeSig = "";
function renderHome(force) {
  if (S.view !== "home") return;
  const mine = jobs.filter(inProject);
  const sig2 = [S.project, S.budget, S.wsRatio, bal && bal.usd, jobs.length, jobs.map((j) => j.status + (j.cost || "") + (j.files || []).length).join(","), new Date().getDate()].join("|");
  if (!force && sig2 === homeSig) return; homeSig = sig2;

  // ---- orbit
  const orbit = $("#orbit"); orbit.textContent = "";
  orbit.append(h("div", { class: "oring r1" }), h("div", { class: "oring r2" }), h("div", { class: "oring r3" }));
  const core = h("button", { class: "core", title: "Start creating", onclick: () => go(S.kind || "video") },
    h("img", { src: "/static/logo-new.jpg", alt: "100AI Hub" }), h("span", { text: "Start creating" }));
  orbit.append(core);
  const done = mine.filter((j) => j.status === "completed");
  HOME_NODES.forEach((n, i) => {
    const a = (-90 + i * 360 / HOME_NODES.length) * Math.PI / 180;
    const x = 50 + 41 * Math.cos(a), y = 50 + 41 * Math.sin(a);
    const last = done.find(n.match);
    const tile = h("span", { class: "otile " + n.grad });
    const t = last && thumbOf(last); if (t) tile.append(t);
    orbit.append(h("button", { class: "node", "data-node": n.id, style: `left:${x}%;top:${y}%;--d:${i * 0.06}s`, onclick: n.run },
      tile, h("b", { text: n.title }), h("small", { text: n.sub() })));
  });

  // ---- cockpit numbers
  const now = Date.now(), mStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const dim = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate(), today = new Date().getDate();
  const paid = (list) => list.filter((j) => j.status === "completed");
  const sum = (list) => list.reduce((a, j) => a + (jobCost(j) || 0), 0);
  const monthAll = paid(jobs.filter((j) => j.created >= mStart));           // budget covers every project
  const monthMine = monthAll; // spending is shown across all projects
  const spentAll = sum(monthAll), spentMine = sum(monthMine);
  const pace = today > 0 ? spentAll / today * dim : spentAll;
  const budget = Number(S.budget) || 0;
  const proj = curProject();
  const scope = proj ? proj.name : "No project";

  const ck = $("#cockpit"); ck.textContent = "";
  ck.append(h("div", { class: "ck-head" }, h("h2", { text: "Budget cockpit" }), h("span", { class: "ck-scope", text: "This month · " + new Date().toLocaleDateString(undefined, { month: "long" }) }),
    bal ? h("span", { class: "ck-bal" + (bal.usd < lowLimit() ? " low" : "") }, "reAPI balance ", h("b", { text: money(bal.usd) })) : null));
  const grid = h("div", { class: "ck-grid" }); ck.append(grid);

  // gauge
  const frac = budget ? Math.min(spentAll / budget, 1) : 0, over = budget && spentAll > budget;
  const dial = h("div", { class: "dial" + (over ? " over" : ""), style: `--fill:${(frac * 270).toFixed(1)}deg` },
    h("div", {}, h("b", { text: money(spentAll) }), h("small", { text: budget ? "of " + money(budget) : "spent so far" })));
  const daysLeft = dim - today;
  let paceTxt;
  if (!budget) paceTxt = h("p", { class: "tip" }, "No budget set. ", h("a", { class: "lnk", text: "Set one in Settings", onclick: () => go("settings") }), " to see your pace.");
  else paceTxt = h("p", { class: "tip" }, Math.round(spentAll / budget * 100) + "% used · " + daysLeft + " day" + (daysLeft === 1 ? "" : "s") + " left", h("br"),
    "At this pace you'll finish near ", h("b", { class: pace > budget ? "warn" : "lime", text: money(pace) }), pace > budget ? ", over budget." : ", under budget.");
  grid.append(h("div", { class: "ck gauge" }, h("h4", { text: "MONTHLY BUDGET · ALL PROJECTS" }), dial, paceTxt));

  // week bars (current project)
  const days = []; for (let k = 6; k >= 0; k--) { const d0 = startOfDay(now - k * DAY); days.push({ d0, v: sum(paid(jobs.filter((j) => j.created >= d0 && j.created < d0 + DAY))) }); }
  const max = Math.max(...days.map((d) => d.v), 0.0001);
  const bars = h("div", { class: "bars" });
  days.forEach((d, i) => bars.append(h("div", { title: money(d.v) }, h("i", { class: i === 6 ? "hi" : "", style: `height:${Math.max(d.v / max * 100, d.v ? 4 : 2)}%` }), h("span", { text: new Date(d.d0).toLocaleDateString(undefined, { weekday: "short" }) }))));
  grid.append(h("div", { class: "ck" }, h("h4", { text: "SPEND THIS WEEK · ALL PROJECTS" }), h("div", { class: "big", text: money(days.reduce((a, d) => a + d.v, 0)) }), bars));

  // where it went (current project, this month)
  const by = {}; for (const j of monthMine) by[jName(j)] = (by[jName(j)] || 0) + (jobCost(j) || 0);
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
  const top = rows.slice(0, 4); if (rows.length > 4) top.push(["Other", rows.slice(4).reduce((a, r) => a + r[1], 0)]);
  const wmax = Math.max(...top.map((r) => r[1]), 0.0001);
  const where = h("div", { class: "ck" }, h("h4", { text: "WHERE IT WENT · ALL PROJECTS" }));
  if (!top.length) where.append(h("p", { class: "tip dim", text: "Nothing spent here this month yet." }));
  for (const [name, v] of top) where.append(h("div", { class: "mod" }, h("span", { class: "mn", text: name }), h("span", { class: "mb" }, h("i", { style: `width:${v / wmax * 100}%` })), h("span", { class: "mv", text: money(v) })));
  grid.append(where);

  // by provider: each one has its own balance to top up
  const byP = {}; for (const j of monthAll) byP[jobProv(j)] = (byP[jobProv(j)] || 0) + (jobCost(j) || 0);
  const used = Object.keys(PROV).filter((p) => byP[p] || (p !== "reapi" && hasKey(p)));
  if (used.length > 1 || (used.length === 1 && used[0] !== "reapi")) {
    const pmax = Math.max(...used.map((p) => byP[p] || 0), 0.0001);
    const bp = h("div", { class: "ck" }, h("h4", { text: "BY PROVIDER · THIS MONTH" }));
    for (const p of used) bp.append(h("div", { class: "mod" + (provIsLow(p) ? " low" : "") }, h("span", { class: "mn", title: provStatus[p] && provStatus[p].balance ? "Balance ≈" + money(provStatus[p].balance.usd) : p === "reapi" && bal ? "Balance " + money(bal.usd) : "" }, pdot(p), PROV[p].name + (provIsLow(p) ? " · low" : "")), h("span", { class: "mb" }, h("i", { style: `width:${(byP[p] || 0) / pmax * 100}%;background:${PROV[p].color}` })), h("span", { class: "mv", text: money(byP[p] || 0) })));
    bp.append(h("p", { class: "tip dim", text: "Each provider has its own balance. Other providers' amounts are estimates from their price lists." }));
    grid.append(bp);
  }

  // saved vs WaveSpeed (estimate)
  const ratio = Number(S.wsRatio) || 1.98, saved = spentMine * (ratio - 1);
  grid.append(h("div", { class: "ck" }, h("h4", { text: "SAVED VS WAVESPEED · ESTIMATE" }), h("div", { class: "huge lime", text: money(saved) }),
    h("p", { class: "tip dim", text: spentMine ? "If WaveSpeed costs about " + ratio + "× reAPI, the same " + monthMine.length + " generation" + (monthMine.length === 1 ? "" : "s") + " would have cost about " + money(spentMine * ratio) + "." : "Shows once you've made something this month. Rough guide only." })));

  // smart tip
  grid.append(h("div", { class: "ck" }, h("h4", { text: "SMART TIP" }), smartTip({ monthMine, spentAll, pace, budget })));

  $("#homeScrollHint").hidden = false;
}
function smartTip({ monthMine, spentAll, pace, budget }) {
  const p = (...k) => h("p", { class: "tip" }, ...k);
  if (!settings.has_key) return p("Add your reAPI key in Settings to start creating.");
  if (bal && bal.usd < lowLimit()) return p("Your reAPI balance is down to ", h("b", { class: "warn", text: money(bal.usd) }), ". ", h("a", { class: "lnk", href: TOPUP, target: "_blank", rel: "noopener", text: "Top up on reAPI" }), " before starting big renders.");
  if (budget && spentAll > budget) return p("You're over this month's budget by ", h("b", { class: "warn", text: money(spentAll - budget) }), ". Try drafting at 480p or 720p and only rendering finals in high quality.");
  if (budget && pace > budget) return p("At this pace you'll pass your ", h("b", { text: money(budget) }), " budget. Lower resolutions or shorter clips for drafts keep you under it.");
  const vids = monthMine.filter((j) => j.kind === "video");
  const hi = vids.filter((j) => /1080|2k|4k|1440|2160/i.test(String((j.request || {}).resolution || (j.request || {}).quality || "")));
  const hiCost = hi.reduce((a, j) => a + (jobCost(j) || 0), 0);
  if (hi.length >= 3 && hi.length / vids.length >= 0.5) return p(hi.length + " of your " + vids.length + " videos this month were 1080p or higher (" + money(hiCost) + "). Try a ", h("b", { class: "lime", text: "480p draft" }), " first, since it costs a fraction of the price, then re-render only the keepers.");
  const fails = monthMine.length ? jobs.filter((j) => shown(j) && j.status === "failed" && j.created >= Date.now() - 7 * DAY).length : 0;
  if (fails >= 3) return p(fails + " generations failed this week. Open one and check the error on the card, or use View API request to see what was sent.");
  if (!monthMine.length) return p("Pick something from the orbit above to get started. The right tool opens with a suitable model selected.");
  const by = {}; for (const j of monthMine) by[j.model_name] = (by[j.model_name] || 0) + 1;
  const [fav, n] = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
  return p("Your most-used model this month is ", h("b", { text: fav }), " (" + n + " generation" + (n === 1 ? "" : "s") + "). Star favourites in the Models page to keep them at the top of the picker.");
}
$("#btnSaveBudget").addEventListener("click", () => {
  const v = $("#budgetIn").value.trim(); const n = Number(v);
  if (v && (!isFinite(n) || n < 0)) return toast("Enter a number of dollars, like 60.", "bad");
  S.budget = v ? n : null; save(); homeSig = ""; $("#budgetStatus").className = "status ok"; $("#budgetStatus").textContent = S.budget ? "Budget set to " + money(S.budget) + " a month." : "Budget cleared.";
});
$("#btnSaveRatio").addEventListener("click", () => {
  const n = Number($("#wsRatioIn").value); if (!isFinite(n) || n < 1) return toast("Enter a number of 1 or more, like 1.98.", "bad");
  S.wsRatio = n; save(); homeSig = ""; $("#budgetStatus").className = "status ok"; $("#budgetStatus").textContent = "Saved: WaveSpeed ≈ " + n + "× reAPI.";
});
setInterval(() => { if (S.view === "home") renderHome(); }, 60000);

// ================================================================ reAPI balance + low-balance warning
let bal = null, balWarned = false, balT = null;
const TOPUP = "https://reapi.ai";
// Vivix reports its balance; Krea and Wan API only tell us when it has run out.
let provStatus = {};
const PROV_TOPUP = { krea: "krea.ai/app/api", vivix: "platform.vivix.ai", wanapi: "wanapi.app" };
async function loadProvStatus() {
  try { provStatus = await api("GET", "/api/provider-status"); } catch { provStatus = {}; }
  renderProvWarn(); if (S.view === "home") renderHome(true); if (S.view === "settings") renderSettings();
}
function provIsLow(p) { const st = provStatus[p]; if (!st) return false; return !!st.low_at || (st.balance && st.balance.usd < lowLimit()); }
function renderProvWarn() {
  const box = $("#provWarn"); if (!box) return; box.textContent = "";
  for (const p of Object.keys(provStatus)) {
    if (!provIsLow(p)) continue;
    const st = provStatus[p], txt = st.balance && !st.low_at ? PROV[p].name + " " + money(st.balance.usd) : PROV[p].name + " empty";
    box.append(h("button", { class: "pill provlow", title: "Your " + PROV[p].name + " balance is " + (st.low_at ? "empty" : "low") + ". Top up at " + PROV_TOPUP[p] + ". Click to check again.", onclick: () => loadProvStatus() }, pdot(p), txt));
  }
}
async function loadBalance(quiet = true) {
  if (!settings.has_key) { bal = null; renderBalance(); return; }
  try {
    const r = await api("GET", "/api/balance");
    if (r.ok) bal = r; else if (!quiet) toast("Couldn't read your balance: " + r.error, "bad");
  } catch (e) { if (!quiet) toast(e.message, "bad"); }
  renderBalance();
  clearTimeout(balT); balT = setTimeout(loadBalance, 120000);
}
const lowLimit = () => (S.lowBal === null || S.lowBal === undefined || S.lowBal === "" ? 1 : Number(S.lowBal));
function renderBalance() {
  const pill = $("#balPill"), b = $("#balance");
  pill.hidden = !settings.has_key;
  if (!bal) { b.textContent = settings.has_key ? "…" : "—"; pill.className = "pill bal"; $("#lowBal").hidden = true; return; }
  const usd = bal.usd, lim = lowLimit(), low = usd < lim, empty = usd <= 0;
  b.textContent = money(usd);
  pill.className = "pill bal" + (empty ? " empty" : low ? " low" : "");
  pill.title = "reAPI balance: " + bal.credits.toLocaleString() + " credits (" + money(usd) + "). Updated " + ago(bal.at) + ". Click to refresh.";
  const banner = $("#lowBal");
  banner.hidden = !low; banner.textContent = "";
  if (low) banner.append(empty ? "Your reAPI balance is empty. New generations will fail until you top up. " : "Low balance: only " + money(usd) + " left on reAPI. ",
    h("a", { class: "link", href: TOPUP, target: "_blank", rel: "noopener", text: "Top up on reAPI" }));
  if (low && !balWarned) {
    balWarned = true;
    toast(empty ? "Your reAPI balance is empty. Top up to keep creating." : "Low balance: " + money(usd) + " left on reAPI (your warning is set at " + money(lim) + ").", "bad");
    try { if ("Notification" in window) { const fire = () => new Notification("100AI Hub: low reAPI balance", { body: "Only " + money(usd) + " left. Top up on reapi.ai to keep creating.", icon: "/static/app-icon.png" }); if (Notification.permission === "granted") fire(); else if (Notification.permission !== "denied") Notification.requestPermission().then((p) => p === "granted" && fire()); } } catch {}
  }
  if (!low) balWarned = false;
  if (S.view === "home") { homeSig = ""; renderHome(); }
}
$("#balPill").addEventListener("click", async () => { $("#balance").textContent = "…"; await loadBalance(false); if (bal) toast("Balance: " + money(bal.usd) + " (" + bal.credits.toLocaleString() + " credits)", "ok"); });
$("#btnSaveLowBal").addEventListener("click", () => {
  const v = $("#lowBalIn").value.trim(), n = Number(v);
  if (v && (!isFinite(n) || n < 0)) return toast("Enter a number of dollars, like 1.", "bad");
  S.lowBal = v ? n : 0; save(); balWarned = false; renderBalance();
  $("#budgetStatus").className = "status ok"; $("#budgetStatus").textContent = S.lowBal ? "You'll be warned when your balance drops below " + money(S.lowBal) + "." : "Low-balance warning turned off.";
});

// ================================================================ stealth mode
// Hide any generation behind a PIN. The Hidden tab only exists while unlocked (Ctrl+Shift+H).
function renderStealthTabs() {
  const on = !!stealth.token;
  $$('[data-view="hidden"]').forEach((b) => { b.hidden = !on; });
  if (!on && S.view === "hidden") go("home");
}
async function toggleHidden(j) {
  if (j.hidden) { // unhide (only possible while unlocked)
    try { upsert(await api("POST", "/api/jobs/" + j.id + "/hide", { hidden: false })); toast("Back in your normal feed"); await refresh(); renderLibrary(true); } catch (e) { toast(e.message, "bad"); }
    return;
  }
  if (!stealth.pin_set) return pinDialog("setup", () => toggleHidden(j));
  try {
    await api("POST", "/api/jobs/" + j.id + "/hide", { hidden: true });
    jobs = jobs.filter((x) => x.id !== j.id); closeModal();
    await refresh(); renderAll(); renderFeed(true); renderLibrary(true); if (S.view === "home") renderHome(true);
    toast(stealth.token ? "Hidden. Find it in the Hidden tab." : "Hidden. Press Ctrl+Shift+H and enter your PIN to see it.", "ok");
  } catch (e) { toast(e.message, "bad"); }
}
function pinDialog(mode, after) {
  const md = $("#pinModal"), body = $("#pinBody"); body.textContent = "";
  const err = h("div", { class: "pin-err" });
  const input = (ph) => h("input", { type: "password", inputmode: "numeric", maxlength: 12, class: "pin-in", placeholder: ph, autocomplete: "off" });
  const close = () => { md.hidden = true; };
  let a, b, c;
  if (mode === "setup" || mode === "change") {
    body.append(h("div", { class: "pin-ic", html: I.lock }), h("h3", { text: mode === "setup" ? "Set up stealth mode" : "Change your PIN" }),
      h("p", { text: "Hidden generations disappear from the feed, Library, Home and searches. Only this PIN shows them again, in a Hidden tab that appears when you press Ctrl+Shift+H." }));
    if (mode === "change" && !stealth.token) { c = input("Current PIN"); body.append(c); }
    a = input("New PIN (4–12 digits)"); b = input("Repeat PIN"); body.append(a, b, err);
    const go2 = async () => {
      if (a.value !== b.value) { err.textContent = "The PINs don't match."; return; }
      try { await api("POST", "/api/stealth/pin", { pin: a.value, current: c ? c.value : undefined }); stealth.pin_set = true; close(); toast("PIN saved. Remember it: there's no way to recover hidden items without it.", "ok"); renderSettings(); if (after) after(); }
      catch (e) { err.textContent = e.message; }
    };
    [a, b, c].forEach((x) => x && x.addEventListener("keydown", (e) => { if (e.key === "Enter") go2(); }));
    body.append(h("div", { class: "pin-acts" }, h("button", { class: "btn ghost", text: "Cancel", onclick: close }), h("button", { class: "btn", text: "Save PIN", onclick: go2 })));
  } else { // unlock
    body.append(h("div", { class: "pin-ic", html: I.lock }), h("h3", { text: "Enter PIN" }));
    a = input("PIN"); body.append(a, err);
    const go2 = async () => {
      try { const r = await api("POST", "/api/stealth/unlock", { pin: a.value }); stealth.token = r.token; stealth.idle = r.idle; stealth.last = Date.now(); close(); await refresh(); renderStealthTabs(); go("hidden"); }
      catch (e) { err.textContent = e.message; a.value = ""; a.focus(); }
    };
    a.addEventListener("keydown", (e) => { if (e.key === "Enter") go2(); });
    body.append(h("div", { class: "pin-acts" }, h("button", { class: "btn ghost", text: "Cancel", onclick: close }), h("button", { class: "btn", text: "Unlock", onclick: go2 })));
  }
  md.hidden = false; setTimeout(() => (c || a).focus(), 30);
}
async function lockStealth(quiet) {
  if (!stealth.token) return;
  try { await api("POST", "/api/stealth/lock"); } catch {}
  stealth.token = null; closeModal(); renderStealthTabs(); await refresh(); renderAll(); renderLibrary(true);
  if (!quiet) toast("Locked");
}
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.shiftKey && (e.key === "H" || e.key === "h")) {
    e.preventDefault();
    if (stealth.token) return lockStealth();
    if (!stealth.pin_set) return; // nothing to reveal: the shortcut does nothing
    pinDialog("unlock");
  }
});
["mousedown", "keydown", "wheel"].forEach((ev) => document.addEventListener(ev, () => { stealth.last = Date.now(); }, true));
setInterval(() => { if (stealth.token && Date.now() - stealth.last > stealth.idle * 60000) lockStealth(true); }, 15000);
$("#btnLockNow").addEventListener("click", () => lockStealth());
$("#pinModal").addEventListener("mousedown", (e) => { if (e.target.classList.contains("scrim")) $("#pinModal").hidden = true; });
$("#btnPinSet").addEventListener("click", () => pinDialog(stealth.pin_set ? "change" : "setup"));
$("#btnStealthReset").addEventListener("click", async () => {
  const box = $("#stealthResetBox"); box.hidden = !box.hidden;
});
$("#btnStealthResetGo").addEventListener("click", async () => {
  try { const r = await api("POST", "/api/stealth/reset", { confirm: $("#stealthResetIn").value.trim() }); stealth.pin_set = false; stealth.token = null; $("#stealthResetBox").hidden = true; $("#stealthResetIn").value = ""; renderStealthTabs(); await refresh(); renderSettings(); toast("Stealth mode reset. " + r.deleted + " hidden generation(s) deleted.", "ok"); }
  catch (e) { toast(e.message, "bad"); }
});
$("#btnIdleSave").addEventListener("click", async () => {
  if (!stealth.token) return toast("Unlock first (Ctrl+Shift+H) to change this.", "bad");
  try { const r = await api("POST", "/api/stealth/idle", { minutes: Number($("#idleIn").value) }); stealth.idle = r.idle; toast("Auto-lock after " + r.idle + " min", "ok"); } catch (e) { toast(e.message, "bad"); }
});

// ================================================================ polling
function renderStats() {
  // Spending is always the total across every project (and hidden items), so you always know what you've spent.
  const paidAll = jobs.filter((j) => j.status === "completed"), sumC = (l) => l.reduce((a, j) => a + (jobCost(j) || 0), 0);
  const mStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  $("#spent").textContent = money(sumC(paidAll));
  $("#spentPill").title = "Total spent across all projects: " + money(sumC(paidAll)) + "\nThis month: " + money(sumC(paidAll.filter((j) => j.created >= mStart))) +
    "\nToday: " + money(sumC(paidAll.filter((j) => j.created >= startOfDay(Date.now())))) + "\nIn this project: " + money(sumC(paidAll.filter(inProject)));
  const n = jobs.filter((j) => active(j) && inProject(j)).length; $("#livePill").hidden = !n; $("#liveCount").textContent = n;
  document.title = n ? `(${n}) 100AI Hub` : "100AI Hub";
}
function renderAll() { if (S.view === "video" || S.view === "image") renderFeed(); if (S.view === "home") renderHome(); renderStats(); renderLibrary(); }
let pollT = null, offline = false;
const noteSeen = new Set();
async function refresh() {
  try {
    const fresh = await api("GET", "/api/jobs");
    const before = new Map(jobs.map((j) => [j.id, j.status]));
    for (const j of fresh) {
      const was = before.get(j.id);
      if (j.note && !j.ghost && !noteSeen.has(j.id + j.task_id)) { noteSeen.add(j.id + j.task_id); if (before.size) { toast("↻ " + j.note, "ok"); loadSettings(); } }
      if (was && was !== j.status && !j.ghost) { if (j.status !== "processing") setTimeout(loadBalance, 800); if (j.status === "completed") toast(jName(j) + ": ready ✓", "ok"); if (j.status === "failed") toast(jName(j) + " failed: " + (j.error || "unknown error"), "bad"); }
      const old = jobs.find((x) => x.id === j.id); if (old && old._fresh) j._fresh = true;
    }
    jobs = fresh; if (offline) { offline = false; toast("Reconnected", "ok"); }
    renderAll();
  } catch (e) { if (!offline) { offline = true; toast(e.message, "bad"); } }
  clearTimeout(pollT); pollT = setTimeout(refresh, jobs.some(active) ? 2500 : 8000);
}
setInterval(() => { const now = Date.now(); $$(".elapsed[data-since]").forEach((el) => { el.textContent = clock((now - Number(el.dataset.since)) / 1000); }); }, 1000);

// ================================================================ projects
async function loadProjects() {
  try { const r = await api("GET", "/api/projects"); projects = r.projects || []; projColors = r.colors || []; } catch (e) { toast(e.message, "bad"); }
  if (S.project && !projects.some((p) => p.id === S.project && (!p.locked || projKeys[p.id]))) S.project = null;
  renderProjectBtn();
}
const curProject = () => projects.find((p) => p.id === S.project) || null;
function renderProjectBtn() {
  const p = curProject();
  $("#projName").textContent = p ? p.name : "No project";
  $("#projDot").style.background = p ? p.color : "transparent";
  $("#projDot").classList.toggle("none", !p);
}
async function switchProject(id) {
  id = id || null;
  const target = projects.find((p) => p.id === id);
  if (target && target.locked && !projKeys[id]) { closePop(); return projPinDialog(target, "unlock", () => switchProject(id)); }
  const prev = S.project;
  if (selecting) { selecting = false; sel.clear(); $("#btnSelect").classList.remove("on"); }
  S.project = id; save(); renderProjectBtn(); closePop();
  if (prev && prev !== id && projKeys[prev]) { // leaving a PIN-protected project locks it again
    try { await api("POST", "/api/projects/" + prev + "/lock"); } catch {}
    delete projKeys[prev];
  }
  await refresh();
  renderAll(); renderFeed(true); renderLibrary(true); if (S.view === "home") renderHome(true);
  const p = curProject(); toast(p ? "Switched to " + p.name : "No project selected");
}
function projPinDialog(pr, mode, after) {
  const md = $("#pinModal"), body = $("#pinBody"); body.textContent = "";
  const err = h("div", { class: "pin-err" }), close = () => { md.hidden = true; };
  const input = (ph) => h("input", { type: "password", inputmode: "numeric", maxlength: 12, class: "pin-in", placeholder: ph, autocomplete: "off" });
  const dot = h("span", { class: "pdot", style: "background:" + pr.color });
  body.append(h("div", { class: "pin-ic", html: I.lock }));
  let fields = [], label, run;
  if (mode === "unlock") {
    body.append(h("h3", {}, dot, " " + pr.name), h("p", { text: "This project is protected. Enter its PIN to open it." }));
    const a = input("PIN"); fields = [a]; label = "Open project";
    run = async () => { const r = await api("POST", "/api/projects/" + pr.id + "/unlock", { pin: a.value }); projKeys[pr.id] = r.token; close(); if (after) after(); };
  } else if (mode === "remove") {
    body.append(h("h3", { text: "Remove PIN from " + pr.name }), h("p", { text: "Anyone using this computer will be able to open the project again." }));
    const c = input("Current PIN"); fields = [c]; label = "Remove PIN";
    run = async () => { Object.assign(pr, await api("POST", "/api/projects/" + pr.id + "/pin", { remove: true, current: c.value })); delete projKeys[pr.id]; close(); toast("PIN removed from " + pr.name, "ok"); renderProjectPins(); renderProjectBtn(); };
  } else { // set or change
    body.append(h("h3", { text: (pr.locked ? "Change PIN for " : "Protect ") + pr.name }),
      h("p", { text: "You'll need this PIN every time you switch to this project. Its work is hidden everywhere else until then. Spending still counts in your total." }));
    const c = pr.locked && !projKeys[pr.id] ? input("Current PIN") : null;
    const a = input("New PIN (4–12 digits)"), b = input("Repeat PIN"); fields = [c, a, b].filter(Boolean); label = "Save PIN";
    run = async () => {
      if (a.value !== b.value) throw new Error("The PINs don't match.");
      Object.assign(pr, await api("POST", "/api/projects/" + pr.id + "/pin", { pin: a.value, current: c ? c.value : undefined }));
      close(); toast(pr.name + " is now protected with a PIN.", "ok"); renderProjectPins();
      if (S.project === pr.id && !projKeys[pr.id]) { S.project = null; save(); renderProjectBtn(); await refresh(); renderAll(); renderFeed(true); renderLibrary(true); }
    };
  }
  const go2 = async () => { try { await run(); } catch (e) { err.textContent = e.message; } };
  fields.forEach((f) => { body.append(f); f.addEventListener("keydown", (e) => { if (e.key === "Enter") go2(); }); });
  body.append(err, h("div", { class: "pin-acts" }, h("button", { class: "btn ghost", text: "Cancel", onclick: close }), h("button", { class: "btn", text: label, onclick: go2 })));
  md.hidden = false; setTimeout(() => fields[0].focus(), 30);
}
function renderProjectPins() {
  const box = $("#projPins"); if (!box) return; box.textContent = "";
  if (!projects.length) { box.append(h("p", { class: "hint", text: "You don't have any projects yet. Create one from the project switcher at the top right." })); return; }
  for (const pr of projects) {
    const acts = h("div", { class: "pp-acts" });
    if (pr.locked) acts.append(h("button", { class: "btn ghost sm", text: "Change PIN", onclick: () => projPinDialog(pr, "change") }), h("button", { class: "btn ghost sm", text: "Remove PIN", onclick: () => projPinDialog(pr, "remove") }));
    else acts.append(h("button", { class: "btn ghost sm", text: "Set PIN", onclick: () => projPinDialog(pr, "set") }));
    box.append(h("div", { class: "proj-pin-row" }, h("span", { class: "pdot", style: "background:" + pr.color }), h("span", { class: "ppr-name", text: pr.name }),
      pr.locked ? h("span", { class: "ppr-lock", html: I.lock + "<span>Protected</span>" }) : h("span", { class: "ppr-open", text: "No PIN" }), acts));
  }
}
async function moveJob(j, id) {
  try {
    upsert(await api("POST", "/api/jobs/" + j.id + "/project", { project: id }));
    closeModal(); renderAll(); renderFeed(true); renderLibrary(true);
    const p = projects.find((x) => x.id === id); toast("Moved to " + (p ? p.name : "No project"));
  } catch (e) { toast(e.message, "bad"); }
}
function projectPanel(anchor, view = "list", editing = null) {
  pop.className = "popover proj-pop"; pop.textContent = "";
  if (view === "list") {
    pop.append(h("div", { class: "pp-title", text: "Select a project" }));
    const search = h("input", { type: "search", class: "pp-search", placeholder: "Search projects" });
    const list = h("div", { class: "pp-list" });
    const draw = () => {
      list.textContent = ""; const q = search.value.trim().toLowerCase();
      const rows = [{ id: null, name: "No project", color: null }, ...projects].filter((p) => !q || p.name.toLowerCase().includes(q));
      for (const p of rows) {
        const count = jobs.filter((j) => shown(j) && (j.project || null) === p.id).length;
        const row = h("div", { class: "pp-row" + ((S.project || null) === p.id ? " on" : ""), onclick: () => switchProject(p.id) },
          h("span", { class: "pdot" + (p.id ? "" : " none"), style: p.id ? "background:" + p.color : "" }),
          h("span", { class: "pp-name", text: p.name }), p.locked && !projKeys[p.id] ? h("span", { class: "pp-lock", title: "PIN protected", html: I.lock }) : h("span", { class: "pp-count", text: count || "" }));
        if (p.id) {
          const ed = h("button", { class: "pp-edit", title: "Rename or delete", onclick: (e) => { e.stopPropagation(); projectPanel(anchor, "edit", p); } });
          ed.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>'; row.append(ed);
        }
        list.append(row);
      }
      if (!rows.length) list.append(h("div", { class: "pp-empty", text: "No projects match." }));
    };
    search.addEventListener("input", draw); draw();
    const sw = h("div", { class: "pp-searchwrap" }); sw.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>'; sw.append(search);
    pop.append(sw, list, h("div", { class: "pp-sep" }),
      h("button", { class: "pp-new", onclick: (e) => { e.stopPropagation(); projectPanel(anchor, "new"); } }, h("span", { text: "+" }), " New project"));
    placePop(anchor); setTimeout(() => search.focus(), 20);
    return;
  }
  // new / edit form
  const isNew = view === "new";
  let color = isNew ? projColors[projects.length % projColors.length] : editing.color;
  pop.append(h("div", { class: "pp-title" }, h("button", { class: "pp-back", text: "‹", onclick: (e) => { e.stopPropagation(); projectPanel(anchor); } }), isNew ? "New project" : "Edit project"));
  const name = h("input", { type: "text", class: "pp-input", placeholder: "Project name", maxlength: 60, value: isNew ? "" : editing.name });
  const sw = h("div", { class: "pp-colors" });
  const drawSw = () => { sw.textContent = ""; for (const c of projColors) sw.append(h("button", { class: "pp-sw" + (c === color ? " on" : ""), style: "background:" + c, title: c, onclick: (e) => { e.stopPropagation(); color = c; drawSw(); } })); };
  drawSw();
  const submit = async () => {
    try {
      if (isNew) { const p = await api("POST", "/api/projects", { name: name.value, color }); projects.push(p); switchProject(p.id); }
      else { const p = await api("POST", "/api/projects/" + editing.id, { name: name.value, color }); Object.assign(editing, p); renderProjectBtn(); projectPanel(anchor); toast("Saved"); }
    } catch (e) { toast(e.message, "bad"); }
  };
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
  pop.append(name, h("div", { class: "pp-lbl", text: "Colour" }), sw, h("button", { class: "btn pp-go", text: isNew ? "Create project" : "Save changes", onclick: (e) => { e.stopPropagation(); submit(); } }));
  if (!isNew) {
    let armed = false;
    const del = h("button", { class: "pp-del", text: "Delete project", onclick: async (e) => {
      e.stopPropagation();
      if (!armed) { armed = true; del.textContent = "Click again to delete. Its generations move to No project."; return; }
      try { const r = await api("DELETE", "/api/projects/" + editing.id); projects = projects.filter((p) => p.id !== editing.id);
        jobs.forEach((j) => { if (j.project === editing.id) j.project = null; });
        if (S.project === editing.id) S.project = null; save(); renderProjectBtn(); renderAll(); renderFeed(true); renderLibrary(true); projectPanel(anchor);
        toast("Project deleted" + (r.moved ? ". " + r.moved + " generation(s) moved to No project." : ""));
      } catch (er) { toast(er.message, "bad"); }
    } });
    pop.append(del);
  }
  placePop(anchor); setTimeout(() => name.focus(), 20);
}
$("#projBtn").addEventListener("click", (e) => { if (popAnchor === e.currentTarget) return closePop(); closePop(); projectPanel(e.currentTarget); });

// ================================================================ new on reAPI
// Once a day the app reads reAPI's public model list and shows video/image models it hasn't seen yet.
let catalog = { new: [] };
async function loadCatalog(refresh) { try { catalog = await api("GET", "/api/catalog" + (refresh ? "?refresh=1" : "")); } catch (e) { catalog = { new: [], error: e.message }; } renderCatalog(); return catalog; }
function catalogMsg(list) { return "Please add these new reAPI models to 100AI Hub: " + list.map((m) => m.name + " (" + m.url + ")").join(", ") + "."; }
function renderCatalog() {
  const n = (catalog.new || []).length, pill = $("#newModels");
  if (pill) { pill.hidden = !n; pill.textContent = ""; if (n) pill.append(h("span", { class: "spark", text: "✦" }), n + " new on reAPI"); }
  const st = $("#catStatus");
  if (st) {
    const when = catalog.checked ? ago(catalog.checked) : null;
    st.className = "status" + (catalog.error ? " warn" : n ? " ok" : "");
    st.textContent = catalog.error ? "Couldn't check reAPI's model list: " + catalog.error + ". It tries again tomorrow."
      : (n ? n + " model" + (n === 1 ? "" : "s") + " on reAPI that this app doesn't have yet: " + catalog.new.map((m) => m.name).join(", ") + "." : "The app has everything on reAPI's list.") + (when ? " Checked " + when + "." : "");
  }
}
function openCatalog(anchor) {
  if (popAnchor === anchor) return closePop();
  closePop(); pop.className = "popover panel catpop";
  const list = catalog.new || [];
  pop.append(h("div", { class: "ttl", text: "New on reAPI" }), h("div", { class: "h", text: "These aren't in the app yet. Send the list to Claude and they'll be added in an update." }));
  for (const m of list) pop.append(h("div", { class: "catrow" }, h("span", { class: "k", text: m.kind === "video" ? "Video" : "Image" }), h("b", { text: m.name }),
    h("button", { class: "btn ghost sm", text: "Details", onclick: () => window.open(m.url, "_blank") }),
    h("button", { class: "btn ghost sm", text: "Hide", title: "Don't show this one again", onclick: async () => { catalog = { ...catalog, ...(await api("POST", "/api/catalog/dismiss", { slugs: [m.slug] })) }; renderCatalog(); closePop(); if ((catalog.new || []).length) openCatalog(anchor); } })));
  pop.append(h("div", { class: "row" },
    h("button", { class: "btn", text: "Copy request for Claude", onclick: async () => { try { await navigator.clipboard.writeText(catalogMsg(list)); toast("Copied. Paste it to Claude.", "ok"); } catch { toast(catalogMsg(list), "ok"); } } }),
    h("button", { class: "btn ghost", text: "Hide all", onclick: async () => { catalog = { ...catalog, ...(await api("POST", "/api/catalog/dismiss", { all: true })) }; renderCatalog(); closePop(); } })));
  placePop(anchor);
}
$("#newModels").addEventListener("click", (e) => openCatalog(e.currentTarget));
$("#btnCatCheck").addEventListener("click", async () => { $("#catStatus").textContent = "Checking…"; await loadCatalog(true); });

// ================================================================ updates
let upd = { status: "unavailable" }, updDismissed = "";
function renderUpdate() {
  const s = upd, el = $("#updStatus");
  const run = s.running ? "You're on v" + s.running + (s.updated ? " (updated automatically)" : "") + "." : "";
  const txt = {
    unavailable: "Automatic updates work in the installed app.",
    idle: run, current: run + " This is the latest version.",
    checking: "Checking for updates…", downloading: "Downloading v" + s.version + "…",
    ready: "v" + s.version + " is downloaded and ready." + (s.notes ? " " + s.notes : ""),
    installer: "v" + s.version + " needs a full install (new app engine)." + (s.notes ? " " + s.notes : ""),
    error: run + " Couldn't check for updates: " + (s.error || "unknown error") + ". The app will try again later.",
  }[s.status] || run;
  el.textContent = txt; el.className = "status" + (s.status === "error" ? " warn" : s.status === "ready" ? " ok" : "");
  $("#btnUpdRestart").hidden = s.status !== "ready"; $("#btnUpdGet").hidden = s.status !== "installer";
  $("#btnUpdCheck").disabled = s.status === "checking" || s.status === "downloading" || s.status === "unavailable";
  let pill = $(".updpill");
  const show = (s.status === "ready" || s.status === "installer") && updDismissed !== s.status + s.version;
  if (!show) { if (pill) pill.remove(); return; }
  if (!pill) { pill = document.createElement("div"); pill.className = "updpill"; document.body.appendChild(pill); }
  pill.innerHTML = s.status === "ready"
    ? "<span>Update <b>v" + escapeHtml(s.version) + "</b> is ready</span><button class='btn' data-a='restart'>Restart now</button><button class='later' data-a='later'>Later</button>"
    : "<span><b>v" + escapeHtml(s.version) + "</b> needs a new installer</span><button class='btn' data-a='get'>Download</button><button class='later' data-a='later'>Later</button>";
  pill.onclick = (e) => { const a = e.target.dataset.a; if (a === "restart") updRestart(); else if (a === "get") window.open(s.url, "_blank"); else if (a === "later") { updDismissed = s.status + s.version; renderUpdate(); } };
}
async function loadUpdate() { try { upd = await api("GET", "/api/update"); } catch {} renderUpdate(); }
async function updRestart() { toast("Restarting…", "ok"); try { await api("POST", "/api/update/restart"); } catch (e) { toast(e.message, "bad"); } }
$("#btnUpdCheck").addEventListener("click", async () => { upd = { ...upd, status: "checking" }; renderUpdate(); try { upd = await api("POST", "/api/update/check"); } catch (e) { upd = { ...upd, status: "error", error: e.message }; } renderUpdate(); if (upd.status === "current") toast("You're up to date", "ok"); });
$("#btnUpdRestart").addEventListener("click", updRestart);
$("#btnUpdGet").addEventListener("click", () => window.open(upd.url, "_blank"));

// ================================================================ start
(async function init() {
  await loadSettings();
  await loadProjects();
  try { const st = await api("GET", "/api/stealth"); stealth.pin_set = st.pin_set; stealth.idle = st.idle; } catch {}
  await refresh();
  loadBalance(); loadProvStatus(); setInterval(loadProvStatus, 10 * 60 * 1000);
  setTimeout(() => loadCatalog(false), 65000); setInterval(() => loadCatalog(false), 6 * 3600 * 1000);
  const v = settings.has_key ? "home" : "settings";
  $$("#feedFilter button").forEach((x) => x.classList.toggle("active", x.dataset.f === S.feedFilter));
  go(v);
  // tells the app this version's screens work (an update that never gets here is rolled back)
  api("POST", "/api/update/ok").catch(() => {});
  loadUpdate(); setInterval(loadUpdate, 5 * 60 * 1000);
})();
})();
