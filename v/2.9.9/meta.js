// Embed "how this was made" info (prompt, model, settings) inside saved PNG, JPEG and MP4 files.
// PNG  -> iTXt chunks (Description, Comment, Software, parameters)
// JPEG -> EXIF ImageDescription / Software / XPComment / XPTitle (shown by Windows in Properties > Details)
// MP4  -> moov/udta/meta/ilst ©nam, ©cmt, desc, ©too (shown by Windows and most players)
// Every function returns the original buffer unchanged if the file isn't in the expected shape.
"use strict";

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

const MARK = "100AI Hub";
function texts(info) {
  const settings = info.settings && Object.keys(info.settings).length ? JSON.stringify(info.settings) : "";
  const prompt = String(info.prompt || "").trim();
  const head = [info.model ? "Model: " + info.model : "", info.created ? "Made: " + new Date(info.created).toISOString().slice(0, 16).replace("T", " ") : ""].filter(Boolean).join(" · ");
  const comment = [prompt ? "Prompt: " + prompt : "", head, settings ? "Settings: " + settings : "", "Made with " + MARK].filter(Boolean).join("\n");
  return { prompt, comment, settings, title: prompt.slice(0, 120) || info.model || MARK, software: MARK + (info.version ? " " + info.version : "") };
}

// ---------------------------------------------------------------- PNG
function embedPng(buf, info) {
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return buf;
  const t = texts(info);
  const chunk = (key, value) => {
    const data = Buffer.concat([Buffer.from(key, "latin1"), Buffer.from([0, 0, 0, 0, 0]), Buffer.from(value, "utf8")]); // keyword\0 compression(0,0) lang\0 transkw\0 text
    const type = Buffer.from("iTXt", "latin1");
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
    return Buffer.concat([len, type, data, crc]);
  };
  // drop any earlier 100AI Hub chunks, then insert ours before IEND
  const parts = []; let off = 8;
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString("latin1", off + 4, off + 8), end = off + 12 + len;
    if (end > buf.length) return buf;
    const isOurs = type === "iTXt" && /^(Description|Comment|Software|parameters|Title)\0/.test(buf.toString("latin1", off + 8, Math.min(off + 8 + 20, end)));
    if (type === "IEND") {
      const add = [chunk("Title", t.title), chunk("Description", t.prompt || t.title), chunk("Comment", t.comment), chunk("Software", t.software)];
      if (t.prompt) add.push(chunk("parameters", t.prompt + (info.model ? "\nModel: " + info.model : "")));
      return Buffer.concat([buf.subarray(0, 8), ...parts, ...add, buf.subarray(off)]);
    }
    if (!isOurs) parts.push(buf.subarray(off, end));
    off = end;
  }
  return buf;
}

// ---------------------------------------------------------------- JPEG (EXIF APP1)
function exifSegment(t) {
  // Little-endian TIFF with IFD0 entries: ImageDescription(0x010E) Software(0x0131) XPTitle(0x9C9B) XPComment(0x9C9C)
  const ascii = (s) => Buffer.from(String(s).replace(/[^\x20-\x7e\n]/g, "?") + "\0", "latin1");
  const ucs2 = (s) => Buffer.from(String(s) + "\0", "utf16le");
  const entries = [[0x010e, 2, ascii(t.comment)], [0x0131, 2, ascii(t.software)], [0x9c9b, 1, ucs2(t.title)], [0x9c9c, 1, ucs2(t.comment)]].sort((a, b) => a[0] - b[0]);
  const ifdSize = 2 + entries.length * 12 + 4;
  let dataOff = 8 + ifdSize; const head = Buffer.alloc(8 + ifdSize); const blobs = [];
  head.write("II", 0, "latin1"); head.writeUInt16LE(42, 2); head.writeUInt32LE(8, 4); head.writeUInt16LE(entries.length, 8);
  entries.forEach(([tag, type, val], i) => {
    const p = 10 + i * 12; head.writeUInt16LE(tag, p); head.writeUInt16LE(type, p + 2); head.writeUInt32LE(val.length, p + 4);
    if (val.length <= 4) { val.copy(head, p + 8); } else { head.writeUInt32LE(dataOff, p + 8); blobs.push(val); dataOff += val.length; if (dataOff % 2) { blobs.push(Buffer.alloc(1)); dataOff++; } }
  });
  head.writeUInt32LE(0, 10 + entries.length * 12);
  const tiff = Buffer.concat([head, ...blobs]);
  const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  if (body.length + 2 > 0xffff) return null;
  const seg = Buffer.alloc(4); seg.writeUInt16BE(0xffe1, 0); seg.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([seg, body]);
}
function embedJpeg(buf, info) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const t = texts(info);
  let ex = exifSegment(t);
  if (!ex) ex = exifSegment({ ...t, comment: t.comment.slice(0, 8000) });
  if (!ex) return buf;
  // remove existing APP1 Exif segments (provider EXIF carries nothing we need), keep everything else
  const out = [buf.subarray(0, 2)]; let off = 2; let inserted = false;
  while (off + 4 <= buf.length && buf[off] === 0xff) {
    const marker = buf[off + 1];
    if (marker === 0xda || marker === 0xd9) break; // start of scan: rest is image data
    const len = buf.readUInt16BE(off + 2); const end = off + 2 + len; if (end > buf.length) return buf;
    const isExif = marker === 0xe1 && buf.toString("latin1", off + 4, off + 10) === "Exif\0\0";
    if (!inserted && marker !== 0xe0) { out.push(ex); inserted = true; } // after JFIF APP0 if present
    if (!isExif) out.push(buf.subarray(off, end));
    off = end;
  }
  if (!inserted) out.push(ex);
  out.push(buf.subarray(off));
  return Buffer.concat(out);
}

// ---------------------------------------------------------------- MP4 / MOV
function box(type, ...payload) { const body = Buffer.concat(payload); const h = Buffer.alloc(8); h.writeUInt32BE(body.length + 8); h.write(type, 4, "latin1"); return Buffer.concat([h, body]); }
function ilstItem(type, text) {
  const v = Buffer.from(String(text), "utf8");
  const dataHead = Buffer.alloc(8); dataHead.writeUInt32BE(1, 0); // type 1 = UTF-8, locale 0
  return box(type, box("data", dataHead, v));
}
function readBoxes(buf, start, end) {
  const out = []; let p = start;
  while (p + 8 <= end) {
    let size = buf.readUInt32BE(p); const type = buf.toString("latin1", p + 4, p + 8); let hdr = 8;
    if (size === 1) { if (p + 16 > end) return null; size = Number(buf.readBigUInt64BE(p + 8)); hdr = 16; } else if (size === 0) size = end - p;
    if (size < hdr || p + size > end) return null;
    out.push({ type, off: p, size, hdr }); p += size;
  }
  return p === end ? out : null;
}
function shiftOffsets(moov, delta) { // add delta to every stco/co64 chunk offset inside a moov buffer
  const CONT = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf"]); let ok = true;
  (function walk(s, e) {
    const list = readBoxes(moov, s, e); if (!list) { ok = false; return; }
    for (const b of list) {
      if (!ok) return;
      if (CONT.has(b.type)) walk(b.off + b.hdr, b.off + b.size);
      else if (b.type === "stco") { const n = moov.readUInt32BE(b.off + b.hdr + 4); for (let i = 0; i < n; i++) { const q = b.off + b.hdr + 8 + i * 4; const v = moov.readUInt32BE(q) + delta; if (v > 0xffffffff) { ok = false; return; } moov.writeUInt32BE(v, q); } }
      else if (b.type === "co64") { const n = moov.readUInt32BE(b.off + b.hdr + 4); for (let i = 0; i < n; i++) { const q = b.off + b.hdr + 8 + i * 8; moov.writeBigUInt64BE(moov.readBigUInt64BE(q) + BigInt(delta), q); } }
    }
  })(8, moov.length);
  return ok;
}
function embedMp4(buf, info) {
  const top = readBoxes(buf, 0, buf.length);
  if (!top || !top.length || top[0].type !== "ftyp") return buf;
  const mi = top.findIndex((b) => b.type === "moov"); if (mi < 0 || top[mi].hdr !== 8) return buf;
  const mdatAfter = top.some((b, i) => b.type === "mdat" && i > mi);
  const t = texts(info);
  const hdlr = box("hdlr", Buffer.from([0, 0, 0, 0, 0, 0, 0, 0]), Buffer.from("mdir", "latin1"), Buffer.from("appl", "latin1"), Buffer.alloc(9));
  const ilst = box("ilst", ilstItem("\xa9nam", t.title), ilstItem("\xa9cmt", t.comment), ilstItem("desc", (t.prompt || t.title).slice(0, 4000)), ilstItem("\xa9too", t.software));
  const meta = box("meta", Buffer.alloc(4), hdlr, ilst);
  const moovB = top[mi]; const inner = readBoxes(buf, moovB.off + 8, moovB.off + moovB.size); if (!inner) return buf;
  // rebuild moov: keep children except an old udta that we replace (keeping its non-meta children)
  const kids = []; let udtaKids = [];
  for (const b of inner) {
    const slice = buf.subarray(b.off, b.off + b.size);
    if (b.type === "udta" && b.hdr === 8) { const u = readBoxes(buf, b.off + 8, b.off + b.size); if (!u) return buf; udtaKids = u.filter((x) => x.type !== "meta").map((x) => buf.subarray(x.off, x.off + x.size)); }
    else kids.push(Buffer.from(slice));
  }
  const newMoov = box("moov", ...kids, box("udta", ...udtaKids, meta));
  const delta = newMoov.length - moovB.size;
  if (mdatAfter && delta !== 0 && !shiftOffsets(newMoov, delta)) return buf;
  return Buffer.concat([buf.subarray(0, moovB.off), newMoov, buf.subarray(moovB.off + moovB.size)]);
}

function embedInfo(buf, ext, info) {
  try {
    const e = String(ext || "").toLowerCase();
    if (e === "png") return embedPng(buf, info);
    if (e === "jpg" || e === "jpeg") return embedJpeg(buf, info);
    if (e === "mp4" || e === "mov" || e === "m4v") return embedMp4(buf, info);
  } catch {}
  return buf;
}

module.exports = { embedInfo, embedPng, embedJpeg, embedMp4, crc32 };
