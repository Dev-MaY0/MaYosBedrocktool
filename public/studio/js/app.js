// =====================================================================
//  BE スタジオ … 本体（3D の操作・ペイント・モード・保存）
//  マイクラ統合版の スキン・3D モデル・テクスチャ・アニメ を、ブラウザだけで作るツール
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { S, A, on, emit, changed, pushUndo, undo, redo, select, selCube, selBone, curAnim, saveProject, loadProject, lastProjectId, clearHistory, canUndo, canRedo, prefGet, prefSet } from "./state.js";
import { Renderer } from "./render.js";
import { TextureView, TOOLS } from "./paint.js";
import { M4, V3 } from "./math3d.js";
import {
  FACES, newProject, newBone, newCube, makeTexture, texSync, texClone, texFromSource, getPx, faceRegions, regionRect, pixelOwner, pixelST, texScale,
  boneMatrices, cubeWorld, cubeBox, cubeCenter, snapRegions, relayout, fillCubeFlat, bonesFromTemplate, TEMPLATES, findCube, boneById, descendants,
} from "./model.js";
import { makeSkinBones, skinGroupOf, generateSkin, defaultSkinOpts } from "./skin.js";
import { templateTexture } from "./texgen.js";
import { evalAnim, animTime, makePreset } from "./anim.js";
import { buildPanels, refreshInspector } from "./panels.js";
import { buildTimeline, tickTimeline } from "./timeline.js";
import * as D from "./dialogs.js";
import { toast, setupHints, ibtn, modal } from "./ui.js";
import { $, $$, h, debounce, hexToRgb, rgbToHex, sanitizeId, download, canvasToBytes } from "./util.js";
import * as V from "./vanilla.js";
import { icon, fillIcons } from "./icons.js";

// ---------------------------------------------------------------- 画面の部品
const view = $("#view"), main = $("#main");
let R;
try { R = new Renderer(view); }
catch (e) {
  document.body.classList.add("nogl");
  $("#viewWrap").appendChild(h("div", { class: "nogl-msg" }, "このブラウザでは 3D（WebGL）が使えません。Chrome・Edge・Safari の新しい版でひらいてください。"));
}
A.R = R;
const toggle = (name, hint, on, fn) => { const b = ibtn(name, hint, () => { const v = !b.classList.contains("on"); b.classList.toggle("on", v); fn(v); }); b.classList.toggle("on", on); return b; };
const texBox = h("div", { class: "texbox", id: "texBox" },
  h("div", { class: "texbar" },
    ibtn("frame", "ぴったり表示", () => TV.fit()),
    ibtn("zoomIn", "拡大", () => TV.zoomAt(TV.cv.clientWidth / 2, TV.cv.clientHeight / 2, 1.25)),
    ibtn("zoomOut", "縮小", () => TV.zoomAt(TV.cv.clientWidth / 2, TV.cv.clientHeight / 2, 0.8)),
    h("span", { class: "sep" }),
    toggle("layers", "UV の線（どの面か）", true, (v) => { TV.showUV = v; TV.draw(); }),
    toggle("grid", "マス目", true, (v) => { TV.showGrid = v; TV.draw(); }),
    h("span", { class: "texinfo", id: "texInfo" }),
    ibtn("upload", "テクスチャを差し替え（PNG）", () => A.pickTexture()),
    ibtn("download", "テクスチャを PNG で保存", () => A.saveTexturePNG())),
  h("canvas", { id: "tex2d", class: "tex2d" }));
A.texBox = texBox;
const TV = new TextureView(texBox.querySelector("canvas"), {
  start: (x, y, e) => paint2D("start", x, y, e), drag: (x, y, e) => paint2D("drag", x, y, e), end: (c) => paint2D("end", 0, 0, null, c), hover: (x, y) => hover2D(x, y),
});
A.TV = TV;
new ResizeObserver(() => { TV.draw(); A.redraw(); }).observe(texBox);
new ResizeObserver(() => A.redraw()).observe($("#viewWrap"));

// ---------------------------------------------------------------- 表示
let needDraw = true;
A.redraw = () => { needDraw = true; };
function visibleFn(bone, cube) {
  if (!S.p || S.p.kind !== "skin") return true;
  const g = skinGroupOf(bone.name);
  if (g && !S.skinVis[g]) return false;
  return cube.overlay ? S.skinVis.outer : S.skinVis.base;
}
if (R) R.visible = visibleFn;
A.visible = visibleFn;
A.applyVisibility = () => { if (R) R.markDirty(); TV.filter = S.p && S.p.kind === "skin" ? visibleFn : null; TV.draw(); A.redraw(); };

let skinClock = 0, lastTs = 0, skinPoseCache = { key: null, anim: null };
function skinPoseAnim() {
  if (skinPoseCache.key === S.pose + S.p.pid + S.p.slim) return skinPoseCache.anim;
  const a = S.pose === "tpose" ? { tracks: {}, length: 1, loop: "loop" } : makePreset(S.p, S.pose);
  if (S.pose === "tpose") { for (const [n, z] of [["rightArm", 90], ["leftArm", -90]]) { const b = S.p.bones.find((x) => x.name === n); if (b) a.tracks[b.id] = { rot: [{ t: 0, v: [0, 0, z], i: "linear" }], pos: [], scl: [] }; } }
  skinPoseCache = { key: S.pose + S.p.pid + S.p.slim, anim: a && !a.error ? a : null };
  return skinPoseCache.anim;
}
function loop(ts) {
  requestAnimationFrame(loop);
  const now = ts / 1000, dt = Math.min(0.1, lastTs ? now - lastTs : 0); lastTs = now;
  if (!R || !S.p) return;
  let pose = null, animating = false;
  if (S.mode === "anim") {
    const a = curAnim();
    if (a) {
      if (S.anim.playing) {
        animating = true; S.anim.time += dt * S.anim.speed;
        if (a.loop !== "loop" && S.anim.time >= a.length) { S.anim.time = a.length; S.anim.playing = false; emit("playstate"); }
        tickTimeline();
      }
      pose = evalAnim(a, animTime(a, S.anim.time), { life: S.anim.time });
    }
  } else if (S.p.kind === "skin" && S.pose !== "stand") {
    const a = skinPoseAnim();
    if (a) { skinClock += dt; pose = evalAnim(a, animTime(a, skinClock), { life: skinClock }); animating = S.pose !== "tpose"; }
  }
  if (!needDraw && !animating) return;
  needDraw = false;
  R.pose = pose;
  R.hlBone = S.mode === "anim" ? S.sel.bone : null;
  try { updateGizmo(); R.draw(); }
  catch (e) { console.error(e); R.gizmo = null; R.markDirty(); needDraw = true; }   // 1 回失敗しても、次のフレームでやり直す
  const lb = $("#lblFront"), pt = R.opt.grid ? R.project([0, 0, -(R.gridSize || 48) - 8]) : null;
  if (pt) { lb.style.transform = `translate(${pt[0]}px, ${pt[1]}px)`; lb.hidden = false; } else lb.hidden = true;
}
requestAnimationFrame(loop);

// ---------------------------------------------------------------- プロジェクト
A.setProject = (p, opts = {}) => {
  if (S.p && S.p !== p) { clearTimeout(saveTimer); try { saveProject(S.p); } catch (e) { /* */ } }   // 切りかえる前に、いまの作品を保存
  S.p = p; S.sel = { bone: null, cube: null }; S.anim.id = p.anims[0] ? p.anims[0].id : null; S.anim.time = 0; S.anim.playing = false; S.anim.key = null;
  skinPoseCache.key = null;
  if (R) { R.setProject(p); R.selCubes = []; R.selBone = null; R.cursors = []; R.opt.block = p.kind === "block"; }
  TV.setProject(p);
  A.applyVisibility();
  $("#projName").value = p.name;
  $("#kindBadge").textContent = { skin: "スキン", entity: "モブ", block: "ブロック" }[p.kind] || "";
  document.body.dataset.kind = p.kind;
  clearHistory();
  const mode = opts.mode || (p.kind === "skin" ? "paint" : S.mode === "anim" && p.kind === "block" ? "model" : S.mode || "model");
  A.setMode(p.kind === "skin" && mode === "model" ? "paint" : p.kind === "block" && mode === "anim" ? "model" : mode, true);
  if (R) { R.view("iso"); R.frame(); }
  A.redraw();
  if (!opts.noSave) A.save();
};
A.createProject = (kind, tplId, o = {}) => {
  const p = newProject(kind, o.name || (kind === "skin" ? "マイスキン" : kind === "block" ? "マイブロック" : "マイモブ"));
  if (kind === "skin") {
    p.slim = !!o.slim; p.bones = makeSkinBones(p.slim); p.geomW = p.geomH = 64; p.autoUV = false;
    // 公式パックを読みこんでいれば、本物のスティーブ・アレックス（使う人のブラウザにあるもの）から始める
    const img = o.image || (!o.skinOpts && V.imgSync(p.slim ? "skin:alex" : "skin:steve"));
    if (img) { const s = img.width >= 128 ? 128 : 64; p.tex = img.height === img.width / 2 ? legacySkin(img) : texFromSource(img, s, s); }
    else p.tex = generateSkin(o.skinOpts || { ...defaultSkinOpts(), slim: p.slim });
    return p;
  }
  const T = TEMPLATES[tplId] || TEMPLATES[kind === "block" ? "block_blank" : "blank"];
  p.bones = bonesFromTemplate(T.bones);
  p.autoUV = T.autoUV !== false && !T.keepUV;
  if (T.tex) { p.geomW = T.tex[0]; p.geomH = T.tex[1]; p.tex = makeTexture(p.geomW, p.geomH); }
  else { p.tex = makeTexture(16, 16); p.geomW = p.geomH = 16; relayout(p, new Map(), null); }
  if (o.image && tplId === "humanoid") { p.tex = texFromSource(o.image, 64, 64); }
  else {
    templateTexture(p, { mat: T.mat, color: o.color || T.color, seed: Math.floor(Math.random() * 1000) });
    if (kind === "block" && V.has()) applyVanilla(p, VAN[tplId]);
    if (tplId === "humanoid" && V.imgSync("skin:steve")) p.tex = texFromSource(V.imgSync("skin:steve"), 64, 64);
  }
  if (T.keepUV && tplId === "humanoid") p.autoUV = true;
  if (T.light) p.settings.light = T.light;
  if (kind === "block") p.settings.sound = { block_table: "wood", block_stairs: "wood", block_box: "wood", block_cross: "grass", block_lamp: "lantern" }[tplId] || "stone";
  const anims = { humanoid: ["idle", "walk", "attack"], chibi: ["idle", "walk"], quadruped: ["idle", "walk"], bird: ["flap", "walk"], slime: ["hop"], ghost: ["float", "idle"] }[tplId] || [];
  if (kind === "entity") for (const id of anims) { const a = makePreset(p, id); if (!a.error) p.anims.push(a); }
  if (tplId === "ghost" || tplId === "bird") p.settings.behavior = tplId === "bird" ? "fly" : "fly";
  return p;
};
// ブロックのテンプレートに、公式のテクスチャをはる（パーツの名前 → ブロック。配列は「あるものを先に」）
const VAN = {
  block_full: "stone",
  block_box: { north: "crafting_table_front", south: "crafting_table_side", east: "crafting_table_side", west: "crafting_table_side", up: "crafting_table_top", down: "planks_oak" },
  block_slab: { up: "stone_slab_top", down: "stone_slab_top", "*": ["stone_slab_side", "stone_slab_top"] },
  block_stairs: "planks_oak", block_table: { top: "planks_oak", leg: "log_oak" },
  block_lamp: { base: "iron_block", top: "iron_block", glass: ["redstone_lamp_on", "glowstone"] },
  block_cross: "flower_rose", block_blank: "stone",
};
function pickId(v) { if (Array.isArray(v)) return v.find((x) => V.imgSync(x)) || null; return v; }
function applyVanilla(p, spec) {
  if (!spec) return;
  for (const b of p.bones) for (const c of b.cubes) {
    let s = typeof spec === "string" ? spec : spec[c.name] !== undefined ? spec[c.name] : spec.north || spec.up || spec["*"] ? spec : null;
    if (!s) continue;
    if (typeof s === "object" && !Array.isArray(s)) { const o = {}; for (const f in s) o[f] = pickId(s[f]); s = o; } else s = pickId(s);
    if (s) V.paintCube(p, c, s);
  }
  texSync(p.tex);
}
A.applyVanilla = applyVanilla;

// ---------------------------------------------------------------- テクスチャの差し替え・保存
A.pickTexture = () => {
  const fi = h("input", { type: "file", accept: "image/png,image/*" });
  fi.addEventListener("change", async () => { const f = fi.files && fi.files[0]; if (!f) return; const url = URL.createObjectURL(f); const im = new Image(); im.onload = () => { A.replaceTexture(im, f.name); URL.revokeObjectURL(url); }; im.onerror = () => toast("画像を読みこめませんでした", "warn"); im.src = url; });
  fi.click();
};
A.replaceTexture = (img, name = "") => {
  const p = S.p; if (!p) return;
  const w = img.width, hh = img.height, ratio = w / hh, geo = p.geomW / p.geomH;
  const put = (t) => { pushUndo(); p.tex = t; texSync(p.tex); if (R) R.texRef = null; TV.fitted = false; changed("texture"); toast(`テクスチャを差し替えました（${w}×${hh}）`, "ok"); };
  if (p.kind === "skin" && w === hh * 2) return put(legacySkin(img));
  if (Math.abs(ratio - geo) < 0.01) return put(texFromSource(img, w, hh));   // 形が同じ → そのままの細かさで（2 倍なら HD）
  modal({
    title: "テクスチャを差し替え",
    body: h("div", { class: "imgprev" }, h("img", { src: img.src, alt: "", class: "pixel" }), h("p", { class: "sub" }, `画像 ${w}×${hh} ／ いまの UV ${p.geomW}×${p.geomH}`)),
    buttons: [
      { label: "やめる" },
      { label: "左上に合わせる", onClick: () => { const t = makeTexture(p.tex.w, p.tex.h); t.ctx.imageSmoothingEnabled = false; t.ctx.drawImage(img, 0, 0); t.img = t.ctx.getImageData(0, 0, t.w, t.h); put(t); } },
      { label: "引きのばす", primary: true, onClick: () => { const k = Math.max(1, Math.round(w / p.geomW)); put(texFromSource(img, p.geomW * k, p.geomH * k)); } },
    ],
  });
};
A.saveTexturePNG = async () => { if (!S.p) return; download(new Blob([await canvasToBytes(S.p.tex.canvas)], { type: "image/png" }), `${S.p.ident}.png`); };

// 64×32 の古いスキン → 64×64（左うで・左あしは右をコピー）
function legacySkin(img) {
  const t = makeTexture(64, 64), c = t.ctx; c.imageSmoothingEnabled = false; c.drawImage(img, 0, 0);
  const flipCopy = (sx, sy, w, hh, dx, dy) => { c.save(); c.translate(dx + w, dy); c.scale(-1, 1); c.drawImage(img, sx, sy, w, hh, 0, 0, w, hh); c.restore(); };
  for (const [ox, oy, nx, ny] of [[0, 16, 16, 48], [40, 16, 32, 48]]) {   // 足・うで
    flipCopy(ox + 4, oy, 4, 4, nx + 4, ny); flipCopy(ox + 8, oy, 4, 4, nx + 8, ny);
    flipCopy(ox + 8, oy + 4, 4, 12, nx, ny + 4); flipCopy(ox + 4, oy + 4, 4, 12, nx + 4, ny + 4); flipCopy(ox, oy + 4, 4, 12, nx + 8, ny + 4); flipCopy(ox + 12, oy + 4, 4, 12, nx + 12, ny + 4);
  }
  t.img = c.getImageData(0, 0, 64, 64); texSync(t);
  return t;
}
A.legacySkin = legacySkin;

// ---------------------------------------------------------------- モード
A.setMode = (m, force) => {
  if (!S.p) return;
  // スキンは形が決まっている／ブロックは動かない → 新しくモブ・ブロックを作る窓を出す
  if (S.p.kind === "skin" && m === "model") { D.modelChooser("model"); return; }
  if (S.p.kind === "block" && m === "anim") { D.modelChooser("anim"); return; }
  if (S.mode === m && !force) return;
  S.mode = m; S.anim.playing = false;
  document.body.dataset.mode = m;
  $$("#modes [data-mode]").forEach((b) => { b.setAttribute("aria-selected", b.dataset.mode === m ? "true" : "false"); b.disabled = false; });
  $("#timeline").hidden = m !== "anim";
  if (m === "anim") buildTimeline();
  if (R) { R.cursors = []; R.gizmo = null; }
  buildPanels();
  syncSelection();
  A.redraw();
};

// ---------------------------------------------------------------- えらぶ
function syncSelection() {
  if (!R) return;
  const f = selCube();
  R.selCubes = f && S.mode !== "anim" ? [f] : [];
  R.selBone = S.mode === "paint" ? null : S.sel.cube && S.mode === "model" ? null : S.sel.bone;
  TV.selCube = S.sel.cube;
  TV.draw(); A.redraw();
}
on("select", () => { syncSelection(); refreshInspector("select"); });
on("model", () => { if (R) R.markDirty(); refreshInspector("model"); TV.draw(); A.redraw(); });
on("texture", () => { TV.draw(); A.redraw(); updateTexInfo(); });
on("restore", () => { if (R) { R.markDirty(); R.texRef = null; } TV.fitted = false; TV.draw(); buildPanels(); if (S.mode === "anim") buildTimeline(); syncSelection(); A.redraw(); $("#projName").value = S.p.name; });
on("history", () => { $("#btnUndo").disabled = !canUndo(); $("#btnRedo").disabled = !canRedo(); });
function updateTexInfo() { if (S.p) texBox.querySelector(".texinfo").textContent = `${S.p.tex.w}×${S.p.tex.h}`; }

// 形を変える（元に戻す・UV の整理・新しいパーツの色ぬり まで）
let drag = null, session = null;
A.skinBones = makeSkinBones;
A.modelChange = (fn, o = {}) => {
  if (!S.p) return;
  if (!o.noUndo) pushUndo(o.key);
  // 同じ操作が続くあいだ（数字のドラッグなど）は、始めたときの絵からコピーする（くりかえしで絵がくずれないように）
  let snap, src = null;
  if (drag && drag.snap) { snap = drag.snap; src = drag.tex; }
  else if (o.key && !o.noUV) {
    if (!session || session.key !== o.key || Date.now() - session.t > 1500) { session = { key: o.key, snap: snapRegions(S.p), tex: texClone(S.p.tex) }; session.tex._geomW = S.p.geomW; }
    session.t = Date.now(); snap = session.snap; src = session.tex;
  } else { snap = snapRegions(S.p); if (!o.noUV) session = null; }
  const copies = new Map();
  const res = fn(copies);
  if (!o.noUV) {
    const fresh = relayout(S.p, snap, copies, src);
    fresh.forEach((c) => fillCubeFlat(S.p, c, colorFor(c)));
    texSync(S.p.tex);
    if (R) R.texRef = null;
  }
  changed("model", "texture");
  if (o.panels) buildPanels();
  return res;
};
const PAL = ["#4f8fd8", "#e8a77a", "#6cc24a", "#e85d5d", "#f2c230", "#9b6be0", "#3fbfbf", "#e88fb5"];
function colorFor(cube) {
  const f = findCube(S.p, cube.id);
  if (f) {
    for (const c of f.bone.cubes) {
      if (c === cube || c.faces) continue;
      const r = faceRegions(c).north, q = regionRect(r, texScale(S.p)), px = getPx(S.p.tex, q.x + (q.w >> 1), q.y + (q.h >> 1));
      if (px && px[3]) return px;
    }
  }
  return hexToRgb(PAL[S.p.bones.indexOf(f ? f.bone : null) % PAL.length] || PAL[0]);
}

// ---------------------------------------------------------------- ギズモ（モデルのとき）
const FLIP = [[-1, 0, 0], [0, 1, 0], [0, 0, 1]], AXCOL = [[0.95, 0.35, 0.35], [0.45, 0.85, 0.35], [0.35, 0.6, 1]];
function updateGizmo() {
  if (!R) return;
  if (S.mode !== "model" || !S.p) { R.gizmo = null; return; }
  const fc = selCube(), b = selBone();
  if (!fc && !b) { R.gizmo = null; return; }
  const mats = boneMatrices(S.p, R.pose), I = M4.ident();   // いまの形で計算（足したばかりのボーンもふくめる）
  let origin, M;
  if (fc) {
    const W = cubeWorld(mats, fc.bone, fc.cube), bx = cubeBox(fc.cube);
    origin = M4.pt(W, V3.scale(V3.add(bx.min, bx.max), 0.5));
    M = S.gizmoMode === "size" ? W : mats.get(fc.bone.id) || I;
  } else if (b) {
    origin = M4.pt(mats.get(b.id) || I, [-b.pivot[0], b.pivot[1], b.pivot[2]]);
    M = (b.parent && mats.get(b.parent)) || I;
    if (S.gizmoMode === "size") { R.gizmo = null; return; }
  } else { R.gizmo = null; return; }
  const axes = [];
  for (let i = 0; i < 3; i++) {
    const v = M4.dir(M || M4.ident(), FLIP[i]), sc = V3.len(v) || 1, dir = V3.scale(v, 1 / sc);
    if (S.gizmoMode === "size" && fc) { axes.push({ key: i + "+", i, sign: 1, dir, scale: sc, col: AXCOL[i] }); axes.push({ key: i + "-", i, sign: -1, dir: V3.scale(dir, -1), scale: sc, col: AXCOL[i].map((c) => c * 0.7) }); }
    else axes.push({ key: String(i), i, sign: 1, dir, scale: sc, col: AXCOL[i] });
  }
  const g = R.gizmo || {};
  R.gizmo = { ...g, origin, axes, mode: S.gizmoMode };
}
function gizmoApply(cur) {
  const ax = drag.ax, d = R.axisDelta(ax, drag.start, cur) / ax.scale, s = Math.round(d / S.snap) * S.snap;
  if (s === drag.lastS) return;
  drag.lastS = s;
  const fc = drag.cube && findCube(S.p, drag.cube), b = drag.bone && boneById(S.p, drag.bone), i = ax.i;
  if (drag.mode === "move") {
    if (fc) {
      A.modelChange(() => {
        fc.cube.origin[i] = r4(drag.o0[i] + s);
        if (fc.cube.pivot) fc.cube.pivot[i] = r4(drag.p0[i] + s);
      }, { noUndo: true, noUV: true });
    } else if (b) {
      A.modelChange(() => {
        const all = [b, ...descendants(S.p, b)], delta = s - (drag.applied || 0);
        for (const x of all) { x.pivot[i] = r4(x.pivot[i] + delta); for (const c of x.cubes) { c.origin[i] = r4(c.origin[i] + delta); if (c.pivot) c.pivot[i] = r4(c.pivot[i] + delta); } }
        drag.applied = s;
      }, { noUndo: true, noUV: true });
    }
  } else if (fc) {
    A.modelChange(() => {
      const c = fc.cube, add = Math.max(-drag.s0[i], s);
      c.size[i] = r4(drag.s0[i] + add);
      if (ax.sign < 0) c.origin[i] = r4(drag.o0[i] - add);
    }, { noUndo: true });
  }
}
const r4 = (n) => Math.round(n * 10000) / 10000;

// ---------------------------------------------------------------- 3D の画面の操作
const ptrs = new Map();
let act = null;   // { type: orbit | pan | paint | gizmo | pinch | click, ... }
const pos = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function paintFilter() {
  if (!S.p || S.p.kind !== "skin") return null;
  if (S.layer === "base") return (b, c) => !c.overlay;
  if (S.layer === "outer") return (b, c) => c.overlay;
  return null;
}
const skipT = () => !(S.p && S.p.kind === "skin" && S.layer === "outer");
function pick(mx, my, forPaint) {
  if (!R) return null;
  return R.raycast(mx, my, forPaint ? { filter: paintFilter(), skipTransparent: skipT() } : { skipTransparent: true });
}
view.addEventListener("contextmenu", (e) => e.preventDefault());
view.addEventListener("pointerdown", (e) => {
  if (!R || !S.p) return;
  try { view.setPointerCapture(e.pointerId); } catch (er) { /* 取れなくても続ける */ }
  const p = pos(e); ptrs.set(e.pointerId, p);
  if (ptrs.size === 2) {
    if (act && act.type === "paint") endStroke();
    if (act && act.type === "gizmo") endGizmo();
    const [a, b] = [...ptrs.values()];
    act = { type: "pinch", d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    return;
  }
  if (ptrs.size > 2) return;
  if (e.button === 2) { act = { type: "orbit", last: p }; return; }
  if (e.button === 1 || (e.button === 0 && e.shiftKey && S.mode !== "paint")) { act = { type: "pan", last: p }; return; }
  if (e.button !== 0) return;
  if (S.mode === "model") {
    const ax = R.pickGizmo(p[0], p[1]);
    if (ax) {
      pushUndo();
      const fc = selCube(), b = selBone();
      drag = { ax, start: p, mode: S.gizmoMode, cube: fc && fc.cube.id, bone: !fc && b ? b.id : null, o0: fc && [...fc.cube.origin], s0: fc && [...fc.cube.size], p0: fc && fc.cube.pivot && [...fc.cube.pivot], snap: snapRegions(S.p), tex: texClone(S.p.tex), lastS: 0, applied: 0 };
      drag.tex._geomW = S.p.geomW;
      R.gizmo.active = ax.key; act = { type: "gizmo" };
      return;
    }
    const hit = pick(p[0], p[1]);
    act = { type: "click", start: p, last: p, hit };
    return;
  }
  if (S.mode === "anim") { act = { type: "click", start: p, last: p, hit: pick(p[0], p[1]) }; return; }
  // ペイント
  const P = S.painter, tool = e.altKey ? "picker" : P.tool;
  if (tool === "select") { act = { type: "click", start: p, last: p, hit: pick(p[0], p[1]) }; return; }
  const hit = pick(p[0], p[1], true);
  if (!hit || tool === "line" || tool === "rect") { act = { type: "click", start: p, last: p, hit: null, orbitOnly: true }; if (hit && (tool === "line" || tool === "rect")) toast("直線・四角は 2D の画面で使えます"); return; }
  if (tool === "picker") { pickColor(hit.px, hit.py); act = null; return; }
  if (tool === "stamp" && !S.stamp) { act = null; D.texgenDialog({ stamp: true }); return; }
  pushUndo(); P.begin(); act = { type: "paint", last: {} };
  paintHit(hit, true);
});
view.addEventListener("pointermove", (e) => {
  if (!R || !S.p) return;
  const p = pos(e);
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p);
  if (act && act.type === "pinch" && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    R.zoom(act.d / (d || act.d)); R.pan(c[0] - act.c[0], c[1] - act.c[1]);
    act.d = d; act.c = c; A.redraw(); return;
  }
  if (!act) { hover3D(p); return; }
  if (act.type === "click") {
    if (Math.hypot(p[0] - act.start[0], p[1] - act.start[1]) > 4) act = { type: "orbit", last: act.last, wasClick: true };
    else return;
  }
  if (act.type === "orbit") { R.orbit(p[0] - act.last[0], p[1] - act.last[1]); act.last = p; A.redraw(); return; }
  if (act.type === "pan") { R.pan(p[0] - act.last[0], p[1] - act.last[1]); act.last = p; A.redraw(); return; }
  if (act.type === "gizmo") { gizmoApply(p); return; }
  if (act.type === "paint") { const hit = pick(p[0], p[1], true); if (hit) paintHit(hit, false); hover3D(p, hit); }
});
const endPtr = (e) => {
  ptrs.delete(e.pointerId);
  if (!act) return;
  if (act.type === "pinch") { if (ptrs.size === 0) act = null; return; }
  if (act.type === "paint") endStroke();
  else if (act.type === "gizmo") endGizmo();
  else if (act.type === "click" && !act.orbitOnly) {
    const hit = act.hit;
    if (hit) select(hit.bone, S.mode === "anim" ? null : hit.cube); else select(null, null);
  }
  act = null;
};
view.addEventListener("pointerup", endPtr);
view.addEventListener("pointercancel", endPtr);
view.addEventListener("pointerleave", () => { if (!act && R) { R.cursors = []; if (R.gizmo) R.gizmo.hover = null; TV.ext = null; TV.mirrorPx = null; TV.draw(); A.redraw(); } });
view.addEventListener("wheel", (e) => { e.preventDefault(); if (R) { R.zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12); A.redraw(); } }, { passive: false });
view.addEventListener("dblclick", () => A.frameSel());
function endGizmo() {
  if (R.gizmo) R.gizmo.active = null;
  drag = null; changed("model"); buildPanelsSoft();
}
const buildPanelsSoft = debounce(() => refreshInspector("model"), 50);
A.frameSel = () => {
  if (!R) return;
  const fc = selCube(), b = selBone();
  if (fc) R.frame((bb, c) => c === fc.cube); else if (b) { const ids = new Set([b.id, ...descendants(S.p, b).map((x) => x.id)]); R.frame((bb) => ids.has(bb.id)); } else R.frame();
  A.redraw();
};

// ---------------------------------------------------------------- ペイント（3D）
function hitRect(hit, px, py) {   // ブラシの四角を、面の中の位置（0〜1）にする
  const k = texScale(S.p), r = hit.region, n = S.painter.paints ? S.painter.size : 1, off = Math.floor((n - 1) / 2);
  const s = (X) => Math.max(0, Math.min(1, (X / k - r.u) / r.w)), t = (Y) => Math.max(0, Math.min(1, (Y / k - r.v) / r.h));
  return { s0: s(px - off), s1: s(px - off + n), t0: t(py - off), t1: t(py - off + n) };
}
function hover3D(p, given) {
  if (!R) return;
  if (S.mode === "model" && R.gizmo) { const ax = R.pickGizmo(p[0], p[1]); const k = ax ? ax.key : null; if (R.gizmo.hover !== k) { R.gizmo.hover = k; A.redraw(); } view.style.cursor = ax ? "grab" : ""; }
  if (S.mode !== "paint") return;
  const hit = given !== undefined ? given : pick(p[0], p[1], true);
  R.cursors = [];
  TV.ext = null; TV.mirrorPx = null;
  if (hit) {
    R.cursors.push({ bone: hit.bone, cube: hit.cube, face: hit.face, ...hitRect(hit, hit.px, hit.py) });
    TV.ext = [hit.px, hit.py];
    if (S.painter.mirror) { const m = R.mirrorHit(hit); if (m) { R.cursors.push({ bone: m.bone, cube: m.cube, face: m.face, ...hitRect(m, m.px, m.py), color: [0.37, 0.83, 1, 1] }); TV.mirrorPx = [m.px, m.py]; } }
  }
  view.style.cursor = hit ? "crosshair" : "";
  TV.draw(); A.redraw();
}
function paintHit(hit, first) {
  const P = S.painter, t = S.p.tex, k = texScale(S.p);
  const targets = [hit];
  if (P.mirror) { const m = R.mirrorHit(hit); if (m && !(m.cube === hit.cube && m.face === hit.face && m.px === hit.px && m.py === hit.py)) targets.push(m); }
  targets.forEach((h0, i) => {
    const clip = P.faceOnly ? regionRect(h0.region, k) : null;
    if (P.tool === "stamp") { if (first && S.stamp) V.stampFace(S.p, h0.region, h0.face, S.stamp); }
    else if (P.tool === "fill") {
      if (!first) return;
      if (P.fillMode === "face") P.solid(t, regionRect(h0.region, k));
      else if (P.fillMode === "cube") { const Rg = faceRegions(h0.cube); for (const f of FACES) if (Rg[f]) P.solid(t, regionRect(Rg[f], k)); }
      else P.fill(t, h0.px, h0.py, clip);
    } else if (P.tool === "gradient") { if (first) P.gradient(t, regionRect(h0.region, k)); }
    else {
      const last = act.last[i];
      if (!first && last && last.cube === h0.cube && last.face === h0.face) P.line(t, last.px, last.py, h0.px, h0.py, clip);
      else P.dab(t, h0.px, h0.py, clip);
      act.last[i] = { cube: h0.cube, face: h0.face, px: h0.px, py: h0.py };
    }
  });
  texSync(t); emit("texture");
}
function endStroke() { S.painter.end(); addRecent(S.painter.color); emit("dirty"); }
function pickColor(px, py) {
  const c = getPx(S.p.tex, px, py);
  if (!c) return;
  if (!c[3]) { toast("透明なところです"); return; }
  S.painter.color = [c[0], c[1], c[2], 255];
  emit("color");
  toast("色をひろいました " + rgbToHex(c));
}
A.pickColor = pickColor;
function addRecent(c) {
  const hx = rgbToHex(c);
  S.recent = [hx, ...S.recent.filter((x) => x !== hx)].slice(0, 12);
  prefSet("recent", S.recent);
  emit("recent");
}
S.recent = prefGet("recent", []);

// ---------------------------------------------------------------- ペイント（2D）
let s2 = null;
function owner(px, py) { return S.p ? pixelOwner(S.p, px, py, (b, c) => c.visible && visibleFn(b, c)) : null; }
function surfaceOf(px, py) { const o = owner(px, py); if (!o) return null; const [s, t] = pixelST(o.region, px, py, texScale(S.p)); return { ...o, s, t, px, py }; }
function paint2D(phase, x, y, e, cancel) {
  if (!S.p) return;
  const P = S.painter, t = S.p.tex, k = texScale(S.p);
  if (phase === "start") {
    const tool = e && e.altKey ? "picker" : P.tool;
    if (tool === "picker") { pickColor(x, y); s2 = null; return; }
    if (tool === "select") { const o = owner(x, y); if (o) select(o.bone, o.cube); else select(null, null); s2 = null; return; }
    if (x < 0 || y < 0 || x >= t.w || y >= t.h) { s2 = null; return; }
    if (tool === "stamp" && !S.stamp) { s2 = null; D.texgenDialog({ stamp: true }); return; }
    pushUndo(); P.begin();
    const o = owner(x, y), clip = P.faceOnly && o ? regionRect(o.region, k) : null;
    s2 = { x0: x, y0: y, last: [x, y], clip, mlast: null };
    if (tool === "line" || tool === "rect") { TV.preview = [[x, y]]; TV.draw(); return; }
    if (tool === "stamp") { if (o) V.stampFace(S.p, o.region, o.face, S.stamp); }
    else if (tool === "fill") {
      if (P.fillMode === "face" && o) P.solid(t, regionRect(o.region, k));
      else if (P.fillMode === "cube" && o) { const Rg = faceRegions(o.cube); for (const f of FACES) if (Rg[f]) P.solid(t, regionRect(Rg[f], k)); }
      else P.fill(t, x, y, clip);
    } else if (tool === "gradient") { if (o) P.gradient(t, regionRect(o.region, k)); }
    else { P.dab(t, x, y, clip); mirror2D(x, y, true); }
    texSync(t); emit("texture");
  } else if (phase === "drag" && s2) {
    if (P.tool === "line" || P.tool === "rect") {
      const pts = [], a = [s2.x0, s2.y0];
      if (P.tool === "rect") { for (let yy = Math.min(a[1], y); yy <= Math.max(a[1], y); yy++) for (let xx = Math.min(a[0], x); xx <= Math.max(a[0], x); xx++) pts.push([xx, yy]); }
      else { let x0 = a[0], y0 = a[1]; const dx = Math.abs(x - x0), dy = -Math.abs(y - y0), sx = x0 < x ? 1 : -1, sy = y0 < y ? 1 : -1; let er = dx + dy, n = 0; for (;;) { pts.push([x0, y0]); if ((x0 === x && y0 === y) || n++ > 2000) break; const e2 = 2 * er; if (e2 >= dy) { er += dy; x0 += sx; } if (e2 <= dx) { er += dx; y0 += sy; } } }
      TV.preview = pts; s2.end = [x, y]; TV.draw(); return;
    }
    if (!P.paints) return;
    P.line(t, s2.last[0], s2.last[1], x, y, s2.clip); s2.last = [x, y];
    mirror2D(x, y, false);
    texSync(t); emit("texture");
  } else if (phase === "end") {
    if (s2 && !cancel && (P.tool === "line" || P.tool === "rect") && s2.end) {
      if (P.tool === "rect") P.rect(t, s2.x0, s2.y0, s2.end[0], s2.end[1]); else P.line(t, s2.x0, s2.y0, s2.end[0], s2.end[1], null);
      texSync(t); emit("texture");
    }
    TV.preview = null; TV.draw();
    if (s2) endStroke();
    s2 = null;
  }
}
function mirror2D(x, y, first) {
  const P = S.painter;
  if (!P.mirror || !R) return;
  const sf = surfaceOf(x, y); if (!sf) return;
  const m = R.mirrorHit(sf); if (!m) return;
  const k = texScale(S.p), clip = P.faceOnly ? regionRect(m.region, k) : null;
  if (!first && s2.mlast && s2.mlast.cube === m.cube && s2.mlast.face === m.face) P.line(S.p.tex, s2.mlast.px, s2.mlast.py, m.px, m.py, clip);
  else P.dab(S.p.tex, m.px, m.py, clip);
  s2.mlast = { cube: m.cube, face: m.face, px: m.px, py: m.py };
}
function hover2D(x, y) {
  if (!R) return;
  R.cursors = []; TV.mirrorPx = null; TV.ext = null; TV.brush = S.painter.paints ? S.painter.size : 1;
  if (x != null) {
    const sf = surfaceOf(x, y);
    if (sf) {
      const n = TV.brush, off = Math.floor((n - 1) / 2), r = sf.region, kk = texScale(S.p);
      const s = (X) => Math.max(0, Math.min(1, (X / kk - r.u) / r.w)), tt = (Y) => Math.max(0, Math.min(1, (Y / kk - r.v) / r.h));
      R.cursors.push({ bone: sf.bone, cube: sf.cube, face: sf.face, s0: s(x - off), s1: s(x - off + n), t0: tt(y - off), t1: tt(y - off + n) });
      if (S.painter.mirror) { const m = R.mirrorHit(sf); if (m) { TV.mirrorPx = [m.px, m.py]; R.cursors.push({ bone: m.bone, cube: m.cube, face: m.face, ...hitRect(m, m.px, m.py), color: [0.37, 0.83, 1, 1] }); } }
      const info = texBox.querySelector(".texinfo"); if (info) info.textContent = `${S.p.tex.w}×${S.p.tex.h}　${sf.cube.name || sf.bone.name}・${{ north: "前", south: "後ろ", east: "右", west: "左", up: "上", down: "下" }[sf.face]}（${x}, ${y}）`;
    } else updateTexInfo();
  }
  A.redraw();
}

// ---------------------------------------------------------------- 上のバー・キーボード
$$("#modes [data-mode]").forEach((b) => b.addEventListener("click", () => A.setMode(b.dataset.mode)));
$("#btnUndo").addEventListener("click", () => { if (!undo()) toast("これ以上は戻れません"); });
$("#btnRedo").addEventListener("click", () => { if (!redo()) toast("やり直せるものはありません"); });
$("#btnExport").addEventListener("click", () => S.p && D.exportDialog());
$("#btnCheck").addEventListener("click", () => S.p && D.checkDialog());
$("#btnProjects").addEventListener("click", () => D.startDialog());
$("#btnHelp").addEventListener("click", () => D.helpDialog());
$("#projName").addEventListener("change", (e) => { if (!S.p) return; pushUndo(); S.p.name = e.target.value.trim() || S.p.name; if (!S.p._identTouched) S.p.ident = sanitizeId(S.p.name, S.p.ident); emit("dirty"); });
$$("#mtabs [data-sheet]").forEach((b) => b.addEventListener("click", () => { document.body.dataset.sheet = b.dataset.sheet; $$("#mtabs [data-sheet]").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false")); setTimeout(() => { TV.fit(); A.redraw(); }, 60); }));
document.body.dataset.sheet = "left";
$$("#vtools [data-view]").forEach((b) => b.addEventListener("click", () => { if (!R) return; const v = b.dataset.view; if (v === "frame") A.frameSel(); else R.view(v); A.redraw(); }));
$("#vGrid").addEventListener("change", (e) => { if (R) { R.opt.grid = e.target.checked; A.redraw(); } });
$("#vPlayer").addEventListener("change", (e) => { if (R) { R.opt.player = e.target.checked; A.redraw(); } });
$("#vShade").addEventListener("change", (e) => { if (R) { R.opt.shade = e.target.checked; A.redraw(); } });
$("#vBg").addEventListener("input", (e) => { if (R) { const c = hexToRgb(e.target.value); R.opt.bg = [c[0] / 255, c[1] / 255, c[2] / 255, 1]; A.redraw(); } });

window.addEventListener("keydown", (e) => {
  const tag = document.activeElement && document.activeElement.tagName;
  const typing = /INPUT|TEXTAREA|SELECT/.test(tag) && !(document.activeElement.type === "checkbox" || document.activeElement.type === "range");
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "z" && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === "y" && !typing) { e.preventDefault(); redo(); return; }
  if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); A.save(true); return; }
  if (mod && e.key.toLowerCase() === "e") { e.preventDefault(); if (S.p) D.exportDialog(); return; }
  if (typing || mod || e.altKey || document.querySelector("dialog[open]") || !S.p) return;
  const k = e.key.toLowerCase();
  if (k === "1") return A.setMode("model");
  if (k === "2") return A.setMode("paint");
  if (k === "3") return A.setMode("anim");
  if (k === "f") return A.frameSel();
  if (S.mode === "paint") {
    const t = TOOLS.find((x) => x.key === k);
    if (t) { S.painter.tool = t.id; emit("tool"); return; }
    if (k === "[" || k === "]") { S.painter.size = Math.max(1, Math.min(8, S.painter.size + (k === "]" ? 1 : -1))); emit("tool"); return; }
    if (k === "x") { const c = S.painter.color; S.painter.color = S.painter.color2; S.painter.color2 = c; emit("color"); return; }
    if (k === "k") { S.painter.mirror = !S.painter.mirror; emit("tool"); toast(S.painter.mirror ? "左右対称ペイント ON" : "左右対称ペイント OFF"); return; }
  }
  if (S.mode === "model") {
    if (k === "w" || k === "s") { S.gizmoMode = k === "w" ? "move" : "size"; emit("gizmo"); A.redraw(); return; }
    if (k === "delete" || k === "backspace") { e.preventDefault(); A.deleteSel && A.deleteSel(); return; }
    if (k === "d" && e.shiftKey) { A.duplicateSel && A.duplicateSel(); return; }
  }
  if (S.mode === "anim" && k === " ") { e.preventDefault(); A.togglePlay && A.togglePlay(); }
});

// ---------------------------------------------------------------- 保存
let saveTimer = null, thumbAt = 0;
// 3D の写真（パックのアイコン・作品の一覧・テンプレートの見本）
A.snapshot = (size = 256, bg = true, proj = S.p) => {
  if (!proj) return null;
  if (!A._iconR) { const c = document.createElement("canvas"); try { A._iconR = new Renderer(c, { transparent: true, preserve: true, fixed: true }); } catch (e) { return null; } }
  const r = A._iconR; r.cv.width = r.cv.height = size;
  r.setProject(proj); r.visible = proj === S.p ? visibleFn : () => true; r.opt.grid = false; r.opt.block = false; r.pose = null;
  r.cam.yaw = Math.PI - 0.6; r.cam.pitch = 0.35; r.cam.fov = (30 * Math.PI) / 180; r.frame(); r.cam.dist *= 0.86;
  r.draw();
  const out = document.createElement("canvas"); out.width = out.height = size;
  const x = out.getContext("2d");
  if (bg) { x.fillStyle = "#26262b"; x.fillRect(0, 0, size, size); }
  x.drawImage(r.cv, 0, 0);
  return out;
};
A.save = (manual) => {
  if (!S.p) return;
  let thumb = null;
  if (manual || Date.now() - thumbAt > 15000) { const c = A.snapshot(96); if (c) { thumb = c.toDataURL("image/png"); thumbAt = Date.now(); } }
  const ok = saveProject(S.p, thumb);
  $("#saveState").textContent = ok ? "保存済み" : "保存できません（容量オーバー）";
  $("#saveState").classList.toggle("bad", !ok);
  if (manual) toast(ok ? "このブラウザに保存しました" : "保存できませんでした。書き出してパソコンに保存してください", ok ? "ok" : "warn");
};
on("dirty", () => { $("#saveState").textContent = "保存中…"; $("#saveState").classList.remove("bad"); clearTimeout(saveTimer); saveTimer = setTimeout(() => A.save(), 1200); });
window.addEventListener("beforeunload", () => { if (S.p) try { saveProject(S.p); } catch (e) { /* */ } });

// ---------------------------------------------------------------- ファイルを落とす・ひらく
$("#fileIn").addEventListener("change", async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) D.openFile(f); });
A.pickFile = (accept) => { const fi = $("#fileIn"); fi.accept = accept || ".png,.jpg,.jpeg,.webp,.json,.bbmodel,.zip,.mcpack,.mcaddon"; fi.click(); };
document.addEventListener("dragover", (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); document.body.classList.add("dropping"); } });
document.addEventListener("dragleave", (e) => { if (e.target === document.documentElement || !e.relatedTarget) document.body.classList.remove("dropping"); });
document.addEventListener("drop", (e) => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); document.body.classList.remove("dropping"); D.openFile(e.dataTransfer.files[0]); });

// ---------------------------------------------------------------- はじめる
setupHints($("#hint"));
fillIcons(document);
(async () => {
  await V.init();   // このブラウザに、公式パックが読みこまれていれば使えるようにする
  const last = lastProjectId();
  const p = last ? await loadProject(last) : null;
  if (p) A.setProject(p, { noSave: true });
  else {
    A.setProject(A.createProject("skin", null, { name: "マイスキン" }), { noSave: true });
    D.startDialog(true);
  }
  if (!prefGet("seenHelp", false)) { prefSet("seenHelp", true); }
})();
