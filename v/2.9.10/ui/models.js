/* 100AI Hub - model catalog for reAPI.
 * Each entry describes one model card: its variants (the "model" id sent to reAPI),
 * the input modes it supports, its controls, how to build the request body and how
 * to estimate the price. Built from reAPI's public docs (Nov 2026).
 * Entries marked basic:true have little public documentation; they get generic
 * controls, and the model id + extra JSON can be edited under Advanced.
 */
(function () {
"use strict";

// ---------- parameter helpers ----------
const opt = (arr) => arr.map((v) => (typeof v === "object" ? v : { v, l: v }));
const P = {
  res: (key, options, def, extra = {}) => ({ key, label: "Resolution", type: "select", chip: "res", options: opt(options), def, ...extra }),
  aspect: (key, options, def, extra = {}) => ({ key, label: "Aspect ratio", type: "select", chip: "aspect", options: opt(options), def, ...extra }),
  dur: (key, min, max, def, extra = {}) => ({ key, label: "Duration", type: "duration", chip: "dur", min, max, def, ...extra }),
  durList: (key, list, def, extra = {}) => ({ key, label: "Duration", type: "select", chip: "dur", options: list.map((v) => ({ v, l: v === -1 ? "Auto" : v + "s" })), def, ...extra }),
  toggle: (key, label, def, extra = {}) => ({ key, label, type: "toggle", def, ...extra }),
  audio: (key, def, extra = {}) => ({ key, label: "Audio", type: "toggle", chip: "audio", def, ...extra }),
  select: (key, label, options, def, extra = {}) => ({ key, label, type: "select", options: opt(options), def, ...extra }),
  count: (key, max, def = 1, extra = {}) => ({ key, label: "Images", type: "select", chip: "count", options: Array.from({ length: max }, (_, i) => ({ v: i + 1, l: String(i + 1) })), def, ...extra }),
  seed: (key = "seed", max = 2147483647) => ({ key, label: "Seed", type: "number", min: 0, max, def: "", placeholder: "Random" }),
  neg: (key = "negative_prompt", max) => ({ key, label: "Negative prompt", type: "text", def: "", max }),
  filter: (def = true) => ({ key: "content_filter", label: "Content filter", type: "toggle", def, hint: "Off routes to reAPI's unmoderated channel where offered" }),
  wm: (key = "watermark", def = false) => ({ key, label: "Watermark", type: "toggle", def }),
};
const AR_VIDEO = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
const AR_IMG = ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3"];

// ---------- mode helpers ----------
const M = {
  text: { key: "text", label: "Text" },
  image: (label = "Image", slotLabel = "Start frame") => ({ key: "image", label, slots: [{ id: "first", label: slotLabel, required: true }] }),
  frames: (lastRequired = false) => ({ key: "frames", label: "Frames", slots: [{ id: "first", label: "Start frame", required: true }, { id: "last", label: "End frame", required: lastRequired }] }),
  ref: (image, video = 0, audio = 0, label = "Reference") => ({ key: "ref", label, refs: { image, video, audio } }),
  edit: (label = "Edit") => ({ key: "edit", label, video: { label: "Source video", required: true } }),
  extend: (label = "Extend") => ({ key: "extend", label, video: { label: "Video to extend", required: true } }),
  motion: { key: "motion", label: "Motion", slots: [{ id: "first", label: "Character image", required: true }], video: { label: "Motion video", required: true } },
  upscale: { key: "upscale", label: "Upscale", video: { label: "Video to upscale", required: true }, noPrompt: true },
  i2i: (max, label = "Edit / Reference") => ({ key: "ref", label, refs: { image: max, video: 0, audio: 0 } }),
};

// ---------- small utilities used by builders ----------
const put = (o, k, v) => { if (v !== undefined && v !== null && v !== "") o[k] = v; return o; };
const num = (v) => (v === "" || v === null || v === undefined ? undefined : Number(v));
const firstLast = (c) => [c.slots.first, c.slots.last].filter(Boolean);
const roles = (c) => {
  const r = [];
  if (c.slots.first) r.push({ url: c.slots.first, role: "first_frame" });
  if (c.slots.last) r.push({ url: c.slots.last, role: "last_frame" });
  return r;
};
// Copy chosen params into the body (skipping empty values)
const pick = (c, body, keys) => { for (const k of keys) put(body, k, c.p[k]); return body; };

// ---------- pricing helpers ----------
const perSec = (rate, secs) => (rate == null ? null : rate * secs);
const durOf = (c, autoSecs = 30) => (Number(c.p.duration) === -1 ? autoSecs : Number(c.p.duration) || 0);

const MODELS = [];
const add = (m) => MODELS.push(m);

/* ======================================================================
 * VIDEO MODELS
 * ==================================================================== */

add({
  id: "wan-3", name: "Wan 3.0", vendor: "Alibaba", kind: "video", badge: "2 providers",
  desc: "30-second single-pass clips with omni-modal references and native audio.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "plain",
  variants: [{ id: "wan3.0-video", label: "Standard" }],
  modes: [M.text, M.frames(), M.ref(10, 5, 5)],
  params: [
    P.res("resolution", ["480P", "720P", "1080P"], "720P"),
    P.aspect("size", ["adaptive", ...AR_VIDEO], "16:9"),
    P.dur("duration", 2, 30, 5),
    P.audio("audio", true),
    P.filter(true),
    P.toggle("prompt_extend", "Prompt enhance", true, { needs: "content_filter" }),
    P.wm("watermark"), P.seed(),
  ],
  check(c) {
    if (!c.p.content_filter && c.p.size === "21:9") return "Wan 3.0 can't make 21:9 with the content filter off. Pick 16:9 (or another shape), or turn the filter on.";
    return null;
  },
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "size", "duration", "audio", "content_filter", "seed"]);
    if (c.p.content_filter) { b.prompt_extend = !!c.p.prompt_extend; b.watermark = !!c.p.watermark; }
    if (c.mode === "frames") { b.image_urls = firstLast(c); b.generation_type = "frame"; }
    if (c.mode === "ref") {
      if (c.refs.image.length) { b.image_urls = c.refs.image; b.generation_type = "reference"; }
      if (c.refs.video.length) b.video_urls = c.refs.video;
      if (c.refs.audio.length) b.audio_urls = c.refs.audio;
    }
    return b;
  },
  price(c) {
    const R = { "480P": .025, "720P": .048, "1080P": .097 };
    return perSec(R[c.p.resolution], durOf(c) + c.refVideoSecs);
  },
  // Same model through another provider (the user's own key). The app picks the cheapest one that's set up.
  alts: [{
    provider: "wanapi",
    why(c) {
      if (c.p.size === "21:9") return "Wan API has no 21:9";
      if (c.mode === "ref" && c.refVideoSecs > 15) return "Wan API takes up to 15s of reference video";
      return null;
    },
    build(c) {
      const b = { model: "wan3.0-video", prompt: c.prompt, resolution: String(c.p.resolution).toLowerCase(), duration: Number(c.p.duration), audio: !!c.p.audio,
        prompt_extend: c.p.content_filter ? !!c.p.prompt_extend : false, nsfw_checker: c.p.content_filter !== false };
      b.ratio = c.mode === "frames" ? "adaptive" : c.p.size;
      put(b, "seed", num(c.p.seed));
      if (c.mode === "frames") { b.first_frame = c.slots.first; put(b, "last_frame", c.slots.last); }
      if (c.mode === "ref") {
        if (c.refs.image.length) b.reference_images = c.refs.image;
        if (c.refs.video.length) b.reference_videos = c.refs.video;
        if (c.refs.audio.length) b.reference_audios = c.refs.audio;
      }
      return b;
    },
    price(c) {
      const r = (c.p.content_filter !== false ? { "480P": .0225, "720P": .045, "1080P": .09 } : { "480P": .0275, "720P": .055, "1080P": .11 })[c.p.resolution];
      return perSec(r, durOf(c) + (c.mode === "ref" ? c.refVideoSecs || 0 : 0));
    },
  }],
});

// Wan 3.0 Prime has its own request format on reAPI (aspect_ratio, first/last frame URLs, reference_* lists).
add({
  id: "wan-3-prime", name: "Wan 3.0 Prime", vendor: "Alibaba", kind: "video",
  desc: "Faster Wan 3.0 tier: up to 30s with references, start/end frames and native audio.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "plain",
  variants: [{ id: "wan3.0-video-prime", label: "Prime" }],
  modes: [M.text, M.frames(), M.ref(10, 5, 5)],
  params: [
    P.res("resolution", ["480P", "720P", "1080P"], "1080P"),
    P.aspect("aspect_ratio", ["adaptive", ...AR_VIDEO], "16:9"),
    P.dur("duration", 2, 30, 5),
    P.audio("audio", true), P.filter(true),
    P.toggle("prompt_extend", "Prompt enhance", true),
    P.wm("watermark"),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "duration", "audio", "content_filter", "prompt_extend", "watermark"]);
    b.aspect_ratio = c.mode === "frames" ? "adaptive" : c.p.aspect_ratio;
    if (c.mode === "frames") { b.first_frame_url = c.slots.first; put(b, "last_frame_url", c.slots.last); }
    if (c.mode === "ref") {
      if (c.refs.image.length) b.reference_image_urls = c.refs.image;
      if (c.refs.video.length) b.reference_video_urls = c.refs.video;
      if (c.refs.audio.length) b.reference_audio_urls = c.refs.audio;
    }
    return b;
  },
  price(c) { const R = { "480P": .037, "720P": .076, "1080P": .152 }; return perSec(R[c.p.resolution], durOf(c) + c.refVideoSecs); },
});

const SD25 = {
  "doubao-seedance-2.5-face": { "480p": [.109, .066], "720p": [.245, .147], "1080p": [.539, .322], "4k": [.939, .579] },
  "doubao-seedance-2.5-eco": { "720p": [.201, .121], "1080p": [.347, .207] },
  "seedance-2.5-pr": { "480p": [.103, .062], "720p": [.231, .138], "1080p": [.568, .341] },
};
add({
  id: "seedance-2-5", name: "Seedance 2.5", vendor: "ByteDance", kind: "video", badge: "New",
  desc: "Cinematic 4–30s video with native audio, multi-reference control, edit and extend.",
  cats: ["t2v", "i2v", "ref", "edit"], tagStyle: "atspace",
  variants: [{ id: "doubao-seedance-2.5-face", label: "Standard" }, { id: "doubao-seedance-2.5-eco", label: "Eco (720p+)" }, { id: "seedance-2.5-pr", label: "PR" }],
  modes: [M.text, M.frames(), M.ref(30, 10, 10), M.edit(), M.extend()],
  params: [
    P.res("resolution", ["480p", "720p", "1080p", "4k"], "720p", { hint: "4k: Standard with filter off. Eco starts at 720p" }),
    P.aspect("size", ["adaptive", ...AR_VIDEO], "16:9"),
    P.dur("duration", 4, 30, 5),
    P.audio("generate_audio", true),
    P.filter(true), P.wm("watermark"), P.seed(),
    P.select("bitrate_mode", "Bitrate", ["default", "standard", "high"], "default"),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "duration", "generate_audio", "content_filter", "watermark", "bitrate_mode"]);
    if (c.variant !== "seedance-2.5-pr") put(b, "seed", num(c.p.seed));
    b.size = c.mode === "frames" || c.mode === "edit" || c.mode === "extend" ? "adaptive" : c.p.size;
    if (c.mode === "frames") b.image_with_roles = roles(c);
    if (c.mode === "ref") {
      if (c.refs.image.length) b.image_urls = c.refs.image;
      if (c.refs.video.length) b.video_urls = c.refs.video;
      if (c.refs.audio.length) b.audio_urls = c.refs.audio;
      b.omni_reference_task_type = "reference";
    }
    if (c.mode === "edit") { b.video_urls = [c.video]; b.omni_reference_task_type = "edit"; }
    if (c.mode === "extend") { b.video_urls = [c.video]; b.omni_reference_task_type = "extend"; }
    return b;
  },
  price(c) {
    const row = (SD25[c.variant] || {})[c.p.resolution];
    if (!row) return null;
    const vid = c.refs.video.length || c.mode === "edit" || c.mode === "extend";
    return perSec(row[vid ? 1 : 0], durOf(c) + c.refVideoSecs);
  },
});

add({
  id: "seedance-2-5-flash", name: "Seedance 2.5 Flash", vendor: "ByteDance", kind: "video",
  desc: "Fast, cheaper Seedance 2.5 at 480p/720p, up to 30s, with references and editing.",
  cats: ["t2v", "i2v", "ref", "edit"], tagStyle: "atspace", fromPrice: { v: .066, u: "s" },
  variants: [{ id: "seedance-2-5-flash", label: "Standard" }, { id: "seedance-2.5-flash-pr", label: "PR" }],
  modes: [M.text, M.frames(), M.ref(10, 5, 5), M.edit()],
  params: [
    P.res("resolution", ["480p", "720p"], "720p"),
    P.aspect("ratio", AR_VIDEO, "16:9"),
    P.dur("duration", 4, 30, 5),
    P.audio("generate_audio", true), P.filter(true),
  ],
  build(c) {
    const content = [{ type: "text", text: c.prompt }];
    const img = (url, role) => content.push({ type: "image_url", image_url: { url }, role });
    if (c.mode === "frames") { img(c.slots.first, "first_frame"); if (c.slots.last) img(c.slots.last, "last_frame"); }
    if (c.mode === "ref") {
      c.refs.image.forEach((u) => img(u, "reference_image"));
      c.refs.video.forEach((u) => content.push({ type: "video_url", video_url: { url: u }, role: "reference_video" }));
      c.refs.audio.forEach((u) => content.push({ type: "audio_url", audio_url: { url: u }, role: "reference_audio" }));
    }
    if (c.mode === "edit") content.push({ type: "video_url", video_url: { url: c.video }, role: "reference_video" });
    const b = pick(c, { model: c.variant, content }, ["resolution", "generate_audio", "content_filter"]);
    if (c.mode === "edit") { b.omni_reference_task_type = "edit"; b.duration = -1; b.ratio = "adaptive"; }
    else { b.duration = c.p.duration; b.ratio = c.mode === "frames" ? "adaptive" : c.p.ratio; }
    return b;
  },
  price: (c) => perSec(.066, durOf(c) + c.refVideoSecs),
});

const SD20 = {
  "doubao-seedance-2.0-face": { "480p": [.067, .041], "720p": [.144, .088], "1080p": [.357, .217], "4k": [.728, .448] },
  "doubao-seedance-2.0-eco": { "720p": [.113, .069], "1080p": [.281, .171], "4k": [.572, .352] },
  "seedance-2.0-pr": { "480p": [.071, .044], "720p": [.152, .093], "1080p": [.374, .229], "4k": [.777, .469] },
};
const seedance20Build = (c, frameUrls) => {
  const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "size", "duration", "generate_audio", "content_filter", "watermark", "bitrate_mode"]);
  if (c.mode === "frames") {
    if (frameUrls) { b.first_frame_url = c.slots.first; put(b, "last_frame_url", c.slots.last); } else b.image_with_roles = roles(c);
    b.size = "adaptive";
  }
  if (c.mode === "ref") {
    if (c.refs.image.length) b.image_urls = c.refs.image;
    if (c.refs.video.length) b.video_urls = c.refs.video;
    if (c.refs.audio.length) b.audio_urls = c.refs.audio;
  }
  return b;
};
add({
  id: "seedance-2-0", name: "Seedance 2.0", vendor: "ByteDance", kind: "video",
  desc: "Text, image and reference-to-video, 4–15s, up to 4K, with generated audio.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "atspace",
  variants: [{ id: "doubao-seedance-2.0-face", label: "Standard" }, { id: "doubao-seedance-2.0-eco", label: "Eco (720p+)" }, { id: "seedance-2.0-pr", label: "PR" }],
  modes: [M.text, M.frames(), M.ref(9, 3, 3)],
  params: [
    P.res("resolution", ["480p", "720p", "1080p", "4k"], "720p"),
    P.aspect("size", ["adaptive", ...AR_VIDEO], "16:9"),
    P.dur("duration", 4, 15, 5),
    P.audio("generate_audio", true), P.filter(true), P.wm("watermark"),
    P.select("bitrate_mode", "Bitrate", ["default", "standard", "high"], "default"),
  ],
  build: (c) => seedance20Build(c, true),
  price(c) {
    const row = (SD20[c.variant] || {})[c.p.resolution];
    return row ? perSec(row[c.refs.video.length ? 1 : 0], durOf(c, 15) + c.refVideoSecs) : null;
  },
});
add({
  id: "seedance-2-0-fast", name: "Seedance 2.0 Fast", vendor: "ByteDance", kind: "video",
  desc: "About 2× faster Seedance 2.0 drafts at 480p/720p.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "atspace", fromPrice: { v: .018, u: "s" },
  variants: [{ id: "doubao-seedance-2.0-fast-face", label: "Standard" }, { id: "seedance-2.0-fast-pr", label: "PR" }],
  modes: [M.text, M.frames(), M.ref(9, 3, 3)],
  params: [
    P.res("resolution", ["480p", "720p"], "720p"),
    P.aspect("size", ["adaptive", ...AR_VIDEO], "16:9"),
    P.dur("duration", 4, 15, 5),
    P.audio("generate_audio", true), P.filter(true), P.wm("watermark"),
  ],
  build: (c) => seedance20Build(c, false),
  price: (c) => perSec(.018, durOf(c) + c.refVideoSecs),
});
add({
  id: "seedance-2-0-mini", name: "Seedance 2.0 Mini", vendor: "ByteDance", kind: "video",
  desc: "The cheapest Seedance: quick 4–15s clips for drafts and volume.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "atspace", fromPrice: { v: .010, u: "s" },
  variants: [{ id: "seedance-2.0-mini", label: "Mini" }, { id: "doubao-seedance-2.0-eco-mini", label: "Mini Eco (720p+)" }],
  modes: [M.text, M.frames(), M.ref(9, 3, 3)],
  params: [
    P.res("resolution", ["480p", "720p", "1080p"], "720p", { hint: "1080p on Mini Eco only" }),
    P.aspect("aspect", ["adaptive", ...AR_VIDEO], "16:9"),
    P.dur("duration", 4, 15, 5),
    P.audio("generate_audio", false), P.filter(true), P.wm("watermark"),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "duration", "generate_audio", "watermark"]);
    b.nsfw_checker = c.p.content_filter !== false;
    b.aspect_ratio = c.mode === "frames" ? "adaptive" : c.p.aspect;
    if (c.mode === "frames") { b.first_frame_url = c.slots.first; put(b, "last_frame_url", c.slots.last); }
    if (c.mode === "ref") {
      if (c.refs.image.length) b.reference_image_urls = c.refs.image;
      if (c.refs.video.length) b.reference_video_urls = c.refs.video;
      if (c.refs.audio.length) b.reference_audio_urls = c.refs.audio;
    }
    return b;
  },
  price: (c) => perSec(.010, durOf(c) + c.refVideoSecs),
});

add({
  id: "kling-4", name: "Kling 4.0", vendor: "Kuaishou", kind: "video", badge: "Pro",
  desc: "3–30s with stereo sound, keyframes, references, video edit and extend.",
  cats: ["t2v", "i2v", "ref", "edit"], tagStyle: "at",
  variants: [{ id: "kling-4-0", label: "Kling 4.0" }],
  modes: [M.text, M.frames(), M.ref(10, 5, 3), M.edit(), M.extend()],
  params: [
    P.res("resolution", ["720p", "1080p"], "720p"),
    P.aspect("aspect_ratio", ["16:9", "9:16", "1:1", "21:9", "auto"], "16:9", { hint: "auto: reference mode only" }),
    P.dur("duration", 3, 30, 5),
  ],
  build(c) {
    const b = pick(c, { model: c.variant }, ["resolution", "duration"]);
    put(b, "prompt", c.prompt);
    if (c.mode === "text") b.aspect_ratio = c.p.aspect_ratio === "auto" ? "16:9" : c.p.aspect_ratio;
    if (c.mode === "frames") { b.first_frame_image = c.slots.first; put(b, "last_frame_image", c.slots.last); }
    if (c.mode === "ref") {
      b.omni_reference_task_type = "reference"; b.aspect_ratio = c.p.aspect_ratio;
      if (c.refs.image.length) b.image_urls = c.refs.image;
      if (c.refs.video.length) b.video_urls = c.refs.video;
      if (c.refs.audio.length) b.audio_urls = c.refs.audio;
    }
    if (c.mode === "edit") { b.omni_reference_task_type = "edit"; b.video_url = c.video; }
    if (c.mode === "extend") { b.omni_reference_task_type = "extend"; b.video_url = c.video; }
    return b;
  },
  price(c) {
    const vid = c.refs.video.length || c.mode === "edit";
    const hi = c.p.resolution === "1080p";
    const out = durOf(c);
    if (vid) return (hi ? .1339 : .0892) * (out + Math.max(out, c.refVideoSecs || out));
    return (hi ? .2231 : .1496) * out;
  },
});
add({
  id: "kling-3", name: "Kling 3.0", vendor: "Kuaishou", kind: "video",
  desc: "Affordable 3–15s clips with optional native sound, start/end frames.",
  cats: ["t2v", "i2v"], tagStyle: "plain",
  variants: [{ id: "kling-3-0", label: "Kling 3.0" }],
  modes: [M.text, M.frames()],
  params: [
    P.select("mode", "Quality", [{ v: "std", l: "Standard 720p" }, { v: "pro", l: "Pro 1080p" }, { v: "4K", l: "4K" }], "pro", { chip: "res" }),
    P.aspect("aspect_ratio", ["16:9", "9:16", "1:1"], "16:9"),
    P.dur("duration", 3, 15, 5),
    P.audio("sound", false),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["mode", "duration", "sound"]);
    if (c.mode === "frames") b.image_urls = firstLast(c); else b.aspect_ratio = c.p.aspect_ratio;
    return b;
  },
  price(c) {
    const R = { std: [.077, .110], pro: [.099, .149], "4K": [.369, .369] };
    return perSec(R[c.p.mode][c.p.sound ? 1 : 0], durOf(c));
  },
});
add({
  id: "kling-3-turbo", name: "Kling 3.0 Turbo", vendor: "Kuaishou", kind: "video",
  desc: "Faster Kling 3.0 for text or a start image, 720p/1080p.",
  cats: ["t2v", "i2v"], tagStyle: "plain", fromPrice: { v: .126, u: "s" },
  variants: [{ id: "kling-3-0-turbo", label: "Turbo" }],
  modes: [M.text, M.image()],
  params: [P.res("resolution", ["720p", "1080p"], "720p"), P.aspect("aspect_ratio", ["16:9", "9:16", "1:1"], "16:9"), P.dur("duration", 3, 15, 5), P.wm("watermark")],
  build(c) {
    const b = pick(c, { model: c.variant }, ["resolution", "duration"]);
    put(b, "prompt", c.prompt);
    if (c.p.watermark) b.watermark = true;
    if (c.mode === "image") b.first_frame_image = c.slots.first; else b.aspect_ratio = c.p.aspect_ratio;
    return b;
  },
  price: (c) => perSec(.126, durOf(c)),
});
add({
  id: "kling-motion", name: "Kling Motion Control", vendor: "Kuaishou", kind: "video",
  desc: "Make a character from your image copy the moves in a reference video.",
  cats: ["motion"], tagStyle: "plain", fromPrice: { v: .063, u: "s" },
  variants: [{ id: "kling-v3-motion-control", label: "v3" }, { id: "kling-v2-6-motion-control", label: "v2.6 (cheaper)" }],
  modes: [M.motion],
  params: [
    P.select("character_orientation", "Facing follows", [{ v: "image", l: "Image (video 3–10s)" }, { v: "video", l: "Video (video 3–30s)" }], "image"),
    P.select("mode", "Quality", [{ v: "std", l: "Standard" }, { v: "pro", l: "Pro" }], "std", { chip: "res" }),
    P.select("keep_original_sound", "Keep video sound", ["yes", "no"], "yes"),
  ],
  build(c) {
    return pick(c, { model: c.variant, prompt: c.prompt || "Follow the motion of the reference video", image_url: c.slots.first, video_url: c.video },
      ["character_orientation", "mode", "keep_original_sound"]);
  },
  price: (c) => (c.sourceVideoSecs ? .063 * c.sourceVideoSecs : null),
});

add({
  id: "veo-3-1", name: "Veo 3.1", vendor: "Google", kind: "video",
  desc: "Google's cinematic model. Official channels add audio, 4–8s and frame control.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "plain",
  variants: [
    { id: "veo3.1-lite", label: "Lite" }, { id: "veo3.1-fast", label: "Fast" }, { id: "veo3.1-quality", label: "Quality" },
    { id: "veo3.1-fast-official", label: "Fast Official (audio)" }, { id: "veo3.1-quality-official", label: "Quality Official (audio)" },
  ],
  modes: [M.text, { ...M.frames(), onlyVariants: ["veo3.1-fast", "veo3.1-quality", "veo3.1-fast-official", "veo3.1-quality-official"] }, { ...M.ref(3, 0, 0, "Reference"), onlyVariants: ["veo3.1-fast"] }],
  params: [
    P.res("resolution", ["720p", "1080p", "4k"], "720p"),
    P.aspect("aspect_ratio", ["16:9", "9:16"], "16:9"),
    P.durList("duration", [4, 6, 8], 8, { hint: "Non-official channels are always 8s" }),
    P.audio("generate_audio", true, { hint: "Official channels only" }),
    P.neg("negative_prompt"), P.seed("seed", 4294967295),
  ],
  build(c) {
    const official = c.variant.endsWith("-official");
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio", "resolution"]);
    if (official) {
      b.duration = Number(c.p.duration); b.generate_audio = !!c.p.generate_audio;
      put(b, "negative_prompt", c.p.negative_prompt); put(b, "seed", num(c.p.seed));
      if (c.mode === "frames") { b.first_frame_image = c.slots.first; put(b, "last_frame_image", c.slots.last); }
    } else {
      b.duration = 8;
      if (c.mode === "frames") { b.first_frame_image = c.slots.first; put(b, "last_frame_image", c.slots.last); b.generation_type = "frame"; }
      if (c.mode === "ref") { b.image_urls = c.refs.image; b.generation_type = "reference"; }
    }
    return b;
  },
  price(c) {
    const r = c.p.resolution;
    if (c.variant.endsWith("-official")) {
      const T = { "veo3.1-fast-official": { "720p": [.074, .092], "1080p": [.092, .111], "4k": [.230, .276] },
        "veo3.1-quality-official": { "720p": [.184, .368], "1080p": [.184, .368], "4k": [.368, .552] } };
      return perSec(T[c.variant][r][c.p.generate_audio ? 1 : 0], Number(c.p.duration));
    }
    const G = { "veo3.1-lite": { "720p": .042, "1080p": .062, "4k": .207 }, "veo3.1-fast": { "720p": .083, "1080p": .104, "4k": .248 },
      "veo3.1-quality": { "720p": .619, "1080p": .640, "4k": .784 } };
    return G[c.variant][r]; // listed per generation
  },
});

add({
  id: "minimax-h3", name: "MiniMax H3", vendor: "MiniMax", kind: "video",
  desc: "Hailuo 03: sharp 2K shots with native stereo audio and audio references.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "plain",
  variants: [{ id: "minimax-h3", label: "Standard" }, { id: "minimax-h3-lite", label: "Lite (cheapest)" }],
  modes: [M.text, M.frames(), { ...M.ref(9, 3, 3), onlyVariants: ["minimax-h3"] }],
  params: [
    P.res("resolution", ["480P", "768P", "1080P", "2K", "4K"], "2K", { hint: "Standard: 768P/2K. Lite: 480P–4K" }),
    P.aspect("aspect_ratio", ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], "16:9"),
    P.dur("duration", 4, 15, 6),
    P.select("quality", "Quality", ["high", "low"], "high"),
    P.filter(true), P.seed(),
  ],
  build(c) {
    const b = { model: c.variant, prompt: c.prompt, duration: c.p.duration };
    if (c.variant === "minimax-h3-lite") {
      b.quality = c.p.quality; b.resolution = c.p.resolution; put(b, "seed", num(c.p.seed));
      if (c.mode === "frames") { b.first_frame_url = c.slots.first; put(b, "last_frame_url", c.slots.last); } else b.aspect_ratio = c.p.aspect_ratio;
      return b;
    }
    b.quality = c.p.quality || "high";
    b.resolution = ["768P", "2K"].includes(c.p.resolution) ? c.p.resolution : "2K";
    b.content_filter = !!c.p.content_filter; put(b, "seed", num(c.p.seed));
    if (c.mode === "text") b.aspect_ratio = c.p.aspect_ratio;
    if (c.mode === "frames") { b.first_frame_url = c.slots.first; put(b, "last_frame_url", c.slots.last); }
    if (c.mode === "ref") {
      if (c.refs.image.length) b.reference_image_urls = c.refs.image;
      if (c.refs.video.length) b.reference_video_urls = c.refs.video;
      if (c.refs.audio.length) b.reference_audio_urls = c.refs.audio;
    }
    return b;
  },
  price(c) {
    if (c.variant === "minimax-h3-lite") return perSec(c.p.resolution === "4K" ? .068 : .014, durOf(c));
    const extra = Math.max(0, c.refs.image.length - 5) * .036;
    return perSec(c.p.resolution === "768P" ? .074 : .119, durOf(c) + c.refVideoSecs) + extra;
  },
});
add({
  id: "minimax-h3-max", name: "MiniMax H3 Max", vendor: "MiniMax", kind: "video",
  desc: "The top MiniMax H3 tier. Uses the same inputs as H3.",
  cats: ["t2v", "i2v"], tagStyle: "plain", fromPrice: { v: .048, u: "s" },
  variants: [{ id: "minimax-h3-max", label: "Max" }],
  modes: [M.text, M.frames()],
  params: [P.res("resolution", ["480P", "768P"], "768P"), P.aspect("aspect_ratio", ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "adaptive"], "16:9"), P.dur("duration", 5, 15, 6)],
  build(c) {
    const b = { model: c.variant, prompt: c.prompt, duration: c.p.duration, resolution: c.p.resolution };
    if (c.mode === "frames") { b.first_frame_url = c.slots.first; put(b, "last_frame_url", c.slots.last); b.aspect_ratio = "adaptive"; }
    else b.aspect_ratio = c.p.aspect_ratio;
    return b;
  },
  price: (c) => perSec(.048, durOf(c)),
});

add({
  id: "vidu-q4", name: "Vidu Q4", vendor: "Shengshu", kind: "video",
  desc: "Image-led video up to 4K and 16s, with up to 15 reference images and audio.",
  cats: ["i2v", "ref"], tagStyle: "plain", fromPrice: { v: .053, u: "s" },
  variants: [{ id: "viduq4-preview", label: "Q4 Preview" }],
  modes: [M.image(), M.ref(15, 0, 3)],
  params: [
    P.res("resolution", ["540p", "720p", "1080p", "2K", "4K"], "720p"),
    P.aspect("aspect_ratio", ["16:9", "9:16", "1:1", "4:3", "3:4"], "16:9", { hint: "Reference mode" }),
    P.dur("duration", 3, 16, 5), P.audio("audio", true), P.seed(),
  ],
  build(c) {
    const b = pick(c, { model: c.variant }, ["resolution", "duration", "audio"]);
    put(b, "prompt", c.prompt); put(b, "seed", num(c.p.seed));
    if (c.mode === "image") b.first_frame_image = c.slots.first;
    if (c.mode === "ref") {
      b.image_urls = c.refs.image;
      if (c.refs.audio.length) b.audio_urls = c.refs.audio;
      b.aspect_ratio = c.p.aspect_ratio;
    }
    return b;
  },
  price: (c) => perSec(.053, durOf(c)),
});
add({
  id: "vidu-q3", name: "Vidu Q3", vendor: "Shengshu", kind: "video",
  desc: "Inexpensive drafts: text, a start image, or start-to-end transitions.",
  cats: ["t2v", "i2v"], tagStyle: "plain",
  variants: [{ id: "viduq3-turbo", label: "Turbo" }, { id: "viduq3-pro", label: "Pro" }],
  modes: [M.text, M.frames()],
  params: [P.res("resolution", ["540p", "720p", "1080p"], "720p"), P.aspect("aspect_ratio", ["16:9", "9:16", "4:3", "3:4", "1:1"], "16:9"), P.dur("duration", 1, 16, 5), P.audio("audio", true), P.seed("seed", 4294967295)],
  build(c) {
    const b = pick(c, { model: c.variant }, ["resolution", "duration", "audio"]);
    put(b, "prompt", c.prompt); put(b, "seed", num(c.p.seed));
    if (c.mode === "frames") b.image_urls = firstLast(c); else b.aspect_ratio = c.p.aspect_ratio;
    return b;
  },
  price(c) {
    const R = { "viduq3-turbo": { "540p": .037, "720p": .056, "1080p": .065 }, "viduq3-pro": { "540p": .065, "720p": .138, "1080p": .148 } };
    return perSec(R[c.variant][c.p.resolution], durOf(c));
  },
});

add({
  id: "pixverse-v6", name: "PixVerse V6", vendor: "PixVerse", kind: "video",
  desc: "Stylish 1–15s clips: text, image, start/end frames, multi-reference fusion, extend.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "plain", fromPrice: { v: .019, u: "s" },
  variants: [{ id: "pixverse-v6", label: "V6" }],
  modes: [M.text, M.image(), M.frames(true), M.ref(7, 0, 0, "Fusion")],
  params: [
    P.res("resolution", ["360p", "540p", "720p", "1080p"], "540p"),
    P.aspect("size", ["16:9", "4:3", "1:1", "3:4", "9:16", "2:3", "3:2", "21:9"], "16:9"),
    P.dur("duration", 1, 15, 5, { hint: "Frames mode: 5 or 8 only" }),
    P.audio("audio", false), P.neg("negative_prompt", 2048), P.seed(), P.wm("watermark"),
    P.toggle("generate_multi_clip_switch", "Multi-clip", false),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "duration", "audio", "negative_prompt", "watermark"]);
    put(b, "seed", num(c.p.seed));
    if (c.p.generate_multi_clip_switch && (c.mode === "text" || c.mode === "image")) b.generate_multi_clip_switch = true;
    if (c.mode === "text" || c.mode === "ref") b.size = c.p.size;
    if (c.mode === "image") b.image_urls = [c.slots.first];
    if (c.mode === "frames") { b.first_frame_image = c.slots.first; b.last_frame_image = c.slots.last; }
    if (c.mode === "ref") b.img_references = c.refs.image;
    return b;
  },
  price: (c) => perSec(.019, durOf(c)),
});
add({
  id: "pixverse-v6-max", name: "PixVerse V6 Max", vendor: "PixVerse", kind: "video",
  desc: "Higher-quality PixVerse V6 from text or one image, 1–15s, optional audio.",
  cats: ["t2v", "i2v"], tagStyle: "plain", fromPrice: { v: .036, u: "s" },
  variants: [{ id: "pixverse-v6-max", label: "V6 Max" }],
  modes: [M.text, M.image()],
  params: [
    P.res("resolution", ["360p", "540p", "720p", "1080p"], "540p"),
    P.aspect("aspect_ratio", ["16:9", "4:3", "1:1", "3:4", "9:16", "2:3", "3:2", "21:9"], "16:9"),
    P.dur("duration", 1, 15, 5), P.audio("audio", false), P.seed(),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "duration", "audio", "aspect_ratio"]);
    put(b, "seed", num(c.p.seed));
    if (c.mode === "image") b.image_urls = [c.slots.first];
    return b;
  },
  price: (c) => perSec(.036, durOf(c)),
});

add({
  id: "reapi-video-1", name: "reAPI Video 1", vendor: "reAPI", kind: "video",
  desc: "reAPI's own model with picture-and-sound prompts and image/video/audio references.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "picture", fromPrice: { v: .020, u: "s" },
  variants: [{ id: "reapi-video-1", label: "Video 1" }],
  modes: [M.text, M.image(), M.ref(9, 3, 3)],
  params: [
    P.res("resolution", ["480p", "768p"], "768p"),
    P.aspect("aspect_ratio", ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "adaptive"], "16:9"),
    P.dur("duration", 5, 15, 5),
    P.select("prompt_enhancement", "Prompt enhance", ["turbo", "quality", "disabled"], "turbo"),
    P.seed("seed", 4294967295),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "duration", "prompt_enhancement"]);
    if (c.mode === "text") b.mode = "text_to_video";
    put(b, "seed", num(c.p.seed));
    if (c.mode !== "image") b.aspect_ratio = c.mode === "text" && c.p.aspect_ratio === "adaptive" ? "16:9" : c.p.aspect_ratio;
    if (c.mode === "image") b.image = [c.slots.first];
    if (c.mode === "ref") {
      if (c.refs.image.length) b.reference_images = c.refs.image;
      if (c.refs.video.length) b.reference_videos = c.refs.video;
      if (c.refs.audio.length) b.reference_audio = c.refs.audio;
    }
    return b;
  },
  price: (c) => perSec(.020, durOf(c) + Math.min(5 * c.refs.video.length, c.refVideoSecs)),
});

const happyBuild = (c) => {
  const b = pick(c, { model: c.variant }, ["resolution", "duration"]);
  put(b, "prompt", c.prompt);
  if (c.mode === "image") b.image_urls = [c.slots.first];
  else b.aspect_ratio = c.p.aspect_ratio;
  if (c.mode === "ref") b.reference_image_urls = c.refs.image;
  return b;
};
add({
  id: "happyhorse-1-1", name: "Happy Horse 1.1", vendor: "Happy Horse", kind: "video",
  desc: "Character continuity across shots from up to 9 reference images.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "bracket", fromPrice: { v: .182, u: "s" },
  variants: [{ id: "happyhorse-1-1", label: "1.1" }],
  modes: [M.text, M.image(), M.ref(9)],
  params: [P.res("resolution", ["720p", "1080p"], "720p"), P.aspect("aspect_ratio", ["16:9", "9:16", "3:4", "4:3", "4:5", "5:4", "1:1", "9:21", "21:9"], "16:9"), P.dur("duration", 3, 15, 5)],
  build: happyBuild, price: (c) => perSec(.182, durOf(c)),
});
add({
  id: "happyhorse-1-0", name: "Happy Horse 1.0", vendor: "Happy Horse", kind: "video",
  desc: "Previous Happy Horse generation.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "bracket", fromPrice: { v: .147, u: "s" },
  variants: [{ id: "happyhorse-1.0", label: "1.0" }, { id: "happyhorse-1.0-official", label: "1.0 Official" }],
  modes: [M.text, M.image(), M.ref(9)],
  params: [P.res("resolution", ["720P", "1080P"], "720P"), P.aspect("size", ["16:9", "9:16", "1:1", "4:3", "3:4", "4:5", "5:4"], "16:9"), P.dur("duration", 3, 15, 5)],
  build(c) {
    const b = pick(c, { model: c.variant }, ["resolution", "duration"]);
    put(b, "prompt", c.prompt);
    if (c.mode === "image") b.first_frame_image = c.slots.first; else b.size = c.p.size;
    if (c.mode === "ref") b.image_urls = c.refs.image;
    return b;
  },
  price: (c) => perSec(.147, durOf(c)),
});

const grokVideoBuild = (c) => {
  const b = pick(c, { model: c.variant, image_urls: [c.slots.first] }, ["resolution", "duration", "aspect_ratio"]);
  put(b, "prompt", c.prompt);
  if (!c.variant.endsWith("-official")) b.content_filter = !!c.p.content_filter;
  return b;
};
add({
  id: "grok-video-1-5", name: "Grok Imagine Video 1.5", vendor: "xAI", kind: "video",
  desc: "Animate a single image into a 1–15s clip with sound.",
  cats: ["i2v"], tagStyle: "plain", fromPrice: { v: .040, u: "s" },
  variants: [{ id: "grok-imagine-video-1.5-beta", label: "Beta" }, { id: "grok-imagine-video-1.5-official", label: "Official (6–15s)" }],
  modes: [M.image("Image", "Image")],
  params: [P.res("resolution", ["480p", "720p"], "480p"), P.aspect("aspect_ratio", ["auto", "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3"], "auto"), P.dur("duration", 1, 15, 8), P.filter(true)],
  build: grokVideoBuild, price: (c) => perSec(.040, durOf(c)),
});
add({
  id: "grok-video-1-0", name: "Grok Imagine 1.0 Video", vendor: "xAI", kind: "video",
  desc: "Earlier, cheaper Grok video from text or an image, 6–30s.",
  cats: ["t2v", "i2v"], tagStyle: "plain", fromPrice: { v: .021, u: "s" },
  variants: [{ id: "grok-imagine-1.0-video", label: "1.0" }],
  modes: [M.text, M.image("Image", "Image")],
  params: [P.res("quality", ["480p", "720p"], "480p"), P.aspect("size", ["16:9", "9:16", "1:1", "3:2", "2:3"], "16:9"), P.dur("duration", 6, 30, 6)],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["quality", "size", "duration"]);
    if (c.mode === "image") b.image_urls = [c.slots.first];
    return b;
  },
  price: (c) => perSec(.021, durOf(c)),
});

const omniBuild = (c) => {
  const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "aspect_ratio"]);
  if (c.mode !== "edit") b.duration = c.p.duration;
  if (c.mode === "frames") { b.first_frame_image = c.slots.first; put(b, "last_frame_image", c.slots.last); }
  if (c.mode === "ref") { b.image_urls = c.refs.image; if (c.refs.image.length > 1) b.omni_reference_task_type = "reference"; }
  if (c.mode === "edit") { b.video_urls = [c.video]; b.omni_reference_task_type = "edit"; }
  if (c.mode === "extend") { b.video_urls = [c.video]; b.omni_reference_task_type = "extend"; }
  return b;
};
add({
  id: "gemini-omni-1-2", name: "Gemini Omni 1.2", vendor: "Google", kind: "video",
  desc: "Text, frames and references to video, plus prompt-driven edit and extend.",
  cats: ["t2v", "i2v", "ref", "edit"], tagStyle: "plain", fromPrice: { v: .021, u: "s" },
  variants: [{ id: "gemini-omni-1-2", label: "1.2" }],
  modes: [M.text, M.frames(), M.ref(10), M.edit(), M.extend()],
  params: [P.res("resolution", ["360p", "720p", "1080p", "4k"], "720p"), P.aspect("aspect_ratio", ["16:9", "9:16"], "16:9"), P.dur("duration", 3, 15, 10)],
  build: omniBuild, price: (c) => perSec(.021, durOf(c)),
});
add({
  id: "gemini-omni-1-1", name: "Gemini Omni 1.1", vendor: "Google", kind: "video",
  desc: "Earlier Gemini Omni, billed per generation: 4–10s with frames or references.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "plain", fromPrice: { v: .347, u: "gen" },
  variants: [{ id: "gemini-omni-1-1", label: "1.1" }],
  modes: [M.text, M.frames(), M.ref(3)],
  params: [P.res("resolution", ["360p", "720p", "1080p", "4k"], "720p"), P.aspect("aspect_ratio", ["16:9", "9:16"], "16:9"), P.durList("duration", [4, 6, 8, 10], 6), P.filter(true)],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "aspect_ratio", "duration", "content_filter"]);
    if (c.mode === "frames") { b.image_urls = firstLast(c); b.generation_type = "frame"; }
    if (c.mode === "ref") { b.image_urls = c.refs.image; b.generation_type = "reference"; }
    return b;
  },
  price: () => .347,
});

add({
  id: "flux-3-video", name: "FLUX 3 Video", vendor: "Black Forest Labs", kind: "video",
  desc: "5–20s from text or ordered keyframes, plus video continuation and cheap drafts.",
  cats: ["t2v", "i2v", "edit"], tagStyle: "plain", fromPrice: { v: .056, u: "s" },
  variants: [{ id: "flux-3-video", label: "FLUX 3" }],
  modes: [M.text, { key: "keys", label: "Keyframes", refs: { image: 10, video: 0, audio: 0 }, refsLabel: "Keyframes in order (1 = start, 2 = end, more = middle frames)" }, M.extend("Continue")],
  params: [
    P.res("resolution", [{ v: "hd", l: "720p (HD)" }, { v: "fhd", l: "1080p (FHD)" }], "hd"),
    P.aspect("aspect_ratio", ["auto", "21:9", "2:1", "16:9", "4:3", "1:1", "3:4", "9:16"], "auto"),
    P.dur("duration", 5, 20, 5), P.audio("audio", true),
    P.toggle("draft", "Draft (cheap preview)", false),
    P.select("safety_tolerance", "Safety tolerance", ["0", "1", "2", "3", "4"], "2"),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["duration", "aspect_ratio", "audio"]);
    b.resolution = c.p.draft ? "hd" : c.p.resolution;
    if (c.p.draft) b.draft = true;
    b.safety_tolerance = Number(c.p.safety_tolerance);
    b.mode = c.mode === "keys" ? "i2v" : c.mode === "extend" ? "v2v" : "t2v";
    if (c.mode === "keys") b.image_urls = c.refs.image;
    if (c.mode === "extend") b.video_url = c.video;
    return b;
  },
  price: (c) => perSec(.056, durOf(c)),
});

// reAPI docs: flux-3.1-video (Dec 2026). Always has sound. Start frame and references can't be combined.
const F31V = { quality: { hd: [.132, .143], fhd: [.242, .253], qhd: [.308, .33], uhd: [.451, .484] }, fast: { hd: [.11, .121], fhd: [.22, .231], qhd: [.286, .308], uhd: [.429, .462] } };
add({
  id: "flux-3-1-video", name: "FLUX 3.1 Video", vendor: "Black Forest Labs", kind: "video", badge: "New",
  desc: "FLUX 3's successor: 5–20s up to 4K, always with sound. Start frame, or up to 8 image/video/audio references for remixes and edits.",
  cats: ["t2v", "i2v", "ref", "edit"], tagStyle: "plain", fromPrice: { v: .11, u: "s" },
  variants: [{ id: "flux-3.1-video", label: "3.1" }],
  modes: [M.text, M.image(), M.ref(8, 8, 8, "References (up to 8 in total)")],
  params: [
    P.select("mode", "Mode", [{ v: "quality", l: "Quality" }, { v: "fast", l: "Fast (cheaper)" }], "quality", { chip: "res" }),
    P.res("resolution", [{ v: "hd", l: "720p" }, { v: "fhd", l: "1080p" }, { v: "qhd", l: "1440p" }, { v: "uhd", l: "4K" }], "hd"),
    P.aspect("aspect_ratio", ["auto", "21:9", "2:1", "16:9", "4:3", "1:1", "3:4", "9:16", "9:21"], "16:9"),
    P.dur("duration", 5, 20, 5),
  ],
  check(c) { if (c.mode === "ref" && c.refs.image.length + c.refs.video.length + c.refs.audio.length > 8) return "FLUX 3.1 Video takes up to 8 references in total (pictures, videos and audio together)."; },
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["mode", "resolution", "aspect_ratio"]);
    b.duration = Number(c.p.duration);
    if (c.mode === "image") b.first_frame_image = c.slots.first;
    if (c.mode === "ref") {
      if (c.refs.image.length) b.image_urls = c.refs.image;
      if (c.refs.video.length) b.video_urls = c.refs.video;
      if (c.refs.audio.length) b.audio_urls = c.refs.audio;
    }
    return b;
  },
  price: (c) => perSec(F31V[c.p.mode][c.p.resolution][c.mode === "ref" ? 1 : 0], durOf(c)),
});

add({
  id: "wan-2-7-video", name: "Wan 2.7 Video", vendor: "Alibaba", kind: "video",
  desc: "Open-weights Wan: text, frames, subject/motion references, edit and continuation.",
  cats: ["t2v", "i2v", "ref", "edit"], tagStyle: "plain", fromPrice: { v: .074, u: "s" },
  variants: [{ id: "wan2.7-video", label: "2.7" }],
  modes: [M.text, M.frames(), M.ref(5, 5, 0), M.edit(), M.extend("Continue")],
  params: [
    P.res("resolution", ["720P", "1080P"], "1080P"),
    P.aspect("size", ["16:9", "9:16", "1:1", "4:3", "3:4"], "16:9"),
    P.dur("duration", 2, 15, 5, { hint: "With reference videos or edit: max 10s" }),
    P.neg("negative_prompt", 500), P.toggle("prompt_extend", "Prompt enhance", true), P.wm("watermark"), P.seed(),
    P.select("audio_setting", "Edit audio", [{ v: "auto", l: "Generate new" }, { v: "origin", l: "Keep original" }], "auto"),
  ],
  build(c) {
    const b = pick(c, { model: c.variant }, ["resolution", "duration", "negative_prompt", "prompt_extend", "watermark"]);
    put(b, "prompt", c.prompt); put(b, "seed", num(c.p.seed));
    if (c.mode === "text") b.size = c.p.size;
    if (c.mode === "frames") b.image_with_roles = roles(c);
    if (c.mode === "ref") {
      b.size = c.p.size;
      if (c.refs.image.length) b.reference_image_urls = c.refs.image;
      if (c.refs.video.length) b.reference_video_urls = c.refs.video;
    }
    if (c.mode === "edit") { b.video_url = c.video; b.audio_setting = c.p.audio_setting; }
    if (c.mode === "extend") b.video_urls = [c.video];
    return b;
  },
  price: (c) => perSec(.074, durOf(c) + c.refVideoSecs + (c.mode === "edit" ? c.sourceVideoSecs : 0)),
});

add({
  id: "topaz-upscaler", name: "Topaz Video Upscaler", vendor: "Topaz Labs", kind: "video",
  desc: "Upscale any video 2× or 4× with Topaz enhancement.",
  cats: ["upscale"], tagStyle: "plain", fromPrice: { v: .044, u: "s" },
  variants: [{ id: "topaz-video-upscaler", label: "Topaz" }],
  modes: [M.upscale],
  params: [P.select("upscale_factor", "Upscale", [{ v: "2", l: "2×" }, { v: "4", l: "4×" }, { v: "1", l: "1× (enhance)" }], "2", { chip: "res" })],
  build: (c) => ({ model: c.variant, video_url: c.video, upscale_factor: c.p.upscale_factor }),
  price: (c) => (c.sourceVideoSecs ? .044 * c.sourceVideoSecs : null),
});

const basicVideo = (id, name, vendor, model, desc, from, unit = "s") => add({
  id, name, vendor, kind: "video", basic: true, desc, cats: ["t2v", "i2v"], tagStyle: "plain", fromPrice: { v: from, u: unit },
  variants: [{ id: model, label: name }],
  modes: [M.text, M.image()],
  params: [P.aspect("aspect_ratio", ["16:9", "9:16", "1:1"], "16:9"), P.dur("duration", 4, 15, 5)],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio", "duration"]);
    if (c.mode === "image") b.image_urls = [c.slots.first];
    return b;
  },
  price: (c) => (unit === "s" ? perSec(from, durOf(c)) : from),
});
add({
  id: "muse-video", name: "Muse Video", vendor: "Muse", kind: "video",
  desc: "Long-form clips from 10 to 60 seconds, from text or reference images.",
  cats: ["t2v", "i2v"], tagStyle: "plain", fromPrice: { v: .060, u: "clip" },
  variants: [{ id: "muse-video", label: "Muse" }],
  modes: [M.text, M.i2i(9, "Images")],
  params: [P.aspect("aspect_ratio", ["16:9", "9:16", "1:1"], "16:9"), P.durList("duration", [10, 20, 30, 40, 50, 60], 10)],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio"]);
    b.duration = Number(c.p.duration);
    if (c.mode === "ref" && c.refs.image.length) b.image_urls = c.refs.image;
    return b;
  },
  price: () => .060,
});
// ---- December 2026 additions (from reAPI's docs: seedance-2-6, seedance-2-6-flash, muse-video-2, pixverse-v7, kling-4-5-preview, happywan-prime)
const SD26 = {
  "seedance-2-6": { "720p": [.241, .144], "1080p": [.591, .356], "4k": [.961, .591] },
  "seedance-2-6-flash": { "720p": [.102, .061], "1080p": [.205, .122] },
};
function seedance26(id, name, variant, res, refs, from, desc) {
  add({
    id, name, vendor: "ByteDance", kind: "video", badge: "New", desc,
    cats: ["t2v", "i2v", "ref", "edit"], tagStyle: "atspace", fromPrice: { v: from, u: "s" },
    variants: [{ id: variant, label: name.replace("Seedance ", "") }],
    modes: [M.text, M.frames(), M.ref(...refs), M.edit(), M.extend()],
    params: [
      P.res("resolution", res, "720p"),
      P.aspect("size", ["adaptive", "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], "16:9"),
      P.dur("duration", 4, 30, 5),
      P.audio("generate_audio", true),
      P.filter(true), P.wm("watermark"),
      P.select("bitrate_mode", "Bitrate", ["default", "standard", "high"], "default"),
    ],
    check(c) { if (c.mode === "ref" && c.refVideoSecs > 30) return "Reference videos can be 30 seconds in total."; },
    build(c) {
      const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "generate_audio", "content_filter", "watermark", "bitrate_mode"]);
      b.duration = c.mode === "edit" ? -1 : Number(c.p.duration);
      b.size = c.mode === "frames" || c.mode === "edit" || c.mode === "extend" ? "adaptive" : c.p.size;
      if (c.mode === "frames") b.image_with_roles = roles(c);
      if (c.mode === "ref") {
        if (c.refs.image.length) b.image_urls = c.refs.image;
        if (c.refs.video.length) b.video_urls = c.refs.video;
        if (c.refs.audio.length) b.audio_urls = c.refs.audio;
      }
      if (c.mode === "edit") { b.video_urls = [c.video]; b.omni_reference_task_type = "edit"; }
      if (c.mode === "extend") { b.video_urls = [c.video]; b.omni_reference_task_type = "extend"; }
      return b;
    },
    price(c) {
      const row = SD26[c.variant][c.p.resolution]; if (!row) return null;
      const vid = c.refs.video.length || c.mode === "edit" || c.mode === "extend";
      return perSec(row[vid ? 1 : 0], durOf(c) + c.refVideoSecs + c.sourceVideoSecs);
    },
  });
}
seedance26("seedance-2-6", "Seedance 2.6", "seedance-2-6", ["720p", "1080p", "4k"], [30, 10, 10], .144,
  "ByteDance's newest flagship: 4–30s up to 4K with sound, start/end frames, up to 50 references, edit and extend.");
seedance26("seedance-2-6-flash", "Seedance 2.6 Flash", "seedance-2-6-flash", ["720p", "1080p"], [10, 5, 5], .061,
  "Faster, about 60% cheaper Seedance 2.6 at 720p/1080p, with references, edit and extend.");
add({
  id: "muse-video-2", name: "Muse Video 2", vendor: "Meta", kind: "video", badge: "New",
  desc: "Meta's second-generation video model: 4–30s at 720p with sound, very cheap. Start frame or up to 10 reference images.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "plain", fromPrice: { v: .011, u: "s" },
  variants: [{ id: "muse-video-2", label: "2" }],
  modes: [M.text, M.image(), M.ref(10, 0, 0, "Reference")],
  params: [P.aspect("aspect_ratio", ["auto", "16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9"], "auto"), P.dur("duration", 4, 30, 10)],
  build(c) {
    const b = { model: c.variant, prompt: c.prompt, resolution: "720p", aspect_ratio: c.p.aspect_ratio, duration: Number(c.p.duration) };
    if (c.mode === "image") { b.image_urls = [c.slots.first]; b.generation_type = "frame"; }
    if (c.mode === "ref") { b.image_urls = c.refs.image; b.generation_type = "reference"; }
    return b;
  },
  price: (c) => perSec(.011, durOf(c)),
});
const PV7 = { "480p": .0324, "720p": .0639, "1080p": .1278, "2k": .2403 };
add({
  id: "pixverse-v7", name: "PixVerse V7", vendor: "PixVerse", kind: "video", badge: "60s",
  desc: "PixVerse's newest: 3–60s up to 2K, optional sound, timing cues like [2.0s] in the prompt. Start image or Fusion references (30 images, 5 videos, 5 audio).",
  cats: ["t2v", "i2v", "ref"], tagStyle: "plain", fromPrice: { v: .0324, u: "s" },
  variants: [{ id: "pixverse-v7", label: "V7" }],
  modes: [M.text, M.image(), M.ref(30, 5, 5, "Fusion")],
  params: [P.res("resolution", ["480p", "720p", "1080p", "2k"], "720p"), P.aspect("aspect_ratio", ["auto", "16:9", "4:3", "3:2", "21:9", "1:1", "9:16", "3:4", "2:3"], "16:9"),
    P.dur("duration", 3, 60, 5), P.audio("audio", false)],
  check(c) {
    if (c.mode === "ref") {
      if (c.refs.audio.length && !c.refs.image.length && !c.refs.video.length) return "PixVerse V7 needs at least one image or video reference when you add audio.";
      if (c.refVideoSecs > 30) return "PixVerse V7 takes up to 30 seconds of reference video in total.";
    }
  },
  build(c) {
    const b = { model: c.variant, prompt: c.prompt, resolution: c.p.resolution, duration: Number(c.p.duration), audio: !!c.p.audio };
    if (c.mode === "text") b.aspect_ratio = c.p.aspect_ratio === "auto" ? "16:9" : c.p.aspect_ratio;
    if (c.mode === "image") b.image_urls = [c.slots.first];
    if (c.mode === "ref") {
      b.aspect_ratio = c.p.aspect_ratio;
      const obj = (u) => ({ url: u });
      if (c.refs.image.length) b.image_references = c.refs.image.map(obj);
      if (c.refs.video.length) b.video_references = c.refs.video.map(obj);
      if (c.refs.audio.length) b.audio_references = c.refs.audio.map(obj);
    }
    return b;
  },
  price: (c) => perSec(PV7[c.p.resolution], durOf(c) + (c.mode === "ref" ? Math.min(Math.ceil(c.refVideoSecs || 0), 30) : 0)),
});
add({
  id: "kling-4-5-preview", name: "Kling 4.5 Preview", vendor: "Kuaishou", kind: "video", badge: "45s",
  desc: "Early look at Kling 4.5: 3–45s with stereo sound. 480p is a cheap draft, 1080p the final. Text or start/end frames.",
  cats: ["t2v", "i2v"], tagStyle: "plain", fromPrice: { v: .0531, u: "s" },
  variants: [{ id: "kling-4-5-preview", label: "4.5 Preview" }],
  modes: [M.text, M.frames()],
  params: [P.res("resolution", ["480p", "1080p"], "1080p", { hint: "480p = draft" }), P.aspect("aspect_ratio", ["16:9", "21:9", "4:3", "1:1", "3:4", "9:16"], "16:9"), P.dur("duration", 3, 45, 5)],
  build(c) {
    const b = { model: c.variant, prompt: c.prompt, resolution: c.p.resolution, duration: Number(c.p.duration) };
    if (c.mode === "text") b.aspect_ratio = c.p.aspect_ratio;
    if (c.mode === "frames") { b.first_frame_image = c.slots.first; put(b, "last_frame_image", c.slots.last); }
    return b;
  },
  price: (c) => perSec(c.p.resolution === "480p" ? .053089 : .199081, durOf(c)),
});

add({
  id: "music-video-1", name: "Music Video 1.0", vendor: "reAPI", kind: "video",
  desc: "Turns a song plus 1–7 style images into a music video that follows the song's length.",
  cats: ["ref"], tagStyle: "plain", fromPrice: { v: .050, u: "s" },
  variants: [{ id: "music-video-1-0", label: "1.0" }],
  modes: [{ key: "ref", label: "Song + images", refs: { image: 7, video: 0, audio: 1 }, refsLabel: "Add 1–7 images and the song (MP3/WAV, 10 s – 5 min)" }],
  params: [P.res("resolution", ["540P", "720P", "1080P"], "540P"), P.aspect("aspect_ratio", ["16:9", "9:16", "1:1", "4:3", "3:4"], "16:9"), P.toggle("add_subtitle", "Subtitles from the song", false)],
  check(c) {
    if (!c.refs.image.length) return "Music Video needs at least one image.";
    if (!c.refs.audio.length) return "Music Video needs the song: add an MP3 or WAV file.";
    return null;
  },
  build(c) {
    const b = pick(c, { model: c.variant }, ["resolution", "aspect_ratio"]);
    put(b, "prompt", c.prompt);
    b.reference_image_urls = c.refs.image; b.audio_url = c.refs.audio[0];
    if (c.p.add_subtitle) b.add_subtitle = true;
    return b;
  },
  price: () => null, // billed per second of the song, which the app can't know in advance
});

add({
  id: "kling-4-flash", name: "Kling 4.0 Flash", vendor: "Kuaishou", kind: "video", badge: "New",
  desc: "Fast 720p Kling 4.0 with sound: 3–20s from text, reference images or videos.",
  cats: ["t2v", "ref"], tagStyle: "at", fromPrice: { v: .085, u: "s" },
  variants: [{ id: "kling-4-0-flash", label: "4.0 Flash" }],
  modes: [M.text, M.ref(10, 5, 0)],
  params: [P.aspect("aspect_ratio", ["16:9", "9:16", "1:1", "21:9", "auto"], "16:9"), P.dur("duration", 3, 20, 5), P.toggle("keep_original_sound", "Keep original sound (video refs)", false)],
  build(c) {
    const b = { model: c.variant, prompt: c.prompt, resolution: "720p", duration: c.p.duration, aspect_ratio: c.mode === "text" && c.p.aspect_ratio === "auto" ? "16:9" : c.p.aspect_ratio };
    if (c.mode === "ref") {
      if (c.refs.image.length) b.image_urls = c.refs.image;
      if (c.refs.video.length) { b.video_urls = c.refs.video; if (c.p.keep_original_sound) b.keep_original_sound = true; }
    }
    return b;
  },
  price: (c) => perSec(c.refs.video.length ? .0565 : .085, durOf(c) + (c.refs.video.length ? c.refVideoSecs : 0)),
});
add({
  id: "happywan", name: "HappyWan", vendor: "Alibaba", kind: "video", badge: "45s",
  desc: "Up to 45-second videos with audio, start/end frames, up to 50 references, edit and extend.",
  cats: ["t2v", "i2v", "ref", "edit"], tagStyle: "plain", fromPrice: { v: .0425, u: "s" },
  variants: [{ id: "happywan", label: "HappyWan" }, { id: "happywan-prime", label: "Prime (faster)" }],
  modes: [M.text, M.frames(), M.ref(50, 10, 10), M.edit(), M.extend()],
  params: [P.res("resolution", ["480P", "720P", "1080P"], "720P"), P.aspect("ratio", ["adaptive", ...AR_VIDEO], "16:9"), P.dur("duration", 2, 45, 5), P.audio("audio", true), P.wm("watermark")],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution", "duration", "audio", "watermark"]);
    b.ratio = c.mode === "text" || c.mode === "ref" ? c.p.ratio : "adaptive";
    if (c.mode === "frames") { b.first_frame_url = c.slots.first; put(b, "last_frame_url", c.slots.last); }
    if (c.mode === "ref") {
      // reAPI accepts "reference" only when a reference video is included; with pictures/audio only it must be "auto".
      b.reference_task_type = c.refs.video.length ? "reference" : "auto";
      if (c.refs.image.length) b.reference_image_urls = c.refs.image;
      if (c.refs.video.length) b.reference_video_urls = c.refs.video;
      if (c.refs.audio.length) b.reference_audio_urls = c.refs.audio;
    }
    if (c.mode === "edit" || c.mode === "extend") { b.reference_task_type = c.mode; b.reference_video_urls = [c.video]; }
    return b;
  },
  // Prime's reAPI price isn't published yet, so no estimate is shown for it rather than a guess.
  price(c) { if (c.variant === "happywan-prime") return null; const r = { "480P": .0425, "720P": .085, "1080P": .17 }[c.p.resolution]; return perSec(r, durOf(c) + c.refVideoSecs + c.sourceVideoSecs); },
});
add({
  id: "magi-2", name: "MAGI-2", vendor: "Sand.ai", kind: "video", badge: "New",
  desc: "1080p videos of 4–30s with synced audio from text, start/end frames or references.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "plain", fromPrice: { v: .08, u: "s" },
  variants: [{ id: "magi-2", label: "MAGI-2" }],
  modes: [M.text, M.frames(), M.ref(10, 5, 5)],
  params: [P.aspect("aspect_ratio", AR_VIDEO, "16:9"), P.dur("duration", 4, 30, 5), P.audio("generate_audio", true), P.seed("seed", 4294967295)],
  build(c) {
    const model = { text: "magi-2-text-to-video", frames: "magi-2-image-to-video", ref: "magi-2-reference-to-video" }[c.mode];
    const b = pick(c, { model, prompt: c.prompt, quality: "1080p" }, ["aspect_ratio", "duration", "generate_audio"]);
    put(b, "seed", num(c.p.seed));
    if (c.mode === "frames") b.image_urls = firstLast(c);
    if (c.mode === "ref") {
      if (c.refs.image.length) b.image_urls = c.refs.image;
      if (c.refs.video.length) b.video_urls = c.refs.video;
      if (c.refs.audio.length) b.audio_urls = c.refs.audio;
    }
    return b;
  },
  price: (c) => perSec(.08, durOf(c)),
});

/* ======================================================================
 * IMAGE MODELS
 * ==================================================================== */

add({
  id: "gpt-image-2", name: "GPT Image 2", vendor: "OpenAI", kind: "image", badge: "Cheap",
  desc: "Elite text rendering, editing with up to 16 references, up to 4K.",
  cats: ["t2i", "i2i"], tagStyle: "plain",
  variants: [{ id: "gpt-image-2", label: "Standard" }, { id: "gpt-image-2-official", label: "Official" }],
  modes: [M.text, M.i2i(16)],
  params: [
    P.aspect("size", ["auto", "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "5:4", "4:5", "2:1", "1:2", "21:9", "9:21", "3:1", "1:3"], "1:1"),
    P.res("resolution", ["1k", "2k", "4k"], "1k"),
    P.count("n", 4, 1, { hint: "More than 1: Official only" }),
    P.select("quality", "Quality (Official)", ["auto", "low", "medium", "high"], "auto"),
    P.toggle("transparent", "Transparent background (Official)", false),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size", "resolution"]);
    if (c.mode === "ref") b.image_urls = c.refs.image;
    if (c.variant === "gpt-image-2-official") {
      b.n = Number(c.p.n); b.quality = c.p.quality;
      if (c.p.transparent) { b.background = "transparent"; b.output_format = "png"; }
    }
    return b;
  },
  price(c) {
    if (c.variant === "gpt-image-2-official") return (["auto", "high"].includes(c.p.quality) ? .035 : .015) * Number(c.p.n);
    return { "1k": .015, "2k": .020, "4k": .030 }[c.p.resolution];
  },
});
add({
  id: "gpt-image-2-5", name: "GPT Image 2.5", vendor: "OpenAI", kind: "image",
  desc: "Precision edits, masks-free inpainting by prompt, up to 10 images per request.",
  cats: ["t2i", "i2i"], tagStyle: "plain",
  variants: [{ id: "gpt-image-2.5-flare", label: "Flare (fast)" }, { id: "gpt-image-2.5-flare-official", label: "Flare Official" }],
  modes: [M.text, M.i2i(16)],
  params: [
    P.aspect("size", [{ v: "auto", l: "Auto" }, { v: "1024x1024", l: "1:1" }, { v: "1536x1024", l: "3:2" }, { v: "1024x1536", l: "2:3" }, { v: "2048x2048", l: "1:1 2K" }, { v: "2048x1152", l: "16:9 2K" }, { v: "1152x2048", l: "9:16 2K" }], "1024x1024"),
    P.select("quality", "Quality", ["auto", "low", "medium", "high", "xhigh", "max"], "high", { chip: "res" }),
    P.count("n", 10, 1),
    P.select("background", "Background", ["auto", "opaque", "transparent"], "auto"),
    P.select("output_format", "Format", ["png", "jpeg", "webp"], "png"),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size", "quality", "background", "output_format"]);
    b.n = Number(c.p.n);
    if (c.mode === "ref") b.image_urls = c.refs.image;
    return b;
  },
  price: (c) => (["xhigh", "max"].includes(c.p.quality) ? .028 : .022) * Number(c.p.n),
});
add({
  id: "gpt-image-2-6", name: "GPT Image 2.6", vendor: "OpenAI", kind: "image",
  desc: "Latest GPT Image revision.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .015, u: "image" },
  variants: [{ id: "gpt-image-2.6-flare", label: "Flare (fast)" }, { id: "gpt-image-2.6-sunburst", label: "Sunburst (precise edits)" },
    { id: "gpt-image-2.6-flare-official", label: "Flare Official" }, { id: "gpt-image-2.6-sunburst-official", label: "Sunburst Official" }],
  modes: [M.text, M.i2i(16)],
  params: [
    P.aspect("size", [{ v: "auto", l: "Auto" }, { v: "1024x1024", l: "1:1" }, { v: "1536x1024", l: "3:2" }, { v: "1024x1536", l: "2:3" }, { v: "2048x2048", l: "1:1 2K" }, { v: "2048x1152", l: "16:9 2K" }, { v: "1152x2048", l: "9:16 2K" }], "1024x1024"),
    P.select("quality", "Quality", ["auto", "low", "medium", "high", "xhigh", "max"], "auto", { chip: "res" }),
  ],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size", "quality"]); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: () => .015,
});

const seedreamBuild = (c) => {
  const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio", "quality", "content_filter"]);
  if (c.mode === "ref") b.image_urls = c.refs.image;
  return b;
};
const seedreamParams = () => [
  P.aspect("aspect_ratio", ["1:1", "4:3", "3:4", "16:9", "9:16", "2:3", "3:2", "21:9"], "1:1"),
  P.select("quality", "Quality", [{ v: "basic", l: "1K" }, { v: "high", l: "2K" }], "basic", { chip: "res" }),
  P.filter(true),
];
add({
  id: "seedream-5-pro", name: "Seedream 5.0 Pro", vendor: "ByteDance", kind: "image", badge: "Popular",
  desc: "ByteDance's flagship image model for text, image and multi-reference input.",
  cats: ["t2i", "i2i"], tagStyle: "plain",
  variants: [{ id: "doubao-seedream-5-0-pro", label: "5.0 Pro" }],
  modes: [M.text, M.i2i(10)], params: seedreamParams(), build: seedreamBuild,
  price: (c) => (c.p.quality === "high" ? (c.p.content_filter ? .063 : .067) : (c.p.content_filter ? .032 : .034)),
});
add({
  id: "seedream-5-5", name: "Seedream 5.5", vendor: "ByteDance", kind: "image", desc: "Seedream 5.5: text-to-image and reference editing.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .017, u: "image" },
  variants: [{ id: "doubao-seedream-5-5", label: "Seedream 5.5" }], modes: [M.text, M.i2i(10)], params: seedreamParams(), build: seedreamBuild, price: () => .017,
});
const SEEDREAM_SIZES = ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "2:1", "1:2", "21:9"];
add({
  id: "seedream-5-flash", name: "Seedream 5.0 Flash", vendor: "ByteDance", kind: "image", desc: "Fast, cheap Seedream: text-to-image and reference editing up to 2K.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .014, u: "image" },
  variants: [{ id: "doubao-seedream-5-0-flash", label: "5.0 Flash" }], modes: [M.text, M.i2i(10)],
  params: [P.aspect("size", SEEDREAM_SIZES, "1:1"), P.res("resolution", ["1K", "1.5K", "2K"], "1K"), P.filter(true)],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size", "resolution"]); b.nsfw_checker = c.p.content_filter !== false; if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: () => .014,
});
add({
  id: "seedream-5-lite", name: "Seedream 5.0 Lite", vendor: "ByteDance", kind: "image", desc: "Seedream Lite: 2K–4K images and reference editing (up to 14 references).",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .031, u: "image" },
  variants: [{ id: "doubao-seedream-5-0-lite", label: "5.0 Lite" }], modes: [M.text, M.i2i(14)],
  params: [P.aspect("size", SEEDREAM_SIZES, "1:1"), P.res("resolution", ["2k", "3k", "4k"], "2k"), P.filter(true)],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size", "resolution", "content_filter"]); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: () => .031,
});

const geminiImgBuild = (c) => {
  const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size", "resolution"]);
  b.n = Number(c.p.n || 1);
  if (c.p.google_search) b.google_search = true;
  if (c.mode === "ref") b.image_urls = c.refs.image;
  return b;
};
const geminiParams = () => [
  P.aspect("size", ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9", "1:4", "4:1", "1:8", "8:1"], "1:1"),
  P.res("resolution", ["0.5K", "1K", "2K", "4K"], "1K"),
  P.count("n", 4, 1),
  P.toggle("google_search", "Google Search grounding", false),
];
add({
  id: "gemini-3-1-flash-image", name: "Nano Banana 2 (Gemini 3.1 Flash Image)", vendor: "Google", kind: "image", badge: "Popular",
  desc: "Consistent characters, up to 14 references, extreme ratios and search grounding.",
  cats: ["t2i", "i2i"], tagStyle: "plain",
  variants: [{ id: "gemini-3.1-flash-image-preview", label: "Default" }],
  modes: [M.text, M.i2i(14)], params: geminiParams(), build: geminiImgBuild,
  price: (c) => ({ "0.5K": .025, "1K": .025, "2K": .035, "4K": .045 }[c.p.resolution]) * Number(c.p.n),
});
add({
  id: "gemini-3-pro-image", name: "Nano Banana Pro (Gemini 3 Pro Image)", vendor: "Google", kind: "image", basic: true,
  desc: "Google's pro image model.", cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .025, u: "image" },
  variants: [{ id: "gemini-3-pro-image-preview", label: "Pro" }], modes: [M.text, M.i2i(14)], params: geminiParams(), build: geminiImgBuild,
  price: (c) => .025 * Number(c.p.n),
});
add({
  id: "gemini-2-5-flash-image", name: "Nano Banana (Gemini 2.5 Flash Image)", vendor: "Google", kind: "image", basic: true,
  desc: "The original Nano Banana.", cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .015, u: "image" },
  variants: [{ id: "gemini-2.5-flash-image-preview", label: "2.5 Flash" }], modes: [M.text, M.i2i(14)],
  params: [P.aspect("size", ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"], "1:1")],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size"]); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: () => .015,
});
add({
  id: "nano-banana-2-lite", name: "Nano Banana 2 Lite", vendor: "Google", kind: "image",
  desc: "Cheapest Nano Banana, 1K output, extreme aspect ratios.",
  cats: ["t2i", "i2i"], tagStyle: "plain",
  variants: [{ id: "nano-banana-2-lite", label: "Lite" }],
  modes: [M.text, M.i2i(10)],
  params: [P.aspect("aspect_ratio", ["auto", "1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9", "4:1", "1:4", "8:1", "1:8"], "auto")],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio"]); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: () => .015,
});
add({
  id: "nano-banana-2-1", name: "Nano Banana 2.1", vendor: "Google", kind: "image", basic: true,
  desc: "Newest Nano Banana revision.", cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .025, u: "image" },
  variants: [{ id: "nano-banana-2-1", label: "2.1" }], modes: [M.text, M.i2i(14)],
  params: [P.aspect("aspect_ratio", ["auto", "1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9", "21:9"], "auto"), P.res("resolution", ["1K", "2K", "4K"], "1K")],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio", "resolution"]); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: () => .025,
});

add({
  id: "flux-2", name: "FLUX.2", vendor: "Black Forest Labs", kind: "image",
  desc: "Photoreal detail and multi-reference editing with up to 8 images.",
  cats: ["t2i", "i2i"], tagStyle: "plain",
  variants: [{ id: "flux-2", label: "Pro" }, { id: "flux-2-flex", label: "Flex (max quality)" }],
  modes: [M.text, M.i2i(8)],
  params: [P.aspect("aspect_ratio", ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "auto"], "1:1", { hint: "auto: with references only" }), P.res("resolution", ["1K", "2K"], "1K")],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["resolution"]);
    b.aspect_ratio = c.mode !== "ref" && c.p.aspect_ratio === "auto" ? "1:1" : c.p.aspect_ratio;
    if (c.mode === "ref") b.input_urls = c.refs.image;
    return b;
  },
  price: (c) => ({ "flux-2": { "1K": .028, "2K": .039 }, "flux-2-flex": { "1K": .077, "2K": .132 } }[c.variant][c.p.resolution]),
});
add({
  id: "flux-kontext", name: "FLUX Kontext", vendor: "Black Forest Labs", kind: "image",
  desc: "Instruction-based editing: change backgrounds, objects and text in place.",
  cats: ["t2i", "i2i"], tagStyle: "plain",
  variants: [{ id: "flux-kontext-pro", label: "Pro" }, { id: "flux-kontext-max", label: "Max" }],
  modes: [M.i2i(4, "Edit"), M.text],
  params: [P.aspect("size", ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9", "9:21"], "1:1")],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size"]); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: (c) => (c.variant === "flux-kontext-max" ? .0704 : .0352),
});
add({
  id: "flux-3-image", name: "FLUX 3 Image", vendor: "Black Forest Labs", kind: "image", basic: true,
  desc: "Black Forest Labs' newest image model.", cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .040, u: "image" },
  variants: [{ id: "flux-3-image", label: "FLUX 3" }], modes: [M.text, M.i2i(8)],
  params: [P.aspect("aspect_ratio", ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3"], "1:1")],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio"]); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: () => .040,
});

// reAPI docs: flux-3.1-image (Dec 2026)
const F31I = { quality: { "1MP": .033, "2MP": .0462, "4MP": .066, "8MP": .143, "12MP": .2233, "16MP": .308 }, fast: { "1MP": .0165, "2MP": .0264, "4MP": .044, "8MP": .0726, "12MP": .0979, "16MP": .121 } };
add({
  id: "flux-3-1-image", name: "FLUX 3.1 Image", vendor: "Black Forest Labs", kind: "image", badge: "New",
  desc: "Faster successor to FLUX 3 Image: 1–16 MP, up to 10 references, optional web grounding. Fast mode is half price.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .0165, u: "image" },
  variants: [{ id: "flux-3.1-image", label: "3.1" }], modes: [M.text, M.i2i(10)],
  params: [
    P.select("mode", "Mode", [{ v: "quality", l: "Quality" }, { v: "fast", l: "Fast (half price)" }], "quality", { chip: "res" }),
    P.res("resolution", ["1MP", "2MP", "4MP", "8MP", "12MP", "16MP"], "1MP"),
    P.aspect("aspect_ratio", ["auto", "21:9", "2:1", "16:9", "3:2", "7:5", "4:3", "5:4", "1:1", "4:5", "3:4", "5:7", "2:3", "9:16", "1:2", "9:21"], "auto"),
    P.select("grounding", "Web grounding", ["off", "auto", "force"], "off"),
    P.select("output_format", "Format", ["jpeg", "png"], "jpeg"),
  ],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["mode", "resolution", "aspect_ratio", "grounding", "output_format"]); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: (c) => F31I[c.p.mode][c.p.resolution],
});

add({
  id: "qwen-image-3", name: "Qwen Image 3.0", vendor: "Alibaba", kind: "image",
  desc: "Dense layouts and posters with text legible down to 10px, 12 languages.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .024, u: "image" },
  variants: [{ id: "qwen-image-3.0", label: "Standard" }, { id: "qwen-image-3.0-pro", label: "Pro (dense text)" }],
  modes: [M.text, M.i2i(3)],
  params: [P.aspect("size", AR_IMG, "1:1"), P.res("resolution", ["1K", "2K"], "1K"), P.count("n", 6, 1), P.neg(), P.toggle("prompt_extend", "Prompt enhance", false), P.filter(true)],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size", "resolution", "negative_prompt", "content_filter"]);
    b.n = Number(c.p.n); if (c.p.prompt_extend) b.prompt_extend = true;
    if (c.mode === "ref") b.image_urls = c.refs.image;
    return b;
  },
  price: (c) => .024 * Number(c.p.n) * (c.variant.endsWith("-pro") && c.p.resolution === "2K" ? 2 : 1),
});
add({
  id: "qwen-image-2", name: "Qwen Image 2", vendor: "Alibaba", kind: "image",
  desc: "Previous Qwen image generation.", cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .031, u: "image" },
  variants: [{ id: "qwen-image-2", label: "2" }], modes: [M.text, M.i2i(1, "Edit")],
  params: [P.aspect("image_size", ["1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9", "21:9"], "1:1"), P.filter(true)],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["image_size", "content_filter"]); if (c.mode === "ref") b.image_url = c.refs.image[0]; return b; },
  price: () => .031,
});
add({
  id: "wan-2-7-image", name: "Wan 2.7 Image", vendor: "Alibaba", kind: "image",
  desc: "Generation, editing, multi-image fusion and consistent image series. Pro does 4K.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .025, u: "image" },
  variants: [{ id: "wan2.7-image", label: "Standard" }, { id: "wan2.7-image-pro", label: "Pro (4K)" }],
  modes: [M.text, M.i2i(9)],
  params: [
    P.aspect("size", AR_IMG, "1:1"), P.res("resolution", ["1K", "2K", "4K"], "1K", { hint: "4K: Pro text-to-image only" }),
    P.count("n", 4, 1), P.toggle("enable_sequential", "Image series (up to 12)", false),
    P.toggle("thinking_mode", "Thinking mode", true), P.neg(), P.wm("watermark"), P.seed(),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size", "resolution", "negative_prompt", "watermark"]);
    b.n = Number(c.p.n); put(b, "seed", num(c.p.seed));
    if (c.p.enable_sequential) b.enable_sequential = true; else b.thinking_mode = !!c.p.thinking_mode;
    if (c.mode === "ref") b.image_urls = c.refs.image;
    return b;
  },
  price: (c) => .025 * Number(c.p.n),
});
add({
  id: "z-image", name: "Z-Image", vendor: "Alibaba", kind: "image", badge: "$0.005",
  desc: "Fast, very cheap photoreal images with legible English and Chinese text.",
  cats: ["t2i"], tagStyle: "plain",
  variants: [{ id: "z-image", label: "Turbo" }],
  modes: [M.text],
  params: [P.aspect("aspect_ratio", ["1:1", "4:3", "3:4", "16:9", "9:16"], "1:1"), P.filter(false)],
  build: (c) => pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio", "content_filter"]),
  price: () => .005,
});
const ZPRO_SIZES = { "1:1": [1024, 1024], "4:3": [1152, 864], "3:4": [864, 1152], "16:9": [1344, 768], "9:16": [768, 1344], "3:2": [1216, 832], "2:3": [832, 1216], "1:1 2K": [2048, 2048] };
add({
  id: "z-image-pro", name: "Z-Image Pro", vendor: "Alibaba", kind: "image",
  desc: "Higher-quality Z-Image with exact sizes and optional prompt enhancement.",
  cats: ["t2i"], tagStyle: "plain", fromPrice: { v: .020, u: "image" },
  variants: [{ id: "z-image-pro", label: "Pro" }], modes: [M.text],
  params: [P.aspect("shape", Object.keys(ZPRO_SIZES), "1:1"), P.toggle("prompt_extend", "Prompt enhance", false), P.seed()],
  build(c) {
    const [width, height] = ZPRO_SIZES[c.p.shape] || [1024, 1024];
    const b = { model: c.variant, prompt: c.prompt, width, height };
    if (c.p.prompt_extend) b.prompt_extend = true; put(b, "seed", num(c.p.seed));
    return b;
  },
  price: () => .020,
});
add({
  id: "imagen-4", name: "Imagen 4.0", vendor: "Google", kind: "image",
  desc: "High-fidelity text-to-image at a flat price.", cats: ["t2i"], tagStyle: "plain",
  variants: [{ id: "imagen-4-0", label: "Imagen 4" }], modes: [M.text],
  params: [P.aspect("size", ["1:1", "4:3", "3:4", "16:9", "9:16"], "16:9")],
  build: (c) => pick(c, { model: c.variant, prompt: c.prompt, n: 1 }, ["size"]),
  price: () => .046,
});
add({
  id: "grok-image-2", name: "Grok Imagine Image 2.0", vendor: "xAI", kind: "image",
  desc: "Editorial images with crisp small type, 1–12 per request.", cats: ["t2i"], tagStyle: "plain",
  variants: [{ id: "grok-imagine-image-2-0", label: "2.0" }, { id: "grok-imagine-image-2.0-official", label: "2.0 Official" }],
  modes: [M.text, M.i2i(10)],
  params: [P.aspect("size", ["1:1", "3:2", "2:3", "4:3", "3:4", "16:9", "9:16"], "1:1"), P.count("n", 12, 1)],
  build(c) { const b = { model: c.variant, prompt: c.prompt, n: Number(c.p.n), size: c.p.size }; if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: (c) => .018 * Number(c.p.n),
});
add({
  id: "grok-imagine", name: "Grok Imagine", vendor: "xAI", kind: "image",
  desc: "The cheapest Grok image model, with reference images and 14 shapes.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .005, u: "image" },
  variants: [{ id: "grok-imagine", label: "Grok Imagine" }], modes: [M.text, M.i2i(10)],
  params: [P.aspect("aspect_ratio", ["auto", "1:1", "3:4", "4:3", "9:16", "16:9", "2:3", "3:2", "9:19.5", "19.5:9", "9:20", "20:9", "1:2", "2:1"], "auto"),
    P.res("resolution", ["1k", "2k"], "1k"), P.select("quality", "Quality", ["standard", "high"], "standard"), P.count("n", 10, 1)],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio", "resolution", "quality"]); b.n = Number(c.p.n); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: (c) => .005 * Number(c.p.n),
});
add({
  id: "kling-image-4", name: "Kling Image 4.0", vendor: "Kuaishou", kind: "image",
  desc: "2K/4K images from Kling. Long-image variant for tall scrolling art.", cats: ["t2i"], tagStyle: "plain",
  variants: [{ id: "kling-image-4-0", label: "4.0" }],
  modes: [M.text],
  params: [P.res("resolution", ["2k", "4k"], "2k"), P.aspect("aspect_ratio", ["auto", "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"], "1:1")],
  build: (c) => ({ model: c.variant, contents: [{ type: "prompt", text: c.prompt }], settings: { resolution: c.p.resolution, aspect_ratio: c.p.aspect_ratio } }),
  price: (c) => (c.p.resolution === "4k" ? .090 : .060),
});
add({
  id: "kling-image-long", name: "Kling Long Image", vendor: "Kuaishou", kind: "image",
  desc: "Tall scrolling images for web pages and product listings.",
  cats: ["t2i"], tagStyle: "plain", fromPrice: { v: .227, u: "image" },
  variants: [{ id: "kling-image-4-0-long-image", label: "Long image" }], modes: [M.text],
  params: [P.select("skill", "Type", [{ v: "webpage", l: "Web page" }, { v: "ecommerce", l: "Product listing" }], "webpage", { chip: "aspect" }),
    P.select("length", "Length", ["short", "medium", "long"], "medium"), P.res("resolution", ["1k", "2k"], "2k")],
  build: (c) => ({ model: c.variant, contents: [{ type: "prompt", text: c.prompt }], settings: { skill: c.p.skill, length: c.p.length, resolution: c.p.resolution } }),
  price: () => .227,
});
add({
  id: "midjourney", name: "Midjourney", vendor: "Midjourney", kind: "image", badge: "4 images",
  desc: "V8.2 down to V5.1 and Niji. Each request returns a grid of 4 images.",
  cats: ["t2i", "i2i"], tagStyle: "plain",
  variants: [{ id: "midjourney", label: "Midjourney" }],
  modes: [M.text, M.i2i(4, "Image prompt")],
  params: [
    P.select("version", "Version", ["8.2", "8.1", "7", "6.1", "6", "5.2", "5.1"], "8.2", { chip: "res" }),
    P.aspect("size", ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "2:1", "1:2", "21:9", "9:21"], "1:1"),
    P.select("speed", "Speed", ["relax", "fast", "turbo"], "fast"),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["version", "size", "speed"]);
    if (c.mode === "ref") b.image_urls = c.refs.image;
    return b;
  },
  price: (c) => ({ relax: .052, fast: .064, turbo: .115 }[c.p.speed]),
});
add({
  id: "mai-image-2-7", name: "MAI-Image 2.7", vendor: "Microsoft", kind: "image",
  desc: "Microsoft's image model, up to 2K, with reference editing. Billed by tokens.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .066, u: "image" },
  variants: [{ id: "mai-image-2.7", label: "2.7" }, { id: "mai-image-2.7-flash", label: "2.7 Flash" }, { id: "mai-image-2.6", label: "2.6" }],
  modes: [M.text, M.i2i(5)],
  params: [P.aspect("size", ["1:1", "4:3", "3:4", "3:2", "2:3", "16:9", "9:16", "2:1", "1:2", "21:9", "9:21"], "1:1"), P.res("resolution", ["1K", "2K"], "1K")],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt, n: 1 }, ["size", "resolution"]); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: (c) => (c.variant === "mai-image-2.7" ? .066 : c.variant === "mai-image-2.6" ? .038 : .025),
});
const basicImage = (id, name, vendor, models, desc, from) => add({
  id, name, vendor, kind: "image", basic: true, desc, cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: from, u: "image" },
  variants: models.map(([v, l]) => ({ id: v, label: l })), modes: [M.text, M.i2i(4)],
  params: [P.aspect("size", AR_IMG, "1:1")],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size"]); if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: () => from,
});
add({
  id: "minimax-h3-image", name: "MiniMax H3 Image", vendor: "MiniMax", kind: "image", desc: "MiniMax's image model, up to 4K, with up to 16 reference images.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .02, u: "image" },
  variants: [{ id: "minimax-h3-image", label: "Standard" }, { id: "minimax-h3-image-highspeed", label: "Highspeed" }], modes: [M.text, M.i2i(16)],
  params: [P.aspect("aspect_ratio", ["1:1", "3:2", "2:3", "16:9", "9:16", "auto"], "1:1"), P.res("area", ["1K", "2K", "4K"], "1K"), P.count("n", 10, 1)],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio", "area"]); b.n = Number(c.p.n); if (c.mode === "ref") b.images = c.refs.image; return b; },
  price: (c) => .02 * Number(c.p.n),
});
basicImage("muse-image", "Muse Image", "Muse", [["muse-image", "Muse"]], "Very cheap image generation.", .005);
// reAPI docs: muse-image-2 (Dec 2026). content_filter defaults to false at reAPI; true adds an extra check of prompt and inputs.
add({
  id: "muse-image-2", name: "Muse Image 2", vendor: "Meta", kind: "image", badge: "New",
  desc: "Meta's newest image model: crisp text in images, edits and up to 10 reference images. 1K or 2K, very cheap.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .005, u: "image" },
  variants: [{ id: "muse-image-2", label: "2" }], modes: [M.text, M.i2i(10)],
  params: [P.aspect("aspect_ratio", ["auto", "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"], "auto"), P.res("resolution", ["1K", "2K"], "1K"), P.filter(false)],
  build(c) { const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio", "resolution"]); b.content_filter = !!c.p.content_filter; if (c.mode === "ref") b.image_urls = c.refs.image; return b; },
  price: (c) => (c.p.resolution === "2K" ? .008 : .005),
});

add({
  id: "nano-banana-3", name: "Nano Banana 3", vendor: "Google", kind: "image", badge: "New",
  desc: "Google's newest image model: 1K–8K, transparent PNGs, up to 14 references.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .023, u: "image" },
  variants: [{ id: "nano-banana-3", label: "Standard" }, { id: "nano-banana-3-official", label: "Official (billed by tokens)" }],
  modes: [M.text, M.i2i(14)],
  params: [
    P.aspect("aspect_ratio", ["auto", "1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9", "1:4", "4:1", "1:8", "8:1"], "auto"),
    P.res("resolution", ["1k", "2k", "4k", "8k"], "1k"),
    P.select("background", "Background", ["auto", "opaque", "transparent"], "auto"),
    P.select("thinking_level", "Thinking", ["minimal", "medium", "high"], "medium"),
    P.toggle("google_search", "Google Search grounding", false),
  ],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio", "resolution", "background", "thinking_level"]);
    if (c.p.google_search) b.google_search = true;
    if (c.mode === "ref") b.image_urls = c.refs.image;
    return b;
  },
  price: (c) => (c.variant === "nano-banana-3" ? .023 : null),
});
add({
  id: "qwen-image-2-1", name: "Qwen Image 2.1", vendor: "Alibaba", kind: "image", badge: "New",
  desc: "Text-to-image and editing with up to 10 references and transparent backgrounds, 1K/2K.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .02, u: "image" },
  variants: [{ id: "qwen-image-2.1", label: "2.1" }],
  modes: [M.text, M.i2i(10)],
  params: [P.aspect("aspect_ratio", ["1:1", "4:3", "3:4", "3:2", "2:3", "16:9", "9:16", "21:9", "9:21", "auto"], "1:1"), P.res("resolution", ["1K", "2K"], "1K"),
    P.select("background", "Background", ["opaque", "transparent"], "opaque"), P.toggle("enhance_prompt", "Prompt enhance", true), P.filter(true), P.seed()],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["aspect_ratio", "resolution", "background", "content_filter"]);
    b.enhance_prompt = !!c.p.enhance_prompt; put(b, "seed", num(c.p.seed));
    if (c.mode === "ref") b.image_urls = c.refs.image;
    return b;
  },
  price: (c) => (c.p.resolution === "2K" ? .04 : .02),
});
add({
  id: "flux-2-pro", name: "FLUX.2 Pro / Max", vendor: "Black Forest Labs", kind: "image",
  desc: "FLUX.2 with exact sizing up to 4 megapixels and up to 8 references.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .028, u: "image" },
  variants: [{ id: "flux-2-pro", label: "Pro" }, { id: "flux-2-max", label: "Max" }, { id: "flux-2-flex-std", label: "Flex" }],
  modes: [M.text, M.i2i(8)],
  params: [P.aspect("size", ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9", "9:21"], "1:1"), P.res("resolution", ["1MP", "2MP", "3MP", "4MP"], "2MP"),
    P.toggle("prompt_upsampling", "Prompt enhance", false), P.seed()],
  build(c) {
    const b = pick(c, { model: c.variant, prompt: c.prompt }, ["size", "resolution"]);
    if (c.p.prompt_upsampling) b.prompt_upsampling = true; put(b, "seed", num(c.p.seed));
    if (c.mode === "ref") b.image_urls = c.refs.image;
    return b;
  },
  price(c) {
    // only the documented prices; other tiers show no estimate rather than a guess
    const T = { "flux-2-pro": { "1MP": .028 }, "flux-2-max": { "1MP": .062, "4MP": .141 }, "flux-2-flex-std": { "1MP": .077, "4MP": .176 } };
    return (T[c.variant] || {})[c.p.resolution] ?? null;
  },
});

/* ======================================================================
 * OTHER PROVIDERS: models reAPI doesn't have (or has for more), using the user's own keys.
 * `provider` tells the app which connector sends the request; the key is set in Settings → Other providers.
 * ==================================================================== */
add({
  id: "krea-2", name: "Krea 2", vendor: "Krea", provider: "krea", kind: "image", badge: "Krea key",
  desc: "Krea's own image model: strong looks and styles. Turbo is cheapest, Large has the most detail.",
  cats: ["t2i", "i2i"], tagStyle: "plain", fromPrice: { v: .015, u: "image" },
  variants: [{ id: "krea-2/medium-turbo", label: "Turbo" }, { id: "krea-2/medium", label: "Medium" }, { id: "krea-2/large", label: "Large" }],
  modes: [M.text, M.i2i(1, "Image to image")],
  params: [
    P.aspect("aspect_ratio", ["1:1", "4:3", "3:2", "16:9", "2.35:1", "4:5", "3:4", "2:3", "9:16"], "1:1"),
    P.select("creativity", "Creativity", ["raw", "low", "medium", "high"], "low"),
    P.select("strength", "Change amount (image to image)", [{ v: "0.5", l: "Light" }, { v: "0.75", l: "Medium" }, { v: "0.9", l: "Strong" }, { v: "0.99", l: "Full" }], "0.75"),
    P.seed(),
  ],
  build(c) {
    const b = { model: c.variant, prompt: c.prompt, aspect_ratio: c.p.aspect_ratio, resolution: "1K", creativity: c.p.creativity };
    put(b, "seed", num(c.p.seed));
    if (c.mode === "ref") { b.image_url = c.refs.image[0]; b.strength = Number(c.p.strength); }
    return b;
  },
  price: (c) => ({ "krea-2/medium-turbo": .015, "krea-2/medium": .03, "krea-2/large": .06 })[c.variant],
});
const VIVIX_RATE = { "vivix-w1.2": [.005, .01, .015], "vivix-w1.2-auto": [.009, .019, .0285], "vivix-w1.2-fast": [.016, .03, .045], "vivix-w1.2-ultrafast": [.028, .04, .06] };
add({
  id: "vivix-w1-2", name: "Vivix W1.2", vendor: "Vivix", provider: "vivix", kind: "video", badge: "Vivix key",
  desc: "Very cheap, very fast video up to 2K (1440p), 5–15s. Standard is cheapest; Fast/Ultra Fast cost more but finish sooner.",
  cats: ["t2v", "i2v", "ref"], tagStyle: "plain", fromPrice: { v: .005, u: "s" },
  variants: [{ id: "vivix-w1.2", label: "Standard (cheapest)" }, { id: "vivix-w1.2-auto", label: "Auto" }, { id: "vivix-w1.2-fast", label: "Fast" }, { id: "vivix-w1.2-ultrafast", label: "Ultra Fast" }],
  modes: [M.text, M.frames(), M.ref(8, 4, 4)],
  params: [P.res("resolution", ["720p", "1080p", "1440p"], "720p"), P.aspect("aspect_ratio", ["16:9", "9:16", "1:1", "4:3", "3:4"], "16:9"), P.dur("duration", 5, 15, 5),
    P.toggle("pe_mode", "Prompt enhance", false), P.seed()],
  check(c) {
    if (c.mode === "ref") {
      const secs = c.refVideoSecs || 0;
      if (secs > 20) return "Vivix takes up to 20 seconds of reference video in total.";
    }
  },
  build(c) {
    const job = { prompt: c.prompt, duration: Number(c.p.duration), aspect_ratio: c.p.aspect_ratio, resolution: c.p.resolution };
    if (c.mode === "frames") { job.first_frame_image = c.slots.first; put(job, "last_frame_image", c.slots.last); }
    if (c.mode === "ref") {
      if (c.refs.image.length) job.ref_images = c.refs.image.map((url) => ({ url }));
      if (c.refs.audio.length) job.ref_audios = c.refs.audio.map((url) => ({ url }));
      if (c.refs.video.length) job.ref_videos = c.refs.video.map((url) => ({ url }));
    }
    const b = { model: c.variant, jobs: [job] };
    if (c.p.pe_mode) b.pe_mode = "enhanced";
    put(b, "seed", num(c.p.seed));
    return b;
  },
  price(c) {
    const tier = ["720p", "1080p", "1440p"].indexOf(c.p.resolution);
    let usd = VIVIX_RATE[c.variant][tier] * durOf(c);
    if (c.mode === "ref") {
      const n = c.refs.image.length; if (n) usd += .015 + Math.max(0, n - 5) * .015;
      if (c.refs.video.length) usd += [.06, .09, .12][tier] * (c.refVideoSecs || 0);
      if (c.refs.audio.length) usd += .003 * 2;
    }
    return usd;
  },
});
// ---------- categories (WaveSpeed-style organisation) ----------
const CATEGORIES = [
  { id: "all-video", kind: "video", label: "All video" },
  { id: "t2v", kind: "video", label: "Text to Video" },
  { id: "i2v", kind: "video", label: "Image to Video" },
  { id: "ref", kind: "video", label: "Reference & Characters" },
  { id: "edit", kind: "video", label: "Edit & Extend" },
  { id: "motion", kind: "video", label: "Motion Control" },
  { id: "upscale", kind: "video", label: "Upscale" },
  { id: "all-image", kind: "image", label: "All images" },
  { id: "t2i", kind: "image", label: "Text to Image" },
  { id: "i2i", kind: "image", label: "Edit & Reference" },
];

// ---------- tag conversion (@image1 -> model's own syntax) ----------
const TAG_STYLES = {
  plain: (k, n) => `${cap(k)} ${n}`,
  atspace: (k, n) => `@${cap(k)} ${n}`,
  at: (k, n) => `@${cap(k)}${n}`,
  bracket: (k, n) => `[${cap(k)} ${n}]`,
  picture: (k, n) => `<${k === "image" ? "Picture" : cap(k)} ${n}>`,
};
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

window.HUB_MODELS = MODELS;
window.HUB_CATEGORIES = CATEGORIES;
window.HUB_TAG_STYLES = TAG_STYLES;
})();
