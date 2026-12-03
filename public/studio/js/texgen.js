// =====================================================================
//  BE スタジオ … テクスチャ自動生成（マイクラ風のドット素材・陰影・色かえ）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { FACES, faceRegions, regionRect, getPx, setPx, texSync, texScale, allCubes, makeTexture } from "./model.js";
import { hexToRgb, rgbToHsl, hslToRgb, shade, mixRgb, rng, makeNoise, clamp } from "./util.js";
import { drawFace } from "./skin.js";

export const MATERIALS = [
  { id: "flat", name: "ベタぬり", color: "#5aa0e0" }, { id: "soft", name: "やわらか", color: "#e8a77a" },
  { id: "stone", name: "石", color: "#8b8b8b" }, { id: "cobble", name: "丸石", color: "#7d7d7d" }, { id: "brick", name: "レンガ", color: "#a0523c" },
  { id: "planks", name: "木の板", color: "#a8834e" }, { id: "log", name: "木の皮", color: "#6b5134" }, { id: "dirt", name: "土", color: "#866043" },
  { id: "grass", name: "草ブロック", color: "#69a842" }, { id: "sand", name: "砂", color: "#dbcf8e" }, { id: "leaves", name: "葉っぱ", color: "#3f8f2f" },
  { id: "flower", name: "花", color: "#e0457b" }, { id: "metal", name: "金属", color: "#b9c0c8" }, { id: "gold", name: "金", color: "#f2c230" },
  { id: "crystal", name: "宝石", color: "#4fd6d0" }, { id: "ore", name: "鉱石", color: "#3fd6a0" }, { id: "wool", name: "布・毛糸", color: "#e9e9e9" },
  { id: "leather", name: "革", color: "#8a5a35" }, { id: "fur", name: "毛皮", color: "#c8a27a" }, { id: "scales", name: "うろこ", color: "#3f9f6f" },
  { id: "slime", name: "スライム", color: "#78c850" }, { id: "ice", name: "氷", color: "#9fd0f5" }, { id: "water", name: "水", color: "#3f6fe0" },
  { id: "lava", name: "溶岩・光る", color: "#ff8a1a" }, { id: "glass", name: "ガラス", color: "#cfe9f5" }, { id: "checker", name: "チェック柄", color: "#e74c3c" },
  { id: "stripes", name: "しま模様", color: "#3498db" }, { id: "dots", name: "水玉", color: "#ff8fb1" },
];
export const matById = (id) => MATERIALS.find((m) => m.id === id) || MATERIALS[0];

// 1 ピクセルの色（x, y は面の中の位置、w, h は面の大きさ）
function matPixel(id, x, y, w, h, c, N, R, face, P) {
  const s = (k) => shade(c, k), j = (amt) => (R() - 0.5) * amt;
  switch (id) {
    case "flat": return s(j(0.06));
    case "soft": return s(0.08 - (y / Math.max(1, h - 1)) * 0.18 + j(0.05));
    case "stone": { const n = N.fbm(x, y, 6, P); return s((n - 0.5) * 0.6 + (R() < 0.06 ? -0.25 : 0)); }
    case "cobble": {
      const cell = voronoi(x, y, P || 16, N), edge = cell.d2 - cell.d1 < 0.9;
      return edge ? s(-0.42) : s((cell.id - 0.5) * 0.45 + (N(x, y, 2, P) - 0.5) * 0.2);
    }
    case "brick": {
      const bh = 4, bw = 8, row = Math.floor(y / bh), off = row % 2 ? bw / 2 : 0, col = Math.floor((x + off) / bw);
      if (y % bh === bh - 1 || (x + off) % bw === bw - 1) return mixRgb(s(0.5), [200, 196, 186, 255], 0.6);
      return s((N.cell(col, row) - 0.5) * 0.3 + j(0.08));
    }
    case "planks": {
      const bh = 4, row = Math.floor(y / bh), seam = Math.floor(N.cell(row, 7) * w);
      if (y % bh === bh - 1) return s(-0.35);
      if (x === seam && row % 2) return s(-0.3);
      return s((N(x * 0.35, y * 2.5, 3, 0) - 0.5) * 0.3 + (N.cell(row, 3) - 0.5) * 0.15);
    }
    case "log": { const g = N(x * 2.4, y * 0.25, 2, 0); return s(g < 0.32 ? -0.38 : (g - 0.5) * 0.35 + j(0.06)); }
    case "dirt": return s((N.fbm(x, y, 4, P) - 0.5) * 0.4 + (R() < 0.1 ? 0.15 : R() < 0.08 ? -0.2 : 0));
    case "grass": {
      const dirt = hexToRgb("#866043");
      if (face === "up") return s((N.fbm(x, y, 3, P) - 0.5) * 0.45 + j(0.1));
      if (face === "down") return shade(dirt, (N.fbm(x, y, 4, P) - 0.5) * 0.4);
      const edge = 3 + Math.floor(N.cell(x, 11) * 2.5);
      return y < edge ? s(j(0.25) - 0.05) : shade(dirt, (N.fbm(x, y, 4, P) - 0.5) * 0.4 + j(0.08));
    }
    case "sand": return s((N(x, y, 2, P) - 0.5) * 0.18 + j(0.1));
    case "leaves": { if (R() < 0.12) return [0, 0, 0, 0]; const n = N.fbm(x, y, 3, P); return s((n - 0.5) * 0.7 + (R() < 0.12 ? 0.2 : 0)); }
    case "flower": {
      const cx = w / 2 - 0.5, stem = Math.abs(x - cx) < 0.6 && y > h * 0.45;
      const head = Math.hypot(x - cx, y - h * 0.3) < Math.max(1.5, w * 0.2);
      if (head) return Math.hypot(x - cx, y - h * 0.3) < 1 ? [250, 220, 70, 255] : s(j(0.2));
      if (stem) return [70, 140, 50, 255];
      if ((Math.abs(x - cx - 1.5) < 1 || Math.abs(x - cx + 1.5) < 1) && Math.abs(y - h * 0.65) < 1) return [90, 165, 60, 255];
      return [0, 0, 0, 0];
    }
    case "metal": {
      const b = x === 0 || y === 0 || x === w - 1 || y === h - 1, rivet = w > 5 && h > 5 && (x === 1 || x === w - 2) && (y === 1 || y === h - 2);
      if (rivet) return s(0.35);
      if (b) return s(x === 0 || y === 0 ? 0.25 : -0.35);
      return s((N(x * 0.3, y * 3, 2, 0) - 0.5) * 0.12 + ((x + y) % 7 === 0 ? 0.12 : 0));
    }
    case "gold": { const b = x === 0 || y === 0 || x === w - 1 || y === h - 1; if (b) return s(x === 0 || y === 0 ? 0.35 : -0.35); return s(((x + y) % 5 === 0 ? 0.3 : 0) + (N(x, y, 2, P) - 0.5) * 0.15); }
    case "crystal": { const band = Math.floor((x + y) / 3) % 3; return R() < 0.04 ? [255, 255, 255, 255] : s([0.25, 0, -0.25][band] + j(0.06)); }
    case "ore": { const st = hexToRgb("#8b8b8b"); const n = N(x, y, 2, P); if (n > 0.72) return s(n > 0.85 ? 0.3 : 0); return shade(st, (N.fbm(x, y, 6, P) - 0.5) * 0.5); }
    case "wool": return s((N(x, y, 2, P) - 0.5) * 0.18 + ((x % 2) ^ (y % 2) ? -0.05 : 0.03));
    case "leather": { const st = w > 5 && h > 5 && (x === 1 || x === w - 2 || y === 1 || y === h - 2) && (x + y) % 2 === 0; return st ? s(0.3) : s((N(x, y, 2, P) - 0.5) * 0.2 + j(0.06)); }
    case "fur": { const n = N(x * 1.8, y * 0.4, 2, 0); return s((n - 0.5) * 0.45 + (R() < 0.08 ? 0.2 : 0)); }
    case "scales": { const row = Math.floor(y / 2), off = row % 2 ? 1.5 : 0, lx = ((x + off) % 3) - 1, ly = y % 2; return lx === -1 || (ly === 1 && lx !== 0) ? s(-0.3) : s(ly === 0 ? 0.12 : 0); }
    case "slime": { const b = x === 0 || y === 0 || x === w - 1 || y === h - 1; if (b) return s(-0.2); return s((N(x, y, 3, P) - 0.5) * 0.3 + (x < w * 0.3 && y < h * 0.3 ? 0.18 : 0)); }
    case "ice": return s(((x - y + 64) % 6 === 0 ? 0.3 : 0) + (N(x, y, 3, P) - 0.5) * 0.15);
    case "water": return s(Math.sin((x + y * 0.5) * 0.9) * 0.12 + (N(x, y, 3, P) - 0.5) * 0.25);
    case "lava": { const n = N.fbm(x, y, 4, P); return n > 0.62 ? mixRgb(s(0.3), [255, 240, 140, 255], 0.5) : s((n - 0.5) * 0.6); }
    case "glass": { const b = x === 0 || y === 0 || x === w - 1 || y === h - 1; if (b) return s(0.1); if ((x === 2 && y === 2) || (x === 3 && y === 2) || (x === 2 && y === 3)) return [255, 255, 255, 200]; return [0, 0, 0, 0]; }
    case "checker": { const sz = Math.max(1, Math.round(Math.min(w, h) / 4)); return (Math.floor(x / sz) + Math.floor(y / sz)) % 2 ? s(-0.3) : s(0.15); }
    case "stripes": return Math.floor(y / 2) % 2 ? s(0.2) : s(-0.15);
    case "dots": return (x % 4 === 1 && y % 4 === 1) || (x % 4 === 3 && y % 4 === 3) ? [250, 250, 250, 255] : s(j(0.05));
  }
  return c.slice();
}
function voronoi(x, y, P, N) {
  const cs = 4; let d1 = 1e9, d2 = 1e9, id = 0;
  const gx = Math.floor(x / cs), gy = Math.floor(y / cs), G = Math.max(1, Math.round(P / cs));
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = gx + i, cy = gy + j, wx = ((cx % G) + G) % G, wy = ((cy % G) + G) % G;
    const px = cx * cs + N.cell(wx, wy) * cs, py = cy * cs + N.cell(wy + 31, wx + 17) * cs, d = Math.hypot(px - x, py - y);
    if (d < d1) { d2 = d1; d1 = d; id = N.cell(wx + 5, wy + 9); } else if (d < d2) d2 = d;
  }
  return { d1, d2, id };
}

// 四角（画像のピクセル）に素材をぬる
export function fillRect(tex, R, matId, opts = {}) {
  const c = hexToRgb(opts.color || matById(matId).color), N = makeNoise(opts.seed || 7), Rn = rng(opts.seed || 7);
  const k = opts.k || 1, W = Math.max(1, Math.round(R.w / k)), H = Math.max(1, Math.round(R.h / k));
  const fk = opts.face === "up" ? 0.07 : opts.face === "down" ? -0.18 : 0;
  for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) {
    const gx = Math.floor(x / k), gy = Math.floor(y / k);
    let col = matPixel(matId, gx, gy, W, H, c, N, Rn, opts.face, opts.tile ? W : 0);
    if (!col) continue;
    if (opts.depth && col[3]) col = shade(col, fk + (opts.face !== "up" && opts.face !== "down" ? 0.04 - (gy / Math.max(1, H - 1)) * 0.12 : 0));
    if (opts.outline && col[3] && (gx === 0 || gy === 0 || gx === W - 1 || gy === H - 1) && W > 2 && H > 2) col = shade(col, -0.22);
    if (opts.keepAlpha) { const o = getPx(tex, R.x + x, R.y + y); if (!o || !o[3]) continue; }
    setPx(tex, R.x + x, R.y + y, col);
  }
}
export function paintCube(p, cube, matId, opts = {}) {
  const k = texScale(p), R = faceRegions(cube);
  FACES.forEach((f, i) => {
    const r = R[f]; if (!r) return;
    fillRect(p.tex, regionRect(r, k), matId, { ...opts, k, face: f, seed: (opts.seed || 7) + i * 13 + hashId(cube.id) });
  });
}
const hashId = (s) => { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return Math.abs(x) % 1000; };

// 新しいモデルの仮の色（パーツごとに色を変え、頭には顔をかく）
const PALETTE = ["#4f8fd8", "#e8a77a", "#6cc24a", "#e85d5d", "#f2c230", "#9b6be0", "#3fbfbf", "#e88fb5", "#8b8b8b", "#a8834e"];
export function templateTexture(p, opts = {}) {
  const base = opts.color, mat = opts.mat;
  let i = 0;
  const boneColor = new Map();
  for (const { bone, cube } of allCubes(p)) {
    if (!boneColor.has(bone.id)) boneColor.set(bone.id, base ? shade(hexToRgb(base), ((boneColor.size % 3) - 1) * 0.12) : hexToRgb(PALETTE[i++ % PALETTE.length]));
    const m = cube.mat || mat || "soft";
    // 素材が決まっていて色の指定がないときは、その素材の色（金属なら灰色）を使う
    const col = cube.color || (cube.mat || (mat && !base) ? matById(m).color : null);
    const c = col ? hexToRgb(col) : boneColor.get(bone.id);
    paintCube(p, cube, m, { color: rgbHex(c), depth: true, outline: m === "soft" || m === "flat", tile: true, seed: opts.seed || 3 });
    if (cube.face) drawFace(p, faceRegions(cube).north, cube.face === "animal" ? "animal" : cube.face, "#2a2a2a");
  }
  texSync(p.tex);
}
const rgbHex = (c) => "#" + [c[0], c[1], c[2]].map((v) => (v | 0).toString(16).padStart(2, "0")).join("");

// 名前から自動で色をぬる（おまかせ着色）
const NAME_RULES = [
  [/eye|目/i, "flat", "#ffffff"], [/beak|くちばし|nose|鼻/i, "flat", "#f39c12"], [/leaf|leaves|葉/i, "leaves"], [/wood|plank|table|chair|木|板/i, "planks"],
  [/log|trunk|幹/i, "log"], [/stone|rock|石|岩/i, "stone"], [/metal|iron|armor|sword|blade|鉄|剣/i, "metal"], [/gold|crown|金|王冠/i, "gold"],
  [/gem|crystal|diamond|宝石/i, "crystal"], [/glass|ガラス/i, "glass"], [/lamp|light|fire|lava|glow|光|火/i, "lava"], [/water|水/i, "water"],
  [/ice|氷/i, "ice"], [/slime/i, "slime"], [/hair|fur|tail|毛|しっぽ/i, "fur"], [/scale|dragon|fish|うろこ/i, "scales"], [/cloth|cape|shirt|服|布/i, "wool"],
  [/boot|shoe|belt|靴/i, "leather"], [/grass|草/i, "grass"], [/sand|砂/i, "sand"],
];
export function autoColorByName(p, opts = {}) {
  let n = 0;
  for (const { bone, cube } of allCubes(p)) {
    const name = `${cube.name || ""} ${bone.name}`;
    const rule = NAME_RULES.find((r) => r[0].test(name));
    if (!rule) continue;
    paintCube(p, cube, rule[1], { color: rule[2] || matById(rule[1]).color, depth: true, tile: true, seed: opts.seed || 5 }); n++;
  }
  texSync(p.tex);
  return n;
}

// 陰影（上は明るく・下は暗く）／ふちどり／ざらざら
export function autoShade(p, cubes, amt = 1) {
  const k = texScale(p);
  for (const cube of cubes) {
    const R = faceRegions(cube);
    for (const f of FACES) {
      const r = R[f]; if (!r) continue;
      const q = regionRect(r, k), H = q.h / k;
      for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) {
        const c = getPx(p.tex, q.x + x, q.y + y); if (!c || !c[3]) continue;
        const gy = Math.floor(y / k);
        let s = f === "up" ? 0.06 : f === "down" ? -0.16 : 0.06 - (gy / Math.max(1, H - 1)) * 0.2;
        if (f !== "up" && f !== "down" && gy === Math.floor(H) - 1) s -= 0.06;
        setPx(p.tex, q.x + x, q.y + y, shade(c, s * amt));
      }
    }
  }
  texSync(p.tex);
}
export function outlineFaces(p, cubes, amt = 0.25) {
  const k = texScale(p);
  for (const cube of cubes) {
    const R = faceRegions(cube);
    for (const f of FACES) {
      const r = R[f]; if (!r) continue;
      const q = regionRect(r, k); if (q.w < 3 * k || q.h < 3 * k) continue;
      for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) {
        if (!(x < k || y < k || x >= q.w - k || y >= q.h - k)) continue;
        const c = getPx(p.tex, q.x + x, q.y + y); if (c && c[3]) setPx(p.tex, q.x + x, q.y + y, shade(c, -amt));
      }
    }
  }
  texSync(p.tex);
}
export function addNoise(p, rect, amt = 0.08, seed = 9) {
  const R = rng(seed), t = p.tex, q = rect || { x: 0, y: 0, w: t.w, h: t.h };
  for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) {
    const c = getPx(t, x, y); if (!c || !c[3]) continue;
    const f = 1 + (R() - 0.5) * 2 * amt;
    setPx(t, x, y, [clamp(c[0] * f, 0, 255) | 0, clamp(c[1] * f, 0, 255) | 0, clamp(c[2] * f, 0, 255) | 0, c[3]]);
  }
  texSync(t);
}
// 色合い・あざやかさ・明るさを変える（rect がないときは全体）
export function adjustHSL(t, src, rect, dh, ds, dl) {
  const q = rect || { x: 0, y: 0, w: t.w, h: t.h };
  for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) {
    const i = (y * t.w + x) * 4, d = src;
    if (!d[i + 3]) continue;
    const [hh, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
    const o = hslToRgb(hh + dh, clamp(s * (1 + ds), 0, 1), clamp(l + dl * (dl > 0 ? 1 - l : l), 0, 1));
    setPx(t, x, y, [o[0], o[1], o[2], d[i + 3]]);
  }
  texSync(t);
}
export function replaceColor(t, from, to, tol = 24, rect) {
  const q = rect || { x: 0, y: 0, w: t.w, h: t.h }; let n = 0;
  for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) {
    const c = getPx(t, x, y); if (!c || !c[3]) continue;
    const d = Math.abs(c[0] - from[0]) + Math.abs(c[1] - from[1]) + Math.abs(c[2] - from[2]);
    if (d <= tol) {
      const dv = [c[0] - from[0], c[1] - from[1], c[2] - from[2]];   // 少しの明るさのちがいは残す
      setPx(t, x, y, [clamp(to[0] + dv[0], 0, 255), clamp(to[1] + dv[1], 0, 255), clamp(to[2] + dv[2], 0, 255), c[3]]); n++;
    }
  }
  texSync(t);
  return n;
}
export function avgColor(t) {
  let r = 0, g = 0, b = 0, n = 0; const d = t.img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return n ? [r / n, g / n, b / n].map(Math.round) : [128, 128, 128];
}
// 単体のテクスチャ（ブロック・アイテム用の絵）
export function standalone(matId, size, opts = {}) {
  const t = makeTexture(size, size);
  const k = size / 16;
  fillRect(t, { x: 0, y: 0, w: size, h: size }, matId, { ...opts, k: Math.max(1, k * (opts.detail ? 0.5 : 1)), tile: true });
  texSync(t);
  return t;
}
// 透明なところを、まわりの色でうめる（スキンの内側の穴）
export function fillHoles(p, rects) {
  const t = p.tex;
  for (const q of rects) {
    let guard = 0, changed = true;
    while (changed && guard++ < 64) {
      changed = false;
      for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) {
        const c = getPx(t, x, y); if (c && c[3] === 255) continue;
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => { const xx = x + dx, yy = y + dy; return xx >= q.x && yy >= q.y && xx < q.x + q.w && yy < q.y + q.h ? getPx(t, xx, yy) : null; }).filter((v) => v && v[3] === 255);
        if (nb.length) { setPx(t, x, y, nb[0]); changed = true; }
      }
    }
    for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) { const c = getPx(t, x, y); if (!c || c[3] < 255) setPx(t, x, y, [128, 128, 128, 255]); }
  }
  texSync(t);
}
