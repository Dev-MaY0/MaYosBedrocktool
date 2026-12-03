// =====================================================================
//  BE スタジオ … 左右のパネル（モードごと）
//  文字は少なく、くわしい説明はマウスをのせたとき（title / 下のヒント）に出す
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { S, A, on, emit, changed, pushUndo, select, selCube, selBone, curAnim } from "./state.js";
import { h, $, rgbToHex, hexToRgb, ramp, r4, sanitizeId, clone } from "./util.js";
import { section, btn, ibtn, row, numField, vec3Field, slider, select as selectF, check, colorInput, chips, swatches, toast, confirmBox, promptBox } from "./ui.js";
import { icon } from "./icons.js";
import { TOOLS } from "./paint.js";
import { orderedBones, newBone, newCube, boneById, findCube, descendants, isAncestor, mirrorCubeData, mirrorName, uniqueBoneName, boneByName, cubeCenter, allCubes, texScale } from "./model.js";
import { SKIN_GROUPS, convertSlim } from "./skin.js";
import { autoShade, addNoise, outlineFaces } from "./texgen.js";
import { CH_JP, INTERPS, LOOPS, TRIGGERS, PRESETS, evalAnim, animTime, setKey, makePreset, newAnim, mirrorTrackTo, loopClose, scaleTime, cleanTracks, trackOf } from "./anim.js";
import * as D from "./dialogs.js";

const PALETTE = ["#ffffff", "#d9d9d9", "#a6a6a6", "#737373", "#404040", "#1c1c1c", "#f9d3b6", "#e0ac87", "#b97a56", "#7d4a2a", "#4a2a16", "#ff6b6b", "#d02f2f", "#7a1717",
  "#ffb36b", "#ff7a18", "#b34d00", "#ffe066", "#f2c230", "#a67c00", "#9be564", "#5cb83a", "#2f6b1f", "#62d6c4", "#2aa198", "#145c55", "#7fc4ff", "#3a86ff", "#1e3a8a",
  "#c49bff", "#8e44ad", "#4a1d6b", "#ff9ecb", "#e84393", "#8b1e55"];

let left, right, fields = [], outlinerBox = null, outSig = "", thumbs = [];
export function buildPanels() {
  left = $("#left"); right = $("#right");
  left.innerHTML = ""; right.innerHTML = ""; fields = []; outlinerBox = null; outSig = ""; thumbs = [];
  if (!S.p) return;
  right.classList.toggle("texmode", S.mode === "paint");
  if (S.mode === "paint") { buildPaintLeft(); right.appendChild(A.texBox); }
  if (S.mode === "model") { buildModelLeft(); right.appendChild(h("div", { id: "insp", class: "insp" })); right.appendChild(A.texBox); buildInspector(); }
  if (S.mode === "anim") { buildAnimLeft(); right.appendChild(h("div", { id: "insp", class: "insp" })); buildAnimInspector(); }
  buildViewTop();
  setTimeout(() => { A.TV.fitted = false; A.TV.draw(); }, 0);
}
export function refreshInspector(kind) {
  if (!S.p) return;
  if (S.mode === "model") {
    if (kind === "select") { buildInspector(); markOutliner(); }
    else { const sig = outlinerSig(); if (sig !== outSig) buildOutliner(); fields.forEach((f) => f.el.setValue && f.el.setValue(f.get())); }
  } else if (S.mode === "anim") {
    if (kind === "select") buildAnimInspector(); else fields.forEach((f) => f.el.setValue && f.el.setValue(f.get()));
  } else if (S.mode === "paint" && kind === "select") buildPaintLeft(true);
}
const reg = (el, get) => { fields.push({ el, get }); return el; };
const seg = (items, value, onPick) => {
  const box = h("div", { class: "seg" });
  for (const [v, ic, label, hint] of items) {
    const b = h("button", { type: "button", class: v === value ? "on" : "", title: hint || label, "data-hint": hint || label, onclick: () => { box.querySelectorAll(".on").forEach((x) => x.classList.remove("on")); b.classList.add("on"); onPick(v); } }, ic ? icon(ic, 15) : null, label && !ic ? label : null);
    box.appendChild(b);
  }
  return box;
};

// テクスチャのカード（差し替え・保存・細かさ）… モデルとアニメのパネルに出す
function texCard() {
  const cv = h("canvas", { width: 64, height: 64 }), info = h("small", { class: "sub" });
  const draw = () => {
    const t = S.p.tex, x = cv.getContext("2d"), s = Math.min(64 / t.w, 64 / t.h);
    x.clearRect(0, 0, 64, 64); x.imageSmoothingEnabled = false; x.drawImage(t.canvas, (64 - t.w * s) / 2, (64 - t.h * s) / 2, t.w * s, t.h * s);
    info.textContent = `${t.w}×${t.h}`;
  };
  thumbs.push(draw); draw();
  return h("div", { class: "texcard" }, cv, h("div", { class: "tc-r" }, info,
    h("div", { class: "row", style: { margin: 0 } }, btn("差し替え", () => A.pickTexture(), { icon: "upload", hint: "自分の PNG に差し替え" }), btn("", () => A.saveTexturePNG(), { icon: "download", hint: "PNG で保存" }), btn("", () => D.hdDialog(), { icon: "zoomIn", hint: "細かさ（HD）" }))));
}
on("texture", () => thumbs.forEach((f) => f()));

// ---------------------------------------------------------------- 3D の上（モードごと）
function buildViewTop() {
  const top = $("#vtop"); top.innerHTML = "";
  if (S.mode === "model") {
    top.append(seg([["move", "move", "", "移動（W）"], ["size", "resize", "", "サイズ（S）"]], S.gizmoMode, (v) => { S.gizmoMode = v; A.redraw(); }),
      seg([[1, null, "1", "1 ドットずつ"], [0.5, null, "½", "0.5 ずつ"], [0.25, null, "¼", "0.25 ずつ"], [0.1, null, ".1", "0.1 ずつ"]], S.snap, (v) => (S.snap = v)));
  }
  if (S.p.kind === "skin" && S.mode === "paint") {
    top.append(selectF("", [["stand", "立つ"], ["walk", "歩く"], ["run", "走る"], ["wave", "手をふる"], ["dance", "ダンス"], ["attack", "攻撃"], ["tpose", "T ポーズ"]], S.pose, (v) => { S.pose = v; A.redraw(); }, "プレビューのポーズ"));
  }
}
on("gizmo", () => buildViewTop());

// ---------------------------------------------------------------- ペイント（左）
function buildPaintLeft(keepScroll) {
  const st = left.scrollTop;
  left.innerHTML = "";
  const P = S.painter;
  const tools = h("div", { class: "tools" }, TOOLS.map((t) => h("button", { type: "button", class: "tool" + (P.tool === t.id ? " on" : ""), title: `${t.name}（${t.key.toUpperCase()}）`, "aria-label": t.name, "data-hint": `${t.name}（${t.key.toUpperCase()}）　${t.hint}`, onclick: () => { P.tool = t.id; emit("tool"); } }, icon(t.icon, 18))));
  const opts = h("div", { class: "topts" });
  if (P.paints) opts.append(slider({ label: "太さ", value: P.size, min: 1, max: 8, step: 1, onInput: (v) => { P.size = v; }, hint: "[ ] キーでも変えられます" }));
  if (P.tool === "noise") opts.append(slider({ label: "ゆらぎ", value: P.noise, min: 0.02, max: 0.4, step: 0.01, onInput: (v) => (P.noise = v) }));
  if (P.tool === "lighten" || P.tool === "darken") opts.append(slider({ label: "強さ", value: P.strength, min: 0.03, max: 0.4, step: 0.01, onInput: (v) => (P.strength = v) }));
  if (P.tool === "fill") opts.append(chips([["flood", "つながった所"], ["face", "面"], ["cube", "パーツ"]], P.fillMode, (v) => (P.fillMode = v)));
  if (P.tool === "stamp") {
    opts.append(h("div", { class: "stampw" }, S.stamp ? h("img", { src: S.stamp.src, alt: "" }) : null, h("span", { class: "sub", style: { flex: 1, margin: 0 } }, S.stamp ? S.stamp.name : "テクスチャ未選択"), btn("えらぶ", () => D.texgenDialog({ stamp: true }), { icon: "texture" })));
  }
  opts.append(check("左右対称（K）", P.mirror, (v) => { P.mirror = v; }, "反対側にも同じようにぬる"), check("面からはみ出さない", P.faceOnly, (v) => (P.faceOnly = v)));
  if (S.p.kind === "skin") opts.append(h("div", { class: "lab" }, "ぬるレイヤー"), chips([["auto", "自動"], ["base", "内側"], ["outer", "外側"]], S.layer, (v) => { S.layer = v; }));
  left.append(section("ツール", [tools, opts]));

  // 色
  const big = h("button", { type: "button", class: "cbig", style: { background: rgba(P.color) }, title: "いまの色", "aria-label": "いまの色", onclick: () => ci.click() });
  const small = h("button", { type: "button", class: "csmall", style: { background: rgba(P.color2) }, title: "2 つめの色（X で入れかえ）", "aria-label": "2 つめの色", onclick: () => { const c = P.color; P.color = P.color2; P.color2 = c; emit("color"); } });
  const ci = colorInput(rgbToHex(P.color), (hx) => { const c = hexToRgb(hx); c[3] = P.color[3]; P.color = c; big.style.background = rgba(P.color); hexIn.value = hx; rampBox.replaceWith((rampBox = mkRamp())); });
  ci.className = "cinput";
  const hexIn = h("input", { type: "text", class: "hexin", value: rgbToHex(P.color), maxlength: 7, "aria-label": "色のコード", onchange: (e) => { if (/^#?[0-9a-f]{6}$/i.test(e.target.value)) { const c = hexToRgb(e.target.value); c[3] = P.color[3]; P.color = c; emit("color"); } } });
  const mkRamp = () => h("div", { class: "rampw", title: "かげ ← → ひかり" }, swatches(ramp(P.color, 7).map(rgbToHex), "", (hx) => { const c = hexToRgb(hx); c[3] = P.color[3]; P.color = c; big.style.background = rgba(c); ci.value = hx; hexIn.value = hx; }));
  let rampBox = mkRamp();
  left.append(section("色", [
    h("div", { class: "cpick" }, h("div", { class: "cstack" }, big, small), ci, hexIn),
    slider({ label: "不透明度", value: P.color[3], min: 0, max: 255, step: 1, onInput: (v) => { P.color[3] = v; big.style.background = rgba(P.color); } }),
    h("div", { class: "lab" }, "かげ・ひかり"), rampBox,
    h("div", { class: "lab" }, "パレット"), swatches(PALETTE, "", (hx) => setColor(hx)),
    S.recent.length ? [h("div", { class: "lab" }, "最近"), swatches(S.recent, "", (hx) => setColor(hx))] : null,
  ]));

  if (S.p.kind === "skin") {
    const vis = h("div", { class: "partvis" }, Object.entries(SKIN_GROUPS).map(([g, d]) => h("button", { type: "button", class: "pv" + (S.skinVis[g] ? " on" : ""), title: `${d.jp} の表示`, onclick: (e) => { S.skinVis[g] = !S.skinVis[g]; e.currentTarget.classList.toggle("on"); A.applyVisibility(); } }, d.jp)));
    const lay = h("div", { class: "partvis" }, [["base", "内側"], ["outer", "外側"]].map(([k, l]) => h("button", { type: "button", class: "pv" + (S.skinVis[k] ? " on" : ""), title: `${l}レイヤーの表示`, onclick: (e) => { S.skinVis[k] = !S.skinVis[k]; e.currentTarget.classList.toggle("on"); A.applyVisibility(); } }, l)));
    left.append(section("スキン", [
      vis, h("div", { style: { height: "4px" } }), lay,
      h("div", { class: "lab" }, "うで"),
      chips([[false, "4 ドット"], [true, "3 ドット"]], !!S.p.slim, (v) => { if (!!v === !!S.p.slim) return; pushUndo(); convertSlim(S.p, v); S.p.bones = A.skinBones(v); changed("model", "texture"); A.R && A.R.markDirty(); }),
      h("div", { class: "row" }, btn("スキンメーカー", () => D.skinMakerDialog(), { icon: "wand" }), btn("PNG", () => A.pickTexture(), { icon: "upload", hint: "スキンの画像を読みこむ" })),
    ]));
  }

  const target = () => { const f = selCube(); return f ? [f.cube] : allCubes(S.p).map((x) => x.cube); };
  const done = () => { emit("texture"); emit("dirty"); };
  left.append(section("テクスチャ", [
    h("div", { class: "list2" },
      btn("質感・公式", () => D.texgenDialog(), { icon: "texture", hint: "マイクラのテクスチャ・自動生成の質感" }),
      btn("顔", () => D.faceDialog(), { icon: "smile", hint: "えらんだパーツに顔をかく" }),
      btn("陰影", () => { pushUndo(); autoShade(S.p, target()); done(); }, { icon: "contrast", hint: "上を明るく・下を暗く" }),
      btn("ざらざら", () => { pushUndo(); addNoise(S.p, null, 0.06, Math.floor(Math.random() * 1e6)); done(); }, { icon: "sparkle", hint: "色を少しゆらす" }),
      btn("ふちどり", () => { pushUndo(); outlineFaces(S.p, target()); done(); }, { icon: "square", hint: "面のふちを暗く" }),
      btn("色かえ", () => D.adjustDialog(), { icon: "sliders", hint: "色合い・あざやかさ・明るさ" }),
      btn("置きかえ", () => D.replaceDialog(), { icon: "swap", hint: "ある色を別の色に" }),
      S.p.kind !== "skin" ? btn("名前で着色", () => D.autoColorDialog(), { icon: "wand", hint: "パーツの名前から色をきめる" }) : null,
      btn("HD", () => D.hdDialog(), { icon: "zoomIn", hint: "ドットを 2 倍に細かく" }),
      btn("差し替え", () => A.pickTexture(), { icon: "upload", hint: "自分の PNG に差し替え" }),
    ),
    selCube() ? h("p", { class: "sub" }, `対象：${selCube().cube.name || selCube().bone.name}`) : null,
  ]));
  if (keepScroll) left.scrollTop = st;
}
const rgba = (c) => `rgba(${c[0]},${c[1]},${c[2]},${(c[3] ?? 255) / 255})`;
function setColor(hx) { const c = hexToRgb(hx); c[3] = S.painter.color[3]; S.painter.color = c; emit("color"); }
on("tool", () => { if (S.mode === "paint") buildPaintLeft(true); });
on("color", () => { if (S.mode === "paint") buildPaintLeft(true); });
on("stamp", () => { if (S.mode === "paint") buildPaintLeft(true); });

// ---------------------------------------------------------------- モデル（左）
function buildModelLeft() {
  left.append(section("追加", [h("div", { class: "list2" },
    btn("立方体", () => A.addCube(), { icon: "cube", hint: "立方体を足す（えらんだ立方体の上に積む）" }),
    btn("ボーン", () => A.addBone(), { icon: "bone", hint: "動かすときのまとまり" }),
    btn("形", () => D.shapesDialog(), { icon: "shapes", hint: "円柱・球・階段など" }),
    btn("テクスチャ", () => D.texgenDialog(), { icon: "texture", hint: "えらんだパーツに質感をはる" }))]));
  outlinerBox = h("div", { class: "outliner", ondragover: (e) => e.preventDefault(), ondrop: (e) => dropOn(e, null) });
  left.append(section("パーツ", [outlinerBox]));
  buildOutliner();
}
function outlinerSig() { return S.p.bones.map((b) => `${b.id}:${b.name}:${b.parent}:${b.visible}:` + b.cubes.map((c) => c.id + (c.name || "") + c.visible).join(",")).join("|"); }
function buildOutliner() {
  if (!outlinerBox) return;
  outSig = outlinerSig();
  outlinerBox.innerHTML = "";
  const eye = (obj) => h("button", { type: "button", class: "eye" + (obj.visible ? "" : " off"), title: "表示・非表示", "aria-label": "表示・非表示", onclick: (e) => { e.stopPropagation(); obj.visible = !obj.visible; changed("model"); } }, icon(obj.visible ? "eye" : "eyeOff", 14));
  for (const b of orderedBones(S.p)) {
    const d = b._depth || 0;
    outlinerBox.appendChild(h("div", { class: "ol bone", "data-id": b.id, draggable: true, style: { paddingLeft: 6 + d * 14 + "px" }, onclick: () => select(b, null),
      ondragstart: (e) => e.dataTransfer.setData("text/plain", "b:" + b.id), ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add("over"); }, ondragleave: (e) => e.currentTarget.classList.remove("over"), ondrop: (e) => dropOn(e, b) },
      h("span", { class: "oi" }, icon("bone", 13)), h("span", { class: "on" }, b.name), b.cubes.length ? h("span", { class: "oc" }, b.cubes.length) : null, eye(b)));
    b.cubes.forEach((c, i) => {
      outlinerBox.appendChild(h("div", { class: "ol cube", "data-id": c.id, draggable: true, style: { paddingLeft: 22 + d * 14 + "px" }, onclick: () => select(b, c), ondragstart: (e) => e.dataTransfer.setData("text/plain", "c:" + c.id) },
        h("span", { class: "oi" }, icon("cube", 13)), h("span", { class: "on" }, c.name || `立方体 ${i + 1}`), eye(c)));
    });
  }
  markOutliner();
}
function markOutliner() {
  if (!outlinerBox) return;
  outlinerBox.querySelectorAll(".ol").forEach((el) => el.classList.toggle("sel", el.dataset.id === (S.sel.cube || (S.sel.bone && !S.sel.cube ? S.sel.bone : ""))));
}
function dropOn(e, bone) {
  e.preventDefault(); e.stopPropagation();
  e.currentTarget.classList && e.currentTarget.classList.remove("over");
  const s = e.dataTransfer.getData("text/plain"); if (!s) return;
  const [t, id] = s.split(":");
  if (t === "c") {
    const f = findCube(S.p, id); if (!f) return;
    const dest = bone || S.p.bones[0]; if (!dest || dest === f.bone) return;
    A.modelChange(() => { f.bone.cubes.splice(f.bone.cubes.indexOf(f.cube), 1); dest.cubes.push(f.cube); }, { noUV: true });
    select(dest, f.cube);
  } else if (t === "b") {
    const b = boneById(S.p, id); if (!b || b === bone) return;
    if (bone && isAncestor(S.p, b, bone)) { toast("子どもの中には入れられません"); return; }
    A.modelChange(() => { b.parent = bone ? bone.id : null; }, { noUV: true });
    buildOutliner(); select(b, null);
  }
}

// 追加・けす・コピー
const targetBone = () => { const f = selCube(); if (f) return f.bone; return selBone() || S.p.bones[0] || null; };
A.addCube = () => {
  let bone = targetBone();
  if (!bone) A.modelChange(() => { bone = newBone({ name: "root" }); S.p.bones.push(bone); }, { noUV: true });
  const f = selCube();
  const size = f ? [...f.cube.size] : [4, 4, 4];
  const origin = f ? [f.cube.origin[0], r4(f.cube.origin[1] + f.cube.size[1]), f.cube.origin[2]] : [r4(bone.pivot[0] - 2), bone.pivot[1], r4(bone.pivot[2] - 2)];
  let c;
  A.modelChange(() => { c = newCube({ origin, size, name: `cube${allCubes(S.p).length + 1}` }); bone.cubes.push(c); });
  select(bone, c);
};
A.addBone = () => {
  const par = targetBone(), f = selCube();
  let b;
  A.modelChange(() => {
    b = newBone({ name: uniqueBoneName(S.p, "bone"), pivot: f ? cubeCenter(f.cube).map(r4) : par ? [...par.pivot] : [0, 0, 0] });
    b.parent = par ? par.id : null; S.p.bones.push(b);
  }, { noUV: true });
  select(b, null);
};
A.deleteSel = async () => {
  const f = selCube(), b = selBone();
  if (f) { A.modelChange(() => { f.bone.cubes.splice(f.bone.cubes.indexOf(f.cube), 1); }); select(f.bone, null); return; }
  if (!b) return;
  const kids = descendants(S.p, b);
  if ((b.cubes.length || kids.length) && !(await confirmBox(`「${b.name}」と中のパーツを消しますか？`, "消す", true))) return;
  const ids = new Set([b.id, ...kids.map((x) => x.id)]);
  A.modelChange(() => { S.p.bones = S.p.bones.filter((x) => !ids.has(x.id)); for (const a of S.p.anims) for (const id of ids) delete a.tracks[id]; });
  select(null, null);
};
function cloneBoneTree(b, parentId, copies, mirror) {
  const out = [];
  const nb = newBone({ name: uniqueBoneName(S.p, mirror ? mirrorName(b.name) === b.name ? b.name + "_mirror" : mirrorName(b.name) : b.name), pivot: mirror ? [r4(-b.pivot[0]), b.pivot[1], b.pivot[2]] : b.pivot, rotation: mirror ? [b.rotation[0], -b.rotation[1], -b.rotation[2]] : b.rotation });
  nb.parent = parentId;
  nb.cubes = b.cubes.map((c) => { const n = mirror ? mirrorCubeData(c) : newCube(c); n.id = newCube().id; copies.set(n.id, { from: c.id, mirror: !!mirror }); return n; });
  S.p.bones.push(nb); out.push(nb);
  for (const ch of S.p.bones.filter((x) => x.parent === b.id && x !== nb)) out.push(...cloneBoneTree(ch, nb.id, copies, mirror));
  return out;
}
A.duplicateSel = () => {
  const f = selCube(), b = selBone();
  if (f) {
    let n;
    A.modelChange((copies) => { n = newCube(f.cube); n.origin[0] = r4(n.origin[0] + n.size[0]); if (n.pivot) n.pivot[0] = r4(n.pivot[0] + n.size[0]); copies.set(n.id, { from: f.cube.id }); f.bone.cubes.push(n); });
    select(f.bone, n); return;
  }
  if (!b) return;
  let nb;
  A.modelChange((copies) => { nb = cloneBoneTree(b, b.parent, copies, false)[0]; });
  select(nb, null);
};
A.mirrorSel = () => {
  const f = selCube(), b = selBone();
  if (f) {
    let n, dest;
    A.modelChange((copies) => {
      n = mirrorCubeData(f.cube); copies.set(n.id, { from: f.cube.id, mirror: true });
      dest = boneByName(S.p, mirrorName(f.bone.name)) || f.bone; dest.cubes.push(n);
    });
    select(dest, n); return;
  }
  if (!b) return;
  let nb;
  A.modelChange((copies) => {
    const par = b.parent && boneById(S.p, b.parent), mp = par && boneByName(S.p, mirrorName(par.name));
    nb = cloneBoneTree(b, mp ? mp.id : b.parent, copies, true)[0];
  });
  select(nb, null);
};

// ---------------------------------------------------------------- モデル（右）
function buildInspector() {
  const box = $("#insp"); if (!box) return;
  box.innerHTML = ""; fields = []; thumbs = [];
  const f = selCube(), b = selBone();
  const set = (key, fn, noUV = true) => A.modelChange(fn, { key, noUV });
  const actions = (...k) => h("div", { class: "ibtns" }, ...k);
  if (f) {
    const c = f.cube, id = c.id;
    box.append(h("div", { class: "ihead" }, h("span", { class: "kind" }, icon("cube", 14)), h("input", { type: "text", class: "field sm", value: c.name || "", placeholder: "立方体の名前", onchange: (e) => set("n" + id, () => { c.name = e.target.value.trim(); }) })));
    box.append(reg(vec3Field("位置", c.origin, { step: S.snap, hint: "X 左右・Y 上下・Z 前後", onInput: (i, v) => set("o" + id, () => { const d = v - c.origin[i]; c.origin[i] = v; if (c.pivot) c.pivot[i] = r4(c.pivot[i] + d); }) }), () => c.origin));
    box.append(reg(vec3Field("サイズ", c.size, { step: S.snap, min: 0, hint: "16 で 1 ブロック", onInput: (i, v) => set("s" + id, () => { c.size[i] = Math.max(0, v); }, false) }), () => c.size));
    box.append(reg(vec3Field("回転", c.rotation, { step: 2.5, min: -360, max: 360, onInput: (i, v) => set("r" + id, () => { c.rotation[i] = v; if (!c.pivot) c.pivot = cubeCenter(c).map(r4); }) }), () => c.rotation));
    box.append(h("details", { class: "adv" }, h("summary", null, "くわしく"),
      reg(vec3Field("回転の中心", c.pivot || cubeCenter(c), { step: S.snap / 2, onInput: (i, v) => set("p" + id, () => { if (!c.pivot) c.pivot = cubeCenter(c).map(r4); c.pivot[i] = v; }) }), () => c.pivot || cubeCenter(c)),
      h("div", { class: "row" }, reg(numField({ label: "ふくらみ", value: c.inflate, step: 0.05, min: -2, max: 4, onInput: (v) => set("i" + id, () => { c.inflate = v; }) }), () => c.inflate)),
      c.faces ? h("div", { class: "row" }, btn("ボックス UV にする", () => set("bx" + id, () => { c.faces = null; }, false), { cls: "sm" })) :
        [h("div", { class: "row" }, reg(numField({ label: "U", value: c.uv[0], step: 1, min: 0, onInput: (v) => set("u" + id, () => { c.uv[0] = v; S.p.autoUV = false; }) }), () => c.uv[0]), reg(numField({ label: "V", value: c.uv[1], step: 1, min: 0, onInput: (v) => set("v" + id, () => { c.uv[1] = v; S.p.autoUV = false; }) }), () => c.uv[1])),
          check("UV を左右反転", c.mirror, (v) => set("m" + id, () => { c.mirror = v; }))],
      selectF("ボーン", S.p.bones.map((x) => [x.id, x.name]), f.bone.id, (v) => { const dest = boneById(S.p, v); if (!dest || dest === f.bone) return; A.modelChange(() => { f.bone.cubes.splice(f.bone.cubes.indexOf(c), 1); dest.cubes.push(c); }, { noUV: true }); select(dest, c); buildOutliner(); }),
    ));
    box.append(actions(ibtn("copy", "複製（Shift+D）", () => A.duplicateSel()), ibtn("mirror", "左右反転コピー", () => A.mirrorSel()), ibtn("target", "ここを見る（F）", () => A.frameSel()), ibtn("texture", "質感をはる", () => D.texgenDialog()), ibtn("smile", "顔をかく", () => D.faceDialog()), ibtn("trash", "消す（Delete）", () => A.deleteSel(), "danger")));
  } else if (b) {
    const id = b.id;
    box.append(h("div", { class: "ihead" }, h("span", { class: "kind" }, icon("bone", 14)), h("input", { type: "text", class: "field sm", value: b.name, onchange: (e) => { const n = uniqueBoneName(S.p, e.target.value.trim() || b.name, b); set("bn" + id, () => { b.name = n; }); buildOutliner(); } })));
    const opts = [["", "なし"], ...S.p.bones.filter((x) => x !== b && !isAncestor(S.p, b, x)).map((x) => [x.id, x.name])];
    box.append(selectF("親", opts, b.parent || "", (v) => { A.modelChange(() => { b.parent = v || null; }, { noUV: true }); buildOutliner(); }, "親が動くと子も動く"));
    box.append(reg(vec3Field("回転の中心", b.pivot, { step: S.snap / 2, hint: "うでなら肩、あしなら付け根", onInput: (i, v) => set("bp" + id, () => { b.pivot[i] = v; }) }), () => b.pivot));
    box.append(h("div", { class: "row" },
      btn("中心へ", () => { if (!b.cubes.length) return; set("bpc" + id, () => { b.pivot = centerOf(b.cubes); }); }, { cls: "sm" }),
      btn("上へ", () => { const cs = b.cubes; if (!cs.length) return; set("bpt" + id, () => { const c = centerOf(cs); c[1] = Math.max(...cs.map((x) => x.origin[1] + x.size[1])); b.pivot = c.map(r4); }); }, { cls: "sm", hint: "上のまん中（付け根）" })));
    box.append(reg(vec3Field("回転", b.rotation, { step: 2.5, min: -360, max: 360, onInput: (i, v) => set("br" + id, () => { b.rotation[i] = v; }) }), () => b.rotation));
    box.append(actions(ibtn("cube", "立方体を足す", () => A.addCube()), ibtn("bone", "子ボーン", () => A.addBone()), ibtn("copy", "複製", () => A.duplicateSel()), ibtn("mirror", "左右反転コピー", () => A.mirrorSel()), ibtn("trash", "消す", () => A.deleteSel(), "danger")));
  } else {
    const p = S.p;
    box.append(h("div", { class: "ihead" }, h("span", { class: "kind" }, icon("sliders", 14), "全体")));
    box.append(h("label", { class: "selw" }, h("span", null, "ID"), h("input", { type: "text", class: "field sm", value: p.ident, title: "ゲームの中の名前（a-z・0-9・_）", onchange: (e) => { pushUndo(); p.ident = sanitizeId(e.target.value, p.ident); p._identTouched = true; e.target.value = p.ident; emit("dirty"); } })));
    box.append(h("label", { class: "selw" }, h("span", null, "名前空間"), h("input", { type: "text", class: "field sm", value: p.ns, title: "ほかのアドオンとかぶらないための名前", onchange: (e) => { pushUndo(); p.ns = sanitizeId(e.target.value, "mayo"); e.target.value = p.ns; emit("dirty"); } })));
    box.append(check("UV を自動で整理", p.autoUV, (v) => { pushUndo(); p.autoUV = v; if (v) A.modelChange(() => {}, { noUndo: true }); emit("dirty"); }, "パーツを足したり大きさを変えたりしても、絵がついてくる"));
    box.append(h("div", { class: "row" }, btn("UV を整理", () => { const was = p.autoUV; p.autoUV = true; A.modelChange(() => {}); p.autoUV = was; }, { icon: "grid", cls: "sm" }), btn("チェック", () => D.checkDialog(), { icon: "checkCircle", cls: "sm" })));
    box.append(h("p", { class: "sub" }, `立方体 ${allCubes(p).length}・ボーン ${p.bones.length}`));
  }
  box.append(h("div", { class: "hr" }), texCard());
}
function centerOf(cs) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const c of cs) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], c.origin[i]); mx[i] = Math.max(mx[i], c.origin[i] + c.size[i]); }
  return mn.map((v, i) => r4((v + mx[i]) / 2));
}

// ---------------------------------------------------------------- アニメ（左）
function buildAnimLeft() {
  left.innerHTML = "";
  const list = h("div", { class: "alist" });
  for (const a of S.p.anims) {
    list.appendChild(h("div", { class: "aitem" + (a.id === S.anim.id ? " sel" : ""), onclick: () => { S.anim.id = a.id; S.anim.time = 0; S.anim.key = null; emit("anim"); buildAnimLeft(); buildAnimInspector(); } },
      h("span", { class: "an" }, a.name), h("span", { class: "al" }, `${r4(a.length)}s`)));
  }
  if (!S.p.anims.length) list.appendChild(h("div", { class: "empty" }, "下のプリセットから作れます"));
  left.append(section("アニメ", [list], { tools: [
    ibtn("plus", "新しく", async () => { const n = await promptBox("アニメの名前", "my_anim"); if (!n) return; pushUndo(); const a = newAnim(sanitizeId(n, "anim")); a.trigger = "none"; S.p.anims.push(a); S.anim.id = a.id; emit("anim"); buildAnimLeft(); buildAnimInspector(); }),
    ibtn("copy", "複製", () => { const a = curAnim(); if (!a) return; pushUndo(); const n = clone(a); n.id = newAnim().id; n.name = a.name + "_copy"; S.p.anims.push(n); S.anim.id = n.id; emit("anim"); buildAnimLeft(); }),
    ibtn("trash", "消す", async () => { const a = curAnim(); if (!a || !(await confirmBox(`「${a.name}」を消しますか？`, "消す", true))) return; pushUndo(); S.p.anims = S.p.anims.filter((x) => x !== a); S.anim.id = S.p.anims[0] ? S.p.anims[0].id : null; emit("anim"); buildAnimLeft(); buildAnimInspector(); }),
  ] }));
  left.append(section("プリセット", [h("div", { class: "presets" }, PRESETS.map((pr) => h("button", { type: "button", class: "preset", title: pr.name, "data-hint": `${pr.name}（ボーンの名前と位置から自動で作る）`, onclick: () => addPreset(pr.id) }, pr.name)))]));
}
async function addPreset(id) {
  let a = makePreset(S.p, id);
  if (a.error === "root") {
    if (!(await confirmBox("全体をまとめるボーン（root）を作りますか？", "作る"))) return;
    A.modelChange(() => { const r = newBone({ name: uniqueBoneName(S.p, "root"), pivot: [0, 0, 0] }); for (const b of S.p.bones) if (!b.parent) b.parent = r.id; S.p.bones.unshift(r); }, { noUV: true });
    a = makePreset(S.p, id);
  }
  if (a.error) { toast({ head: "head のボーンがありません", wing: "wing のボーンがありません", tail: "tail のボーンがありません", bones: "動かせるボーンが見つかりません（head・leftArm・rightLeg などの名前にしてください）" }[a.error] || "作れませんでした", "warn", 4200); return; }
  pushUndo();
  a.name = uniqueAnimName(id);
  S.p.anims.push(a); S.anim.id = a.id; S.anim.time = 0; S.anim.playing = true;
  emit("anim"); emit("playstate"); buildAnimLeft(); buildAnimInspector();
}
function uniqueAnimName(n) { const names = new Set(S.p.anims.map((a) => a.name)); if (!names.has(n)) return n; for (let i = 2; ; i++) if (!names.has(n + i)) return n + i; }

// ---------------------------------------------------------------- アニメ（右）
function buildAnimInspector() {
  const box = $("#insp"); if (!box) return;
  box.innerHTML = ""; fields = []; thumbs = [];
  const a = curAnim();
  if (!a) { box.append(h("div", { class: "empty" }, "アニメがありません"), h("div", { class: "hr" }), texCard()); return; }
  box.append(h("div", { class: "ihead" }, h("span", { class: "kind" }, icon("film", 14)), h("input", { type: "text", class: "field sm", value: a.name, onchange: (e) => { pushUndo(); a.name = sanitizeId(e.target.value, a.name); e.target.value = a.name; emit("anim"); buildAnimLeft(); } })));
  box.append(h("div", { class: "row" },
    numField({ label: "秒", value: a.length, step: 0.05, min: 0.05, max: 60, onCommit: (v) => { pushUndo(); a.length = v; emit("anim"); buildAnimLeft(); } }),
    selectF("", LOOPS, a.loop, (v) => { pushUndo(); a.loop = v; emit("anim"); })));
  box.append(selectF("ゲームで", TRIGGERS, a.trigger, (v) => { pushUndo(); a.trigger = v; emit("anim"); }, "アドオンで、いつこのアニメを動かすか"));
  box.append(h("div", { class: "ibtns" },
    btn("ループをつなぐ", () => { pushUndo(); loopClose(a); emit("anim"); }, { icon: "rotate", cls: "sm", hint: "最初と最後のポーズをそろえる" }),
    ibtn("minus", "ゆっくり", () => { pushUndo(); scaleTime(a, 1.5); emit("anim"); buildAnimInspector(); }), ibtn("plus", "はやく", () => { pushUndo(); scaleTime(a, 1 / 1.5); emit("anim"); buildAnimInspector(); })));
  const b = selBone();
  if (b) {
    const time = () => animTime(a, S.anim.time);
    const cur = (ch) => { const ps = evalAnim(a, time()).get(b.id); return ps ? ps[ch] : ch === "scl" ? [1, 1, 1] : [0, 0, 0]; };
    const setCh = (ch, i, v) => { pushUndo("k" + b.id + ch); const vec = cur(ch).slice(); vec[i] = v; const k = setKey(a, b.id, ch, time(), vec); S.anim.key = { bone: b.id, ch, t: k.t }; emit("anim"); };
    box.append(h("div", { class: "ihead2" }, icon("bone", 13), h("b", null, b.name), `${r4(time())}s`));
    for (const [i, ax] of ["回転 X", "回転 Y", "回転 Z"].entries()) box.append(reg(slider({ label: ax, value: cur("rot")[i], min: -180, max: 180, step: 1, unit: "°", onInput: (v) => setCh("rot", i, v), hint: "動かすと、いまの時間にキーが入ります" }), () => r4(cur("rot")[i])));
    box.append(h("details", { class: "adv" }, h("summary", null, "位置・大きさ"),
      ...["X", "Y", "Z"].map((ax, i) => reg(slider({ label: "位置 " + ax, value: cur("pos")[i], min: -24, max: 24, step: 0.25, onInput: (v) => setCh("pos", i, v) }), () => r4(cur("pos")[i]))),
      reg(slider({ label: "大きさ", value: cur("scl")[1], min: 0, max: 3, step: 0.01, onInput: (v) => { pushUndo("ks" + b.id); const k = setKey(a, b.id, "scl", time(), [v, v, v]); S.anim.key = { bone: b.id, ch: "scl", t: k.t }; emit("anim"); } }), () => r4(cur("scl")[1]))));
    const tr = trackOf(a, b.id);
    const sk = S.anim.key && S.anim.key.bone === b.id && tr && tr[S.anim.key.ch] ? tr[S.anim.key.ch].find((k) => Math.abs(k.t - S.anim.key.t) < 0.005) : null;
    if (sk) {
      box.append(h("div", { class: "keybox" }, h("div", { class: "ihead2" }, icon("diamond", 12), h("b", null, `${CH_JP[S.anim.key.ch]} ${r4(sk.t)}s`)),
        h("div", { class: "row" }, selectF("", INTERPS, sk.i || "linear", (v) => { pushUndo(); sk.i = v; emit("anim"); }, "つぎのキーまでの動き方"), ibtn("trash", "このキーを消す", () => { pushUndo(); const arr = tr[S.anim.key.ch]; arr.splice(arr.indexOf(sk), 1); cleanTracks(a); S.anim.key = null; emit("anim"); buildAnimInspector(); }, "danger"))));
    }
    const mirrorTo = boneByName(S.p, mirrorName(b.name));
    box.append(h("div", { class: "ibtns" },
      mirrorTo && mirrorTo !== b ? btn(mirrorTo.name, () => { pushUndo(); mirrorTrackTo(S.p, a, b, false); emit("anim"); }, { icon: "mirror", cls: "sm", hint: `${mirrorTo.name} に左右反転コピー` }) : null,
      mirrorTo && mirrorTo !== b ? btn("半分ずらす", () => { pushUndo(); mirrorTrackTo(S.p, a, b, true); emit("anim"); }, { icon: "mirror", cls: "sm", hint: "歩くときの左右のように、半分ずらしてコピー" }) : null,
      ibtn("trash", "このボーンのキーを全部消す", () => { pushUndo(); delete a.tracks[b.id]; S.anim.key = null; emit("anim"); buildAnimInspector(); }, "danger")));
  }
  box.append(h("div", { class: "hr" }), texCard());
}
on("animtime", () => { if (S.mode === "anim") fields.forEach((f) => f.el.setValue && f.el.setValue(f.get())); });
on("anim", () => { if (S.mode === "anim") fields.forEach((f) => f.el.setValue && f.el.setValue(f.get())); emit("dirty"); A.redraw(); });
on("keysel", () => { if (S.mode === "anim") buildAnimInspector(); });
