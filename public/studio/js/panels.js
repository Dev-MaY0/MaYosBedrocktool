// =====================================================================
//  BE スタジオ … 左右のパネル（モードごと）
//  制作: MaYo (mayo01297)  二次配布禁止
// =====================================================================
import { S, A, on, emit, changed, pushUndo, select, selCube, selBone, curAnim } from "./state.js";
import { h, $, rgbToHex, hexToRgb, ramp, r4, sanitizeId, clone } from "./util.js";
import { section, btn, row, numField, vec3Field, slider, select as selectF, check, colorInput, chips, swatches, toast, confirmBox, promptBox } from "./ui.js";
import { TOOLS } from "./paint.js";
import { orderedBones, newBone, newCube, boneById, findCube, descendants, isAncestor, mirrorCubeData, mirrorName, uniqueBoneName, boneByName, cubeCenter, allCubes, texSync, texScale } from "./model.js";
import { SKIN_GROUPS, convertSlim } from "./skin.js";
import { autoShade, addNoise, outlineFaces } from "./texgen.js";
import { CH, CH_JP, INTERPS, LOOPS, TRIGGERS, PRESETS, evalAnim, animTime, setKey, makePreset, newAnim, mirrorTrackTo, loopClose, scaleTime, cleanTracks, trackOf } from "./anim.js";
import * as D from "./dialogs.js";

const PALETTE = ["#ffffff", "#d9d9d9", "#a6a6a6", "#737373", "#404040", "#1c1c1c", "#f9d3b6", "#e0ac87", "#b97a56", "#7d4a2a", "#4a2a16", "#ff6b6b", "#d02f2f", "#7a1717",
  "#ffb36b", "#ff7a18", "#b34d00", "#ffe066", "#f2c230", "#a67c00", "#9be564", "#5cb83a", "#2f6b1f", "#62d6c4", "#2aa198", "#145c55", "#7fc4ff", "#3a86ff", "#1e3a8a",
  "#c49bff", "#8e44ad", "#4a1d6b", "#ff9ecb", "#e84393", "#8b1e55"];

let left, right, fields = [], outlinerBox = null, outSig = "";
export function buildPanels() {
  left = $("#left"); right = $("#right");
  left.innerHTML = ""; right.innerHTML = ""; fields = []; outlinerBox = null; outSig = "";
  if (!S.p) return;
  if (S.mode === "paint") { buildPaintLeft(); right.appendChild(A.texBox); right.classList.add("texmode"); }
  else right.classList.remove("texmode");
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

// ---------------------------------------------------------------- 3D の上のボタン（モードごと）
function buildViewTop() {
  const top = $("#vtop"); top.innerHTML = "";
  if (S.mode === "model") {
    top.append(chips([["move", "✥ 移動 (W)"], ["size", "⇲ サイズ (S)"]], S.gizmoMode, (v) => { S.gizmoMode = v; A.redraw(); }, "dark"),
      chips([[1, "1"], [0.5, "½"], [0.25, "¼"], [0.1, "0.1"]], S.snap, (v) => { S.snap = v; }, "dark snapc"));
  }
  if (S.p.kind === "skin" && S.mode === "paint") {
    top.append(selectF("", [["stand", "🧍 立つ"], ["walk", "🚶 歩く"], ["run", "🏃 走る"], ["wave", "👋 手をふる"], ["dance", "💃 ダンス"], ["attack", "⚔️ 攻撃"], ["tpose", "✝ T ポーズ"]], S.pose, (v) => { S.pose = v; A.redraw(); }, "プレビューのポーズ（ぬりながら動きを確認できます）"));
  }
}
on("gizmo", () => buildViewTop());

// ---------------------------------------------------------------- ペイント（左）
function buildPaintLeft(keepScroll) {
  const st = left.scrollTop;
  left.innerHTML = "";
  const P = S.painter;
  // ツール
  const toolBox = h("div", { class: "tools" }, TOOLS.map((t) => h("button", { type: "button", class: "tool" + (P.tool === t.id ? " on" : ""), "data-hint": `${t.name}${t.key ? `（${t.key.toUpperCase()}）` : ""}… ${t.hint}`, onclick: () => { P.tool = t.id; emit("tool"); } }, h("span", { class: "ti" }, t.icon), h("span", { class: "tn" }, t.name))));
  const opts = h("div", { class: "topts" });
  if (P.paints) opts.append(slider({ label: "太さ", value: P.size, min: 1, max: 8, step: 1, onInput: (v) => { P.size = v; }, hint: "ペンの太さ（[ と ] キーでも変えられます）" }));
  if (P.tool === "noise") opts.append(slider({ label: "ゆらぎ", value: P.noise, min: 0.02, max: 0.4, step: 0.01, onInput: (v) => (P.noise = v), hint: "色のゆれの強さ" }));
  if (P.tool === "lighten" || P.tool === "darken") opts.append(slider({ label: "強さ", value: P.strength, min: 0.03, max: 0.4, step: 0.01, onInput: (v) => (P.strength = v) }));
  if (P.tool === "fill") opts.append(chips([["flood", "つながった所"], ["face", "面ぜんぶ"], ["cube", "パーツぜんぶ"]], P.fillMode, (v) => (P.fillMode = v)));
  opts.append(check("左右対称（K）", P.mirror, (v) => { P.mirror = v; }, "右うでをぬると左うでにも同じようにぬれます（どんなモデルでも OK）"));
  opts.append(check("面からはみ出さない", P.faceOnly, (v) => (P.faceOnly = v), "ぬっている面の外（となりのパーツの絵）にはみ出さないようにします"));
  if (S.p.kind === "skin") opts.append(h("div", { class: "lab" }, "ぬるレイヤー"), chips([["auto", "自動"], ["base", "内側"], ["outer", "外側"]], S.layer, (v) => { S.layer = v; }, ""));
  left.append(section("🖌 ツール", [toolBox, opts]));

  // 色
  const big = h("button", { type: "button", class: "cbig", style: { background: rgba(P.color) }, "data-hint": "いまの色。クリックで色をえらぶ", onclick: () => ci.click() });
  const small = h("button", { type: "button", class: "csmall", style: { background: rgba(P.color2) }, "data-hint": "2 つめの色（グラデの下の色）。クリックで入れかえ（X）", onclick: () => { const c = P.color; P.color = P.color2; P.color2 = c; emit("color"); } });
  const ci = colorInput(rgbToHex(P.color), (hx) => { const c = hexToRgb(hx); c[3] = P.color[3]; P.color = c; big.style.background = rgba(P.color); rampBox.replaceWith((rampBox = mkRamp())); });
  ci.className = "cinput";
  const hexIn = h("input", { type: "text", class: "hexin", value: rgbToHex(P.color), maxlength: 7, "aria-label": "色のコード", onchange: (e) => { if (/^#?[0-9a-f]{6}$/i.test(e.target.value)) { const c = hexToRgb(e.target.value); c[3] = P.color[3]; P.color = c; emit("color"); } } });
  const mkRamp = () => h("div", { class: "rampw" }, h("div", { class: "lab" }, "かげ ← → ひかり（クリックでえらぶ）"), swatches(ramp(P.color, 7).map(rgbToHex), "", (hx) => { const c = hexToRgb(hx); c[3] = P.color[3]; P.color = c; big.style.background = rgba(c); ci.value = hx; hexIn.value = hx; }));
  let rampBox = mkRamp();
  left.append(section("🎨 色", [
    h("div", { class: "cpick" }, h("div", { class: "cstack" }, big, small), ci, hexIn),
    slider({ label: "不透明度", value: P.color[3], min: 0, max: 255, step: 1, onInput: (v) => { P.color[3] = v; big.style.background = rgba(P.color); }, hint: "255 = くっきり。外側レイヤーで半とうめいにしたいときに下げます" }),
    rampBox,
    h("div", { class: "lab" }, "パレット"), swatches(PALETTE, "", (hx) => setColor(hx)),
    S.recent.length ? [h("div", { class: "lab" }, "さっき使った色"), swatches(S.recent, "", (hx) => setColor(hx))] : null,
  ]));

  // スキン
  if (S.p.kind === "skin") {
    const vis = h("div", { class: "partvis" }, Object.entries(SKIN_GROUPS).map(([g, d]) => h("button", { type: "button", class: "pv" + (S.skinVis[g] ? " on" : ""), onclick: (e) => { S.skinVis[g] = !S.skinVis[g]; e.currentTarget.classList.toggle("on"); A.applyVisibility(); }, "data-hint": `${d.jp} を表示する／かくす（かくすと、うでの内側などがぬりやすい）` }, d.jp)));
    const lay = h("div", { class: "partvis" }, [["base", "内側"], ["outer", "外側（服・髪）"]].map(([k, l]) => h("button", { type: "button", class: "pv" + (S.skinVis[k] ? " on" : ""), onclick: (e) => { S.skinVis[k] = !S.skinVis[k]; e.currentTarget.classList.toggle("on"); A.applyVisibility(); } }, l)));
    left.append(section("🧍 スキン", [
      h("div", { class: "lab" }, "表示するパーツ"), vis, h("div", { class: "lab" }, "レイヤー"), lay,
      h("div", { class: "lab" }, "うでの太さ"),
      chips([[false, "スティーブ（4 ドット）"], [true, "アレックス（3 ドット）"]], !!S.p.slim, (v) => { if (!!v === !!S.p.slim) return; pushUndo(); convertSlim(S.p, v); S.p.bones = A.skinBones(v); changed("model", "texture"); A.R && A.R.markDirty(); toast(v ? "アレックス（細いうで）にしました" : "スティーブ（太いうで）にしました"); }),
      row(btn("🪄 かんたんスキンメーカー", () => D.skinMakerDialog(), { cls: "accent", hint: "髪型・服・目などをえらぶだけでスキンができます" })),
      row(btn("🖼 画像を読みこむ", () => A.pickFile(".png,.jpg,.jpeg,.webp"), { hint: "PNG のスキンを読みこんで、続きをぬれます（64×32 の古い形も OK）" })),
    ]));
  }

  // おまかせ機能
  const target = () => { const f = selCube(); return f ? [f.cube] : allCubes(S.p).map((x) => x.cube); };
  const tname = () => { const f = selCube(); return f ? `「${f.cube.name || f.bone.name}」` : "全部のパーツ"; };
  left.append(section("✨ おまかせ機能", [
    h("p", { class: "sub" }, selCube() ? `えらんでいるパーツ：${tname()}（えらぶ ツールで変えられます）` : "えらぶ ツールでパーツを選ぶと、そのパーツだけにかけられます"),
    h("div", { class: "magic" },
      btn("🧱 テクスチャ生成", () => D.texgenDialog(), { hint: "石・木・金属・布など、マイクラ風の質感を自動でぬります" }),
      btn("🙂 顔をかく", () => D.faceDialog(), { hint: "えらんだパーツの前の面に、目と口をかきます" }),
      btn("🌓 陰影をつける", () => { pushUndo(); autoShade(S.p, target()); emit("texture"); emit("dirty"); toast(`${tname()}に陰影をつけました`); }, { hint: "上を明るく・下を暗くして立体的に見せます" }),
      btn("✨ ざらざら", () => { pushUndo(); const f = selCube(); addNoise(S.p, null, 0.06, Math.floor(Math.random() * 1e6)); emit("texture"); emit("dirty"); }, { hint: "少しだけ色をゆらして、マイクラっぽい質感にします（全体）" }),
      btn("▣ ふちどり", () => { pushUndo(); outlineFaces(S.p, target()); emit("texture"); emit("dirty"); }, { hint: "面のふちを少し暗くして、形をはっきりさせます" }),
      btn("🎚 色をかえる", () => D.adjustDialog(), { hint: "色合い・あざやかさ・明るさを変えて、色ちがいを作ります" }),
      btn("🔁 色を置きかえ", () => D.replaceDialog(), { hint: "ある色を、まとめて別の色にします" }),
      S.p.kind !== "skin" ? btn("🎨 名前でおまかせ着色", () => D.autoColorDialog(), { hint: "パーツの名前（eye・leaf・wood など）から色を決めてぬります" }) : null,
      btn("🔍 細かくする（HD）", () => D.hdDialog(), { hint: "絵のドットを 2 倍に細かくします（形はそのまま）" }),
      btn("🖼 画像を読みこむ", () => A.pickFile(".png,.jpg,.jpeg,.webp"), { hint: "PNG をテクスチャとして読みこみます" }),
    ),
  ]));
  if (keepScroll) left.scrollTop = st;
}
const rgba = (c) => `rgba(${c[0]},${c[1]},${c[2]},${(c[3] ?? 255) / 255})`;
function setColor(hx) { const c = hexToRgb(hx); c[3] = S.painter.color[3]; S.painter.color = c; emit("color"); }
on("tool", () => { if (S.mode === "paint") buildPaintLeft(true); });
on("color", () => { if (S.mode === "paint") buildPaintLeft(true); });
on("recent", () => {});

// ---------------------------------------------------------------- モデル（左）
function buildModelLeft() {
  left.append(section("➕ 追加", [
    h("div", { class: "magic" },
      btn("🟧 立方体", () => A.addCube(), { cls: "accent", hint: "えらんでいるボーンに立方体を足します（えらんだ立方体の上に積みます）" }),
      btn("🦴 ボーン", () => A.addBone(), { hint: "ボーン＝動かすときのまとまり（うで・あし など）" }),
      btn("🔷 形を追加", () => D.shapesDialog(), { hint: "円柱・球・階段などを、立方体の組み合わせで作ります" }),
    ),
    h("p", { class: "sub" }, "UV（絵の場所）は自動でならびます。サイズを変えても、ぬった絵はついてきます。"),
  ]));
  outlinerBox = h("div", { class: "outliner", ondragover: (e) => e.preventDefault(), ondrop: (e) => dropOn(e, null) });
  left.append(section("🗂 パーツ一覧", [outlinerBox, h("p", { class: "sub" }, "ドラッグで、ほかのボーンの中へ動かせます。👁 で表示・非表示。")]));
  buildOutliner();
}
function outlinerSig() { return S.p.bones.map((b) => `${b.id}:${b.name}:${b.parent}:${b.visible}:` + b.cubes.map((c) => c.id + (c.name || "") + c.visible).join(",")).join("|"); }
function buildOutliner() {
  if (!outlinerBox) return;
  outSig = outlinerSig();
  outlinerBox.innerHTML = "";
  for (const b of orderedBones(S.p)) {
    const d = b._depth || 0;
    const br = h("div", { class: "ol bone", "data-id": b.id, draggable: true, style: { paddingLeft: 4 + d * 14 + "px" }, onclick: () => select(b, null),
      ondragstart: (e) => e.dataTransfer.setData("text/plain", "b:" + b.id), ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add("over"); }, ondragleave: (e) => e.currentTarget.classList.remove("over"), ondrop: (e) => dropOn(e, b) },
      h("button", { type: "button", class: "eye", "aria-label": "表示", onclick: (e) => { e.stopPropagation(); b.visible = !b.visible; changed("model"); } }, b.visible ? "👁" : "◌"),
      h("span", { class: "oi" }, "🦴"), h("span", { class: "on" }, b.name), b.cubes.length ? h("span", { class: "oc" }, b.cubes.length) : null);
    outlinerBox.appendChild(br);
    b.cubes.forEach((c, i) => {
      outlinerBox.appendChild(h("div", { class: "ol cube", "data-id": c.id, draggable: true, style: { paddingLeft: 22 + d * 14 + "px" }, onclick: () => select(b, c), ondragstart: (e) => e.dataTransfer.setData("text/plain", "c:" + c.id) },
        h("button", { type: "button", class: "eye", "aria-label": "表示", onclick: (e) => { e.stopPropagation(); c.visible = !c.visible; changed("model"); } }, c.visible ? "👁" : "◌"),
        h("span", { class: "oi" }, "▪"), h("span", { class: "on" }, c.name || `立方体 ${i + 1}`)));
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
    if (bone && isAncestor(S.p, b, bone)) { toast("自分の子どもの中には入れられません"); return; }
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
  toast("立方体を足しました。矢印をドラッグして動かせます");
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
  if ((b.cubes.length || kids.length) && !(await confirmBox(`ボーン「${b.name}」と、その中のパーツ（子ボーン ${kids.length} 個）を消しますか？`, "消す", true))) return;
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
    select(f.bone, n); toast("複製しました（となりに置きました）"); return;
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
    select(dest, n); toast("左右反対側にコピーしました"); return;
  }
  if (!b) return;
  if (boneByName(S.p, mirrorName(b.name)) && mirrorName(b.name) !== b.name) { toast(`「${mirrorName(b.name)}」はもうあります`); }
  let nb;
  A.modelChange((copies) => {
    const par = b.parent && boneById(S.p, b.parent), mp = par && boneByName(S.p, mirrorName(par.name));
    nb = cloneBoneTree(b, mp ? mp.id : b.parent, copies, true)[0];
  });
  select(nb, null); toast("左右反対側にコピーしました");
};

// ---------------------------------------------------------------- モデル（右・くわしい設定）
function buildInspector() {
  const box = $("#insp"); if (!box) return;
  box.innerHTML = ""; fields = [];
  const f = selCube(), b = selBone();
  const set = (key, fn, noUV = true) => A.modelChange(fn, { key, noUV });
  if (f) {
    const c = f.cube, id = c.id;
    box.append(h("div", { class: "ihead" }, h("span", { class: "ib" }, "▪ 立方体"), h("input", { type: "text", class: "field sm", value: c.name || "", placeholder: "名前（なくても OK）", onchange: (e) => set("n" + id, () => { c.name = e.target.value.trim(); }) })));
    box.append(reg(vec3Field("位置（いちばん小さいかど）", c.origin, { step: S.snap, hint: "X = 左右（前から見て右が＋）・Y = 上下・Z = 前後（後ろが＋）", onInput: (i, v) => set("o" + id, () => { const d = v - c.origin[i]; c.origin[i] = v; if (c.pivot) c.pivot[i] = r4(c.pivot[i] + d); }) }), () => c.origin));
    box.append(reg(vec3Field("サイズ", c.size, { step: S.snap, min: 0, hint: "横・高さ・奥行き（ドット）。16 で 1 ブロック", onInput: (i, v) => set("s" + id, () => { c.size[i] = Math.max(0, v); }, false) }), () => c.size));
    box.append(reg(vec3Field("回転（度）", c.rotation, { step: 2.5, min: -360, max: 360, hint: "パーツをななめにします。22.5 度ずつがきれいです", onInput: (i, v) => set("r" + id, () => { c.rotation[i] = v; if (!c.pivot) c.pivot = cubeCenter(c).map(r4); }) }), () => c.rotation));
    box.append(h("details", { class: "adv" }, h("summary", null, "くわしく（回転の中心・ふくらみ・UV）"),
      reg(vec3Field("回転の中心", c.pivot || cubeCenter(c), { step: S.snap / 2, onInput: (i, v) => set("p" + id, () => { if (!c.pivot) c.pivot = cubeCenter(c).map(r4); c.pivot[i] = v; }) }), () => c.pivot || cubeCenter(c)),
      reg(numField({ label: "ふくらみ", value: c.inflate, step: 0.05, min: -2, max: 4, hint: "形はそのままで少し大きく見せます（スキンの外側レイヤーは 0.25〜0.5）", onInput: (v) => set("i" + id, () => { c.inflate = v; }) }), () => c.inflate),
      c.faces ? h("p", { class: "sub" }, "この立方体は「面ごと」の UV です。", btn("ボックス UV にする", () => set("bx" + id, () => { c.faces = null; }, false))) :
        [h("div", { class: "row" }, reg(numField({ label: "U", value: c.uv[0], step: 1, min: 0, hint: "絵の中の場所（横）", onInput: (v) => set("u" + id, () => { c.uv[0] = v; S.p.autoUV = false; }) }), () => c.uv[0]), reg(numField({ label: "V", value: c.uv[1], step: 1, min: 0, hint: "絵の中の場所（縦）", onInput: (v) => set("v" + id, () => { c.uv[1] = v; S.p.autoUV = false; }) }), () => c.uv[1])),
          check("UV を左右反転（ミラー）", c.mirror, (v) => set("m" + id, () => { c.mirror = v; })),
          S.p.autoUV ? h("p", { class: "sub" }, "※ U・V を手で変えると、UV の自動整理はオフになります") : null],
      selectF("入っているボーン", S.p.bones.map((x) => [x.id, x.name]), f.bone.id, (v) => { const dest = boneById(S.p, v); if (!dest || dest === f.bone) return; A.modelChange(() => { f.bone.cubes.splice(f.bone.cubes.indexOf(c), 1); dest.cubes.push(c); }, { noUV: true }); select(dest, c); buildOutliner(); }),
    ));
    box.append(h("div", { class: "ibtns" },
      btn("⧉ 複製", () => A.duplicateSel(), { hint: "Shift+D" }), btn("⇋ 左右反転コピー", () => A.mirrorSel(), { hint: "左うで → 右うで のように、反対側に作ります（絵も反転してコピー）" }),
      btn("🎯 ここを見る", () => A.frameSel(), { hint: "F キー" }), btn("🗑 消す", () => A.deleteSel(), { cls: "danger", hint: "Delete キー" })));
    box.append(h("div", { class: "ibtns" }, btn("🧱 このパーツに質感", () => D.texgenDialog(), {}), btn("🙂 顔をかく", () => D.faceDialog(), {})));
  } else if (b) {
    const id = b.id;
    box.append(h("div", { class: "ihead" }, h("span", { class: "ib" }, "🦴 ボーン"), h("input", { type: "text", class: "field sm", value: b.name, onchange: (e) => { const n = uniqueBoneName(S.p, e.target.value.trim() || b.name, b); set("bn" + id, () => { b.name = n; }); buildOutliner(); } })));
    const opts = [["", "（なし・いちばん上）"], ...S.p.bones.filter((x) => x !== b && !isAncestor(S.p, b, x)).map((x) => [x.id, x.name])];
    box.append(selectF("親ボーン", opts, b.parent || "", (v) => { A.modelChange(() => { b.parent = v || null; }, { noUV: true }); buildOutliner(); }, "親が動くと、子もいっしょに動きます"));
    box.append(reg(vec3Field("回転の中心（ピボット）", b.pivot, { step: S.snap / 2, hint: "うでなら肩、あしなら付け根に置くと、自然に動きます", onInput: (i, v) => set("bp" + id, () => { b.pivot[i] = v; }) }), () => b.pivot));
    box.append(h("div", { class: "ibtns" },
      btn("中心へ", () => { const cs = b.cubes; if (!cs.length) return; set("bpc" + id, () => { const c = centerOf(cs); b.pivot = c; }); }, { hint: "ピボットをパーツのまん中に" }),
      btn("上のまん中へ", () => { const cs = b.cubes; if (!cs.length) return; set("bpt" + id, () => { const c = centerOf(cs); c[1] = Math.max(...cs.map((x) => x.origin[1] + x.size[1])); b.pivot = c.map(r4); }); }, { hint: "うで・あしの付け根に" })));
    box.append(reg(vec3Field("回転（度）", b.rotation, { step: 2.5, min: -360, max: 360, onInput: (i, v) => set("br" + id, () => { b.rotation[i] = v; }) }), () => b.rotation));
    box.append(h("div", { class: "ibtns" },
      btn("🟧 立方体を足す", () => A.addCube()), btn("🦴 子ボーン", () => A.addBone()),
      btn("⧉ 複製", () => A.duplicateSel()), btn("⇋ 左右反転コピー", () => A.mirrorSel()), btn("🗑 消す", () => A.deleteSel(), { cls: "danger" })));
  } else {
    const p = S.p;
    box.append(h("div", { class: "ihead" }, h("span", { class: "ib" }, "⚙ モデル全体")));
    box.append(h("label", { class: "selw" }, h("span", null, "ID（英数字）"), h("input", { type: "text", class: "field sm", value: p.ident, "data-hint": "ゲームの中の名前（a-z・0-9・_）。書き出すときに使います", onchange: (e) => { pushUndo(); p.ident = sanitizeId(e.target.value, p.ident); p._identTouched = true; e.target.value = p.ident; emit("dirty"); } })));
    box.append(h("label", { class: "selw" }, h("span", null, "名前空間"), h("input", { type: "text", class: "field sm", value: p.ns, "data-hint": "ほかのアドオンと名前がかぶらないための前につく名前（例: mayo）", onchange: (e) => { pushUndo(); p.ns = sanitizeId(e.target.value, "mayo"); e.target.value = p.ns; emit("dirty"); } })));
    box.append(h("p", { class: "sub" }, `テクスチャ ${p.tex.w}×${p.tex.h}（UV ${p.geomW}×${p.geomH}）・立方体 ${allCubes(p).length} 個・ボーン ${p.bones.length} 個`));
    box.append(check("UV を自動で整理する", p.autoUV, (v) => { pushUndo(); p.autoUV = v; if (v) A.modelChange(() => {}, { noUndo: true }); emit("dirty"); }, "パーツを足したり大きさを変えたりしたとき、絵の場所を自動でならべ直します（絵はついてきます）"));
    box.append(h("div", { class: "ibtns" }, btn("🧩 いますぐ UV を整理", () => { const was = p.autoUV; p.autoUV = true; A.modelChange(() => {}); p.autoUV = was; toast("UV を整理しました"); }), btn("✅ チェック", () => D.checkDialog())));
    box.append(h("p", { class: "tip2" }, "💡 3D の上でパーツをクリックすると、ここにくわしい設定が出ます。矢印をドラッグすると動かせます。"));
  }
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
      h("span", { class: "an" }, a.name), h("span", { class: "al" }, `${r4(a.length)}秒・${(TRIGGERS.find((t) => t[0] === a.trigger) || ["", ""])[1]}`)));
  }
  if (!S.p.anims.length) list.appendChild(h("p", { class: "sub" }, "まだアニメがありません。下の「ワンクリックで作る」がおすすめ！"));
  left.append(section("🎞 アニメ一覧", [list, h("div", { class: "ibtns" },
    btn("＋ 新しく", async () => { const n = await promptBox("アニメの名前（英数字がおすすめ）", "my_anim"); if (!n) return; pushUndo(); const a = newAnim(sanitizeId(n, "anim")); a.trigger = "none"; S.p.anims.push(a); S.anim.id = a.id; emit("anim"); buildAnimLeft(); buildAnimInspector(); }),
    btn("⧉ 複製", () => { const a = curAnim(); if (!a) return; pushUndo(); const n = clone(a); n.id = newAnim().id; n.name = a.name + "_copy"; S.p.anims.push(n); S.anim.id = n.id; emit("anim"); buildAnimLeft(); }),
    btn("🗑 消す", async () => { const a = curAnim(); if (!a || !(await confirmBox(`アニメ「${a.name}」を消しますか？`, "消す", true))) return; pushUndo(); S.p.anims = S.p.anims.filter((x) => x !== a); S.anim.id = S.p.anims[0] ? S.p.anims[0].id : null; emit("anim"); buildAnimLeft(); buildAnimInspector(); }, { cls: "danger" }))]));
  left.append(section("⚡ ワンクリックで作る", [
    h("p", { class: "sub" }, "ボーンの名前（head・leftArm・leg0 など）や場所から、自動で動きを作ります。"),
    h("div", { class: "presets" }, PRESETS.map((pr) => h("button", { type: "button", class: "preset", "data-hint": pr.name + " のアニメを作ります", onclick: () => addPreset(pr.id) }, h("span", { class: "pi" }, pr.icon), h("span", null, pr.name)))),
  ]));
}
async function addPreset(id) {
  let a = makePreset(S.p, id);
  if (a.error === "root") {
    if (!(await confirmBox("この動きには、全体をまとめるボーン（root）が必要です。自動で作りますか？", "作る"))) return;
    A.modelChange(() => { const r = newBone({ name: uniqueBoneName(S.p, "root"), pivot: [0, 0, 0] }); for (const b of S.p.bones) if (!b.parent) b.parent = r.id; S.p.bones.unshift(r); }, { noUV: true });
    a = makePreset(S.p, id);
  }
  if (a.error) { toast({ head: "頭（head）のボーンが見つかりません", wing: "羽（wing）のボーンが見つかりません", tail: "しっぽ（tail）のボーンが見つかりません", bones: "動かせるボーンが見つかりませんでした。ボーンの名前を head・body・leftArm・rightLeg などにしてみてください" }[a.error] || "作れませんでした", "warn", 4200); return; }
  pushUndo();
  const pr = PRESETS.find((x) => x.id === id);
  a.name = uniqueAnimName(id);
  S.p.anims.push(a); S.anim.id = a.id; S.anim.time = 0; S.anim.playing = true;
  emit("anim"); emit("playstate"); buildAnimLeft(); buildAnimInspector();
  toast(`「${pr.name}」を作りました。下のタイムラインで調整できます`, "ok");
}
function uniqueAnimName(n) { const names = new Set(S.p.anims.map((a) => a.name)); if (!names.has(n)) return n; for (let i = 2; ; i++) if (!names.has(n + i)) return n + i; }

// ---------------------------------------------------------------- アニメ（右）
function buildAnimInspector() {
  const box = $("#insp"); if (!box) return;
  box.innerHTML = ""; fields = [];
  const a = curAnim();
  if (!a) { box.append(h("p", { class: "tip2" }, "💡 左の「ワンクリックで作る」から始めると、すぐに動きます。")); return; }
  box.append(h("div", { class: "ihead" }, h("span", { class: "ib" }, "🎞 アニメ"), h("input", { type: "text", class: "field sm", value: a.name, onchange: (e) => { pushUndo(); a.name = sanitizeId(e.target.value, a.name); e.target.value = a.name; emit("anim"); buildAnimLeft(); } })));
  box.append(h("div", { class: "row" },
    numField({ label: "長さ(秒)", value: a.length, step: 0.05, min: 0.05, max: 60, onCommit: (v) => { pushUndo(); a.length = v; emit("anim"); buildAnimLeft(); } }),
    selectF("", LOOPS, a.loop, (v) => { pushUndo(); a.loop = v; emit("anim"); })));
  box.append(selectF("ゲームで動くとき", TRIGGERS, a.trigger, (v) => { pushUndo(); a.trigger = v; emit("anim"); buildAnimLeft(); }, "アドオンに書き出したとき、いつこのアニメを動かすか"));
  box.append(h("div", { class: "ibtns" },
    btn("🔁 ループをつなぐ", () => { pushUndo(); loopClose(a); emit("anim"); toast("最初と最後のポーズをそろえました"); }, { hint: "最初のポーズを最後にもコピーして、つなぎ目をなめらかにします" }),
    btn("🐢 ゆっくり", () => { pushUndo(); scaleTime(a, 1.5); emit("anim"); buildAnimInspector(); }), btn("🐇 はやく", () => { pushUndo(); scaleTime(a, 1 / 1.5); emit("anim"); buildAnimInspector(); })));
  const b = selBone();
  if (!b) { box.append(h("p", { class: "tip2" }, "💡 3D の上でパーツをクリックするか、下のタイムラインのボーン名を押すと、そのボーンを動かせます。")); return; }
  const time = () => animTime(a, S.anim.time);
  const cur = (ch) => { const ps = evalAnim(a, time()).get(b.id); return ps ? ps[ch] : ch === "scl" ? [1, 1, 1] : [0, 0, 0]; };
  const setCh = (ch, i, v) => { pushUndo("k" + b.id + ch); const vec = cur(ch).slice(); vec[i] = v; const k = setKey(a, b.id, ch, time(), vec); S.anim.key = { bone: b.id, ch, t: k.t }; emit("anim"); };
  box.append(h("div", { class: "ihead2" }, `🦴 ${b.name}`, h("span", { class: "sub" }, ` ${r4(time())} 秒のポーズ`)));
  box.append(h("p", { class: "sub" }, "スライダーを動かすと、いまの時間にキー（◆）が自動で入ります。"));
  for (const [i, ax] of ["X（前後にふる）", "Y（左右にふりむく）", "Z（横にかたむける）"].entries()) box.append(reg(slider({ label: "回転 " + ax, value: cur("rot")[i], min: -180, max: 180, step: 1, unit: "°", onInput: (v) => setCh("rot", i, v) }), () => r4(cur("rot")[i])));
  box.append(h("details", { class: "adv" }, h("summary", null, "位置・大きさ"),
    ...["X", "Y", "Z"].map((ax, i) => reg(slider({ label: "位置 " + ax, value: cur("pos")[i], min: -24, max: 24, step: 0.25, onInput: (v) => setCh("pos", i, v) }), () => r4(cur("pos")[i]))),
    reg(slider({ label: "大きさ（全部）", value: cur("scl")[1], min: 0, max: 3, step: 0.01, onInput: (v) => { pushUndo("ks" + b.id); const k = setKey(a, b.id, "scl", time(), [v, v, v]); S.anim.key = { bone: b.id, ch: "scl", t: k.t }; emit("anim"); } }), () => r4(cur("scl")[1]))));
  // えらんでいるキー
  const tr = trackOf(a, b.id);
  const sk = S.anim.key && S.anim.key.bone === b.id && tr && tr[S.anim.key.ch] ? tr[S.anim.key.ch].find((k) => Math.abs(k.t - S.anim.key.t) < 0.005) : null;
  if (sk) {
    box.append(h("div", { class: "keybox" }, h("div", { class: "lab" }, `◆ えらんでいるキー：${CH_JP[S.anim.key.ch]}・${r4(sk.t)} 秒`),
      selectF("つぎのキーまでの動き方", INTERPS, sk.i || "linear", (v) => { pushUndo(); sk.i = v; emit("anim"); }, "「はねる」「ぷるん」などは、書き出すときに自動で細かいキーに変換されます"),
      h("div", { class: "ibtns" }, btn("🗑 このキーを消す", () => { pushUndo(); const arr = tr[S.anim.key.ch]; arr.splice(arr.indexOf(sk), 1); cleanTracks(a); S.anim.key = null; emit("anim"); buildAnimInspector(); }, { cls: "danger" }))));
  }
  const mirrorTo = boneByName(S.p, mirrorName(b.name));
  box.append(h("div", { class: "ibtns" },
    mirrorTo && mirrorTo !== b ? btn(`⇋ ${mirrorTo.name} にコピー`, () => { pushUndo(); mirrorTrackTo(S.p, a, b, false); emit("anim"); toast("左右反転してコピーしました"); }, { hint: "同じ動きを左右反転してコピー（手をふる など）" }) : null,
    mirrorTo && mirrorTo !== b ? btn(`⇋ 半分ずらしてコピー`, () => { pushUndo(); mirrorTrackTo(S.p, a, b, true); emit("anim"); toast("半分ずらしてコピーしました（歩くときの左右のように）"); }, { hint: "歩く・走るときの左右のように、タイミングを半分ずらします" }) : null,
    btn("🧹 このボーンのキーを全部消す", () => { pushUndo(); delete a.tracks[b.id]; S.anim.key = null; emit("anim"); buildAnimInspector(); }, { cls: "danger" })));
}
on("animtime", () => { if (S.mode === "anim") fields.forEach((f) => f.el.setValue && f.el.setValue(f.get())); });
on("anim", () => { if (S.mode === "anim") { fields.forEach((f) => f.el.setValue && f.el.setValue(f.get())); } emit("dirty"); A.redraw(); });
on("keysel", () => { if (S.mode === "anim") buildAnimInspector(); });
