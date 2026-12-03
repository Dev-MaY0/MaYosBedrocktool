// =====================================================================
//  BE スタジオ … モデルのデータ（ボーン・立方体・UV・テンプレート・チェック）
//  座標はファイルと同じ「統合版の座標」で持つ。画面に出すときだけ X を反転する
//  （Blockbench と同じ変換: 位置 x → -x、回転 [x, y, z] → [-x, -y, z]、順番 ZYX）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { M4, V3 } from "./math3d.js";
import { uid, clone, clamp, sanitizeId, loadImage, r4 } from "./util.js";

export const FACES = ["north", "east", "south", "west", "up", "down"];
export const FACE_JP = { north: "前", south: "後ろ", east: "右", west: "左", up: "上", down: "下" };
const D2R = Math.PI / 180;

// ---------------------------------------------------------------- 作る
export function newCube(o = {}) {
  return {
    id: uid(), name: o.name || "", origin: [...(o.origin || [0, 0, 0])], size: [...(o.size || [4, 4, 4])],
    uv: o.uv ? [...o.uv] : [0, 0], faces: o.faces ? clone(o.faces) : null, inflate: o.inflate || 0, mirror: !!o.mirror,
    pivot: o.pivot ? [...o.pivot] : null, rotation: o.rotation ? [...o.rotation] : [0, 0, 0], visible: true,
    overlay: !!o.overlay, mat: o.mat || null, face: o.face || null, color: o.color || null,
  };
}
export function newBone(o = {}) {
  return { id: uid(), name: o.name || "bone", parent: o.parent || null, pivot: [...(o.pivot || [0, 0, 0])], rotation: [...(o.rotation || [0, 0, 0])], mirror: !!o.mirror, visible: true, cubes: (o.cubes || []).map(newCube) };
}
export function newProject(kind = "entity", name = "マイモデル") {
  return {
    v: 1, pid: uid(), kind, name, ident: sanitizeId(name, (kind === "block" ? "block_" : kind === "skin" ? "skin_" : "mob_") + uid().slice(0, 5)), ns: "mayo",
    geomW: 64, geomH: 64, tex: makeTexture(64, 64), bones: [], anims: [], slim: false, autoUV: true,
    meta: { author: "", desc: "", packs: null },
    settings: { behavior: "wander", health: 20, speed: 0.25, damage: 3, scale: 1, fireproof: false, hardness: 1.5, light: 0, sound: "stone", pbr: false, metal: 0, rough: 0.8 },
    created: Date.now(), updated: Date.now(),
  };
}

// ---------------------------------------------------------------- テクスチャ
export function makeTexture(w, h) {
  const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  return { w, h, canvas, ctx, img: ctx.createImageData(w, h), ver: 1 };
}
export function texSync(t) { t.ctx.putImageData(t.img, 0, 0); t.ver++; }
export function texFromSource(src, w, h) {
  const t = makeTexture(w || src.width, h || src.height);
  t.ctx.imageSmoothingEnabled = false;
  t.ctx.drawImage(src, 0, 0, t.w, t.h);
  t.img = t.ctx.getImageData(0, 0, t.w, t.h); t.ver++;
  return t;
}
export function texClone(t) { const n = makeTexture(t.w, t.h); n.img.data.set(t.img.data); texSync(n); return n; }
export function texResize(t, w, h, mode = "keep") {
  const n = makeTexture(w, h); n.ctx.imageSmoothingEnabled = false;
  if (mode === "scale") n.ctx.drawImage(t.canvas, 0, 0, w, h); else n.ctx.drawImage(t.canvas, 0, 0);
  n.img = n.ctx.getImageData(0, 0, w, h); n.ver++;
  return n;
}
export function getPx(t, x, y) { if (x < 0 || y < 0 || x >= t.w || y >= t.h) return null; const i = (y * t.w + x) * 4, d = t.img.data; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; }
export function setPx(t, x, y, c) { if (x < 0 || y < 0 || x >= t.w || y >= t.h) return; const i = (y * t.w + x) * 4, d = t.img.data; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] == null ? 255 : c[3]; }
export const texScale = (p) => p.tex.w / p.geomW;

// ---------------------------------------------------------------- UV
export function boxDims(c) { return [Math.max(0, Math.floor(c.size[0] + 1e-6)), Math.max(0, Math.floor(c.size[1] + 1e-6)), Math.max(0, Math.floor(c.size[2] + 1e-6))]; }
export function boxRegions(c) {
  const [u, v] = c.uv || [0, 0], [w, hh, d] = boxDims(c);
  return {
    east: { u, v: v + d, w: d, h: hh }, north: { u: u + d, v: v + d, w, h: hh }, west: { u: u + d + w, v: v + d, w: d, h: hh },
    south: { u: u + 2 * d + w, v: v + d, w, h: hh }, up: { u: u + d, v, w, h: d }, down: { u: u + d + w, v, w, h: d },
  };
}
export function boxSize(c) { const [w, hh, d] = boxDims(c); return [Math.max(1, 2 * (d + w)), Math.max(1, d + hh)]; }
// 面ごとの UV の四角（{u, v, w, h}・幅がマイナス＝左右反転）
export function faceRegions(c) {
  if (c.faces) { const R = {}; for (const f of FACES) R[f] = c.faces[f] ? { ...c.faces[f] } : null; return R; }
  const R = boxRegions(c);
  if (c.mirror) { const e = R.east; R.east = R.west; R.west = e; for (const f of FACES) { const r = R[f]; r.u += r.w; r.w = -r.w; } }
  return R;
}
export function regionPixel(r, s, t, k = 1) {
  s = clamp(s, 0, 0.999999); t = clamp(t, 0, 0.999999);
  const fx = (r.u + s * r.w) * k, fy = (r.v + t * r.h) * k;
  return [r.w >= 0 ? Math.floor(fx) : Math.ceil(fx) - 1, r.h >= 0 ? Math.floor(fy) : Math.ceil(fy) - 1];
}
export function regionRect(r, k = 1) {
  const x0 = Math.round(Math.min(r.u, r.u + r.w) * k), x1 = Math.round(Math.max(r.u, r.u + r.w) * k);
  const y0 = Math.round(Math.min(r.v, r.v + r.h) * k), y1 = Math.round(Math.max(r.v, r.v + r.h) * k);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export function pixelST(r, px, py, k = 1) { return [((px + 0.5) / k - r.u) / (r.w || 1), ((py + 0.5) / k - r.v) / (r.h || 1)]; }
export const inRect = (R, x, y) => x >= R.x && y >= R.y && x < R.x + R.w && y < R.y + R.h;
// 画像のピクセル → どのパーツのどの面か
export function pixelOwner(p, px, py, filter) {
  const k = texScale(p);
  for (const { bone, cube } of allCubes(p)) {
    if (filter && !filter(bone, cube)) continue;
    const R = faceRegions(cube);
    for (const f of FACES) { const r = R[f]; if (!r || !r.w || !r.h) continue; if (inRect(regionRect(r, k), px, py)) return { bone, cube, face: f, region: r }; }
  }
  return null;
}

// ---------------------------------------------------------------- 面の形（画面の座標）
const FSEL = {
  north: { tl: [1, 1, 0], tr: [0, 1, 0], bl: [1, 0, 0], n: [0, 0, -1] },
  south: { tl: [0, 1, 1], tr: [1, 1, 1], bl: [0, 0, 1], n: [0, 0, 1] },
  east: { tl: [1, 1, 1], tr: [1, 1, 0], bl: [1, 0, 1], n: [1, 0, 0] },
  west: { tl: [0, 1, 0], tr: [0, 1, 1], bl: [0, 0, 0], n: [-1, 0, 0] },
  up: { tl: [1, 1, 1], tr: [0, 1, 1], bl: [1, 1, 0], n: [0, 1, 0] },
  down: { tl: [1, 0, 1], tr: [0, 0, 1], bl: [1, 0, 0], n: [0, -1, 0] },
};
export function faceBasis(face, box) {
  const f = FSEL[face];
  const pick = (s) => [s[0] ? box.max[0] : box.min[0], s[1] ? box.max[1] : box.min[1], s[2] ? box.max[2] : box.min[2]];
  const tl = pick(f.tl), tr = pick(f.tr), bl = pick(f.bl);
  return { tl, ex: V3.sub(tr, tl), ey: V3.sub(bl, tl), n: f.n };
}
export function facePoint(face, box, s, t) { const b = faceBasis(face, box); return V3.add(b.tl, V3.add(V3.scale(b.ex, s), V3.scale(b.ey, t))); }
export function faceST(face, box, pt) {
  const b = faceBasis(face, box), d = V3.sub(pt, b.tl);
  return [V3.dot(d, b.ex) / (V3.dot(b.ex, b.ex) || 1), V3.dot(d, b.ey) / (V3.dot(b.ey, b.ey) || 1)];
}
export function cubeBox(c) {
  const i = c.inflate || 0, [ox, oy, oz] = c.origin, [sx, sy, sz] = c.size;
  return { min: [-(ox + sx) - i, oy - i, oz - i], max: [-ox + i, oy + sy + i, oz + sz + i] };
}
export function cubeCenter(c) { return [c.origin[0] + c.size[0] / 2, c.origin[1] + c.size[1] / 2, c.origin[2] + c.size[2] / 2]; }
export function rotMat(r) { return M4.eulerZYX(-r[0] * D2R, -r[1] * D2R, r[2] * D2R); }
const hasRot = (r) => r && (r[0] || r[1] || r[2]);
export function cubeLocal(c) {
  if (!hasRot(c.rotation)) return null;
  const pv = c.pivot || cubeCenter(c), p = [-pv[0], pv[1], pv[2]];
  return M4.mul(M4.trans(p[0], p[1], p[2]), M4.mul(rotMat(c.rotation), M4.trans(-p[0], -p[1], -p[2])));
}

// ---------------------------------------------------------------- ボーン
export function orderedBones(p) {
  const ids = new Set(p.bones.map((b) => b.id)), out = [], seen = new Set();
  const visit = (b, depth) => {
    if (seen.has(b.id)) return; seen.add(b.id); b._depth = depth; out.push(b);
    for (const c of p.bones) if (c.parent === b.id) visit(c, depth + 1);
  };
  for (const b of p.bones) if (!b.parent || !ids.has(b.parent)) visit(b, 0);
  for (const b of p.bones) if (!seen.has(b.id)) visit(b, 0);
  return out;
}
export const boneById = (p, id) => p.bones.find((b) => b.id === id) || null;
export const boneByName = (p, n) => p.bones.find((b) => b.name === n) || null;
export function allCubes(p) { const o = []; for (const b of orderedBones(p)) for (const c of b.cubes) o.push({ bone: b, cube: c }); return o; }
export function findCube(p, id) { for (const b of p.bones) for (const c of b.cubes) if (c.id === id) return { bone: b, cube: c }; return null; }
export function descendants(p, bone) { const out = []; const walk = (b) => { for (const c of p.bones) if (c.parent === b.id) { out.push(c); walk(c); } }; walk(bone); return out; }
export function isAncestor(p, a, b) { let x = b; for (let i = 0; x && i < 200; i++) { if (x.parent === a.id) return true; x = boneById(p, x.parent); } return false; }

// pose: Map(boneId → {rot, pos, scl}) … アニメの値（統合版の座標）
export function boneMatrices(p, pose) {
  const out = new Map();
  for (const b of orderedBones(p)) {
    const par = b.parent ? out.get(b.parent) : null, ps = pose && pose.get(b.id);
    const pv = [-b.pivot[0], b.pivot[1], b.pivot[2]];
    let rot = b.rotation, pos = [0, 0, 0], scl = [1, 1, 1];
    if (ps) { rot = [rot[0] + ps.rot[0], rot[1] + ps.rot[1], rot[2] + ps.rot[2]]; pos = [-ps.pos[0], ps.pos[1], ps.pos[2]]; scl = ps.scl; }
    let m = M4.trans(pv[0] + pos[0], pv[1] + pos[1], pv[2] + pos[2]);
    if (hasRot(rot)) m = M4.mul(m, rotMat(rot));
    if (scl[0] !== 1 || scl[1] !== 1 || scl[2] !== 1) m = M4.mul(m, M4.scale(scl[0], scl[1], scl[2]));
    m = M4.mul(m, M4.trans(-pv[0], -pv[1], -pv[2]));
    out.set(b.id, par ? M4.mul(par, m) : m);
  }
  return out;
}
export function cubeWorld(mats, bone, cube) { const bm = mats.get(bone.id) || M4.ident(), l = cubeLocal(cube); return l ? M4.mul(bm, l) : bm; }

export function computeBounds(p, filter) {
  const mats = boneMatrices(p, null);
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], any = false;
  for (const { bone, cube } of allCubes(p)) {
    if (filter && !filter(bone, cube)) continue;
    const W = cubeWorld(mats, bone, cube), b = cubeBox(cube);
    for (let i = 0; i < 8; i++) {
      const q = M4.pt(W, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);
      for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], q[a]); mx[a] = Math.max(mx[a], q[a]); }
      any = true;
    }
  }
  return any ? { min: mn, max: mx } : null;   // 画面の座標（x は反転）
}
export function visibleBounds(p) {
  const b = computeBounds(p);
  if (!b) return { w: 1, h: 1, off: [0, 0.5, 0] };
  const ext = Math.max(Math.abs(b.min[0]), Math.abs(b.max[0]), Math.abs(b.min[2]), Math.abs(b.max[2]));
  const bottom = Math.min(0, b.min[1]);
  const w = Math.ceil(((ext * 2) / 16) * 1.5 * 10 + 5) / 10, hh = Math.ceil(((b.max[1] - bottom) / 16) * 1.5 * 10 + 5) / 10;
  return { w, h: hh, off: [0, r4(hh / 2 + bottom / 16 - 0.25), 0] };
}

// ---------------------------------------------------------------- 名前
export function mirrorName(n) {
  let out = n, changed = false;
  for (const [a, b] of [["left", "right"], ["Left", "Right"], ["LEFT", "RIGHT"], ["左", "右"]]) {
    if (out.includes(a) || out.includes(b)) { out = out.split(a).map((s) => s.split(b).join("\u0000")).join(b).split("\u0000").join(a); changed = true; }
  }
  if (!changed) {
    if (/(^|_)l$/i.test(n)) out = n.replace(/l$/, "r").replace(/L$/, "R");
    else if (/(^|_)r$/i.test(n)) out = n.replace(/r$/, "l").replace(/R$/, "L");
  }
  return out;
}
export function uniqueBoneName(p, base, except) {
  base = String(base || "bone").trim() || "bone";
  const taken = new Set(p.bones.filter((b) => b !== except).map((b) => b.name));
  if (!taken.has(base)) return base;
  const m = base.match(/^(.*?)(\d+)$/), stem = m ? m[1] : base;
  for (let i = m ? +m[2] + 1 : 2; i < 9999; i++) if (!taken.has(stem + i)) return stem + i;
  return base + "_" + uid().slice(0, 4);
}

// ---------------------------------------------------------------- 動かす・反転
export function moveBoneDeep(p, bone, d) {
  const all = [bone, ...descendants(p, bone)];
  for (const b of all) {
    for (let a = 0; a < 3; a++) b.pivot[a] = r4(b.pivot[a] + d[a]);
    for (const c of b.cubes) { for (let a = 0; a < 3; a++) { c.origin[a] = r4(c.origin[a] + d[a]); if (c.pivot) c.pivot[a] = r4(c.pivot[a] + d[a]); } }
  }
}
export function mirrorCubeData(c) {
  const n = newCube(c);
  n.origin[0] = r4(-(c.origin[0] + c.size[0]));
  if (c.pivot) n.pivot[0] = r4(-c.pivot[0]);
  n.rotation = [c.rotation[0], -c.rotation[1], -c.rotation[2]];
  n.name = mirrorName(c.name || "");
  if (c.faces) {   // 1 面ずつの UV: 左右を入れかえて、横に反転
    const F = {};
    for (const f of FACES) { const sf = f === "east" ? "west" : f === "west" ? "east" : f; const r = c.faces[sf]; F[f] = r ? { u: r.u + r.w, v: r.v, w: -r.w, h: r.h } : null; }
    n.faces = F;
  }
  return n;
}

// ---------------------------------------------------------------- UV を自動でならべる（絵はついてくる）
export function snapRegions(p) { const m = new Map(); for (const { cube } of allCubes(p)) m.set(cube.id, cube.faces ? null : boxRegions(cube)); return m; }
const pow2 = (n) => { let v = 16; while (v < n) v *= 2; return v; };
function packBox(p) {
  const items = [];
  let y0 = 0;
  for (const { cube } of allCubes(p)) {
    if (cube.faces) { for (const f of FACES) { const r = cube.faces[f]; if (r) y0 = Math.max(y0, Math.ceil(Math.max(r.v, r.v + r.h))); } }
    else { const [w, hh] = boxSize(cube); items.push({ cube, w, h: hh }); }
  }
  items.sort((a, b) => b.h - a.h || b.w - a.w);
  let best = null;
  for (const W of [16, 32, 64, 128, 256, 512, 1024]) {
    if (items.some((it) => it.w > W)) continue;
    let x = 0, y = y0, sh = 0; const pos = [];
    for (const it of items) { if (x + it.w > W) { x = 0; y += sh; sh = 0; } pos.push([x, y]); x += it.w; sh = Math.max(sh, it.h); }
    const H = pow2(Math.max(y + sh, y0, 16));
    if (H > 1024) continue;
    const score = Math.max(W, H) * 1e6 + W * H;
    if (!best || score < best.score) best = { score, W, H, pos };
  }
  if (!best) best = { W: 1024, H: 1024, pos: items.map(() => [0, 0]) };
  items.forEach((it, i) => { it.cube.uv = best.pos[i]; });
  return { W: best.W, H: best.H };
}
function cubeRects(c) {
  if (c.faces) return FACES.map((f) => c.faces[f]).filter(Boolean).map((r) => regionRect(r));
  const [w, hh] = boxSize(c); return [{ x: c.uv[0], y: c.uv[1], w, h: hh }];
}
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function placeFree(p, cube, others) {
  const [w, hh] = boxSize(cube);
  for (let H = p.geomH; H <= 1024; H *= 2) {
    const W = Math.max(p.geomW, pow2(w));
    for (let y = 0; y + hh <= H; y++) for (let x = 0; x + w <= W; x++) {
      const r = { x, y, w, h: hh };
      if (!others.some((o) => hit(o, r))) { cube.uv = [x, y]; return { W, H }; }
    }
  }
  cube.uv = [0, 0]; return { W: p.geomW, H: p.geomH };
}
// snap … 変える前の UV（snapRegions）／ copies … Map(新しい立方体の id → {from: もとの id, mirror})
// src … 絵をコピーしてくる元（ドラッグ中は、ドラッグを始めたときの絵）
export function relayout(p, snap, copies, src) {
  let W = p.geomW, H = p.geomH;
  if (p.autoUV) ({ W, H } = packBox(p));
  else {
    const rects = [];
    for (const { cube } of allCubes(p)) if (snap.has(cube.id)) rects.push(...cubeRects(cube));
    for (const { cube } of allCubes(p)) {
      if (snap.has(cube.id) || cube.faces) continue;
      const r = placeFree({ ...p, geomW: W, geomH: H }, cube, rects);
      W = Math.max(W, r.W); H = Math.max(H, r.H); rects.push(...cubeRects(cube));
    }
  }
  return remapTexture(p, snap, W, H, copies, src);
}
function copyRect(src, s, dst, d, flip) {
  if (s.w <= 0 || s.h <= 0 || d.w <= 0 || d.h <= 0) return;
  const c = dst.ctx; c.save(); c.imageSmoothingEnabled = false;
  if (flip) { c.translate(d.x + d.w, d.y); c.scale(-1, 1); c.drawImage(src.canvas, s.x, s.y, s.w, s.h, 0, 0, d.w, d.h); }
  else c.drawImage(src.canvas, s.x, s.y, s.w, s.h, d.x, d.y, d.w, d.h);
  c.restore();
}
function remapTexture(p, snap, W, H, copies, src) {
  const old = src || p.tex, k = old.w / (src ? src._geomW || p.geomW : p.geomW), nt = makeTexture(Math.round(W * k), Math.round(H * k));
  const fresh = [];
  if (!p.autoUV) { nt.ctx.drawImage(old.canvas, 0, 0); }   // 自動でならべないときは、ほかの絵もそのまま残す
  for (const { cube } of allCubes(p)) {
    if (cube.faces) { for (const f of FACES) { const r = cube.faces[f]; if (r) { const R = regionRect(r, k); copyRect(old, R, nt, R); } } continue; }
    const nr = boxRegions(cube), or = snap.get(cube.id), cp = copies && copies.get(cube.id);
    if (or) { for (const f of FACES) copyRect(old, regionRect(or[f], k), nt, regionRect(nr[f], k)); }
    else if (cp && snap.get(cp.from)) {
      const sr = snap.get(cp.from);
      for (const f of FACES) { const sf = cp.mirror ? (f === "east" ? "west" : f === "west" ? "east" : f) : f; copyRect(old, regionRect(sr[sf], k), nt, regionRect(nr[f], k), cp.mirror); }
    } else fresh.push(cube);
  }
  nt.img = nt.ctx.getImageData(0, 0, nt.w, nt.h); nt.ver = old.ver + 1;
  p.tex = nt; p.geomW = W; p.geomH = H;
  return fresh;   // 絵がない新しい立方体（あとで色をぬる）
}
// 新しい立方体をシンプルな色でぬる（そのままだと透明で見えないため）
export function fillCubeFlat(p, cube, rgb) {
  const k = texScale(p), R = faceRegions(cube), t = p.tex;
  const mulc = (f) => [Math.min(255, rgb[0] * f) | 0, Math.min(255, rgb[1] * f) | 0, Math.min(255, rgb[2] * f) | 0, 255];
  for (const f of FACES) {
    const r = R[f]; if (!r) continue;
    const q = regionRect(r, k), base = f === "up" ? 1.08 : f === "down" ? 0.78 : 1;
    for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) {
      const edge = x === 0 || y === 0 || x === q.w - 1 || y === q.h - 1;
      setPx(t, q.x + x, q.y + y, mulc(base * (edge && q.w > 2 && q.h > 2 ? 0.82 : 1) * (1 - (y / Math.max(1, q.h)) * 0.12)));
    }
  }
}

// ---------------------------------------------------------------- 形のテンプレート（立方体の組み合わせ）
export const SHAPES = [
  { id: "cylinder", name: "円柱（ドット）", icon: "🥫", params: { d: 8, h: 8 } },
  { id: "cylinder_smooth", name: "円柱（なめらか）", icon: "⚪", params: { d: 8, h: 8, n: 4 } },
  { id: "sphere", name: "球（ドット）", icon: "🔴", params: { d: 8 } },
  { id: "cone", name: "円すい", icon: "🔺", params: { d: 8, h: 8 } },
  { id: "pyramid", name: "ピラミッド", icon: "🔼", params: { d: 8 } },
  { id: "stairs", name: "階段", icon: "🪜", params: { d: 8, h: 8, n: 4 } },
  { id: "ring", name: "輪っか", icon: "⭕", params: { d: 10, h: 2 } },
  { id: "plate", name: "板", icon: "▭", params: { d: 8, h: 1 } },
];
function discRuns(d) {   // 直径 d の円を、X の列ごとの [x, z0, z1] にする（同じ幅の列はまとめる）
  const r = d / 2, cols = [];
  for (let ix = 0; ix < d; ix++) {
    const xc = ix + 0.5 - r; let n = 0;
    for (let iz = 0; iz < d; iz++) { const zc = iz + 0.5 - r; if (xc * xc + zc * zc <= r * r + 0.01) n++; }
    cols.push(n);
  }
  const runs = [];
  for (let ix = 0; ix < d; ix++) {
    const n = cols[ix]; if (!n) continue;
    const last = runs[runs.length - 1];
    if (last && last.n === n && last.x1 === ix) last.x1 = ix + 1; else runs.push({ x0: ix, x1: ix + 1, n });
  }
  return runs.map((q) => ({ x: q.x0 - r, w: q.x1 - q.x0, z: -q.n / 2, dz: q.n }));
}
export function makeShape(id, o) {
  const d = Math.max(1, Math.round(o.d || 8)), hh = Math.max(1, Math.round(o.h || 8)), out = [];
  if (id === "cylinder") for (const q of discRuns(d)) out.push({ origin: [q.x, 0, q.z], size: [q.w, hh, q.dz] });
  else if (id === "cylinder_smooth") {
    const n = Math.max(2, Math.round(o.n || 4)), a = d / 2, s = r4(2 * a * Math.tan(Math.PI / (2 * n)));
    for (let i = 0; i < n; i++) out.push({ origin: [-s / 2, 0, -a], size: [s, hh, d], rotation: [0, r4((180 / n) * i), 0], pivot: [0, 0, 0] });
  } else if (id === "sphere") {
    let prev = null;
    for (let iy = 0; iy < d; iy++) {
      const yc = iy + 0.5 - d / 2, rr = Math.sqrt(Math.max(0, (d / 2) ** 2 - yc * yc));
      const dd = Math.max(1, Math.round(rr * 2)), key = dd;
      if (prev && prev.key === key) { prev.cubes.forEach((c) => (c.size[1] += 1)); continue; }
      const cubes = discRuns(dd).map((q) => ({ origin: [q.x, iy, q.z], size: [q.w, 1, q.dz] }));
      out.push(...cubes); prev = { key, cubes };
    }
  } else if (id === "cone") {
    const layers = Math.min(hh, d);
    for (let i = 0; i < layers; i++) {
      const dd = Math.max(1, Math.round(d * (1 - i / layers))), y0 = Math.round((i * hh) / layers), y1 = Math.round(((i + 1) * hh) / layers);
      for (const q of discRuns(dd)) out.push({ origin: [q.x, y0, q.z], size: [q.w, Math.max(1, y1 - y0), q.dz] });
    }
  } else if (id === "pyramid") {
    for (let i = 0; i * 2 < d; i++) { const w = d - i * 2; out.push({ origin: [-w / 2, i, -w / 2], size: [w, 1, w] }); }
  } else if (id === "stairs") {
    const n = Math.max(1, Math.round(o.n || 4)), sh = hh / n;
    for (let i = 0; i < n; i++) out.push({ origin: [-d / 2, r4(i * sh), r4(-d / 2 + (i * d) / n)], size: [d, r4(sh), r4(d - (i * d) / n)] });
  } else if (id === "ring") {
    const R = d / 2, ri = Math.max(0.5, R - Math.max(1, Math.round(d / 5)));
    for (let ix = 0; ix < d; ix++) {
      const xc = ix + 0.5 - R; let run = null;
      for (let iz = 0; iz <= d; iz++) {
        const zc = iz + 0.5 - R, rr = xc * xc + zc * zc, inside = iz < d && rr <= R * R + 0.01 && rr >= ri * ri - 0.01;
        if (inside && !run) run = iz; else if (!inside && run != null) { out.push({ origin: [ix - R, 0, run - R], size: [1, hh, iz - run] }); run = null; }
      }
    }
  } else out.push({ origin: [-d / 2, 0, -d / 2], size: [d, hh, d] });
  return out;
}

// ---------------------------------------------------------------- テンプレート
const B = (name, parent, pivot, cubes = [], extra = {}) => ({ name, parent, pivot, cubes, ...extra });
const C = (origin, size, extra = {}) => ({ origin, size, ...extra });
const ALL16 = { north: { u: 0, v: 0, w: 16, h: 16 }, south: { u: 0, v: 0, w: 16, h: 16 }, east: { u: 0, v: 0, w: 16, h: 16 }, west: { u: 0, v: 0, w: 16, h: 16 }, up: { u: 0, v: 0, w: 16, h: 16 }, down: { u: 0, v: 0, w: 16, h: 16 } };
const NS16 = { north: { u: 0, v: 0, w: 16, h: 16 }, south: { u: 0, v: 0, w: 16, h: 16 } };
export const TEMPLATES = {
  humanoid: { kind: "entity", name: "人型（プレイヤー型）", icon: "🧍", desc: "プレイヤーと同じ形。スキンの画像をそのまま使えます", tex: [64, 64], keepUV: true, color: "#4f8fd8",
    bones: [B("root", null, [0, 0, 0]), B("body", "root", [0, 24, 0], [C([-4, 12, -2], [8, 12, 4], { uv: [16, 16], color: "#4f8fd8" })]),
      B("head", "body", [0, 24, 0], [C([-4, 24, -4], [8, 8, 8], { uv: [0, 0], face: "normal", color: "#efc6a0" })]),
      B("rightArm", "body", [-5, 22, 0], [C([-8, 12, -2], [4, 12, 4], { uv: [40, 16], color: "#efc6a0" })]), B("leftArm", "body", [5, 22, 0], [C([4, 12, -2], [4, 12, 4], { uv: [32, 48], color: "#efc6a0" })]),
      B("rightLeg", "root", [-1.9, 12, 0], [C([-3.9, 0, -2], [4, 12, 4], { uv: [0, 16], color: "#3b4a6b" })]), B("leftLeg", "root", [1.9, 12, 0], [C([-0.1, 0, -2], [4, 12, 4], { uv: [16, 48], color: "#3b4a6b" })])] },
  chibi: { kind: "entity", name: "ちびキャラ", icon: "🧸", desc: "頭が大きいかわいい形", color: "#e88fb5",
    bones: [B("root", null, [0, 0, 0]), B("body", "root", [0, 12, 0], [C([-3, 6, -2], [6, 6, 4], { color: "#e88fb5" })]), B("head", "body", [0, 12, 0], [C([-5, 12, -5], [10, 10, 10], { face: "anime", color: "#f3d2b3" })]),
      B("rightArm", "body", [-4, 11.5, 0], [C([-5, 6, -1], [2, 6, 2], { color: "#f3d2b3" })]), B("leftArm", "body", [4, 11.5, 0], [C([3, 6, -1], [2, 6, 2], { color: "#f3d2b3" })]),
      B("rightLeg", "root", [-1.5, 6, 0], [C([-3, 0, -1.5], [3, 6, 3], { color: "#6a5a8a" })]), B("leftLeg", "root", [1.5, 6, 0], [C([0, 0, -1.5], [3, 6, 3], { color: "#6a5a8a" })])] },
  quadruped: { kind: "entity", name: "四足（どうぶつ）", icon: "🐷", desc: "ブタ・イヌのような 4 本足", color: "#e8a77a",
    bones: [B("root", null, [0, 0, 0]), B("body", "root", [0, 10, 0], [C([-5, 8, -7], [10, 8, 14])]),
      B("head", "body", [0, 14, -7], [C([-4, 11, -14], [8, 8, 7], { face: "animal" }), C([-2, 11, -15], [4, 3, 1], { name: "nose" })]),
      B("leg0", "root", [-3, 8, 5], [C([-5, 0, 3], [4, 8, 4])]), B("leg1", "root", [3, 8, 5], [C([1, 0, 3], [4, 8, 4])]),
      B("leg2", "root", [-3, 8, -5], [C([-5, 0, -7], [4, 8, 4])]), B("leg3", "root", [3, 8, -5], [C([1, 0, -7], [4, 8, 4])]),
      B("tail", "body", [0, 15, 7], [C([-1, 10, 7], [2, 5, 2])])] },
  bird: { kind: "entity", name: "鳥（飛ぶ）", icon: "🐦", desc: "羽ばたける鳥", color: "#f2d24b",
    bones: [B("root", null, [0, 0, 0]), B("body", "root", [0, 6, 0], [C([-3, 3, -4], [6, 6, 8])]),
      B("head", "body", [0, 8, -4], [C([-2, 8, -7], [4, 5, 4], { face: "bird" }), C([-1, 9, -9], [2, 2, 2], { name: "beak", color: "#f39c12" })]),
      B("leftWing", "body", [3, 9, -2], [C([3, 4, -3], [1, 5, 6])]), B("rightWing", "body", [-3, 9, -2], [C([-4, 4, -3], [1, 5, 6])]),
      B("rightLeg", "root", [-1.5, 3, 0], [C([-2, 0, -1], [1, 3, 1], { color: "#f39c12" })]), B("leftLeg", "root", [1.5, 3, 0], [C([1, 0, -1], [1, 3, 1], { color: "#f39c12" })]),
      B("tail", "body", [0, 7, 4], [C([-2, 6, 4], [4, 1, 3])])] },
  slime: { kind: "entity", name: "スライム", icon: "🟩", desc: "ぷるぷるの四角", color: "#6cc24a",
    bones: [B("root", null, [0, 0, 0]), B("body", "root", [0, 0, 0], [C([-8, 0, -8], [16, 16, 16], { face: "slime", mat: "slime" })])] },
  ghost: { kind: "entity", name: "おばけ（浮く）", icon: "👻", desc: "ふわふわ浮くキャラ", color: "#e9eef5",
    bones: [B("root", null, [0, 0, 0]), B("body", "root", [0, 12, 0], [C([-5, 6, -5], [10, 14, 10], { face: "ghost" }), C([-5, 4, -5], [2, 2, 10], { name: "hem1" }), C([-1, 4, -5], [2, 2, 10], { name: "hem2" }), C([3, 4, -5], [2, 2, 10], { name: "hem3" })]),
      B("rightArm", "body", [-5, 16, 0], [C([-7, 12, -1], [2, 4, 2])]), B("leftArm", "body", [5, 16, 0], [C([5, 12, -1], [2, 4, 2])])] },
  blank: { kind: "entity", name: "空っぽ", icon: "⬜", desc: "ゼロから作る", color: "#9aa0a7", bones: [B("root", null, [0, 0, 0], [C([-4, 0, -4], [8, 8, 8])])] },

  block_full: { kind: "block", name: "フルブロック（1 枚の絵）", icon: "🧱", desc: "16×16 の絵 1 枚を全部の面に", tex: [16, 16], keepUV: true, autoUV: false, mat: "stone",
    bones: [B("block", null, [0, 0, 0], [C([-8, 0, -8], [16, 16, 16], { faces: ALL16 })])] },
  block_box: { kind: "block", name: "フルブロック（6 面ちがう絵）", icon: "📦", desc: "面ごとに好きな絵をかける", mat: "planks", bones: [B("block", null, [0, 0, 0], [C([-8, 0, -8], [16, 16, 16])])] },
  block_slab: { kind: "block", name: "ハーフブロック", icon: "▬", desc: "高さが半分", mat: "stone", bones: [B("block", null, [0, 0, 0], [C([-8, 0, -8], [16, 8, 16])])] },
  block_stairs: { kind: "block", name: "階段", icon: "🪜", desc: "階段の形", mat: "planks", bones: [B("block", null, [0, 0, 0], [C([-8, 0, -8], [16, 8, 16]), C([-8, 8, 0], [16, 8, 8])])] },
  block_table: { kind: "block", name: "テーブル", icon: "🪑", desc: "家具の例", mat: "planks",
    bones: [B("block", null, [0, 0, 0], [C([-8, 13, -8], [16, 3, 16], { name: "top" }), C([-7, 0, -7], [2, 13, 2], { name: "leg" }), C([5, 0, -7], [2, 13, 2], { name: "leg" }), C([-7, 0, 5], [2, 13, 2], { name: "leg" }), C([5, 0, 5], [2, 13, 2], { name: "leg" })])] },
  block_lamp: { kind: "block", name: "ランプ", icon: "🏮", desc: "光るブロックの例", mat: "metal", light: 14,
    bones: [B("block", null, [0, 0, 0], [C([-4, 0, -4], [8, 2, 8], { name: "base" }), C([-3, 2, -3], [6, 8, 6], { name: "glass", mat: "lava" }), C([-4, 10, -4], [8, 2, 8], { name: "top" })])] },
  block_cross: { kind: "block", name: "草・花（クロス）", icon: "🌷", desc: "ななめの 2 枚の板", tex: [16, 16], keepUV: true, autoUV: false, mat: "flower",
    bones: [B("block", null, [0, 0, 0], [C([-8, 0, 0], [16, 16, 0], { faces: NS16, rotation: [0, 45, 0], pivot: [0, 0, 0] }), C([-8, 0, 0], [16, 16, 0], { faces: NS16, rotation: [0, -45, 0], pivot: [0, 0, 0] })])] },
  block_blank: { kind: "block", name: "空っぽ", icon: "⬜", desc: "ゼロから作る", bones: [B("block", null, [0, 0, 0], [C([-4, 0, -4], [8, 8, 8])])] },
};
// テンプレートからボーンを作る（親の名前 → id）
export function bonesFromTemplate(list) {
  const byName = new Map(), out = [];
  for (const t of list) { const b = newBone({ name: t.name, pivot: t.pivot, rotation: t.rotation, cubes: t.cubes }); byName.set(t.name, b); out.push(b); }
  list.forEach((t, i) => { if (t.parent && byName.has(t.parent)) out[i].parent = byName.get(t.parent).id; });
  return out;
}

// ---------------------------------------------------------------- チェック
export function validate(p) {
  const out = [], cubes = allCubes(p), k = texScale(p);
  if (!cubes.length) out.push({ lv: "error", msg: "パーツ（立方体）が 1 つもありません。" });
  const seen = new Map();
  for (const b of p.bones) seen.set(b.name, (seen.get(b.name) || 0) + 1);
  for (const [n, c] of seen) if (c > 1) out.push({ lv: "error", msg: `ボーンの名前「${n}」が ${c} つあります。同じ名前だとゲームで正しく動きません。`, fix: "renameDup", fixLabel: "名前を自動で直す" });
  if (p.bones.some((b) => !/^[A-Za-z0-9_.\-]+$/.test(b.name))) out.push({ lv: "warn", msg: "ボーンの名前に、英数字と _ 以外の文字があります（日本語の名前はアニメが動かないことがあります）。", fix: "renameAscii", fixLabel: "英語の名前にする" });
  let outside = false, overlap = false, empty = 0;
  const rects = [];
  for (const { cube } of cubes) {
    if (cube.size.some((s) => s < 0)) out.push({ lv: "error", msg: `「${cube.name || "立方体"}」のサイズがマイナスです。` });
    const R = faceRegions(cube);
    for (const f of FACES) {
      const r = R[f]; if (!r) continue;
      const q = regionRect(r);
      if (q.x < 0 || q.y < 0 || q.x + q.w > p.geomW + 1e-6 || q.y + q.h > p.geomH + 1e-6) outside = true;
    }
    if (!cube.faces && !cube.mirror) rects.push({ id: cube.id, ...cubeRects(cube)[0] });
    if (!cube.overlay && p.kind !== "skin") {
      let anyFace = false, solid = false;
      for (const f of FACES) {
        const r = R[f]; if (!r || !r.w || !r.h) continue; anyFace = true;
        const q = regionRect(r, k);
        for (let y = q.y; y < q.y + q.h && !solid; y++) for (let x = q.x; x < q.x + q.w; x++) { const c = getPx(p.tex, x, y); if (c && c[3] > 0) { solid = true; break; } }
        if (solid) break;
      }
      if (anyFace && !solid) empty++;
    }
  }
  for (let i = 0; i < rects.length && !overlap; i++) for (let j = i + 1; j < rects.length; j++) if (hit(rects[i], rects[j])) { overlap = true; break; }
  if (outside) out.push({ lv: "error", msg: "テクスチャ（絵）からはみ出ているパーツがあります。", fix: "repack", fixLabel: "UV を自動で整理" });
  if (overlap && p.kind !== "skin") out.push({ lv: "warn", msg: "UV（絵の場所）が重なっているパーツがあります。同じ絵が 2 か所に出ます。", fix: "repack", fixLabel: "UV を自動で整理" });
  if (empty) out.push({ lv: "warn", msg: `色がぬられていない（透明で見えない）パーツが ${empty} 個あります。`, fix: "fillEmpty", fixLabel: "仮の色をぬる" });
  const b = computeBounds(p);
  if (b) {
    const w = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]), hh = b.max[1] - b.min[1];
    if (p.kind === "block") {
      if (b.min[0] < -15.01 || b.max[0] > 15.01 || b.min[2] < -15.01 || b.max[2] > 15.01 || b.min[1] < -0.01 || b.max[1] > 30.01)
        out.push({ lv: "error", msg: "ブロックは 30×30×30 ドット（まん中から ±15・高さ 0〜30）の中に入れる必要があります。" });
    } else if (w > 64 || hh > 80) out.push({ lv: "info", msg: `大きなモデルです（約 ${(w / 16).toFixed(1)}×${(hh / 16).toFixed(1)} ブロック）。当たり判定は自動で合わせます。` });
  }
  if (cubes.length > 400) out.push({ lv: "warn", msg: `立方体が ${cubes.length} 個あります。多いとゲームが重くなります。` });
  if (p.kind === "skin") {
    let holes = 0;
    for (const { cube } of cubes) {
      if (cube.overlay) continue;
      const R = faceRegions(cube);
      for (const f of FACES) { const q = regionRect(R[f], k); for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) { const c = getPx(p.tex, x, y); if (!c || c[3] < 255) holes++; } }
    }
    if (holes) out.push({ lv: "warn", msg: `内側（からだ）に透明なところが ${holes} ドットあります。ゲームでは黒くなったり、使えないことがあります。`, fix: "fillHoles", fixLabel: "まわりの色でうめる" });
  }
  if (!out.length) out.push({ lv: "ok", msg: "問題は見つかりませんでした。" });
  return out;
}

// ---------------------------------------------------------------- 保存
export function serialize(p) {
  const o = {};
  for (const k in p) if (k !== "tex" && !k.startsWith("_")) o[k] = p[k];
  o.bones = p.bones.map((b) => { const c = { ...b }; delete c._depth; return c; });
  o.texData = p.tex.canvas.toDataURL("image/png"); o.texW = p.tex.w; o.texH = p.tex.h;
  return o;
}
export async function deserialize(o) {
  const p = { ...newProject(o.kind, o.name), ...o };
  delete p.texData; delete p.texW; delete p.texH;
  p.settings = { ...newProject().settings, ...(o.settings || {}) };
  p.meta = { ...newProject().meta, ...(o.meta || {}) };
  p.anims = o.anims || [];
  try { const im = await loadImage(o.texData); p.tex = texFromSource(im, o.texW || im.width, o.texH || im.height); }
  catch (e) { p.tex = makeTexture(o.texW || p.geomW, o.texH || p.geomH); }
  return p;
}
