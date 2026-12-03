// =====================================================================
//  BE スタジオ … 共通の小さな道具（DOM・色・乱数・ノイズ・ファイル）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// h("div", {class:"x", onclick: fn}, "text", child, [more]) … DOM を作る
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
      else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
      else if (k === "html") e.innerHTML = v;
      else if (k in e && typeof v !== "string" && k !== "list") e[k] = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
  }
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else e.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  kids.forEach(add);
  return e;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const r4 = (n) => Math.round(n * 10000) / 10000;
export const snap = (v, s) => (s > 0 ? Math.round(v / s) * s : v);
export function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3); }
export function uuid() {
  if (crypto && crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const x = [...b].map((v) => v.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
export const clone = (o) => JSON.parse(JSON.stringify(o));
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ---- 識別子（a-z 0-9 _ だけ） ----
export function sanitizeId(s, fallback = "my_model") {
  let t = String(s || "").toLowerCase().normalize("NFKC").replace(/[\s\-.]+/g, "_").replace(/[^a-z0-9_]/g, "").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
  if (!t) t = fallback;
  if (/^[0-9]/.test(t)) t = "m_" + t;
  return t.slice(0, 40);
}

// ---- 色 ----
export function hexToRgb(hex) {
  let s = String(hex || "").replace("#", "").trim();
  if (s.length === 3) s = s.split("").map((c) => c + c).join("");
  const n = parseInt(s.slice(0, 6), 16);
  const a = s.length >= 8 ? parseInt(s.slice(6, 8), 16) : 255;
  if (isNaN(n)) return [255, 255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, isNaN(a) ? 255 : a];
}
export function rgbToHex(c) { return "#" + [c[0], c[1], c[2]].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join(""); }
export function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let hh = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) hh = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) hh = (b - r) / d + 2;
    else hh = (r - g) / d + 4;
    hh *= 60;
  }
  return [hh, s, l];
}
export function hslToRgb(hh, s, l) {
  hh = ((hh % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0]; else if (hh < 120) [r, g, b] = [x, c, 0]; else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c]; else if (hh < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
// ドット絵らしい明るさ変化（暗い色は青むらさき寄り・明るい色は黄色寄りに少しずらす）
export function shade(c, k) {
  const [hh, s, l] = rgbToHsl(c[0], c[1], c[2]);
  let nh = hh;
  if (s > 0.06) {
    const target = k < 0 ? 245 : 55;
    let d = target - hh; if (d > 180) d -= 360; if (d < -180) d += 360;
    nh = hh + d * Math.min(Math.abs(k), 1) * 0.18;
  }
  const ns = clamp(s * (k < 0 ? 1 + 0.15 * -k : 1 - 0.25 * k), 0, 1);
  const nl = clamp(l + k * (k < 0 ? l : 1 - l) * 0.9, 0, 1);
  const o = hslToRgb(nh, ns, nl);
  if (c.length > 3) o.push(c[3]);
  return o;
}
export function mul(c, f) { return [clamp(Math.round(c[0] * f), 0, 255), clamp(Math.round(c[1] * f), 0, 255), clamp(Math.round(c[2] * f), 0, 255), c[3] == null ? 255 : c[3]]; }
export function mixRgb(a, b, t) { return [Math.round(lerp(a[0], b[0], t)), Math.round(lerp(a[1], b[1], t)), Math.round(lerp(a[2], b[2], t)), Math.round(lerp(a[3] ?? 255, b[3] ?? 255, t))]; }
export function ramp(c, n = 7) { const out = []; for (let i = 0; i < n; i++) out.push(shade(c, lerp(-0.62, 0.62, i / (n - 1)))); return out; }

// ---- 乱数（同じ seed なら同じ結果） ----
export function rng(seed) {
  let a = seed >>> 0 || 1;
  return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hashStr(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }

// ---- 値ノイズ（period を入れると、ふちがつながる＝タイルにできる） ----
export function makeNoise(seed) {
  const hsh = (x, y) => { let v = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed | 0, 982451653); v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  const sm = (t) => t * t * (3 - 2 * t);
  function n(x, y, scale = 4, period = 0) {
    const fx = x / scale, fy = y / scale;
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy);
    const P = period ? Math.max(1, Math.round(period / scale)) : 0;
    const w = (v) => (P ? ((v % P) + P) % P : v);
    const a = hsh(w(ix), w(iy)), b = hsh(w(ix + 1), w(iy)), c = hsh(w(ix), w(iy + 1)), d = hsh(w(ix + 1), w(iy + 1));
    return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
  }
  n.fbm = (x, y, scale = 8, period = 0, oct = 3) => { let s = 0, amp = 1, tot = 0, sc = scale; for (let o = 0; o < oct; o++) { s += n(x, y, Math.max(1, sc), period) * amp; tot += amp; amp *= 0.5; sc /= 2; } return s / tot; };
  n.cell = (x, y) => hsh(x, y);
  return n;
}

// ---- ファイル ----
export function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export function readFile(file, as = "text") {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error);
    if (as === "buffer") fr.readAsArrayBuffer(file); else if (as === "dataurl") fr.readAsDataURL(file); else fr.readAsText(file);
  });
}
export function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("画像を読みこめませんでした")); im.src = src; });
}
export function canvasToBytes(cv) {
  return new Promise((res) => cv.toBlob((b) => b.arrayBuffer().then((ab) => res(new Uint8Array(ab))), "image/png"));
}
export function bytesToDataURL(bytes, mime = "image/png") {
  let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
}
export function b64(bytes) { return bytesToDataURL(bytes).split(",")[1]; }
export const isTouch = () => matchMedia("(pointer: coarse)").matches;
export const jsonStr = (o) => JSON.stringify(o, null, 2);
